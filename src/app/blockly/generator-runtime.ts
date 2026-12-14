import * as Blockly from 'blockly';
import { javascriptGenerator } from 'blockly/javascript';

export interface GeneratorHelpers {
  addPad(value: string, length: number): string;
  hashId(value: string): string;
  addValidationControl(name: string): void;
  addTimer(name: string, code: string): void;
  /** Регистрирует именованный таймер и возвращает id его виртуального устройства. */
  timerDeviceId(name: string): string;
  /** Запоминает тело обработчика, вызываемого при срабатывании таймера. */
  addTimerHandler(deviceId: string, code: string): void;
  /** Отмечает, что правилу нужен модуль wb-blockly/timers. */
  timerModule(): void;
  /** Регистрирует составное событие и возвращает id его виртуального устройства. */
  eventId(name: string): string;
  /** Запоминает шаблон составного события и топики, на которые надо подписаться. */
  addEvent(id: string, title: string, pattern: string, topics: string[]): void;
  /** Запоминает тело обработчика, вызываемого при срабатывании события. */
  addEventHandler(id: string, code: string): void;
  /** Регистрирует имя топика и возвращает ключ в словаре __wbAliases. */
  addTopicAlias(name: string, topic: string): string;
  /** Ключ словаря __wbAliases для уже зарегистрированного имени. */
  topicAliasKey(name: string): string | null;
  /** Топик, сопоставленный ключу словаря __wbAliases. */
  topicAliasTopic(key: string): string | null;
}

export interface BlockSetContext {
  Blockly: typeof Blockly;
  generator: typeof javascriptGenerator;
  helpers: GeneratorHelpers;
}

interface EventDefinition {
  title: string;
  pattern: string;
  topics: string[];
}

interface RuntimeState {
  validationControls: string[];
  timers: Record<string, string>;
  timerDevices: Record<string, string>;
  timerHandlers: Record<string, string[]>;
  timerModuleUsed: boolean;
  events: Record<string, EventDefinition>;
  eventHandlers: Record<string, string>;
  eventModuleUsed: boolean;
  topicAliases: Map<string, string>;
  topicKeys: Map<string, string>;
}

const TIMER_PREFIX = 'timer_';
const EVENT_PREFIX = 'event_';

const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

/**
 * Латиница, цифры, подчёркивания — такие идентификаторы безопасны
 * и в MQTT-топиках, и в именах полей JS-объектов.
 */
