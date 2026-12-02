#!/usr/bin/env bash
set -euo pipefail
: "${NEXTAUTH_URL:?Set the public HTTPS origin}" "${NEXTAUTH_SECRET:?}" "${API_JWT_SECRET:?}"
: "${DATABASE_URL:?}" "${IV_BETA_EMAILS:?Set the invited Google email addresses}"
: "${GOOGLE_CLIENT_ID:?}" "${GOOGLE_CLIENT_SECRET:?}"
if [[ ${#NEXTAUTH_SECRET} -lt 32 || ${#API_JWT_SECRET} -lt 32 || "$NEXTAUTH_SECRET" == "$API_JWT_SECRET" || "$API_JWT_SECRET" == "dev-only-shared-secret-change-in-prod" ]]; then
  echo 'Configure two independent random signing secrets of at least 32 characters.' >&2
  exit 1
fi

web_port=${PORT:-8080}
export WEB_ORIGIN="$NEXTAUTH_URL"
(cd apps/api && PORT=4000 exec node --import tsx src/server.ts) &
api=$!
(cd apps/web && exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p "$web_port") &
web=$!
trap 'kill "$web" "$api" 2>/dev/null || true' EXIT
trap 'exit 0' TERM INT
wait -n
exit 1
