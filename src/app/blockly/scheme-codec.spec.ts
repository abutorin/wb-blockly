import {
  RULE_SCHEME_CHUNK_PREFIX,
  RULE_SCHEME_OLD_PREFIX,
  decodeRuleFile,
  encodeRuleFile,
  type RuleScheme,
} from './scheme-codec';

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function chunked(content: string): string {
  const lines: string[] = [];
  for (let index = 0; index < content.length; index += 72) {
    lines.push(`${RULE_SCHEME_CHUNK_PREFIX}${content.slice(index, index + 72)}`);
  }
  return lines.join('\n');
}

describe('scheme-codec', () => {
  const scheme: RuleScheme = {
    version: 1,
    topics: [
      { path: 'wb-adc/V5_0', description: 'Питание \u2028 платы', favorite: true },
    ],
    blocks: { blocks: [{ type: 'rule_changed' }] },
  };

  it('round-trips the scheme without long lines', async () => {
    const content = await encodeRuleFile(scheme, 'defineRule("test", {});\n');

    expect(content.startsWith('defineRule("test", {});')).toBe(true);
    expect(content).toContain(RULE_SCHEME_CHUNK_PREFIX);
    expect(Math.max(...content.split('\n').map((line) => line.length))).toBeLessThanOrEqual(100);
    await expect(decodeRuleFile(content)).resolves.toEqual(scheme);
  });

  it('reads the uncompressed format', async () => {
    const content = `code\n\n${chunked(`plain:${toBase64(JSON.stringify(scheme))}`)}\n`;

    await expect(decodeRuleFile(content)).resolves.toEqual(scheme);
  });

  it('reads the old single-line format', async () => {
    const content = `${RULE_SCHEME_OLD_PREFIX}${toBase64(JSON.stringify(scheme))}\n`;

    await expect(decodeRuleFile(content)).resolves.toEqual(scheme);
  });

  it('returns null for a rule without the scheme marker', async () => {
    await expect(decodeRuleFile('defineRule("manual", {});\n')).resolves.toBeNull();
  });

  it('returns null for a broken marker payload', async () => {
    await expect(
      decodeRuleFile(`${RULE_SCHEME_CHUNK_PREFIX}gzip:not-base64\n`),
    ).resolves.toBeNull();
  });
});
