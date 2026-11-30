#!/bin/bash
# Starts the real web app and API with a private, persistent test database.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
root=$(pwd -P)
export PATH="/opt/homebrew/opt/postgresql@16/bin:/usr/local/opt/postgresql@16/bin:$PATH"
for bin in "$HOME"/.nvm/versions/node/v22.*/bin; do
  if [[ -x "$bin/node" ]]; then export PATH="$bin:$PATH"; break; fi
done
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' || { echo "Install Node 22 or newer to run this project."; exit 1; }
for executable in initdb pg_ctl openssl curl; do
  command -v "$executable" >/dev/null || { echo "Missing $executable. This launcher uses PostgreSQL 16 and the standard Mac command-line tools."; exit 1; }
done
[[ -x packages/db/node_modules/.bin/prisma && -f apps/web/node_modules/next/dist/bin/next && -d apps/api/node_modules/tsx ]] || { echo "Install the project dependencies with pnpm install first."; exit 1; }

state="$root/.intellivote-test"
pgdata="$state/postgres"
web_url=http://127.0.0.1:4137
api_url=http://127.0.0.1:4138
mkdir -p "$state"
if pg_ctl -D "$pgdata" status >/dev/null 2>&1; then
  if curl -fsS --max-time 3 "$api_url/races/demo-race-mayor" >/dev/null && curl -fsS --max-time 10 "$web_url/race/demo-race-mayor" >/dev/null; then
    open "$web_url/"
    exit 0
  fi
  echo "The test database is already running. Check the previous launcher window."
  exit 1
fi
if [[ ! -f "$state/password" ]]; then openssl rand -hex 32 > "$state/password"; fi
if [[ ! -f "$pgdata/PG_VERSION" ]]; then
  echo "Creating the Intellivote test database…"
  initdb -D "$pgdata" --username=iv_test --pwfile="$state/password" --auth=scram-sha-256 --encoding=UTF8 --locale=C >/dev/null
fi
sock=$(mktemp -d /tmp/intellivote-pg.XXXXXXXX)
started_db=false
web_pid=
api_pid=
cleanup() {
  if [[ -n "$web_pid" ]]; then kill "$web_pid" 2>/dev/null || true; fi
  if [[ -n "$api_pid" ]]; then kill "$api_pid" 2>/dev/null || true; fi
  if [[ "$started_db" == true ]]; then pg_ctl -D "$pgdata" -m fast -w stop >/dev/null || true; fi
  rmdir "$sock" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP
pg_ctl -D "$pgdata" -l "$state/postgres.log" -o "-h 127.0.0.1 -p 55439 -k $sock" -w start
started_db=true

export DATABASE_URL="postgresql://iv_test:$(cat "$state/password")@127.0.0.1:55439/postgres"
export NEXT_PUBLIC_API_BASE_URL="$api_url" WEB_ORIGIN="$web_url" NEXTAUTH_URL="$web_url"
export IV_API_HOST=127.0.0.1 PORT=4138 REDIS_URL="" NEXT_TELEMETRY_DISABLED=1
export API_JWT_SECRET="$(openssl rand -hex 32)" NEXTAUTH_SECRET="$(openssl rand -hex 32)"
export IV_CA_SNAPSHOT_ONLY=1 IV_ELECTION_PHASE=general
env_args=()
if [[ -f "$root/.env" ]]; then env_args+=("--env-file=$root/.env"); fi
run_node() { node ${env_args[@]+"${env_args[@]}"} "$@"; }

echo "Preparing the database and starting the full app…"
(cd packages/db && ./node_modules/.bin/prisma generate && ./node_modules/.bin/prisma migrate deploy)
if [[ ! -f "$state/seeded" ]]; then
  (cd packages/db && run_node --import tsx prisma/seed.ts)
  (cd apps/api && run_node --import tsx src/jobs/sync-ca.ts)
  touch "$state/seeded"
fi
(cd apps/api && exec node ${env_args[@]+"${env_args[@]}"} --import tsx src/server.ts) > "$state/api.log" 2>&1 & api_pid=$!
wait_ready() {
  local url=$1 pid=$2 log=$3
  for ((i=0; i<60; i++)); do
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    if curl --silent --fail --max-time 4 "$url" >/dev/null; then return 0; fi
    sleep 1
  done
  echo "Startup check failed. See $log"; tail -15 "$log"; return 1
}
wait_ready "$api_url/races/demo-race-mayor" "$api_pid" "$state/api.log"
(cd apps/web && exec node ${env_args[@]+"${env_args[@]}"} node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 4137) > "$state/web.log" 2>&1 & web_pid=$!
wait_ready "$web_url/race/demo-race-mayor" "$web_pid" "$state/web.log"
echo "Homepage: $web_url/"
echo "Voter guide: $web_url/app"
echo "Demo race: $web_url/race/demo-race-mayor"
echo "California election archive: $web_url/directory?period=past&state=CA"
echo "Leave this window open. Press Ctrl-C to stop. Your test data stays on this Mac."
open "$web_url/"
while kill -0 "$api_pid" 2>/dev/null && kill -0 "$web_pid" 2>/dev/null; do sleep 2; done
echo "One service stopped. See $state/api.log and $state/web.log."
exit 1
