import assert from 'node:assert/strict';
import test from 'node:test';

import { loadConfig } from '../src/config.js';

const SECRET = 's'.repeat(32);
const devHs = { AUTH_MODE: 'hs256', AUTH_HS256_SECRET: SECRET };
const jwks = {
  AUTH_MODE: 'jwks',
  AUTH_JWKS_URI: 'https://idp.example/.well-known/jwks.json',
  AUTH_ISSUER: 'https://idp.example',
  AUTH_AUDIENCE: 'ai-assistant',
};
const prod = (env) => ({ NODE_ENV: 'production', PROVIDER: 'real', ...env });
const opts = { knownProviders: ['mock', 'real'] };
const errorsOf = (env, o = opts) => {
  const r = loadConfig(env, o);
  assert.equal(r.ok, false, 'expected config to be refused');
  return r.errors;
};
const mentions = (errors, text) => errors.some((e) => e.includes(text));

test('dev hs256 with defaults', () => {
  const r = loadConfig(devHs);
  assert.equal(r.ok, true);
  assert.deepEqual(r.config, {
    production: false,
    port: 8080,
    host: '127.0.0.1',
    provider: 'mock',
    auth: { mode: 'hs256', issuer: undefined, audience: undefined, hs256Secret: SECRET },
    rateLimit: { max: 20, windowMs: 60_000 },
  });
});

test('production jwks with a real provider is accepted', () => {
  const r = loadConfig(prod(jwks), opts);
  assert.equal(r.ok, true);
  assert.equal(r.config.production, true);
  assert.equal(r.config.auth.mode, 'jwks');
  assert.equal(r.config.auth.jwksUri, 'https://idp.example/.well-known/jwks.json');
  assert.deepEqual(r.config.auth.algorithms, ['RS256', 'ES256']);
});

test('production refuses hs256', () => {
  const errors = errorsOf(prod(devHs));
  assert.ok(mentions(errors, 'hs256 is not allowed in production'));
});

test('production refuses the mock provider, explicit or by default', () => {
  assert.ok(mentions(errorsOf(prod({ ...jwks, PROVIDER: 'mock' })), 'mock is not allowed in production'));
  const { PROVIDER, ...noProvider } = prod(jwks);
  assert.ok(mentions(errorsOf(noProvider), 'mock is not allowed in production'));
});

test('dev allows the mock provider; unknown providers are refused everywhere', () => {
  assert.equal(loadConfig({ ...devHs, PROVIDER: 'mock' }).ok, true);
  assert.ok(mentions(errorsOf({ ...devHs, PROVIDER: 'nope' }), 'PROVIDER "nope" is not supported'));
  assert.ok(mentions(errorsOf({ ...devHs, PROVIDER: 'real' }, { knownProviders: ['mock'] }), 'not supported'));
});

test('all problems are reported at once', () => {
  const errors = errorsOf({ NODE_ENV: 'production', AUTH_MODE: 'hs256', PORT: 'abc' });
  assert.ok(errors.length >= 4, errors.join(' | '));
});

test('hs256 secret must be at least 32 bytes, counted in bytes', () => {
  assert.equal(loadConfig({ AUTH_MODE: 'hs256', AUTH_HS256_SECRET: 's'.repeat(31) }).ok, false);
  assert.equal(loadConfig({ AUTH_MODE: 'hs256', AUTH_HS256_SECRET: 's'.repeat(32) }).ok, true);
  assert.equal(loadConfig({ AUTH_MODE: 'hs256', AUTH_HS256_SECRET: 'م'.repeat(16) }).ok, true); // 32 bytes
  assert.equal(loadConfig({ AUTH_MODE: 'hs256' }).ok, false);
});

test('a refused secret is never echoed in the errors', () => {
  const errors = errorsOf({ AUTH_MODE: 'hs256', AUTH_HS256_SECRET: 'short-VALUE-123' });
  assert.equal(errors.join('\n').includes('VALUE'), false);
});

