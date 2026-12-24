// Cloudflare D1 persistence & gamification engine for Deep Core Challenge.

import type {
	AppStateResponse,
	CompleteLessonResponse,
	CoreProfile,
	Entitlement,
	Goal,
	LeaderboardEntry,
	LeaderboardResponse,
	LessonPublic,
	LocalizedText,
	MeasurementItem,
	ReminderSlot,
	RewardItem,
	StartLessonResponse,
} from "../shared/types.ts";
import type { TelegramWebAppUser } from "./auth.ts";

export const PRODUCT_CORE_FULL = "deep_core_full";
export const XP_ONBOARDING = 50;
export const XP_REPEAT = 25;
export const XP_EARLY_BIRD = 30;
export const XP_STREAK_STEP = 20;
export const XP_STREAK_MAX = 100;
export const XP_WAIST_WEEKLY = 150;
export const XP_DAILY_REACTION = 5;
export const RHYTHM_WINDOW_MS = 72 * 3600 * 1000; // 72h healthy recovery rhythm for 30-min workouts
export const REWARD_DISCOUNT_XP = 1000;
export const REWARD_REVIEW_XP = 1800;

interface LessonRow {
	id: number;
	order_num: number;
	stage: number;
	title_json: string;
	desc_json: string;
	equip_json: string;
	video_provider: string;
	video_ref: string;
	duration_sec: number;
	is_free: number;
	is_boss: number;
	xp_reward: number;
	active: number;
	lesson_type?: string;
}

interface ProfileRow {
	user_id: string;
	tg_user_id: number | null;
	goal: string;
	reminder_slot: string;
	timezone: string;
	disclaimer_accepted_at: number | null;
	onboarded_at: number | null;
	nickname: string;
	avatar: string;
	xp_total: number;
	xp_weekly: number;
	weekly_workouts: number;
	week_key: string;
	streak_count: number;
	best_streak: number;
	freezes_left: number;
	share_shield_claimed: number;
	last_workout_at: number | null;
	next_unlock_at: number | null;
}

function parseLocalized(raw: string): LocalizedText {
	try {
		const p = JSON.parse(raw) as Partial<LocalizedText>;
		return {
			uk: p.uk ?? p.ru ?? p.en ?? "",
			ru: p.ru ?? p.uk ?? p.en ?? "",
			en: p.en ?? p.uk ?? p.ru ?? "",
		};
	} catch {
		return { uk: raw, ru: raw, en: raw };
	}
}

export function sanitizeTimezone(tz: string | undefined): string {
	if (!tz || tz.length > 64) return "Europe/Kyiv";
	try {
		Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
		return tz;
	} catch {
		return "Europe/Kyiv";
	}
}

/** Local YYYY-MM-DD and hour (0..23) in the user's IANA timezone. */
export function localParts(ms: number, timezone: string): { dayKey: string; hour: number } {
	const tz = sanitizeTimezone(timezone);
	const fmt = new Intl.DateTimeFormat("en-CA", {
		timeZone: tz,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		hourCycle: "h23",
	});
	const parts = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
	return {
		dayKey: `${parts.year}-${parts.month}-${parts.day}`,
		hour: Number(parts.hour ?? 12),
	};
}

/** ISO week key (e.g. '2026-W50') computed in UTC for unified global weekly resets (Sun 23:59). */
export function isoWeekKey(ms: number): string {
	const d = new Date(ms);
	const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
	const dayNum = utc.getUTCDay() || 7;
	utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
	const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
	const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
	return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function defaultNickname(u: TelegramWebAppUser): string {
	const first = u.first_name.trim() || u.username || "Учасниця";
	const lastInitial = u.last_name?.trim()?.[0];
	return (lastInitial ? `${first} ${lastInitial}.` : first).slice(0, 24);
}

function shortPromoSuffix(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(3));
	return [...bytes]
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("")
		.toUpperCase();
}

function toPublicProfile(r: ProfileRow, currentWeekKey: string): CoreProfile {
	const sameWeek = r.week_key === currentWeekKey;
	return {
		userId: r.user_id,
		tgUserId: r.tg_user_id,
		nickname: r.nickname,
		avatar: r.avatar,
		goal: r.goal as Goal,
		reminderSlot: r.reminder_slot as ReminderSlot,
		timezone: r.timezone,
		onboarded: r.onboarded_at !== null,
		disclaimerAccepted: r.disclaimer_accepted_at !== null,
		xpTotal: r.xp_total,
		xpWeekly: sameWeek ? r.xp_weekly : 0,
		weeklyWorkouts: sameWeek ? r.weekly_workouts : 0,
		weekKey: currentWeekKey,
		streakCount: r.streak_count,
		bestStreak: r.best_streak,
		freezesLeft: r.freezes_left,
		shareShieldClaimed: r.share_shield_claimed === 1,
		nextUnlockAt: r.next_unlock_at,
		level: Math.floor(r.xp_total / 250) + 1,
	};
}

