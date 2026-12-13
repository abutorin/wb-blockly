# Блоки: что нужно добавить

Список заявок на новые блоки для редактора правил. Файл живой: сюда пишем идеи, здесь же отмечаем сделанное.

**Легенда статусов**

| Знак | Значение |
|---|---|
| `[ ]` | запланировано |
| `[~]` | в работе |
| `[x]` | готово |
| `[?]` | нужно решение: делать или нет |

**Приоритеты**

| Приоритет | Смысл |
|---|---|
| **P0** | без этого нельзя собрать типовое правило |
| **P1** | сильно расширяет возможности, делаем после P0 |
| **P2** | удобства и редкие сценарии |

## Как добавить блок

Каждый блок — это пара файлов в `public/assets/blocks/`: `<группа>.json` (описание и место в палитре) и `<группа>.js` (`register()` с генератором). Группа регистрируется в `manifest.json`, категория — в `src/app/blockly/toolbox.json`. Пользовательский блок можно положить отдельной парой в `/mnt/data/wb-blockly-custom/` и проверить без пересборки. Подробности — в README, раздел «Встроенные блоки».

Код в блоках должен быть на **ECMAScript 5**: без `let`/`const`, стрелочных функций, шаблонных строк и `class`.

---

## P0 — базовые операции

### Математика

- [x] `math_max` — **Максимум из значений**: `Math.max(a, b, …)`; «+» для добавления аргументов (мутатор `extendable_items`)
- [x] `math_min` — Минимум из значений: `Math.min(a, b, …)`; «+» (тот же мутатор)
- [ ] `math_abs` — Модуль числа: `Math.abs(x)`
- [ ] `math_number_round_to` — Округлить до N знаков: `Number(x.toFixed(n))`

### Текст

- [ ] `text_length` — Длина строки: `value.length`
- [ ] `text_join` — Собрать строку из частей (свой вариант с «+», не `window`-зависимый)
- [ ] `text_index_of` — Найти подстроку: `value.indexOf(part)` + проверка «содержит»
- [ ] `text_char_at` — Символ по номеру: `value.charAt(i)`
- [ ] `text_substring` — Подстрока: `value.substring(a, b)`
- [ ] `text_change_case` — В верхний/нижний регистр
- [ ] `text_trim` — Убрать пробелы по краям
- [ ] `text_replace` — Заменить подстроку: `value.replace(a, b)`
- [ ] `text_format` — Формат wb-rules: `"a={} b={}".format(x, y)`

### Логирование

- [ ] `log_message` — Вывести в лог с уровнем (`log`, `log.debug/info/warning/error`): `log.info("t={}", t)`. Известный дефект: стандартный `text_print` генерирует `window.alert`, в wb-rules это падает

### Списки

- [ ] `lists_push` — Добавить в конец: `list.push(value)`
- [ ] `lists_pop` — Взять последний: `list.pop()`
- [ ] `lists_create_empty` — Пустой список (стандартный блок не выведен в палитру)
- [ ] `lists_reverse` — Развернуть список (стандартный блок не выведен)

---

## P1 — триггеры, время, API wb-rules

### Правила и события

- [ ] `rule_as_soon_as` — Правило «как только» (переход false → true)
- [ ] `rule_when` — Правило «пока истинно» (используется для `timers.<name>.firing`)
- [ ] `rule_cron_expression` — cron с произвольным выражением: `"0 0 20 * *"` (сейчас только «каждые N сек/мин»)
- [ ] `rule_changed_many` — Одно правило на несколько топиков (массив в `whenChanged`)
- [ ] `rule_arguments` — Доступ к аргументам `then`: `newValue`, `devName`, `cellName`
- [ ] `rule_control` — id правила + `enableRule` / `disableRule` / `runRule`
- [ ] `meta_value` — Чтение/запись meta-топика: `dev["dev/ctrl#error"]` (реакция на потерю связи)

### Таймеры

- [x] `timer_named` — Именованные таймеры на виртуальных устройствах: «Запустить таймер», «Продлить», «Остановить», «Когда таймер сработал» и отдельный блок «Длительность». Момент срабатывания в ячейке `at`, обратный отсчёт `left`, читаемое время `human`, длительность `dur`; переживают перезапуск правил
- [ ] `set_interval` — Периодический таймер: `setInterval(fn, ms)`
- [ ] `clear_interval` — Остановить таймер: `clearInterval(id)`
- [ ] `start_ticker` — Именованный периодический таймер: `startTicker("name", ms)`
- [ ] `settimeout_inline` — Переделать существующий блок «Через …» на `setTimeout` внутри правила, без отдельного правила

### Время и даты

