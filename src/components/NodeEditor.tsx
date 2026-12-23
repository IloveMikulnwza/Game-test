import {
  Check,
  Code2,
  Copy,
  FileCode2,
  Link2,
  Plus,
  Trash2,
  Unlink,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createId } from '../engine/coreKernel.ts';
import type {
  AnimationClip,
  LogicEdge,
  LogicNode,
  LogicNodeKind,
  SceneObject,
  ScriptAsset,
} from '../engine/types.ts';

interface NodeEditorProps {
  nodes: LogicNode[];
  edges: LogicEdge[];
  objects?: SceneObject[];
  scripts?: ScriptAsset[];
  animations?: AnimationClip[];
  onChange: (nodes: LogicNode[], edges: LogicEdge[]) => void;
}

interface NodeTemplate {
  kind: LogicNodeKind;
  title: string;
  category: 'event' | 'action' | 'logic';
  defaultConfig: Record<string, string | number | boolean>;
}

const NODE_TEMPLATES: NodeTemplate[] = [
  { kind: 'event_start', title: 'เมื่อเริ่มเกม', category: 'event', defaultConfig: { enabled: true, cooldownMs: 0 } },
  { kind: 'event_touch', title: 'เมื่อแตะ Trigger / พาร์ท', category: 'event', defaultConfig: { enabled: true, tag: '', partName: '', cooldownMs: 400 } },
  { kind: 'event_chat', title: 'เมื่อมีแชตคำสำคัญ', category: 'event', defaultConfig: { enabled: true, keyword: 'hi', cooldownMs: 0 } },
  { kind: 'event_item_used', title: 'เมื่อใช้ไอเทม', category: 'event', defaultConfig: { enabled: true, itemName: '', cooldownMs: 0 } },
  { kind: 'event_custom', title: 'รับอีเวนต์จากโค้ด', category: 'event', defaultConfig: { enabled: true, eventName: 'myEvent', sourceScript: '' } },
  { kind: 'action_toast', title: 'แสดงข้อความแจ้งเตือน', category: 'action', defaultConfig: { enabled: true, message: 'สวัสดีจากโหนด!' } },
  { kind: 'action_chat', title: 'ประกาศในแชต', category: 'action', defaultConfig: { enabled: true, message: 'มีอีเวนต์เกิดขึ้น!' } },
  { kind: 'action_add_item', title: 'เพิ่มไอเทมเข้าช่องเก็บของ', category: 'action', defaultConfig: { enabled: true, itemName: 'กุญแจ', itemColor: '#10b981', count: 1 } },
  { kind: 'action_bounce', title: 'ดีดตัวผู้เล่นขึ้น', category: 'action', defaultConfig: { enabled: true, forceY: 16 } },
  { kind: 'action_health', title: 'เพิ่ม / ลดเลือดผู้เล่น', category: 'action', defaultConfig: { enabled: true, mode: 'damage', amount: 25 } },
  { kind: 'action_respawn', title: 'ส่งกลับจุดเกิด', category: 'action', defaultConfig: { enabled: true } },
  { kind: 'action_set_color', title: 'เปลี่ยนสีพาร์ท / วัตถุ', category: 'action', defaultConfig: { enabled: true, target: '', color: '#8b5cf6' } },
  { kind: 'action_play_animation', title: 'เล่นอนิเมชั่น NPC', category: 'action', defaultConfig: { enabled: true, target: '', clipName: 'Wave' } },
  { kind: 'action_emit_event', title: 'ส่งอีเวนต์ไปยังโค้ด', category: 'action', defaultConfig: { enabled: true, eventName: 'customEvent', targetScript: '', payload: '' } },
  { kind: 'action_run_script', title: 'สั่งรันสคริปต์ตามชื่อ', category: 'action', defaultConfig: { enabled: true, targetScript: '', payload: '' } },
  { kind: 'action_delay', title: 'หน่วงเวลาก่อนทำงานต่อ', category: 'action', defaultConfig: { enabled: true, delayMs: 600 } },
  { kind: 'logic_counter', title: 'ตัวนับจำนวนครั้ง', category: 'logic', defaultConfig: { enabled: true, key: 'score', step: 1, target: 3, resetOnReach: false } },
  { kind: 'logic_if_equals', title: 'เงื่อนไขตรวจสอบค่า', category: 'logic', defaultConfig: { enabled: true, field: 'auto', operator: 'equals', expected: 'goal' } },
];

const NODE_WIDTH = 236;

function categoryColor(kind: LogicNodeKind): string {
  if (kind.startsWith('event_')) return 'text-amber-300 border-amber-500/40';
  if (kind.startsWith('logic_')) return 'text-purple-300 border-purple-500/40';
  return 'text-blue-300 border-blue-500/40';
}

