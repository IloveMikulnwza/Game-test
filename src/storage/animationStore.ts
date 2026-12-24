import { createId } from '../engine/coreKernel.ts';
import type {
  AnimationCameraKeyframe,
  AnimationClip,
  AnimationEasing,
  AnimationEventMarker,
  AnimationKeyframe,
  Vec3,
} from '../engine/types.ts';

const STORAGE_KEY = 'korabox_animation_library_v1';
const VALID_EASINGS = new Set<AnimationEasing>([
  'linear',
  'easeIn',
  'easeOut',
  'easeInOut',
  'bounce',
  'constant',
  'elastic',
  'back',
  'bezier',
]);

function toFiniteVec3(v: unknown, fallback: Vec3): Vec3 {
  if (!Array.isArray(v) || v.length < 3) return [...fallback];
  return [
    Number.isFinite(Number(v[0])) ? Number(v[0]) : fallback[0],
    Number.isFinite(Number(v[1])) ? Number(v[1]) : fallback[1],
    Number.isFinite(Number(v[2])) ? Number(v[2]) : fallback[2],
  ];
}

export function sanitizeAnimationClip(raw: unknown): AnimationClip | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const nameRaw = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'ImportedAnim';
  const duration = Math.max(0.2, Math.min(60, Number(obj.duration) || 1.5));
  const fpsRaw = Number(obj.fps);
  const fps = fpsRaw === 24 || fpsRaw === 30 || fpsRaw === 60 ? fpsRaw : 60;
  const loop = obj.loop !== false;

  const rawKfs = Array.isArray(obj.keyframes) ? obj.keyframes : [];
  const keyframes: AnimationKeyframe[] = [];
  for (const row of rawKfs.slice(0, 2000)) {
    if (!row || typeof row !== 'object') continue;
    const kf = row as Record<string, unknown>;
    if (typeof kf.boneId !== 'string' || !kf.boneId.trim()) continue;
    const time = Math.max(0, Math.min(duration, Number(kf.time) || 0));
    const easing: AnimationEasing = VALID_EASINGS.has(kf.easing as AnimationEasing)
      ? (kf.easing as AnimationEasing)
      : 'easeInOut';
    const bezier =
      Array.isArray(kf.bezier) &&
      kf.bezier.length === 4 &&
      kf.bezier.every((n) => Number.isFinite(Number(n)))
        ? ([
            Math.max(0, Math.min(1, Number(kf.bezier[0]))),
            Math.max(-2, Math.min(3, Number(kf.bezier[1]))),
            Math.max(0, Math.min(1, Number(kf.bezier[2]))),
            Math.max(-2, Math.min(3, Number(kf.bezier[3]))),
          ] as [number, number, number, number])
        : undefined;

    keyframes.push({
      time: Number(time.toFixed(3)),
      boneId: kf.boneId.trim().slice(0, 64),
      rotation: toFiniteVec3(kf.rotation, [0, 0, 0]),
      positionOffset: kf.positionOffset ? toFiniteVec3(kf.positionOffset, [0, 0, 0]) : undefined,
      scale: kf.scale ? toFiniteVec3(kf.scale, [1, 1, 1]) : undefined,
      easing,
      ...(bezier ? { bezier } : {}),
    });
  }

  keyframes.sort((a, b) => a.time - b.time);

  const events: AnimationEventMarker[] = [];
  if (Array.isArray(obj.events)) {
    for (const evRow of obj.events.slice(0, 128)) {
      if (!evRow || typeof evRow !== 'object') continue;
      const ev = evRow as Record<string, unknown>;
      if (typeof ev.name !== 'string' || !ev.name.trim()) continue;
      events.push({
        id: typeof ev.id === 'string' && ev.id.trim() ? ev.id.slice(0, 48) : createId('ev'),
        time: Math.max(0, Math.min(duration, Number(ev.time) || 0)),
        name: ev.name.trim().slice(0, 48),
        ...(typeof ev.data === 'string' ? { data: ev.data.slice(0, 160) } : {}),
      });
    }
  }

  const cameraKeyframes: AnimationCameraKeyframe[] = [];
  if (Array.isArray(obj.cameraKeyframes)) {
    for (const cRow of obj.cameraKeyframes.slice(0, 128)) {
      if (!cRow || typeof cRow !== 'object') continue;
      const c = cRow as Record<string, unknown>;
      cameraKeyframes.push({
        time: Math.max(0, Math.min(duration, Number(c.time) || 0)),
        position: toFiniteVec3(c.position, [0, 2, 5]),
        target: toFiniteVec3(c.target, [0, 1.3, 0]),
        fov: Math.max(15, Math.min(110, Number(c.fov) || 45)),
        easing: VALID_EASINGS.has(c.easing as AnimationEasing)
          ? (c.easing as AnimationEasing)
          : 'easeInOut',
      });
    }
  }

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.slice(0, 64) : createId('anim'),
    name: nameRaw.slice(0, 64),
    duration: Number(duration.toFixed(2)),
    loop,
    fps,
    keyframes,
    ...(events.length > 0 ? { events } : {}),
    ...(cameraKeyframes.length > 0 ? { cameraKeyframes } : {}),
  };
}

export function loadAnimationLibrary(): AnimationClip[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: AnimationClip[] = [];
    for (const item of parsed) {
      const clean = sanitizeAnimationClip(item);
      if (clean) out.push(clean);
    }
    return out;
  } catch {
    return [];
  }
}

export function saveAnimationToLibrary(clip: AnimationClip): AnimationClip[] {
  const clean = sanitizeAnimationClip(clip);
  if (!clean) return loadAnimationLibrary();
  const existing = loadAnimationLibrary().filter((c) => c.id !== clean.id);
  const next = [clean, ...existing].slice(0, 60);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function deleteAnimationFromLibrary(id: string): AnimationClip[] {
  const next = loadAnimationLibrary().filter((c) => c.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function exportAnimationFile(clip: AnimationClip): string {
  const payload = {
    format: 'korabox-animation',
    version: 1,
    exportedAt: Date.now(),
    clip,
  };
  const safeName =
    clip.name
      .trim()
      .replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_')
      .slice(0, 40) || 'animation';
  const fileName = `${safeName}.koranim.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}

export function parseAnimationImportJson(rawText: string): AnimationClip[] {
  const parsed = JSON.parse(rawText);
  if (Array.isArray(parsed)) {
    return parsed.map(sanitizeAnimationClip).filter((c): c is AnimationClip => Boolean(c));
  }
  if (parsed && typeof parsed === 'object') {
    const rec = parsed as Record<string, unknown>;
    if (rec.clip) {
      const one = sanitizeAnimationClip(rec.clip);
      return one ? [one] : [];
    }
    if (Array.isArray(rec.clips)) {
      return rec.clips.map(sanitizeAnimationClip).filter((c): c is AnimationClip => Boolean(c));
    }
    const direct = sanitizeAnimationClip(parsed);
    return direct ? [direct] : [];
  }
  return [];
}
