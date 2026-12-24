import {
  Bot,
  Box,
  Check,
  Clapperboard,
  Code2,
  Copy,
  Globe,
  Loader2,
  Send,
  Sliders,
  Sparkles,
  Trash2,
  Wand2,
  Workflow,
  Zap,
} from 'lucide-react';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type {
  AnimationClip,
  LightingSettings,
  LogicEdge,
  LogicNode,
  PhysicsSystemConfig,
  ProjectPackage,
  SceneObject,
  SceneObjectType,
  ScriptAsset,
  ScriptLanguage,
  WorkspaceMode,
} from '../engine/types.ts';

export type StudioAIActionType =
  | 'add_objects'
  | 'upsert_script'
  | 'add_nodes'
  | 'add_animation'
  | 'update_systems';

export interface StudioAIAction {
  type: StudioAIActionType;
  label: string;
  payload: unknown;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  summary?: string;
  detectedLanguage?: string;
  modelUsed?: string;
  actions?: StudioAIAction[];
  appliedIndices?: number[];
  error?: string;
}

interface StudioAIPanelProps {
  project: ProjectPackage;
  onAddObjects: (rawObjects: Partial<SceneObject>[]) => void;
  onUpsertScript: (script: {
    name: string;
    code: string;
    enabled?: boolean;
    scriptLanguage?: ScriptLanguage;
  }) => void;
  onAddNodesAndEdges: (nodes: Partial<LogicNode>[], edges: Partial<LogicEdge>[]) => void;
  onAddAnimation: (clip: Partial<AnimationClip>) => void;
  onUpdateSystems: (patch: {
    lighting?: Partial<LightingSettings>;
    physics?: Partial<PhysicsSystemConfig>;
  }) => void;
  onSwitchWorkspace: (mode: WorkspaceMode | 'animations-studio') => void;
  onToast: (msg: string) => void;
}

const LANGUAGE_OPTIONS = [
  { id: 'auto', label: 'อัตโนมัติ (Auto-Detect)' },
  { id: 'Thai (ภาษาไทย)', label: 'ภาษาไทย' },
  { id: 'English', label: 'English' },
  { id: 'Japanese (日本語)', label: '日本語' },
  { id: 'Chinese (中文)', label: '中文' },
  { id: 'Korean (한국어)', label: '한국어' },
  { id: 'Spanish (Español)', label: 'Español' },
];

const QUICK_PROMPTS = [
  {
    title: 'สร้างแมพ Obby นีออน + ไฟ + แท่นเด้ง',
    prompt:
      'ช่วยสร้างแมพ Obby สไตล์ Neon Cyber บนอากาศ 15 ชิ้น มีจุดเกิด เส้นทางกระโดด แท่นเด้ง (trigger) เหรียญสะสม และแสงพอยท์ไลท์สีฟ้า-ชมพู พร้อมตั้งท้องฟ้าเป็น cyber',
  },
  {
    title: 'เขียนโค้ดระบบเก็บเหรียญ & แท่นเด้ง',
    prompt:
      'เขียนสคริปต์ระบบเกมให้หน่อย: เมื่อเริ่มเกมประกาศต้อนรับ, เมื่อเหยียบ trigger tag "bounce" ให้เด้งสูง 24 และเปลี่ยนสีแท่น, เมื่อผู้เล่นพิมพ์ "!gift" ในแชตให้แจก 10 เหรียญ',
  },
  {
    title: 'สร้างอนิเมชั่น Eclipse (ท่าโบกมือ/โจมตี)',
    prompt:
      'สร้างคลิปอนิเมชั่น Eclipse ชื่อ "HeroWave" สำหรับตัวละคร R6 ความยาว 1.2 วินาที แบบวนซ้ำ ที่ยกแขนขวาโบกทักทายและเอียงหัวอย่างลื่นไหล',
  },
  {
    title: 'Build Japanese Shrine + Sunset Sky (EN)',
    prompt:
      'Build a scenic Japanese Torii Shrine courtyard with stone path, red Torii gate pillars, glowing lanterns, trees, and golden sunset lighting.',
  },
  {
    title: 'สร้างระบบ Logic Nodes ประตูวาป/นับคะแนน',
    prompt:
      'สร้าง Visual Logic Nodes สำหรับนับจำนวนครั้งที่ผู้เล่นแตะ trigger tag "checkpoint" ครบ 3 ครั้งแล้วประกาศยินดีและแจกไอเทมรางวัล',
  },
];

