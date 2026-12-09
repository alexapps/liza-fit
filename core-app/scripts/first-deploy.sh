#!/usr/bin/env bash
# First deploy of coachliz-core: applies D1 migration 0002_core_game.sql and deploys
# the Mini App Worker with BOT_TOKEN secret (same token as coachliz-bot).
set -euo pipefail
cd "$(dirname "$0")/.."

echo "1) Resolving D1 database UUID for coachliz-bot and applying migrations..."
DB_ID=$(
	cd ../bot-worker && npx cf d1 list --name coachliz-bot -q | node -e '
		const list = JSON.parse(require("fs").readFileSync(0, "utf8"));
		const db = list.find((d) => d.name === "coachliz-bot") || list[0];
		if (!db?.uuid) process.exit(1);
		process.stdout.write(db.uuid);
	'
)
echo "   Database UUID: $DB_ID"
(cd ../bot-worker && npx cf d1 migrations apply "$DB_ID")

echo
read -rs -p "Токен бота від @BotFather (той самий, що для coachliz-bot), Enter: " TOKEN
echo
if [[ ! "$TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]{30,}$ ]]; then
	echo "Це не схоже на токен бота (формат 123456:ABC...)." >&2
	exit 1
fi

FILE=$(mktemp)
trap 'rm -f "$FILE"' EXIT
chmod 600 "$FILE"
printf '{"BOT_TOKEN":"%s"}' "$TOKEN" > "$FILE"
unset TOKEN

echo "2) Deploying coachliz-core to https://app.coachliz.fitness ..."
npx cf deploy --secrets-file "$FILE" --message "Initial Deep Core Challenge Mini App"

echo
echo "✅ Задеплоєно на https://app.coachliz.fitness"
