// The only file that touches jose. Crypto and iss/aud/exp/nbf checks happen
// here; subject and expiry presence are enforced by the authenticator.

import { createRemoteJWKSet, jwtVerify } from 'jose';

const CLOCK_TOLERANCE_SECONDS = 30;

/**
 * @param {object} auth  the `auth` section of loadConfig()
 * @param {object} [opts]
 * @param {Function} [opts.keyResolver]  JWKS key resolver override (tests)
 * @returns {(token: string) => Promise<object>}  resolves to the JWT payload
 */
export function createVerifier(auth, { keyResolver } = {}) {
  const common = {
    issuer: auth.issuer,
    audience: auth.audience,
    clockTolerance: CLOCK_TOLERANCE_SECONDS,
  };

  if (auth.mode === 'hs256') {
    const secret = new TextEncoder().encode(auth.hs256Secret);
    return async (token) =>
      (await jwtVerify(token, secret, { ...common, algorithms: ['HS256'] })).payload;
  }

  if (auth.mode === 'jwks') {
    const keys = keyResolver ?? createRemoteJWKSet(new URL(auth.jwksUri));
    return async (token) =>
      (await jwtVerify(token, keys, { ...common, algorithms: auth.algorithms })).payload;
  }

  throw new TypeError(`unknown auth mode: ${auth.mode}`);
}
