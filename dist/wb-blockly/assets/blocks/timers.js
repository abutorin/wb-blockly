// Встроенные блоки: таймеры.
export function register({ generator, helpers }) {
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
    return helpers.timerDeviceId(timerName(block));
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
    helpers.addTimer(timerName, actionCode);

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
    helpers.timerModule();
    return [unitsSeconds(block), generator.ORDER_ATOMIC];
  };

  generator.forBlock['timer_time'] = function (block) {
    helpers.timerModule();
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
      helpers.addTimerHandler(deviceId, body);
    }
    return '';
  };
}
