// Liza's sales/access bot.
//
// Telegram only allows selling digital goods inside bots for Stars, so the
// payment happens on the acquirer's page. Two modes:
//   - manual (no provider): "Buy" sends an NBU link to pay to catalog.iban
//     (or opens course.pay_url without it), the customer presses "I paid",
//     an admin confirms and the bot sends the invite;
//   - acquiring (provider set): the bot creates an invoice, the provider's
//     webhook calls onPayment and access is granted automatically.
// Access = a single-use invite link to the course's private channel.

import { type Catalog, type Course, courseByChannel, courseById, txt } from "./catalog.ts";
import { LANGS, hasLang, matchLang, t } from "./i18n.ts";
import { IBAN_PROVIDER, nbuLink, orderNo, purpose } from "./payment/iban.ts";
import type { PaymentEvent, PaymentProvider } from "./payment/types.ts";
import type { Store } from "./store.ts";
import type {
	BotApi,
	BotCommand,
	CallbackQuery,
	ChatJoinRequest,
	InlineButton,
	Keyboard,
	Message,
	Update,
	User,
} from "./telegram.ts";

const INVITE_TTL_SEC = 48 * 3600;
const NUMBERS = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣"];

export const esc = (s: string) =>
	s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const btn = (text: string, data: string): InlineButton => ({ text, callback_data: data });
const link = (text: string, url: string): InlineButton => ({ text, url });
const webApp = (text: string, url: string): InlineButton => ({ text, web_app: { url } });
const kb = (...rows: InlineButton[][]): Keyboard => ({ inline_keyboard: rows });
const displayName = (u: User) => [u.first_name, u.last_name].filter(Boolean).join(" ").trim();

/** "pilates-ru" → ["pilates", "ru"], "ru" → ["", "ru"], "pilates" → ["pilates", ""]. */
export function splitStartArg(arg: string): [string, string, string] {
	const parts = arg.split("-");
	if (parts.length === 1) {
		return hasLang(arg) ? ["", arg, ""] : [arg, "", ""];
	}
	if (hasLang(parts[0])) {
		return ["", parts[0], parts.slice(1).join("-")];
	}
	const langIdx = parts.findIndex((p, idx) => idx > 0 && hasLang(p));
	if (langIdx > 0) {
		return [parts.slice(0, langIdx).join("-"), parts[langIdx], parts.slice(langIdx + 1).join("-")];
	}
	return [arg, "", ""];
}

export interface BotDeps {
	api: BotApi;
	store: Store;
	catalog: Catalog;
	admins: number[];
	pay?: PaymentProvider;
	publicUrl?: string; // serves the QR page, see /pay/iban/<order>
	log?: (msg: string) => void;
}

export class Bot {
	private api: BotApi;
	private store: Store;
	private cat: Catalog;
	private admins: Set<number>;
	private pay?: PaymentProvider;
	private publicUrl: string;
	private log: (msg: string) => void;

	constructor(d: BotDeps) {
		this.api = d.api;
		this.store = d.store;
		this.cat = d.catalog;
		this.admins = new Set(d.admins);
		this.pay = d.pay;
		this.publicUrl = d.publicUrl ?? "";
		this.log = d.log ?? console.log;
	}

	async handle(u: Update) {
		try {
			if (u.message?.from) await this.onMessage(u.message);
			else if (u.callback_query) await this.onCallback(u.callback_query);
			else if (u.chat_join_request) await this.onJoinRequest(u.chat_join_request);
		} catch (e) {
			this.log(`update ${u.update_id}: ${e instanceof Error ? e.stack : e}`);
		}
	}

	static commands(lang: string): BotCommand[] {
		return [
			{ command: "start", description: t(lang, "cmd.start") },
			{ command: "lang", description: t(lang, "cmd.lang") },
		];
	}

	// ---------- localization helpers ----------

	/** Explicit choice (/lang) wins, else the Telegram app language. */
	private async lang(u: User) {
		const l = await this.store.lang(u.id);
		return l && hasLang(l) ? l : matchLang(u.language_code);
	}

