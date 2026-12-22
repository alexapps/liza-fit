import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { keysOf, LANGS } from "../src/i18n.ts";
import { Store } from "../src/store.ts";
import { freshDb } from "./helpers.ts";

beforeEach(freshDb);

describe("http", () => {
	it("health check", async () => {
		const r = await SELF.fetch("https://bot.example/healthz");
		expect(await r.text()).toBe("ok");
	});

	it("telegram webhook and setup require the secret", async () => {
		for (const path of ["/tg/webhook", "/tg/setup"]) {
			const r = await SELF.fetch(`https://bot.example${path}`, { method: "POST", body: "{}" });
			expect(r.status).toBe(403);
		}
	});

	it("sandbox: checkout page and signed webhook grant access", async () => {
		const store = new Store(env.DB);
		const order = await store.newOrder(42, "bodypump", 79000, "sandbox");
		// Build the invoice the same way the bot does.
		const { Sandbox } = await import("../src/payment/sandbox.ts");
		const inv = await new Sandbox(env.PUBLIC_URL, `${env.TG_WEBHOOK_SECRET}:sandbox`).createInvoice(
			{
				id: order.id,
				userId: 42,
				courseId: "bodypump",
				amountKop: 79000,
				description: "Power Sculpt",
			},
		);
		const page = await SELF.fetch(inv.url.replace(env.PUBLIC_URL, "https://bot.example"));
		expect(await page.text()).toContain("790.00 грн");

		const q = new URL(inv.url).searchParams;
		const form = (sig: string) => {
			const f = new FormData();
			f.set("order", order.id);
			f.set("amount", "79000");
			f.set("sig", sig);
			f.set("result", "success");
			return f;
		};
		const bad = await SELF.fetch("https://bot.example/pay/sandbox/webhook", {
			method: "POST",
			body: form("0".repeat(64)),
		});
		expect(bad.status).toBe(401);
		// The real Telegram API is unreachable in tests, so sending the invite fails,
		// but access must already be stored and the admin warned.
		const good = await SELF.fetch("https://bot.example/pay/sandbox/webhook", {
			method: "POST",
			body: form(q.get("sig")!),
		});
		expect(good.status).toBe(200);
		expect(await store.hasAccess(42, "bodypump")).toBe(true);
		expect((await store.order(order.id))?.status).toBe("paid");
	});

	it("IBAN page shows the QR for an open order only", async () => {
		const store = new Store(env.DB);
		const o = await store.newOrder(42, "pilates", 99000, "iban");
		const url = `https://bot.example/pay/iban/${o.id}`;
		const html = await (await SELF.fetch(`${url}?lang=en`)).text();
		expect(html).toContain("<svg");
		expect(html).toContain("UA133220010000026008380136378");
		expect(html).toContain("Open my bank app");
		await store.setOrderStatus(o.id, "paid");
		expect((await SELF.fetch(url)).status).toBe(404);
		const other = await store.newOrder(42, "pilates", 99000, "sandbox");
		expect((await SELF.fetch(`https://bot.example/pay/iban/${other.id}`)).status).toBe(404);
	});

	it("other providers' webhooks are 404 while sandbox is active", async () => {
		const r = await SELF.fetch("https://bot.example/pay/monobank/webhook", {
			method: "POST",
			body: "{}",
		});
		expect(r.status).toBe(404);
	});
});

describe("i18n", () => {
	it("all locales have the same keys", () => {
		for (const l of LANGS) expect(keysOf(l)).toEqual(keysOf("uk"));
	});
});
