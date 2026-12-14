import type { BlockSetResult } from './block-format';
import { loadBlockPairs, type BlockPair } from './block-loader';

const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const MANIFEST_WARNING =
  'assets/blocks/manifest.json: не удалось получить список наборов блоков';

export function builtInBlocksUrl(): string {
  return new URL('assets/blocks/', document.baseURI).toString();
}

async function readManifest(baseUrl: string): Promise<string[] | null> {
  try {
    const response = await fetch(new URL('manifest.json', baseUrl), {
      cache: 'no-store',
    });
    if (!response.ok) {
      return null;
    }

    const data: unknown = await response.json();
    if (!Array.isArray(data)) {
      return null;
    }

    const names = data.filter(
      (item): item is string =>
        typeof item === 'string' && NAME_PATTERN.test(item),
    );
    return names.length ? names : null;
  } catch {
    return null;
  }
}

/**
 * Встроенные блоки лежат парами в assets/blocks и подключаются так же,
 * как пользовательские: список групп задаёт только manifest.json.
 */
export async function loadBuiltInBlocks(
  baseUrl: string = builtInBlocksUrl(),
): Promise<BlockSetResult> {
  const names = await readManifest(baseUrl);
  if (!names) {
    return { blocks: [], toolbox: [], warnings: [MANIFEST_WARNING] };
  }

  const pairs: BlockPair[] = names.map((name) => ({
    name,
    jsonUrl: new URL(`${name}.json`, baseUrl).toString(),
    jsUrl: new URL(`${name}.js`, baseUrl).toString(),
  }));

  return loadBlockPairs(pairs);
}
