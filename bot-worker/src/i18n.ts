// Interface strings (buttons, system replies). Course content is in the catalog.
// To add a language: add src/i18n/<code>.json with the same keys and list it here.
import en from "./i18n/en.json";
import ru from "./i18n/ru.json";
import uk from "./i18n/uk.json";

export type Key = keyof typeof uk;
const locales: Record<string, Partial<Record<Key, string>>> = { uk, en, ru };

export const DEFAULT_LANG = "uk";
export const LANGS = [
	DEFAULT_LANG,
	...Object.keys(locales)
		.filter((l) => l !== DEFAULT_LANG)
		.sort(),
];

export function hasLang(lang: string) {
	return lang in locales;
}

/** Maps Telegram's language_code ("en-US") to a supported language. */
export function matchLang(code: string | undefined) {
	const base = (code ?? "").toLowerCase().split(/[-_]/)[0];
	return hasLang(base) ? base : DEFAULT_LANG;
}

/** Translate with printf-style %s / %d placeholders. */
export function t(lang: string, key: Key, ...args: (string | number)[]) {
	const s = locales[lang]?.[key] ?? locales[DEFAULT_LANG][key] ?? key;
	let i = 0;
	return s.replace(/%[sd]/g, () => String(args[i++] ?? ""));
}

export function keysOf(lang: string) {
	return Object.keys(locales[lang] ?? {}).sort();
}
