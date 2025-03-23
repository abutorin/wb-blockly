
function addPad(value, length) {
  return value.replaceAll('\n', '\n' + ''.padStart(length, ' '));
}

function hexToRgb(hex) {
  var result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : null;
}



function add_extensions(module) {
  function getExtraBlockState(block) {
    // TODO: This is a dupe of the BlockChange.getExtraBlockState code, do we
    //    want to make that public?
    if (block.saveExtraState) {
      const state = block.saveExtraState();
      return state ? JSON.stringify(state) : '';
    } else if (block.mutationToDom) {
      const state = block.mutationToDom();
      return state ? module.Xml.domToText(state) : '';
    }
    return '';
  }

  function createPlusField(args = undefined) {
    const plus = new module.FieldImage(plusImage, 15, 15, undefined, onClickPlus_);
    /**
     * Untyped args passed to block.plus when the field is clicked.
     * @type {?(Object|undefined)}
     * @private
     */
    plus.args_ = args;
    return plus;
  }

  function onClickPlus_(plusField) {
    // TODO: This is a dupe of the mutator code, anyway to unify?
    const block = plusField.getSourceBlock();

    if (block.isInFlyout) {
      return;
    }

    module.Events.setGroup(true);
    const oldExtraState = getExtraBlockState(block);
    block.plus(plusField.args_);
    const newExtraState = getExtraBlockState(block);

    if (oldExtraState != newExtraState) {
      module.Events.fire(new module.Events.BlockChange(
        block, 'mutation', null, oldExtraState, newExtraState));
    }
    module.Events.setGroup(false);
  }

  const plusImage =
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC' +
    '9zdmciIHZlcnNpb249IjEuMSIgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0Ij48cGF0aCBkPSJNMT' +
    'ggMTBoLTR2LTRjMC0xLjEwNC0uODk2LTItMi0ycy0yIC44OTYtMiAybC4wNzEgNGgtNC4wNz' +
    'FjLTEuMTA0IDAtMiAuODk2LTIgMnMuODk2IDIgMiAybDQuMDcxLS4wNzEtLjA3MSA0LjA3MW' +
    'MwIDEuMTA0Ljg5NiAyIDIgMnMyLS44OTYgMi0ydi00LjA3MWw0IC4wNzFjMS4xMDQgMCAyLS' +
    '44OTYgMi0ycy0uODk2LTItMi0yeiIgZmlsbD0id2hpdGUiIC8+PC9zdmc+Cg==';


  function createMinusField(args = undefined) {
    const minus = new module.FieldImage(minusImage, 15, 15, undefined, onClickMinus_);
    minus.args_ = args;
    return minus;
  }

  function onClickMinus_(minusField) {
    // TODO: This is a dupe of the mutator code, anyway to unify?
    const block = minusField.getSourceBlock();

    if (block.isInFlyout) {
      return;
    }

    module.Events.setGroup(true);
    const oldExtraState = getExtraBlockState(block);
    block.minus(minusField.args_);
    const newExtraState = getExtraBlockState(block);

    if (oldExtraState != newExtraState) {
      module.Events.fire(new module.Events.BlockChange(
        block, 'mutation', null, oldExtraState, newExtraState));
    }
    module.Events.setGroup(false);
  }

  const minusImage =
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAw' +
    'MC9zdmciIHZlcnNpb249IjEuMSIgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0Ij48cGF0aCBkPS' +
    'JNMTggMTFoLTEyYy0xLjEwNCAwLTIgLjg5Ni0yIDJzLjg5NiAyIDIgMmgxMmMxLjEwNCAw' +
    'IDItLjg5NiAyLTJzLS44OTYtMi0yLTJ6IiBmaWxsPSJ3aGl0ZSIgLz48L3N2Zz4K';

  const listCreateMutator = {

    itemCount_: 0,

    mutationToDom: function() {
      const container = module.utils.xml.createElement('mutation');
      container.setAttribute('items', this.itemCount_);
      return container;
    },

    domToMutation: function(xmlElement) {
      const targetCount = parseInt(xmlElement.getAttribute('items'), 10);
      this.updateShape_(targetCount);
    },

    saveExtraState: function() {
      return {
        'itemCount': this.itemCount_,
      };
    },

    loadExtraState: function(state) {
      this.updateShape_(state['itemCount']);
    },

    updateShape_: function(targetCount) {
      while (this.itemCount_ < targetCount) {
        this.addPart_();
      }
      while (this.itemCount_ > targetCount) {
        this.removePart_();
      }
      this.updateMinus_();
    },

    plus: function() {
      this.addPart_();
      this.updateMinus_();
    },

    minus: function() {
      if (this.itemCount_ == 0) {
        return;
      }
      this.removePart_();
      this.updateMinus_();
    },

    addPart_: function() {
      this.itemCount_++;
      const item_index = this.itemCount_ + 2;
      this.appendValueInput('item' + item_index)
        .setCheck("Boolean")
        .setAlign(module.ALIGN_RIGHT);
    },

    removePart_: function() {
      if (this.itemCount_ > 0)
      {
        const item_index = this.itemCount_ + 2;
        this.removeInput('item' + item_index);
      }
      this.itemCount_--;
    },

    updateMinus_: function() {
      const minusField = this.getField('MINUS');
      var append = this.itemCount_>0;
      if (minusField) {
        append = false;
        var removed = false;
        for (let item_index = 3; item_index <= this.itemCount_ + 2 - 1; item_index++) {
          const inputItem = this.getInput('item' + item_index);
          removed = inputItem.removeField('MINUS', true);
        }
        append = append || removed;
      }

      if (append){
        this.getInput('item'+(this.itemCount_+2)).insertFieldAt(0, createMinusField(), 'MINUS');
      }
    },
  };

   const listCreateHelper = function() {
    this.getInput('item2').insertFieldAt(0, createPlusField(), 'PLUS');
    this.updateShape_(0);
  };

  module.Extensions.registerMutator('extendable_items',
    listCreateMutator, listCreateHelper);
}

