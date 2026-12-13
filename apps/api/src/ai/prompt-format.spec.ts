import { dataBlock, escapePromptText, readDataBlocks, unescapePromptText } from './prompt-format';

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
