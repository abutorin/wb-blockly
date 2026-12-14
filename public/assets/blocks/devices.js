// Встроенные блоки: устройства и действия.
const ALIAS_PREFIX = '@alias:';

export function register({ Blockly, generator, helpers }) {
  const aliases = new Map();
  const topicKeys = new Map();

  function aliasName(block) {
    const field = block.getField('TOPIC');
    const model =
      field && typeof field.getVariable === 'function'
        ? field.getVariable()
        : null;
    return (model ? model.getName() : '') || 'псевдоним';
  }

  function registerAlias(name, topic) {
    const existing = topicKeys.get(name);
    if (existing) {
      return existing;
    }

    const base = helpers.slugify(name) || 'topic';
    let key = base;
    let index = 2;
    while (aliases.has(key)) {
      key = base + '_' + index;
      index += 1;
    }

    topicKeys.set(name, key);
    aliases.set(key, topic);
    return key;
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
      if (topic.startsWith(ALIAS_PREFIX)) {
        const nested = topicKeys.get(topic.slice(ALIAS_PREFIX.length));
        topic = nested ? aliases.get(nested) || '' : '';
      }
      registerAlias(aliasName(block), topic || '');
    }
  }

  helpers.onInit(function (workspace) {
    aliases.clear();
    topicKeys.clear();
    scanAliases(workspace);
  });

  helpers.addSection('prelude', 20, function () {
    if (!aliases.size) {
      return '';
    }
    const entries = [...aliases.entries()]
      .map(([key, topic]) => '  ' + key + ': ' + helpers.quote(topic))
      .join(',\n');
    return 'var __wbAliases = {\n' + entries + '\n};';
  });

  helpers.registerButtonCallback('CREATE_TOPIC', function (workspace) {
    Blockly.Variables.createVariableButtonHandler(workspace, undefined, 'topic');
  });

  generator.forBlock['topic_alias_define'] = function () {
    return '';
  };

  // Значение поля «@alias:<имя>» приходит из списка топиков, когда выбран
  // псевдоним, а не сам топик — см. dynamic_control_menu_extension.
  generator.forBlock['devicecontrol'] = function (block) {
    const control = block.getFieldValue('control');
    if (control.startsWith(ALIAS_PREFIX)) {
      const key = topicKeys.get(control.slice(ALIAS_PREFIX.length));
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
