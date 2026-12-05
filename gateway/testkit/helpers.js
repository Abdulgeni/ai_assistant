import { readFileSync } from 'node:fs';

export const fixtures = JSON.parse(
  readFileSync(new URL('../contract/wire_v1_fixtures.json', import.meta.url), 'utf8'),
);

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Minimal SSE reader for tests (event, data, comments). */
export function parseSse(text) {
  const messages = [];
  const comments = [];
  for (const block of text.split('\n\n')) {
    if (block === '') continue;
    let event = 'message';
    const data = [];
    let any = false;
    for (const line of block.split('\n')) {
      if (line.startsWith(':')) {
        comments.push(line.slice(1).trim());
        continue;
      }
      const i = line.indexOf(':');
      const field = i === -1 ? line : line.slice(0, i);
      let value = i === -1 ? '' : line.slice(i + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'event') {
        event = value;
        any = true;
      } else if (field === 'data') {
        data.push(value);
        any = true;
      }
    }
    if (any) messages.push({ event, data: data.join('\n') });
  }
  return { messages, comments };
}

export async function collect(stream) {
  const frames = [];
  for await (const f of stream) frames.push(f);
  return frames;
}

/** A provider whose stream comes from `script(request)`; records every call. */
export function scriptedProvider(script) {
  const calls = [];
  return {
    calls,
    stream(request) {
      calls.push(request);
      return script(request);
    },
  };
}
