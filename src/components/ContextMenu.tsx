import {
  Anchor,
  Box,
  Clipboard,
  Code2,
  Copy,
  Crosshair,
  Flame,
  ImagePlus,
  Layers,
  Lock,
  Music,
  Palette,
  Shield,
  Sparkles,
  Trash2,
  Unlock,
  Waves,
  Workflow,
  ChevronRight,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BUILTIN_SOUND_CATALOG, BUILTIN_TEXTURE_NUMERIC_IDS } from '../engine/assetIds.ts';
import { playBuiltinPreset } from '../engine/soundEngine.ts';
import { TEXTURE_LIBRARY } from '../engine/textureLibrary.ts';
import type { DecalFace, PartEffectType, SceneObject } from '../engine/types.ts';

interface ContextMenuProps {
  object: SceneObject | null;
  x: number;
  y: number;
  hasClipboard: boolean;
  onClose: () => void;
  onFocus: (id: string) => void;
  onDuplicate: (id: string) => void;
  onCopy: (id: string) => void;
  onPaste: () => void;
  onDelete: (id: string) => void;
  onUpdate: (id: string, patch: Partial<SceneObject>) => void;
  onApplyTextureByInput: (id: string, input: string) => void;
  onAddDecalByInput: (id: string, face: DecalFace, input: string) => void;
  onAddSoundByInput: (id: string, input: string) => void;
  onAddEffect: (id: string, effectType: PartEffectType) => void;
  onLinkToNode: (obj: SceneObject) => void;
  onAddScript: (obj: SceneObject) => void;
  onQuickAdd?: (type: 'block' | 'sphere' | 'light' | 'spawn') => void;
}

type SubMenu = 'none' | 'texture' | 'decal' | 'sound' | 'effect';

const EFFECT_CHOICES: Array<{ type: PartEffectType; label: string; desc: string }> = [
  { type: 'particle', label: 'ParticleEmitter', desc: 'ละอองอนุภาคลอยขึ้นต่อเนื่อง' },
  { type: 'volumetric_cone', label: 'Volumetric Beam', desc: 'ลำแสง Volumetrics ทะลุอากาศ' },
  { type: 'fire', label: 'Fire (เปลวไฟ)', desc: 'อนุภาคไฟเรืองแสงสีส้ม-ทอง' },
  { type: 'smoke', label: 'Smoke (ควันฟุ้ง)', desc: 'กลุ่มควันลอยตัวละเอียด' },
  { type: 'sparkles', label: 'Sparkles (ประกายดาว)', desc: 'ประกายแสงระยิบระยับ' },
  { type: 'beam', label: 'Energy Beam', desc: 'ลำแสงสว่างพาดผ่านพาร์ท' },
  { type: 'highlight', label: 'Highlight Rim', desc: 'เรืองขอบพาร์ทสไตล์ Studio' },
];

const FACES: Array<{ id: DecalFace; label: string }> = [
  { id: 'front', label: 'ด้านหน้า (Front)' },
  { id: 'back', label: 'ด้านหลัง (Back)' },
  { id: 'top', label: 'ด้านบน (Top)' },
  { id: 'bottom', label: 'ด้านล่าง (Bottom)' },
  { id: 'left', label: 'ซ้าย (Left)' },
  { id: 'right', label: 'ขวา (Right)' },
];

