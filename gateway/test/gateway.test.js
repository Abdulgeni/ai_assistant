import assert from 'node:assert/strict';
import test from 'node:test';

import { createAuthenticator } from '../src/auth.js';
import { createGateway } from '../src/gateway.js';
import { createChatHandler } from '../src/handler.js';
import { createRateLimiter } from '../src/rate_limit.js';
import { collect, parseSse, scriptedProvider } from '../testkit/helpers.js';

const CLAIMS = new Map([
  ['tok-a', { sub: 'user-a', exp: 4_102_444_800 }],
  ['tok-b', { sub: 'user-b', exp: 4_102_444_800 }],
]);
const verify = async (token) => {
  if (!CLAIMS.has(token)) throw Object.assign(new Error(`rejected ${token}`), { code: 'ERR_BAD' });
  return CLAIMS.get(token);
};
const body = { conversationId: 'c', messages: [{ role: 'user', content: 'hi' }] };
const hdr = (token) => ({ authorization: `Bearer ${token}` });

// max 2 per 2048 ms = 1 token per 1024 ms.
function build({ max = 2, windowMs = 2048, log } = {}) {
  let t = 0;
  const provider = scriptedProvider(async function* () {
    yield { type: 'done' };
  });
  const gateway = createGateway({
    authenticator: createAuthenticator({ verify, log }),
    limiter: createRateLimiter({ max, windowMs, now: () => t }),
    handler: createChatHandler({ provider, config: { heartbeatMs: 1000 }, log }),
  });
  return { gateway, provider, advance: (ms) => (t += ms) };
}

test('no or bad credentials: 401 with WWW-Authenticate, provider untouched', async () => {
  const { gateway, provider } = build();
  for (const headers of [undefined, {}, { authorization: '' }, { authorization: 'Basic x' }, hdr('tok-evil')]) {
    const res = await gateway({ headers, body });
    assert.equal(res.status, 401);
    assert.deepEqual(res.headers, { 'WWW-Authenticate': 'Bearer' });
    assert.deepEqual(res.body, { error: 'unauthorized' });
  }
  assert.equal(provider.calls.length, 0);
});

test('a good token reaches the handler and streams', async () => {
  const { gateway, provider } = build();
  const res = await gateway({ headers: hdr('tok-a'), body });
  assert.equal(res.status, 200);
  const { messages } = parseSse((await collect(res.stream)).join(''));
  assert.equal(messages.at(-1).event, 'done');
  assert.equal(provider.calls.length, 1);
});

test('rate limit: 429 with Retry-After in whole seconds, provider untouched', async () => {
  const { gateway, provider, advance } = build();
  const ok = async () => {
    const res = await gateway({ headers: hdr('tok-a'), body });
    assert.equal(res.status, 200);
    await collect(res.stream); // streams are lazy: the provider runs only when read
  };
  await ok();
  await ok();
  assert.equal(provider.calls.length, 2);
  const blocked = await gateway({ headers: hdr('tok-a'), body });
  assert.equal(blocked.status, 429);
  assert.deepEqual(blocked.body, { error: 'rate_limited' });
  assert.equal(blocked.headers['Retry-After'], '2'); // 1024 ms rounds up to 2 s
  assert.equal(provider.calls.length, 2);
  advance(1024);
  await ok();
  assert.equal(provider.calls.length, 3);
});

test('Retry-After is never below 1 second', async () => {
  const { gateway, advance } = build();
  await gateway({ headers: hdr('tok-a'), body });
  await gateway({ headers: hdr('tok-a'), body });
  advance(1023); // 1 ms short of the next token
  assert.equal((await gateway({ headers: hdr('tok-a'), body })).headers['Retry-After'], '1');
});

test('limits are per subject', async () => {
  const { gateway } = build();
  await gateway({ headers: hdr('tok-a'), body });
  await gateway({ headers: hdr('tok-a'), body });
  assert.equal((await gateway({ headers: hdr('tok-a'), body })).status, 429);
  assert.equal((await gateway({ headers: hdr('tok-b'), body })).status, 200);
});

test('failed authentication never consumes a rate-limit token', async () => {
  const { gateway } = build();
  for (let i = 0; i < 20; i += 1) await gateway({ headers: hdr('tok-evil'), body });
  assert.equal((await gateway({ headers: hdr('tok-a'), body })).status, 200);
  assert.equal((await gateway({ headers: hdr('tok-a'), body })).status, 200);
});

test('invalid bodies still count against the limit; the handler answers 400', async () => {
  const { gateway } = build({ max: 1, windowMs: 1024 });
  const bad = await gateway({ headers: hdr('tok-a'), body: { nope: true } });
  assert.equal(bad.status, 400);
  assert.equal((await gateway({ headers: hdr('tok-a'), body })).status, 429);
});

test('the abort signal is passed through to the stream', async () => {
  const { gateway, provider } = build();
  const ctrl = new AbortController();
  ctrl.abort();
  const res = await gateway({ headers: hdr('tok-a'), body, signal: ctrl.signal });
  assert.deepEqual(await collect(res.stream), []);
  assert.equal(provider.calls.length, 0);
});

test('logs never contain tokens or message content', async () => {
  const logs = [];
  const { gateway } = build({ log: (e) => logs.push(e) });
  const secretBody = { conversationId: 'c', messages: [{ role: 'user', content: 'SECRET-CONTENT' }] };
  const res = await gateway({ headers: hdr('tok-a'), body: secretBody });
  await collect(res.stream);
  await gateway({ headers: hdr('tok-evil-999'), body: secretBody });
  const dump = JSON.stringify(logs);
  for (const s of ['tok-a', 'tok-evil', 'SECRET-CONTENT']) assert.equal(dump.includes(s), false, s);
  assert.ok(logs.some((e) => e.event === 'auth_rejected'));
  assert.ok(logs.some((e) => e.event === 'chat_start'));
});