	/** When only the id is known (admin actions, webhooks). */
	private async langOf(uid: number) {
		const l = await this.store.lang(uid);
		return l && hasLang(l) ? l : this.cat.default_lang;
	}

	private txt(lang: string, v: Parameters<typeof txt>[0]) {
		return txt(v, lang, this.cat.default_lang);
	}

	private title(lang: string, c: Course) {
		return this.txt(lang, c.title);
	}

	private priceLabel(lang: string, c: Course) {
		return c.amount_uah ? t(lang, "money", c.amount_uah) : this.txt(lang, c.price);
	}

	private back(lang: string) {
		return [btn(t(lang, "btn.menu"), "menu")];
	}

	private writeLiza(lang: string) {
		return [link(t(lang, "btn.write_liza"), this.cat.personal_url)];
	}

	private siteUrl(lang: string) {
		if (!this.cat.site_url) return "";
		if (lang === this.cat.default_lang) return this.cat.site_url;
		const sep = this.cat.site_url.includes("?") ? "&" : "?";
		return `${this.cat.site_url}${sep}lang=${encodeURIComponent(lang)}`;
	}

	// ---------- screens ----------

	welcome(lang: string): [string, Keyboard] {
		const text = `${this.txt(lang, this.cat.welcome)}\n\n${t(lang, "menu.previews")}`;
		const rows: InlineButton[][] = this.cat.courses.map((c, i) => [
			btn(t(lang, "btn.preview_n", NUMBERS[i] ?? "▫️", this.title(lang, c)), `c:${c.id}`),
		]);
		if (this.cat.free_channel_url)
			rows.push([link(t(lang, "btn.free_channel"), this.cat.free_channel_url)]);
		rows.push([btn(t(lang, "btn.groups"), "groups")], [btn(t(lang, "btn.personal"), "personal")]);
		if (this.cat.site_url) rows.push([link(t(lang, "btn.site"), this.siteUrl(lang))]);
		if (LANGS.length > 1) rows.push([btn(t(lang, "btn.lang"), "lang")]);
		return [text, kb(...rows)];
	}

	private canOpenApp(c: Course, userId: number) {
		return Boolean(c.app_url && (!c.beta_only || this.admins.has(userId)));
	}

	async courseCard(lang: string, c: Course, userId: number): Promise<[string, Keyboard]> {
		const parts = [this.txt(lang, c.description)];
		const price = this.txt(lang, c.price);
		if (price) parts.push(t(lang, "card.price", esc(price)));
		const rows: InlineButton[][] = [];
		const showApp = this.canOpenApp(c, userId);
		if (showApp && c.app_url) rows.push([webApp(t(lang, "btn.open_app", this.title(lang, c)), c.app_url)]);
		if (c.preview_url) rows.push([link(t(lang, "btn.watch_preview"), c.preview_url)]);

		if (c.waitlist && !showApp) {
			parts.push(t(lang, "card.soon"));
			rows.push([btn(t(lang, "btn.waitlist"), `wait:${c.id}`)]);
			if (this.cat.free_channel_url)
				rows.push([link(t(lang, "btn.free_channel"), this.cat.free_channel_url)]);
		} else if (await this.store.hasAccess(userId, c.id)) {
			parts.push(t(lang, "card.has_access"));
			if (c.channel_id) rows.push([btn(t(lang, "btn.resend"), `link:${c.id}`)]);
		} else if ((this.pay || this.cat.iban) && c.amount_uah) {
			rows.push([btn(t(lang, "btn.buy", this.priceLabel(lang, c)), `buy:${c.id}`)]);
		} else if (c.pay_url) {
			rows.push(
				[link(t(lang, "btn.buy", this.priceLabel(lang, c)), this.txt(lang, c.pay_url))],
				[btn(t(lang, "btn.paid"), `paid:${c.id}`)],
			);
		} else {
			rows.push(this.writeLiza(lang));
		}
		rows.push(this.back(lang));
		return [parts.join("\n\n"), kb(...rows)];
	}

	private langPicker() {
		return kb(...LANGS.map((l) => [btn(t(l, "lang.name"), `setlang:${l}`)]));
	}

