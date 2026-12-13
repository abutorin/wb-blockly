// Встроенные блоки: произвольный JavaScript.
// «Лазейка» на случай, когда готового блока нет: код вставляется в правило как есть.
// В блоке показывается короткое превью, а полный код редактируется в модальном
// окне — по клику на превью или на кнопку с карандашом.

const FIELD_TYPE = 'field_code';
const BUTTON_EXTENSION = 'raw_code_button';
const PREVIEW_LIMIT = 36;
const INDENT = '  ';

let registered = false;
let stylesInjected = false;

/* Стили модального окна живут рядом с блоком, чтобы правка файла на контроллере
   не требовала пересборки приложения. Цвета берутся из переменных homeui. */
function injectStyles() {
  if (stylesInjected) {
    return;
  }
  stylesInjected = true;

  const style = document.createElement('style');
  style.id = 'wb-raw-code-styles';
  style.textContent = `
.wb-raw-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgb(15 23 42 / 45%);
}

.wb-raw-dialog {
  display: flex;
  flex-direction: column;
  width: min(860px, 100%);
  max-height: 100%;
  border: 1px solid var(--wb-border, #e2e7e2);
  border-radius: 10px;
  background: var(--wb-panel, #ffffff);
  box-shadow: var(--wb-shadow, 0 18px 48px rgb(15 23 42 / 35%));
  color: var(--wb-text, #111111);
}

.wb-raw-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--wb-border, #e2e7e2);
}

.wb-raw-title {
  font-weight: 600;
}

.wb-raw-hint {
  margin-left: auto;
  font-size: 12px;
  color: var(--wb-muted, #6b7280);
}

.wb-raw-textarea {
  flex: 1;
  min-height: 320px;
  margin: 16px;
  padding: 10px 12px;
  border: 1px solid var(--wb-input-border, #ced4da);
  border-radius: 8px;
  outline: none;
  resize: vertical;
  background: var(--wb-input-bg, #ffffff);
  color: var(--wb-input-text, #495057);
  font-family: Consolas, Monaco, 'Lucida Console', monospace;
  font-size: 13px;
  line-height: 1.5;
  tab-size: 2;
}

.wb-raw-textarea:focus {
  border-color: var(--wb-accent, #5cb300);
  box-shadow: 0 0 0 2px rgb(92 179 0 / 25%);
}

.wb-raw-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 0 16px 16px;
}

.wb-raw-btn {
  padding: 7px 16px;
  border: 1px solid var(--wb-border, #e2e7e2);
  border-radius: 8px;
  background: var(--wb-panel, #ffffff);
  color: var(--wb-text, #111111);
  font: inherit;
  cursor: pointer;
}

.wb-raw-btn:hover {
  background: var(--wb-hover, #eef2ee);
}

.wb-raw-btn-primary {
  border-color: var(--wb-accent, #5cb300);
  background: var(--wb-accent, #5cb300);
  color: #ffffff;
}

.wb-raw-btn-primary:hover {
  background: var(--wb-accent-hover, #68ca00);
}
`;
  document.head.appendChild(style);
}

/* Короткая строка для блока: первая непустая строка и признак продолжения. */
function previewText(value) {
  const text = String(value ?? '');
  const lines = text.split('\n');
  const index = lines.findIndex((line) => line.trim() !== '');

  if (index < 0) {
    return 'пусто';
  }

  const trimmed = lines[index].trim();
  const short =
    trimmed.length > PREVIEW_LIMIT
      ? trimmed.slice(0, PREVIEW_LIMIT) + '…'
      : trimmed;
  const hasMore = lines.slice(index + 1).some((line) => line.trim() !== '');

  return hasMore ? short + ' …' : short;
}

