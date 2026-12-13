import { Logger } from '@nestjs/common';

import type { AgentStreamEvent } from '@mawid/shared';

/** A comment line every 15 s keeps proxies from closing an idle stream. */
export const SSE_HEARTBEAT_MS = 15_000;
export const SSE_HEARTBEAT = ': ping\n\n';

/**
 * Response headers of the chat stream.
 *
 * - `no-transform` stops intermediaries from compressing (and so buffering) the stream.
 * - `X-Accel-Buffering: no` turns off response buffering in nginx-style proxies.
 * - `no-cache`: an answer is personal and never reused.
 */
export const SSE_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  'X-Accel-Buffering': 'no',
};

/** One event in the `text/event-stream` wire format (JSON data on a single line). */
export function serializeSseEvent(event: AgentStreamEvent): string {
  return `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
}

/** The parts of a Node/Express response the writer uses. */
export interface SseResponse {
  writeHead(status: number, headers: Record<string, string>): unknown;
  flushHeaders(): void;
  write(chunk: string): boolean;
  end(): unknown;
  on(event: 'close', listener: () => void): unknown;
  off(event: 'close', listener: () => void): unknown;
  readonly writableEnded: boolean;
}

export interface WriteSseOptions {
  /** Aborted when the client goes away, which stops the model and the tool loop. */
  abort: AbortController;
  heartbeatMs?: number;
}

const logger = new Logger('AgentSse');

/**
 * Streams chat events as Server-Sent Events, each written as soon as it is produced so tokens
 * reach the app while the model is still generating. A client disconnect aborts the producer (no
 * tokens are paid for that nobody reads). An unexpected error ends the stream with a generic
 * `error` event; details stay in the server log.
 */
export async function writeSse(
  res: SseResponse,
  events: AsyncIterable<AgentStreamEvent>,
  options: WriteSseOptions,
): Promise<void> {
  const { abort } = options;
  const onClose = (): void => {
    if (!res.writableEnded) abort.abort(new Error('Client disconnected'));
  };
  res.on('close', onClose);
  res.writeHead(200, { ...SSE_HEADERS });
  res.flushHeaders();
  const heartbeat = setInterval(() => {
    res.write(SSE_HEARTBEAT);
  }, options.heartbeatMs ?? SSE_HEARTBEAT_MS);

  try {
    for await (const event of events) {
      if (abort.signal.aborted) break;
      res.write(serializeSseEvent(event));
    }
  } catch (error) {
    if (!abort.signal.aborted) {
      logger.error({ err: error }, 'Agent stream failed');
      res.write(
        serializeSseEvent({
          event: 'error',
          data: { code: 'AI_UNAVAILABLE', message: 'The assistant is unavailable right now.' },
        }),
      );
    }
  } finally {
    clearInterval(heartbeat);
    res.off('close', onClose);
    if (!res.writableEnded) res.end();
  }
}
