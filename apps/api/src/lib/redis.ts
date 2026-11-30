import IORedis from "ioredis";

/**
 * Redis is optional. We use it for the hot-read cache, rate limiting,
 * and ad-rotation counters. When unavailable, the app degrades to a
 * no-cache mode rather than crashing.
 *
 * Behavior:
 *  - If REDIS_URL is unset or empty, `redis` is null.
 *  - If REDIS_URL is set but Redis is unreachable, we log ONE warning
 *    and return null. Commands won't queue forever.
 */
function makeRedis(): IORedis | null {
  const url = process.env.REDIS_URL;
  if (!url) return null;

  const client = new IORedis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    // Give up after first failed attempt instead of reconnecting forever.
    retryStrategy: () => null,
    reconnectOnError: () => false,
  });

  let warned = false;
  client.on("error", (err) => {
    if (!warned) {
      console.warn(`[redis] disabled — ${err.message}. App will run without caching.`);
      warned = true;
    }
  });

  return client;
}

export const redis = makeRedis();
