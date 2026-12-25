import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LayoutTemplate,
  Monitor,
  MousePointerClick,
  Plus,
  Smartphone,
  Square,
  Trash2,
  Type,
  SlidersHorizontal,
  TextCursorInput,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createId } from '../engine/coreKernel.ts';
import type {
  GuiActionType,
  GuiAnchor,
  GuiElement,
  GuiElementType,
} from '../engine/types.ts';

interface GuiDesignerProps {
  guis: GuiElement[];
  onChange: (nextGuis: GuiElement[]) => void;
  onNotify?: (msg: string) => void;
}

const ANCHOR_GRID: { id: GuiAnchor; label: string }[] = [
  { id: 'top-left', label: 'TL' },
  { id: 'top-center', label: 'TC' },
  { id: 'top-right', label: 'TR' },
  { id: 'middle-left', label: 'ML' },
  { id: 'center', label: 'C' },
  { id: 'middle-right', label: 'MR' },
  { id: 'bottom-left', label: 'BL' },
  { id: 'bottom-center', label: 'BC' },
  { id: 'bottom-right', label: 'BR' },
];

const ACTION_OPTIONS: { id: GuiActionType; label: string }[] = [
  { id: 'none', label: 'ไม่มี (ตกแต่งเฉยๆ)' },
  { id: 'emit_event', label: 'ส่งอีเวนต์เข้าสคริปต์ (guiClick)' },
  { id: 'notify', label: 'แสดงข้อความแจ้งเตือน (Toast)' },
  { id: 'add_score', label: 'เพิ่มคะแนน (+Score)' },
  { id: 'heal', label: 'ฟื้นพลังชีวิต (+HP)' },
  { id: 'damage', label: 'ลดพลังชีวิต (-HP)' },
  { id: 'respawn', label: 'กลับจุดเกิด (Respawn)' },
  { id: 'play_sound', label: 'เล่นเสียงเอฟเฟกต์' },
  { id: 'toggle_gui', label: 'สลับเปิด/ปิด GUI อื่น' },
];

export function computeGuiPositionStyle(
  el: GuiElement,
  extraTransform?: string
): React.CSSProperties {
  const base: React.CSSProperties = {
    position: 'absolute',
    width: `${el.width}${el.widthUnit || 'px'}`,
    height: `${el.height}${el.heightUnit || 'px'}`,
    zIndex: el.zIndex ?? 10,
    opacity: el.opacity ?? 1,
    paddingLeft: `${el.paddingX ?? 10}px`,
    paddingRight: `${el.paddingX ?? 10}px`,
    paddingTop: `${el.paddingY ?? 6}px`,
    paddingBottom: `${el.paddingY ?? 6}px`,
    borderRadius: `${el.borderRadius ?? 10}px`,
    borderWidth: el.borderStyle === 'none' ? 0 : `${el.borderWidth ?? 1}px`,
    borderStyle: el.borderStyle || 'solid',
    borderColor: el.borderColor || '#475569',
    color: el.textColor || '#ffffff',
    fontSize: `${el.fontSize ?? 14}px`,
    fontWeight: el.fontWeight || 'semibold',
    textAlign: el.textAlign || 'center',
    backgroundColor: el.backgroundColor || 'transparent',
    backgroundImage: el.backgroundGradientTo
      ? `linear-gradient(135deg, ${el.backgroundColor || '#1e293b'}, ${el.backgroundGradientTo})`
      : undefined,
    boxShadow: el.shadow ? '0 10px 26px rgba(0, 0, 0, 0.45)' : undefined,
    backdropFilter: el.backdropBlur ? 'blur(8px)' : undefined,
  };

  let tx = 0;
  let ty = 0;
  switch (el.anchor) {
    case 'top-left':
      base.top = `${el.y}px`;
      base.left = `${el.x}px`;
      break;
    case 'top-center':
      base.top = `${el.y}px`;
      base.left = `calc(50% + ${el.x}px)`;
      tx = -50;
      break;
    case 'top-right':
      base.top = `${el.y}px`;
      base.right = `${-el.x}px`;
      break;
    case 'middle-left':
      base.top = `calc(50% + ${el.y}px)`;
      base.left = `${el.x}px`;
      ty = -50;
      break;
    case 'center':
      base.top = `calc(50% + ${el.y}px)`;
      base.left = `calc(50% + ${el.x}px)`;
      tx = -50;
      ty = -50;
      break;
    case 'middle-right':
      base.top = `calc(50% + ${el.y}px)`;
      base.right = `${-el.x}px`;
      ty = -50;
      break;
    case 'bottom-left':
      base.bottom = `${-el.y}px`;
      base.left = `${el.x}px`;
      break;
    case 'bottom-center':
      base.bottom = `${-el.y}px`;
      base.left = `calc(50% + ${el.x}px)`;
      tx = -50;
      break;
    case 'bottom-right':
      base.bottom = `${-el.y}px`;
      base.right = `${-el.x}px`;
      break;
  }

  const transforms: string[] = [];
  if (tx !== 0 || ty !== 0) transforms.push(`translate(${tx}%, ${ty}%)`);
  if (el.rotation) transforms.push(`rotate(${el.rotation}deg)`);
  if (extraTransform) transforms.push(extraTransform);
  if (transforms.length > 0) base.transform = transforms.join(' ');
  return base;
}

