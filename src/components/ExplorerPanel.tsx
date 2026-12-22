import {
  Box,
  Circle,
  Cylinder,
  Eye,
  EyeOff,
  Flag,
  Gem,
  Lightbulb,
  Lock,
  Package,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Trees,
  Triangle,
  Unlock,
  Copy,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SceneObject, SceneObjectType } from '../engine/types.ts';

interface ExplorerPanelProps {
  objects: SceneObject[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onAddObject: (type: SceneObjectType) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}

const ADD_OPTIONS: { type: SceneObjectType; label: string; icon: typeof Box }[] = [
  { type: 'block', label: 'บล็อก', icon: Box },
  { type: 'sphere', label: 'ทรงกลม', icon: Circle },
  { type: 'cylinder', label: 'ทรงกระบอก', icon: Cylinder },
  { type: 'wedge', label: 'ทางลาด', icon: Triangle },
  { type: 'spawn', label: 'จุดเกิด', icon: Flag },
  { type: 'trigger', label: 'Trigger', icon: Sparkles },
  { type: 'collectible', label: 'ไอเทมเก็บ', icon: Gem },
  { type: 'prop_tree', label: 'ต้นไม้', icon: Trees },
  { type: 'light', label: 'ไฟจุด', icon: Lightbulb },
];

function iconForType(type: SceneObjectType) {
  switch (type) {
    case 'sphere':
      return Circle;
    case 'cylinder':
      return Cylinder;
    case 'wedge':
      return Triangle;
    case 'spawn':
      return Flag;
    case 'trigger':
      return Sparkles;
    case 'collectible':
      return Gem;
    case 'prop_tree':
      return Trees;
    case 'light':
      return Lightbulb;
    case 'model':
      return Package;
    default:
      return Box;
  }
}

export function ExplorerPanel({
  objects,
  selectedId,
  onSelect,
  onAddObject,
  onToggleVisible,
  onToggleLock,
  onDuplicate,
  onDelete,
}: ExplorerPanelProps) {
  const [query, setQuery] = useState('');
  const [showAddGrid, setShowAddGrid] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return objects;
    return objects.filter(
      (o) => o.name.toLowerCase().includes(q) || o.type.toLowerCase().includes(q) || (o.triggerTag || '').toLowerCase().includes(q)
    );
  }, [objects, query]);

  return (
    <aside className="flex flex-col h-full bg-[#181b22] border-r border-[#282e3a] w-64 shrink-0 select-none">
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#282e3a]">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-xs font-semibold text-slate-100 truncate">Explorer</h2>
          <span className="text-[11px] text-slate-500 font-mono-num">{objects.length}</span>
        </div>
        <button
          type="button"
          onClick={() => setShowAddGrid((prev) => !prev)}
          className={`flex items-center gap-1 px-2 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showAddGrid
              ? 'bg-blue-600 text-white'
              : 'bg-[#20242d] text-slate-200 hover:bg-[#2a303c]'
          }`}
          title="เพิ่มวัตถุลงฉาก"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>เพิ่มวัตถุ</span>
        </button>
      </div>

      {showAddGrid && (
        <div className="grid grid-cols-3 gap-1.5 p-2.5 border-b border-[#282e3a] bg-[#14171d]">
          {ADD_OPTIONS.map(({ type, label, icon: Icon }) => (
            <button
              key={type}
              type="button"
              onClick={() => {
                onAddObject(type);
                setShowAddGrid(false);
              }}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded bg-[#20242d] hover:bg-blue-600/20 hover:text-blue-300 text-slate-300 transition-colors text-[11px] cursor-pointer"
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="truncate max-w-full">{label}</span>
            </button>
          ))}
        </div>
      )}

      <div className="px-2.5 py-2 border-b border-[#282e3a]">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาวัตถุในฉาก..."
            className="w-full bg-[#111317] border border-[#282e3a] focus:border-blue-500 rounded pl-8 pr-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {filtered.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-500">
            ไม่พบวัตถุที่ตรงกับคำค้นหา
          </div>
        ) : (
          filtered.map((obj) => {
            const Icon = iconForType(obj.type);
            const active = obj.id === selectedId;
            return (
              <div
                key={obj.id}
                onClick={() => onSelect(obj.id)}
                className={`group flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer transition-colors ${
                  active
                    ? 'bg-blue-600/20 text-blue-200'
                    : 'text-slate-300 hover:bg-[#20242d]'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    obj.negate
                      ? 'text-rose-400'
                      : active
                      ? 'text-blue-400'
                      : 'text-slate-500'
                  }`}
                />
                <span
                  className={`flex-1 truncate ${
                    !obj.visible ? 'opacity-45 line-through' : ''
                  } ${obj.negate ? 'text-rose-300' : ''}`}
                >
                  {obj.name}
                </span>
                {obj.negate && (
                  <span className="text-[9px] font-mono-num font-semibold text-rose-300 bg-rose-500/20 border border-rose-500/35 px-1 rounded shrink-0">
                    NEG
                  </span>
                )}
                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleVisible(obj.id);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                    title={obj.visible ? 'ซ่อน' : 'แสดง'}
                  >
                    {obj.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleLock(obj.id);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                    title={obj.locked ? 'ปลดล็อก' : 'ล็อก'}
                  >
                    {obj.locked ? <Lock className="w-3 h-3 text-amber-400" /> : <Unlock className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicate(obj.id);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                    title="ทำสำเนา"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(obj.id);
                    }}
                    className="p-1 text-slate-400 hover:text-red-400 cursor-pointer"
                    title="ลบ"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="px-3.5 py-2 border-t border-[#282e3a] text-[11px] text-slate-500">
        คลิกวัตถุในฉาก 3 มิติเพื่อเลือกและแก้ไข
      </div>
    </aside>
  );
}
