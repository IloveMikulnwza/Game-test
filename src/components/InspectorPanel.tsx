import { Bone, Copy, Crosshair, Lightbulb, Plus, Trash2, User } from 'lucide-react';
import {
  createDefaultHumanoid,
  createId,
  createR6BonePreset,
  MAX_BONES_PER_HUMANOID,
} from '../engine/coreKernel.ts';
import type { BoneDef, HumanoidConfig, SceneObject, Vec3 } from '../engine/types.ts';

interface InspectorPanelProps {
  selectedObject: SceneObject | null;
  onUpdate: (id: string, patch: Partial<SceneObject>) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onFocus: (id: string) => void;
}

const COLOR_SWATCHES = [
  '#3b4a5e',
  '#64748b',
  '#f1f5f9',
  '#2563eb',
  '#0ea5e9',
  '#10b981',
  '#2f6f4e',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
];

const MATERIAL_PRESETS = [
  { label: 'ด้าน', roughness: 0.88, metalness: 0.05 },
  { label: 'พลาสติก', roughness: 0.42, metalness: 0.08 },
  { label: 'โลหะ', roughness: 0.22, metalness: 0.88 },
  { label: 'มันวาว', roughness: 0.14, metalness: 0.35 },
];

function Vec3Editor({
  label,
  value,
  step = 0.25,
  toDeg = false,
  onChange,
}: {
  label: string;
  value: Vec3;
  step?: number;
  toDeg?: boolean;
  onChange: (next: Vec3) => void;
}) {
  const axes = ['X', 'Y', 'Z'] as const;
  const colors = ['text-red-400', 'text-emerald-400', 'text-blue-400'];

  return (
    <div className="space-y-1.5">
      <div className="text-[11px] text-slate-400 font-medium">{label}</div>
      <div className="grid grid-cols-3 gap-1.5">
        {axes.map((axis, idx) => {
          const displayed = toDeg ? Math.round((value[idx] * 180) / Math.PI) : Number(value[idx].toFixed(2));
          return (
            <label key={axis} className="flex items-center bg-[#111317] border border-[#282e3a] focus-within:border-blue-500 rounded px-1.5 py-1 gap-1">
              <span className={`text-[10px] font-semibold ${colors[idx]}`}>{axis}</span>
              <input
                type="number"
                step={step}
                value={displayed}
                onChange={(e) => {
                  const raw = parseFloat(e.target.value);
                  if (!Number.isFinite(raw)) return;
                  const next: Vec3 = [...value];
                  next[idx] = toDeg ? (raw * Math.PI) / 180 : raw;
                  onChange(next);
                }}
                className="w-full bg-transparent text-xs text-slate-100 font-mono-num outline-none min-w-0"
              />
            </label>
          );
        })}
      </div>
    </div>
  );
}

