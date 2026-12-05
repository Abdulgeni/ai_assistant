import assert from 'node:assert/strict';
import test from 'node:test';

import { createAuthenticator } from '../src/auth.js';
import { createGateway } from '../src/gateway.js';
import { createChatHandler } from '../src/handler.js';
import { createRateLimiter } from '../src/rate_limit.js';
import { collect, scriptedProvider } from '../testkit/helpers.js';

const verify = async (t) => {
  if (t !== 'tok') throw new Error('bad');
  return { sub: 'user', exp: 4_102_444_800 };
};
const body = { conversationId: 'c', messages: [{ role: 'user', content: 'hi' }] };
const headers = { authorization: 'Bearer tok' };

function build() {
  let t = 0;
  const provider = scriptedProvider(async function* () {
    yield { type: 'done' };
  });
  const gateway = createGateway({
    authenticator: createAuthenticator({ verify }),
    limiter: createRateLimiter({ max: 2, windowMs: 2048, now: () => t }),
    handler: createChatHandler({ provider }),
  });
  return { gateway, provider };
}

test('preflight: success returns the subject', async () => {
  const { gateway } = build();
  assert.deepEqual(await gateway.preflight(headers), { ok: true, subject: 'user' });
});

test('preflight: 401 and 429 are complete responses', async () => {
  const { gateway } = build();
  assert.deepEqual(await gateway.preflight({}), {
    ok: false,
    response: { status: 401, headers: { 'WWW-Authenticate': 'Bearer' }, body: { error: 'unauthorized' } },
  });
  await gateway.preflight(headers);
  await gateway.preflight(headers);
  assert.deepEqual(await gateway.preflight(headers), {
    ok: false,
    response: { status: 429, headers: { 'Retry-After': '2' }, body: { error: 'rate_limited' } },
  });
});

test('preflight consumes exactly one token; chat consumes none', async () => {
  const { gateway } = build();
  for (let i = 0; i < 5; i += 1) await gateway.chat({ body }); // no limiter involved
  assert.equal((await gateway.preflight(headers)).ok, true);
  assert.equal((await gateway.preflight(headers)).ok, true);
  assert.equal((await gateway.preflight(headers)).ok, false);
});

test('handle is preflight then chat, one token per call', async () => {
  const { gateway } = build();
  assert.equal((await gateway({ headers, body })).status, 200);
  assert.equal((await gateway({ headers, body })).status, 200);
  assert.equal((await gateway({ headers, body })).status, 429);
});

test('chat does no authentication: it is only for use after preflight', async () => {
  const { gateway, provider } = build();
  const res = gateway.chat({ body });
  assert.equal(res.status, 200);
  await collect(res.stream);
  assert.equal(provider.calls.length, 1);
});

test('an unauthenticated handle call never reads the body', async () => {
  const { gateway } = build();
  const trap = new Proxy({}, {
    get() {
      throw new Error('body was read');
    },
  });
  assert.equal((await gateway({ headers: {}, body: trap })).status, 401);
});
