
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

function load_converters(codeGenerator) {
  codeGenerator.rule_values_virtual_constrols = [];

  codeGenerator.old_init = codeGenerator.init;
  codeGenerator.init = function (workspace){
    codeGenerator.rule_values_virtual_constrols = [];
    if (codeGenerator.old_init) {
      codeGenerator.old_init(workspace);
    };
  };

  codeGenerator['event'] = function (block) {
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

    code = 'setTimeout(function (){\n' +
      '  '+addPad(action_code,2)+'\n'+
      '}, '+period_value+');\n';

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
    } else {
      statements_action = action_code;
    }

    const code = 'defineRule("' + text_rule_name + '", {\n' +
      '  ' + value_event + ',\n' +
      '  then: function() {\n' +
      '    ' + addPad(statements_action, 4) +
      '  }\n'+
      '});';

    return code;
  };

  codeGenerator['devicecontrol_set'] = function (block) {
    var device = codeGenerator.valueToCode(block, 'deviceControl', codeGenerator.ORDER_NONE);
    var value_repr = codeGenerator.valueToCode(block, 'value', codeGenerator.ORDER_NONE);
    return 'dev[' + device + ']=' + value_repr + ';\n';
  };

  codeGenerator['logic_list_and'] = function (block) {
    var item_block = block.getInputTargetBlock('items');

    const params_code = [];
    var count = 0;

    while (item_block){
      count ++;
      const item_condition = codeGenerator.valueToCode(item_block, 'condition', codeGenerator.ORDER_LOGICAL_AND);
      params_code.push(item_condition);

      item_block = item_block.getNextBlock();
    }

    var code = params_code.join(' && ');
    if (count>1){
      code = '(' + code +')';
    }

    return [code,  codeGenerator.ORDER_LOGICAL_AND];
  };

  codeGenerator['logic_list_or'] = function (block) {
    var item_block = block.getInputTargetBlock('items');

    const params_code = [];

    var count = 0;

    while (item_block){
      count ++;
      const item_condition = codeGenerator.valueToCode(item_block, 'condition', codeGenerator.ORDER_LOGICAL_OR);
      params_code.push(item_condition);

      item_block = item_block.getNextBlock();
    }

    var code = params_code.join(' || ');
     if (count>1){
       code = '(' + code +')';
     }

    return [code,  codeGenerator.ORDER_LOGICAL_OR];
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

  codeGenerator.old_finish = codeGenerator.finish;

  codeGenerator.finish = function (value) {
    if (codeGenerator.old_finish) {
      value = codeGenerator.old_finish(value);
    }

    if (codeGenerator.rule_values_virtual_constrols.length>0){
      var virtual_device_code = 'defineVirtualDevice("rule_validation_values", {\n' +
        '  title:  "rule_validation_values",\n' +
        '  cells: {\n' +
        '    '+ addPad(codeGenerator.rule_values_virtual_constrols.map(function(value, index, array){
        var code = value+':{\n' +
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
      '};\n';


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
      '  min: '+min_value+'.\n'+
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

