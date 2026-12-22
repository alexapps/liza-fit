// All bot state lives in D1 (see migrations/).

export type OrderStatus = "pending" | "paid" | "failed" | "refunded";

export interface Order {
	id: string;
	user_id: number;
	course_id: string;
	amount_kop: number;
	provider: string;
	ref: string;
	status: OrderStatus;
	created_at: number;
	updated_at: number;
}

export interface Customer {
	user_id: number;
	name: string;
	username: string;
	lang: string;
}

export interface Stats {
	users: number;
	paidOrders: number;
	granted: Record<string, number>;
	pending: Record<string, number>;
	waitlist: Record<string, number>;
}

const now = () => Date.now();

function randomId() {
	const b = crypto.getRandomValues(new Uint8Array(6));
	return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export class Store {
	constructor(private db: D1Database) {}

	/** Create or update a customer's name without touching anything else. */
	async touch(userId: number, name: string, username: string) {
		await this.db
			.prepare(
				`INSERT INTO customers (user_id, name, username, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)
				 ON CONFLICT (user_id) DO UPDATE SET name = ?2, username = ?3, updated_at = ?4`,
			)
			.bind(userId, name, username, now())
			.run();
	}

	async customer(userId: number) {
		return this.db
			.prepare(`SELECT user_id, name, username, lang FROM customers WHERE user_id = ?`)
			.bind(userId)
			.first<Customer>();
	}

	async lang(userId: number) {
		return (
			(await this.db
				.prepare(`SELECT lang FROM customers WHERE user_id = ?`)
				.bind(userId)
				.first<string>("lang")) ?? ""
		);
	}

	async setLang(userId: number, lang: string) {
		await this.db
			.prepare(
				`INSERT INTO customers (user_id, lang, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)
				 ON CONFLICT (user_id) DO UPDATE SET lang = ?2, updated_at = ?3`,
			)
			.bind(userId, lang, now())
			.run();
	}

	async hasAccess(userId: number, course: string) {
		const r = await this.db
			.prepare(`SELECT 1 AS x FROM access WHERE user_id = ? AND course_id = ?`)
			.bind(userId, course)
			.first();
		return r !== null;
	}

	async grant(userId: number, course: string, source: string) {
		await this.db.batch([
			this.db
				.prepare(
					`INSERT OR IGNORE INTO access (user_id, course_id, source, granted_at) VALUES (?, ?, ?, ?)`,
				)
				.bind(userId, course, source, now()),
			this.db
				.prepare(`DELETE FROM claims WHERE user_id = ? AND course_id = ?`)
				.bind(userId, course),
		]);
	}

	async revoke(userId: number, course: string) {
		await this.db
			.prepare(`DELETE FROM access WHERE user_id = ? AND course_id = ?`)
			.bind(userId, course)
			.run();
		if (course === "core") {
			// Keep cross-platform user_entitlements in sync when migration 0002 is applied.
			await this.db
				.prepare(
					`UPDATE user_entitlements
					 SET status = 'revoked', updated_at = ?1
					 WHERE product_code = 'deep_core_full'
					   AND user_id IN (SELECT id FROM app_users WHERE tg_user_id = ?2)`,
				)
				.bind(now(), userId)
				.run()
				.catch(() => {});
		}
	}

	async claim(userId: number, course: string) {
		await this.db
			.prepare(`INSERT OR REPLACE INTO claims (user_id, course_id, claimed_at) VALUES (?, ?, ?)`)
			.bind(userId, course, now())
			.run();
	}

	async reject(userId: number, course: string) {
		await this.db
			.prepare(`DELETE FROM claims WHERE user_id = ? AND course_id = ?`)
			.bind(userId, course)
			.run();
	}

	async hasClaim(userId: number, course: string) {
		const r = await this.db
			.prepare(`SELECT 1 AS x FROM claims WHERE user_id = ? AND course_id = ?`)
			.bind(userId, course)
			.first();
		return r !== null;
	}

	/** Returns true if the user was already on the waitlist. */
	async joinWaitlist(userId: number, course: string) {
		const r = await this.db
			.prepare(`INSERT OR IGNORE INTO waitlist (user_id, course_id, joined_at) VALUES (?, ?, ?)`)
			.bind(userId, course, now())
			.run();
		return r.meta.changes === 0;
	}

	async newOrder(
		userId: number,
		course: string,
		amountKop: number,
		provider: string,
	): Promise<Order> {
		const o: Order = {
			id: `${course}-${randomId()}`,
			user_id: userId,
			course_id: course,
			amount_kop: amountKop,
			provider,
			ref: "",
			status: "pending",
			created_at: now(),
			updated_at: now(),
		};
		await this.db
			.prepare(
				`INSERT INTO orders (id, user_id, course_id, amount_kop, provider, ref, status, created_at, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(
				o.id,
				o.user_id,
				o.course_id,
				o.amount_kop,
				o.provider,
				o.ref,
				o.status,
				o.created_at,
				o.updated_at,
			)
			.run();
		return o;
	}

	/** Reuses the open order, so repeated taps keep one number for the bank statement. */
	async openOrder(userId: number, course: string, provider: string, amountKop?: number) {
		return this.db
			.prepare(
				`SELECT * FROM orders
				 WHERE user_id = ?1 AND course_id = ?2 AND provider = ?3 AND status = 'pending'
				   AND (?4 IS NULL OR amount_kop = ?4)
				 ORDER BY created_at DESC, rowid DESC LIMIT 1`,
			)
			.bind(userId, course, provider, amountKop ?? null)
			.first<Order>();
	}

	async setOrderRef(id: string, ref: string) {
		await this.db
			.prepare(`UPDATE orders SET ref = ?, updated_at = ? WHERE id = ?`)
			.bind(ref, now(), id)
			.run();
	}

	async order(id: string) {
		return this.db.prepare(`SELECT * FROM orders WHERE id = ?`).bind(id).first<Order>();
	}

	/**
	 * Atomically moves an order to a new status and reports whether it changed,
	 * so retried webhooks are handled once. A paid order only moves to refunded;
	 * refunded is final.
	 */
	async setOrderStatus(
		id: string,
		status: OrderStatus,
	): Promise<{ order: Order | null; changed: boolean }> {
		const updated = await this.db
			.prepare(
				`UPDATE orders SET status = ?1, updated_at = ?2
				 WHERE id = ?3 AND status != ?1 AND status != 'refunded' AND (status != 'paid' OR ?1 = 'refunded')
				 RETURNING *`,
			)
			.bind(status, now(), id)
			.first<Order>();
		if (updated) return { order: updated, changed: true };
		return { order: await this.order(id), changed: false };
	}

	async stats(): Promise<Stats> {
		const count = async (table: string) => {
			const { results } = await this.db
				.prepare(`SELECT course_id, COUNT(*) AS n FROM ${table} GROUP BY course_id`)
				.all<{ course_id: string; n: number }>();
			return Object.fromEntries(results.map((r) => [r.course_id, r.n]));
		};
		return {
			users: (await this.db.prepare(`SELECT COUNT(*) AS n FROM customers`).first<number>("n")) ?? 0,
			paidOrders:
				(await this.db
					.prepare(`SELECT COUNT(*) AS n FROM orders WHERE status = 'paid' AND provider != 'iban'`)
					.first<number>("n")) ?? 0,
			granted: await count("access"),
			pending: await count("claims"),
			waitlist: await count("waitlist"),
		};
	}
}
