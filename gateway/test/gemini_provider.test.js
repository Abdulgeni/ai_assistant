import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

import { ProviderError } from '../src/errors.js';
import { createChatHandler } from '../src/handler.js';
import {
  createGeminiProvider,
  mapFinishReason,
  retryDelayMs,
  sseData,
  toGeminiContents,
} from '../src/providers/gemini.js';
import { collect, parseSse, sleep } from '../testkit/helpers.js';

const KEY = 'TEST-KEY-0123456789abcdef';
const frame = (obj) => `data: ${JSON.stringify(obj)}\r\n\r\n`;
const text = (t, extra = {}) => ({ candidates: [{ content: { role: 'model', parts: [{ text: t }] }, ...extra }] });
const stop = (t = '') => text(t, { finishReason: 'STOP' });

async function fake(onRequest) {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    const rec = { method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null };
    seen.push(rec);
    res.on('close', () => {
      rec.closed = true;
    });
    await onRequest(rec, req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    seen,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

const sseHead = (res) => res.writeHead(200, { 'content-type': 'text/event-stream' });
const USER = [{ role: 'user', content: 'hello' }];
const events = async (provider, req = { system: 'sys', messages: USER }) => {
  const out = [];
  for await (const e of provider.stream(req)) out.push(e);
  return out;
};
const make = (server, extra = {}) =>
  createGeminiProvider({ apiKey: KEY, model: 'gemini-3.8-flash', baseUrl: server.baseUrl, ...extra });
const failure = async (provider, req) => {
  try {
    await events(provider, req);
  } catch (err) {
    return err;
  }
  assert.fail('expected the stream to fail');
};

test('request shape: path, key in header only, roles, system instruction, config', async () => {
  const s = await fake((rec, req, res) => {
    sseHead(res);
    res.end(frame(stop('ok')));
  });
  try {
    await events(make(s, { maxOutputTokens: 777 }), {
      system: 'SYSTEM TEXT',
      messages: [
        { role: 'user', content: 'a' },
        { role: 'assistant', content: 'b' },
        { role: 'user', content: 'c' },
      ],
    });
    const r = s.seen[0];
    assert.equal(r.method, 'POST');
    assert.equal(r.url, '/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse');
    assert.equal(r.headers['x-goog-api-key'], KEY);
    assert.equal(r.url.includes(KEY), false);
    assert.match(r.headers['content-type'], /application\/json/);
    assert.deepEqual(r.body, {
      contents: [
        { role: 'user', parts: [{ text: 'a' }] },
        { role: 'model', parts: [{ text: 'b' }] },
        { role: 'user', parts: [{ text: 'c' }] },
      ],
      generationConfig: { maxOutputTokens: 777 },
      systemInstruction: { parts: [{ text: 'SYSTEM TEXT' }] },
    });
  } finally {
    await s.close();
  }
});

test('grounding adds the google_search tool, and only then', async () => {
  const s = await fake((rec, req, res) => {
    sseHead(res);
    res.end(frame(stop('ok')));
  });
  try {
    await events(make(s));
    await events(make(s, { grounding: true }));
    assert.equal('tools' in s.seen[0].body, false);
    assert.deepEqual(s.seen[1].body.tools, [{ google_search: {} }]);
  } finally {
    await s.close();
  }
});

test('toGeminiContents: merges same-role runs and drops a leading model turn', () => {
  assert.deepEqual(
    toGeminiContents([
      { role: 'assistant', content: 'orphan' },
      { role: 'user', content: 'a' },
      { role: 'user', content: 'b' },
      { role: 'assistant', content: 'c' },
    ]),
    [
      { role: 'user', parts: [{ text: 'a' }, { text: 'b' }] },
      { role: 'model', parts: [{ text: 'c' }] },
    ],
  );
  assert.deepEqual(toGeminiContents([{ role: 'assistant', content: 'x' }]), []);
});

test('a conversation with no user turn fails before any network call', async () => {
  const s = await fake(() => {});
  try {
    const err = await failure(make(s), { messages: [{ role: 'assistant', content: 'x' }] });
    assert.equal(err.code, 'invalid_conversation');
    assert.equal(s.seen.length, 0);
  } finally {
    await s.close();
  }
});

test('streams tokens in order, then done with the mapped finish reason', async () => {
  const s = await fake((rec, req, res) => {
    sseHead(res);
    res.write(frame(text('مرحبا ')));
    res.write(frame(text('بك')));
    res.end(frame(stop('!')));
  });
  try {
    assert.deepEqual(await events(make(s)), [
      { type: 'token', text: 'مرحبا ' },
      { type: 'token', text: 'بك' },
      { type: 'token', text: '!' },
      { type: 'done', finishReason: 'stop' },
    ]);
  } finally {
    await s.close();
  }
});

test('survives arbitrary network chunking, mid-character and mid-line', async () => {
  const all = frame(text('مرحبا ')) + frame(text('😀 🙂')) + frame(stop('end'));
  const bytes = Buffer.from(all, 'utf8');
  for (const size of [1, 2, 3, 7, 50]) {
    const s = await fake(async (rec, req, res) => {
      sseHead(res);
      for (let i = 0; i < bytes.length; i += size) {
        res.write(bytes.subarray(i, i + size));
        if (size <= 3) await sleep(0);
      }
      res.end();
    });
    try {
      const out = await events(make(s));
      assert.equal(out.filter((e) => e.type === 'token').map((e) => e.text).join(''), 'مرحبا 😀 🙂end', `size ${size}`);
      assert.deepEqual(out.at(-1), { type: 'done', finishReason: 'stop' });
    } finally {
      await s.close();
    }
  }
});

test('sseData: every split point, CR/LF/CRLF, comments, multi-line data, unterminated tail', async () => {
  const wire = ': keepalive\r\ndata: {"a":1}\r\n\r\ndata: x\ndata: y\n\ndata: {"m":"مرحبا"}\r\r\ndata: tail';
  const want = ['{"a":1}', 'x\ny', '{"m":"مرحبا"}', 'tail'];
  const bytes = Buffer.from(wire, 'utf8');
  const run = async (parts) => {
    const out = [];
    for await (const d of sseData((async function* () { yield* parts; })())) out.push(d);
    return out;
  };
  assert.deepEqual(await run([bytes]), want);
  for (let i = 1; i < bytes.length; i += 1) {
    assert.deepEqual(await run([bytes.subarray(0, i), bytes.subarray(i)]), want, `split at ${i}`);
  }
  let seed = 42;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let n = 0; n < 100; n += 1) {
    const parts = [];
    for (let i = 0; i < bytes.length; ) {
      const len = 1 + Math.floor(rnd() * 6);
      parts.push(bytes.subarray(i, i + len));
      i += len;
    }
    assert.deepEqual(await run(parts), want);
  }
});

test('sseData: an oversized event is refused', async () => {
  const huge = `data: ${'x'.repeat(1_100_000)}\n\n`;
  await assert.rejects(
    async () => {
      for await (const _ of sseData((async function* () { yield Buffer.from(huge); })())) {
        // drain
      }
    },
    (err) => err.code === 'upstream_oversized',
  );
});

test('finish reasons map as documented', () => {
  assert.equal(mapFinishReason('STOP'), 'stop');
  assert.equal(mapFinishReason('MAX_TOKENS'), 'length');
  for (const r of ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'IMAGE_SAFETY']) {
    assert.equal(mapFinishReason(r), 'content_filter', r);
  }
  for (const r of ['OTHER', 'MALFORMED_FUNCTION_CALL', 'SOMETHING_NEW', undefined]) {
    assert.equal(mapFinishReason(r), undefined, String(r));
  }
});