function makeDefaultGui(type: GuiElementType, index: number): GuiElement {
  const id = createId('gui');
  const z = 10 + index;
  if (type === 'button') {
    return {
      id,
      name: `Button_${index + 1}`,
      type,
      visible: true,
      showInPlay: true,
      zIndex: z,
      anchor: 'bottom-center',
      x: 0,
      y: -24,
      width: 170,
      height: 46,
      widthUnit: 'px',
      heightUnit: 'px',
      rotation: 0,
      opacity: 1,
      paddingX: 16,
      paddingY: 8,
      text: 'กดที่นี่',
      fontSize: 15,
      fontWeight: 'bold',
      textAlign: 'center',
      textColor: '#ffffff',
      backgroundColor: '#2563eb',
      backgroundGradientTo: '#0ea5e9',
      hoverColor: '#1d4ed8',
      borderColor: '#7dd3fc',
      borderWidth: 1,
      borderStyle: 'solid',
      borderRadius: 12,
      shadow: true,
      backdropBlur: false,
      actionType: 'emit_event',
      actionEventName: `btn_${index + 1}`,
      actionValue: 'กดปุ่มสำเร็จ!',
    };
  }
  if (type === 'label') {
    return {
      id,
      name: `Label_${index + 1}`,
      type,
      visible: true,
      showInPlay: true,
      zIndex: z,
      anchor: 'top-center',
      x: 0,
      y: 22,
      width: 240,
      height: 40,
      widthUnit: 'px',
      heightUnit: 'px',
      rotation: 0,
      opacity: 1,
      paddingX: 12,
      paddingY: 6,
      text: 'หัวข้อในเกม',
      fontSize: 18,
      fontWeight: 'bold',
      textAlign: 'center',
      textColor: '#f8fafc',
      backgroundColor: '#0f172a',
      borderColor: '#334155',
      borderWidth: 1,
      borderStyle: 'solid',
      borderRadius: 10,
      shadow: true,
      backdropBlur: true,
      actionType: 'none',
    };
  }
  if (type === 'progressbar') {
    return {
      id,
      name: `Progress_${index + 1}`,
      type,
      visible: true,
      showInPlay: true,
      zIndex: z,
      anchor: 'top-center',
      x: 0,
      y: 72,
      width: 220,
      height: 20,
      widthUnit: 'px',
      heightUnit: 'px',
      rotation: 0,
      opacity: 1,
      paddingX: 2,
      paddingY: 2,
      text: '65%',
      fontSize: 11,
      fontWeight: 'bold',
      textAlign: 'center',
      textColor: '#ffffff',
      backgroundColor: '#0f172a',
      borderColor: '#475569',
      borderWidth: 1,
      borderStyle: 'solid',
      borderRadius: 999,
      shadow: true,
      progressValue: 65,
      progressColor: '#22c55e',
      actionType: 'none',
    };
  }
  if (type === 'image') {
    return {
      id,
      name: `Image_${index + 1}`,
      type,
      visible: true,
      showInPlay: true,
      zIndex: z,
      anchor: 'center',
      x: 0,
      y: 0,
      width: 140,
      height: 140,
      widthUnit: 'px',
      heightUnit: 'px',
      rotation: 0,
      opacity: 1,
      paddingX: 0,
      paddingY: 0,
      text: 'Image',
      backgroundColor: '#1e293b',
      borderColor: '#475569',
      borderWidth: 1,
      borderStyle: 'dashed',
      borderRadius: 12,
      shadow: false,
      actionType: 'none',
    };
  }
  if (type === 'input') {
    return {
      id,
      name: `Input_${index + 1}`,
      type,
      visible: true,
      showInPlay: true,
      zIndex: z,
      anchor: 'center',
      x: 0,
      y: 40,
      width: 220,
      height: 40,
      widthUnit: 'px',
      heightUnit: 'px',
      rotation: 0,
      opacity: 1,
      paddingX: 12,
      paddingY: 6,
      placeholder: 'พิมพ์ข้อความ...',
      text: '',
      fontSize: 13,
      fontWeight: 'normal',
      textAlign: 'left',
      textColor: '#f8fafc',
      backgroundColor: '#0f172a',
      borderColor: '#38bdf8',
      borderWidth: 1,
      borderStyle: 'solid',
      borderRadius: 10,
      shadow: true,
      actionType: 'emit_event',
      actionEventName: `input_${index + 1}`,
    };
  }
  return {
    id,
    name: `Frame_${index + 1}`,
    type: 'frame',
    visible: true,
    showInPlay: true,
    zIndex: z,
    anchor: 'center',
    x: 0,
    y: 0,
    width: 260,
    height: 160,
    widthUnit: 'px',
    heightUnit: 'px',
    rotation: 0,
    opacity: 0.92,
    paddingX: 12,
    paddingY: 12,
    backgroundColor: '#0f172a',
    borderColor: '#334155',
    borderWidth: 1,
    borderStyle: 'solid',
    borderRadius: 14,
    shadow: true,
    backdropBlur: true,
    actionType: 'none',
  };
}

