// Writes a chat stream to a plain Node ServerResponse. Framework-free so it is
// testable without Fastify. Handles three things that are easy to get wrong:
//   - backpressure: never write faster than the client reads
//   - disconnects: a closed connection cancels the stream (and the provider)
//   - no buffering: headers and the first frame go out immediately

/** An AbortSignal that fires if the client goes away before the response ends. */
export function abortOnClose(res) {
  const ac = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) ac.abort();
  });
  return ac.signal;
}

function drained(res) {
  return new Promise((resolve) => {
    const done = () => {
      res.off('drain', done);
      res.off('close', done);
      resolve();
    };
    res.once('drain', done);
    res.once('close', done);
  });
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {{ status?: number, headers?: object, stream: AsyncIterable<string> }} result
 */
export async function writeSse(res, { status = 200, headers, stream }) {
  res.writeHead(status, headers);
  res.socket?.setNoDelay?.(true); // small frames must not wait for Nagle
  try {
    for await (const chunk of stream) {
      if (res.destroyed || res.writableEnded) break; // leaving the loop closes the stream
      if (!res.write(chunk)) await drained(res);
    }
  } catch {
    res.destroy(); // a failing stream must never leave a half-open response
    return;
  }
  if (!res.destroyed && !res.writableEnded) res.end();
}
