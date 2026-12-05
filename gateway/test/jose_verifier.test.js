// Needs `npm install` (jose). These are the crypto-level checks: forged and
// confused tokens must all end as a 401-style rejection.

import assert from 'node:assert/strict';
import test from 'node:test';

import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';

import { createAuthenticator } from '../src/auth.js';
import { createVerifier } from '../src/jose-verifier.js';

const ISS = 'https://idp.example';
const AUD = 'ai-assistant';
const SECRET = 'dev-secret-'.padEnd(40, 'x');
const hsKey = new TextEncoder().encode(SECRET);
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

async function keypair(alg = 'ES256', kid = 'k1') {
  const { publicKey, privateKey } = await generateKeyPair(alg);
  const jwk = { ...(await exportJWK(publicKey)), kid, alg, use: 'sig' };
  return { privateKey, resolver: createLocalJWKSet({ keys: [jwk] }), kid };
}

async function sign(key, alg, { sub = 'user-1', iss = ISS, aud = AUD, exp = '5m', kid } = {}) {
  let jwt = new SignJWT({}).setProtectedHeader({ alg, ...(kid ? { kid } : {}) }).setIssuedAt();
  if (iss) jwt = jwt.setIssuer(iss);
  if (aud) jwt = jwt.setAudience(aud);
  if (sub) jwt = jwt.setSubject(sub);
  if (exp) jwt = jwt.setExpirationTime(exp);
  return jwt.sign(key);
}

const jwksAuth = (algorithms = ['ES256', 'RS256']) => ({ mode: 'jwks', issuer: ISS, audience: AUD, algorithms });
const hsAuth = { mode: 'hs256', issuer: ISS, audience: AUD, hs256Secret: SECRET };
const authenticatorFor = (auth, opts) => createAuthenticator({ verify: createVerifier(auth, opts) });
const via = (authenticate, token) => authenticate(`Bearer ${token}`);
const now = () => Math.floor(Date.now() / 1000);

test('jwks: a valid ES256 token is accepted and yields the subject', async () => {
  const { privateKey, resolver, kid } = await keypair();
  const authenticate = authenticatorFor(jwksAuth(), { keyResolver: resolver });
  const result = await via(authenticate, await sign(privateKey, 'ES256', { kid }));
  assert.deepEqual(result, { ok: true, subject: 'user-1' });
});

test('jwks: a valid RS256 token is accepted', async () => {
  const { privateKey, resolver, kid } = await keypair('RS256');
  const authenticate = authenticatorFor(jwksAuth(), { keyResolver: resolver });
  assert.equal((await via(authenticate, await sign(privateKey, 'RS256', { kid }))).ok, true);
});

test('jwks: wrong issuer, wrong audience and missing audience are refused', async () => {
  const { privateKey, resolver, kid } = await keypair();
  const authenticate = authenticatorFor(jwksAuth(), { keyResolver: resolver });
  for (const claims of [{ iss: 'https://evil.example' }, { aud: 'other-app' }, { aud: null }, { iss: null }]) {
    const result = await via(authenticate, await sign(privateKey, 'ES256', { kid, ...claims }));
    assert.deepEqual(result, { ok: false, reason: 'verify_failed' }, JSON.stringify(claims));
  }
});

test('jwks: expired tokens are refused, tiny clock skew is tolerated', async () => {
  const { privateKey, resolver, kid } = await keypair();
  const authenticate = authenticatorFor(jwksAuth(), { keyResolver: resolver });
  assert.equal((await via(authenticate, await sign(privateKey, 'ES256', { kid, exp: now() - 300 }))).ok, false);
  assert.equal((await via(authenticate, await sign(privateKey, 'ES256', { kid, exp: now() - 10 }))).ok, true);
});

test('jwks: missing exp or sub is refused by the authenticator', async () => {
  const { privateKey, resolver, kid } = await keypair();
  const authenticate = authenticatorFor(jwksAuth(), { keyResolver: resolver });
  assert.deepEqual(await via(authenticate, await sign(privateKey, 'ES256', { kid, exp: null })), {
    ok: false,
    reason: 'no_expiry',
  });
  assert.deepEqual(await via(authenticate, await sign(privateKey, 'ES256', { kid, sub: null })), {
    ok: false,
    reason: 'bad_subject',
  });
});

test('jwks: an unsigned alg=none token is refused', async () => {
  const { resolver } = await keypair();
  const authenticate = authenticatorFor(jwksAuth(), { keyResolver: resolver });
  const token = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 'admin', iss: ISS, aud: AUD, exp: now() + 300 })}.`;
  assert.equal((await authenticate(`Bearer ${token}`)).ok, false);
  // The same token with a junk signature segment is refused as well.
  assert.equal((await authenticate(`Bearer ${token}AAAA`)).ok, false);
});

test('jwks: algorithm confusion (HS256 token in jwks mode) is refused', async () => {
  const { resolver } = await keypair();
  const authenticate = authenticatorFor(jwksAuth(), { keyResolver: resolver });
  assert.equal((await via(authenticate, await sign(hsKey, 'HS256'))).ok, false);
});

test('jwks: a token signed with an algorithm outside the allowlist is refused', async () => {
  const { privateKey, resolver, kid } = await keypair('ES256');
  const authenticate = authenticatorFor(jwksAuth(['RS256']), { keyResolver: resolver });
  assert.equal((await via(authenticate, await sign(privateKey, 'ES256', { kid }))).ok, false);
});

test('jwks: a token from a different key is refused', async () => {
  const { resolver } = await keypair('ES256', 'k1');
  const attacker = await keypair('ES256', 'k1');
  const authenticate = authenticatorFor(jwksAuth(), { keyResolver: resolver });
  assert.equal((await via(authenticate, await sign(attacker.privateKey, 'ES256', { kid: 'k1' }))).ok, false);
});

test('jwks: a tampered payload and garbage are refused', async () => {
  const { privateKey, resolver, kid } = await keypair();
  const authenticate = authenticatorFor(jwksAuth(), { keyResolver: resolver });
  const [h, , s] = (await sign(privateKey, 'ES256', { kid })).split('.');
  const forged = `${h}.${b64({ sub: 'admin', iss: ISS, aud: AUD, exp: now() + 300 })}.${s}`;
  assert.equal((await via(authenticate, forged)).ok, false);
  assert.equal((await via(authenticate, 'abc.def.ghi')).ok, false);
  assert.equal((await via(authenticate, 'notajwt')).ok, false);
});

test('hs256 (dev): a token signed with the secret is accepted', async () => {
  const authenticate = authenticatorFor(hsAuth);
  assert.deepEqual(await via(authenticate, await sign(hsKey, 'HS256')), { ok: true, subject: 'user-1' });
});

test('hs256 (dev): wrong secret, wrong issuer and asymmetric tokens are refused', async () => {
  const authenticate = authenticatorFor(hsAuth);
  const other = new TextEncoder().encode('another-secret-'.padEnd(40, 'y'));
  assert.equal((await via(authenticate, await sign(other, 'HS256'))).ok, false);
  assert.equal((await via(authenticate, await sign(hsKey, 'HS256', { iss: 'https://evil.example' }))).ok, false);
  const { privateKey, kid } = await keypair();
  assert.equal((await via(authenticate, await sign(privateKey, 'ES256', { kid }))).ok, false);
});

test('an unknown auth mode throws at construction', () => {
  assert.throws(() => createVerifier({ mode: 'basic' }), TypeError);
});
