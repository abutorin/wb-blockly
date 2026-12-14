import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import * as Blockly from 'blockly';
import type { BlocklyOptions } from 'blockly';
import { javascriptGenerator } from 'blockly/javascript';
import * as Ru from 'blockly/msg/ru';
import {
  IMqttMessage,
  MqttConnectionState,
  MqttService,
  MqttServiceOptions,
} from 'ngx-mqtt';
import { Subject, takeUntil } from 'rxjs';
import { findMissingBlockTypes } from '../blockly/block-types';
import { createNamedTimer, createNamedVariable } from '../blockly/generator-runtime';
import { loadBuiltInBlocks } from '../blockly/builtin-blocks';
import { mergeToolbox, type BlockSetResult } from '../blockly/block-format';
import { loadCustomBlocksOnce } from '../blockly/custom-blocks';
import toolboxBase from '../blockly/toolbox.json';
import {
  decodeRuleFile,
  encodeRuleFile,
  type RuleScheme,
} from '../blockly/scheme-codec';
import { RulesEditorService, type RuleFileEntry } from '../rules/rules-editor.service';
import { currentHomeuiTheme, onHomeuiThemeChange } from '../theme';
import { IconComponent } from '../icon/icon.component';

Blockly.setLocale(Ru as unknown as Record<string, string>);

// Префикс значения поля топика, когда выбран псевдоним, а не сам топик.
// Тот же префикс разбирает генератор в public/assets/blocks/devices.js.
const ALIAS_PREFIX = '@alias:';
const MANUAL_TOPIC = 'Ввести топик вручную…';
const MANUAL_TOPIC_VALUE = '@manual';

/**
 * Поле топика: список топиков и псевдонимов плюс ручной ввод.
 * Допускает любое значение, поэтому топик можно впечатать самому.
 */
class FieldTopic extends Blockly.FieldDropdown {
  protected override onItemSelected_(
    menu: Blockly.Menu,
    menuItem: Blockly.MenuItem,
  ): void {
    if (menuItem.getValue() === MANUAL_TOPIC_VALUE) {
      this.askManualTopic();
      return;
    }
    super.onItemSelected_(menu, menuItem);
  }

  protected override doClassValidation_(newValue?: string): string | null {
    return typeof newValue === 'string' ? newValue : null;
  }

  protected override getText_(): string | null {
    const value = String(this.getValue() ?? '');
    if (!value) {
      return 'Выберите топик';
    }
    if (value.startsWith(ALIAS_PREFIX)) {
      return 'псевдоним: ' + value.slice(ALIAS_PREFIX.length);
    }
    const option = this.getOptions(false).find(
      ([, optionValue]) => optionValue === value,
    );
    return option ? String(option[0]) : value;
  }

  private askManualTopic(): void {
    const current = String(this.getValue() ?? '');
    Blockly.dialog.prompt(
      'Топик устройства',
      current.startsWith(ALIAS_PREFIX) ? '' : current,
      (text) => {
        if (typeof text === 'string' && text.trim()) {
          this.setValue(text.trim());
        }
      },
    );
  }
}

let blocklyThemeCounter = 0;

function cssVariable(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}

/**
 * Цвета Blockly берём из тех же CSS-переменных homeui, что и остальной интерфейс.
 * Новая тема создаётся при смене light/dark, чтобы фон workspace и toolbox
 * совпадали с палитрой контроллера.
 */
