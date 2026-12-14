// Рантайм составных событий wb-blockly.
// Устанавливается в /etc/wb-rules-modules/wb-blockly/events.js,
// подключается из правил: var __wbEvents = require("wb-blockly/events");
// Код намеренно на ECMAScript 5 — так же, как остальные правила wb-rules.
//
// Модель: у каждого узла есть момент начала контроля. Шаг с длительностью d
// контролируется только d секунд с этого момента («не позже чем через …»).
// Группы: seq — контроль следующего шага начинается после предыдущего,
// and — все шаги контролируются одновременно, or — достаточно любого.

var vdev = require("wb-blockly/vdev");

exports.apiVersion = 1;

var specs = {};
var states = {};
var handlers = {};
var counters = {};

var STORAGE_VERSION = 1;

function now() {
  return Math.floor(Date.now() / 1000);
}

function pad2(value) {
  return value < 10 ? "0" + value : "" + value;
}

function human(at) {
  var date = new Date(at * 1000);
  return (
    pad2(date.getHours()) +
    ":" +
    pad2(date.getMinutes()) +
    ":" +
    pad2(date.getSeconds())
  );
}

// Запись в dev публикует сообщение даже при том же значении,
// поэтому пишем только реальные изменения.
function set(deviceId, cell, value) {
  if (dev[deviceId + "/" + cell] !== value) {
    dev[deviceId + "/" + cell] = value;
  }
}

// Значения из MQTT приходят как true/false, 1/0 или строками.
function norm(value) {
  if (value === true || value === 1 || value === "1" || value === "true") {
    return 1;
  }
  if (value === false || value === 0 || value === "0" || value === "false") {
    return 0;
  }
  return value;
}

function eq(left, right) {
  return norm(left) === norm(right);
}

function containsValue(list, value) {
  for (var index = 0; index < list.length; index++) {
    if (eq(list[index], value)) {
      return true;
    }
  }
  return false;
}

// Шаг с dMin проверяет величину изменения относительно последнего
// засчитанного значения, с hasV — само значение (или список значений).
function matchesStep(step, state, ev) {
  if (step.t !== ev.topic) {
    return false;
  }

  var hasDelta = step.dMin !== undefined && step.dMin !== null;
  if (hasDelta) {
    if (typeof ev.value !== "number") {
      return false;
    }
    if (typeof state.last !== "number") {
      // Первое значение становится точкой отсчёта.
      state.last = ev.value;
      return false;
    }
    var delta = Math.abs(ev.value - state.last);
    if (delta < step.dMin) {
      return false;
    }
    if (step.dMax > 0 && delta > step.dMax) {
      return false;
    }
  }

  if (step.hasV) {
    var valueOk = Array.isArray(step.v)
      ? containsValue(step.v, ev.value)
      : eq(step.v, ev.value);
    if (!valueOk) {
      return false;
    }
  }

  if (hasDelta) {
    state.last = ev.value;
  }
  return true;
}

// --- дерево шаблона --------------------------------------------------------

function childStates(node) {
  var result = [];
  var items = (node && node.items) || [];
  for (var i = 0; i < items.length; i++) {
    result.push(newState(items[i]));
  }
  return result;
}

function newState(node) {
  if (!node) {
    return null;
  }
  if (node.k === "step") {
    return { started: 0, deadline: 0, last: null };
  }
  if (node.k === "seq") {
    return { started: 0, i: 0, children: childStates(node) };
  }
  if (node.k === "and") {
    return { started: 0, hit: [], children: childStates(node) };
  }
  if (node.k === "or") {
    return { started: 0, children: childStates(node) };
  }
  return null;
}

function leafSteps(node, out) {
  if (!node) {
    return out;
  }
  if (node.k === "step") {
    out.push(node);
    return out;
  }
  var items = node.items || [];
  for (var i = 0; i < items.length; i++) {
    leafSteps(items[i], out);
  }
  return out;
}

// --- контроль и срабатывание ----------------------------------------------

