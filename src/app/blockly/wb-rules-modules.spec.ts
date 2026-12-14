import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const MODULES_DIR = 'public/assets/modules/wb-blockly';

/**
 * Модули выполняются движком duktape в wb-rules — это ECMAScript 5.1.
 * Node и браузер прощают синтаксис новее (например, запятую перед
 * закрывающей скобкой вызова), а на контроллере файл не загрузится.
 */
describe('wb-rules modules', () => {
  const files = readdirSync(resolve(MODULES_DIR)).filter((name) =>
    name.endsWith('.js'),
  );

  it('are found', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('stick to ECMAScript 5 syntax', () => {
    const problems: string[] = [];

    for (const file of files) {
      const source = readFileSync(resolve(MODULES_DIR, file), 'utf8');

      if (/,\s*\)/.test(source)) {
        problems.push(`${file}: запятая перед закрывающей скобкой`);
      }
      if (/=>/.test(source)) {
        problems.push(`${file}: стрелочная функция`);
      }
      if (/\b(let|const)\s/.test(source)) {
        problems.push(`${file}: let/const`);
      }
      if (/`/.test(source)) {
        problems.push(`${file}: шаблонная строка`);
      }
    }

    expect(problems).toEqual([]);
  });
});