export function ContextMenu({
  object,
  x,
  y,
  hasClipboard,
  onClose,
  onFocus,
  onDuplicate,
  onCopy,
  onPaste,
  onDelete,
  onUpdate,
  onApplyTextureByInput,
  onAddDecalByInput,
  onAddSoundByInput,
  onAddEffect,
  onLinkToNode,
  onAddScript,
  onQuickAdd,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [subMenu, setSubMenu] = useState<SubMenu>('none');
  const [texInput, setTexInput] = useState('');
  const [decalFace, setDecalFace] = useState<DecalFace>('front');
  const [decalInput, setDecalInput] = useState('');
  const [soundInput, setSoundInput] = useState('');

  useEffect(() => {
    const handlePointerDown = (ev: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        onClose();
      }
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const pos = useMemo(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const menuW = subMenu !== 'none' ? 320 : 256;
    const menuH = 440;
    return {
      left: Math.max(8, Math.min(x, vw - menuW - 8)),
      top: Math.max(8, Math.min(y, vh - Math.min(menuH, vh - 24))),
    };
  }, [x, y, subMenu]);

  if (!object) {
    if (!hasClipboard && !onQuickAdd) return null;
    return (
      <div
        ref={menuRef}
        style={{ left: pos.left, top: pos.top }}
        onContextMenu={(e) => e.preventDefault()}
        className="fixed z-[120] w-[236px] rounded-lg bg-[#14171d] border border-[#2d3544] shadow-2xl text-xs text-slate-200 select-none py-1.5 px-1.5 space-y-0.5"
      >
        <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-sky-400 border-b border-[#252b38] mb-1">
          Studio Actions
        </div>
        {hasClipboard && (
          <button
            type="button"
            onClick={() => {
              onPaste();
              onClose();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer text-sky-200"
          >
            <Clipboard className="w-3.5 h-3.5" />
            <span>วางวัตถุ (Paste)</span>
          </button>
        )}
        {onQuickAdd && (
          <>
            <button
              type="button"
              onClick={() => {
                onQuickAdd('block');
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer"
            >
              <Box className="w-3.5 h-3.5 text-sky-400" />
              <span>+ เพิ่ม Part (Block)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onQuickAdd('sphere');
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>+ เพิ่ม Sphere</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onQuickAdd('light');
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              <span>+ เพิ่ม Light (แสง)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onQuickAdd('spawn');
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
              <span>+ เพิ่มจุดเกิด (Spawn)</span>
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div
      ref={menuRef}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[120] w-[260px] sm:w-[276px] max-h-[82vh] overflow-y-auto rounded-lg bg-[#14171d] border border-[#2d3544] shadow-2xl text-xs text-slate-200 select-none"
    >
      {/* Target Object Header */}
      <div className="px-3 py-2 border-b border-[#252b38] bg-[#191d26] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Box className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="font-semibold text-slate-100 truncate">{object.name}</span>
        </div>
        <span className="text-[10px] font-mono-num text-slate-400 shrink-0">{object.type}</span>
      </div>

      {/* Submenu Drawer View when opened */}
      {subMenu !== 'none' ? (
        <div className="p-2.5 space-y-2.5">
          <button
            type="button"
            onClick={() => setSubMenu('none')}
            className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded bg-[#1d222d] hover:bg-[#272e3d] text-[11px] font-medium text-sky-300 cursor-pointer"
          >
            <span>← กลับเมนูหลัก ({object.name})</span>
          </button>

          {subMenu === 'texture' && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-200">เพิ่ม / เปลี่ยนเทกเจอร์ (Texture ID)</div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!texInput.trim()) return;
                  onApplyTextureByInput(object.id, texInput.trim());
                  onClose();
                }}
                className="flex gap-1"
              >
                <input
                  type="text"
                  value={texInput}
                  onChange={(e) => setTexInput(e.target.value)}
                  placeholder="ID 100001..100012 หรือชื่อ"
                  className="flex-1 min-w-0 bg-[#0e1117] border border-[#2d3544] rounded px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-[11px] font-semibold text-white cursor-pointer"
                >
                  ใช้
                </button>
              </form>
              <div className="grid grid-cols-3 gap-1 max-h-48 overflow-y-auto pr-0.5">
                {TEXTURE_LIBRARY.filter((tx) => tx.id !== 'none').map((tx) => (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => {
                      onApplyTextureByInput(object.id, tx.id);
                      onClose();
                    }}
                    className="p-1.5 rounded bg-[#1c2029] hover:bg-sky-600/20 border border-[#282e3a] text-left cursor-pointer"
                  >
                    <div className="text-[10px] font-medium text-slate-100 truncate">{tx.id}</div>
                    <div className="text-[9px] font-mono-num text-slate-400">
                      #{BUILTIN_TEXTURE_NUMERIC_IDS[tx.id]}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {subMenu === 'decal' && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-200">แปะภาพ 3D บนผิวพาร์ท (Decal)</div>
              <label className="block space-y-1 text-[10px] text-slate-400">
                <span>เลือกด้านของพาร์ท</span>
                <select
                  value={decalFace}
                  onChange={(e) => setDecalFace(e.target.value as DecalFace)}
                  className="w-full bg-[#0e1117] border border-[#2d3544] rounded px-2 py-1 text-[11px] text-slate-100 outline-none"
                >
                  {FACES.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!decalInput.trim()) return;
                  onAddDecalByInput(object.id, decalFace, decalInput.trim());
                  onClose();
                }}
                className="flex gap-1"
              >
                <input
                  type="text"
                  value={decalInput}
                  onChange={(e) => setDecalInput(e.target.value)}
                  placeholder="Asset ID 200001+ / 100001+"
                  className="flex-1 min-w-0 bg-[#0e1117] border border-[#2d3544] rounded px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-[11px] font-semibold text-white cursor-pointer"
                >
                  แปะภาพ
                </button>
              </form>
              <div className="text-[10px] text-slate-400">หรือเลือกลายสำเร็จรูปด่วน:</div>
              <div className="grid grid-cols-3 gap-1">
                {['neon_grid', 'marble', 'brick', 'wood', 'metal', 'glass'].map((texKey) => (
                  <button
                    key={texKey}
                    type="button"
                    onClick={() => {
                      onAddDecalByInput(object.id, decalFace, texKey);
                      onClose();
                    }}
                    className="py-1 px-1.5 rounded bg-[#1c2029] hover:bg-sky-600/20 border border-[#282e3a] text-[10px] text-slate-200 truncate cursor-pointer"
                  >
                    {texKey}
                  </button>
                ))}
              </div>
            </div>
          )}

          {subMenu === 'sound' && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-200">เพิ่มเสียงลงในพาร์ท (Sound)</div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!soundInput.trim()) return;
                  onAddSoundByInput(object.id, soundInput.trim());
                  onClose();
                }}
                className="flex gap-1"
              >
                <input
                  type="text"
                  value={soundInput}
                  onChange={(e) => setSoundInput(e.target.value)}
                  placeholder="Sound ID 101001..101012 / 200001+"
                  className="flex-1 min-w-0 bg-[#0e1117] border border-[#2d3544] rounded px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-emerald-400"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white cursor-pointer"
                >
                  เพิ่ม
                </button>
              </form>
              <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
                {BUILTIN_SOUND_CATALOG.map((snd) => (
                  <div
                    key={snd.id}
                    className="flex items-center justify-between gap-1.5 p-1.5 rounded bg-[#1c2029] border border-[#282e3a]"
                  >
                    <button
                      type="button"
                      onClick={() => playBuiltinPreset(snd.id, { volume: 0.65 })}
                      className="text-[10px] text-emerald-300 hover:text-emerald-200 cursor-pointer shrink-0"
                      title="ฟังตัวอย่าง"
                    >
                      ▶
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onAddSoundByInput(object.id, String(snd.numericId));
                        onClose();
                      }}
                      className="flex-1 text-left min-w-0 cursor-pointer hover:text-white"
                    >
                      <div className="text-[10px] font-medium truncate">{snd.label}</div>
                      <div className="text-[9px] font-mono-num text-slate-400">ID: {snd.numericId}</div>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {subMenu === 'effect' && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-200">เพิ่มเอฟเฟค (VFX & Volumetrics)</div>
              {EFFECT_CHOICES.map((ef) => (
                <button
                  key={ef.type}
                  type="button"
                  onClick={() => {
                    onAddEffect(object.id, ef.type);
                    onClose();
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded bg-[#1c2029] hover:bg-amber-500/20 border border-[#282e3a] hover:border-amber-500/40 cursor-pointer"
                >
                  <div className="text-[11px] font-medium text-slate-100">{ef.label}</div>
                  <div className="text-[9px] text-slate-400">{ef.desc}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="py-1.5 divide-y divide-[#222834]">
          {/* Edit Clipboard & Transform Actions */}
          <div className="px-1.5 pb-1.5 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onFocus(object.id);
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 text-sky-400" />
              <span>โฟกัสกล้องไปที่พาร์ท (Focus)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDuplicate(object.id);
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-emerald-400" />
              <span>ทำซ้ำ (Duplicate)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCopy(object.id);
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-slate-300" />
              <span>คัดลอก (Copy)</span>
            </button>
            <button
              type="button"
              disabled={!hasClipboard}
              onClick={() => {
                onPaste();
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] disabled:opacity-35 text-left cursor-pointer"
            >
              <Clipboard className="w-3.5 h-3.5 text-slate-300" />
              <span>วางพาร์ทที่คัดลอก (Paste)</span>
            </button>
          </div>

          {/* Insert / Attach Roblox-Studio Submenus */}
          <div className="px-1.5 py-1.5 space-y-0.5">
            <button
              type="button"
              onClick={() => setSubMenu('texture')}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Palette className="w-3.5 h-3.5 text-cyan-400" />
                <span>เพิ่มเทกเจอร์ / Texture ID</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
            </button>
            <button
              type="button"
              onClick={() => setSubMenu('decal')}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <ImagePlus className="w-3.5 h-3.5 text-sky-400" />
                <span>เพิ่มภาพ 3D (Decal)</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
            </button>
            <button
              type="button"
              onClick={() => setSubMenu('sound')}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Music className="w-3.5 h-3.5 text-emerald-400" />
                <span>เพิ่มเสียง (Sound / Audio ID)</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
            </button>
            <button
              type="button"
              onClick={() => setSubMenu('effect')}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>เพิ่มเอฟเฟค (Particles / Beam)</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
            </button>
          </div>

          {/* Logic & Scripting */}
          <div className="px-1.5 py-1.5 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onLinkToNode(object);
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-blue-600/20 text-left cursor-pointer"
            >
              <Workflow className="w-3.5 h-3.5 text-blue-400" />
              <span>เชื่อมกับ Visual Node</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onAddScript(object);
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-violet-600/20 text-left cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5 text-violet-400" />
              <span>เพิ่มสคริปต์ควบคุมพาร์ท (Script)</span>
            </button>
          </div>

          {/* Quick Property Toggles */}
          <div className="px-1.5 py-1.5 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onUpdate(object.id, { anchored: !object.anchored });
                onClose();
              }}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded hover:bg-[#232936] cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Anchor className="w-3.5 h-3.5 text-slate-400" />
                <span>Anchored (ตรึงตำแหน่ง)</span>
              </span>
              <span className={`text-[10px] font-mono-num ${object.anchored ? 'text-emerald-400' : 'text-slate-500'}`}>
                {object.anchored ? 'ON' : 'OFF'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onUpdate(object.id, { collidable: !object.collidable });
                onClose();
              }}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded hover:bg-[#232936] cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Shield className="w-3.5 h-3.5 text-slate-400" />
                <span>CanCollide (ชนได้)</span>
              </span>
              <span className={`text-[10px] font-mono-num ${object.collidable ? 'text-emerald-400' : 'text-slate-500'}`}>
                {object.collidable ? 'ON' : 'OFF'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onUpdate(object.id, { locked: !object.locked });
                onClose();
              }}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded hover:bg-[#232936] cursor-pointer"
            >
              <span className="flex items-center gap-2">
                {object.locked ? <Lock className="w-3.5 h-3.5 text-amber-400" /> : <Unlock className="w-3.5 h-3.5 text-slate-400" />}
                <span>{object.locked ? 'ปลดล็อกพาร์ท' : 'ล็อกพาร์ท (Lock)'}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                const nextWater = !(object.isWater || object.type === 'water');
                onUpdate(object.id, {
                  isWater: nextWater,
                  ...(nextWater
                    ? {
                        collidable: false,
                        castShadow: false,
                        material: {
                          ...object.material,
                          color: object.material.color === '#64748b' ? '#0ea5e9' : object.material.color,
                          opacity: object.material.opacity > 0.85 ? 0.62 : object.material.opacity,
                        },
                      }
                    : { collidable: true }),
                });
                onClose();
              }}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded hover:bg-[#232936] cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Waves className="w-3.5 h-3.5 text-sky-400" />
                <span>ตั้งเป็นน้ำว่ายได้ (Water)</span>
              </span>
              <span className={`text-[10px] font-mono-num ${object.isWater || object.type === 'water' ? 'text-sky-400' : 'text-slate-500'}`}>
                {object.isWater || object.type === 'water' ? 'ON' : 'OFF'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onUpdate(object.id, {
                  effects: [
                    ...(object.effects || []),
                    {
                      id: `ef_${Date.now().toString(36)}`,
                      type: 'fire',
                      enabled: true,
                      color: '#fb923c',
                      intensity: 1.2,
                      rate: 22,
                      size: 1.1,
                      speed: 1.2,
                    },
                  ],
                });
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[#232936] text-left cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5 text-orange-400" />
              <span>เพิ่มไฟด่วน (Quick Fire VFX)</span>
            </button>
          </div>

          {/* Delete */}
          <div className="px-1.5 pt-1.5">
            <button
              type="button"
              onClick={() => {
                onDelete(object.id);
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-rose-500/20 text-rose-300 text-left cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ลบพาร์ท (Delete)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
