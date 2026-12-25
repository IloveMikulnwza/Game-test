import { buildSignedPackage, createId, deepClone } from '../engine/coreKernel.ts';
import type { ProjectPackage, SavedAccountEntry } from '../engine/types.ts';

const OWNER_ID_KEY = 'korabox-creator-id';
const OWNER_NAME_KEY = 'korabox-creator-name';
const CAMERA_SENS_KEY = 'korabox-camera-sensitivity';
const AUTH_TOKEN_KEY = 'korabox-auth-token';
const SAVED_ACCOUNTS_KEY = 'korabox-saved-accounts';
const RECENT_PLAYED_KEY = 'korabox-recent-played-games';

export const OFFICIAL_OWNER_ID = 'korabox_official';

export interface CreatorIdentity {
  id: string;
  name: string;
}

export interface RecentlyPlayedEntry {
  id: string;
  name: string;
  ownerName?: string;
  thumbnail?: string;
  genre?: string;
  playedAt: number;
  source: 'local' | 'published' | 'template';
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
    animations: source.animations ? deepClone(source.animations) : [],
    playerAnimations: source.playerAnimations ? deepClone(source.playerAnimations) : undefined,
    experience: source.experience
      ? {
          ...deepClone(source.experience),
          access: 'private',
          isReleasedImmediately: true,
          releaseAt: undefined,
          publishedAt: undefined,
        }
      : {
          genre: 'adventure',
          access: 'private',
          allowWebJoin: true,
          allowCopying: false,
          isReleasedImmediately: true,
        },
    quality: source.quality,
    graphicsLevel: source.graphicsLevel,
  });
}

export function loadAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveAuthToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(AUTH_TOKEN_KEY, token);
    else localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function loadSavedAccounts(): SavedAccountEntry[] {
  try {
    const raw = localStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as SavedAccountEntry[])
      .filter((a) => a && typeof a.userId === 'string' && typeof a.username === 'string')
      .sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  } catch {
    return [];
  }
}

export function upsertSavedAccount(entry: SavedAccountEntry): SavedAccountEntry[] {
  const existing = loadSavedAccounts();
  const idx = existing.findIndex((a) => a.userId === entry.userId || a.username.toLowerCase() === entry.username.toLowerCase());
  const prev = idx >= 0 ? existing[idx] : undefined;
  const merged: SavedAccountEntry = {
    userId: entry.userId,
    username: entry.username,
    savedPassword: entry.savedPassword !== undefined ? entry.savedPassword : prev?.savedPassword,
    token: entry.token !== undefined ? entry.token : prev?.token,
    lastUsedAt: entry.lastUsedAt || Date.now(),
    outfitSnapshot: entry.outfitSnapshot || prev?.outfitSnapshot,
  };
  const next = existing.filter((_, i) => i !== idx);
  next.unshift(merged);
  const trimmed = next.slice(0, 12);
  try {
    localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
  return trimmed;
}

export function removeSavedAccount(userId: string): SavedAccountEntry[] {
  const next = loadSavedAccounts().filter((a) => a.userId !== userId);
  try {
    localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function loadRecentlyPlayedGames(): RecentlyPlayedEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_PLAYED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as RecentlyPlayedEntry[])
      .filter((g) => g && typeof g.id === 'string' && typeof g.name === 'string')
      .sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0));
  } catch {
    return [];
  }
}

export function recordRecentlyPlayedGame(entry: RecentlyPlayedEntry): RecentlyPlayedEntry[] {
  const current = loadRecentlyPlayedGames().filter((g) => g.id !== entry.id);
  current.unshift({
    ...entry,
    playedAt: entry.playedAt || Date.now(),
  });
  const trimmed = current.slice(0, 24);
  try {
    localStorage.setItem(RECENT_PLAYED_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore
  }
  return trimmed;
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
