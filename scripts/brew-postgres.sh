#!/usr/bin/env bash
# Set up Postgres locally via Homebrew (no Docker required).
#
# What this does:
#   1. Installs postgresql@16 if missing (via brew).
#   2. Starts the brew service.
#   3. Creates the `intelligent_voting` database.
#   4. Updates DATABASE_URL in .env to point at brew's Postgres
#      (uses your macOS username, no password).
#   5. Runs Prisma generate + migrate + seed + moderator seed.
#
# Idempotent — safe to re-run.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

c_blue=$'\033[34m'; c_green=$'\033[32m'; c_amber=$'\033[33m'; c_red=$'\033[31m'; c_off=$'\033[0m'
say()  { printf "%s>%s %s\n" "$c_blue" "$c_off" "$*"; }
ok()   { printf "%s✓%s %s\n" "$c_green" "$c_off" "$*"; }
warn() { printf "%s!%s %s\n" "$c_amber" "$c_off" "$*"; }
die()  { printf "%s✗%s %s\n" "$c_red" "$c_off" "$*" >&2; exit 1; }

DB="intelligent_voting"

# ---- Homebrew --------------------------------------------------------------
if ! command -v brew >/dev/null; then
  die "Homebrew not found. Install from https://brew.sh first."
fi

# ---- Install Postgres if missing ------------------------------------------
if ! brew list postgresql@16 >/dev/null 2>&1; then
  say "Installing postgresql@16 (this may take a couple of minutes)"
  brew install postgresql@16
  ok "postgresql@16 installed"
else
  ok "postgresql@16 already installed"
fi

# Make sure the brew Postgres binaries are on PATH for this script's session.
PG_BIN="$(brew --prefix postgresql@16)/bin"
if [ -d "$PG_BIN" ]; then
  export PATH="$PG_BIN:$PATH"
fi

# ---- Start the service -----------------------------------------------------
say "Starting Postgres service"
brew services start postgresql@16 >/dev/null
# Wait up to 15s for the socket to come up.
for _ in $(seq 1 15); do
  if pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1 || die "Postgres did not come up on :5432"
ok "Postgres is listening on :5432"

# ---- Create database -------------------------------------------------------
USER_NAME="${USER:-$(whoami)}"
if psql -h 127.0.0.1 -lqt 2>/dev/null | cut -d \| -f 1 | grep -qw "$DB"; then
  ok "Database '$DB' already exists"
else
  say "Creating database '$DB'"
  createdb -h 127.0.0.1 "$DB"
  ok "Database created"
fi

# ---- Patch .env DATABASE_URL ----------------------------------------------
NEW_URL="postgresql://${USER_NAME}@localhost:5432/${DB}?schema=public"
if [ ! -f .env ]; then
  cp .env.example .env
  warn ".env was missing — copied from .env.example"
fi
# Replace (or append) DATABASE_URL line. Use a portable sed invocation.
if grep -q '^DATABASE_URL=' .env; then
  if [[ "$OSTYPE" == "darwin"* ]]; then
    sed -i '' -E "s|^DATABASE_URL=.*|DATABASE_URL=\"${NEW_URL}\"|" .env
  else
    sed -i -E "s|^DATABASE_URL=.*|DATABASE_URL=\"${NEW_URL}\"|" .env
  fi
else
  echo "DATABASE_URL=\"${NEW_URL}\"" >> .env
fi
ok "DATABASE_URL set to ${NEW_URL}"

# ---- Prisma generate / migrate / seed -------------------------------------
say "Generating Prisma client"
pnpm --filter @iv/db prisma generate >/dev/null
ok "Prisma client generated"

say "Applying migrations"
pnpm --filter @iv/db prisma migrate dev --name init
ok "Schema applied"

say "Seeding demo data"
pnpm db:seed
ok "Demo data seeded"

say "Bootstrapping demo moderators"
pnpm tsx scripts/seed-moderators.ts
ok "Moderators ready"

cat <<EOF

${c_green}Postgres is set up and the schema is loaded.${c_off}

Next:
  ./scripts/dev.sh     # API on :4000, web on :3000

EOF