function blocklyTheme(): Blockly.Theme {
  const dark = currentHomeuiTheme() === 'dark';
  blocklyThemeCounter++;

  return Blockly.Theme.defineTheme(
    `wb-${dark ? 'dark' : 'light'}-${blocklyThemeCounter}`,
    {
      name: `wb-${dark ? 'dark' : 'light'}-${blocklyThemeCounter}`,
      base: Blockly.Themes.Classic,
      componentStyles: {
        workspaceBackgroundColour: cssVariable(
          '--background-color',
          dark ? '#1c2236' : '#ffffff',
        ),
        toolboxBackgroundColour: cssVariable(
          '--background-accent-color',
          dark ? '#11141f' : '#f1f1f1',
        ),
        toolboxForegroundColour: cssVariable(
          '--text-color',
          dark ? '#e1e8ec' : '#111111',
        ),
        flyoutBackgroundColour: cssVariable(
          '--container-background',
          dark ? '#272f4f' : '#ffffff',
        ),
        flyoutForegroundColour: cssVariable(
          '--text-color',
          dark ? '#e1e8ec' : '#111111',
        ),
        flyoutOpacity: 0.95,
        scrollbarColour: cssVariable(
          '--gray-color',
          dark ? '#6b7392' : '#9aa4b2',
        ),
        scrollbarOpacity: 0.6,
        insertionMarkerColour: cssVariable(
          '--text-color',
          dark ? '#ffffff' : '#111111',
        ),
        insertionMarkerOpacity: 0.3,
        cursorColour: cssVariable(
          '--text-color',
          dark ? '#ffffff' : '#111111',
        ),
        selectedGlowColour: cssVariable(
          '--primary-color',
          dark ? '#5d2ae4' : '#5cb300',
        ),
      },
    },
  );
}

let builtInBlockSet: Promise<BlockSetResult> | undefined;
let builtInBlocksRegistered = false;
let customBlocksRegistered = false;
let controlExtensionRegistered = false;
let activeComponent: BlocklyComponent | undefined;

type MqttStatus = 'closed' | 'connecting' | 'connected' | 'error';

function mqttCredentials(): Pick<MqttServiceOptions, 'username' | 'password'> {
  try {
    const user = localStorage.getItem('user');
    const password = localStorage.getItem('password');
    return user && password ? { username: user, password } : {};
  } catch {
    return {};
  }
}

/**
 * На контроллере homeui проксирует mqtt в /mqtt того же origin, поэтому
 * подключаемся автоматически, без ручного ввода адреса. Настройки можно
 * переопределить в панели «Устройства» — это нужно для локальной разработки.
 */
function defaultBrokerOptions(): MqttServiceOptions {
  const { hostname, port, protocol } = window.location;

  return {
    protocol: protocol === 'https:' ? 'wss' : 'ws',
    hostname,
    port: port ? Number(port) : undefined,
    path: '/mqtt',
    ...mqttCredentials(),
  };
}

export class TopicItem {
  path = '';
  description = '';
  favorite = false;
}

interface SavedWorkspace {
  topics?: TopicItem[];
  controls?: [string, string][];
  blocks?: object;
  mqtt_options?: { hostname?: string; port?: number; path?: string };
}

class MqttBrokerService {
  options: MqttServiceOptions = defaultBrokerOptions();

  close(service: MqttService): void {
    try {
      service.disconnect();
    } catch {
      // клиент уже отключён или соединение не устанавливалось
    }
  }
}

@Component({
  selector: 'app-blockly',
  imports: [FormsModule, IconComponent],
  templateUrl: './block-schema.component.html',
  styleUrl: './block-schema.component.css',
  host: {
    '(document:keydown.escape)': 'onEscape()',
  },
})
export class BlocklyComponent implements AfterViewInit, OnDestroy {
  @ViewChild('blocklyDiv', { static: false })
  private divBlockly!: ElementRef<HTMLDivElement>;

  @ViewChild('blocklyArea', { static: false })
  private divBlocklyArea!: ElementRef<HTMLDivElement>;

  private readonly mqtt = inject(MqttService);
  private readonly rulesEditor = inject(RulesEditorService);
  private readonly destroy$ = new Subject<void>();

