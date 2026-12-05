import assert from 'node:assert/strict';
import test from 'node:test';

import { createRateLimiter } from '../src/rate_limit.js';

// max 4 per 4096 ms = exactly 1 token per 1024 ms: no floating-point fuzz.
function make(extra = {}) {
  let t = 0;
  const limiter = createRateLimiter({ max: 4, windowMs: 4096, now: () => t, ...extra });
  return { limiter, advance: (ms) => (t += ms) };
}

test('rejects nonsense configuration', () => {
  assert.throws(() => createRateLimiter({ max: 0, windowMs: 1000 }), RangeError);
  assert.throws(() => createRateLimiter({ max: 1.5, windowMs: 1000 }), RangeError);
  assert.throws(() => createRateLimiter({ max: 1, windowMs: 0 }), RangeError);
  assert.throws(() => createRateLimiter({ max: 1, windowMs: NaN }), RangeError);
  assert.throws(() => createRateLimiter({ max: 1, windowMs: 1000, maxKeys: 0 }), RangeError);
});

test('a burst of max is allowed, then blocked with a precise wait', () => {
  const { limiter } = make();
  assert.deepEqual(
    [1, 2, 3, 4].map(() => limiter.take('a')),
    [
      { allowed: true, remaining: 3 },
      { allowed: true, remaining: 2 },
      { allowed: true, remaining: 1 },
      { allowed: true, remaining: 0 },
    ],
  );
  assert.deepEqual(limiter.take('a'), { allowed: false, retryAfterMs: 1024 });
});

test('tokens refill continuously, one per 1024 ms', () => {
  const { limiter, advance } = make();
  for (let i = 0; i < 4; i += 1) limiter.take('a');
  advance(1023);
  assert.deepEqual(limiter.take('a'), { allowed: false, retryAfterMs: 1 });
  advance(1);
  assert.deepEqual(limiter.take('a'), { allowed: true, remaining: 0 });
  assert.equal(limiter.take('a').allowed, false);
});

test('refill is capped at max', () => {
  const { limiter, advance } = make();
  limiter.take('a');
  advance(1_000_000);
  assert.equal(limiter.take('a').remaining, 3);
});

test('a blocked attempt does not consume or extend the wait', () => {
  const { limiter, advance } = make();
  for (let i = 0; i < 4; i += 1) limiter.take('a');
  for (let i = 0; i < 10; i += 1) assert.equal(limiter.take('a').allowed, false);
  advance(1024);
  assert.equal(limiter.take('a').allowed, true);
});

test('keys are independent', () => {
  const { limiter } = make();
  for (let i = 0; i < 4; i += 1) limiter.take('a');
  assert.equal(limiter.take('a').allowed, false);
  assert.deepEqual(limiter.take('b'), { allowed: true, remaining: 3 });
});

test('a clock that goes backwards never grants extra tokens', () => {
  const { limiter, advance } = make();
  for (let i = 0; i < 4; i += 1) limiter.take('a');
  advance(-5000);
  // Blocked, and the wait is not inflated by the backwards jump.
  assert.deepEqual(limiter.take('a'), { allowed: false, retryAfterMs: 1024 });
});

test('memory is bounded: least recently used keys are dropped over the cap', () => {
  const { limiter } = make({ maxKeys: 2 });
  limiter.take('a');
  limiter.take('b');
  limiter.take('c');
  assert.equal(limiter.size, 2);
  assert.equal(limiter.take('a').remaining, 3); // a was evicted: fresh bucket, max - 1
});

test('eviction drops idle, fully refilled buckets before busy ones', () => {
  const { limiter, advance } = make({ maxKeys: 2 });
  for (let i = 0; i < 3; i += 1) limiter.take('x'); // x: 1 token left, the oldest key
  limiter.take('y'); // y: 3 tokens left
  advance(1024); // x has 2, y is full again
  limiter.take('z'); // over the cap: y (idle and full) goes, not x
  assert.equal(limiter.size, 2);
  assert.equal(limiter.take('x').remaining, 1); // x kept its history (2 - 1)
});

test('using a key refreshes its place in the eviction order', () => {
  const { limiter } = make({ maxKeys: 2 });
  limiter.take('a');
  limiter.take('b');
  limiter.take('a'); // a is now the most recent
  limiter.take('c'); // evicts b
  assert.equal(limiter.take('a').remaining, 1); // a: 4 -> 3 -> 2 -> 1, history intact
});
