"use client";
import { ApiClient } from "@iv/api-client";

/**
 * Shared client-side ApiClient. Every call first asks /api/token (a
 * same-origin BFF endpoint) for a fresh JWT, then sends it to the API.
 *
 * Tokens are 10 minutes long, so just fetching on each call is fine —
 * no cache needed and we never have to worry about expiry mid-session.
 *
 * Import this everywhere you'd otherwise `new ApiClient(...)`.
 */
async function getToken(): Promise<string | null> {
  try {
    const res = await fetch("/api/token", { cache: "no-store" });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

export const clientApi = new ApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000",
  getAuthToken: process.env.NEXT_PUBLIC_API_BASE_URL === "/api/guide" ? undefined : getToken,
});
