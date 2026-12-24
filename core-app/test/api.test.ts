import { applyD1Migrations, SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { signTelegramInitData, verifyTelegramInitData } from "../src/worker/auth.ts";

const BOT_TOKEN = "123456:test-bot-token";

async function freshDb() {
	await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
	const tables = [
		"core_reactions",
		"core_completions",
		"core_badges",
		"core_measurements",
		"core_rewards",
		"core_profiles",
		"user_entitlements",
		"auth_identities",
		"app_users",
		"customers",
		"access",
		"claims",
		"waitlist",
		"orders",
	];
	await env.DB.batch(tables.map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
}

async function authHeaders(
	user: { id: number; first_name: string; last_name?: string; username?: string },
	extra: Record<string, string> = {},
) {
	const initData = await signTelegramInitData(user, BOT_TOKEN);
	return { "X-Telegram-Init-Data": initData, ...extra };
}

describe("Telegram initData auth", () => {
	it("verifies valid HMAC-SHA256 initData and rejects tampered or expired payloads", async () => {
		const valid = await signTelegramInitData({ id: 42, first_name: "Liza" }, BOT_TOKEN);
		const ok = await verifyTelegramInitData(valid, BOT_TOKEN);
		expect(ok?.user.id).toBe(42);

		const tampered = valid.replace("Liza", "Fake");
		expect(await verifyTelegramInitData(tampered, BOT_TOKEN)).toBeNull();

		const expired = await signTelegramInitData(
			{ id: 42, first_name: "Liza" },
			BOT_TOKEN,
			Math.floor(Date.now() / 1000) - 48 * 3600,
		);
		expect(await verifyTelegramInitData(expired, BOT_TOKEN)).toBeNull();
	});
});

describe("Deep Core Challenge API", () => {
	beforeEach(async () => {
		await freshDb();
	});

	it("returns healthz and Remote Config without auth", async () => {
		const h = await SELF.fetch("https://app.coachliz.fitness/healthz");
		expect(h.status).toBe(200);

		const cfg = await SELF.fetch("https://app.coachliz.fitness/api/v1/config", {
			headers: { "X-App-Version": "1.0.0" },
		});
		expect(cfg.status).toBe(200);
		const body = (await cfg.json()) as { cooldownHours: number; xpRules: { onboarding: number } };
		expect(body.cooldownHours).toBe(16);
		expect(body.xpRules.onboarding).toBe(50);
	});

	it("rejects unauthenticated /api/v1/state requests", async () => {
		const res = await SELF.fetch("https://app.coachliz.fitness/api/v1/state");
		expect(res.status).toBe(401);
	});

	it("runs full trial -> onboarding -> Lesson 1 -> paywall -> bot access bridge -> Lesson 2 flow", async () => {
		const user = { id: 1001, first_name: "Olena", last_name: "Kovalenko", username: "olena_k" };
		const headers = await authHeaders(user);

		// 1. Initial state: 12 main lessons (10 Core + Boss 1 + Boss 2) + 2 Freeze practices, NO video_ref leaked!
		const s0 = await SELF.fetch("https://app.coachliz.fitness/api/v1/state", { headers });
		expect(s0.status).toBe(200);
		const state0 = (await s0.json()) as {
			profile: { onboarded: boolean; xpTotal: number; freezesLeft: number };
			lessons: { id: number; orderNum: number; isBoss: boolean; status: string; videoRef?: string }[];
			freezeLessons: { id: number; isFreeze?: boolean; status: string; videoRef?: string }[];
		};
		expect(state0.profile.onboarded).toBe(false);
		expect(state0.lessons).toHaveLength(12);
		expect(state0.lessons[0].status).toBe("current");
		expect(state0.lessons[0].videoRef).toBeUndefined();
		expect(state0.lessons[3].id).toBe(11);
		expect(state0.lessons[3].isBoss).toBe(true);
		expect(state0.lessons[7].id).toBe(12);
		expect(state0.lessons[7].isBoss).toBe(true);
		expect(state0.freezeLessons).toHaveLength(2);
		expect(state0.freezeLessons[0].status).toBe("paywall");
		expect(state0.freezeLessons[0].videoRef).toBeUndefined();

		// 2. Onboarding rejects missing disclaimer, succeeds with +50 XP once.
		const badOb = await SELF.fetch("https://app.coachliz.fitness/api/v1/onboarding", {
			method: "POST",
			headers: { ...headers, "content-type": "application/json" },
			body: JSON.stringify({ goal: "flat_belly", reminderSlot: "08:30", disclaimerAccepted: false }),
		});
		expect(badOb.status).toBe(400);

		const okOb = await SELF.fetch("https://app.coachliz.fitness/api/v1/onboarding", {
			method: "POST",
			headers: { ...headers, "content-type": "application/json" },
			body: JSON.stringify({
				goal: "flat_belly",
				reminderSlot: "08:30",
				timezone: "Europe/Kyiv",
				disclaimerAccepted: true,
			}),
		});
		expect(okOb.status).toBe(200);
		const obBody = (await okOb.json()) as { xpAwarded: number; profile: { xpTotal: number } };
		expect(obBody.xpAwarded).toBe(50);
		expect(obBody.profile.xpTotal).toBe(50);

		// 3. Start free Lesson 1 -> server delivers YouTube video ID.
		const start1 = await SELF.fetch("https://app.coachliz.fitness/api/v1/lesson/1/start", {
			method: "POST",
			headers,
		});
		expect(start1.status).toBe(200);
		const video1 = (await start1.json()) as { videoProvider: string; videoRef: string };
		expect(video1.videoProvider).toBe("youtube");
		expect(video1.videoRef).toBe("rA4uzkWT6yo");

		// 4. Complete Lesson 1 -> awards XP, streak=1, badge 'first'.
		const comp1 = await SELF.fetch("https://app.coachliz.fitness/api/v1/lesson/1/complete", {
			method: "POST",
			headers: { ...headers, "content-type": "application/json" },
			body: JSON.stringify({ difficulty: 4, feeling: 2, watchPct: 90 }),
		});
		expect(comp1.status).toBe(200);
		const compBody = (await comp1.json()) as {
			xpEarned: number;
			newBadges: string[];
			profile: { streakCount: number };
		};
		expect(compBody.xpEarned).toBeGreaterThanOrEqual(120); // 100 base + 20 streak (+30 if morning)
		expect(compBody.newBadges).toContain("first");
		expect(compBody.profile.streakCount).toBe(1);

		// 5. Lesson 2 is blocked by paywall (402) before purchase!
		const pay2 = await SELF.fetch("https://app.coachliz.fitness/api/v1/lesson/2/start", {
			method: "POST",
			headers,
		});
		expect(pay2.status).toBe(402);

		// 6. Bot grants access in `access` table -> Mini App bridges it into `user_entitlements`!
		await env.DB.prepare(
			`INSERT INTO access (user_id, course_id, source, granted_at) VALUES (?, 'core', 'monobank', ?)`,
		)
			.bind(user.id, Date.now())
			.run();

		// Clear cooldown to simulate next day for Lesson 2 start.
		const entRes = await SELF.fetch("https://app.coachliz.fitness/api/v1/user/entitlements", {
			headers,
		});
		const entData = (await entRes.json()) as { entitlements: { productCode: string }[] };
		expect(entData.entitlements.some((e) => e.productCode === "deep_core_full")).toBe(true);

		// 6b. Even while main Lesson 2 is on 16h cooldown, bonus Freeze practice (id=13) is accessible
		// and awards +1 Freeze Shield without altering main cooldown!
		const freezeStart = await SELF.fetch("https://app.coachliz.fitness/api/v1/lesson/13/start", {
			method: "POST",
			headers,
		});
		expect(freezeStart.status).toBe(200);
		const freezeVideo = (await freezeStart.json()) as { videoRef: string };
		expect(freezeVideo.videoRef).toBe("IsFuIu6NyM8");

		const freezeDone = await SELF.fetch("https://app.coachliz.fitness/api/v1/lesson/13/complete", {
			method: "POST",
			headers: { ...headers, "content-type": "application/json" },
			body: JSON.stringify({ difficulty: 2, feeling: 1, watchPct: 90 }),
		});
		expect(freezeDone.status).toBe(200);
		const freezeRes = (await freezeDone.json()) as {
			shieldAwarded?: boolean;
			profile: { freezesLeft: number };
		};
		expect(freezeRes.shieldAwarded).toBe(true);
		expect(freezeRes.profile.freezesLeft).toBe(3);

		// Clear cooldown to simulate next day for Lesson 2 start.
		await env.DB.prepare(`UPDATE core_profiles SET next_unlock_at = NULL`).run();

		const start2 = await SELF.fetch("https://app.coachliz.fitness/api/v1/lesson/2/start", {
			method: "POST",
			headers,
		});
		expect(start2.status).toBe(200);
		const video2 = (await start2.json()) as { videoRef: string };
		expect(video2.videoRef).toBe("V9Xn_Ib8OI0");
	});

	it("supports leaderboard reactions, waist tracking, share shield, and full account deletion", async () => {
		const h1 = await authHeaders({ id: 2001, first_name: "Anna" });
		const h2 = await authHeaders({ id: 2002, first_name: "Dasha" });

		// Both onboard + Anna logs waist (+150 XP -> Anna is #1)
		await SELF.fetch("https://app.coachliz.fitness/api/v1/onboarding", {
			method: "POST",
			headers: { ...h1, "content-type": "application/json" },
			body: JSON.stringify({ goal: "flat_belly", reminderSlot: "08:30", disclaimerAccepted: true }),
		});
		const meas = await SELF.fetch("https://app.coachliz.fitness/api/v1/measurements", {
			method: "POST",
			headers: { ...h1, "content-type": "application/json" },
			body: JSON.stringify({ waistCm: 67.5 }),
		});
		expect(meas.status).toBe(200);
		expect(((await meas.json()) as { xpAwarded: number }).xpAwarded).toBe(150);

		await SELF.fetch("https://app.coachliz.fitness/api/v1/onboarding", {
			method: "POST",
			headers: { ...h2, "content-type": "application/json" },
			body: JSON.stringify({ goal: "strong_back", reminderSlot: "19:30", disclaimerAccepted: true }),
		});

		const lbRes = await SELF.fetch("https://app.coachliz.fitness/api/v1/leaderboard", { headers: h2 });
		const lb = (await lbRes.json()) as {
			entries: { userId: string; rank: number }[];
			me: { rank: number; xpToNext: number | null };
		};
		expect(lb.me.rank).toBe(2);
		expect(lb.me.xpToNext).toBe(151);

		// Dasha reacts to #1 Anna (+5 XP), second reaction blocked with 409
		const r1 = await SELF.fetch("https://app.coachliz.fitness/api/v1/leaderboard/react", {
			method: "POST",
			headers: { ...h2, "content-type": "application/json" },
			body: JSON.stringify({ toUserId: lb.entries[0].userId, emoji: "👏" }),
		});
		expect(r1.status).toBe(200);

		const r2 = await SELF.fetch("https://app.coachliz.fitness/api/v1/leaderboard/react", {
			method: "POST",
			headers: { ...h2, "content-type": "application/json" },
			body: JSON.stringify({ toUserId: lb.entries[0].userId, emoji: "🔥" }),
		});
		expect(r2.status).toBe(409);

		// Share shield granted once
		const sh1 = await SELF.fetch("https://app.coachliz.fitness/api/v1/share/shield", {
			method: "POST",
			headers: h2,
		});
		expect(((await sh1.json()) as { granted: boolean; freezesLeft: number }).freezesLeft).toBe(3);

		// Account deletion scrubs user data & PII in customers
		const del = await SELF.fetch("https://app.coachliz.fitness/api/v1/user", {
			method: "DELETE",
			headers: h2,
		});
		expect(del.status).toBe(200);

		const cust = await env.DB.prepare(`SELECT name FROM customers WHERE user_id = 2002`).first<string>(
			"name",
		);
		expect(cust).toBe("");
	});
});
