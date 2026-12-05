import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { KNOWN_PROVIDERS } from './providers/index.js';

const log = (entry) => {
  process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), ...entry })}\n`);
};

const loaded = loadConfig(process.env, { knownProviders: KNOWN_PROVIDERS });
if (!loaded.ok) {
  for (const e of loaded.errors) process.stderr.write(`config error: ${e}\n`);
  process.exit(1);
}
const { config } = loaded;

const app = createApp(config, { log });
await app.listen({ port: config.port, host: config.host });
log({
  event: 'listening',
  host: config.host,
  port: config.port,
  production: config.production,
  auth: config.auth.mode,
  provider: config.provider,
});
if (!config.production && (config.auth.mode === 'hs256' || config.provider === 'mock')) {
  log({ event: 'dev_mode', note: 'hs256 and the mock provider are refused in production' });
}

let closing = false;
function shutdown(signal) {
  if (closing) return;
  closing = true;
  log({ event: 'shutdown', signal });
  app.server.closeIdleConnections?.();
  setTimeout(() => app.server.closeAllConnections?.(), 10_000).unref();
  app.close().then(
    () => process.exit(0),
    () => process.exit(1),
  );
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
