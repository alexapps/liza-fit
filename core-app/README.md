# coachliz-core — Deep Core Challenge Telegram Mini App

Окремий Cloudflare Worker (`https://app.coachliz.fitness`) для гейміфікованого курсу **Deep Core Challenge**.

Працює на спільній базі D1 `coachliz-bot` разом із `@coach_liz_bot`, але деплоїться незалежно, щоб оновлення UI ніколи не ламали webhook бота чи оплат. Архітектура API-first + `src/client/platform.ts` готова до подальшого портирування у PWA та мобільні додатки (iOS / Android).

## Команди

```bash
npm install
npm test            # автотести Worker + D1 міграцій
npm run check       # генерація типів Workers + typecheck + lint
npm run build       # локальна збірка
```

## Перший деплой у продакшен

1. Запустити `./scripts/first-deploy.sh` — скрипт застосує міграцію `0002_core_game.sql` на віддалену D1 `coachliz-bot` і задеплоїть `coachliz-core` на `https://app.coachliz.fitness` із секретом `BOT_TOKEN`.
2. Задеплоїти оновлений `bot-worker` (`cd ../bot-worker && npx cf deploy`).
3. Поки в `bot-worker/src/content/catalog.json` стоїть `"beta_only": true`, кнопку **🔥 Відкрити Deep Core Challenge** у `@coach_liz_bot` бачать лише адміни (`ADMIN_IDS`), а решта користувачів продовжують записуватись у лист очікування.
4. Для публічного запуску: прибрати `"beta_only": true` і `"waitlist": true`, вказати ціну / `amount_uah` / `pay_url` у `bot-worker/src/content/catalog.json` та задеплоїти `bot-worker`.
