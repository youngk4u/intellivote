#!/usr/bin/env bash
# Load the November 3, 2026 general-election ballot for California + Los Angeles.
#
# Runs every roster sync in the right order, then the dedup passes. Each job is
# cycle-aware (apps/api/src/lib/cycle.ts): after the June 2 primary they label
# their elections "November 3, 2026 General Election" and keep only the
# candidates who advanced. Past (June) elections stay in the DB for history but
# are hidden from the ballot feed.
#
# Usage:
#   pnpm sync:november            # everything
#   pnpm sync:november --quick    # statewide offices + LA only (no 52 House / 80 Assembly / 20 Senate pages)
#
# Needs: DATABASE_URL. Optional: OPENSTATES_API_KEY / FEC_API_KEY (for sync:state),
# ANTHROPIC_API_KEY (for sync:stances afterwards).

set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
if [ -f .env ]; then set -a; . ./.env; set +a; fi

QUICK=0
for a in "$@"; do [ "$a" = "--quick" ] && QUICK=1; done

run() { echo; echo "──▶ $*"; "$@"; }

run pnpm sync:ca                       # CA statewide top-two (curated + SoS scrape)
run pnpm sync:wiki:la-mayor            # Bass vs Raman runoff
run pnpm sync:wiki:la-elections        # City Attorney + Council 3 & 9 runoffs; June winners marked decided
if [ "$QUICK" -eq 0 ]; then
  run pnpm sync:wiki:ca-house          # 52 districts — "advanced" = in the general-election table
  run pnpm sync:wiki:ca-assembly       # 80 districts
  run pnpm sync:wiki:ca-senate         # 20 districts
fi
run pnpm merge:duplicate-races
run pnpm merge:duplicate-candidates

echo
echo "Done. Next steps:"
echo "  pnpm sync:wiki:candidates   # photos / bios from Wikipedia"
echo "  pnpm sync:calmatters        # CalMatters voter-guide stances for marquee races"
echo "  pnpm sync:stances           # LLM stance extraction from campaign sites (needs ANTHROPIC_API_KEY)"
echo "  open http://localhost:3000/admin/data to check coverage"
