// Встроенные блоки: «Максимум из …» и «Минимум из …».
// Кнопка «+» и удаление значений — общий мутатор extendable_items из группы logic,
// поэтому эта группа должна загружаться после неё (порядок задан в manifest.json).
// Новые входы наследуют тип первого входа, поэтому здесь они числовые, а не Boolean.

function collectItems(generator, block) {
  // С itemCount_ = 0 у блока уже два входа: item1 и item2.
  const items = [];
  for (let index = 1; index <= block.itemCount_ + 2; index++) {
    const code = generator.valueToCode(
      block,
      'item' + index,
      generator.ORDER_NONE,
    );
    if (code) {
      items.push(code);
    }
  }
  return items;
}

export function register({ generator }) {
  generator.forBlock['math_max'] = function (block) {
    const items = collectItems(generator, block);
    // Пустой Math.max() возвращает -Infinity — это корректное «нейтральное»
    // значение, поэтому незаполненные входы просто пропускаем.
    return ['Math.max(' + items.join(', ') + ')', generator.ORDER_FUNCTION_CALL];
  };

  generator.forBlock['math_min'] = function (block) {
    const items = collectItems(generator, block);
    return ['Math.min(' + items.join(', ') + ')', generator.ORDER_FUNCTION_CALL];
  };
}
