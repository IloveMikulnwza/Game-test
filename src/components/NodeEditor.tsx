import { Plus, Trash2, Link2, Unlink } from 'lucide-react';
import { useRef, useState } from 'react';
import { createId } from '../engine/coreKernel.ts';
import type { LogicEdge, LogicNode, LogicNodeKind } from '../engine/types.ts';

interface NodeEditorProps {
  nodes: LogicNode[];
  edges: LogicEdge[];
  onChange: (nodes: LogicNode[], edges: LogicEdge[]) => void;
}

interface NodeTemplate {
  kind: LogicNodeKind;
  title: string;
  category: 'event' | 'action' | 'logic';
  defaultConfig: Record<string, string | number | boolean>;
  hasInput: boolean;
  hasOutput: boolean;
}

const NODE_TEMPLATES: NodeTemplate[] = [
  { kind: 'event_start', title: 'เมื่อเริ่มเกม', category: 'event', defaultConfig: {}, hasInput: false, hasOutput: true },
  { kind: 'event_touch', title: 'เมื่อแตะ Trigger', category: 'event', defaultConfig: { tag: 'boost_pad' }, hasInput: false, hasOutput: true },
  { kind: 'event_chat', title: 'เมื่อมีแชตคำสำคัญ', category: 'event', defaultConfig: { keyword: 'hi' }, hasInput: false, hasOutput: true },
  { kind: 'event_item_used', title: 'เมื่อใช้ไอเทม', category: 'event', defaultConfig: {}, hasInput: false, hasOutput: true },
  { kind: 'event_custom', title: 'รับอีเวนต์จากโค้ด', category: 'event', defaultConfig: { eventName: 'myEvent' }, hasInput: false, hasOutput: true },
  { kind: 'action_toast', title: 'แสดงข้อความแจ้งเตือน', category: 'action', defaultConfig: { message: 'สวัสดีจากโหนด!' }, hasInput: true, hasOutput: true },
  { kind: 'action_chat', title: 'ประกาศในแชต', category: 'action', defaultConfig: { message: 'มีอีเวนต์เกิดขึ้น!' }, hasInput: true, hasOutput: true },
  { kind: 'action_add_item', title: 'เพิ่มไอเทมเข้าช่องเก็บของ', category: 'action', defaultConfig: { itemName: 'กุญแจ', itemColor: '#10b981', count: 1 }, hasInput: true, hasOutput: true },
  { kind: 'action_bounce', title: 'ดีดตัวผู้เล่นขึ้น', category: 'action', defaultConfig: { forceY: 16 }, hasInput: true, hasOutput: true },
  { kind: 'action_respawn', title: 'ส่งกลับจุดเกิด', category: 'action', defaultConfig: {}, hasInput: true, hasOutput: true },
  { kind: 'action_set_color', title: 'เปลี่ยนสีวัตถุ', category: 'action', defaultConfig: { target: 'jump_pad_1', color: '#8b5cf6' }, hasInput: true, hasOutput: true },
  { kind: 'action_emit_event', title: 'ส่งอีเวนต์ไปยังโค้ด', category: 'action', defaultConfig: { eventName: 'customEvent', payload: '' }, hasInput: true, hasOutput: true },
  { kind: 'logic_counter', title: 'ตัวนับจำนวนครั้ง', category: 'logic', defaultConfig: { key: 'score', step: 1, target: 3 }, hasInput: true, hasOutput: true },
  { kind: 'logic_if_equals', title: 'เงื่อนไขข้อความเท่ากับ', category: 'logic', defaultConfig: { expected: 'goal' }, hasInput: true, hasOutput: true },
];

const NODE_WIDTH = 220;

function categoryColor(kind: LogicNodeKind): string {
  if (kind.startsWith('event_')) return 'text-amber-300 border-amber-500/40';
  if (kind.startsWith('logic_')) return 'text-purple-300 border-purple-500/40';
  return 'text-blue-300 border-blue-500/40';
}

function hasInputPort(kind: LogicNodeKind): boolean {
  return !kind.startsWith('event_');
}

