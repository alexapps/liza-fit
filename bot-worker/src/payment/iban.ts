// Direct IBAN payments with the NBU payment link / QR, format 003
// (NBU resolution No. 97 of 19.08.2025, annex 4):
// https://zakon.rada.gov.ua/laws/show/v0097500-25
//
// The link opens the customer's bank app with the recipient, amount and purpose
// filled in. The bank does not notify us: an admin confirms each payment.

import qrcode from "qrcode-generator";
import type { Order } from "../store.ts";

export const IBAN_PROVIDER = "iban";
const START_CODE = "https://qr.bank.gov.ua/";
const MAX_LINK_BYTES = 507;

export interface IbanAccount {
	recipient: string;
	iban: string;
	code: string; // РНОКПП / ЄДРПОУ
}

/** ISO 13616 checksum, so a typo in the catalog can't send money elsewhere. */
export function validIban(iban: string) {
	if (!/^UA\d{27}$/.test(iban)) return false;
	const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) =>
		String(c.charCodeAt(0) - 55),
	);
	return BigInt(digits) % 97n === 1n;
}

/** Short number the customer and the admin see in the bank statement. */
export const orderNo = (o: Pick<Order, "id">) => o.id.split("-").pop()!.slice(0, 6).toUpperCase();

export const purpose = (courseTitle: string, o: Pick<Order, "id">) =>
	`Оплата за онлайн-курс ${courseTitle}, замовлення №${orderNo(o)}, без ПДВ`;

export function nbuLink(a: IbanAccount, amountKop: number, purposeText: string) {
	// Shortest amount form: UAH990, or UAH990.50 when there are kopiyky.
	const amount = amountKop % 100 ? (amountKop / 100).toFixed(2) : String(amountKop / 100);
	const data = [
		"BCD",
		"003",
		"1", // UTF-8
		"XCT", // instant or regular transfer
		"", // reserved
		a.recipient,
		a.iban,
		`UAH${amount}`,
		a.code,
		"SUPP/SUPP", // ISO 20022 category / purpose
		"", // reference
		purposeText,
		"", // display text
		"FFFF", // the payer can't edit any field
		"", // valid until
		"", // created at
		"", // signature (reserved)
	].join("\n");
	const bin = String.fromCharCode(...new TextEncoder().encode(data));
	const link =
		START_CODE + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	if (link.length > MAX_LINK_BYTES) throw new Error(`NBU link is too long: ${link.length}`);
	return link;
}

