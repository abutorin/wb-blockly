// Встроенные блоки: дата и время.
export function register({ generator }) {
  generator.forBlock['datetime_current'] = function () {
    return ['Date.now()', generator.ORDER_NONE];
  };

  generator.forBlock['datetime_current_sec'] = function () {
    return ['Math.floor(Date.now()/1000)', generator.ORDER_NONE];
  };
}