function hash_str(value){
  var result = '';
  for (let i = 0; i < value.length; i++) {
    result+=''+value.charCodeAt(i);
  }

  return result;
}

function load_converters(codeGenerator) {
  codeGenerator.rule_values_virtual_constrols = [];
  codeGenerator.timers = {};

  codeGenerator.old_init = codeGenerator.init;
  codeGenerator.init = function (workspace){
    codeGenerator.rule_values_virtual_constrols = [];
    codeGenerator.timers = {};
    if (codeGenerator.old_init) {
      codeGenerator.old_init(workspace);
    };
  };

  codeGenerator['event'] = function (block) {
    var deviceControl = codeGenerator.valueToCode(block, 'deviceControl', codeGenerator.ORDER_NONE);
    const code = 'whenChanged: ' + deviceControl;
    return [code, codeGenerator.ORDER_ATOMIC];
  };

  codeGenerator['event_push_button'] = function (block) {
    var deviceControl = codeGenerator.valueToCode(block, 'deviceControl', codeGenerator.ORDER_NONE);
    const code = 'whenChanged: ' + deviceControl;
    return [code, codeGenerator.ORDER_ATOMIC];
  };

  codeGenerator['event_with_delta'] = function (block) {
    var deviceControl = codeGenerator.valueToCode(block, 'deviceControl', codeGenerator.ORDER_NONE);
    const code = 'whenChanged: ' + deviceControl;
    return [code, codeGenerator.ORDER_ATOMIC];
  };

  codeGenerator['action_turn_on'] = function (block) {
    var device = codeGenerator.valueToCode(block, 'deviceControl', codeGenerator.ORDER_NONE);
    return 'dev[' + device +']=true;\n';
  };

  codeGenerator['action_turn_on_period'] = function (block) {
    var device = codeGenerator.valueToCode(block, 'deviceControl', codeGenerator.ORDER_NONE);
    var period_unit = block.getFieldValue('period_units');
    var period = codeGenerator.valueToCode(block, 'period',codeGenerator.ORDER_NONE);

    var period_value = period;

    switch (period_unit){
      case 'ms': period_value=period; break;
      case 'sec': period_value=period*1000; break;
      case 'min': period_value=period*1000*60; break;
    };

    return 'dev[' + device +']=true;\n' +
      'setTimeout(function (){\n' +
      '  dev[' + device +']=false;\n'+
      '}, '+period_value+');\n';
  };

  codeGenerator['action_turn_off'] = function (block) {
    var device = codeGenerator.valueToCode(block, 'deviceControl', codeGenerator.ORDER_NONE);
    return 'dev[' + device + ']=false;\n';
  };

  codeGenerator['action_toggle'] = function (block) {
    var device = codeGenerator.valueToCode(block, 'deviceControl', codeGenerator.ORDER_NONE);
    return 'dev[' + device + ']=! dev[' + device + '];\n';
  };

  codeGenerator['devicecontrol'] = function (block) {
    var control = block.getFieldValue('control');
    const code = '"' + control + '"';
    return [code, codeGenerator.ORDER_NONE];
  };

  codeGenerator['settimeout'] = function (block) {
    var period_unit = block.getFieldValue('period_units');
    var period = codeGenerator.valueToCode(block, 'period',codeGenerator.ORDER_NONE);

    const action_code = codeGenerator.statementToCode(block, 'action');

    var period_value = period;

    switch (period_unit){
      case 'ms': period_value=period; break;
      case 'sec': period_value=period*1000; break;
      case 'min': period_value=period*1000*60; break;
    }

    const timer_name = 'timer_'+hash_str(block.id);
    codeGenerator.timers[timer_name]=action_code;

    code = 'startTimer("'+timer_name+'", '+period_value+');\n';

    return code;
  };

  codeGenerator['rule_changed'] = function (block) {
    var text_rule_name = block.getFieldValue('rule_name');
    var value_event = codeGenerator.valueToCode(block, 'event', codeGenerator.ORDER_ATOMIC);

    const event_block = block.getInputTargetBlock('event');

    if (!event_block){
      return '';
    }

    var statements_action = '';

    const action_code = codeGenerator.statementToCode(block, 'action');


    if (event_block.type == 'event_with_delta') {
      const ticket = codeGenerator.valueToCode(event_block, 'deviceControl', codeGenerator.ORDER_NONE);
      const delta_value = event_block.getFieldValue('delta');

      statements_action = 'new_value = dev[' + ticket + ']\n' +
        'delta_value = Math.abs(dev["rule_validation_values/' + text_rule_name + '"] - new_value);\n' +
        'if (delta_value>'+delta_value+'){\n' +
        '  dev["rule_validation_values/' + text_rule_name + '"] = new_value;\n'+
        '' + addPad(action_code, 0) + '\n'+
        '}\n';

      codeGenerator.rule_values_virtual_constrols.push(text_rule_name);
    }
    else if (event_block.type == 'event_push_button') {
      const ticket = codeGenerator.valueToCode(event_block, 'deviceControl', codeGenerator.ORDER_NONE);

      statements_action = 'if (dev[' + ticket + ']==1 || dev[' + ticket + ']==true) {\n' +
        '' + addPad(action_code, 0) + '\n'+
        '}\n';
    } else {
      statements_action = action_code;
    }

    const code = 'defineRule("' + text_rule_name + '", {\n' +
      '  ' + value_event + ',\n' +
      '  then: function(newValue, devName, cellName) {\n' +
      '    ' + addPad(statements_action, 4) +
      ' }\n'+
      '});';

    return code;
  };

  codeGenerator['rule_cron'] = function (block) {
    var text_rule_name = block.getFieldValue('rule_name');
    const units = block.getFieldValue('units');
    const period = block.getFieldValue('period') || 1;

    var statements_action = '';

    const action_code = codeGenerator.statementToCode(block, 'action');

    statements_action = action_code;

    var duration = ''+period + units;

    const code = 'defineRule("' + text_rule_name + '", {\n' +
      '  when: cron("@every '+duration+'"),\n' +
      '  then: function() {\n' +
      '    ' + addPad(statements_action, 4) +
      ' }\n'+
      '});';

    return code;
  };

  codeGenerator['devicecontrol_set'] = function (block) {
    var device = codeGenerator.valueToCode(block, 'deviceControl', codeGenerator.ORDER_NONE);
    var value_repr = codeGenerator.valueToCode(block, 'value', codeGenerator.ORDER_NONE);
    return 'dev[' + device + ']=' + value_repr + ';\n';
  };

  codeGenerator['logic_list_and'] = function (block) {
    const items_list = [];
    for (let item_index = 1; item_index <= block.itemCount_+2; item_index++){
      const item_code = codeGenerator.valueToCode(block, 'item'+item_index, codeGenerator.ORDER_LOGICAL_AND);
      if (item_code) {
        items_list.push(item_code);
      }
    }

    var code = items_list.join(' && ');

    return [code, codeGenerator.ORDER_LOGICAL_AND];
  };

  codeGenerator['logic_list_or'] = function (block) {
    const items_list = [];
    for (let item_index = 1; item_index <= block.itemCount_+2; item_index++){
      const item_code = codeGenerator.valueToCode(block, 'item'+item_index, codeGenerator.ORDER_LOGICAL_OR);
      if (item_code) {
        items_list.push(item_code);
      }
    }

    var code = items_list.join(' || ');
    return [code, codeGenerator.ORDER_LOGICAL_OR];
  };

  codeGenerator['logic_list_item'] = function (block) {
    var condition = codeGenerator.valueToCode(block, 'condition', codeGenerator.ORDER_NONE);
    return condition;
  };

  codeGenerator['devicecontrol_get'] = function (block) {
    var device = codeGenerator.valueToCode(block, 'deviceControl', codeGenerator.ORDER_NONE);
    var code = 'dev[' + device + ']';
    return [code, codeGenerator.ORDER_ATOMIC];
  };

  codeGenerator['datetime_current'] = function (block) {
    code = 'Date.now()';

    return [code, codeGenerator.ORDER_NONE];
  };

  codeGenerator['datetime_current_sec'] = function (block) {
    code = 'Math.floor(Date.now()/1000)';

    return [code, codeGenerator.ORDER_NONE];
  };


  codeGenerator.old_finish = codeGenerator.finish;

  codeGenerator.finish = function (value) {
    if (codeGenerator.old_finish) {
      value = codeGenerator.old_finish(value);
    }

    if (codeGenerator.rule_values_virtual_constrols.length>0){

      var virtual_device_code = 'validation_device = getDevice("rule_validation_values");\n'+
      'if (!validation_device) { \n'+
        ' validation_device = defineVirtualDevice("rule_validation_values", {\n' +
        '  title:  "rule_validation_values"});\n' +
        '}\n' +
        '    '+ addPad(codeGenerator.rule_values_virtual_constrols.map(function(value, index, array){
        var code = value+'validation_device.addControl("'+value+'",{\n' +
          '  type: "value",\n'+
          '  readonly: true,\n' +
          '  value: 0,\n'+
          '}';
        return code;
      }).join(',\n'),4)+'\n' +
        '  }\n'+
        '});';
      value = virtual_device_code +'\n'+value;
    }

    for (const timer_name of Object.keys(codeGenerator.timers)){
      const timer_code= 'defineRule("_'+timer_name+'",{\n' +
        '  when: function () {\n' +
        '    return timers.'+timer_name+'.firing;\n' +
        '  },\n' +
        '  then: function () {' + addPad('\n'+codeGenerator.timers[timer_name],2) + '\n' +
        '  }\n' +
        '});';
      value = value + '\n'+timer_code;
    }
    // if (codeGenerator.timers.length>0){
    //   var timers_code = '';
    //   timers_code = codeGenerator.timers.map(function(value, index, array){
    //     var code = 'defineRule("timer_'+index+'",{\n' +
    //       '  when: function () {\n' +
    //       '    return timers.timer_'+index+'.firing;\n' +
    //       '  },\n' +
    //       '  then: function () {' + addPad('\n'+value,2) + '\n' +
    //       '  }\n' +
    //       '});';
    //     return code;
    //   }).join('\n');
    //   value = value + '\n'+timers_code;
    // }

    return value;
  }
  codeGenerator['virtualdevice'] = function (block) {
    const device_name = block.getFieldValue('name');

    const fields_code = codeGenerator.statementToCode(block, 'params');

    var param_block = block.getInputTargetBlock('params');

    const params_code = [];
    while (param_block){
      params_code.push(codeGenerator.blockToCode(param_block, true));
      param_block = param_block.getNextBlock();
    }

    var code = 'defineVirtualDevice("' + device_name + '", {\n' +
      '  title:  "' + device_name + '",\n' +
      '  cells: {\n' +
      '    ' + addPad(params_code.join(',\n'), 4) + '\n' +
      '  }' +
      '});\n';


    return code;
  };
  codeGenerator['virtualdevicecontrolswitch'] = function (block) {
    const param_name = block.getFieldValue('name');
    const default_value = block.getFieldValue('default') === 'turn_on';
    const checkbox_readonly = block.getFieldValue('readonly') === 'TRUE';

    const code = param_name+': {\n' +
      '  title: "'+param_name+'",\n' +
      '  type: "switch",\n' +
      '  readonly: '+(checkbox_readonly ? 'true': 'false')+',\n'+
      '  value: ' + default_value+'\n'+
      '}';
    return code;
  };
  codeGenerator['virtualdevicecontroltext'] = function (block) {
    const param_name = block.getFieldValue('name');
    const default_value = block.getFieldValue('default');
    const checkbox_readonly = block.getFieldValue('readonly') === 'TRUE';

    const code = param_name+': {\n' +
      '  title: "'+param_name+'",\n' +
      '  type: "text",\n' +
      '  readonly: '+(checkbox_readonly ? 'true': 'false')+',\n'+
      '  value: ' + default_value+'\n'+
      '}';
    return code;
  };
  codeGenerator['virtualdevicecontrolrange'] = function (block) {
    const param_name = block.getFieldValue('name');
    const default_value = block.getFieldValue('default') || 0;
    const min_value = block.getFieldValue('min') || 0;
    const max_value = block.getFieldValue('max') || 0;
    const units = block.getFieldValue('units');
    const checkbox_readonly = block.getFieldValue('readonly') === 'TRUE';

    const code = param_name+': {\n' +
      '  title: "'+param_name+'",\n' +
      '  type: "range",\n' +
      '  value: ' + default_value+',\n' +
      '  min: '+min_value+',\n'+
      '  max: '+max_value+',\n'+
      '  units: "'+units+'",\n' +
      '  readonly: '+(checkbox_readonly ? 'true': 'false')+'\n'+
      '}';
    return code;
  };
  codeGenerator['virtualdevicecontrolvalue'] = function (block) {
    const param_name = block.getFieldValue('name');
    const default_value = block.getFieldValue('default') || 0;
    const min_value = block.getFieldValue('min') || 0;
    const max_value = block.getFieldValue('max') || 0;
    const units = block.getFieldValue('units');
    const checkbox_readonly = block.getFieldValue('readonly') === 'TRUE';

    const code = param_name+': {\n' +
      '  title: "'+param_name+'",\n' +
      '  type: "value",\n' +
      '  value: ' + default_value+',\n' +
      '  min: '+min_value+',\n'+
      '  max: '+max_value+',\n'+
      '  units: "'+units+'",\n' +
      '  readonly: '+(checkbox_readonly ? 'true': 'false')+'\n'+
      '}';
    return code;
  };
  codeGenerator['virtualdevicecontrolrgb'] = function (block) {
    const param_name = block.getFieldValue('name');
    const default_value = hexToRgb(block.getFieldValue('default') || '#ffffff');
    const checkbox_readonly = block.getFieldValue('readonly') === 'TRUE';

    const code = param_name+': {\n' +
      '  title: "'+param_name+'",\n' +
      '  type: "rgb",\n' +
      '  value: "' + default_value.r+';' + default_value.g+';' + default_value.b+'",\n' +
      '  readonly: '+(checkbox_readonly ? 'true': 'false')+'\n'+
      '}';
    return code;
  };

  codeGenerator['virtualdevicecontrolpushbutton'] = function (block) {
    const param_name = block.getFieldValue('name');
    const checkbox_readonly = block.getFieldValue('readonly') === 'TRUE';

    const code = param_name+': {\n' +
      '  title: "'+param_name+'",\n' +
      '  type: "pushbutton",\n' +
      '  value: false,\n' +
      '  readonly: '+(checkbox_readonly ? 'true': 'false')+'\n'+
      '}';
    return code;
  };
}

