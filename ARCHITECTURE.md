# Intelligent Voting App — Architecture & Build Plan

A non-partisan, scalable platform that helps US voters understand every candidate on their ballot (federal → state → local), match candidates to their personal policy preferences, hear pro/con arguments from both sides, and (eventually) host candidate ads in a provably fair way.

This document is the source of truth for the engineering plan. Code that diverges from it should either update the doc or be reverted.

---

## 1. Product pillars (and how each shapes the architecture)

| Pillar | Architectural consequence |
|---|---|
| Cover **every** US race down to local | Heavy data-ingestion layer with multi-source fan-out + dedup + caching |
| **Non-biased** information | Source data only from primary sources (candidate sites, voting records, filings) — never editorial summaries; transparent recommendation math; balanced pro/con surfacing |
| **Personalized recommendations** | Per-user preference vector → server-side scoring → cached per-(user, race) recommendation rows |
| **Pro/con submissions** with community votes | UGC pipeline: write API → moderation queue → balanced retrieval (top-N from EACH side, not raw upvote sort) |
| **Fair ads** as monetization | Custom ad server with equal-impression-share guarantee within a race; bid affects volume across DIFFERENT races, not within one |
| **Web first, mobile next** | Backend is a clean REST/JSON API consumed by both; no Next.js-specific server actions in the data layer |

---

## 2. Tech stack

### 2.1 Frontend (web)
- **Next.js 14 (App Router) + TypeScript** — SSR for SEO on candidate/race pages, ISR for cached profiles, RSC for fast first paint.
- **Tailwind CSS + shadcn/ui** — fast build, accessible defaults.
- **TanStack Query** — client-side data fetching with caching + suspense.
- **Zod** — shared validation schemas (reused on backend).

### 2.2 Frontend (mobile, phase 2)
- **Expo (React Native) + TypeScript** — share `packages/types` and `packages/api-client` from the monorepo. No code change needed in the API.

### 2.3 Backend
- **Fastify + TypeScript** — faster than Express, first-class schema validation via Zod/TypeBox, plugin architecture.
- Routes are JSON REST. (We considered tRPC, but a plain REST surface keeps mobile + 3rd-party integrations simple.)
- **Prisma** as the ORM/migration tool.
- **PostgreSQL 16** as the primary store. (Optionally enable `pgvector` later for semantic search over candidate statements.)
- **Redis** for hot-read cache, rate limiting, idempotency keys, and ad-rotation counters.
- **BullMQ** for background jobs: data sync from external APIs, embedding generation, moderation classification.

### 2.4 Auth
- **Auth.js (NextAuth) on web** with email-magic-link + Google OAuth.
- **JWT (RS256) issued by `apps/api`** for mobile clients. Web uses session cookies that the BFF exchanges for short-lived JWTs when calling the API.

### 2.5 Storage & infra
- Postgres: managed (Neon, Supabase, or RDS).
- Redis: managed (Upstash or ElastiCache).
- Object storage: S3 (candidate photos cache, ad creatives).
- Deployment: Vercel for web; Fly.io / Railway / ECS for the API; Cloudflare in front for caching + WAF.

---

## 3. Monorepo layout

```
intelligent-voting/
├── apps/
│   ├── web/              # Next.js 14 app
│   └── api/              # Fastify API service
├── packages/
│   ├── db/               # Prisma schema, migrations, generated client
│   ├── types/            # Shared TS types + Zod schemas
│   ├── api-client/       # Typed fetch client (used by web & future mobile)
│   ├── recommend/        # Pure-function recommendation engine (testable)
│   └── ads/              # Fair-ad rotation engine
├── infra/                # docker-compose for local dev, terraform later
├── package.json          # pnpm workspaces + turbo
├── turbo.json
└── tsconfig.base.json
```

Why this matters: `packages/recommend` and `packages/ads` are **pure libraries** with no I/O — they're trivially unit-testable and can be reused by a future serverless function or batch job.

---

## 4. Data model (high level)

```
Election ──< Race ──< Candidate ──< CandidateStance >── PolicyTopic
                       │                                    │
                       │                                    └─< UserPreference >── User
                       └──< ProConSubmission >── SubmissionVote >── User
                       └──< AdSlot ──< AdImpression
```

Key tables (full schema lives in `packages/db/prisma/schema.prisma`):

- **Election** — date, level (federal/state/local), jurisdiction (state/county/precinct OCDID).
- **Race** — office, district, election_id. One race has many candidates.
- **Candidate** — name, party, photo, campaign_url, incumbent flag, source IDs from FEC/OpenStates/Civic.
- **PolicyTopic** — canonical taxonomy (~30 topics: healthcare, immigration, taxes, climate, …) with neutral framing text.
- **CandidateStance** — `(candidate_id, topic_id) → stance_score (-1..+1) + evidence[]`. Each stance has source citations (URLs to primary materials). No score may exist without ≥1 cited source.
- **User**, **UserPreference** — user assigns each topic an importance weight (0..1) and a personal stance (-1..+1).
- **ProConSubmission** — `(candidate_id, side: SUPPORT|OPPOSE, body, citations[], status)`.
- **SubmissionVote** — `(submission_id, user_id, +1/-1)`.
- **ModerationFlag** — community flags with reason taxonomy.
- **AdSlot** / **AdImpression** — one slot per surface; impressions logged for fairness audit.

---

## 5. Data ingestion

```
                ┌─────────────────────┐
                │  BullMQ scheduler   │
                └──────────┬──────────┘
                           │ nightly + on-demand
        ┌──────────────────┼───────────────────┐
        ▼                  ▼                   ▼
 GoogleCivicAdapter   FECAdapter        OpenStatesAdapter
        │                  │                   │
        └──────────────────┼───────────────────┘
                           ▼
                  Normalizer + Dedup
                  (deterministic merge keys:
                   FEC ID > OCDID + name slug)
                           ▼
                       Postgres
```

