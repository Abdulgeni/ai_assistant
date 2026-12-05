// Environment configuration. Pure: takes an env object, returns data. Every
// problem is reported at once, and secret values are never echoed.

// Asymmetric algorithms only. HS* and "none" can never be configured for JWKS.
const ASYMMETRIC_ALGORITHMS = Object.freeze([
  'RS256', 'RS384', 'RS512',
  'PS256', 'PS384', 'PS512',
  'ES256', 'ES384', 'ES512',
  'EdDSA',
]);
const DEFAULT_ALGORITHMS = Object.freeze(['RS256', 'ES256']);
const MIN_HS256_SECRET_BYTES = 32;

export function loadConfig(env = process.env, { knownProviders = ['mock'] } = {}) {
  const errors = [];
  const get = (key) => {
    const v = env[key];
    return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
  };
  const positiveInt = (key, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) => {
    const raw = get(key);
    if (raw === undefined) return fallback;
    const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isSafeInteger(n) || n < min || n > max) {
      errors.push(`${key} must be an integer between ${min} and ${max}`);
      return fallback;
    }
    return n;
  };

  const production = get('NODE_ENV') === 'production';

  const provider = get('PROVIDER') ?? 'mock';
  if (!knownProviders.includes(provider)) {
    errors.push(`PROVIDER "${provider}" is not supported (known: ${knownProviders.join(', ')})`);
  } else if (production && provider === 'mock') {
    errors.push('PROVIDER=mock is not allowed in production');
  }

  const mode = get('AUTH_MODE') ?? 'jwks';
  const auth = { mode, issuer: get('AUTH_ISSUER'), audience: get('AUTH_AUDIENCE') };

  if (mode === 'hs256') {
    if (production) errors.push('AUTH_MODE=hs256 is not allowed in production');
    const secret = env.AUTH_HS256_SECRET; // raw: whitespace may be part of a secret
    if (typeof secret !== 'string' || Buffer.byteLength(secret) < MIN_HS256_SECRET_BYTES) {
      errors.push(`AUTH_HS256_SECRET must be at least ${MIN_HS256_SECRET_BYTES} bytes`);
    } else {
      auth.hs256Secret = secret;
    }
  } else if (mode === 'jwks') {
    const uriRaw = get('AUTH_JWKS_URI');
    if (uriRaw === undefined) {
      errors.push('AUTH_JWKS_URI is required when AUTH_MODE=jwks');
    } else {
      let url;
      try {
        url = new URL(uriRaw);
      } catch {
        errors.push('AUTH_JWKS_URI is not a valid URL');
      }
      if (url) {
        const okProtocol = production ? url.protocol === 'https:' : ['https:', 'http:'].includes(url.protocol);
        if (!okProtocol) {
          errors.push(production ? 'AUTH_JWKS_URI must be https in production' : 'AUTH_JWKS_URI must be http(s)');
        } else {
          auth.jwksUri = url.href;
        }
      }
    }
    if (auth.issuer === undefined) errors.push('AUTH_ISSUER is required when AUTH_MODE=jwks');
    if (auth.audience === undefined) errors.push('AUTH_AUDIENCE is required when AUTH_MODE=jwks');

    const algsRaw = get('AUTH_ALGORITHMS');
    const algorithms = algsRaw === undefined
      ? [...DEFAULT_ALGORITHMS]
      : algsRaw.split(',').map((a) => a.trim()).filter(Boolean);
    const bad = algorithms.filter((a) => !ASYMMETRIC_ALGORITHMS.includes(a));
    if (algorithms.length === 0) errors.push('AUTH_ALGORITHMS must not be empty');
    for (const a of bad) errors.push(`AUTH_ALGORITHMS contains unsupported algorithm "${a}"`);
    auth.algorithms = algorithms;
  } else {
    errors.push(`AUTH_MODE "${mode}" is not supported (use jwks or hs256)`);
  }

  const port = positiveInt('PORT', 8080, { min: 1, max: 65535 });
  const host = get('HOST') ?? '127.0.0.1';
  const rateLimit = {
    max: positiveInt('RATE_LIMIT_MAX', 20, { max: 10_000 }),
    windowMs: positiveInt('RATE_LIMIT_WINDOW_MS', 60_000, { min: 1000 }),
  };

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, config: { production, port, host, provider, auth, rateLimit } };
}
