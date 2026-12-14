// Встроенные блоки: устройства и действия.
export function register({ generator, helpers }) {
  let aliasesWrapped = false;

  function aliasName(block) {
    const field = block.getField('TOPIC');
    const model =
      field && typeof field.getVariable === 'function'
        ? field.getVariable()
        : null;
    return (model ? model.getName() : '') || 'псевдоним';
  }

  function scanAliases(workspace) {
    for (const block of workspace.getAllBlocks(false)) {
      if (block.type !== 'topic_alias_define') {
        continue;
      }
      const target = block.getInputTargetBlock('topic');
      let topic =
        target && typeof target.getFieldValue === 'function'
          ? target.getFieldValue('control')
          : '';
      if (topic.startsWith('@alias:')) {
        const nested = helpers.topicAliasKey(topic.slice('@alias:'.length));
        topic = nested ? helpers.topicAliasTopic(nested) : '';
      }
      helpers.addTopicAlias(aliasName(block), topic || '');
    }
  }

  if (!aliasesWrapped) {
    aliasesWrapped = true;
    const originalInit = generator.init.bind(generator);
    generator.init = function (workspace) {
      originalInit(workspace);
      scanAliases(workspace);
    };
  }

  generator.forBlock['topic_alias_define'] = function () {
    return '';
  };

  // Значение поля «@alias:<имя>» приходит из списка топиков, когда выбран
  // псевдоним, а не сам топик — см. dynamic_control_menu_extension.
  generator.forBlock['devicecontrol'] = function (block) {
    const control = block.getFieldValue('control');
    if (control.startsWith('@alias:')) {
      const key = helpers.topicAliasKey(control.slice('@alias:'.length));
      return [key ? '__wbAliases.' + key : '""', generator.ORDER_MEMBER];
    }
    return ['"' + control + '"', generator.ORDER_NONE];
  };

  generator.forBlock['devicecontrol_get'] = function (block) {
    const device = generator.valueToCode(
      block,
      'deviceControl',
      generator.ORDER_NONE,
    );
    return ['dev[' + device + ']', generator.ORDER_ATOMIC];
  };

  generator.forBlock['devicecontrol_set'] = function (block) {
    const device = generator.valueToCode(
      block,
      'deviceControl',
      generator.ORDER_NONE,
    );
    const value = generator.valueToCode(block, 'value', generator.ORDER_NONE);
    return 'dev[' + device + ']=' + value + ';\n';
  };

  generator.forBlock['action_turn_on'] = function (block) {
    const device = generator.valueToCode(
      block,
      'deviceControl',
      generator.ORDER_NONE,
    );
    return 'dev[' + device + ']=true;\n';
  };

  generator.forBlock['action_turn_off'] = function (block) {
    const device = generator.valueToCode(
      block,
      'deviceControl',
      generator.ORDER_NONE,
    );
    return 'dev[' + device + ']=false;\n';
  };

  generator.forBlock['action_toggle'] = function (block) {
    const device = generator.valueToCode(
      block,
      'deviceControl',
      generator.ORDER_NONE,
    );
    return 'dev[' + device + ']=! dev[' + device + '];\n';
  };

  generator.forBlock['action_turn_on_period'] = function (block) {
    const device = generator.valueToCode(
      block,
      'deviceControl',
      generator.ORDER_NONE,
    );
    const unit = block.getFieldValue('period_units');
    const period = generator.valueToCode(
      block,
      'period',
      generator.ORDER_NONE,
    );

    let periodValue = period;
    switch (unit) {
      case 'sec':
        periodValue = '(' + period + ')*1000';
        break;
      case 'min':
        periodValue = '(' + period + ')*1000*60';
        break;
    }

    return (
      'dev[' + device + ']=true;\n' +
      'setTimeout(function (){\n' +
      '  dev[' + device + ']=false;\n' +
      '}, ' + periodValue + ');\n'
    );
  };
}
