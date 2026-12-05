// Per-instance, in-memory token bucket. Not shared between instances: behind a
// load balancer the effective limit is max x instances (known open risk).

export function createRateLimiter({ max, windowMs, now = () => performance.now(), maxKeys = 10_000 }) {
  if (!Number.isInteger(max) || max < 1) throw new RangeError('max must be a positive integer');
  if (!Number.isFinite(windowMs) || windowMs <= 0) throw new RangeError('windowMs must be positive');
  if (!Number.isInteger(maxKeys) || maxKeys < 1) throw new RangeError('maxKeys must be a positive integer');

  const rate = max / windowMs; // tokens per ms
  const buckets = new Map(); // insertion order = least recently used first

  const refilled = (b, t) => Math.min(max, b.tokens + Math.max(0, t - b.updated) * rate);

  function evict(t) {
    // Prefer dropping idle buckets that are full again: forgetting them is free.
    for (const [key, b] of buckets) {
      if (buckets.size <= maxKeys) return;
      if (refilled(b, t) >= max) buckets.delete(key);
    }
    // Still over the cap: drop the least recently used (resets that key's limit).
    for (const key of buckets.keys()) {
      if (buckets.size <= maxKeys) return;
      buckets.delete(key);
    }
  }

  return {
    take(key) {
      const t = now();
      let b = buckets.get(key);
      if (b) {
        buckets.delete(key);
        b = { tokens: refilled(b, t), updated: t };
      } else {
        b = { tokens: max, updated: t };
      }
      let result;
      if (b.tokens >= 1) {
        b.tokens -= 1;
        result = { allowed: true, remaining: Math.floor(b.tokens) };
      } else {
        result = { allowed: false, retryAfterMs: Math.ceil((1 - b.tokens) / rate) };
      }
      buckets.set(key, b);
      if (buckets.size > maxKeys) evict(t);
      return result;
    },
    get size() {
      return buckets.size;
    },
  };
}
