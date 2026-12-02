import { ApiClient } from "@iv/api-client";
import { apiToken } from "@/auth";

/**
 * Server-side API client. Each request fetches a fresh, short-lived JWT
 * for the current session — no token state lives on the BFF beyond the
 * request lifecycle.
 *
 * Cache: explicitly bypass Next.js's Data Cache. Without `cache: "no-store"`,
 * Next.js memoizes the underlying fetch — so a page refresh after we sync
 * new races/candidates would keep showing the stale (pre-sync) response
 * until the API's own s-maxage TTL expires.
 *
 * Retry: one retry with 100ms backoff on TRUE network failures (TypeError
 * from undici — TCP reset, connection refused, DNS hiccup). HTTP 4xx/5xx
 * are NOT retried — those should surface so the user knows something is
 * actually wrong. Without the retry, a single transient packet drop on
 * localhost between dev servers manifested as "the State Assembly section
 * disappeared on refresh."
 */
const noStoreFetch: typeof fetch = async (input, init) => {
  const opts = { ...init, cache: "no-store" as const };
  try {
    return await fetch(input as RequestInfo, opts);
  } catch (e) {
    // TypeError = network-level failure. Retry once.
    if (e instanceof TypeError) {
      await new Promise((r) => setTimeout(r, 100));
      return fetch(input as RequestInfo, opts);
    }
    throw e;
  }
};

export const api = new ApiClient({
  baseUrl: process.env.IV_API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000",
  getAuthToken: () => apiToken(),
  fetchImpl: noStoreFetch,
});
