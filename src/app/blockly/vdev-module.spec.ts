import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MODULE_PATH = 'public/assets/modules/wb-blockly/vdev.js';

interface Cell {
  title?: string;
  type?: string;
  value?: unknown;
  readonly?: boolean;
}

interface Control {
  readonlyValue: boolean;
  setReadonly(value: boolean): void;
  getReadonly(): boolean;
}

interface Harness {
  ensure(deviceId: string, title: string, cells: Record<string, Cell>): void;
  defined: { id: string; title: string; cells: Record<string, Cell> }[];
  added: { cell: string; spec: Cell }[];
  removed: string[];
  deleted: string[];
  controls: Record<string, Control>;
  devices: Record<string, unknown>;
}

function createHarness(existing: string[] = []): Harness {
  const source = readFileSync(resolve(MODULE_PATH), 'utf8');
  const exports_: Record<string, unknown> = {};
  const devices: Record<string, unknown> = {};
  for (const id of existing) {
    devices[id] = {};
  }

  const defined: Harness['defined'] = [];
  const added: Harness['added'] = [];
  const removed: string[] = [];
  const deleted: string[] = [];
  const controls: Record<string, Control> = {};

  function deviceObject() {
    return {
      addControl: (cell: string, spec: Cell) => added.push({ cell, spec }),
      removeControl: (cell: string) => removed.push(cell),
    };
  }

  new Function(
    'exports',
    'getDevice',
    'defineVirtualDevice',
    'removeVirtualDevice',
    'getControl',
    'log',
    source,
  )(
    exports_,
    (id: string) => devices[id] ?? null,
    (id: string, definition: { title: string; cells: Record<string, Cell> }) => {
      defined.push({ id, title: definition.title, cells: definition.cells });
      devices[id] = deviceObject();
    },
    (id: string) => {
      deleted.push(id);
      delete devices[id];
    },
    (path: string) => controls[path] ?? null,
    () => undefined,
  );

  for (const id of existing) {
    devices[id] = deviceObject();
  }

  return {
    ensure: exports_['ensure'] as Harness['ensure'],
    defined,
    added,
    removed,
    deleted,
    controls,
    devices,
  };
}

describe('wb-blockly/vdev module', () => {
  it('creates the device with the described cells', () => {
    const harness = createHarness();
    harness.ensure('timer_fan', 'Таймер: вентилятор', {
      at: { type: 'value', value: 0, readonly: false },
    });

    expect(harness.defined).toHaveLength(1);
    expect(harness.defined[0].id).toBe('timer_fan');
    expect(harness.defined[0].title).toBe('Таймер: вентилятор');
    expect(Object.keys(harness.defined[0].cells)).toEqual(['at']);
  });

  it('keeps an existing device that matches the schema', () => {
    const harness = createHarness(['timer_fan']);
    harness.controls['timer_fan/at'] = {
      readonlyValue: false,
      setReadonly: () => undefined,
      getReadonly: () => false,
    };

    harness.ensure('timer_fan', 'Таймер: вентилятор', {
      at: { type: 'value', value: 0, readonly: false },
    });

    expect(harness.defined).toHaveLength(0);
    expect(harness.deleted).toEqual([]);
  });

  it('recreates a device whose cells are readonly', () => {
    const harness = createHarness(['timer_fan']);
    harness.controls['timer_fan/at'] = {
      readonlyValue: true,
      setReadonly: () => undefined,
      getReadonly: () => true,
    };

    harness.ensure('timer_fan', 'Таймер: вентилятор', {
      at: { type: 'value', value: 0, readonly: false },
    });

    expect(harness.deleted).toEqual(['timer_fan']);
    expect(harness.defined).toHaveLength(1);
  });

  it('recreates a device that lacks a described cell', () => {
    const harness = createHarness(['event_door']);
    harness.controls['event_door/state'] = {
      readonlyValue: false,
      setReadonly: () => undefined,
      getReadonly: () => false,
    };

    harness.ensure('event_door', 'Событие: дверь', {
      state: { type: 'text', value: 'ждёт', readonly: false },
      count: { type: 'value', value: 0, readonly: false },
    });

    expect(harness.deleted).toEqual(['event_door']);
    expect(harness.defined).toHaveLength(1);
  });
});