- **Adapters** live in `apps/api/src/integrations/{civic,fec,openstates}/`. Each implements a common interface: `listElections(jurisdiction)`, `listCandidates(raceKey)`, `getCandidate(externalId)`.
- **Normalizer** maps each source's record to our internal `Candidate` shape and resolves duplicates (a candidate often appears in 2–3 sources).
- All raw responses are persisted to `external_records` (jsonb) so we can re-derive without re-fetching.
- Ingestion runs as **cron jobs** (nightly full sync; hourly delta for active election windows).

---

## 6. Recommendation engine (the heart of the product)

`packages/recommend/src/score.ts` exports a single pure function:

```ts
score(user: PreferenceVector, candidate: StanceVector): {
  total: number;          // 0..100
  perTopic: TopicBreakdown[]; // why this score
}
```

Algorithm:

1. For each topic `t` the user has rated:
   - `agreement_t = 1 - |user.stance_t - candidate.stance_t| / 2`  (range 0..1)
   - `weighted_t  = agreement_t * user.weight_t`
2. `total = (Σ weighted_t / Σ user.weight_t) * 100`
3. `perTopic` includes the candidate's stance, the user's stance, the weight, the contribution, and links to source citations.

**Why this is non-biased:**
- No editorial coefficient is applied to any party or candidate.
- Every score is fully decomposable — the UI shows exactly which topics moved the needle.
- Topics the user did not rate are ignored (no defaults that would tilt results).
- Stance data is sourced from primary materials and surfaced with citation links.

---

## 7. Pro/Con submissions (balanced surfacing)

Naive approach: sort by upvotes. Problem: brigading guarantees a one-sided feed.

Our approach (`apps/api/src/routes/submissions.ts`):

- Submissions are tagged `SUPPORT` or `OPPOSE` at write time.
- Default retrieval returns **top N from each side**, sorted within side by a Wilson-score lower-bound on upvotes (not raw count). This gives a confident-but-fair ranking.
- A "balance score" badge is shown on the candidate page: `min(supportCount, opposeCount) / max(...)`. Low balance triggers a CTA to contribute to the under-represented side.
- Moderation: rule-based filter (PII, slurs, threats) → ML classifier (toxicity) → human queue. Flags from both an "approver pool" require sign-off from at least two reviewers with different declared political leans for any takedown.

---

## 8. Fair-ads engine

`packages/ads/src/rotate.ts` implements the rotation:

- For a slot tied to **race R**, all candidates in R who have an active campaign get an **equal share** of impressions within that slot (e.g., 3 candidates → exactly 33.3% each, enforced by counters in Redis).
- Bids only determine **how many slots across DIFFERENT races** a candidate appears in.
- Every impression is logged to `ad_impression` with `(slot, candidate, served_at)`. We expose a public `/transparency/ads` page that proves equal share per race over rolling 24h/7d/30d windows.
- Creatives are reviewed against an FEC-aligned policy: must include "Paid for by ___" disclosure, no demonstrably-false claims about opponents (third-party fact-check API), no targeting by protected attributes.

This is the central monetization commitment: **money buys reach, not advantage within a race.**

---

## 9. Compliance & legal notes (must address before launch)

- **FEC**: political ads need sponsor disclosure; we'll surface this in creative requirements + on every impression.
- **State laws**: 12+ states have additional political-ad disclosure rules (NY, WA, CA, MD, etc.). Track in a config file per state.
- **Section 230**: protects us re: UGC, but we still need a clear takedown policy.
- **COPPA / minors**: gate at 18+ via age affirmation; no targeted profiling of minors.
- **Voter registration data**: do **not** collect or store; deep-link out to official sites only.
- **Accessibility**: WCAG 2.1 AA — voting info must be reachable to screen-reader users; every candidate photo needs alt text.

---

## 10. Scaling path

| Stage | Users | Approach |
|---|---|---|
| MVP | <10k | Single API node, single Postgres, Upstash Redis. Vercel for web. |
| Growth | 10k–500k | Horizontal API (3+ nodes behind ALB), Postgres read replicas, Cloudflare cache for candidate pages, BullMQ workers on dedicated nodes. |
| Election surge | millions over weeks | Pre-render every candidate page to CDN, move recommendation scoring to a queued job that writes to a `user_recommendations` table (read path becomes a single SELECT), push notifications via SNS. |

The recommendation engine is intentionally a **pure function** so it can move from on-request to batch without rewrites.

---

## 11. What we are building right now (MVP scope)

1. Monorepo scaffold.
2. Prisma schema + seed with 1 sample race (3 candidates, 6 policy topics).
3. API endpoints: `/races`, `/candidates/:id`, `/preferences`, `/recommendations`, `/submissions`.
4. Web: address-free demo flow → ballot view → candidate detail → quiz → recommendations → submit pro/con.
5. Recommendation engine (with unit tests).
6. Fair-ad rotation (with unit tests).
7. README with run instructions.

External API adapters are stubbed in code but not wired to live keys — the seed script gives us a working end-to-end demo without API keys, and live-data rollout is a config flip.

---

## 12. Out of scope for MVP (logged here for future)

- Mobile app (Expo) — packages already structured to enable.
- pgvector semantic search over candidate statements.
- ML toxicity classifier for moderation (rule-based only at MVP).
- Real-money ad billing (Stripe + invoicing).
- Multi-language support (Spanish next, then Mandarin/Vietnamese based on CA/TX/FL voter populations).
- Notifications (election reminders, polling-place changes).