function startNode(node, state, nowSec) {
  if (!node || !state) {
    return;
  }

  var items = node.items || [];
  var index;

  state.started = nowSec;

  if (node.k === "step") {
    state.deadline = node.d > 0 ? nowSec + node.d : 0;
    if (node.dMin !== undefined && node.dMin !== null) {
      var current = dev[node.t];
      state.last = typeof current === "number" ? current : null;
    }
    return;
  }

  if (node.k === "seq") {
    state.i = 0;
    if (items.length > 0) {
      startNode(items[0], state.children[0], nowSec);
    }
    return;
  }

  state.hit = [];
  for (index = 0; index < items.length; index++) {
    startNode(items[index], state.children[index], nowSec);
  }
}

// Узел уже не может сработать: его контроль истёк.
function isDead(node, state, nowSec) {
  if (!node || !state) {
    return true;
  }

  var items = node.items || [];
  var index;

  if (node.k === "step") {
    return state.deadline > 0 && nowSec > state.deadline;
  }

  if (node.k === "seq") {
    return (
      state.i >= items.length ||
      isDead(items[state.i], state.children[state.i], nowSec)
    );
  }

  if (node.k === "and") {
    for (index = 0; index < items.length; index++) {
      if (
        !state.hit[index] &&
        isDead(items[index], state.children[index], nowSec)
      ) {
        return true;
      }
    }
    return false;
  }

  for (index = 0; index < items.length; index++) {
    if (!isDead(items[index], state.children[index], nowSec)) {
      return false;
    }
  }
  return items.length > 0;
}

function matchesValue(step, value) {
  if (!step.hasV) {
    return false;
  }
  return Array.isArray(step.v) ? containsValue(step.v, value) : eq(step.v, value);
}

// Шаги с флагом cur сверяются с текущим значением сразу при входе в контроль,
// а не только при изменении топика. mayFire = false — вводная проверка при
// создании события: шаги засчитываются, но событие не срабатывает.
function enterNode(node, state, nowSec, mayFire) {
  if (!node || !state) {
    return false;
  }

  if (node.k === "step") {
    if (!node.cur || isDead(node, state, nowSec)) {
      return false;
    }
    return matchesValue(node, dev[node.t]);
  }

  var items = node.items || [];
  var index;

  if (isDead(node, state, nowSec)) {
    restart(node, state, nowSec);
    return false;
  }

  if (node.k === "or") {
    for (index = 0; index < items.length; index++) {
      if (enterNode(items[index], state.children[index], nowSec, mayFire)) {
        restart(node, state, nowSec);
        return mayFire;
      }
    }
    return false;
  }

  if (node.k === "and") {
    var complete = true;
    for (index = 0; index < items.length; index++) {
      if (
        !state.hit[index] &&
        enterNode(items[index], state.children[index], nowSec, mayFire)
      ) {
        state.hit[index] = true;
      }
      if (!state.hit[index]) {
        complete = false;
      }
    }
    if (complete) {
      restart(node, state, nowSec);
      return mayFire;
    }
    return false;
  }

  // seq: текущий шаг засчитан — сразу переходим к следующему
  while (state.i < items.length) {
    if (!enterNode(items[state.i], state.children[state.i], nowSec, mayFire)) {
      return false;
    }
    state.i += 1;
    if (state.i >= items.length) {
      restart(node, state, nowSec);
      return mayFire;
    }
    startNode(items[state.i], state.children[state.i], nowSec);
  }

  return false;
}

function restart(node, state, nowSec) {
  startNode(node, state, nowSec);
}

// Возвращает true, если узел сработал на этом событии.
function deliver(node, state, ev, nowSec) {
  if (!node) {
    return false;
  }

  if (node.k === "step") {
    if (isDead(node, state, nowSec)) {
      return false;
    }
    return matchesStep(node, state, ev);
  }

  if (!state) {
    return false;
  }

  var items = node.items || [];
  var index;

  // Истёк контроль группы — она сразу начинает новый цикл.
  if (isDead(node, state, nowSec)) {
    restart(node, state, nowSec);
    return false;
  }

  if (node.k === "or") {
    for (index = 0; index < items.length; index++) {
      if (deliver(items[index], state.children[index], ev, nowSec)) {
        restart(node, state, nowSec);
        return true;
      }
    }
    return false;
  }

  if (node.k === "and") {
    var complete = true;
    for (index = 0; index < items.length; index++) {
      if (!state.hit[index]) {
        if (deliver(items[index], state.children[index], ev, nowSec)) {
          state.hit[index] = true;
        }
      }
      if (!state.hit[index]) {
        complete = false;
      }
    }
    if (complete) {
      restart(node, state, nowSec);
      return true;
    }
    return false;
  }

  var current = state.i;
  if (!deliver(items[current], state.children[current], ev, nowSec)) {
    return false;
  }

  state.i = current + 1;
  if (state.i >= items.length) {
    restart(node, state, nowSec);
    return true;
  }

  startNode(items[state.i], state.children[state.i], nowSec);
  return false;
}

