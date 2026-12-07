-- Customers who talked to the bot.
CREATE TABLE customers (
	user_id    INTEGER PRIMARY KEY,           -- Telegram user id
	name       TEXT    NOT NULL DEFAULT '',
	username   TEXT    NOT NULL DEFAULT '',
	lang       TEXT    NOT NULL DEFAULT '',   -- chosen interface language ('' = from Telegram)
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

-- Paid access to a course channel.
CREATE TABLE access (
	user_id    INTEGER NOT NULL,
	course_id  TEXT    NOT NULL,
	source     TEXT    NOT NULL,              -- 'admin' | provider name
	granted_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, course_id)
);

-- "I paid" presses waiting for an admin (manual mode).
CREATE TABLE claims (
	user_id    INTEGER NOT NULL,
	course_id  TEXT    NOT NULL,
	claimed_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, course_id)
);

CREATE TABLE waitlist (
	user_id   INTEGER NOT NULL,
	course_id TEXT    NOT NULL,
	joined_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, course_id)
);

-- Acquiring payment attempts.
CREATE TABLE orders (
	id         TEXT    PRIMARY KEY,           -- sent to the provider as reference
	user_id    INTEGER NOT NULL,
	course_id  TEXT    NOT NULL,
	amount_kop INTEGER NOT NULL,
	provider   TEXT    NOT NULL,
	ref        TEXT    NOT NULL DEFAULT '',   -- provider invoice id
	status     TEXT    NOT NULL,              -- pending | paid | failed | refunded
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE INDEX orders_user ON orders (user_id);
