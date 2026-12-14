import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as Blockly from 'blockly';
import { javascriptGenerator } from 'blockly/javascript';
import { blockSetContext } from './generator-runtime';

const MODULE_PATH = 'public/assets/modules/wb-blockly/timers.js';
const BLOCKS_DIR = 'public/assets/blocks';

interface TimerModule {
  apiVersion?: number;
  [name: string]: unknown;
}

function loadModule(): TimerModule {
  const source = readFileSync(resolve(MODULE_PATH), 'utf8');
  const exports_: TimerModule = {};

  // Модуль использует только функции wb-rules; при загрузке они не вызываются,
  // поэтому достаточно пустых заглушек.
  new Function(
    'exports',
    'dev',
    'getDevice',
    'defineVirtualDevice',
    'require',
    source,
  )(exports_, {}, () => null, () => ({}), (name: string) => {
    if (name === 'wb-blockly/vdev') {
      return { ensure: () => undefined };
    }
    throw new Error('Неизвестный модуль: ' + name);
  });

  return exports_;
}

describe('wb-blockly/timers module', () => {
  beforeAll(async () => {
    const groups = JSON.parse(
      readFileSync(resolve(BLOCKS_DIR, 'manifest.json'), 'utf8'),
    ) as string[];
    const context = blockSetContext();

    for (const name of groups) {
      const url = pathToFileURL(resolve(BLOCKS_DIR, `${name}.js`)).href;
      const module_ = (await import(/* @vite-ignore */ url)) as {
        register(context: ReturnType<typeof blockSetContext>): void;
      };
      module_.register(context);
    }

    if (!Blockly.Extensions.isRegistered('dynamic_control_menu_extension')) {
      Blockly.Extensions.register(
        'dynamic_control_menu_extension',
        function (this: Blockly.Block) {
          this.inputList[0]?.setVisible(false);
          this.appendDummyInput().appendField(
            new Blockly.FieldTextInput(''),
            'control',
          );
        },
      );
    }

    const blocks = groups.flatMap(
      (name) =>
        JSON.parse(
          readFileSync(resolve(BLOCKS_DIR, `${name}.json`), 'utf8'),
        ).blocks as object[],
    );
    Blockly.defineBlocksWithJsonArray(blocks);
  });

  it('exposes every method the generated code calls', () => {
    const timers = loadModule();

    expect(timers['apiVersion']).toBe(1);

    const workspace = new Blockly.Workspace();
    const variable = workspace
      .getVariableMap()
      .createVariable('fan', 'timer');

    const start = workspace.newBlock('timer_start');
    (start.getField('TIMER') as Blockly.FieldVariable).setValue(
      variable.getId(),
    );
    const duration = workspace.newBlock('timer_duration');
    duration.setFieldValue(5, 'value');
    start.getInput('period')!.connection!.connect(duration.outputConnection!);

    const extend = workspace.newBlock('timer_extend');
    (extend.getField('TIMER') as Blockly.FieldVariable).setValue(
      variable.getId(),
    );
    start.nextConnection!.connect(extend.previousConnection!);

    const stop = workspace.newBlock('timer_stop');
    (stop.getField('TIMER') as Blockly.FieldVariable).setValue(
      variable.getId(),
    );
    extend.nextConnection!.connect(stop.previousConnection!);

    const time = workspace.newBlock('timer_time');
    time.setFieldValue(7, 'hours');

    const code =
      javascriptGenerator.workspaceToCode(workspace) +
      javascriptGenerator.blockToCode(time);

    workspace.dispose();

    const used = new Set(
      [...code.matchAll(/__wbTimers\.(\w+)\(/g)].map((match) => match[1]),
    );

    expect(used.size).toBeGreaterThan(0);
    for (const name of used) {
      expect(typeof timers[name]).toBe('function');
    }
  });
});
