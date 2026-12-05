// Framework-independent chat handler. A shell (Fastify, G4) feeds it a parsed
// body and an AbortSignal, then writes `stream` to the socket. No logging of
// message content, ever: logs carry counts and outcome codes only.

import { ProviderError } from './errors.js';
import { validateChatRequest } from './request.js';
import { FINISH_REASONS, HEARTBEAT_FRAME, WIRE_ERROR_CODES, frame } from './wire.js';

export const DEFAULT_CONFIG = Object.freeze({
  heartbeatMs: 10_000,
  upstreamIdleMs: 60_000,
  maxDurationMs: 300_000,
  maxSources: 10,
  systemPrompt:
    "You are a helpful, accurate assistant. Reply in the language of the user's latest message.",
  limits: undefined,
});

// No Content-Encoding: compression would buffer the stream. no-transform stops
// proxies from adding it.
export const SSE_HEADERS = Object.freeze({
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  'X-Accel-Buffering': 'no',
});

const TICK = Symbol('tick');
const ABORT = Symbol('abort');
const noop = () => {};
const now = () => performance.now();
const isText = (v) => typeof v === 'string' && v.length > 0;

function safeHttpUrl(v) {
  if (!isText(v)) return undefined;
  try {
    const { protocol } = new URL(v);
    return protocol === 'http:' || protocol === 'https:' ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Keeps only well-formed entries; links must be http(s). Index feeds the id fallback. */
export function sanitizeSources(raw, max = DEFAULT_CONFIG.maxSources) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  raw.forEach((s, i) => {
    if (out.length >= max) return;
    if (s === null || typeof s !== 'object' || !isText(s.title)) return;
    const entry = { id: isText(s.id) ? s.id : `source-${i}`, title: s.title };
    const uri = safeHttpUrl(s.uri);
    if (uri) entry.uri = uri;
    if (isText(s.snippet)) entry.snippet = s.snippet;
    out.push(entry);
  });
  return out;
}

const errorFrame = (payload) => frame('error', payload);

/** Maps any provider failure to a fixed, content-free wire error. */
function failure(err) {
  if (err instanceof ProviderError) {
    if (err.code === 'rate_limited') {
      const payload = { code: WIRE_ERROR_CODES.rateLimited, message: 'Rate limited' };
      if (Number.isInteger(err.retryAfterMs) && err.retryAfterMs >= 0) {
        payload.retryAfterMs = err.retryAfterMs;
      }
      return payload;
    }
    if (err.code === 'upstream_timeout') {
      return { code: WIRE_ERROR_CODES.upstreamTimeout, message: 'Upstream timed out' };
    }
  }
  return { code: WIRE_ERROR_CODES.serverError, message: 'Internal error' };
}

/**
 * @param {object} deps
 * @param {{ stream(req): AsyncIterable }} deps.provider  yields {type:'token'|'sources'|'done'}
 * @param {object} [deps.config]
 * @param {(entry: object) => void} [deps.log]            metadata only
 */
export function createChatHandler({ provider, config = {}, log = noop }) {
  if (!provider || typeof provider.stream !== 'function') {
    throw new TypeError('provider.stream is required');
  }
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const safeLog = (entry) => {
    try {
      log(entry);
    } catch {
      // logging must never break a stream
    }
  };

  return function handleChat({ body, signal } = {}) {
    const parsed = validateChatRequest(body, cfg.limits);
    if (!parsed.ok) {
      safeLog({ event: 'chat_rejected', reason: parsed.reason });
      return { status: 400, body: { error: 'invalid_request', reason: parsed.reason } };
    }
    const { conversationId, messages, locale } = parsed.value;
    const system = locale
      ? `${cfg.systemPrompt}\nUser interface language: ${locale}.`
      : cfg.systemPrompt;
    return {
      status: 200,
      headers: SSE_HEADERS,
      stream: streamChat({
        provider,
        cfg,
        safeLog,
        signal,
        request: { conversationId, system, messages, locale },
      }),
    };
  };
}

async function* streamChat({ provider, cfg, safeLog, signal, request }) {
  if (signal?.aborted) return;

  const ac = new AbortController();
  const onAbort = () => ac.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const aborted = new Promise((resolve) => {
    ac.signal.addEventListener('abort', () => resolve(ABORT), { once: true });
  });

  const startedAt = now();
  let lastProgress = startedAt; // last real provider output
  let lastWrite = startedAt; // last frame of any kind, heartbeats included
  let tokenFrames = 0;
  let outcome = 'closed';
  let iterator;

  safeLog({
    event: 'chat_start',
    messages: request.messages.length,
    chars: request.messages.reduce((n, m) => n + m.content.length, 0),
  });

  try {
    iterator = provider.stream({ ...request, signal: ac.signal })[Symbol.asyncIterator]();
    // An immediate comment flushes the headers, so the client sees the 200 now.
    yield HEARTBEAT_FRAME;
    let pending = iterator.next();
    pending.catch(noop); // a late rejection after we stopped listening is not an error

    for (;;) {
      const due = Math.min(
        lastWrite + cfg.heartbeatMs,
        lastProgress + cfg.upstreamIdleMs,
        startedAt + cfg.maxDurationMs,
      );
      let timer;
      const tick = new Promise((resolve) => {
        timer = setTimeout(resolve, Math.max(0, due - now()), TICK);
      });
      let step;
      try {
        step = await Promise.race([pending, tick, aborted]);
      } finally {
        clearTimeout(timer);
      }

      if (step === ABORT) {
        outcome = 'client_aborted';
        return;
      }

      if (step === TICK) {
        const t = now();
        if (t - startedAt >= cfg.maxDurationMs) {
          outcome = 'max_duration';
          yield errorFrame({ code: WIRE_ERROR_CODES.timeout, message: 'Timed out' });
          return;
        }
        if (t - lastProgress >= cfg.upstreamIdleMs) {
          outcome = 'upstream_idle';
          yield errorFrame({
            code: WIRE_ERROR_CODES.upstreamTimeout,
            message: 'Upstream timed out',
          });
          return;
        }
        if (t - lastWrite >= cfg.heartbeatMs) {
          lastWrite = t;
          yield HEARTBEAT_FRAME;
        }
        continue;
      }

      if (step.done) {
        outcome = 'provider_ended_early';
        yield errorFrame({ code: WIRE_ERROR_CODES.serverError, message: 'Internal error' });
        return;
      }

      const ev = step.value;
      switch (ev?.type) {
        case 'token':
          if (isText(ev.text)) {
            tokenFrames += 1;
            lastProgress = lastWrite = now();
            yield frame('token', { text: ev.text });
          }
          break;
        case 'sources': {
          const sources = sanitizeSources(ev.sources, cfg.maxSources);
          if (sources.length > 0) {
            lastProgress = lastWrite = now();
            yield frame('sources', { sources });
          }
          break;
        }
        case 'done': {
          outcome = 'done';
          const payload = FINISH_REASONS.includes(ev.finishReason)
            ? { finishReason: ev.finishReason }
            : {};
          yield frame('done', payload);
          return;
        }
        default:
          break; // unknown provider events are dropped and do not count as progress
      }

      pending = iterator.next();
      pending.catch(noop);
    }
  } catch (err) {
    outcome = 'provider_error';
    safeLog({
      event: 'chat_provider_error',
      name: typeof err?.name === 'string' ? err.name.slice(0, 64) : 'unknown',
      code: typeof err?.code === 'string' ? err.code.slice(0, 64) : undefined,
    });
    yield errorFrame(failure(err));
  } finally {
    signal?.removeEventListener('abort', onAbort);
    ac.abort(); // stop the provider no matter how we ended
    if (iterator?.return) {
      Promise.resolve()
        .then(() => iterator.return())
        .catch(noop);
    }
    safeLog({
      event: 'chat_end',
      outcome,
      durationMs: Math.round(now() - startedAt),
      tokenFrames,
    });
  }
}