export class ApiError extends Error {
	constructor(
		public status: number,
		public code: string,
		message: string,
		public extra?: Record<string, unknown>,
	) {
		super(message);
	}
}

export class CoreStore {
	constructor(private db: D1Database) {}

	/**
	 * Resolves or creates the canonical `app_users` record for a verified Telegram user,
	 * ensures a `core_profiles` row exists, and syncs any paid `access` from `bot-worker`
	 * into `user_entitlements`.
	 */
	async resolveTelegramUser(tg: TelegramWebAppUser, nowMs = Date.now()): Promise<string> {
		const existing = await this.db
			.prepare(`SELECT id FROM app_users WHERE tg_user_id = ?`)
			.bind(tg.id)
			.first<{ id: string }>();

		const userId = existing?.id ?? crypto.randomUUID();
		const fullName = [tg.first_name, tg.last_name].filter(Boolean).join(" ").trim();
		const nick = defaultNickname(tg);
		const weekKey = isoWeekKey(nowMs);

		const stmts: D1PreparedStatement[] = [
			// Keep bot-worker's `customers` table fresh too.
			this.db
				.prepare(
					`INSERT INTO customers (user_id, name, username, created_at, updated_at)
					 VALUES (?1, ?2, ?3, ?4, ?4)
					 ON CONFLICT (user_id) DO UPDATE SET name = ?2, username = ?3, updated_at = ?4`,
				)
				.bind(tg.id, fullName, tg.username ?? "", nowMs),
		];

		if (!existing) {
			stmts.push(
				this.db
					.prepare(
						`INSERT INTO app_users (id, tg_user_id, is_anonymous, created_at, updated_at)
						 VALUES (?1, ?2, 0, ?3, ?3)`,
					)
					.bind(userId, tg.id, nowMs),
				this.db
					.prepare(
						`INSERT OR IGNORE INTO auth_identities (provider, provider_subject, user_id, created_at)
						 VALUES ('telegram', ?1, ?2, ?3)`,
					)
					.bind(String(tg.id), userId, nowMs),
			);
		}

		stmts.push(
			this.db
				.prepare(
					`INSERT OR IGNORE INTO core_profiles
					 (user_id, nickname, avatar, week_key, created_at, updated_at)
					 VALUES (?1, ?2, '🔥', ?3, ?4, ?4)`,
				)
				.bind(userId, nick, weekKey, nowMs),
		);

		await this.db.batch(stmts);

		// Bridge bot-worker `access` table (`course_id = 'core'`) -> `user_entitlements`.
		const botAccess = await this.db
			.prepare(`SELECT source, granted_at FROM access WHERE user_id = ? AND course_id = 'core'`)
			.bind(tg.id)
			.first<{ source: string; granted_at: number }>();

		if (botAccess) {
			const entSource = botAccess.source === "admin" ? "admin" : "telegram_bot";
			await this.db
				.prepare(
					`INSERT INTO user_entitlements
					 (id, user_id, product_code, source, status, expires_at, external_ref, created_at, updated_at)
					 VALUES (?1, ?2, ?3, ?4, 'active', NULL, ?5, ?6, ?6)
					 ON CONFLICT (user_id, product_code) DO UPDATE SET status = 'active', updated_at = ?6`,
				)
				.bind(
					crypto.randomUUID(),
					userId,
					PRODUCT_CORE_FULL,
					entSource,
					`tg-access:${tg.id}`,
					botAccess.granted_at || nowMs,
				)
				.run();
		}

		return userId;
	}

	async getEntitlements(userId: string, nowMs = Date.now()): Promise<Entitlement[]> {
		const { results } = await this.db
			.prepare(
				`SELECT product_code, source, status, expires_at
				 FROM user_entitlements
				 WHERE user_id = ?1 AND status = 'active' AND (expires_at IS NULL OR expires_at > ?2)`,
			)
			.bind(userId, nowMs)
			.all<{ product_code: string; source: string; status: string; expires_at: number | null }>();

		return results.map((r) => ({
			productCode: r.product_code,
			source: r.source,
			status: r.status,
			expiresAt: r.expires_at,
		}));
	}

	async hasFullAccess(userId: string, nowMs = Date.now()): Promise<boolean> {
		const row = await this.db
			.prepare(
				`SELECT 1 AS ok FROM user_entitlements
				 WHERE user_id = ?1 AND product_code = ?2 AND status = 'active'
				   AND (expires_at IS NULL OR expires_at > ?3)`,
			)
			.bind(userId, PRODUCT_CORE_FULL, nowMs)
			.first();
		return row !== null;
	}