// --- состояние в виртуальном устройстве -----------------------------------

function packState(node, state) {
  if (!node) {
    return null;
  }
  if (node.k === "step") {
    return state
      ? { s: state.started, d: state.deadline, l: state.last }
      : null;
  }

  var items = node.items || [];
  var packed = { c: [] };
  if (node.k === "seq") {
    packed.i = state ? state.i : 0;
  }
  if (node.k === "and") {
    packed.h = state ? state.hit : [];
  }
  for (var index = 0; index < items.length; index++) {
    packed.c.push(packState(items[index], state ? state.children[index] : null));
  }
  return packed;
}

function unpackState(node, state, packed) {
  if (!node || !state || !packed) {
    return false;
  }

  if (node.k === "step") {
    state.started = packed.s || 0;
    state.deadline = packed.d || 0;
    state.last = typeof packed.l === "number" ? packed.l : null;
    return true;
  }

  var items = node.items || [];
  if (!packed.c || packed.c.length !== items.length) {
    return false;
  }
  if (node.k === "seq") {
    state.i = packed.i || 0;
  }
  if (node.k === "and") {
    state.hit = packed.h || [];
  }
  for (var index = 0; index < items.length; index++) {
    if (!unpackState(items[index], state.children[index], packed.c[index])) {
      return false;
    }
  }
  return true;
}

// Подпись шаблона: если событие отредактировали, сохранённое состояние не подходит.
function signature(pattern) {
  var text = JSON.stringify(pattern);
  var hash = 0;
  for (var index = 0; index < text.length; index++) {
    hash = (hash * 31 + text.charCodeAt(index)) % 2147483647;
  }
  return text.length + ":" + hash;
}

// Статусы листовых шагов по порядку: ждёт / сработал / истёк / —.
function collectSteps(node, state, nowSec, status, out) {
  if (!node) {
    return;
  }

  if (node.k === "step") {
    if (status === "fired") {
      out.push("сработал");
    } else if (status === "idle") {
      out.push("—");
    } else if (isDead(node, state, nowSec)) {
      out.push("истёк");
    } else {
      out.push("ждёт");
    }
    return;
  }

  if (status !== "active") {
    var idle = node.items || [];
    for (var idleIndex = 0; idleIndex < idle.length; idleIndex++) {
      collectSteps(idle[idleIndex], null, nowSec, status, out);
    }
    return;
  }

  var items = node.items || [];
  var index;

  if (node.k === "seq") {
    for (index = 0; index < items.length; index++) {
      if (index < state.i) {
        collectSteps(items[index], state.children[index], nowSec, "fired", out);
      } else if (index === state.i) {
        collectSteps(items[index], state.children[index], nowSec, "active", out);
      } else {
        collectSteps(items[index], state.children[index], nowSec, "idle", out);
      }
    }
    return;
  }

  if (node.k === "and") {
    for (index = 0; index < items.length; index++) {
      collectSteps(
        items[index],
        state.children[index],
        nowSec,
        state.hit[index] ? "fired" : "active",
        out
      );
    }
    return;
  }

  for (index = 0; index < items.length; index++) {
    collectSteps(items[index], state.children[index], nowSec, "active", out);
  }
}

function describe(node, state, nowSec) {
  if (!node || !state) {
    return "ждёт";
  }

  if (node.k === "seq") {
    var total = (node.items || []).length;
    return "шаг " + Math.min(state.i + 1, total) + " из " + total;
  }

  if (node.k === "and") {
    var all = (node.items || []).length;
    var matched = 0;
    for (var index = 0; index < state.hit.length; index++) {
      if (state.hit[index]) {
        matched++;
      }
    }
    return matched === 0 ? "ждёт" : "событий " + matched + " из " + all;
  }

  return "ждёт";
}

