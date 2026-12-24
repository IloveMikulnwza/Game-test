import type { BuiltinTextureId } from './textureLibrary.ts';

export type BuiltinSoundPresetId =
  | 'sfx_coin'
  | 'sfx_jump'
  | 'sfx_bounce'
  | 'sfx_splash'
  | 'sfx_win'
  | 'sfx_laser'
  | 'sfx_click'
  | 'sfx_fire'
  | 'sfx_wind'
  | 'sfx_step_metal'
  | 'sfx_step_wood'
  | 'sfx_step_grass';

export interface NumericAssetEntry {
  numericId: number;
  kind: 'texture' | 'sound' | 'animation' | 'image' | 'audio' | 'model';
  refId: string; // e.g. 'brick', 'sfx_coin', 'ast_audio_...'
  name: string;
}

export const BUILTIN_TEXTURE_NUMERIC_IDS: Record<string, number> = {
  studs: 100001,
  grass: 100002,
  wood: 100003,
  brick: 100004,
  concrete: 100005,
  metal: 100006,
  sand: 100007,
  water: 100008,
  checker: 100009,
  glass: 100010,
  marble: 100011,
  neon_grid: 100012,
};

export interface BuiltinSoundCatalogItem {
  numericId: number;
  id: BuiltinSoundPresetId;
  name: string;
  label: string;
  category: string;
}

export const BUILTIN_SOUND_CATALOG: readonly BuiltinSoundCatalogItem[] = [
  { numericId: 101001, id: 'sfx_coin', name: 'เก็บเหรียญ / ไอเทม', label: 'เก็บเหรียญ / ไอเทม', category: 'UI / Pickup' },
  { numericId: 101002, id: 'sfx_jump', name: 'กระโดดมาตรฐาน', label: 'กระโดดมาตรฐาน', category: 'Action' },
  { numericId: 101003, id: 'sfx_bounce', name: 'แท่นเด้ง JumpPad', label: 'แท่นเด้ง JumpPad', category: 'Action' },
  { numericId: 101004, id: 'sfx_splash', name: 'น้ำกระเซ็น Splash', label: 'น้ำกระเซ็น Splash', category: 'Water' },
  { numericId: 101005, id: 'sfx_win', name: 'เสียงชนะ / ด่านผ่าน', label: 'เสียงชนะ / ด่านผ่าน', category: 'UI / Pickup' },
  { numericId: 101006, id: 'sfx_laser', name: 'แสงเลเซอร์ / พลังงาน', label: 'แสงเลเซอร์ / พลังงาน', category: 'Sci-Fi' },
  { numericId: 101007, id: 'sfx_click', name: 'คลิกปุ่ม / สวิตช์', label: 'คลิกปุ่ม / สวิตช์', category: 'UI / Pickup' },
  { numericId: 101008, id: 'sfx_fire', name: 'เปลวไฟลุก / คบเพลิง', label: 'เปลวไฟลุก / คบเพลิง', category: 'Ambience' },
  { numericId: 101009, id: 'sfx_wind', name: 'ลมบรรยากาศ', label: 'ลมบรรยากาศ', category: 'Ambience' },
  { numericId: 101010, id: 'sfx_step_metal', name: 'เสียงโลหะกระทบ', label: 'เสียงโลหะกระทบ', category: 'Foley' },
  { numericId: 101011, id: 'sfx_step_wood', name: 'เสียงไม้เคาะ', label: 'เสียงไม้เคาะ', category: 'Foley' },
  { numericId: 101012, id: 'sfx_step_grass', name: 'เสียงพุ่มหญ้า', label: 'เสียงพุ่มหญ้า', category: 'Foley' },
];

export const BUILTIN_ANIM_NUMERIC_IDS: Record<string, number> = {
  Wave: 102001,
  Idle: 102002,
  Walk: 102003,
  Run: 102004,
  Jump: 102005,
  Climb: 102006,
  Swim: 102007,
  Fall: 102008,
};

export const BUILTIN_ANIMATION_NUMERIC_IDS: Record<string, number> = {
  wave: 102001,
  idle: 102002,
  walk: 102003,
  run: 102004,
  jump: 102005,
  climb: 102006,
  swim: 102007,
  fall: 102008,
};

const CUSTOM_NUM_MAP_KEY = 'korabox-numeric-asset-map';
const customRefToNum = new Map<string, number>();
const customNumToRef = new Map<number, NumericAssetEntry>();
let nextCustomNumericId = 200001;

