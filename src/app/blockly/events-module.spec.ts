import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MODULE_PATH = 'public/assets/modules/wb-blockly/events.js';
const BASE_TIME = 1_700_000_000;

interface Pattern {
  k: 'step' | 'seq' | 'and' | 'or';
  t?: string;
  v?: unknown;
  hasV?: boolean;
  d?: number;
  dMin?: number;
  dMax?: number;
  cur?: boolean;
  items?: Pattern[];
}

interface EventModule {
  apiVersion?: number;
  define(defs: Record<string, unknown>): void;
  on(map: Record<string, () => void>): void;
  handle(id: string, topic: string, value: unknown): void;
}

interface Runtime {
  module: EventModule;
  dev: Record<string, unknown>;
  fired: string[];
  define(name: string, pattern: Pattern): void;
  at(seconds: number): void;
  send(topic: string, value: unknown): void;
}

let fired: string[] = [];

/**
 * Заглушка wb-rules: значения ячеек виртуальных устройств переживают
 * перезапуск (forceDefault = false), поэтому уже записанные значения
 * при повторном define не перетираются значениями по умолчанию.
 */
function createRuntime(dev: Record<string, unknown> = {}): Runtime {
  const source = readFileSync(resolve(MODULE_PATH), 'utf8');
  const exports_: Record<string, unknown> = {};
  const devices: Record<string, unknown> = {};
  let clock = BASE_TIME;

  class FakeDate extends Date {
    static override now(): number {
      return clock * 1000;
    }
  }

  const getDevice = (id: string) => devices[id] ?? null;
  const defineVirtualDevice = (id: string, definition: unknown) => {
    devices[id] = definition;
    const cells = (definition as { cells?: Record<string, { value?: unknown }> })
      .cells;
    for (const cell of Object.keys(cells ?? {})) {
      if (dev[id + '/' + cell] === undefined) {
        dev[id + '/' + cell] = cells![cell].value;
      }
    }
  };

  // Общая обвязка устройств подключается модулем через require.
  const vdevExports: Record<string, unknown> = {};
  new Function(
    'exports',
    'dev',
    'getDevice',
    'defineVirtualDevice',
    'getControl',
    readFileSync(resolve('public/assets/modules/wb-blockly/vdev.js'), 'utf8'),
  )(vdevExports, dev, getDevice, defineVirtualDevice, () => null);

  new Function(
    'exports',
    'dev',
    'getDevice',
    'defineVirtualDevice',
    'Date',
    'require',
    source,
  )(
    exports_,
    dev,
    getDevice,
    defineVirtualDevice,
    FakeDate,
    (name: string) => {
      if (name === 'wb-blockly/vdev') {
        return vdevExports;
      }
      throw new Error('Неизвестный модуль: ' + name);
    },
  );

  const module = exports_ as unknown as EventModule;
  let current = '';

  return {
    module,
    dev,
    fired,
    define(name, pattern) {
      current = 'event_' + name;
      module.define({ [current]: { title: name, pattern } });
      module.on({ [current]: () => fired.push(name) });
    },
    at(seconds) {
      clock = BASE_TIME + seconds;
    },
    send(topic, value) {
      module.handle(current, topic, value);
    },
  };
}

function step(
  topic: string,
  value?: unknown,
  d?: number,
  current?: boolean,
): Pattern {
  const result: Pattern =
    value === undefined
      ? { k: 'step', t: topic, hasV: false }
      : { k: 'step', t: topic, hasV: true, v: value };
  if (d !== undefined) {
    result.d = d;
  }
  if (current) {
    result.cur = true;
  }
  return result;
}

