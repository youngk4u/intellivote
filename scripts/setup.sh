#!/usr/bin/env bash
# Intelligent Voting App — one-command bootstrap.
#
# Usage:
#   ./scripts/setup.sh
#
# What it does (idempotent — safe to re-run):
#   1. Verifies Node 20+ is installed.
#   2. Ensures pnpm is available (installs via corepack if missing).
#   3. Brings up Postgres + Redis with `docker compose`.
#   4. Creates .env from .env.example if missing.
#   5. Runs `pnpm install`.
#   6. Generates the Prisma client + applies migrations.
#   7. Seeds demo data.
#
# After this completes, run `./scripts/dev.sh` to start the API + web.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

c_blue=$'\033[34m'; c_green=$'\033[32m'; c_amber=$'\033[33m'; c_red=$'\033[31m'; c_off=$'\033[0m'
say()  { printf "${c_blue}>${c_off} %s\n" "$*"; }
ok()   { printf "${c_green}✓${c_off} %s\n" "$*"; }
warn() { printf "${c_amber}!${c_off} %s\n" "$*"; }
die()  { printf "${c_red}✗${c_off} %s\n" "$*" >&2; exit 1; }

pg_ready() {
  # Try a TCP connect to Postgres; succeed if reachable.
  ( exec 3<>/dev/tcp/127.0.0.1/5432 ) >/dev/null 2>&1
}

# ---- 1. Node ---------------------------------------------------------------
say "Checking Node version"
if ! command -v node >/dev/null; then die "Node not found. Install Node 20+ from https://nodejs.org or via 'brew install node'"; fi
node_major=$(node -p "process.versions.node.split('.')[0]")
if [ "$node_major" -lt 20 ]; then die "Node $node_major detected; need 20+"; fi
ok "Node $(node -v)"

# ---- 2. pnpm ---------------------------------------------------------------
say "Checking pnpm"
if ! command -v pnpm >/dev/null; then
  warn "pnpm not found — installing via corepack"
  corepack enable
  corepack prepare pnpm@9 --activate
fi
ok "pnpm $(pnpm -v)"

# ---- 3. Docker (Postgres + Redis) -----------------------------------------
say "Bringing up Postgres + Redis"
if command -v docker >/dev/null && docker info >/dev/null 2>&1; then
  docker compose -f infra/docker-compose.yml up -d
  ok "Postgres on :5432, Redis on :6379 (via Docker)"
else
  warn "Docker is not running."
  cat <<EOF

  Two options:
    (a) Start Docker Desktop and re-run this script, OR
    (b) Run Postgres + Redis some other way (Postgres.app, Homebrew, Supabase, Neon, etc.)
        and edit DATABASE_URL / REDIS_URL in .env to point at them.

  Continuing setup; database steps will be skipped if no DB is reachable.

EOF
fi

# ---- 4. .env ---------------------------------------------------------------
if [ ! -f .env ]; then
  say "Creating .env from .env.example"
  cp .env.example .env
  ok ".env created (review and update secrets before going to prod)"
else
  ok ".env already exists"
fi

# ---- 5. pnpm install -------------------------------------------------------
say "Installing dependencies (this can take a few minutes the first time)"
pnpm install
ok "Dependencies installed"

# ---- 6 & 7. Prisma + seed -------------------------------------------------
if pg_ready; then
  say "Generating Prisma client + applying migrations"
  pnpm --filter @iv/db prisma generate
  pnpm --filter @iv/db prisma migrate dev --name init || warn "Migration step had warnings — check above"
  ok "Database schema applied"

  say "Seeding demo data (1 mayoral race, 3 candidates, 6 policy topics)"
  pnpm db:seed && ok "Seed complete"

  say "Bootstrapping 3 demo moderators (LEFT / CENTER / RIGHT)"
  pnpm tsx scripts/seed-moderators.ts && ok "Moderators ready"
else
  warn "Skipped DB steps — Postgres not reachable. Re-run this script once it is."
fi

cat <<EOF

${c_green}All set.${c_off}

  Next:    ./scripts/dev.sh        # starts API on :4000 and web on :3000
  Web:     http://localhost:3000
  API:     http://localhost:4000/health
  Docs:    ARCHITECTURE.md and README.md

EOF
