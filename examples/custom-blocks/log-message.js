// Пример пользовательского блока: пара log-message.json + log-message.js.
// register() вызывается до определения блоков из JSON, поэтому здесь можно
// регистрировать генераторы, расширения и мутаторы.
export function register({ generator }) {
  generator.forBlock['custom_log'] = function (block) {
    const text =
      generator.valueToCode(block, 'TEXT', generator.ORDER_NONE) || '""';
    return `log(${text});\n`;
  };
}