test('MAX_TOKENS and SAFETY surface as length and content_filter', async () => {
  for (const [reason, expected] of [['MAX_TOKENS', 'length'], ['SAFETY', 'content_filter']]) {
    const s = await fake((rec, req, res) => {
      sseHead(res);
      res.end(frame(text('partial', { finishReason: reason })));
    });
    try {
      assert.deepEqual((await events(make(s))).at(-1), { type: 'done', finishReason: expected });
    } finally {
      await s.close();
    }
  }
});

test('a refused prompt (blockReason, no candidates) ends as content_filter', async () => {
  const s = await fake((rec, req, res) => {
    sseHead(res);
    res.end(frame({ promptFeedback: { blockReason: 'SAFETY' } }));
  });
  try {
    assert.deepEqual(await events(make(s)), [{ type: 'done', finishReason: 'content_filter' }]);
  } finally {
    await s.close();
  }
});

test('thought parts are never shown as answer text; empty text is skipped', async () => {
  const s = await fake((rec, req, res) => {
    sseHead(res);
    res.write(frame({ candidates: [{ content: { parts: [{ thought: true, text: 'secret reasoning' }, { text: '' }, { text: 'answer' }] } }] }));
    res.end(frame({ candidates: [{ finishReason: 'STOP' }] }));
  });
  try {
    assert.deepEqual(await events(make(s)), [
      { type: 'token', text: 'answer' },
      { type: 'done', finishReason: 'stop' },
    ]);
  } finally {
    await s.close();
  }
});

