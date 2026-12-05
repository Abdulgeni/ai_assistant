import assert from 'node:assert/strict';
import test from 'node:test';

import { ProviderError } from '../src/errors.js';
import { SSE_HEADERS, createChatHandler, sanitizeSources } from '../src/handler.js';
import { HEARTBEAT_FRAME } from '../src/wire.js';
import { collect, fixtures, parseSse, scriptedProvider, sleep } from '../testkit/helpers.js';

const body = (extra = {}) => ({
  conversationId: 'c-1',
  messages: [{ role: 'user', content: 'hello' }],
  ...extra,
});
const FAST = { heartbeatMs: 20, upstreamIdleMs: 2000, maxDurationMs: 10_000 };

async function run(provider, { config = FAST, b = body(), signal, log } = {}) {
  const res = createChatHandler({ provider, config, log })({ body: b, signal });
  assert.equal(res.status, 200);
  const frames = await collect(res.stream);
  const text = frames.join('');
  return { res, frames, text, ...parseSse(text) };
}

const happy = scriptedProvider(async function* () {
  yield { type: 'sources', sources: [{ id: 's1', title: 'T', uri: 'https://example.com' }] };
  yield { type: 'token', text: 'مرحبا ' };
  yield { type: 'token', text: 'بك' };
  yield { type: 'done', finishReason: 'stop' };
});

test('constructor requires a provider', () => {
  assert.throws(() => createChatHandler({}), TypeError);
  assert.throws(() => createChatHandler({ provider: {} }), TypeError);
});

for (const f of fixtures.requests.invalid) {
  test(`400 and no provider call: ${f.name}`, () => {
    const provider = scriptedProvider(async function* () {});
    const res = createChatHandler({ provider })({ body: f.body });
    assert.equal(res.status, f.status);
    assert.equal(res.body.error, 'invalid_request');
    assert.equal(typeof res.body.reason, 'string');
    assert.equal(provider.calls.length, 0);
    assert.equal(JSON.stringify(res.body).includes('be evil'), false);
  });
}

for (const f of fixtures.requests.valid) {
  test(`200 for valid fixture: ${f.name}`, async () => {
    const provider = scriptedProvider(async function* () {
      yield { type: 'done' };
    });
    const { res, messages } = await run(provider, { b: f.body });
    assert.deepEqual(res.headers, SSE_HEADERS);
    assert.equal(messages.at(-1).event, 'done');
    assert.deepEqual(provider.calls[0].messages, f.body.messages);
  });
}

test('handler uses configured limits', () => {
  const provider = scriptedProvider(async function* () {});
  const handler = createChatHandler({ provider, config: { limits: { maxMessages: 1 } } });
  const two = body({
    messages: [
      { role: 'user', content: 'a' },
      { role: 'assistant', content: 'b' },
    ],
  });
  assert.equal(handler({ body: two }).status, 400);
});

test('SSE headers: event-stream, no-transform, never compressed', () => {
  assert.equal(SSE_HEADERS['Content-Type'], 'text/event-stream; charset=utf-8');
  assert.match(SSE_HEADERS['Cache-Control'], /no-cache/);
  assert.match(SSE_HEADERS['Cache-Control'], /no-transform/);
  assert.equal(
    Object.keys(SSE_HEADERS).some((k) => k.toLowerCase() === 'content-encoding'),
    false,
  );
});

test('happy path: heartbeat first, then sources, tokens, one done', async () => {
  const { frames, messages, text } = await run(happy);
  assert.equal(frames[0], HEARTBEAT_FRAME);
  assert.deepEqual(
    messages.map((m) => m.event),
    ['sources', 'token', 'token', 'done'],
  );
  assert.deepEqual(JSON.parse(messages[0].data), {
    sources: [{ id: 's1', title: 'T', uri: 'https://example.com' }],
  });
  assert.equal(JSON.parse(messages[1].data).text, 'مرحبا ');
  assert.deepEqual(JSON.parse(messages[3].data), { finishReason: 'stop' });
  assert.equal(text.includes('event: error'), false);
});

