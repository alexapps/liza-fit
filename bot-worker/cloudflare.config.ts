import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// This file runs in Node.js: deploy-time settings can come from the shell,
// e.g. `PAYMENT_PROVIDER=sandbox npx cf deploy`.
declare const process: { env: Record<string, string | undefined> };

// Telegram bot for coachliz.fitness. Separate Worker from the site, so a bot
// deploy can never break the website.
export default defineConfig({
	accountId: "2fbad807bbbe719d9617d4a7c0e60f27",
	worker: {
		name: "coachliz-bot",
		compatibilityDate: "2026-11-27",
		entrypoint,
		domains: ["bot.coachliz.fitness"],
		observability: { enabled: true },
		// Daily self-check: re-registers the Telegram webhook and command menu.
		triggers: [triggers.scheduled({ schedule: "0 6 * * *" })],
		env: {
			DB: bindings.d1({ name: "coachliz-bot" }),

			// Telegram user ids allowed to use admin commands (comma-separated).
			// Defaults to Liza and Alexandr so a plain `npx cf deploy` keeps them.
			ADMIN_IDS: bindings.text(process.env.ADMIN_IDS || "92850147,5027087653"),
			// "" = manual (admin confirms "I paid"), "monobank" = real acquiring,
			// "sandbox" = fake payments for testing. NEVER deploy sandbox with the
			// real bot: anyone could "pay" with the test button.
			PAYMENT_PROVIDER: bindings.text(process.env.PAYMENT_PROVIDER ?? ""),
			BOT_USERNAME: bindings.text(process.env.BOT_USERNAME ?? "coach_liz_bot"),
			// Public base URL of this Worker (webhooks are registered against it).
			PUBLIC_URL: bindings.text(process.env.PUBLIC_URL ?? "https://bot.coachliz.fitness"),

			// Set with `cf workers secrets update`, never committed.
			// MONO_TOKEN (monobank acquiring) is optional and not declared here.
			BOT_TOKEN: bindings.secret(),
			TG_WEBHOOK_SECRET: bindings.secret(),
		},
	},
});