test('a stream that ends without a finishReason is an error, not a clean finish', async () => {
  const s = await fake((rec, req, res) => {
    sseHead(res);
    res.end(frame(text('cut off')));
  });
  try {
    const err = await failure(make(s));
    assert.equal(err.code, 'upstream_incomplete');
  } finally {
    await s.close();
  }
});

test('grounding chunks become one sources event before done, deduplicated', async () => {
  const meta = (uris) => ({
    groundingMetadata: {
      groundingChunks: uris.map(([uri, title]) => ({ web: { uri, title } })),
    },
  });
  const s = await fake((rec, req, res) => {
    sseHead(res);
    res.write(frame(text('a', meta([['https://x.example/1', 'x.example'], ['https://y.example/2', '']]))));
    res.end(frame(text('b', { ...meta([['https://x.example/1', 'x.example'], ['https://z.example/3', 'z.example']]), finishReason: 'STOP' })));
  });
  try {
    const out = await events(make(s, { grounding: true }));
    assert.deepEqual(out.map((e) => e.type), ['token', 'token', 'sources', 'done']);
    assert.deepEqual(out[2].sources, [
      { id: 'web-1', title: 'x.example', uri: 'https://x.example/1' },
      { id: 'web-2', title: 'https://y.example/2', uri: 'https://y.example/2' },
      { id: 'web-3', title: 'z.example', uri: 'https://z.example/3' },
    ]);
  } finally {
    await s.close();
  }
});

test('HTTP errors map to fixed codes and never carry the upstream body', async () => {
  const cases = [
    [429, { 'retry-after': '7' }, '{}', 'rate_limited', 7000],
    [429, {}, JSON.stringify({ error: { details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '37s' }] } }), 'rate_limited', 37000],
    [429, {}, 'not json', 'rate_limited', undefined],
    [504, {}, '{}', 'upstream_timeout', undefined],
    [408, {}, '{}', 'upstream_timeout', undefined],
    [400, {}, '{"error":{"message":"SECRET-UPSTREAM-DETAIL"}}', 'upstream_http_400', undefined],
    [403, {}, 'SECRET-UPSTREAM-DETAIL', 'upstream_http_403', undefined],
    [500, {}, '', 'upstream_http_500', undefined],
    [503, {}, '{}', 'upstream_http_503', undefined],
  ];
  for (const [status, headers, body, code, retryAfterMs] of cases) {
    const s = await fake((rec, req, res) => {
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(body);
    });
    try {
      const err = await failure(make(s));
      assert.ok(err instanceof ProviderError);
      assert.equal(err.code, code, `${status}`);
      assert.equal(err.retryAfterMs, retryAfterMs, `${status}`);
      assert.equal(err.message, code);
      assert.equal(String(err.stack).includes('SECRET'), false);
      assert.equal(String(err.stack).includes(KEY), false);
    } finally {
      await s.close();
    }
  }
});

test('retryDelayMs: header seconds, RetryInfo, clamping, junk', () => {
  assert.equal(retryDelayMs('3', undefined), 3000);
  assert.equal(retryDelayMs(' 0 ', undefined), 0);
  assert.equal(retryDelayMs('99999', undefined), 300_000);
  assert.equal(retryDelayMs('soon', undefined), undefined);
  assert.equal(retryDelayMs(null, undefined), undefined);
  const info = (d) => ({ error: { details: [{ '@type': 'x/google.rpc.RetryInfo', retryDelay: d }] } });
  assert.equal(retryDelayMs(null, info('0.5s')), 500);
  assert.equal(retryDelayMs(null, info('2s')), 2000);
  assert.equal(retryDelayMs(null, info('1h')), undefined);
  assert.equal(retryDelayMs('4', info('9s')), 4000); // header wins
});

test('an error object inside the stream is mapped like an HTTP error', async () => {
  const s = await fake((rec, req, res) => {
    sseHead(res);
    res.end(frame({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'SECRET-DETAIL' } }));
  });
  try {
    const err = await failure(make(s));
    assert.equal(err.code, 'rate_limited');
    assert.equal(err.message, 'rate_limited');
  } finally {
    await s.close();
  }
});

