// Cloudflare Worker API entrypoint for Deep Core Challenge Mini App & cross-platform clients.
//
//   GET    /healthz
//   GET    /api/v1/config
//   GET    /api/v1/user/entitlements
//   GET    /api/v1/state
//   POST   /api/v1/onboarding
//   POST   /api/v1/lesson/:id/start
//   POST   /api/v1/lesson/:id/complete
//   GET    /api/v1/leaderboard
//   POST   /api/v1/leaderboard/react
//   PATCH  /api/v1/profile
//   POST   /api/v1/measurements
//   POST   /api/v1/rewards/claim
//   POST   /api/v1/share/shield
//   DELETE /api/v1/user

import { env } from "cloudflare:workers";
import type { RemoteConfigResponse } from "../shared/types.ts";
import { verifyTelegramInitData } from "./auth.ts";
import {
	ApiError,
	CoreStore,
	REWARD_DISCOUNT_XP,
	REWARD_REVIEW_XP,
	XP_DAILY_REACTION,
	XP_EARLY_BIRD,
	XP_ONBOARDING,
	XP_REPEAT,
	XP_STREAK_MAX,
	XP_STREAK_STEP,
	XP_WAIST_WEEKLY,
} from "./store.ts";

function json(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: {
			"content-type": "application/json; charset=utf-8",
			"cache-control": "no-store",
			"x-content-type-options": "nosniff",
		},
	});
}

function parseAdminIds(raw: string): Set<number> {
	return new Set(
		raw
			.split(",")
			.map((s) => Number(s.trim()))
			.filter((n) => Number.isSafeInteger(n) && n > 0),
	);
}

async function readJson<T>(req: Request): Promise<T> {
	try {
		return (await req.json()) as T;
	} catch {
		throw new ApiError(400, "invalid_json", "Request body must be valid JSON");
	}
}

export default {
	async fetch(req: Request): Promise<Response> {
		const url = new URL(req.url);
		const path = url.pathname;
		const method = req.method;

		if (method === "GET" && path === "/healthz") {
			return json({ ok: true, service: "coachliz-core" });
		}

		const cooldownHours = Math.max(0, Number(env.COOLDOWN_HOURS) || 16);

		// Public Remote Config (JSON data only — Guideline 2.5.2 compliant).
		if (method === "GET" && path === "/api/v1/config") {
			const appVersion = req.headers.get("X-App-Version") ?? "1.0.0";
			const isReviewBuild =
				Boolean(env.REVIEW_BUILD_VERSION) && appVersion === env.REVIEW_BUILD_VERSION;
			const cfg: RemoteConfigResponse = {
				appVersion,
				isReviewBuild,
				cooldownHours,
				xpRules: {
					onboarding: XP_ONBOARDING,
					lessonBase: 100,
					repeat: XP_REPEAT,
					earlyBird: XP_EARLY_BIRD,
					streakStep: XP_STREAK_STEP,
					streakMax: XP_STREAK_MAX,
					waistWeekly: XP_WAIST_WEEKLY,
					dailyReaction: XP_DAILY_REACTION,
				},
				rewardTiers: {
					discount15Xp: REWARD_DISCOUNT_XP,
					videoReviewXp: REWARD_REVIEW_XP,
				},
				weeklyChestTarget: 3,
				botUsername: env.BOT_USERNAME,
				siteUrl: env.SITE_URL,
			};
			return json(cfg);
		}

		if (!path.startsWith("/api/v1/")) {
			return json({ error: "not_found" }, 404);
		}

		// Authenticate via cryptographic Telegram Mini App `initData` (HMAC-SHA256).
		const initData = req.headers.get("X-Telegram-Init-Data") ?? "";
		const verified = await verifyTelegramInitData(initData, env.BOT_TOKEN);
		if (!verified) {
			return json({ error: "unauthorized", message: "Invalid or expired Telegram initData" }, 401);
		}

		const store = new CoreStore(env.DB);
		const admins = parseAdminIds(env.ADMIN_IDS);
		const isAdmin = admins.has(verified.user.id);

		try {
			const userId = await store.resolveTelegramUser(verified.user);

			if (method === "GET" && path === "/api/v1/user/entitlements") {
				const entitlements = await store.getEntitlements(userId);
				return json({ userId, entitlements });
			}

			if (method === "GET" && path === "/api/v1/state") {
				return json(
					await store.getState(userId, {
						isAdmin,
						botUsername: env.BOT_USERNAME,
						siteUrl: env.SITE_URL,
					}),
				);
			}

			if (method === "POST" && path === "/api/v1/onboarding") {
				const body = await readJson<{
					goal: string;
					reminderSlot: string;
					timezone?: string;
					disclaimerAccepted: boolean;
				}>(req);
				return json(await store.completeOnboarding(userId, body));
			}

			const lessonStart = path.match(/^\/api\/v1\/lesson\/(\d+)\/start$/);
			if (method === "POST" && lessonStart) {
				const lessonId = Number(lessonStart[1]);
				return json(await store.startLesson(userId, lessonId, { isAdmin }));
			}

			const lessonComplete = path.match(/^\/api\/v1\/lesson\/(\d+)\/complete$/);
			if (method === "POST" && lessonComplete) {
				const lessonId = Number(lessonComplete[1]);
				const body = await readJson<{ difficulty: number; feeling: number; watchPct?: number }>(req);
				return json(
					await store.completeLesson(userId, lessonId, body, { isAdmin, cooldownHours }),
				);
			}

			if (method === "GET" && path === "/api/v1/leaderboard") {
				return json(await store.getLeaderboard(userId));
			}

			if (method === "POST" && path === "/api/v1/leaderboard/react") {
				const body = await readJson<{ toUserId: string; emoji: string }>(req);
				return json(await store.reactLeaderboard(userId, body.toUserId, body.emoji));
			}

			if (method === "PATCH" && path === "/api/v1/profile") {
				const body = await readJson<{
					nickname?: string;
					avatar?: string;
					reminderSlot?: string;
					timezone?: string;
				}>(req);
				return json({ profile: await store.updateProfile(userId, body) });
			}

			if (method === "POST" && path === "/api/v1/measurements") {
				const body = await readJson<{ waistCm: number; note?: string }>(req);
				return json(await store.addMeasurement(userId, body));
			}

			if (method === "POST" && path === "/api/v1/rewards/claim") {
				const body = await readJson<{ rewardId: string }>(req);
				return json({ reward: await store.claimReward(userId, body.rewardId) });
			}

			if (method === "POST" && path === "/api/v1/share/shield") {
				return json(await store.claimShareShield(userId));
			}

			if (method === "DELETE" && path === "/api/v1/user") {
				await store.deleteAccount(userId);
				return json({ deleted: true });
			}

			return json({ error: "not_found" }, 404);
		} catch (e) {
			if (e instanceof ApiError) {
				return json({ error: e.code, message: e.message, ...e.extra }, e.status);
			}
			console.error(
				JSON.stringify({
					level: "error",
					event: "api_unhandled",
					path,
					method,
					message: e instanceof Error ? e.message : String(e),
				}),
			);
			return json({ error: "internal_error" }, 500);
		}
	},
} satisfies ExportedHandler;