  private workspace?: Blockly.WorkspaceSvg;
  private resizeObserver?: ResizeObserver;
  private toastTimer?: ReturnType<typeof setTimeout>;
  private removeThemeListener?: () => void;
  private connecting = false;
  private notifyConnectError = false;
  private mqttDataSubscribed = false;
  private readonly deviceTitles = new Map<string, string>();
  private readonly controlTitles = new Map<string, string>();
  private readonly topicParts = new Map<string, { device: string; control: string }>();
  private readonly removedPaths = new Set<string>();

  readonly code = signal('');
  readonly topics = signal<TopicItem[]>([]);
  readonly toast = signal<string | null>(null);
  readonly devicesOpen = signal(false);
  readonly codeOpen = signal(false);
  readonly menuOpen = signal(false);
  readonly codeHeight = signal(240);
  readonly mqttStatus = signal<MqttStatus>('closed');

  readonly ruleName = signal<string | null>(null);
  readonly ruleDialog = signal<'save' | 'open' | null>(null);
  readonly ruleNameInput = signal('rule');
  readonly ruleList = signal<RuleFileEntry[]>([]);
  readonly ruleBusy = signal(false);
  readonly ruleError = signal<string | null>(null);

  readonly workspace_file_name = 'rules.blockly';
  readonly homeUrl =
    new URL(document.baseURI).pathname === '/' ? null : '/';
  readonly mqtt_broker = new MqttBrokerService();

  ngAfterViewInit(): void {
    activeComponent = this;
    this.registerControlExtension();
    void this.initWorkspace();
  }