test('the provider receives the system prompt, locale and only role+content', async () => {
  const provider = scriptedProvider(async function* () {
    yield { type: 'done' };
  });
  await run(provider, {
    b: {
      conversationId: 'c-9',
      locale: 'ar',
      system: 'client-supplied system',
      messages: [{ role: 'user', content: 'hi', id: 'm1' }],
    },
  });
  const call = provider.calls[0];
  assert.deepEqual(call.messages, [{ role: 'user', content: 'hi' }]);
  assert.equal(call.locale, 'ar');
  assert.equal(call.conversationId, 'c-9');
  assert.ok(call.system.includes('User interface language: ar.'));
  assert.equal(call.system.includes('client-supplied'), false);
  assert.ok(call.signal instanceof AbortSignal);
});

test('without a locale the system prompt carries no language line', async () => {
  const provider = scriptedProvider(async function* () {
    yield { type: 'done' };
  });
  await run(provider);
  assert.equal(provider.calls[0].system.includes('User interface language'), false);
  assert.equal(provider.calls[0].locale, undefined);
});

test('empty, non-string and unknown provider events are dropped', async () => {
  const provider = scriptedProvider(async function* () {
    yield { type: 'token', text: '' };
    yield { type: 'token', text: 5 };
    yield { type: 'token' };
    yield { type: 'usage', tokens: 3 };
    yield null;
    yield { type: 'token', text: 'ok' };
    yield { type: 'done' };
  });
  const { messages } = await run(provider);
  assert.deepEqual(
    messages.map((m) => m.event),
    ['token', 'done'],
  );
});

test('sanitizeSources: titles required, http(s) links only, id fallback by raw index', () => {
  const out = sanitizeSources([
    { title: '' },
    null,
    'x',
    { title: 'B' },
    { id: 'k', title: 'C', uri: 'javascript:alert(1)', snippet: 'sn' },
    { title: 'D', uri: 'data:text/html,hi' },
    { title: 'E', uri: 'ftp://x.example/f' },
    { title: 'F', uri: 'not a url' },
    { title: 'G', uri: 'HTTP://EXAMPLE.COM/x' },
    { title: 'H', uri: '' },
  ]);
  assert.deepEqual(out, [
    { id: 'source-3', title: 'B' },
    { id: 'k', title: 'C', snippet: 'sn' },
    { id: 'source-5', title: 'D' },
    { id: 'source-6', title: 'E' },
    { id: 'source-7', title: 'F' },
    { id: 'source-8', title: 'G', uri: 'HTTP://EXAMPLE.COM/x' },
    { id: 'source-9', title: 'H' },
  ]);
  assert.deepEqual(sanitizeSources('x'), []);
  assert.deepEqual(sanitizeSources(undefined), []);
  assert.equal(sanitizeSources([{ title: 'a' }, { title: 'b' }, { title: 'c' }], 2).length, 2);
});

test('a sources event with no valid entries produces no frame', async () => {
  const provider = scriptedProvider(async function* () {
    yield { type: 'sources', sources: [{ title: '' }] };
    yield { type: 'done' };
  });
  const { messages } = await run(provider);
  assert.deepEqual(
    messages.map((m) => m.event),
    ['done'],
  );
});

test('a provider that ends without done yields one server_error and no done', async () => {
  const provider = scriptedProvider(async function* () {
    yield { type: 'token', text: 'partial' };
  });
  const { messages } = await run(provider);
  assert.deepEqual(
    messages.map((m) => m.event),
    ['token', 'error'],
  );
  assert.deepEqual(JSON.parse(messages[1].data), { code: 'server_error', message: 'Internal error' });
});

test('an unexpected provider exception becomes a generic server_error', async () => {
  const logs = [];
  const provider = scriptedProvider(async function* () {
    yield { type: 'token', text: 'hi' };
    throw new Error('SECRET-provider-detail');
  });
  const { messages, text } = await run(provider, { log: (e) => logs.push(e) });
  assert.deepEqual(
    messages.map((m) => m.event),
    ['token', 'error'],
  );
  assert.deepEqual(JSON.parse(messages[1].data), { code: 'server_error', message: 'Internal error' });
  assert.equal(text.includes('SECRET'), false);
  assert.equal(JSON.stringify(logs).includes('SECRET'), false);
});

