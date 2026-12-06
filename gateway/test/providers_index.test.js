import assert from 'node:assert/strict';
import test from 'node:test';

import { KNOWN_PROVIDERS, createProvider } from '../src/providers/index.js';

const SAMPLE = {
  mock: { provider: 'mock' },
  gemini: { provider: 'gemini', gemini: { apiKey: 'k'.repeat(20), model: 'gemini-3.8-flash' } },
};

test('every known provider has a factory and a sample config in this test', () => {
  for (const name of KNOWN_PROVIDERS) {
    assert.ok(SAMPLE[name], `add a sample config for ${name}`);
    assert.equal(typeof createProvider(SAMPLE[name]).stream, 'function', name);
  }
});

test('an unknown provider has no factory', () => {
  assert.throws(() => createProvider({ provider: 'nope' }), /no factory/);
});