/** QR with the hryvnia sign in a white circle, as the NBU rules require. */
export function qrSvg(link: string) {
	const make = (version: number) => {
		const q = qrcode(version as Parameters<typeof qrcode>[0], "M");
		q.addData(link, "Byte");
		q.make();
		return q;
	};
	let q = make(0);
	if (q.getModuleCount() < 57) q = make(10); // the rules start at version 10
	const n = q.getModuleCount();
	const version = (n - 17) / 4;
	const circle =
		version <= 10 ? 17 : version <= 12 ? 19 : version <= 13 ? 21 : version <= 15 ? 23 : 25;
	let path = "";
	for (let y = 0; y < n; y++)
		for (let x = 0; x < n; x++) if (q.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
	const c = n / 2;
	const r = (circle - 4) / 2;
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${n + 8} ${n + 8}" role="img" aria-label="QR"><rect x="-4" y="-4" width="${n + 8}" height="${n + 8}" fill="#fff"/><path d="${path}" fill="#000" shape-rendering="crispEdges"/><circle cx="${c}" cy="${c}" r="${circle / 2}" fill="#fff"/><circle cx="${c}" cy="${c}" r="${r}" fill="#000"/><text x="${c}" y="${c}" fill="#fff" font-family="Arial,sans-serif" font-weight="700" font-size="${r * 1.5}" text-anchor="middle" dominant-baseline="central">₴</text></svg>`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const PAGE = {
	uk: {
		pay: "Відкрити застосунок банку",
		scan: "Або відскануй QR-код у застосунку банку",
		manual: "Або скопіюй реквізити",
		recipient: "Отримувач",
		code: "РНОКПП",
		amount: "Сума, грн",
		purpose: "Призначення платежу",
		copy: "Копіювати",
		copied: "Скопійовано",
		after: "Після оплати повернись у бот і натисни «Я оплатила».",
		back: "Повернутись у бот",
	},
	en: {
		pay: "Open my bank app",
		scan: "Or scan the QR code in your bank app",
		manual: "Or copy the details",
		recipient: "Recipient",
		code: "Tax number",
		amount: "Amount, UAH",
		purpose: "Payment purpose",
		copy: "Copy",
		copied: "Copied",
		after: "After paying, return to the bot and tap “I've paid”.",
		back: "Back to the bot",
	},
	ru: {
		pay: "Открыть приложение банка",
		scan: "Или отсканируй QR-код в приложении банка",
		manual: "Или скопируй реквизиты",
		recipient: "Получатель",
		code: "РНОКПП",
		amount: "Сумма, грн",
		purpose: "Назначение платежа",
		copy: "Копировать",
		copied: "Скопировано",
		after: "После оплаты вернись в бот и нажми «Я оплатила».",
		back: "Вернуться в бот",
	},
};

export function ibanPage(o: {
	account: IbanAccount;
	order: Order;
	title: string;
	lang: string;
	botUrl: string;
}) {
	const s = PAGE[o.lang as keyof typeof PAGE] ?? PAGE.uk;
	const text = purpose(o.title, o.order);
	const link = nbuLink(o.account, o.order.amount_kop, text);
	const sum = String(o.order.amount_kop / 100);
	const row = (label: string, value: string) =>
		`<div class="row"><div><small>${label}</small><b>${esc(value)}</b></div><button type="button" data-v="${esc(value)}">${s.copy}</button></div>`;
	return new Response(
		`<!doctype html><html lang="${PAGE[o.lang as keyof typeof PAGE] ? o.lang : "uk"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(o.title)}</title>
<style>*{box-sizing:border-box}body{margin:0;background:#17110f;color:#fff8ef;font:16px/1.4 system-ui,sans-serif}main{max-width:440px;margin:auto;padding:24px 16px 40px}h1{font-size:24px;margin:0}.sum{font-size:34px;font-weight:800;margin:4px 0 20px}.pay{display:block;background:#ef4038;color:#fff;text-align:center;padding:16px;border-radius:14px;font-weight:700;text-decoration:none}h2{font-size:16px;margin:28px 0 12px}svg{display:block;width:100%;max-width:340px;margin:auto;border-radius:14px}.row{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid #ffffff22}small{display:block;opacity:.7}b{overflow-wrap:anywhere}button{flex:none;background:#ffffff1a;color:inherit;border:0;border-radius:10px;padding:10px 12px;font:inherit;font-size:14px}a{color:inherit}</style>
<main><h1>${esc(o.title)}</h1><div class="sum">${sum} ₴</div>
<a class="pay" href="${link}">${s.pay}</a>
<h2>${s.scan}</h2>${qrSvg(link)}
<h2>${s.manual}</h2>${row(s.recipient, o.account.recipient)}${row("IBAN", o.account.iban)}${row(s.code, o.account.code)}${row(s.amount, sum)}${row(s.purpose, text)}
<p>${s.after}</p><p><a href="${esc(o.botUrl)}">${s.back}</a></p></main>
<script>document.querySelectorAll("button[data-v]").forEach(b=>b.onclick=async()=>{await navigator.clipboard.writeText(b.dataset.v);b.textContent="${s.copied}";setTimeout(()=>b.textContent="${s.copy}",1500)})</script></html>`,
		{
			headers: {
				"content-type": "text/html; charset=utf-8",
				"cache-control": "no-store",
				"referrer-policy": "no-referrer",
			},
		},
	);
}