test('a secret keeps its surrounding whitespace', () => {
  const secret = ` ${'x'.repeat(31)}`;
  assert.equal(loadConfig({ AUTH_MODE: 'hs256', AUTH_HS256_SECRET: secret }).config.auth.hs256Secret, secret);
});

test('jwks mode needs uri, issuer and audience; it is the default mode', () => {
  const errors = errorsOf({});
  assert.ok(mentions(errors, 'AUTH_JWKS_URI is required'));
  assert.ok(mentions(errors, 'AUTH_ISSUER is required'));
  assert.ok(mentions(errors, 'AUTH_AUDIENCE is required'));
});

test('jwks uri: must parse; https in production, http allowed in dev', () => {
  assert.ok(mentions(errorsOf({ ...jwks, AUTH_JWKS_URI: 'not a url' }), 'not a valid URL'));
  assert.ok(mentions(errorsOf({ ...jwks, AUTH_JWKS_URI: 'ftp://x.example/k' }), 'http(s)'));
  const http = { ...jwks, AUTH_JWKS_URI: 'http://localhost:9000/jwks' };
  assert.equal(loadConfig(http).ok, true);
  assert.ok(mentions(errorsOf(prod(http)), 'must be https in production'));
});

test('algorithms: asymmetric only, never HS* or none', () => {
  assert.deepEqual(loadConfig({ ...jwks, AUTH_ALGORITHMS: 'ES256, PS256' }).config.auth.algorithms, [
    'ES256',
    'PS256',
  ]);
  assert.deepEqual(loadConfig({ ...jwks, AUTH_ALGORITHMS: 'RS256,' }).config.auth.algorithms, ['RS256']);
  for (const bad of ['HS256', 'none', 'RS256,HS512', 'rs256', 'ES256,none']) {
    assert.ok(mentions(errorsOf({ ...jwks, AUTH_ALGORITHMS: bad }), 'unsupported algorithm'), bad);
  }
  assert.ok(mentions(errorsOf({ ...jwks, AUTH_ALGORITHMS: ',' }), 'must not be empty'));
});

test('unknown auth mode is refused', () => {
  assert.ok(mentions(errorsOf({ AUTH_MODE: 'basic' }), 'AUTH_MODE "basic" is not supported'));
});

test('PORT, HOST and rate-limit settings', () => {
  assert.equal(loadConfig({ ...devHs, PORT: '3000', HOST: '0.0.0.0' }).config.port, 3000);
  assert.equal(loadConfig({ ...devHs, PORT: '3000', HOST: '0.0.0.0' }).config.host, '0.0.0.0');
  for (const p of ['abc', '0', '65536', '80.5', '-1', '1e3']) {
    assert.ok(mentions(errorsOf({ ...devHs, PORT: p }), 'PORT must be'), p);
  }
  assert.equal(loadConfig({ ...devHs, PORT: '65535' }).config.port, 65535);
  const rl = loadConfig({ ...devHs, RATE_LIMIT_MAX: '5', RATE_LIMIT_WINDOW_MS: '2000' }).config.rateLimit;
  assert.deepEqual(rl, { max: 5, windowMs: 2000 });
  for (const [k, v] of [['RATE_LIMIT_MAX', '0'], ['RATE_LIMIT_MAX', '10001'], ['RATE_LIMIT_WINDOW_MS', '999'], ['RATE_LIMIT_WINDOW_MS', 'x']]) {
    assert.ok(mentions(errorsOf({ ...devHs, [k]: v }), k), `${k}=${v}`);
  }
});

test('blank values count as unset; the env object is not mutated', () => {
  const env = { ...devHs, PROVIDER: '  ', PORT: '', HOST: ' ' };
  const copy = { ...env };
  const r = loadConfig(env);
  assert.equal(r.ok, true);
  assert.equal(r.config.provider, 'mock');
  assert.equal(r.config.port, 8080);
  assert.equal(r.config.host, '127.0.0.1');
  assert.deepEqual(env, copy);
});
