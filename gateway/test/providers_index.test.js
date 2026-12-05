import assert from 'node:assert/strict';
import test from 'node:test';

import { KNOWN_PROVIDERS, createProvider } from '../src/providers/index.js';

test('every known provider has a factory', () => {
  for (const name of KNOWN_PROVIDERS) {
    assert.equal(typeof createProvider({ provider: name }).stream, 'function', name);
  }
});

test('an unknown provider has no factory', () => {
  assert.throws(() => createProvider({ provider: 'nope' }), /no factory/);
});