export function GuiDesigner({ guis, onChange, onNotify }: GuiDesignerProps) {
  const [selectedId, setSelectedId] = useState<string | null>(guis[0]?.id ?? null);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile-land' | 'mobile-port'>('desktop');
  const [showGrid, setShowGrid] = useState(true);
  const [leftOpen, setLeftOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true
  );
  const [rightOpen, setRightOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true
  );
  const [isCompact, setIsCompact] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 900 : false
  );
  const dragStateRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onResize = () => setIsCompact(window.innerWidth < 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const selected = useMemo(
    () => guis.find((g) => g.id === selectedId) ?? null,
    [guis, selectedId]
  );

  const sortedGuis = useMemo(
    () => [...guis].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0)),
    [guis]
  );

  const updateGui = (id: string, patch: Partial<GuiElement>) => {
    onChange(guis.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  };

  const addGui = (type: GuiElementType) => {
    const item = makeDefaultGui(type, guis.length);
    onChange([...guis, item]);
    setSelectedId(item.id);
    if (isCompact) setLeftOpen(false);
    onNotify?.(`เพิ่ม ${item.name} แล้ว`);
  };

  const duplicateSelected = () => {
    if (!selected) return;
    const copy: GuiElement = {
      ...selected,
      id: createId('gui'),
      name: `${selected.name}_copy`,
      x: selected.x + 18,
      y: selected.y + 18,
      zIndex: Math.min(100, (selected.zIndex ?? 10) + 1),
    };
    onChange([...guis, copy]);
    setSelectedId(copy.id);
  };

  const deleteGui = (id: string) => {
    const next = guis.filter((g) => g.id !== id);
    onChange(next);
    if (selectedId === id) setSelectedId(next[0]?.id ?? null);
  };

  const applyTemplate = (preset: 'action_bar' | 'quest_card' | 'speed_btn' | 'banner') => {
    const created: GuiElement[] = [];
    const baseZ = 15 + guis.length;
    if (preset === 'action_bar') {
      created.push({
        ...makeDefaultGui('button', guis.length),
        name: 'Btn_Heal',
        text: '+ ฮีล 25 HP',
        anchor: 'bottom-center',
        x: -95,
        y: -24,
        width: 150,
        height: 44,
        backgroundColor: '#059669',
        backgroundGradientTo: '#10b981',
        borderColor: '#6ee7b7',
        actionType: 'heal',
        actionValue: '25',
        zIndex: baseZ,
      });
      created.push({
        ...makeDefaultGui('button', guis.length + 1),
        name: 'Btn_Respawn',
        text: 'กลับจุดเกิด',
        anchor: 'bottom-center',
        x: 95,
        y: -24,
        width: 150,
        height: 44,
        backgroundColor: '#d97706',
        backgroundGradientTo: '#f59e0b',
        borderColor: '#fcd34d',
        actionType: 'respawn',
        zIndex: baseZ + 1,
      });
    } else if (preset === 'quest_card') {
      created.push({
        ...makeDefaultGui('frame', guis.length),
        name: 'QuestPanel',
        anchor: 'middle-left',
        x: 16,
        y: -40,
        width: 230,
        height: 112,
        backgroundColor: '#0f172a',
        borderColor: '#38bdf8',
        borderWidth: 1,
        borderRadius: 14,
        opacity: 0.9,
        zIndex: baseZ,
      });
      created.push({
        ...makeDefaultGui('label', guis.length + 1),
        name: 'QuestTitle',
        text: 'ภารกิจ: เก็บเหรียญให้ครบ 5 อัน',
        anchor: 'middle-left',
        x: 28,
        y: -66,
        width: 206,
        height: 36,
        fontSize: 12,
        textAlign: 'left',
        backgroundColor: '#0f172a',
        borderStyle: 'none',
        shadow: false,
        opacity: 1,
        zIndex: baseZ + 1,
      });
      created.push({
        ...makeDefaultGui('progressbar', guis.length + 2),
        name: 'QuestProgress',
        anchor: 'middle-left',
        x: 28,
        y: -16,
        width: 206,
        height: 18,
        progressValue: 40,
        progressColor: '#38bdf8',
        text: '2 / 5',
        zIndex: baseZ + 2,
      });
    } else if (preset === 'speed_btn') {
      created.push({
        ...makeDefaultGui('button', guis.length),
        name: 'Btn_Score',
        text: 'รับ +10 คะแนน',
        anchor: 'middle-right',
        x: -18,
        y: 0,
        width: 140,
        height: 48,
        backgroundColor: '#7c3aed',
        backgroundGradientTo: '#a855f7',
        borderColor: '#e9d5ff',
        actionType: 'add_score',
        actionValue: '10',
        zIndex: baseZ,
      });
    } else {
      created.push({
        ...makeDefaultGui('label', guis.length),
        name: 'TopBanner',
        text: 'ยินดีต้อนรับสู่โลกของฉัน!',
        anchor: 'top-center',
        x: 0,
        y: 18,
        width: 300,
        height: 42,
        fontSize: 16,
        backgroundColor: '#111827',
        backgroundGradientTo: '#1e3a8a',
        borderColor: '#60a5fa',
        borderRadius: 999,
        zIndex: baseZ,
      });
    }
    onChange([...guis, ...created]);
    setSelectedId(created[0].id);
    onNotify?.('เพิ่มเทมเพลต GUI แล้ว');
  };

  useEffect(() => {
    const onMove = (ev: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      const dx = Math.round(ev.clientX - ds.startX);
      const dy = Math.round(ev.clientY - ds.startY);
      if (ds.mode === 'move') {
        updateGui(ds.id, { x: ds.origX + dx, y: ds.origY + dy });
      } else {
        updateGui(ds.id, {
          width: Math.max(24, ds.origW + dx),
          height: Math.max(18, ds.origH + dy),
        });
      }
    };
    const onUp = () => {
      dragStateRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  });

  const handleImageUpload = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file || !selected) return;
    if (file.size > 140_000) {
      onNotify?.('รูปภาพใหญ่เกินไป (จำกัดไม่เกิน 140 KB)');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateGui(selected.id, { imageUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const stageClass =
    previewMode === 'mobile-port'
      ? 'w-[340px] h-[600px]'
      : previewMode === 'mobile-land'
      ? 'w-[660px] h-[340px]'
      : 'w-full h-full max-w-[1040px] max-h-[600px]';

  return (
    <div className="flex-1 min-h-0 flex relative bg-[#0f1217] text-slate-100 overflow-hidden select-none">
      <input
        ref={imgInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleImageUpload}
      />

      {isCompact && (leftOpen || rightOpen) && (
        <div
          className="absolute inset-0 z-20 bg-black/50"
          onClick={() => {
            setLeftOpen(false);
            setRightOpen(false);
          }}
        />
      )}

      {/* Left Palette & Layer List */}
      {leftOpen && (
        <aside
          className={`${
            isCompact
              ? 'absolute inset-y-0 left-0 z-30 w-[min(256px,82vw)] shadow-2xl'
              : 'w-60 shrink-0'
          } flex flex-col bg-[#151820] border-r border-[#262c38] text-xs overflow-hidden`}
        >
          <div className="px-3 py-2 bg-[#1a1e28] border-b border-[#262c38] flex items-center justify-between font-semibold">
            <span className="flex items-center gap-1.5 text-sky-300">
              <LayoutTemplate className="w-4 h-4" />
              เครื่องมือ GUIs
            </span>
            <button
              type="button"
              onClick={() => setLeftOpen(false)}
              className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          <div className="p-2.5 border-b border-[#232936] space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              เพิ่มองค์ประกอบ
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'frame', label: 'Frame', icon: Square },
                  { id: 'button', label: 'Button', icon: MousePointerClick },
                  { id: 'label', label: 'Label', icon: Type },
                  { id: 'progressbar', label: 'Bar', icon: SlidersHorizontal },
                  { id: 'image', label: 'Image', icon: ImageIcon },
                  { id: 'input', label: 'Input', icon: TextCursorInput },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => addGui(item.id)}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded bg-[#202530] hover:bg-sky-600/25 border border-[#2d3545] hover:border-sky-500/50 text-[11px] text-slate-200 cursor-pointer transition-colors"
                  >
                    <Icon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 pt-1">
              เทมเพลตสำเร็จรูป
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => applyTemplate('action_bar')}
                className="px-2 py-1 rounded bg-[#1d222c] hover:bg-[#2a3140] text-[10px] text-amber-200 border border-[#2f3747] cursor-pointer"
              >
                ปุ่มฮีล/เกิดใหม่
              </button>
              <button
                type="button"
                onClick={() => applyTemplate('quest_card')}
                className="px-2 py-1 rounded bg-[#1d222c] hover:bg-[#2a3140] text-[10px] text-amber-200 border border-[#2f3747] cursor-pointer"
              >
                การ์ดภารกิจ
              </button>
              <button
                type="button"
                onClick={() => applyTemplate('speed_btn')}
                className="px-2 py-1 rounded bg-[#1d222c] hover:bg-[#2a3140] text-[10px] text-amber-200 border border-[#2f3747] cursor-pointer"
              >
                ปุ่มรับคะแนน
              </button>
              <button
                type="button"
                onClick={() => applyTemplate('banner')}
                className="px-2 py-1 rounded bg-[#1d222c] hover:bg-[#2a3140] text-[10px] text-amber-200 border border-[#2f3747] cursor-pointer"
              >
                แบนเนอร์บน
              </button>
            </div>
          </div>

          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400 bg-[#12151c] border-b border-[#232936]">
            เลเยอร์ ({guis.length})
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-[#1f2430]">
            {guis.length === 0 ? (
              <div className="p-4 text-[11px] text-slate-500 text-center">
                ยังไม่มี GUI กดเพิ่มด้านบนเพื่อสร้างปุ่มหรือกรอบ UI
              </div>
            ) : (
              [...sortedGuis].reverse().map((g) => {
                const isSel = g.id === selectedId;
                return (
                  <div
                    key={g.id}
                    onClick={() => setSelectedId(g.id)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 cursor-pointer transition-colors ${
                      isSel ? 'bg-sky-600/20 text-sky-200' : 'hover:bg-[#1e232e] text-slate-300'
                    }`}
                  >
                    <span className="text-[9px] font-mono px-1 rounded bg-black/30 text-slate-400 uppercase shrink-0">
                      {g.type.slice(0, 3)}
                    </span>
                    <span className="flex-1 truncate text-[11px]">{g.name}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateGui(g.id, { visible: !g.visible });
                      }}
                      className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {g.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 text-rose-400" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteGui(g.id);
                      }}
                      className="p-0.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Center Interactive GUI Canvas */}
      <main className="flex-1 min-w-0 flex flex-col bg-[#0c0e13]">
        <div className="h-10 shrink-0 px-2.5 flex items-center justify-between gap-2 bg-[#14171f] border-b border-[#232936] text-[11px] overflow-x-auto whitespace-nowrap">
          <div className="flex items-center gap-1 shrink-0">
            {(!leftOpen || isCompact) && (
              <button
                type="button"
                onClick={() => {
                  if (isCompact) setRightOpen(false);
                  setLeftOpen(true);
                }}
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#202530] text-slate-200 hover:bg-[#2a3140] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เครื่องมือ</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPreviewMode('desktop')}
              className={`flex items-center gap-1 px-2 py-1 rounded cursor-pointer ${
                previewMode === 'desktop' ? 'bg-sky-600/30 text-sky-200' : 'text-slate-400 hover:bg-[#202530]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">PC</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('mobile-land')}
              className={`flex items-center gap-1 px-2 py-1 rounded cursor-pointer ${
                previewMode === 'mobile-land' ? 'bg-sky-600/30 text-sky-200' : 'text-slate-400 hover:bg-[#202530]'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 rotate-90" />
              <span className="hidden sm:inline">แนวนอน</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('mobile-port')}
              className={`flex items-center gap-1 px-2 py-1 rounded cursor-pointer ${
                previewMode === 'mobile-port' ? 'bg-sky-600/30 text-sky-200' : 'text-slate-400 hover:bg-[#202530]'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">แนวตั้ง</span>
            </button>
            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className={`px-2 py-1 rounded cursor-pointer ${
                showGrid ? 'bg-slate-700/60 text-white' : 'text-slate-400 hover:bg-[#202530]'
              }`}
            >
              Grid
            </button>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[10px] text-slate-400 hidden md:inline">
              ลากย้ายตำแหน่ง · ลากมุมขวาล่างเพื่อปรับขนาด
            </span>
            {(!rightOpen || isCompact) && (
              <button
                type="button"
                onClick={() => {
                  if (isCompact) setLeftOpen(false);
                  setRightOpen(true);
                }}
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#202530] text-slate-200 hover:bg-[#2a3140] cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>ตั้งค่า</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 flex items-center justify-center p-3 sm:p-5 overflow-auto">
          <div
            onPointerDown={() => setSelectedId(null)}
            className={`relative ${stageClass} max-w-full max-h-full rounded-xl border border-[#2f3748] bg-gradient-to-b from-[#1e293b] via-[#0f172a] to-[#090d16] shadow-2xl overflow-hidden`}
          >
            {showGrid && (
              <>
                <div
                  className="pointer-events-none absolute inset-0 opacity-20"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, #475569 1px, transparent 1px), linear-gradient(to bottom, #475569 1px, transparent 1px)',
                    backgroundSize: '32px 32px',
                  }}
                />
                <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-sky-400/25" />
                <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-sky-400/25" />
              </>
            )}

            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] font-medium text-slate-500/40">
              หน้าจอจำลองในเกม (ScreenGui)
            </div>

            {sortedGuis.map((el) => {
              if (!el.visible) return null;
              const isSel = el.id === selectedId;
              const style = computeGuiPositionStyle(el);
              return (
                <div
                  key={el.id}
                  style={style}
                  onPointerDown={(ev) => {
                    ev.stopPropagation();
                    setSelectedId(el.id);
                    dragStateRef.current = {
                      id: el.id,
                      mode: 'move',
                      startX: ev.clientX,
                      startY: ev.clientY,
                      origX: el.x,
                      origY: el.y,
                      origW: el.width,
                      origH: el.height,
                    };
                  }}
                  className={`flex items-center cursor-move transition-shadow ${
                    el.textAlign === 'left'
                      ? 'justify-start'
                      : el.textAlign === 'right'
                      ? 'justify-end'
                      : 'justify-center'
                  } ${isSel ? 'ring-2 ring-sky-400 ring-offset-1 ring-offset-transparent' : ''}`}
                >
                  {el.type === 'progressbar' ? (
                    <div className="relative w-full h-full overflow-hidden rounded-[inherit] flex items-center justify-center">
                      <div
                        className="absolute inset-y-0 left-0 transition-all"
                        style={{
                          width: `${Math.max(0, Math.min(100, el.progressValue ?? 65))}%`,
                          backgroundColor: el.progressColor || '#22c55e',
                        }}
                      />
                      <span className="relative z-10 truncate px-1">{el.text || `${el.progressValue ?? 65}%`}</span>
                    </div>
                  ) : el.type === 'image' ? (
                    el.imageUrl ? (
                      <img
                        src={el.imageUrl}
                        alt={el.name}
                        draggable={false}
                        className="w-full h-full object-cover rounded-[inherit] pointer-events-none"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-slate-400 pointer-events-none">
                        <ImageIcon className="w-5 h-5" />
                        <span className="text-[10px]">Image</span>
                      </div>
                    )
                  ) : el.type === 'input' ? (
                    <span className="truncate opacity-70 pointer-events-none w-full">
                      {el.text || el.placeholder || 'พิมพ์ข้อความ...'}
                    </span>
                  ) : (
                    <span className="truncate pointer-events-none w-full">{el.text ?? ''}</span>
                  )}

                  {isSel && (
                    <div
                      onPointerDown={(ev) => {
                        ev.stopPropagation();
                        dragStateRef.current = {
                          id: el.id,
                          mode: 'resize',
                          startX: ev.clientX,
                          startY: ev.clientY,
                          origX: el.x,
                          origY: el.y,
                          origW: el.width,
                          origH: el.height,
                        };
                      }}
                      title="ลากเพื่อปรับขนาด"
                      className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-sky-400 border border-slate-950 cursor-nwse-resize"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </main>

      {/* Right Detailed Property Inspector */}
      {rightOpen && (
        <aside
          className={`${
            isCompact
              ? 'absolute inset-y-0 right-0 z-30 w-[min(290px,88vw)] shadow-2xl'
              : 'w-[288px] shrink-0'
          } flex flex-col bg-[#151820] border-l border-[#262c38] text-xs overflow-hidden`}
        >
          <div className="px-3 py-2 bg-[#1a1e28] border-b border-[#262c38] flex items-center justify-between font-semibold">
            <span className="text-slate-200">คุณสมบัติ GUI</span>
            <button
              type="button"
              onClick={() => setRightOpen(false)}
              className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {!selected ? (
            <div className="flex-1 flex items-center justify-center p-4 text-center text-slate-500 text-xs">
              คลิกเลือกองค์ประกอบ GUI บนหน้าจอหรือแถบซ้ายเพื่อปรับรายละเอียด
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
              {/* Identity & Layer Controls */}
              <div className="space-y-2 rounded-lg bg-[#10131a] border border-[#252c3a] p-2.5">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={selected.name}
                    onChange={(e) => updateGui(selected.id, { name: e.target.value.slice(0, 48) })}
                    className="flex-1 min-w-0 bg-[#181c26] border border-[#2f3747] rounded px-2 py-1 text-slate-100 outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    onClick={duplicateSelected}
                    title="ทำสำเนา"
                    className="p-1.5 rounded bg-[#202634] hover:bg-[#2a3142] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteGui(selected.id)}
                    title="ลบ"
                    className="p-1.5 rounded bg-[#202634] hover:bg-rose-900/60 text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selected.visible}
                      onChange={(e) => updateGui(selected.id, { visible: e.target.checked })}
                      className="accent-sky-500"
                    />
                    <span>แสดงผล</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selected.showInPlay !== false}
                      onChange={(e) => updateGui(selected.id, { showInPlay: e.target.checked })}
                      className="accent-sky-500"
                    />
                    <span>โชว์ตอนเล่นเกม</span>
                  </label>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-400 w-12">Z-Index</span>
                  <button
                    type="button"
                    onClick={() => updateGui(selected.id, { zIndex: Math.max(0, (selected.zIndex ?? 10) - 1) })}
                    className="p-1 rounded bg-[#202634] hover:bg-[#2c3344] cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <input
                    type="number"
                    value={selected.zIndex ?? 10}
                    onChange={(e) => updateGui(selected.id, { zIndex: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                    className="w-16 bg-[#181c26] border border-[#2f3747] rounded px-1.5 py-0.5 text-center font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => updateGui(selected.id, { zIndex: Math.min(100, (selected.zIndex ?? 10) + 1) })}
                    className="p-1 rounded bg-[#202634] hover:bg-[#2c3344] cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Anchor & Position */}
              <div className="space-y-2 rounded-lg bg-[#10131a] border border-[#252c3a] p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-sky-300">
                  ตำแหน่ง &amp; ขนาด (Anchor / Layout)
                </div>
                <div className="grid grid-cols-3 gap-1 w-32">
                  {ANCHOR_GRID.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => updateGui(selected.id, { anchor: a.id, x: 0, y: 0 })}
                      className={`py-1 rounded text-[9px] font-mono cursor-pointer border ${
                        selected.anchor === a.id
                          ? 'bg-sky-600 text-white border-sky-300'
                          : 'bg-[#1a1f2a] text-slate-400 border-[#2d3545] hover:bg-[#252c3b]'
                      }`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Offset X (px)</span>
                    <input
                      type="number"
                      value={selected.x}
                      onChange={(e) => updateGui(selected.id, { x: Number(e.target.value) || 0 })}
                      className="w-full bg-[#181c26] border border-[#2f3747] rounded px-2 py-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Offset Y (px)</span>
                    <input
                      type="number"
                      value={selected.y}
                      onChange={(e) => updateGui(selected.id, { y: Number(e.target.value) || 0 })}
                      className="w-full bg-[#181c26] border border-[#2f3747] rounded px-2 py-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">กว้าง ({selected.widthUnit || 'px'})</span>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        value={selected.width}
                        onChange={(e) => updateGui(selected.id, { width: Math.max(1, Number(e.target.value) || 1) })}
                        className="w-full min-w-0 bg-[#181c26] border border-[#2f3747] rounded px-1.5 py-1 font-mono"
                      />
                      <select
                        value={selected.widthUnit || 'px'}
                        onChange={(e) => updateGui(selected.id, { widthUnit: e.target.value === '%' ? '%' : 'px' })}
                        className="bg-[#181c26] border border-[#2f3747] rounded px-1 text-[10px]"
                      >
                        <option value="px">px</option>
                        <option value="%">%</option>
                      </select>
                    </div>
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">สูง ({selected.heightUnit || 'px'})</span>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        value={selected.height}
                        onChange={(e) => updateGui(selected.id, { height: Math.max(1, Number(e.target.value) || 1) })}
                        className="w-full min-w-0 bg-[#181c26] border border-[#2f3747] rounded px-1.5 py-1 font-mono"
                      />
                      <select
                        value={selected.heightUnit || 'px'}
                        onChange={(e) => updateGui(selected.id, { heightUnit: e.target.value === '%' ? '%' : 'px' })}
                        className="bg-[#181c26] border border-[#2f3747] rounded px-1 text-[10px]"
                      >
                        <option value="px">px</option>
                        <option value="%">%</option>
                      </select>
                    </div>
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Padding X</span>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={selected.paddingX ?? 10}
                      onChange={(e) => updateGui(selected.id, { paddingX: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full bg-[#181c26] border border-[#2f3747] rounded px-2 py-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Padding Y</span>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={selected.paddingY ?? 6}
                      onChange={(e) => updateGui(selected.id, { paddingY: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full bg-[#181c26] border border-[#2f3747] rounded px-2 py-1 font-mono"
                    />
                  </label>
                </div>
                <label className="block space-y-0.5 text-[11px]">
                  <span className="flex justify-between text-slate-400">
                    <span>หมุน (Rotation)</span>
                    <span className="font-mono">{selected.rotation ?? 0}°</span>
                  </span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={selected.rotation ?? 0}
                    onChange={(e) => updateGui(selected.id, { rotation: Number(e.target.value) })}
                    className="w-full accent-sky-500"
                  />
                </label>
                <label className="block space-y-0.5 text-[11px]">
                  <span className="flex justify-between text-slate-400">
                    <span>ความโปร่งแสง (Opacity)</span>
                    <span className="font-mono">{Math.round((selected.opacity ?? 1) * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={selected.opacity ?? 1}
                    onChange={(e) => updateGui(selected.id, { opacity: Number(e.target.value) })}
                    className="w-full accent-sky-500"
                  />
                </label>
              </div>

              {/* Content & Typography */}
              <div className="space-y-2 rounded-lg bg-[#10131a] border border-[#252c3a] p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                  ข้อความ &amp; เนื้อหา
                </div>
                {selected.type === 'image' ? (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      placeholder="https://... หรืออัปโหลดรูปด้านล่าง"
                      value={selected.imageUrl?.startsWith('data:') ? '(รูปที่อัปโหลด)' : selected.imageUrl || ''}
                      onChange={(e) => updateGui(selected.id, { imageUrl: e.target.value.trim() || undefined })}
                      className="w-full bg-[#181c26] border border-[#2f3747] rounded px-2 py-1 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => imgInputRef.current?.click()}
                      className="w-full py-1.5 rounded bg-sky-600/25 hover:bg-sky-600/40 border border-sky-500/40 text-sky-200 cursor-pointer"
                    >
                      อัปโหลดรูปภาพ (&le;140KB)
                    </button>
                  </div>
                ) : (
                  <input
                    type="text"
                    placeholder="ข้อความที่แสดง"
                    value={selected.text || ''}
                    onChange={(e) => updateGui(selected.id, { text: e.target.value.slice(0, 200) })}
                    className="w-full bg-[#181c26] border border-[#2f3747] rounded px-2 py-1 text-slate-100"
                  />
                )}
                {selected.type === 'input' && (
                  <input
                    type="text"
                    placeholder="Placeholder..."
                    value={selected.placeholder || ''}
                    onChange={(e) => updateGui(selected.id, { placeholder: e.target.value.slice(0, 80) })}
                    className="w-full bg-[#181c26] border border-[#2f3747] rounded px-2 py-1 text-slate-300"
                  />
                )}
                {selected.type === 'progressbar' && (
                  <div className="space-y-1.5">
                    <label className="block text-[11px]">
                      <span className="flex justify-between text-slate-400">
                        <span>ค่าหลอด (%)</span>
                        <span className="font-mono">{selected.progressValue ?? 65}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={selected.progressValue ?? 65}
                        onChange={(e) => updateGui(selected.id, { progressValue: Number(e.target.value) })}
                        className="w-full accent-emerald-500"
                      />
                    </label>
                    <label className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">สีแถบความคืบหน้า</span>
                      <input
                        type="color"
                        value={selected.progressColor || '#22c55e'}
                        onChange={(e) => updateGui(selected.id, { progressColor: e.target.value })}
                        className="w-8 h-6 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <label className="space-y-0.5">
                    <span className="text-slate-400">ขนาดฟอนต์</span>
                    <input
                      type="number"
                      min={8}
                      max={96}
                      value={selected.fontSize ?? 14}
                      onChange={(e) => updateGui(selected.id, { fontSize: Math.max(8, Math.min(96, Number(e.target.value) || 14)) })}
                      className="w-full bg-[#181c26] border border-[#2f3747] rounded px-2 py-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">น้ำหนักตัวอักษร</span>
                    <select
                      value={selected.fontWeight || 'semibold'}
                      onChange={(e) => updateGui(selected.id, { fontWeight: e.target.value as GuiElement['fontWeight'] })}
                      className="w-full bg-[#181c26] border border-[#2f3747] rounded px-1.5 py-1"
                    >
                      <option value="normal">Normal</option>
                      <option value="medium">Medium</option>
                      <option value="semibold">SemiBold</option>
                      <option value="bold">Bold</option>
                      <option value="extrabold">ExtraBold</option>
                    </select>
                  </label>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex gap-1">
                    {(['left', 'center', 'right'] as const).map((al) => (
                      <button
                        key={al}
                        type="button"
                        onClick={() => updateGui(selected.id, { textAlign: al })}
                        className={`px-2 py-1 rounded text-[10px] capitalize cursor-pointer ${
                          (selected.textAlign || 'center') === al
                            ? 'bg-sky-600 text-white'
                            : 'bg-[#1a1f2a] text-slate-400 hover:bg-[#242b3a]'
                        }`}
                      >
                        {al}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-1.5">
                    <span className="text-slate-400">สี</span>
                    <input
                      type="color"
                      value={selected.textColor || '#ffffff'}
                      onChange={(e) => updateGui(selected.id, { textColor: e.target.value })}
                      className="w-7 h-6 bg-transparent cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* Appearance / Styling */}
              <div className="space-y-2 rounded-lg bg-[#10131a] border border-[#252c3a] p-2.5 text-[11px]">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-violet-300">
                  สี พื้นหลัง ขอบ และเอฟเฟกต์
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center justify-between bg-[#181c26] px-2 py-1 rounded border border-[#2a3142]">
                    <span className="text-slate-400">พื้นหลัง</span>
                    <input
                      type="color"
                      value={selected.backgroundColor || '#1e293b'}
                      onChange={(e) => updateGui(selected.id, { backgroundColor: e.target.value })}
                      className="w-6 h-5 bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between bg-[#181c26] px-2 py-1 rounded border border-[#2a3142]">
                    <span className="text-slate-400">ไล่สี</span>
                    <input
                      type="color"
                      value={selected.backgroundGradientTo || selected.backgroundColor || '#3b82f6'}
                      onChange={(e) => updateGui(selected.id, { backgroundGradientTo: e.target.value })}
                      className="w-6 h-5 bg-transparent cursor-pointer"
                    />
                  </label>
                </div>
                {selected.backgroundGradientTo && (
                  <button
                    type="button"
                    onClick={() => updateGui(selected.id, { backgroundGradientTo: undefined })}
                    className="text-[10px] text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    × ลบการไล่สี
                  </button>
                )}
                <div className="grid grid-cols-3 gap-1.5">
                  <label className="space-y-0.5">
                    <span className="text-slate-400 text-[10px]">ขอบ (px)</span>
                    <input
                      type="number"
                      min={0}
                      max={16}
                      value={selected.borderWidth ?? 1}
                      onChange={(e) => updateGui(selected.id, { borderWidth: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full bg-[#181c26] border border-[#2f3747] rounded px-1.5 py-1 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400 text-[10px]">สไตล์</span>
                    <select
                      value={selected.borderStyle || 'solid'}
                      onChange={(e) => updateGui(selected.id, { borderStyle: e.target.value as GuiElement['borderStyle'] })}
                      className="w-full bg-[#181c26] border border-[#2f3747] rounded px-1 py-1 text-[10px]"
                    >
                      <option value="solid">ทึบ</option>
                      <option value="dashed">เส้นประ</option>
                      <option value="dotted">จุด</option>
                      <option value="none">ไม่มี</option>
                    </select>
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400 text-[10px]">สีขอบ</span>
                    <input
                      type="color"
                      value={selected.borderColor || '#475569'}
                      onChange={(e) => updateGui(selected.id, { borderColor: e.target.value })}
                      className="w-full h-7 bg-[#181c26] rounded cursor-pointer"
                    />
                  </label>
                </div>
                <label className="block space-y-0.5">
                  <span className="flex justify-between text-slate-400">
                    <span>ความโค้งมุม (Radius)</span>
                    <span className="font-mono">{selected.borderRadius ?? 10}px</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={64}
                    value={Math.min(64, selected.borderRadius ?? 10)}
                    onChange={(e) => updateGui(selected.id, { borderRadius: Number(e.target.value) })}
                    className="w-full accent-violet-500"
                  />
                </label>
                <div className="flex items-center justify-between pt-0.5">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selected.shadow)}
                      onChange={(e) => updateGui(selected.id, { shadow: e.target.checked })}
                      className="accent-violet-500"
                    />
                    <span>เงา</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selected.backdropBlur)}
                      onChange={(e) => updateGui(selected.id, { backdropBlur: e.target.checked })}
                      className="accent-violet-500"
                    />
                    <span>เบลอพื้นหลัง</span>
                  </label>
                </div>
                {selected.type === 'button' && (
                  <label className="flex items-center justify-between bg-[#181c26] px-2 py-1 rounded border border-[#2a3142]">
                    <span className="text-slate-400">สีตอนชี้เมาส์ (Hover)</span>
                    <input
                      type="color"
                      value={selected.hoverColor || '#1d4ed8'}
                      onChange={(e) => updateGui(selected.id, { hoverColor: e.target.value })}
                      className="w-6 h-5 bg-transparent cursor-pointer"
                    />
                  </label>
                )}
              </div>

              {/* Action Binding */}
              {(selected.type === 'button' || selected.type === 'input') && (
                <div className="space-y-2 rounded-lg bg-[#10131a] border border-[#252c3a] p-2.5 text-[11px]">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                    คำสั่งเมื่อกดปุ่ม (Action)
                  </div>
                  <select
                    value={selected.actionType || 'none'}
                    onChange={(e) => updateGui(selected.id, { actionType: e.target.value as GuiActionType })}
                    className="w-full bg-[#181c26] border border-[#2f3747] rounded px-2 py-1.5"
                  >
                    {ACTION_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {selected.actionType === 'emit_event' && (
                    <label className="block space-y-0.5">
                      <span className="text-slate-400 text-[10px]">ชื่อ Event (รับในสคริปต์ด้วย Events.on('guiClick', ...))</span>
                      <input
                        type="text"
                        value={selected.actionEventName || ''}
                        onChange={(e) => updateGui(selected.id, { actionEventName: e.target.value.slice(0, 48) })}
                        placeholder="เช่น open_shop"
                        className="w-full bg-[#181c26] border border-[#2f3747] rounded px-2 py-1 font-mono"
                      />
                    </label>
                  )}
                  {(selected.actionType === 'notify' ||
                    selected.actionType === 'add_score' ||
                    selected.actionType === 'heal' ||
                    selected.actionType === 'damage' ||
                    selected.actionType === 'play_sound') && (
                    <label className="block space-y-0.5">
                      <span className="text-slate-400 text-[10px]">
                        {selected.actionType === 'notify'
                          ? 'ข้อความแจ้งเตือน'
                          : selected.actionType === 'play_sound'
                          ? 'ชื่อเสียง (collect_chime / jump / ui_click)'
                          : 'จำนวน'}
                      </span>
                      <input
                        type="text"
                        value={selected.actionValue || ''}
                        onChange={(e) => updateGui(selected.id, { actionValue: e.target.value.slice(0, 120) })}
                        className="w-full bg-[#181c26] border border-[#2f3747] rounded px-2 py-1 font-mono"
                      />
                    </label>
                  )}
                  {selected.actionType === 'toggle_gui' && (
                    <label className="block space-y-0.5">
                      <span className="text-slate-400 text-[10px]">เลือก GUI ที่จะสลับเปิด/ปิด</span>
                      <select
                        value={selected.actionTargetGuiId || ''}
                        onChange={(e) => updateGui(selected.id, { actionTargetGuiId: e.target.value })}
                        className="w-full bg-[#181c26] border border-[#2f3747] rounded px-2 py-1"
                      >
                        <option value="">-- เลือก --</option>
                        {guis
                          .filter((other) => other.id !== selected.id)
                          .map((other) => (
                            <option key={other.id} value={other.id}>
                              {other.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                </div>
              )}
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
