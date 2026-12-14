// Встроенные блоки: составные события (последовательность, набор, альтернатива).
// Мутатор event_step_options регистрируется здесь до определения блоков из events.json.

const GROUP_KINDS = {
  event_group_sequence: 'seq',
  event_group_unordered: 'and',
  event_group_any: 'or',
};

const OPTION_ORDER = ['value', 'delta', 'time', 'current'];

const MARKER_BY_OPTION = {
  value: 'event_marker_value',
  delta: 'event_marker_delta',
  time: 'event_marker_time',
  current: 'event_marker_current',
};

const OPTION_BY_MARKER = {
  event_marker_value: 'value',
  event_marker_delta: 'delta',
  event_marker_time: 'time',
  event_marker_current: 'current',
};

function registerEventStepOptions(Blockly) {
  if (Blockly.Extensions.isRegistered('event_step_options')) {
    return;
  }

  // Шестерёнка, как у «если»: маркеры в мини-мастерской включают проверки шага.
  const mutator = {
    options_: [],

    saveExtraState() {
      return { options: this.options_.slice() };
    },

    loadExtraState(state) {
      this.applyOptions_((state && state.options) || []);
    },

    compose(rootBlock) {
      const options = [];
      let marker = rootBlock ? rootBlock.getInputTargetBlock('STACK') : null;
      while (marker) {
        const option = OPTION_BY_MARKER[marker.type];
        if (option && !options.includes(option)) {
          options.push(option);
        }
        marker = marker.getNextBlock();
      }
      this.applyOptions_(options);
    },

    decompose(workspace) {
      const container = workspace.newBlock('event_options_container');
      if (typeof container.initSvg === 'function') {
        container.initSvg();
      }

      let connection = container.getInput('STACK').connection;
      for (const option of OPTION_ORDER) {
        if (!this.options_.includes(option)) {
          continue;
        }
        const marker = workspace.newBlock(MARKER_BY_OPTION[option]);
        if (typeof marker.initSvg === 'function') {
          marker.initSvg();
        }
        connection.connect(marker.previousConnection);
        connection = marker.nextConnection;
      }

      return container;
    },

    applyOptions_(options) {
      const wanted = OPTION_ORDER.filter((option) => options.includes(option));
      // «сверять с текущим» имеет смысл только вместе с проверкой значения
      if (wanted.includes('current') && !wanted.includes('value')) {
        wanted.unshift('value');
      }
      this.options_ = wanted;

      // Хвост «изменится» — только когда проверок нет.
      if (wanted.length > 0 && this.getInput('CHANGE_LABEL')) {
        this.removeInput('CHANGE_LABEL');
      }
      if (wanted.length === 0 && !this.getInput('CHANGE_LABEL')) {
        this.appendDummyInput('CHANGE_LABEL').appendField('изменится');
      }

      for (const option of [...OPTION_ORDER].reverse()) {
        if (!wanted.includes(option)) {
          this.removeOption_(option);
        }
      }
      for (const option of OPTION_ORDER) {
        if (wanted.includes(option)) {
          this.addOption_(option);
        }
      }

      this.refreshValueWord_();

      if (this.rendered) {
        this.render();
      }
    },

    addOption_(option) {
      if (option === 'value' && !this.getInput('VALUE')) {
        this.appendDummyInput('VALUE_LABEL').appendField(
          new Blockly.FieldLabel('стало'),
          'VALUE_WORD',
        );
        this.appendValueInput('VALUE');
      }
      if (option === 'delta' && !this.getInput('DELTA_LABEL')) {
        this.appendDummyInput('DELTA_LABEL')
          .appendField('изменилось на от')
          .appendField(new Blockly.FieldNumber(0.1, 0), 'DELTA_MIN')
          .appendField('до')
          .appendField(new Blockly.FieldNumber(0, 0), 'DELTA_MAX');
      }
      if (option === 'time' && !this.getInput('TIMEOUT')) {
        this.appendDummyInput('TIME_LABEL').appendField('в течение');
        this.appendValueInput('TIMEOUT').setCheck('duration');
      }

    },

    refreshValueWord_() {
      const word = this.getField('VALUE_WORD');
      if (!word) {
        return;
      }
      word.setValue(
        this.options_.includes('current') ? 'стало или установлено' : 'стало',
      );
    },

    removeOption_(option) {
      if (option === 'value' && this.getInput('VALUE')) {
        this.removeInput('VALUE');
        this.removeInput('VALUE_LABEL');
      }
      if (option === 'delta' && this.getInput('DELTA_LABEL')) {
        this.removeInput('DELTA_LABEL');
      }
      if (option === 'time' && this.getInput('TIMEOUT')) {
        this.removeInput('TIMEOUT');
        this.removeInput('TIME_LABEL');
      }

    },
  };

  const helper = function () {
    this.applyOptions_([]);
  };

  Blockly.Extensions.registerMutator('event_step_options', mutator, helper, [
    'event_marker_value',
    'event_marker_delta',
    'event_marker_time',
    'event_marker_current',
  ]);
}

const EVENT_MODULE = 'wb-blockly/events';

