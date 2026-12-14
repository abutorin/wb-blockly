// Общая обвязка виртуальных устройств модулей wb-blockly.
// Устанавливается в /etc/wb-rules-modules/wb-blockly/vdev.js,
// подключается из модулей: var vdev = require("wb-blockly/vdev");
// Код намеренно на ECMAScript 5 — так же, как остальные правила wb-rules.

exports.apiVersion = 1;

function findControl(path) {
  if (typeof getControl !== "function") {
    return null;
  }
  try {
    return getControl(path);
  } catch (error) {
    return null;
  }
}

function isReadonly(control) {
  if (typeof control.getReadonly !== "function") {
    return true;
  }
  try {
    return !!control.getReadonly();
  } catch (error) {
    return true;
  }
}

function controlType(control) {
  if (typeof control.getType !== "function") {
    return null;
  }
  try {
    return control.getType();
  } catch (error) {
    return null;
  }
}

// Расхождение существующего устройства с описанной схемой.
function isOutdated(deviceId, cells) {
  for (var cellId in cells) {
    if (!cells.hasOwnProperty(cellId)) {
      continue;
    }

    var spec = cells[cellId];
    var control = findControl(deviceId + "/" + cellId);

    if (!control) {
      return true;
    }

    if (spec.type && controlType(control) && controlType(control) !== spec.type) {
      return true;
    }

    // Ячейку пишет модуль, а wb-rules отбрасывает записи в readonly-контрол.
    if (spec.readonly === false && isReadonly(control)) {
      return true;
    }
  }

  return false;
}

// Приводит устройство к описанной схеме. Если существующее устройство ей не
// соответствует (например, создано прошлой версией модуля с readonly-ячейками),
// оно пересоздаётся: значения ячеек wb-rules хранит и восстанавливает сам.
exports.ensure = function (deviceId, title, cells) {
  var device = getDevice(deviceId);

  if (device && isOutdated(deviceId, cells)) {
    if (typeof removeVirtualDevice === "function") {
      removeVirtualDevice(deviceId);
    }
    device = null;
    log("wb-blockly: " + deviceId + " пересоздано по схеме модуля");
  }

  if (!device) {
    defineVirtualDevice(deviceId, { title: title, cells: cells });
  }
};
