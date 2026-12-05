// Composition root: config in, ready-to-listen Fastify app out.

import { createAuthenticator } from './auth.js';
import { createGateway } from './gateway.js';
import { createChatHandler } from './handler.js';
import { createVerifier } from './jose-verifier.js';
import { createProvider } from './providers/index.js';
import { createRateLimiter } from './rate_limit.js';
import { buildServer } from './server.js';

export function createApp(config, { log = () => {}, provider } = {}) {
  const gateway = createGateway({
    authenticator: createAuthenticator({ verify: createVerifier(config.auth), log }),
    limiter: createRateLimiter(config.rateLimit),
    handler: createChatHandler({ provider: provider ?? createProvider(config), log }),
  });
  return buildServer({ gateway, log });
}
