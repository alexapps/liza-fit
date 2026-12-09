-- Deep Core Challenge: cross-platform accounts, entitlements, lessons, and gamification state.
-- Lives in the shared `coachliz-bot` D1 database alongside customers/access/orders/waitlist.

-- Canonical cross-platform user record (Telegram Mini App, Web/PWA, future iOS/Android).
CREATE TABLE app_users (
	id           TEXT    PRIMARY KEY,                 -- UUID v4
	tg_user_id   INTEGER UNIQUE,                      -- nullable link to customers.user_id
	email        TEXT    UNIQUE,                      -- nullable link for Email OTP / mobile app
	is_anonymous INTEGER NOT NULL DEFAULT 0,          -- 1 for guest mode before account linking
	created_at   INTEGER NOT NULL,
	updated_at   INTEGER NOT NULL
);

-- External auth identities (telegram, apple, google, email_otp, anonymous).
CREATE TABLE auth_identities (
	provider         TEXT    NOT NULL,
	provider_subject TEXT    NOT NULL,
	user_id          TEXT    NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
	created_at       INTEGER NOT NULL,
	PRIMARY KEY (provider, provider_subject)
);
CREATE INDEX auth_identities_user ON auth_identities (user_id);

-- Multi-platform entitlements (single source of truth across Telegram, Web, Apple IAP, Google Play).
CREATE TABLE user_entitlements (
	id           TEXT    PRIMARY KEY,
	user_id      TEXT    NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
	product_code TEXT    NOT NULL,                    -- 'deep_core_full' | 'pilates_course' | 'power_sculpt_course'
	source       TEXT    NOT NULL,                    -- 'telegram_bot' | 'web_acquiring' | 'apple_iap' | 'google_play' | 'admin' | 'promo'
	status       TEXT    NOT NULL DEFAULT 'active',   -- 'active' | 'expired' | 'refunded' | 'grace_period'
	expires_at   INTEGER,                             -- NULL = lifetime access
	external_ref TEXT    NOT NULL DEFAULT '',
	created_at   INTEGER NOT NULL,
	updated_at   INTEGER NOT NULL,
	UNIQUE (user_id, product_code)
);
CREATE INDEX user_entitlements_user ON user_entitlements (user_id);

-- Course lessons metadata + server-only video references (never bundled into client JS).
CREATE TABLE core_lessons (
	id                INTEGER PRIMARY KEY,
	order_num         INTEGER NOT NULL UNIQUE,
	stage             INTEGER NOT NULL,               -- 1, 2, 3...
	title_json        TEXT    NOT NULL,               -- {"uk":"...","ru":"...","en":"..."}
	desc_json         TEXT    NOT NULL,
	equip_json        TEXT    NOT NULL,
	checkpoint_q_json TEXT    NOT NULL DEFAULT '',    -- optional lesson-specific validation question JSON
	video_provider    TEXT    NOT NULL DEFAULT 'youtube', -- 'youtube' | 'cf_stream'
	video_ref         TEXT    NOT NULL,               -- YouTube ID or CF Stream UID
	duration_sec      INTEGER NOT NULL,
	is_free           INTEGER NOT NULL DEFAULT 0,
	is_boss           INTEGER NOT NULL DEFAULT 0,
	xp_reward         INTEGER NOT NULL DEFAULT 100,
	active            INTEGER NOT NULL DEFAULT 1
);

-- Gamification profile & reminder preferences for Deep Core Challenge.
CREATE TABLE core_profiles (
	user_id                TEXT    PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
	goal                   TEXT    NOT NULL DEFAULT '',       -- 'flat_belly' | 'strong_back' | 'back_in_shape'
	reminder_slot          TEXT    NOT NULL DEFAULT '',       -- '08:30' | '13:00' | '19:30' | 'none'
	timezone               TEXT    NOT NULL DEFAULT 'Europe/Kyiv',
	disclaimer_accepted_at INTEGER,
	onboarded_at           INTEGER,
	nickname               TEXT    NOT NULL DEFAULT '',
	avatar                 TEXT    NOT NULL DEFAULT '🔥',
	xp_total               INTEGER NOT NULL DEFAULT 0,
	xp_weekly              INTEGER NOT NULL DEFAULT 0,
	weekly_workouts        INTEGER NOT NULL DEFAULT 0,
	week_key               TEXT    NOT NULL DEFAULT '',       -- e.g. '2026-W50'
	streak_count           INTEGER NOT NULL DEFAULT 0,
	best_streak            INTEGER NOT NULL DEFAULT 0,
	freezes_left           INTEGER NOT NULL DEFAULT 2,
	share_shield_claimed   INTEGER NOT NULL DEFAULT 0,
	league_id              TEXT    NOT NULL DEFAULT 'open-1',
	last_workout_at        INTEGER,
	next_unlock_at         INTEGER,
	created_at             INTEGER NOT NULL,
	updated_at             INTEGER NOT NULL
);
CREATE INDEX core_profiles_weekly ON core_profiles (week_key, xp_weekly DESC);

