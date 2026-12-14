// Встроенные блоки: таймеры.
// Прелюд (40) — модуль wb-blockly/timers и устройства таймеров,
// эпилог (10) — правила-тикер и правила «Через …».

const TIMER_MODULE = 'wb-blockly/timers';

export function register({ Blockly, generator, helpers }) {
  const devices = new Map();
  const handlers = new Map();
  const timers = new Map();
  let moduleUsed = false;

  helpers.onInit(function () {
    devices.clear();
    handlers.clear();
    timers.clear();
    moduleUsed = false;
  });

  function tickerCode(deviceIds) {
    const functions = deviceIds
      .map(
        (deviceId) =>
          'function __wbTimerFire_' +
          deviceId +
          '() {' +
          (handlers.get(deviceId) || [])
            .map((body) => helpers.addPad('\n' + body, 2))
            .join('\n') +
          '\n}\n',
      )
      .join('\n');

    const map =
      'var __wbTimerHandlers = {\n' +
      deviceIds
        .map(
          (deviceId) =>
            '  ' + helpers.quote(deviceId) + ': __wbTimerFire_' + deviceId,
        )
        .join(',\n') +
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

  function timerRuleCode(name, body) {
    return (
      'defineRule("_' +
      name +
      '",{\n' +
      '  when: function () {\n' +
      '    return timers.' +
      name +
      '.firing;\n' +
      '  },\n' +
      '  then: function () {' +
      helpers.addPad('\n' + body, 2) +
      '\n' +
      '  }\n' +
      '});'
    );
  }

  helpers.addSection('prelude', 40, function () {
    if (!moduleUsed) {
      return '';
    }
    let code = 'var __wbTimers = require(' + helpers.quote(TIMER_MODULE) + ');';
    if (devices.size) {
      code +=
        '\n\n__wbTimers.define({\n' +
        [...devices.entries()]
          .map(
            ([deviceId, name]) =>
              '  ' + helpers.quote(deviceId) + ': ' + helpers.quote(name),
          )
          .join(',\n') +
        '\n});';
    }
    return code;
  });

  helpers.addSection('epilogue', 10, function () {
    const parts = [];
    const deviceIds = [...devices.keys()];
    if (moduleUsed && deviceIds.length) {
      parts.push(tickerCode(deviceIds));
    }
    for (const [name, body] of timers) {
      parts.push(timerRuleCode(name, body));
    }
    return parts.join('\n');
  });

  helpers.registerButtonCallback('CREATE_TIMER', function (workspace) {
    Blockly.Variables.createVariableButtonHandler(workspace, undefined, 'timer');
  });

  function timerName(block) {
    const field = block.getField('TIMER');
    const model =
      field && typeof field.getVariable === 'function'
        ? field.getVariable()
        : null;
    const name = model ? model.getName() : '';
    return name || 'таймер';
  }

  function timerDeviceId(block) {
    const name = timerName(block);
    moduleUsed = true;
    const deviceId = 'timer_' + (helpers.slugify(name) || helpers.hashId(name));
    if (!devices.has(deviceId)) {
      devices.set(deviceId, name);
    }
    return deviceId;
  }

  function addTimerHandler(deviceId, body) {
    let list = handlers.get(deviceId);
    if (!list) {
      list = [];
      handlers.set(deviceId, list);
    }
    list.push(body);
  }

  function periodArgument(block) {
    const period = generator.valueToCode(
      block,
      'period',
      generator.ORDER_NONE,
    );
    return period ? ', ' + period : '';
  }

  function unitsSeconds(block) {
    const value = block.getFieldValue('value');
    switch (block.getFieldValue('units')) {
      case 'min':
        return '(' + value + ')*60';
      case 'hour':
        return '(' + value + ')*3600';
      default:
        return String(value);
    }
  }

  generator.forBlock['settimeout'] = function (block) {
    const unit = block.getFieldValue('period_units');
    const period = generator.valueToCode(
      block,
      'period',
      generator.ORDER_NONE,
    );
    const actionCode = generator.statementToCode(block, 'action');

    let periodValue = period;
    switch (unit) {
      case 'sec':
        periodValue = '(' + period + ')*1000';
        break;
      case 'min':
        periodValue = '(' + period + ')*1000*60';
        break;
    }

    const timerName = 'timer_' + helpers.hashId(block.id);
    timers.set(timerName, actionCode);

    return 'startTimer("' + timerName + '", ' + periodValue + ');\n';
  };

  generator.forBlock['timer_start'] = function (block) {
    return (
      '__wbTimers.start("' +
      timerDeviceId(block) +
      '"' +
      periodArgument(block) +
      ');\n'
    );
  };

  generator.forBlock['timer_stop'] = function (block) {
    return '__wbTimers.stop("' + timerDeviceId(block) + '");\n';
  };

  generator.forBlock['timer_extend'] = function (block) {
    return '__wbTimers.extend("' + timerDeviceId(block) + '");\n';
  };

  generator.forBlock['timer_duration'] = function (block) {
    moduleUsed = true;
    return [unitsSeconds(block), generator.ORDER_ATOMIC];
  };

  generator.forBlock['timer_time'] = function (block) {
    moduleUsed = true;
    const hours = block.getFieldValue('hours');
    const minutes = block.getFieldValue('minutes');
    return [
      '__wbTimers.timeOfDay(' + Number(hours) + ', ' + Number(minutes) + ')',
      generator.ORDER_FUNCTION_CALL,
    ];
  };

  generator.forBlock['timer_fire'] = function (block) {
    const deviceId = timerDeviceId(block);
    const body = generator.statementToCode(block, 'action');
    if (body.trim()) {
      addTimerHandler(deviceId, body);
    }
    return '';
  };
}
