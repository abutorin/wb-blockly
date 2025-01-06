import {AfterViewInit, Renderer2, Inject, Component, ElementRef, OnInit, ViewChild, OnDestroy} from '@angular/core';

import * as Blockly from 'blockly';
import {BlocklyOptions, MenuGenerator, MenuOption} from 'blockly';
import {javascriptGenerator} from 'blockly/javascript';
import {DOCUMENT} from '@angular/common';
import {HttpClient} from '@angular/common/http';
import {Observable, forkJoin, Subscription} from 'rxjs';
import * as Ru from 'blockly/msg/ru';
import {IMqttMessage, IMqttServiceOptions, MqttService, MqttConnectionState} from 'ngx-mqtt';
import {IClientSubscribeOptions} from 'mqtt-browser';
import {FieldDropdown} from "blockly/core/field_dropdown";
import {saveAs} from 'file-saver';
import {MessageService, MenuItem} from "primeng/api";
import {string} from "blockly/core/utils";
import {APP_BASE_HREF} from '@angular/common';


Blockly.setLocale(Ru);

declare function load_converters(javascriptGenerator: any): any;
declare function add_extensions(module: any): any;

enum MqttTargetState {
  undef= 0,
  loading = 1,
}

class MqttBrokerService {
  public value_subscription!: Subscription;
  public state_subscription!: Subscription;

  public state: MqttTargetState = 0;

  public options :IMqttServiceOptions = {hostname: 'localhost', port: 8883};

  close(service: MqttService){
    service.disconnect();
    this.state_subscription?.unsubscribe();
    this.value_subscription?.unsubscribe();

    this.state = MqttTargetState.undef;
  }
}

class TopicItem{
  public path: string='';
  public description: string='';
  public favorite: boolean=false;

}

@Component({
  selector: 'app-blockly',
  templateUrl: './block-schema.component.html',
  styleUrls: ['./block-schema.component.css']
})
export class BlocklyComponent implements OnInit, AfterViewInit, OnDestroy {

  @ViewChild('blocklyDiv', {static: false}) divBlockly!: ElementRef;
  @ViewChild('blocklyArea', {static: false}) divBlocklyArea!: ElementRef;

  private subscription!: Subscription;

  private workspace!: Blockly.WorkspaceSvg;

  public code = '';

  // public controls: Blockly.MenuOption[] = [];

  public topics: TopicItem[] =[];

  public workspace_file_name: string = 'rules.blockly';

  public mqtt_broker = new MqttBrokerService();

  constructor(@Inject(DOCUMENT) private document: Document, private renderer: Renderer2, private http: HttpClient,
              private _mqttService: MqttService, private messageService: MessageService) {
  }

  ngOnInit() {

  }

  public async getAsset(path: string): Promise<any> {
    return await this.http.get('./assets/' + path).toPromise();
  }

  public loadJsScript(renderer: Renderer2, src: string): HTMLScriptElement {
    const script = renderer.createElement('script');
    script.type = 'text/javascript';
    script.src = src;
    renderer.appendChild(this.document.body, script);
    return script;
  }

  ngAfterViewInit() {

    const scriptElement = this.loadJsScript(this.renderer, './assets/converter.js')

    scriptElement.onload = () => {
      load_converters(javascriptGenerator);
      add_extensions (Blockly);
      this.updateCode();
    };

    const blockComp = this;

    forkJoin(this.getAsset('blocks.json'), this.getAsset('toolbox.json')).subscribe(values => {
      const blocks: Array<any> = values[0];

      Blockly.Extensions.register('dynamic_control_menu_extension',
        function (this: Blockly.Block) {
          this.inputList[0].setVisible(false);

          this.appendDummyInput().appendField(new Blockly.FieldDropdown(function (this: Blockly.FieldDropdown): Blockly.MenuOption[] {
            if (blockComp.topics.length) {
              const sorted_items = blockComp.topics.sort((a: TopicItem,b: TopicItem)=>{
                if (a.favorite &&  !b.favorite){
                  return -1;
                }
                if (b.favorite && !a.favorite){
                  return  1;
                }
                return a.path.localeCompare(b.path);
              });
              // @ts-ignore
              return [['Выберите топик', ''], ...sorted_items.map((item)=> [item.description, item.path])];
            } else {
              return [['Выберите топик', '']];
            }
          }), 'control');
        });

      Blockly.defineBlocksWithJsonArray(blocks);

      this.workspace = Blockly.inject(this.divBlockly.nativeElement, {
        readOnly: false,
        trashcan: true,
        sounds: false,
        move: {
          scrollbars: true,
          drag: true,
          wheel: true
        },
        toolbox: values[1]
      } as BlocklyOptions);

      this.resizeArea(undefined);

      const workspace_event_change = (event: any): void => {
        if ([Blockly.Events.BLOCK_MOVE, Blockly.Events.BLOCK_DELETE, Blockly.Events.BLOCK_CHANGE].includes(event.type)) {
          this.updateCode();
        }
      }

      this.workspace.addChangeListener(workspace_event_change);
    });

    window.addEventListener('resize', this.resizeArea, false);
  }

  updateControls(): void {
    if (this.workspace) {
      const blocks = this.workspace.getBlocksByType('devicecontrol', false);
      for (const block of blocks) {
        this.updateControlsOnBlock(block);
      }
    }
  }

