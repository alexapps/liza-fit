import { describe, expect, it } from "vite-plus/test";
import { derToRaw } from "../src/payment/crypto.ts";
import { Monobank, resetMonobankKeyCache } from "../src/payment/monobank.ts";
import { Sandbox } from "../src/payment/sandbox.ts";
import { BadSignature } from "../src/payment/types.ts";

const b64 = (b: ArrayBuffer | Uint8Array) =>
	btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));

/** raw r||s -> DER, the way monobank sends signatures. */
function rawToDer(raw: Uint8Array) {
	const int = (b: Uint8Array) => {
		let i = 0;
		while (i < b.length - 1 && b[i] === 0) i++;
		let v = b.subarray(i);
		if (v[0] & 0x80) v = Uint8Array.of(0, ...v);
		return Uint8Array.of(0x02, v.length, ...v);
	};
	const r = int(raw.subarray(0, 32));
	const s = int(raw.subarray(32));
	return Uint8Array.of(0x30, r.length + s.length, ...r, ...s);
}

describe("monobank", () => {
	it("creates invoices and verifies webhook signatures", async () => {
		resetMonobankKeyCache();
		const keys = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
			"sign",
			"verify",
		])) as CryptoKeyPair;
		const spki = (await crypto.subtle.exportKey("spki", keys.publicKey)) as ArrayBuffer;
		const pem = `-----BEGIN PUBLIC KEY-----\n${b64(spki)}\n-----END PUBLIC KEY-----\n`;
		let invoiceReq: any;
		const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			if ((init?.headers as Record<string, string>)["X-Token"] !== "TOKEN")
				return new Response("", { status: 403 });
			if (url.endsWith("/api/merchant/pubkey")) return Response.json({ key: btoa(pem) });
			if (url.endsWith("/api/merchant/invoice/create")) {
				invoiceReq = JSON.parse(String(init?.body));
				return Response.json({ invoiceId: "inv1", pageUrl: "https://pay.mbnk.biz/inv1" });
			}
			return new Response("", { status: 404 });
		}) as typeof fetch;

		const m = new Monobank({
			token: "TOKEN",
			webhookUrl: "https://x/pay/monobank/webhook",
			redirectUrl: "https://t.me/bot",
			fetch: fakeFetch,
		});
		const inv = await m.createInvoice({
			id: "o1",
			userId: 1,
			courseId: "pilates",
			amountKop: 99000,
			description: "Pilates",
		});
		expect(inv).toEqual({ url: "https://pay.mbnk.biz/inv1", ref: "inv1" });
		expect(invoiceReq).toMatchObject({
			amount: 99000,
			ccy: 980,
			merchantPaymInfo: { reference: "o1" },
		});

		const body = `{"invoiceId":"inv1","status":"success","amount":99000,"ccy":980,"reference":"o1"}`;
		const raw = new Uint8Array(
			await crypto.subtle.sign(
				{ name: "ECDSA", hash: "SHA-256" },
				keys.privateKey,
				new TextEncoder().encode(body),
			),
		);
		const sign = b64(rawToDer(raw));
		const req = (b: string) =>
			new Request("https://x/", { method: "POST", body: b, headers: { "X-Sign": sign } });

		expect(await m.parseWebhook(req(body))).toEqual({
			orderId: "o1",
			ref: "inv1",
			status: "paid",
			amountKop: 99000,
		});
		await expect(m.parseWebhook(req(body.replace("99000", "1")))).rejects.toBeInstanceOf(
			BadSignature,
		);
	});

	it("derToRaw handles short and padded integers", () => {
		const raw = new Uint8Array(64);
		raw[31] = 5; // r = 5 (short)
		raw[32] = 0x80; // s with high bit (DER-padded)
		expect(derToRaw(rawToDer(raw))).toEqual(raw);
	});
});

describe("sandbox", () => {
	it("signs order and amount; forged or edited webhooks fail", async () => {
		const s = new Sandbox("https://bot.example", "secret");
		const inv = await s.createInvoice({
			id: "o2",
			userId: 1,
			courseId: "x",
			amountKop: 79000,
			description: "d",
		});
		const q = new URL(inv.url).searchParams;
		const post = (fields: Record<string, string>) => {
			const f = new FormData();
			for (const [k, v] of Object.entries(fields)) f.set(k, v);
			return s.parseWebhook(new Request("https://x/", { method: "POST", body: f }));
		};
		const ok = { order: "o2", amount: "79000", sig: q.get("sig")!, result: "success" };
		expect(await post(ok)).toMatchObject({ orderId: "o2", status: "paid", amountKop: 79000 });
		await expect(post({ ...ok, amount: "100" })).rejects.toBeInstanceOf(BadSignature);
		await expect(post({ ...ok, sig: "0".repeat(64) })).rejects.toBeInstanceOf(BadSignature);
	});
});