test('a synchronous provider failure is also a server_error', async () => {
  const provider = {
    stream() {
      throw new Error('boom');
    },
  };
  const { messages } = await run(provider);
  assert.deepEqual(
    messages.map((m) => m.event),
    ['error'],
  );
});

test('ProviderError rate_limited keeps a valid retryAfterMs only', async () => {
  const cases = [
    [1500, 1500],
    [0, 0],
    [-1, undefined],
    [1.5, undefined],
    ['5', undefined],
    [undefined, undefined],
  ];
  for (const [input, expected] of cases) {
    const provider = scriptedProvider(async function* () {
      throw new ProviderError('rate_limited', { retryAfterMs: input });
    });
    const { messages } = await run(provider);
    const payload = JSON.parse(messages[0].data);
    assert.equal(payload.code, 'rate_limited');
    assert.equal(payload.message, 'Rate limited');
    assert.equal(payload.retryAfterMs, expected, String(input));
  }
});

test('ProviderError mapping: upstream_timeout kept, everything else server_error', async () => {
  for (const [code, wire] of [
    ['upstream_timeout', 'upstream_timeout'],
    ['unauthorized', 'server_error'], // never tell the client to sign out because of the provider
    ['whatever', 'server_error'],
  ]) {
    const provider = scriptedProvider(async function* () {
      throw new ProviderError(code);
    });
    const { messages } = await run(provider);
    assert.equal(JSON.parse(messages[0].data).code, wire, code);
  }
});

test('done keeps a valid finishReason and omits anything else', async () => {
  for (const [input, expected] of [
    ['length', { finishReason: 'length' }],
    ['content_filter', { finishReason: 'content_filter' }],
    ['weird', {}],
    [undefined, {}],
    [5, {}],
  ]) {
    const provider = scriptedProvider(async function* () {
      yield { type: 'done', finishReason: input };
    });
    const { messages } = await run(provider);
    assert.deepEqual(JSON.parse(messages[0].data), expected, String(input));
  }
});

test('nothing is emitted after done, and the provider is stopped', async () => {
  let providerSignal;
  const provider = scriptedProvider(async function* (req) {
    providerSignal = req.signal;
    yield { type: 'done' };
    yield { type: 'token', text: 'late' };
  });
  const { messages, text } = await run(provider);
  assert.deepEqual(
    messages.map((m) => m.event),
    ['done'],
  );
  assert.equal(text.includes('late'), false);
  await sleep(10);
  assert.equal(providerSignal.aborted, true);
});

test('an error after tokens is terminal: no done follows', async () => {
  const provider = scriptedProvider(async function* () {
    yield { type: 'token', text: 'a' };
    throw new ProviderError('upstream_timeout');
  });
  const { messages } = await run(provider);
  assert.deepEqual(
    messages.map((m) => m.event),
    ['token', 'error'],
  );
});

test('heartbeats keep flowing while the provider is silent', async () => {
  const provider = scriptedProvider(async function* () {
    await sleep(130);
    yield { type: 'token', text: 'late' };
    yield { type: 'done' };
  });
  const { frames, comments } = await run(provider);
  assert.ok(comments.length >= 4, `only ${comments.length} heartbeats`);
  const firstToken = frames.findIndex((f) => f.startsWith('event: token'));
  assert.ok(frames.slice(0, firstToken).filter((f) => f === HEARTBEAT_FRAME).length >= 3);
});

test('upstream idle timeout: heartbeats do not count as progress', { timeout: 8000 }, async () => {
  let providerSignal;
  const provider = scriptedProvider(async function* (req) {
    providerSignal = req.signal;
    yield { type: 'token', text: 'a' };
    await new Promise((resolve) => req.signal.addEventListener('abort', resolve, { once: true }));
  });
  const started = Date.now();
  const { messages, comments } = await run(provider, {
    config: { heartbeatMs: 20, upstreamIdleMs: 90, maxDurationMs: 10_000 },
  });
  assert.deepEqual(
    messages.map((m) => m.event),
    ['token', 'error'],
  );
  assert.deepEqual(JSON.parse(messages[1].data), {
    code: 'upstream_timeout',
    message: 'Upstream timed out',
  });
  assert.ok(Date.now() - started < 1500);
  assert.ok(comments.length >= 2);
  await sleep(10);
  assert.equal(providerSignal.aborted, true);
});

