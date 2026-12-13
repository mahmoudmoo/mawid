import { readSseData } from './sse-reader';

async function* bytes(...chunks: string[]): AsyncGenerator<Uint8Array> {
  for (const chunk of chunks) {
    await Promise.resolve();
    yield new TextEncoder().encode(chunk);
  }
}

async function collect(body: AsyncIterable<Uint8Array>): Promise<string[]> {
  const all: string[] = [];
  for await (const data of readSseData(body)) all.push(data);
  return all;
}

describe('readSseData', () => {
  it('yields the data of each event across chunk boundaries and CRLF', async () => {
    await expect(
      collect(
        bytes(
          'data: {"a":',
          '1}\r\n\r\n: comment\n\nevent: x\ndata: two\ndata: lines\n\n',
          'data: last',
        ),
      ),
    ).resolves.toEqual(['{"a":1}', 'two\nlines', 'last']);
  });

  it('yields nothing for an empty body', async () => {
    await expect(collect(bytes())).resolves.toEqual([]);
  });
});
