import { createGeminiProvider } from './gemini.js';
import { createMockProvider } from './mock.js';

export const KNOWN_PROVIDERS = Object.freeze(['mock', 'gemini']);

export function createProvider(config) {
  switch (config.provider) {
    case 'mock':
      // Small delay so streaming is visible when testing by hand. Dev only:
      // loadConfig refuses PROVIDER=mock in production.
      return createMockProvider({ delayMs: 25 });
    case 'gemini':
      return createGeminiProvider(config.gemini);
    default:
      throw new Error(`no factory for provider: ${config.provider}`);
  }
}