	// ---------- handlers ----------

	private async onMessage(m: Message) {
		const from = m.from!;
		const [rawCmd = "", ...rest] = (m.text ?? "").trim().split(/\s+/);
		const cmd = rawCmd.split("@")[0]; // /start@coach_liz_bot
		const arg = rest.join(" ").trim();
		await this.store.touch(from.id, displayName(from), from.username ?? "");

		if (this.admins.has(from.id) && (await this.adminCommand(m.chat.id, cmd, arg))) return;

		let lang = await this.lang(from);
		if (cmd === "/lang")
			return this.api.sendMessage(m.chat.id, t(lang, "lang.choose"), this.langPicker());
		if (cmd === "/start" && arg) {
			// Deep link from the site / Instagram: t.me/<bot>?start=pilates,
			// optionally with language and UTM source: pilates-ru, pilates-uk-instagram, or en-meta.
			const [id, siteLang, source] = splitStartArg(arg);
			if (source) {
				this.log(`start user=${from.id} course=${id || "-"} lang=${siteLang || "-"} src=${source}`);
			}
			if (siteLang) {
				lang = siteLang;
				await this.store.setLang(from.id, siteLang);
			}
			const c = id ? courseById(this.cat, id) : undefined;
			if (c?.waitlist && !this.canOpenApp(c, from.id)) return this.joinWaitlist(m.chat.id, from, c);
			if (c) {
				const [text, keyboard] = await this.courseCard(lang, c, from.id);
				return this.api.sendMessage(m.chat.id, text, keyboard);
			}
		}
		const [text, keyboard] = this.welcome(lang);
		return this.api.sendMessage(m.chat.id, text, keyboard);
	}

	private async onCallback(q: CallbackQuery) {
		await this.api.answerCallback(q.id).catch(() => {});
		if (!q.message) return;
		const chatId = q.message.chat.id;
		const [action, ...args] = (q.data ?? "").split(":");
		const arg = args.join(":");
		const lang = await this.lang(q.from);

		switch (action) {
			case "menu": {
				const [text, keyboard] = this.welcome(lang);
				return this.api.sendMessage(chatId, text, keyboard);
			}
			case "lang":
				return this.api.sendMessage(chatId, t(lang, "lang.choose"), this.langPicker());
			case "setlang": {
				if (!hasLang(arg)) return;
				await this.store.setLang(q.from.id, arg);
				const [text, keyboard] = this.welcome(arg);
				return this.api.sendMessage(chatId, `${t(arg, "lang.set")}\n\n${text}`, keyboard);
			}
			case "c": {
				const c = courseById(this.cat, arg);
				if (!c) return;
				const [text, keyboard] = await this.courseCard(lang, c, q.from.id);
				return this.api.sendMessage(chatId, text, keyboard);
			}
			case "groups":
			case "personal":
				return this.api.sendMessage(
					chatId,
					this.txt(lang, action === "groups" ? this.cat.groups : this.cat.personal),
					kb(this.writeLiza(lang), this.back(lang)),
				);
			case "wait": {
				const c = courseById(this.cat, arg || "core");
				return c ? this.joinWaitlist(chatId, q.from, c) : undefined;
			}
			case "buy":
				return this.onBuy(chatId, q.from, arg);
			case "paid":
				return this.onPaidClaim(chatId, q.from, arg);
			case "link": {
				const c = courseById(this.cat, arg);
				if (c && (await this.store.hasAccess(q.from.id, c.id)))
					return this.sendAccess(q.from.id, c);
				return;
			}
			case "ok":
			case "no": {
				if (!this.admins.has(q.from.id)) return;
				const uid = Number(args[0]);
				const course = args[1] ?? "";
				if (!Number.isSafeInteger(uid)) return;
				if (action === "ok") {
					const o = await this.store.openOrder(uid, course, IBAN_PROVIDER);
					if (o) await this.store.setOrderStatus(o.id, "paid");
					return this.grant(chatId, uid, course);
				}
				await this.store.reject(uid, course);
				const ul = await this.langOf(uid);
				await this.api
					.sendMessage(uid, t(ul, "pay.rejected"), kb(this.writeLiza(ul)))
					.catch(() => {});
				return this.api.sendMessage(chatId, `❌ Відхилено: ${uid} / ${esc(course)}`);
			}
		}
	}

