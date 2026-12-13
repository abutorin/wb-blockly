import {
  isValidBlockName,
  mergeToolbox,
  pairCustomBlockFiles,
} from './custom-blocks';

describe('custom-blocks', () => {
  it('pairs json and js files with the same name', () => {
    const pairs = pairCustomBlockFiles('http://controller/wb-blockly-custom/', [
      { name: 'log-message.json', mtime: 'json-time' },
      { name: 'log-message.js', mtime: 'js-time' },
      { name: 'incomplete.json' },
      { name: 'index.json' },
      { name: 'readme.txt' },
    ]);

    expect(pairs).toEqual([
      {
        name: 'log-message',
        jsonUrl: 'http://controller/wb-blockly-custom/log-message.json',
        jsUrl: 'http://controller/wb-blockly-custom/log-message.js',
        version: 'js-time-json-time',
      },
    ]);
  });

  it('rejects unsafe names', () => {
    expect(isValidBlockName('log-message_2')).toBe(true);
    expect(isValidBlockName('index')).toBe(false);
    expect(isValidBlockName('../escape')).toBe(false);
    expect(isValidBlockName('bad name')).toBe(false);
    expect(isValidBlockName('')).toBe(false);
  });

  it('appends blocks to an existing category and creates a new one', () => {
    const base = {
      kind: 'categoryToolbox',
      contents: [
        { kind: 'category', name: 'Логика', contents: [{ kind: 'block', type: 'controls_if' }] },
      ],
    };

    const merged = mergeToolbox(base, [
      { category: 'Логика', contents: [{ kind: 'block', type: 'custom_log' }] },
      { category: 'Мои блоки', colour: 210, contents: [{ kind: 'block', type: 'custom_log' }] },
    ]) as { contents: Array<{ name: string; contents: unknown[] }> };

    expect(merged.contents).toHaveLength(2);
    expect(merged.contents[0].contents).toEqual([
      { kind: 'block', type: 'controls_if' },
      { kind: 'block', type: 'custom_log' },
    ]);
    expect(merged.contents[1]).toMatchObject({
      kind: 'category',
      name: 'Мои блоки',
      colour: 210,
    });
    expect(base.contents[0].contents).toHaveLength(1);
  });
});
