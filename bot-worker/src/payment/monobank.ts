// monobank acquiring ("Плата від monobank"). Docs: https://api.monobank.ua/docs/acquiring.html
// Not yet verified against a live merchant: test with a test token first.

import { b64decode, derToRaw } from "./crypto.ts";
import {
	BadSignature,
	type Invoice,
	type PaymentEvent,
	type PaymentOrder,
	type PaymentProvider,
} from "./types.ts";

let cachedKey: CryptoKey | null = null; // per isolate

export class Monobank implements PaymentProvider {
	name = "monobank";

	constructor(
		private opts: {
			token: string;
			webhookUrl: string;
			redirectUrl: string;
			base?: string;
			fetch?: typeof fetch;
		},
	) {}

	private async api<T>(method: string, path: string, body?: unknown): Promise<T> {
		const f = this.opts.fetch ?? fetch;
		const res = await f((this.opts.base ?? "https://api.monobank.ua") + path, {
			method,
			headers: { "X-Token": this.opts.token, "content-type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		const text = await res.text();
		if (!res.ok) throw new Error(`monobank ${path}: HTTP ${res.status}: ${text}`);
		return JSON.parse(text) as T;
	}

	async createInvoice(o: PaymentOrder): Promise<Invoice> {
		const r = await this.api<{ invoiceId: string; pageUrl: string }>(
			"POST",
			"/api/merchant/invoice/create",
			{
				amount: o.amountKop,
				ccy: 980,
				merchantPaymInfo: { reference: o.id, destination: o.description },
				redirectUrl: this.opts.redirectUrl,
				webHookUrl: this.opts.webhookUrl,
				validity: 24 * 3600,
			},
		);
		return { url: r.pageUrl, ref: r.invoiceId };
	}

	private async key(refresh: boolean) {
		if (cachedKey && !refresh) return cachedKey;
		const { key } = await this.api<{ key: string }>("GET", "/api/merchant/pubkey");
		const pem = new TextDecoder().decode(b64decode(key));
		const der = b64decode(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""));
		cachedKey = await crypto.subtle.importKey(
			"spki",
			der,
			{ name: "ECDSA", namedCurve: "P-256" },
			false,
			["verify"],
		);
		return cachedKey;
	}

	async parseWebhook(req: Request): Promise<PaymentEvent> {
		const body = new Uint8Array(await req.arrayBuffer());
		let sig: Uint8Array;
		try {
			sig = derToRaw(b64decode(req.headers.get("X-Sign") ?? ""));
		} catch {
			throw new BadSignature();
		}
		const verify = async (refresh: boolean) =>
			crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, await this.key(refresh), sig, body);
		// monobank may rotate the key: refetch once on failure.
		if (!(await verify(false)) && !(await verify(true))) throw new BadSignature();

		const p = JSON.parse(new TextDecoder().decode(body)) as {
			invoiceId: string;
			status: string;
			amount: number;
			reference: string;
		};
		const status =
			p.status === "success"
				? "paid"
				: p.status === "failure" || p.status === "expired"
					? "failed"
					: p.status === "reversed"
						? "refunded"
						: "pending";
		return { orderId: p.reference, ref: p.invoiceId, status, amountKop: p.amount };
	}
}

/** For tests only. */
export function resetMonobankKeyCache() {
	cachedKey = null;
}