/** Модальное окно редактирования кода: превью в блоке остаётся коротким. */
function openCodeDialog(Blockly, field) {
  injectStyles();

  const block = field.getSourceBlock();
  const initial = String(field.getValue() ?? '');

  const overlay = document.createElement('div');
  overlay.className = 'wb-raw-overlay';

  const dialog = document.createElement('div');
  dialog.className = 'wb-raw-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Редактирование кода');

  const head = document.createElement('div');
  head.className = 'wb-raw-head';
  head.innerHTML =
    '<span class="wb-raw-title">Код</span>' +
    '<span class="wb-raw-hint">ECMAScript 5 · Ctrl+Enter — применить · Esc — отмена</span>';

  const textarea = document.createElement('textarea');
  textarea.className = 'wb-raw-textarea';
  textarea.spellcheck = false;
  textarea.value = initial;

  const actions = document.createElement('div');
  actions.className = 'wb-raw-actions';

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'wb-raw-btn';
  cancel.textContent = 'Отмена';

  const apply = document.createElement('button');
  apply.type = 'button';
  apply.className = 'wb-raw-btn wb-raw-btn-primary';
  apply.textContent = 'Применить';

  actions.append(cancel, apply);
  dialog.append(head, textarea, actions);
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  const previousFocus = document.activeElement;
  let closed = false;

  function close() {
    if (closed) {
      return;
    }
    closed = true;
    document.removeEventListener('keydown', onDocumentKeyDown, true);
    overlay.remove();
    if (previousFocus instanceof HTMLElement) {
      previousFocus.focus({ preventScroll: true });
    }
  }

  function commit() {
    const next = textarea.value;
    close();

    if (next === initial || !block) {
      return;
    }

    Blockly.Events.setGroup(true);
    try {
      field.setValue(next);
    } finally {
      Blockly.Events.setGroup(false);
    }
  }

  function cancelEdit() {
    close();
  }

  function onDocumentKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelEdit();
    }
  }

  // Клавиши внутри редактора не должны срабатывать как горячие клавиши Blockly.
  textarea.addEventListener('keydown', (event) => {
    event.stopPropagation();

    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      commit();
      return;
    }

    if (event.key === 'Tab') {
      event.preventDefault();
      const start = textarea.selectionStart;
      textarea.setRangeText(INDENT, start, textarea.selectionEnd, 'end');
    }
  });

  textarea.addEventListener('keyup', (event) => event.stopPropagation());
  textarea.addEventListener('keypress', (event) => event.stopPropagation());

  apply.addEventListener('click', commit);
  cancel.addEventListener('click', cancelEdit);

  overlay.addEventListener('pointerdown', (event) => {
    if (event.target === overlay) {
      cancelEdit();
    }
  });

  document.addEventListener('keydown', onDocumentKeyDown, true);
  textarea.focus({ preventScroll: true });
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
}

function registerCodeField(Blockly) {
  if (registered) {
    return;
  }
  registered = true;

  class FieldCode extends Blockly.FieldTextInput {
    static fromJson(options) {
      return new this(options['text'] ?? '', undefined, options);
    }

    // В блоке показываем короткое превью: полный текст живёт в значении поля.
    getText_() {
      return previewText(this.getValue());
    }

    getDisplayText_() {
      return previewText(this.getValue());
    }

    showEditor_() {
      openCodeDialog(Blockly, this);
    }
  }

  Blockly.fieldRegistry.register(FIELD_TYPE, FieldCode);

  // Кнопка с карандашом рядом с превью.
  Blockly.Extensions.register(BUTTON_EXTENSION, function () {
    const field = this.getField('CODE');
    const button = this.getField('EDIT');
    if (!field || !button || typeof button.setOnClickHandler !== 'function') {
      return;
    }

    button.setOnClickHandler(() => {
      if (this.isInFlyout) {
        return;
      }
      openCodeDialog(Blockly, field);
    });
  });
}

export function register({ Blockly, generator }) {
  registerCodeField(Blockly);

  generator.forBlock['raw_statement'] = function (block) {
    const code = String(block.getFieldValue('CODE') ?? '');
    const trimmed = code.replace(/[ \t]+$/gm, '').replace(/\n+$/, '');

    if (!trimmed.trim()) {
      return '';
    }

    return trimmed + '\n';
  };

  generator.forBlock['raw_expression'] = function (block) {
    const code = String(block.getFieldValue('CODE') ?? '')
      .replace(/[ \t]+$/gm, '')
      .trim();

    // Порядок операций в произвольном коде неизвестен, поэтому ORDER_NONE:
    // родительский блок при необходимости сам добавит скобки.
    return [code, generator.ORDER_NONE];
  };
}
