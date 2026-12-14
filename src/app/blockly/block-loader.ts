import {
  BLOCK_SET_API_VERSION,
  isBlockDefinition,
  normalizeToolbox,
  parseRequires,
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

export interface SetRequirements {
  name: string;
  requires: string[];
}

/**
 * Отбирает наборы, у которых есть все обязательные соседи из `requires`.
 * Недостающие и уже отклонённые соседи дают предупреждение и пропуск набора.
 */
export function selectLoadableSets(
  sets: SetRequirements[],
  known: Iterable<string> = [],
): { accepted: Set<string>; warnings: string[] } {
  const available = new Set(known);
  for (const set of sets) {
    available.add(set.name);
  }

  const rejected = new Set<string>();
  const warnings: string[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const set of sets) {
      if (rejected.has(set.name)) {
        continue;
      }
      const missing = set.requires.filter(
        (name) => !available.has(name) || rejected.has(name),
      );
      if (missing.length === 0) {
        continue;
      }
      rejected.add(set.name);
      warnings.push(
        `${set.name}: пропущен — нет набора ${missing.join(', ')}`,
      );
      changed = true;
    }
  }

  const accepted = new Set(
    sets.map((set) => set.name).filter((name) => !rejected.has(name)),
  );
  return { accepted, warnings };
}

interface BlockModule {
  register?: (context: BlockSetContext) => void | Promise<void>;
}

interface LoadedPair {
  pair: BlockPair;
  result: BlockSetResult;
  requires: string[];
}

const loadedSetNames = new Set<string>();

/** Имена наборов, успешно загруженных в этой сессии. */
export function loadedBlockSetNames(): ReadonlySet<string> {
  return loadedSetNames;
}

/**
 * Загружает пару <имя>.js + <имя>.json: сначала выполняется register()
 * (генераторы, расширения, мутаторы), затем читаются описания блоков.
 * Один и тот же путь используется для встроенных и пользовательских блоков.
 */
async function loadBlockPair(pair: BlockPair): Promise<LoadedPair> {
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
    pair,
    result: {
      blocks,
      toolbox: normalizeToolbox(definition, blocks),
      warnings: [],
    },
    requires: parseRequires(definition.requires),
  };
}

/**
 * Загружает наборы и проверяет их зависимости: набор, которому не хватает
 * обязательного соседа из поля `requires`, пропускается с предупреждением.
 */
export async function loadBlockPairs(
  pairs: BlockPair[],
): Promise<BlockSetResult> {
  const warnings: string[] = [];
  const loaded: LoadedPair[] = [];

  for (const pair of pairs) {
    try {
      loaded.push(await loadBlockPair(pair));
    } catch (error) {
      warnings.push(
        `${pair.name}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const selection = selectLoadableSets(
    loaded.map((item) => ({
      name: item.pair.name,
      requires: item.requires,
    })),
    loadedSetNames,
  );
  warnings.push(...selection.warnings);

  const result: BlockSetResult = { blocks: [], toolbox: [], warnings };
  for (const item of loaded) {
    if (!selection.accepted.has(item.pair.name)) {
      continue;
    }
    result.blocks.push(...item.result.blocks);
    result.toolbox.push(...item.result.toolbox);
    loadedSetNames.add(item.pair.name);
  }

  return result;
}
