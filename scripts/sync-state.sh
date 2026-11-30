#!/usr/bin/env bash
# Sync all wired adapters for a given state + cycle.
#
# Usage:
#   ./scripts/sync-state.sh CA 2026
#
# Designed to be cron-friendly:
#   - Sources .env so DATABASE_URL / OPENSTATES_API_KEY / FEC_API_KEY are set.
#   - Logs to stdout (capture with `>>` in your crontab if you want a file).
#   - Exits non-zero on adapter errors.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [ -f .env ]; then
  set -a; . ./.env; set +a
fi

STATE="${1:-}"
CYCLE="${2:-$(date +%Y)}"
if [ -z "$STATE" ]; then
  echo "Usage: $0 <STATE> [CYCLE]" >&2
  echo "  e.g. $0 CA 2026" >&2
  exit 1
fi

echo "[$(date -u +%FT%TZ)] Sync starting for $STATE cycle $CYCLE"
pnpm --filter @iv/api exec tsx src/jobs/sync-all.ts "$STATE" "$CYCLE"
echo "[$(date -u +%FT%TZ)] Sync done"
