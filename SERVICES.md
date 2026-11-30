# Wiring up live services

The app runs end-to-end with no external keys (everything falls back to seed data, fixtures, or deterministic logic). This guide walks through replacing each fallback with the real service.

After adding any key to `.env`, **Ctrl-C `dev.sh` and re-run it** — env vars are read at process start.

---

## Quick-start priority

If you only have time for two, do these:

1. **Anthropic Claude** — unlocks accurate free-form preference extraction.
2. **Google Civic** — unlocks real ZIP-to-ballot lookup and real candidate ingestion.

The other five tiers add auth, richer official data, and caching.

---

## Tier 1 — The heart of the product

### 1. Anthropic Claude — free-form preference extraction

**What it unlocks:** When a user types *"I'm Catholic, pro-life on abortion but pro-union and care about religious liberty"* on the Quiz → Describe-yourself tab, Claude converts that into structured stances on the 12 policy topics with a quote from their text as evidence. Without a key, the app falls back to a deterministic regex matcher — works, but much less nuanced.

**How to get a key:**
1. Sign up at https://console.anthropic.com.
2. Billing → add a payment method (extraction calls cost fractions of a cent each; Haiku 4.5 is what we use).
3. API keys → Create key → copy.

**Wire it up:**
```bash
# .env
ANTHROPIC_API_KEY="sk-ant-..."
```

**Test:** restart dev.sh, open `/quiz`, paste a paragraph, click "Extract preferences." The result card should show a badge reading "via Claude" (not "via keyword matcher").

**Where it's used:** `apps/api/src/lib/extract-prefs.ts`. The lazy import keeps the SDK out of the bundle when the key is unset.

---

### 2. Google Civic Information API — real ballots from ZIP code

**What it unlocks:**
- The home-page ZIP entry returns the user's actual OCDID instead of a fixture map.
- The candidate ingestion job (`apps/api/src/jobs/sync-civic.ts`) pulls real elections / races / candidates into your database for any jurisdiction.

**How to get a key:**
1. Go to https://console.cloud.google.com.
2. Create (or pick) a project.
3. APIs & Services → Library → **Civic Information API** → Enable.
4. APIs & Services → Credentials → Create credentials → API key → copy.
5. (Recommended) Restrict the key to "Civic Information API" only.

**Wire it up:**
```bash
# .env
GOOGLE_CIVIC_API_KEY="AIza..."
```

**Test ZIP lookup:** restart dev.sh, enter a real ZIP on the home page. The success message no longer mentions "fixture data."

**Test ingestion:** run
```bash
pnpm --filter @iv/api exec tsx src/jobs/sync-civic.ts ocd-division/country:us/state:ca/place:san_francisco
```
You should see `{ raceCount: N, candidateCount: M }`. Reload the app; the new race appears.

**Where it's used:**
- `apps/api/src/routes/location.ts` (`/location/from-zip`)
- `apps/api/src/integrations/civic/index.ts`
- `apps/api/src/jobs/sync-civic.ts`

**Heads-up:** Google has occasionally deprecated/sunset parts of the Civic API. Confirm `representatives` and `voterinfo` endpoints are still active when you flip the switch. If not, OpenStates + state SoS scrapers are the fallback.

---

## Tier 2 — Sign-in (NextAuth)

NextAuth is configured to accept Google OAuth and email magic-link. Either is sufficient; both work together.

### 3. Google OAuth — "Sign in with Google"

**What it unlocks:** One-click sign-in that creates a User row, which unlocks preferences, pro/con posting, ballot picks, and the moderator queue.

**How to get credentials:**
1. https://console.cloud.google.com → same project as above.
2. APIs & Services → OAuth consent screen → External → fill in the basics (app name, support email).
3. APIs & Services → Credentials → Create credentials → **OAuth client ID** → Web application.
4. Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google` (add your production domain later).
5. Copy the Client ID and Client secret.

**Wire it up:**
```bash
# .env
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="$(openssl rand -base64 32)"   # generate one
GOOGLE_CLIENT_ID="<client id>"
GOOGLE_CLIENT_SECRET="<client secret>"
```

**Test:** restart dev.sh, go to `/auth/signin`, click "Continue with Google."

**Where it's used:** `apps/web/src/auth.ts`.

---

### 4. Email magic-link — passwordless sign-in

**What it unlocks:** Sign in with an email address instead of Google. Needed if you don't want to require Google.

**Easiest provider — Resend:**
1. Sign up at https://resend.com (free tier: 100 emails/day).
2. Create an API key.
3. Format it as an SMTP URL: `smtps://resend:<API_KEY>@smtp.resend.com:465`.

Or use any SMTP service — Postmark, SendGrid, Mailgun, Amazon SES, even Gmail SMTP.

**Wire it up:**
```bash
# .env
EMAIL_SERVER="smtps://resend:re_xxxxx@smtp.resend.com:465"
EMAIL_FROM="login@yourdomain.com"   # must be a verified sender
```

**Test:** restart, go to `/auth/signin`, enter your email, click "Send magic link." Check your inbox.

**Where it's used:** `apps/web/src/auth.ts`.

---

## Tier 3 — Richer official data

### 5. OpenStates — state legislators (LIVE)

**What it unlocks:** Every state legislator (Assembly + State Senate) for the state you sync. They appear as candidates in your races feed.

**How to get a key:**
1. https://openstates.org/accounts/signup/
2. Profile → API → generate key

**Wire it up:**
```bash
# .env
OPENSTATES_API_KEY="<key>"
```

**Sync data:**
```bash
./scripts/sync-state.sh CA          # one state
pnpm --filter @iv/api exec tsx src/jobs/sync-openstates.ts CA   # direct
```