describe('wb-blockly/events module', () => {
  beforeEach(() => {
    fired = [];
  });

  it('exposes the methods the generated code calls', () => {
    const runtime = createRuntime();

    expect(runtime.module.apiVersion).toBe(1);
    expect(typeof runtime.module.define).toBe('function');
    expect(typeof runtime.module.on).toBe('function');
    expect(typeof runtime.module.handle).toBe('function');
  });

  it('fires a sequence and keeps step cells up to date', () => {
    const runtime = createRuntime();
    runtime.define('дверь', {
      k: 'seq',
      items: [step('дверь/геркон', false), step('дверь/геркон', true, 60)],
    });

    runtime.at(0);
    runtime.send('дверь/геркон', false);

    expect(runtime.fired).toHaveLength(0);
    expect(runtime.dev['event_дверь/step']).toBe(2);
    expect(runtime.dev['event_дверь/steps']).toBe(2);
    expect(runtime.dev['event_дверь/step_1']).toBe('сработал');
    expect(runtime.dev['event_дверь/step_2']).toBe('ждёт');

    runtime.at(30);
    runtime.send('дверь/геркон', true);

    expect(runtime.fired).toHaveLength(1);
    expect(runtime.dev['event_дверь/count']).toBe(1);
    expect(String(runtime.dev['event_дверь/state'])).toContain('сработало');
  });

  it('counts the step duration from the start of its control', () => {
    const runtime = createRuntime();
    runtime.define('дверь', {
      k: 'seq',
      items: [step('дверь/геркон', false), step('дверь/геркон', true, 10)],
    });

    runtime.at(0);
    runtime.send('дверь/геркон', false);
    runtime.at(5);
    runtime.send('дверь/геркон', true);
    expect(runtime.fired).toHaveLength(1);

    // вторая цепочка: второй шаг пришёл позже окна в 10 секунд
    runtime.at(20);
    runtime.send('дверь/геркон', false);
    expect(runtime.dev['event_дверь/step_2']).toBe('ждёт');

    runtime.at(40);
    runtime.send('дверь/геркон', true);
    // окно второго шага истекло — цепочка начинается заново, без срабатывания
    expect(runtime.fired).toHaveLength(1);
    expect(runtime.dev['event_дверь/step_1']).toBe('ждёт');
    expect(runtime.dev['event_дверь/step_2']).toBe('—');
  });

  it('marks an expired alternative of an or-group', () => {
    const runtime = createRuntime();
    runtime.define('тревога', {
      k: 'or',
      items: [step('дверь/геркон', true, 10), step('окно/геркон', true)],
    });

    runtime.at(0);
    runtime.at(30);
    runtime.send('окно/окно', false);

    expect(runtime.dev['event_тревога/step_1']).toBe('истёк');
    expect(runtime.dev['event_тревога/step_2']).toBe('ждёт');
  });

  it('starts the next step only after the previous one fired', () => {
    const runtime = createRuntime();
    runtime.define('дверь', {
      k: 'seq',
      items: [step('дверь/геркон', false), step('дверь/геркон', true, 10)],
    });

    // второй шаг не контролируется, пока не сработал первый
    runtime.at(100);
    expect(runtime.dev['event_дверь/step_1']).toBe('ждёт');
    expect(runtime.dev['event_дверь/step_2']).toBe('—');

    runtime.send('дверь/геркон', false);
    expect(runtime.dev['event_дверь/step_2']).toBe('ждёт');
  });

  it('requires every step of a set regardless of order', () => {
    const runtime = createRuntime();
    runtime.define('вечер', {
      k: 'and',
      items: [step('свет/туалет', true), step('свет/кухня', true)],
    });

    runtime.at(0);
    runtime.send('свет/кухня', 1);
    expect(runtime.fired).toHaveLength(0);
    expect(runtime.dev['event_вечер/state']).toBe('событий 1 из 2');

    runtime.at(60);
    runtime.send('свет/туалет', true);
    expect(runtime.fired).toHaveLength(1);
  });

  it('starts a new set cycle when one of its steps runs out of time', () => {
    const runtime = createRuntime();
    runtime.define('вечер', {
      k: 'and',
      items: [step('свет/туалет', true, 30), step('свет/кухня', true, 30)],
    });

    runtime.at(0);
    runtime.send('свет/туалет', true);
    runtime.at(40);
    runtime.send('свет/кухня', true);

    // набор не собрался за отведённое время — начинается новый цикл
    expect(runtime.fired).toHaveLength(0);
    expect(runtime.dev['event_вечер/state']).toBe('ждёт');
  });

  it('fires an alternative on the first match', () => {
    const runtime = createRuntime();
    runtime.define('тревога', {
      k: 'or',
      items: [step('дверь/геркон', true), step('окно/геркон', true)],
    });

    runtime.at(0);
    runtime.send('окно/геркон', true);

    expect(runtime.fired).toHaveLength(1);
  });

  it('nests groups', () => {
    const runtime = createRuntime();
    runtime.define('сценарий', {
      k: 'seq',
      items: [
        step('дверь/геркон', true, 300),
        {
          k: 'and',
          items: [step('свет/туалет', true), step('свет/кухня', true)],
        },
      ],
    });

    runtime.at(0);
    runtime.send('дверь/геркон', true);
    runtime.at(10);
    runtime.send('свет/кухня', true);
    expect(runtime.fired).toHaveLength(0);

    runtime.at(20);
    runtime.send('свет/туалет', true);
    expect(runtime.fired).toHaveLength(1);
    expect(runtime.dev['event_сценарий/steps']).toBe(3);
  });

  it('checks the magnitude of a change', () => {
    const runtime = createRuntime();
    runtime.define('температура', {
      k: 'step',
      t: 'датчик/температура',
      hasV: false,
      dMin: 0.5,
      dMax: 2,
    });

    runtime.at(0);
    runtime.send('датчик/температура', 10);
    // первое значение — точка отсчёта
    expect(runtime.fired).toHaveLength(0);

    runtime.at(10);
    runtime.send('датчик/температура', 10.6);
    expect(runtime.fired).toHaveLength(1);

    runtime.at(20);
    runtime.send('датчик/температура', 10.7);
    expect(runtime.fired).toHaveLength(1);

    runtime.at(30);
    runtime.send('датчик/температура', 12.8);
    expect(runtime.fired).toHaveLength(1);

    runtime.at(40);
    runtime.send('датчик/температура', 11.2);
    expect(runtime.fired).toHaveLength(2);
  });

  it('accepts any value from a list', () => {
    const runtime = createRuntime();
    runtime.define('режим', {
      k: 'step',
      t: 'сценарий/режим',
      hasV: true,
      v: ['день', 'вечер'],
    });

    runtime.at(0);
    runtime.send('сценарий/режим', 'ночь');
    expect(runtime.fired).toHaveLength(0);

    runtime.at(5);
    runtime.send('сценарий/режим', 'вечер');
    expect(runtime.fired).toHaveLength(1);
  });

  it('counts a step only on a change, not on the current value', () => {
    const runtime = createRuntime();
    // «дверь закрыта» → «дверь открыта», как в схеме пользователя
    runtime.define('посещение', {
      k: 'seq',
      items: [step('туалет/дверь', true), step('туалет/дверь', false)],
    });

    runtime.at(0);
    // дверь давно закрыта: значения не менялось, первый шаг не засчитан
    expect(runtime.dev['event_посещение/step_1']).toBe('ждёт');

    // первое открытие после старта правило не ловит
    runtime.at(10);
    runtime.send('туалет/дверь', false);
    expect(runtime.fired).toHaveLength(0);

    // закрылась и снова открылась — событие сработало
    runtime.at(20);
    runtime.send('туалет/дверь', true);
    runtime.at(30);
    runtime.send('туалет/дверь', false);
    expect(runtime.fired).toHaveLength(1);
  });

  it('keeps the sequence armed as long as the step has no time limit', () => {
    const runtime = createRuntime();
    runtime.define('посещение', {
      k: 'seq',
      items: [step('туалет/дверь', true), step('туалет/дверь', false)],
    });

    runtime.at(0);
    runtime.send('туалет/дверь', true);

    // между шагами прошло 10 часов — ограничения нет, шаг ждёт сколько угодно
    runtime.at(36000);
    runtime.send('туалет/дверь', false);

    expect(runtime.fired).toHaveLength(1);
  });

  it('counts the current value of a step with the entry flag at creation', () => {
    // дверь уже закрыта, когда правило загружается
    const runtime = createRuntime({ 'туалет/дверь': true });
    runtime.define('посещение', {
      k: 'seq',
      items: [
        step('туалет/дверь', true, undefined, true),
        step('туалет/дверь', false),
      ],
    });

    // первый шаг засчитан сразу, но событие не сработало
    expect(runtime.fired).toHaveLength(0);
    expect(runtime.dev['event_посещение/step_1']).toBe('сработал');
    expect(runtime.dev['event_посещение/step']).toBe(2);

    runtime.at(10);
    runtime.send('туалет/дверь', false);
    expect(runtime.fired).toHaveLength(1);
  });

  it('fires exactly once per door cycle', () => {
    const runtime = createRuntime({ 'туалет/дверь': true });
    runtime.define('посещение', {
      k: 'seq',
      items: [step('туалет/дверь', true), step('туалет/дверь', false)],
    });

    runtime.at(0);
    runtime.send('туалет/дверь', true);
    runtime.send('туалет/дверь', false);
    expect(runtime.fired).toHaveLength(1);
    // после срабатывания цикл начинается заново — снова ждёт первый шаг
    expect(runtime.dev['event_посещение/step']).toBe(1);
    expect(runtime.dev['event_посещение/step_1']).toBe('ждёт');
    expect(runtime.dev['event_посещение/step_2']).toBe('—');

    runtime.at(10);
    runtime.send('туалет/дверь', true);
    expect(runtime.fired).toHaveLength(1);
    expect(runtime.dev['event_посещение/step']).toBe(2);

    runtime.at(20);
    runtime.send('туалет/дверь', false);
    expect(runtime.fired).toHaveLength(2);
  });

  it('does not count steps without the entry flag at creation', () => {
    const runtime = createRuntime({ 'туалет/дверь': true });
    runtime.define('посещение', step('туалет/дверь', true));

    expect(runtime.fired).toHaveLength(0);
    expect(runtime.dev['event_посещение/step_1']).toBe('ждёт');
  });

  it('does not fire when the whole pattern already matches at creation', () => {
    const runtime = createRuntime({
      'свет/туалет': true,
      'свет/кухня': true,
    });
    runtime.define('вечер', {
      k: 'and',
      items: [step('свет/туалет', true), step('свет/кухня', true)],
    });

    expect(runtime.fired).toHaveLength(0);
  });

  it('checks the current value of the next step right after a real change', () => {
    const runtime = createRuntime({ 'дверь/геркон': true, 'свет/туалет': false });
    runtime.define('посещение', {
      k: 'seq',
      items: [
        step('дверь/геркон', true),
        step('свет/туалет', false, undefined, true),
      ],
    });

    runtime.at(0);
    // шаг 2 сверяется с текущим значением сразу после того, как засчитан шаг 1
    runtime.send('дверь/геркон', true);

    expect(runtime.fired).toHaveLength(1);
  });

  it('does not fire on the entry check alone at creation', () => {
    const runtime = createRuntime({ 'дверь/геркон': true, 'свет/туалет': false });
    runtime.define('посещение', {
      k: 'seq',
      items: [
        step('дверь/геркон', true, undefined, true),
        step('свет/туалет', false, undefined, true),
      ],
    });

    expect(runtime.fired).toHaveLength(0);
    expect(runtime.dev['event_посещение/step_1']).toBe('ждёт');
  });

  it('treats 1/0 and true/false as the same value', () => {
    const runtime = createRuntime();
    runtime.define('включили', step('свет/туалет', true));

    runtime.at(0);
    runtime.send('свет/туалет', 1);

    expect(runtime.fired).toHaveLength(1);
  });

  it('restores the progress after a restart', () => {
    const first = createRuntime();
    first.define('дверь', {
      k: 'seq',
      items: [step('дверь/геркон', false), step('дверь/геркон', true, 60)],
    });

    first.at(0);
    first.send('дверь/геркон', false);
    expect(first.dev['event_дверь/step_1']).toBe('сработал');

    // перезапуск правил: новое устройство не создаётся, состояние читается из ячеек
    const second = createRuntime(first.dev);
    second.at(20);
    second.define('дверь', {
      k: 'seq',
      items: [step('дверь/геркон', false), step('дверь/геркон', true, 60)],
    });

    expect(second.dev['event_дверь/step_2']).toBe('ждёт');

    second.at(30);
    second.send('дверь/геркон', true);

    expect(second.fired).toHaveLength(1);
    expect(second.dev['event_дверь/count']).toBe(1);
  });

  it('starts from scratch when the pattern changed', () => {
    const first = createRuntime();
    first.define('дверь', {
      k: 'seq',
      items: [step('дверь/геркон', false), step('дверь/геркон', true, 60)],
    });
    first.at(0);
    first.send('дверь/геркон', false);

    const second = createRuntime(first.dev);
    second.at(10);
    second.define('дверь', {
      k: 'seq',
      items: [step('дверь/геркон', false), step('дверь/окно', true, 60)],
    });

    expect(second.dev['event_дверь/step_1']).toBe('ждёт');
    expect(second.dev['event_дверь/step']).toBe(1);
  });
});
