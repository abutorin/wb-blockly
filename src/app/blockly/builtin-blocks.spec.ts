import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as Blockly from 'blockly';
import { Order, javascriptGenerator } from 'blockly/javascript';
import { blockSetContext } from './generator-runtime';

const BLOCKS_DIR = 'public/assets/blocks';

interface Definition {
  apiVersion: number;
  blocks: object[];
  toolbox: { category: string };
}

const groups = JSON.parse(
  readFileSync(resolve(BLOCKS_DIR, 'manifest.json'), 'utf8'),
) as string[];

const definitions = groups.map(
  (name) =>
    JSON.parse(
      readFileSync(resolve(BLOCKS_DIR, `${name}.json`), 'utf8'),
    ) as Definition,
);

const allBlocks = definitions.flatMap((definition) => definition.blocks);

describe('built-in blocks', () => {
  beforeAll(async () => {
    const context = blockSetContext();
    for (const name of groups) {
      const url = pathToFileURL(resolve(BLOCKS_DIR, `${name}.js`)).href;
      const module = (await import(/* @vite-ignore */ url)) as {
        register(context: ReturnType<typeof blockSetContext>): void;
      };
      module.register(context);
    }

    if (!Blockly.Extensions.isRegistered('dynamic_control_menu_extension')) {
      // В редакторе это расширение строит список топиков; для тестов достаточно
      // поля с тем же именем, что использует генератор.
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

    Blockly.defineBlocksWithJsonArray(allBlocks);
  });

  it('ships every group with a manifest and a toolbox category', () => {
    expect(groups).toEqual([
      'rules',
      'devices',
      'timers',
      'virtual-devices',
      'logic',
      'datetime',
      'raw-code',
      'math',
    ]);
    expect(definitions.map((definition) => definition.toolbox.category)).toEqual([
      'Правила',
      'Устройства',
      'Таймеры',
      'Виртуальные устройства',
      'Логика',
      'Дата и время',
      'JS-код',
      'Математика',
    ]);
    expect(allBlocks).toHaveLength(36);
  });

  it('reads a device control value', () => {
    const workspace = new Blockly.Workspace();

    const valueBlock = workspace.newBlock('devicecontrol');
    valueBlock.setFieldValue('wb-w1/28-00000eb85547', 'control');

    const getBlock = workspace.newBlock('devicecontrol_get');
    getBlock
      .getInput('deviceControl')!
      .connection!.connect(valueBlock.outputConnection!);

    expect(javascriptGenerator.workspaceToCode(workspace)).toContain(
      'dev["wb-w1/28-00000eb85547"]',
    );

    workspace.dispose();
  });

  it('generates an empty string value for the text control', () => {
    const workspace = new Blockly.Workspace();
    const block = workspace.newBlock('virtualdevicecontroltext');
    (block.getField('name') as Blockly.FieldTextInput).setValue('my_text');

    const code = javascriptGenerator.blockToCode(block) as string;

    expect(code).toContain('type: "text"');
    expect(code).toContain('value: ""');
    expect(code).not.toContain('null');

    workspace.dispose();
  });

  it('generates valid code for the delta event virtual device', () => {
    const workspace = new Blockly.Workspace();
    const rule = workspace.newBlock('rule_changed');
    (rule.getField('rule_name') as Blockly.FieldTextInput).setValue('co2_alarm');

    const event = workspace.newBlock('event_with_delta');
    const eventControl = workspace.newBlock('devicecontrol');
    eventControl.setFieldValue('wb-msw-v4_31/CO2', 'control');
    event
      .getInput('deviceControl')!
      .connection!.connect(eventControl.outputConnection!);
    rule.getInput('event')!.connection!.connect(event.outputConnection!);

    const action = workspace.newBlock('action_turn_on');
    const actionControl = workspace.newBlock('devicecontrol');
    actionControl.setFieldValue('buzzer/enabled', 'control');
    action
      .getInput('deviceControl')!
      .connection!.connect(actionControl.outputConnection!);
    rule.getInput('action')!.connection!.connect(action.previousConnection!);

    const code = javascriptGenerator.workspaceToCode(workspace);

    expect(code).toContain('defineVirtualDevice("rule_validation_values"');
    expect(code).toContain('validation_device.addControl("co2_alarm", {');
    expect(code).toContain('value: 0\n});');
    expect(code).not.toContain('co2_alarmvalidation_device');
    expect(code).toContain('defineRule("co2_alarm"');
    expect(() => new Function(code)).not.toThrow();

    workspace.dispose();
  });

  it('registers the code field and the edit button', () => {
    const workspace = new Blockly.Workspace();
    const block = workspace.newBlock('raw_statement');

    const field = block.getField('CODE');
    expect(field).toBeInstanceOf(Blockly.FieldTextInput);
    expect(block.getField('EDIT')).toBeInstanceOf(Blockly.FieldImage);

    workspace.dispose();
  });

  it('shows a short preview while keeping the full code', () => {
    const workspace = new Blockly.Workspace();
    const block = workspace.newBlock('raw_statement');
    const code =
      'var ps = new PersistentStorage("storage", {global: true});\nps["k"] = 42;';
    block.setFieldValue(code, 'CODE');

    const field = block.getField('CODE')!;

    expect(field.getValue()).toBe(code);
    expect(field.getText()).toContain('…');
    expect(field.getText().length).toBeLessThan(60);
    expect(field.getText()).not.toContain('\n');

    workspace.dispose();
  });

  it('shows a placeholder for empty code', () => {
    const workspace = new Blockly.Workspace();
    const block = workspace.newBlock('raw_expression');

    expect(block.getField('CODE')!.getText()).toBe('пусто');

    workspace.dispose();
  });

  it('inserts raw statement code as is', () => {
    const workspace = new Blockly.Workspace();
    const block = workspace.newBlock('raw_statement');
    block.setFieldValue(
      'var ps = new PersistentStorage("s", {global: true});\nps["k"] = 1;  ',
      'CODE',
    );

    const code = javascriptGenerator.blockToCode(block) as string;

    expect(code).toBe(
      'var ps = new PersistentStorage("s", {global: true});\nps["k"] = 1;\n',
    );

    workspace.dispose();
  });

  it('omits empty raw statements', () => {
    const workspace = new Blockly.Workspace();
    const block = workspace.newBlock('raw_statement');
    block.setFieldValue('   \n\n', 'CODE');

    expect(javascriptGenerator.blockToCode(block)).toBe('');

    workspace.dispose();
  });

  it('returns raw expressions with the lowest precedence', () => {
    const workspace = new Blockly.Workspace();
    const block = workspace.newBlock('raw_expression');
    block.setFieldValue('  dev["a/b"] || 0  ', 'CODE');

    const [code, order] = javascriptGenerator.blockToCode(block) as [
      string,
      number,
    ];

    expect(code).toBe('dev["a/b"] || 0');
    expect(order).toBe(Order.NONE);

    workspace.dispose();
  });

  it('keeps raw code inside the generated rule', () => {
    const workspace = new Blockly.Workspace();
    const rule = workspace.newBlock('rule_changed');
    (rule.getField('rule_name') as Blockly.FieldTextInput).setValue('raw_rule');

    const event = workspace.newBlock('event');
    const control = workspace.newBlock('devicecontrol');
    control.setFieldValue('room/temp', 'control');
    event
      .getInput('deviceControl')!
      .connection!.connect(control.outputConnection!);
    rule.getInput('event')!.connection!.connect(event.outputConnection!);

    const raw = workspace.newBlock('raw_statement');
    raw.setFieldValue('log("t={}", dev["room/temp"]);', 'CODE');
    rule.getInput('action')!.connection!.connect(raw.previousConnection!);

    const code = javascriptGenerator.workspaceToCode(workspace);

    expect(code).toContain('defineRule("raw_rule"');
    expect(code).toContain('      log("t={}", dev["room/temp"]);');
    expect(() => new Function(code)).not.toThrow();

    workspace.dispose();
  });

  it('takes the maximum and minimum of the connected values', () => {
    const workspace = new Blockly.Workspace();

    const maxBlock = workspace.newBlock('math_max');
    const first = workspace.newBlock('math_number');
    (first.getField('NUM') as Blockly.FieldNumber).setValue(4);
    const second = workspace.newBlock('math_number');
    (second.getField('NUM') as Blockly.FieldNumber).setValue(9);
    maxBlock.getInput('item1')!.connection!.connect(first.outputConnection!);
    maxBlock.getInput('item2')!.connection!.connect(second.outputConnection!);

    const [code, order] = javascriptGenerator.blockToCode(maxBlock) as [
      string,
      number,
    ];

    expect(code).toBe('Math.max(4, 9)');
    expect(order).toBe(Order.FUNCTION_CALL);

    const minBlock = workspace.newBlock('math_min');
    const a = workspace.newBlock('math_number');
    (a.getField('NUM') as Blockly.FieldNumber).setValue(4);
    const b = workspace.newBlock('math_number');
    (b.getField('NUM') as Blockly.FieldNumber).setValue(9);
    minBlock.getInput('item1')!.connection!.connect(a.outputConnection!);
    minBlock.getInput('item2')!.connection!.connect(b.outputConnection!);

    expect(javascriptGenerator.blockToCode(minBlock)).toEqual([
      'Math.min(4, 9)',
      Order.FUNCTION_CALL,
    ]);

    workspace.dispose();
  });

  it('skips empty inputs of the max block', () => {
    const workspace = new Blockly.Workspace();
    const block = workspace.newBlock('math_max');
    const value = workspace.newBlock('math_number');
    (value.getField('NUM') as Blockly.FieldNumber).setValue(7);
    block.getInput('item2')!.connection!.connect(value.outputConnection!);

    expect(javascriptGenerator.blockToCode(block)).toEqual([
      'Math.max(7)',
      Order.FUNCTION_CALL,
    ]);

    workspace.dispose();
  });

  it('grows the max block with the shared mutator', () => {
    const workspace = new Blockly.Workspace();
    const block = workspace.newBlock('math_max') as Blockly.Block & {
      plus(): void;
      minus(): void;
      itemCount_: number;
    };

    expect(block.getInput('item3')).toBeFalsy();

    block.plus();
    expect(block.itemCount_).toBe(1);
    expect(block.getInput('item3')).toBeTruthy();

    const extra = workspace.newBlock('math_number');
    (extra.getField('NUM') as Blockly.FieldNumber).setValue(2);
    block.getInput('item3')!.connection!.connect(extra.outputConnection!);

    expect(javascriptGenerator.blockToCode(block)).toEqual([
      'Math.max(2)',
      Order.FUNCTION_CALL,
    ]);

    block.minus();
    expect(block.getInput('item3')).toBeFalsy();

    workspace.dispose();
  });

  it('keeps Boolean inputs in the AND block after growing it', () => {
    const workspace = new Blockly.Workspace();
    const block = workspace.newBlock('logic_list_and') as Blockly.Block & {
      plus(): void;
      itemCount_: number;
    };

    block.plus();

    const check = block.getInput('item3')!.connection!.getCheck();
    expect(check).toEqual(['Boolean']);

    workspace.dispose();
  });

  it('scales the period to milliseconds', () => {
    const workspace = new Blockly.Workspace();
    const block = workspace.newBlock('action_turn_on_period');
    block.setFieldValue('sec', 'period_units');

    const control = workspace.newBlock('devicecontrol');
    control.setFieldValue('buzzer/enabled', 'control');
    block
      .getInput('deviceControl')!
      .connection!.connect(control.outputConnection!);

    const period = workspace.newBlock('math_number');
    (period.getField('NUM') as Blockly.FieldNumber).setValue(5);
    block.getInput('period')!.connection!.connect(period.outputConnection!);

    const code = javascriptGenerator.blockToCode(block) as string;

    expect(code).toContain('}, (5)*1000);');

    workspace.dispose();
  });

  describe('topic aliases', () => {
    function aliasVariable(workspace: Blockly.Workspace, name: string) {
      return workspace.getVariableMap().createVariable(name, 'topic');
    }

    function defineAlias(
      workspace: Blockly.Workspace,
      variable: { getId(): string },
      topic: string,
    ) {
      const define = workspace.newBlock('topic_alias_define');
      (define.getField('TOPIC') as Blockly.FieldVariable).setValue(
        variable.getId(),
      );
      const control = workspace.newBlock('devicecontrol');
      control.setFieldValue(topic, 'control');
      define
        .getInput('topic')!
        .connection!.connect(control.outputConnection!);
      return define;
    }

    function useAlias(
      workspace: Blockly.Workspace,
      variable: { getName(): string },
    ) {
      const alias = workspace.newBlock('devicecontrol');
      alias.setFieldValue('@alias:' + variable.getName(), 'control');
      const read = workspace.newBlock('devicecontrol_get');
      read
        .getInput('deviceControl')!
        .connection!.connect(alias.outputConnection!);
      return read;
    }

    it('keeps aliases in a dictionary and references it', () => {
      const workspace = new Blockly.Workspace();
      const light = aliasVariable(workspace, 'свет в туалете');
      defineAlias(workspace, light, 'туалет/свет');
      useAlias(workspace, light);
      useAlias(workspace, light);

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toContain('var __wbAliases = {');
      expect(code).toContain('svet_v_tualete: "туалет/свет"');
      expect(code.match(/dev\[__wbAliases\.svet_v_tualete\]/g)).toHaveLength(
        2,
      );
      expect(code).not.toContain('dev["туалет/свет"]');

      workspace.dispose();
    });

    it('writes the topic into the dictionary only', () => {
      const workspace = new Blockly.Workspace();
      const light = aliasVariable(workspace, 'свет');
      defineAlias(workspace, light, 'туалет/свет');
      useAlias(workspace, light);

      const define = workspace
        .getTopBlocks(false)
        .find((block) => block.type === 'topic_alias_define')!;
      const control = define.getInputTargetBlock('topic')!;
      control.setFieldValue('санузел/свет', 'control');

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code.match(/санузел\/свет/g)).toHaveLength(1);
      expect(code.match(/туалет\/свет/g)).toBeNull();

      workspace.dispose();
    });

    it('does not declare aliases as JS variables', () => {
      const workspace = new Blockly.Workspace();
      const light = aliasVariable(workspace, 'свет в туалете');
      defineAlias(workspace, light, 'туалет/свет');
      useAlias(workspace, light);

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).not.toContain('D0_');
      expect(code).not.toContain('var s');

      workspace.dispose();
    });

    it('falls back to an empty topic when the alias is not defined', () => {
      const workspace = new Blockly.Workspace();
      const light = aliasVariable(workspace, 'свет');
      useAlias(workspace, light);

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toContain('dev[""]');
      expect(code).not.toContain('__wbAliases');

      workspace.dispose();
    });
  });

  describe('named timers', () => {
    function timerVariable(
      workspace: Blockly.Workspace,
      name: string,
    ): Blockly.IVariableModel<Blockly.IVariableState> {
      return workspace.getVariableMap().createVariable(name, 'timer');
    }

    function attachTimer(block: Blockly.Block, variable: { getId(): string }) {
      (block.getField('TIMER') as Blockly.FieldVariable).setValue(
        variable.getId(),
      );
    }

    function attachDuration(
      workspace: Blockly.Workspace,
      block: Blockly.Block,
      input: string,
      value: number,
      units: string,
    ) {
      const duration = workspace.newBlock('timer_duration');
      duration.setFieldValue(value, 'value');
      duration.setFieldValue(units, 'units');
      block.getInput(input)!.connection!.connect(duration.outputConnection!);
    }

    function attachNumber(
      workspace: Blockly.Workspace,
      block: Blockly.Block,
      input: string,
      value: number,
    ) {
      const number = workspace.newBlock('math_number');
      (number.getField('NUM') as Blockly.FieldNumber).setValue(value);
      block.getInput(input)!.connection!.connect(number.outputConnection!);
    }

    it('creates a virtual device and a tick rule for a named timer', () => {
      const workspace = new Blockly.Workspace();
      const fan = timerVariable(workspace, 'вентилятор');

      const start = workspace.newBlock('timer_start');
      attachTimer(start, fan);
      attachDuration(workspace, start, 'period', 5, 'min');

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toContain('var __wbTimers = require("wb-blockly/timers");');
      expect(code).toContain('"timer_ventilyator": "вентилятор"');
      
      
      expect(code).toContain('__wbTimers.start("timer_ventilyator", (5)*60);');
      expect(code).toContain('defineRule("__wb_timers_tick"');
      expect(code).toContain('cron("@every 1s")');
      expect(code).toContain('__wbTimers.tick(__wbTimerHandlers);');
      expect(code).toContain('function __wbTimerFire_timer_ventilyator()');
      expect(() => new Function(code)).not.toThrow();

      workspace.dispose();
    });

    it('does not declare named timers as JS variables', () => {
      const workspace = new Blockly.Workspace();
      const fan = timerVariable(workspace, 'вентилятор');

      const stop = workspace.newBlock('timer_stop');
      attachTimer(stop, fan);

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).not.toContain('var _D0');
      expect(code).not.toContain('var таймер');
      expect(code).not.toContain('var вентилятор');

      workspace.dispose();
    });

    it('runs the actions of the fire block when the timer expires', () => {
      const workspace = new Blockly.Workspace();
      const fan = timerVariable(workspace, 'fan');

      const fire = workspace.newBlock('timer_fire');
      attachTimer(fire, fan);

      const action = workspace.newBlock('action_turn_on');
      const control = workspace.newBlock('devicecontrol');
      control.setFieldValue('buzzer/enabled', 'control');
      action
        .getInput('deviceControl')!
        .connection!.connect(control.outputConnection!);
      fire.getInput('action')!.connection!.connect(action.previousConnection!);

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toMatch(
        /function __wbTimerFire_timer_fan\(\) \{\s+dev\["buzzer\/enabled"\]=true;/,
      );

      workspace.dispose();
    });

    it('stops and extends a named timer', () => {
      const workspace = new Blockly.Workspace();
      const fan = timerVariable(workspace, 'fan');

      const stop = workspace.newBlock('timer_stop');
      attachTimer(stop, fan);

      const extend = workspace.newBlock('timer_extend');
      attachTimer(extend, fan);
      stop.nextConnection!.connect(extend.previousConnection!);

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toContain('__wbTimers.stop("timer_fan");');
      expect(code).toContain('__wbTimers.extend("timer_fan");');

      workspace.dispose();
    });

    it('sets a named timer to a time of day', () => {
      const workspace = new Blockly.Workspace();
      const fan = timerVariable(workspace, 'fan');

      const start = workspace.newBlock('timer_start');
      attachTimer(start, fan);

      const time = workspace.newBlock('timer_time');
      time.setFieldValue(7, 'hours');
      time.setFieldValue(30, 'minutes');
      start.getInput('period')!.connection!.connect(time.outputConnection!);

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toContain(
        '__wbTimers.start("timer_fan", __wbTimers.timeOfDay(7, 30));',
      );
      expect(code).toContain('var __wbTimers = require("wb-blockly/timers");');

      workspace.dispose();
    });

    it('keeps the duration in the device after the timer fires', () => {
      const workspace = new Blockly.Workspace();
      const fan = timerVariable(workspace, 'fan');

      const start = workspace.newBlock('timer_start');
      attachTimer(start, fan);
      attachDuration(workspace, start, 'period', 1, 'sec');

      const code = javascriptGenerator.workspaceToCode(workspace);
      const tick = code.slice(code.indexOf('defineRule("__wb_timers_tick"'));

      expect(tick).toContain('__wbTimers.tick(__wbTimerHandlers);');

      workspace.dispose();
    });

    it('converts the duration block into seconds', () => {
      const workspace = new Blockly.Workspace();
      const minutes = workspace.newBlock('timer_duration');
      minutes.setFieldValue(5, 'value');
      minutes.setFieldValue('min', 'units');

      const hours = workspace.newBlock('timer_duration');
      hours.setFieldValue(2, 'value');
      hours.setFieldValue('hour', 'units');

      expect(javascriptGenerator.blockToCode(minutes)).toEqual([
        '(5)*60',
        Order.ATOMIC,
      ]);
      expect(javascriptGenerator.blockToCode(hours)).toEqual([
        '(2)*3600',
        Order.ATOMIC,
      ]);

      workspace.dispose();
    });

    it('emits one tick rule for several named timers', () => {
      const workspace = new Blockly.Workspace();
      const first = timerVariable(workspace, 'first');
      const second = timerVariable(workspace, 'second');

      const startFirst = workspace.newBlock('timer_start');
      attachTimer(startFirst, first);
      attachNumber(workspace, startFirst, 'period', 1);

      const startSecond = workspace.newBlock('timer_start');
      attachTimer(startSecond, second);
      attachNumber(workspace, startSecond, 'period', 2);
      startFirst.nextConnection!.connect(startSecond.previousConnection!);

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code.match(/defineRule\("__wb_timers_tick"/g)).toHaveLength(1);
      expect(code).toContain('__wbTimers.start("timer_first", 1);');
      expect(code).toContain('__wbTimers.start("timer_second", 2);');

      workspace.dispose();
    });

    it('keeps ordinary variables declared next to named timers', () => {
      const workspace = new Blockly.Workspace();
      const fan = timerVariable(workspace, 'fan');
      const counter = workspace.getVariableMap().createVariable('counter', '');

      const stop = workspace.newBlock('timer_stop');
      attachTimer(stop, fan);

      const set = workspace.newBlock('variables_set');
      (set.getField('VAR') as Blockly.FieldVariable).setValue(
        counter.getId(),
      );

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toContain('var counter;');
      expect(code).not.toContain('var fan');

      workspace.dispose();
    });

    it('uses the module for the time of day block alone', () => {
      const workspace = new Blockly.Workspace();
      const time = workspace.newBlock('timer_time');
      time.setFieldValue(7, 'hours');
      time.setFieldValue(30, 'minutes');

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code.startsWith('var __wbTimers = require')).toBe(true);
      expect(code).not.toContain('__wbTimers.define');
      expect(code).not.toContain('__wb_timers_tick');

      workspace.dispose();
    });

    it('leaves the code free of timer helpers when no named timer is used', () => {
      const workspace = new Blockly.Workspace();
      workspace.newBlock('settimeout');

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).not.toContain('__wb_timers_tick');
      expect(code).not.toContain('wb-blockly/timers');

      workspace.dispose();
    });
  });
});
