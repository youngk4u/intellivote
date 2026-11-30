#!/usr/bin/env bash
# Start API + web in dev mode. Both stream their logs into this terminal.
# Press Ctrl-C once to shut both down.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

c_blue=$'\033[34m'; c_amber=$'\033[33m'; c_off=$'\033[0m'

# Load root .env into THIS shell's env so every child process (api, web,
# prisma) sees DATABASE_URL etc. without any per-script wrapping.
if [ -f .env ]; then
  set -a
  . ./.env
  set +a
fi

printf "%s>%s Starting API (:4000) and web (:3000)…\n" "$c_blue" "$c_off"
printf "%s>%s Open http://localhost:3000 once both are ready.\n" "$c_blue" "$c_off"

# Make sure Postgres is reachable before starting Prisma-backed apps.
if ! ( exec 3<>/dev/tcp/127.0.0.1/5432 ) >/dev/null 2>&1; then
  printf "%s!%s Postgres not reachable on :5432.\n\n" "$c_amber" "$c_off"
  cat <<EOF
  Pick one:
    (a) Local Postgres via Homebrew:    ./scripts/brew-postgres.sh
    (b) Docker:                          docker compose -f infra/docker-compose.yml up -d
    (c) Hosted Postgres (Neon, etc.):    set DATABASE_URL in .env, then re-run setup
EOF
  exit 1
fi

# Turbo runs both `dev` scripts in parallel and forwards their output.
exec pnpm dev
