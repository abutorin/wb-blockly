import type { BlockSetResult } from './block-format';
import { loadBlockPair } from './block-loader';

export { mergeToolbox, type ToolboxFragment } from './block-format';

interface FileEntry {
  name: string;
  mtime?: string;
}

export interface CustomBlockPair {
  name: string;
  jsonUrl: string;
  jsUrl: string;
  version?: string;
}

const CUSTOM_BLOCK_DIRS = [
  () => new URL('/wb-blockly-custom/', window.location.origin).toString(),
  () => new URL('custom-blocks/', document.baseURI).toString(),
];

const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function isValidBlockName(name: string): boolean {
  return name !== 'index' && NAME_PATTERN.test(name);
}

export function pairCustomBlockFiles(
  baseUrl: string,
  files: FileEntry[],
): CustomBlockPair[] {
  const pairs = new Map<string, { json?: FileEntry; js?: FileEntry }>();

  for (const file of files) {
    const match = /^(.+)\.(json|js)$/.exec(file.name);
    if (!match) {
      continue;
    }

    const [, name, extension] = match;
    if (!isValidBlockName(name)) {
      continue;
    }

    const pair = pairs.get(name) ?? {};
    if (extension === 'json') {
      pair.json = file;
    } else {
      pair.js = file;
    }
    pairs.set(name, pair);
  }

  return [...pairs.entries()]
    .filter(([, pair]) => pair.json && pair.js)
    .map(([name, pair]) => ({
      name,
      jsonUrl: new URL(`${name}.json`, baseUrl).toString(),
      jsUrl: new URL(`${name}.js`, baseUrl).toString(),
      version: [pair.js?.mtime, pair.json?.mtime].filter(Boolean).join('-'),
    }));
}

async function listFromIndex(baseUrl: string): Promise<FileEntry[] | null> {
  try {
    const response = await fetch(new URL('index.json', baseUrl), {
      cache: 'no-store',
    });
    if (!response.ok) {
      return null;
    }

    const data: unknown = await response.json();
    if (!Array.isArray(data) || !data.every((item) => typeof item === 'string')) {
      return null;
    }

    return data.flatMap((entry) => {
      const name = entry.replace(/\.(json|js)$/i, '');
      return [{ name: `${name}.json` }, { name: `${name}.js` }];
    });
  } catch {
    return null;
  }
}

async function listFromAutoindex(baseUrl: string): Promise<FileEntry[] | null> {
  try {
    const response = await fetch(baseUrl, { cache: 'no-store' });
    if (!response.ok) {
      return null;
    }

    const data: unknown = await response.json();
    if (!Array.isArray(data)) {
      return null;
    }

    return data
      .filter(
        (item): item is { name: string; mtime?: string } =>
          !!item &&
          typeof item === 'object' &&
          typeof (item as { name?: unknown }).name === 'string',
      )
      .map((item) => ({
        name: item.name,
        mtime: typeof item.mtime === 'string' ? item.mtime : undefined,
      }));
  } catch {
    return null;
  }
}

async function discoverCustomBlocks(baseUrl: string): Promise<CustomBlockPair[]> {
  const fromAutoindex = await listFromAutoindex(baseUrl);
  const autoindexPairs = pairCustomBlockFiles(baseUrl, fromAutoindex ?? []);
  if (autoindexPairs.length) {
    return autoindexPairs;
  }

  const fromIndex = await listFromIndex(baseUrl);
  return pairCustomBlockFiles(baseUrl, fromIndex ?? []);
}

async function loadFromDirectory(baseUrl: string): Promise<BlockSetResult> {
  const result: BlockSetResult = { blocks: [], toolbox: [], warnings: [] };

  for (const pair of await discoverCustomBlocks(baseUrl)) {
    try {
      const loaded = await loadBlockPair(pair);
      result.blocks.push(...loaded.blocks);
      result.toolbox.push(...loaded.toolbox);
    } catch (error) {
      result.warnings.push(
        `${pair.name}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  return result;
}

export async function loadCustomBlocks(): Promise<BlockSetResult> {
  const warnings: string[] = [];

  for (const directory of CUSTOM_BLOCK_DIRS) {
    const result = await loadFromDirectory(directory());
    if (result.blocks.length || result.toolbox.length) {
      return { ...result, warnings: [...warnings, ...result.warnings] };
    }
    warnings.push(...result.warnings);
  }

  return { blocks: [], toolbox: [], warnings };
}

let customBlocksPromise: Promise<BlockSetResult> | undefined;

export function loadCustomBlocksOnce(): Promise<BlockSetResult> {
  customBlocksPromise ??= loadCustomBlocks().catch((error: unknown) => {
    customBlocksPromise = undefined;
    throw error;
  });
  return customBlocksPromise;
}
