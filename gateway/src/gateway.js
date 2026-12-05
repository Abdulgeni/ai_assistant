// Request pipeline: authenticate, rate-limit, then hand over to the chat
// handler. Framework-independent; the Fastify shell (G4) only adapts I/O.
// The body is not looked at until the caller is authenticated and within limits.

export function createGateway({ authenticator, limiter, handler }) {
  return async function handle({ headers, body, signal } = {}) {
    const auth = await authenticator(headers?.authorization);
    if (!auth.ok) {
      return {
        status: 401,
        headers: { 'WWW-Authenticate': 'Bearer' },
        body: { error: 'unauthorized' },
      };
    }

    const verdict = limiter.take(auth.subject);
    if (!verdict.allowed) {
      return {
        status: 429,
        headers: { 'Retry-After': String(Math.max(1, Math.ceil(verdict.retryAfterMs / 1000))) },
        body: { error: 'rate_limited' },
      };
    }

    return handler({ body, signal });
  };
}
