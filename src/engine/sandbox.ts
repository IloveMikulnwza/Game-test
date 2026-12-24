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
  onPlaySound?: (idOrName: string, options?: { volume?: number; pitch?: number; loop?: boolean }) => void;
  onStopSound?: (idOrName?: string) => void;
  onEmitEffect?: (targetIdOrName: string, effectType?: string) => void;
  onLog: (entry: Omit<OutputLogEntry, 'id' | 'timestamp'>) => void;
}

/**
 * Detects whether a script uses KoraScript (Lua-like) syntax or Safe JS.
 * Fixes the hybrid-mode bug where KoraScript files were never transpiled.
 */
export function detectScriptLanguage(
  code: string,
  scriptName = '',
  projectLanguage: ScriptLanguage = 'hybrid'
): 'js' | 'kscript' {
  if (projectLanguage === 'kscript') return 'kscript';
  if (projectLanguage === 'js') return 'js';
  if (/\.(kscript|lua)$/i.test(scriptName.trim())) return 'kscript';
  if (/\.js$/i.test(scriptName.trim())) return 'js';

  // Hybrid auto-detection heuristics
  const trimmed = code || '';
  const hasKScriptMarkers =
    /(?:^|\n)\s*--/.test(trimmed) ||
    /(?:^|\n)\s*local\s+[a-zA-Z_]/.test(trimmed) ||
    /\bif\s+.+\s+then\b/.test(trimmed) ||
    /(?:^|\n)\s*end\s*\)?\s*(?:--.*)?(?:\n|$)/.test(trimmed) ||
    /(?<!\.)\bon\s*\(\s*['"]/.test(trimmed) && /\bfunction\s*\(/.test(trimmed) && !/=>/.test(trimmed);

  return hasKScriptMarkers ? 'kscript' : 'js';
}

/**
 * Splits a line into code and string-literal tokens so keyword rewriting
 * never corrupts quoted strings (e.g. "press on(x) and go -- fast").
 */
function transformOutsideStrings(line: string, fn: (segment: string) => string): string {
  const out: string[] = [];
  let i = 0;
  let buf = '';

  while (i < line.length) {
    const ch = line[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      if (buf) {
        out.push(fn(buf));
        buf = '';
      }
      const quote = ch;
      let str = quote;
      i += 1;
      while (i < line.length) {
        const c = line[i];
        str += c;
        if (c === '\\' && i + 1 < line.length) {
          i += 1;
          str += line[i];
        } else if (c === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      out.push(str);
      continue;
    }
    // Strip Lua single-line comment outside strings
    if (ch === '-' && line[i + 1] === '-') {
      break;
    }
    buf += ch;
    i += 1;
  }

  if (buf) out.push(fn(buf));
  return out.join('');
}

/**
 * Lightweight, safe transpiler converting Lua-like KoraScript syntax into strict sandbox JS.
 * Safely preserves string literals, avoids double-prefixing `Events.on`/`Events.emit`,
 * and supports `-- comments`, `local`, `~=`, `and`/`or`/`not`, `nil`, `..`,
 * `if..then..elseif..else..end`, `function..end`, `for i = a, b do..end`, `print()`, `on()`, `emit()`.
 */
export function transpileKoraScript(source: string): string {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];

  for (const rawLine of lines) {
    const rewritten = transformOutsideStrings(rawLine, (seg) =>
      seg
        .replace(/\blocal\s+/g, 'let ')
        .replace(/~=/g, '!==')
        .replace(/\band\b/g, '&&')
        .replace(/\bor\b/g, '||')
        .replace(/\bnot\s+/g, '!')
        .replace(/\bnil\b/g, 'null')
        // Convert Lua concat `..` only when NOT part of JS spread `...`
        .replace(/(?<!\.)\.\.(?!\.)/g, '+')
        // Avoid double-prefixing already qualified calls like Log.print / Events.on / Events.emit
        .replace(/(?<!\.)\bprint\s*\(/g, 'Log.info(')
        .replace(/(?<!\.)\bon\s*\(/g, 'Events.on(')
        .replace(/(?<!\.)\bemit\s*\(/g, 'Events.emit(')
    );

    let js = rewritten.trim();
    if (!js) {
      out.push('');
      continue;
    }

    if (/^end\s*\)?\s*;?$/.test(js)) {
      js = js.replace(/^end/, '}');
    } else if (/^else$/.test(js)) {
      js = '} else {';
    } else if (/^elseif\s+(.+)\s+then$/.test(js)) {
      js = js.replace(/^elseif\s+(.+)\s+then$/, '} else if ($1) {');
    } else if (/^if\s+(.+)\s+then$/.test(js)) {
      js = js.replace(/^if\s+(.+)\s+then$/, 'if ($1) {');
    } else if (/^for\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([^,]+),\s*([^,\s]+)(?:,\s*([^,\s]+))?\s+do$/.test(js)) {
      js = js.replace(
        /^for\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([^,]+),\s*([^,\s]+)(?:,\s*([^,\s]+))?\s+do$/,
        (_m, v, start, end, step) => {
          const s = step ? step.trim() : '1';
          return `for (let ${v} = ${start.trim()}; ${v} <= ${end.trim()}; ${v} += ${s}) {`;
        }
      );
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
 * into a single isolated Web Worker sandbox with shadowed browser globals,
 * named-script coordination, cooldowns, and watchdog timer.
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
    language: ScriptLanguage = 'hybrid'
  ) {
    this.stop();
    this.terminated = false;
    this.lastNodes = nodes;
    this.lastScripts = scripts;

    const compiledNodes = JSON.stringify({ nodes, edges });
    const activeScripts = scripts
      .filter((s) => s.enabled && s.code.trim().length > 0)
      .map((s) => {
        const detected = detectScriptLanguage(s.code, s.name, language);
        return {
          name: s.name,
          language: detected,
          code: detected === 'kscript' ? transpileKoraScript(s.code) : s.code,
        };
      });

    const workerSource = `
      'use strict';
      const __graph = ${compiledNodes};
      const __scripts = ${JSON.stringify(activeScripts)};
      const __listeners = Object.create(null);
      const __scriptRunners = Object.create(null);
      const __counters = Object.create(null);
      const __cooldowns = Object.create(null);
      const __timers = [];

      function __normalizeName(name) {
        return String(name || '').trim().toLowerCase();
      }

      function __emitInternal(eventName, payload, depth, targetScript) {
        if ((depth || 0) > 12) {
          self.postMessage({ type: 'log', level: 'warn', source: 'Sandbox', message: 'หยุดการส่งอีเวนต์ซ้อนกันเกิน 12 ชั้นเพื่อป้องกันลูปไม่รู้จบ: ' + eventName });
          return;
        }
        const cleanTarget = __normalizeName(targetScript);
        const fns = __listeners[eventName];
        if (fns) {
          for (let i = 0; i < fns.length; i += 1) {
            const entry = fns[i];
            if (cleanTarget && __normalizeName(entry.scriptName) !== cleanTarget) continue;
            try {
              entry.handler(payload);
            } catch (err) {
              self.postMessage({ type: 'log', level: 'error', source: entry.scriptName || 'Script', message: String(err && err.message ? err.message : err) });
            }
          }
        }
        if (!cleanTarget) {
          __runMatchingNodes(eventName, payload, (depth || 0) + 1);
        }
      }

      function __triggerScriptByName(scriptName, payload, depth) {
        const key = __normalizeName(scriptName);
        if (!key) return;
        const handlers = __scriptRunners[key];
        if (handlers && handlers.length > 0) {
          for (let i = 0; i < handlers.length; i += 1) {
            try {
              handlers[i](payload);
            } catch (err) {
              self.postMessage({ type: 'log', level: 'error', source: scriptName, message: String(err && err.message ? err.message : err) });
            }
          }
        } else {
          // Also notify any Events.on('scriptRun') scoped to that script name
          __emitInternal('scriptRun', payload, depth + 1, scriptName);
        }
        self.postMessage({ type: 'log', level: 'event', source: 'Node→Script', message: 'สั่งรันสคริปต์ "' + scriptName + '"' });
      }

      function __parsePayload(raw, fallbackPayload) {
        if (typeof raw !== 'string') return raw !== undefined ? raw : fallbackPayload;
        const trimmed = raw.trim();
        if (!trimmed) return fallbackPayload;
        if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
          try { return JSON.parse(trimmed); } catch (_e) { return trimmed; }
        }
        return trimmed;
      }

      function __checkCondition(cfg, payload) {
        const field = String(cfg.field || 'auto');
        let actualRaw = '';
        if (typeof payload === 'object' && payload !== null) {
          if (field === 'text') actualRaw = payload.text;
          else if (field === 'tag') actualRaw = payload.tag;
          else if (field === 'partName') actualRaw = payload.partName;
          else if (field === 'name') actualRaw = payload.name;
          else actualRaw = payload.text || payload.tag || payload.partName || payload.name || '';
        } else {
          actualRaw = payload;
        }
        const actual = String(actualRaw === undefined || actualRaw === null ? '' : actualRaw);
        const expected = String(cfg.expected === undefined ? '' : cfg.expected);
        const op = String(cfg.operator || 'equals');
        if (op === 'includes') return actual.toLowerCase().includes(expected.toLowerCase());
        if (op === 'not_equals') return actual !== expected;
        if (op === 'starts_with') return actual.toLowerCase().startsWith(expected.toLowerCase());
        return actual === expected;
      }

      function __runChain(nodeId, payload, depth) {
        if (depth > 24) return;
        const node = __graph.nodes.find((n) => n.id === nodeId);
        if (!node) return;
        const cfg = node.config || {};
        if (cfg.enabled === false) return;

        const cd = Math.max(0, Number(cfg.cooldownMs) || 0);
        if (cd > 0) {
          const lastAt = __cooldowns[node.id] || 0;
          const now = Date.now();
          if (now - lastAt < cd) return;
          __cooldowns[node.id] = now;
        }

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
              count: Math.max(1, Math.min(99, Number(cfg.count) || 1)),
            });
            break;
          case 'action_bounce':
            self.postMessage({ type: 'bounce', forceY: Math.min(35, Math.max(4, Number(cfg.forceY) || 15)) });
            break;
          case 'action_respawn':
            self.postMessage({ type: 'respawn' });
            break;
          case 'action_health': {
            const amt = Math.abs(Math.min(1000, Number(cfg.amount) || 20));
            const mode = String(cfg.mode || 'damage');
            self.postMessage({ type: 'healthDelta', delta: mode === 'heal' ? amt : -amt });
            break;
          }
          case 'action_set_color': {
            const target = String(cfg.target || (payload && payload.partName) || '');
            const color = typeof cfg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.color) ? cfg.color : '#3b82f6';
            if (target) {
              self.postMessage({ type: 'setColor', target: target, color: color });
            }
            break;
          }
          case 'action_play_animation': {
            const target = String(cfg.target || '');
            const clipName = String(cfg.clipName || 'Wave');
            if (target && clipName) {
              self.postMessage({ type: 'playAnimation', target: target, clipName: clipName });
            }
            break;
          }
          case 'action_emit_event': {
            const evName = String(cfg.eventName || '').trim();
            if (evName) {
              const targetScript = String(cfg.targetScript || '').trim();
              __emitInternal(evName, __parsePayload(cfg.payload, payload), depth + 1, targetScript || '');
            }
            break;
          }
          case 'action_run_script': {
            const scriptName = String(cfg.targetScript || '').trim();
            const customPayload = __parsePayload(cfg.payload, payload);
            if (scriptName) {
              __triggerScriptByName(scriptName, customPayload, depth + 1);
            }
            break;
          }
          case 'action_delay': {
            const ms = Math.max(50, Math.min(10000, Number(cfg.delayMs) || 500));
            const outs = __graph.edges.filter((e) => e.fromNodeId === node.id);
            const timerId = setTimeout(function() {
              for (let i = 0; i < outs.length; i += 1) {
                __runChain(outs[i].toNodeId, payload, depth + 1);
              }
            }, ms);
            __timers.push(timerId);
            return;
          }
          case 'logic_counter': {
            const key = String(cfg.key || node.id);
            const next = (__counters[key] || 0) + (Number(cfg.step) || 1);
            __counters[key] = next;
            self.postMessage({ type: 'log', level: 'event', source: 'Node', message: 'ตัวนับ "' + key + '" = ' + next });
            if (cfg.target !== undefined && Number(cfg.target) > 0) {
              shouldContinue = next >= Number(cfg.target);
              if (shouldContinue && cfg.resetOnReach) {
                __counters[key] = 0;
              }
            }
            break;
          }
          case 'logic_if_equals': {
            shouldContinue = __checkCondition(cfg, payload);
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
          const cfg = n.config || {};
          if (cfg.enabled === false) return false;
          if (eventName === 'gameStart' && n.kind === 'event_start') return true;
          if (eventName === 'touchTrigger' && n.kind === 'event_touch') {
            const wantTag = String(cfg.tag || '').trim().toLowerCase();
            const wantPart = String(cfg.partName || '').trim().toLowerCase();
            const gotTag = payload && payload.tag ? String(payload.tag).trim().toLowerCase() : '';
            const gotPart = payload && payload.partName ? String(payload.partName).trim().toLowerCase() : '';
            const gotId = payload && payload.objectId ? String(payload.objectId).trim().toLowerCase() : '';
            const tagOk = !wantTag || wantTag === gotTag;
            const partOk = !wantPart || wantPart === gotPart || wantPart === gotId;
            return tagOk && partOk;
          }
          if (eventName === 'chatMessage' && n.kind === 'event_chat') {
            const kw = String(cfg.keyword || '').trim().toLowerCase();
            const txt = payload && payload.text ? String(payload.text).toLowerCase() : '';
            return !kw || txt.includes(kw);
          }
          if (eventName === 'itemUsed' && n.kind === 'event_item_used') {
            const wantItem = String(cfg.itemName || '').trim().toLowerCase();
            const gotItem = payload && payload.name ? String(payload.name).trim().toLowerCase() : '';
            return !wantItem || wantItem === gotItem;
          }
          if (n.kind === 'event_custom' && String(cfg.eventName || '').trim() === eventName) {
            const wantScript = __normalizeName(cfg.sourceScript);
            if (wantScript && payload && payload.sourceScript) {
              return __normalizeName(payload.sourceScript) === wantScript;
            }
            return true;
          }
          return false;
        });

        for (let i = 0; i < starts.length; i += 1) {
          const node = starts[i];
          const cd = Math.max(0, Number((node.config && node.config.cooldownMs) || 0));
          if (cd > 0) {
            const lastAt = __cooldowns[node.id] || 0;
            const now = Date.now();
            if (now - lastAt < cd) continue;
            __cooldowns[node.id] = now;
          }
          const outs = __graph.edges.filter((e) => e.fromNodeId === node.id);
          for (let j = 0; j < outs.length; j += 1) {
            __runChain(outs[j].toNodeId, payload, depth);
          }
        }
      }

      function __makeApi(scriptName) {
        return Object.freeze({
          Script: Object.freeze({
            name: scriptName,
          }),
          Events: Object.freeze({
            on: function(name, handler) {
              if (typeof name !== 'string' || typeof handler !== 'function') return;
              const clean = name.slice(0, 64);
              if (!__listeners[clean]) __listeners[clean] = [];
              if (__listeners[clean].length < 32) {
                __listeners[clean].push({ scriptName: scriptName, handler: handler });
              }
            },
            onScript: function(handler) {
              if (typeof handler !== 'function') return;
              const key = __normalizeName(scriptName);
              if (!__scriptRunners[key]) __scriptRunners[key] = [];
              if (__scriptRunners[key].length < 16) __scriptRunners[key].push(handler);
            },
            emit: function(name, payload, targetScript) {
              if (typeof name !== 'string') return;
              const wrapped = (typeof payload === 'object' && payload !== null && !Array.isArray(payload))
                ? Object.assign({ sourceScript: scriptName }, payload)
                : payload;
              __emitInternal(name.slice(0, 64), wrapped, 0, targetScript ? String(targetScript) : '');
            },
            runScript: function(targetScriptName, payload) {
              __triggerScriptByName(String(targetScriptName || ''), payload, 0);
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
            },
            emitEffect: function(targetIdOrName, effectType) {
              self.postMessage({
                type: 'emitEffect',
                target: String(targetIdOrName || '').slice(0, 64),
                effectType: typeof effectType === 'string' ? effectType.slice(0, 32) : undefined,
              });
            }
          }),
          Sound: Object.freeze({
            play: function(idOrName, opts) {
              var safeOpts = opts && typeof opts === 'object' ? {
                volume: typeof opts.volume === 'number' ? Math.max(0, Math.min(2, opts.volume)) : undefined,
                pitch: typeof opts.pitch === 'number' ? Math.max(0.25, Math.min(3, opts.pitch)) : undefined,
                loop: Boolean(opts.loop),
              } : undefined;
              self.postMessage({
                type: 'playSound',
                idOrName: String(idOrName ?? '').slice(0, 80),
                options: safeOpts,
              });
            },
            stop: function(idOrName) {
              self.postMessage({
                type: 'stopSound',
                idOrName: idOrName !== undefined ? String(idOrName).slice(0, 80) : undefined,
              });
            }
          }),
          Audio: Object.freeze({
            play: function(idOrName, opts) {
              var safeOpts = opts && typeof opts === 'object' ? {
                volume: typeof opts.volume === 'number' ? Math.max(0, Math.min(2, opts.volume)) : undefined,
                pitch: typeof opts.pitch === 'number' ? Math.max(0.25, Math.min(3, opts.pitch)) : undefined,
                loop: Boolean(opts.loop),
              } : undefined;
              self.postMessage({
                type: 'playSound',
                idOrName: String(idOrName ?? '').slice(0, 80),
                options: safeOpts,
              });
            },
            stop: function(idOrName) {
              self.postMessage({
                type: 'stopSound',
                idOrName: idOrName !== undefined ? String(idOrName).slice(0, 80) : undefined,
              });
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
              self.postMessage({ type: 'log', level: 'info', source: scriptName || 'Script', message: String(message || '').slice(0, 240) });
            },
            warn: function(message) {
              self.postMessage({ type: 'log', level: 'warn', source: scriptName || 'Script', message: String(message || '').slice(0, 240) });
            }
          })
        });
      }

      for (let i = 0; i < __scripts.length; i += 1) {
        const s = __scripts[i];
        const api = __makeApi(s.name);
        try {
          const fn = new Function(
            'Events', 'Player', 'Humanoid', 'World', 'Sound', 'Audio', 'Inventory', 'Chat', 'Log', 'Script',
            'fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'indexedDB', 'caches', 'navigator', 'self', 'globalThis', 'postMessage',
            '"use strict";\\n' + s.code
          );
          fn(
            api.Events, api.Player, api.Humanoid, api.World, api.Sound, api.Audio, api.Inventory, api.Chat, api.Log, api.Script,
            undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined
          );
          self.postMessage({ type: 'log', level: 'info', source: s.name, message: 'โหลดสคริปต์สำเร็จ (' + s.language + ')' });
        } catch (err) {
          self.postMessage({
            type: 'log',
            level: 'error',
            source: s.name,
            message: 'ข้อผิดพลาดในสคริปต์: ' + String(err && err.message ? err.message : err),
          });
        }
      }

      self.onmessage = function(ev) {
        const msg = ev.data || {};
        if (msg.type === 'emit') {
          __emitInternal(String(msg.eventName || ''), msg.payload, 0, '');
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
        case 'playSound':
          this.callbacks.onPlaySound?.(
            String(data.idOrName || ''),
            data.options && typeof data.options === 'object'
              ? (data.options as { volume?: number; pitch?: number; loop?: boolean })
              : undefined
          );
          break;
        case 'stopSound':
          this.callbacks.onStopSound?.(typeof data.idOrName === 'string' ? data.idOrName : undefined);
          break;
        case 'emitEffect':
          this.callbacks.onEmitEffect?.(
            String(data.target || ''),
            typeof data.effectType === 'string' ? data.effectType : undefined
          );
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
  language: ScriptLanguage = 'hybrid',
  scriptName = ''
): { ok: boolean; error?: string; detectedLanguage: 'js' | 'kscript' } {
  const detectedLanguage = detectScriptLanguage(code, scriptName, language);
  try {
    const checkCode = detectedLanguage === 'kscript' ? transpileKoraScript(code) : code;
    new Function('Events', 'Player', 'Humanoid', 'World', 'Sound', 'Audio', 'Inventory', 'Chat', 'Log', 'Script', checkCode);
    return { ok: true, detectedLanguage };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      detectedLanguage,
    };
  }
}