const VALID_SCENE_TYPES = new Set<SceneObjectType>([
  'block',
  'sphere',
  'cylinder',
  'wedge',
  'spawn',
  'trigger',
  'collectible',
  'prop_tree',
  'light',
  'model',
]);

function extractActionIcon(type: StudioAIActionType) {
  switch (type) {
    case 'add_objects':
      return Box;
    case 'upsert_script':
      return Code2;
    case 'add_nodes':
      return Workflow;
    case 'add_animation':
      return Clapperboard;
    case 'update_systems':
      return Sliders;
  }
}

function renderFormattedReply(
  text: string,
  onCopyCode: (code: string) => void,
  onInsertScriptFromBlock: (code: string, langHint: string) => void
) {
  const parts = text.split(/(```[\s\S]*?```)/g);
  return (
    <div className="space-y-2.5 text-xs leading-relaxed text-slate-200">
      {parts.map((part, idx) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const inner = part.slice(3, -3);
          const firstNl = inner.indexOf('\n');
          const lang = firstNl >= 0 ? inner.slice(0, firstNl).trim() : '';
          const code = (firstNl >= 0 ? inner.slice(firstNl + 1) : inner).trim();
          return (
            <div
              key={idx}
              className="rounded-lg border border-[#2d3546] bg-[#0b0e14] overflow-hidden"
            >
              <div className="flex items-center justify-between px-3 py-1.5 bg-[#151a24] border-b border-[#252c3b] text-[10px] text-slate-400">
                <span className="font-mono uppercase">{lang || 'code'}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onCopyCode(code)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#202736] hover:bg-[#2a3346] text-slate-200 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>คัดลอก</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onInsertScriptFromBlock(code, lang)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600/80 hover:bg-blue-500 text-white cursor-pointer"
                  >
                    <Code2 className="w-3 h-3" />
                    <span>ใส่เป็นสคริปต์</span>
                  </button>
                </div>
              </div>
              <pre className="p-3 overflow-x-auto text-[11px] font-mono text-cyan-100 leading-relaxed whitespace-pre">
                {code}
              </pre>
            </div>
          );
        }
        return (
          <div key={idx} className="whitespace-pre-wrap break-words">
            {part}
          </div>
        );
      })}
    </div>
  );
}

