// Встроенные блоки: правила wb-rules.
// register() вызывается до определения блоков из rules.json.
export function register({ generator, helpers }) {
  const validationControls = [];

  helpers.onInit(function () {
    validationControls.length = 0;
  });

  function addValidationControl(name) {
    if (!validationControls.includes(name)) {
      validationControls.push(name);
    }
  }

  helpers.addSection('prelude', 10, function () {
    if (validationControls.length === 0) {
      return '';
    }
    return (
      'validation_device = getDevice("rule_validation_values");\n' +
      'if (!validation_device) {\n' +
      '  validation_device = defineVirtualDevice("rule_validation_values", {\n' +
      '    title: "rule_validation_values"\n' +
      '  });\n' +
      '}\n' +
      validationControls
        .map(
          (name) =>
            'validation_device.addControl("' + name + '", {\n' +
            '  type: "value",\n' +
            '  readonly: true,\n' +
            '  value: 0\n' +
            '});',
        )
        .join('\n')
    );
  });

  generator.forBlock['event'] = function (block) {
    const deviceControl = generator.valueToCode(
      block,
      'deviceControl',
      generator.ORDER_NONE,
    );
    return ['whenChanged: ' + deviceControl, generator.ORDER_ATOMIC];
  };

  generator.forBlock['event_push_button'] = function (block) {
    const deviceControl = generator.valueToCode(
      block,
      'deviceControl',
      generator.ORDER_NONE,
    );
    return ['whenChanged: ' + deviceControl, generator.ORDER_ATOMIC];
  };

  generator.forBlock['event_with_delta'] = function (block) {
    const deviceControl = generator.valueToCode(
      block,
      'deviceControl',
      generator.ORDER_NONE,
    );
    return ['whenChanged: ' + deviceControl, generator.ORDER_ATOMIC];
  };

  generator.forBlock['rule_changed'] = function (block) {
    const ruleName = block.getFieldValue('rule_name');
    const valueEvent = generator.valueToCode(
      block,
      'event',
      generator.ORDER_ATOMIC,
    );

    const eventBlock = block.getInputTargetBlock('event');
    if (!eventBlock) {
      return '';
    }

    const actionCode = generator.statementToCode(block, 'action');
    let statements = actionCode;

    if (eventBlock.type === 'event_with_delta') {
      const ticket = generator.valueToCode(
        eventBlock,
        'deviceControl',
        generator.ORDER_NONE,
      );
      const delta = eventBlock.getFieldValue('delta');

      statements =
        'new_value = dev[' + ticket + ']\n' +
        'delta_value = Math.abs(dev["rule_validation_values/' + ruleName + '"] - new_value);\n' +
        'if (delta_value>' + delta + '){\n' +
        '  dev["rule_validation_values/' + ruleName + '"] = new_value;\n' +
        helpers.addPad(actionCode, 0) + '\n}\n';

      addValidationControl(ruleName);
    } else if (eventBlock.type === 'event_push_button') {
      const ticket = generator.valueToCode(
        eventBlock,
        'deviceControl',
        generator.ORDER_NONE,
      );

      statements =
        'if (dev[' + ticket + ']==1 || dev[' + ticket + ']==true) {\n' +
        helpers.addPad(actionCode, 0) + '\n}\n';
    }

    return (
      'defineRule("' + ruleName + '", {\n' +
      '  ' + valueEvent + ',\n' +
      '  then: function(newValue, devName, cellName) {\n' +
      '    ' + helpers.addPad(statements, 4) + ' }\n' +
      '});'
    );
  };

  generator.forBlock['rule_cron'] = function (block) {
    const ruleName = block.getFieldValue('rule_name');
    const units = block.getFieldValue('units');
    const period = block.getFieldValue('period') || 1;

    const actionCode = generator.statementToCode(block, 'action');

    return (
      'defineRule("' + ruleName + '", {\n' +
      '  when: cron("@every ' + period + units + '"),\n' +
      '  then: function() {\n' +
      '    ' + helpers.addPad(actionCode, 4) + ' }\n' +
      '});'
    );
  };
}
