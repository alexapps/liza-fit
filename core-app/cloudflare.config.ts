import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

declare const process: { env: Record<string, string | undefined> };

// Deep Core Challenge Mini App & cross-platform API.
// Separate Worker from coachliz-bot and coachliz-fitness so UI deploys never break bot webhooks,
// while sharing the same D1 database (`coachliz-bot`) for seamless access & entitlements sync.
export default defineConfig({
	accountId: "2fbad807bbbe719d9617d4a7c0e60f27",
	worker: {
		name: "coachliz-core",
		compatibilityDate: "2026-12-09",
		entrypoint,
		domains: ["app.coachliz.fitness"],
		assets: {
			notFoundHandling: "single-page-application",
			runWorkerFirst: ["/api/*", "/healthz"],
		},
		observability: {
			enabled: true,
			traces: { enabled: true },
		},
		env: {
			DB: bindings.d1({ name: "coachliz-bot" }),
			ADMIN_IDS: bindings.text(process.env.ADMIN_IDS || "92850147,5027087653"),
			BOT_USERNAME: bindings.text(process.env.BOT_USERNAME ?? "coach_liz_bot"),
			SITE_URL: bindings.text(process.env.SITE_URL ?? "https://coachliz.fitness"),
			COOLDOWN_HOURS: bindings.text(process.env.COOLDOWN_HOURS ?? "16"),
			REVIEW_BUILD_VERSION: bindings.text(process.env.REVIEW_BUILD_VERSION ?? ""),
			// Same Telegram Bot API token as coachliz-bot (used for HMAC-SHA256 initData validation).
			// Set via `scripts/first-deploy.sh` or `cf deploy --secrets-file`, never committed.
			BOT_TOKEN: bindings.secret(),
		},
	},
});
