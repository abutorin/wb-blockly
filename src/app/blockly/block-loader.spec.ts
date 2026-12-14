import { afterEach, vi } from 'vitest';
import { loadBuiltInBlocks } from './builtin-blocks';
import { selectLoadableSets } from './block-loader';

describe('selectLoadableSets', () => {
  it('accepts sets whose requirements are present', () => {
    const result = selectLoadableSets([
      { name: 'devices', requires: [] },
      { name: 'events', requires: ['devices'] },
    ]);

    expect([...result.accepted]).toEqual(['devices', 'events']);
    expect(result.warnings).toEqual([]);
  });

  it('skips a set when a required neighbour is missing', () => {
    const result = selectLoadableSets([
      { name: 'events', requires: ['devices'] },
    ]);

    expect([...result.accepted]).toEqual([]);
    expect(result.warnings).toEqual([
      'events: пропущен — нет набора devices',
    ]);
  });

  it('skips dependents of a skipped set', () => {
    const result = selectLoadableSets([
      { name: 'a', requires: ['b'] },
      { name: 'b', requires: ['c'] },
    ]);

    expect([...result.accepted]).toEqual([]);
    expect(result.warnings).toHaveLength(2);
  });

  it('treats sets loaded earlier as available', () => {
    const result = selectLoadableSets(
      [{ name: 'events', requires: ['devices'] }],
      ['devices'],
    );

    expect([...result.accepted]).toEqual(['events']);
    expect(result.warnings).toEqual([]);
  });
});

describe('loadBuiltInBlocks', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports a warning when the manifest is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));

    const result = await loadBuiltInBlocks('https://example.test/assets/blocks/');

    expect(result.blocks).toEqual([]);
    expect(result.warnings).toEqual([
      'assets/blocks/manifest.json: не удалось получить список наборов блоков',
    ]);
  });
});
