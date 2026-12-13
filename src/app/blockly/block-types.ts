export function findMissingBlockTypes(
  state: unknown,
  isKnown: (type: string) => boolean,
): string[] {
  const types = new Set<string>();

  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== 'object') {
      return;
    }

    const record = value as Record<string, unknown>;
    if (typeof record['type'] === 'string') {
      types.add(record['type']);
    }
    visit(record['block']);
    visit(record['next']);
    visit(record['blocks']);

    const inputs = record['inputs'];
    if (inputs && typeof inputs === 'object') {
      for (const input of Object.values(inputs as Record<string, unknown>)) {
        visit((input as { block?: unknown } | null)?.block);
      }
    }
  };

  visit(state);
  return [...types].filter((type) => !isKnown(type));
}
