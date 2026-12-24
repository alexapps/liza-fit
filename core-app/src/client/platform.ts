// Cross-platform adapter isolating Telegram Mini App, Web/PWA, and future Capacitor (iOS/Android) calls.
// No UI screen should ever touch `window.Telegram.WebApp` directly.

import type { Lang } from "../shared/types.ts";

interface TgWebApp {
	initData: string;
	initDataUnsafe?: {
		user?: {
			id?: number;
			first_name?: string;
			language_code?: string;
		};
	};
	ready(): void;
	expand(): void;
	setHeaderColor?(color: string): void;
	setBackgroundColor?(color: string): void;
	openTelegramLink?(url: string): void;
	openLink?(url: string): void;
	close?(): void;
	HapticFeedback?: {
		impactOccurred(style: "light" | "medium" | "heavy" | "rigid" | "soft"): void;
		notificationOccurred(type: "error" | "success" | "warning"): void;
		selectionChanged(): void;
	};
}

declare global {
	interface Window {
		Telegram?: { WebApp?: TgWebApp };
	}
}

export type PlatformKind = "telegram" | "web";
export type BillingMode = "external" | "store_iap";

class PlatformAdapter {
	private wakeLock: WakeLockSentinel | null = null;
	private wakeWanted = false;

	private get tg(): TgWebApp | undefined {
		return window.Telegram?.WebApp;
	}

	get kind(): PlatformKind {
		return this.tg?.initData ? "telegram" : "web";
	}

	get billingMode(): BillingMode {
		// Future Capacitor store builds override this to "store_iap" at build time.
		return "external";
	}

	get initData(): string {
		return this.tg?.initData ?? "";
	}

	init(): void {
		const tg = this.tg;
		if (tg) {
			try {
				tg.ready();
				tg.expand();
				tg.setHeaderColor?.("#130e0c");
				tg.setBackgroundColor?.("#17110f");
			} catch {
				// Ignore on older Telegram clients
			}
		}

		document.addEventListener("visibilitychange", () => {
			if (document.visibilityState === "visible" && this.wakeWanted) {
				void this.requestWakeLock();
			}
		});
	}

	getTimezone(): string {
		try {
			return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Kyiv";
		} catch {
			return "Europe/Kyiv";
		}
	}

	getInitialLang(): Lang {
		try {
			const saved = localStorage.getItem("coachliz_core_lang");
			if (saved === "uk" || saved === "ru" || saved === "en") return saved;
		} catch {}
		const raw = (this.tg?.initDataUnsafe?.user?.language_code ?? navigator.language ?? "uk").toLowerCase();
		if (raw.startsWith("ru")) return "ru";
		if (raw.startsWith("en")) return "en";
		return "uk";
	}

	saveLang(lang: Lang): void {
		try {
			localStorage.setItem("coachliz_core_lang", lang);
		} catch {}
	}

	hasSeenGuide(): boolean {
		try {
			return localStorage.getItem("coachliz_core_guide_seen_v1") === "1";
		} catch {
			return false;
		}
	}

	markGuideSeen(): void {
		try {
			localStorage.setItem("coachliz_core_guide_seen_v1", "1");
		} catch {}
	}

	isHelperBannerDismissed(): boolean {
		try {
			return localStorage.getItem("coachliz_core_helper_dismissed_v1") === "1";
		} catch {
			return false;
		}
	}

	dismissHelperBanner(): void {
		try {
			localStorage.setItem("coachliz_core_helper_dismissed_v1", "1");
		} catch {}
	}

	hapticImpact(style: "light" | "medium" | "heavy" = "medium"): void {
		try {
			this.tg?.HapticFeedback?.impactOccurred(style);
		} catch {}
	}

	hapticNotify(type: "success" | "warning" | "error"): void {
		try {
			this.tg?.HapticFeedback?.notificationOccurred(type);
		} catch {}
	}

	hapticSelect(): void {
		try {
			this.tg?.HapticFeedback?.selectionChanged();
		} catch {}
	}

	openTelegramLink(url: string): void {
		if (this.tg?.openTelegramLink) {
			this.tg.openTelegramLink(url);
		} else {
			window.open(url, "_blank", "noopener");
		}
	}

	openExternal(url: string): void {
		if (this.tg?.openLink) {
			this.tg.openLink(url);
		} else {
			window.open(url, "_blank", "noopener");
		}
	}

	/** Keep Screen Awake during 30-min workouts on the floor (Screen Wake Lock API). */
	async keepAwake(enable: boolean): Promise<void> {
		this.wakeWanted = enable;
		if (!enable) {
			if (this.wakeLock) {
				await this.wakeLock.release().catch(() => {});
				this.wakeLock = null;
			}
			return;
		}
		await this.requestWakeLock();
	}

	private async requestWakeLock(): Promise<void> {
		if (!("wakeLock" in navigator)) return;
		try {
			this.wakeLock = await navigator.wakeLock.request("screen");
		} catch {
			// Best-effort (low battery or unsupported browser)
		}
	}
}

export const platform = new PlatformAdapter();
