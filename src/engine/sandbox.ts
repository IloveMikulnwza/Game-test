import type { LogicEdge, LogicNode, OutputLogEntry, ScriptAsset, ScriptLanguage } from './types.ts';

export interface SandboxHostCallbacks {
  onReady?: () => void;
  onToast: (message: string) => void;
  onChatAnnounce: (message: string) => void;
  onAddItem: (name: string, color: string, count: number) => void;
  onBouncePlayer: (forceY: number) => void;
  onRespawnPlayer: () => void;
  onSetObjectColor: (targetIdOrName: string, color: string) => void;
  onPlayAnimation?: (targetIdOrName: string, clipName: string) => void;
  onHealthDelta?: (delta: number) => void;
  onLog: (entry: Omit<OutputLogEntry, 'id' | 'timestamp'>) => void;
}

/**
 * Lightweight, safe transpiler converting Lua-like KoraScript syntax into strict sandbox JS.
 * Supports: `-- comments`, `local x = ...`, `function f(a) ... end`,
 * `if cond then ... elseif ... else ... end`, `print(...)`, `on("event", fn)`.
 */
export function transpileKoraScript(source: string): string {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];

  for (const rawLine of lines) {
    let line = rawLine;
    // Strip single-line Lua comments outside quotes (simple pass)
    const commentIdx = line.indexOf('--');
    if (commentIdx >= 0) {
      const before = line.slice(0, commentIdx);
      const quoteCount = (before.match(/["']/g) || []).length;
      if (quoteCount % 2 === 0) {
        line = before;
      }
    }

    const trimmed = line.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }

    // Rewrite common Lua keywords safely
    let js = trimmed
      .replace(/\blocal\s+/g, 'let ')
      .replace(/\b~=\b/g, '!==')
      .replace(/~=/g, '!==')
      .replace(/\band\b/g, '&&')
      .replace(/\bor\b/g, '||')
      .replace(/\bnot\s+/g, '!')
      .replace(/\bnil\b/g, 'null')
      .replace(/\.\./g, '+')
      .replace(/\bprint\s*\(/g, 'Log.info(')
      .replace(/\bon\s*\(/g, 'Events.on(')
      .replace(/\bemit\s*\(/g, 'Events.emit(');

    if (/^end\s*\)?\s*;?$/.test(js)) {
      js = js.replace(/^end/, '}');
    } else if (/^else$/.test(js)) {
      js = '} else {';
    } else if (/^elseif\s+(.+)\s+then$/.test(js)) {
      js = js.replace(/^elseif\s+(.+)\s+then$/, '} else if ($1) {');
    } else if (/^if\s+(.+)\s+then$/.test(js)) {
      js = js.replace(/^if\s+(.+)\s+then$/, 'if ($1) {');
    } else if (/^function\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)$/.test(js)) {
      js = js.replace(/^function\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)$/, 'function $1($2) {');
    } else if (/^Events\.on\s*\((.+),\s*function\s*\(([^)]*)\)$/.test(js)) {
      js = js.replace(/^Events\.on\s*\((.+),\s*function\s*\(([^)]*)\)$/, 'Events.on($1, function($2) {');
    } else if (/^([a-zA-Z0-9_.]+):([a-zA-Z0-9_]+)\s*\(/.test(js)) {
      js = js.replace(/^([a-zA-Z0-9_.]+):([a-zA-Z0-9_]+)\s*\(/, '$1.$2(');
    }

    out.push(js);
  }

  return out.join('\n');
}

/**
 * Compiles Visual Node Graph + User JS/KoraScript + Humanoid behavior scripts
 * into a single isolated Web Worker sandbox with shadowed browser globals and watchdog timer.
 */
export class CreatorLogicSandbox {
  private worker: Worker | null = null;
  private workerUrl: string | null = null;
  private callbacks: SandboxHostCallbacks;
  private watchdogTimer: number | null = null;
  private terminated = false;
  private lastNodes: LogicNode[] = [];
  private lastScripts: ScriptAsset[] = [];

  constructor(callbacks: SandboxHostCallbacks) {
    this.callbacks = callbacks;
  }

  public start(
    nodes: LogicNode[],
    edges: LogicEdge[],
    scripts: ScriptAsset[],
    language: ScriptLanguage = 'js'
  ) {
    this.stop();
    this.terminated = false;
    this.lastNodes = nodes;
    this.lastScripts = scripts;

    const compiledNodes = JSON.stringify({ nodes, edges });
    const activeScripts = scripts
      .filter((s) => s.enabled && s.code.trim().length > 0)
      .map((s) => ({
        name: s.name,
        code: language === 'kscript' ? transpileKoraScript(s.code) : s.code,
      }));

    const workerSource = `
      'use strict';
      const __graph = ${compiledNodes};
      const __scripts = ${JSON.stringify(activeScripts)};
      const __listeners = Object.create(null);
      const __counters = Object.create(null);

      function __emitInternal(eventName, payload, depth) {
        if ((depth || 0) > 12) {
          self.postMessage({ type: 'log', level: 'warn', source: 'Sandbox', message: 'หยุดการส่งอีเวนต์ซ้อนกันเกิน 12 ชั้นเพื่อป้องกันลูปไม่รู้จบ: ' + eventName });
          return;
        }
        const fns = __listeners[eventName];
        if (fns) {
          for (let i = 0; i < fns.length; i += 1) {
            try {
              fns[i](payload);
            } catch (err) {
              self.postMessage({ type: 'log', level: 'error', source: 'Script', message: String(err && err.message ? err.message : err) });
            }
          }
        }
        __runMatchingNodes(eventName, payload, (depth || 0) + 1);
      }

      function __runChain(nodeId, payload, depth) {
        if (depth > 20) return;
        const node = __graph.nodes.find((n) => n.id === nodeId);
        if (!node) return;
        const cfg = node.config || {};
        let shouldContinue = true;

        switch (node.kind) {
          case 'action_toast':
            self.postMessage({ type: 'toast', message: String(cfg.message || 'แจ้งเตือนจากโหนด') });
            break;
          case 'action_chat':
            self.postMessage({ type: 'chat', message: String(cfg.message || '') });
            break;
          case 'action_add_item':
            self.postMessage({
              type: 'addItem',
              name: String(cfg.itemName || 'ไอเทม'),
              color: String(cfg.itemColor || '#f59e0b'),
              count: Number(cfg.count) || 1,
            });
            break;
          case 'action_bounce':
            self.postMessage({ type: 'bounce', forceY: Math.min(35, Math.max(4, Number(cfg.forceY) || 15)) });
            break;
          case 'action_respawn':
            self.postMessage({ type: 'respawn' });
            break;
          case 'action_set_color':
            self.postMessage({
              type: 'setColor',
              target: String(cfg.target || ''),
              color: String(cfg.color || '#3b82f6'),
            });
            break;
          case 'action_emit_event': {
            const evName = String(cfg.eventName || '').trim();
            if (evName) {
              __emitInternal(evName, cfg.payload !== undefined ? cfg.payload : payload, depth + 1);
            }
            break;
          }
          case 'logic_counter': {
            const key = String(cfg.key || node.id);
            const next = (__counters[key] || 0) + (Number(cfg.step) || 1);
            __counters[key] = next;
            self.postMessage({ type: 'log', level: 'event', source: 'Node', message: 'ตัวนับ "' + key + '" = ' + next });
            if (cfg.target !== undefined && Number(cfg.target) > 0) {
              shouldContinue = next >= Number(cfg.target);
            }
            break;
          }
          case 'logic_if_equals': {
            const actual = typeof payload === 'object' && payload !== null ? String(payload.text || payload.tag || payload.name || '') : String(payload || '');
            shouldContinue = actual === String(cfg.expected || '');
            break;
          }
          default:
            break;
        }

        if (!shouldContinue) return;
        const outs = __graph.edges.filter((e) => e.fromNodeId === node.id);
        for (let i = 0; i < outs.length; i += 1) {
          __runChain(outs[i].toNodeId, payload, depth + 1);
        }
      }

      function __runMatchingNodes(eventName, payload, depth) {
        const starts = __graph.nodes.filter((n) => {
          if (eventName === 'gameStart' && n.kind === 'event_start') return true;
          if (eventName === 'touchTrigger' && n.kind === 'event_touch') {
            const want = String((n.config && n.config.tag) || '').trim();
            const got = payload && payload.tag ? String(payload.tag).trim() : '';
            return !want || want === got;
          }
          if (eventName === 'chatMessage' && n.kind === 'event_chat') {
            const kw = String((n.config && n.config.keyword) || '').trim();
            const txt = payload && payload.text ? String(payload.text) : '';
            return !kw || txt.includes(kw);
          }
          if (eventName === 'itemUsed' && n.kind === 'event_item_used') return true;
          if (n.kind === 'event_custom' && String((n.config && n.config.eventName) || '').trim() === eventName) return true;
          return false;
        });

        for (let i = 0; i < starts.length; i += 1) {
          const outs = __graph.edges.filter((e) => e.fromNodeId === starts[i].id);
          for (let j = 0; j < outs.length; j += 1) {
            __runChain(outs[j].toNodeId, payload, depth);
          }
        }
      }

      const __api = Object.freeze({
        Events: Object.freeze({
          on: function(name, handler) {
            if (typeof name !== 'string' || typeof handler !== 'function') return;
            const clean = name.slice(0, 64);
            if (!__listeners[clean]) __listeners[clean] = [];
            if (__listeners[clean].length < 24) __listeners[clean].push(handler);
          },
          emit: function(name, payload) {
            if (typeof name !== 'string') return;
            __emitInternal(name.slice(0, 64), payload, 0);
          }
        }),
        Player: Object.freeze({
          notify: function(message) {
            self.postMessage({ type: 'toast', message: String(message || '').slice(0, 160) });
          },
          bounce: function(forceY) {
            self.postMessage({ type: 'bounce', forceY: Math.min(35, Math.max(4, Number(forceY) || 14)) });
          },
          respawn: function() {
            self.postMessage({ type: 'respawn' });
          },
          damage: function(amount) {
            self.postMessage({ type: 'healthDelta', delta: -Math.abs(Math.min(1000, Number(amount) || 0)) });
          },
          heal: function(amount) {
            self.postMessage({ type: 'healthDelta', delta: Math.abs(Math.min(1000, Number(amount) || 0)) });
          }
        }),
        Humanoid: Object.freeze({
          playAnimation: function(targetIdOrName, clipName) {
            self.postMessage({
              type: 'playAnimation',
              target: String(targetIdOrName || '').slice(0, 64),
              clipName: String(clipName || '').slice(0, 48),
            });
          }
        }),
        World: Object.freeze({
          setObjectColor: function(targetIdOrName, hex) {
            if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return;
            self.postMessage({ type: 'setColor', target: String(targetIdOrName || '').slice(0, 64), color: hex });
          }
        }),
        Inventory: Object.freeze({
          addItem: function(name, color, count) {
            self.postMessage({
              type: 'addItem',
              name: String(name || 'ไอเทม').slice(0, 32),
              color: typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#f59e0b',
              count: Math.max(1, Math.min(99, Number(count) || 1)),
            });
          }
        }),
        Chat: Object.freeze({
          announce: function(message) {
            self.postMessage({ type: 'chat', message: String(message || '').slice(0, 200) });
          }
        }),
        Log: Object.freeze({
          info: function(message) {
            self.postMessage({ type: 'log', level: 'info', source: 'Script', message: String(message || '').slice(0, 240) });
          },
          warn: function(message) {
            self.postMessage({ type: 'log', level: 'warn', source: 'Script', message: String(message || '').slice(0, 240) });
          }
        })
      });

      for (let i = 0; i < __scripts.length; i += 1) {
        const s = __scripts[i];
        try {
          const fn = new Function(
            'Events', 'Player', 'Humanoid', 'World', 'Inventory', 'Chat', 'Log',
            'fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'indexedDB', 'caches', 'navigator', 'self', 'globalThis', 'postMessage',
            '"use strict";\\n' + s.code
          );
          fn(
            __api.Events, __api.Player, __api.Humanoid, __api.World, __api.Inventory, __api.Chat, __api.Log,
            undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined
          );
          self.postMessage({ type: 'log', level: 'info', source: s.name, message: 'โหลดสคริปต์สำเร็จ' });
        } catch (err) {
          self.postMessage({
            type: 'log',
            level: 'error',
            source: s.name,
            message: String(err && err.message ? err.message : err),
          });
        }
      }

      self.onmessage = function(ev) {
        const msg = ev.data || {};
        if (msg.type === 'emit') {
          __emitInternal(String(msg.eventName || ''), msg.payload, 0);
          self.postMessage({ type: 'ack', token: msg.token });
        }
      };

      self.postMessage({ type: 'ready' });
    `;

    const blob = new Blob([workerSource], { type: 'application/javascript' });
    this.workerUrl = URL.createObjectURL(blob);
    this.worker = new Worker(this.workerUrl);

    this.worker.onmessage = (ev) => {
      if (this.terminated) return;
      const data = ev.data || {};
      switch (data.type) {
        case 'ready':
          this.clearWatchdog();
          this.callbacks.onReady?.();
          this.emit('gameStart', {});
          break;
        case 'ack':
          this.clearWatchdog();
          break;
        case 'toast':
          this.callbacks.onToast(String(data.message || ''));
          break;
        case 'chat':
          this.callbacks.onChatAnnounce(String(data.message || ''));
          break;
        case 'addItem':
          this.callbacks.onAddItem(
            String(data.name || 'ไอเทม'),
            String(data.color || '#f59e0b'),
            Number(data.count) || 1
          );
          break;
        case 'bounce':
          this.callbacks.onBouncePlayer(Number(data.forceY) || 14);
          break;
        case 'respawn':
          this.callbacks.onRespawnPlayer();
          break;
        case 'setColor':
          this.callbacks.onSetObjectColor(String(data.target || ''), String(data.color || '#3b82f6'));
          break;
        case 'playAnimation':
          this.callbacks.onPlayAnimation?.(String(data.target || ''), String(data.clipName || ''));
          break;
        case 'healthDelta':
          this.callbacks.onHealthDelta?.(Number(data.delta) || 0);
          break;
        case 'log':
          this.callbacks.onLog({
            level: data.level === 'error' || data.level === 'warn' || data.level === 'event' ? data.level : 'info',
            source: String(data.source || 'Sandbox'),
            message: String(data.message || ''),
          });
          break;
        default:
          break;
      }
    };

    this.worker.onerror = (err) => {
      this.clearWatchdog();
      this.callbacks.onLog({
        level: 'error',
        source: 'Sandbox',
        message: err.message || 'เกิดข้อผิดพลาดระหว่างรันสคริปต์',
      });
    };

    this.armWatchdog('เริ่มการทำงานสคริปต์เกินเวลาที่กำหนด (ตรวจพบอาจเกิดลูปไม่รู้จบ)');
  }

  public emit(eventName: string, payload?: unknown) {
    if (!this.worker || this.terminated) return;
    const token = Date.now() + Math.random();
    this.armWatchdog(`อีเวนต์ "${eventName}" ใช้เวลาประมวลผลเกินกำหนด ระบบหยุด Sandbox เพื่อป้องกันเครื่องค้าง`);
    this.worker.postMessage({ type: 'emit', eventName, payload, token });
  }

  private armWatchdog(reason: string) {
    this.clearWatchdog();
    this.watchdogTimer = window.setTimeout(() => {
      this.callbacks.onLog({ level: 'error', source: 'SafetyGuard', message: reason });
      this.stop();
      if (this.lastNodes.length || this.lastScripts.length) {
        this.callbacks.onToast('หยุดสคริปต์อัตโนมัติเพราะทำงานเกินเวลาที่กำหนด');
      }
    }, 800);
  }

  private clearWatchdog() {
    if (this.watchdogTimer !== null) {
      window.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  public stop() {
    this.terminated = true;
    this.clearWatchdog();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
  }
}

export function checkScriptSyntax(
  code: string,
  language: ScriptLanguage = 'js'
): { ok: boolean; error?: string } {
  try {
    const checkCode = language === 'kscript' ? transpileKoraScript(code) : code;
    new Function('Events', 'Player', 'Humanoid', 'World', 'Inventory', 'Chat', 'Log', checkCode);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
