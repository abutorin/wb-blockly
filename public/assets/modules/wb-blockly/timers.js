// Рантайм именованных таймеров wb-blockly.
// Устанавливается в /etc/wb-rules-modules/wb-blockly/timers.js,
// подключается из правил: var __wbTimers = require("wb-blockly/timers");
// Код намеренно на ECMAScript 5 — так же, как остальные правила wb-rules.

var vdev = require("wb-blockly/vdev");

exports.apiVersion = 1;

var firedAt = {};

function now() {
  return Math.floor(Date.now() / 1000);
}

function pad2(value) {
  return value < 10 ? "0" + value : "" + value;
}

function human(at) {
  var date = new Date(at * 1000);
  var today = new Date();
  var time =
    pad2(date.getHours()) +
    ":" +
    pad2(date.getMinutes()) +
    ":" +
    pad2(date.getSeconds());
  var sameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();
  if (sameDay) {
    return time;
  }
  return pad2(date.getDate()) + "." + pad2(date.getMonth() + 1) + " " + time;
}

// Запись в dev публикует сообщение даже при том же значении,
// поэтому пишем только реальные изменения.
function set(deviceId, cell, value) {
  if (dev[deviceId + "/" + cell] !== value) {
    dev[deviceId + "/" + cell] = value;
  }
}

function refresh(deviceId) {
  var at = dev[deviceId + "/at"];
  if (at > 0) {
    var left = at - now();
    set(deviceId, "left", left > 0 ? left : 0);
    set(deviceId, "human", human(at));
  } else {
    set(deviceId, "left", 0);
    set(deviceId, "human", "");
  }
}

function duration(deviceId) {
  return dev[deviceId + "/dur"];
}

function defineDevice(deviceId, name) {
  vdev.ensure(deviceId, "Таймер: " + name, {
    at: {
      title: "Время срабатывания",
      type: "value",
      readonly: false,
      value: 0,
      min: 0,
      max: 864000000000000
    },
    dur: {
      title: "Длительность",
      type: "value",
      readonly: false,
      value: 0,
      min: 0,
      max: 864000000000000,
      units: "s"
    },
    left: {
      title: "Осталось",
      type: "value",
      readonly: false,
      value: 0,
      min: 0,
      max: 864000000000000,
      units: "s"
    },
    human: {
      title: "Сработает",
      type: "text",
      readonly: false,
      value: ""
    }
  });
}

// devices: { "timer_fan": "вентилятор" }
exports.define = function (devices) {
  for (var deviceId in devices) {
    if (devices.hasOwnProperty(deviceId)) {
      defineDevice(deviceId, devices[deviceId]);
    }
  }
};

exports.start = function (deviceId, seconds) {
  if (!(seconds > 0)) {
    return;
  }
  firedAt[deviceId] = 0;
  dev[deviceId + "/dur"] = seconds;
  dev[deviceId + "/at"] = now() + seconds;
  refresh(deviceId);
};

exports.extend = function (deviceId) {
  var seconds = duration(deviceId);
  if (!(seconds > 0)) {
    return;
  }
  dev[deviceId + "/at"] = now() + seconds;
  refresh(deviceId);
};

exports.stop = function (deviceId) {
  firedAt[deviceId] = 0;
  dev[deviceId + "/at"] = 0;
  dev[deviceId + "/dur"] = 0;
  refresh(deviceId);
};

// handlers: { "timer_fan": function () { … } }
exports.tick = function (handlers) {
  var current = now();
  for (var deviceId in handlers) {
    if (!handlers.hasOwnProperty(deviceId)) {
      continue;
    }
    var at = dev[deviceId + "/at"];
    if (at > 0 && at <= current) {
      dev[deviceId + "/at"] = 0;
      refresh(deviceId);
      // Если запись в at не прошла (ячейка readonly), не дёргаем обработчик
      // каждую секунду: срабатываем один раз на каждый дедлайн.
      if (firedAt[deviceId] !== at) {
        firedAt[deviceId] = at;
        handlers[deviceId]();
      }
    } else {
      firedAt[deviceId] = 0;
      refresh(deviceId);
    }
  }
};

exports.timeOfDay = function (hours, minutes) {
  var current = new Date();
  var target = new Date(
    current.getFullYear(),
    current.getMonth(),
    current.getDate(),
    hours,
    minutes,
    0,
    0
  );
  var seconds = Math.round((target.getTime() - current.getTime()) / 1000);
  if (seconds <= 0) {
    seconds += 86400;
  }
  return seconds;
};
