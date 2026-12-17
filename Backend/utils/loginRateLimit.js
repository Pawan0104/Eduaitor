import crypto from "crypto";

/** One-way key so raw identifiers never sit in memory maps or logs. */
export const hashKey = (value) =>
  crypto.createHash("sha256").update(String(value || "")).digest("hex").slice(0, 32);

/**
 * Small in-memory fixed-window limiter (same pattern already used by the
 * public registration endpoint). No extra dependency required.
 */
export function createRateLimiter({ windowMs = 10 * 60 * 1000, max = 10 } = {}) {
  const buckets = new Map();

  const cleanup = () => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (now - bucket.start > windowMs) buckets.delete(key);
    }
  };
  const timer = setInterval(cleanup, windowMs);
  timer.unref?.();

  return {
    hit(key) {
      const now = Date.now();
      const bucket = buckets.get(key);
      if (!bucket || now - bucket.start > windowMs) {
        buckets.set(key, { start: now, count: 1 });
        return { limited: false };
      }
      bucket.count += 1;
      if (bucket.count > max) {
        return {
          limited: true,
          retryAfterSec: Math.max(
            1,
            Math.ceil((windowMs - (now - bucket.start)) / 1000),
          ),
        };
      }
      return { limited: false };
    },
    reset(key) {
      buckets.delete(key);
    },
    clear() {
      buckets.clear();
    },
    stop() {
      clearInterval(timer);
    },
  };
}
