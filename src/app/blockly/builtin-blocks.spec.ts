import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as Blockly from 'blockly';
import { Order, javascriptGenerator } from 'blockly/javascript';
import { blockSetContext, getButtonCallbacks } from './generator-runtime';

const BLOCKS_DIR = 'public/assets/blocks';

interface ToolboxCategory {
  category: string;
}

interface Definition {
  apiVersion: number;
  blocks: object[];
  toolbox: ToolboxCategory | ToolboxCategory[];
  requires?: string[];
}

function toolboxCategories(definition: Definition): string[] {
  const toolbox = Array.isArray(definition.toolbox)
    ? definition.toolbox
    : [definition.toolbox];
  return toolbox.map((fragment) => fragment.category);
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
      'events',
      'devices',
      'timers',
      'virtual-devices',
      'logic',
      'datetime',
      'raw-code',
      'math',
    ]);
    expect(
      definitions.map((definition) => toolboxCategories(definition)[0]),
    ).toEqual([
      'Правила',
      'События',
      'Устройства',
      'Таймеры',
      'Виртуальные устройства',
      'Логика',
      'Дата и время',
      'JS-код',
      'Математика',
    ]);
    expect(allBlocks).toHaveLength(48);
  });

  it('keeps rule_event in the events set and declares its dependencies', () => {
    const events = definitions[groups.indexOf('events')];
    const rules = definitions[groups.indexOf('rules')];

    expect(toolboxCategories(events)).toEqual(['События', 'Правила']);
    expect(events.requires).toEqual(['devices']);
    expect(rules.requires).toEqual(['devices']);
    expect(events.blocks.some((block) => (block as { type: string }).type === 'rule_event')).toBe(true);
    expect(rules.blocks.some((block) => (block as { type: string }).type === 'rule_event')).toBe(false);
  });

  it('registers panel buttons from block sets', () => {
    expect([...getButtonCallbacks().keys()].sort()).toEqual([
      'CREATE_EVENT',
      'CREATE_TIMER',
      'CREATE_TOPIC',
    ]);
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

  describe('complex events', () => {
    function eventVariable(workspace: Blockly.Workspace, name: string) {
      return workspace.getVariableMap().createVariable(name, 'event');
    }

    function attachEvent(
      block: Blockly.Block,
      variable: { getId(): string },
    ): void {
      (block.getField('EVENT') as Blockly.FieldVariable).setValue(
        variable.getId(),
      );
    }

    function duration(
      workspace: Blockly.Workspace,
      value: number,
      units: string,
    ): Blockly.Block {
      const block = workspace.newBlock('event_duration');
      block.setFieldValue(value, 'value');
      block.setFieldValue(units, 'units');
      return block;
    }

    interface StepOptions {
      topic: string;
      value?: boolean;
      delta?: [number, number?];
      timeout?: [number, string];
    }

    function step(
      workspace: Blockly.Workspace,
      options: StepOptions,
    ): Blockly.Block {
      const block = workspace.newBlock('event_step') as Blockly.Block & {
        loadExtraState(state: unknown): void;
      };

      const control = workspace.newBlock('devicecontrol');
      control.setFieldValue(options.topic, 'control');
      block.getInput('topic')!.connection!.connect(control.outputConnection!);

      const enabled: string[] = [];
      if (options.value !== undefined) {
        enabled.push('value');
      }
      if (options.delta) {
        enabled.push('delta');
      }
      if (options.timeout) {
        enabled.push('time');
      }
      block.loadExtraState({ options: enabled });

      if (options.value !== undefined) {
        const literal = workspace.newBlock('logic_boolean');
        literal.setFieldValue(options.value ? 'TRUE' : 'FALSE', 'BOOL');
        block.getInput('VALUE')!.connection!.connect(literal.outputConnection!);
      }
      if (options.delta) {
        block.setFieldValue(options.delta[0], 'DELTA_MIN');
        block.setFieldValue(options.delta[1] ?? 0, 'DELTA_MAX');
      }
      if (options.timeout) {
        block
          .getInput('TIMEOUT')!
          .connection!.connect(
            duration(workspace, options.timeout[0], options.timeout[1])
              .outputConnection!,
          );
      }

      return block;
    }

    function chain(blocks: Blockly.Block[]): Blockly.Block {
      for (let index = 1; index < blocks.length; index++) {
        blocks[index - 1].nextConnection!.connect(
          blocks[index].previousConnection!,
        );
      }
      return blocks[0];
    }

    function group(
      workspace: Blockly.Workspace,
      type: string,
      ...items: Blockly.Block[]
    ): Blockly.Block {
      const block = workspace.newBlock(type);
      block
        .getInput('BODY')!
        .connection!.connect(chain(items).previousConnection!);
      return block;
    }

    function defineEvent(
      workspace: Blockly.Workspace,
      name: string,
      body: Blockly.Block,
    ): Blockly.Block {
      const block = workspace.newBlock('event_define');
      attachEvent(block, eventVariable(workspace, name));
      block.getInput('BODY')!.connection!.connect(body.previousConnection!);
      return block;
    }

    function ruleFor(
      workspace: Blockly.Workspace,
      name: string,
      action: Blockly.Block,
    ): Blockly.Block {
      const rule = workspace.newBlock('rule_event');
      attachEvent(
        rule,
        workspace
          .getVariableMap()
          .getVariablesOfType('event')
          .find((variable) => variable.getName() === name)!,
      );
      rule.getInput('action')!.connection!.connect(action.previousConnection!);
      return rule;
    }

    function toggleAction(
      workspace: Blockly.Workspace,
      topic: string,
    ): Blockly.Block {
      const action = workspace.newBlock('action_turn_on');
      const control = workspace.newBlock('devicecontrol');
      control.setFieldValue(topic, 'control');
      action
        .getInput('deviceControl')!
        .connection!.connect(control.outputConnection!);
      return action;
    }

    it('generates a sequence with a timed step and runs it', () => {
      const workspace = new Blockly.Workspace();
      defineEvent(
        workspace,
        'дверь',
        group(
          workspace,
          'event_group_sequence',
          step(workspace, { topic: 'туалет/дверь', value: false }),
          step(workspace, {
            topic: 'туалет/дверь',
            value: true,
            timeout: [1, 'm'],
          }),
        ),
      );
      ruleFor(workspace, 'дверь', toggleAction(workspace, 'туалет/свет'));

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toContain('var __wbEvents = require("wb-blockly/events");');
      expect(code).toContain(
        '"event_dver": {title: "дверь", pattern: {k:"seq",items:' +
          '[{k:"step",t:"туалет/дверь",hasV:true,v:false},' +
          '{k:"step",t:"туалет/дверь",hasV:true,v:true,d:(1)*60}]}}',
      );
      expect(code).toContain('whenChanged: ["туалет/дверь"]');
      expect(code).toContain(
        '__wbEvents.handle("event_dver", devName + "/" + cellName, newValue);',
      );
      expect(code).toContain('function __wbEventFire_event_dver() {');
      expect(code).toContain('__wbEvents.on(__wbEventHandlers);');
      expect(code).toContain('dev["туалет/свет"]=true;');
      expect(() => new Function(code)).not.toThrow();

      workspace.dispose();
    });

    it('keeps the plain change step without options', () => {
      const workspace = new Blockly.Workspace();
      defineEvent(
        workspace,
        'дверь',
        group(
          workspace,
          'event_group_sequence',
          step(workspace, { topic: 'дверь/геркон' }),
        ),
      );

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toContain('pattern: {k:"step",t:"дверь/геркон",hasV:false}');
      expect(code).not.toContain('"seq"');

      workspace.dispose();
    });

    it('adds the delta check to the step', () => {
      const workspace = new Blockly.Workspace();
      defineEvent(
        workspace,
        'температура',
        step(workspace, { topic: 'датчик/температура', delta: [0.5, 2] }),
      );

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toContain(
        'pattern: {k:"step",t:"датчик/температура",hasV:false,dMin:0.5,dMax:2}',
      );

      workspace.dispose();
    });

    it('checks a list of values', () => {
      const workspace = new Blockly.Workspace();
      const block = step(workspace, { topic: 'сценарий/режим' }) as Blockly.Block;
      (block as unknown as { loadExtraState(state: unknown): void })
        .loadExtraState({ options: ['value'] });

      const list = workspace.newBlock('lists_create_with') as Blockly.Block & {
        loadExtraState(state: unknown): void;
      };
      list.loadExtraState({ itemCount: 2 });
      ['a', 'b'].forEach((text, index) => {
        const item = workspace.newBlock('text');
        item.setFieldValue(text, 'TEXT');
        list
          .getInput('ADD' + index)!
          .connection!.connect(item.outputConnection!);
      });
      block.getInput('VALUE')!.connection!.connect(list.outputConnection!);

      defineEvent(workspace, 'режим', block);

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toContain("v:['a', 'b']");

      workspace.dispose();
    });

    it('nests a set inside a sequence', () => {
      const workspace = new Blockly.Workspace();
      defineEvent(
        workspace,
        'вечер',
        group(
          workspace,
          'event_group_sequence',
          step(workspace, { topic: 'дверь/геркон', value: true }),
          group(
            workspace,
            'event_group_unordered',
            step(workspace, { topic: 'сценарий/вечер', value: true }),
            step(workspace, { topic: 'сценарий/утро', value: true }),
          ),
        ),
      );

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toContain(
        'pattern: {k:"seq",items:[{k:"step",t:"дверь/геркон",hasV:true,v:true},' +
          '{k:"and",items:[{k:"step",t:"сценарий/вечер",hasV:true,v:true},' +
          '{k:"step",t:"сценарий/утро",hasV:true,v:true}]}]}',
      );
      expect(code).toContain(
        'whenChanged: ["дверь/геркон", "сценарий/вечер", "сценарий/утро"]',
      );

      workspace.dispose();
    });

    it('subscribes to the aliases used by the steps', () => {
      const workspace = new Blockly.Workspace();
      const alias = workspace.getVariableMap().createVariable('свет', 'topic');
      const define = workspace.newBlock('topic_alias_define');
      (define.getField('TOPIC') as Blockly.FieldVariable).setValue(
        alias.getId(),
      );
      const control = workspace.newBlock('devicecontrol');
      control.setFieldValue('туалет/свет', 'control');
      define
        .getInput('topic')!
        .connection!.connect(control.outputConnection!);

      const aliasStep = step(workspace, { topic: '@alias:свет' });
      defineEvent(workspace, 'свет', aliasStep);

      const code = javascriptGenerator.workspaceToCode(workspace);

      // Словарь псевдонимов должен быть объявлен до шаблона события.
      expect(code.indexOf('var __wbAliases')).toBeLessThan(
        code.indexOf('__wbEvents.define'),
      );
      expect(code).toContain('whenChanged: [__wbAliases.svet]');
      expect(code).toContain('{k:"step",t:__wbAliases.svet,hasV:false}');

      workspace.dispose();
    });

    it('orders prelude and epilogue sections by priority', () => {
      const workspace = new Blockly.Workspace();

      const light = workspace.getVariableMap().createVariable('свет', 'topic');
      const defineAlias = workspace.newBlock('topic_alias_define');
      (defineAlias.getField('TOPIC') as Blockly.FieldVariable).setValue(
        light.getId(),
      );
      const aliasControl = workspace.newBlock('devicecontrol');
      aliasControl.setFieldValue('туалет/свет', 'control');
      defineAlias
        .getInput('topic')!
        .connection!.connect(aliasControl.outputConnection!);

      const alarm = workspace.newBlock('rule_changed');
      (alarm.getField('rule_name') as Blockly.FieldTextInput).setValue(
        'co2_alarm',
      );
      const delta = workspace.newBlock('event_with_delta');
      const co2 = workspace.newBlock('devicecontrol');
      co2.setFieldValue('wb-msw-v4_31/CO2', 'control');
      delta.getInput('deviceControl')!.connection!.connect(co2.outputConnection!);
      alarm.getInput('event')!.connection!.connect(delta.outputConnection!);
      alarm
        .getInput('action')!
        .connection!.connect(
          toggleAction(workspace, 'buzzer/enabled').previousConnection!,
        );

      const fan = workspace.getVariableMap().createVariable('fan', 'timer');
      const timer = workspace.newBlock('timer_start');
      (timer.getField('TIMER') as Blockly.FieldVariable).setValue(fan.getId());

      defineEvent(
        workspace,
        'дверь',
        step(workspace, { topic: 'туалет/дверь' }),
      );
      ruleFor(workspace, 'дверь', toggleAction(workspace, 'туалет/свет'));

      const code = javascriptGenerator.workspaceToCode(workspace);

      const markers = [
        'defineVirtualDevice("rule_validation_values"',
        'var __wbAliases',
        'var __wbEvents = require',
        'var __wbTimers = require',
        'defineRule("__wb_timers_tick"',
        '__wbEvents.handle',
      ];
      const positions = markers.map((marker) => code.indexOf(marker));
      expect(positions.every((position) => position >= 0)).toBe(true);
      expect([...positions].sort((a, b) => a - b)).toEqual(positions);

      workspace.dispose();
    });

    it('adds the entry check to the step', () => {
      const workspace = new Blockly.Workspace();
      const block = step(workspace, { topic: 'дверь/геркон', value: true });
      (block as unknown as { loadExtraState(state: unknown): void })
        .loadExtraState({ options: ['value', 'current'] });

      defineEvent(workspace, 'дверь', block);

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).toContain(
        '{k:"step",t:"дверь/геркон",hasV:true,v:true,cur:true}',
      );

      workspace.dispose();
    });

    it('switches step options with the mutator', () => {
      const workspace = new Blockly.Workspace();
      const block = workspace.newBlock('event_step') as Blockly.Block & {
        compose(rootBlock: Blockly.Block): void;
        decompose(target: Blockly.Workspace): Blockly.Block;
        saveExtraState(): unknown;
        loadExtraState(state: unknown): void;
      };

      expect(block.getInput('VALUE')).toBeNull();
      expect(block.getInput('CHANGE_LABEL')).toBeDefined();

      block.loadExtraState({ options: ['value', 'time'] });

      expect(block.getInput('VALUE')).toBeDefined();
      expect(block.getInput('TIMEOUT')).toBeDefined();
      expect(block.getInput('CHANGE_LABEL')).toBeNull();
      expect(block.saveExtraState()).toEqual({ options: ['value', 'time'] });

      const container = workspace.newBlock('event_options_container');
      const marker = workspace.newBlock('event_marker_delta');
      container
        .getInput('STACK')!
        .connection!.connect(marker.previousConnection!);
      block.compose(container);

      expect(block.getInput('VALUE')).toBeNull();
      expect(block.getInput('DELTA_LABEL')).toBeDefined();
      expect(block.saveExtraState()).toEqual({ options: ['delta'] });

      block.loadExtraState({ options: ['value', 'delta', 'time'] });
      const built = block.decompose(new Blockly.Workspace());
      expect(built.type).toBe('event_options_container');
      expect(built.getInputTargetBlock('STACK')?.type).toBe(
        'event_marker_value',
      );

      workspace.dispose();
    });

    it('runs the generated file against a stubbed rule engine', () => {
      const workspace = new Blockly.Workspace();
      defineEvent(
        workspace,
        'дверь',
        group(
          workspace,
          'event_group_sequence',
          step(workspace, { topic: 'дверь/геркон', value: false }),
          step(workspace, {
            topic: 'дверь/геркон',
            value: true,
            timeout: [1, 'm'],
          }),
        ),
      );
      ruleFor(workspace, 'дверь', toggleAction(workspace, 'туалет/свет'));

      const code = javascriptGenerator.workspaceToCode(workspace);
      workspace.dispose();

      const dev: Record<string, unknown> = {};
      const devices: Record<string, unknown> = {};
      let clock = 1_700_000_000;
      class FakeDate extends Date {
        static override now(): number {
          return clock * 1000;
        }
      }

      const eventsModule: Record<string, unknown> = {};
      new Function(
        'exports',
        'dev',
        'getDevice',
        'defineVirtualDevice',
        'Date',
        'require',
        readFileSync(
          resolve('public/assets/modules/wb-blockly/events.js'),
          'utf8',
        ),
      )(
        eventsModule,
        dev,
        (id: string) => devices[id] ?? null,
        (id: string, definition: unknown) => {
          devices[id] = definition;
        },
        FakeDate,
        (name: string) => {
          if (name === 'wb-blockly/vdev') {
            return { ensure: () => undefined };
          }
          throw new Error('Неизвестный модуль: ' + name);
        },
      );

      interface Rule {
        whenChanged?: string[];
        then: (value?: unknown, devName?: string, cellName?: string) => void;
      }
      const rules: Rule[] = [];
      const defineRule = (_name: string, rule: Rule) => rules.push(rule);

      new Function(
        'require',
        'dev',
        'getDevice',
        'defineVirtualDevice',
        'defineRule',
        'cron',
        'log',
        code,
      )(
        (name: string) => {
          if (name === 'wb-blockly/events') {
            return eventsModule;
          }
          throw new Error('Неизвестный модуль: ' + name);
        },
        dev,
        (id: string) => devices[id] ?? null,
        (id: string, definition: unknown) => {
          devices[id] = definition;
        },
        defineRule,
        () => ({}),
        () => undefined,
      );

      function change(topic: string, value: unknown): void {
        for (const rule of rules) {
          if (rule.whenChanged?.includes(topic)) {
            const [device, ...rest] = topic.split('/');
            rule.then(value, device, rest.join('/'));
          }
        }
      }

      change('дверь/геркон', false);
      expect(dev['туалет/свет']).toBeUndefined();
      expect(dev['event_dver/step_1']).toBe('сработал');

      clock += 30;
      change('дверь/геркон', true);

      expect(dev['туалет/свет']).toBe(true);
      expect(dev['event_dver/count']).toBe(1);
    });

    it('leaves the code free of events when no event is used', () => {
      const workspace = new Blockly.Workspace();
      workspace.newBlock('rule_changed');

      const code = javascriptGenerator.workspaceToCode(workspace);

      expect(code).not.toContain('__wbEvents');

      workspace.dispose();
    });
  });
});
