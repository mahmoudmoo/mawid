import { Logger } from '@nestjs/common';

import type { AgentStreamEvent } from '@mawid/shared';

import { SSE_HEADERS, SSE_HEARTBEAT, serializeSseEvent, writeSse } from './sse';

function fakeResponse() {
  const chunks: string[] = [];
  const listeners: (() => void)[] = [];
  const res = {
    writableEnded: false,
    writeHead: jest.fn(),
    flushHeaders: jest.fn(),
    write: jest.fn((chunk: string) => chunks.push(chunk) > 0),
    end: jest.fn(() => {
      res.writableEnded = true;
    }),
    on: jest.fn((_event: 'close', listener: () => void) => listeners.push(listener)),
    off: jest.fn(),
  };
  const close = () => {
    for (const listener of listeners) listener();
  };
  return { res, chunks, close };
}

async function* from(events: AgentStreamEvent[]): AsyncGenerator<AgentStreamEvent> {
  for (const event of events) {
    await Promise.resolve();
    yield event;
  }
}

describe('serializeSseEvent', () => {
  it('writes the event name and single-line JSON data', () => {
    expect(serializeSseEvent({ event: 'token', data: 'a\nb' })).toBe(
      'event: token\ndata: "a\\nb"\n\n',
    );
  });
});

describe('writeSse', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends the stream headers, every event in order, and ends', async () => {
    const { res, chunks } = fakeResponse();
    await writeSse(
      res,
      from([
        { event: 'token', data: 'Hi' },
        { event: 'done', data: { messageId: 'm1' } },
      ]),
      { abort: new AbortController() },
    );
    expect(res.writeHead).toHaveBeenCalledWith(200, SSE_HEADERS);
    expect(res.flushHeaders).toHaveBeenCalled();
    expect(chunks).toEqual([
      'event: token\ndata: "Hi"\n\n',
      'event: done\ndata: {"messageId":"m1"}\n\n',
    ]);
    expect(res.end).toHaveBeenCalledTimes(1);
    expect(res.off).toHaveBeenCalled();
  });

  it('ends with a generic error event when the producer throws', async () => {
    const { res, chunks } = fakeResponse();
    // eslint-disable-next-line require-yield
    async function* failing(): AsyncGenerator<AgentStreamEvent> {
      await Promise.resolve();
      throw new Error('database password is hunter2');
    }
    await writeSse(res, failing(), { abort: new AbortController() });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toContain('"code":"AI_UNAVAILABLE"');
    expect(chunks[0]).not.toContain('hunter2');
    expect(res.end).toHaveBeenCalled();
  });

  it('aborts the producer when the client disconnects, and writes nothing more', async () => {
    const { res, chunks, close } = fakeResponse();
    const abort = new AbortController();
    async function* events(): AsyncGenerator<AgentStreamEvent> {
      yield { event: 'token', data: 'one' };
      close();
      await Promise.resolve();
      yield { event: 'token', data: 'two' };
    }
    await writeSse(res, events(), { abort });
    expect(abort.signal.aborted).toBe(true);
    expect(chunks).toEqual(['event: token\ndata: "one"\n\n']);
  });

  it('keeps an idle stream alive with heartbeat comments', async () => {
    jest.useFakeTimers();
    try {
      const { res, chunks } = fakeResponse();
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      async function* slow(): AsyncGenerator<AgentStreamEvent> {
        await gate;
        yield { event: 'done', data: { messageId: 'm1' } };
      }
      const done = writeSse(res, slow(), { abort: new AbortController(), heartbeatMs: 1000 });
      await jest.advanceTimersByTimeAsync(2500);
      expect(chunks).toEqual([SSE_HEARTBEAT, SSE_HEARTBEAT]);
      release();
      await done;
      expect(chunks.at(-1)).toContain('event: done');
    } finally {
      jest.useRealTimers();
    }
  });
});
