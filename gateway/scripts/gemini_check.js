// Live check of the Gemini provider with YOUR key, no app and no gateway needed.
// Usage: npm run gemini-check -- "your question"     (reads gateway/.env)
// Prints streamed text as it arrives, then the finish reason. Never prints the key.

import { createGeminiProvider } from '../src/providers/gemini.js';
import { DEFAULT_GEMINI_MODEL } from '../src/config.js';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error('Set GEMINI_API_KEY in gateway/.env first (see .env.example).');
  process.exit(1);
}
const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
const prompt = process.argv.slice(2).join(' ') || 'Say hello in Arabic, in one short sentence.';

const provider = createGeminiProvider({
  apiKey,
  model,
  baseUrl: process.env.GEMINI_BASE_URL || undefined,
  grounding: process.env.GEMINI_GROUNDING === 'true',
});

console.log(`model: ${model}`);
const started = performance.now();
let tokens = 0;
try {
  for await (const event of provider.stream({
    system: 'You are a helpful assistant.',
    messages: [{ role: 'user', content: prompt }],
  })) {
    if (event.type === 'token') {
      tokens += 1;
      if (tokens === 1) console.log(`first token after ${Math.round(performance.now() - started)} ms`);
      process.stdout.write(event.text);
    } else if (event.type === 'sources') {
      console.log(`\nsources: ${event.sources.map((s) => s.title).join(', ')}`);
    } else if (event.type === 'done') {
      console.log(`\n--- done (finishReason: ${event.finishReason ?? 'none'}, ${tokens} chunks, ${Math.round(performance.now() - started)} ms)`);
    }
  }
} catch (err) {
  console.error(`\nFAILED: ${err?.code ?? err?.name}${err?.retryAfterMs !== undefined ? ` (retry after ${err.retryAfterMs} ms)` : ''}`);
  console.error('Codes: upstream_http_400/403 = bad key, model or permission; rate_limited = quota; upstream_unreachable = network.');
  process.exit(1);
}
