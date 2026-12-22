// Editable bot content: courses, schedule, texts. Edit src/content/catalog.json.
// Every text is either a plain string or {"uk": "...", "en": "..."}.
import raw from "./content/catalog.json";
import { type IbanAccount, validIban } from "./payment/iban.ts";

export type Text = string | Record<string, string>;

export interface Course {
	id: string; // deep link: t.me/<bot>?start=<id>
	title: Text;
	description: Text; // Telegram HTML subset
	price?: Text;
	amount_uah?: number; // charged via acquiring or IBAN; 0/absent = not sold through the bot
	pay_url?: Text; // manual mode without iban: where "Buy" leads
	preview_url?: string; // public preview channel
	channel_id?: number; // private channel with the videos
	app_url?: string; // Telegram Mini App URL (for interactive courses like Deep Core)
	beta_only?: boolean; // when true alongside waitlist, only ADMIN_IDS see the Mini App button
	waitlist?: boolean; // not on sale yet
}

export interface Catalog {
	default_lang: string;
	welcome: Text;
	groups: Text;
	personal: Text;
	personal_url: string;
	iban?: IbanAccount; // manual mode: pay to this account by NBU link / QR
	free_channel_url?: string;
	site_url?: string;
	waitlist: Text;
	paid_thanks: Text;
	access_granted: Text;
	courses: Course[];
}

export function txt(v: Text | undefined, lang: string, def: string): string {
	if (v === undefined) return "";
	if (typeof v === "string") return v;
	return v[lang] ?? v[def] ?? Object.values(v)[0] ?? "";
}

export function validate(c: Catalog): Catalog {
	const seen = new Set<string>();
	if (c.iban && !validIban(c.iban.iban)) throw new Error("catalog: invalid IBAN");
	for (const cr of c.courses) {
		if (!cr.id || seen.has(cr.id))
			throw new Error(`catalog: empty or duplicate course id "${cr.id}"`);
		seen.add(cr.id);
		if (!cr.waitlist && !cr.channel_id && !cr.app_url)
			throw new Error(`catalog: course "${cr.id}" needs channel_id, app_url or waitlist`);
	}
	return c;
}

export const catalog: Catalog = validate(raw as Catalog);

export const courseById = (c: Catalog, id: string) => c.courses.find((x) => x.id === id);
export const courseByChannel = (c: Catalog, chatId: number) =>
	c.courses.find((x) => x.channel_id !== undefined && x.channel_id === chatId);
