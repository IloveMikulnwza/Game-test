import {
  Landmark,
  Box,
  Circle,
  Cone,
  Cylinder,
  Donut,
  Eye,
  Flag,
  Gem,
  Layers,
  Lightbulb,
  Search,
  Sparkles,
  Trash2,
  Trees,
  Triangle,
  Waves,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createId } from '../engine/coreKernel.ts';
import type { SceneObject } from '../engine/types.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import {
  deleteSpawnableModel,
  listSpawnableModels,
  type SpawnableModelRecord,
} from '../storage/modelingStore.ts';

interface StudioToolboxProps {
  onInsertObjects: (items: SceneObject[]) => void;
}

interface ToolboxPreset {
  id: string;
  label: string;
  category: 'parts' | 'gameplay' | 'environment';
  description: string;
  icon: typeof Box;
  accent: string;
  build: () => SceneObject[];
}

const TOOLBOX_PRESETS: ToolboxPreset[] = [
  {
    id: 'part_block',
    label: 'บล็อกพื้นฐาน',
    category: 'parts',
    description: 'ชิ้นส่วนสี่เหลี่ยม 4x1x4',
    icon: Box,
    accent: 'text-slate-300',
    build: () => [
      {
        id: createId('block'),
        name: 'Part_Block',
        type: 'block',
        position: [0, 1, 0],
        rotation: [0, 0, 0],
        scale: [4, 1, 4],
        material: { color: '#64748b', roughness: 0.55, metalness: 0.12, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'part_wall',
    label: 'กำแพงกันตก',
    category: 'parts',
    description: 'กำแพงสูงสำหรับกั้นฉาก',
    icon: Box,
    accent: 'text-slate-400',
    build: () => [
      {
        id: createId('wall'),
        name: 'Wall_Guard',
        type: 'block',
        position: [0, 2, -6],
        rotation: [0, 0, 0],
        scale: [10, 4, 0.8],
        material: { color: '#475569', roughness: 0.72, metalness: 0.08, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'part_sphere',
    label: 'ทรงกลมตกแต่ง',
    category: 'parts',
    description: 'ลูกบอล PBR ผิวมัน',
    icon: Circle,
    accent: 'text-blue-400',
    build: () => [
      {
        id: createId('sphere'),
        name: 'Sphere_Prop',
        type: 'sphere',
        position: [0, 1.5, 0],
        rotation: [0, 0, 0],
        scale: [2, 2, 2],
        material: { color: '#3b82f6', roughness: 0.28, metalness: 0.2, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'part_cylinder',
    label: 'เสากลม',
    category: 'parts',
    description: 'เสาตกแต่งทรงกระบอก',
    icon: Cylinder,
    accent: 'text-emerald-400',
    build: () => [
      {
        id: createId('cyl'),
        name: 'Pillar',
        type: 'cylinder',
        position: [0, 2.5, 0],
        rotation: [0, 0, 0],
        scale: [1.6, 5, 1.6],
        material: { color: '#94a3b8', roughness: 0.45, metalness: 0.25, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'part_ramp',
    label: 'ทางลาดขึ้น',
    category: 'parts',
    description: 'ลิ่มเอียงเดินขึ้นได้',
    icon: Triangle,
    accent: 'text-sky-400',
    build: () => [
      {
        id: createId('ramp'),
        name: 'SlopeRamp',
        type: 'wedge',
        position: [0, 1, 0],
        rotation: [0, Math.PI, 0],
        scale: [4, 2, 5],
        material: { color: '#64748b', roughness: 0.58, metalness: 0.1, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'part_corner_wedge',
    label: 'มุมเข้าโค้ง (CornerWedge)',
    category: 'parts',
    description: 'ลิ่มเข้ามุมหลังคา 3 มิติสไตล์ Roblox',
    icon: Triangle,
    accent: 'text-sky-300',
    build: () => [
      {
        id: createId('cw'),
        name: 'CornerWedge',
        type: 'corner_wedge',
        position: [0, 1, 0],
        rotation: [0, 0, 0],
        scale: [3, 2, 3],
        material: { color: '#64748b', roughness: 0.55, metalness: 0.12, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'part_cone',
    label: 'ทรงกรวย (Cone)',
    category: 'parts',
    description: 'กรวยแหลมสำหรับยอดปราสาท / เสา',
    icon: Cone,
    accent: 'text-amber-300',
    build: () => [
      {
        id: createId('cone'),
        name: 'ConePart',
        type: 'cone',
        position: [0, 1.5, 0],
        rotation: [0, 0, 0],
        scale: [2.5, 3, 2.5],
        material: { color: '#f59e0b', roughness: 0.45, metalness: 0.2, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'part_torus',
    label: 'วงแหวน (Torus Ring)',
    category: 'parts',
    description: 'วงแหวนเช็กพอยต์ / ห่วงลอยฟ้า',
    icon: Donut,
    accent: 'text-cyan-300',
    build: () => [
      {
        id: createId('torus'),
        name: 'RingTorus',
        type: 'torus',
        position: [0, 2.5, 0],
        rotation: [0, 0, 0],
        scale: [3.2, 3.2, 1.4],
        material: { color: '#06b6d4', roughness: 0.25, metalness: 0.35, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'part_arch',
    label: 'ซุ้มโค้งเดินลอด (Arch)',
    category: 'parts',
    description: 'ซุ้มประตูโค้งเดินลอดผ่านตรงกลางได้จริง',
    icon: Landmark,
    accent: 'text-indigo-300',
    build: () => [
      {
        id: createId('arch'),
        name: 'StoneArch',
        type: 'arch',
        position: [0, 2.5, 0],
        rotation: [0, 0, 0],
        scale: [6, 5, 2],
        material: { color: '#64748b', roughness: 0.85, metalness: 0.05, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'part_solid_stairs',
    label: 'บันไดทึบชิ้นเดียว (Solid Stairs)',
    category: 'parts',
    description: 'บล็อกบันได 4 ขั้นสำเร็จรูปเดินขึ้นลงลื่นไหล',
    icon: Layers,
    accent: 'text-emerald-300',
    build: () => [
      {
        id: createId('stairs'),
        name: 'SolidStairs',
        type: 'stairs',
        position: [0, 1.2, 0],
        rotation: [0, 0, 0],
        scale: [4.5, 2.4, 3.2],
        material: { color: '#475569', roughness: 0.65, metalness: 0.1, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'part_climb_truss',
    label: 'บันไดโครงปีน (Climb Truss)',
    category: 'parts',
    description: 'โครงเหล็กปีนได้รอบทั้ง 4 ด้านสไตล์ Roblox',
    icon: Layers,
    accent: 'text-sky-300',
    build: () => [
      {
        id: createId('truss'),
        name: 'ClimbTruss',
        type: 'truss',
        position: [0, 4, 0],
        rotation: [0, 0, 0],
        scale: [1.8, 8, 1.8],
        material: { color: '#64748b', roughness: 0.35, metalness: 0.72, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'part_water',
    label: 'บ่อน้ำ / ผิวน้ำ (Water Part)',
    category: 'parts',
    description: 'พาร์ตน้ำโปร่งใสมีคลื่นไหว ลงไปว่ายน้ำได้จริง',
    icon: Waves,
    accent: 'text-sky-400',
    build: () => [
      {
        id: createId('water'),
        name: 'WaterVolume',
        type: 'water',
        isWater: true,
        waterWaveStrength: 0.6,
        waterWaveSpeed: 1.0,
        waterDeepColor: '#0369a1',
        position: [0, 2, 0],
        rotation: [0, 0, 0],
        scale: [12, 4, 12],
        material: { color: '#0ea5e9', roughness: 0.08, metalness: 0.05, opacity: 0.62 },
        anchored: true,
        collidable: false,
        castShadow: false,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'prefab_stairs',
    label: 'บันได 4 ขั้น',
    category: 'parts',
    description: 'ชุดแท่นไล่ระดับแบบ Instancing',
    icon: Box,
    accent: 'text-indigo-400',
    build: () =>
      [0, 1, 2, 3].map((idx) => ({
        id: createId('stair'),
        name: `Stair_${idx + 1}`,
        type: 'block' as const,
        position: [0, 0.5 + idx * 0.9, -idx * 2.2],
        rotation: [0, 0, 0] as [number, number, number],
        scale: [4.5, 0.7, 2] as [number, number, number],
        material: { color: '#475569', roughness: 0.55, metalness: 0.14, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
        instancedGroup: 'stairs',
      })),
  },
  {
    id: 'gp_spawn',
    label: 'จุดเกิดผู้เล่น',
    category: 'gameplay',
    description: 'SpawnLocation พร้อมทิศหันหน้า',
    icon: Flag,
    accent: 'text-blue-400',
    build: () => [
      {
        id: createId('spawn'),
        name: 'SpawnLocation',
        type: 'spawn',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [4, 0.35, 4],
        material: { color: '#2563eb', roughness: 0.35, metalness: 0.3, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
        triggerTag: 'spawn',
      },
    ],
  },
  {
    id: 'gp_jump_pad',
    label: 'แท่นดีดตัว (JumpPad)',
    category: 'gameplay',
    description: 'ผูกแท็ก boost_pad อัตโนมัติ',
    icon: Sparkles,
    accent: 'text-cyan-400',
    build: () => [
      {
        id: createId('pad'),
        name: 'JumpPad',
        type: 'trigger',
        position: [0, 0.15, 0],
        rotation: [0, 0, 0],
        scale: [3, 0.3, 3],
        material: {
          color: '#0ea5e9',
          roughness: 0.25,
          metalness: 0.4,
          opacity: 1,
          emissive: '#0284c7',
          emissiveIntensity: 0.55,
        },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
        triggerTag: 'boost_pad',
      },
    ],
  },
  {
    id: 'gp_coin',
    label: 'เหรียญทองเก็บได้',
    category: 'gameplay',
    description: 'เข้าช่องเก็บของอัตโนมัติ',
    icon: Gem,
    accent: 'text-amber-400',
    build: () => [
      {
        id: createId('coin'),
        name: 'GoldCoin',
        type: 'collectible',
        position: [0, 1.5, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        material: {
          color: '#f59e0b',
          roughness: 0.2,
          metalness: 0.85,
          opacity: 1,
          emissive: '#b45309',
          emissiveIntensity: 0.35,
        },
        anchored: true,
        collidable: false,
        visible: true,
        locked: false,
        triggerTag: 'coin',
        itemName: 'เหรียญทอง',
        itemColor: '#f59e0b',
      },
    ],
  },
  {
    id: 'gp_crystal',
    label: 'คริสตัลชัยชนะ',
    category: 'gameplay',
    description: 'แท็ก goal สำหรับฉากจบ',
    icon: Gem,
    accent: 'text-sky-300',
    build: () => [
      {
        id: createId('goal'),
        name: 'GoalCrystal',
        type: 'collectible',
        position: [0, 2.2, 0],
        rotation: [0, 0, 0],
        scale: [1.5, 1.5, 1.5],
        material: {
          color: '#38bdf8',
          roughness: 0.12,
          metalness: 0.45,
          opacity: 1,
          emissive: '#0284c7',
          emissiveIntensity: 0.7,
        },
        anchored: true,
        collidable: false,
        visible: true,
        locked: false,
        triggerTag: 'goal',
        itemName: 'คริสตัลชัยชนะ',
        itemColor: '#38bdf8',
      },
    ],
  },
  {
    id: 'gp_eye_adapt',
    label: 'โซนปรับแสงสายตา (Eye Adapt)',
    category: 'gameplay',
    description: 'เดินผ่านเพื่อปรับแสง/เบลอสายตา ตั้งทิศทาง คูลดาวน์ และเปิดปิดระบบได้',
    icon: Eye,
    accent: 'text-[#00a2ff]',
    build: () => [
      {
        id: createId('eyeadapt'),
        name: 'EyeAdaptZone',
        type: 'trigger',
        position: [0, 3, 0],
        rotation: [0, 0, 0],
        scale: [6, 6, 1.5],
        material: {
          color: '#00a2ff',
          roughness: 0.4,
          metalness: 0,
          opacity: 0.22,
          reflectance: 0,
        },
        anchored: true,
        collidable: false,
        castShadow: false,
        visible: true,
        locked: false,
        triggerTag: 'eye_adapt',
        eyeAdapt: {
          enabled: true,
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
        },
      },
    ],
  },
  {
    id: 'env_tree',
    label: 'ต้นสนตกแต่ง',
    category: 'environment',
    description: 'ต้นไม้ 3 ชั้นน้ำหนักเบา',
    icon: Trees,
    accent: 'text-emerald-400',
    build: () => [
      {
        id: createId('tree'),
        name: 'PineTree',
        type: 'prop_tree',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        material: { color: '#2f6f4e', roughness: 0.85, metalness: 0, opacity: 1 },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
      },
    ],
  },
  {
    id: 'env_lamp',
    label: 'โคมไฟสว่าง',
    category: 'environment',
    description: 'PointLight พร้อมโคม',
    icon: Lightbulb,
    accent: 'text-amber-300',
    build: () => [
      {
        id: createId('light'),
        name: 'PointLamp',
        type: 'light',
        position: [0, 5, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        material: { color: '#fde68a', roughness: 0.3, metalness: 0.2, opacity: 1 },
        anchored: true,
        collidable: false,
        visible: true,
        locked: false,
      },
    ],
  },
];

export function StudioToolbox({ onInsertObjects }: StudioToolboxProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | 'parts' | 'gameplay' | 'environment' | 'advance'>('all');
  const [spawnModels, setSpawnModels] = useState<SpawnableModelRecord[]>([]);

  useEffect(() => {
    const load = () => listSpawnableModels().then(setSpawnModels).catch(() => {});
    load();
    window.addEventListener('korabox-spawn-models-updated', load);
    return () => window.removeEventListener('korabox-spawn-models-updated', load);
  }, []);

  const filtered = useMemo(() => {
    if (category === 'advance') return [];
    const q = query.trim().toLowerCase();
    return TOOLBOX_PRESETS.filter((preset) => {
      if (category !== 'all' && preset.category !== category) return false;
      if (!q) return true;
      return preset.label.toLowerCase().includes(q) || preset.description.toLowerCase().includes(q);
    });
  }, [query, category]);

  const filteredSpawn = useMemo(() => {
    const q = query.trim().toLowerCase();
    return spawnModels.filter((m) => !q || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q));
  }, [spawnModels, query]);

  const spawnAdvanceModel = (m: SpawnableModelRecord) => {
    const obj: SceneObject = {
      id: createId('adv_model'),
      name: m.name,
      type: 'model',
      position: [0, 0, -4],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      material: { color: '#ffffff', roughness: 0.52, metalness: 0.1, opacity: 1 },
      anchored: true,
      collidable: m.collidable,
      visible: true,
      locked: false,
      castShadow: true,
      customModelAssetId: m.assetId,
      customModelFormat: 'glb',
    };
    onInsertObjects([obj]);
  };

  return (
    <aside className="flex flex-col h-full bg-[#181b22] w-full shrink-0 select-none">
      <div className="px-3.5 py-2.5 border-b border-[#282e3a] flex items-center justify-between">
        <h2 className="text-xs font-semibold text-slate-100">{t('studio.toolbox')}</h2>
        <span className="text-[11px] text-slate-500 font-mono-num">
          {category === 'advance' ? filteredSpawn.length : filtered.length}
        </span>
      </div>

      <div className="p-2.5 space-y-2 border-b border-[#282e3a]">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาโมเดล / พรีแฟบ..."
            className="w-full bg-[#111317] border border-[#282e3a] focus:border-blue-500 rounded pl-8 pr-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 outline-none"
          />
        </div>
        <div className="grid grid-cols-5 gap-1 text-[9px]">
          {[
            { id: 'all' as const, label: 'ทั้งหมด' },
            { id: 'parts' as const, label: 'ชิ้นส่วน' },
            { id: 'gameplay' as const, label: 'เกม' },
            { id: 'environment' as const, label: 'ฉาก' },
            { id: 'advance' as const, label: 'Advance' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`py-1 rounded cursor-pointer transition-colors ${
                category === tab.id
                  ? tab.id === 'advance'
                    ? 'bg-[#00a2ff]/25 text-[#38bdf8] border border-[#00a2ff]/50'
                    : 'bg-blue-600/25 text-blue-300'
                  : 'bg-[#14171d] text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {(category === 'all' || category === 'advance') && filteredSpawn.length > 0 && (
          <div className="space-y-1.5 pb-2 border-b border-[#282e3a]">
            <div className="flex items-center gap-1 text-[10px] font-bold text-[#00a2ff] px-0.5">
              <Sparkles className="w-3 h-3" />
              โมเดล Advance ที่เซฟไว้เสก ({filteredSpawn.length})
            </div>
            {filteredSpawn.map((m) => (
              <div
                key={m.id}
                className="flex items-center gap-2 p-1.5 rounded-md bg-[#111722] border border-[#00a2ff]/35 hover:border-[#00a2ff]"
              >
                <button
                  type="button"
                  onClick={() => spawnAdvanceModel(m)}
                  className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer"
                >
                  {m.thumbnail ? (
                    <img
                      src={m.thumbnail}
                      alt=""
                      className="w-8 h-8 rounded object-cover shrink-0 border border-white/10"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded bg-[#0c1018] flex items-center justify-center shrink-0">
                      <Box className="w-4 h-4 text-[#00a2ff]" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-white truncate">{m.name}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {m.partCount} ชิ้น · {m.boneCount} กระดูก · คลิกเพื่อเสก
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteSpawnableModel(m.id);
                  }}
                  className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                  title="ลบออกจากคลังเสก"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {category === 'advance' && filteredSpawn.length === 0 && (
          <div className="text-[11px] text-slate-400 text-center py-8 px-3 border border-dashed border-[#282e3a] rounded-lg">
            ยังไม่มีโมเดลในคลังเสก — ไปที่หน้า Advance Modeling แล้วกด &ldquo;บันทึกไว้เสกตอนสร้าง&rdquo; ได้เลย
          </div>
        )}

        {filtered.map((preset) => {
          const Icon = preset.icon;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onInsertObjects(preset.build())}
              className="w-full flex items-center gap-2.5 p-2 rounded-md bg-[#14171d] border border-[#282e3a] hover:border-blue-500/60 hover:bg-[#1e2430] text-left transition-colors cursor-pointer"
            >
              <div className="w-8 h-8 rounded bg-[#111317] border border-[#282e3a] flex items-center justify-center shrink-0">
                <Icon className={`w-4 h-4 ${preset.accent}`} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-slate-100 truncate">{preset.label}</div>
                <div className="text-[10px] text-slate-400 truncate">{preset.description}</div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="px-3.5 py-2 border-t border-[#282e3a] text-[10px] text-slate-500">
        คลิกเพื่อวางลงฉากทันที (ปรับต่อได้ใน Inspector)
      </div>
    </aside>
  );
}