export function StudioAIPanel({
  project,
  onAddObjects,
  onUpsertScript,
  onAddNodesAndEdges,
  onAddAnimation,
  onUpdateSystems,
  onSwitchWorkspace,
  onToast,
}: StudioAIPanelProps) {
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      detectedLanguage: 'Thai',
      text:
        'สวัสดีครับ! ผมคือ KoraBox Studio AI ผู้ช่วยเขียนโค้ดและสร้างโลกเกมของคุณ\n' +
        'พิมพ์คุยกับผมได้หลายภาษา (ไทย / English / 日本語 / 中文 / 한국어 ฯลฯ) และสั่งให้ผมช่วยทำสิ่งเหล่านี้ได้ทันที:\n' +
        '• เขียนและแก้บั๊กสคริปต์ KoraScript / JavaScript พร้อมกดใส่เข้าโปรเจกต์ได้เลย\n' +
        '• สร้างแมพ ด่าน Obby อาคาร แสงไฟ และฉาก 3D ลงใน Scene\n' +
        '• สร้างคลิปอนิเมชั่น Eclipse (R6 Keyframes)\n' +
        '• สร้าง Visual Logic Nodes และตั้งค่าท้องฟ้า/แสง/ฟิสิกส์อัตโนมัติ',
    },
  ]);
  const [input, setInput] = useState('');
  const [languagePref, setLanguagePref] = useState('auto');
  const [modelMode, setModelMode] = useState<'deep' | 'fast'>('deep');
  const [sending, setSending] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, sending]);

  const applySingleAction = (turnId: string, actionIdx: number, action: StudioAIAction) => {
    try {
      if (action.type === 'add_objects') {
        const list = Array.isArray(action.payload) ? action.payload : [];
        const normalized: Partial<SceneObject>[] = [];
        for (const raw of list) {
          if (!raw || typeof raw !== 'object') continue;
          const r = raw as Record<string, unknown>;
          const rawType = String(r.type || 'block') as SceneObjectType;
          const objType = VALID_SCENE_TYPES.has(rawType) ? rawType : 'block';
          const vec3 = (v: unknown, fb: [number, number, number]): [number, number, number] =>
            Array.isArray(v) && v.length === 3
              ? [Number(v[0]) || 0, Number(v[1]) || 0, Number(v[2]) || 0]
              : fb;
          normalized.push({
            name: String(r.name || objType).slice(0, 48),
            type: objType,
            position: vec3(r.position, [0, 1, 0]),
            rotation: vec3(r.rotation, [0, 0, 0]),
            scale: vec3(r.scale, [2, 2, 2]),
            anchored: r.anchored !== undefined ? Boolean(r.anchored) : true,
            collidable: r.collidable !== undefined ? Boolean(r.collidable) : objType !== 'light',
            visible: true,
            locked: false,
            textureId: typeof r.textureId === 'string' ? r.textureId : undefined,
            triggerTag: typeof r.triggerTag === 'string' ? r.triggerTag : undefined,
            itemName: typeof r.itemName === 'string' ? r.itemName : undefined,
            lightKind:
              r.lightKind === 'spot' || r.lightKind === 'directional' || r.lightKind === 'point'
                ? r.lightKind
                : undefined,
            lightIntensity:
              typeof r.lightIntensity === 'number' ? r.lightIntensity : undefined,
            lightRange: typeof r.lightRange === 'number' ? r.lightRange : undefined,
            material: {
              color:
                typeof r.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.color)
                  ? r.color
                  : '#38bdf8',
              roughness: typeof r.roughness === 'number' ? r.roughness : 0.45,
              metalness: typeof r.metalness === 'number' ? r.metalness : 0.1,
              opacity: 1,
              emissive:
                typeof r.emissive === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.emissive)
                  ? r.emissive
                  : undefined,
              emissiveIntensity:
                typeof r.emissiveIntensity === 'number' ? r.emissiveIntensity : undefined,
            },
          });
        }
        if (normalized.length === 0) {
          onToast('ไม่พบชิ้นส่วน 3D ที่ถูกต้องในคำสั่งนี้');
          return;
        }
        onAddObjects(normalized);
      } else if (action.type === 'upsert_script') {
        const s = (action.payload && typeof action.payload === 'object'
          ? action.payload
          : {}) as Record<string, unknown>;
        const code = String(s.code || '').trim();
        if (!code) {
          onToast('ไม่มีโค้ดในสคริปต์นี้');
          return;
        }
        onUpsertScript({
          name: String(s.name || 'AI_Script.js').slice(0, 48),
          code,
          enabled: s.enabled !== false,
          scriptLanguage:
            s.scriptLanguage === 'kscript' || s.scriptLanguage === 'js'
              ? s.scriptLanguage
              : undefined,
        });
      } else if (action.type === 'add_nodes') {
        const g = (action.payload && typeof action.payload === 'object'
          ? action.payload
          : {}) as Record<string, unknown>;
        const nodes = Array.isArray(g.nodes) ? (g.nodes as Partial<LogicNode>[]) : [];
        const edges = Array.isArray(g.edges) ? (g.edges as Partial<LogicEdge>[]) : [];
        if (nodes.length === 0) {
          onToast('ไม่พบ Logic Nodes ในคำสั่งนี้');
          return;
        }
        onAddNodesAndEdges(nodes, edges);
      } else if (action.type === 'add_animation') {
        const clip = (action.payload && typeof action.payload === 'object'
          ? action.payload
          : {}) as Partial<AnimationClip>;
        if (!Array.isArray(clip.keyframes) || clip.keyframes.length === 0) {
          onToast('ไม่พบ Keyframes ในคลิปอนิเมชั่นนี้');
          return;
        }
        onAddAnimation(clip);
      } else if (action.type === 'update_systems') {
        const sys = (action.payload && typeof action.payload === 'object'
          ? action.payload
          : {}) as {
          lighting?: Partial<LightingSettings>;
          physics?: Partial<PhysicsSystemConfig>;
        };
        onUpdateSystems(sys);
      }

      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? {
                ...t,
                appliedIndices: Array.from(new Set([...(t.appliedIndices || []), actionIdx])),
              }
            : t
        )
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ไม่สามารถนำคำสั่งนี้ไปใช้ได้');
    }
  };

  const applyAllActionsInTurn = (turn: ChatTurn) => {
    if (!turn.actions?.length) return;
    turn.actions.forEach((act, idx) => {
      if (!turn.appliedIndices?.includes(idx)) {
        applySingleAction(turn.id, idx, act);
      }
    });
  };

  const sendMessage = async (overrideText?: string) => {
    const prompt = (overrideText ?? input).trim();
    if (!prompt || sending) return;

    const userTurn: ChatTurn = {
      id: `u_${Date.now().toString(36)}`,
      role: 'user',
      text: prompt,
    };
    const nextHistory = [...turns, userTurn]
      .filter((t) => !t.error && t.id !== 'welcome')
      .slice(-10)
      .map((t) => ({ role: t.role, text: t.text }));

    setTurns((prev) => [...prev, userTurn]);
    if (!overrideText) setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/ai/studio-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: prompt,
          history: nextHistory.slice(0, -1),
          languagePref,
          modelMode,
          projectContext: {
            name: project.name,
            scriptLanguage: project.scriptLanguage || 'hybrid',
            objectCount: project.objects.length,
            objectNames: project.objects.slice(0, 20).map((o) => `${o.name} (${o.type})`),
            scriptNames: project.scripts.map((s: ScriptAsset) => s.name),
            animationNames: (project.animations || []).map((a) => a.name),
            skyPreset: project.lighting.skyPreset || 'day',
            gravity: project.systems.physics.gravity,
          },
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        summary?: string;
        detectedLanguage?: string;
        modelUsed?: string;
        actions?: StudioAIAction[];
        error?: string;
      };

      if (!res.ok || data.error) {
        setTurns((prev) => [
          ...prev,
          {
            id: `e_${Date.now().toString(36)}`,
            role: 'assistant',
            text: data.error || 'เกิดข้อผิดพลาดในการเชื่อมต่อ AI',
            error: data.error || 'REQUEST_FAILED',
          },
        ]);
        return;
      }

      setTurns((prev) => [
        ...prev,
        {
          id: `a_${Date.now().toString(36)}`,
          role: 'assistant',
          text: data.reply || '',
          summary: data.summary,
          detectedLanguage: data.detectedLanguage,
          modelUsed: data.modelUsed,
          actions: Array.isArray(data.actions) ? data.actions : [],
          appliedIndices: [],
        },
      ]);
    } catch {
      setTurns((prev) => [
        ...prev,
        {
          id: `e_${Date.now().toString(36)}`,
          role: 'assistant',
          text: 'ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ AI ได้ในขณะนี้',
          error: 'NETWORK_ERROR',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  return (
    <div className="flex-1 min-h-0 min-w-0 overflow-hidden flex flex-col lg:flex-row bg-[#10131a]">
      {/* Left Sidebar: Capabilities, Context, Quick Prompts */}
      <aside className="w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-[#282e3a] bg-[#141821] p-3 flex flex-col gap-2.5 overflow-y-auto max-h-[26dvh] lg:max-h-none">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center text-white">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-100">KoraBox Studio AI</div>
              <div className="text-[10px] text-cyan-300">Coding • World • Eclipse Anim</div>
            </div>
          </div>
          {turns.length > 1 && (
            <button
              type="button"
              onClick={() => setTurns((prev) => prev.slice(0, 1))}
              className="p-1.5 rounded bg-[#1b212e] hover:bg-[#262e40] text-slate-400 hover:text-rose-300 cursor-pointer"
              title="ล้างประวัติแชต"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Language & Mode selectors */}
        <div className="space-y-2 bg-[#0f131b] border border-[#242a38] rounded-lg p-2.5 text-[11px]">
          <label className="space-y-1 block">
            <span className="flex items-center gap-1 text-slate-400 text-[10px]">
              <Globe className="w-3 h-3 text-cyan-400" />
              <span>ภาษาที่ต้องการคุยกับ AI</span>
            </span>
            <select
              value={languagePref}
              onChange={(e) => setLanguagePref(e.target.value)}
              className="w-full bg-[#171c28] border border-[#2c3446] rounded px-2 py-1 text-xs text-slate-100 outline-none"
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1">
            <span className="text-slate-400 text-[10px] block">โหมดสมอง AI</span>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setModelMode('deep')}
                className={`flex items-center justify-center gap-1 py-1 px-2 rounded text-[10px] font-medium cursor-pointer ${
                  modelMode === 'deep'
                    ? 'bg-violet-600 text-white'
                    : 'bg-[#171c28] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>โค้ด/ระบบลึก</span>
              </button>
              <button
                type="button"
                onClick={() => setModelMode('fast')}
                className={`flex items-center justify-center gap-1 py-1 px-2 rounded text-[10px] font-medium cursor-pointer ${
                  modelMode === 'fast'
                    ? 'bg-cyan-600 text-white'
                    : 'bg-[#171c28] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Zap className="w-3 h-3" />
                <span>ตอบรวดเร็ว</span>
              </button>
            </div>
          </div>
        </div>

        {/* Open Project Context Snapshot */}
        <div className="bg-[#0f131b] border border-[#242a38] rounded-lg p-2.5 space-y-1 text-[10px] text-slate-400">
          <div className="font-semibold text-slate-200">บริบทโปรเจกต์ที่เปิดอยู่</div>
          <div className="truncate text-cyan-300">{project.name}</div>
          <div className="grid grid-cols-2 gap-1 pt-1 font-mono-num">
            <span>วัตถุ 3D: {project.objects.length}</span>
            <span>สคริปต์: {project.scripts.length}</span>
            <span>โหนด: {project.nodes.length}</span>
            <span>อนิเมชั่น: {(project.animations || []).length}</span>
          </div>
        </div>

        {/* Quick Multi-Task Prompts */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
            คำสั่งตัวอย่าง (กดสั่งทันที)
          </div>
          <div className="space-y-1.5">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q.title}
                type="button"
                disabled={sending}
                onClick={() => void sendMessage(q.prompt)}
                className="w-full text-left px-2.5 py-2 rounded-md bg-[#181d29] hover:bg-[#22293b] border border-[#283044] hover:border-violet-400/50 text-[11px] text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
              >
                <div className="font-medium text-violet-200 flex items-center gap-1">
                  <Wand2 className="w-3 h-3 shrink-0" />
                  <span className="truncate">{q.title}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Main Conversation & Action Area */}
      <section className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Scrollable Chat History */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
          {turns.map((turn) => (
            <div
              key={turn.id}
              className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-3xl rounded-xl px-4 py-3 border ${
                  turn.role === 'user'
                    ? 'bg-blue-600/20 border-blue-500/40 text-slate-100'
                    : turn.error
                    ? 'bg-rose-950/40 border-rose-500/50 text-rose-200'
                    : 'bg-[#161a24] border-[#283042] text-slate-100'
                }`}
              >
                <div className="flex items-center justify-between gap-3 mb-1.5 text-[10px] text-slate-400">
                  <span className="font-semibold text-slate-200">
                    {turn.role === 'user' ? 'คุณ' : 'KoraBox Studio AI'}
                  </span>
                  <div className="flex items-center gap-2">
                    {turn.detectedLanguage && (
                      <span className="px-1.5 py-0.5 rounded bg-[#0f131c] border border-[#2a3142] text-cyan-300">
                        {turn.detectedLanguage}
                      </span>
                    )}
                    {turn.modelUsed && (
                      <span className="font-mono text-slate-500">{turn.modelUsed}</span>
                    )}
                  </div>
                </div>

                {renderFormattedReply(
                  turn.text,
                  (code) => {
                    void navigator.clipboard?.writeText(code);
                    onToast('คัดลอกโค้ดแล้ว');
                  },
                  (code, langHint) => {
                    const isKs = langHint.toLowerCase().includes('lua') || langHint.toLowerCase().includes('kscript');
                    onUpsertScript({
                      name: `AI_${Date.now().toString(36).slice(-4)}.${isKs ? 'kscript' : 'js'}`,
                      code,
                      enabled: true,
                      scriptLanguage: isKs ? 'kscript' : 'js',
                    });
                  }
                )}

                {/* Structured Applyable Studio Actions */}
                {turn.actions && turn.actions.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-[#252d3e] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>คำสั่งสร้าง/แก้ไขโปรเจกต์อัตโนมัติ ({turn.actions.length})</span>
                      </span>
                      {turn.actions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => applyAllActionsInTurn(turn)}
                          className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          นำไปใช้ทั้งหมดทันที
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {turn.actions.map((act, idx) => {
                        const Icon = extractActionIcon(act.type);
                        const isApplied = Boolean(turn.appliedIndices?.includes(idx));
                        const destMode: WorkspaceMode | 'animations-studio' =
                          act.type === 'add_objects'
                            ? 'scene'
                            : act.type === 'upsert_script'
                            ? 'code'
                            : act.type === 'add_nodes'
                            ? 'nodes'
                            : act.type === 'add_animation'
                            ? 'animations-studio'
                            : 'systems';

                        return (
                          <div
                            key={idx}
                            className="flex flex-col justify-between gap-2 rounded-lg border border-[#2c3549] bg-[#10141d] p-2.5"
                          >
                            <div className="flex items-start gap-2">
                              <Icon className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <div className="text-[11px] font-semibold text-slate-100">
                                  {act.label}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  {act.type}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => applySingleAction(turn.id, idx, act)}
                                className={`flex-1 flex items-center justify-center gap-1 py-1 px-2 rounded text-[11px] font-semibold cursor-pointer ${
                                  isApplied
                                    ? 'bg-emerald-600/25 border border-emerald-500/50 text-emerald-200'
                                    : 'bg-blue-600 hover:bg-blue-500 text-white'
                                }`}
                              >
                                <Check className="w-3 h-3" />
                                <span>{isApplied ? 'นำไปใช้แล้ว (ใช้ซ้ำ)' : 'นำไปใช้ในโปรเจกต์'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onSwitchWorkspace(destMode)}
                                className="px-2 py-1 rounded bg-[#1b2232] hover:bg-[#263047] text-[10px] text-slate-200 cursor-pointer"
                              >
                                เปิดดู
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-violet-300 bg-[#161a24] border border-violet-500/30 rounded-xl px-4 py-3 w-fit">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>AI กำลังคิด วิเคราะห์โค้ด และออกแบบโครงสร้างโปรเจกต์ให้คุณ...</span>
            </div>
          )}
        </div>

        {/* Input Composer */}
        <div className="shrink-0 border-t border-[#282e3a] bg-[#14171f] p-3">
          <div className="max-w-4xl mx-auto flex items-end gap-2">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="พิมพ์คำสั่งให้ AI ได้ทุกภาษา เช่น สร้างแมพปราสาท, เขียนโค้ดระบบร้านค้า/กระโดดสูง, สร้างอนิเมชั่นฟันดาบ, หรือวางโค้ดให้ช่วยแก้บั๊ก..."
              className="flex-1 resize-none rounded-lg bg-[#0d1016] border border-[#2c3446] focus:border-violet-500 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 outline-none"
            />
            <button
              type="button"
              disabled={sending || !input.trim()}
              onClick={() => void sendMessage()}
              className="h-11 px-4 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 disabled:opacity-45 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>ส่งคำสั่ง</span>
            </button>
          </div>
          <div className="max-w-4xl mx-auto mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
            <span>กด Enter เพื่อส่ง • Shift+Enter เพื่อขึ้นบรรทัดใหม่</span>
            <span>รองรับ KoraScript / JS, Scene 3D, Eclipse Animation, Logic Nodes และระบบโลก</span>
          </div>
        </div>
      </section>
    </div>
  );
}
