import { createMockProvider } from './mock.js';

export const KNOWN_PROVIDERS = Object.freeze(['mock']);

export function createProvider(config) {
  switch (config.provider) {
    case 'mock':
      // Small delay so streaming is visible when testing by hand. Dev only:
      // loadConfig refuses PROVIDER=mock in production.
      return createMockProvider({ delayMs: 25 });
    default:
      throw new Error(`no factory for provider: ${config.provider}`);
  }
}