function loadPersistedCustomMap() {
  if (typeof window === 'undefined' || customRefToNum.size > 0) return;
  try {
    const raw = localStorage.getItem(CUSTOM_NUM_MAP_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Array<NumericAssetEntry>;
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item.numericId === 'number' && typeof item.refId === 'string') {
          customRefToNum.set(item.refId, item.numericId);
          customNumToRef.set(item.numericId, item);
          if (item.numericId >= nextCustomNumericId) {
            nextCustomNumericId = item.numericId + 1;
          }
        }
      }
    }
  } catch {
    // ignore storage failures
  }
}

function savePersistedCustomMap() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_NUM_MAP_KEY, JSON.stringify(Array.from(customNumToRef.values())));
  } catch {
    // ignore
  }
}

export function registerCustomNumericAsset(
  refId: string,
  kind: 'image' | 'audio' | 'model',
  name: string,
  preferredNumericId?: number
): number {
  loadPersistedCustomMap();
  const existing = customRefToNum.get(refId);
  if (existing) return existing;
  const numId =
    typeof preferredNumericId === 'number' && Number.isFinite(preferredNumericId) && preferredNumericId >= 200000
      ? Math.round(preferredNumericId)
      : nextCustomNumericId++;
  if (numId >= nextCustomNumericId) nextCustomNumericId = numId + 1;
  const entry: NumericAssetEntry = { numericId: numId, kind, refId, name };
  customRefToNum.set(refId, numId);
  customNumToRef.set(numId, entry);
  savePersistedCustomMap();
  return numId;
}

export function getTextureNumericId(textureId: string): number | null {
  return BUILTIN_TEXTURE_NUMERIC_IDS[textureId] ?? null;
}

export function resolveTextureByInput(input: string | number): {
  textureId?: string;
  builtinTextureId?: BuiltinTextureId;
  customAssetId?: string;
} | null {
  loadPersistedCustomMap();
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  const cleanNum = Number(raw.replace(/^kbx:\/\/?/i, '').replace(/^rbxassetid:\/\/?/i, ''));
  if (Number.isFinite(cleanNum) && cleanNum >= 100000) {
    for (const [texId, n] of Object.entries(BUILTIN_TEXTURE_NUMERIC_IDS)) {
      if (n === cleanNum) return { textureId: texId, builtinTextureId: texId as BuiltinTextureId };
    }
    const custom = customNumToRef.get(cleanNum);
    if (custom && custom.kind === 'image') return { customAssetId: custom.refId };
  }
  if (BUILTIN_TEXTURE_NUMERIC_IDS[raw] !== undefined) {
    return { textureId: raw, builtinTextureId: raw as BuiltinTextureId };
  }
  if (customRefToNum.has(raw)) return { customAssetId: raw };
  if (raw.startsWith('ast_image_')) return { customAssetId: raw };
  return null;
}

export function resolveSoundByInput(input: string | number): {
  builtinId?: BuiltinSoundPresetId;
  presetId?: BuiltinSoundPresetId;
  customAssetId?: string;
  numericId?: number;
  label: string;
} | null {
  loadPersistedCustomMap();
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  const cleanNum = Number(raw.replace(/^kbx:\/\/?/i, '').replace(/^rbxassetid:\/\/?/i, ''));
  if (Number.isFinite(cleanNum) && cleanNum >= 100000) {
    const builtin = BUILTIN_SOUND_CATALOG.find((s) => s.numericId === cleanNum);
    if (builtin) {
      return { builtinId: builtin.id, presetId: builtin.id, numericId: builtin.numericId, label: builtin.name };
    }
    const custom = customNumToRef.get(cleanNum);
    if (custom && custom.kind === 'audio') {
      return { customAssetId: custom.refId, numericId: custom.numericId, label: custom.name };
    }
  }
  const byIdOrName = BUILTIN_SOUND_CATALOG.find(
    (s) => s.id.toLowerCase() === raw.toLowerCase() || s.name.toLowerCase() === raw.toLowerCase()
  );
  if (byIdOrName) {
    return { builtinId: byIdOrName.id, presetId: byIdOrName.id, numericId: byIdOrName.numericId, label: byIdOrName.name };
  }
  const customByName = Array.from(customNumToRef.values()).find(
    (c) => c.kind === 'audio' && (c.refId === raw || c.name.toLowerCase() === raw.toLowerCase())
  );
  if (customByName) {
    return { customAssetId: customByName.refId, numericId: customByName.numericId, label: customByName.name };
  }
  if (raw.startsWith('ast_audio_')) {
    return { customAssetId: raw, label: raw };
  }
  return null;
}

export function getCustomAssetNumericId(refId: string): number | undefined {
  loadPersistedCustomMap();
  return customRefToNum.get(refId);
}
