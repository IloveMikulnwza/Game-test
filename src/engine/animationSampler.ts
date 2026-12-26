import * as THREE from 'three';
import type { AnimationClip, AnimationEasing, AnimationKeyframe, Vec3 } from './types.ts';

const _eulerA = new THREE.Euler(0, 0, 0, 'XYZ');
const _eulerB = new THREE.Euler(0, 0, 0, 'XYZ');
const _quatA = new THREE.Quaternion();
const _quatB = new THREE.Quaternion();
const _quatOut = new THREE.Quaternion();
const _eulerOut = new THREE.Euler(0, 0, 0, 'XYZ');

function slerpEulerXYZ(a: Vec3, b: Vec3, t: number): Vec3 {
  if (
    Math.abs(a[0] - b[0]) < 1e-5 &&
    Math.abs(a[1] - b[1]) < 1e-5 &&
    Math.abs(a[2] - b[2]) < 1e-5
  ) {
    return [a[0], a[1], a[2]];
  }
  _eulerA.set(a[0], a[1], a[2], 'XYZ');
  _eulerB.set(b[0], b[1], b[2], 'XYZ');
  _quatA.setFromEuler(_eulerA);
  _quatB.setFromEuler(_eulerB);
  _quatOut.copy(_quatA).slerp(_quatB, t);
  _eulerOut.setFromQuaternion(_quatOut, 'XYZ');
  return [
    Number.isFinite(_eulerOut.x) ? _eulerOut.x : a[0],
    Number.isFinite(_eulerOut.y) ? _eulerOut.y : a[1],
    Number.isFinite(_eulerOut.z) ? _eulerOut.z : a[2],
  ];
}

export interface SampledBonePose {
  rotation: Vec3;
  positionOffset: Vec3;
  scale: Vec3;
}

function cubicBezierEase(x1: number, y1: number, x2: number, y2: number, t: number): number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  let u = t;
  for (let i = 0; i < 6; i++) {
    const x = ((ax * u + bx) * u + cx) * u - t;
    const dx = (3 * ax * u + 2 * bx) * u + cx;
    if (Math.abs(dx) < 1e-6) break;
    u -= x / dx;
  }
  u = Math.max(0, Math.min(1, u));
  return ((ay * u + by) * u + cy) * u;
}

export function applyAnimationEasing(
  t: number,
  easing?: AnimationEasing,
  bezier?: [number, number, number, number]
): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'constant':
      return 0;
    case 'easeIn':
      return x * x * x;
    case 'easeOut':
      return 1 - Math.pow(1 - x, 3);
    case 'easeInOut':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) {
        const u = x - 1.5 / d1;
        return n1 * u * u + 0.75;
      }
      if (x < 2.5 / d1) {
        const u = x - 2.25 / d1;
        return n1 * u * u + 0.9375;
      }
      const u = x - 2.625 / d1;
      return n1 * u * u + 0.984375;
    }
    case 'elastic':
      if (x === 0 || x === 1) return x;
      return -Math.pow(2, 10 * x - 10) * Math.sin((x * 10 - 10.75) * ((2 * Math.PI) / 3));
    case 'back': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }
    case 'bezier': {
      const [x1, y1, x2, y2] = bezier ?? [0.42, 0, 0.58, 1];
      return cubicBezierEase(x1, y1, x2, y2, x);
    }
    case 'linear':
    default:
      return x;
  }
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const _sortedBoneCache = new WeakMap<
  AnimationKeyframe[],
  { len: number; byBone: Map<string, AnimationKeyframe[]> }
>();

function getSortedTracksForClip(clip: AnimationClip): Map<string, AnimationKeyframe[]> {
  const kfs = clip.keyframes;
  const cached = _sortedBoneCache.get(kfs);
  if (cached && cached.len === kfs.length) {
    return cached.byBone;
  }
  const byBone = new Map<string, AnimationKeyframe[]>();
  for (let i = 0; i < kfs.length; i++) {
    const kf = kfs[i];
    let arr = byBone.get(kf.boneId);
    if (!arr) {
      arr = [];
      byBone.set(kf.boneId, arr);
    }
    arr.push(kf);
  }
  for (const list of byBone.values()) {
    list.sort((a, b) => a.time - b.time);
  }
  _sortedBoneCache.set(kfs, { len: kfs.length, byBone });
  return byBone;
}

/**
 * Samples an AnimationClip at a given playback time and returns a map of
 * boneId -> interpolated local rotation, positionOffset, and scale.
 */
export function sampleAnimationClipPose(
  clip: AnimationClip,
  timeSec: number
): Record<string, SampledBonePose> {
  const result: Record<string, SampledBonePose> = {};
  if (!clip || !Array.isArray(clip.keyframes) || clip.keyframes.length === 0) return result;
  const dur = Math.max(0.05, clip.duration || 1);
  const t = clip.loop ? ((timeSec % dur) + dur) % dur : Math.max(0, Math.min(dur, timeSec));

  const byBone = getSortedTracksForClip(clip);

  for (const [boneId, list] of byBone.entries()) {
    if (list.length === 1 || t <= list[0].time) {
      const first = list[0];
      result[boneId] = {
        rotation: first.rotation,
        positionOffset: first.positionOffset ?? [0, 0, 0],
        scale: first.scale ?? [1, 1, 1],
      };
      continue;
    }
    const last = list[list.length - 1];
    if (t >= last.time) {
      result[boneId] = {
        rotation: last.rotation,
        positionOffset: last.positionOffset ?? [0, 0, 0],
        scale: last.scale ?? [1, 1, 1],
      };
      continue;
    }

    let prev = list[0];
    let next = list[1];
    for (let i = 0; i < list.length - 1; i++) {
      if (t >= list[i].time && t <= list[i + 1].time) {
        prev = list[i];
        next = list[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, next.time - prev.time);
    const alpha = applyAnimationEasing((t - prev.time) / span, prev.easing, prev.bezier);
    result[boneId] = {
      rotation: slerpEulerXYZ(prev.rotation, next.rotation, alpha),
      positionOffset: lerpVec3(prev.positionOffset ?? [0, 0, 0], next.positionOffset ?? [0, 0, 0], alpha),
      scale: lerpVec3(prev.scale ?? [1, 1, 1], next.scale ?? [1, 1, 1], alpha),
    };
  }

  const ALIAS_GROUPS: string[][] = [
    ['root', 'bone_root'],
    ['torso', 'bone_torso'],
    ['head', 'bone_head'],
    ['leftArm', 'bone_larm'],
    ['rightArm', 'bone_rarm'],
    ['leftLeg', 'bone_lleg'],
    ['rightLeg', 'bone_rleg'],
  ];
  for (const group of ALIAS_GROUPS) {
    const found = group.find((id) => result[id]);
    if (found) {
      for (const alias of group) {
        if (!result[alias]) result[alias] = result[found];
      }
    }
  }

  return result;
}
