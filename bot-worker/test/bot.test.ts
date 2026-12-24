import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { Bot, splitStartArg } from "../src/bot.ts";
import { catalog, courseById } from "../src/catalog.ts";
import { orderNo } from "../src/payment/iban.ts";
import type { PaymentOrder, PaymentProvider } from "../src/payment/types.ts";
import { Store } from "../src/store.ts";
import { FakeApi, cb, freshDb, msg } from "./helpers.ts";

const ADMIN = 1;
const CUSTOMER = 42;
const PILATES_CHANNEL = courseById(catalog, "pilates")!.channel_id!;

class FakePay implements PaymentProvider {
	name = "fake";
	orders: PaymentOrder[] = [];
	async createInvoice(o: PaymentOrder) {
		this.orders.push(o);
		return { url: `https://pay.test/${o.id}`, ref: `ref-${o.id}` };
	}
	async parseWebhook(): Promise<never> {
		throw new Error("unused");
	}
}

function setup(pay?: PaymentProvider, customCatalog = catalog) {
	const api = new FakeApi();
	const store = new Store(env.DB);
	const bot = new Bot({
		api,
		store,
		catalog: customCatalog,
		admins: [ADMIN],
		pay,
		publicUrl: "https://bot.test",
		log: () => {},
	});
	return { api, store, bot };
}

beforeEach(freshDb);

describe("menu and previews", () => {
	it("welcome shows numbered course previews first", async () => {
		const { api, bot } = setup();
		await bot.handle(msg(CUSTOMER, "/start"));
		const rows = api.last().kb!.inline_keyboard;
		expect(rows.slice(0, 3).map((r) => r[0].text)).toEqual([
			"1️⃣ Pilates Online · прев'ю",
			"2️⃣ Power Sculpt Online · прев'ю",
			"3️⃣ Deep Core Challenge · прев'ю",
		]);
		expect(rows[0][0].callback_data).toBe("c:pilates");
	});

	it("deep link opens the course card: preview, then buy (manual mode)", async () => {
		const { api, bot } = setup();
		await bot.handle(msg(CUSTOMER, "/start pilates"));
		const m = api.last();
		expect(m.text).toContain("990 грн");
		expect(m.kb!.inline_keyboard[0][0].url).toBe("https://t.me/coach_liz_pilates_prv");
		expect(m.kb!.inline_keyboard[1][0].callback_data).toBe("buy:pilates");
	});

	it("deep link carries the site language and remembers it", async () => {
		const { api, bot } = setup();
		await bot.handle(msg(CUSTOMER, "/start pilates-ru", "uk-UA"));
		expect(api.last().kb!.inline_keyboard[1][0].callback_data).toBe("buy:pilates");
		const ruCard = api.last().text;

		await bot.handle(msg(CUSTOMER, "/start", "uk-UA"));
		expect(api.last().text).toMatch(/^Привет!/);

		await bot.handle(msg(CUSTOMER, "/start en", "uk-UA"));
		expect(api.last().text).toMatch(/^Hi!/);

		await bot.handle(msg(CUSTOMER, "/start pilates", "uk-UA"));
		expect(api.last().text).not.toBe(ruCard); // stays English
	});

	it("splits start payloads", () => {
		expect(splitStartArg("bodypump-en")).toEqual(["bodypump", "en", ""]);
		expect(splitStartArg("pilates-uk-instagram")).toEqual(["pilates", "uk", "instagram"]);
		expect(splitStartArg("en-meta")).toEqual(["", "en", "meta"]);
		expect(splitStartArg("uk")).toEqual(["", "uk", ""]);
		expect(splitStartArg("core")).toEqual(["core", "", ""]);
		expect(splitStartArg("core-xx")).toEqual(["core-xx", "", ""]);
	});

	it("deep link with UTM source opens the right course and language", async () => {
		const { api, bot } = setup();
		await bot.handle(msg(CUSTOMER, "/start pilates-en-instagram", "uk-UA"));
		expect(api.last().kb!.inline_keyboard[1][0].callback_data).toBe("buy:pilates");
		expect(api.last().text).toContain("8 workouts");

		await bot.handle(msg(CUSTOMER, "/start bodypump-uk-instagram", "en-US"));
		const m = api.last();
		expect(m.text).toContain("POWER SCULPT ONLINE");
		expect(m.kb!.inline_keyboard[0][0].url).toBe("https://t.me/coach_liz_power_sculpt_prv");
		expect(m.kb!.inline_keyboard[1][0].callback_data).toBe("buy:bodypump");
	});

	it("core course opens Mini App and buy button at launch price for all users", async () => {
		const { api, bot } = setup();
		await bot.handle(cb(CUSTOMER, "c:core"));
		const m = api.last();
		expect(m.text).toContain("1490 грн");
		expect(m.kb!.inline_keyboard[0][0].web_app?.url).toBe("https://app.coachliz.fitness");
		expect(m.kb!.inline_keyboard[1][0].callback_data).toBe("buy:core");
	});

	it("waitlist course offers the waitlist instead of buying", async () => {
		const waitlistCatalog = {
			...catalog,
			courses: [
				...catalog.courses,
				{
					id: "soon_course",
					title: "Soon Course",
					description: "Coming soon",
					waitlist: true,
				},
			],
		};
		const { api, bot } = setup(undefined, waitlistCatalog);
		await bot.handle(cb(CUSTOMER, "c:soon_course"));
		expect(api.last().kb!.inline_keyboard[0][0].callback_data).toBe("wait:soon_course");
	});
});

