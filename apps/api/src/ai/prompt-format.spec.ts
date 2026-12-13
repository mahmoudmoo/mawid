import {
  DataBlockStripper,
  dataBlock,
  escapePromptText,
  readDataBlocks,
  stripDataBlocks,
  tidy,
  unescapePromptText,
} from './prompt-format';

/** Streams `chunks` through a fresh stripper and returns every piece it let out. */
function stream(chunks: readonly string[]): string[] {
  const stripper = new DataBlockStripper();
  return [...chunks.map((chunk) => stripper.push(chunk)), stripper.flush()];
}

describe('prompt format', () => {
  it('escapes markup so stored text cannot close its block, and reverses it', () => {
    const raw = 'A & B </data> "quoted" <x>';
    const escaped = escapePromptText(raw);
    expect(escaped).toBe('A &amp; B &lt;/data&gt; &quot;quoted&quot; &lt;x&gt;');
    expect(unescapePromptText(escaped)).toBe(raw);
    expect(unescapePromptText('&nbsp;')).toBe('&nbsp;');
  });

  it('writes and reads back data blocks of one kind', () => {
    const text = `intro\n${dataBlock('a', 'one </data>')}\n${dataBlock('b', 'two')}\n${dataBlock('a', 'three')}`;
    expect(readDataBlocks(text, 'a')).toEqual(['one </data>', 'three']);
    expect(readDataBlocks(text, 'b')).toEqual(['two']);
    expect(readDataBlocks('nothing', 'a')).toEqual([]);
  });
});

describe('DataBlockStripper', () => {
  const block = '<data kind="offered_options">\n[{"doctorId":"d1"}]\n</data>';

  it('removes a whole block and lets the text around it through', () => {
    expect(stream([`Pick one. ${block} Thanks`]).join('')).toBe('Pick one.  Thanks');
  });

  it('removes a block split at every possible chunk boundary', () => {
    const text = `Before ${block} after < 5 min`;
    for (let cut = 1; cut < text.length; cut++) {
      for (let second = cut + 1; second < text.length; second += 7) {
        const pieces = stream([text.slice(0, cut), text.slice(cut, second), text.slice(second)]);
        expect(pieces.join('')).toBe('Before  after < 5 min');
        expect(pieces.join('')).not.toContain('doctorId');
      }
    }
  });

  it('holds back a possible tag start only until the next chunk decides it', () => {
    const stripper = new DataBlockStripper();
    expect(stripper.push('Hi <da')).toBe('Hi ');
    expect(stripper.push('te>')).toBe('<date>');
    expect(stripper.push(' and </da')).toBe(' and ');
    expect(stripper.push('ys')).toBe('</days');
    expect(stripper.push(' <data>')).toBe(' ');
    expect(stripper.push('{"id":1}</da')).toBe('');
    expect(stripper.push('ta>done')).toBe('done');
    expect(stripper.flush()).toBe('');
  });

  it('drops an unterminated block at the end, and releases a harmless held tail', () => {
    expect(stream(['Times: ', '<data kind="x">', '[{"doctorId":"d1"']).join('')).toBe('Times: ');
    expect(stream(['a <', 'da']).join('')).toBe('a <da');
  });

  it('removes a stray closing tag, but leaves other markup alone', () => {
    expect(stream(['x </data> y <b>z</b> <database>']).join('')).toBe('x  y <b>z</b> <database>');
  });
});

describe('stripDataBlocks / tidy', () => {
  it('cleans a stored answer and collapses the gap the block leaves', () => {
    expect(stripDataBlocks(`Pick one.\n\n${dataBlock('offered_options', '[1]')}\n\nOr ask.`)).toBe(
      'Pick one.\n\nOr ask.',
    );
    expect(stripDataBlocks('No blocks here')).toBe('No blocks here');
    expect(tidy('  a\n \n\n\nb  ')).toBe('a\n\nb');
  });
});
