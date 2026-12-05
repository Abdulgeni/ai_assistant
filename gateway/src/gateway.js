// Request pipeline: authenticate, rate-limit, then hand over to the chat
// handler. Framework-independent; the Fastify shell only adapts I/O.
//
//   preflight(headers)  authentication + rate limit; consumes one token
//   chat({ body })      validation + streaming; trusts that preflight passed
//   handle(...)         preflight, then chat (what tests and simple shells use)

export function createGateway({ authenticator, limiter, handler }) {
  async function preflight(headers) {
    const auth = await authenticator(headers?.authorization);
    if (!auth.ok) {
      return {
        ok: false,
        response: {
          status: 401,
          headers: { 'WWW-Authenticate': 'Bearer' },
          body: { error: 'unauthorized' },
        },
      };
    }

    const verdict = limiter.take(auth.subject);
    if (!verdict.allowed) {
      return {
        ok: false,
        response: {
          status: 429,
          headers: { 'Retry-After': String(Math.max(1, Math.ceil(verdict.retryAfterMs / 1000))) },
          body: { error: 'rate_limited' },
        },
      };
    }
    return { ok: true, subject: auth.subject };
  }

  const chat = ({ body, signal } = {}) => handler({ body, signal });

  async function handle({ headers, body, signal } = {}) {
    const pre = await preflight(headers);
    return pre.ok ? chat({ body, signal }) : pre.response;
  }

  return Object.assign(handle, { preflight, chat });
}
