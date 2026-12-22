import { describe, expect, it } from "vite-plus/test";
import { catalog } from "../src/catalog.ts";
import { nbuLink, purpose, validIban } from "../src/payment/iban.ts";

const decode = (link: string) => {
	const b64 = link.replace("https://qr.bank.gov.ua/", "").replace(/-/g, "+").replace(/_/g, "/");
	return new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
};

describe("NBU payment link, format 003", () => {
	it("has the 17 elements in order for every course", () => {
		for (const c of catalog.courses.filter((x) => x.amount_uah)) {
			const text = purpose((c.title as Record<string, string>).uk, { id: "x-abcdef12" });
			const f = decode(nbuLink(catalog.iban!, c.amount_uah! * 100, text)).split("\n");
			expect(f).toEqual([
				"BCD", "003", "1", "XCT", "",
				"ФОП Іванченко Єлизавета Валеріївна",
				"UA133220010000026008380136378",
				`UAH${c.amount_uah}`,
				"3621403885", "SUPP/SUPP", "", text, "", "FFFF", "", "", "",
			]);
			expect(text).toContain("замовлення №ABCDEF");
		}
	});

	it("formats kopiyky with two digits", () => {
		expect(decode(nbuLink(catalog.iban!, 99050, "x"))).toContain("\nUAH990.50\n");
	});

	it("rejects a mistyped IBAN", () => {
		expect(validIban("UA133220010000026008380136378")).toBe(true);
		expect(validIban("UA133220010000026008380136387")).toBe(false);
	});
});