test('idle timeout fires on time even when heartbeats are much rarer', { timeout: 8000 }, async () => {
  const provider = scriptedProvider(async function* (req) {
    await new Promise((resolve) => req.signal.addEventListener('abort', resolve, { once: true }));
  });
  const started = Date.now();
  const { messages } = await run(provider, {
    config: { heartbeatMs: 3000, upstreamIdleMs: 60, maxDurationMs: 10_000 },
  });
  assert.equal(JSON.parse(messages.at(-1).data).code, 'upstream_timeout');
  assert.ok(Date.now() - started < 1000, 'timeout waited for the next heartbeat');
});

for (const kind of ['token', 'sources']) {
  test(`steady ${kind} output for longer than the idle limit is not an idle timeout`, { timeout: 8000 }, async () => {
    const provider = scriptedProvider(async function* () {
      for (let i = 0; i < 8; i += 1) {
        await sleep(30);
        yield kind === 'token'
          ? { type: 'token', text: 't' }
          : { type: 'sources', sources: [{ id: `s${i}`, title: 'T' }] };
      }
      yield { type: 'done' };
    });
    const { messages } = await run(provider, {
      config: { heartbeatMs: 20, upstreamIdleMs: 80, maxDurationMs: 10_000 },
    });
    assert.equal(messages.at(-1).event, 'done');
    assert.equal(messages.some((m) => m.event === 'error'), false);
  });
}

test('max duration ends a stream that never finishes, even while tokens flow', { timeout: 8000 }, async () => {
  let providerSignal;
  const provider = scriptedProvider(async function* (req) {
    providerSignal = req.signal;
    while (!req.signal.aborted) {
      yield { type: 'token', text: 'x' };
      await sleep(10);
    }
  });
  const { messages } = await run(provider, {
    config: { heartbeatMs: 20, upstreamIdleMs: 5000, maxDurationMs: 120 },
  });
  const last = messages.at(-1);
  assert.equal(last.event, 'error');
  assert.deepEqual(JSON.parse(last.data), { code: 'timeout', message: 'Timed out' });
  assert.equal(messages.filter((m) => m.event === 'error').length, 1);
  await sleep(30);
  assert.equal(providerSignal.aborted, true);
});

test('client abort ends the stream quietly and stops the provider', async () => {
  let providerSignal;
  const provider = scriptedProvider(async function* (req) {
    providerSignal = req.signal;
    yield { type: 'token', text: 'a' };
    await new Promise((resolve) => req.signal.addEventListener('abort', resolve, { once: true }));
  });
  const ctrl = new AbortController();
  const res = createChatHandler({ provider, config: FAST })({ body: body(), signal: ctrl.signal });
  const seen = [];
  for await (const f of res.stream) {
    seen.push(f);
    if (f.startsWith('event: token')) ctrl.abort();
  }
  const text = seen.join('');
  assert.equal(text.includes('event: error'), false);
  assert.equal(text.includes('event: done'), false);
  await sleep(10);
  assert.equal(providerSignal.aborted, true);
});

test('a consumer that stops reading cancels the provider', async () => {
  let providerSignal;
  let cleaned = false;
  const provider = scriptedProvider(async function* (req) {
    providerSignal = req.signal;
    try {
      for (;;) {
        yield { type: 'token', text: 'x' };
        await sleep(5);
      }
    } finally {
      cleaned = true;
    }
  });
  const res = createChatHandler({ provider, config: FAST })({ body: body() });
  for await (const f of res.stream) {
    if (f.startsWith('event: token')) break;
  }
  await sleep(40);
  assert.equal(providerSignal.aborted, true);
  assert.equal(cleaned, true);
});