export function InspectorPanel({
  selectedObject,
  onUpdate,
  onDuplicate,
  onDelete,
  onFocus,
}: InspectorPanelProps) {
  if (!selectedObject) {
    return (
      <aside className="flex flex-col h-full bg-[#181b22] border-l border-[#282e3a] w-72 shrink-0 select-none">
        <div className="px-3.5 py-2.5 border-b border-[#282e3a]">
          <h2 className="text-xs font-semibold text-slate-100">Properties</h2>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center gap-2 text-slate-500">
          <div className="text-xs">ยังไม่ได้เลือกวัตถุ</div>
          <p className="text-[11px] leading-relaxed">
            คลิกวัตถุในฉาก 3 มิติหรือในรายการ Explorer เพื่อดูและแก้ไขคุณสมบัติ สี วัสดุ ฟิสิกส์ และ Humanoid
          </p>
        </div>
      </aside>
    );
  }

  const updateMat = (patch: Partial<SceneObject['material']>) => {
    onUpdate(selectedObject.id, {
      material: { ...selectedObject.material, ...patch },
    });
  };

  const humanoid = selectedObject.humanoid;

  const updateHumanoid = (patch: Partial<HumanoidConfig>) => {
    if (!humanoid) return;
    onUpdate(selectedObject.id, { humanoid: { ...humanoid, ...patch } });
  };

  const updateBone = (boneId: string, patch: Partial<BoneDef>) => {
    if (!humanoid) return;
    updateHumanoid({
      bones: humanoid.bones.map((b) => (b.id === boneId ? { ...b, ...patch } : b)),
    });
  };

  const addBone = () => {
    if (!humanoid || humanoid.bones.length >= MAX_BONES_PER_HUMANOID) return;
    const parentId = humanoid.bones[0]?.id ?? null;
    const nextBone: BoneDef = {
      id: createId('bone'),
      name: `Bone_${humanoid.bones.length + 1}`,
      parentBoneId: parentId,
      offset: [0, 0.8, 0],
      size: [0.45, 0.45, 0.45],
      color: '#38bdf8',
    };
    updateHumanoid({ bones: [...humanoid.bones, nextBone] });
  };

  const removeBone = (boneId: string) => {
    if (!humanoid) return;
    const filtered = humanoid.bones
      .filter((b) => b.id !== boneId)
      .map((b) => (b.parentBoneId === boneId ? { ...b, parentBoneId: null } : b));
    updateHumanoid({ bones: filtered });
  };

  return (
    <aside className="flex flex-col h-full bg-[#181b22] border-l border-[#282e3a] w-72 shrink-0">
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#282e3a]">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold text-slate-100">Properties</h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onFocus(selectedObject.id)}
            className="p-1.5 rounded hover:bg-[#20242d] text-slate-400 hover:text-slate-100 cursor-pointer"
            title="โฟกัสกล้อง (F)"
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDuplicate(selectedObject.id)}
            className="p-1.5 rounded hover:bg-[#20242d] text-slate-400 hover:text-slate-100 cursor-pointer"
            title="ทำสำเนา"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(selectedObject.id)}
            className="p-1.5 rounded hover:bg-red-500/15 text-slate-400 hover:text-red-400 cursor-pointer"
            title="ลบวัตถุ"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
        {/* Identity & Metadata */}
        <section className="space-y-2">
          <label className="block space-y-1">
            <span className="text-[11px] text-slate-400 font-medium">Name</span>
            <input
              type="text"
              value={selectedObject.name}
              onChange={(e) => onUpdate(selectedObject.id, { name: e.target.value.slice(0, 48) })}
              className="w-full bg-[#111317] border border-[#282e3a] focus:border-blue-500 rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
            />
          </label>
          <div className="grid grid-cols-2 gap-1.5 bg-[#12151c] border border-[#282e3a] rounded px-2.5 py-1.5 text-[11px]">
            <div>
              <div className="text-[10px] text-slate-500">ClassName</div>
              <div className="text-slate-200 font-mono-num">{selectedObject.type}</div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-slate-500">Unique ID</div>
              <div className="text-slate-300 font-mono-num truncate">{selectedObject.id}</div>
            </div>
          </div>

          {selectedObject.type === 'light' && (
            <div className="flex items-start gap-2 rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200">
              <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
              <div>
                <div className="font-medium">
                  {selectedObject.anchored ? 'แสงนิ่ง (Pre-Baked Light)' : 'แสงเคลื่อนไหว (Real-time)'}
                </div>
                <div className="text-[10px] text-amber-100/80 mt-0.5">
                  {selectedObject.anchored
                    ? 'ตั้ง Anchored แล้ว — ระบบจะอบแสงล่วงหน้าไม่กินสเปกการ์ดจอ'
                    : 'ปลด Anchored แล้ว — คำนวณแสงแบบเรียลไทม์'}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Transform */}
        <section className="space-y-3 pt-4 border-t border-[#282e3a]">
          <h3 className="text-xs font-semibold text-slate-200">Transform</h3>
          <Vec3Editor
            label="Position"
            value={selectedObject.position}
            step={0.5}
            onChange={(position) => onUpdate(selectedObject.id, { position })}
          />
          <Vec3Editor
            label="Orientation (องศา)"
            value={selectedObject.rotation}
            step={15}
            toDeg
            onChange={(rotation) => onUpdate(selectedObject.id, { rotation })}
          />
          <Vec3Editor
            label="Size / Scale"
            value={selectedObject.scale}
            step={0.25}
            onChange={(scale) =>
              onUpdate(selectedObject.id, {
                scale: [Math.max(0.1, scale[0]), Math.max(0.1, scale[1]), Math.max(0.1, scale[2])],
              })
            }
          />
        </section>

        {/* Material */}
        <section className="space-y-3 pt-4 border-t border-[#282e3a]">
          <h3 className="text-xs font-semibold text-slate-200">Appearance (สีและวัสดุ PBR)</h3>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={selectedObject.material.color}
              onChange={(e) => updateMat({ color: e.target.value })}
              className="w-8 h-8 rounded border border-[#282e3a] bg-transparent cursor-pointer"
            />
            <input
              type="text"
              value={selectedObject.material.color}
              onChange={(e) => {
                if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value)) {
                  updateMat({ color: e.target.value });
                }
              }}
              className="flex-1 bg-[#111317] border border-[#282e3a] rounded px-2 py-1.5 text-xs font-mono-num text-slate-100 outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {COLOR_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => updateMat({ color: hex })}
                style={{ backgroundColor: hex }}
                className={`w-5 h-5 rounded-sm border cursor-pointer ${
                  selectedObject.material.color.toLowerCase() === hex.toLowerCase()
                    ? 'border-white scale-110'
                    : 'border-black/40'
                }`}
                title={hex}
              />
            ))}
          </div>

          <div className="grid grid-cols-4 gap-1">
            {MATERIAL_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => updateMat({ roughness: preset.roughness, metalness: preset.metalness })}
                className="py-1 text-[11px] rounded bg-[#20242d] hover:bg-[#2a303c] text-slate-300 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>ความด้าน (Roughness)</span>
              <span className="font-mono-num">{selectedObject.material.roughness.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={selectedObject.material.roughness}
              onChange={(e) => updateMat({ roughness: parseFloat(e.target.value) })}
              className="w-full accent-blue-500 cursor-pointer"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>ความเป็นโลหะ (Metalness)</span>
              <span className="font-mono-num">{selectedObject.material.metalness.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={selectedObject.material.metalness}
              onChange={(e) => updateMat({ metalness: parseFloat(e.target.value) })}
              className="w-full accent-blue-500 cursor-pointer"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>ความทึบ (Opacity)</span>
              <span className="font-mono-num">{selectedObject.material.opacity.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={selectedObject.material.opacity}
              onChange={(e) => updateMat({ opacity: parseFloat(e.target.value) })}
              className="w-full accent-blue-500 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer pt-1">
            <span>ทอดเงา (CastShadow)</span>
            <input
              type="checkbox"
              checked={selectedObject.castShadow !== false}
              onChange={(e) => onUpdate(selectedObject.id, { castShadow: e.target.checked })}
              className="accent-blue-500 w-4 h-4"
            />
          </label>
        </section>

        {/* Physics & Gameplay */}
        <section className="space-y-2.5 pt-4 border-t border-[#282e3a]">
          <h3 className="text-xs font-semibold text-slate-200">Physics & Behavior</h3>
          <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
            <span>ยึดติดกับที่ (Anchored)</span>
            <input
              type="checkbox"
              checked={selectedObject.anchored}
              onChange={(e) => onUpdate(selectedObject.id, { anchored: e.target.checked })}
              className="accent-blue-500 w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
            <span>ชนได้ (CanCollide)</span>
            <input
              type="checkbox"
              checked={selectedObject.collidable}
              onChange={(e) => onUpdate(selectedObject.id, { collidable: e.target.checked })}
              className="accent-blue-500 w-4 h-4"
            />
          </label>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">มวล (Mass)</span>
              <input
                type="number"
                min={0.1}
                max={500}
                step={0.5}
                value={selectedObject.mass ?? 1}
                onChange={(e) =>
                  onUpdate(selectedObject.id, { mass: Math.max(0.1, Number(e.target.value) || 1) })
                }
                className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs font-mono-num text-slate-100 outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">แรงเสียดทาน (Friction)</span>
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={selectedObject.friction ?? 0.5}
                onChange={(e) =>
                  onUpdate(selectedObject.id, {
                    friction: Math.max(0, Math.min(1, Number(e.target.value) || 0)),
                  })
                }
                className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs font-mono-num text-slate-100 outline-none"
              />
            </label>
          </div>

          <label className="block space-y-1 pt-1">
            <span className="text-[11px] text-slate-400 font-medium">Trigger Tag (เชื่อมโหนด/โค้ด)</span>
            <input
              type="text"
              value={selectedObject.triggerTag || ''}
              placeholder="เช่น boost_pad, goal, door"
              onChange={(e) => onUpdate(selectedObject.id, { triggerTag: e.target.value.slice(0, 40) })}
              className="w-full bg-[#111317] border border-[#282e3a] focus:border-blue-500 rounded px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-slate-400 font-medium">กลุ่ม Instancing (ประหยัดสเปก)</span>
            <input
              type="text"
              value={selectedObject.instancedGroup || ''}
              placeholder="ใส่ชื่อเดียวกันเพื่อรวม Draw Call"
              onChange={(e) => onUpdate(selectedObject.id, { instancedGroup: e.target.value.slice(0, 32) })}
              className="w-full bg-[#111317] border border-[#282e3a] focus:border-blue-500 rounded px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 outline-none"
            />
          </label>

          {selectedObject.type === 'collectible' && (
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400 font-medium">ชื่อไอเทมเข้าช่องเก็บของ</span>
              <input
                type="text"
                value={selectedObject.itemName || ''}
                placeholder="เช่น เหรียญทอง"
                onChange={(e) =>
                  onUpdate(selectedObject.id, {
                    itemName: e.target.value.slice(0, 32),
                    itemColor: selectedObject.material.color,
                  })
                }
                className="w-full bg-[#111317] border border-[#282e3a] focus:border-blue-500 rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
              />
            </label>
          )}
        </section>

        {/* Humanoid & Bone Rigging Editor */}
        <section className="space-y-3 pt-4 border-t border-[#282e3a]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-sky-400" />
              <h3 className="text-xs font-semibold text-slate-200">Humanoid & กระดูก (Bones)</h3>
            </div>
            {humanoid && (
              <button
                type="button"
                onClick={() => onUpdate(selectedObject.id, { humanoid: undefined })}
                className="text-[10px] text-rose-400 hover:underline cursor-pointer"
              >
                นำออก
              </button>
            )}
          </div>

          {!humanoid ? (
            <button
              type="button"
              onClick={() =>
                onUpdate(selectedObject.id, {
                  humanoid: createDefaultHumanoid(selectedObject.name),
                })
              }
              className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded bg-sky-600/20 border border-sky-500/40 hover:bg-sky-600/30 text-sky-200 text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ใส่โหนด Humanoid ลงพาร์ทนี้</span>
            </button>
          ) : (
            <div className="space-y-3">
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>เปิดใช้งาน Humanoid Rig</span>
                <input
                  type="checkbox"
                  checked={humanoid.enabled}
                  onChange={(e) => updateHumanoid({ enabled: e.target.checked })}
                  className="accent-blue-500 w-4 h-4"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-400">MaxHealth</span>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    value={humanoid.maxHealth}
                    onChange={(e) => updateHumanoid({ maxHealth: Math.max(1, Number(e.target.value) || 100) })}
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs font-mono-num text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-400">WalkSpeed</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={humanoid.walkSpeed}
                    onChange={(e) => updateHumanoid({ walkSpeed: Math.max(0, Number(e.target.value) || 8) })}
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs font-mono-num text-slate-100"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[10px] text-slate-400">อนิเมชั่นอัตโนมัติ (autoIdleAnim)</span>
                <input
                  type="text"
                  value={humanoid.autoIdleAnim}
                  placeholder="เช่น Wave"
                  onChange={(e) => updateHumanoid({ autoIdleAnim: e.target.value.slice(0, 32) })}
                  className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs text-slate-100 outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[10px] text-slate-400">โค้ดพฤติกรรม Humanoid</span>
                <textarea
                  rows={3}
                  value={humanoid.behaviorScript}
                  onChange={(e) => updateHumanoid({ behaviorScript: e.target.value.slice(0, 2000) })}
                  className="w-full bg-[#0f1217] border border-[#282e3a] rounded px-2 py-1.5 text-[11px] font-mono-num text-slate-200 outline-none resize-y"
                />
              </label>

              {/* Bones List */}
              <div className="space-y-2 pt-2 border-t border-[#282e3a]/70">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 text-[11px] font-medium text-slate-300">
                    <Bone className="w-3 h-3 text-amber-300" />
                    กระดูก ({humanoid.bones.length}/{MAX_BONES_PER_HUMANOID})
                  </span>
                  <button
                    type="button"
                    onClick={addBone}
                    className="px-2 py-0.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-[10px] text-slate-200 cursor-pointer"
                  >
                    + เพิ่มกระดูก
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => updateHumanoid({ bones: createR6BonePreset() })}
                  className="w-full py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] border border-[#2f3645] text-[11px] text-sky-300 cursor-pointer"
                >
                  สร้างชุดกระดูก R6 อัตโนมัติ
                </button>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                  {humanoid.bones.map((bone) => (
                    <div
                      key={bone.id}
                      className="p-2 rounded bg-[#12151c] border border-[#282e3a] space-y-1.5 text-[10px]"
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={bone.color}
                          onChange={(e) => updateBone(bone.id, { color: e.target.value })}
                          className="w-5 h-5 rounded border border-[#282e3a] bg-transparent cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          value={bone.name}
                          onChange={(e) => updateBone(bone.id, { name: e.target.value.slice(0, 24) })}
                          className="flex-1 bg-[#0f1217] border border-[#282e3a] rounded px-1.5 py-0.5 text-slate-100 outline-none min-w-0"
                        />
                        <button
                          type="button"
                          onClick={() => removeBone(bone.id)}
                          className="p-0.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                          title="ลบกระดูก"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <select
                        value={bone.parentBoneId || ''}
                        onChange={(e) =>
                          updateBone(bone.id, { parentBoneId: e.target.value ? e.target.value : null })
                        }
                        className="w-full bg-[#0f1217] border border-[#282e3a] rounded px-1.5 py-0.5 text-slate-300"
                      >
                        <option value="">Parent: Root (ไม่มี)</option>
                        {humanoid.bones
                          .filter((other) => other.id !== bone.id)
                          .map((other) => (
                            <option key={other.id} value={other.id}>
                              Parent: {other.name}
                            </option>
                          ))}
                      </select>
                      <div className="grid grid-cols-3 gap-1">
                        {(['X', 'Y', 'Z'] as const).map((ax, i) => (
                          <label key={ax} className="flex items-center gap-0.5 bg-[#0f1217] border border-[#282e3a] rounded px-1 py-0.5">
                            <span className="text-slate-500">{ax}</span>
                            <input
                              type="number"
                              step={0.1}
                              value={Number(bone.offset[i].toFixed(2))}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                if (!Number.isFinite(val)) return;
                                const nextOff: Vec3 = [...bone.offset];
                                nextOff[i] = val;
                                updateBone(bone.id, { offset: nextOff });
                              }}
                              className="w-full bg-transparent text-slate-200 font-mono-num outline-none min-w-0"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
