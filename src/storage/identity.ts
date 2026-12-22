import { buildSignedPackage, createId, deepClone } from '../engine/coreKernel.ts';
import type { ProjectPackage } from '../engine/types.ts';

const OWNER_ID_KEY = 'korabox-creator-id';
const OWNER_NAME_KEY = 'korabox-creator-name';
const CAMERA_SENS_KEY = 'korabox-camera-sensitivity';

export const OFFICIAL_OWNER_ID = 'korabox_official';

export interface CreatorIdentity {
  id: string;
  name: string;
}

export function getLocalCreatorIdentity(): CreatorIdentity {
  try {
    let id = localStorage.getItem(OWNER_ID_KEY);
    if (!id || id.length < 6) {
      id = `creator_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
      localStorage.setItem(OWNER_ID_KEY, id);
    }
    let name = localStorage.getItem(OWNER_NAME_KEY);
    if (!name || !name.trim()) {
      name = `Creator_${Math.floor(100 + Math.random() * 899)}`;
      localStorage.setItem(OWNER_NAME_KEY, name);
    }
    return { id, name };
  } catch {
    return { id: 'creator_session', name: 'Creator' };
  }
}

export function setLocalCreatorName(nextName: string): string {
  const clean = nextName.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24) || 'Creator';
  try {
    localStorage.setItem(OWNER_NAME_KEY, clean);
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function isProjectOwnedBy(ownerId: string | undefined, currentCreatorId: string): boolean {
  if (!ownerId) return false;
  return ownerId === currentCreatorId;
}

export function cloneProjectAsOwned(source: ProjectPackage, owner: CreatorIdentity, customName?: string): ProjectPackage {
  return buildSignedPackage({
    id: createId('game'),
    name: customName || `${source.name} (ของฉัน)`,
    description: source.description,
    ownerId: owner.id,
    ownerName: owner.name,
    thumbnail: source.thumbnail,
    objects: deepClone(source.objects),
    nodes: deepClone(source.nodes),
    edges: deepClone(source.edges),
    scripts: deepClone(source.scripts),
    systems: deepClone(source.systems),
    lighting: deepClone(source.lighting),
    quality: source.quality,
    graphicsLevel: source.graphicsLevel,
  });
}

export function loadCameraSensitivity(): number {
  try {
    const raw = Number(localStorage.getItem(CAMERA_SENS_KEY));
    if (Number.isFinite(raw) && raw >= 0.2 && raw <= 2.5) {
      return Number(raw.toFixed(2));
    }
  } catch {
    // ignore
  }
  return 1.0;
}

export function saveCameraSensitivity(value: number): number {
  const clamped = Number(Math.max(0.2, Math.min(2.5, value)).toFixed(2));
  try {
    localStorage.setItem(CAMERA_SENS_KEY, String(clamped));
  } catch {
    // ignore
  }
  return clamped;
}

const AVATAR_COLORS = [
  '#2563eb',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#ef4444',
  '#14b8a6',
];

export function colorFromId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}
