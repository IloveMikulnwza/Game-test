import {
  Box,
  Check,
  CheckSquare,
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
  Landmark,
  Cone,
  Donut,
  Layers,
  Waves,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { SceneObject, SceneObjectType } from '../engine/types.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import type { TranslationKey } from '../i18n/translations.ts';

interface ExplorerPanelProps {
  objects: SceneObject[];
  selectedId: string | null;
  selectedIds?: string[];
  multiSelectMode?: boolean;
  onToggleMultiSelectMode?: () => void;
  onSelect: (id: string | null) => void;
  onSelectMany?: (ids: string[], primaryId: string | null) => void;
  onAddObject: (type: SceneObjectType) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onObjectContextMenu?: (payload: { objectId: string; clientX: number; clientY: number }) => void;
}

const ADD_OPTIONS: { type: SceneObjectType; labelKey: TranslationKey; icon: typeof Box }[] = [
  { type: 'block', labelKey: 'studio.toolBlock', icon: Box },
  { type: 'sphere', labelKey: 'studio.toolSphere', icon: Circle },
  { type: 'cylinder', labelKey: 'studio.toolCylinder', icon: Cylinder },
  { type: 'wedge', labelKey: 'studio.toolWedge', icon: Triangle },
  { type: 'corner_wedge', labelKey: 'studio.toolCorner', icon: Triangle },
  { type: 'cone', labelKey: 'studio.toolCone', icon: Cone },
  { type: 'torus', labelKey: 'studio.toolTorus', icon: Donut },
  { type: 'arch', labelKey: 'studio.toolArch', icon: Landmark },
  { type: 'stairs', labelKey: 'studio.toolStairs', icon: Layers },
  { type: 'truss', labelKey: 'studio.toolTruss', icon: Layers },
  { type: 'water', labelKey: 'studio.toolBlock', icon: Waves },
  { type: 'spawn', labelKey: 'studio.toolSpawn', icon: Flag },
  { type: 'trigger', labelKey: 'studio.toolTrigger', icon: Sparkles },
  { type: 'collectible', labelKey: 'studio.toolItem', icon: Gem },
  { type: 'prop_tree', labelKey: 'studio.toolTree', icon: Trees },
  { type: 'light', labelKey: 'studio.toolLight', icon: Lightbulb },
];

function iconForType(type: SceneObjectType) {
  switch (type) {
    case 'sphere':
      return Circle;
    case 'cylinder':
      return Cylinder;
    case 'wedge':
    case 'corner_wedge':
      return Triangle;
    case 'cone':
      return Cone;
    case 'torus':
      return Donut;
    case 'arch':
      return Landmark;
    case 'stairs':
    case 'truss':
      return Layers;
    case 'water':
      return Waves;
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
  selectedIds,
  multiSelectMode = false,
  onToggleMultiSelectMode,
  onSelect,
  onSelectMany,
  onAddObject,
  onToggleVisible,
  onToggleLock,
  onDuplicate,
  onDelete,
  onObjectContextMenu,
}: ExplorerPanelProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [showAddGrid, setShowAddGrid] = useState(false);

  const selectedSet = useMemo(() => {
    const s = new Set(selectedIds ?? []);
    if (selectedId) s.add(selectedId);
    return s;
  }, [selectedId, selectedIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return objects;
    return objects.filter(
      (o) => o.name.toLowerCase().includes(q) || o.type.toLowerCase().includes(q) || (o.triggerTag || '').toLowerCase().includes(q)
    );
  }, [objects, query]);

  const touchHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  return (
    <aside className="flex flex-col h-full bg-[#181b22] w-full shrink-0 select-none">
      <div className="flex items-center justify-between gap-1.5 px-3 py-2 border-b border-[#282e3a]">
        <div className="flex items-center gap-1.5 min-w-0">
          <h2 className="text-xs font-semibold text-slate-100 truncate">{t('studio.explorer')}</h2>
          <span className="text-[11px] text-slate-500 font-mono-num">{objects.length}</span>
          {selectedSet.size > 1 && (
            <span className="text-[10px] font-mono-num font-semibold text-sky-300 bg-sky-500/20 px-1.5 py-0.5 rounded shrink-0">
              {selectedSet.size}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onToggleMultiSelectMode && (
            <button
              type="button"
              onClick={onToggleMultiSelectMode}
              className={`flex items-center gap-1 px-2 py-1 text-[11px] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                multiSelectMode
                  ? 'bg-sky-600 text-white'
                  : 'bg-[#20242d] text-slate-300 hover:bg-[#2a303c]'
              }`}
              title={t('studio.multiPick')}
            >
              <CheckSquare className="w-3 h-3" />
              <span>{t('studio.multiPick')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddGrid((prev) => !prev)}
            className={`flex items-center gap-1 px-2 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showAddGrid
                ? 'bg-blue-600 text-white'
                : 'bg-[#20242d] text-slate-200 hover:bg-[#2a303c]'
            }`}
            title={t('studio.addObject')}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('studio.add')}</span>
          </button>
        </div>
      </div>

      {showAddGrid && (
        <div className="grid grid-cols-3 gap-1.5 p-2.5 border-b border-[#282e3a] bg-[#14171d]">
          {ADD_OPTIONS.map(({ type, labelKey, icon: Icon }) => (
            <button
              key={type}
              type="button"
              onClick={() => {
                onAddObject(type);
                setShowAddGrid(false);
              }}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded bg-[#20242d] hover:bg-blue-600/20 hover:text-blue-300 text-slate-300 transition-colors text-[11px] cursor-pointer"
            >
              <Icon className={`w-3.5 h-3.5 ${type === 'water' ? 'text-sky-400' : ''}`} />
              <span className="truncate max-w-full">{type === 'water' ? 'น้ำ (Water)' : t(labelKey)}</span>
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
            placeholder={t('studio.searchObjects')}
            className="w-full bg-[#111317] border border-[#282e3a] focus:border-blue-500 rounded pl-8 pr-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {filtered.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-500">
            {t('studio.noMatchingObjects')}
          </div>
        ) : (
          filtered.map((obj) => {
            const Icon = iconForType(obj.type);
            const active = selectedSet.has(obj.id);
            const isPrimary = obj.id === selectedId;
            return (
              <div
                key={obj.id}
                onClick={(e) => {
                  const additive = e.shiftKey || e.ctrlKey || e.metaKey || multiSelectMode;
                  if (additive && onSelectMany) {
                    const next = new Set(selectedSet);
                    if (next.has(obj.id)) {
                      next.delete(obj.id);
                      const arr = Array.from(next);
                      onSelectMany(arr, arr.length > 0 ? arr[arr.length - 1] : null);
                    } else {
                      next.add(obj.id);
                      onSelectMany(Array.from(next), obj.id);
                    }
                  } else if (onSelectMany) {
                    onSelectMany([obj.id], obj.id);
                  } else {
                    onSelect(obj.id);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelect(obj.id);
                  onObjectContextMenu?.({ objectId: obj.id, clientX: e.clientX, clientY: e.clientY });
                }}
                onTouchStart={(e) => {
                  if (!onObjectContextMenu || e.touches.length !== 1) return;
                  const t0 = e.touches[0];
                  const cx = t0.clientX;
                  const cy = t0.clientY;
                  if (touchHoldTimerRef.current) clearTimeout(touchHoldTimerRef.current);
                  touchHoldTimerRef.current = setTimeout(() => {
                    onSelect(obj.id);
                    onObjectContextMenu({ objectId: obj.id, clientX: cx, clientY: cy });
                  }, 440);
                }}
                onTouchMove={() => {
                  if (touchHoldTimerRef.current) {
                    clearTimeout(touchHoldTimerRef.current);
                    touchHoldTimerRef.current = null;
                  }
                }}
                onTouchEnd={() => {
                  if (touchHoldTimerRef.current) {
                    clearTimeout(touchHoldTimerRef.current);
                    touchHoldTimerRef.current = null;
                  }
                }}
                className={`group flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer transition-colors ${
                  active
                    ? isPrimary
                      ? 'bg-sky-600/25 text-sky-100 border-l-2 border-sky-400'
                      : 'bg-blue-600/18 text-blue-200 border-l-2 border-blue-400/60'
                    : 'text-slate-300 hover:bg-[#20242d]'
                }`}
              >
                {multiSelectMode && (
                  <span
                    className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                      active
                        ? 'bg-sky-500 border-sky-400 text-white'
                        : 'border-slate-500 bg-[#111317]'
                    }`}
                  >
                    {active && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </span>
                )}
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
                {(obj.effects?.length || 0) > 0 && (
                  <span className="text-[9px] font-mono-num font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/35 px-1 rounded-[3px] shrink-0">
                    VFX
                  </span>
                )}
                {(obj.decals?.length || 0) > 0 && (
                  <span className="text-[9px] font-mono-num font-semibold text-sky-300 bg-sky-500/15 border border-sky-500/35 px-1 rounded-[3px] shrink-0">
                    IMG
                  </span>
                )}
                {(obj.sounds?.length || 0) > 0 && (
                  <span className="text-[9px] font-mono-num font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/35 px-1 rounded-[3px] shrink-0">
                    SFX
                  </span>
                )}
                {obj.negate && (
                  <span className="text-[9px] font-mono-num font-semibold text-rose-300 bg-rose-500/20 border border-rose-500/35 px-1 rounded-[3px] shrink-0">
                    NEG
                  </span>
                )}
                {obj.csgRecipe && (
                  <span className="text-[9px] font-mono-num font-semibold text-cyan-300 bg-cyan-500/20 border border-cyan-500/35 px-1 rounded-[3px] shrink-0">
                    {obj.csgRecipe.operation === 'intersect' ? 'ISECT' : 'UNION'}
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
                    title={obj.visible ? t('studio.hide') : t('studio.show')}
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
                    title={obj.locked ? t('studio.unlock') : t('studio.lock')}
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
                    title={t('studio.duplicate')}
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
                    title={t('studio.delete')}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="px-3 py-2 border-t border-[#282e3a] flex items-center justify-between gap-2 text-[10px] text-slate-500">
        <span className="truncate">{t('studio.multiSelectHint')}</span>
        {onSelectMany && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const selectable = filtered.filter((o) => !o.locked).map((o) => o.id);
                onSelectMany(selectable, selectable[selectable.length - 1] ?? null);
              }}
              className="text-sky-400 hover:text-sky-300 cursor-pointer"
            >
              {t('studio.selectAll')}
            </button>
            {selectedSet.size > 0 && (
              <button
                type="button"
                onClick={() => onSelectMany([], null)}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {t('studio.clearSelection')}
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
