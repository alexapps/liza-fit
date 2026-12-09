import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	plugins: [
		cloudflareTest(async () => ({
			config: true,
			miniflare: {
				bindings: {
					TEST_MIGRATIONS: await readD1Migrations("../bot-worker/migrations"),
					ADMIN_IDS: "92850147",
					BOT_USERNAME: "coach_liz_bot",
					SITE_URL: "https://coachliz.fitness",
					COOLDOWN_HOURS: "16",
					REVIEW_BUILD_VERSION: "",
					BOT_TOKEN: "123456:test-bot-token",
				},
			},
		})),
	],
});