-- Workout completion logs (first-time + repeats) with micro-checkpoint analytics.
CREATE TABLE core_completions (
	id           TEXT    PRIMARY KEY,
	user_id      TEXT    NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
	lesson_id    INTEGER NOT NULL REFERENCES core_lessons(id),
	completed_at INTEGER NOT NULL,
	difficulty   INTEGER NOT NULL,                    -- 1..5 burn/effort rating
	feeling      INTEGER NOT NULL,                    -- 1=back ok, 2=deep core, 3=repeat later
	watch_pct    INTEGER NOT NULL DEFAULT 0,          -- 0..100 reported by player
	xp_earned    INTEGER NOT NULL,
	is_repeat    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX core_completions_user ON core_completions (user_id, lesson_id);

-- Unlocked achievement badges.
CREATE TABLE core_badges (
	user_id   TEXT    NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
	badge_id  TEXT    NOT NULL,
	earned_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, badge_id)
);

-- Daily leaderboard micro-reactions (1 per day for +5 XP, zero chat moderation).
CREATE TABLE core_reactions (
	from_user_id TEXT    NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
	to_user_id   TEXT    NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
	day_key      TEXT    NOT NULL,                    -- YYYY-MM-DD in sender timezone
	emoji        TEXT    NOT NULL,                    -- '👏' | '🔥'
	created_at   INTEGER NOT NULL,
	PRIMARY KEY (from_user_id, day_key)
);

-- Private waist measurement tracker (+150 XP once per 7 days).
CREATE TABLE core_measurements (
	id          TEXT    PRIMARY KEY,
	user_id     TEXT    NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
	waist_cm    REAL    NOT NULL,
	note        TEXT    NOT NULL DEFAULT '',
	recorded_at INTEGER NOT NULL
);
CREATE INDEX core_measurements_user ON core_measurements (user_id, recorded_at DESC);

-- Claimed XP store rewards (promo codes / personal technique review).
CREATE TABLE core_rewards (
	user_id    TEXT    NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
	reward_id  TEXT    NOT NULL,                      -- 'discount_15' | 'video_review'
	promo_code TEXT    NOT NULL DEFAULT '',
	claimed_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, reward_id)
);

