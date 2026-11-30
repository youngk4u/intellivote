import { NextResponse } from "next/server";
import { apiToken } from "@/auth";

/**
 * Issues a short-lived API JWT for the current browser session.
 *
 * Resolves in this order:
 *   1. Authenticated NextAuth user.
 *   2. Cookie-backed guest user (created on first call via middleware).
 *
 * Same-origin only (no CORS) — the client-side ApiClient calls this
 * before each API call. Tokens are 10 minutes long; the client should
 * just fetch a fresh one on each request rather than caching.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const token = await apiToken();
  if (!token) return NextResponse.json({ error: "no_session" }, { status: 401 });
  return new NextResponse(token, {
    status: 200,
    headers: { "content-type": "text/plain", "cache-control": "no-store" },
  });
}
