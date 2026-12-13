import {
  BLOCK_SET_API_VERSION,
  isBlockDefinition,
  normalizeToolbox,
  type BlockSetFile,
  type BlockSetResult,
} from './block-format';
import { blockSetContext, type BlockSetContext } from './generator-runtime';

export interface BlockPair {
  name: string;
  jsonUrl: string;
  jsUrl: string;
  version?: string;
}

interface BlockModule {
  register?: (context: BlockSetContext) => void | Promise<void>;
}

/**
 * Загружает пару <имя>.js + <имя>.json: сначала выполняется register()
 * (генераторы, расширения, мутаторы), затем читаются описания блоков.
 * Один и тот же путь используется для встроенных и пользовательских блоков.
 */
export async function loadBlockPair(pair: BlockPair): Promise<BlockSetResult> {
  const query = pair.version
    ? `?v=${encodeURIComponent(pair.version)}`
    : `?v=${Date.now()}`;

  const module = (await import(
    /* @vite-ignore */ `${pair.jsUrl}${query}`
  )) as BlockModule;
  await module.register?.(blockSetContext());

  const response = await fetch(`${pair.jsonUrl}${query}`, {
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`не удалось загрузить ${pair.name}.json`);
  }

  const definition = (await response.json()) as BlockSetFile;
  if (
    definition.apiVersion !== BLOCK_SET_API_VERSION ||
    !Array.isArray(definition.blocks)
  ) {
    throw new Error(`неверный формат ${pair.name}.json`);
  }

  const blocks = definition.blocks.filter(isBlockDefinition);
  return {
    blocks,
    toolbox: normalizeToolbox(definition, blocks),
    warnings: [],
  };
}

export async function loadBlockPairs(
  pairs: BlockPair[],
): Promise<BlockSetResult> {
  const result: BlockSetResult = { blocks: [], toolbox: [], warnings: [] };

  for (const pair of pairs) {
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