	/** Creates an acquiring invoice and sends the payment link. */
	private async onBuy(chatId: number, from: User, courseId: string) {
		const c = courseById(this.cat, courseId);
		if (!c || !c.amount_uah || c.waitlist) return;
		const lang = await this.lang(from);
		if (await this.store.hasAccess(from.id, c.id)) return this.sendAccess(from.id, c);
		if (!this.pay) return this.sendIbanDetails(chatId, from, c, lang);

		const o = await this.store.newOrder(from.id, c.id, c.amount_uah * 100, this.pay.name);
		let inv;
		try {
			inv = await this.pay.createInvoice({
				id: o.id,
				userId: from.id,
				courseId: c.id,
				amountKop: o.amount_kop,
				description: `Онлайн-курс ${this.title(this.cat.default_lang, c)}`,
			});
		} catch (e) {
			this.log(`create invoice ${o.id}: ${e}`);
			await this.store.setOrderStatus(o.id, "failed");
			return this.api.sendMessage(
				chatId,
				t(lang, "pay.error"),
				kb(this.writeLiza(lang), this.back(lang)),
			);
		}
		await this.store.setOrderRef(o.id, inv.ref);
		const price = this.priceLabel(lang, c);
		return this.api.sendMessage(
			chatId,
			t(lang, "pay.invoice", esc(price), esc(this.title(lang, c))),
			kb([link(t(lang, "btn.pay_now", price), inv.url)], this.back(lang)),
		);
	}

	/** Manual mode: bank choice / QR page and copyable details for one order. */
	private async sendIbanDetails(chatId: number, from: User, c: Course, lang: string) {
		const acc = this.cat.iban;
		if (!acc || !c.amount_uah) return;
		const kop = c.amount_uah * 100;
		const o =
			(await this.store.openOrder(from.id, c.id, IBAN_PROVIDER, kop)) ??
			(await this.store.newOrder(from.id, c.id, kop, IBAN_PROVIDER));
		const text = purpose(this.title(this.cat.default_lang, c), o);
		const price = this.priceLabel(lang, c);
		// Bank choice lives on our page: Telegram opens the NBU link in its own
		// browser, and buttons can't carry the banks' app links.
		const url = this.publicUrl
			? `${this.publicUrl}/pay/iban/${o.id}?lang=${lang}`
			: nbuLink(acc, kop, text);
		const rows = [
			[link(t(lang, "btn.pay_now", price), url)],
			[btn(t(lang, "btn.paid"), `paid:${c.id}`)],
			this.writeLiza(lang),
			this.back(lang),
		];
		return this.api.sendMessage(
			chatId,
			t(
				lang,
				"pay.iban",
				esc(this.title(lang, c)),
				esc(price),
				esc(acc.recipient),
				acc.iban,
				acc.code,
				c.amount_uah,
				esc(text),
			),
			kb(...rows),
		);
	}

