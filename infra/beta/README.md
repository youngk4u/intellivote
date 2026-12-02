# Intellivote private beta

Render runs the root Dockerfile as a Free web service named `intellivote-beta` in Virginia. Pushes to `main` trigger deployment. Next.js listens on the provider-assigned port and the Fastify API listens on loopback within the same container. Check the Events tab for the deployed commit and build result.

The Cloudflare Worker serves the root domain. Its `webburrito-sites` KV namespace contains the landing record `site:intellivote.org`. Its login buttons use the absolute URL `https://intellivote-beta.onrender.com/auth/signin`. Keep the rest of that record intact when publishing the domain's landing page.

Use a dedicated Neon Free project. Run Prisma migrations once per release against the direct database URL with `pnpm --filter @iv/db exec prisma migrate deploy`. Use the pooled connection for the web service. Populate a fresh database with `pnpm --filter @iv/db run seed`; import the bundled California archive with `IV_CA_SNAPSHOT_ONLY=1 IV_ELECTION_PHASE=general pnpm --filter @iv/api exec tsx src/jobs/sync-ca.ts`. Do not run migrations or seeds on web requests.

Configure DATABASE_URL, NEXTAUTH_SECRET, API_JWT_SECRET and GOOGLE_CLIENT_SECRET as runtime secrets. Use two independently generated random signing secrets. Set GOOGLE_CLIENT_ID, NEXTAUTH_URL (the public HTTPS origin with no trailing slash) and IV_BETA_EMAILS (comma-separated, exact Google account emails). Add `<origin>/api/auth/callback/google` to the OAuth client's authorized redirect URIs. If the Google consent screen is in testing, add the same testers there. Leave Redis and paid data-provider keys unset for the initial beta.

Test the hosted origin first. The homepage and login are public, the dashboard and API require an invited session, and removing an address takes effect when the updated environment is deployed. Complete one real Google sign-in and sign-out. When those checks pass, update the existing Cloudflare landing page's login links to the beta origin’s `/auth/signin`.