  updateControlsOnBlock(block: Blockly.Block): void {
    const field = block.getField('control');
  }

  updateCode(): void {
    if (this.workspace) {
      this.code = javascriptGenerator.workspaceToCode(this.workspace);
    }
  }

  resizeArea = (event: any): void => {
    if (!this.workspace) {
      return
    }
    let element = this.divBlocklyArea.nativeElement;
    let x = 0;
    let y = 0;
    do {
      x += element.offsetLeft;
      y += element.offsetTop;
      element = element.offsetParent;
    } while (element);
    // Position blocklyDiv over blocklyArea.
    this.divBlockly.nativeElement.style.left = x + 'px';
    this.divBlockly.nativeElement.style.top = y + 'px';
    this.divBlockly.nativeElement.style.width = this.divBlocklyArea.nativeElement.offsetWidth + 'px';
    this.divBlockly.nativeElement.style.height = this.divBlocklyArea.nativeElement.offsetHeight + 'px';
    Blockly.svgResize(this.workspace);
  }

  get_workspace_data(): any {
    const result = {
      topics: this.topics,
      blocks: Blockly.serialization.workspaces.save(this.workspace),
      mqtt_options: {
        hostname:this.mqtt_broker.options.hostname,
        port: this.mqtt_broker.options.port
      }
    };
    return result
  }

  public unsafePublish(topic: string, message: string): void {
    this._mqttService.unsafePublish(topic, message, {qos: 1, retain: true});
  }

  public ngOnDestroy() {
    this.mqtt_broker.close(this._mqttService);
  }

  public saveWorkspace(): void {
    var blob = new Blob([JSON.stringify(this.get_workspace_data())], {type: "text/plain;charset=utf-8"});
    saveAs(blob, this.workspace_file_name);
  }

  public loadWorkspace(event: any): void {

    var file: File = event.target.files[0];
    var myReader: FileReader = new FileReader();
    myReader.readAsText(file);

    const block_component = this;

    myReader.onloadend = function (e) {
      if (myReader.result) {
        const data = JSON.parse(myReader.result as string);

        block_component.topics.length = 0;

        if (data.topics != undefined){
          data.topics.forEach((data_item:TopicItem)=>{
            const topic = new TopicItem();
            topic.path = data_item.path;
            topic.description = data_item.description;
            topic.favorite = data_item.favorite;
            block_component.topics.push(topic);
          })
        } else {
          data.controls.forEach((data_item:[string, string])=>{
            const topic = new TopicItem();
            topic.path = data_item[1];
            topic.description = data_item[0];
            topic.favorite = false;
            block_component.topics.push(topic);
          })
        }

        try {
          Blockly.serialization.workspaces.load(data.blocks, block_component.workspace);
        } catch (e) {
          console.error('Ошибка загрузки данные рабочей области из памяти браузера', e);
        }

        block_component.mqtt_broker.options.hostname = data.mqtt_options?.hostname;
        block_component.mqtt_broker.options.port = data.mqtt_options?.port;
      }

    }

  }

  save_to_file(): void {
    var blob = new Blob([this.code], {type: "text/plain;charset=utf-8"});
    saveAs(blob, "rule.js");
  }

  copy_code(): void {
    this.messageService.add({severity: 'info', detail: 'Код скопирован в буфер обмена!'});
  }

  load_controls(): void {

    this.mqtt_broker.state = MqttTargetState.loading;
    this._mqttService.connect(this.mqtt_broker.options);

    this.mqtt_broker.state_subscription = this._mqttService.state.subscribe(value=>{
      if (value===MqttConnectionState.CONNECTED){
        this.mqtt_broker.value_subscription = this._mqttService.observe('/devices/+/controls/+/meta', {qos: 2}).subscribe((message: IMqttMessage) => {
          const regex: RegExp = new RegExp('/devices/(?<device>.*)/controls/(?<control>.*)/meta');

          const p = regex.exec(message.topic);

          if (p && p.groups) {
            const val = p.groups['device'] + '/' + p.groups['control'];

            if (this.topics.findIndex(item => item.path === val) === -1) {
              const topic = new TopicItem();
              topic.path = val;
              topic.description = val;
              this.topics.push(topic);
            }
          }

          this.updateControls();
        });
        setTimeout(() => {
          this.mqtt_broker.state = MqttTargetState.undef;
          this._mqttService.disconnect();
          this.mqtt_broker.close(this._mqttService);
        }, 5000);
      } else if (value===MqttConnectionState.CLOSED){
        if (this.mqtt_broker.state === MqttTargetState.loading){
          this.messageService.add({severity: 'error', detail: 'Возникла ошибка при подключении к mqtt брокеру!'})
          }
        this.mqtt_broker.close(this._mqttService);
      }
    });
  }

  deleteTopic(topic: any): void{
    this.topics = this.topics.filter((val) => val.path !== topic.path)
  }

  favoriteTopic(topic: TopicItem): void{
    topic.favorite = !topic.favorite;
  }

  addTopic(): void{
    const topic = new TopicItem();
    topic.path = 'path_to_topic';
    topic.description = 'Описание топика'
    this.topics.push(topic);
  }

  openManual(){
    window.open('/manual', "_blank")
  }

}

