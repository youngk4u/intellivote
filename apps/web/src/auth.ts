/**
 * NextAuth setup. Email magic-link + Google OAuth, persisted with the
 * Prisma adapter against the same Postgres the API uses.
 *
 * The session is what the BROWSER carries. To call the API (which is a
 * separate service), server components/route handlers exchange the
 * session for a short-lived signed JWT — see `apiToken()` below.
 */
import { type AuthOptions, getServerSession } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import EmailProvider from "next-auth/providers/email";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { invited, privateBeta } from "@/lib/private-beta";
import { cookies } from "next/headers";
import { cache } from "react";
import jwt from "jsonwebtoken";
import { prisma } from "@iv/db";

const SECRET = process.env.API_JWT_SECRET ?? "dev-only-shared-secret-change-in-prod";

export const authOptions: AuthOptions = {
  adapter: PrismaAdapter(prisma) as AuthOptions["adapter"],
  session: { strategy: privateBeta() ? "jwt" : "database" },
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    }),
    ...(privateBeta() ? [] : [EmailProvider({
      server: process.env.EMAIL_SERVER ?? "",
      from: process.env.EMAIL_FROM ?? "no-reply@intelligent-voting.local",
    })]),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (!privateBeta()) return true;
      return account?.provider === "google" &&
        (profile as { email_verified?: boolean } | undefined)?.email_verified === true && invited(user.email);
    },
    async jwt({ token, account }) {
      if (account) token.beta = privateBeta() && account.provider === "google";
      return token;
    },
    async session({ session, user, token }) {
      if (session.user) {
        (session.user as { id?: string }).id = privateBeta() ? (token?.beta === true ? token.sub : undefined) : user.id;
      }
      return session;
    },
  },
  events: {
    /**
     * On every sign-in, merge any guest-user data the browser was carrying
     * into the now-authenticated user. The guest cookie is the bridge:
     * during quiz/save flows we wrote prefs against `guest-<uuid>@guest...`,
     * and now we have a real `User` row. Copy → upsert → tear down the
     * guest row so it can't be re-merged later with stale data.
     */
    async signIn({ user }) {
      try {
        if (privateBeta()) return;
        const guestId = cookies().get("iv-guest-id")?.value;
        if (!guestId || !user?.id) return;
        const guestEmail = `guest-${guestId}@guest.intelligent-voting.local`;
        const guest = await prisma.user.findUnique({ where: { email: guestEmail } });
        if (!guest || guest.id === user.id) return;

        // 1. Merge preferences. Unique on (userId, topicId).
        const prefs = await prisma.userPreference.findMany({ where: { userId: guest.id } });
        for (const p of prefs) {
          await prisma.userPreference.upsert({
            where: { userId_topicId: { userId: user.id, topicId: p.topicId } },
            update: { stance: p.stance, weight: p.weight, dealbreaker: p.dealbreaker },
            create: { userId: user.id, topicId: p.topicId, stance: p.stance, weight: p.weight, dealbreaker: p.dealbreaker },
          });
        }

        // 2. Merge ballot picks. Unique on (userId, raceId).
        const picks = await prisma.ballotPick.findMany({ where: { userId: guest.id } });
        for (const pk of picks) {
          await prisma.ballotPick.upsert({
            where: { userId_raceId: { userId: user.id, raceId: pk.raceId } },
            update: { candidateId: pk.candidateId },
            create: { userId: user.id, raceId: pk.raceId, candidateId: pk.candidateId },
          });
        }

        // 3. Pull over single-value user fields ONLY where the real account is empty.
        const real = await prisma.user.findUnique({ where: { id: user.id } });
        if (real) {
          await prisma.user.update({
            where: { id: user.id },
            data: {
              selfDescription: real.selfDescription ?? guest.selfDescription,
              jurisdictionOcdId: real.jurisdictionOcdId ?? guest.jurisdictionOcdId,
              zipCode: real.zipCode ?? guest.zipCode,
              // Inherit age affirmation — guest had it auto-set in demo mode;
              // keeping it avoids forcing the user through /onboard/age twice.
              ageVerifiedAt: real.ageVerifiedAt ?? guest.ageVerifiedAt,
            },
          });
        }

        // Retain the author's moderated posts and their attached videos after sign-in.
        await prisma.proConSubmission.updateMany({ where: { authorId: guest.id }, data: { authorId: user.id } });
        // 4. Tear down the guest row. Cascade cleans up its prefs/picks.
        await prisma.user.delete({ where: { id: guest.id } }).catch(() => {});
        // Leave the cookie alone — apiToken() prefers the real session now.
      } catch (e) {
        // Never block sign-in over a merge failure. Log and move on.
        // eslint-disable-next-line no-console
        console.error("[auth] guest→account merge failed:", e);
      }
    },
  },
  // Without a stable secret, NextAuth cycles a random one on every restart
  // and silently invalidates every existing session cookie. Explicit > implicit.
  secret: process.env.NEXTAUTH_SECRET,
  debug: process.env.NODE_ENV !== "production",
  pages: { signIn: "/auth/signin", error: "/auth/signin" },
};

// Wrapped in React `cache()` — every server component calls this independently
// (header, profile page, ballot page, apiToken()…). Without memoization,
// a single render fires the same NextAuth + Prisma round-trip several times.
export const getSessionUser = cache(async () => {
  const session = await getServerSession(authOptions);
  const id = (session?.user as { id?: string } | undefined)?.id;
  if (!id || (privateBeta() && !invited(session?.user?.email))) return null;
  return prisma.user.findUnique({ where: { id } });
});

/**
 * Mint a short-lived JWT the API will accept. Includes the userId and
 * an `ageVerified` claim so the API can short-circuit before hitting DB.
 *
 * Resolution order:
 *   1. Authenticated NextAuth session (real sign-in).
 *   2. Guest user (cookie-backed, auto-created on first call).
 *
 * Guest mode auto-affirms age verification so the demo flow works without
 * a manual gate. PRODUCTION must require an explicit 18+ affirmation
 * before saving any preferences — see /onboard/age.
 */
/**
 * Wrapped in React `cache()` so each server render computes the token ONCE
 * regardless of how many parallel API calls invoke it. Before this, a
 * single home-page render fanned out 5 parallel api.* calls → 5 parallel
 * `prisma.user.upsert` round-trips for the guest user → easy to starve
 * Prisma's default 10-connection pool and surface as "fetch failed" → the
 * race feed silently empties. The `cache()` wrapper also de-dups the JWT
 * mint itself.
 */
export const apiToken = cache(async (): Promise<string | null> => {
  // Real sign-in
  const session = await getSessionUser();
  if (session) {
    return signFor(session.id, session.email, !!session.ageVerifiedAt);
  }

  if (privateBeta()) return null;

  // Guest fallback
  const guestId = cookies().get("iv-guest-id")?.value;
  if (!guestId) return null;
  const guest = await getOrCreateGuestUser(guestId);
  return signFor(guest.id, guest.email, !!guest.ageVerifiedAt);
});

function signFor(userId: string, email: string, ageVerified: boolean): string {
  return jwt.sign(
    { sub: userId, email, ageVerified },
    SECRET,
    { algorithm: "HS256", expiresIn: "10m", issuer: "iv-web" },
  );
}

async function getOrCreateGuestUser(guestId: string) {
  // Stable, deterministic guest email so re-renders find the same row.
  const email = `guest-${guestId}@guest.intelligent-voting.local`;
  return prisma.user.upsert({
    where: { email },
    create: {
      email,
      name: "Guest",
      ageVerifiedAt: new Date(), // demo-mode auto-affirm; see notice above
    },
    update: {},
  });
}
