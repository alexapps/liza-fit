// Fake acquirer for testing: no bank, no money. Its "payment page" is served by
// this Worker. Each link carries an HMAC of order+amount, so amounts can't be
// edited and orders can't be invented. Anyone holding the link can "pay" —
// never enable sandbox on the production bot.

import { hmacHex, timingSafeEqual } from "./crypto.ts";
import {
	BadSignature,
	type Invoice,
	type PaymentEvent,
	type PaymentOrder,
	type PaymentProvider,
} from "./types.ts";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export class Sandbox implements PaymentProvider {
	name = "sandbox";

	constructor(
		private origin: string,
		private secret: string,
	) {}

	private sign(order: string, amount: string) {
		return hmacHex(this.secret, `sandbox:${order}:${amount}`);
	}

	async createInvoice(o: PaymentOrder): Promise<Invoice> {
		const amount = String(o.amountKop);
		const q = new URLSearchParams({
			order: o.id,
			amount,
			desc: o.description,
			sig: await this.sign(o.id, amount),
		});
		return { url: `${this.origin}/pay/sandbox/checkout?${q}`, ref: `sbx-${o.id}` };
	}

	async parseWebhook(req: Request): Promise<PaymentEvent> {
		const f = await req.formData();
		const order = String(f.get("order") ?? "");
		const amount = String(f.get("amount") ?? "");
		if (!timingSafeEqual(String(f.get("sig") ?? ""), await this.sign(order, amount)))
			throw new BadSignature();
		return {
			orderId: order,
			ref: `sbx-${order}`,
			status: f.get("result") === "success" ? "paid" : "failed",
			amountKop: Number(amount),
		};
	}

	static checkoutPage(url: URL) {
		const q = url.searchParams;
		const amount = Number(q.get("amount") ?? 0);
		const hidden = ["order", "amount", "sig"]
			.map((k) => `<input type="hidden" name="${k}" value="${esc(q.get(k) ?? "")}">`)
			.join("");
		return new Response(
			`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<body style="font-family:sans-serif;max-width:420px;margin:40px auto;padding:0 16px">
<h2>🧪 Тестова оплата</h2><p>${esc(q.get("desc") ?? "")}</p><p><b>${(amount / 100).toFixed(2)} грн</b></p>
<form method="post" action="/pay/sandbox/webhook">${hidden}
<button name="result" value="success" style="font-size:18px;padding:12px 20px">✅ Оплатити</button>
<button name="result" value="failure" style="font-size:18px;padding:12px 20px">❌ Відмова</button>
</form></body>`,
			{ headers: { "content-type": "text/html; charset=utf-8" } },
		);
	}
}
