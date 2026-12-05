import assert from 'node:assert/strict';
import test from 'node:test';

import { MAX_TOKEN_CHARS, createAuthenticator, parseBearer } from '../src/auth.js';

const GOOD = { sub: 'user-1', exp: 4_102_444_800 };

test('parseBearer accepts the Bearer scheme case-insensitively', () => {
  assert.equal(parseBearer('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(parseBearer('bearer abc'), 'abc');
  assert.equal(parseBearer('BEARER   abc'), 'abc');
  assert.equal(parseBearer('Bearer a-b_c.d~e+f/g=='), 'a-b_c.d~e+f/g==');
});

test('parseBearer rejects everything else', () => {
  for (const h of [
    undefined, null, 5, [], {}, '', 'Bearer', 'Bearer ', 'Bearer  ', 'Basic abc', 'abc',
    'Bearer a b', 'Bearer abc\n', 'Bearer\tabc', 'Bearer ab c', 'Bearer a;b', 'Bearer "abc"',
    ' Bearer abc', 'Bearer abc ', 'Bearer=abc',
  ]) {
    assert.equal(parseBearer(h), null, JSON.stringify(h));
  }
});

test('parseBearer enforces a token length cap', () => {
  assert.equal(parseBearer(`Bearer ${'a'.repeat(MAX_TOKEN_CHARS)}`)?.length, MAX_TOKEN_CHARS);
  assert.equal(parseBearer(`Bearer ${'a'.repeat(MAX_TOKEN_CHARS + 20)}`), null);
});

test('createAuthenticator requires a verify function', () => {
  assert.throws(() => createAuthenticator({}), TypeError);
});

test('a verified token yields the subject', async () => {
  let seen;
  const authenticate = createAuthenticator({
    verify: async (t) => {
      seen = t;
      return GOOD;
    },
  });
  assert.deepEqual(await authenticate('Bearer tok.en'), { ok: true, subject: 'user-1' });
  assert.equal(seen, 'tok.en');
});

test('malformed headers never reach verify', async () => {
  let calls = 0;
  const authenticate = createAuthenticator({
    verify: async () => {
      calls += 1;
      return GOOD;
    },
  });
  for (const h of [undefined, '', 'Basic x', 'Bearer']) {
    assert.deepEqual(await authenticate(h), { ok: false, reason: 'malformed' });
  }
  assert.equal(calls, 0);
});

test('a verify failure is a generic rejection', async () => {
  const authenticate = createAuthenticator({
    verify: async () => {
      throw Object.assign(new Error('signature check failed for tok'), { code: 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED' });
    },
  });
  assert.deepEqual(await authenticate('Bearer tok'), { ok: false, reason: 'verify_failed' });
});

test('subject must be a non-empty string of at most 256 chars', async () => {
  const run = (claims) => createAuthenticator({ verify: async () => claims })('Bearer t');
  assert.equal((await run({ ...GOOD, sub: 'x'.repeat(256) })).ok, true);
  for (const sub of ['', 'x'.repeat(257), 5, null, undefined, {}, ['a']]) {
    assert.deepEqual(await run({ ...GOOD, sub }), { ok: false, reason: 'bad_subject' }, String(sub));
  }
  assert.deepEqual(await run(undefined), { ok: false, reason: 'bad_subject' });
  assert.deepEqual(await run(null), { ok: false, reason: 'bad_subject' });
});

test('a token without a numeric expiry is refused', async () => {
  const run = (exp) => createAuthenticator({ verify: async () => ({ sub: 'u', exp }) })('Bearer t');
  for (const exp of [undefined, null, '4102444800', NaN, Infinity, {}]) {
    assert.deepEqual(await run(exp), { ok: false, reason: 'no_expiry' }, String(exp));
  }
  assert.equal((await run(4_102_444_800)).ok, true);
});

test('logs hold reason codes only, never the token or the error message', async () => {
  const logs = [];
  const TOKEN = 'SECRETTOKEN.abc.def';
  const authenticate = createAuthenticator({
    verify: async () => {
      throw Object.assign(new Error(`bad ${TOKEN}`), { code: 'ERR_JWT_EXPIRED' });
    },
    log: (e) => logs.push(e),
  });
  await authenticate(`Bearer ${TOKEN}`);
  await authenticate('Basic nope');
  assert.deepEqual(logs, [
    { event: 'auth_rejected', reason: 'verify_failed', code: 'ERR_JWT_EXPIRED' },
    { event: 'auth_rejected', reason: 'malformed' },
  ]);
  assert.equal(JSON.stringify(logs).includes('SECRETTOKEN'), false);
});

test('a throwing logger cannot break authentication', async () => {
  const authenticate = createAuthenticator({
    verify: async () => GOOD,
    log: () => {
      throw new Error('sink down');
    },
  });
  assert.equal((await authenticate('Bearer t')).ok, true);
  assert.equal((await authenticate('nope')).ok, false);
});
