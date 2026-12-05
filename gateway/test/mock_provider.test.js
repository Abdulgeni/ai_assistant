import assert from 'node:assert/strict';
import test from 'node:test';

import { createChatHandler } from '../src/handler.js';
import { createMockProvider } from '../src/providers/mock.js';
import { collect, parseSse } from '../testkit/helpers.js';

const types = async (iterable) => {
  const out = [];
  for await (const e of iterable) out.push(e);
  return out;
};

test('mock: sources, then tokens, then one done', async () => {
  const events = await types(createMockProvider().stream({ locale: 'en' }));
  assert.equal(events[0].type, 'sources');
  assert.equal(events.at(-1).type, 'done');
  assert.ok(events.slice(1, -1).every((e) => e.type === 'token' && e.text.length > 0));
});

test('mock: replies in Arabic for ar locales, English otherwise', async () => {
  const text = async (locale) =>
    (await types(createMockProvider().stream({ locale })))
      .filter((e) => e.type === 'token')
      .map((e) => e.text)
      .join('');
  assert.match(await text('ar'), /[؀-ۿ]/);
  assert.match(await text('ar-SA'), /[؀-ۿ]/);
  assert.match(await text('en'), /^[\x20-\x7E]+$/);
  assert.match(await text(undefined), /^[\x20-\x7E]+$/);
});

test('mock: an abort during a delay stops it', async () => {
  const ctrl = new AbortController();
  const it = createMockProvider({ delayMs: 200 }).stream({ locale: 'en', signal: ctrl.signal });
  await it.next(); // sources: no delay
  setTimeout(() => ctrl.abort(), 10);
  await assert.rejects(async () => {
    for await (const _ of it) {
      // drain
    }
  });
});

test('mock: an already-aborted signal produces no tokens', async () => {
  const ctrl = new AbortController();
  ctrl.abort();
  const events = await types(createMockProvider().stream({ locale: 'en', signal: ctrl.signal }));
  assert.deepEqual(events.map((e) => e.type), ['sources']);
});

test('mock through the handler: a complete, valid stream', async () => {
  const handler = createChatHandler({ provider: createMockProvider() });
  const res = handler({
    body: { conversationId: 'c', locale: 'ar', messages: [{ role: 'user', content: 'hi' }] },
  });
  const { messages } = parseSse((await collect(res.stream)).join(''));
  assert.equal(messages[0].event, 'sources');
  assert.equal(messages.at(-1).event, 'done');
  assert.equal(messages.filter((m) => m.event === 'done').length, 1);
  assert.ok(messages.filter((m) => m.event === 'token').length >= 3);
});
