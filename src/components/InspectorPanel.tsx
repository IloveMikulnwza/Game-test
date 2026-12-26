import {
  ArrowDownToLine,
  Bone,
  Copy,
  Crosshair,
  Eye,
  ImagePlus,
  Layers,
  Lightbulb,
  Music,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  User,
  Waves,
} from 'lucide-react';
import { useState } from 'react';
import { BUILTIN_SOUND_CATALOG, resolveSoundByInput, resolveTextureByInput } from '../engine/assetIds.ts';
import {
  createDefaultHumanoid,
  createId,
  createR6BonePreset,
  deepClone,
  MAX_BONES_PER_HUMANOID,
} from '../engine/coreKernel.ts';
import { isCsgSupportedObject, objectsMayOverlap } from '../engine/csgUtils.ts';
import { playSoundByIdOrName } from '../engine/soundEngine.ts';
import { getTexturePreviewDataUrl, TEXTURE_LIBRARY } from '../engine/textureLibrary.ts';
import type {
  BoneDef,
  DecalFace,
  EyeAdaptConfig,
  EyeAdaptDirection,
  HumanoidConfig,
  LightKind,
  PartDecalConfig,
  PartEffectConfig,
  PartEffectDirection,
  PartEffectType,
  PartSoundConfig,
  SceneObject,
  TextureTileMode,
  Vec3,
} from '../engine/types.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import { STUDIO_TEXTURE_LABEL_KEYS, type TranslationKey } from '../i18n/translations.ts';
import { NumericSlider } from './NumericSlider.tsx';