describe("language", () => {
	it("follows the Telegram app language, explicit choice wins", async () => {
		const { api, bot } = setup();
		await bot.handle(msg(CUSTOMER, "/start", "en-GB"));
		expect(api.last().text).toMatch(/^Hi!/);
		expect(api.last().kb!.inline_keyboard[0][0].text).toBe("1️⃣ Pilates Online · preview");

		await bot.handle(cb(CUSTOMER, "setlang:ru"));
		await bot.handle(msg(CUSTOMER, "/start", "en-GB"));
		expect(api.last().text).toMatch(/^Привет!/);
		expect(api.last().kb!.inline_keyboard[0][0].text).toBe("1️⃣ Pilates Online · превью");

		await bot.handle(cb(CUSTOMER, "setlang:uk"));
		await bot.handle(msg(CUSTOMER, "/start", "ru-RU"));
		expect(api.last().text).toMatch(/^Привіт!/);
	});

	it("supports Russian Telegram app language and passes ?lang to site_url", async () => {
		const { api, bot } = setup();
		await bot.handle(msg(CUSTOMER, "/start", "ru-RU"));
		expect(api.last().text).toMatch(/^Привет!/);
		const urls = api
			.last()
			.kb!.inline_keyboard.flat()
			.map((b) => b.url)
			.filter(Boolean);
		expect(urls).toContain("https://coachliz.fitness/?lang=ru");

		await bot.handle(cb(CUSTOMER, "setlang:en"));
		const enUrls = api
			.last()
			.kb!.inline_keyboard.flat()
			.map((b) => b.url)
			.filter(Boolean);
		expect(enUrls).toContain("https://coachliz.fitness/?lang=en");
	});
});

describe("manual payments", () => {
	it("IBAN: buy -> bank link with one order number -> admin approval", async () => {
		const { api, bot, store } = setup();
		await bot.handle(cb(CUSTOMER, "buy:pilates"));
		await bot.handle(cb(CUSTOMER, "buy:pilates")); // a second tap keeps the order
		const [first, second] = api.to(CUSTOMER);
		expect(second.text).toBe(first.text);
		const o = (await store.openOrder(CUSTOMER, "pilates", "iban"))!;
		expect(o.amount_kop).toBe(99000);
		expect(first.text).toContain(catalog.iban!.iban);
		expect(first.text).toContain(`№${orderNo(o)}`);
		const rows = first.kb!.inline_keyboard;
		expect(rows[0][0].url).toBe(`https://bot.test/pay/iban/${o.id}?lang=uk`);
		expect(rows[1][0].callback_data).toBe("paid:pilates");

		await bot.handle(cb(CUSTOMER, "paid:pilates"));
		expect(api.to(ADMIN)[0].text).toContain(`№${orderNo(o)}`);
		await bot.handle(cb(CUSTOMER, `ok:${CUSTOMER}:pilates`)); // not an admin
		expect((await store.order(o.id))?.status).toBe("pending");
		await bot.handle(cb(ADMIN, `ok:${CUSTOMER}:pilates`));
		expect((await store.order(o.id))?.status).toBe("paid");
		expect(await store.hasAccess(CUSTOMER, "pilates")).toBe(true);
	});

	it("'I paid' notifies admin; only admin approval grants access", async () => {
		const { api, bot, store } = setup();
		await bot.handle(cb(CUSTOMER, "paid:pilates"));
		expect(api.to(CUSTOMER)).toHaveLength(1);
		const adminMsgs = api.to(ADMIN);
		expect(adminMsgs).toHaveLength(1);
		expect(adminMsgs[0].kb!.inline_keyboard[0][0].callback_data).toBe(`ok:${CUSTOMER}:pilates`);
		expect(await store.hasAccess(CUSTOMER, "pilates")).toBe(false);

		await bot.handle(cb(CUSTOMER, `ok:${CUSTOMER}:pilates`)); // not an admin
		expect(await store.hasAccess(CUSTOMER, "pilates")).toBe(false);

		await bot.handle(cb(ADMIN, `ok:${CUSTOMER}:pilates`));
		expect(await store.hasAccess(CUSTOMER, "pilates")).toBe(true);
		expect(api.invites).toEqual([PILATES_CHANNEL]);
		expect(await store.hasClaim(CUSTOMER, "pilates")).toBe(false);
	});

	it("join requests are approved only for paid users", async () => {
		const { api, bot, store } = setup();
		const req = {
			update_id: 9,
			chat_join_request: {
				chat: { id: PILATES_CHANNEL },
				from: { id: CUSTOMER, first_name: "O" },
				user_chat_id: CUSTOMER,
			},
		};
		await bot.handle(req);
		expect(api.approved).toEqual([]);
		expect(api.last().text).toContain("закритий канал");

		await store.grant(CUSTOMER, "pilates", "admin");
		await bot.handle(req);
		expect(api.approved).toEqual([CUSTOMER]);
	});

	it("admin /grant and /revoke", async () => {
		const { api, bot, store } = setup();
		await bot.handle(msg(CUSTOMER, `/grant ${CUSTOMER} pilates`)); // not an admin
		expect(await store.hasAccess(CUSTOMER, "pilates")).toBe(false);

		await bot.handle(msg(ADMIN, `/grant ${CUSTOMER} pilates`));
		expect(await store.hasAccess(CUSTOMER, "pilates")).toBe(true);
		await bot.handle(msg(ADMIN, `/revoke ${CUSTOMER} pilates`));
		expect(await store.hasAccess(CUSTOMER, "pilates")).toBe(false);
		expect(api.removed).toEqual([CUSTOMER]);

		await bot.handle(msg(ADMIN, "/stats"));
		expect(api.last().text).toContain("Статистика");
	});

	it("waitlist notifies the admin once", async () => {
		const waitlistCatalog = {
			...catalog,
			courses: [
				...catalog.courses,
				{
					id: "soon_course",
					title: "Soon Course",
					description: "Coming soon",
					waitlist: true,
				},
			],
		};
		const { api, bot } = setup(undefined, waitlistCatalog);
		await bot.handle(msg(CUSTOMER, "/start soon_course"));
		await bot.handle(cb(CUSTOMER, "wait:soon_course"));
		expect(api.to(ADMIN)).toHaveLength(1);
	});

	it("core IBAN checkout charges 1490 UAH and /grant core sends web_app access", async () => {
		const { api, bot, store } = setup();
		await bot.handle(msg(CUSTOMER, "/start core"));
		const customerCard = api.to(CUSTOMER).at(-1)!;
		expect(customerCard.kb?.inline_keyboard[0][0].web_app?.url).toBe("https://app.coachliz.fitness");
		expect(customerCard.kb?.inline_keyboard[1][0].callback_data).toBe("buy:core");

		await bot.handle(cb(CUSTOMER, "buy:core"));
		const order = (await store.openOrder(CUSTOMER, "core", "iban"))!;
		expect(order.amount_kop).toBe(149000);

		await bot.handle(msg(ADMIN, `/grant ${CUSTOMER} core`));
		expect(await store.hasAccess(CUSTOMER, "core")).toBe(true);
		const customerMsg = api.to(CUSTOMER).at(-1)!;
		expect(customerMsg.kb?.inline_keyboard[0][0].web_app?.url).toBe("https://app.coachliz.fitness");
		expect(api.invites).toHaveLength(0);
	});
});