  private async initWorkspace(): Promise<void> {
    try {
      builtInBlockSet ??= loadBuiltInBlocks();
      const builtIn = await builtInBlockSet;

      const custom = await loadCustomBlocksOnce();
      if (this.destroy$.isStopped) {
        return;
      }

      const warnings: string[] = [...builtIn.warnings];
      if (!builtInBlocksRegistered) {
        this.defineBlocksSafely(builtIn.blocks, warnings);
        builtInBlocksRegistered = true;
      }

      const firstCustomLoad = !customBlocksRegistered;
      if (firstCustomLoad) {
        warnings.push(...custom.warnings);
        this.defineBlocksSafely(custom.blocks, warnings);
        customBlocksRegistered = true;
      }

      if (firstCustomLoad && warnings.length) {
        console.warn('Не удалось загрузить часть блоков:', warnings);
        this.showToast(
          `Блоки: ${warnings.slice(0, 2).join('; ')}${
            warnings.length > 2 ? ` и ещё ${warnings.length - 2}` : ''
          }`,
          10000,
        );
      }

      this.workspace = Blockly.inject(this.divBlockly.nativeElement, {
        readOnly: false,
        trashcan: true,
        sounds: false,
        move: {
          scrollbars: true,
          drag: true,
          wheel: true,
        },
        toolbox: mergeToolbox(toolboxBase, [
          ...builtIn.toolbox,
          ...custom.toolbox,
        ]) as any,
        theme: blocklyTheme(),
        // спрайты и звуки берём из локальной сборки, без внешнего CDN
        media: new URL('assets/blockly-media/', document.baseURI).toString(),
      } as BlocklyOptions);

      this.resizeArea();

      this.workspace.registerButtonCallback('CREATE_TIMER', () => {
        if (this.workspace) {
          createNamedTimer(this.workspace);
        }
      });

      this.workspace.registerButtonCallback('CREATE_TOPIC', () => {
        if (this.workspace) {
          createNamedVariable(this.workspace, 'topic');
        }
      });

      this.workspace.registerButtonCallback('CREATE_EVENT', () => {
        if (this.workspace) {
          createNamedVariable(this.workspace, 'event');
        }
      });

      this.removeThemeListener = onHomeuiThemeChange(() => {
        this.workspace?.setTheme(blocklyTheme());
        this.resizeArea();
      });

      this.workspace.addChangeListener((event) => {
        // Переименование переменной, таймера, псевдонима или события меняет
        // сгенерированный код, поэтому реагируем и на события переменных.
        const codeChangingEvents: string[] = [
          Blockly.Events.BLOCK_CREATE,
          Blockly.Events.BLOCK_MOVE,
          Blockly.Events.BLOCK_DELETE,
          Blockly.Events.BLOCK_CHANGE,
          Blockly.Events.VAR_CREATE,
          Blockly.Events.VAR_DELETE,
          Blockly.Events.VAR_RENAME,
        ];
        if (codeChangingEvents.includes(event.type)) {
          this.updateCode();
        }
      });

      this.resizeObserver = new ResizeObserver(() => this.resizeArea());
      this.resizeObserver.observe(this.divBlocklyArea.nativeElement);

      this.setupMqtt();
      this.connectMqtt(false);
    } catch (error) {
      console.error('Не удалось инициализировать редактор:', error);
      this.showToast('Не удалось загрузить блоки редактора', 8000);
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.removeThemeListener?.();
    this.resizeObserver?.disconnect();
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.mqtt_broker.close(this.mqtt);

    if (activeComponent === this) {
      activeComponent = undefined;
    }
  }

  private defineBlocksSafely(blocks: object[], warnings: string[]): void {
    for (const block of blocks) {
      try {
        Blockly.defineBlocksWithJsonArray([block] as any[]);
      } catch (error) {
        const type = (block as { type?: unknown }).type;
        const message = `${typeof type === 'string' ? type : 'блок'}: ${
          error instanceof Error ? error.message : String(error)
        }`;
        console.warn('Не удалось определить блок:', message, error);
        warnings.push(message);
      }
    }
  }

  private registerControlExtension(): void {
    if (controlExtensionRegistered) {
      return;
    }

    Blockly.Extensions.register(
      'dynamic_control_menu_extension',
      function (this: Blockly.Block) {
        this.inputList[0]?.setVisible(false);

        this.appendDummyInput().appendField(
          new FieldTopic((): Blockly.MenuOption[] => {
            const topics = [...(activeComponent?.topics() ?? [])].sort(
              (a: TopicItem, b: TopicItem) => {
                if (a.favorite && !b.favorite) {
                  return -1;
                }
                if (b.favorite && !a.favorite) {
                  return 1;
                }
                return a.path.localeCompare(b.path);
              },
            );
            const aliases = this.workspace
              .getVariableMap()
              .getVariablesOfType('topic')
              .map((variable): Blockly.MenuOption => [
                'псевдоним: ' + variable.getName(),
                ALIAS_PREFIX + variable.getName(),
              ]);

            return [
              ['Выберите топик', ''],
              [MANUAL_TOPIC, MANUAL_TOPIC_VALUE],
              ...aliases,
              ...topics.map((item): Blockly.MenuOption => [
                item.description,
                item.path,
              ]),
            ];
          }) as unknown as Blockly.Field<string | undefined>,
          'control',
        );
      },
    );

    controlExtensionRegistered = true;
  }

  updateCode(): void {
    if (this.workspace) {
      this.code.set(javascriptGenerator.workspaceToCode(this.workspace));
    }
  }

  onEscape(): void {
    if (this.menuOpen()) {
      this.menuOpen.set(false);
    }
  }

  toggleCode(): void {
    this.codeOpen.set(!this.codeOpen());
    requestAnimationFrame(() => this.resizeArea());
  }

  startResize(event: PointerEvent): void {
    event.preventDefault();

    const divider = event.currentTarget as HTMLElement;
    const startY = event.clientY;
    const startHeight = this.codeHeight();

    divider.setPointerCapture(event.pointerId);

    const onMove = (moveEvent: PointerEvent): void => {
      const maxHeight = Math.max(120, window.innerHeight - 200);
      const next = Math.min(
        Math.max(startHeight - (moveEvent.clientY - startY), 120),
        maxHeight,
      );
      this.codeHeight.set(next);
      requestAnimationFrame(() => this.resizeArea());
    };

    const onEnd = (): void => {
      divider.removeEventListener('pointermove', onMove);
      divider.removeEventListener('pointerup', onEnd);
      divider.removeEventListener('pointercancel', onEnd);
    };

    divider.addEventListener('pointermove', onMove);
    divider.addEventListener('pointerup', onEnd);
    divider.addEventListener('pointercancel', onEnd);
  }

  get_workspace_data(): SavedWorkspace {
    return {
      topics: this.topics(),
      blocks: this.workspace
        ? Blockly.serialization.workspaces.save(this.workspace)
        : undefined,
      mqtt_options: {
        hostname: this.mqtt_broker.options.hostname,
        port: this.mqtt_broker.options.port,
        path: this.mqtt_broker.options.path,
      },
    };
  }

  saveWorkspace(): void {
    this.download(JSON.stringify(this.get_workspace_data()), this.workspace_file_name);
  }

  loadWorkspace(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      input.value = '';

      if (typeof reader.result === 'string') {
        void this.loadWorkspaceText(reader.result);
      }
    };

    reader.readAsText(file);
  }