	private async loadProfileRow(userId: string): Promise<ProfileRow> {
		const row = await this.db
			.prepare(
				`SELECT p.*, u.tg_user_id
				 FROM core_profiles p
				 JOIN app_users u ON u.id = p.user_id
				 WHERE p.user_id = ?`,
			)
			.bind(userId)
			.first<ProfileRow>();
		if (!row) throw new ApiError(404, "profile_not_found", "Profile not found");
		return row;
	}

	private async loadActiveLessons(): Promise<LessonRow[]> {
		const { results } = await this.db
			.prepare(`SELECT * FROM core_lessons WHERE active = 1 ORDER BY order_num ASC`)
			.all<LessonRow>();
		return results;
	}

	private async loadCompletedMap(userId: string): Promise<Map<number, number>> {
		const { results } = await this.db
			.prepare(
				`SELECT lesson_id, difficulty
				 FROM core_completions
				 WHERE user_id = ?
				 ORDER BY completed_at ASC`,
			)
			.bind(userId)
			.all<{ lesson_id: number; difficulty: number }>();
		const map = new Map<number, number>();
		for (const r of results) map.set(r.lesson_id, r.difficulty);
		return map;
	}

	async weeklyRankOf(userId: string, weekKey: string): Promise<number | null> {
		const me = await this.db
			.prepare(`SELECT xp_weekly, week_key FROM core_profiles WHERE user_id = ?`)
			.bind(userId)
			.first<{ xp_weekly: number; week_key: string }>();
		if (!me) return null;
		const myXp = me.week_key === weekKey ? me.xp_weekly : 0;
		const ahead = await this.db
			.prepare(
				`SELECT COUNT(*) AS n FROM core_profiles
				 WHERE week_key = ?1 AND xp_weekly > ?2`,
			)
			.bind(weekKey, myXp)
			.first<number>("n");
		return (ahead ?? 0) + 1;
	}

	async getState(
		userId: string,
		opts: { isAdmin: boolean; botUsername: string; siteUrl: string },
		nowMs = Date.now(),
	): Promise<AppStateResponse> {
		const weekKey = isoWeekKey(nowMs);
		const [profileRow, entitlements, lessonRows, completedMap, badgesRes, measRes, rewardsRes, rank] =
			await Promise.all([
				this.loadProfileRow(userId),
				this.getEntitlements(userId, nowMs),
				this.loadActiveLessons(),
				this.loadCompletedMap(userId),
				this.db
					.prepare(`SELECT badge_id FROM core_badges WHERE user_id = ? ORDER BY earned_at ASC`)
					.bind(userId)
					.all<{ badge_id: string }>(),
				this.db
					.prepare(
						`SELECT id, waist_cm, note, recorded_at
						 FROM core_measurements
						 WHERE user_id = ?
						 ORDER BY recorded_at DESC LIMIT 20`,
					)
					.bind(userId)
					.all<{ id: string; waist_cm: number; note: string; recorded_at: number }>(),
				this.db
					.prepare(
						`SELECT reward_id, promo_code, claimed_at
						 FROM core_rewards WHERE user_id = ?`,
					)
					.bind(userId)
					.all<{ reward_id: string; promo_code: string; claimed_at: number }>(),
				this.weeklyRankOf(userId, weekKey),
			]);

		const hasFullAccess = entitlements.some((e) => e.productCode === PRODUCT_CORE_FULL);
		const mainRows = lessonRows.filter((l) => l.lesson_type !== "freeze");
		const freezeRows = lessonRows.filter((l) => l.lesson_type === "freeze");
		const nextUncompleted = mainRows.find((l) => !completedMap.has(l.id))?.id ?? null;
		const onCooldown =
			!opts.isAdmin && profileRow.next_unlock_at !== null && profileRow.next_unlock_at > nowMs;

		const lessons: LessonPublic[] = mainRows.map((l) => {
			let status: LessonPublic["status"];
			if (completedMap.has(l.id)) {
				status = "done";
			} else if (l.is_free !== 1 && !hasFullAccess) {
				status = l.id === nextUncompleted ? "paywall" : "locked";
			} else if (l.id === nextUncompleted) {
				status = onCooldown ? "cooldown" : "current";
			} else {
				status = "locked";
			}

			return {
				id: l.id,
				orderNum: l.order_num,
				stage: l.stage,
				title: parseLocalized(l.title_json),
				desc: parseLocalized(l.desc_json),
				equip: parseLocalized(l.equip_json),
				durationSec: l.duration_sec,
				isFree: l.is_free === 1,
				isBoss: l.is_boss === 1,
				isFreeze: false,
				xpReward: l.xp_reward,
				status,
				lastDifficulty: completedMap.get(l.id) ?? null,
			};
		});

		const freezeLessons: LessonPublic[] = freezeRows.map((l) => {
			const status: LessonPublic["status"] = completedMap.has(l.id)
				? "done"
				: l.is_free !== 1 && !hasFullAccess
					? "paywall"
					: "current";
			return {
				id: l.id,
				orderNum: l.order_num,
				stage: l.stage,
				title: parseLocalized(l.title_json),
				desc: parseLocalized(l.desc_json),
				equip: parseLocalized(l.equip_json),
				durationSec: l.duration_sec,
				isFree: l.is_free === 1,
				isBoss: false,
				isFreeze: true,
				xpReward: l.xp_reward,
				status,
				lastDifficulty: completedMap.get(l.id) ?? null,
			};
		});

		return {
			profile: toPublicProfile(profileRow, weekKey),
			hasFullAccess,
			entitlements,
			lessons,
			freezeLessons,
			badges: badgesRes.results.map((b) => b.badge_id),
			measurements: measRes.results.map((m) => ({
				id: m.id,
				waistCm: m.waist_cm,
				note: m.note,
				recordedAt: m.recorded_at,
			})),
			rewards: rewardsRes.results.map((r) => ({
				rewardId: r.reward_id,
				promoCode: r.promo_code,
				claimedAt: r.claimed_at,
			})),
			weeklyRank: rank,
			isAdmin: opts.isAdmin,
			botUsername: opts.botUsername,
			siteUrl: opts.siteUrl,
			serverTime: nowMs,
		};
	}

