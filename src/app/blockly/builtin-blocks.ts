import type { BlockSetResult } from './block-format';
import { loadBlockPairs, type BlockPair } from './block-loader';

const FALLBACK_GROUPS = [
  'rules',
  'devices',
  'timers',
  'virtual-devices',
  'logic',
  'datetime',
];

const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function builtInBlocksUrl(): string {
  return new URL('assets/blocks/', document.baseURI).toString();
}

async function readManifest(baseUrl: string): Promise<string[]> {
  try {
    const response = await fetch(new URL('manifest.json', baseUrl), {
      cache: 'no-store',
    });
    if (!response.ok) {
      return FALLBACK_GROUPS;
    }

    const data: unknown = await response.json();
    if (!Array.isArray(data)) {
      return FALLBACK_GROUPS;
    }

    const names = data.filter(
      (item): item is string =>
        typeof item === 'string' && NAME_PATTERN.test(item),
    );
    return names.length ? names : FALLBACK_GROUPS;
  } catch {
    return FALLBACK_GROUPS;
  }
}

/**
 * Встроенные блоки лежат парами в assets/blocks и подключаются так же,
 * как пользовательские: список групп берётся из manifest.json.
 */
export async function loadBuiltInBlocks(): Promise<BlockSetResult> {
  const baseUrl = builtInBlocksUrl();
  const names = await readManifest(baseUrl);

  const pairs: BlockPair[] = names.map((name) => ({
    name,
    jsonUrl: new URL(`${name}.json`, baseUrl).toString(),
    jsUrl: new URL(`${name}.js`, baseUrl).toString(),
  }));

  return loadBlockPairs(pairs);
}