  private async loadWorkspaceText(text: string): Promise<void> {
    const ruleScheme = await decodeRuleFile(text);
    if (ruleScheme) {
      this.applyRuleScheme(ruleScheme);
      this.showToast('Схема загружена из файла правила');
      return;
    }

    try {
      const data = JSON.parse(text) as SavedWorkspace;

      const topics: TopicItem[] = [];
      if (data.topics) {
        for (const item of data.topics) {
          const topic = new TopicItem();
          topic.path = item.path;
          topic.description = item.description;
          topic.favorite = item.favorite;
          topics.push(topic);
        }
      } else if (data.controls) {
        for (const item of data.controls) {
          const topic = new TopicItem();
          topic.path = item[1];
          topic.description = item[0];
          topics.push(topic);
        }
      }
      this.topics.set(topics);
      this.removedPaths.clear();

      if (data.blocks && this.workspace) {
        Blockly.serialization.workspaces.load(
          this.normalizeWorkspaceState(data.blocks),
          this.workspace,
        );
      }

      const savedOptions = data.mqtt_options;
      if (savedOptions) {
        this.mqtt_broker.options = {
          ...this.mqtt_broker.options,
          hostname: savedOptions.hostname ?? this.mqtt_broker.options.hostname,
          port: savedOptions.port ?? this.mqtt_broker.options.port,
          path: savedOptions.path ?? '',
        };
      }

      this.updateCode();
    } catch (error) {
      console.error('Не удалось загрузить файл схемы', error);
      this.showToast('Не удалось загрузить файл схемы');
    }
  }

  save_to_file(): void {
    this.download(this.code(), 'rule.js');
  }

