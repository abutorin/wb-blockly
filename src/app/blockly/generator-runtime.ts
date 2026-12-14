import * as Blockly from 'blockly';
import { javascriptGenerator } from 'blockly/javascript';

export type SectionPhase = 'prelude' | 'epilogue';

export type ButtonHandler = (workspace: Blockly.WorkspaceSvg) => void;

export interface GeneratorHelpers {
  /** Выравнивает многострочный фрагмент кода отступом. */
  addPad(value: string, length: number): string;
  /** Стабильный идентификатор по произвольной строке. */
  hashId(value: string): string;
  /** Безопасный идентификатор из имени: транслит, [a-z0-9_]. */
  slugify(name: string): string;
  /** Строковый литерал JS в двойных кавычках. */
  quote(value: string): string;
  /**
   * Добавляет вклад набора в генерируемый файл: prelude — перед телом
   * правил, epilogue — после. Порядок задаёт priority (меньше — раньше),
   * render() вызывается на каждую генерацию; пустой вклад не выводится.
   */
  addSection(
    phase: SectionPhase,
    priority: number,
    render: () => string,
  ): void;
  /** Колбэк начала каждой генерации: сброс состояния набора. */
  onInit(callback: (workspace: Blockly.Workspace) => void): void;
  /** Регистрирует колбэк кнопки панели (callbackkey из JSON набора). */
  registerButtonCallback(key: string, handler: ButtonHandler): void;
}

export interface BlockSetContext {
  Blockly: typeof Blockly;
  generator: typeof javascriptGenerator;
  helpers: GeneratorHelpers;
}

interface Section {
  phase: SectionPhase;
  priority: number;
  order: number;
  render: () => string;
}

interface RuntimeState {
  sections: Section[];
  initCallbacks: ((workspace: Blockly.Workspace) => void)[];
  nextOrder: number;
}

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

const states = new WeakMap<object, RuntimeState>();
const buttonCallbacks = new Map<string, ButtonHandler>();

/** Кнопки панели, зарегистрированные наборами блоков. */
export function getButtonCallbacks(): ReadonlyMap<string, ButtonHandler> {
  return buttonCallbacks;
}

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

/**
 * Служебные переменные наборов (таймеры, топики, события) хранятся как
 * типизированные переменные Blockly, чтобы получить стандартный выбор и
 * переименование. В сгенерированном коде это не переменные JS, поэтому
 * объявления `var …` для них убираем.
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

export function quote(value: string): string {
  return '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

function renderSections(state: RuntimeState, phase: SectionPhase): string {
  return state.sections
    .filter((section) => section.phase === phase)
    .sort((a, b) => a.priority - b.priority || a.order - b.order)
    .map((section) => section.render().replace(/\n+$/, ''))
    .filter((text) => text !== '')
    .join('\n\n');
}

function runtimeState(generator: typeof javascriptGenerator): RuntimeState {
  let state = states.get(generator);
  if (state) {
    return state;
  }

  state = { sections: [], initCallbacks: [], nextOrder: 0 };
  states.set(generator, state);

  const originalInit = generator.init.bind(generator);
  const originalFinish = generator.finish.bind(generator);
  const created = state;

  generator.init = (workspace) => {
    originalInit(workspace);
    dropServiceVariables(generator, workspace);
    for (const callback of created.initCallbacks) {
      callback(workspace);
    }
  };

  generator.finish = (code) => {
    const body = originalFinish(code).replace(/^\n+/, '');
    const prelude = renderSections(created, 'prelude');
    const epilogue = renderSections(created, 'epilogue');

    let value = prelude ? prelude + '\n\n' + body : body;
    if (epilogue) {
      value = value.replace(/\n+$/, '') + '\n\n' + epilogue;
    }
    return value;
  };

  return state;
}

function makeHelpers(state: RuntimeState): GeneratorHelpers {
  return {
    addPad,
    hashId,
    slugify,
    quote,
    addSection: (phase, priority, render) => {
      state.sections.push({
        phase,
        priority,
        order: state.nextOrder++,
        render,
      });
    },
    onInit: (callback) => {
      state.initCallbacks.push(callback);
    },
    registerButtonCallback: (key, handler) => {
      buttonCallbacks.set(key, handler);
    },
  };
}

/**
 * Подключает к генератору общий рантайм наборов блоков: вклады в прелюд и
 * эпилог, колбэки начала генерации и кнопки панели. Повторный вызов
 * возвращает helpers того же состояния.
 */
export function installGeneratorRuntime(
  generator: typeof javascriptGenerator,
): GeneratorHelpers {
  return makeHelpers(runtimeState(generator));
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