**Where it's used:** `apps/api/src/integrations/openstates/index.ts` (HTTP), `apps/api/src/jobs/sync-openstates.ts` (DB upsert).

---

### 6. FEC — federal candidates (LIVE)

**What it unlocks:** Authoritative federal candidate list: President, US Senate, US House. Filed FEC paperwork ⇒ in the database.

**How to get a key:**
1. https://api.open.fec.gov/developers/ — instant, just submit the form.

**Wire it up:**
```bash
# .env
FEC_API_KEY="<key>"
```

**Sync data:**
```bash
pnpm --filter @iv/api exec tsx src/jobs/sync-fec.ts CA 2026
```

(The `sync-state.sh` script above runs both OpenStates and FEC together.)

**Where it's used:** `apps/api/src/integrations/fec/index.ts`, `apps/api/src/jobs/sync-fec.ts`.

---

### Nightly auto-sync (cron)

Once OpenStates and FEC keys are set, schedule the sync so the data refreshes itself.

**macOS — launchd:**
```bash
# Create ~/Library/LaunchAgents/app.intelligent-voting.sync.plist
cat > ~/Library/LaunchAgents/app.intelligent-voting.sync.plist <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>Label</key><string>app.intelligent-voting.sync</string>
    <key>ProgramArguments</key>
      <array>
        <string>/bin/bash</string>
        <string>-lc</string>
        <string>/Users/admin/Documents/Claude/Projects/App for intelligent voting/scripts/sync-state.sh CA 2026 >> ~/iv-sync.log 2>&amp;1</string>
      </array>
    <key>StartCalendarInterval</key>
      <dict><key>Hour</key><integer>3</integer><key>Minute</key><integer>0</integer></dict>
    <key>RunAtLoad</key><false/>
  </dict>
</plist>
EOF
launchctl load ~/Library/LaunchAgents/app.intelligent-voting.sync.plist
```

**Linux — crontab:**
```cron
# Run daily at 03:00
0 3 * * * /path/to/project/scripts/sync-state.sh CA 2026 >> /var/log/iv-sync.log 2>&1
```

**Cloud — Vercel cron / GitHub Actions / Fly.io schedule**: trigger an HTTP endpoint that calls `syncAllForState()`. Add an admin auth check before exposing.

**Add more states:** the script takes one state at a time. Loop over the states you care about in cron:
```cron
0 3 * * * for S in CA NY TX IL FL; do /path/to/project/scripts/sync-state.sh "$S" 2026; done
```

---

## Tier 4 — Caching & performance

### 7. Redis — cache, rate limits, ad-rotation counters

**What it unlocks:** Hot-read cache for candidate pages, atomic counters for the fair-ads rotation, distributed rate limiting on the API. Without Redis the app runs fine — it falls back to Postgres aggregation for ad counts and in-memory rate limiting.

**Easiest provider — Upstash:**
1. Sign up at https://upstash.com (free tier: 10K commands/day).
2. Create a Redis database.
3. Copy the `REDIS_URL` (or "Redis Connect" string).

**Wire it up:**
```bash
# .env
REDIS_URL="rediss://default:<password>@<host>.upstash.io:6379"
```

**Test:** the API will log nothing extra when Redis works (silence is success). When unreachable, you'll see *"[redis] disabled — <reason>. App will run without caching."* once.

**Where it's used:** `apps/api/src/lib/redis.ts`, consumed by `apps/api/src/routes/ads.ts` and Fastify's rate-limit plugin.

---

## Reference: the complete `.env`

After everything is connected:

```bash
# Postgres
DATABASE_URL="postgresql://admin@localhost:5432/intelligent_voting?schema=public"

# Redis (optional)
REDIS_URL="rediss://default:xxx@yyy.upstash.io:6379"

# Auth — web
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="<openssl rand -base64 32>"
GOOGLE_CLIENT_ID="..."
GOOGLE_CLIENT_SECRET="..."
EMAIL_SERVER="smtps://resend:re_xxx@smtp.resend.com:465"
EMAIL_FROM="login@yourdomain.com"

# Auth — API <-> Web shared signing key
API_JWT_SECRET="<openssl rand -base64 32>"
IV_DEV_AUTH="0"   # keep 0 in prod

# External data sources
GOOGLE_CIVIC_API_KEY="AIza..."
OPENSTATES_API_KEY="..."
FEC_API_KEY="..."

# LLM extraction
ANTHROPIC_API_KEY="sk-ant-..."

# Web -> API
NEXT_PUBLIC_API_BASE_URL="http://localhost:4000"
```

---

## Operational notes

**Restart on env change.** Every var here is read at process start. `pnpm dev` (via Turbo) will not pick up `.env` changes without a restart. `./scripts/dev.sh` sources `.env` and forwards via `turbo.json`'s `globalEnv` allowlist — that allowlist is in `turbo.json`; add any new var name there.

**Keys in source control.** Never commit `.env`. The repo's `.gitignore` already excludes it. `.env.example` is the template — keep it free of real values.

**Rotation.** `API_JWT_SECRET` and `NEXTAUTH_SECRET` should be rotated periodically. After rotation every existing session/JWT becomes invalid — fine for low-traffic, schedule a maintenance window for high-traffic.

**Costs at our scale (rough):**
- Anthropic Haiku 4.5: ~$0.0001 per extraction (~30 cents per 3,000 users).
- Google Civic, OpenStates, FEC: free tiers cover well over 100k requests/day.
- Resend: 100 free emails/day; first 3,000/month free on the next tier.
- Upstash Redis: 10K commands/day free.
- Postgres (Neon/Supabase free tier): 0.5 GB storage, ample for MVP.