describe("automatic payments", () => {
	it("buy -> invoice -> paid webhook grants access exactly once", async () => {
		const pay = new FakePay();
		const { api, bot, store } = setup(pay);

		await bot.handle(cb(CUSTOMER, "c:pilates"));
		expect(api.last().kb!.inline_keyboard[1][0].callback_data).toBe("buy:pilates");

		await bot.handle(cb(CUSTOMER, "buy:pilates"));
		expect(pay.orders).toHaveLength(1);
		const o = pay.orders[0];
		expect(o.amountKop).toBe(99000);
		expect(api.last().kb!.inline_keyboard[0][0].url).toBe(`https://pay.test/${o.id}`);

		await expect(
			bot.onPayment({ orderId: o.id, ref: "", status: "paid", amountKop: 1 }),
		).rejects.toThrow(/amount/);
		expect(await store.hasAccess(CUSTOMER, "pilates")).toBe(false);

		const ev = { orderId: o.id, ref: `ref-${o.id}`, status: "paid" as const, amountKop: 99000 };
		await bot.onPayment(ev);
		await bot.onPayment(ev); // providers retry webhooks
		expect(await store.hasAccess(CUSTOMER, "pilates")).toBe(true);
		expect(api.invites).toHaveLength(1);
		const saved = await store.order(o.id);
		expect(saved?.status).toBe("paid");
		expect(saved?.ref).toBe(`ref-${o.id}`);
		expect(api.to(ADMIN).at(-1)?.text).toContain("Оплата");

		// a late "failed" must not undo a paid order
		await bot.onPayment({ ...ev, status: "failed" });
		expect((await store.order(o.id))?.status).toBe("paid");
	});

	it("failed payment offers a retry", async () => {
		const pay = new FakePay();
		const { api, bot, store } = setup(pay);
		await bot.handle(cb(CUSTOMER, "buy:pilates"));
		await bot.onPayment({ orderId: pay.orders[0].id, ref: "", status: "failed", amountKop: 0 });
		expect(await store.hasAccess(CUSTOMER, "pilates")).toBe(false);
		expect(api.last().kb!.inline_keyboard[0][0].callback_data).toBe("buy:pilates");
	});

	it("unknown order is rejected", async () => {
		const { bot } = setup(new FakePay());
		await expect(
			bot.onPayment({ orderId: "nope", ref: "", status: "paid", amountKop: 1 }),
		).rejects.toThrow(/unknown order/);
	});
});