	/** 15-second onboarding quiz + medical disclaimer -> awards +50 XP once. */
	async completeOnboarding(
		userId: string,
		input: { goal: string; reminderSlot: string; timezone?: string; disclaimerAccepted: boolean },
		nowMs = Date.now(),
	): Promise<{ profile: CoreProfile; xpAwarded: number }> {
		if (!input.disclaimerAccepted) {
			throw new ApiError(400, "disclaimer_required", "Medical disclaimer must be accepted");
		}
		const validGoals = new Set(["flat_belly", "strong_back", "back_in_shape"]);
		const validSlots = new Set(["08:30", "13:00", "19:30", "none"]);
		const goal = validGoals.has(input.goal) ? input.goal : "flat_belly";
		const slot = validSlots.has(input.reminderSlot) ? input.reminderSlot : "08:30";
		const tz = sanitizeTimezone(input.timezone);
		const weekKey = isoWeekKey(nowMs);

		const existing = await this.loadProfileRow(userId);
		const alreadyOnboarded = existing.onboarded_at !== null;
		const xpAwarded = alreadyOnboarded ? 0 : XP_ONBOARDING;
		const sameWeek = existing.week_key === weekKey;
		const nextWeeklyXp = (sameWeek ? existing.xp_weekly : 0) + xpAwarded;
		const nextWeeklyWorkouts = sameWeek ? existing.weekly_workouts : 0;

		await this.db
			.prepare(
				`UPDATE core_profiles
				 SET goal = ?1, reminder_slot = ?2, timezone = ?3,
				     disclaimer_accepted_at = COALESCE(disclaimer_accepted_at, ?4),
				     onboarded_at = COALESCE(onboarded_at, ?4),
				     xp_total = xp_total + ?5,
				     xp_weekly = ?6,
				     weekly_workouts = ?7,
				     week_key = ?8,
				     updated_at = ?4
				 WHERE user_id = ?9`,
			)
			.bind(goal, slot, tz, nowMs, xpAwarded, nextWeeklyXp, nextWeeklyWorkouts, weekKey, userId)
			.run();

		const updated = await this.loadProfileRow(userId);
		return { profile: toPublicProfile(updated, weekKey), xpAwarded };
	}

	/**
	 * Gatekeeper for video delivery: checks entitlements, lesson progression order, and anti-binge cooldown
	 * BEFORE returning `videoRef` to the client.
	 */
	async startLesson(
		userId: string,
		lessonId: number,
		opts: { isAdmin: boolean },
		nowMs = Date.now(),
	): Promise<StartLessonResponse> {
		const [profile, lessonRows, completedMap, hasFull] = await Promise.all([
			this.loadProfileRow(userId),
			this.loadActiveLessons(),
			this.loadCompletedMap(userId),
			this.hasFullAccess(userId, nowMs),
		]);

		const lesson = lessonRows.find((l) => l.id === lessonId);
		if (!lesson) throw new ApiError(404, "lesson_not_found", "Lesson not found");

		const isRepeat = completedMap.has(lesson.id);
		const isFreeze = lesson.lesson_type === "freeze";
		if (lesson.is_free !== 1 && !hasFull) {
			const weekKey = isoWeekKey(nowMs);
			const rank = await this.weeklyRankOf(userId, weekKey);
			throw new ApiError(402, "paywall_required", "Full access required", {
				xpTotal: profile.xp_total,
				streakCount: profile.streak_count,
				weeklyRank: rank,
			});
		}

		if (!isRepeat && !isFreeze) {
			const mainRows = lessonRows.filter((l) => l.lesson_type !== "freeze");
			const nextUncompleted = mainRows.find((l) => !completedMap.has(l.id))?.id ?? null;
			if (lesson.id !== nextUncompleted) {
				throw new ApiError(403, "lesson_locked", "Complete previous lessons first");
			}
			if (!opts.isAdmin && profile.next_unlock_at !== null && profile.next_unlock_at > nowMs) {
				throw new ApiError(429, "cooldown_active", "Recovery cooldown active", {
					nextUnlockAt: profile.next_unlock_at,
				});
			}
		}

		return {
			lessonId: lesson.id,
			videoProvider: lesson.video_provider === "cf_stream" ? "cf_stream" : "youtube",
			videoRef: lesson.video_ref,
			durationSec: lesson.duration_sec,
			isRepeat,
		};
	}

