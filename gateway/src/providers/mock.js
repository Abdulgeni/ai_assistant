// Development-only provider. Production config must refuse it (G3/G4).

const REPLIES = {
  ar: ['مرحبا! ', 'هذا ', 'رد ', 'تجريبي ', 'من ', 'الخادم.'],
  en: ['Hello! ', 'This ', 'is ', 'a ', 'mock ', 'reply.'],
};

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('aborted'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new Error('aborted'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function createMockProvider({ delayMs = 0 } = {}) {
  return {
    name: 'mock',
    async *stream({ locale, signal }) {
      const words = locale?.toLowerCase().startsWith('ar') ? REPLIES.ar : REPLIES.en;
      yield {
        type: 'sources',
        sources: [
          {
            id: 'mock-1',
            title: 'Mock source',
            uri: 'https://example.com/mock',
            snippet: 'Example source from the mock provider.',
          },
        ],
      };
      for (const text of words) {
        if (delayMs > 0) await delay(delayMs, signal);
        else if (signal?.aborted) return;
        yield { type: 'token', text };
      }
      yield { type: 'done', finishReason: 'stop' };
    },
  };
}