function writeCells(id, nowSec) {
  var spec = specs[id];
  var state = states[id];
  if (!spec || !state) {
    return;
  }

  var statuses = [];
  collectSteps(spec.pattern, state, nowSec, "active", statuses);

  var current = 0;
  for (var index = 0; index < statuses.length; index++) {
    if (statuses[index] === "ждёт") {
      current = index + 1;
      break;
    }
  }

  set(id, "state", describe(spec.pattern, state, nowSec));
  set(id, "step", current);
  set(id, "steps", statuses.length);

  for (var number = 1; number <= statuses.length; number++) {
    set(id, "step_" + number, statuses[number - 1]);
  }

  set(
    id,
    "saved",
    JSON.stringify({
      v: STORAGE_VERSION,
      sig: signature(spec.pattern),
      s: packState(spec.pattern, state)
    })
  );
}

function defineDevice(id, title, stepCount) {
  var cells = {
    state: {
      title: "Состояние",
      type: "text",
      readonly: false,
      value: "ждёт"
    },
    step: {
      title: "Текущий шаг",
      type: "value",
      readonly: false,
      value: 0,
      min: 0,
      max: 1000
    },
    steps: {
      title: "Всего шагов",
      type: "value",
      readonly: false,
      value: stepCount,
      min: 0,
      max: 1000
    },
    at: {
      title: "Последнее срабатывание",
      type: "value",
      readonly: false,
      value: 0,
      min: 0,
      max: 864000000000000
    },
    count: {
      title: "Срабатываний",
      type: "value",
      readonly: false,
      value: 0,
      min: 0,
      max: 1000000000
    },
    saved: {
      title: "Служебное состояние",
      type: "text",
      readonly: false,
      value: ""
    }
  };

  for (var number = 1; number <= stepCount; number++) {
    cells["step_" + number] = {
      title: "Шаг " + number,
      type: "text",
      readonly: false,
      value: "ждёт"
    };
  }

  vdev.ensure(id, "Событие: " + title, cells);
}

function restore(id) {
  var spec = specs[id];
  var saved = dev[id + "/saved"];
  if (!spec || !saved) {
    return false;
  }

  var data;
  try {
    data = JSON.parse(saved);
  } catch (error) {
    return false;
  }

  if (!data || data.v !== STORAGE_VERSION || data.sig !== signature(spec.pattern)) {
    return false;
  }

  return unpackState(spec.pattern, states[id], data.s);
}

// defs: { "event_dver": { title: "дверь", pattern: {…} } }
exports.define = function (defs) {
  var at = now();

  for (var id in defs) {
    if (!defs.hasOwnProperty(id)) {
      continue;
    }

    var spec = defs[id];
    specs[id] = spec;
    states[id] = newState(spec.pattern);
    counters[id] = dev[id + "/count"] || 0;

    var steps = leafSteps(spec.pattern, []).length;
    defineDevice(id, spec.title || id, steps);

    if (!restore(id)) {
      startNode(spec.pattern, states[id], at);
      enterNode(spec.pattern, states[id], at, false);
    }

    writeCells(id, at);
  }
};

// handlers: { "event_dver": function () {…} }
exports.on = function (map) {
  for (var id in map) {
    if (map.hasOwnProperty(id)) {
      handlers[id] = map[id];
    }
  }
};

exports.handle = function (id, topic, value) {
  var spec = specs[id];
  if (!spec) {
    return;
  }

  var at = now();
  var fired = deliver(
    spec.pattern,
    states[id],
    { topic: topic, value: value },
    at
  );

  if (!fired) {
    fired = enterNode(spec.pattern, states[id], at, true);
  }

  writeCells(id, at);

  if (!fired) {
    return;
  }

  counters[id] = (counters[id] || 0) + 1;
  set(id, "at", at);
  set(id, "count", counters[id]);
  set(id, "state", "сработало " + human(at));

  if (handlers[id]) {
    handlers[id]();
  }
};
