// Gemini Developer API provider: POST models/{model}:streamGenerateContent?alt=sse
// The key travels in the x-goog-api-key header, never in the URL, and is never
// logged. Errors carry fixed codes only: upstream bodies are never forwarded.

import { ProviderError } from '../errors.js';

export const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com';
const MAX_EVENT_CHARS = 1_000_000;
const MAX_ERROR_BODY_BYTES = 8192;
const MAX_RETRY_AFTER_MS = 300_000;
const noop = () => {};

// finishReason values that mean "the model or Google stopped this on policy grounds".
const FILTERED = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'IMAGE_SAFETY',
  'IMAGE_PROHIBITED_CONTENT',
  'IMAGE_RECITATION',
]);

/** Our messages to Gemini contents: roles user/model, same-role runs merged, starts with user. */
export function toGeminiContents(messages) {
  const out = [];
  for (const m of messages) {
    const role = m.role === 'assistant' ? 'model' : 'user';
    if (out.length === 0 && role === 'model') continue; // a history may not open with a model turn
    const last = out.at(-1);
    if (last && last.role === role) last.parts.push({ text: m.content });
    else out.push({ role, parts: [{ text: m.content }] });
  }
  return out;
}

/** Gemini finishReason to the wire finishReason; undefined means "leave it out". */
export function mapFinishReason(reason) {
  if (reason === 'STOP') return 'stop';
  if (reason === 'MAX_TOKENS') return 'length';
  if (FILTERED.has(reason)) return 'content_filter';
  return undefined;
}

const clampMs = (ms) => (Number.isFinite(ms) && ms >= 0 ? Math.min(Math.round(ms), MAX_RETRY_AFTER_MS) : undefined);

/** Retry-After seconds header, else a google.rpc.RetryInfo "37s" in the error body. */
export function retryDelayMs(retryAfterHeader, errorBody) {
  if (typeof retryAfterHeader === 'string' && /^\d+$/.test(retryAfterHeader.trim())) {
    return clampMs(Number(retryAfterHeader.trim()) * 1000);
  }
  const details = errorBody?.error?.details;
  if (Array.isArray(details)) {
    for (const d of details) {
      if (typeof d?.['@type'] === 'string' && d['@type'].endsWith('RetryInfo') && typeof d.retryDelay === 'string') {
        const m = /^(\d+(?:\.\d+)?)s$/.exec(d.retryDelay);
        if (m) return clampMs(parseFloat(m[1]) * 1000);
      }
    }
  }
  return undefined;
}

function errorFromStatus(status, retryAfterMs) {
  if (status === 429) return new ProviderError('rate_limited', { retryAfterMs });
  if (status === 408 || status === 504) return new ProviderError('upstream_timeout');
  return new ProviderError(`upstream_http_${status}`);
}

function errorFromBody(error) {
  if (error?.code === 429 || error?.status === 'RESOURCE_EXHAUSTED') {
    return new ProviderError('rate_limited', { retryAfterMs: retryDelayMs(undefined, { error }) });
  }
  if (error?.code === 504 || error?.status === 'DEADLINE_EXCEEDED') return new ProviderError('upstream_timeout');
  return new ProviderError('upstream_error');
}

/**
 * Server-Sent Events reader over any async iterable of Uint8Array. Yields each
 * event's data (data lines joined with \n). Handles LF, CRLF and CR, UTF-8 split
 * anywhere, CRLF split across chunks, and a final event with no blank line.
 */
export async function* sseData(body) {
  const decoder = new TextDecoder();
  let buf = '';
  let data = [];
  let size = 0;

  function* line(text) {
    if (text === '') {
      if (data.length > 0) {
        const joined = data.join('\n');
        data = [];
        size = 0;
        yield joined;
      }
      return;
    }
    if (text.startsWith(':')) return;
    const i = text.indexOf(':');
    const field = i === -1 ? text : text.slice(0, i);
    if (field !== 'data') return;
    let value = i === -1 ? '' : text.slice(i + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    size += value.length;
    if (size > MAX_EVENT_CHARS) throw new ProviderError('upstream_oversized');
    data.push(value);
  }

  for await (const chunk of body) {
    buf += decoder.decode(chunk, { stream: true });
    let start = 0;
    const re = /\r\n|\n|\r/g;
    for (let m = re.exec(buf); m; m = re.exec(buf)) {
      if (m[0] === '\r' && re.lastIndex === buf.length) break; // may be half of a CRLF
      yield* line(buf.slice(start, m.index));
      start = re.lastIndex;
    }
    buf = buf.slice(start);
    if (buf.length > MAX_EVENT_CHARS) throw new ProviderError('upstream_oversized');
  }
  buf += decoder.decode();
  for (const rest of buf.split(/\r\n|\n|\r/)) yield* line(rest);
  yield* line('');
}

async function readLimited(res, maxBytes) {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      text += decoder.decode(value, { stream: true });
      if (bytes >= maxBytes) break;
    }
  } finally {
    reader.cancel().catch(noop);
  }
  return text;
}

