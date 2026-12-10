#!/usr/bin/env bash
# Лаунчер My-LOGIST для Linux/macOS.
# Подвійний клік (або ярлик My-LOGIST.desktop) — і застосунок працює.
# Перший запуск: встановлення залежностей, створення .env із випадковими
# ключами, підготовка бази та збірка (1–3 хвилини). Далі — миттєво.
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo "Помилка: не знайдено Node.js."
  echo "Встановіть Node.js версії 20 або новішої (https://nodejs.org) і повторіть запуск."
  read -r -p "Натисніть Enter, щоб закрити вікно..." _
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "=== Крок 1/4: встановлюю залежності (тільки перший запуск) ==="
  npm install --no-audit --no-fund || exit 1
fi

if [ ! -f .env ]; then
  echo "=== Крок 2/4: створюю конфігурацію з ключами шифрування ==="
  node scripts/init-env.mjs || exit 1
fi

set -a
# shellcheck disable=SC1091
. ./.env
set +a
: "${OWNER_INITIAL_PASSWORD:=admin1234}"
export OWNER_INITIAL_PASSWORD

if [ ! -f prisma/dev.db ]; then
  echo "=== Крок 3/4: готую базу даних (тільки перший запуск) ==="
  npx prisma migrate deploy || exit 1
  npx prisma db seed || exit 1
fi

if [ ! -f .next-prod/BUILD_ID ]; then
  echo "=== Крок 4/4: збираю застосунок (тільки перший запуск) ==="
  NEXT_DIST_DIR=".next-prod" npm run build || exit 1
fi

PORT="${PORT:-3000}"
while curl -s -o /dev/null -m 1 "http://127.0.0.1:${PORT}/" 2>/dev/null; do
  PORT=$((PORT + 1))
  if [ "$PORT" -gt 3010 ]; then
    echo "Помилка: порти 3000–3010 зайняті. Звільніть порт або запустіть із PORT=інший ./start.sh"
    read -r -p "Натисніть Enter, щоб закрити вікно..." _
    exit 1
  fi
done

echo ""
echo "My-LOGIST запускається: http://localhost:${PORT}"
echo "Вікно термінала можна згорнути, але не закривати (воно тримає сервер)."
echo "Зупинка: натисніть Ctrl+C у цьому вікні."
echo ""

if [ "${NO_BROWSER:-0}" != "1" ]; then
  (
    for _ in $(seq 1 90); do
      if curl -s -o /dev/null -m 1 "http://127.0.0.1:${PORT}/" 2>/dev/null; then
        break
      fi
      sleep 1
    done
    if command -v xdg-open >/dev/null 2>&1; then
      xdg-open "http://localhost:${PORT}" >/dev/null 2>&1
    elif command -v open >/dev/null 2>&1; then
      open "http://localhost:${PORT}" >/dev/null 2>&1
    fi
  ) &
fi

NEXT_DIST_DIR=".next-prod" npm start -- -p "$PORT"
