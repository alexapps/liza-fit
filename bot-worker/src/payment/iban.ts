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
const START_CODE_002 = "https://bank.gov.ua/qr/";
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
	return encodeLink(START_CODE, [
		"BCD",
		"003",
		"1", // UTF-8
		"XCT", // instant or regular transfer
		"", // reserved
		a.recipient,
		a.iban,
		uah(amountKop),
		a.code,
		"SUPP/SUPP", // ISO 20022 category / purpose
		"", // reference
		purposeText,
		"", // display text
		"FFFF", // the payer can't edit any field
		"", // valid until
		"", // created at
		"", // signature (reserved)
	]);
}

/** The previous format, for banks that don't accept 003 yet. */
export function nbuLink002(a: IbanAccount, amountKop: number, purposeText: string) {
	return encodeLink(START_CODE_002, [
		"BCD",
		"002",
		"1", // UTF-8
		"UCT",
		"", // reserved
		a.recipient,
		a.iban,
		uah(amountKop),
		a.code,
		"", // reserved
		"", // reserved
		purposeText,
		"", // display text
	]);
}

/** Shortest amount form: UAH990, or UAH990.50 when there are kopiyky. */
const uah = (kop: number) => `UAH${kop % 100 ? (kop / 100).toFixed(2) : kop / 100}`;