-- Seed the 8 real Deep Core Challenge YouTube Unlisted lessons (stub copy ready for Liza's final texts).
INSERT INTO core_lessons (id, order_num, stage, title_json, desc_json, equip_json, video_provider, video_ref, duration_sec, is_free, is_boss, xp_reward, active) VALUES
(1, 1, 1,
 '{"uk":"Урок 1 · Дихання та база глибокого кору","ru":"Урок 1 · Дыхание и база глубокого кора","en":"Lesson 1 · Breathing & Deep Core Base"}',
 '{"uk":"Активація поперечного м’яза живота, зв’язок з диханням і м’який старт без напруги в шиї.","ru":"Активация поперечной мышцы живота, связь с дыханием и мягкий старт без напряжения в шее.","en":"Transverse abdominis activation, breath connection and a safe, neck-free start."}',
 '{"uk":"Килимок","ru":"Коврик","en":"Mat"}',
 'youtube', 'rA4uzkWT6yo', 1672, 1, 0, 100, 1),
(2, 2, 1,
 '{"uk":"Урок 2 · Нейтраль таза та контроль попереку","ru":"Урок 2 · Нейтраль таза и контроль поясницы","en":"Lesson 2 · Pelvic Neutral & Lower Back Control"}',
 '{"uk":"Вчимося тримати живіт пласким під час руху ніг без прогину в попереку.","ru":"Учимся держать живот плоским при движении ног без прогиба в пояснице.","en":"Keeping the belly flat during leg movements without arching the lower back."}',
 '{"uk":"Килимок","ru":"Коврик","en":"Mat"}',
 'youtube', 'V9Xn_Ib8OI0', 1831, 0, 0, 100, 1),
(3, 3, 2,
 '{"uk":"Урок 3 · Стабільність корсета та косі м’язи","ru":"Урок 3 · Стабильность корсета и косые мышцы","en":"Lesson 3 · Core Stability & Obliques"}',
 '{"uk":"Антиротація, формування лінії талії та контроль центру у зміні положень.","ru":"Антиротация, формирование линии талии и контроль центра при смене положений.","en":"Anti-rotation, waistline sculpting and center control across transitions."}',
 '{"uk":"Килимок","ru":"Коврик","en":"Mat"}',
 'youtube', 'ooufQTKXg2k', 1697, 0, 0, 100, 1),
(4, 4, 2,
 '{"uk":"Урок 4 · Глибокий кор + баланс і координація","ru":"Урок 4 · Глубокий кор + баланс и координация","en":"Lesson 4 · Deep Core + Balance & Control"}',
 '{"uk":"Поєднуємо роботу рук і ніг зі стабільним центром — включаються найглибші стабілізатори.","ru":"Сочетаем работу рук и ног со стабильным центром — включаются самые глубокие стабилизаторы.","en":"Coordinating arms and legs over a stable center to wake deep stabilizers."}',
 '{"uk":"Килимок","ru":"Коврик","en":"Mat"}',
 'youtube', 'srmIyDEw5yk', 1825, 0, 0, 100, 1),
(5, 5, 2,
 '{"uk":"Урок 5 · МІНІ-БОС: Витривалість центру","ru":"Урок 5 · МИНИ-БОСС: Выносливость центра","en":"Lesson 5 · MINI-BOSS: Core Endurance"}',
 '{"uk":"Контрольний челендж середини курсу! Утримання напруги, планки та дихання під контролем — подвійні XP.","ru":"Контрольный челлендж середины курса! Удержание напряжения, планки и дыхание под контролем — двойные XP.","en":"Mid-course capstone! Controlled holds, planks and steady breathing for double XP."}',
 '{"uk":"Килимок","ru":"Коврик","en":"Mat"}',
 'youtube', 'znAV0NiBi0I', 1855, 0, 1, 200, 1),
(6, 6, 3,
 '{"uk":"Урок 6 · Динамічний кор і рельєф","ru":"Урок 6 · Динамический кор и рельеф","en":"Lesson 6 · Dynamic Core & Definition"}',
 '{"uk":"Найдовше тренування курсу (33 хв): інтенсивні зв’язки для чіткого рельєфу пресу.","ru":"Самая длинная тренировка курса (33 мин): интенсивные связки для чёткого рельефа пресса.","en":"Longest session (33 min): dynamic flows for visible core tone and definition."}',
 '{"uk":"Килимок","ru":"Коврик","en":"Mat"}',
 'youtube', '6zcu7wM1bL0', 1980, 0, 0, 100, 1),
(7, 7, 3,
 '{"uk":"Урок 7 · Силовий потік на плаский живіт","ru":"Урок 7 · Силовой поток на плоский живот","en":"Lesson 7 · Power Flow for Flat Belly"}',
 '{"uk":"Просунутий темп і зв’язки на всі площини кору перед фінальним випробуванням.","ru":"Продвинутый темп и связки на все плоскости кора перед финальным испытанием.","en":"Advanced tempo targeting every plane of the core before the finale."}',
 '{"uk":"Килимок","ru":"Коврик","en":"Mat"}',
 'youtube', 'FMzKSoh6X4k', 1905, 0, 0, 100, 1),
(8, 8, 3,
 '{"uk":"Урок 8 · ФІНАЛЬНИЙ БОС: Контроль ядра","ru":"Урок 8 · ФИНАЛЬНЫЙ БОСС: Контроль ядра","en":"Lesson 8 · FINAL BOSS: Total Core Control"}',
 '{"uk":"Фінальне випробування курсу! Пройди до кінця, щоб отримати +250 XP, корону випускниці та бонус на наступний курс.","ru":"Финальное испытание курса! Пройди до конца, чтобы получить +250 XP, корону выпускницы и бонус на следующий курс.","en":"The capstone challenge! Finish to earn +250 XP, the Finisher crown and your course reward."}',
 '{"uk":"Килимок","ru":"Коврик","en":"Mat"}',
 'youtube', '-HULK69SqYE', 1823, 0, 1, 250, 1);