	/**
	 * Handles a verified acquiring webhook. Safe to call repeatedly with the
	 * same event: access is granted once. Throws on unknown orders and amount
	 * mismatches so the HTTP layer answers 500.
	 */
	async onPayment(ev: PaymentEvent) {
		const order = await this.store.order(ev.orderId);
		if (!order) throw new Error(`payment for unknown order "${ev.orderId}"`);
		const c = courseById(this.cat, order.course_id);
		if (!c) throw new Error(`order ${order.id}: unknown course ${order.course_id}`);

		if (ev.status === "paid" && ev.amountKop !== order.amount_kop) {
			await this.notifyAdmins(
				`⚠️ Оплата з іншою сумою: замовлення <code>${esc(order.id)}</code>, очікували ${order.amount_kop}, прийшло ${ev.amountKop} коп. Доступ не видано, перевір вручну.`,
			);
			throw new Error(`order ${order.id}: amount ${ev.amountKop} != ${order.amount_kop}`);
		}
		const { changed } = await this.store.setOrderStatus(order.id, ev.status);
		if (!changed) return;
		const lang = await this.langOf(order.user_id);

		switch (ev.status) {
			case "paid": {
				await this.store.grant(order.user_id, c.id, order.provider);
				let warn = "";
				try {
					await this.sendAccess(order.user_id, c);
				} catch (e) {
					warn = `\n⚠️ Посилання не надіслано: ${esc(String(e))}`;
				}
				const cust = await this.store.customer(order.user_id);
				const who = esc(cust?.name ?? "") + (cust?.username ? ` @${cust.username}` : "");
				return this.notifyAdmins(
					`💰 <b>Оплата</b> ${t("uk", "money", order.amount_kop / 100)}\nКурс: ${esc(this.title("uk", c))}\nКлієнт: ${who} (<code>${order.user_id}</code>)\nЗамовлення: <code>${esc(order.id)}</code>${warn}`,
				);
			}
			case "failed":
				return this.api.sendMessage(
					order.user_id,
					t(lang, "pay.failed"),
					kb([btn(t(lang, "btn.retry"), `buy:${c.id}`)], this.writeLiza(lang)),
				);
			case "refunded":
				return this.notifyAdmins(
					`↩️ Повернення коштів: ${esc(this.title("uk", c))}, клієнт <code>${order.user_id}</code>. Доступ автоматично не знято: /revoke ${order.user_id} ${c.id}`,
				);
		}
	}

	private async onPaidClaim(chatId: number, from: User, courseId: string) {
		const c = courseById(this.cat, courseId);
		if (!c || c.waitlist) return;
		if (await this.store.hasAccess(from.id, c.id)) return this.sendAccess(from.id, c);
		await this.store.claim(from.id, c.id);
		await this.api.sendMessage(chatId, this.txt(await this.lang(from), this.cat.paid_thanks));
		const who = esc(displayName(from)) + (from.username ? ` @${from.username}` : "");
		const o = await this.store.openOrder(from.id, c.id, IBAN_PROVIDER);
		const order = o
			? `\nСума: ${t("uk", "money", o.amount_kop / 100)}\nЗамовлення: <b>№${orderNo(o)}</b> (шукай номер у призначенні платежу)`
			: "";
		return this.notifyAdmins(
			`💰 <b>Нова оплата на перевірку</b>\nКурс: ${esc(this.title("uk", c))}\nКлієнт: ${who}\nID: <code>${from.id}</code>${order}`,
			kb([
				btn("✅ Видати доступ", `ok:${from.id}:${c.id}`),
				btn("❌ Відхилити", `no:${from.id}:${c.id}`),
			]),
		);
	}

	private async grant(adminChat: number, uid: number, courseId: string) {
		const c = courseById(this.cat, courseId);
		if (!c || (!c.channel_id && !c.app_url))
			return this.api.sendMessage(
				adminChat,
				`Невідомий курс або курс без каналу/додатку: ${esc(courseId)}`,
			);
		await this.store.grant(uid, c.id, "admin");
		try {
			await this.sendAccess(uid, c);
		} catch (e) {
			return this.api.sendMessage(
				adminChat,
				`⚠️ Доступ збережено, але посилання не надіслано (${uid}): ${esc(String(e))}`,
			);
		}
		return this.api.sendMessage(
			adminChat,
			`✅ Доступ видано: ${uid} / ${esc(this.title("uk", c))}`,
		);
	}

	private async sendAccess(uid: number, c: Course) {
		const lang = await this.langOf(uid);
		if (c.app_url && !c.channel_id) {
			await this.api.sendMessage(
				uid,
				t(lang, "access.app_granted", esc(this.title(lang, c))),
				kb([webApp(t(lang, "btn.open_app", this.title(lang, c)), c.app_url)]),
			);
			return;
		}
		const invite = await this.api.createPersonalInvite(
			c.channel_id!,
			`u${uid}-${c.id}`,
			INVITE_TTL_SEC,
		);
		await this.api.sendMessage(
			uid,
			this.txt(lang, this.cat.access_granted),
			kb([link(t(lang, "btn.open_course", this.title(lang, c)), invite)]),
		);
	}