function encodeLink(startCode: string, fields: string[]) {
	const bin = String.fromCharCode(...new TextEncoder().encode(fields.join("\n")));
	const link =
		startCode + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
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

/**
 * "Pay with <bank>" links. Telegram opens the common qr.bank.gov.ua link in its
 * own browser instead of a bank app, so the page links to each app directly:
 * iOS by the bank's own address, Android by an intent for the app's package.
 *
 * ПУМБ, А-Банк and ОТП were removed: their links didn't open on a real phone.
 * Ощадбанк has no such link and doesn't read NBU codes: the page sends its
 * customers to the copyable details.
 */
export const BANKS: { name: string; ios?: string; android: string; v002?: boolean }[] = [
	{ name: "monobank", ios: "https://mbnk.app/qr/", android: "com.ftband.mono" },
	{
		name: "Приват24",
		ios: "https://www.privat24.ua/rd/send_qr/nbu/",
		android: "ua.privatbank.ap24",
	},
	{
		name: "Райффайзен",
		ios: "https://my-raif.apps.raiffeisen.ua/qr?payload=",
		android: "ua.raiffeisen.myraif",
	},
	{
		name: "УкрСиббанк",
		ios: "com.ukrsibbank.ukrsibonline.new://bank.gov.ua/qr/",
		android: "com.ukrsibbank.uso.android",
		v002: true, // reported to reject format 003 as an invalid code
	},
	{ name: "Sense Bank", android: "ua.alfabank.mobile.android" }, // no direct iOS link
];

export function bankLinks(
	links: { v003: string; v002: string },
	os: "ios" | "android",
	fallback: string,
) {
	return BANKS.flatMap((b) => {
		const link = b.v002 ? links.v002 : links.v003;
		if (os === "android")
			return [{ name: b.name, url: androidIntent(link, fallback, b.android) }];
		const data = link.slice((b.v002 ? START_CODE_002 : START_CODE).length);
		return b.ios ? [{ name: b.name, url: b.ios + data }] : [];
	});
}

/** Without a package Android offers every installed bank app. */
function androidIntent(link: string, fallback: string, pkg?: string) {
	return `${link.replace("https://", "intent://")}#Intent;scheme=https;${pkg ? `package=${pkg};` : ""}S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
}

const PAGE = {
	uk: {
		choose: "Обери свій банк",
		filled: "Сума та реквізити заповняться самі — залишиться підтвердити переказ.",
		other: "Інший банк",
		oschad: "Ощадбанк — за реквізитами",
		stuck:
			"Банк не відкрився? Натисни меню браузера (⋯ або ⋮), обери «Відкрити в Safari / Chrome» і спробуй ще раз. Або скопіюй реквізити нижче.",
		scan: "Відскануй QR-код у застосунку банку",
		scanOther: "QR-код для оплати з іншого телефона",
		manual: "Або скопіюй реквізити",
		recipient: "Отримувач",
		code: "РНОКПП",
		amount: "Сума, грн",
		purpose: "Призначення платежу",
		copy: "Копіювати",
		copied: "Скопійовано",
		after: "Після оплати повернись у бот і натисни «Я оплатила».",
		back: "Повернутись у бот",
		tTitle: "Оплата онлайн-тренування",
		tCoach: "Тренер Ліза Іванченко",
		tSum: "Введи суму, грн",
		tNext: "Далі",
		tChange: "Змінити",
		tBad: "Введи суму від 1 до 100 000 грн, наприклад 450.",
		tAfter: "Після оплати надішли Лізі квитанцію.",
		tBack: "Написати Лізі",
	},
	en: {
		choose: "Choose your bank",
		filled: "The amount and details are filled in for you — just confirm the transfer.",
		other: "Another Ukrainian bank",
		oschad: "Oschadbank — copy the details",
		stuck:
			"Bank app didn't open? Tap the browser menu (⋯ or ⋮), choose “Open in Safari / Chrome” and try again. Or copy the details below.",
		scan: "Scan the QR code in your bank app",
		scanOther: "QR code to pay from another phone",
		manual: "Or copy the details",
		recipient: "Recipient",
		code: "Tax number",
		amount: "Amount, UAH",
		purpose: "Payment purpose",
		copy: "Copy",
		copied: "Copied",
		after: "After paying, return to the bot and tap “I've paid”.",
		back: "Back to the bot",
		tTitle: "Online training payment",
		tCoach: "Coach Liza Ivanchenko",
		tSum: "Enter the amount, UAH",
		tNext: "Continue",
		tChange: "Change",
		tBad: "Enter an amount from 1 to 100,000 UAH, for example 450.",
		tAfter: "After paying, send Liza the receipt.",
		tBack: "Message Liza",
	},
	ru: {
		choose: "Выбери свой банк",
		filled: "Сумма и реквизиты заполнятся сами — останется подтвердить перевод.",
		other: "Другой банк",
		oschad: "Ощадбанк — по реквизитам",
		stuck:
			"Банк не открылся? Нажми меню браузера (⋯ или ⋮), выбери «Открыть в Safari / Chrome» и попробуй ещё раз. Или скопируй реквизиты ниже.",
		scan: "Отсканируй QR-код в приложении банка",
		scanOther: "QR-код для оплаты с другого телефона",
		manual: "Или скопируй реквизиты",
		recipient: "Получатель",
		code: "РНОКПП",
		amount: "Сумма, грн",
		purpose: "Назначение платежа",
		copy: "Копировать",
		copied: "Скопировано",
		after: "После оплаты вернись в бот и нажми «Я оплатила».",
		back: "Вернуться в бот",
		tTitle: "Оплата онлайн-тренировки",
		tCoach: "Тренер Лиза Иванченко",
		tSum: "Введи сумму, грн",
		tNext: "Далее",
		tChange: "Изменить",
		tBad: "Введи сумму от 1 до 100 000 грн, например 450.",
		tAfter: "После оплаты отправь Лизе квитанцию.",
		tBack: "Написать Лизе",
	},
};

type Lang = keyof typeof PAGE;
const pageLang = (l: string): Lang => (Object.hasOwn(PAGE, l) ? (l as Lang) : "uk");

/** Payment page for one course order. */
export function ibanPage(o: {
	account: IbanAccount;
	order: Order;
	title: string;
	lang: string;
	botUrl: string;
	pageUrl: string;
	userAgent: string;
}) {
	const lang = pageLang(o.lang);
	const s = PAGE[lang];
	return html(
		lang,
		o.title,
		`<h1>${esc(o.title)}</h1><div class="sum">${hryvnias(o.order.amount_kop)} ₴</div>
${payBlocks({ ...o, lang, amountKop: o.order.amount_kop, text: purpose(o.title, o.order), selfUrl: `${o.pageUrl}?lang=${lang}` })}
<p>${s.after}</p><p><a href="${esc(o.botUrl)}">${s.back}</a></p>`,
	);
}

const TRAINING_PURPOSE = "Оплата за онлайн-тренування, без ПДВ";

/** "450", "450,50" or "1 200" → kopiyky; undefined when it isn't a sane amount. */
export function parseSum(v: string) {
	const m = v.replace(/\s/g, "").match(/^(\d{1,6})(?:[.,](\d{1,2}))?$/);
	if (!m) return undefined;
	const kop = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
	return kop >= 100 && kop <= 100_000_00 ? kop : undefined;
}

/**
 * Reusable page for online trainings: the customer enters the amount, or Liza
 * sends a link with it (?sum=450). No order is stored and the bot isn't involved.
 */
export function trainingPage(o: {
	account: IbanAccount;
	sum: string;
	lang: string;
	contactUrl: string;
	pageUrl: string;
	userAgent: string;
}) {
	const lang = pageLang(o.lang);
	const s = PAGE[lang];
	const kop = parseSum(o.sum);
	const value = kop ? hryvnias(kop) : o.sum.slice(0, 12);
	const form = `<form method="get"><label for="sum">${s.tSum}</label><div class="field"><input id="sum" name="sum" inputmode="decimal" autocomplete="off" required maxlength="12" placeholder="450" value="${esc(value)}"><button id="go">${kop ? s.tChange : s.tNext}</button></div><div class="chips">${[100, 500, 1000].map((n) => `<button type="button" data-add="${n}">+${n}</button>`).join("")}</div>${lang === "uk" ? "" : `<input type="hidden" name="lang" value="${lang}">`}${o.sum && !kop ? `<p class="bad" role="alert">${s.tBad}</p>` : ""}</form>`;
	const pay = kop
		? `<div id="pay">${payBlocks({ ...o, lang, amountKop: kop, text: TRAINING_PURPOSE, selfUrl: `${o.pageUrl}?sum=${hryvnias(kop)}&lang=${lang}` })}
<p>${s.tAfter}</p><p><a href="${esc(o.contactUrl)}">${s.tBack}</a></p></div>`
		: "";
	// Quick buttons add to the amount, like a mono jar. Once the amount differs
	// from the one the links were made for, they are hidden until "Continue".
	const script = `<script>{const i=document.getElementById("sum"),v=i.value,p=document.getElementById("pay"),g=document.getElementById("go"),l=g.textContent;i.oninput=()=>{const same=i.value===v;if(p)p.hidden=!same;g.textContent=same?l:"${s.tNext}"};document.querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>{const n=parseFloat(i.value.replace(/\\s/g,"").replace(",","."))||0;i.value=String(Math.min(100000,Math.round((n+Number(b.dataset.add))*100)/100));i.oninput()})}</script>`;
	return html(lang, s.tTitle, `<h1>${s.tTitle}</h1><p class="note">${s.tCoach}</p>${form}${pay}${script}`);
}

const hryvnias = (kop: number) => (kop % 100 ? (kop / 100).toFixed(2) : String(kop / 100));

/** Bank buttons, QR code and copyable details, in the order that suits the device. */
function payBlocks(o: {
	account: IbanAccount;
	amountKop: number;
	text: string;
	lang: Lang;
	selfUrl: string; // where Android returns when the bank app isn't installed
	userAgent: string;
}) {
	const { text } = o;
	const s = PAGE[o.lang];
	const link = nbuLink(o.account, o.amountKop, text);
	const fallback = `${o.selfUrl}#manual`;
	const os = /android/i.test(o.userAgent)
		? "android"
		: /iphone|ipad|ipod/i.test(o.userAgent)
			? "ios"
			: "";
	// iPadOS calls itself a Mac: such pages get hidden buttons, shown on touch screens.
	const maybeIpad = !os && /macintosh/i.test(o.userAgent);
	const links = { v003: link, v002: nbuLink002(o.account, o.amountKop, text) };
	const button = (name: string, url: string, alt = "") =>
		`<a class="bank${alt}" href="${esc(url)}">${name}</a>`;
	const banks = (kind: "ios" | "android", hidden: boolean) =>
		`<section id="banks"${hidden ? " hidden" : ""}><h2>${s.choose}</h2><p class="note">${s.filled}</p>${bankLinks(
			links,
			kind,
			fallback,
		)
			.map((b) => button(b.name, b.url))
			.join(
				"",
			)}${button(s.other, kind === "ios" ? link : androidIntent(link, fallback), " alt")}${button(s.oschad, "#manual", " alt")}<p class="note">${s.stuck}</p></section>`;
	const qr = os
		? `<details><summary>${s.scanOther}</summary>${qrSvg(link)}</details>`
		: `<h2>${s.scan}</h2>${qrSvg(link)}`;
	const row = (label: string, value: string) =>
		`<div class="row"><div><small>${label}</small><b>${esc(value)}</b></div><button type="button" data-v="${esc(value)}">${s.copy}</button></div>`;
	return `${os ? banks(os, false) : maybeIpad ? banks("ios", true) : ""}${os ? "" : qr}
<h2 id="manual">${s.manual}</h2>${row(s.recipient, o.account.recipient)}${row("IBAN", o.account.iban)}${row(s.code, o.account.code)}${row(s.amount, hryvnias(o.amountKop))}${row(s.purpose, text)}
${os ? qr : ""}`;
}

