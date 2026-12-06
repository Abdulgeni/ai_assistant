import assert from 'node:assert/strict';
import test from 'node:test';

import { DEFAULT_GEMINI_BASE_URL, DEFAULT_GEMINI_MODEL, loadConfig } from '../src/config.js';
import { KNOWN_PROVIDERS } from '../src/providers/index.js';

const KEY = 'AIzaSy-test-key-0123456789abcdef';
const SECRET = 's'.repeat(32);
const base = { AUTH_MODE: 'hs256', AUTH_HS256_SECRET: SECRET, PROVIDER: 'gemini', GEMINI_API_KEY: KEY };
const opts = { knownProviders: KNOWN_PROVIDERS };
const load = (env) => loadConfig(env, opts);
const errorsOf = (env) => {
  const r = load(env);
  assert.equal(r.ok, false, 'expected refusal');
  return r.errors;
};
const mentions = (errors, text) => errors.some((e) => e.includes(text));
const prodJwks = {
  NODE_ENV: 'production',
  PROVIDER: 'gemini',
  GEMINI_API_KEY: KEY,
  AUTH_MODE: 'jwks',
  AUTH_JWKS_URI: 'https://idp.example/jwks.json',
  AUTH_ISSUER: 'https://idp.example',
  AUTH_AUDIENCE: 'ai-assistant',
};

test('gemini with defaults', () => {
  const r = load(base);
  assert.equal(r.ok, true);
  assert.deepEqual(r.config.gemini, {
    apiKey: KEY,
    model: DEFAULT_GEMINI_MODEL,
    baseUrl: DEFAULT_GEMINI_BASE_URL,
    maxOutputTokens: 4096,
    grounding: false,
  });
});

test('the mock config is unchanged: no gemini section', () => {
  const r = loadConfig({ AUTH_MODE: 'hs256', AUTH_HS256_SECRET: SECRET }, opts);
  assert.equal(r.ok, true);
  assert.equal('gemini' in r.config, false);
});

test('production accepts gemini with jwks (and still refuses mock and hs256)', () => {
  assert.equal(load(prodJwks).ok, true);
  assert.ok(mentions(errorsOf({ ...prodJwks, PROVIDER: 'mock' }), 'mock is not allowed in production'));
});

test('the api key is required, 16-512 chars, no whitespace', () => {
  const { GEMINI_API_KEY, ...none } = base;
  assert.ok(mentions(errorsOf(none), 'GEMINI_API_KEY is required'));
  assert.ok(mentions(errorsOf({ ...base, GEMINI_API_KEY: 'short' }), 'GEMINI_API_KEY is required'));
  assert.ok(mentions(errorsOf({ ...base, GEMINI_API_KEY: 'has space inside the key!!' }), 'GEMINI_API_KEY'));
  assert.equal(load({ ...base, GEMINI_API_KEY: 'k'.repeat(16) }).ok, true);
  assert.equal(load({ ...base, GEMINI_API_KEY: 'k'.repeat(512) }).ok, true);
  assert.equal(load({ ...base, GEMINI_API_KEY: 'k'.repeat(513) }).ok, false);
});

test('the key is never echoed in any error', () => {
  const errors = errorsOf({ ...base, GEMINI_API_KEY: 'SECRETKEY with spaces', PORT: 'x', GEMINI_MODEL: 'bad/model' });
  assert.equal(errors.join('\n').includes('SECRETKEY'), false);
});

test('gemini settings are ignored (and not required) for other providers', () => {
  const r = loadConfig({ AUTH_MODE: 'hs256', AUTH_HS256_SECRET: SECRET, GEMINI_MODEL: '???' }, opts);
  assert.equal(r.ok, true);
});

test('model ids: letters, digits, dot, dash, underscore only (no path injection)', () => {
  assert.equal(load({ ...base, GEMINI_MODEL: 'gemini-3.5-flash-lite' }).config.gemini.model, 'gemini-3.5-flash-lite');
  for (const m of ['bad/model', 'a', 'models/gemini', '../x', 'x?y=1', 'x y', '-lead']) {
    assert.ok(mentions(errorsOf({ ...base, GEMINI_MODEL: m }), 'GEMINI_MODEL'), m);
  }
});

test('base url: http allowed in dev only; trailing slashes are trimmed', () => {
  const dev = load({ ...base, GEMINI_BASE_URL: 'http://127.0.0.1:9999/' });
  assert.equal(dev.config.gemini.baseUrl, 'http://127.0.0.1:9999');
  assert.equal(load({ ...base, GEMINI_BASE_URL: 'https://proxy.example/gemini//' }).config.gemini.baseUrl, 'https://proxy.example/gemini');
  assert.ok(mentions(errorsOf({ ...prodJwks, GEMINI_BASE_URL: 'http://x.example' }), 'must be https in production'));
  assert.ok(mentions(errorsOf({ ...base, GEMINI_BASE_URL: 'not a url' }), 'not a valid URL'));
  assert.ok(mentions(errorsOf({ ...base, GEMINI_BASE_URL: 'ftp://x.example' }), 'http(s)'));
});

test('max output tokens: 16..65536', () => {
  assert.equal(load({ ...base, GEMINI_MAX_OUTPUT_TOKENS: '1024' }).config.gemini.maxOutputTokens, 1024);
  for (const v of ['15', '65537', 'abc', '1.5', '-1']) {
    assert.ok(mentions(errorsOf({ ...base, GEMINI_MAX_OUTPUT_TOKENS: v }), 'GEMINI_MAX_OUTPUT_TOKENS'), v);
  }
});

test('grounding is off unless exactly true/false is given', () => {
  assert.equal(load({ ...base, GEMINI_GROUNDING: 'true' }).config.gemini.grounding, true);
  assert.equal(load({ ...base, GEMINI_GROUNDING: 'TRUE' }).config.gemini.grounding, true);
  assert.equal(load({ ...base, GEMINI_GROUNDING: 'false' }).config.gemini.grounding, false);
  assert.ok(mentions(errorsOf({ ...base, GEMINI_GROUNDING: 'yes' }), 'GEMINI_GROUNDING'));
});
