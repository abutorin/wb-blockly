import { Injectable, inject } from '@angular/core';
import { IMqttMessage, MqttConnectionState, MqttService } from 'ngx-mqtt';

const RPC_PREFIX = '/rpc/v1/wbrules/Editor';
const RPC_TIMEOUT = 15000;

export interface RuleFileEntry {
  virtualPath: string;
  enabled: boolean;
  error?: { message: string } | null;
}

export interface RuleLoadResult {
  content: string;
  enabled: boolean;
  error?: { message: string } | null;
}

export interface RuleSaveResult {
  path: string;
  error?: string | null;
  traceback?: { line: number; name: string }[];
}

interface RpcReply {
  id?: string | number;
  result?: unknown;
  error?: { message?: string; code?: number } | null;
}

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Клиент MQTT-RPC wb-rules — того же API, через который работает штатный
 * редактор правил homeui. Позволяет читать и сохранять .js-правила
 * в /etc/wb-rules без собственного сервиса на контроллере.
 */
@Injectable({ providedIn: 'root' })
export class RulesEditorService {
  private readonly mqtt = inject(MqttService);
  private readonly pending = new Map<string, PendingCall>();
  private nextId = 0;
  private subscribedClientId?: string;

  init(): void {
    const clientId = this.mqtt.clientId;
    if (this.subscribedClientId === clientId) {
      return;
    }

    this.subscribedClientId = clientId;
    this.mqtt
      .observe(`${RPC_PREFIX}/+/${clientId}/reply`)
      .subscribe((message) => this.handleReply(message));
  }

  list(): Promise<RuleFileEntry[]> {
    return this.call<RuleFileEntry[]>('List');
  }

  load(path: string): Promise<RuleLoadResult> {
    return this.call<RuleLoadResult>('Load', { path });
  }

  save(path: string, content: string): Promise<RuleSaveResult> {
    return this.call<RuleSaveResult>('Save', { path, content });
  }

  private call<T>(method: string, params: object = {}): Promise<T> {
    if (this.mqtt.connectionState() !== MqttConnectionState.CONNECTED) {
      return Promise.reject(new Error('Нет подключения к mqtt брокеру'));
    }

    const clientId = this.mqtt.clientId;
    const id = String(++this.nextId);
    const topic = `${RPC_PREFIX}/${method}/${clientId}`;

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`wb-rules не ответил на запрос ${method}`));
      }, RPC_TIMEOUT);

      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });

      this.mqtt.publish(topic, JSON.stringify({ id, params }), { qos: 1 }).subscribe({
        error: (error: Error) => {
          clearTimeout(timer);
          this.pending.delete(id);
          reject(error);
        },
      });
    });
  }

  private handleReply(message: IMqttMessage): void {
    let reply: RpcReply;
    try {
      reply = JSON.parse(new TextDecoder().decode(message.payload)) as RpcReply;
    } catch {
      return;
    }

    if (reply.id === undefined) {
      return;
    }

    const call = this.pending.get(String(reply.id));
    if (!call) {
      return;
    }

    clearTimeout(call.timer);
    this.pending.delete(String(reply.id));

    if (reply.error) {
      call.reject(new Error(reply.error.message ?? 'Ошибка MQTT-RPC'));
    } else {
      call.resolve(reply.result);
    }
  }
}