export function NodeEditor({ nodes, edges, onChange }: NodeEditorProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(nodes[0]?.id ?? null);
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  const [dragging, setDragging] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;

  const addNode = (tpl: NodeTemplate) => {
    const newNode: LogicNode = {
      id: createId('node'),
      kind: tpl.kind,
      title: tpl.title,
      x: 120 + ((nodes.length * 36) % 260),
      y: 80 + ((nodes.length * 42) % 240),
      config: { ...tpl.defaultConfig },
    };
    onChange([...nodes, newNode], edges);
    setSelectedNodeId(newNode.id);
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

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.max(12, Math.round(e.clientX - rect.left - dragging.offsetX));
    const y = Math.max(12, Math.round(e.clientY - rect.top - dragging.offsetY));
    onChange(
      nodes.map((n) => (n.id === dragging.id ? { ...n, x, y } : n)),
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

  return (
    <div className="flex flex-1 min-h-0 bg-[#111317]">
      {/* Node Palette */}
      <aside className="w-60 shrink-0 bg-[#181b22] border-r border-[#282e3a] flex flex-col">
        <div className="px-3.5 py-2.5 border-b border-[#282e3a]">
          <h2 className="text-xs font-semibold text-slate-100">คลังโหนดภาพ</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">เชื่อมกับโค้ดได้ผ่าน Event Bus</p>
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

      {/* Canvas */}
      <div
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDragging(null)}
        onClick={() => setConnectingFrom(null)}
        className="relative flex-1 overflow-auto bg-[#111317]"
        style={{
          backgroundImage: 'radial-gradient(#282e3a 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      >
        <div className="relative min-w-[1100px] min-h-[700px]">
          {/* SVG Edges */}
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
                <g key={edge.id} className="pointer-events-auto cursor-pointer" onClick={(e) => { e.stopPropagation(); removeEdge(edge.id); }}>
                  <path d={d} stroke="transparent" strokeWidth={12} fill="none" />
                  <path d={d} stroke="#3b82f6" strokeWidth={2.2} fill="none" />
                </g>
              );
            })}
          </svg>

          {/* Nodes */}
          {nodes.map((node) => {
            const isSelected = node.id === selectedNodeId;
            const summaryEntry = Object.entries(node.config)[0];
            return (
              <div
                key={node.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedNodeId(node.id);
                }}
                style={{ left: node.x, top: node.y, width: NODE_WIDTH }}
                className={`absolute rounded-md bg-[#181b22] border select-none transition-shadow ${
                  isSelected ? 'border-blue-500 shadow-lg shadow-blue-950/40' : 'border-[#282e3a]'
                }`}
              >
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (!canvasRef.current) return;
                    const rect = canvasRef.current.getBoundingClientRect();
                    setDragging({
                      id: node.id,
                      offsetX: e.clientX - rect.left - node.x,
                      offsetY: e.clientY - rect.top - node.y,
                    });
                    setSelectedNodeId(node.id);
                  }}
                  className={`flex items-center justify-between px-3 py-2 border-b bg-[#20242d] rounded-t-md cursor-move ${categoryColor(node.kind)}`}
                >
                  <span className="text-xs font-medium truncate">{node.title}</span>
                  <button
                    type="button"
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

                <div className="px-3 py-2 text-[11px] text-slate-400 min-h-[34px] truncate">
                  {summaryEntry ? `${summaryEntry[0]}: ${String(summaryEntry[1])}` : 'ไม่มีพารามิเตอร์เพิ่มเติม'}
                </div>

                {/* Input Port */}
                {hasInputPort(node.kind) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      completeConnection(node.id);
                    }}
                    className={`w-3.5 h-3.5 rounded-full border-2 absolute -left-2 top-[27px] cursor-pointer ${
                      connectingFrom
                        ? 'bg-emerald-500 border-emerald-200 scale-110'
                        : 'bg-[#111317] border-slate-400 hover:border-blue-400'
                    }`}
                    title="คลิกเพื่อรับเส้นเชื่อม"
                  />
                )}

                {/* Output Port */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConnectingFrom((prev) => (prev === node.id ? null : node.id));
                  }}
                  className={`w-3.5 h-3.5 rounded-full border-2 absolute -right-2 top-[27px] cursor-pointer ${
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

        {/* Bottom hint */}
        <div className="sticky bottom-3 left-3 inline-flex items-center gap-2 px-3 py-1.5 rounded bg-[#181b22]/95 border border-[#282e3a] text-[11px] text-slate-400 ml-3 mb-3">
          {connectingFrom ? (
            <>
              <Link2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>คลิกจุดกลมด้านซ้ายของโหนดปลายทางเพื่อเชื่อมเส้น</span>
            </>
          ) : (
            <>
              <Unlink className="w-3.5 h-3.5 text-slate-500" />
              <span>ลากหัวโหนดเพื่อจัดตำแหน่ง · คลิกจุดขวาแล้วคลิกจุดซ้ายเพื่อเชื่อม · คลิกเส้นเพื่อลบ</span>
            </>
          )}
        </div>
      </div>

      {/* Selected Node Inspector */}
      <aside className="w-64 shrink-0 bg-[#181b22] border-l border-[#282e3a] flex flex-col">
        <div className="px-3.5 py-2.5 border-b border-[#282e3a]">
          <h2 className="text-xs font-semibold text-slate-100">ตั้งค่าโหนด</h2>
        </div>
        {!selectedNode ? (
          <div className="p-5 text-xs text-slate-500 text-center">เลือกโหนดเพื่อแก้ไขพารามิเตอร์</div>
        ) : (
          <div className="p-3.5 space-y-3 overflow-y-auto flex-1">
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">ชื่อโหนด</span>
              <input
                type="text"
                value={selectedNode.title}
                onChange={(e) =>
                  onChange(
                    nodes.map((n) => (n.id === selectedNode.id ? { ...n, title: e.target.value.slice(0, 48) } : n)),
                    edges
                  )
                }
                className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
              />
            </label>
            {Object.entries(selectedNode.config).map(([k, v]) => (
              <label key={k} className="block space-y-1">
                <span className="text-[11px] text-slate-400">{k}</span>
                {typeof v === 'number' ? (
                  <input
                    type="number"
                    value={v}
                    onChange={(e) => updateNodeConfig(selectedNode.id, k, Number(e.target.value))}
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
                  />
                ) : (
                  <input
                    type="text"
                    value={String(v)}
                    onChange={(e) => updateNodeConfig(selectedNode.id, k, e.target.value)}
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
                  />
                )}
              </label>
            ))}
            <div className="pt-3 border-t border-[#282e3a] text-[11px] text-slate-500">
              เชื่อมต่ออยู่ {edges.filter((e) => e.fromNodeId === selectedNode.id || e.toNodeId === selectedNode.id).length} เส้น
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
