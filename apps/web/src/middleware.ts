import { getToken } from "next-auth/jwt";
import { invited, privateBeta } from "./lib/private-beta";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Ensure every browser has a stable `iv-guest-id` cookie so unauthenticated
 * users still have a User row to attach preferences, ballot picks, and pro/con
 * submissions to.
 *
 * IMPORTANT: Cookies set with `res.cookies.set()` only land on the BROWSER
 * after this response — they're NOT visible to the same request's server
 * components (`cookies()` in page.tsx). On a brand-new session that means
 * `apiToken()` returns null, /me 401s, and the home page renders as guest.
 * On the second request the cookie sticks and things look fine. To
 * eliminate this race, we ALSO inject the cookie into the request headers
 * we pass to the downstream renderer.
 *
 * Real sign-in (NextAuth) takes precedence — see apps/web/src/auth.ts.
 */
export async function middleware(req: NextRequest) {
  if (privateBeta()) {
    const path = req.nextUrl.pathname;
    if (["/", "/landing.html", "/auth/signin"].includes(path) || path.startsWith("/api/auth/")) {
      return NextResponse.next();
    }
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (token?.beta === true && invited(token.email)) return NextResponse.next();
    if (path.startsWith("/api/") || path.startsWith("/admin/api/")) {
      return NextResponse.json({ error: "private_beta_login_required" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/auth/signin", req.url));
  }
  if (["/", "/landing.html"].includes(req.nextUrl.pathname)) return NextResponse.next();
  const existing = req.cookies.get("iv-guest-id")?.value;
  if (existing) return NextResponse.next();

  const guestId =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);

  // Forward an augmented Cookie header so the page render sees the value
  // on THIS request, not the next one.
  const forwardedHeaders = new Headers(req.headers);
  const existingCookieHeader = forwardedHeaders.get("cookie") ?? "";
  forwardedHeaders.set(
    "cookie",
    existingCookieHeader
      ? `${existingCookieHeader}; iv-guest-id=${guestId}`
      : `iv-guest-id=${guestId}`,
  );

  const res = NextResponse.next({ request: { headers: forwardedHeaders } });
  // Persist for the BROWSER so subsequent requests don't have to be augmented.
  res.cookies.set({
    name: "iv-guest-id",
    value: guestId,
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
  return res;
}

export const config = {
  // Skip Next internals and the auth callback routes (NextAuth handles its own cookies).
  matcher: "/((?!_next/static|_next/image|favicon.ico).*)",
};
