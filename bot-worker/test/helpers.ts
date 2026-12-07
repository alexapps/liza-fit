import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import type { BotApi, Keyboard, Update } from "../src/telegram.ts";

export async function freshDb() {
	await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
	await env.DB.batch(
		["customers", "access", "claims", "waitlist", "orders"].map((t) =>
			env.DB.prepare(`DELETE FROM ${t}`),
		),
	);
}

export interface Sent {
	chat: number;
	text: string;
	kb?: Keyboard;
}

export class FakeApi implements BotApi {
	msgs: Sent[] = [];
	invites: number[] = [];
	approved: number[] = [];
	removed: number[] = [];
	async sendMessage(chat: number, text: string, kb?: Keyboard) {
		this.msgs.push({ chat, text, kb });
	}
	async answerCallback() {}
	async createPersonalInvite(chatId: number) {
		this.invites.push(chatId);
		return "https://t.me/+invite";
	}
	async approveJoinRequest(_chat: number, userId: number) {
		this.approved.push(userId);
	}
	async removeMember(_chat: number, userId: number) {
		this.removed.push(userId);
	}
	last() {
		return this.msgs[this.msgs.length - 1];
	}
	to(chat: number) {
		return this.msgs.filter((m) => m.chat === chat);
	}
}

let n = 0;
export const msg = (from: number, text: string, language_code?: string): Update => ({
	update_id: ++n,
	message: {
		message_id: n,
		from: { id: from, first_name: "Olha", language_code },
		chat: { id: from },
		text,
	},
});
export const cb = (from: number, data: string): Update => ({
	update_id: ++n,
	callback_query: {
		id: "q",
		from: { id: from, first_name: "Olha" },
		message: { message_id: 1, chat: { id: from } },
		data,
	},
});
