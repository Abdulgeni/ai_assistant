// Authentication, independent of how tokens are verified. `verify(token)` is
// injected (jose in production, a stub in tests) and resolves to the claims.
// The token itself is never logged; failures log a short reason code only.

export const MAX_TOKEN_CHARS = 8192;
const BEARER_RE = /^Bearer +([A-Za-z0-9\-._~+/]+=*)$/i;

/** Returns the token from an Authorization header value, or null. */
export function parseBearer(header) {
  if (typeof header !== 'string' || header.length > MAX_TOKEN_CHARS + 16) return null;
  const match = BEARER_RE.exec(header);
  return match ? match[1] : null;
}

export function createAuthenticator({ verify, log = () => {} }) {
  if (typeof verify !== 'function') throw new TypeError('verify is required');
  const safeLog = (entry) => {
    try {
      log(entry);
    } catch {
      // logging must never break authentication
    }
  };
  const reject = (reason, extra) => {
    safeLog({ event: 'auth_rejected', reason, ...extra });
    return { ok: false, reason };
  };

  return async function authenticate(authorizationHeader) {
    const token = parseBearer(authorizationHeader);
    if (token === null) return reject('malformed');

    let claims;
    try {
      claims = await verify(token);
    } catch (err) {
      return reject('verify_failed', {
        code: typeof err?.code === 'string' ? err.code.slice(0, 64) : undefined,
      });
    }

    const sub = claims?.sub;
    if (typeof sub !== 'string' || sub.length === 0 || sub.length > 256) return reject('bad_subject');
    // A token that never expires is refused even if the signature is good.
    if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) return reject('no_expiry');
    return { ok: true, subject: sub };
  };
}
