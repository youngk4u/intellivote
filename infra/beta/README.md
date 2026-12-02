# Private beta on Cloud Run

Deploy the root Dockerfile as one request-billed Cloud Run service. Next.js listens on the assigned port. Fastify listens on loopback inside the same instance. This lets both processes sleep together. Start with zero minimum instances, one maximum instance, one CPU and 1 GiB of memory. Review Cloud Billing and the billing account’s remaining free allowance before making the service public.

Use a dedicated Neon Free project. Run Prisma migrations once per release against the direct database URL with `pnpm --filter @iv/db exec prisma migrate deploy`. Use the pooled connection for the web service. Populate a fresh database with `pnpm --filter @iv/db run seed`; import the bundled California archive with `IV_CA_SNAPSHOT_ONLY=1 IV_ELECTION_PHASE=general pnpm --filter @iv/api exec tsx src/jobs/sync-ca.ts`. Do not run migrations or seeds on web requests.

Configure DATABASE_URL, NEXTAUTH_SECRET, API_JWT_SECRET and GOOGLE_CLIENT_SECRET as runtime secrets. Use two independently generated random signing secrets. Set GOOGLE_CLIENT_ID, NEXTAUTH_URL (the public HTTPS origin with no trailing slash) and IV_BETA_EMAILS (comma-separated, exact Google account emails). Add `<origin>/api/auth/callback/google` to the OAuth client's authorized redirect URIs. If the Google consent screen is in testing, add the same testers there. Leave Redis and paid data-provider keys unset for the initial beta.

Test the hosted origin first. The homepage and login are public, the dashboard and API require an invited session, and removing an address takes effect when the updated environment is deployed. Complete one real Google sign-in and sign-out. When those checks pass, update the existing Cloudflare landing page's login links to the beta origin’s `/auth/signin`.
