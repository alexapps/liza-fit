// Worker entry: Telegram webhook, payment webhooks, setup and a daily self-check.
//
//   POST /tg/webhook              Telegram updates (X-Telegram-Bot-Api-Secret-Token)
//   POST /tg/setup                register webhook + command menu (X-Setup-Secret = TG_WEBHOOK_SECRET)
//   POST /pay/<provider>/webhook  acquiring callbacks (verified by the provider class)
//   GET  /pay                     online training payment, the customer enters the sum (?sum=450)
//   GET  /pay/iban/<order>        QR code and bank details for a manual payment
//   GET  /pay/sandbox/checkout    fake payment page (PAYMENT_PROVIDER=sandbox only)
//   GET  /healthz

import { env } from "cloudflare:workers";
import { Bot } from "./bot.ts";
import { catalog, courseById, txt } from "./catalog.ts";
import { LANGS, DEFAULT_LANG } from "./i18n.ts";
import { timingSafeEqual } from "./payment/crypto.ts";
import { IBAN_PROVIDER, ibanPage, trainingPage } from "./payment/iban.ts";
import { Monobank } from "./payment/monobank.ts";
import { Sandbox } from "./payment/sandbox.ts";
import { BadSignature, type PaymentProvider } from "./payment/types.ts";
import { Store } from "./store.ts";
import { type BotApi, TelegramApi, type Update } from "./telegram.ts";

/** MONO_TOKEN is an optional secret, so it isn't in the generated Env type. */
type BotEnv = typeof env & { MONO_TOKEN?: string };

export function publicUrl(e: BotEnv) {
	return e.PUBLIC_URL.replace(/\/+$/, "");
}

export function paymentProvider(e: BotEnv = env): PaymentProvider | undefined {
	switch (e.PAYMENT_PROVIDER) {
		case "":
			return undefined;
		case "sandbox":
			return new Sandbox(publicUrl(e), `${e.TG_WEBHOOK_SECRET}:sandbox`);
		case "monobank":
			if (!e.MONO_TOKEN) throw new Error("PAYMENT_PROVIDER=monobank needs the MONO_TOKEN secret");
			return new Monobank({
				token: e.MONO_TOKEN,
				webhookUrl: `${publicUrl(e)}/pay/monobank/webhook`,
				redirectUrl: `https://t.me/${e.BOT_USERNAME}`,
			});
		default:
			throw new Error(`unknown PAYMENT_PROVIDER "${e.PAYMENT_PROVIDER}"`);
	}
}

export function makeBot(e: BotEnv, api: BotApi = new TelegramApi(e.BOT_TOKEN)) {
	return new Bot({
		api,
		store: new Store(e.DB),
		catalog,
		admins: e.ADMIN_IDS.split(",")
			.map((s) => Number(s.trim()))
			.filter((n) => Number.isSafeInteger(n) && n > 0),
		pay: paymentProvider(e),
		publicUrl: publicUrl(e),
	});
}

/** Registers the webhook and the localized "/" menu. */
async function setup(e: BotEnv) {
	const tg = new TelegramApi(e.BOT_TOKEN);
	const url = `${publicUrl(e)}/tg/webhook`;
	const info = await tg.getWebhookInfo();
	if (info.url !== url) await tg.setWebhook(url, e.TG_WEBHOOK_SECRET);
	for (const l of LANGS) await tg.setCommands(Bot.commands(l), l === DEFAULT_LANG ? "" : l);
	return {
		webhook: url,
		previous: info.url,
		pending: info.pending_update_count,
		lastError: info.last_error_message ?? null,
	};
}

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data, null, 2), {
		status,
		headers: { "content-type": "application/json" },
	});

export default {
	async fetch(req, _env, ctx) {
		const url = new URL(req.url);
		const path = url.pathname;
		const method = req.method;

		if (method === "GET" && path === "/healthz") return new Response("ok");

		if (method === "POST" && path === "/tg/webhook") {
			if (
				!timingSafeEqual(
					req.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "",
					env.TG_WEBHOOK_SECRET,
				)
			) {
				return new Response("forbidden", { status: 403 });
			}
			const update = (await req.json()) as Update;
			// Answer Telegram right away; finish the work in the background.
			ctx.waitUntil(makeBot(env).handle(update));
			return new Response("ok");
		}

		if (method === "POST" && path === "/tg/setup") {
			if (!timingSafeEqual(req.headers.get("X-Setup-Secret") ?? "", env.TG_WEBHOOK_SECRET)) {
				return new Response("forbidden", { status: 403 });
			}
			return json(await setup(env));
		}

		const pay = path.match(/^\/pay\/([a-z]+)\/webhook$/);
		if (method === "POST" && pay) {
			const provider = paymentProvider(env);
			if (!provider || provider.name !== pay[1]) return new Response("not found", { status: 404 });
			let ev;
			try {
				ev = await provider.parseWebhook(req);
			} catch (e) {
				console.log(`payment webhook: ${e}`);
				return new Response("bad webhook", { status: e instanceof BadSignature ? 401 : 400 });
			}
			try {
				await makeBot(env).onPayment(ev);
			} catch (e) {
				console.log(`payment ${ev.orderId}: ${e}`);
				return new Response("error", { status: 500 }); // provider will retry
			}
			if (provider.name === "sandbox") {
				return new Response(
					`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;text-align:center;margin-top:60px"><h2>${ev.status === "paid" ? "✅ Оплачено" : "❌ Не оплачено"}</h2><a href="https://t.me/${env.BOT_USERNAME}">Повернутись у Telegram</a></body>`,
					{ headers: { "content-type": "text/html; charset=utf-8" } },
				);
			}
			return new Response("ok");
		}

		if (method === "GET" && path === "/pay" && catalog.iban) {
			return trainingPage({
				account: catalog.iban,
				sum: url.searchParams.get("sum") ?? "",
				lang: url.searchParams.get("lang") ?? DEFAULT_LANG,
				contactUrl: catalog.personal_url,
				pageUrl: `${publicUrl(env)}${path}`,
				userAgent: req.headers.get("user-agent") ?? "",
			});
		}

		const iban = path.match(/^\/pay\/iban\/([\w-]+)$/);
		if (method === "GET" && iban && catalog.iban) {
			const order = await new Store(env.DB).order(iban[1]);
			const course = order && courseById(catalog, order.course_id);
			if (!order || !course || order.provider !== IBAN_PROVIDER || order.status !== "pending")
				return new Response("not found", { status: 404 });
			return ibanPage({
				account: catalog.iban,
				order,
				title: txt(course.title, DEFAULT_LANG, DEFAULT_LANG),
				lang: url.searchParams.get("lang") ?? DEFAULT_LANG,
				botUrl: `https://t.me/${env.BOT_USERNAME}`,
				pageUrl: `${publicUrl(env)}${path}`,
				userAgent: req.headers.get("user-agent") ?? "",
			});
		}

		if (
			method === "GET" &&
			path === "/pay/sandbox/checkout" &&
			env.PAYMENT_PROVIDER === "sandbox"
		) {
			return Sandbox.checkoutPage(url);
		}

		return new Response("not found", { status: 404 });
	},

	async scheduled(_ctrl, _env, ctx) {
		ctx.waitUntil(
			setup(env).then(
				(r) => console.log(`setup: ${JSON.stringify(r)}`),
				(e) => console.log(`setup failed: ${e}`),
			),
		);
	},
} satisfies ExportedHandler;
