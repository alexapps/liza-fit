// Cryptographic verification of Telegram Mini App `initData` (HMAC-SHA256 via Web Crypto API).
// Reference: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app

const enc = new TextEncoder();
const MAX_AUTH_AGE_SEC = 24 * 3600;

export interface TelegramWebAppUser {
	id: number;
	first_name: string;
	last_name?: string;
	username?: string;
	language_code?: string;
}

export interface VerifiedInitData {
	user: TelegramWebAppUser;
	authDate: number;
	startParam?: string;
}

async function hmacSha256(key: ArrayBuffer | Uint8Array, message: string): Promise<ArrayBuffer> {
	const rawKey = key instanceof Uint8Array ? (key.buffer as ArrayBuffer) : key;
	const cryptoKey = await crypto.subtle.importKey(
		"raw",
		rawKey,
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	return crypto.subtle.sign("HMAC", cryptoKey, enc.encode(message));
}

function toHex(buf: ArrayBuffer): string {
	return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string comparison (prevents timing leaks on HMAC hex strings). */
export function timingSafeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	}
	return diff === 0;
}

/**
 * Verifies Telegram WebApp `initData` signature and freshness.
 * Returns null if invalid, tampered, or expired.
 */
export async function verifyTelegramInitData(
	initData: string,
	botToken: string,
	nowSec = Math.floor(Date.now() / 1000),
): Promise<VerifiedInitData | null> {
	if (!initData || !botToken) return null;

	const params = new URLSearchParams(initData);
	const receivedHash = params.get("hash");
	if (!receivedHash || !/^[0-9a-f]{64}$/i.test(receivedHash)) return null;

	const pairs: string[] = [];
	for (const [k, v] of params.entries()) {
		if (k !== "hash") pairs.push(`${k}=${v}`);
	}
	pairs.sort();
	const dataCheckString = pairs.join("\n");

	// secret_key = HMAC_SHA256("WebAppData", bot_token)
	const secretKey = await hmacSha256(enc.encode("WebAppData"), botToken);
	const expectedHash = toHex(await hmacSha256(secretKey, dataCheckString));
	if (!timingSafeEqual(expectedHash, receivedHash.toLowerCase())) return null;

	const authDate = Number(params.get("auth_date"));
	if (!Number.isFinite(authDate) || authDate <= 0) return null;
	if (nowSec - authDate > MAX_AUTH_AGE_SEC || authDate - nowSec > 300) return null;

	const rawUser = params.get("user");
	if (!rawUser) return null;

	let parsed: unknown;
	try {
		parsed = JSON.parse(rawUser);
	} catch {
		return null;
	}
	if (
		!parsed ||
		typeof parsed !== "object" ||
		typeof (parsed as TelegramWebAppUser).id !== "number" ||
		!Number.isSafeInteger((parsed as TelegramWebAppUser).id)
	) {
		return null;
	}

	const user = parsed as TelegramWebAppUser;
	return {
		user: {
			id: user.id,
			first_name: String(user.first_name ?? ""),
			last_name: user.last_name ? String(user.last_name) : undefined,
			username: user.username ? String(user.username) : undefined,
			language_code: user.language_code ? String(user.language_code) : undefined,
		},
		authDate,
		startParam: params.get("start_param") ?? undefined,
	};
}

/** Helper used in tests (and local dev fixtures) to build valid signed Telegram initData. */
export async function signTelegramInitData(
	user: TelegramWebAppUser,
	botToken: string,
	authDate = Math.floor(Date.now() / 1000),
): Promise<string> {
	const params = new URLSearchParams();
	params.set("auth_date", String(authDate));
	params.set("user", JSON.stringify(user));

	const pairs: string[] = [];
	for (const [k, v] of params.entries()) pairs.push(`${k}=${v}`);
	pairs.sort();

	const secretKey = await hmacSha256(enc.encode("WebAppData"), botToken);
	const hash = toHex(await hmacSha256(secretKey, pairs.join("\n")));
	params.set("hash", hash);
	return params.toString();
}