function html(lang: Lang, title: string, body: string) {
	const s = PAGE[lang];
	return new Response(
		`<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="format-detection" content="telephone=no"><title>${esc(title)}</title><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${s.tCoach}">
<style>*{box-sizing:border-box}[hidden]{display:none}body{margin:0;background:#17110f;color:#fff8ef;font:16px/1.4 system-ui,sans-serif}main{max-width:440px;margin:auto;padding:24px 16px 40px}h1{font-size:24px;margin:0}.sum{font-size:34px;font-weight:800;margin:4px 0 0}.bank{display:block;background:#ef4038;color:#fff;text-align:center;padding:15px;border-radius:14px;font-weight:700;text-decoration:none;margin:0 0 10px}.alt{background:none;border:2px solid #fff8ef66}h2{font-size:18px;margin:26px 0 8px}.note{font-size:14px;opacity:.8;margin:0 0 14px}svg{display:block;width:100%;max-width:340px;margin:12px auto;border-radius:14px}summary{padding:14px 0;font-weight:700;cursor:pointer}.row{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid #ffffff22}small{display:block;opacity:.7}b{overflow-wrap:anywhere}button{flex:none;background:#ffffff1a;color:inherit;border:0;border-radius:10px;padding:10px 12px;font:inherit;font-size:14px}a{color:inherit}form{margin:18px 0 0}label{display:block;font-weight:700;margin:0 0 8px}.field{display:flex;gap:10px}input{flex:1;min-width:0;background:#fff8ef;color:#17110f;border:0;border-radius:14px;padding:12px 16px;font:inherit;font-size:26px;font-weight:800}form button{background:#ef4038;color:#fff;border-radius:14px;padding:12px 18px;font-size:16px;font-weight:700}.chips{display:flex;gap:10px;margin:10px 0 0}form .chips button{flex:1;background:#ffffff1a}.bad{color:#ff9d97}</style>
<main>${body}</main>
<script>if(navigator.maxTouchPoints>1){const b=document.getElementById("banks");if(b)b.hidden=false}document.querySelectorAll("button[data-v]").forEach(b=>b.onclick=async()=>{await navigator.clipboard.writeText(b.dataset.v);b.textContent="${s.copied}";setTimeout(()=>b.textContent="${s.copy}",1500)})</script></html>`,
		{
			headers: {
				"content-type": "text/html; charset=utf-8",
				"cache-control": "no-store",
				"referrer-policy": "no-referrer",
			},
		},
	);
}
