// Minimal Telegram Bot API client (only what the bot uses).

export interface User {
	id: number;
	first_name: string;
	last_name?: string;
	username?: string;
	language_code?: string;
}
export interface Chat {
	id: number;
}
export interface Message {
	message_id: number;
	from?: User;
	chat: Chat;
	text?: string;
}
export interface CallbackQuery {
	id: string;
	from: User;
	message?: Message;
	data?: string;
}
export interface ChatJoinRequest {
	chat: Chat;
	from: User;
	user_chat_id: number;
}
export interface Update {
	update_id: number;
	message?: Message;
	callback_query?: CallbackQuery;
	chat_join_request?: ChatJoinRequest;
}

export interface InlineButton {
	text: string;
	callback_data?: string;
	url?: string;
	web_app?: { url: string };
}
export interface Keyboard {
	inline_keyboard: InlineButton[][];
}
export interface BotCommand {
	command: string;
	description: string;
}

/** What the bot needs from Telegram; faked in tests. */
export interface BotApi {
	sendMessage(chatId: number, text: string, kb?: Keyboard): Promise<void>;
	answerCallback(id: string): Promise<void>;
	createPersonalInvite(chatId: number, name: string, ttlSec: number): Promise<string>;
	approveJoinRequest(chatId: number, userId: number): Promise<void>;
	removeMember(chatId: number, userId: number): Promise<void>;
}

export const ALLOWED_UPDATES = ["message", "callback_query", "chat_join_request"];

export class TelegramApi implements BotApi {
	constructor(
		private token: string,
		private base = "https://api.telegram.org",
	) {}

	async call<T = unknown>(method: string, params: Record<string, unknown>): Promise<T> {
		const res = await fetch(`${this.base}/bot${this.token}/${method}`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(params),
		});
		const body = (await res.json()) as { ok: boolean; result: T; description?: string };
		if (!body.ok) throw new Error(`${method}: ${body.description ?? res.status}`);
		return body.result;
	}

	async sendMessage(chatId: number, text: string, kb?: Keyboard) {
		await this.call("sendMessage", {
			chat_id: chatId,
			text,
			parse_mode: "HTML",
			link_preview_options: { is_disabled: true },
			...(kb ? { reply_markup: kb } : {}),
		});
	}

	async answerCallback(id: string) {
		await this.call("answerCallbackQuery", { callback_query_id: id });
	}

	/** Single-use invite link that expires after ttlSec. */
	async createPersonalInvite(chatId: number, name: string, ttlSec: number) {
		const r = await this.call<{ invite_link: string }>("createChatInviteLink", {
			chat_id: chatId,
			name,
			member_limit: 1,
			expire_date: Math.floor(Date.now() / 1000) + ttlSec,
		});
		return r.invite_link;
	}

	async approveJoinRequest(chatId: number, userId: number) {
		await this.call("approveChatJoinRequest", { chat_id: chatId, user_id: userId });
	}

	/** Kick without a permanent ban. */
	async removeMember(chatId: number, userId: number) {
		await this.call("banChatMember", { chat_id: chatId, user_id: userId });
		await this.call("unbanChatMember", { chat_id: chatId, user_id: userId, only_if_banned: true });
	}

	async setWebhook(url: string, secret: string) {
		await this.call("setWebhook", { url, secret_token: secret, allowed_updates: ALLOWED_UPDATES });
	}

	async getWebhookInfo() {
		return this.call<{ url: string; pending_update_count: number; last_error_message?: string }>(
			"getWebhookInfo",
			{},
		);
	}

	/** lang "" sets the default menu; a code overrides it for that app language. */
	async setCommands(commands: BotCommand[], lang: string) {
		await this.call("setMyCommands", { commands, ...(lang ? { language_code: lang } : {}) });
	}
}
