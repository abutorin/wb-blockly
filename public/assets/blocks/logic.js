// Встроенные блоки: логика И/ИЛИ с расширяемым списком условий.
// Мутатор extendable_items регистрируется здесь до определения logic.json.
const PLUS_IMAGE =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC' +
  '9zdmciIHZlcnNpb249IjEuMSIgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0Ij48cGF0aCBkPSJNMT' +
  'ggMTBoLTR2LTRjMC0xLjEwNC0uODk2LTItMi0ycy0yIC44OTYtMiAybC4wNzEgNGgtNC4wNz' +
  'FjLTEuMTA0IDAtMiAuODk2LTIgMnMuODk2IDIgMiAybDQuMDcxLS4wNzEtLjA3MSA0LjA3MW' +
  'MwIDEuMTA0Ljg5NiAyIDIgMnMyLS44OTYgMi0ydi00LjA3MWw0IC4wNzFjMS4xMDQgMCAyLS' +
  '44OTYgMi0ycy0uODk2LTItMi0yeiIgZmlsbD0id2hpdGUiIC8+PC9zdmc+Cg==';

const MINUS_IMAGE =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAw' +
  'MC9zdmciIHZlcnNpb249IjEuMSIgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0Ij48cGF0aCBkPS' +
  'JNMTggMTFoLTEyYy0xLjEwNCAwLTIgLjg5Ni0yIDJzLjg5NiAyIDIgMmgxMmMxLjEwNCAw' +
  'IDItLjg5NiAyLTJzLS44OTYtMi0yLTJ6IiBmaWxsPSJ3aGl0ZSIgLz48L3N2Zz4K';

function registerExtendableItems(Blockly, generator) {
  if (Blockly.Extensions.isRegistered('extendable_items')) {
    return;
  }

  function getExtraBlockState(block) {
    if (block.saveExtraState) {
      const state = block.saveExtraState();
      return state ? JSON.stringify(state) : '';
    } else if (block.mutationToDom) {
      const state = block.mutationToDom();
      return state ? Blockly.Xml.domToText(state) : '';
    }
    return '';
  }

  function createPlusField(args = undefined) {
    const plus = new Blockly.FieldImage(PLUS_IMAGE, 15, 15, undefined, onClickPlus_);
    plus.args_ = args;
    return plus;
  }

  function onClickPlus_(plusField) {
    const block = plusField.getSourceBlock();
    if (block.isInFlyout) {
      return;
    }

    Blockly.Events.setGroup(true);
    const oldExtraState = getExtraBlockState(block);
    block.plus(plusField.args_);
    const newExtraState = getExtraBlockState(block);

    if (oldExtraState !== newExtraState) {
      Blockly.Events.fire(
        new Blockly.Events.BlockChange(
          block,
          'mutation',
          null,
          oldExtraState,
          newExtraState,
        ),
      );
    }
    Blockly.Events.setGroup(false);
  }

  function createMinusField(args = undefined) {
    const minus = new Blockly.FieldImage(MINUS_IMAGE, 15, 15, undefined, onClickMinus_);
    minus.args_ = args;
    return minus;
  }

  function onClickMinus_(minusField) {
    const block = minusField.getSourceBlock();
    if (block.isInFlyout) {
      return;
    }

    Blockly.Events.setGroup(true);
    const oldExtraState = getExtraBlockState(block);
    block.minus(minusField.args_);
    const newExtraState = getExtraBlockState(block);

    if (oldExtraState !== newExtraState) {
      Blockly.Events.fire(
        new Blockly.Events.BlockChange(
          block,
          'mutation',
          null,
          oldExtraState,
          newExtraState,
        ),
      );
    }
    Blockly.Events.setGroup(false);
  }

  const listCreateMutator = {
    itemCount_: 0,

    mutationToDom: function () {
      const container = Blockly.utils.xml.createElement('mutation');
      container.setAttribute('items', this.itemCount_);
      return container;
    },

    domToMutation: function (xmlElement) {
      const targetCount = parseInt(xmlElement.getAttribute('items'), 10);
      this.updateShape_(targetCount);
    },

    saveExtraState: function () {
      return { itemCount: this.itemCount_ };
    },

    loadExtraState: function (state) {
      this.updateShape_(state.itemCount);
    },

    updateShape_: function (targetCount) {
      while (this.itemCount_ < targetCount) {
        this.addPart_();
      }
      while (this.itemCount_ > targetCount) {
        this.removePart_();
      }
      this.updateMinus_();
    },

    plus: function () {
      this.addPart_();
      this.updateMinus_();
    },

    minus: function () {
      if (this.itemCount_ === 0) {
        return;
      }
      this.removePart_();
      this.updateMinus_();
    },

    addPart_: function () {
      this.itemCount_++;
      const itemIndex = this.itemCount_ + 2;
      const firstInput = this.getInput('item1');
      const check =
        firstInput && firstInput.connection
          ? firstInput.connection.getCheck()
          : null;
      const input = this.appendValueInput('item' + itemIndex).setAlign(
        Blockly.inputs.Align.RIGHT,
      );
      // Новые входы наследуют тип первого: Boolean у «И/ИЛИ», Number у «Максимум/Минимум».
      if (check) {
        input.setCheck(check);
      }
    },

    removePart_: function () {
      if (this.itemCount_ > 0) {
        const itemIndex = this.itemCount_ + 2;
        this.removeInput('item' + itemIndex);
      }
      this.itemCount_--;
    },

    updateMinus_: function () {
      const minusField = this.getField('MINUS');
      let append = this.itemCount_ > 0;
      if (minusField) {
        append = false;
        let removed = false;
        for (let itemIndex = 3; itemIndex <= this.itemCount_ + 2 - 1; itemIndex++) {
          const inputItem = this.getInput('item' + itemIndex);
          removed = inputItem.removeField('MINUS', true);
        }
        append = append || removed;
      }

      if (append) {
        this.getInput('item' + (this.itemCount_ + 2)).insertFieldAt(
          0,
          createMinusField(),
          'MINUS',
        );
      }
    },
  };

  const listCreateHelper = function () {
    this.getInput('item2').insertFieldAt(0, createPlusField(), 'PLUS');
    this.updateShape_(0);
  };

  Blockly.Extensions.registerMutator(
    'extendable_items',
    listCreateMutator,
    listCreateHelper,
  );
}

export function register({ Blockly, generator }) {
  registerExtendableItems(Blockly, generator);

  generator.forBlock['logic_list_and'] = function (block) {
    const items = [];
    for (let index = 1; index <= block.itemCount_ + 2; index++) {
      const itemCode = generator.valueToCode(
        block,
        'item' + index,
        generator.ORDER_LOGICAL_AND,
      );
      if (itemCode) {
        items.push(itemCode);
      }
    }

    return [items.join(' && '), generator.ORDER_LOGICAL_AND];
  };

  generator.forBlock['logic_list_or'] = function (block) {
    const items = [];
    for (let index = 1; index <= block.itemCount_ + 2; index++) {
      const itemCode = generator.valueToCode(
        block,
        'item' + index,
        generator.ORDER_LOGICAL_OR,
      );
      if (itemCode) {
        items.push(itemCode);
      }
    }

    return [items.join(' || '), generator.ORDER_LOGICAL_OR];
  };

  generator.forBlock['logic_list_item'] = function (block) {
    return generator.valueToCode(block, 'condition', generator.ORDER_NONE);
  };
}