test('other in-stream errors are generic; malformed JSON and wrong content type are refused', async () => {
  const run = async (handler) => {
    const s = await fake(handler);
    try {
      return await failure(make(s));
    } finally {
      await s.close();
    }
  };
  assert.equal(
    (await run((rec, req, res) => { sseHead(res); res.end(frame({ error: { code: 500, message: 'x' } })); })).code,
    'upstream_error',
  );
  assert.equal(
    (await run((rec, req, res) => { sseHead(res); res.end('data: {not json\n\n'); })).code,
    'upstream_malformed',
  );
  assert.equal(
    (await run((rec, req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('[]'); })).code,
    'upstream_bad_content_type',
  );
});

test('an unreachable upstream is a fixed code that does not leak the address', async () => {
  const s = await fake(() => {});
  const url = s.baseUrl;
  await s.close();
  const err = await failure(createGeminiProvider({ apiKey: KEY, model: 'm1', baseUrl: url }));
  assert.equal(err.code, 'upstream_unreachable');
  assert.equal(err.message, 'upstream_unreachable');
});

test('aborting stops the request and the upstream connection closes', async () => {
  const s = await fake(async (rec, req, res) => {
    sseHead(res);
    for (let i = 0; i < 200 && !rec.closed; i += 1) {
      res.write(frame(text('x')));
      await sleep(20);
    }
    res.end();
  });
  try {
    const ctrl = new AbortController();
    const got = [];
    await assert.rejects(async () => {
      for await (const e of make(s).stream({ system: 's', messages: USER, signal: ctrl.signal })) {
        got.push(e);
        if (got.length === 2) ctrl.abort();
      }
    });
    const deadline = Date.now() + 1500;
    while (!s.seen[0].closed && Date.now() < deadline) await sleep(10);
    assert.equal(s.seen[0].closed, true, 'upstream connection stayed open');
    assert.ok(got.length < 20);
  } finally {
    await s.close();
  }
});

test('end to end through the chat handler: contract frames, key nowhere in the output', async () => {
  const logs = [];
  const s = await fake((rec, req, res) => {
    sseHead(res);
    res.write(frame(text('مرحبا ')));
    res.end(frame(stop('بك')));
  });
  try {
    const handler = createChatHandler({ provider: make(s), log: (e) => logs.push(e) });
    const res = handler({
      body: { conversationId: 'c', locale: 'ar', messages: [{ role: 'user', content: 'SECRET-USER-TEXT' }] },
    });
    const out = (await collect(res.stream)).join('');
    const { messages } = parseSse(out);
    assert.deepEqual(messages.map((m) => m.event), ['token', 'token', 'done']);
    assert.equal(messages.filter((m) => m.event === 'token').map((m) => JSON.parse(m.data).text).join(''), 'مرحبا بك');
    assert.deepEqual(JSON.parse(messages.at(-1).data), { finishReason: 'stop' });
    assert.equal(out.includes(KEY), false);
    assert.equal(JSON.stringify(logs).includes(KEY), false);
    assert.equal(JSON.stringify(logs).includes('SECRET-USER-TEXT'), false);
    assert.ok(s.seen[0].body.systemInstruction.parts[0].text.includes('User interface language: ar.'));
  } finally {
    await s.close();
  }
});

test('an upstream failure through the handler is a generic wire error', async () => {
  const s = await fake((rec, req, res) => {
    res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '5' });
    res.end('{"error":{"message":"SECRET-DETAIL"}}');
  });
  try {
    const handler = createChatHandler({ provider: make(s) });
    const res = handler({ body: { conversationId: 'c', messages: USER } });
    const out = (await collect(res.stream)).join('');
    const { messages } = parseSse(out);
    assert.deepEqual(messages.map((m) => m.event), ['error']);
    assert.deepEqual(JSON.parse(messages[0].data), { code: 'rate_limited', message: 'Rate limited', retryAfterMs: 5000 });
    assert.equal(out.includes('SECRET'), false);
  } finally {
    await s.close();
  }
});

test('constructor requires a key and a model', () => {
  assert.throws(() => createGeminiProvider({ model: 'm' }), TypeError);
  assert.throws(() => createGeminiProvider({ apiKey: 'k' }), TypeError);
  assert.throws(() => createGeminiProvider({ apiKey: '', model: 'm' }), TypeError);
});