- [ ] `datetime_parts` — Компоненты даты: год, месяц, день, час, минута, секунда, день недели
- [ ] `datetime_from_timestamp` — Дата из метки времени
- [ ] `datetime_format` — Форматирование даты в строку (`strftime`-подобное)
- [ ] `datetime_local` — Локальное время контроллера (сейчас только UTC-мс/сек)

### Устройства и API

- [ ] `get_device` — Объект устройства: `getDevice("id")`
- [ ] `get_control` — Объект контрола: `getControl("dev/ctrl")`
- [ ] `get_devices_list` — Список устройств + фильтр `isVirtual()`
- [ ] `add_control` — Добавить контрол динамически: `device.addControl(name, spec)`
- [ ] `remove_control` — Удалить контрол: `device.removeControl(name)`
- [ ] `is_control_exists` — Проверить существование контрола
- [ ] `control_property` — Геттер контрола: `getType()`, `getUnits()`, `getTitle()`, `getValue()`
- [ ] `virtual_device_alarm` — Виртуальное устройство: тип контрола `alarm`
- [ ] `virtual_device_enum` — Перечисление значений (`enum` + `setEnumTitles`)
- [ ] `virtual_device_title` — Локализованный `title: {ru, en}` для устройства и контролов (сейчас пишется id)

### MQTT

- [ ] `mqtt_publish` — Публикация: `publish(topic, payload, qos, retain)`
- [ ] `mqtt_track` — Подписка: `trackMqtt(topic, function(message) { … })`
- [ ] `mqtt_message_field` — Поля сообщения: `message.topic`, `message.value`, `message.retained`

### Состояние

- [ ] `persistent_storage` — `new PersistentStorage(name, {global: true})`
- [ ] `storage_get` — Чтение ключа
- [ ] `storage_set` — Запись ключа
- [ ] `storable_object` — `new StorableObject({…})` для объектов в хранилище

### Надёжность

- [ ] `try_catch` — `try / catch / finally` (мультиблок)
- [ ] `throw_error` — `throw new Error("…")`
- [ ] `read_config` — `readConfig("file.conf")`

---

## P2 — сервисы и удобство

- [ ] `notify_email` — `Notify.sendEmail(to, subject, text)`
- [ ] `notify_sms` — `Notify.sendSMS(to, text)`
- [ ] `notify_telegram` — `Notify.sendTelegramMessage(token, chatId, text)`
- [ ] `notify_webhook` — `Notify.sendWebhook({url, method, headers, body})`
- [ ] `alarms_load` — `Alarms.load("file")` (загрузка блока алармов из файла)
- [ ] `require_module` — `require("module")` + вызов `exports.*`
- [ ] `json_parse` — `JSON.parse(text)`
- [ ] `json_stringify` — `JSON.stringify(value)`
- [ ] `object_get_field` — `obj.field` / `obj["key"]`
- [ ] `object_literal` — Литерал объекта `{key: value, …}`
- [ ] `bitwise_op` — Битовые операции `&`, `|`, `<<`, `>>`

---

## Отклонено / не делаем

- `spawn`, `runShellCommand` — произвольное выполнение команд на контроллере; если понадобится, только через блок «JS-код» с явным предупреждением
- Регулярные выражения, рекурсия, замыкания блоками — остаются за «JS-код» и функциями Blockly

---

## Журнал

| Дата | Что | Заметка |
|---|---|---|
| 2026-12-13 | Создан файл | Первичный список по итогам анализа палитры |
| 2026-12-13 | Добавлены блоки «Код» и «JS-выражение» | Категория `JS-код`, пара `raw-code.json` + `raw-code.js`; покрывают остальные пункты как «лазейка» |
| 2026-12-13 | Добавлены псевдонимы топиков | Блоки в группе `devices`: «Псевдоним … для …» и «псевдоним …». Тип переменных `topic`, в коде — словарь `__wbAliases`, ссылки вида `dev[__wbAliases.ключ]` |
| 2026-12-13 | Рантайм таймеров вынесен в модуль wb-rules | `public/assets/modules/wb-blockly/timers.js` → `/etc/wb-rules-modules/wb-blockly` (симлинк на статику). В файле правил остаётся `require` и карта обработчиков |
| 2026-12-13 | Уточнён набор блоков таймеров | «Сбросить» убран: запуск без длительности делает то же. Длительность вынесена в отдельный блок. `dur` больше не обнуляется при срабатывании |
| 2026-12-13 | Добавлены именованные таймеры | Устройство `timer_<имя>` на каждый таймер: `at`, `dur`, `left`, `human`. Одно правило `__wb_timers_tick` на файл. Запись ячеек только при изменении значения |
| 2026-12-13 | Добавлены «Максимум из» и «Минимум из» | Пара `math.json` + `math.js`, вливаются в существующую категорию «Математика». Попутно исправлен общий мутатор: новые входы наследуют тип первого (раньше всегда `Boolean`) |
