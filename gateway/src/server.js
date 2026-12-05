// Thin Fastify shell: adapts HTTP to the framework-independent gateway.
// Fastify's logger is off, so request bodies can never reach a log.
// There is no compression plugin, so streams are never buffered or encoded.

import Fastify from 'fastify';

import { abortOnClose, writeSse } from './http_stream.js';

export const CHAT_PATH = '/v1/chat/stream';
const BODY_LIMIT_BYTES = 1024 * 1024;

export function buildServer({ gateway, log = () => {} }) {
  const app = Fastify({
    logger: false,
    disableRequestLogging: true,
    bodyLimit: BODY_LIMIT_BYTES,
    connectionTimeout: 0,
  });

  // Generic bodies only: parser errors can quote the offending input.
  app.setErrorHandler((err, _request, reply) => {
    const status =
      Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 500
        ? err.statusCode
        : 500;
    if (status === 500) {
      log({
        event: 'server_error',
        name: typeof err?.name === 'string' ? err.name.slice(0, 64) : 'unknown',
        code: typeof err?.code === 'string' ? err.code.slice(0, 64) : undefined,
      });
    }
    reply.code(status).send({ error: status === 500 ? 'server_error' : 'invalid_request' });
  });
  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send({ error: 'not_found' });
  });

  app.get('/healthz', async () => ({ status: 'ok' }));

  app.post(
    CHAT_PATH,
    {
      // onRequest runs before the body is parsed: callers who fail authentication
      // or the rate limit never get their payload read.
      onRequest: async (request, reply) => {
        const pre = await gateway.preflight(request.headers);
        if (!pre.ok) {
          const { status, headers, body } = pre.response;
          reply.code(status).headers(headers ?? {}).send(body);
          return reply;
        }
        return undefined;
      },
    },
    async (request, reply) => {
      const signal = abortOnClose(reply.raw);
      const result = await gateway.chat({ body: request.body, signal });
      if (!result.stream) return reply.code(result.status).send(result.body);
      reply.hijack();
      await writeSse(reply.raw, result);
      return undefined;
    },
  );

  return app;
}
