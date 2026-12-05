/**
 * Thrown by providers. Only `code` and `retryAfterMs` ever reach the client;
 * the message is never forwarded or logged.
 */
export class ProviderError extends Error {
  constructor(code, { retryAfterMs } = {}) {
    super(code);
    this.name = 'ProviderError';
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}
