# coachliz-bot — Telegram-бот на Cloudflare Workers

Бот `@coach_liz_bot`: привітання, прев'ю курсів, лист очікування, видача доступу до закритих каналів, заготовка під автоматичну оплату. Мови: українська (основна) і англійська.

Працює як окремий Worker `coachliz-bot` на `https://bot.coachliz.fitness`. Сайт (`coachliz-fitness`) він не зачіпає. Дані зберігаються в D1 `coachliz-bot`.

## Структура

| Шлях | Що там |
|---|---|
| `src/index.ts` | HTTP-маршрути: `/tg/webhook`, `/tg/setup`, `/pay/<provider>/webhook`, щоденний cron |
| `src/bot.ts` | Логіка бота: меню, картки курсів, оплати, адмін-команди |
| `src/content/catalog.json` | **Тексти та курси.** Редагується без програмування |
| `src/i18n/uk.json`, `en.json` | Написи на кнопках і системні відповіді |
| `src/payment/` | monobank, sandbox (тестові оплати), спільний інтерфейс |
| `src/store.ts`, `migrations/` | Таблиці D1: клієнти, доступи, заявки, лист очікування, замовлення |
| `test/` | Тести, які запускаються в реальному середовищі Workers з D1 |

## Команди

```bash
npm test                 # тести
npx cf deploy            # викласти
npx cf deploy --dry-run  # перевірити збірку без викладання
```

Після зміни `catalog.json` або текстів достатньо виконати `npx cf deploy`.

## Налаштування

Змінні задаються в `cloudflare.config.ts`; значення можна передати з оболонки під час деплою:

| Змінна | Значення |
|---|---|
| `ADMIN_IDS` | За замовчуванням Ліза та Олександр. Telegram ID адмінів через кому: їм приходять сповіщення, вони можуть виконувати `/grant`, `/revoke`, `/stats` |
| `PAYMENT_PROVIDER` | `""` — вручну (адмін підтверджує «Я оплатила»); `monobank` — еквайринг; `sandbox` — **лише для тестового бота** |
| `BOT_USERNAME` | За замовчуванням `coach_liz_bot` |
| `PUBLIC_URL` | За замовчуванням `https://bot.coachliz.fitness` |

Приклад: `ADMIN_IDS=111,222 npx cf deploy`

**Секрети** задаються один раз і в git не потрапляють:

```bash
read -s "T?Bot token: " && npx cf workers secrets update BOT_TOKEN --worker coachliz-bot --text "$T"; unset T
```

| Секрет | Що це |
|---|---|
| `BOT_TOKEN` | Токен від @BotFather |
| `TG_WEBHOOK_SECRET` | Випадковий рядок. Telegram надсилає його в кожному запиті; ним же захищено `/tg/setup` |
| `MONO_TOKEN` | Токен еквайрингу monobank (потрібен лише для `PAYMENT_PROVIDER=monobank`) |

## Підключення бота (одноразово)

```bash
curl -X POST https://bot.coachliz.fitness/tg/setup -H "X-Setup-Secret: <TG_WEBHOOK_SECRET>"
```

Цей запит реєструє webhook і меню команд для кожної мови. Щоранку cron робить те саме автоматично, тож якщо webhook колись злетить, він відновиться сам.

## Оплата за IBAN (поточний режим, `PAYMENT_PROVIDER=""`)

Реквізити ФОП — у `src/content/catalog.json` → `iban`. «Купити» створює замовлення і надсилає посилання НБУ (формат 003), QR-сторінку `/pay/iban/<замовлення>` та реквізити. Банк нас не сповіщає: клієнт тисне «Я оплатила», адмін звіряє суму і номер замовлення у виписці та тисне «Видати доступ».

## Увімкнення автоматичної оплати (після ФОП і договору з monobank)

1. Задайте секрет `MONO_TOKEN`. Спершу варто перевірити все з тестовим токеном.
2. Викладіть: `PAYMENT_PROVIDER=monobank ADMIN_IDS=… npx cf deploy`.
3. Кнопка «Купити» відкриватиме сторінку оплати monobank. Після оплати бот одразу надішле посилання на канал, а адмінам прийде сповіщення.

Фіскальні чеки: у кабінеті monobank підключіть ПРРО (Checkbox), і monobank видаватиме чеки сам.