interface InspectorPanelProps {
  selectedObject: SceneObject | null;
  selectedObjects?: SceneObject[];
  allObjects?: SceneObject[];
  onUpdate: (id: string, patch: Partial<SceneObject>) => void;
  onUpdateBatch?: (ids: string[], patch: Partial<SceneObject> | ((obj: SceneObject) => Partial<SceneObject>)) => void;
  onDuplicate: (id: string) => void;
  onDuplicateBatch?: (items: SceneObject[]) => void;
  onDuplicateSelectedBatch?: (ids: string[]) => void;
  onDelete: (id: string) => void;
  onDeleteBatch?: (ids: string[]) => void;
  onDropToGround?: (ids: string[]) => void;
  onSeparateCsg?: (id: string) => void;
  onClearSelection?: () => void;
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

const MATERIAL_PRESETS: {
  id: string;
  labelKey: TranslationKey;
  label: string;
  roughness: number;
  metalness: number;
  opacity?: number;
  emissiveIntensity?: number;
}[] = [
  { id: 'matte', labelKey: 'studio.presetMatte', label: 'ด้าน', roughness: 0.88, metalness: 0.05, opacity: 1, emissiveIntensity: 0 },
  { id: 'plastic', labelKey: 'studio.presetPlastic', label: 'พลาสติก', roughness: 0.42, metalness: 0.08, opacity: 1, emissiveIntensity: 0 },
  { id: 'metal', labelKey: 'studio.presetMetal', label: 'โลหะ', roughness: 0.22, metalness: 0.88, opacity: 1, emissiveIntensity: 0 },
  { id: 'glossy', labelKey: 'studio.presetGlossy', label: 'มันวาว', roughness: 0.14, metalness: 0.35, opacity: 1, emissiveIntensity: 0 },
  { id: 'glass', labelKey: 'studio.presetGlass', label: 'กระจก', roughness: 0.04, metalness: 0.0, opacity: 0.38, emissiveIntensity: 0 },
  { id: 'neon', labelKey: 'studio.presetNeon', label: 'เรืองแสง', roughness: 0.25, metalness: 0.05, opacity: 1, emissiveIntensity: 1.35 },
  { id: 'wood', labelKey: 'studio.presetWood', label: 'ไม้', roughness: 0.82, metalness: 0.02, opacity: 1, emissiveIntensity: 0 },
  { id: 'concrete', labelKey: 'studio.presetConcrete', label: 'คอนกรีต', roughness: 0.94, metalness: 0.02, opacity: 1, emissiveIntensity: 0 },
  { id: 'fabric', labelKey: 'studio.presetFabric', label: 'ผ้า', roughness: 0.96, metalness: 0.0, opacity: 1, emissiveIntensity: 0 },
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
  selectedObjects = [],
  allObjects = [],
  onUpdate,
  onUpdateBatch,
  onDuplicate,
  onDuplicateBatch,
  onDuplicateSelectedBatch,
  onDelete,
  onDeleteBatch,
  onDropToGround,
  onSeparateCsg,
  onClearSelection,
  onFocus,
}: InspectorPanelProps) {
  const { t } = useI18n();
  const [arrayAxis, setArrayAxis] = useState<'x' | 'y' | 'z'>('x');
  const [arrayCount, setArrayCount] = useState<number>(3);
  const [arrayGap, setArrayGap] = useState<number>(0.5);
  const [quickTexInput, setQuickTexInput] = useState('');
  const [newDecalFace, setNewDecalFace] = useState<DecalFace>('front');
  const [newDecalInput, setNewDecalInput] = useState('');
  const [newSoundInput, setNewSoundInput] = useState('101001');
  const [newEffectType, setNewEffectType] = useState<PartEffectType>('particle');

  if (selectedObjects.length > 1) {
    const selIds = selectedObjects.map((o) => o.id);
    const allAnchored = selectedObjects.every((o) => o.anchored);
    const allCollidable = selectedObjects.every((o) => o.collidable);
    const allVisible = selectedObjects.every((o) => o.visible);
    const allLocked = selectedObjects.every((o) => o.locked);
    const csgEligible = selectedObjects.filter((o) => isCsgSupportedObject(o));
    const allNegate = csgEligible.length > 0 && csgEligible.every((o) => o.negate);

    return (
      <aside className="flex flex-col h-full bg-[#181b22] w-full shrink-0">
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#282e3a]">
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-sky-300">
              {t('studio.selectMultiple')} ({selectedObjects.length})
            </h2>
          </div>
          {onClearSelection && (
            <button
              type="button"
              onClick={onClearSelection}
              className="px-2 py-0.5 rounded text-[10px] bg-[#20242d] text-slate-300 hover:bg-[#2a303c] cursor-pointer"
            >
              {t('social.cancel')}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
          <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/25 text-[11px] text-sky-200 leading-relaxed">
            {t('studio.dragTransformHint')}
          </div>

          {/* Batch Transform Actions */}
          <div className="space-y-1.5">
            <div className="text-[11px] text-slate-400 font-medium">{t('studio.manageGroup')}</div>
            <div className="grid grid-cols-2 gap-1.5">
              {onDropToGround && (
                <button
                  type="button"
                  onClick={() => onDropToGround(selIds)}
                  className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded bg-[#20242d] hover:bg-blue-600/25 text-slate-200 cursor-pointer text-[11px]"
                >
                  <ArrowDownToLine className="w-3.5 h-3.5 text-sky-400" />
                  <span>{t('studio.moveToGround')}</span>
                </button>
              )}
              {onDuplicateSelectedBatch && (
                <button
                  type="button"
                  onClick={() => onDuplicateSelectedBatch(selIds)}
                  className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded bg-[#20242d] hover:bg-emerald-600/25 text-slate-200 cursor-pointer text-[11px]"
                >
                  <Copy className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{t('studio.duplicateAll')}</span>
                </button>
              )}
              {onUpdateBatch && (
                <>
                  <button
                    type="button"
                    onClick={() => onUpdateBatch(selIds, { anchored: !allAnchored })}
                    className={`py-1.5 px-2 rounded text-[11px] cursor-pointer ${
                      allAnchored ? 'bg-blue-600/25 text-blue-200' : 'bg-[#20242d] text-slate-300 hover:bg-[#2a303c]'
                    }`}
                  >
                    {t('studio.anchor')}: {allAnchored ? t('studio.anchorEnabled') : t('studio.anchorMixed')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateBatch(selIds, { collidable: !allCollidable })}
                    className={`py-1.5 px-2 rounded text-[11px] cursor-pointer ${
                      allCollidable ? 'bg-emerald-600/25 text-emerald-200' : 'bg-[#20242d] text-slate-300 hover:bg-[#2a303c]'
                    }`}
                  >
                    {t('studio.collide')}: {allCollidable ? t('studio.collideEnabled') : t('studio.collideMixed')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateBatch(selIds, { visible: !allVisible })}
                    className={`py-1.5 px-2 rounded text-[11px] cursor-pointer ${
                      allVisible ? 'bg-[#20242d] text-slate-200' : 'bg-amber-600/25 text-amber-200'
                    }`}
                  >
                    {allVisible ? t('studio.hideAll') : t('studio.showAll')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateBatch(selIds, { locked: !allLocked })}
                    className={`py-1.5 px-2 rounded text-[11px] cursor-pointer ${
                      allLocked ? 'bg-amber-600/25 text-amber-200' : 'bg-[#20242d] text-slate-200'
                    }`}
                  >
                    {allLocked ? t('studio.unlockAll') : t('studio.lockAll')}
                  </button>
                </>
              )}
            </div>
            {onUpdateBatch && csgEligible.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onUpdateBatch(
                    csgEligible.map((o) => o.id),
                    { negate: !allNegate }
                  )
                }
                className={`w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded text-[11px] cursor-pointer ${
                  allNegate
                    ? 'bg-rose-600/25 text-rose-200 border border-rose-500/40'
                    : 'bg-[#20242d] text-slate-300 hover:bg-rose-600/20'
                }`}
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>{allNegate ? t('studio.cancelNegateAll') : t('studio.negateAll')}</span>
              </button>
            )}
          </div>

          {/* Batch Color */}
          {onUpdateBatch && (
            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-400 font-medium">{t('studio.recolorGroup')}</div>
              <div className="grid grid-cols-5 gap-1.5">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() =>
                      onUpdateBatch(selIds, (o) => ({
                        material: { ...o.material, color: hex },
                      }))
                    }
                    className="h-6 rounded border border-[#2c3342] hover:scale-105 transition-transform cursor-pointer"
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Selected List */}
          <div className="space-y-1">
            <div className="text-[11px] text-slate-400 font-medium">{t('studio.selectedItems')}</div>
            <div className="max-h-40 overflow-y-auto rounded bg-[#111317] border border-[#282e3a] divide-y divide-[#222733]">
              {selectedObjects.map((o) => (
                <div key={o.id} className="flex items-center justify-between px-2.5 py-1 text-[11px]">
                  <span className="truncate text-slate-200">{o.name}</span>
                  <span className="text-[10px] text-slate-500 font-mono-num shrink-0 ml-2">{o.type}</span>
                </div>
              ))}
            </div>
          </div>

          {onDeleteBatch && (
            <button
              type="button"
              onClick={() => onDeleteBatch(selIds)}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded bg-red-600/20 hover:bg-red-600/35 text-red-300 border border-red-500/30 cursor-pointer text-xs font-medium"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('studio.deleteSelectedObjects')} ({selectedObjects.length})</span>
            </button>
          )}
        </div>
      </aside>
    );
  }

  if (!selectedObject) {
    return (
      <aside className="flex flex-col h-full bg-[#181b22] w-full shrink-0 select-none">
        <div className="px-3.5 py-2.5 border-b border-[#282e3a]">
          <h2 className="text-xs font-semibold text-slate-100">{t('studio.properties')}</h2>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center gap-2 text-slate-500">
          <div className="text-xs">{t('studio.nothingSelected')}</div>
          <p className="text-[11px] leading-relaxed">
            {t('studio.selectObjectHint')}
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

  const canNegate = isCsgSupportedObject(selectedObject);
  const solidTargets = canNegate
    ? allObjects.filter(
        (o) => o.id !== selectedObject.id && !o.negate && isCsgSupportedObject(o)
      )
    : [];
  const selectedCutIds = selectedObject.cutTargetIds || [];
  const overlappingCount = solidTargets.filter((t) => {
    if (selectedCutIds.length > 0 && !selectedCutIds.includes(t.id)) return false;
    if (selectedCutIds.length === 0 && t.id === 'baseplate_main') return false;
    return objectsMayOverlap(selectedObject, t);
  }).length;

  const toggleCutTarget = (targetId: string) => {
    const next = selectedCutIds.includes(targetId)
      ? selectedCutIds.filter((id) => id !== targetId)
      : [...selectedCutIds, targetId];
    onUpdate(selectedObject.id, { cutTargetIds: next });
  };

  const handleArrayDuplicate = () => {
    if (!onDuplicateBatch) return;
    const count = Math.max(2, Math.min(60, Math.round(arrayCount)));
    const gap = Math.max(-50, arrayGap);
    const axisIdx = arrayAxis === 'x' ? 0 : arrayAxis === 'y' ? 1 : 2;
    const step = Math.max(0.1, selectedObject.scale[axisIdx]) + gap;
    const copies: SceneObject[] = [];
    for (let i = 1; i < count; i += 1) {
      const clone: SceneObject = {
        ...deepClone(selectedObject),
        id: createId(selectedObject.type),
        name: `${selectedObject.name}_${i + 1}`,
      };
      clone.position[axisIdx] = Number((selectedObject.position[axisIdx] + step * i).toFixed(2));
      copies.push(clone);
    }
    onDuplicateBatch(copies);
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
    <aside className="flex flex-col h-full bg-[#181b22] w-full shrink-0">
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#282e3a]">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold text-slate-100">{t('studio.properties')}</h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onFocus(selectedObject.id)}
            className="p-1.5 rounded hover:bg-[#20242d] text-slate-400 hover:text-slate-100 cursor-pointer"
            title={t('studio.focusCamera')}
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDuplicate(selectedObject.id)}
            className="p-1.5 rounded hover:bg-[#20242d] text-slate-400 hover:text-slate-100 cursor-pointer"
            title={t('studio.duplicate')}
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(selectedObject.id)}
            className="p-1.5 rounded hover:bg-red-500/15 text-slate-400 hover:text-red-400 cursor-pointer"
            title={t('studio.deleteObject')}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
        {/* Identity & Metadata */}
        <section className="space-y-2">
          <label className="block space-y-1">
            <span className="text-[11px] text-slate-400 font-medium">{t('studio.objectName')}</span>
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
              <div className="text-slate-200 font-mono-num">
                {selectedObject.csgRecipe ? `CSG (${selectedObject.csgRecipe.operation})` : selectedObject.type}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-slate-500">Unique ID</div>
              <div className="text-slate-300 font-mono-num truncate">{selectedObject.id}</div>
            </div>
          </div>

          {selectedObject.csgRecipe && (
            <div className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-cyan-200 uppercase tracking-wide">
                  CSG {selectedObject.csgRecipe.operation}
                </span>
                <span className="font-mono-num text-cyan-300">
                  {selectedObject.csgRecipe.parts.length} parts
                </span>
              </div>
              {onSeparateCsg && (
                <button
                  type="button"
                  onClick={() => onSeparateCsg(selectedObject.id)}
                  className="w-full py-1.5 px-2.5 rounded bg-[#141923] hover:bg-cyan-600/25 border border-cyan-500/40 text-[11px] font-semibold text-cyan-200 cursor-pointer"
                >
                  {t('studio.separate')} ({selectedObject.csgRecipe.parts.length})
                </button>
              )}
            </div>
          )}

          {selectedObject.type === 'light' && (
            <div className="space-y-3 rounded border border-amber-500/30 bg-amber-500/10 p-3">
              <div className="flex items-start gap-2 text-[11px] text-amber-200">
                <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
                <div>
                  <div className="font-semibold">{t('studio.realLight')}</div>
                  <div className="text-[10px] text-amber-100/80 mt-0.5 leading-relaxed">
                    {t('studio.lightHint')}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'point', label: 'Point' },
                    { id: 'spot', label: 'Spot' },
                    { id: 'directional', label: 'Sun/Dir' },
                  ] as { id: LightKind; label: string }[]
                ).map((k) => {
                  const active = (selectedObject.lightKind || 'point') === k.id;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => onUpdate(selectedObject.id, { lightKind: k.id })}
                      className={`py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'bg-[#181b22] text-slate-300 hover:bg-[#242a35]'
                      }`}
                    >
                      {k.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-300 shrink-0">{t('studio.lightColor')}</span>
                <input
                  type="color"
                  value={selectedObject.material.color}
                  onChange={(e) => updateMat({ color: e.target.value })}
                  className="w-7 h-7 rounded border border-[#282e3a] bg-transparent cursor-pointer shrink-0"
                />
                <input
                  type="text"
                  value={selectedObject.material.color}
                  onChange={(e) => {
                    if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value)) {
                      updateMat({ color: e.target.value });
                    }
                  }}
                  className="flex-1 bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs font-mono-num text-slate-100 outline-none min-w-0"
                />
              </div>

              <NumericSlider
                label={t('studio.lightIntensity')}
                value={selectedObject.lightIntensity ?? 28}
                min={0}
                max={80}
                step={0.5}
                decimals={1}
                accentClass="accent-amber-400"
                onChange={(v) => onUpdate(selectedObject.id, { lightIntensity: v })}
              />

              {(selectedObject.lightKind || 'point') !== 'directional' && (
                <>
                  <NumericSlider
                    label={t('studio.lightRange')}
                    value={selectedObject.lightRange ?? 32}
                    min={2}
                    max={120}
                    step={1}
                    unit="ม."
                    accentClass="accent-amber-400"
                    onChange={(v) => onUpdate(selectedObject.id, { lightRange: v })}
                  />

                  <NumericSlider
                    label={t('studio.lightDecay')}
                    value={selectedObject.lightDecay ?? 1.5}
                    min={0}
                    max={3}
                    step={0.1}
                    decimals={2}
                    accentClass="accent-amber-400"
                    onChange={(v) => onUpdate(selectedObject.id, { lightDecay: v })}
                  />
                </>
              )}

              {(selectedObject.lightKind || 'point') === 'spot' && (
                <>
                  <NumericSlider
                    label={t('studio.lightAngle')}
                    value={selectedObject.lightAngle ?? 38}
                    min={5}
                    max={85}
                    step={1}
                    unit="°"
                    accentClass="accent-amber-400"
                    onChange={(v) => onUpdate(selectedObject.id, { lightAngle: v })}
                  />

                  <NumericSlider
                    label={t('studio.lightPenumbra')}
                    value={selectedObject.lightPenumbra ?? 0.35}
                    min={0}
                    max={1}
                    step={0.05}
                    decimals={2}
                    accentClass="accent-amber-400"
                    onChange={(v) => onUpdate(selectedObject.id, { lightPenumbra: v })}
                  />
                </>
              )}

              <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer pt-1">
                <span>{t('studio.castShadow')}</span>
                <input
                  type="checkbox"
                  checked={selectedObject.lightCastShadow !== false}
                  onChange={(e) =>
                    onUpdate(selectedObject.id, { lightCastShadow: e.target.checked })
                  }
                  className="accent-amber-400 w-4 h-4"
                />
              </label>
            </div>
          )}
        </section>

        {/* Transform + Precision Helpers */}
        <section className="space-y-3 pt-4 border-t border-[#282e3a]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-200">{t('studio.objectTransform')}</h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  onUpdate(selectedObject.id, {
                    position: [
                      selectedObject.position[0],
                      Number((Math.max(0.1, selectedObject.scale[1]) * 0.5).toFixed(2)),
                      selectedObject.position[2],
                    ],
                  })
                }
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-[10px] text-slate-300 cursor-pointer"
                title={t('studio.setOnGround')}
              >
                <ArrowDownToLine className="w-3 h-3 text-emerald-400" />
                <span>{t('studio.setOnGround')}</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdate(selectedObject.id, { rotation: [0, 0, 0] })}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-[10px] text-slate-300 cursor-pointer"
                title={t('studio.resetRotation')}
              >
                <RotateCcw className="w-3 h-3 text-sky-400" />
                <span>{t('studio.resetRotation')}</span>
              </button>
            </div>
          </div>
          <Vec3Editor
            label={t('studio.position')}
            value={selectedObject.position}
            step={0.1}
            onChange={(position) => onUpdate(selectedObject.id, { position })}
          />
          <Vec3Editor
            label={t('studio.orientation')}
            value={selectedObject.rotation}
            step={5}
            toDeg
            onChange={(rotation) => onUpdate(selectedObject.id, { rotation })}
          />
          <Vec3Editor
            label={t('studio.sizeScale')}
            value={selectedObject.scale}
            step={0.1}
            onChange={(scale) =>
              onUpdate(selectedObject.id, {
                scale: [Math.max(0.1, scale[0]), Math.max(0.1, scale[1]), Math.max(0.1, scale[2])],
              })
            }
          />

          {/* Array / Repeat Duplicate Tool */}
          {onDuplicateBatch && (
            <div className="p-2.5 rounded bg-[#12151c] border border-[#282e3a] space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
                <Layers className="w-3 h-3 text-sky-400" />
                <span>{t('studio.arrayDuplicate')}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                <label className="space-y-0.5">
                  <span className="text-slate-500">{t('studio.axis')}</span>
                  <select
                    value={arrayAxis}
                    onChange={(e) => setArrayAxis(e.target.value as 'x' | 'y' | 'z')}
                    className="w-full bg-[#0f1217] border border-[#282e3a] rounded px-1.5 py-1 text-slate-200 outline-none"
                  >
                    <option value="x">X</option>
                    <option value="y">Y</option>
                    <option value="z">Z</option>
                  </select>
                </label>
                <label className="space-y-0.5">
                  <span className="text-slate-500">{t('studio.count')}</span>
                  <input
                    type="number"
                    min={2}
                    value={arrayCount}
                    onChange={(e) => setArrayCount(Math.max(2, Number(e.target.value) || 2))}
                    className="w-full bg-[#0f1217] border border-[#282e3a] rounded px-1.5 py-1 text-slate-200 font-mono-num outline-none"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-slate-500">{t('studio.spacing')}</span>
                  <input
                    type="number"
                    step={0.25}
                    value={arrayGap}
                    onChange={(e) => setArrayGap(Number.isFinite(Number(e.target.value)) ? Number(e.target.value) : 0)}
                    className="w-full bg-[#0f1217] border border-[#282e3a] rounded px-1.5 py-1 text-slate-200 font-mono-num outline-none"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={handleArrayDuplicate}
                className="w-full py-1.5 rounded bg-[#20242d] hover:bg-blue-600/25 border border-[#2f3645] hover:border-blue-500/40 text-[11px] text-slate-200 cursor-pointer"
              >
                {t('studio.placeArray')} {arrayCount - 1} {t('studio.partsAlongAxis')} {arrayAxis.toUpperCase()}
              </button>
            </div>
          )}
        </section>

        {/* CSG Negate (Boolean Subtraction) */}
        {canNegate && (
          <section className="space-y-2.5 pt-4 border-t border-[#282e3a]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 text-rose-400" />
                <h3 className="text-xs font-semibold text-slate-200">{t('studio.negateCsg')}</h3>
              </div>
              {selectedObject.negate && (
                <span className="text-[10px] font-mono-num text-rose-300">
                  {t('studio.overlappingParts')}: {overlappingCount}
                </span>
              )}
            </div>
            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span>{t('studio.setNegate')}</span>
              <input
                type="checkbox"
                checked={Boolean(selectedObject.negate)}
                onChange={(e) => onUpdate(selectedObject.id, { negate: e.target.checked })}
                className="accent-rose-500 w-4 h-4"
              />
            </label>
            {selectedObject.negate && (
              <div className="space-y-2 rounded bg-[#1a1316] border border-rose-500/30 p-2.5">
                <div className="text-[10px] text-rose-200/90 leading-relaxed">
                  {selectedCutIds.length === 0
                    ? t('studio.negateAuto')
                    : `${t('studio.negateSelected')} ${selectedCutIds.length}`}
                </div>
                <div className="max-h-32 overflow-y-auto space-y-1 pr-0.5">
                  {solidTargets.length === 0 ? (
                    <div className="text-[10px] text-slate-500">{t('studio.noPartsToSelect')}</div>
                  ) : (
                    solidTargets.map((target) => {
                      const checked = selectedCutIds.includes(target.id);
                      const overlaps = objectsMayOverlap(selectedObject, target);
                      return (
                        <label
                          key={target.id}
                          className="flex items-center justify-between gap-2 text-[11px] text-slate-300 hover:bg-white/5 rounded px-1.5 py-0.5 cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCutTarget(target.id)}
                              className="accent-rose-500 w-3.5 h-3.5 shrink-0"
                            />
                            <span className="truncate">{target.name}</span>
                          </span>
                          {overlaps && (
                            <span className="text-[9px] text-amber-300 shrink-0">{t('studio.overlapping')}</span>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
                {selectedCutIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdate(selectedObject.id, { cutTargetIds: [] })}
                    className="w-full py-1 rounded bg-[#20242d] hover:bg-[#2a303c] text-[10px] text-slate-300 cursor-pointer"
                  >
                    {t('studio.resetNegateAuto')}
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {/* Material (hidden for model-less lights) */}
        {selectedObject.type !== 'light' && (
        <>
        <section className="space-y-3 pt-4 border-t border-[#282e3a]">
          <h3 className="text-xs font-semibold text-slate-200">{t('studio.appearance')}</h3>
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

          <div className="grid grid-cols-3 gap-1">
            {MATERIAL_PRESETS.map((preset) => {
              const active = selectedObject.surfacePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onUpdate(selectedObject.id, {
                      surfacePreset: preset.id,
                      ...(preset.id === 'glass' ? { castShadow: false } : {}),
                      material: {
                        ...selectedObject.material,
                        roughness: preset.roughness,
                        metalness: preset.metalness,
                        ...(preset.id === 'glass' ? { reflectance: 0.5, clearcoat: 0.9, clearcoatRoughness: 0.02 } : {}),
                        opacity: preset.opacity ?? selectedObject.material.opacity,
                        emissive:
                          preset.id === 'neon'
                            ? selectedObject.material.color
                            : selectedObject.material.emissive,
                        emissiveIntensity: preset.emissiveIntensity ?? 0,
                      },
                    })
                  }
                  className={`py-1 text-[11px] rounded cursor-pointer transition-colors ${
                    active
                      ? 'bg-blue-600/30 border border-blue-500/60 text-blue-200'
                      : 'bg-[#20242d] hover:bg-[#2a303c] border border-transparent text-slate-300'
                  }`}
                >
                  {t(preset.labelKey)}
                </button>
              );
            })}
          </div>

          <div className="pt-1 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">{t('studio.emissive')}</span>
              <input
                type="color"
                value={selectedObject.material.emissive || '#000000'}
                onChange={(e) => updateMat({ emissive: e.target.value })}
                className="w-6 h-6 rounded border border-[#282e3a] bg-transparent cursor-pointer"
              />
            </div>
            <NumericSlider
              label={t('studio.emissiveStrength')}
              value={selectedObject.material.emissiveIntensity ?? 0}
              min={0}
              max={2.5}
              step={0.05}
              decimals={2}
              accentClass="accent-amber-400"
              labelClassName="text-[11px] text-slate-400"
              onChange={(v) =>
                updateMat({
                  emissive: selectedObject.material.emissive || selectedObject.material.color,
                  emissiveIntensity: v,
                })
              }
            />
          </div>

          <div className="pt-2 space-y-2 border-t border-[#282e3a]/60">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-300">{t('studio.textureSurface')}</span>
              {selectedObject.customTextureAssetId && (
                <button
                  type="button"
                  onClick={() => onUpdate(selectedObject.id, { customTextureAssetId: undefined })}
                  className="text-[10px] text-rose-300 hover:underline cursor-pointer"
                >
                  {t('studio.clearImportedImage')}
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1">
              {TEXTURE_LIBRARY.map((tex) => {
                const thumb = getTexturePreviewDataUrl(tex.id);
                const isSelected =
                  !selectedObject.customTextureAssetId &&
                  (selectedObject.textureId === tex.id ||
                    (!selectedObject.textureId && tex.id === 'none'));
                return (
                  <button
                    key={tex.id}
                    type="button"
                    onClick={() =>
                      onUpdate(selectedObject.id, {
                        textureId: tex.id,
                        customTextureAssetId: undefined,
                        material: {
                          ...selectedObject.material,
                          roughness: tex.defaultRoughness,
                          metalness: tex.defaultMetalness,
                          opacity: tex.defaultOpacity ?? selectedObject.material.opacity,
                        },
                      })
                    }
                    className={`flex flex-col items-center gap-0.5 p-1 rounded border cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600/25 border-blue-500/60 text-blue-200'
                        : 'bg-[#12151c] border-[#282e3a] hover:border-slate-500 text-slate-400'
                    }`}
                    title={t(STUDIO_TEXTURE_LABEL_KEYS[tex.id])}
                  >
                    {thumb ? (
                      <img src={thumb} alt={t(STUDIO_TEXTURE_LABEL_KEYS[tex.id])} className="w-full h-6 rounded-sm object-cover" />
                    ) : (
                      <div
                        className="w-full h-6 rounded-sm border border-dashed border-slate-600"
                        style={{ backgroundColor: selectedObject.material.color }}
                      />
                    )}
                    <span className="text-[9px] truncate max-w-full">{t(STUDIO_TEXTURE_LABEL_KEYS[tex.id])}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex gap-1">
              <input
                type="text"
                value={quickTexInput}
                onChange={(e) => setQuickTexInput(e.target.value)}
                placeholder="ใส่ Texture ID (เช่น 100011, 200001)"
                className="flex-1 min-w-0 bg-[#111317] border border-[#282e3a] focus:border-sky-500 rounded px-2 py-1 text-[10px] font-mono-num text-slate-100 outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const res = resolveTextureByInput(quickTexInput.trim());
                  if (!res) return;
                  if (res.builtinTextureId) {
                    onUpdate(selectedObject.id, { textureId: res.builtinTextureId, customTextureAssetId: undefined });
                  } else if (res.customAssetId) {
                    onUpdate(selectedObject.id, { customTextureAssetId: res.customAssetId, textureId: undefined });
                  }
                  setQuickTexInput('');
                }}
                className="px-2 py-1 rounded bg-[#20242d] hover:bg-sky-600/25 text-[10px] text-sky-200 cursor-pointer shrink-0"
              >
                ใช้ ID
              </button>
            </div>
            {(selectedObject.textureId && selectedObject.textureId !== 'none') ||
            selectedObject.customTextureAssetId ? (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <label className="flex items-center justify-between bg-[#111317] border border-[#282e3a] rounded px-2 py-1">
                    <span className="text-slate-400">{t('studio.repeatX')}</span>
                    <input
                      type="number"
                      step={0.25}
                      value={selectedObject.textureRepeat?.[0] ?? 1}
                      onChange={(e) => {
                        const val = Math.max(0.01, Number(e.target.value) || 1);
                        onUpdate(selectedObject.id, {
                          textureRepeat: [val, selectedObject.textureRepeat?.[1] ?? 1],
                        });
                      }}
                      className="w-12 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                    />
                  </label>
                  <label className="flex items-center justify-between bg-[#111317] border border-[#282e3a] rounded px-2 py-1">
                    <span className="text-slate-400">{t('studio.repeatY')}</span>
                    <input
                      type="number"
                      step={0.25}
                      value={selectedObject.textureRepeat?.[1] ?? 1}
                      onChange={(e) => {
                        const val = Math.max(0.01, Number(e.target.value) || 1);
                        onUpdate(selectedObject.id, {
                          textureRepeat: [selectedObject.textureRepeat?.[0] ?? 1, val],
                        });
                      }}
                      className="w-12 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                  <label className="flex flex-col bg-[#111317] border border-[#282e3a] rounded px-1.5 py-1">
                    <span className="text-[9px] text-slate-500">Tile Mode</span>
                    <select
                      value={selectedObject.textureTileMode || 'world'}
                      onChange={(e) =>
                        onUpdate(selectedObject.id, { textureTileMode: e.target.value as TextureTileMode })
                      }
                      className="bg-transparent text-slate-100 outline-none text-[10px]"
                    >
                      <option value="world">World Tile</option>
                      <option value="stretch">Stretch</option>
                      <option value="custom">Custom UV</option>
                    </select>
                  </label>
                  <label className="flex items-center justify-between bg-[#111317] border border-[#282e3a] rounded px-1.5 py-1">
                    <span className="text-slate-500">OffX</span>
                    <input
                      type="number"
                      step={0.05}
                      value={selectedObject.textureOffset?.[0] ?? 0}
                      onChange={(e) =>
                        onUpdate(selectedObject.id, {
                          textureOffset: [Number(e.target.value) || 0, selectedObject.textureOffset?.[1] ?? 0],
                        })
                      }
                      className="w-10 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                    />
                  </label>
                  <label className="flex items-center justify-between bg-[#111317] border border-[#282e3a] rounded px-1.5 py-1">
                    <span className="text-slate-500">OffY</span>
                    <input
                      type="number"
                      step={0.05}
                      value={selectedObject.textureOffset?.[1] ?? 0}
                      onChange={(e) =>
                        onUpdate(selectedObject.id, {
                          textureOffset: [selectedObject.textureOffset?.[0] ?? 0, Number(e.target.value) || 0],
                        })
                      }
                      className="w-10 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                    />
                  </label>
                </div>
              </div>
            ) : null}
          </div>

          <NumericSlider
            label={t('studio.roughness')}
            value={selectedObject.material.roughness}
            min={0}
            max={1}
            step={0.05}
            decimals={2}
            labelClassName="text-[11px] text-slate-400"
            onChange={(v) => updateMat({ roughness: v })}
          />

          <NumericSlider
            label={t('studio.metalness')}
            value={selectedObject.material.metalness}
            min={0}
            max={1}
            step={0.05}
            decimals={2}
            labelClassName="text-[11px] text-slate-400"
            onChange={(v) => updateMat({ metalness: v })}
          />

          <NumericSlider
            label="การสะท้อนเงา (Reflectance)"
            value={selectedObject.material.reflectance ?? 0.5}
            min={0}
            max={1.5}
            step={0.05}
            decimals={2}
            accentClass="accent-cyan-400"
            labelClassName="text-[11px] text-slate-400"
            onChange={(v) => updateMat({ reflectance: v })}
          />

          <NumericSlider
            label="เคลือบเงา (Clearcoat)"
            value={selectedObject.material.clearcoat ?? 0}
            min={0}
            max={1}
            step={0.05}
            decimals={2}
            accentClass="accent-sky-400"
            labelClassName="text-[11px] text-slate-400"
            onChange={(v) => updateMat({ clearcoat: v })}
          />

          {(selectedObject.material.clearcoat ?? 0) > 0.01 && (
            <NumericSlider
              label="ความขรุขระเคลือบเงา (Coat Roughness)"
              value={selectedObject.material.clearcoatRoughness ?? 0.12}
              min={0}
              max={1}
              step={0.05}
              decimals={2}
              accentClass="accent-sky-400"
              labelClassName="text-[11px] text-slate-400"
              onChange={(v) => updateMat({ clearcoatRoughness: v })}
            />
          )}

          <NumericSlider
            label={t('studio.opacity')}
            value={selectedObject.material.opacity}
            min={0.05}
            max={1}
            step={0.05}
            decimals={2}
            labelClassName="text-[11px] text-slate-400"
            onChange={(v) => updateMat({ opacity: v })}
          />

          {selectedObject.type === 'block' && !selectedObject.csgRecipe && (
            <NumericSlider
              label={t('studio.bevel')}
              value={selectedObject.bevelRadius ?? 0}
              min={0}
              max={0.32}
              step={0.02}
              decimals={2}
              accentClass="accent-sky-400"
              labelClassName="text-[11px] text-slate-400"
              onChange={(v) => onUpdate(selectedObject.id, { bevelRadius: v > 0.005 ? v : undefined })}
            />
          )}

          <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer pt-1">
            <span>{t('studio.castShadow')}</span>
            <input
              type="checkbox"
              checked={selectedObject.castShadow !== false}
              onChange={(e) => onUpdate(selectedObject.id, { castShadow: e.target.checked })}
              className="accent-blue-500 w-4 h-4"
            />
          </label>
        </section>

        {/* Part VFX Effects (Particles, Fire, Smoke, Volumetric Beam, Highlight) */}
        <section className="space-y-2.5 pt-4 border-t border-[#282e3a]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <h3 className="text-xs font-semibold text-slate-200">เอฟเฟคพาร์ท (VFX / Volumetrics)</h3>
            </div>
            <span className="text-[10px] font-mono-num text-slate-500">{selectedObject.effects?.length || 0}</span>
          </div>
          <div className="flex gap-1.5">
            <select
              value={newEffectType}
              onChange={(e) => setNewEffectType(e.target.value as PartEffectType)}
              className="flex-1 bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-[11px] text-slate-200 outline-none"
            >
              <option value="particle">ParticleEmitter (ละอองอนุภาค)</option>
              <option value="fire">Fire (เปลวไฟ)</option>
              <option value="smoke">Smoke (ควันฟุ้ง)</option>
              <option value="explosion">Explosion (ระเบิด)</option>
              <option value="sparkles">Sparkles (ประกายวิ้ง)</option>
              <option value="volumetric_cone">Volumetric Beam (ลำแสง)</option>
              <option value="beam">Energy Beam (ลำแสงแนวดิ่ง)</option>
              <option value="highlight">Highlight (เรืองขอบ)</option>
            </select>
            <button
              type="button"
              onClick={() => {
                const isSmoke = newEffectType === 'smoke';
                const isFire = newEffectType === 'fire';
                const isExplosion = newEffectType === 'explosion';
                const nextEffect: PartEffectConfig = {
                  id: createId('vfx'),
                  type: newEffectType,
                  enabled: true,
                  color: isFire
                    ? '#fb923c'
                    : isSmoke
                    ? '#cbd5e1'
                    : isExplosion
                    ? '#f97316'
                    : newEffectType === 'volumetric_cone'
                    ? '#fde68a'
                    : '#38bdf8',
                  secondaryColor: isExplosion ? '#64748b' : isFire ? '#ef4444' : undefined,
                  intensity: 1,
                  rate: isExplosion ? 32 : 24,
                  size: isSmoke || isExplosion ? 1.2 : 0.9,
                  sizeStart: isSmoke ? 0.65 : isExplosion ? 0.5 : 0.7,
                  sizeMid: isSmoke ? 1.35 : isExplosion ? 1.65 : 1.0,
                  sizeEnd: isSmoke ? 1.95 : isExplosion ? 2.1 : 0.25,
                  speed: isExplosion ? 3.2 : isFire ? 2.1 : isSmoke ? 1.35 : 1.4,
                  lifetime: isSmoke ? 2.6 : isExplosion ? 1.25 : isFire ? 1.05 : 1.6,
                  spawnDistance: newEffectType === 'sparkles' ? 0.55 : isExplosion ? 0.25 : 0.2,
                  spread: isExplosion ? 1.85 : isSmoke ? 0.55 : isFire ? 0.36 : 0.6,
                  direction: isExplosion ? 'outward' : 'up',
                  offset: [0, 0, 0],
                  opacity: isSmoke ? 0.6 : 0.88,
                };
                onUpdate(selectedObject.id, {
                  effects: [...(selectedObject.effects || []), nextEffect],
                });
              }}
              className="px-2.5 py-1 rounded bg-amber-600/25 hover:bg-amber-600/35 border border-amber-500/40 text-[11px] text-amber-200 font-medium cursor-pointer shrink-0"
            >
              + เพิ่ม VFX
            </button>
          </div>
          {(selectedObject.effects || []).map((ef) => {
            const patchEffect = (patch: Partial<PartEffectConfig>) => {
              onUpdate(selectedObject.id, {
                effects: (selectedObject.effects || []).map((item) =>
                  item.id === ef.id ? { ...item, ...patch } : item
                ),
              });
            };
            const isMeshVfx =
              ef.type === 'volumetric_cone' || ef.type === 'beam' || ef.type === 'highlight';
            const off = ef.offset || [0, 0, 0];
            return (
              <div key={ef.id} className="p-2 rounded bg-[#12151c] border border-[#282e3a] space-y-2 text-[10px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-200 uppercase">{ef.type}</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      title="สีหลัก (เริ่มต้น)"
                      value={ef.color || '#38bdf8'}
                      onChange={(e) => patchEffect({ color: e.target.value })}
                      className="w-5 h-5 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                    />
                    {!isMeshVfx && (
                      <input
                        type="color"
                        title="สีปลายทาง (ระหว่างจาง)"
                        value={ef.secondaryColor || ef.color || '#38bdf8'}
                        onChange={(e) => patchEffect({ secondaryColor: e.target.value })}
                        className="w-5 h-5 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                      />
                    )}
                    <input
                      type="checkbox"
                      checked={ef.enabled !== false}
                      onChange={(e) => patchEffect({ enabled: e.target.checked })}
                      className="accent-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate(selectedObject.id, {
                          effects: (selectedObject.effects || []).filter((item) => item.id !== ef.id),
                        })
                      }
                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  <label className="bg-[#0e1117] border border-[#282e3a] rounded px-1.5 py-0.5 flex items-center justify-between">
                    <span className="text-slate-500">เข้ม</span>
                    <input
                      type="number"
                      step={0.1}
                      min={0}
                      max={2}
                      value={ef.opacity ?? 0.85}
                      onChange={(e) => patchEffect({ opacity: Math.max(0.05, Math.min(1, Number(e.target.value) || 0.5)) })}
                      className="w-10 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                    />
                  </label>
                  <label className="bg-[#0e1117] border border-[#282e3a] rounded px-1.5 py-0.5 flex items-center justify-between">
                    <span className="text-slate-500">จำนวน</span>
                    <input
                      type="number"
                      step={2}
                      min={4}
                      max={96}
                      value={ef.rate ?? 24}
                      onChange={(e) => patchEffect({ rate: Math.max(1, Number(e.target.value) || 1) })}
                      className="w-10 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                    />
                  </label>
                  <label className="bg-[#0e1117] border border-[#282e3a] rounded px-1.5 py-0.5 flex items-center justify-between">
                    <span className="text-slate-500">เร็ว</span>
                    <input
                      type="number"
                      step={0.2}
                      min={0.05}
                      max={30}
                      value={ef.speed ?? 1.5}
                      onChange={(e) => patchEffect({ speed: Math.max(0.05, Number(e.target.value) || 0.2) })}
                      className="w-10 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                    />
                  </label>
                </div>

                {!isMeshVfx && (
                  <>
                    <div className="grid grid-cols-3 gap-1">
                      <label className="bg-[#0e1117] border border-[#282e3a] rounded px-1.5 py-0.5 flex items-center justify-between">
                        <span className="text-slate-500">อยู่นาน</span>
                        <input
                          type="number"
                          step={0.2}
                          min={0.2}
                          max={20}
                          value={ef.lifetime ?? 1.6}
                          onChange={(e) => patchEffect({ lifetime: Math.max(0.2, Number(e.target.value) || 0.5) })}
                          className="w-9 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                        />
                      </label>
                      <label className="bg-[#0e1117] border border-[#282e3a] rounded px-1.5 py-0.5 flex items-center justify-between">
                        <span className="text-slate-500">ระยะเกิด</span>
                        <input
                          type="number"
                          step={0.1}
                          min={0}
                          max={25}
                          value={ef.spawnDistance ?? 0.25}
                          onChange={(e) => patchEffect({ spawnDistance: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-9 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                        />
                      </label>
                      <label className="bg-[#0e1117] border border-[#282e3a] rounded px-1.5 py-0.5 flex items-center justify-between">
                        <span className="text-slate-500">กระจาย</span>
                        <input
                          type="number"
                          step={0.1}
                          min={0}
                          max={5}
                          value={ef.spread ?? 0.55}
                          onChange={(e) => patchEffect({ spread: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-9 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                        />
                      </label>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[9px] text-slate-400">ขนาด (ก่อน / ระหว่าง / หลัง)</div>
                      <div className="grid grid-cols-3 gap-1">
                        <label className="bg-[#0e1117] border border-[#282e3a] rounded px-1.5 py-0.5 flex items-center justify-between">
                          <span className="text-slate-500">ก่อน</span>
                          <input
                            type="number"
                            step={0.1}
                            min={0.05}
                            max={12}
                            value={ef.sizeStart ?? ef.size ?? 0.7}
                            onChange={(e) => patchEffect({ sizeStart: Math.max(0.05, Number(e.target.value) || 0.1) })}
                            className="w-9 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                          />
                        </label>
                        <label className="bg-[#0e1117] border border-[#282e3a] rounded px-1.5 py-0.5 flex items-center justify-between">
                          <span className="text-slate-500">กลาง</span>
                          <input
                            type="number"
                            step={0.1}
                            min={0.05}
                            max={14}
                            value={ef.sizeMid ?? ef.size ?? 1.0}
                            onChange={(e) => patchEffect({ sizeMid: Math.max(0.05, Number(e.target.value) || 0.1) })}
                            className="w-9 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                          />
                        </label>
                        <label className="bg-[#0e1117] border border-[#282e3a] rounded px-1.5 py-0.5 flex items-center justify-between">
                          <span className="text-slate-500">หลัง</span>
                          <input
                            type="number"
                            step={0.1}
                            min={0}
                            max={16}
                            value={ef.sizeEnd ?? (ef.type === 'smoke' || ef.type === 'explosion' ? 1.8 : 0.25)}
                            onChange={(e) => patchEffect({ sizeEnd: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-9 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-400 shrink-0">ทิศทาง</span>
                      <select
                        value={ef.direction || 'up'}
                        onChange={(e) => patchEffect({ direction: e.target.value as PartEffectDirection })}
                        className="flex-1 bg-[#0e1117] border border-[#282e3a] rounded px-1.5 py-0.5 text-[10px] text-slate-100 outline-none"
                      >
                        <option value="up">ขึ้นบน (Up)</option>
                        <option value="down">ลงล่าง (Down)</option>
                        <option value="forward">ด้านหน้า (Forward)</option>
                        <option value="back">ด้านหลัง (Back)</option>
                        <option value="left">ด้านซ้าย (Left)</option>
                        <option value="right">ด้านขวา (Right)</option>
                        <option value="outward">กระจายรอบทิศ (Outward)</option>
                      </select>
                    </div>
                  </>
                )}

                <div className="space-y-1">
                  <div className="text-[9px] text-slate-400">ตำแหน่งเกิดบนพาร์ท (X / Y / Z)</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['X', 'Y', 'Z'] as const).map((axisLabel, idx) => (
                      <label
                        key={axisLabel}
                        className="bg-[#0e1117] border border-[#282e3a] rounded px-1.5 py-0.5 flex items-center justify-between"
                      >
                        <span className="text-slate-500">{axisLabel}</span>
                        <input
                          type="number"
                          step={0.1}
                          value={off[idx] ?? 0}
                          onChange={(e) => {
                            const nextOff: Vec3 = [off[0] || 0, off[1] || 0, off[2] || 0];
                            nextOff[idx] = Number(e.target.value) || 0;
                            patchEffect({ offset: nextOff });
                          }}
                          className="w-9 bg-transparent text-right text-slate-100 font-mono-num outline-none"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        {/* 3D Surface Decals */}
        <section className="space-y-2.5 pt-4 border-t border-[#282e3a]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <ImagePlus className="w-3.5 h-3.5 text-sky-400" />
              <h3 className="text-xs font-semibold text-slate-200">ภาพแปะผิว 3D (Decals)</h3>
            </div>
            <span className="text-[10px] font-mono-num text-slate-500">{selectedObject.decals?.length || 0}</span>
          </div>
          <div className="flex gap-1">
            <select
              value={newDecalFace}
              onChange={(e) => setNewDecalFace(e.target.value as DecalFace)}
              className="bg-[#111317] border border-[#282e3a] rounded px-1.5 py-1 text-[10px] text-slate-200 outline-none"
            >
              <option value="front">Front</option>
              <option value="back">Back</option>
              <option value="top">Top</option>
              <option value="bottom">Bottom</option>
              <option value="left">Left</option>
              <option value="right">Right</option>
            </select>
            <input
              type="text"
              value={newDecalInput}
              onChange={(e) => setNewDecalInput(e.target.value)}
              placeholder="Asset ID / 100012"
              className="flex-1 min-w-0 bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-[10px] font-mono-num text-slate-100 outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const raw = newDecalInput.trim() || 'neon_grid';
                const resolved = resolveTextureByInput(raw);
                const decal: PartDecalConfig = {
                  id: createId('decal'),
                  face: newDecalFace,
                  assetId: resolved?.customAssetId,
                  textureId: resolved?.builtinTextureId || (!resolved?.customAssetId ? raw : undefined),
                  opacity: 1,
                };
                onUpdate(selectedObject.id, { decals: [...(selectedObject.decals || []), decal] });
                setNewDecalInput('');
              }}
              className="px-2 py-1 rounded bg-sky-600/25 hover:bg-sky-600/35 border border-sky-500/40 text-[10px] text-sky-200 cursor-pointer shrink-0"
            >
              + แปะ
            </button>
          </div>
          {(selectedObject.decals || []).map((dc) => (
            <div key={dc.id} className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#12151c] border border-[#282e3a] text-[10px]">
              <div className="min-w-0">
                <span className="font-semibold text-sky-300 uppercase mr-1.5">{dc.face}</span>
                <span className="text-slate-300 font-mono-num truncate">
                  {dc.textureId || dc.assetId || dc.imageUrl || 'image'}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdate(selectedObject.id, {
                    decals: (selectedObject.decals || []).filter((item) => item.id !== dc.id),
                  })
                }
                className="text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </section>

        {/* Attached Part Sounds */}
        <section className="space-y-2.5 pt-4 border-t border-[#282e3a]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-emerald-400" />
              <h3 className="text-xs font-semibold text-slate-200">เสียงประจำพาร์ท (Sounds)</h3>
            </div>
            <span className="text-[10px] font-mono-num text-slate-500">{selectedObject.sounds?.length || 0}</span>
          </div>
          <div className="flex gap-1">
            <select
              value={newSoundInput}
              onChange={(e) => setNewSoundInput(e.target.value)}
              className="flex-1 min-w-0 bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-[10px] text-slate-100 outline-none"
            >
              {BUILTIN_SOUND_CATALOG.map((s) => (
                <option key={s.id} value={String(s.numericId)}>
                  #{s.numericId} · {s.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const snd = resolveSoundByInput(newSoundInput);
                if (!snd) return;
                const entry: PartSoundConfig = {
                  id: createId('snd'),
                  name: snd.label,
                  soundId: snd.presetId || snd.customAssetId || newSoundInput,
                  numericId: snd.numericId,
                  volume: 0.7,
                  pitch: 1,
                  loop: false,
                  playOnStart: true,
                };
                onUpdate(selectedObject.id, { sounds: [...(selectedObject.sounds || []), entry] });
              }}
              className="px-2 py-1 rounded bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-500/40 text-[10px] text-emerald-200 cursor-pointer shrink-0"
            >
              + เสียง
            </button>
          </div>
          {(selectedObject.sounds || []).map((sd) => (
            <div key={sd.id} className="p-2 rounded bg-[#12151c] border border-[#282e3a] space-y-1.5 text-[10px]">
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => playSoundByIdOrName(sd.soundId || sd.assetId || sd.name, { volume: sd.volume, pitch: sd.pitch })}
                  className="text-emerald-300 hover:text-emerald-200 cursor-pointer shrink-0"
                >
                  <Play className="w-3 h-3 fill-current" />
                </button>
                <span className="flex-1 truncate font-medium text-slate-200">
                  {sd.name} {sd.numericId ? `#${sd.numericId}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate(selectedObject.id, {
                      sounds: (selectedObject.sounds || []).filter((item) => item.id !== sd.id),
                    })
                  }
                  className="text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 text-[9px] text-slate-400">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(sd.playOnStart)}
                    onChange={(e) =>
                      onUpdate(selectedObject.id, {
                        sounds: (selectedObject.sounds || []).map((item) =>
                          item.id === sd.id ? { ...item, playOnStart: e.target.checked } : item
                        ),
                      })
                    }
                    className="accent-emerald-400"
                  />
                  <span>เล่นตอนเริ่ม</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(sd.loop)}
                    onChange={(e) =>
                      onUpdate(selectedObject.id, {
                        sounds: (selectedObject.sounds || []).map((item) =>
                          item.id === sd.id ? { ...item, loop: e.target.checked } : item
                        ),
                      })
                    }
                    className="accent-emerald-400"
                  />
                  <span>วนซ้ำ (Loop)</span>
                </label>
                <label className="flex items-center gap-1">
                  <span>Vol</span>
                  <input
                    type="number"
                    step={0.1}
                    value={sd.volume ?? 0.7}
                    onChange={(e) =>
                      onUpdate(selectedObject.id, {
                        sounds: (selectedObject.sounds || []).map((item) =>
                          item.id === sd.id ? { ...item, volume: Number(e.target.value) || 0 } : item
                        ),
                      })
                    }
                    className="w-9 bg-[#0e1117] border border-[#282e3a] rounded px-1 text-right text-slate-100 font-mono-num"
                  />
                </label>
              </div>
            </div>
          ))}
        </section>

        {/* Water Volume Toggle & Controls */}
        <section className="space-y-2.5 pt-4 border-t border-[#282e3a]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Waves className="w-3.5 h-3.5 text-sky-400" />
              <h3 className="text-xs font-semibold text-slate-200">น้ำและการว่ายน้ำ (Water)</h3>
            </div>
            <input
              type="checkbox"
              checked={Boolean(selectedObject.isWater || selectedObject.type === 'water')}
              onChange={(e) => {
                const enabled = e.target.checked;
                onUpdate(selectedObject.id, {
                  isWater: enabled,
                  ...(enabled
                    ? {
                        collidable: false,
                        castShadow: false,
                        material: {
                          ...selectedObject.material,
                          color:
                            selectedObject.material.color === '#64748b'
                              ? '#0ea5e9'
                              : selectedObject.material.color,
                          opacity:
                            selectedObject.material.opacity > 0.85
                              ? 0.62
                              : selectedObject.material.opacity,
                          roughness: 0.08,
                        },
                      }
                    : {
                        collidable: true,
                        material: {
                          ...selectedObject.material,
                          opacity: 1,
                        },
                      }),
                });
              }}
              className="accent-sky-400 w-4 h-4"
            />
          </div>
          {(selectedObject.isWater || selectedObject.type === 'water') && (
            <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 space-y-2.5">
              <p className="text-[10px] text-sky-200/90 leading-relaxed">
                ผู้เล่นสามารถลงไปว่ายน้ำในพาร์ตนี้ได้จริง (Space ว่ายขึ้น · C/Ctrl ดำน้ำ)
              </p>
              <NumericSlider
                label="ความแรงคลื่นน้ำ"
                value={selectedObject.waterWaveStrength ?? 0.55}
                min={0}
                max={2}
                step={0.05}
                decimals={2}
                accentClass="accent-sky-400"
                labelClassName="text-[11px] text-slate-300"
                onChange={(v) => onUpdate(selectedObject.id, { waterWaveStrength: v })}
              />
              <NumericSlider
                label="ความเร็วคลื่นน้ำ"
                value={selectedObject.waterWaveSpeed ?? 1.0}
                min={0}
                max={4}
                step={0.1}
                decimals={1}
                unit="x"
                accentClass="accent-sky-400"
                labelClassName="text-[11px] text-slate-300"
                onChange={(v) => onUpdate(selectedObject.id, { waterWaveSpeed: v })}
              />
              <label className="flex items-center justify-between text-[11px] text-slate-300">
                <span>สีน้ำลึก (Deep Color)</span>
                <input
                  type="color"
                  value={selectedObject.waterDeepColor || '#0369a1'}
                  onChange={(e) => onUpdate(selectedObject.id, { waterDeepColor: e.target.value })}
                  className="w-7 h-6 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                />
              </label>
            </div>
          )}
        </section>

        {/* Physics & Gameplay */}
        <section className="space-y-2.5 pt-4 border-t border-[#282e3a]">
          <h3 className="text-xs font-semibold text-slate-200">{t('studio.physicsBehavior')}</h3>
          <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
            <span>{t('studio.anchored')}</span>
            <input
              type="checkbox"
              checked={selectedObject.anchored}
              onChange={(e) => onUpdate(selectedObject.id, { anchored: e.target.checked })}
              className="accent-blue-500 w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
            <span>{t('studio.canCollide')}</span>
            <input
              type="checkbox"
              checked={selectedObject.collidable}
              onChange={(e) => onUpdate(selectedObject.id, { collidable: e.target.checked })}
              className="accent-blue-500 w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
            <span>ตรวจจับการสัมผัส (CanTouch)</span>
            <input
              type="checkbox"
              checked={selectedObject.canTouch !== false}
              onChange={(e) => onUpdate(selectedObject.id, { canTouch: e.target.checked })}
              className="accent-blue-500 w-4 h-4"
            />
          </label>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">{t('studio.mass')}</span>
              <input
                type="number"
                step={0.5}
                value={selectedObject.mass ?? 1}
                onChange={(e) =>
                  onUpdate(selectedObject.id, { mass: Math.max(0.01, Number(e.target.value) || 1) })
                }
                className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs font-mono-num text-slate-100 outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">{t('studio.friction')}</span>
              <input
                type="number"
                step={0.05}
                value={selectedObject.friction ?? 0.5}
                onChange={(e) =>
                  onUpdate(selectedObject.id, {
                    friction: Number.isFinite(Number(e.target.value)) ? Number(e.target.value) : 0.5,
                  })
                }
                className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs font-mono-num text-slate-100 outline-none"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-[11px] text-slate-400">Collision Group</span>
            <input
              type="text"
              value={selectedObject.collisionGroup || 'Default'}
              onChange={(e) => onUpdate(selectedObject.id, { collisionGroup: e.target.value.slice(0, 32) })}
              className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1 text-xs text-slate-100 outline-none"
            />
          </label>

          <label className="block space-y-1 pt-1">
            <span className="text-[11px] text-slate-400 font-medium">{t('studio.triggerTag')}</span>
            <input
              type="text"
              value={selectedObject.triggerTag || ''}
              placeholder="boost_pad, goal, door"
              onChange={(e) => onUpdate(selectedObject.id, { triggerTag: e.target.value.slice(0, 40) })}
              className="w-full bg-[#111317] border border-[#282e3a] focus:border-blue-500 rounded px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-slate-400 font-medium">{t('studio.instancingGroup')}</span>
            <input
              type="text"
              value={selectedObject.instancedGroup || ''}
              placeholder={t('studio.instancingHint')}
              onChange={(e) => onUpdate(selectedObject.id, { instancedGroup: e.target.value.slice(0, 32) })}
              className="w-full bg-[#111317] border border-[#282e3a] focus:border-[#00a2ff] rounded px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 outline-none"
            />
          </label>

          {/* Creator-Placed Eye Adaptation Zone Controls */}
          {selectedObject.type !== 'spawn' &&
            selectedObject.type !== 'water' &&
            selectedObject.id !== 'baseplate_main' && (() => {
              const ea: EyeAdaptConfig = selectedObject.eyeAdapt || {
                enabled: false,
                direction: 'front',
                cooldownSec: 5,
                blurStrength: 2.5,
                bloomStrength: 0.55,
                durationSec: 2.2,
                affectBlur: true,
                affectBloom: true,
                affectKeyLight: true,
                ignoreAtNight: true,
                checkNearbyLight: true,
                triggerOnce: false,
                showGuideInStudio: true,
              };
              const patchEa = (patch: Partial<EyeAdaptConfig>) => {
                onUpdate(selectedObject.id, {
                  collidable: false,
                  eyeAdapt: { ...ea, ...patch },
                });
              };
              return (
                <div className="space-y-2.5 pt-2.5 border-t border-[#202633]">
                  <label className="flex items-center justify-between text-xs text-[#00a2ff] font-medium cursor-pointer">
                    <span className="flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5" />
                      <span>โซนปรับแสงสายตา (Eye Adapt Zone)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedObject.eyeAdapt?.enabled)}
                      onChange={(e) => {
                        const on = e.target.checked;
                        onUpdate(selectedObject.id, {
                          collidable: on ? false : selectedObject.collidable,
                          castShadow: on ? false : selectedObject.castShadow,
                          material: on
                            ? { ...selectedObject.material, opacity: Math.min(selectedObject.material.opacity, 0.25), reflectance: 0 }
                            : selectedObject.material,
                          eyeAdapt: { ...ea, enabled: on },
                        });
                      }}
                      className="accent-[#00a2ff]"
                    />
                  </label>

                  {selectedObject.eyeAdapt && (
                    <div className="space-y-2 rounded-lg bg-[#080a0f] border border-[#202633] p-2.5 text-[11px]">
                      <label className="block space-y-1">
                        <span className="text-slate-400">ทิศทางที่ต้องก้าวผ่าน</span>
                        <select
                          value={ea.direction}
                          onChange={(e) => patchEa({ direction: e.target.value as EyeAdaptDirection })}
                          className="w-full bg-[#111317] border border-[#202633] focus:border-[#00a2ff] rounded px-2 py-1 text-xs text-slate-100 outline-none"
                        >
                          <option value="any">ทุกทิศทาง (Any)</option>
                          <option value="front">ด้านหน้า → ด้านหลัง (Front)</option>
                          <option value="back">ด้านหลัง → ด้านหน้า (Back)</option>
                          <option value="left">ด้านซ้าย (Left)</option>
                          <option value="right">ด้านขวา (Right)</option>
                          <option value="top">จากด้านบนลงล่าง (Top)</option>
                          <option value="bottom">จากด้านล่างขึ้นบน (Bottom)</option>
                        </select>
                      </label>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-0.5">
                          <span className="text-slate-400">คูลดาวน์ (วิ)</span>
                          <input
                            type="number"
                            min={0}
                            max={120}
                            step={0.5}
                            value={ea.cooldownSec}
                            onChange={(e) => patchEa({ cooldownSec: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-full bg-[#111317] border border-[#202633] rounded px-2 py-1 text-xs text-slate-100 font-mono-num"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-400">ระยะเวลา (วิ)</span>
                          <input
                            type="number"
                            min={0.25}
                            max={20}
                            step={0.1}
                            value={ea.durationSec}
                            onChange={(e) => patchEa({ durationSec: Math.max(0.25, Number(e.target.value) || 0.25) })}
                            className="w-full bg-[#111317] border border-[#202633] rounded px-2 py-1 text-xs text-slate-100 font-mono-num"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-400">ความแรงเบลอ (px)</span>
                          <input
                            type="number"
                            min={0}
                            max={12}
                            step={0.25}
                            value={ea.blurStrength}
                            onChange={(e) => patchEa({ blurStrength: Math.max(0, Math.min(12, Number(e.target.value) || 0)) })}
                            className="w-full bg-[#111317] border border-[#202633] rounded px-2 py-1 text-xs text-slate-100 font-mono-num"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-400">ความแรงแสงฟุ้ง</span>
                          <input
                            type="number"
                            min={0}
                            max={2}
                            step={0.05}
                            value={ea.bloomStrength}
                            onChange={(e) => patchEa({ bloomStrength: Math.max(0, Math.min(2, Number(e.target.value) || 0)) })}
                            className="w-full bg-[#111317] border border-[#202633] rounded px-2 py-1 text-xs text-slate-100 font-mono-num"
                          />
                        </label>
                      </div>

                      <div className="pt-1 border-t border-[#1b2130] space-y-1.5">
                        <div className="text-[10px] text-slate-400 font-medium">เปิด/ปิดระบบย่อยในบล็อกนี้</div>
                        <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-slate-200">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={ea.affectBlur} onChange={(e) => patchEa({ affectBlur: e.target.checked })} className="accent-[#00a2ff]" />
                            <span>เบลอสายตา</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={ea.affectBloom} onChange={(e) => patchEa({ affectBloom: e.target.checked })} className="accent-[#00a2ff]" />
                            <span>แสงฟุ้ง/สว่าง</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={ea.affectKeyLight} onChange={(e) => patchEa({ affectKeyLight: e.target.checked })} className="accent-[#00a2ff]" />
                            <span>เร่งแสงแดด</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={ea.ignoreAtNight} onChange={(e) => patchEa({ ignoreAtNight: e.target.checked })} className="accent-[#ff2a3c]" />
                            <span>ปิดตอนกลางคืน</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer col-span-2">
                            <input type="checkbox" checked={ea.checkNearbyLight} onChange={(e) => patchEa({ checkNearbyLight: e.target.checked })} className="accent-[#ff2a3c]" />
                            <span>ไม่ทำงานถ้ามีแสง/ผ่านแสงในที่ร่มแล้ว</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={Boolean(ea.triggerOnce)} onChange={(e) => patchEa({ triggerOnce: e.target.checked })} className="accent-[#00a2ff]" />
                            <span>ทำงานครั้งเดียว</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={ea.showGuideInStudio !== false} onChange={(e) => patchEa({ showGuideInStudio: e.target.checked })} className="accent-[#00a2ff]" />
                            <span>แสดงลูกศรในสตูดิโอ</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

          {(selectedObject.type === 'collectible' || selectedObject.isTool) && (
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400 font-medium">{t('studio.collectibleName')}</span>
              <input
                type="text"
                value={selectedObject.itemName || ''}
                placeholder={t('studio.enterName')}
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

          {/* Creator-Built Holdable Tool / Handle Configuration */}
          {selectedObject.type !== 'spawn' &&
            selectedObject.type !== 'water' &&
            selectedObject.id !== 'baseplate_main' && (
              <div className="space-y-2.5 pt-2.5 border-t border-[#222733]">
                <label className="flex items-center justify-between text-xs text-amber-200 font-medium cursor-pointer">
                  <span>ให้ผู้เล่นเก็บและถือในมือได้ (Custom Tool / Handle)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedObject.isTool || selectedObject.type === 'collectible')}
                    onChange={(e) => {
                      const on = e.target.checked;
                      onUpdate(selectedObject.id, {
                        isTool: on,
                        itemName: on ? selectedObject.itemName || selectedObject.name : selectedObject.itemName,
                        itemColor: on ? selectedObject.itemColor || selectedObject.material.color : selectedObject.itemColor,
                        toolGripOffset: on ? selectedObject.toolGripOffset || [0, -0.35, -0.35] : selectedObject.toolGripOffset,
                        toolGripRotation: on ? selectedObject.toolGripRotation || [-65, 0, 0] : selectedObject.toolGripRotation,
                        toolGripScale: on ? selectedObject.toolGripScale ?? 0.65 : selectedObject.toolGripScale,
                        toolHideOnPickup: on ? selectedObject.toolHideOnPickup !== false : selectedObject.toolHideOnPickup,
                      });
                    }}
                    className="accent-amber-400 w-4 h-4"
                  />
                </label>

                {(selectedObject.isTool || selectedObject.type === 'collectible') && (
                  <div className="space-y-2 pl-2 border-l-2 border-amber-400/40">
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { label: 'ดาบ', off: [0, -0.45, -0.45] as [number, number, number], rot: [-70, 0, 0] as [number, number, number], sc: 0.7 },
                          { label: 'คทา/ไฟฉาย', off: [0, -0.38, -0.32] as [number, number, number], rot: [-85, 0, 0] as [number, number, number], sc: 0.65 },
                          { label: 'โล่/บล็อก', off: [0, -0.25, -0.45] as [number, number, number], rot: [0, 0, 0] as [number, number, number], sc: 0.5 },
                          { label: 'แก้ว/ไอเทม', off: [0, -0.42, -0.25] as [number, number, number], rot: [0, 0, 0] as [number, number, number], sc: 0.55 },
                        ]
                      ).map((gp) => (
                        <button
                          key={gp.label}
                          type="button"
                          onClick={() =>
                            onUpdate(selectedObject.id, {
                              toolGripOffset: gp.off,
                              toolGripRotation: gp.rot,
                              toolGripScale: gp.sc,
                            })
                          }
                          className="px-2 py-0.5 rounded bg-[#20242d] hover:bg-[#2c3340] text-[10px] text-amber-200 border border-[#2f3644] cursor-pointer"
                        >
                          {gp.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                        <label key={axis} className="space-y-0.5">
                          <span className="text-[10px] text-slate-400">Handle {axis}</span>
                          <input
                            type="number"
                            step={0.05}
                            value={(selectedObject.toolGripOffset || [0, -0.35, -0.35])[idx]}
                            onChange={(e) => {
                              const cur: [number, number, number] = [
                                ...(selectedObject.toolGripOffset || [0, -0.35, -0.35]),
                              ] as [number, number, number];
                              cur[idx] = Number(e.target.value) || 0;
                              onUpdate(selectedObject.id, { toolGripOffset: cur });
                            }}
                            className="w-full bg-[#111317] border border-[#282e3a] rounded px-1.5 py-1 text-[10px] text-slate-100 outline-none"
                          />
                        </label>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {(['RX', 'RY', 'RZ'] as const).map((axis, idx) => (
                        <label key={axis} className="space-y-0.5">
                          <span className="text-[10px] text-slate-400">หมุน {axis}°</span>
                          <input
                            type="number"
                            step={5}
                            value={(selectedObject.toolGripRotation || [-65, 0, 0])[idx]}
                            onChange={(e) => {
                              const cur: [number, number, number] = [
                                ...(selectedObject.toolGripRotation || [-65, 0, 0]),
                              ] as [number, number, number];
                              cur[idx] = Number(e.target.value) || 0;
                              onUpdate(selectedObject.id, { toolGripRotation: cur });
                            }}
                            className="w-full bg-[#111317] border border-[#282e3a] rounded px-1.5 py-1 text-[10px] text-slate-100 outline-none"
                          />
                        </label>
                      ))}
                    </div>

                    <NumericSlider
                      label="ขนาดเมื่อถือในมือ (Handle Scale)"
                      value={selectedObject.toolGripScale ?? 0.65}
                      min={0.15}
                      max={2.0}
                      step={0.05}
                      decimals={2}
                      accentClass="accent-amber-400"
                      labelClassName="text-[10px] text-slate-400"
                      onChange={(v) => onUpdate(selectedObject.id, { toolGripScale: v })}
                    />

                    <label className="flex items-center justify-between text-[10px] text-slate-300 cursor-pointer">
                      <span>เก็บแล้วซ่อนจากพื้น</span>
                      <input
                        type="checkbox"
                        checked={selectedObject.toolHideOnPickup !== false}
                        onChange={(e) => onUpdate(selectedObject.id, { toolHideOnPickup: e.target.checked })}
                        className="accent-amber-400 w-3.5 h-3.5"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
        </section>

        {/* Humanoid & Bone Rigging Editor */}
        <section className="space-y-3 pt-4 border-t border-[#282e3a]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-sky-400" />
              <h3 className="text-xs font-semibold text-slate-200">{t('studio.humanoidRig')}</h3>
            </div>
            {humanoid && (
              <button
                type="button"
                onClick={() => onUpdate(selectedObject.id, { humanoid: undefined })}
                className="text-[10px] text-rose-400 hover:underline cursor-pointer"
              >
                {t('studio.removeHumanoid')}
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
              <span>{t('studio.addHumanoid')}</span>
            </button>
          ) : (
            <div className="space-y-3">
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>{t('studio.enableHumanoid')}</span>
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
                <span className="text-[10px] text-slate-400">{t('studio.autoIdleAnimation')} (autoIdleAnim)</span>
                <input
                  type="text"
                  value={humanoid.autoIdleAnim}
                  placeholder="เช่น Wave"
                  onChange={(e) => updateHumanoid({ autoIdleAnim: e.target.value.slice(0, 32) })}
                  className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs text-slate-100 outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[10px] text-slate-400">{t('studio.humanoidBehaviorScript')}</span>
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
                    {t('studio.bones')} ({humanoid.bones.length}/{MAX_BONES_PER_HUMANOID})
                  </span>
                  <button
                    type="button"
                    onClick={addBone}
                    className="px-2 py-0.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-[10px] text-slate-200 cursor-pointer"
                  >
                    + {t('studio.addBone')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => updateHumanoid({ bones: createR6BonePreset() })}
                  className="w-full py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] border border-[#2f3645] text-[11px] text-sky-300 cursor-pointer"
                >
                  {t('studio.createR6Bones')}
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
                          title={t('studio.removeBone')}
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
                        <option value="">{t('studio.parentRoot')}</option>
                        {humanoid.bones
                          .filter((other) => other.id !== bone.id)
                          .map((other) => (
                            <option key={other.id} value={other.id}>
                              {t('studio.parent')}: {other.name}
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
        </>
        )}
      </div>
    </aside>
  );
}
