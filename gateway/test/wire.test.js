import assert from 'node:assert/strict';
import test from 'node:test';

import { FINISH_REASONS, HEARTBEAT_FRAME, WIRE_ERROR_CODES, WIRE_EVENTS, frame } from '../src/wire.js';
import { fixtures, parseSse } from '../testkit/helpers.js';

test('frame has the exact SSE layout', () => {
  assert.equal(frame('token', { text: 'a' }), 'event: token\ndata: {"text":"a"}\n\n');
});

test('heartbeat is a comment line, not an event', () => {
  assert.equal(HEARTBEAT_FRAME, ': keep-alive\n\n');
  const { messages, comments } = parseSse(HEARTBEAT_FRAME);
  assert.deepEqual(messages, []);
  assert.deepEqual(comments, ['keep-alive']);
});

test('constants match the contract names', () => {
  assert.deepEqual({ ...WIRE_EVENTS }, { token: 'token', sources: 'sources', error: 'error', done: 'done' });
  assert.deepEqual([...FINISH_REASONS], ['stop', 'length', 'content_filter']);
  assert.deepEqual(Object.values(WIRE_ERROR_CODES).sort(), [
    'rate_limited',
    'server_error',
    'timeout',
    'unauthorized',
    'upstream_timeout',
  ]);
});

test('data is always a single line, whatever the text contains', () => {
  for (const text of ['a\nb', 'c\r\nd', 'e\rf', 'g h', 'ملاحظة\nسطر ثان']) {
    const out = frame('token', { text });
    assert.equal(out.split('\n').length, 4, JSON.stringify(text)); // event, data, '', ''
    assert.equal(out.includes('\r'), false);
    const { messages } = parseSse(out);
    assert.equal(messages.length, 1);
    assert.equal(JSON.parse(messages[0].data).text, text);
  }
});

test('unknown events and non-object payloads are programmer errors', () => {
  assert.throws(() => frame('ping', {}), TypeError);
  assert.throws(() => frame('message', {}), TypeError);
  for (const p of [null, undefined, 'x', 5, [], true]) {
    assert.throws(() => frame('token', p), TypeError);
  }
});

for (const f of fixtures.events.filter((e) => e.canonical)) {
  test(`canonical fixture frames round-trip: ${f.name}`, () => {
    const payload = JSON.parse(f.sse.data);
    const { messages } = parseSse(frame(f.sse.event, payload));
    assert.equal(messages.length, 1);
    assert.equal(messages[0].event, f.sse.event);
    assert.deepEqual(JSON.parse(messages[0].data), payload);
  });
}