	async completeLesson(
		userId: string,
		lessonId: number,
		input: { difficulty: number; feeling: number; watchPct?: number },
		opts: { isAdmin: boolean; cooldownHours: number },
		nowMs = Date.now(),
	): Promise<CompleteLessonResponse> {
		const difficulty = Math.min(5, Math.max(1, Math.round(Number(input.difficulty) || 3)));
		const feeling = Math.min(3, Math.max(1, Math.round(Number(input.feeling) || 1)));
		const watchPct = Math.min(100, Math.max(0, Math.round(Number(input.watchPct) || 0)));

		// Re-run server-side eligibility check so clients cannot bypass paywall/order/cooldown.
		const startInfo = await this.startLesson(userId, lessonId, { isAdmin: opts.isAdmin }, nowMs);
		const [profile, lessonRows, completedMap, existingBadgesRes] = await Promise.all([
			this.loadProfileRow(userId),
			this.loadActiveLessons(),
			this.loadCompletedMap(userId),
			this.db
				.prepare(`SELECT badge_id FROM core_badges WHERE user_id = ?`)
				.bind(userId)
				.all<{ badge_id: string }>(),
		]);

		const lesson = lessonRows.find((l) => l.id === lessonId)!;
		const isRepeat = startInfo.isRepeat;
		const isFreeze = lesson.lesson_type === "freeze";
		const weekKey = isoWeekKey(nowMs);
		const { hour } = localParts(nowMs, profile.timezone);

		// Healthy 72-hour rhythm streak with automatic Freeze Shield protection.
		let nextStreak = profile.streak_count;
		let nextFreezes = profile.freezes_left;
		let shieldUsed = false;
		let shieldAwarded = false;

		if (profile.last_workout_at === null) {
			nextStreak = 1;
		} else {
			const gap = nowMs - profile.last_workout_at;
			if (gap <= RHYTHM_WINDOW_MS) {
				nextStreak = profile.streak_count + 1;
			} else if (profile.freezes_left > 0 && profile.streak_count > 0) {
				nextFreezes = profile.freezes_left - 1;
				shieldUsed = true;
				nextStreak = profile.streak_count + 1;
			} else {
				nextStreak = 1;
			}
		}

		if (isFreeze && !isRepeat) {
			nextFreezes += 1;
			shieldAwarded = true;
		}

		const base = isRepeat ? XP_REPEAT : lesson.xp_reward;
		const streakBonus = isRepeat ? 0 : Math.min(nextStreak * XP_STREAK_STEP, XP_STREAK_MAX);
		const earlyBird = hour < 11 ? XP_EARLY_BIRD : 0;
		const xpEarned = base + streakBonus + earlyBird;

		const sameWeek = profile.week_key === weekKey;
		const nextWeeklyXp = (sameWeek ? profile.xp_weekly : 0) + xpEarned;
		const nextWeeklyWorkouts = (sameWeek ? profile.weekly_workouts : 0) + 1;
		const nextBestStreak = Math.max(profile.best_streak, nextStreak);
		const nextUnlockAt =
			!isRepeat && !isFreeze && opts.cooldownHours > 0
				? nowMs + opts.cooldownHours * 3600 * 1000
				: profile.next_unlock_at;

		const mainRows = lessonRows.filter((l) => l.lesson_type !== "freeze");
		const mainCompletedBefore = mainRows.filter((l) => completedMap.has(l.id)).length;
		const completedMainCountAfter = !isFreeze && !isRepeat ? mainCompletedBefore + 1 : mainCompletedBefore;
		const completedTotalAfter = isRepeat ? completedMap.size : completedMap.size + 1;
		const ownedBadges = new Set(existingBadgesRes.results.map((b) => b.badge_id));
		const newBadges: string[] = [];
		const grant = (id: string) => {
			if (!ownedBadges.has(id)) {
				ownedBadges.add(id);
				newBadges.push(id);
			}
		};

		if (completedTotalAfter >= 1) grant("first");
		if (hour < 11) grant("early");
		if (hour >= 21) grant("night");
		if (nextStreak >= 3) grant("streak3");
		if (completedMainCountAfter >= Math.ceil(mainRows.length / 2)) grant("half");
		if (lesson.is_boss === 1 && !isRepeat) grant("boss");

		const stmts: D1PreparedStatement[] = [
			this.db
				.prepare(
					`INSERT INTO core_completions
					 (id, user_id, lesson_id, completed_at, difficulty, feeling, watch_pct, xp_earned, is_repeat)
					 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
				)
				.bind(
					crypto.randomUUID(),
					userId,
					lessonId,
					nowMs,
					difficulty,
					feeling,
					watchPct,
					xpEarned,
					isRepeat ? 1 : 0,
				),
			this.db
				.prepare(
					`UPDATE core_profiles
					 SET xp_total = xp_total + ?1,
					     xp_weekly = ?2,
					     weekly_workouts = ?3,
					     week_key = ?4,
					     streak_count = ?5,
					     best_streak = ?6,
					     freezes_left = ?7,
					     last_workout_at = ?8,
					     next_unlock_at = ?9,
					     updated_at = ?8
					 WHERE user_id = ?10`,
				)
				.bind(
					xpEarned,
					nextWeeklyXp,
					nextWeeklyWorkouts,
					weekKey,
					nextStreak,
					nextBestStreak,
					nextFreezes,
					nowMs,
					nextUnlockAt,
					userId,
				),
		];

		for (const badgeId of newBadges) {
			stmts.push(
				this.db
					.prepare(
						`INSERT OR IGNORE INTO core_badges (user_id, badge_id, earned_at) VALUES (?1, ?2, ?3)`,
					)
					.bind(userId, badgeId, nowMs),
			);
		}

		await this.db.batch(stmts);
		const updated = await this.loadProfileRow(userId);

		return {
			xpEarned,
			breakdown: { base, streak: streakBonus, earlyBird },
			shieldUsed,
			shieldAwarded,
			newBadges,
			nextUnlockAt,
			profile: toPublicProfile(updated, weekKey),
		};
	}

	async getLeaderboard(userId: string, nowMs = Date.now()): Promise<LeaderboardResponse> {
		const weekKey = isoWeekKey(nowMs);
		const profile = await this.loadProfileRow(userId);
		const { dayKey } = localParts(nowMs, profile.timezone);

		const [{ results }, reacted] = await Promise.all([
			this.db
				.prepare(
					`SELECT user_id, nickname, avatar, xp_weekly, streak_count
					 FROM core_profiles
					 WHERE week_key = ?1 AND xp_weekly > 0
					 ORDER BY xp_weekly DESC, updated_at ASC
					 LIMIT 25`,
				)
				.bind(weekKey)
				.all<{
					user_id: string;
					nickname: string;
					avatar: string;
					xp_weekly: number;
					streak_count: number;
				}>(),
			this.db
				.prepare(`SELECT to_user_id FROM core_reactions WHERE from_user_id = ?1 AND day_key = ?2`)
				.bind(userId, dayKey)
				.first<{ to_user_id: string }>(),
		]);

		const entries: LeaderboardEntry[] = results.map((r, idx) => ({
			userId: r.user_id,
			rank: idx + 1,
			nickname: r.nickname,
			avatar: r.avatar,
			xpWeekly: r.xp_weekly,
			streakCount: r.streak_count,
			isMe: r.user_id === userId,
		}));

		const myXp = profile.week_key === weekKey ? profile.xp_weekly : 0;
		const myRank = (await this.weeklyRankOf(userId, weekKey)) ?? entries.length + 1;

		// Find the closest participant strictly above current user to power the Sticky Row hint.
		const above = await this.db
			.prepare(
				`SELECT xp_weekly FROM core_profiles
				 WHERE week_key = ?1 AND xp_weekly > ?2
				 ORDER BY xp_weekly ASC LIMIT 1`,
			)
			.bind(weekKey, myXp)
			.first<{ xp_weekly: number }>();

		return {
			weekKey,
			entries,
			me: {
				rank: myRank,
				xpWeekly: myXp,
				xpToNext: above ? above.xp_weekly - myXp + 1 : null,
				nextRank: myRank > 1 ? myRank - 1 : null,
			},
			reactedTodayTo: reacted?.to_user_id ?? null,
		};
	}

	async reactLeaderboard(
		fromUserId: string,
		toUserId: string,
		emoji: string,
		nowMs = Date.now(),
	): Promise<{ xpAwarded: number }> {
		if (!toUserId || toUserId === fromUserId) {
			throw new ApiError(400, "invalid_target", "Cannot react to yourself");
		}
		if (emoji !== "👏" && emoji !== "🔥") {
			throw new ApiError(400, "invalid_emoji", "Allowed reactions: 👏 or 🔥");
		}
		const profile = await this.loadProfileRow(fromUserId);
		const { dayKey } = localParts(nowMs, profile.timezone);
		const weekKey = isoWeekKey(nowMs);

		const ins = await this.db
			.prepare(
				`INSERT OR IGNORE INTO core_reactions (from_user_id, to_user_id, day_key, emoji, created_at)
				 VALUES (?1, ?2, ?3, ?4, ?5)`,
			)
			.bind(fromUserId, toUserId, dayKey, emoji, nowMs)
			.run();

		if (ins.meta.changes === 0) {
			throw new ApiError(409, "already_reacted", "Daily reaction already used");
		}

		const sameWeek = profile.week_key === weekKey;
		const nextWeeklyXp = (sameWeek ? profile.xp_weekly : 0) + XP_DAILY_REACTION;
		const nextWeeklyWorkouts = sameWeek ? profile.weekly_workouts : 0;

		await this.db
			.prepare(
				`UPDATE core_profiles
				 SET xp_total = xp_total + ?1, xp_weekly = ?2, weekly_workouts = ?3, week_key = ?4, updated_at = ?5
				 WHERE user_id = ?6`,
			)
			.bind(XP_DAILY_REACTION, nextWeeklyXp, nextWeeklyWorkouts, weekKey, nowMs, fromUserId)
			.run();

		return { xpAwarded: XP_DAILY_REACTION };
	}

	async updateProfile(
		userId: string,
		input: { nickname?: string; avatar?: string; reminderSlot?: string; timezone?: string },
		nowMs = Date.now(),
	): Promise<CoreProfile> {
		const existing = await this.loadProfileRow(userId);
		const nickname =
			input.nickname !== undefined
				? input.nickname.trim().slice(0, 24) || existing.nickname
				: existing.nickname;
		const allowedAvatars = new Set(["🔥", "🧘‍♀️", "💪", "✨", "🍑", "🌸", "⚡", "👑"]);
		const avatar =
			input.avatar && allowedAvatars.has(input.avatar) ? input.avatar : existing.avatar;
		const validSlots = new Set(["08:30", "13:00", "19:30", "none"]);
		const reminderSlot =
			input.reminderSlot && validSlots.has(input.reminderSlot)
				? input.reminderSlot
				: existing.reminder_slot;
		const timezone = input.timezone ? sanitizeTimezone(input.timezone) : existing.timezone;

		await this.db
			.prepare(
				`UPDATE core_profiles
				 SET nickname = ?1, avatar = ?2, reminder_slot = ?3, timezone = ?4, updated_at = ?5
				 WHERE user_id = ?6`,
			)
			.bind(nickname, avatar, reminderSlot, timezone, nowMs, userId)
			.run();

		return toPublicProfile(await this.loadProfileRow(userId), isoWeekKey(nowMs));
	}

	async addMeasurement(
		userId: string,
		input: { waistCm: number; note?: string },
		nowMs = Date.now(),
	): Promise<{ measurement: MeasurementItem; xpAwarded: number }> {
		const cm = Number(input.waistCm);
		if (!Number.isFinite(cm) || cm < 40 || cm > 180) {
			throw new ApiError(400, "invalid_waist", "Waist must be between 40 and 180 cm");
		}
		const note = String(input.note ?? "")
			.trim()
			.slice(0, 120);
		const profile = await this.loadProfileRow(userId);
		const weekKey = isoWeekKey(nowMs);

		const recent = await this.db
			.prepare(
				`SELECT recorded_at FROM core_measurements
				 WHERE user_id = ? ORDER BY recorded_at DESC LIMIT 1`,
			)
			.bind(userId)
			.first<{ recorded_at: number }>();

		const xpAwarded = !recent || nowMs - recent.recorded_at >= 7 * 86400 * 1000 ? XP_WAIST_WEEKLY : 0;
		const id = crypto.randomUUID();
		const sameWeek = profile.week_key === weekKey;
		const nextWeeklyXp = (sameWeek ? profile.xp_weekly : 0) + xpAwarded;
		const nextWeeklyWorkouts = sameWeek ? profile.weekly_workouts : 0;

		const stmts: D1PreparedStatement[] = [
			this.db
				.prepare(
					`INSERT INTO core_measurements (id, user_id, waist_cm, note, recorded_at)
					 VALUES (?1, ?2, ?3, ?4, ?5)`,
				)
				.bind(id, userId, Math.round(cm * 10) / 10, note, nowMs),
			this.db
				.prepare(
					`INSERT OR IGNORE INTO core_badges (user_id, badge_id, earned_at) VALUES (?1, 'waist', ?2)`,
				)
				.bind(userId, nowMs),
		];
		if (xpAwarded > 0) {
			stmts.push(
				this.db
					.prepare(
						`UPDATE core_profiles
						 SET xp_total = xp_total + ?1, xp_weekly = ?2, weekly_workouts = ?3, week_key = ?4, updated_at = ?5
						 WHERE user_id = ?6`,
					)
					.bind(xpAwarded, nextWeeklyXp, nextWeeklyWorkouts, weekKey, nowMs, userId),
			);
		}
		await this.db.batch(stmts);

		return {
			measurement: { id, waistCm: Math.round(cm * 10) / 10, note, recordedAt: nowMs },
			xpAwarded,
		};
	}

	async claimReward(userId: string, rewardId: string, nowMs = Date.now()): Promise<RewardItem> {
		const thresholds: Record<string, { xp: number; prefix: string }> = {
			discount_15: { xp: REWARD_DISCOUNT_XP, prefix: "CORE15" },
			video_review: { xp: REWARD_REVIEW_XP, prefix: "LIZREV" },
		};
		const spec = thresholds[rewardId];
		if (!spec) throw new ApiError(400, "unknown_reward", "Unknown reward");

		const existing = await this.db
			.prepare(`SELECT reward_id, promo_code, claimed_at FROM core_rewards WHERE user_id = ?1 AND reward_id = ?2`)
			.bind(userId, rewardId)
			.first<{ reward_id: string; promo_code: string; claimed_at: number }>();
		if (existing) {
			return {
				rewardId: existing.reward_id,
				promoCode: existing.promo_code,
				claimedAt: existing.claimed_at,
			};
		}

		const profile = await this.loadProfileRow(userId);
		if (profile.xp_total < spec.xp) {
			throw new ApiError(403, "insufficient_xp", `Need ${spec.xp} XP`, { requiredXp: spec.xp });
		}

		const promoCode = `${spec.prefix}-${shortPromoSuffix()}`;
		await this.db
			.prepare(
				`INSERT INTO core_rewards (user_id, reward_id, promo_code, claimed_at)
				 VALUES (?1, ?2, ?3, ?4)`,
			)
			.bind(userId, rewardId, promoCode, nowMs)
			.run();

		return { rewardId, promoCode, claimedAt: nowMs };
	}

	async claimShareShield(userId: string, nowMs = Date.now()): Promise<{ freezesLeft: number; granted: boolean }> {
		const res = await this.db
			.prepare(
				`UPDATE core_profiles
				 SET freezes_left = freezes_left + 1, share_shield_claimed = 1, updated_at = ?1
				 WHERE user_id = ?2 AND share_shield_claimed = 0
				 RETURNING freezes_left`,
			)
			.bind(nowMs, userId)
			.first<{ freezes_left: number }>();

		if (res) return { freezesLeft: res.freezes_left, granted: true };
		const profile = await this.loadProfileRow(userId);
		return { freezesLeft: profile.freezes_left, granted: false };
	}

	/** Full account & PII deletion (Apple App Store & Google Play mandatory compliance). */
	async deleteAccount(userId: string, nowMs = Date.now()): Promise<void> {
		const row = await this.db
			.prepare(`SELECT tg_user_id FROM app_users WHERE id = ?`)
			.bind(userId)
			.first<{ tg_user_id: number | null }>();
		if (!row) return;

		const stmts: D1PreparedStatement[] = [
			this.db.prepare(`DELETE FROM core_reactions WHERE from_user_id = ? OR to_user_id = ?`).bind(userId, userId),
			this.db.prepare(`DELETE FROM core_completions WHERE user_id = ?`).bind(userId),
			this.db.prepare(`DELETE FROM core_badges WHERE user_id = ?`).bind(userId),
			this.db.prepare(`DELETE FROM core_measurements WHERE user_id = ?`).bind(userId),
			this.db.prepare(`DELETE FROM core_rewards WHERE user_id = ?`).bind(userId),
			this.db.prepare(`DELETE FROM core_profiles WHERE user_id = ?`).bind(userId),
			this.db.prepare(`DELETE FROM user_entitlements WHERE user_id = ?`).bind(userId),
			this.db.prepare(`DELETE FROM auth_identities WHERE user_id = ?`).bind(userId),
			this.db.prepare(`DELETE FROM app_users WHERE id = ?`).bind(userId),
		];

		if (row.tg_user_id !== null) {
			// Scrub PII from bot-worker customers row while keeping anonymized accounting orders intact.
			stmts.push(
				this.db
					.prepare(`UPDATE customers SET name = '', username = '', updated_at = ?1 WHERE user_id = ?2`)
					.bind(nowMs, row.tg_user_id),
			);
		}
		await this.db.batch(stmts);
	}
}