	/** Paid users are approved automatically; others get the offer privately. */
	private async onJoinRequest(r: ChatJoinRequest) {
		const c = courseByChannel(this.cat, r.chat.id);
		if (!c) return;
		if (await this.store.hasAccess(r.from.id, c.id))
			return this.api.approveJoinRequest(r.chat.id, r.from.id);
		const lang = await this.lang(r.from);
		const [text, keyboard] = await this.courseCard(lang, c, r.from.id);
		return this.api.sendMessage(
			r.user_chat_id,
			`${t(lang, "card.closed_channel")}\n\n${text}`,
			keyboard,
		);
	}

	private async joinWaitlist(chatId: number, from: User, c: Course) {
		await this.store.touch(from.id, displayName(from), from.username ?? "");
		const already = await this.store.joinWaitlist(from.id, c.id);
		const lang = await this.lang(from);
		const rows: InlineButton[][] = [];
		if (this.cat.free_channel_url)
			rows.push([link(t(lang, "btn.free_channel"), this.cat.free_channel_url)]);
		rows.push(this.back(lang));
		await this.api.sendMessage(chatId, this.txt(lang, this.cat.waitlist), kb(...rows));
		if (!already) {
			await this.notifyAdmins(
				`⭐ Лист очікування «${esc(this.title("uk", c))}»: ${esc(displayName(from))} (<code>${from.id}</code>)`,
			);
		}
	}

	private async notifyAdmins(text: string, keyboard?: Keyboard) {
		for (const id of this.admins) {
			await this.api
				.sendMessage(id, text, keyboard)
				.catch((e) => this.log(`notify admin ${id}: ${e}`));
		}
	}

	/** Returns true if the message was an admin command. */
	private async adminCommand(chatId: number, cmd: string, arg: string): Promise<boolean> {
		const reply = (text: string) => this.api.sendMessage(chatId, text);
		switch (cmd) {
			case "/help":
			case "/admin":
				await reply(
					`<b>Команди адміна</b>\n/grant &lt;user_id&gt; &lt;course&gt; — видати доступ і надіслати посилання\n/revoke &lt;user_id&gt; &lt;course&gt; — забрати доступ і видалити з каналу\n/stats — статистика\nКурси: ${this.cat.courses.map((c) => c.id).join(", ")}`,
				);
				return true;
			case "/grant":
			case "/revoke": {
				const [uidStr, courseId] = arg.split(/\s+/);
				const uid = Number(uidStr);
				if (!courseId || !Number.isSafeInteger(uid)) {
					await reply(`Формат: ${cmd} &lt;user_id&gt; &lt;course&gt;`);
					return true;
				}
				if (cmd === "/grant") {
					await this.grant(chatId, uid, courseId);
					return true;
				}
				const c = courseById(this.cat, courseId);
				if (!c) {
					await reply("Невідомий курс");
					return true;
				}
				await this.store.revoke(uid, c.id);
				try {
					if (c.channel_id) await this.api.removeMember(c.channel_id, uid);
				} catch (e) {
					await reply(`Доступ знято, але з каналу не видалено: ${esc(String(e))}`);
					return true;
				}
				await reply(`🚫 Доступ забрано: ${uid} / ${esc(c.id)}`);
				return true;
			}
			case "/stats": {
				const st = await this.store.stats();
				const lines = [
					`📊 <b>Статистика</b>`,
					`Користувачів бота: ${st.users}`,
					`Автоматичних оплат: ${st.paidOrders}`,
				];
				for (const c of this.cat.courses) {
					const title = esc(this.title("uk", c));
					lines.push(
						c.waitlist
							? `${title} — лист очікування: ${st.waitlist[c.id] ?? 0}`
							: `${title} — куплено: ${st.granted[c.id] ?? 0}, чекають перевірки: ${st.pending[c.id] ?? 0}`,
					);
				}
				await reply(lines.join("\n"));
				return true;
			}
		}
		return false;
	}
}
