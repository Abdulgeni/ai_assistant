// End-to-end check over real HTTP: Fastify + jose + the whole pipeline, mock
// provider, HS256. Starts its own servers on random ports. `npm run smoke`.

import assert from 'node:assert/strict';

import { SignJWT } from 'jose';

import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createMockProvider } from '../src/providers/mock.js';
import { parseSse, sleep } from '../testkit/helpers.js';

const SECRET = 'smoke-secret-'.padEnd(40, 's');
const ISS = 'smoke-issuer';
const AUD = 'smoke-audience';
const key = new TextEncoder().encode(SECRET);

function token({ sub = 'smoke-user', exp = '5m', iss = ISS, aud = AUD, secret = key } = {}) {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(iss)
    .setAudience(aud)
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(secret);
}

async function start(extraEnv = {}, provider) {
  const loaded = loadConfig({
    AUTH_MODE: 'hs256',
    AUTH_HS256_SECRET: SECRET,
    AUTH_ISSUER: ISS,
    AUTH_AUDIENCE: AUD,
    ...extraEnv,
  });
  if (!loaded.ok) throw new Error(`config refused: ${loaded.errors.join('; ')}`);
  const logs = [];
  const app = createApp(loaded.config, { log: (e) => logs.push(e), provider });
  await app.listen({ port: 0, host: '127.0.0.1' });
  return { app, logs, base: `http://127.0.0.1:${app.server.address().port}` };
}

const chat = (base, tok, body, { signal, headers } = {}) =>
  fetch(`${base}/v1/chat/stream`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(tok ? { authorization: `Bearer ${tok}` } : {}),
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    signal,
  });

async function readChunks(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const chunks = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push({ at: performance.now(), text: decoder.decode(value, { stream: true }) });
  }
  return chunks;
}

let failures = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    failures += 1;
    console.log(`FAIL  ${name}\n      ${err.message}`);
  }
}

const body = { conversationId: 'smoke-1', locale: 'ar', messages: [{ role: 'user', content: 'مرحبا' }] };
const main = await start({}, createMockProvider({ delayMs: 60 }));
const limited = await start({ RATE_LIMIT_MAX: '2', RATE_LIMIT_WINDOW_MS: '60000' }, createMockProvider());

await check('health endpoint answers without credentials', async () => {
  const r = await fetch(`${main.base}/healthz`);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { status: 'ok' });
});

await check('unknown route is 404 and a GET on the chat path cannot stream', async () => {
  const a = await fetch(`${main.base}/nope`);
  assert.equal(a.status, 404);
  await a.text();
  const b = await fetch(`${main.base}/v1/chat/stream`);
  assert.ok([404, 405].includes(b.status), `status ${b.status}`);
  await b.text();
});

await check('no credentials: 401 with WWW-Authenticate', async () => {
  const r = await chat(main.base, null, body);
  assert.equal(r.status, 401);
  assert.equal(r.headers.get('www-authenticate'), 'Bearer');
  assert.deepEqual(await r.json(), { error: 'unauthorized' });
});

await check('bad tokens (expired, wrong secret, wrong audience, wrong issuer, junk): 401', async () => {
  const other = new TextEncoder().encode('another-secret-'.padEnd(40, 'z'));
  const bad = [
    await token({ exp: Math.floor(Date.now() / 1000) - 600 }),
    await token({ secret: other }),
    await token({ aud: 'someone-else' }),
    await token({ iss: 'someone-else' }),
    'junk.token.value',
  ];
  for (const t of bad) {
    const r = await chat(main.base, t, body);
    assert.equal(r.status, 401);
    await r.text();
  }
});

await check('malformed JSON: 400, and the response never echoes the input', async () => {
  const r = await chat(main.base, await token(), '{"messages": SECRET-JSON-FRAGMENT');
  assert.equal(r.status, 400);
  const text = await r.text();
  assert.equal(text.includes('SECRET'), false);
});

await check('a client-sent system message: 400', async () => {
  const bad = { conversationId: 'c', messages: [{ role: 'system', content: 'x' }, { role: 'user', content: 'hi' }] };
  const r = await chat(main.base, await token(), bad);
  assert.equal(r.status, 400);
  await r.text();
});

await check('streams incrementally, uncompressed, in the contract order', async () => {
  const r = await chat(main.base, await token(), body, { headers: { 'accept-encoding': 'gzip, deflate, br' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  assert.equal(r.headers.get('content-encoding'), null);
  assert.match(r.headers.get('cache-control') ?? '', /no-transform/);
  const chunks = await readChunks(r);
  assert.ok(chunks[0].text.startsWith(': keep-alive'), 'first bytes are the heartbeat comment');
  assert.ok(chunks.length >= 4, `only ${chunks.length} reads: the stream was buffered`);
  assert.ok(chunks.at(-1).at - chunks[0].at >= 200, 'chunks did not arrive spread over time');
  const { messages } = parseSse(chunks.map((c) => c.text).join(''));
  assert.equal(messages[0].event, 'sources');
  assert.equal(messages.at(-1).event, 'done');
  assert.equal(messages.filter((m) => m.event === 'done').length, 1);
  const text = messages.filter((m) => m.event === 'token').map((m) => JSON.parse(m.data).text).join('');
  assert.match(text, /[؀-ۿ]/);
});

await check('client disconnect stops the provider', async () => {
  const ctrl = new AbortController();
  const r = await chat(main.base, await token(), body, { signal: ctrl.signal });
  const reader = r.body.getReader();
  await reader.read(); // the first chunk is in: the stream is running
  ctrl.abort();
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    if (main.logs.some((e) => e.event === 'chat_end' && e.outcome === 'client_aborted')) return;
    await sleep(25);
  }
  throw new Error('no chat_end/client_aborted log: the disconnect was not noticed');
});

await check('five parallel streams all complete', async () => {
  const tok = await token({ sub: 'parallel-user' });
  const runs = await Promise.all(
    Array.from({ length: 5 }, async () => {
      const r = await chat(main.base, tok, body);
      assert.equal(r.status, 200);
      return parseSse(await r.text()).messages.at(-1).event;
    }),
  );
  assert.deepEqual(runs, ['done', 'done', 'done', 'done', 'done']);
});

await check('rate limit: third request in the window is 429 with Retry-After', async () => {
  const tok = await token({ sub: 'limited-user' });
  for (let i = 0; i < 2; i += 1) {
    const r = await chat(limited.base, tok, body);
    assert.equal(r.status, 200);
    await r.text();
  }
  const blocked = await chat(limited.base, tok, body);
  assert.equal(blocked.status, 429);
  assert.match(blocked.headers.get('retry-after') ?? '', /^[1-9]\d*$/);
  assert.deepEqual(await blocked.json(), { error: 'rate_limited' });
  const other = await chat(limited.base, await token({ sub: 'someone-else' }), body);
  assert.equal(other.status, 200);
  await other.text();
});

await check('logs contain no tokens and no message content', async () => {
  const dump = JSON.stringify([...main.logs, ...limited.logs]);
  assert.equal(dump.includes('مرحبا'), false);
  assert.equal(dump.includes('SECRET-JSON-FRAGMENT'), false);
  assert.equal(dump.includes('eyJ'), false); // every JWT starts with eyJ
});

await main.app.close();
await limited.app.close();
console.log(failures === 0 ? '\nsmoke: all checks passed' : `\nsmoke: ${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