function hasInputPort(kind: LogicNodeKind): boolean {
  return !kind.startsWith('event_');
}

function summarizeNode(node: LogicNode): string {
  const c = node.config || {};
  switch (node.kind) {
    case 'event_touch':
      return [c.tag ? `#${c.tag}` : '', c.partName ? `พาร์ท: ${c.partName}` : ''].filter(Boolean).join(' · ') || 'แตะ Trigger ใดก็ได้';
    case 'event_chat':
      return c.keyword ? `คำว่า "${c.keyword}"` : 'ข้อความแชตทุกข้อความ';
    case 'event_item_used':
      return c.itemName ? `ไอเทม: ${c.itemName}` : 'ไอเทมใดก็ได้';
    case 'event_custom':
      return `${c.eventName || 'event'}${c.sourceScript ? ` ← ${c.sourceScript}` : ''}`;
    case 'action_set_color':
      return `${c.target || '(พาร์ทที่แตะ)'} → ${c.color || '#3b82f6'}`;
    case 'action_play_animation':
      return `${c.target || '(เลือก NPC)'} · ${c.clipName || 'Wave'}`;
    case 'action_health':
      return `${c.mode === 'heal' ? 'ฮีล +' : 'ดาเมจ -'}${c.amount ?? 25} HP`;
    case 'action_bounce':
      return `แรงดีด Y: ${c.forceY ?? 16}`;
    case 'action_run_script':
      return c.targetScript ? `สคริปต์: ${c.targetScript}` : '(ยังไม่เลือกสคริปต์)';
    case 'action_emit_event':
      return `${c.eventName || 'event'}${c.targetScript ? ` → ${c.targetScript}` : ' → ทุกสคริปต์'}`;
    case 'action_delay':
      return `รอ ${c.delayMs ?? 600} ms`;
    case 'logic_counter':
      return `${c.key || 'score'} +${c.step ?? 1} (เป้า ${c.target ?? 0})`;
    case 'logic_if_equals':
      return `${c.field || 'auto'} ${c.operator || '='} "${c.expected ?? ''}"`;
    case 'action_toast':
    case 'action_chat':
      return String(c.message || '');
    case 'action_add_item':
      return `${c.itemName || 'ไอเทม'} x${c.count ?? 1}`;
    default:
      return 'ทำงานอัตโนมัติ';
  }
}

interface DragState {
  id: string;
  startClientX: number;
  startClientY: number;
  startNodeX: number;
  startNodeY: number;
  startScrollLeft: number;
  startScrollTop: number;
}