test('an already-aborted signal never calls the provider', async () => {
  const provider = scriptedProvider(async function* () {
    yield { type: 'done' };
  });
  const ctrl = new AbortController();
  ctrl.abort();
  const res = createChatHandler({ provider, config: FAST })({ body: body(), signal: ctrl.signal });
  assert.deepEqual(await collect(res.stream), []);
  assert.equal(provider.calls.length, 0);
});

test('a stream that is never read never calls the provider', async () => {
  const provider = scriptedProvider(async function* () {
    yield { type: 'done' };
  });
  createChatHandler({ provider })({ body: body() });
  await sleep(10);
  assert.equal(provider.calls.length, 0);
});

test('logs carry counts and outcomes, never content', async () => {
  const logs = [];
  const SECRET = 'SECRET-مرحبا-42';
  const provider = scriptedProvider(async function* () {
    yield { type: 'sources', sources: [{ title: SECRET, snippet: SECRET }] };
    yield { type: 'token', text: SECRET };
    yield { type: 'token', text: SECRET };
    yield { type: 'done' };
  });
  await run(provider, {
    b: body({ messages: [{ role: 'user', content: SECRET }] }),
    log: (e) => logs.push(e),
  });
  assert.equal(JSON.stringify(logs).includes('SECRET'), false);
  assert.equal(JSON.stringify(logs).includes('مرحبا'), false);
  const start = logs.find((e) => e.event === 'chat_start');
  assert.equal(start.messages, 1);
  assert.equal(start.chars, SECRET.length);
  const end = logs.find((e) => e.event === 'chat_end');
  assert.equal(end.outcome, 'done');
  assert.equal(end.tokenFrames, 2);
  assert.equal(logs.filter((e) => e.event === 'chat_end').length, 1);
});

test('rejections are logged by reason only', () => {
  const logs = [];
  createChatHandler({ provider: scriptedProvider(async function* () {}), log: (e) => logs.push(e) })({
    body: { conversationId: 'c', messages: [{ role: 'system', content: 'SECRET' }] },
  });
  assert.deepEqual(logs, [{ event: 'chat_rejected', reason: 'role_invalid' }]);
});

test('a throwing logger cannot break the stream', async () => {
  const { messages } = await run(happy, {
    log: () => {
      throw new Error('log sink down');
    },
  });
  assert.equal(messages.at(-1).event, 'done');
});

// Shared fixtures: what the gateway emits must equal what the client is tested against.
const providerFor = (f) => {
  const p = JSON.parse(f.sse.data);
  if (f.sse.event === 'token') return async function* () { yield { type: 'token', text: p.text }; yield { type: 'done' }; };
  if (f.sse.event === 'sources') return async function* () { yield { type: 'sources', sources: p.sources }; yield { type: 'done' }; };
  if (f.sse.event === 'done') return async function* () { yield { type: 'done', finishReason: p.finishReason }; };
  if (p.code === 'rate_limited') return async function* () { throw new ProviderError('rate_limited', { retryAfterMs: p.retryAfterMs }); };
  if (p.code === 'upstream_timeout') return async function* () { throw new ProviderError('upstream_timeout'); };
  if (p.code === 'server_error') return async function* () { throw new Error('x'); };
  return null; // unauthorized and timeout come from other paths
};

for (const f of fixtures.events.filter((e) => e.canonical)) {
  const script = providerFor(f);
  if (!script) continue;
  test(`handler output matches canonical fixture: ${f.name}`, async () => {
    const { messages } = await run(scriptedProvider(script));
    const got = messages.find((m) => m.event === f.sse.event);
    assert.ok(got, `no ${f.sse.event} event emitted`);
    const want = JSON.parse(f.sse.data);
    if (f.sse.event === 'error') {
      const payload = JSON.parse(got.data);
      assert.equal(payload.code, want.code);
      assert.equal(payload.retryAfterMs, want.retryAfterMs);
      assert.ok(payload.message.length > 0 && payload.message.length <= 200);
    } else {
      assert.deepEqual(JSON.parse(got.data), want);
    }
  });
}
