// Typed API client talking to the Cloudflare Worker backend (`/api/v1/*`).

import type {
	AppStateResponse,
	CompleteLessonResponse,
	CoreProfile,
	LeaderboardResponse,
	MeasurementItem,
	RemoteConfigResponse,
	RewardItem,
	StartLessonResponse,
} from "../shared/types.ts";
import { platform } from "./platform.ts";

export class ClientApiError extends Error {
	constructor(
		public status: number,
		public code: string,
		message: string,
		public payload: Record<string, unknown> = {},
	) {
		super(message);
	}
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
	const headers = new Headers(init.headers);
	headers.set("X-App-Version", "1.0.0");
	if (platform.initData) {
		headers.set("X-Telegram-Init-Data", platform.initData);
	}
	if (init.body && !headers.has("content-type")) {
		headers.set("content-type", "application/json");
	}

	const res = await fetch(path, { ...init, headers });
	const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
	if (!res.ok) {
		throw new ClientApiError(
			res.status,
			String(data.error ?? "request_failed"),
			String(data.message ?? res.statusText),
			data,
		);
	}
	return data as T;
}

export const api = {
	getConfig: () => request<RemoteConfigResponse>("/api/v1/config"),
	getState: () => request<AppStateResponse>("/api/v1/state"),
	onboarding: (body: {
		goal: string;
		reminderSlot: string;
		timezone: string;
		disclaimerAccepted: boolean;
	}) =>
		request<{ profile: CoreProfile; xpAwarded: number }>("/api/v1/onboarding", {
			method: "POST",
			body: JSON.stringify(body),
		}),
	startLesson: (lessonId: number) =>
		request<StartLessonResponse>(`/api/v1/lesson/${lessonId}/start`, { method: "POST" }),
	completeLesson: (
		lessonId: number,
		body: { difficulty: number; feeling: number; watchPct: number },
	) =>
		request<CompleteLessonResponse>(`/api/v1/lesson/${lessonId}/complete`, {
			method: "POST",
			body: JSON.stringify(body),
		}),
	getLeaderboard: () => request<LeaderboardResponse>("/api/v1/leaderboard"),
	reactLeaderboard: (toUserId: string, emoji: "👏" | "🔥") =>
		request<{ xpAwarded: number }>("/api/v1/leaderboard/react", {
			method: "POST",
			body: JSON.stringify({ toUserId, emoji }),
		}),
	updateProfile: (body: {
		nickname?: string;
		avatar?: string;
		reminderSlot?: string;
		timezone?: string;
	}) =>
		request<{ profile: CoreProfile }>("/api/v1/profile", {
			method: "PATCH",
			body: JSON.stringify(body),
		}),
	addMeasurement: (body: { waistCm: number; note?: string }) =>
		request<{ measurement: MeasurementItem; xpAwarded: number }>("/api/v1/measurements", {
			method: "POST",
			body: JSON.stringify(body),
		}),
	claimReward: (rewardId: "discount_15" | "video_review") =>
		request<{ reward: RewardItem }>("/api/v1/rewards/claim", {
			method: "POST",
			body: JSON.stringify({ rewardId }),
		}),
	claimShareShield: () =>
		request<{ freezesLeft: number; granted: boolean }>("/api/v1/share/shield", {
			method: "POST",
		}),
	deleteAccount: () => request<{ deleted: boolean }>("/api/v1/user", { method: "DELETE" }),
};
