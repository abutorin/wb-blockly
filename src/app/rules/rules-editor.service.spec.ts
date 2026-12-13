import { TestBed } from '@angular/core/testing';
import { MqttConnectionState, MqttService } from 'ngx-mqtt';
import { Subject, of } from 'rxjs';
import { signal } from '@angular/core';
import { RulesEditorService } from './rules-editor.service';

class FakeMqtt {
  readonly clientId = 'test-client';
  readonly connectionState = signal(MqttConnectionState.CONNECTED);
  readonly replies = new Subject<unknown>();
  readonly published: { topic: string; payload: string }[] = [];

  observe(): Subject<unknown> {
    return this.replies;
  }

  publish(topic: string, payload: string) {
    this.published.push({ topic, payload });
    return of(undefined);
  }

  reply(topic: string, id: string, result: unknown): void {
    this.replies.next({
      topic,
      payload: new TextEncoder().encode(JSON.stringify({ id, result })),
    });
  }

  fail(topic: string, id: string, message: string): void {
    this.replies.next({
      topic,
      payload: new TextEncoder().encode(JSON.stringify({ id, error: { message } })),
    });
  }
}

describe('RulesEditorService', () => {
  let mqtt: FakeMqtt;
  let service: RulesEditorService;

  beforeEach(() => {
    mqtt = new FakeMqtt();
    TestBed.configureTestingModule({
      providers: [{ provide: MqttService, useValue: mqtt as unknown as MqttService }],
    });
    service = TestBed.inject(RulesEditorService);
    service.init();
  });

  it('sends Save over MQTT-RPC and resolves the reply', async () => {
    const promise = service.save('demo.js', 'defineRule("demo", {});');
    const request = JSON.parse(mqtt.published[0].payload) as {
      id: string;
      params: { path: string; content: string };
    };

    expect(mqtt.published[0].topic).toBe(
      '/rpc/v1/wbrules/Editor/Save/test-client',
    );
    expect(request.params).toEqual({
      path: 'demo.js',
      content: 'defineRule("demo", {});',
    });

    mqtt.reply(
      '/rpc/v1/wbrules/Editor/Save/test-client/reply',
      request.id,
      { path: 'demo.js' },
    );

    await expect(promise).resolves.toEqual({ path: 'demo.js' });
  });

  it('rejects when wb-rules returns an RPC error', async () => {
    const promise = service.list();
    const request = JSON.parse(mqtt.published[0].payload) as { id: string };

    mqtt.fail(
      '/rpc/v1/wbrules/Editor/List/test-client/reply',
      request.id,
      'no access',
    );

    await expect(promise).rejects.toThrow('no access');
  });

  it('rejects without publishing when mqtt is disconnected', async () => {
    mqtt.connectionState.set(MqttConnectionState.CLOSED);

    await expect(service.list()).rejects.toThrow('Нет подключения');
    expect(mqtt.published).toHaveLength(0);
  });
});
