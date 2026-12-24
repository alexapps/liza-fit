// Shared API contract between Cloudflare Worker and Mini App / PWA / future Capacitor client.

export type Lang = "uk" | "ru" | "en";
export type LocalizedText = Record<Lang, string>;

export type Goal = "flat_belly" | "strong_back" | "back_in_shape" | "";
export type ReminderSlot = "08:30" | "13:00" | "19:30" | "none" | "";

export interface Entitlement {
	productCode: string;
	source: string;
	status: string;
	expiresAt: number | null;
}

export interface LessonPublic {
	id: number;
	orderNum: number;
	stage: number;
	title: LocalizedText;
	desc: LocalizedText;
	equip: LocalizedText;
	durationSec: number;
	isFree: boolean;
	isBoss: boolean;
	isFreeze?: boolean;
	xpReward: number;
	status: "done" | "current" | "paywall" | "cooldown" | "locked";
	lastDifficulty: number | null;
}

export interface CoreProfile {
	userId: string;
	tgUserId: number | null;
	nickname: string;
	avatar: string;
	goal: Goal;
	reminderSlot: ReminderSlot;
	timezone: string;
	onboarded: boolean;
	disclaimerAccepted: boolean;
	xpTotal: number;
	xpWeekly: number;
	weeklyWorkouts: number;
	weekKey: string;
	streakCount: number;
	bestStreak: number;
	freezesLeft: number;
	shareShieldClaimed: boolean;
	nextUnlockAt: number | null;
	level: number;
}

export interface MeasurementItem {
	id: string;
	waistCm: number;
	note: string;
	recordedAt: number;
}

export interface RewardItem {
	rewardId: string;
	promoCode: string;
	claimedAt: number;
}

export interface AppStateResponse {
	profile: CoreProfile;
	hasFullAccess: boolean;
	entitlements: Entitlement[];
	lessons: LessonPublic[];
	freezeLessons: LessonPublic[];
	badges: string[];
	measurements: MeasurementItem[];
	rewards: RewardItem[];
	weeklyRank: number | null;
	isAdmin: boolean;
	botUsername: string;
	siteUrl: string;
	serverTime: number;
}

export interface RemoteConfigResponse {
	appVersion: string;
	isReviewBuild: boolean;
	cooldownHours: number;
	xpRules: {
		onboarding: number;
		lessonBase: number;
		repeat: number;
		earlyBird: number;
		streakStep: number;
		streakMax: number;
		waistWeekly: number;
		dailyReaction: number;
	};
	rewardTiers: {
		discount15Xp: number;
		videoReviewXp: number;
	};
	weeklyChestTarget: number;
	botUsername: string;
	siteUrl: string;
}

export interface StartLessonResponse {
	lessonId: number;
	videoProvider: "youtube" | "cf_stream";
	videoRef: string;
	durationSec: number;
	isRepeat: boolean;
}

export interface CompleteLessonResponse {
	xpEarned: number;
	breakdown: {
		base: number;
		streak: number;
		earlyBird: number;
	};
	shieldUsed: boolean;
	shieldAwarded?: boolean;
	newBadges: string[];
	nextUnlockAt: number | null;
	profile: CoreProfile;
}

export interface LeaderboardEntry {
	userId: string;
	rank: number;
	nickname: string;
	avatar: string;
	xpWeekly: number;
	streakCount: number;
	isMe: boolean;
}

export interface LeaderboardResponse {
	weekKey: string;
	entries: LeaderboardEntry[];
	me: {
		rank: number;
		xpWeekly: number;
		xpToNext: number | null;
		nextRank: number | null;
	} | null;
	reactedTodayTo: string | null;
}