export function NodeEditor({
  nodes,
  edges,
  objects = [],
  scripts = [],
  animations = [],
  onChange,
}: NodeEditorProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(nodes[0]?.id ?? null);
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  const [dragging, setDragging] = useState<DragState | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const onChangeRef = useRef(onChange);
  nodesRef.current = nodes;
  edgesRef.current = edges;
  onChangeRef.current = onChange;

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;

  // Live project options for easy linking with parts, triggers, NPCs, animations, items, and scripts
  const partOptions = useMemo(() => objects.map((o) => o.name).filter(Boolean), [objects]);
  const npcOptions = useMemo(
    () => objects.filter((o) => o.humanoid?.enabled).map((o) => o.humanoid?.displayName || o.name).filter(Boolean),
    [objects]
  );
  const triggerTagOptions = useMemo(
    () => Array.from(new Set(objects.map((o) => o.triggerTag?.trim() || '').filter(Boolean))),
    [objects]
  );
  const itemOptions = useMemo(
    () => Array.from(new Set(objects.map((o) => o.itemName?.trim() || '').filter(Boolean))),
    [objects]
  );
  const animOptions = useMemo(
    () => Array.from(new Set(['Wave', 'Idle', 'Jump', 'Walk', ...animations.map((a) => a.name).filter(Boolean)])),
    [animations]
  );
  const scriptOptions = useMemo(() => scripts.map((s) => s.name).filter(Boolean), [scripts]);

  const canvasBounds = useMemo(() => {
    let maxX = 1100;
    let maxY = 700;
    for (const n of nodes) {
      if (n.x + NODE_WIDTH + 160 > maxX) maxX = n.x + NODE_WIDTH + 160;
      if (n.y + 240 > maxY) maxY = n.y + 240;
    }
    return { width: maxX, height: maxY };
  }, [nodes]);

  useEffect(() => {
    if (!dragging) return;

    const handleMove = (e: PointerEvent) => {
      const canvas = canvasRef.current;
      const scrollDx = canvas ? canvas.scrollLeft - dragging.startScrollLeft : 0;
      const scrollDy = canvas ? canvas.scrollTop - dragging.startScrollTop : 0;
      const nextX = Math.max(12, Math.round(dragging.startNodeX + (e.clientX - dragging.startClientX) + scrollDx));
      const nextY = Math.max(12, Math.round(dragging.startNodeY + (e.clientY - dragging.startClientY) + scrollDy));
      onChangeRef.current(
        nodesRef.current.map((n) => (n.id === dragging.id ? { ...n, x: nextX, y: nextY } : n)),
        edgesRef.current
      );
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };

    const handleEnd = () => {
      setDragging(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
      window.removeEventListener('touchmove', handleTouchMove);
    };
  }, [dragging]);

  const startNodeDrag = (e: React.PointerEvent<HTMLElement>, node: LogicNode) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    const canvas = canvasRef.current;
    setSelectedNodeId(node.id);
    setDragging({
      id: node.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startNodeX: node.x,
      startNodeY: node.y,
      startScrollLeft: canvas?.scrollLeft ?? 0,
      startScrollTop: canvas?.scrollTop ?? 0,
    });
  };

  const addNode = (tpl: NodeTemplate) => {
    const canvas = canvasRef.current;
    const baseX = (canvas?.scrollLeft ?? 0) + 80;
    const baseY = (canvas?.scrollTop ?? 0) + 60;
    const config = { ...tpl.defaultConfig };
    if (tpl.kind === 'action_run_script' && scriptOptions[0]) config.targetScript = scriptOptions[0];
    if (tpl.kind === 'action_play_animation' && npcOptions[0]) config.target = npcOptions[0];
    if (tpl.kind === 'action_set_color' && partOptions[0]) config.target = partOptions[0];
    if (tpl.kind === 'event_touch' && triggerTagOptions[0]) config.tag = triggerTagOptions[0];

    const newNode: LogicNode = {
      id: createId('node'),
      kind: tpl.kind,
      title: tpl.title,
      x: Math.round(baseX + ((nodes.length * 36) % 240)),
      y: Math.round(baseY + ((nodes.length * 42) % 200)),
      config,
    };
    onChange([...nodes, newNode], edges);
    setSelectedNodeId(newNode.id);
  };

  const duplicateNode = (node: LogicNode) => {
    const copy: LogicNode = {
      ...node,
      id: createId('node'),
      title: `${node.title} (สำเนา)`,
      x: node.x + 32,
      y: node.y + 32,
      config: { ...node.config },
    };
    onChange([...nodes, copy], edges);
    setSelectedNodeId(copy.id);
  };

  const deleteNode = (id: string) => {
    onChange(
      nodes.filter((n) => n.id !== id),
      edges.filter((e) => e.fromNodeId !== id && e.toNodeId !== id)
    );
    if (selectedNodeId === id) setSelectedNodeId(null);
  };

  const removeEdge = (id: string) => {
    onChange(
      nodes,
      edges.filter((e) => e.id !== id)
    );
  };

  const updateNodeConfig = (id: string, key: string, value: string | number | boolean) => {
    onChange(
      nodes.map((n) => (n.id === id ? { ...n, config: { ...n.config, [key]: value } } : n)),
      edges
    );
  };

  const completeConnection = (targetId: string) => {
    if (!connectingFrom || connectingFrom === targetId) {
      setConnectingFrom(null);
      return;
    }
    const exists = edges.some((e) => e.fromNodeId === connectingFrom && e.toNodeId === targetId);
    if (!exists) {
      const nextEdge: LogicEdge = {
        id: createId('edge'),
        fromNodeId: connectingFrom,
        toNodeId: targetId,
        fromPort: 'out',
        toPort: 'in',
      };
      onChange(nodes, [...edges, nextEdge]);
    }
    setConnectingFrom(null);
  };

  const buildCodeBridgeSnippet = (node: LogicNode): string | null => {
    const c = node.config || {};
    if (node.kind === 'action_run_script') {
      return `// วางโค้ดนี้ในสคริปต์ "${c.targetScript || 'Script_1.js'}"\nEvents.onScript((data) => {\n  Log.info('ถูกเรียกจากโหนด: ' + JSON.stringify(data));\n});`;
    }
    if (node.kind === 'action_emit_event') {
      const ev = String(c.eventName || 'customEvent');
      return `// รับอีเวนต์จากโหนด "${node.title}"${c.targetScript ? ` (เฉพาะ ${c.targetScript})` : ''}\nEvents.on('${ev}', (data) => {\n  Player.notify('รับอีเวนต์ ${ev} แล้ว');\n});`;
    }
    if (node.kind === 'event_custom') {
      const ev = String(c.eventName || 'myEvent');
      return `// ส่งอีเวนต์จากโค้ดไปยังโหนด "${node.title}"\nEvents.emit('${ev}', { value: 1 });`;
    }
    return null;
  };

  const renderSelectWithCustom = (
    label: string,
    key: string,
    value: string,
    options: string[],
    emptyLabel: string,
    placeholder: string
  ) => {
    if (!selectedNode) return null;
    return (
      <div className="space-y-1">
        <span className="text-[11px] text-slate-300">{label}</span>
        {options.length > 0 && (
          <select
            value={options.includes(value) ? value : ''}
            onChange={(e) => updateNodeConfig(selectedNode.id, key, e.target.value)}
            className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-[11px] text-slate-200 outline-none focus:border-sky-500"
          >
            <option value="">{emptyLabel}</option>
            {options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        )}
        <input
          type="text"
          value={value}
          onChange={(e) => updateNodeConfig(selectedNode.id, key, e.target.value)}
          placeholder={placeholder}
          className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1 text-xs font-mono-num text-slate-100 outline-none focus:border-sky-500"
        />
      </div>
    );
  };

  const bridgeSnippet = selectedNode ? buildCodeBridgeSnippet(selectedNode) : null;

  return (
    <div className="flex flex-col md:flex-row flex-1 min-h-0 min-w-0 overflow-hidden bg-[#111317]">
      {/* Node Palette */}
      <aside className="w-full md:w-48 lg:w-60 max-h-[24dvh] md:max-h-none shrink-0 bg-[#181b22] border-b md:border-b-0 md:border-r border-[#282e3a] flex flex-col">
        <div className="px-3.5 py-2.5 border-b border-[#282e3a]">
          <h2 className="text-xs font-semibold text-slate-100">คลังโหนดภาพ</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">เชื่อมสคริปต์และพาร์ทในฉากได้โดยตรง</p>
        </div>
        <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
          {(['event', 'action', 'logic'] as const).map((cat) => (
            <div key={cat} className="space-y-1">
              <div className="text-[11px] font-medium text-slate-400 px-1">
                {cat === 'event' ? 'อีเวนต์ (Events)' : cat === 'action' ? 'คำสั่ง (Actions)' : 'ตรรกะ (Logic)'}
              </div>
              {NODE_TEMPLATES.filter((t) => t.category === cat).map((tpl) => (
                <button
                  key={tpl.kind}
                  type="button"
                  onClick={() => addNode(tpl)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-left text-xs text-slate-200 transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="truncate">{tpl.title}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </aside>

      {/* Canvas Container */}
      <div className="relative flex-1 min-w-0 min-h-0 flex flex-col">
        <div
          ref={canvasRef}
          onClick={() => setConnectingFrom(null)}
          className={`relative flex-1 min-w-0 min-h-0 bg-[#111317] ${
            dragging ? 'overflow-hidden touch-none select-none' : 'overflow-auto'
          }`}
          style={{
            backgroundImage: 'radial-gradient(#282e3a 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        >
          <div
            className="relative"
            style={{ width: `${canvasBounds.width}px`, height: `${canvasBounds.height}px` }}
          >
            <svg className="absolute inset-0 w-full h-full pointer-events-none">
              {edges.map((edge) => {
                const from = nodes.find((n) => n.id === edge.fromNodeId);
                const to = nodes.find((n) => n.id === edge.toNodeId);
                if (!from || !to) return null;
                const x1 = from.x + NODE_WIDTH;
                const y1 = from.y + 34;
                const x2 = to.x;
                const y2 = to.y + 34;
                const dx = Math.max(50, Math.abs(x2 - x1) * 0.5);
                const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                return (
                  <g
                    key={edge.id}
                    className="pointer-events-auto cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeEdge(edge.id);
                    }}
                  >
                    <path d={d} stroke="transparent" strokeWidth={14} fill="none" />
                    <path d={d} stroke="#3b82f6" strokeWidth={2.2} fill="none" />
                  </g>
                );
              })}
            </svg>

            {nodes.map((node) => {
              const isSelected = node.id === selectedNodeId;
              const isDraggingThis = dragging?.id === node.id;
              const isDisabled = node.config?.enabled === false;
              const targetScript = typeof node.config?.targetScript === 'string' ? node.config.targetScript : '';
              return (
                <div
                  key={node.id}
                  onPointerDown={(e) => startNodeDrag(e, node)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedNodeId(node.id);
                  }}
                  style={{ left: node.x, top: node.y, width: NODE_WIDTH }}
                  className={`absolute rounded-md bg-[#181b22] border select-none touch-none transition-shadow cursor-grab active:cursor-grabbing ${
                    isDisabled ? 'opacity-50' : ''
                  } ${
                    isDraggingThis
                      ? 'border-sky-400 shadow-2xl shadow-blue-950/60 z-30'
                      : isSelected
                      ? 'border-blue-500 shadow-lg shadow-blue-950/40 z-20'
                      : 'border-[#282e3a] z-10'
                  }`}
                >
                  <div
                    className={`flex items-center justify-between px-3 py-2 border-b bg-[#20242d] rounded-t-md touch-none ${categoryColor(
                      node.kind
                    )}`}
                  >
                    <span className="text-xs font-medium truncate">{node.title}</span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateNode(node);
                        }}
                        className="p-0.5 text-slate-400 hover:text-sky-300 cursor-pointer"
                        title="ทำสำเนาโหนด"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNode(node.id);
                        }}
                        className="p-0.5 text-slate-400 hover:text-red-400 cursor-pointer"
                        title="ลบโหนด"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="px-3 py-2 text-[11px] text-slate-300 min-h-[34px] space-y-1 pointer-events-none">
                    <div className="truncate">{summarizeNode(node)}</div>
                    {(isDisabled || targetScript || Number(node.config?.cooldownMs) > 0) && (
                      <div className="flex items-center gap-1 flex-wrap text-[9.5px]">
                        {isDisabled && <span className="px-1 rounded bg-slate-700 text-slate-300">ปิดอยู่</span>}
                        {targetScript && (
                          <span className="inline-flex items-center gap-0.5 px-1 rounded bg-sky-500/15 text-sky-300 truncate max-w-[140px]">
                            <FileCode2 className="w-2.5 h-2.5 shrink-0" />
                            {targetScript}
                          </span>
                        )}
                        {Number(node.config?.cooldownMs) > 0 && (
                          <span className="px-1 rounded bg-amber-500/15 text-amber-300 font-mono-num">
                            CD {String(node.config.cooldownMs)}ms
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {hasInputPort(node.kind) && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        completeConnection(node.id);
                      }}
                      className={`w-4 h-4 rounded-full border-2 absolute -left-2.5 top-[26px] cursor-pointer touch-none ${
                        connectingFrom
                          ? 'bg-emerald-500 border-emerald-200 scale-110'
                          : 'bg-[#111317] border-slate-400 hover:border-blue-400'
                      }`}
                      title="คลิกเพื่อรับเส้นเชื่อม"
                    />
                  )}

                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setConnectingFrom((prev) => (prev === node.id ? null : node.id));
                    }}
                    className={`w-4 h-4 rounded-full border-2 absolute -right-2.5 top-[26px] cursor-pointer touch-none ${
                      connectingFrom === node.id
                        ? 'bg-blue-500 border-white scale-110'
                        : 'bg-blue-600/80 border-blue-200 hover:bg-blue-500'
                    }`}
                    title="คลิกเพื่อเริ่มเชื่อมไปยังโหนดถัดไป"
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 flex justify-start z-40">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-[#181b22]/95 border border-[#282e3a] text-[11px] text-slate-400 max-w-full truncate shadow-lg">
            {connectingFrom ? (
              <>
                <Link2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">คลิกจุดกลมด้านซ้ายของโหนดปลายทางเพื่อเชื่อมเส้น</span>
              </>
            ) : (
              <>
                <Unlink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="truncate">ลากตัวโหนดเพื่อย้ายได้อิสระ · คลิกเส้นเชื่อมเพื่อลบ · คลิกจุดขวา→ซ้ายเพื่อเชื่อม</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Enhanced Node Inspector */}
      <aside className="w-full md:w-64 lg:w-76 max-h-[34dvh] md:max-h-none shrink-0 bg-[#181b22] border-t md:border-t-0 md:border-l border-[#282e3a] flex flex-col">
        <div className="px-3.5 py-2.5 border-b border-[#282e3a] flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-100">ตั้งค่าโหนด</h2>
          {selectedNode && (
            <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedNode.config?.enabled !== false}
                onChange={(e) => updateNodeConfig(selectedNode.id, 'enabled', e.target.checked)}
                className="accent-emerald-500"
              />
              <span>เปิดใช้</span>
            </label>
          )}
        </div>
        {!selectedNode ? (
          <div className="p-5 text-xs text-slate-500 text-center">เลือกโหนดเพื่อแก้ไขพารามิเตอร์</div>
        ) : (
          <div className="p-3.5 space-y-3 overflow-y-auto flex-1">
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-300">ชื่อโหนด</span>
              <input
                type="text"
                value={selectedNode.title}
                onChange={(e) =>
                  onChange(
                    nodes.map((n) => (n.id === selectedNode.id ? { ...n, title: e.target.value.slice(0, 48) } : n)),
                    edges
                  )
                }
                className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500"
              />
            </label>

            {/* Event Touch */}
            {selectedNode.kind === 'event_touch' && (
              <>
                {renderSelectWithCustom('แท็ก Trigger (เลือกจากฉากหรือพิมพ์เอง)', 'tag', String(selectedNode.config.tag ?? ''), triggerTagOptions, 'ทุก Trigger', 'เช่น jump, lava, win')}
                {renderSelectWithCustom('ชื่อพาร์ท / วัตถุ (ถ้าต้องการระบุเฉพาะชิ้น)', 'partName', String(selectedNode.config.partName ?? ''), partOptions, 'ทุกพาร์ทที่ตรงแท็ก', 'เช่น JumpPad_1')}
              </>
            )}

            {/* Event Chat */}
            {selectedNode.kind === 'event_chat' && (
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-300">คำสำคัญในแชต</span>
                <input
                  type="text"
                  value={String(selectedNode.config.keyword ?? '')}
                  onChange={(e) => updateNodeConfig(selectedNode.id, 'keyword', e.target.value)}
                  placeholder="เช่น /heal หรือ hi"
                  className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
                />
              </label>
            )}

            {/* Event Item Used */}
            {selectedNode.kind === 'event_item_used' &&
              renderSelectWithCustom('ชื่อไอเทมที่ต้องกดใช้', 'itemName', String(selectedNode.config.itemName ?? ''), itemOptions, 'ไอเทมใดก็ได้', 'เช่น ยาฟื้นฟู')}

            {/* Event Custom */}
            {selectedNode.kind === 'event_custom' && (
              <>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">ชื่ออีเวนต์ที่รอรับจากโค้ด</span>
                  <input
                    type="text"
                    value={String(selectedNode.config.eventName ?? '')}
                    onChange={(e) => updateNodeConfig(selectedNode.id, 'eventName', e.target.value)}
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
                  />
                </label>
                {renderSelectWithCustom('รับเฉพาะจากสคริปต์ (ไม่บังคับ)', 'sourceScript', String(selectedNode.config.sourceScript ?? ''), scriptOptions, 'ทุกสคริปต์', 'ชื่อไฟล์สคริปต์')}
              </>
            )}

            {/* Toast / Chat Message */}
            {(selectedNode.kind === 'action_toast' || selectedNode.kind === 'action_chat') && (
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-300">ข้อความที่ต้องการแสดง</span>
                <textarea
                  rows={2}
                  value={String(selectedNode.config.message ?? '')}
                  onChange={(e) => updateNodeConfig(selectedNode.id, 'message', e.target.value)}
                  className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none resize-none"
                />
              </label>
            )}

            {/* Add Item */}
            {selectedNode.kind === 'action_add_item' && (
              <>
                {renderSelectWithCustom('ชื่อไอเทม', 'itemName', String(selectedNode.config.itemName ?? ''), itemOptions, 'เลือกจากฉาก', 'เช่น กุญแจทอง')}
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">สีไอเทม</span>
                    <div className="flex items-center gap-1.5 bg-[#111317] border border-[#282e3a] rounded px-1.5 py-1">
                      <input
                        type="color"
                        value={String(selectedNode.config.itemColor || '#10b981')}
                        onChange={(e) => updateNodeConfig(selectedNode.id, 'itemColor', e.target.value)}
                        className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
                      />
                      <span className="text-[10px] font-mono-num text-slate-300">{String(selectedNode.config.itemColor || '#10b981')}</span>
                    </div>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">จำนวน</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={Number(selectedNode.config.count ?? 1)}
                      onChange={(e) => updateNodeConfig(selectedNode.id, 'count', Number(e.target.value) || 1)}
                      className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
                    />
                  </label>
                </div>
              </>
            )}

            {/* Bounce */}
            {selectedNode.kind === 'action_bounce' && (
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-300">แรงดีดขึ้นแกน Y (4–35)</span>
                <input
                  type="number"
                  min={4}
                  max={35}
                  value={Number(selectedNode.config.forceY ?? 16)}
                  onChange={(e) => updateNodeConfig(selectedNode.id, 'forceY', Number(e.target.value) || 16)}
                  className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
                />
              </label>
            )}

            {/* Health */}
            {selectedNode.kind === 'action_health' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">โหมด</span>
                  <select
                    value={String(selectedNode.config.mode || 'damage')}
                    onChange={(e) => updateNodeConfig(selectedNode.id, 'mode', e.target.value)}
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1.5 text-xs text-slate-100 outline-none"
                  >
                    <option value="damage">ลดเลือด (-)</option>
                    <option value="heal">เพิ่มเลือด (+)</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">จำนวน HP</span>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={Number(selectedNode.config.amount ?? 25)}
                    onChange={(e) => updateNodeConfig(selectedNode.id, 'amount', Number(e.target.value) || 1)}
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
                  />
                </label>
              </div>
            )}

            {/* Set Color */}
            {selectedNode.kind === 'action_set_color' && (
              <>
                {renderSelectWithCustom('ชื่อพาร์ท / วัตถุที่ต้องการเปลี่ยนสี', 'target', String(selectedNode.config.target ?? ''), partOptions, 'ใช้พาร์ทที่ผู้เล่นเพิ่งแตะ', 'เช่น Door1 หรือ Object ID')}
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">สีใหม่</span>
                  <div className="flex items-center gap-2 bg-[#111317] border border-[#282e3a] rounded px-2 py-1">
                    <input
                      type="color"
                      value={String(selectedNode.config.color || '#8b5cf6')}
                      onChange={(e) => updateNodeConfig(selectedNode.id, 'color', e.target.value)}
                      className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                    />
                    <input
                      type="text"
                      value={String(selectedNode.config.color || '#8b5cf6')}
                      onChange={(e) => updateNodeConfig(selectedNode.id, 'color', e.target.value)}
                      className="flex-1 bg-transparent text-xs font-mono-num text-slate-100 outline-none"
                    />
                  </div>
                </label>
              </>
            )}

            {/* Play Animation */}
            {selectedNode.kind === 'action_play_animation' && (
              <>
                {renderSelectWithCustom('ชื่อ NPC / Humanoid', 'target', String(selectedNode.config.target ?? ''), npcOptions.length > 0 ? npcOptions : partOptions, 'เลือก NPC ในฉาก', 'เช่น GuideNPC')}
                {renderSelectWithCustom('ชื่อคลิปอนิเมชั่น', 'clipName', String(selectedNode.config.clipName ?? 'Wave'), animOptions, 'เลือกคลิป', 'เช่น Wave, Idle, Jump')}
              </>
            )}

            {/* Emit Event / Run Script */}
            {selectedNode.kind === 'action_emit_event' && (
              <>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">ชื่ออีเวนต์</span>
                  <input
                    type="text"
                    value={String(selectedNode.config.eventName ?? '')}
                    onChange={(e) => updateNodeConfig(selectedNode.id, 'eventName', e.target.value)}
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
                  />
                </label>
                {renderSelectWithCustom('ส่งเฉพาะสคริปต์ (ไม่บังคับ)', 'targetScript', String(selectedNode.config.targetScript ?? ''), scriptOptions, 'ส่งให้ทุกสคริปต์', 'ชื่อสคริปต์')}
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">ข้อมูลแนบ (ข้อความหรือ JSON)</span>
                  <input
                    type="text"
                    value={String(selectedNode.config.payload ?? '')}
                    onChange={(e) => updateNodeConfig(selectedNode.id, 'payload', e.target.value)}
                    placeholder='เช่น {"score": 10}'
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
                  />
                </label>
              </>
            )}

            {selectedNode.kind === 'action_run_script' && (
              <>
                {renderSelectWithCustom('ชื่อสคริปต์ที่ต้องการสั่งรัน', 'targetScript', String(selectedNode.config.targetScript ?? ''), scriptOptions, 'เลือกสคริปต์ในโปรเจกต์', 'เช่น Script_1.js')}
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">ข้อมูลส่งให้สคริปต์ (ข้อความหรือ JSON)</span>
                  <input
                    type="text"
                    value={String(selectedNode.config.payload ?? '')}
                    onChange={(e) => updateNodeConfig(selectedNode.id, 'payload', e.target.value)}
                    placeholder='เช่น {"bonus": 5}'
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
                  />
                </label>
              </>
            )}

            {/* Delay */}
            {selectedNode.kind === 'action_delay' && (
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-300">เวลารอ (มิลลิวินาที 50–10000)</span>
                <input
                  type="number"
                  min={50}
                  max={10000}
                  step={50}
                  value={Number(selectedNode.config.delayMs ?? 600)}
                  onChange={(e) => updateNodeConfig(selectedNode.id, 'delayMs', Number(e.target.value) || 500)}
                  className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
                />
              </label>
            )}

            {/* Counter */}
            {selectedNode.kind === 'logic_counter' && (
              <>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">ชื่อตัวนับ (ใช้ร่วมกันได้หลายโหนด)</span>
                  <input
                    type="text"
                    value={String(selectedNode.config.key ?? 'score')}
                    onChange={(e) => updateNodeConfig(selectedNode.id, 'key', e.target.value)}
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">เพิ่มทีละ</span>
                    <input
                      type="number"
                      value={Number(selectedNode.config.step ?? 1)}
                      onChange={(e) => updateNodeConfig(selectedNode.id, 'step', Number(e.target.value) || 1)}
                      className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">ครบเป้าหมาย</span>
                    <input
                      type="number"
                      value={Number(selectedNode.config.target ?? 3)}
                      onChange={(e) => updateNodeConfig(selectedNode.id, 'target', Number(e.target.value) || 0)}
                      className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedNode.config.resetOnReach)}
                    onChange={(e) => updateNodeConfig(selectedNode.id, 'resetOnReach', e.target.checked)}
                    className="accent-sky-500"
                  />
                  <span>รีเซ็ตเป็น 0 เมื่อครบเป้าหมาย</span>
                </label>
              </>
            )}

            {/* If Condition */}
            {selectedNode.kind === 'logic_if_equals' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">ตรวจค่าจาก</span>
                    <select
                      value={String(selectedNode.config.field || 'auto')}
                      onChange={(e) => updateNodeConfig(selectedNode.id, 'field', e.target.value)}
                      className="w-full bg-[#111317] border border-[#282e3a] rounded px-1.5 py-1.5 text-[11px] text-slate-100 outline-none"
                    >
                      <option value="auto">อัตโนมัติ</option>
                      <option value="tag">แท็ก Trigger</option>
                      <option value="partName">ชื่อพาร์ท</option>
                      <option value="text">ข้อความแชต</option>
                      <option value="name">ชื่อไอเทม</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">เงื่อนไข</span>
                    <select
                      value={String(selectedNode.config.operator || 'equals')}
                      onChange={(e) => updateNodeConfig(selectedNode.id, 'operator', e.target.value)}
                      className="w-full bg-[#111317] border border-[#282e3a] rounded px-1.5 py-1.5 text-[11px] text-slate-100 outline-none"
                    >
                      <option value="equals">เท่ากับ</option>
                      <option value="not_equals">ไม่เท่ากับ</option>
                      <option value="includes">มีคำว่า</option>
                      <option value="starts_with">ขึ้นต้นด้วย</option>
                    </select>
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">ค่าที่ต้องการเปรียบเทียบ</span>
                  <input
                    type="text"
                    value={String(selectedNode.config.expected ?? '')}
                    onChange={(e) => updateNodeConfig(selectedNode.id, 'expected', e.target.value)}
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
                  />
                </label>
              </>
            )}

            {/* Common Cooldown & Notes */}
            <div className="pt-2 border-t border-[#282e3a] space-y-2.5">
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">คูลดาวน์กันกด/ชนรัว (ms)</span>
                <input
                  type="number"
                  min={0}
                  max={60000}
                  step={50}
                  value={Number(selectedNode.config.cooldownMs ?? 0)}
                  onChange={(e) => updateNodeConfig(selectedNode.id, 'cooldownMs', Math.max(0, Number(e.target.value) || 0))}
                  className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1 text-xs font-mono-num text-slate-100 outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">หมายเหตุ (กันลืม)</span>
                <input
                  type="text"
                  value={String(selectedNode.config.notes ?? '')}
                  onChange={(e) => updateNodeConfig(selectedNode.id, 'notes', e.target.value)}
                  placeholder="อธิบายว่าโหนดนี้เชื่อมกับอะไร"
                  className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1 text-xs text-slate-200 outline-none"
                />
              </label>
            </div>

            {/* Code Bridge Helper */}
            {bridgeSnippet && (
              <div className="rounded-lg bg-[#111317] border border-sky-500/30 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-sky-300">
                    <Code2 className="w-3.5 h-3.5" />
                    โค้ดรับ-ส่งกับโหนดนี้
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(bridgeSnippet);
                        setCopiedSnippet(true);
                        window.setTimeout(() => setCopiedSnippet(false), 1800);
                      } catch {
                        // ignore clipboard failure
                      }
                    }}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-600/20 hover:bg-sky-600/35 text-[10px] text-sky-300 cursor-pointer"
                  >
                    {copiedSnippet ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedSnippet ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                  </button>
                </div>
                <pre className="text-[10px] font-mono-num text-slate-300 overflow-x-auto whitespace-pre leading-relaxed">
                  {bridgeSnippet}
                </pre>
              </div>
            )}

            <div className="pt-2 border-t border-[#282e3a] text-[11px] text-slate-500">
              เชื่อมต่ออยู่ {edges.filter((e) => e.fromNodeId === selectedNode.id || e.toNodeId === selectedNode.id).length} เส้น
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
