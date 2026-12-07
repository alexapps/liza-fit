export function b64decode(s: string): Uint8Array {
	const bin = atob(s);
	return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function hex(buf: ArrayBuffer) {
	return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export async function hmacHex(secret: string, msg: string) {
	const key = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg)));
}

export function timingSafeEqual(a: string, b: string) {
	if (a.length !== b.length) return false;
	let d = 0;
	for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return d === 0;
}

/**
 * Converts an ASN.1 DER ECDSA signature (SEQUENCE { INTEGER r, INTEGER s })
 * to the raw r||s form WebCrypto expects. size = 32 for P-256.
 */
export function derToRaw(der: Uint8Array, size = 32): Uint8Array {
	let p = 0;
	const expect = (tag: number) => {
		if (der[p++] !== tag) throw new Error("bad DER signature");
	};
	const len = () => {
		let l = der[p++];
		if (l & 0x80) {
			const n = l & 0x7f;
			l = 0;
			for (let i = 0; i < n; i++) l = (l << 8) | der[p++];
		}
		return l;
	};
	expect(0x30);
	len();
	const out = new Uint8Array(size * 2);
	for (let k = 0; k < 2; k++) {
		expect(0x02);
		let l = len();
		let start = p;
		p += l;
		while (l > size && der[start] === 0) {
			start++;
			l--;
		}
		if (l > size) throw new Error("bad DER integer");
		out.set(der.subarray(start, start + l), k * size + (size - l));
	}
	return out;
}
