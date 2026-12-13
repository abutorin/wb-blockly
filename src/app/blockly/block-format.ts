export interface ToolboxFragment {
  category: string;
  colour?: string | number;
  contents: unknown[];
}

export interface BlockSetFile {
  apiVersion?: number;
  blocks?: unknown;
  toolbox?: unknown;
}

export interface BlockSetResult {
  blocks: Record<string, unknown>[];
  toolbox: ToolboxFragment[];
  warnings: string[];
}

interface ToolboxCategory {
  kind: string;
  name: string;
  colour?: string | number;
  contents?: unknown[];
}

export const BLOCK_SET_API_VERSION = 1;

export function isBlockDefinition(value: unknown): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as { type?: unknown }).type === 'string'
  );
}

export function normalizeToolbox(
  definition: BlockSetFile,
  blocks: Record<string, unknown>[],
): ToolboxFragment[] {
  const raw = definition.toolbox;
  const fragments = Array.isArray(raw) ? raw : raw ? [raw] : [];

  const normalized = fragments
    .map((fragment): ToolboxFragment | null => {
      if (!fragment || typeof fragment !== 'object') {
        return null;
      }

      const item = fragment as {
        kind?: string;
        name?: string;
        category?: string;
        colour?: string | number;
        contents?: unknown;
      };

      const category = item.kind === 'category' ? item.name : item.category;
      if (!category || !Array.isArray(item.contents)) {
        return null;
      }

      return {
        category: String(category),
        colour: item.colour,
        contents: item.contents,
      };
    })
    .filter((fragment): fragment is ToolboxFragment => !!fragment);

  if (normalized.length) {
    return normalized;
  }

  if (!blocks.length) {
    return [];
  }

  return [
    {
      category: 'Пользовательские блоки',
      colour: 260,
      contents: blocks.map((block) => ({
        kind: 'block',
        type: block['type'],
      })),
    },
  ];
}

export function mergeToolbox(
  base: unknown,
  fragments: ToolboxFragment[],
): unknown {
  const toolbox = JSON.parse(JSON.stringify(base)) as {
    contents?: unknown[];
  };

  if (!Array.isArray(toolbox.contents)) {
    toolbox.contents = [];
  }

  for (const fragment of fragments) {
    let category = toolbox.contents.find(
      (item) =>
        !!item &&
        typeof item === 'object' &&
        (item as { kind?: string; name?: string }).kind === 'category' &&
        (item as { name?: string }).name === fragment.category,
    ) as ToolboxCategory | undefined;

    if (!category) {
      category = {
        kind: 'category',
        name: fragment.category,
        colour: fragment.colour ?? 260,
        contents: [],
      };
      toolbox.contents.push(category);
    }

    if (!Array.isArray(category.contents)) {
      category.contents = [];
    }
    category.contents.push(...fragment.contents);
  }

  return toolbox;
}
