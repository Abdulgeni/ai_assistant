import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

import { createChatHandler } from '../src/handler.js';
import { abortOnClose, writeSse } from '../src/http_stream.js';
import { sleep } from '../testkit/helpers.js';

const HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
};

async function serve(onRequest) {
  const server = http.createServer((req, res) => {
    Promise.resolve(onRequest(req, res)).catch(() => res.destroy());
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

async function waitFor(predicate, ms = 1500) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await sleep(10);
  }
  return predicate();
}

test('chunks reach the client as they are produced, uncompressed', async () => {
  const s = await serve((req, res) =>
    writeSse(res, {
      headers: HEADERS,
      stream: (async function* () {
        for (const t of ['a', 'b', 'c', 'd']) {
          yield t;
          await sleep(60);
        }
      })(),
    }),
  );
  try {
    const res = await fetch(s.base, { headers: { 'accept-encoding': 'gzip, deflate, br' } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    assert.equal(res.headers.get('content-encoding'), null);
    const reader = res.body.getReader();
    const reads = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      reads.push({ at: performance.now(), text: new TextDecoder().decode(value) });
    }
    assert.equal(reads.map((r) => r.text).join(''), 'abcd');
    assert.ok(reads.length >= 3, `only ${reads.length} reads: output was buffered`);
    assert.ok(reads.at(-1).at - reads[0].at >= 120);
  } finally {
    await s.close();
  }
});

test('a disconnecting client aborts the signal and closes the stream', async () => {
  let signal;
  let cleaned = false;
  const s = await serve((req, res) => {
    signal = abortOnClose(res);
    return writeSse(res, {
      headers: HEADERS,
      stream: (async function* () {
        try {
          for (;;) {
            yield 'x';
            await sleep(20);
          }
        } finally {
          cleaned = true;
        }
      })(),
    });
  });
  try {
    const ctrl = new AbortController();
    const res = await fetch(s.base, { signal: ctrl.signal });
    await res.body.getReader().read();
    ctrl.abort();
    assert.equal(await waitFor(() => signal.aborted), true, 'signal never aborted');
    assert.equal(await waitFor(() => cleaned), true, 'stream was never closed');
  } finally {
    await s.close();
  }
});

test('the signal stays quiet when the response completes normally', async () => {
  let signal;
  const s = await serve((req, res) => {
    signal = abortOnClose(res);
    return writeSse(res, { headers: HEADERS, stream: (async function* () { yield 'ok'; })() });
  });
  try {
    const res = await fetch(s.base);
    assert.equal(await res.text(), 'ok');
    await sleep(60);
    assert.equal(signal.aborted, false);
  } finally {
    await s.close();
  }
});

test('backpressure: a slow reader stalls the producer instead of filling memory', async () => {
  let yielded = 0;
  const CHUNK = 'x'.repeat(1024 * 1024);
  const s = await serve((req, res) =>
    writeSse(res, {
      headers: HEADERS,
      stream: (async function* () {
        for (let i = 0; i < 100; i += 1) {
          yielded += 1;
          yield CHUNK;
        }
      })(),
    }),
  );
  try {
    const res = await fetch(s.base);
    const reader = res.body.getReader();
    await reader.read(); // take one chunk, then stop reading
    await sleep(500);
    assert.ok(yielded < 80, `producer ran ahead: ${yielded} of 100 chunks queued for a stalled reader`);
    await reader.cancel();
  } finally {
    await s.close();
  }
});

test('a stream that throws destroys the response and the server keeps serving', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/boom') {
      return writeSse(res, {
        headers: HEADERS,
        stream: (async function* () {
          yield 'partial';
          throw new Error('internal');
        })(),
      });
    }
    return writeSse(res, { headers: HEADERS, stream: (async function* () { yield 'fine'; })() });
  });
  try {
    await assert.rejects(async () => {
      const r = await fetch(`${s.base}/boom`);
      await r.text();
    });
    const ok = await fetch(`${s.base}/ok`);
    assert.equal(await ok.text(), 'fine');
  } finally {
    await s.close();
  }
});

test('end to end over HTTP: a client abort reaches the provider', async () => {
  let providerSignal;
  const provider = {
    async *stream(req) {
      providerSignal = req.signal;
      yield { type: 'token', text: 'a' };
      await new Promise((resolve) => req.signal.addEventListener('abort', resolve, { once: true }));
    },
  };
  const handler = createChatHandler({ provider, config: { heartbeatMs: 50 } });
  const s = await serve((req, res) => {
    const signal = abortOnClose(res);
    const result = handler({
      body: { conversationId: 'c', messages: [{ role: 'user', content: 'hi' }] },
      signal,
    });
    return writeSse(res, result);
  });
  try {
    const ctrl = new AbortController();
    const res = await fetch(s.base, { signal: ctrl.signal });
    const reader = res.body.getReader();
    await reader.read(); // heartbeat
    ctrl.abort();
    assert.equal(await waitFor(() => providerSignal?.aborted === true), true, 'provider kept running');
  } finally {
    await s.close();
  }
});