export function slugify(name: string): string {
  const latin = [...name.toLowerCase()]
    .map((char) => TRANSLIT[char] ?? char)
    .join('');
  return latin.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

/** Имя виртуального устройства таймера. */
export function timerDeviceName(name: string): string {
  return TIMER_PREFIX + (slugify(name) || hashId(name));
}

/** Имя виртуального устройства составного события. */
export function eventDeviceName(name: string): string {
  return EVENT_PREFIX + (slugify(name) || hashId(name));
}

const states = new WeakMap<object, RuntimeState>();

export function addPad(value: string, length: number): string {
  return value.replaceAll('\n', '\n' + ''.padStart(length, ' '));
}

export function hashId(value: string): string {
  let result = '';
  for (let index = 0; index < value.length; index++) {
    result += String(value.charCodeAt(index));
  }
  return result;
}

function runtimeTimerDeviceId(state: RuntimeState, name: string): string {
  state.timerModuleUsed = true;
  const deviceId = timerDeviceName(name);
  if (!(deviceId in state.timerDevices)) {
    state.timerDevices[deviceId] = name;
  }
  return deviceId;
}

const TIMER_VARIABLE_TYPE = 'timer';

/** Открывает стандартный диалог создания именованной переменной Blockly. */
export function createNamedVariable(
  workspace: Blockly.WorkspaceSvg,
  type: string,
): void {
  Blockly.Variables.createVariableButtonHandler(workspace, undefined, type);
}

/** Открывает стандартный диалог создания именованного таймера. */
export function createNamedTimer(workspace: Blockly.WorkspaceSvg): void {
  createNamedVariable(workspace, TIMER_VARIABLE_TYPE);
}

/**
 * Именованные таймеры и топики хранятся как типизированные переменные Blockly,
 * чтобы получить стандартный выбор и переименование. В сгенерированном коде
 * это не переменные JS, поэтому объявления `var …` для них убираем.
 */
function dropServiceVariables(
  generator: typeof javascriptGenerator,
  workspace: Blockly.Workspace,
): void {
  const variables = Blockly.Variables.allUsedVarModels(workspace).filter(
    (variable) => variable.getType() === '',
  );

  const definitions = (
    generator as unknown as { definitions_: Record<string, string> }
  ).definitions_;

  const line = variables.length
    ? 'var ' +
      variables
        .map((variable) => generator.getVariableName(variable.getId()))
        .join(', ') +
      ';'
    : '';

  const rest: Record<string, string> = {};
  for (const [key, value] of Object.entries(definitions)) {
    if (key !== 'variables') {
      rest[key] = value;
    }
  }
  (generator as unknown as { definitions_: Record<string, string> }).definitions_ =
    line ? { variables: line, ...rest } : rest;
}

function validationDeviceCode(names: string[]): string {
  return (
    'validation_device = getDevice("rule_validation_values");\n' +
    'if (!validation_device) {\n' +
    '  validation_device = defineVirtualDevice("rule_validation_values", {\n' +
    '    title: "rule_validation_values"\n' +
    '  });\n' +
    '}\n' +
    names
      .map(
        (name) =>
          `validation_device.addControl("${name}", {\n` +
          '  type: "value",\n' +
          '  readonly: true,\n' +
          '  value: 0\n' +
          '});',
      )
      .join('\n') +
    '\n'
  );
}

function timerCode(name: string, body: string): string {
  return (
    `defineRule("_${name}",{\n` +
    '  when: function () {\n' +
    `    return timers.${name}.firing;\n` +
    '  },\n' +
    '  then: function () {' +
    addPad('\n' + body, 2) +
    '\n' +
    '  }\n' +
    '});'
  );
}

function quote(value: string): string {
  return '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

function topicAliasesCode(aliases: Map<string, string>): string {
  const entries = [...aliases.entries()]
    .map(([key, topic]) => `  ${key}: ${quote(topic)}`)
    .join(',\n');
  return `var __wbAliases = {\n${entries}\n};\n`;
}

function registerTopicAlias(
  state: RuntimeState,
  name: string,
  topic: string,
): string {
  const existing = state.topicKeys.get(name);
  if (existing) {
    return existing;
  }

  const base = slugify(name) || 'topic';
  let key = base;
  let index = 2;
  while (state.topicAliases.has(key)) {
    key = `${base}_${index}`;
    index += 1;
  }

  state.topicKeys.set(name, key);
  state.topicAliases.set(key, topic);
  return key;
}

const TIMER_MODULE = 'wb-blockly/timers';

function timerModuleCode(devices: Record<string, string>): string {
  const entries = Object.entries(devices);
  let code = `var __wbTimers = require(${quote(TIMER_MODULE)});\n`;

  if (entries.length) {
    code +=
      '\n__wbTimers.define({\n' +
      entries.map(([deviceId, name]) => `  ${quote(deviceId)}: ${quote(name)}`).join(',\n') +
      '\n});\n';
  }

  return code;
}

function timerTickerCode(
  deviceIds: string[],
  handlers: Record<string, string[]>,
): string {
  const functions = deviceIds
    .map(
      (deviceId) =>
        `function __wbTimerFire_${deviceId}() {` +
        (handlers[deviceId] ?? [])
          .map((body) => addPad('\n' + body, 2))
          .join('\n') +
        '\n}\n',
    )
    .join('\n');

  const map =
    'var __wbTimerHandlers = {\n' +
    deviceIds.map((deviceId) => `  ${quote(deviceId)}: __wbTimerFire_${deviceId}`).join(',\n') +
    '\n};\n';

  const tick =
    'defineRule("__wb_timers_tick", {\n' +
    '  when: cron("@every 1s"),\n' +
    '  then: function () {\n' +
    '    __wbTimers.tick(__wbTimerHandlers);\n' +
    '  }\n' +
    '});';

  return functions + '\n' + map + '\n' + tick;
}

const EVENT_MODULE = 'wb-blockly/events';

function eventDefineCode(events: Record<string, EventDefinition>): string {
  const ids = Object.keys(events);
  let code = `var __wbEvents = require(${quote(EVENT_MODULE)});\n`;

  if (ids.length) {
    const entries = ids.map(
      (id) =>
        `  ${quote(id)}: {title: ${quote(events[id].title)}, pattern: ${
          events[id].pattern
        }}`,
    );
    code += `\n__wbEvents.define({\n${entries.join(',\n')}\n});\n`;
  }

  return code;
}

function eventRulesCode(events: Record<string, EventDefinition>): string {
  return Object.keys(events)
    .filter((id) => events[id].topics.length > 0)
    .map((id) => {
      const topics = [...new Set(events[id].topics)].join(', ');
      return (
        `defineRule(${quote('__wb_events_' + id)}, {\n` +
        `  whenChanged: [${topics}],\n` +
        '  then: function (newValue, devName, cellName) {\n' +
        `    __wbEvents.handle(${quote(id)}, devName + "/" + cellName, newValue);\n` +
        '  }\n' +
        '});'
      );
    })
    .join('\n');
}

function eventHandlersCode(handlers: Record<string, string>): string {
  const ids = Object.keys(handlers);
  if (!ids.length) {
    return '';
  }

  const functions = ids
    .map((id) => `function __wbEventFire_${id}() {\n${handlers[id]}}`)
    .join('\n\n');
  const map =
    'var __wbEventHandlers = {\n' +
    ids.map((id) => `  ${quote(id)}: __wbEventFire_${id}`).join(',\n') +
    '\n};';

  return `${functions}\n\n${map}\n__wbEvents.on(__wbEventHandlers);`;
}

/**
 * Подключает к генератору общий прелюд wb-rules: виртуальное устройство
 * для правил «Изменится … на …», устройства именованных таймеров и
 * правила-таймеры. Повторный вызов возвращает те же helpers и не
 * устанавливает обёртки второй раз.
 */
export function installGeneratorRuntime(
  generator: typeof javascriptGenerator,
): GeneratorHelpers {
  const state = states.get(generator);
  if (!state) {
    const created: RuntimeState = {
      validationControls: [],
      timers: {},
      timerDevices: {},
      timerHandlers: {},
      timerModuleUsed: false,
      events: {},
      eventHandlers: {},
      eventModuleUsed: false,
      topicAliases: new Map(),
      topicKeys: new Map(),
    };
    states.set(generator, created);

    const originalInit = generator.init.bind(generator);
    const originalFinish = generator.finish.bind(generator);

    generator.init = (workspace) => {
      created.validationControls = [];
      created.timers = {};
      created.timerDevices = {};
      created.timerHandlers = {};
      created.timerModuleUsed = false;
      created.events = {};
      created.eventHandlers = {};
      created.eventModuleUsed = false;
      created.topicAliases.clear();
      created.topicKeys.clear();
      originalInit(workspace);
      dropServiceVariables(generator, workspace);
    };

    generator.finish = (code) => {
      const body = originalFinish(code).replace(/^\n+/, '');

      // События ссылаются на словарь псевдонимов, поэтому прелюд собирается
      // в явном порядке, а не в порядке вызовов.
      let prefix = '';
      if (created.topicAliases.size > 0) {
        prefix += topicAliasesCode(created.topicAliases) + '\n';
      }
      if (created.eventModuleUsed) {
        prefix += eventDefineCode(created.events) + '\n';
      }
      if (created.timerModuleUsed) {
        prefix += timerModuleCode(created.timerDevices) + '\n';
      }
      if (created.validationControls.length > 0) {
        prefix =
          validationDeviceCode(created.validationControls) + '\n' + prefix;
      }

      let value = prefix + body;

      if (created.timerModuleUsed) {
        const timerDeviceIds = Object.keys(created.timerDevices);
        if (timerDeviceIds.length > 0) {
          value =
            value.replace(/\n+$/, '') +
            '\n' +
            timerTickerCode(timerDeviceIds, created.timerHandlers);
        }
      }

      for (const [name, timerBody] of Object.entries(created.timers)) {
        value = value.replace(/\n+$/, '') + '\n' + timerCode(name, timerBody);
      }

      if (created.eventModuleUsed) {
        const rules = eventRulesCode(created.events);
        if (rules) {
          value = value.replace(/\n+$/, '') + '\n\n' + rules;
        }

        const handlers = eventHandlersCode(created.eventHandlers);
        if (handlers) {
          value = value.replace(/\n+$/, '') + '\n\n' + handlers;
        }
      }

      return value;
    };

    return {
      addPad,
      hashId,
      addValidationControl: (name) => {
        if (!created.validationControls.includes(name)) {
          created.validationControls.push(name);
        }
      },
      addTimer: (name, body) => {
        created.timers[name] = body;
      },
      timerDeviceId: (name) => runtimeTimerDeviceId(created, name),
      addTimerHandler: (deviceId, code) => {
        (created.timerHandlers[deviceId] ??= []).push(code);
      },
      timerModule: () => {
        created.timerModuleUsed = true;
      },
      eventId: (name) => {
        created.eventModuleUsed = true;
        return eventDeviceName(name);
      },
      addEvent: (id, title, pattern, topics) => {
        created.events[id] = { title, pattern, topics };
      },
      addEventHandler: (id, code) => {
        created.eventHandlers[id] = code;
      },
      addTopicAlias: (name, topic) => registerTopicAlias(created, name, topic),
      topicAliasKey: (name) => created.topicKeys.get(name) ?? null,
      topicAliasTopic: (key) => created.topicAliases.get(key) ?? null,
    };
  }

  return {
    addPad,
    hashId,
    addValidationControl: (name) => {
      if (!state.validationControls.includes(name)) {
        state.validationControls.push(name);
      }
    },
    addTimer: (name, body) => {
      state.timers[name] = body;
    },
    timerDeviceId: (name) => runtimeTimerDeviceId(state, name),
    addTimerHandler: (deviceId, code) => {
      (state.timerHandlers[deviceId] ??= []).push(code);
    },
    timerModule: () => {
      state.timerModuleUsed = true;
    },
    eventId: (name) => {
      state.eventModuleUsed = true;
      return eventDeviceName(name);
    },
    addEvent: (id, title, pattern, topics) => {
      state.events[id] = { title, pattern, topics };
    },
    addEventHandler: (id, code) => {
      state.eventHandlers[id] = code;
    },
    addTopicAlias: (name, topic) => registerTopicAlias(state, name, topic),
    topicAliasKey: (name) => state.topicKeys.get(name) ?? null,
    topicAliasTopic: (key) => state.topicAliases.get(key) ?? null,
  };
}

let context: BlockSetContext | undefined;

export function blockSetContext(): BlockSetContext {
  if (!context) {
    context = {
      Blockly,
      generator: javascriptGenerator,
      helpers: installGeneratorRuntime(javascriptGenerator),
    };
  }
  return context;
}
