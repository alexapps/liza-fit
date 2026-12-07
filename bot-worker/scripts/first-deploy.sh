#!/usr/bin/env bash
# First deploy of coachliz-bot: asks for the bot token (hidden input),
# generates the webhook secret, deploys with both as Worker secrets.
# The webhook secret is saved to ~/.coachliz-bot-setup-secret (mode 600)
# for the one-time /tg/setup call. The token is not written anywhere.
set -euo pipefail
cd "$(dirname "$0")/.."

read -rs -p "Токен бота від @BotFather (не відображається), Enter: " TOKEN
echo
if [[ ! "$TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]{30,}$ ]]; then
	echo "Це не схоже на токен бота (формат 123456:ABC...)." >&2
	exit 1
fi

SECRET=$(openssl rand -hex 24)
FILE=$(mktemp)
trap 'rm -f "$FILE"' EXIT
chmod 600 "$FILE"
printf '{"BOT_TOKEN":"%s","TG_WEBHOOK_SECRET":"%s"}' "$TOKEN" "$SECRET" > "$FILE"
unset TOKEN

npx cf deploy --secrets-file "$FILE" --message "Initial Telegram bot"

(umask 077 && echo "$SECRET" > ~/.coachliz-bot-setup-secret)
echo
echo "✅ Задеплоєно. Секрет webhook збережено в ~/.coachliz-bot-setup-secret"
