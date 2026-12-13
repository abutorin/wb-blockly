// Встроенные блоки: виртуальные устройства.
function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16),
      }
    : null;
}

function controlHeader(name) {
  return name + ': {\n  title: "' + name + '",\n';
}

export function register({ generator, helpers }) {
  generator.forBlock['virtualdevice'] = function (block) {
    const deviceName = block.getFieldValue('name');

    const paramsCode = [];
    let paramBlock = block.getInputTargetBlock('params');
    while (paramBlock) {
      paramsCode.push(generator.blockToCode(paramBlock, true));
      paramBlock = paramBlock.getNextBlock();
    }

    return (
      'defineVirtualDevice("' + deviceName + '", {\n' +
      '  title:  "' + deviceName + '",\n' +
      '  cells: {\n' +
      '    ' + helpers.addPad(paramsCode.join(',\n'), 4) + '\n' +
      '  }\n' +
      '});\n'
    );
  };

  generator.forBlock['virtualdevicecontrolswitch'] = function (block) {
    const name = block.getFieldValue('name');
    const defaultValue = block.getFieldValue('default') === 'turn_on';
    const readonly = block.getFieldValue('readonly') === 'TRUE';

    return (
      controlHeader(name) +
      '  type: "switch",\n' +
      '  readonly: ' + (readonly ? 'true' : 'false') + ',\n' +
      '  value: ' + defaultValue + '\n' +
      '}'
    );
  };

  generator.forBlock['virtualdevicecontroltext'] = function (block) {
    const name = block.getFieldValue('name');
    const readonly = block.getFieldValue('readonly') === 'TRUE';

    return (
      controlHeader(name) +
      '  type: "text",\n' +
      '  readonly: ' + (readonly ? 'true' : 'false') + ',\n' +
      '  value: ""\n' +
      '}'
    );
  };

  generator.forBlock['virtualdevicecontrolrange'] = function (block) {
    const name = block.getFieldValue('name');
    const defaultValue = block.getFieldValue('default') || 0;
    const min = block.getFieldValue('min') || 0;
    const max = block.getFieldValue('max') || 0;
    const units = block.getFieldValue('units');
    const readonly = block.getFieldValue('readonly') === 'TRUE';

    return (
      controlHeader(name) +
      '  type: "range",\n' +
      '  value: ' + defaultValue + ',\n' +
      '  min: ' + min + ',\n' +
      '  max: ' + max + ',\n' +
      '  units: "' + units + '",\n' +
      '  readonly: ' + (readonly ? 'true' : 'false') + '\n' +
      '}'
    );
  };

  generator.forBlock['virtualdevicecontrolvalue'] = function (block) {
    const name = block.getFieldValue('name');
    const defaultValue = block.getFieldValue('default') || 0;
    const min = block.getFieldValue('min') || 0;
    const max = block.getFieldValue('max') || 0;
    const units = block.getFieldValue('units');
    const readonly = block.getFieldValue('readonly') === 'TRUE';

    return (
      controlHeader(name) +
      '  type: "value",\n' +
      '  value: ' + defaultValue + ',\n' +
      '  min: ' + min + ',\n' +
      '  max: ' + max + ',\n' +
      '  units: "' + units + '",\n' +
      '  readonly: ' + (readonly ? 'true' : 'false') + '\n' +
      '}'
    );
  };

  generator.forBlock['virtualdevicecontrolrgb'] = function (block) {
    const name = block.getFieldValue('name');
    const defaultValue = hexToRgb(block.getFieldValue('default')) || {
      r: 255,
      g: 255,
      b: 255,
    };
    const readonly = block.getFieldValue('readonly') === 'TRUE';

    return (
      controlHeader(name) +
      '  type: "rgb",\n' +
      '  value: "' +
      defaultValue.r +
      ';' +
      defaultValue.g +
      ';' +
      defaultValue.b +
      '",\n' +
      '  readonly: ' + (readonly ? 'true' : 'false') + '\n' +
      '}'
    );
  };

  generator.forBlock['virtualdevicecontrolpushbutton'] = function (block) {
    const name = block.getFieldValue('name');
    const readonly = block.getFieldValue('readonly') === 'TRUE';

    return (
      controlHeader(name) +
      '  type: "pushbutton",\n' +
      '  value: false,\n' +
      '  readonly: ' + (readonly ? 'true' : 'false') + '\n' +
      '}'
    );
  };
}