export function register({ Blockly, generator, helpers }) {
  registerEventStepOptions(Blockly);

  const events = new Map();
  const handlers = new Map();
  let moduleUsed = false;

  helpers.onInit(function () {
    events.clear();
    handlers.clear();
    moduleUsed = false;
  });

  function quote(value) {
    return helpers.quote(value);
  }

  function eventId(name) {
    moduleUsed = true;
    return 'event_' + (helpers.slugify(name) || helpers.hashId(name));
  }

  function rulesCode() {
    const parts = [];
    for (const [id, def] of events) {
      if (!def.topics.length) {
        continue;
      }
      const topics = [...new Set(def.topics)].join(', ');
      parts.push(
        'defineRule(' +
          quote('__wb_events_' + id) +
          ', {\n' +
          '  whenChanged: [' +
          topics +
          '],\n' +
          '  then: function (newValue, devName, cellName) {\n' +
          '    __wbEvents.handle(' +
          quote(id) +
          ', devName + "/" + cellName, newValue);\n' +
          '  }\n' +
          '});',
      );
    }
    return parts.join('\n');
  }

  function handlersCode() {
    if (!handlers.size) {
      return '';
    }
    const ids = [...handlers.keys()];
    const functions = ids
      .map(
        (id) =>
          'function __wbEventFire_' +
          id +
          '() {\n' +
          handlers.get(id) +
          '}',
      )
      .join('\n\n');
    const map =
      'var __wbEventHandlers = {\n' +
      ids
        .map((id) => '  ' + quote(id) + ': __wbEventFire_' + id)
        .join(',\n') +
      '\n};';
    return functions + '\n\n' + map + '\n__wbEvents.on(__wbEventHandlers);';
  }

  helpers.addSection('prelude', 30, function () {
    if (!moduleUsed) {
      return '';
    }
    let code = 'var __wbEvents = require(' + quote(EVENT_MODULE) + ');';
    const ids = [...events.keys()];
    if (ids.length) {
      const entries = ids.map(
        (id) =>
          '  ' +
          quote(id) +
          ': {title: ' +
          quote(events.get(id).title) +
          ', pattern: ' +
          events.get(id).pattern +
          '}',
      );
      code += '\n\n__wbEvents.define({\n' + entries.join(',\n') + '\n});';
    }
    return code;
  });

  helpers.addSection('epilogue', 20, function () {
    if (!moduleUsed) {
      return '';
    }
    const parts = [];
    const rules = rulesCode();
    if (rules) {
      parts.push(rules);
    }
    const map = handlersCode();
    if (map) {
      parts.push(map);
    }
    return parts.join('\n\n');
  });

  helpers.registerButtonCallback('CREATE_EVENT', function (workspace) {
    Blockly.Variables.createVariableButtonHandler(workspace, undefined, 'event');
  });

  function eventName(block) {
    const field = block.getField('EVENT');
    const model =
      field && typeof field.getVariable === 'function'
        ? field.getVariable()
        : null;
    return model ? model.getName() : '';
  }

  function durationSeconds(block) {
    const value = Number(block.getFieldValue('value')) || 0;
    switch (block.getFieldValue('units')) {
      case 'm':
        return '(' + value + ')*60';
      case 'h':
        return '(' + value + ')*3600';
      default:
        return String(value);
    }
  }

  // Шаблон события — данные, а не код, поэтому блоки обходим напрямую.
  function itemCode(block, context) {
    if (!block) {
      return '';
    }

    if (block.type === 'event_step') {
      const topic = generator.valueToCode(block, 'topic', generator.ORDER_NONE);
      if (!topic) {
        return '';
      }
      context.topics.push(topic);

      let code = '{k:"step",t:' + topic;
      const value = block.getInput('VALUE')
        ? generator.valueToCode(block, 'VALUE', generator.ORDER_NONE)
        : '';
      code += value ? ',hasV:true,v:' + value : ',hasV:false';

      if (block.getInput('DELTA_LABEL')) {
        const min = Number(block.getFieldValue('DELTA_MIN')) || 0;
        const max = Number(block.getFieldValue('DELTA_MAX')) || 0;
        code += ',dMin:' + min;
        if (max > 0) {
          code += ',dMax:' + max;
        }
      }

      const timeout = block.getInput('TIMEOUT')
        ? generator.valueToCode(block, 'TIMEOUT', generator.ORDER_NONE)
        : '';
      if (timeout) {
        code += ',d:' + timeout;
      }

      // сверять текущее значение при входе в контроль шага
      const options = block.options_ ?? [];
      if (value && options.includes('current')) {
        code += ',cur:true';
      }

      return code + '}';
    }

    if (GROUP_KINDS[block.type]) {
      const items = bodyItems(block.getInputTargetBlock('BODY'), context);
      if (items.length === 0) {
        return '';
      }
      if (items.length === 1) {
        return items[0];
      }
      return (
        '{k:"' + GROUP_KINDS[block.type] + '",items:[' + items.join(',') + ']}'
      );
    }

    return '';
  }

  function bodyItems(first, context) {
    const items = [];
    let block = first;
    while (block) {
      const code = itemCode(block, context);
      if (code) {
        items.push(code);
      }
      block = block.getNextBlock();
    }
    return items;
  }

  generator.forBlock['event_define'] = function (block) {
    const name = eventName(block) || 'событие';
    const id = eventId(name);
    const context = { topics: [] };
    const items = bodyItems(block.getInputTargetBlock('BODY'), context);

    let pattern = '';
    if (items.length === 1) {
      pattern = items[0];
    } else if (items.length > 1) {
      pattern = '{k:"seq",items:[' + items.join(',') + ']}';
    }

    if (pattern) {
      events.set(id, { title: name, pattern, topics: context.topics });
    }

    return '';
  };

  generator.forBlock['rule_event'] = function (block) {
    const id = eventId(eventName(block) || 'событие');
    const body = generator.statementToCode(block, 'action');
    if (body.trim()) {
      handlers.set(id, body);
    }
    return '';
  };

  generator.forBlock['event_duration'] = function (block) {
    return [durationSeconds(block), generator.ORDER_ATOMIC];
  };

  // Шаги и группы не превращаются в код сами по себе: их разбирает блок «Событие».
  for (const type of [
    'event_step',
    'event_group_sequence',
    'event_group_unordered',
    'event_group_any',
  ]) {
    generator.forBlock[type] = () => '';
  }
}
