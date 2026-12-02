# Intellivote

Intellivote is a U.S. candidate directory and personal ballot guide built with Next.js, Fastify, Prisma, and PostgreSQL. The directory covers imported federal, state, and local records. State and local coverage varies by source. Federal campaign filings are labeled separately and excluded from ZIP-based ballot lists.

## Website and app

The homepage at `/` uses the Web Burrito landing page published on intellivote.org. Edit `apps/web/public/landing.html` to update it. Its primary buttons open the login page at `/auth/signin`. Invited testers reach the voter dashboard at `/app`. The directory, quiz, and ballot retain their own shareable URLs.

The public landing page at [intellivote.org](https://intellivote.org/) is served by the shared `webburrito-sites` Cloudflare Worker. Its login buttons open the [hosted private beta](https://intellivote-beta.onrender.com/auth/signin). Render builds the web app and API from this repository’s `main` branch. The beta uses a dedicated Neon Free PostgreSQL database. Landing-page edits for the public domain are published separately to Cloudflare.

[Private beta deployment](infra/beta/README.md)

## Run locally

On the prepared Mac, double-click `Start-Intellivote.command` in Finder. It opens the full app on port 4137, backed by its own PostgreSQL 16 test database. The launcher includes a fictional mayoral race and the bundled California 2026 election archive. Test data persists across launches. Keep the Terminal window open during testing and press Control-C to stop.

Use Node 22 and pnpm 9. For a new installation, run `./scripts/setup.sh`, then `./scripts/dev.sh`. For an existing installation, load your existing environment and apply the additive database migrations before starting the servers.

```sh
set -a
. ./.env
set +a
pnpm install --frozen-lockfile
pnpm --filter @iv/db exec prisma migrate deploy
pnpm db:generate
./scripts/dev.sh
```

The web app runs on http://localhost:3000 and the API on port 4000. The standalone sample at `/sample` uses fictional candidates and the same scoring function as the live matcher. It requires no election API keys.

## Candidate records

- `/directory` searches declared candidacies by name, office, district, jurisdiction, office level, and upcoming or archived election. Seeded demo records are excluded.
- For nationwide federal coverage, download the candidate master ZIP for an election cycle from [FEC bulk data](https://www.fec.gov/data/browse-data/?tab=bulk-data). Unzip it and import the extracted file. The importer selects statutory candidate records for the supplied election year, including future-cycle statutory filings. A filing does not certify a person's appearance on a ballot.
- `pnpm sync:state CA 2026` runs configured state-specific adapters. The bundled curated California cycle is 2026. Official state and local offices are linked from the directory.
- Imports are upserts. An omitted record is retained. Check filing changes and withdrawals against the official source when maintaining a roster.

```sh
# With the root .env loaded as above. Use an absolute path to the extracted file.
pnpm --filter @iv/api exec tsx src/jobs/import-fec-master.ts 2028 /path/to/cn.txt
```

## Voter tools

- The full preferences editor saves the voter's complete selection, including removals. Matches use cited overlapping positions and issue weights. A dealbreaker with less than 50% agreement caps the overall score at 39%.
- Every declared candidate appears in the public race comparison. The table links each documented position to its sources. Saved preferences add personal agreement and coverage.
- Text arguments may include a source, a supported media link, or an uploaded MP4/WebM of up to 8 MiB. Uploaded bytes are stored with the submission in PostgreSQL. Approved videos support byte-range playback. Pending files are visible only to active moderators.

## Campaign sponsorships

An operator activates a campaign message after arranging sponsorship. Prepare a JSON file with `candidateId`, `sponsor`, `message` (up to 360 characters), an HTTPS `url`, and an `active` boolean. The same command updates or deactivates the message.

```sh
pnpm --filter @iv/api exec tsx src/jobs/set-campaign-message.ts /path/to/message.json
```

A visible race placement requests a message without voter credentials or preferences. Each candidate can have one active message. The API locks the slot and selects the eligible candidate with the fewest deliveries over the previous 24 hours. The public audit at `/transparency` counts seven days of actual sponsored responses. A delivery counts a server response, not verified viewing time. Payment collection and automated sponsor verification remain outside this implementation.

## Verification

```sh
pnpm --filter @iv/api test
pnpm --filter @iv/recommend test
pnpm --filter @iv/ads test
pnpm typecheck
pnpm --filter @iv/web build
```
