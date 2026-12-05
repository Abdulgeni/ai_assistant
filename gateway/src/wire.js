// Wire contract v1, server side. Mirror of lib/data/models/wire_contract.dart.

export const WIRE_EVENTS = Object.freeze({
  token: 'token',
  sources: 'sources',
  error: 'error',
  done: 'done',
});

export const WIRE_ERROR_CODES = Object.freeze({
  unauthorized: 'unauthorized',
  rateLimited: 'rate_limited',
  serverError: 'server_error',
  timeout: 'timeout',
  upstreamTimeout: 'upstream_timeout',
});

export const FINISH_REASONS = Object.freeze(['stop', 'length', 'content_filter']);

/** SSE comment line: a heartbeat the client ignores but counts as activity. */
export const HEARTBEAT_FRAME = ': keep-alive\n\n';

const EVENT_NAMES = new Set(Object.values(WIRE_EVENTS));

/**
 * One SSE event. JSON.stringify never emits a raw CR or LF, so `data:` is
 * always exactly one line.
 */
export function frame(event, payload) {
  if (!EVENT_NAMES.has(event)) throw new TypeError(`unknown wire event: ${event}`);
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('payload must be an object');
  }
  return `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
}