  async copy_code(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.code());
      this.showToast('Код скопирован в буфер обмена!');
    } catch (error) {
      console.error('Не удалось скопировать код', error);
      this.showToast('Не удалось скопировать код в буфер обмена');
    }
  }

  setupMqtt(): void {
    this.mqtt.state.pipe(takeUntil(this.destroy$)).subscribe((state) => {
      if (state === MqttConnectionState.CONNECTED) {
        this.connecting = false;
        this.notifyConnectError = false;
        this.mqttStatus.set('connected');
        this.subscribeMqttData();
      } else if (state === MqttConnectionState.CONNECTING) {
        this.mqttStatus.set('connecting');
      } else if (this.connecting) {
        this.failConnect();
      } else if (this.mqttStatus() !== 'error') {
        this.mqttStatus.set('closed');
      }
    });

    this.mqtt.onError.pipe(takeUntil(this.destroy$)).subscribe(() => {
      if (this.connecting) {
        this.failConnect();
      }
    });
  }

  connectMqtt(manual = true): void {
    this.notifyConnectError = manual;
    this.connecting = true;
    this.mqttStatus.set('connecting');
    this.mqtt.connect(this.mqtt_broker.options);
  }

  reconnectMqtt(): void {
    this.connectMqtt(true);
  }

  mqttStatusText(): string {
    switch (this.mqttStatus()) {
      case 'connected':
        return 'mqtt подключён';
      case 'connecting':
        return 'Подключение…';
      case 'error':
        return 'Нет связи с mqtt';
      default:
        return 'mqtt отключён';
    }
  }

  private failConnect(): void {
    if (!this.connecting) {
      return;
    }

    this.connecting = false;
    const notify = this.notifyConnectError;
    this.notifyConnectError = false;
    this.mqttStatus.set('error');
    this.mqtt_broker.close(this.mqtt);

    if (notify) {
      this.showToast('Не удалось подключиться к mqtt брокеру');
    }
  }

  private subscribeMqttData(): void {
    if (!this.mqttDataSubscribed) {
      this.mqttDataSubscribed = true;

      this.mqtt
        .observe('/devices/+/meta', { qos: 1 })
        .pipe(takeUntil(this.destroy$))
        .subscribe((message: IMqttMessage) => this.onDeviceMeta(message));

      this.mqtt
        .observe('/devices/+/meta/name', { qos: 1 })
        .pipe(takeUntil(this.destroy$))
        .subscribe((message: IMqttMessage) => this.onDeviceName(message));

      this.mqtt
        .observe('/devices/+/controls/+/meta', { qos: 1 })
        .pipe(takeUntil(this.destroy$))
        .subscribe((message: IMqttMessage) => this.onControlMeta(message));
    }

    this.rulesEditor.init();
  }

  private onDeviceMeta(message: IMqttMessage): void {
    const match = /^\/devices\/(.+)\/meta$/.exec(message.topic);
    if (!match) {
      return;
    }

    const meta = this.parseJson(message);
    const title = this.pickTitle(meta?.['title']);
    if (title) {
      this.deviceTitles.set(match[1], title);
      this.refreshAutoDescriptions();
    }
  }

  private onDeviceName(message: IMqttMessage): void {
    const match = /^\/devices\/(.+)\/meta\/name$/.exec(message.topic);
    if (!match || this.deviceTitles.has(match[1])) {
      return;
    }

    const title = this.decodePayload(message).trim();
    if (title) {
      this.deviceTitles.set(match[1], title);
      this.refreshAutoDescriptions();
    }
  }

  private onControlMeta(message: IMqttMessage): void {
    const match = /^\/devices\/(.+)\/controls\/(.+)\/meta$/.exec(message.topic);
    if (!match) {
      return;
    }

    const device = match[1];
    const control = match[2];
    const path = `${device}/${control}`;
    if (this.removedPaths.has(path)) {
      return;
    }

    const meta = this.parseJson(message);
    if (meta?.['hidden'] === true) {
      return;
    }

    const title = this.pickTitle(meta?.['title']);
    if (title) {
      this.controlTitles.set(path, title);
    }
    this.topicParts.set(path, { device, control });

    if (!this.topics().some((topic) => topic.path === path)) {
      const topic = new TopicItem();
      topic.path = path;
      topic.description = this.describe(path);
      this.topics.set([...this.topics(), topic]);
    } else if (title) {
      this.refreshDescription(path);
    }
  }

  private parseJson(message: IMqttMessage): Record<string, any> | null {
    try {
      return JSON.parse(this.decodePayload(message)) as Record<string, any>;
    } catch {
      return null;
    }
  }

  private decodePayload(message: IMqttMessage): string {
    return new TextDecoder().decode(message.payload);
  }

  private pickTitle(value: unknown): string | null {
    if (typeof value === 'string') {
      return value;
    }
    if (value && typeof value === 'object') {
      const title = value as { ru?: string; en?: string };
      return title.ru || title.en || null;
    }
    return null;
  }

  private describe(path: string): string {
    const parts = this.topicParts.get(path);
    if (!parts) {
      return path;
    }

    const deviceTitle = this.deviceTitles.get(parts.device);
    const controlTitle = this.controlTitles.get(path);
    if (!deviceTitle && !controlTitle) {
      return path;
    }

    return `${deviceTitle ?? parts.device} / ${controlTitle ?? parts.control}`;
  }

  private refreshAutoDescriptions(): void {
    let changed = false;
    const topics = this.topics().map((topic) => {
      if (topic.description !== topic.path || !this.topicParts.has(topic.path)) {
        return topic;
      }

      const description = this.describe(topic.path);
      if (description === topic.description) {
        return topic;
      }

      changed = true;
      return this.withDescription(topic, description);
    });

    if (changed) {
      this.topics.set(topics);
    }
  }

  private refreshDescription(path: string): void {
    const topic = this.topics().find((item) => item.path === path);
    if (!topic || topic.description !== path) {
      return;
    }

    const description = this.describe(path);
    if (description !== topic.description) {
      this.topics.set(
        this.topics().map((item) =>
          item === topic ? this.withDescription(item, description) : item,
        ),
      );
    }
  }

  private withDescription(topic: TopicItem, description: string): TopicItem {
    const next = new TopicItem();
    next.path = topic.path;
    next.description = description;
    next.favorite = topic.favorite;
    return next;
  }

  deleteTopic(topic: TopicItem): void {
    this.removedPaths.add(topic.path);
    this.topics.set(this.topics().filter((item) => item.path !== topic.path));
  }

  favoriteTopic(topic: TopicItem): void {
    topic.favorite = !topic.favorite;
    this.topics.set([...this.topics()]);
  }

  addTopic(): void {
    const topic = new TopicItem();
    topic.path = 'path_to_topic';
    topic.description = 'Описание топика';
    this.removedPaths.delete(topic.path);
    this.topics.set([...this.topics(), topic]);
  }

  saveOnController(): void {
    const name = this.ruleName();
    if (name) {
      void this.saveRuleToController(name);
    } else {
      this.openSaveDialog();
    }
  }

  openSaveDialog(): void {
    const current = this.ruleName();
    this.ruleNameInput.set(current ? current.replace(/\.js$/, '') : 'rule');
    this.ruleError.set(null);
    this.ruleDialog.set('save');
  }

  async openRulesDialog(): Promise<void> {
    this.ruleError.set(null);
    this.ruleDialog.set('open');
    await this.refreshRuleList();
  }

  closeRuleDialog(): void {
    this.ruleDialog.set(null);
    this.ruleError.set(null);
  }

  saveFromDialog(): void {
    void this.saveRuleToController(this.normalizeRulePath(this.ruleNameInput()));
  }

  async saveRuleToController(path: string): Promise<void> {
    if (!path) {
      this.ruleError.set('Имя файла не должно быть пустым или начинаться с точки');
      return;
    }
    if (!this.workspace || this.ruleBusy()) {
      return;
    }

    this.ruleBusy.set(true);
    this.ruleError.set(null);
    try {
      const result = await this.rulesEditor.save(
        path,
        await this.buildRuleFile(),
      );
      this.ruleName.set(result.path);
      this.ruleDialog.set(null);

      if (result.error) {
        const line = result.traceback?.[0]?.line;
        this.showToast(
          `Правило сохранено, но wb-rules сообщает об ошибке: ${result.error}${line ? ` (строка ${line})` : ''}`,
          8000,
        );
      } else {
        this.showToast(`Правило сохранено: ${result.path}`);
      }
    } catch (error) {
      const message = this.errorMessage(error);
      this.ruleError.set(message);
      this.showToast(message, 8000);
    } finally {
      this.ruleBusy.set(false);
    }
  }

  async loadRuleFromController(path: string): Promise<void> {
    if (this.ruleBusy()) {
      return;
    }

    this.ruleBusy.set(true);
    this.ruleError.set(null);
    try {
      const rule = await this.rulesEditor.load(path);
      const scheme = await decodeRuleFile(rule.content);
      if (!scheme) {
        this.ruleError.set(
          'В этом файле нет схемы wb-blockly — он создан вне визуального редактора',
        );
        return;
      }

      this.applyRuleScheme(scheme);
      this.ruleName.set(path);
      this.ruleDialog.set(null);

      if (rule.error) {
        this.showToast(
          `Правило загружено, но wb-rules сообщает об ошибке: ${rule.error.message}`,
          8000,
        );
      } else {
        this.showToast(`Открыто: ${path}`);
      }
    } catch (error) {
      this.ruleError.set(this.errorMessage(error));
    } finally {
      this.ruleBusy.set(false);
    }
  }

  private async refreshRuleList(): Promise<void> {
    this.ruleBusy.set(true);
    try {
      this.ruleList.set(await this.rulesEditor.list());
    } catch (error) {
      this.ruleError.set(this.errorMessage(error));
    } finally {
      this.ruleBusy.set(false);
    }
  }

  private async buildRuleFile(): Promise<string> {
    if (!this.workspace) {
      return this.code();
    }

    const scheme: RuleScheme = {
      version: 1,
      topics: this.topics().map((topic) => ({
        path: topic.path,
        description: topic.description,
        favorite: topic.favorite,
      })),
      blocks: Blockly.serialization.workspaces.save(this.workspace),
    };

    return encodeRuleFile(scheme, this.code());
  }

  private applyRuleScheme(scheme: RuleScheme): void {
    const topics = (scheme.topics as Partial<TopicItem>[]).map((item) => {
      const topic = new TopicItem();
      topic.path = String(item?.path ?? '');
      topic.description = String(item?.description ?? topic.path);
      topic.favorite = Boolean(item?.favorite);
      return topic;
    });

    this.removedPaths.clear();
    this.topics.set(topics);

    const state = this.normalizeWorkspaceState(scheme.blocks);
    const missing = findMissingBlockTypes(
      state,
      (type) => !!Blockly.Blocks[type],
    );
    if (missing.length) {
      this.showToast(
        `Не найдены блоки: ${missing.join(', ')}. Установите пользовательские блоки и обновите страницу.`,
        10000,
      );
    }

    if (this.workspace) {
      Blockly.serialization.workspaces.load(state, this.workspace);
    }

    this.updateCode();
  }

  private normalizeRulePath(value: string): string {
    let path = value.trim().replace(/^\/+/, '');
    if (
      !path ||
      path.startsWith('.') ||
      path.split('/').some((part) => part === '..')
    ) {
      return '';
    }

    if (!path.endsWith('.js')) {
      path += '.js';
    }

    return path.length <= 255 ? path : '';
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  openManual(): void {
    window.open(new URL('manual', document.baseURI).toString(), '_blank');
  }

  /**
   * Файлы, сохранённые прежними версиями редактора, содержат результат
   * workspaces.save() как есть, новые — вложенный объект с полем blocks.
   * Поддерживаем оба варианта.
   */
  private normalizeWorkspaceState(state: object): object {
    const nested = state as { blocks?: unknown };
    return Array.isArray(nested.blocks) ? { blocks: state } : state;
  }

  private download(content: string, filename: string): void {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  private showToast(message: string, duration = 3000): void {
    this.toast.set(message);
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toastTimer = setTimeout(() => this.toast.set(null), duration);
  }

  private resizeArea(): void {
    if (!this.workspace) {
      return;
    }

    const area = this.divBlocklyArea.nativeElement;
    const host = this.divBlockly.nativeElement;
    host.style.width = `${area.clientWidth}px`;
    host.style.height = `${area.clientHeight}px`;

    Blockly.svgResize(this.workspace);
  }
}