/**
 * @param {object} opts
 * @param {string} opts.apiKey
 * @param {string} opts.model            e.g. gemini-3.8-flash
 * @param {string} [opts.baseUrl]
 * @param {number} [opts.maxOutputTokens]
 * @param {boolean} [opts.grounding]     Google Search grounding: web sources in the answer
 * @param {typeof fetch} [opts.fetchImpl]
 */
export function createGeminiProvider({
  apiKey,
  model,
  baseUrl = DEFAULT_BASE_URL,
  maxOutputTokens = 4096,
  grounding = false,
  fetchImpl = fetch,
}) {
  if (typeof apiKey !== 'string' || apiKey.length === 0) throw new TypeError('apiKey is required');
  if (typeof model !== 'string' || model.length === 0) throw new TypeError('model is required');
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;

  return {
    name: 'gemini',
    async *stream({ system, messages, signal }) {
      const contents = toGeminiContents(messages);
      if (contents.length === 0) throw new ProviderError('invalid_conversation');
      const payload = {
        contents,
        generationConfig: { maxOutputTokens },
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        ...(grounding ? { tools: [{ google_search: {} }] } : {}),
      };

      let res;
      try {
        res = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'text/event-stream',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(payload),
          signal,
        });
      } catch (err) {
        if (signal?.aborted) throw err;
        throw new ProviderError('upstream_unreachable');
      }

      try {
        if (!res.ok) {
          const text = await readLimited(res, MAX_ERROR_BODY_BYTES);
          let parsed;
          try {
            parsed = JSON.parse(text);
          } catch {
            parsed = undefined;
          }
          throw errorFromStatus(res.status, retryDelayMs(res.headers.get('retry-after'), parsed));
        }
        if (!(res.headers.get('content-type') ?? '').startsWith('text/event-stream')) {
          throw new ProviderError('upstream_bad_content_type');
        }

        let finish;
        const sources = [];
        const seen = new Set();
        for await (const data of sseData(res.body)) {
          let json;
          try {
            json = JSON.parse(data);
          } catch {
            throw new ProviderError('upstream_malformed');
          }
          if (json?.error) throw errorFromBody(json.error);

          if (json?.promptFeedback?.blockReason && !(json.candidates?.length > 0)) {
            finish = 'SAFETY'; // the prompt itself was refused: nothing will follow
            continue;
          }
          const candidate = json?.candidates?.[0];
          for (const part of candidate?.content?.parts ?? []) {
            if (part?.thought === true) continue; // thought summaries are not answer text
            if (typeof part?.text === 'string' && part.text !== '') yield { type: 'token', text: part.text };
          }
          for (const chunk of candidate?.groundingMetadata?.groundingChunks ?? []) {
            const uri = chunk?.web?.uri;
            if (typeof uri !== 'string' || seen.has(uri)) continue;
            seen.add(uri);
            const title = typeof chunk.web.title === 'string' && chunk.web.title ? chunk.web.title : uri;
            sources.push({ id: `web-${sources.length + 1}`, title, uri });
          }
          if (candidate?.finishReason && candidate.finishReason !== 'FINISH_REASON_UNSPECIFIED') {
            finish = candidate.finishReason;
          }
        }

        // A stream that ends without any finishReason was cut off: do not call it done.
        if (finish === undefined) throw new ProviderError('upstream_incomplete');
        if (sources.length > 0) yield { type: 'sources', sources };
        yield { type: 'done', finishReason: mapFinishReason(finish) };
      } finally {
        res.body?.cancel().catch(noop);
      }
    },
  };
}
