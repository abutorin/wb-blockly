/**
 * Схема Blockly хранится в том же .js-файле, что и сгенерированный код.
 * В конце файла идёт комментарий из нескольких коротких строк с Base64
 * от сжатой JSON-схемы. Так файл остаётся валидным правилом wb-rules,
 * не содержит очень длинных строк и при этом хранит всё для повторного
 * открытия в визуальном редакторе.
 */
export const RULE_SCHEME_OLD_PREFIX = '// wb-blockly-scheme-v1: ';
export const RULE_SCHEME_CHUNK_PREFIX = '// wb-blockly: ';

const CHUNK_SIZE = 72;
const FORMAT_GZIP = 'gzip:';
const FORMAT_PLAIN = 'plain:';

export interface RuleScheme {
  version: 1;
  topics: unknown[];
  blocks: object;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function textToBase64(value: string): string {
  return bytesToBase64(new TextEncoder().encode(value));
}

function base64ToText(value: string): string {
  return new TextDecoder().decode(base64ToBytes(value));
}

async function gzip(text: string): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') {
    return null;
  }

  try {
    const stream = new Blob([text])
      .stream()
      .pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

async function gunzip(bytes: Uint8Array): Promise<string | null> {
  if (typeof DecompressionStream === 'undefined') {
    return null;
  }

  try {
    const stream = new Blob([bytes as BlobPart])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).text();
  } catch {
    return null;
  }
}

export async function encodeRuleFile(
  scheme: RuleScheme,
  code: string,
): Promise<string> {
  const json = JSON.stringify(scheme);
  const compressed = await gzip(json);
  const payload = compressed
    ? `${FORMAT_GZIP}${bytesToBase64(compressed)}`
    : `${FORMAT_PLAIN}${textToBase64(json)}`;

  const lines: string[] = [];
  for (let index = 0; index < payload.length; index += CHUNK_SIZE) {
    lines.push(
      `${RULE_SCHEME_CHUNK_PREFIX}${payload.slice(index, index + CHUNK_SIZE)}`,
    );
  }

  const header = code.trimEnd();
  return `${header}${header ? '\n\n' : ''}${lines.join('\n')}\n`;
}

export async function decodeRuleFile(content: string): Promise<RuleScheme | null> {
  const lines = content.split('\n');

  const oldLine = lines.find((line) => line.startsWith(RULE_SCHEME_OLD_PREFIX));
  if (oldLine) {
    try {
      const scheme = parseScheme(
        base64ToText(oldLine.slice(RULE_SCHEME_OLD_PREFIX.length).trim()),
      );
      if (scheme) {
        return scheme;
      }
    } catch {
      // повреждённый старый маркер — пробуем новый формат
    }
  }

  const payload = lines
    .filter((line) => line.startsWith(RULE_SCHEME_CHUNK_PREFIX))
    .map((line) => line.slice(RULE_SCHEME_CHUNK_PREFIX.length).trim())
    .join('');

  if (!payload) {
    return null;
  }

  try {
    if (payload.startsWith(FORMAT_GZIP)) {
      const json = await gunzip(
        base64ToBytes(payload.slice(FORMAT_GZIP.length)),
      );
      return json ? parseScheme(json) : null;
    }

    if (payload.startsWith(FORMAT_PLAIN)) {
      return parseScheme(base64ToText(payload.slice(FORMAT_PLAIN.length)));
    }
  } catch {
    return null;
  }

  return null;
}

function parseScheme(json: string): RuleScheme | null {
  try {
    const scheme = JSON.parse(json) as RuleScheme;

    if (
      scheme?.version !== 1 ||
      !Array.isArray(scheme.topics) ||
      typeof scheme.blocks !== 'object' ||
      scheme.blocks === null
    ) {
      return null;
    }

    return scheme;
  } catch {
    return null;
  }
}
