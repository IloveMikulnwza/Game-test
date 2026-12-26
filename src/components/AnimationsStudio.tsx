import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Download,
  Eye,
  EyeOff,
  Flag,
  FlipHorizontal2,
  FolderOpen,
  Ghost,
  KeyRound,
  Loader2,
  Lock,
  Magnet,
  MousePointer2,
  Move,
  Pause,
  Play,
  Plus,
  Redo2,
  Repeat,
  RotateCcw,
  RotateCw,
  Save,
  Scaling,
  SkipBack,
  SkipForward,
  Spline,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { createDefaultHumanoid, createId } from '../engine/coreKernel.ts';
import { evaluateAnimationEasing } from '../engine/outfitCatalog.ts';
import { buildHumanoidBoneRig, disposeObjectGroup } from '../engine/proceduralAssets.ts';
import type {
  AnimationClip,
  AnimationEasing,
  AnimationEventMarker,
  AnimationKeyframe,
  BoneDef,
  SceneObject,
  Vec3,
} from '../engine/types.ts';
import {
  deleteAnimationFromLibrary,
  exportAnimationFile,
  loadAnimationLibrary,
  parseAnimationImportJson,
  saveAnimationToLibrary,
} from '../storage/animationStore.ts';
import { AnimationGraphEditor } from './AnimationGraphEditor.tsx';

interface AnimationsStudioProps {
  projectName?: string;
  objects: SceneObject[];
  studioAnimations: AnimationClip[];
  returnTarget: 'editor' | 'lobby';
  onExportToStudio: (clip: AnimationClip) => void;
  onBack: () => void;
  onToast: (msg: string) => void;
}

interface PoseSample {
  rotation: Vec3;
  positionOffset: Vec3;
  scale: Vec3;
}

const LIMB_BONE_IDS = new Set(['bone_larm', 'bone_rarm', 'bone_lleg', 'bone_rleg']);
const EVENT_PRESETS = ['Hit', 'Swing', 'Step', 'VFX', 'Sound'];
const EASING_OPTIONS: Array<{ id: AnimationEasing; label: string }> = [
  { id: 'linear', label: 'Linear (เชิงเส้น)' },
  { id: 'constant', label: 'Constant (ค้างเฟรม)' },
  { id: 'easeIn', label: 'Ease In (เร่งท้าย)' },
  { id: 'easeOut', label: 'Ease Out (นุ่มจบ)' },
  { id: 'easeInOut', label: 'Ease In-Out (เนียน)' },
  { id: 'back', label: 'Back (ดึงกลับ)' },
  { id: 'elastic', label: 'Elastic (สปริง)' },
  { id: 'bounce', label: 'Bounce (เด้ง)' },
  { id: 'bezier', label: 'Bezier (โค้งอิสระ)' },
];

const _studioSortedTrackCache = new WeakMap<
  AnimationKeyframe[],
  { len: number; byBone: Map<string, AnimationKeyframe[]> }
>();
const _interpEulerA = new THREE.Euler(0, 0, 0, 'XYZ');
const _interpEulerB = new THREE.Euler(0, 0, 0, 'XYZ');
const _interpQuatA = new THREE.Quaternion();
const _interpQuatB = new THREE.Quaternion();
const _interpQuatOut = new THREE.Quaternion();
const _interpEulerOut = new THREE.Euler(0, 0, 0, 'XYZ');

function getCachedBoneTracks(clip: AnimationClip, boneId: string): AnimationKeyframe[] {
  const kfs = clip.keyframes;
  let entry = _studioSortedTrackCache.get(kfs);
  if (!entry || entry.len !== kfs.length) {
    const byBone = new Map<string, AnimationKeyframe[]>();
    for (let i = 0; i < kfs.length; i += 1) {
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
    entry = { len: kfs.length, byBone };
    _studioSortedTrackCache.set(kfs, entry);
  }
  return entry.byBone.get(boneId) || [];
}

function safeNum(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

function clampScaleVal(v: number): number {
  return Math.max(0.2, Math.min(3, safeNum(v, 1)));
}

function clampPosVal(v: number): number {
  return Math.max(-12, Math.min(12, safeNum(v, 0)));
}

function interpolateBonePose(clip: AnimationClip, boneId: string, time: number): PoseSample {
  const kfs = getCachedBoneTracks(clip, boneId);
  if (kfs.length === 0) return { rotation: [0, 0, 0], positionOffset: [0, 0, 0], scale: [1, 1, 1] };
  if (kfs.length === 1 || time <= kfs[0].time) {
    const f = kfs[0];
    const fp = f.positionOffset || [0, 0, 0];
    const fs = f.scale || [1, 1, 1];
    return {
      rotation: [safeNum(f.rotation[0], 0), safeNum(f.rotation[1], 0), safeNum(f.rotation[2], 0)],
      positionOffset: [clampPosVal(fp[0]), clampPosVal(fp[1]), clampPosVal(fp[2])],
      scale: [clampScaleVal(fs[0]), clampScaleVal(fs[1]), clampScaleVal(fs[2])],
    };
  }
  const last = kfs[kfs.length - 1];
  if (time >= last.time) {
    const lp = last.positionOffset || [0, 0, 0];
    const ls = last.scale || [1, 1, 1];
    return {
      rotation: [safeNum(last.rotation[0], 0), safeNum(last.rotation[1], 0), safeNum(last.rotation[2], 0)],
      positionOffset: [clampPosVal(lp[0]), clampPosVal(lp[1]), clampPosVal(lp[2])],
      scale: [clampScaleVal(ls[0]), clampScaleVal(ls[1]), clampScaleVal(ls[2])],
    };
  }
  let prev = kfs[0];
  let next = kfs[kfs.length - 1];
  for (let i = 0; i < kfs.length - 1; i += 1) {
    if (time >= kfs[i].time && time <= kfs[i + 1].time) {
      prev = kfs[i];
      next = kfs[i + 1];
      break;
    }
  }
  const span = next.time - prev.time;
  const rawAlpha = span > 0.0001 ? Math.max(0, Math.min(1, (time - prev.time) / span)) : 0;
  const alpha = evaluateAnimationEasing(
    rawAlpha,
    next.easing || prev.easing || 'easeInOut',
    next.bezier || prev.bezier
  );
  const pRot = prev.rotation;
  const nRot = next.rotation;
  let rx = pRot[0];
  let ry = pRot[1];
  let rz = pRot[2];
  if (
    Math.abs(pRot[0] - nRot[0]) > 1e-5 ||
    Math.abs(pRot[1] - nRot[1]) > 1e-5 ||
    Math.abs(pRot[2] - nRot[2]) > 1e-5
  ) {
    _interpEulerA.set(safeNum(pRot[0], 0), safeNum(pRot[1], 0), safeNum(pRot[2], 0), 'XYZ');
    _interpEulerB.set(safeNum(nRot[0], 0), safeNum(nRot[1], 0), safeNum(nRot[2], 0), 'XYZ');
    _interpQuatA.setFromEuler(_interpEulerA);
    _interpQuatB.setFromEuler(_interpEulerB);
    _interpQuatOut.copy(_interpQuatA).slerp(_interpQuatB, alpha);
    _interpEulerOut.setFromQuaternion(_interpQuatOut, 'XYZ');
    rx = safeNum(_interpEulerOut.x, pRot[0]);
    ry = safeNum(_interpEulerOut.y, pRot[1]);
    rz = safeNum(_interpEulerOut.z, pRot[2]);
  }
  const pPos = prev.positionOffset || [0, 0, 0];
  const nPos = next.positionOffset || [0, 0, 0];
  const pScl = prev.scale || [1, 1, 1];
  const nScl = next.scale || [1, 1, 1];
  return {
    rotation: [rx, ry, rz],
    positionOffset: [
      clampPosVal(THREE.MathUtils.lerp(pPos[0], nPos[0], alpha)),
      clampPosVal(THREE.MathUtils.lerp(pPos[1], nPos[1], alpha)),
      clampPosVal(THREE.MathUtils.lerp(pPos[2], nPos[2], alpha)),
    ],
    scale: [
      clampScaleVal(THREE.MathUtils.lerp(pScl[0], nScl[0], alpha)),
      clampScaleVal(THREE.MathUtils.lerp(pScl[1], nScl[1], alpha)),
      clampScaleVal(THREE.MathUtils.lerp(pScl[2], nScl[2], alpha)),
    ],
  };
}

const STARTER_PRESETS: Array<{
  id: string;
  label: string;
  duration: number;
  loop: boolean;
  build: () => AnimationKeyframe[];
  events?: AnimationEventMarker[];
}> = [
  {
    id: 'idle',
    label: 'Idle (ยืนหายใจ)',
    duration: 2.0,
    loop: true,
    build: () => [
      { time: 0, boneId: 'bone_torso', rotation: [0, 0, 0], positionOffset: [0, 0, 0], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_torso', rotation: [0.025, 0, 0], positionOffset: [0, 0.04, 0], easing: 'easeInOut' },
      { time: 2.0, boneId: 'bone_torso', rotation: [0, 0, 0], positionOffset: [0, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_head', rotation: [0, 0, 0], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_head', rotation: [-0.03, 0.04, 0], easing: 'easeInOut' },
      { time: 2.0, boneId: 'bone_head', rotation: [0, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_larm', rotation: [0.04, 0, 0.05], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_larm', rotation: [-0.03, 0, 0.1], easing: 'easeInOut' },
      { time: 2.0, boneId: 'bone_larm', rotation: [0.04, 0, 0.05], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rarm', rotation: [-0.03, 0, -0.05], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_rarm', rotation: [0.04, 0, -0.1], easing: 'easeInOut' },
      { time: 2.0, boneId: 'bone_rarm', rotation: [-0.03, 0, -0.05], easing: 'easeInOut' },
    ],
  },
  {
    id: 'walk',
    label: 'Walk (เดิน)',
    duration: 1.0,
    loop: true,
    events: [
      { id: 'ev_w1', time: 0.0, name: 'Step' },
      { id: 'ev_w2', time: 0.5, name: 'Step' },
    ],
    build: () => [
      { time: 0, boneId: 'bone_torso', rotation: [0, -0.06, 0], positionOffset: [0, 0.03, 0], easing: 'easeInOut' },
      { time: 0.25, boneId: 'bone_torso', rotation: [0, 0, 0], positionOffset: [0, -0.02, 0], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_torso', rotation: [0, 0.06, 0], positionOffset: [0, 0.03, 0], easing: 'easeInOut' },
      { time: 0.75, boneId: 'bone_torso', rotation: [0, 0, 0], positionOffset: [0, -0.02, 0], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_torso', rotation: [0, -0.06, 0], positionOffset: [0, 0.03, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_larm', rotation: [0.65, 0, -0.05], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_larm', rotation: [-0.65, 0, -0.05], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_larm', rotation: [0.65, 0, -0.05], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rarm', rotation: [-0.65, 0, 0.05], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_rarm', rotation: [0.65, 0, 0.05], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_rarm', rotation: [-0.65, 0, 0.05], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_lleg', rotation: [-0.7, 0, 0], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_lleg', rotation: [0.7, 0, 0], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_lleg', rotation: [-0.7, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rleg', rotation: [0.7, 0, 0], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_rleg', rotation: [-0.7, 0, 0], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_rleg', rotation: [0.7, 0, 0], easing: 'easeInOut' },
    ],
  },
  {
    id: 'run',
    label: 'Run (วิ่ง)',
    duration: 0.6,
    loop: true,
    events: [
      { id: 'ev_r1', time: 0.0, name: 'Step' },
      { id: 'ev_r2', time: 0.3, name: 'Step' },
    ],
    build: () => [
      { time: 0, boneId: 'bone_torso', rotation: [-0.18, -0.09, 0], positionOffset: [0, 0.09, 0], easing: 'easeInOut' },
      { time: 0.15, boneId: 'bone_torso', rotation: [-0.22, 0, 0], positionOffset: [0, -0.02, 0], easing: 'easeInOut' },
      { time: 0.3, boneId: 'bone_torso', rotation: [-0.18, 0.09, 0], positionOffset: [0, 0.09, 0], easing: 'easeInOut' },
      { time: 0.45, boneId: 'bone_torso', rotation: [-0.22, 0, 0], positionOffset: [0, -0.02, 0], easing: 'easeInOut' },
      { time: 0.6, boneId: 'bone_torso', rotation: [-0.18, -0.09, 0], positionOffset: [0, 0.09, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_larm', rotation: [1.15, 0, -0.1], easing: 'easeInOut' },
      { time: 0.3, boneId: 'bone_larm', rotation: [-1.15, 0, -0.1], easing: 'easeInOut' },
      { time: 0.6, boneId: 'bone_larm', rotation: [1.15, 0, -0.1], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rarm', rotation: [-1.15, 0, 0.1], easing: 'easeInOut' },
      { time: 0.3, boneId: 'bone_rarm', rotation: [1.15, 0, 0.1], easing: 'easeInOut' },
      { time: 0.6, boneId: 'bone_rarm', rotation: [-1.15, 0, 0.1], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_lleg', rotation: [-1.1, 0, 0], easing: 'easeInOut' },
      { time: 0.3, boneId: 'bone_lleg', rotation: [1.1, 0, 0], easing: 'easeInOut' },
      { time: 0.6, boneId: 'bone_lleg', rotation: [-1.1, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rleg', rotation: [1.1, 0, 0], easing: 'easeInOut' },
      { time: 0.3, boneId: 'bone_rleg', rotation: [-1.1, 0, 0], easing: 'easeInOut' },
      { time: 0.6, boneId: 'bone_rleg', rotation: [1.1, 0, 0], easing: 'easeInOut' },
    ],
  },
  {
    id: 'jump',
    label: 'Jump (กระโดด)',
    duration: 1.0,
    loop: false,
    events: [
      { id: 'ev_j1', time: 0.05, name: 'Sound' },
      { id: 'ev_j2', time: 0.95, name: 'Step' },
    ],
    build: () => [
      { time: 0, boneId: 'bone_torso', rotation: [0, 0, 0], positionOffset: [0, 0, 0], easing: 'easeOut' },
      { time: 0.35, boneId: 'bone_torso', rotation: [-0.08, 0, 0], positionOffset: [0, 0.42, 0], easing: 'easeOut' },
      { time: 1.0, boneId: 'bone_torso', rotation: [0, 0, 0], positionOffset: [0, 0, 0], easing: 'bounce' },
      { time: 0, boneId: 'bone_larm', rotation: [0, 0, 0], easing: 'easeOut' },
      { time: 0.35, boneId: 'bone_larm', rotation: [2.42, 0, -0.26], easing: 'easeOut' },
      { time: 1.0, boneId: 'bone_larm', rotation: [0, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rarm', rotation: [0, 0, 0], easing: 'easeOut' },
      { time: 0.35, boneId: 'bone_rarm', rotation: [2.42, 0, 0.26], easing: 'easeOut' },
      { time: 1.0, boneId: 'bone_rarm', rotation: [0, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_lleg', rotation: [0, 0, 0], easing: 'easeOut' },
      { time: 0.35, boneId: 'bone_lleg', rotation: [0.56, 0, -0.04], easing: 'easeOut' },
      { time: 1.0, boneId: 'bone_lleg', rotation: [0, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rleg', rotation: [0, 0, 0], easing: 'easeOut' },
      { time: 0.35, boneId: 'bone_rleg', rotation: [-0.42, 0, 0.04], easing: 'easeOut' },
      { time: 1.0, boneId: 'bone_rleg', rotation: [0, 0, 0], easing: 'easeInOut' },
    ],
  },
  {
    id: 'climb',
    label: 'Climb (ปีน)',
    duration: 0.8,
    loop: true,
    events: [
      { id: 'ev_c1', time: 0.0, name: 'Step' },
      { id: 'ev_c2', time: 0.4, name: 'Step' },
    ],
    build: () => [
      { time: 0, boneId: 'bone_torso', rotation: [-0.08, 0, 0.05], positionOffset: [0, 0, 0], easing: 'easeInOut' },
      { time: 0.4, boneId: 'bone_torso', rotation: [-0.08, 0, -0.05], positionOffset: [0, 0.04, 0], easing: 'easeInOut' },
      { time: 0.8, boneId: 'bone_torso', rotation: [-0.08, 0, 0.05], positionOffset: [0, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_larm', rotation: [2.65, 0, -0.14], easing: 'easeInOut' },
      { time: 0.4, boneId: 'bone_larm', rotation: [1.35, 0, -0.14], easing: 'easeInOut' },
      { time: 0.8, boneId: 'bone_larm', rotation: [2.65, 0, -0.14], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rarm', rotation: [1.35, 0, 0.14], easing: 'easeInOut' },
      { time: 0.4, boneId: 'bone_rarm', rotation: [2.65, 0, 0.14], easing: 'easeInOut' },
      { time: 0.8, boneId: 'bone_rarm', rotation: [1.35, 0, 0.14], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_lleg', rotation: [0.08, 0, 0], easing: 'easeInOut' },
      { time: 0.4, boneId: 'bone_lleg', rotation: [0.85, 0, 0], easing: 'easeInOut' },
      { time: 0.8, boneId: 'bone_lleg', rotation: [0.08, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rleg', rotation: [0.85, 0, 0], easing: 'easeInOut' },
      { time: 0.4, boneId: 'bone_rleg', rotation: [0.08, 0, 0], easing: 'easeInOut' },
      { time: 0.8, boneId: 'bone_rleg', rotation: [0.85, 0, 0], easing: 'easeInOut' },
    ],
  },
  {
    id: 'swim',
    label: 'Swim (ว่ายน้ำ)',
    duration: 1.0,
    loop: true,
    events: [
      { id: 'ev_sw1', time: 0.0, name: 'Splash' },
      { id: 'ev_sw2', time: 0.5, name: 'Splash' },
    ],
    build: () => [
      { time: 0, boneId: 'bone_torso', rotation: [-0.82, 0.08, 0], positionOffset: [0, 0, 0], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_torso', rotation: [-0.82, -0.08, 0], positionOffset: [0, 0.04, 0], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_torso', rotation: [-0.82, 0.08, 0], positionOffset: [0, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_head', rotation: [0.55, 0, 0], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_head', rotation: [0.55, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_larm', rotation: [2.95, 0, -0.35], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_larm', rotation: [0.95, 0, -0.45], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_larm', rotation: [2.95, 0, -0.35], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rarm', rotation: [0.95, 0, 0.45], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_rarm', rotation: [2.95, 0, 0.35], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_rarm', rotation: [0.95, 0, 0.45], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_lleg', rotation: [0.22, 0, 0], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_lleg', rotation: [-0.45, 0, 0], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_lleg', rotation: [0.22, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rleg', rotation: [-0.45, 0, 0], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_rleg', rotation: [0.22, 0, 0], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_rleg', rotation: [-0.45, 0, 0], easing: 'easeInOut' },
    ],
  },
  {
    id: 'wave',
    label: 'Wave (โบกมือ)',
    duration: 1.4,
    loop: true,
    build: () => [
      { time: 0, boneId: 'bone_rarm', rotation: [2.48, 0, 0.22], easing: 'easeInOut' },
      { time: 0.35, boneId: 'bone_rarm', rotation: [2.48, 0, 0.82], easing: 'easeInOut' },
      { time: 0.7, boneId: 'bone_rarm', rotation: [2.48, 0, 0.22], easing: 'easeInOut' },
      { time: 1.05, boneId: 'bone_rarm', rotation: [2.48, 0, 0.82], easing: 'easeInOut' },
      { time: 1.4, boneId: 'bone_rarm', rotation: [2.48, 0, 0.22], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_head', rotation: [0, 0, -0.06], easing: 'easeInOut' },
      { time: 0.7, boneId: 'bone_head', rotation: [0, 0.14, 0.08], easing: 'easeInOut' },
      { time: 1.4, boneId: 'bone_head', rotation: [0, 0, -0.06], easing: 'easeInOut' },
    ],
  },
  {
    id: 'slash',
    label: 'Slash (โจมตี)',
    duration: 0.7,
    loop: false,
    events: [
      { id: 'ev_s1', time: 0.15, name: 'Swing' },
      { id: 'ev_s2', time: 0.28, name: 'Hit' },
      { id: 'ev_s3', time: 0.3, name: 'VFX' },
    ],
    build: () => [
      { time: 0, boneId: 'bone_torso', rotation: [0, -0.45, 0], easing: 'back' },
      { time: 0.28, boneId: 'bone_torso', rotation: [-0.22, 0.65, 0], easing: 'bezier', bezier: [0.22, 1.15, 0.36, 1] },
      { time: 0.7, boneId: 'bone_torso', rotation: [0, 0, 0], easing: 'easeOut' },
      { time: 0, boneId: 'bone_rarm', rotation: [2.42, -0.25, 0.48], easing: 'back' },
      { time: 0.28, boneId: 'bone_rarm', rotation: [-0.48, 0.45, 0.25], easing: 'bezier', bezier: [0.16, 1.1, 0.3, 1] },
      { time: 0.7, boneId: 'bone_rarm', rotation: [0, 0, 0], easing: 'easeOut' },
    ],
  },
];

function createStarterClip(name = 'R6_Action_01'): AnimationClip {
  return {
    id: createId('anim'),
    name,
    duration: 1.0,
    loop: true,
    fps: 60,
    keyframes: STARTER_PRESETS[1].build(),
    events: STARTER_PRESETS[1].events?.map((e) => ({ ...e, id: createId('ev') })),
  };
}

function getMirrorPairBoneId(boneId: string): string | null {
  if (boneId === 'bone_larm') return 'bone_rarm';
  if (boneId === 'bone_rarm') return 'bone_larm';
  if (boneId === 'bone_lleg') return 'bone_rleg';
  if (boneId === 'bone_rleg') return 'bone_lleg';
  return null;
}

const VIDEO_BONE_ID_MAP: Record<string, string> = {
  root: 'bone_root',
  torso: 'bone_torso',
  head: 'bone_head',
  leftArm: 'bone_larm',
  rightArm: 'bone_rarm',
  leftLeg: 'bone_lleg',
  rightLeg: 'bone_rleg',
  bone_root: 'bone_root',
  bone_torso: 'bone_torso',
  bone_head: 'bone_head',
  bone_larm: 'bone_larm',
  bone_rarm: 'bone_rarm',
  bone_lleg: 'bone_lleg',
  bone_rleg: 'bone_rleg',
};

function cloneClipsSnapshot(list: AnimationClip[]): AnimationClip[] {
  return list.map((c) => ({
    ...c,
    keyframes: c.keyframes.map((k) => ({
      ...k,
      rotation: [...k.rotation] as Vec3,
      ...(k.positionOffset ? { positionOffset: [...k.positionOffset] as Vec3 } : {}),
      ...(k.scale ? { scale: [...k.scale] as Vec3 } : {}),
      ...(k.bezier ? { bezier: [...k.bezier] as [number, number, number, number] } : {}),
    })),
    ...(c.events ? { events: c.events.map((e) => ({ ...e })) } : {}),
  }));
}

async function sampleVideoFrames(
  videoFile: File,
  frameCount: number
): Promise<{ frames: Array<{ time: number; dataUrl: string }>; duration: number }> {
  const objectUrl = URL.createObjectURL(videoFile);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => resolve();
      const onErr = () => reject(new Error('ไม่สามารถเปิดไฟล์วิดีโอนี้ได้'));
      video.addEventListener('loadedmetadata', onLoaded, { once: true });
      video.addEventListener('error', onErr, { once: true });
    });

    const duration = Math.max(0.25, Math.min(30, Number(video.duration) || 2));
    const maxDim = 384;
    const vw = video.videoWidth || 320;
    const vh = video.videoHeight || 240;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    const cw = Math.max(64, Math.round(vw * scale));
    const ch = Math.max(64, Math.round(vh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('เบราว์เซอร์ไม่รองรับ Canvas สำหรับอ่านเฟรมวิดีโอ');

    const count = Math.max(2, Math.min(14, Math.round(frameCount)));
    const frames: Array<{ time: number; dataUrl: string }> = [];

    for (let i = 0; i < count; i += 1) {
      const ratio = count === 1 ? 0 : i / (count - 1);
      const t = Math.min(Math.max(0, video.duration - 0.03), ratio * duration);
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 1200);
        const onSeeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.addEventListener('seeked', onSeeked, { once: true });
        try {
          video.currentTime = t;
        } catch {
          window.clearTimeout(timer);
          resolve();
        }
      });
      ctx.drawImage(video, 0, 0, cw, ch);
      frames.push({
        time: Number((ratio * duration).toFixed(3)),
        dataUrl: canvas.toDataURL('image/jpeg', 0.72),
      });
    }

    return { frames, duration };
  } finally {
    video.src = '';
    URL.revokeObjectURL(objectUrl);
  }
}

export function AnimationsStudio({
  projectName,
  objects,
  studioAnimations,
  returnTarget,
  onExportToStudio,
  onBack,
  onToast,
}: AnimationsStudioProps) {
  const humanoidObjects = useMemo(
    () => objects.filter((o) => o.humanoid?.enabled),
    [objects]
  );

  const [libraryClips, setLibraryClips] = useState<AnimationClip[]>(() => loadAnimationLibrary());
  const [clips, setClips] = useState<AnimationClip[]>(() => {
    const initial: AnimationClip[] = [];
    const seen = new Set<string>();
    for (const c of [...studioAnimations, ...loadAnimationLibrary()]) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        initial.push(c);
      }
    }
    return initial.length > 0 ? initial : [createStarterClip()];
  });

  const [selectedClipId, setSelectedClipId] = useState<string>(() => clips[0]?.id || '');
  const [selectedRigId, setSelectedRigId] = useState<string>(humanoidObjects[0]?.id || '');
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [gizmoMode, setGizmoMode] = useState<'none' | 'translate' | 'rotate' | 'scale'>('rotate');
  const [transformSpace, setTransformSpace] = useState<'local' | 'world'>('local');
  const [kinematicsMode, setKinematicsMode] = useState<'fk' | 'ik'>('fk');
  const [snapEnabled, setSnapEnabled] = useState(false);
  const [autoKey, setAutoKey] = useState(true);
  const [onionSkin, setOnionSkin] = useState(false);
  const [onionOpacity, setOnionOpacity] = useState(0.24);
  const [showMotionPath, setShowMotionPath] = useState(true);
  const [dockTab, setDockTab] = useState<'dopesheet' | 'graph' | 'json'>('dopesheet');
  const [dockHeight, setDockHeight] = useState(() =>
    typeof window !== 'undefined' && window.innerHeight < 520 ? 148 : 228
  );
  const [timeDisplayMode, setTimeDisplayMode] = useState<'frames' | 'seconds'>('frames');
  const [showPresetMenu, setShowPresetMenu] = useState(false);
  const [hiddenBones, setHiddenBones] = useState<Set<string>>(() => new Set());
  const [lockedBones, setLockedBones] = useState<Set<string>>(() => new Set());
  const [copiedPose, setCopiedPose] = useState<Record<string, PoseSample> | null>(null);
  const [newEventName, setNewEventName] = useState('Hit');
  const [activeEventFlash, setActiveEventFlash] = useState<string | null>(null);
  const [draggingKfIndex, setDraggingKfIndex] = useState<number | null>(null);
  const [selectedKfIndex, setSelectedKfIndex] = useState<number | null>(null);
  const [viewportSize, setViewportSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const isCompactWidth = viewportSize.w < 1024;
  const isShortHeight = viewportSize.h < 520;
  const [leftOpen, setLeftOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [rightOpen, setRightOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const presetBtnRef = useRef<HTMLButtonElement>(null);
  const [presetMenuPos, setPresetMenuPos] = useState<{ left: number; top: number } | null>(null);
  const [animContextMenu, setAnimContextMenu] = useState<{
    boneId: string | null;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    const onWinResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setViewportSize({ w, h });
      if (w < 1024) {
        setShowPresetMenu(false);
      }
    };
    window.addEventListener('resize', onWinResize);
    window.addEventListener('orientationchange', onWinResize);
    return () => {
      window.removeEventListener('resize', onWinResize);
      window.removeEventListener('orientationchange', onWinResize);
    };
  }, []);

  const effectiveDockHeight = useMemo(() => {
    const maxAllowed = isShortHeight
      ? Math.max(120, Math.floor(viewportSize.h * 0.36))
      : Math.max(160, Math.floor(viewportSize.h * 0.42));
    return Math.max(120, Math.min(dockHeight, maxAllowed));
  }, [dockHeight, isShortHeight, viewportSize.h]);

  // Undo / Redo history stacks (up to 60 snapshots)
  const [undoStack, setUndoStack] = useState<AnimationClip[][]>([]);
  const [redoStack, setRedoStack] = useState<AnimationClip[][]>([]);

  // Video-to-Animation converter modal state
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [videoClipName, setVideoClipName] = useState('VideoMotion');
  const [videoFrameCount, setVideoFrameCount] = useState(8);
  const [videoLoop, setVideoLoop] = useState(true);
  const [videoHint, setVideoHint] = useState('');
  const [videoConverting, setVideoConverting] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    };
  }, [videoPreviewUrl]);

  const selectedObj = humanoidObjects.find((o) => o.id === selectedRigId) || null;
  const rigConfig = useMemo(
    () => selectedObj?.humanoid || createDefaultHumanoid('Classic_R6'),
    [selectedObj]
  );

  const activeClip = clips.find((c) => c.id === selectedClipId) || clips[0];
  const [selectedBoneId, setSelectedBoneId] = useState<string>(
    rigConfig.bones[1]?.id || rigConfig.bones[0]?.id || 'bone_torso'
  );
  const activeBone: BoneDef =
    rigConfig.bones.find((b) => b.id === selectedBoneId) || rigConfig.bones[0];

  const fps = activeClip?.fps || 60;
  const clipDuration = Math.max(0.2, activeClip?.duration || 1.0);
  const totalFrames = Math.max(1, Math.round(clipDuration * fps));
  const currentFrame = Math.round(currentTime * fps);
  const isLimbSelected = activeBone ? LIMB_BONE_IDS.has(activeBone.id) : false;
  const isActiveBoneLocked = activeBone ? lockedBones.has(activeBone.id) : false;

  const formatTime = useCallback(
    (sec: number) => (timeDisplayMode === 'frames' ? `${Math.round(sec * fps)}f` : `${sec.toFixed(2)}s`),
    [timeDisplayMode, fps]
  );

  const currentPose: PoseSample = useMemo(
    () =>
      activeClip && activeBone
        ? interpolateBonePose(activeClip, activeBone.id, currentTime)
        : { rotation: [0, 0, 0], positionOffset: [0, 0, 0], scale: [1, 1, 1] },
    [activeClip, activeBone, currentTime]
  );

  const exactKfAtPlayhead = useMemo(
    () =>
      activeClip?.keyframes.find(
        (k) => k.boneId === activeBone?.id && Math.abs(k.time - currentTime) < 0.04
      ) || null,
    [activeClip, activeBone, currentTime]
  );

  // Refs for Three.js render loop
  const mountRef = useRef<HTMLDivElement | null>(null);
  const boneMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const prevOnionBoneMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const nextOnionBoneMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const prevOnionRootRef = useRef<THREE.Group | null>(null);
  const nextOnionRootRef = useRef<THREE.Group | null>(null);
  const prevOnionMatsRef = useRef<THREE.MeshBasicMaterial[]>([]);
  const nextOnionMatsRef = useRef<THREE.MeshBasicMaterial[]>([]);
  const motionLineRef = useRef<THREE.Line | null>(null);
  const motionDotsRef = useRef<THREE.Points | null>(null);
  const ikTargetRef = useRef<THREE.Mesh | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const tcRef = useRef<TransformControls | null>(null);
  const draggingGizmoRef = useRef(false);
  const dragFlushTimerRef = useRef<number | null>(null);
  const pendingDragCommitRef = useRef<AnimationClip | null>(null);
  const forcePathRebuildRef = useRef(false);
  const scrubRafRef = useRef<number | null>(null);
  const kfDragRafRef = useRef<number | null>(null);
  const kfDragPendingRef = useRef<{ clipId: string; keyframes: AnimationKeyframe[]; time: number } | null>(null);
  const lastEventTimeRef = useRef(-1);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const clipRef = useRef(activeClip);
  const clipsRef = useRef(clips);
  const timeRef = useRef(currentTime);
  const playingRef = useRef(playing);
  const speedRef = useRef(playbackSpeed);
  const selectedBoneIdRef = useRef(selectedBoneId);
  const gizmoModeRef = useRef(gizmoMode);
  const transformSpaceRef = useRef(transformSpace);
  const kinematicsModeRef = useRef(kinematicsMode);
  const snapRef = useRef(snapEnabled);
  const autoKeyRef = useRef(autoKey);
  const onionSkinRef = useRef(onionSkin);
  const onionOpacityRef = useRef(onionOpacity);
  const showMotionPathRef = useRef(showMotionPath);
  const hiddenBonesRef = useRef(hiddenBones);
  const lockedBonesRef = useRef(lockedBones);

  if (!draggingGizmoRef.current && draggingKfIndex === null) {
    clipRef.current = activeClip;
    clipsRef.current = clips;
  }
  if (!playingRef.current && draggingKfIndex === null && scrubRafRef.current === null) {
    timeRef.current = currentTime;
  }
  playingRef.current = playing;
  speedRef.current = playbackSpeed;
  selectedBoneIdRef.current = selectedBoneId;
  gizmoModeRef.current = gizmoMode;
  transformSpaceRef.current = transformSpace;
  kinematicsModeRef.current = kinematicsMode;
  snapRef.current = snapEnabled;
  autoKeyRef.current = autoKey;
  onionSkinRef.current = onionSkin;
  onionOpacityRef.current = onionOpacity;
  showMotionPathRef.current = showMotionPath;
  hiddenBonesRef.current = hiddenBones;
  lockedBonesRef.current = lockedBones;

  const pushHistory = useCallback((snapshot?: AnimationClip[]) => {
    const snap = cloneClipsSnapshot(snapshot || clipsRef.current);
    setUndoStack((prev) => [...prev.slice(-59), snap]);
    setRedoStack([]);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      const curSnap = cloneClipsSnapshot(clipsRef.current);
      setRedoStack((r) => [...r.slice(-59), curSnap]);
      setClips(previous);
      if (!previous.some((c) => c.id === selectedClipId) && previous[0]) {
        setSelectedClipId(previous[0].id);
      }
      onToast('ย้อนกลับ (Undo)');
      return prev.slice(0, -1);
    });
  }, [selectedClipId, onToast]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      const curSnap = cloneClipsSnapshot(clipsRef.current);
      setUndoStack((u) => [...u.slice(-59), curSnap]);
      setClips(next);
      if (!next.some((c) => c.id === selectedClipId) && next[0]) {
        setSelectedClipId(next[0].id);
      }
      onToast('ทำซ้ำ (Redo)');
      return prev.slice(0, -1);
    });
  }, [selectedClipId, onToast]);

  const updateActiveClip = useCallback(
    (patch: Partial<AnimationClip>, skipHistory = false) => {
      if (!activeClip) return;
      if (!skipHistory) pushHistory();
      setClips((prev) => prev.map((c) => (c.id === activeClip.id ? { ...c, ...patch } : c)));
    },
    [activeClip, pushHistory]
  );

  const flushPendingDragCommit = useCallback(() => {
    if (dragFlushTimerRef.current !== null) {
      window.clearTimeout(dragFlushTimerRef.current);
      dragFlushTimerRef.current = null;
    }
    const pending = pendingDragCommitRef.current;
    if (!pending) return;
    pendingDragCommitRef.current = null;
    setClips((prev) => prev.map((c) => (c.id === pending.id ? pending : c)));
  }, []);

  const commitPoseRef = useRef<
    (boneId: string, rot: Vec3, posOffset: Vec3, scaleVal?: Vec3, force?: boolean) => void
  >(() => {});
  commitPoseRef.current = (boneId, rot, posOffset, scaleVal, force = false) => {
    const clip = clipRef.current;
    if (!clip) return;
    if (!force && !autoKeyRef.current) return;
    if (!draggingGizmoRef.current) {
      pushHistory(clipsRef.current);
    }
    const snappedTime = Number(timeRef.current.toFixed(2));
    const idx = clip.keyframes.findIndex(
      (k) => k.boneId === boneId && Math.abs(k.time - snappedTime) < 0.04
    );
    const nextKfs = [...clip.keyframes];
    const cleanRot: Vec3 = [
      Number(safeNum(rot[0], 0).toFixed(4)),
      Number(safeNum(rot[1], 0).toFixed(4)),
      Number(safeNum(rot[2], 0).toFixed(4)),
    ];
    const cleanPos: Vec3 = [
      Number(clampPosVal(posOffset[0]).toFixed(3)),
      Number(clampPosVal(posOffset[1]).toFixed(3)),
      Number(clampPosVal(posOffset[2]).toFixed(3)),
    ];
    const cleanScl: Vec3 = scaleVal
      ? [
          Number(clampScaleVal(scaleVal[0]).toFixed(3)),
          Number(clampScaleVal(scaleVal[1]).toFixed(3)),
          Number(clampScaleVal(scaleVal[2]).toFixed(3)),
        ]
      : idx >= 0 && nextKfs[idx].scale
      ? nextKfs[idx].scale!
      : [1, 1, 1];
    if (idx >= 0) {
      nextKfs[idx] = {
        ...nextKfs[idx],
        rotation: cleanRot,
        positionOffset: cleanPos,
        scale: cleanScl,
      };
    } else {
      nextKfs.push({
        time: snappedTime,
        boneId,
        rotation: cleanRot,
        positionOffset: cleanPos,
        scale: cleanScl,
        easing: 'easeInOut',
      });
    }
    const updatedClip: AnimationClip = { ...clip, keyframes: nextKfs };
    // Sync refs immediately so releasing the gizmo never snaps back to a stale pose
    clipRef.current = updatedClip;
    clipsRef.current = clipsRef.current.map((c) => (c.id === updatedClip.id ? updatedClip : c));

    if (draggingGizmoRef.current && !force) {
      pendingDragCommitRef.current = updatedClip;
      if (dragFlushTimerRef.current === null) {
        dragFlushTimerRef.current = window.setTimeout(() => {
          dragFlushTimerRef.current = null;
          const p = pendingDragCommitRef.current;
          if (!p) return;
          pendingDragCommitRef.current = null;
          setClips((prev) => prev.map((c) => (c.id === p.id ? p : c)));
        }, 65);
      }
    } else {
      pendingDragCommitRef.current = null;
      if (dragFlushTimerRef.current !== null) {
        window.clearTimeout(dragFlushTimerRef.current);
        dragFlushTimerRef.current = null;
      }
      setClips((prev) => prev.map((c) => (c.id === updatedClip.id ? updatedClip : c)));
    }
  };

  const setCameraView = useCallback((view: 'persp' | 'front' | 'side' | 'top' | 'threeQuarter') => {
    const cam = cameraRef.current;
    const orb = orbitRef.current;
    if (!cam || !orb) return;
    orb.target.set(0, 1.25, 0);
    if (view === 'front') {
      cam.position.set(0, 1.25, -5.0);
    } else if (view === 'side') {
      cam.position.set(5.0, 1.25, 0);
    } else if (view === 'top') {
      cam.position.set(0, 6.2, -0.05);
    } else if (view === 'threeQuarter') {
      cam.position.set(2.8, 2.3, -4.1);
    } else {
      cam.position.set(-2.2, 2.2, -4.5);
    }
    orb.update();
  }, []);

  // Build Blender-style 3D Viewport with Classic R6 Rig matching user reference photos
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 400);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#27292e');
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTex.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.08,
      80
    );
    camera.position.set(-2.2, 2.2, -4.5);
    cameraRef.current = camera;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(0, 1.25, 0);
    orbit.enableDamping = false;
    orbit.update();
    orbitRef.current = orbit;

    scene.add(new THREE.HemisphereLight('#f1f5f9', '#3f3f46', 1.05));
    const keyLight = new THREE.DirectionalLight('#ffffff', 1.6);
    keyLight.position.set(-4, 7, -5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#93c5fd', 0.65);
    rimLight.position.set(5, 4, 5);
    scene.add(rimLight);

    // Subtle Blender-style studio grid & shadow floor
    const grid = new THREE.GridHelper(16, 16, '#4f545e', '#363940');
    scene.add(grid);

    const xAxisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-8, 0.002, 0),
      new THREE.Vector3(8, 0.002, 0),
    ]);
    scene.add(new THREE.Line(xAxisGeo, new THREE.LineBasicMaterial({ color: '#c44b4b' })));
    const zAxisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.002, -8),
      new THREE.Vector3(0, 0.002, 8),
    ]);
    scene.add(new THREE.Line(zAxisGeo, new THREE.LineBasicMaterial({ color: '#4576c4' })));

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.ShadowMaterial({ opacity: 0.28 })
    );
    shadowPlane.rotation.x = -Math.PI * 0.5;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    // Main Classic Neutral R6 Rig (matches attached reference images!)
    const rig = buildHumanoidBoneRig(rigConfig, 'anim_studio', { classicNeutral: true });
    scene.add(rig.group);
    boneMapRef.current = rig.bones;

    // Onion skin ghost rigs (Cyan prev / Amber next)
    const prevMats: THREE.MeshBasicMaterial[] = [];
    const prevRig = buildHumanoidBoneRig(rigConfig, 'onion_prev', { classicNeutral: true });
    prevRig.group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = new THREE.MeshBasicMaterial({
          color: '#38bdf8',
          transparent: true,
          opacity: onionOpacityRef.current,
          depthWrite: false,
        });
        prevMats.push(m);
        (child as THREE.Mesh).material = m;
      }
    });
    scene.add(prevRig.group);
    prevOnionRootRef.current = prevRig.group;
    prevOnionBoneMapRef.current = prevRig.bones;
    prevOnionMatsRef.current = prevMats;

    const nextMats: THREE.MeshBasicMaterial[] = [];
    const nextRig = buildHumanoidBoneRig(rigConfig, 'onion_next', { classicNeutral: true });
    nextRig.group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = new THREE.MeshBasicMaterial({
          color: '#f59e0b',
          transparent: true,
          opacity: onionOpacityRef.current * 0.85,
          depthWrite: false,
        });
        nextMats.push(m);
        (child as THREE.Mesh).material = m;
      }
    });
    scene.add(nextRig.group);
    nextOnionRootRef.current = nextRig.group;
    nextOnionBoneMapRef.current = nextRig.bones;
    nextOnionMatsRef.current = nextMats;

    // Motion Path Arc
    const motionLineGeo = new THREE.BufferGeometry();
    const motionLine = new THREE.Line(
      motionLineGeo,
      new THREE.LineBasicMaterial({
        color: '#f59e0b',
        transparent: true,
        opacity: 0.82,
        depthTest: false,
      })
    );
    motionLine.renderOrder = 950;
    scene.add(motionLine);
    motionLineRef.current = motionLine;

    const motionDotsGeo = new THREE.BufferGeometry();
    const motionDots = new THREE.Points(
      motionDotsGeo,
      new THREE.PointsMaterial({ color: '#38bdf8', size: 0.09, depthTest: false })
    );
    motionDots.renderOrder = 955;
    scene.add(motionDots);
    motionDotsRef.current = motionDots;

    // IK target diamond
    const ikTarget = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14, 0),
      new THREE.MeshBasicMaterial({
        color: '#e879f9',
        transparent: true,
        opacity: 0.92,
        depthTest: false,
      })
    );
    ikTarget.renderOrder = 998;
    ikTarget.visible = false;
    scene.add(ikTarget);
    ikTargetRef.current = ikTarget;

    // TransformControls
    const tc = new TransformControls(camera, renderer.domElement);
    tc.setSpace(transformSpaceRef.current);
    const tcHelper = tc.getHelper();
    tcHelper.traverse((node) => {
      node.renderOrder = 999;
      const mesh = node as THREE.Mesh;
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          m.depthTest = false;
          m.transparent = true;
        });
      }
    });
    scene.add(tcHelper);
    tcRef.current = tc;

    const _zeroVec = new THREE.Vector3();
    const _boneWorldPos = new THREE.Vector3();
    const _tipWorldPos = new THREE.Vector3();
    const _dirLocal = new THREE.Vector3();
    const _downVec = new THREE.Vector3(0, -1, 0);
    const _quat = new THREE.Quaternion();
    const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
    const _invParentQuat = new THREE.Quaternion();

    const solveLimbIK = (boneId: string, bObj: THREE.Object3D, targetWorldPos: THREE.Vector3) => {
      if (!bObj.parent) return;
      bObj.getWorldPosition(_boneWorldPos);
      bObj.parent.getWorldQuaternion(_invParentQuat);
      _invParentQuat.invert();
      _dirLocal.copy(targetWorldPos).sub(_boneWorldPos).applyQuaternion(_invParentQuat);
      const lenSq = _dirLocal.lengthSq();
      if (!Number.isFinite(lenSq) || lenSq < 0.0004) return;
      _dirLocal.normalize();
      const dot = _downVec.dot(_dirLocal);
      if (dot < -0.9995) {
        // Stable 180° flip around local X axis instead of setFromUnitVectors singularity
        _quat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
      } else {
        _quat.setFromUnitVectors(_downVec, _dirLocal);
      }
      _euler.setFromQuaternion(_quat, 'XYZ');
      if (!Number.isFinite(_euler.x) || !Number.isFinite(_euler.y) || !Number.isFinite(_euler.z)) return;
      bObj.rotation.order = 'XYZ';
      bObj.rotation.set(_euler.x, _euler.y, _euler.z);
      const basePos = (bObj.userData?.basePos as THREE.Vector3 | undefined) || _zeroVec;
      commitPoseRef.current(
        boneId,
        [_euler.x, _euler.y, _euler.z],
        [
          clampPosVal(bObj.position.x - basePos.x),
          clampPosVal(bObj.position.y - basePos.y),
          clampPosVal(bObj.position.z - basePos.z),
        ],
        [clampScaleVal(bObj.scale.x), clampScaleVal(bObj.scale.y), clampScaleVal(bObj.scale.z)]
      );
    };

    const handleDraggingChanged = (event: { value?: unknown }) => {
      const isDragging = Boolean(event.value);
      if (isDragging && !draggingGizmoRef.current) {
        pushHistory(clipsRef.current);
      }
      draggingGizmoRef.current = isDragging;
      orbit.enabled = !isDragging;
      if (isDragging) {
        playingRef.current = false;
        setPlaying(false);
      } else {
        // Commit final dragged pose synchronously so React & motion path match immediately
        flushPendingDragCommit();
        forcePathRebuildRef.current = true;
      }
    };

    const handleObjectChange = () => {
      if (!draggingGizmoRef.current) return;
      const bId = selectedBoneIdRef.current;
      if (lockedBonesRef.current.has(bId)) return;
      const bObj = boneMapRef.current.get(bId);
      if (!bObj) return;
      if (kinematicsModeRef.current === 'ik' && LIMB_BONE_IDS.has(bId) && tc.object === ikTarget) {
        solveLimbIK(bId, bObj, ikTarget.position);
        return;
      }
      const basePos = (bObj.userData?.basePos as THREE.Vector3 | undefined) || _zeroVec;
      // Live-clamp scale & position offset so fast drags never invert meshes or launch bones
      const sx = clampScaleVal(bObj.scale.x);
      const sy = clampScaleVal(bObj.scale.y);
      const sz = clampScaleVal(bObj.scale.z);
      if (bObj.scale.x !== sx || bObj.scale.y !== sy || bObj.scale.z !== sz) {
        bObj.scale.set(sx, sy, sz);
      }
      const px = clampPosVal(bObj.position.x - basePos.x);
      const py = clampPosVal(bObj.position.y - basePos.y);
      const pz = clampPosVal(bObj.position.z - basePos.z);
      const tx = basePos.x + px;
      const ty = basePos.y + py;
      const tz = basePos.z + pz;
      if (bObj.position.x !== tx || bObj.position.y !== ty || bObj.position.z !== tz) {
        bObj.position.set(tx, ty, tz);
      }
      if (!Number.isFinite(bObj.rotation.x) || !Number.isFinite(bObj.rotation.y) || !Number.isFinite(bObj.rotation.z)) {
        return;
      }
      bObj.rotation.order = 'XYZ';
      commitPoseRef.current(
        bId,
        [bObj.rotation.x, bObj.rotation.y, bObj.rotation.z],
        [px, py, pz],
        [sx, sy, sz]
      );
    };

    tc.addEventListener('dragging-changed', handleDraggingChanged as never);
    tc.addEventListener('objectChange', handleObjectChange);

    // Click any limb directly in 3D to select (ignore while hovering/dragging gizmo handles)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPt: { x: number; y: number } | null = null;
    let longPressTimer: number | null = null;
    let longPressTriggered = false;
    let contextDownPt = { x: 0, y: 0 };

    const clearLongPress = () => {
      if (longPressTimer !== null) {
        window.clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };

    const openBoneContextAt = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(rig.group.children, true);
      let pickedBone: string | null = null;
      for (const hit of hits) {
        const bId = hit.object.userData?.boneId as string | undefined;
        if (bId) {
          pickedBone = bId;
          setSelectedBoneId(bId);
          break;
        }
      }
      setAnimContextMenu({ boneId: pickedBone, x: clientX, y: clientY });
    };

    const onPointerDown = (ev: PointerEvent) => {
      contextDownPt = { x: ev.clientX, y: ev.clientY };
      longPressTriggered = false;
      clearLongPress();
      if (draggingGizmoRef.current || tc.axis !== null) {
        downPt = null;
        return;
      }
      if (ev.pointerType === 'touch' && ev.button === 0) {
        const cx = ev.clientX;
        const cy = ev.clientY;
        longPressTimer = window.setTimeout(() => {
          longPressTimer = null;
          if (!draggingGizmoRef.current) {
            longPressTriggered = true;
            openBoneContextAt(cx, cy);
          }
        }, 440);
      }
      downPt = { x: ev.clientX, y: ev.clientY };
    };
    const onPointerMove = (ev: PointerEvent) => {
      if (longPressTimer !== null && Math.hypot(ev.clientX - contextDownPt.x, ev.clientY - contextDownPt.y) > 10) {
        clearLongPress();
      }
    };
    const onPointerUp = (ev: PointerEvent) => {
      clearLongPress();
      if (longPressTriggered || ev.button === 2) {
        downPt = null;
        return;
      }
      if (!downPt || draggingGizmoRef.current || tc.axis !== null) {
        downPt = null;
        return;
      }
      const dist = Math.hypot(ev.clientX - downPt.x, ev.clientY - downPt.y);
      downPt = null;
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(rig.group.children, true);
      for (const hit of hits) {
        const bId = hit.object.userData?.boneId as string | undefined;
        if (bId) {
          setSelectedBoneId(bId);
          break;
        }
      }
    };
    const onContextMenu = (ev: MouseEvent) => {
      ev.preventDefault();
      clearLongPress();
      const dist = Math.hypot(ev.clientX - contextDownPt.x, ev.clientY - contextDownPt.y);
      if (dist > 8) return;
      openBoneContextAt(ev.clientX, ev.clientY);
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const applyRigPose = (bMap: Map<string, THREE.Object3D>, clip: AnimationClip, t: number) => {
      for (const [bId, bObj] of bMap.entries()) {
        const sample = interpolateBonePose(clip, bId, t);
        bObj.rotation.order = 'XYZ';
        bObj.rotation.set(
          safeNum(sample.rotation[0], 0),
          safeNum(sample.rotation[1], 0),
          safeNum(sample.rotation[2], 0)
        );
        bObj.scale.set(
          clampScaleVal(sample.scale[0]),
          clampScaleVal(sample.scale[1]),
          clampScaleVal(sample.scale[2])
        );
        const basePos = bObj.userData?.basePos as THREE.Vector3 | undefined;
        if (basePos) {
          bObj.position.set(
            basePos.x + clampPosVal(sample.positionOffset[0]),
            basePos.y + clampPosVal(sample.positionOffset[1]),
            basePos.z + clampPosVal(sample.positionOffset[2])
          );
        }
      }
    };

    let lastPathSig = '';
    const rebuildMotionPath = (clip: AnimationClip, boneId: string) => {
      const targetBone = prevOnionBoneMapRef.current.get(boneId);
      if (!targetBone) return;
      const tipOffset = LIMB_BONE_IDS.has(boneId)
        ? new THREE.Vector3(0, -0.5, 0)
        : boneId === 'bone_head'
        ? new THREE.Vector3(0, 0.28, 0)
        : new THREE.Vector3(0, 0, 0);
      const samples = 32;
      const linePts: number[] = [];
      for (let i = 0; i <= samples; i += 1) {
        const st = (i / samples) * clip.duration;
        applyRigPose(prevOnionBoneMapRef.current, clip, st);
        prevOnionRootRef.current?.updateMatrixWorld(true);
        _tipWorldPos.copy(tipOffset);
        targetBone.localToWorld(_tipWorldPos);
        linePts.push(_tipWorldPos.x, _tipWorldPos.y, _tipWorldPos.z);
      }
      motionLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
      motionLineGeo.computeBoundingSphere();

      const kfTimes = Array.from(
        new Set(clip.keyframes.filter((k) => k.boneId === boneId).map((k) => k.time))
      );
      const dotPts: number[] = [];
      for (const kt of kfTimes) {
        applyRigPose(prevOnionBoneMapRef.current, clip, kt);
        prevOnionRootRef.current?.updateMatrixWorld(true);
        _tipWorldPos.copy(tipOffset);
        targetBone.localToWorld(_tipWorldPos);
        dotPts.push(_tipWorldPos.x, _tipWorldPos.y, _tipWorldPos.z);
      }
      motionDotsGeo.setAttribute('position', new THREE.Float32BufferAttribute(dotPts, 3));
      motionDotsGeo.computeBoundingSphere();
    };

    let rafId = 0;
    let lastTs = performance.now();
    let lastTimeHudMs = 0;
    let lastTcMode: string = '';
    let lastTcSpace: string = '';
    let lastTcSnap: boolean | null = null;
    let lastTcSize = -1;

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const clip = clipRef.current;
      let t = timeRef.current;
      if (playingRef.current && clip) {
        const prevT = t;
        const nextT = t + dt * speedRef.current;
        if (nextT >= clip.duration) {
          if (clip.loop) {
            t = nextT % Math.max(0.1, clip.duration);
          } else {
            t = clip.duration;
            playingRef.current = false;
            setPlaying(false);
          }
        } else {
          t = nextT;
        }
        if (clip.events?.length && Math.abs(t - prevT) < clip.duration * 0.6) {
          for (const ev of clip.events) {
            const crossed =
              (prevT < ev.time && t >= ev.time) ||
              (t < prevT && (ev.time >= prevT || ev.time <= t));
            if (crossed && Math.abs(lastEventTimeRef.current - ev.time) > 0.02) {
              lastEventTimeRef.current = ev.time;
              setActiveEventFlash(ev.name);
              window.setTimeout(() => {
                setActiveEventFlash((cur) => (cur === ev.name ? null : cur));
              }, 550);
            }
          }
        }
        timeRef.current = t;
        if (now - lastTimeHudMs >= 33 || !playingRef.current) {
          lastTimeHudMs = now;
          setCurrentTime(Number(t.toFixed(3)));
        }
      } else {
        lastEventTimeRef.current = -1;
      }

      if (clip && !draggingGizmoRef.current) {
        applyRigPose(boneMapRef.current, clip, t);
      }

      // Visibility & Blender-orange active selection highlight
      for (const [bId, bObj] of boneMapRef.current.entries()) {
        bObj.visible = !hiddenBonesRef.current.has(bId);
        const isSel = bId === selectedBoneIdRef.current;
        bObj.traverse((node) => {
          const mesh = node as THREE.Mesh;
          if (mesh.isMesh && mesh.material instanceof THREE.MeshStandardMaterial) {
            mesh.material.emissive.set(
              isSel
                ? kinematicsModeRef.current === 'ik' && LIMB_BONE_IDS.has(bId)
                  ? '#d946ef'
                  : '#e87d0d'
                : '#000000'
            );
            mesh.material.emissiveIntensity = isSel ? 0.22 : 0;
          }
        });
      }

      // Motion path arc update (skip while actively dragging gizmo to prevent heavy frame stutter)
      const showPath = showMotionPathRef.current && Boolean(clip);
      motionLine.visible = showPath;
      motionDots.visible = showPath;
      if (showPath && clip && !draggingGizmoRef.current) {
        const sig = `${clip.id}_${selectedBoneIdRef.current}_${clip.duration}_${clip.keyframes
          .filter((k) => k.boneId === selectedBoneIdRef.current)
          .map(
            (k) =>
              `${k.time}:${k.rotation.join(',')}:${k.positionOffset?.join(',') || ''}:${k.easing || ''}:${k.bezier?.join(',') || ''}`
          )
          .join('|')}`;
        if (sig !== lastPathSig || forcePathRebuildRef.current) {
          lastPathSig = sig;
          forcePathRebuildRef.current = false;
          rebuildMotionPath(clip, selectedBoneIdRef.current);
        }
      }

      // Dual onion skin ghost rigs (skip updating while actively dragging gizmo)
      const stepSec = Math.max(0.08, Math.min(0.24, (clip?.duration || 1.0) * 0.14));
      const showOnion = onionSkinRef.current && Boolean(clip) && !playingRef.current;
      if (prevOnionRootRef.current) {
        prevOnionRootRef.current.visible = showOnion;
        if (showOnion && clip && !draggingGizmoRef.current) {
          prevOnionMatsRef.current.forEach((m) => (m.opacity = onionOpacityRef.current));
          applyRigPose(prevOnionBoneMapRef.current, clip, Math.max(0, t - stepSec));
        }
      }
      if (nextOnionRootRef.current) {
        nextOnionRootRef.current.visible = showOnion;
        if (showOnion && clip && !draggingGizmoRef.current) {
          nextOnionMatsRef.current.forEach((m) => (m.opacity = onionOpacityRef.current * 0.85));
          applyRigPose(nextOnionBoneMapRef.current, clip, Math.min(clip.duration, t + stepSec));
        }
      }

      // TransformControls snapping & attachment — NEVER mutate mode/space/snap/size while dragging!
      if (!draggingGizmoRef.current) {
        const wantSnap = snapRef.current;
        if (lastTcSnap !== wantSnap) {
          lastTcSnap = wantSnap;
          tc.setRotationSnap(wantSnap ? THREE.MathUtils.degToRad(15) : null);
          tc.setTranslationSnap(wantSnap ? 0.1 : null);
          tc.setScaleSnap(wantSnap ? 0.1 : null);
        }

        const bId = selectedBoneIdRef.current;
        const activeObj = boneMapRef.current.get(bId);
        const isLocked = lockedBonesRef.current.has(bId);
        const useIK =
          kinematicsModeRef.current === 'ik' &&
          LIMB_BONE_IDS.has(bId) &&
          Boolean(activeObj) &&
          !isLocked &&
          !playingRef.current &&
          Boolean(clip);

        if (useIK && activeObj) {
          ikTarget.visible = true;
          rig.group.updateMatrixWorld(true);
          _tipWorldPos.set(0, -0.58, 0);
          activeObj.localToWorld(_tipWorldPos);
          ikTarget.position.copy(_tipWorldPos);
          if (lastTcMode !== 'translate') {
            lastTcMode = 'translate';
            tc.setMode('translate');
          }
          if (lastTcSpace !== 'world') {
            lastTcSpace = 'world';
            tc.setSpace('world');
          }
          if (tc.object !== ikTarget) tc.attach(ikTarget);
          if (Math.abs(lastTcSize - 1.0) > 0.01) {
            lastTcSize = 1.0;
            tc.setSize(1.0);
          }
          tcHelper.visible = true;
        } else {
          ikTarget.visible = false;
          if (activeObj && gizmoModeRef.current !== 'none' && !isLocked && !playingRef.current && clip) {
            const wantSpace = transformSpaceRef.current;
            const wantMode = gizmoModeRef.current;
            if (lastTcSpace !== wantSpace) {
              lastTcSpace = wantSpace;
              tc.setSpace(wantSpace);
            }
            if (lastTcMode !== wantMode) {
              lastTcMode = wantMode;
              tc.setMode(wantMode);
            }
            if (tc.object !== activeObj) tc.attach(activeObj);
            activeObj.getWorldPosition(_boneWorldPos);
            const camDist = Math.max(1.5, camera.position.distanceTo(_boneWorldPos));
            const nextSize = Math.max(0.85, Math.min(1.65, 3.8 / camDist));
            if (Math.abs(lastTcSize - nextSize) > 0.03) {
              lastTcSize = nextSize;
              tc.setSize(nextSize);
            }
            tcHelper.visible = true;
          } else {
            if (tc.object) tc.detach();
            tcHelper.visible = false;
          }
        }
      }

      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (dragFlushTimerRef.current !== null) {
        window.clearTimeout(dragFlushTimerRef.current);
        dragFlushTimerRef.current = null;
      }
      if (scrubRafRef.current !== null) {
        window.cancelAnimationFrame(scrubRafRef.current);
        scrubRafRef.current = null;
      }
      if (kfDragRafRef.current !== null) {
        window.cancelAnimationFrame(kfDragRafRef.current);
        kfDragRafRef.current = null;
      }
      ro.disconnect();
      clearLongPress();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      tc.removeEventListener('dragging-changed', handleDraggingChanged as never);
      tc.removeEventListener('objectChange', handleObjectChange);
      tc.dispose();
      orbit.dispose();
      motionLineGeo.dispose();
      (motionLine.material as THREE.Material).dispose();
      motionDotsGeo.dispose();
      (motionDots.material as THREE.Material).dispose();
      ikTarget.geometry.dispose();
      (ikTarget.material as THREE.Material).dispose();
      xAxisGeo.dispose();
      zAxisGeo.dispose();
      shadowPlane.geometry.dispose();
      (shadowPlane.material as THREE.Material).dispose();
      disposeObjectGroup(rig.group);
      disposeObjectGroup(prevRig.group);
      disposeObjectGroup(nextRig.group);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [rigConfig]);

  // Actions
  const handleInsertKeyBone = useCallback(() => {
    if (!activeClip || !activeBone || isActiveBoneLocked) return;
    const bObj = boneMapRef.current.get(activeBone.id);
    const basePos = (bObj?.userData?.basePos as THREE.Vector3 | undefined) || new THREE.Vector3();
    const rot: Vec3 = bObj
      ? [bObj.rotation.x, bObj.rotation.y, bObj.rotation.z]
      : currentPose.rotation;
    const pos: Vec3 = bObj
      ? [bObj.position.x - basePos.x, bObj.position.y - basePos.y, bObj.position.z - basePos.z]
      : currentPose.positionOffset;
    const scl: Vec3 = bObj ? [bObj.scale.x, bObj.scale.y, bObj.scale.z] : currentPose.scale;
    commitPoseRef.current(activeBone.id, rot, pos, scl, true);
    onToast(`เพิ่มคีย์เฟรม ${activeBone.name} ที่ ${formatTime(currentTime)}`);
  }, [activeClip, activeBone, isActiveBoneLocked, currentPose, currentTime, formatTime, onToast]);

  const handleKeyAllBones = useCallback(() => {
    if (!activeClip) return;
    const snapped = Number(currentTime.toFixed(2));
    const nextKfs = [...activeClip.keyframes];
    for (const bone of rigConfig.bones) {
      const sample = interpolateBonePose(activeClip, bone.id, snapped);
      const idx = nextKfs.findIndex((k) => k.boneId === bone.id && Math.abs(k.time - snapped) < 0.04);
      if (idx >= 0) {
        nextKfs[idx] = {
          ...nextKfs[idx],
          rotation: sample.rotation,
          positionOffset: sample.positionOffset,
          scale: sample.scale,
        };
      } else {
        nextKfs.push({
          time: snapped,
          boneId: bone.id,
          rotation: sample.rotation,
          positionOffset: sample.positionOffset,
          scale: sample.scale,
          easing: 'easeInOut',
        });
      }
    }
    updateActiveClip({ keyframes: nextKfs });
    onToast(`บันทึกคีย์เฟรมทั้งตัวที่ ${formatTime(snapped)}`);
  }, [activeClip, rigConfig.bones, currentTime, formatTime, updateActiveClip, onToast]);

  const handleDeleteSelectedKey = useCallback(() => {
    if (!activeClip) return;
    if (selectedKfIndex !== null && activeClip.keyframes[selectedKfIndex]) {
      const nextKfs = activeClip.keyframes.filter((_, i) => i !== selectedKfIndex);
      updateActiveClip({ keyframes: nextKfs });
      setSelectedKfIndex(null);
      onToast('ลบคีย์เฟรมแล้ว');
      return;
    }
    const idx = activeClip.keyframes.findIndex(
      (k) => k.boneId === activeBone?.id && Math.abs(k.time - currentTime) < 0.045
    );
    if (idx >= 0) {
      const nextKfs = activeClip.keyframes.filter((_, i) => i !== idx);
      updateActiveClip({ keyframes: nextKfs });
      onToast(`ลบคีย์เฟรม ${activeBone.name} ที่ ${formatTime(currentTime)}`);
    }
  }, [activeClip, selectedKfIndex, activeBone, currentTime, formatTime, updateActiveClip, onToast]);

  // Blender-like hotkeys + Undo / Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (mod && (e.key === 'z' || e.key === 'Z')) {
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && (e.key === 'y' || e.key === 'Y')) {
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        handleRedo();
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        handleInsertKeyBone();
      } else if (e.key === 'g' || e.key === 'G') {
        setGizmoMode('translate');
      } else if (e.key === 'r' || e.key === 'R') {
        setGizmoMode('rotate');
      } else if (e.key === 's' || e.key === 'S') {
        setGizmoMode('scale');
      } else if (e.key === 'q' || e.key === 'Q') {
        setGizmoMode('none');
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        handleDeleteSelectedKey();
      } else if (e.key === '1') {
        setCameraView('front');
      } else if (e.key === '3') {
        setCameraView('side');
      } else if (e.key === '7') {
        setCameraView('top');
      } else if (e.key === '0') {
        setCameraView('persp');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleInsertKeyBone, handleDeleteSelectedKey, setCameraView, handleUndo, handleRedo]);

  // Dragging keyframe diamonds horizontally inside Dope Sheet (sync refs + rAF-coalesced UI updates)
  useEffect(() => {
    if (draggingKfIndex === null) return;
    pushHistory(clipsRef.current);
    const onMove = (ev: PointerEvent) => {
      const el = rulerRef.current;
      const clip = clipRef.current;
      if (!el || !clip) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
      const nextTime = Number((ratio * clip.duration).toFixed(2));
      const nextKfs = [...clip.keyframes];
      if (!nextKfs[draggingKfIndex]) return;
      nextKfs[draggingKfIndex] = { ...nextKfs[draggingKfIndex], time: nextTime };
      const updatedClip: AnimationClip = { ...clip, keyframes: nextKfs };
      clipRef.current = updatedClip;
      clipsRef.current = clipsRef.current.map((c) => (c.id === clip.id ? updatedClip : c));
      timeRef.current = nextTime;
      kfDragPendingRef.current = { clipId: clip.id, keyframes: nextKfs, time: nextTime };
      if (kfDragRafRef.current === null) {
        kfDragRafRef.current = window.requestAnimationFrame(() => {
          kfDragRafRef.current = null;
          const pend = kfDragPendingRef.current;
          if (!pend) return;
          kfDragPendingRef.current = null;
          setClips((prev) => prev.map((c) => (c.id === pend.clipId ? { ...c, keyframes: pend.keyframes } : c)));
          setCurrentTime(pend.time);
        });
      }
    };
    const stop = () => {
      if (kfDragRafRef.current !== null) {
        window.cancelAnimationFrame(kfDragRafRef.current);
        kfDragRafRef.current = null;
      }
      const pend = kfDragPendingRef.current;
      if (pend) {
        kfDragPendingRef.current = null;
        setClips((prev) => prev.map((c) => (c.id === pend.clipId ? { ...c, keyframes: pend.keyframes } : c)));
        setCurrentTime(pend.time);
      }
      forcePathRebuildRef.current = true;
      setDraggingKfIndex(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [draggingKfIndex, pushHistory]);

  const setAxisValue = (kind: 'rot' | 'pos' | 'scl', axis: 0 | 1 | 2, value: number) => {
    if (!activeClip || !activeBone || isActiveBoneLocked) return;
    const nextRot: Vec3 = [...currentPose.rotation];
    const nextPos: Vec3 = [...currentPose.positionOffset];
    const nextScl: Vec3 = [...currentPose.scale];
    if (kind === 'rot') nextRot[axis] = THREE.MathUtils.degToRad(value);
    else if (kind === 'pos') nextPos[axis] = value;
    else nextScl[axis] = Math.max(0.2, Math.min(3, value));
    const bObj = boneMapRef.current.get(activeBone.id);
    if (bObj) {
      bObj.rotation.set(nextRot[0], nextRot[1], nextRot[2]);
      bObj.scale.set(nextScl[0], nextScl[1], nextScl[2]);
      const basePos = bObj.userData?.basePos as THREE.Vector3 | undefined;
      if (basePos) {
        bObj.position.set(basePos.x + nextPos[0], basePos.y + nextPos[1], basePos.z + nextPos[2]);
      }
    }
    commitPoseRef.current(activeBone.id, nextRot, nextPos, nextScl, true);
  };

  const handleMirrorPose = () => {
    if (!activeClip) return;
    const snapped = Number(currentTime.toFixed(2));
    const snapshot: Record<string, PoseSample> = {};
    for (const b of rigConfig.bones) {
      snapshot[b.id] = interpolateBonePose(activeClip, b.id, snapped);
    }
    const nextKfs = [...activeClip.keyframes];
    for (const b of rigConfig.bones) {
      const mirrorId = getMirrorPairBoneId(b.id) || b.id;
      const src = snapshot[mirrorId];
      const mirroredRot: Vec3 = [src.rotation[0], -src.rotation[1], -src.rotation[2]];
      const mirroredPos: Vec3 = [-src.positionOffset[0], src.positionOffset[1], src.positionOffset[2]];
      const idx = nextKfs.findIndex((k) => k.boneId === b.id && Math.abs(k.time - snapped) < 0.04);
      if (idx >= 0) {
        nextKfs[idx] = { ...nextKfs[idx], rotation: mirroredRot, positionOffset: mirroredPos };
      } else {
        nextKfs.push({
          time: snapped,
          boneId: b.id,
          rotation: mirroredRot,
          positionOffset: mirroredPos,
          scale: src.scale,
          easing: 'easeInOut',
        });
      }
    }
    updateActiveClip({ keyframes: nextKfs });
    onToast('กลับด้านท่าทางซ้าย ↔ ขวา (Mirror Pose) แล้ว');
  };

  const handleCopyPose = () => {
    if (!activeClip) return;
    const snap: Record<string, PoseSample> = {};
    for (const b of rigConfig.bones) {
      snap[b.id] = interpolateBonePose(activeClip, b.id, currentTime);
    }
    setCopiedPose(snap);
    onToast('คัดลอกท่าทาง (Copy Pose) แล้ว');
  };

  const handlePastePose = (flipped = false) => {
    if (!activeClip || !copiedPose) return;
    const snapped = Number(currentTime.toFixed(2));
    const nextKfs = [...activeClip.keyframes];
    for (const b of rigConfig.bones) {
      const srcId = flipped ? getMirrorPairBoneId(b.id) || b.id : b.id;
      const src = copiedPose[srcId];
      if (!src) continue;
      const rot: Vec3 = flipped
        ? [src.rotation[0], -src.rotation[1], -src.rotation[2]]
        : [...src.rotation];
      const pos: Vec3 = flipped
        ? [-src.positionOffset[0], src.positionOffset[1], src.positionOffset[2]]
        : [...src.positionOffset];
      const idx = nextKfs.findIndex((k) => k.boneId === b.id && Math.abs(k.time - snapped) < 0.04);
      if (idx >= 0) {
        nextKfs[idx] = { ...nextKfs[idx], rotation: rot, positionOffset: pos, scale: [...src.scale] };
      } else {
        nextKfs.push({
          time: snapped,
          boneId: b.id,
          rotation: rot,
          positionOffset: pos,
          scale: [...src.scale],
          easing: 'easeInOut',
        });
      }
    }
    updateActiveClip({ keyframes: nextKfs });
    onToast(flipped ? 'วางท่าทางแบบกลับด้านแล้ว' : 'วางท่าทางแล้ว');
  };

  const handleResetAllBones = () => {
    if (!activeClip) return;
    const snapped = Number(currentTime.toFixed(2));
    const nextKfs = activeClip.keyframes.filter((k) => Math.abs(k.time - snapped) >= 0.04);
    for (const b of rigConfig.bones) {
      nextKfs.push({
        time: snapped,
        boneId: b.id,
        rotation: [0, 0, 0],
        positionOffset: [0, 0, 0],
        scale: [1, 1, 1],
        easing: 'easeInOut',
      });
    }
    updateActiveClip({ keyframes: nextKfs });
    onToast('รีเซ็ตกระดูกทั้งหมดกลับท่าเริ่มต้นแล้ว');
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = STARTER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    updateActiveClip({
      name: preset.id[0].toUpperCase() + preset.id.slice(1),
      duration: preset.duration,
      loop: preset.loop,
      keyframes: preset.build(),
      events: preset.events?.map((e) => ({ ...e, id: createId('ev') })),
    });
    setCurrentTime(0);
    setShowPresetMenu(false);
    onToast(`โหลดท่าเริ่มต้น "${preset.label}" แล้ว`);
  };

  const handleCreateClip = () => {
    pushHistory();
    const nextClip: AnimationClip = {
      id: createId('anim'),
      name: `Action_${clips.length + 1}`,
      duration: 1.5,
      loop: true,
      fps: 60,
      keyframes: [
        { time: 0, boneId: 'bone_torso', rotation: [0, 0, 0], positionOffset: [0, 0, 0], scale: [1, 1, 1], easing: 'easeInOut' },
      ],
    };
    setClips((prev) => [...prev, nextClip]);
    setSelectedClipId(nextClip.id);
    setCurrentTime(0);
  };

  const handleDuplicateClip = () => {
    if (!activeClip) return;
    pushHistory();
    const copy: AnimationClip = {
      ...activeClip,
      id: createId('anim'),
      name: `${activeClip.name}_Copy`,
      keyframes: activeClip.keyframes.map((k) => ({ ...k })),
      events: activeClip.events?.map((e) => ({ ...e, id: createId('ev') })),
    };
    setClips((prev) => [...prev, copy]);
    setSelectedClipId(copy.id);
    onToast(`ทำสำเนา "${copy.name}" แล้ว`);
  };

  const handleDeleteClip = () => {
    if (clips.length <= 1 || !activeClip) return;
    pushHistory();
    const rest = clips.filter((c) => c.id !== activeClip.id);
    setClips(rest);
    setSelectedClipId(rest[0].id);
    onToast(`ลบคลิป "${activeClip.name}" แล้ว`);
  };

  const handleSaveToLibraryAndExportStudio = () => {
    if (!activeClip) return;
    const nextLib = saveAnimationToLibrary(activeClip);
    setLibraryClips(nextLib);
    onExportToStudio(activeClip);
  };

  const handleExportFile = () => {
    if (!activeClip) return;
    const fileName = exportAnimationFile(activeClip);
    const nextLib = saveAnimationToLibrary(activeClip);
    setLibraryClips(nextLib);
    onToast(`ส่งออกไฟล์ "${fileName}" แล้ว`);
  };

  const handleImportFile = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseAnimationImportJson(text);
      if (imported.length === 0) {
        onToast('ไม่พบข้อมูลอนิเมชั่นที่ถูกต้องในไฟล์นี้');
        return;
      }
      pushHistory();
      setClips((prev) => {
        const map = new Map(prev.map((c) => [c.id, c]));
        for (const c of imported) map.set(c.id, c);
        return Array.from(map.values());
      });
      setSelectedClipId(imported[0].id);
      setLibraryClips(saveAnimationToLibrary(imported[0]));
      setCurrentTime(0);
      onToast(`นำเข้าอนิเมชั่น ${imported.length} คลิปจาก "${file.name}" แล้ว`);
    } catch {
      onToast('อ่านไฟล์ JSON ไม่สำเร็จ กรุณาตรวจสอบรูปแบบไฟล์ .koranim.json');
    }
  };

  const handleVideoFileSelect = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    setVideoError(null);
    setVideoFile(f);
    setVideoPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(f);
    });
    const baseName = f.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_').slice(0, 32);
    if (baseName) setVideoClipName(baseName);
  };

  const handleConvertVideoToAnim = async () => {
    if (!videoFile || videoConverting) return;
    setVideoConverting(true);
    setVideoError(null);
    try {
      const { frames, duration } = await sampleVideoFrames(videoFile, videoFrameCount);
      const res = await fetch('/api/animations/from-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: videoClipName.trim() || 'VideoMotion',
          duration,
          fps: activeClip?.fps || 30,
          loop: videoLoop,
          hint: videoHint.trim(),
          frames,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(String((data as { error?: string }).error || 'แปลงวิดีโอไม่สำเร็จ'));
      }
      const rawClip = (data as { clip?: AnimationClip }).clip;
      if (!rawClip || !Array.isArray(rawClip.keyframes) || rawClip.keyframes.length === 0) {
        throw new Error('ไม่ได้รับคีย์เฟรมที่ถูกต้องจากเซิร์ฟเวอร์');
      }
      const mappedClip: AnimationClip = {
        id: createId('anim'),
        name: rawClip.name || videoClipName.trim() || 'VideoMotion',
        duration: Math.max(0.2, Number(rawClip.duration) || duration),
        loop: rawClip.loop !== false,
        fps: rawClip.fps || 30,
        keyframes: rawClip.keyframes.map((k) => ({
          ...k,
          boneId: VIDEO_BONE_ID_MAP[k.boneId] || k.boneId,
        })),
      };
      pushHistory();
      setClips((prev) => [...prev, mappedClip]);
      setSelectedClipId(mappedClip.id);
      setLibraryClips(saveAnimationToLibrary(mappedClip));
      setCurrentTime(0);
      setVideoModalOpen(false);
      setPlaying(true);
      onToast(`แปลงวิดีโอเป็นอนิเมชั่น "${mappedClip.name}" (${mappedClip.keyframes.length} คีย์เฟรม) สำเร็จ!`);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการแปลงวิดีโอ');
    } finally {
      setVideoConverting(false);
    }
  };

  const handleJumpPrevNextKey = (dir: -1 | 1) => {
    if (!activeClip) return;
    const times = Array.from(new Set(activeClip.keyframes.map((k) => Number(k.time.toFixed(2))))).sort(
      (a, b) => a - b
    );
    if (times.length === 0) return;
    if (dir === -1) {
      const prev = [...times].reverse().find((t) => t < currentTime - 0.02);
      setCurrentTime(prev ?? 0);
    } else {
      const next = times.find((t) => t > currentTime + 0.02);
      setCurrentTime(next ?? clipDuration);
    }
  };

  const handleScrubPointer = (ev: React.PointerEvent<HTMLDivElement>) => {
    const el = rulerRef.current;
    if (!el || !activeClip) return;
    ev.stopPropagation();
    const targetEl = ev.currentTarget;
    try {
      targetEl.setPointerCapture(ev.pointerId);
    } catch {
      // ignore pointer capture unsupported
    }
    const updateAt = (clientX: number) => {
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const nextT = Number((ratio * clipDuration).toFixed(3));
      // Update 3D playhead immediately without waiting for React re-render
      timeRef.current = nextT;
      if (scrubRafRef.current === null) {
        scrubRafRef.current = window.requestAnimationFrame(() => {
          scrubRafRef.current = null;
          setCurrentTime(timeRef.current);
        });
      }
    };
    playingRef.current = false;
    setPlaying(false);
    updateAt(ev.clientX);
    const onMove = (me: PointerEvent) => {
      if (me.cancelable) me.preventDefault();
      updateAt(me.clientX);
    };
    const onUp = () => {
      try {
        targetEl.releasePointerCapture(ev.pointerId);
      } catch {}
      if (scrubRafRef.current !== null) {
        window.cancelAnimationFrame(scrubRafRef.current);
        scrubRafRef.current = null;
      }
      setCurrentTime(timeRef.current);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleResizeDock = (ev: React.PointerEvent<HTMLDivElement>) => {
    const startY = ev.clientY;
    const startH = dockHeight;
    const onMove = (me: PointerEvent) => {
      setDockHeight(Math.max(150, Math.min(460, startH + (startY - me.clientY))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const summaryTimes = useMemo(() => {
    if (!activeClip) return [];
    const set = new Set<number>();
    for (const k of activeClip.keyframes) set.add(Number(k.time.toFixed(2)));
    return Array.from(set).sort((a, b) => a - b);
  }, [activeClip]);

  const jsonPreview = useMemo(
    () =>
      JSON.stringify(
        { format: 'korabox-animation', version: 1, clip: activeClip },
        null,
        2
      ),
    [activeClip]
  );

  const orderedBones = useMemo(() => {
    const roots = rigConfig.bones.filter((b) => !b.parentBoneId);
    const out: Array<{ bone: BoneDef; depth: number }> = [];
    const walk = (node: BoneDef, depth: number) => {
      out.push({ bone: node, depth });
      for (const child of rigConfig.bones) {
        if (child.parentBoneId === node.id) walk(child, depth + 1);
      }
    };
    roots.forEach((r) => walk(r, 0));
    // Fallback if any orphan exists
    for (const b of rigConfig.bones) {
      if (!out.some((o) => o.bone.id === b.id)) out.push({ bone: b, depth: 0 });
    }
    return out;
  }, [rigConfig.bones]);

  return (
    <div className="h-dvh w-full flex flex-col bg-[#1b1c1f] text-[#e6e7eb] overflow-hidden select-none">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.koranim.json"
        className="hidden"
        onChange={handleImportFile}
      />

      {/* TOP BLENDER-STYLE MENU BAR (single-row scrollable on compact viewports) */}
      <header className="h-10 sm:h-11 shrink-0 flex items-center justify-between gap-1.5 sm:gap-2 px-2 sm:px-3 bg-[#222327] border-b border-[#34363c] text-xs overflow-x-auto whitespace-nowrap">
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#2e3036] hover:bg-[#3a3d45] border border-[#3e4047] text-slate-100 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden md:inline">
              {returnTarget === 'editor' ? 'กลับสตูดิโอ' : 'กลับล็อบบี้'}
            </span>
          </button>

          <div className="flex items-center gap-1 px-1 sm:px-1.5 py-0.5 shrink-0 whitespace-nowrap">
            <Clapperboard className="w-4 h-4 text-[#f59e0b] shrink-0" />
            <span className="font-bold tracking-tight text-white hidden sm:inline">Animations Studio</span>
            <span className="font-bold tracking-tight text-white sm:hidden">Anim</span>
            {projectName && (
              <span className="hidden lg:inline text-[11px] text-slate-400 truncate max-w-[130px]">
                · {projectName}
              </span>
            )}
          </div>

          <div className="h-5 w-px bg-[#34363c] mx-0.5 hidden sm:block shrink-0" />

          {/* Clip Selector */}
          <div className="flex items-center gap-1 shrink-0">
            <select
              value={activeClip?.id || ''}
              onChange={(e) => {
                setSelectedClipId(e.target.value);
                setCurrentTime(0);
              }}
              className="bg-[#18191c] border border-[#3a3c44] rounded px-1.5 sm:px-2 py-1 text-[11px] sm:text-xs text-slate-100 outline-none focus:border-[#f59e0b] max-w-[110px] sm:max-w-[148px]"
            >
              {clips.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.duration}s)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCreateClip}
              title="สร้างคลิปใหม่"
              className="p-1 sm:p-1.5 rounded bg-[#2e3036] hover:bg-[#3a3d45] border border-[#3e4047] cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDuplicateClip}
              title="ทำสำเนาคลิป"
              className="p-1 sm:p-1.5 rounded bg-[#2e3036] hover:bg-[#3a3d45] border border-[#3e4047] cursor-pointer hidden md:flex shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            {clips.length > 1 && (
              <button
                type="button"
                onClick={handleDeleteClip}
                title="ลบคลิป"
                className="p-1 sm:p-1.5 rounded bg-[#2e3036] hover:bg-rose-900/60 border border-[#3e4047] text-rose-300 cursor-pointer hidden md:flex shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Starter Presets (fixed dropdown so header horizontal scroll never clips it) */}
          <div className="shrink-0">
            <button
              ref={presetBtnRef}
              type="button"
              onClick={() => {
                if (showPresetMenu) {
                  setShowPresetMenu(false);
                } else {
                  const rect = presetBtnRef.current?.getBoundingClientRect();
                  if (rect) {
                    setPresetMenuPos({
                      left: Math.min(Math.max(8, rect.left), window.innerWidth - 188),
                      top: rect.bottom + 4,
                    });
                  }
                  setShowPresetMenu(true);
                }
              }}
              className="px-2 py-1 rounded bg-[#2e3036] hover:bg-[#3a3d45] border border-[#3e4047] text-amber-200 cursor-pointer whitespace-nowrap shrink-0 text-[11px] sm:text-xs"
            >
              Presets ▾
            </button>
          </div>
        </div>

        {/* Right: Undo / Redo / Video->Anim / Import / Export File / Export to Studio */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <div className="flex items-center gap-0.5 mr-0.5 shrink-0">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              title="ย้อนกลับ (Ctrl+Z)"
              className="p-1 sm:p-1.5 rounded bg-[#2e3036] hover:bg-[#3a3d45] disabled:opacity-35 border border-[#3e4047] text-slate-200 cursor-pointer disabled:cursor-not-allowed shrink-0"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              title="ทำซ้ำ (Ctrl+Y / Ctrl+Shift+Z)"
              className="p-1 sm:p-1.5 rounded bg-[#2e3036] hover:bg-[#3a3d45] disabled:opacity-35 border border-[#3e4047] text-slate-200 cursor-pointer disabled:cursor-not-allowed shrink-0"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setVideoError(null);
              setVideoModalOpen(true);
            }}
            className="flex items-center gap-1 px-2 py-1 rounded bg-violet-600/30 hover:bg-violet-600/45 border border-violet-500/50 text-violet-100 cursor-pointer font-medium whitespace-nowrap shrink-0"
            title="แปลงวิดีโอเป็นอนิเมชั่น R6"
          >
            <Video className="w-3.5 h-3.5 text-violet-300 shrink-0" />
            <span className="hidden lg:inline">วิดีโอ → อนิเมชั่น</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#2e3036] hover:bg-[#3a3d45] border border-[#3e4047] text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
            title="นำเข้าไฟล์อนิเมชั่น (.koranim.json)"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">นำเข้า</span>
          </button>
          <button
            type="button"
            onClick={handleExportFile}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#2e3036] hover:bg-[#3a3d45] border border-[#3e4047] text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
            title="ดาวน์โหลดไฟล์ .koranim.json"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">ไฟล์ .koranim</span>
          </button>
          <button
            type="button"
            onClick={handleSaveToLibraryAndExportStudio}
            className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1 rounded bg-[#e87d0d] hover:bg-[#f59e0b] text-black font-bold cursor-pointer shadow whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span>ส่งเข้าสตูดิโอ</span>
          </button>
        </div>
      </header>

      {/* Fixed-position Preset Dropdown Menu (never clipped or wrapped inside header) */}
      {showPresetMenu && presetMenuPos && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setShowPresetMenu(false)}
          />
          <div
            style={{ left: `${presetMenuPos.left}px`, top: `${presetMenuPos.top}px` }}
            className="fixed z-50 w-44 rounded-md border border-[#3e4047] bg-[#222327] shadow-2xl py-1"
          >
            {STARTER_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  handleApplyPreset(p.id);
                  setShowPresetMenu(false);
                }}
                className="w-full text-left px-3 py-1.5 text-xs text-slate-200 hover:bg-[#f59e0b]/20 hover:text-amber-200 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        </>
      )}

      {/* MIDDLE: Outliner | 3D Viewport | Properties (overlay drawers on compact widths) */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Tap backdrop when overlay drawer is open on compact viewports */}
        {isCompactWidth && (leftOpen || rightOpen) && (
          <div
            className="absolute inset-0 z-20 bg-black/45"
            onClick={() => {
              setLeftOpen(false);
              setRightOpen(false);
            }}
          />
        )}

        {/* LEFT OUTLINER */}
        {leftOpen && (
          <aside
            className={`${
              isCompactWidth
                ? 'absolute inset-y-0 left-0 z-30 w-[min(256px,78vw)] shadow-2xl'
                : 'w-56 shrink-0'
            } flex flex-col bg-[#222327] border-r border-[#34363c] text-xs overflow-hidden`}
          >
            <div className="px-2.5 py-1.5 bg-[#292b30] border-b border-[#34363c] flex items-center justify-between font-semibold text-[11px] text-slate-300">
              <span>โครงกระดูก (Outliner)</span>
              <button
                type="button"
                onClick={() => setLeftOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
                title="ซ่อนแถบซ้าย"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>

            {humanoidObjects.length > 0 && (
              <div className="px-2 py-1.5 border-b border-[#303238]">
                <select
                  value={selectedRigId}
                  onChange={(e) => setSelectedRigId(e.target.value)}
                  className="w-full bg-[#18191c] border border-[#3a3c44] rounded px-2 py-1 text-[11px] text-slate-200"
                >
                  {humanoidObjects.map((h) => (
                    <option key={h.id} value={h.id}>
                      Rig: {h.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex-1 overflow-y-auto py-1">
              {orderedBones.map(({ bone, depth }) => {
                const isSel = bone.id === activeBone?.id;
                const isHidden = hiddenBones.has(bone.id);
                const isLocked = lockedBones.has(bone.id);
                const kfCount = activeClip.keyframes.filter((k) => k.boneId === bone.id).length;
                return (
                  <div
                    key={bone.id}
                    onClick={() => setSelectedBoneId(bone.id)}
                    style={{ paddingLeft: `${8 + depth * 14}px` }}
                    className={`flex items-center justify-between pr-1.5 py-1 cursor-pointer transition-colors ${
                      isSel
                        ? 'bg-[#e87d0d]/25 text-amber-200 border-l-2 border-[#f59e0b]'
                        : 'text-slate-300 hover:bg-[#2c2e35] border-l-2 border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: isSel ? '#f59e0b' : '#64748b' }}
                      />
                      <span className="truncate text-[11px] font-medium">{bone.name}</span>
                      {kfCount > 0 && (
                        <span className="text-[9px] font-mono text-amber-300/80 shrink-0">
                          {kfCount}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setHiddenBones((prev) => {
                            const next = new Set(prev);
                            if (next.has(bone.id)) next.delete(bone.id);
                            else next.add(bone.id);
                            return next;
                          });
                        }}
                        className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                        title="ซ่อน/แสดง"
                      >
                        {isHidden ? <EyeOff className="w-3 h-3 text-rose-400" /> : <Eye className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLockedBones((prev) => {
                            const next = new Set(prev);
                            if (next.has(bone.id)) next.delete(bone.id);
                            else next.add(bone.id);
                            return next;
                          });
                        }}
                        className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                        title="ล็อก/ปลดล็อกกระดูก"
                      >
                        {isLocked ? <Lock className="w-3 h-3 text-amber-400" /> : <Unlock className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Saved Library Drawer */}
            <div className="border-t border-[#34363c] bg-[#1e1f23] max-h-44 flex flex-col">
              <div className="px-2.5 py-1.5 flex items-center justify-between text-[10px] font-semibold text-slate-400 uppercase tracking-wide border-b border-[#2e3036]">
                <span className="flex items-center gap-1">
                  <FolderOpen className="w-3 h-3" />
                  คลังที่บันทึก ({libraryClips.length})
                </span>
              </div>
              <div className="overflow-y-auto divide-y divide-[#2a2c32]">
                {libraryClips.length === 0 ? (
                  <div className="px-2.5 py-3 text-[10px] text-slate-500 text-center">
                    กด “ส่งเข้าสตูดิโอ” เพื่อเก็บคลิปไว้ในคลัง
                  </div>
                ) : (
                  libraryClips.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        setClips((prev) =>
                          prev.some((c) => c.id === item.id) ? prev : [...prev, item]
                        );
                        setSelectedClipId(item.id);
                        setCurrentTime(0);
                      }}
                      className="px-2.5 py-1.5 flex items-center justify-between gap-1 hover:bg-[#2a2c32] cursor-pointer text-[11px]"
                    >
                      <span className="truncate text-slate-200">{item.name}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLibraryClips(deleteAnimationFromLibrary(item.id));
                        }}
                        className="text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </aside>
        )}

        {/* CENTER 3D VIEWPORT */}
        <main className="flex-1 min-w-0 relative bg-[#27292e]">
          <div ref={mountRef} className="w-full h-full" />

          {(!leftOpen || isCompactWidth) && (
            <button
              type="button"
              onClick={() => {
                if (isCompactWidth) setRightOpen(false);
                setLeftOpen(true);
              }}
              className="absolute top-2 left-2 z-10 flex items-center gap-1 px-2 py-1.5 rounded bg-[#222327]/92 border border-[#3e4047] text-slate-200 hover:text-white cursor-pointer text-[10px] font-medium"
              title="เปิด Outliner"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bones</span>
            </button>
          )}
          {(!rightOpen || isCompactWidth) && (
            <button
              type="button"
              onClick={() => {
                if (isCompactWidth) setLeftOpen(false);
                setRightOpen(true);
              }}
              className="absolute top-2 right-2 z-10 flex items-center gap-1 px-2 py-1.5 rounded bg-[#222327]/92 border border-[#3e4047] text-slate-200 hover:text-white cursor-pointer text-[10px] font-medium"
              title="เปิด Inspector"
            >
              <span className="hidden sm:inline">Pose</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Left Floating Blender Tool Shelf */}
          <div
            className={`absolute left-2 ${
              !leftOpen || isCompactWidth ? 'top-11' : 'top-2.5'
            } bottom-auto max-h-[calc(100%-56px)] overflow-y-auto z-10 flex flex-col gap-0.5 sm:gap-1 bg-[#222327]/92 border border-[#3e4047] rounded-md p-0.5 sm:p-1 shadow-xl`}
          >
            {(
              [
                { id: 'none', icon: MousePointer2, label: 'Select (Q)' },
                { id: 'translate', icon: Move, label: 'Move (G)' },
                { id: 'rotate', icon: RotateCw, label: 'Rotate (R)' },
                { id: 'scale', icon: Scaling, label: 'Scale (S)' },
              ] as const
            ).map((tool) => {
              const Icon = tool.icon;
              const active = gizmoMode === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setGizmoMode(tool.id)}
                  title={tool.label}
                  className={`p-1.5 rounded cursor-pointer transition-colors ${
                    active ? 'bg-[#e87d0d] text-black' : 'text-slate-300 hover:bg-[#34363c]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
            <div className="h-px bg-[#3a3c44] my-0.5" />
            <button
              type="button"
              onClick={() => setTransformSpace((s) => (s === 'local' ? 'world' : 'local'))}
              title={`แกน: ${transformSpace}`}
              className="px-1 py-1 rounded text-[9px] font-bold text-slate-200 hover:bg-[#34363c] cursor-pointer uppercase"
            >
              {transformSpace === 'local' ? 'LOC' : 'WLD'}
            </button>
            <button
              type="button"
              onClick={() => setKinematicsMode((m) => (m === 'fk' ? 'ik' : 'fk'))}
              title="สลับ FK / IK สำหรับแขน-ขา"
              className={`px-1 py-1 rounded text-[9px] font-bold cursor-pointer ${
                kinematicsMode === 'ik'
                  ? 'bg-fuchsia-600 text-white'
                  : 'text-slate-300 hover:bg-[#34363c]'
              }`}
            >
              {kinematicsMode.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={() => setSnapEnabled((s) => !s)}
              title="เปิด/ปิด Snap 15° / 0.1"
              className={`p-1.5 rounded cursor-pointer ${
                snapEnabled ? 'bg-sky-600 text-white' : 'text-slate-400 hover:bg-[#34363c]'
              }`}
            >
              <Magnet className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setOnionSkin((v) => !v)}
              title="Onion Skin (ก่อนหน้า/ถัดไป)"
              className={`p-1.5 rounded cursor-pointer ${
                onionSkin ? 'bg-amber-600 text-white' : 'text-slate-400 hover:bg-[#34363c]'
              }`}
            >
              <Ghost className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowMotionPath((v) => !v)}
              title="เส้นทางการเคลื่อนที่ (Motion Path)"
              className={`p-1.5 rounded cursor-pointer ${
                showMotionPath ? 'bg-amber-500/30 text-amber-200' : 'text-slate-400 hover:bg-[#34363c]'
              }`}
            >
              <Spline className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Top-right Camera Axis Presets (compact & non-overlapping) */}
          <div
            className={`absolute top-2 ${
              !rightOpen || isCompactWidth ? 'right-11 sm:right-[70px]' : 'right-2.5'
            } z-10 flex items-center gap-0.5 bg-[#222327]/92 border border-[#3e4047] rounded-md p-0.5 text-[10px] max-w-[calc(100%-96px)] overflow-x-auto whitespace-nowrap`}
          >
            {(
              [
                { id: 'front', label: 'Front', keyHint: '(1)' },
                { id: 'side', label: 'Side', keyHint: '(3)' },
                { id: 'top', label: 'Top', keyHint: '(7)' },
                { id: 'threeQuarter', label: '3/4', keyHint: '' },
              ] as const
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setCameraView(v.id)}
                className="px-1.5 sm:px-2 py-1 rounded text-slate-300 hover:bg-[#34363c] hover:text-white cursor-pointer shrink-0"
              >
                {v.label}
                {v.keyHint && <span className="hidden lg:inline ml-0.5">{v.keyHint}</span>}
              </button>
            ))}
          </div>

          {/* Active Event Flash */}
          {activeEventFlash && (
            <div className="pointer-events-none absolute top-12 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded bg-[#e87d0d] text-black font-bold text-xs shadow-lg whitespace-nowrap">
              EVENT: {activeEventFlash}
            </div>
          )}

          {/* Subtle bottom HUD (compact, never overlaps panels) */}
          <div className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 z-10 px-2 py-0.5 rounded bg-[#18191c]/82 border border-[#34363c] text-[9px] sm:text-[10px] text-slate-300 font-mono whitespace-nowrap max-w-[calc(100%-24px)] truncate">
            {activeBone?.name} · {formatTime(currentTime)}/{formatTime(clipDuration)}
            <span className="hidden md:inline"> · Space Play · I Key · G/R/S Gizmo · 1/3/7 View</span>
          </div>
        </main>

        {/* RIGHT TRANSFORM & POSE INSPECTOR */}
        {rightOpen && (
          <aside
            className={`${
              isCompactWidth
                ? 'absolute inset-y-0 right-0 z-30 w-[min(268px,84vw)] shadow-2xl'
                : 'w-[268px] shrink-0'
            } flex flex-col bg-[#222327] border-l border-[#34363c] text-xs overflow-y-auto`}
          >
            <div className="px-2.5 py-1.5 bg-[#292b30] border-b border-[#34363c] flex items-center justify-between font-semibold text-[11px] text-slate-300 sticky top-0 z-10">
              <span>Transform &amp; Pose</span>
              <button
                type="button"
                onClick={() => setRightOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
                title="ซ่อนแถบขวา"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-2.5 space-y-3">
              {/* Active Bone Card */}
              <div className="rounded bg-[#1a1b1f] border border-[#34363c] p-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-300 truncate">{activeBone?.name}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setAutoKey((v) => !v)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                        autoKey ? 'bg-rose-600 text-white' : 'bg-[#2e3036] text-slate-400'
                      }`}
                      title="บันทึกคีย์เฟรมอัตโนมัติเมื่อลาก"
                    >
                      ● Auto-Key
                    </button>
                  </div>
                </div>

                {/* Rotation (deg) */}
                <div className="space-y-1">
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Rotation (°)</div>
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => {
                    const deg = Math.round(THREE.MathUtils.radToDeg(currentPose.rotation[idx]));
                    const col = idx === 0 ? 'text-rose-400' : idx === 1 ? 'text-emerald-400' : 'text-sky-400';
                    return (
                      <div key={axis} className="flex items-center gap-1.5">
                        <span className={`w-3 font-mono font-bold text-[10px] ${col}`}>{axis}</span>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={1}
                          value={deg}
                          disabled={isActiveBoneLocked}
                          onChange={(e) => setAxisValue('rot', idx as 0 | 1 | 2, Number(e.target.value))}
                          className="flex-1 accent-[#e87d0d] cursor-pointer"
                        />
                        <input
                          type="number"
                          value={deg}
                          disabled={isActiveBoneLocked}
                          onChange={(e) => setAxisValue('rot', idx as 0 | 1 | 2, Number(e.target.value) || 0)}
                          className="w-12 bg-[#141518] border border-[#34363c] rounded px-1 py-0.5 text-[10px] font-mono text-right text-slate-100"
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Position Offset */}
                <div className="space-y-1 pt-1 border-t border-[#2c2e35]">
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Location</div>
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => {
                    const val = Number(currentPose.positionOffset[idx].toFixed(2));
                    const col = idx === 0 ? 'text-rose-400' : idx === 1 ? 'text-emerald-400' : 'text-sky-400';
                    return (
                      <div key={axis} className="flex items-center gap-1.5">
                        <span className={`w-3 font-mono font-bold text-[10px] ${col}`}>{axis}</span>
                        <input
                          type="range"
                          min={-2}
                          max={2}
                          step={0.02}
                          value={val}
                          disabled={isActiveBoneLocked}
                          onChange={(e) => setAxisValue('pos', idx as 0 | 1 | 2, Number(e.target.value))}
                          className="flex-1 accent-sky-500 cursor-pointer"
                        />
                        <input
                          type="number"
                          step={0.05}
                          value={val}
                          disabled={isActiveBoneLocked}
                          onChange={(e) => setAxisValue('pos', idx as 0 | 1 | 2, Number(e.target.value) || 0)}
                          className="w-12 bg-[#141518] border border-[#34363c] rounded px-1 py-0.5 text-[10px] font-mono text-right text-slate-100"
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Scale */}
                <div className="space-y-1 pt-1 border-t border-[#2c2e35]">
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Scale</div>
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => {
                    const val = Number(currentPose.scale[idx].toFixed(2));
                    return (
                      <div key={axis} className="flex items-center gap-1.5">
                        <span className="w-3 font-mono font-bold text-[10px] text-slate-400">{axis}</span>
                        <input
                          type="range"
                          min={0.2}
                          max={2.5}
                          step={0.05}
                          value={val}
                          disabled={isActiveBoneLocked}
                          onChange={(e) => setAxisValue('scl', idx as 0 | 1 | 2, Number(e.target.value))}
                          className="flex-1 accent-emerald-500 cursor-pointer"
                        />
                        <input
                          type="number"
                          step={0.1}
                          value={val}
                          disabled={isActiveBoneLocked}
                          onChange={(e) => setAxisValue('scl', idx as 0 | 1 | 2, Number(e.target.value) || 1)}
                          className="w-12 bg-[#141518] border border-[#34363c] rounded px-1 py-0.5 text-[10px] font-mono text-right text-slate-100"
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Keyframe Easing */}
                <div className="space-y-1 pt-1 border-t border-[#2c2e35]">
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Interpolation</div>
                  <select
                    value={exactKfAtPlayhead?.easing || 'easeInOut'}
                    onChange={(e) => {
                      const easing = e.target.value as AnimationEasing;
                      const snapped = Number(currentTime.toFixed(2));
                      const nextKfs = [...activeClip.keyframes];
                      const idx = nextKfs.findIndex(
                        (k) => k.boneId === activeBone.id && Math.abs(k.time - snapped) < 0.04
                      );
                      const bez = easing === 'bezier' ? [0.34, 1.35, 0.64, 1] as [number, number, number, number] : undefined;
                      if (idx >= 0) {
                        nextKfs[idx] = { ...nextKfs[idx], easing, ...(bez ? { bezier: bez } : {}) };
                      } else {
                        nextKfs.push({
                          time: snapped,
                          boneId: activeBone.id,
                          rotation: [...currentPose.rotation],
                          positionOffset: [...currentPose.positionOffset],
                          scale: [...currentPose.scale],
                          easing,
                          ...(bez ? { bezier: bez } : {}),
                        });
                      }
                      updateActiveClip({ keyframes: nextKfs });
                    }}
                    className="w-full bg-[#141518] border border-[#34363c] rounded px-2 py-1 text-[11px] text-slate-100"
                  >
                    {EASING_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Keying Actions */}
                <div className="grid grid-cols-2 gap-1 pt-1">
                  <button
                    type="button"
                    onClick={handleInsertKeyBone}
                    className="flex items-center justify-center gap-1 py-1.5 rounded bg-[#e87d0d]/20 hover:bg-[#e87d0d]/35 border border-[#f59e0b]/50 text-amber-200 text-[10px] font-semibold cursor-pointer"
                  >
                    <KeyRound className="w-3 h-3" />
                    Key Bone (I)
                  </button>
                  <button
                    type="button"
                    onClick={handleKeyAllBones}
                    className="flex items-center justify-center gap-1 py-1.5 rounded bg-[#2e3036] hover:bg-[#3a3d45] border border-[#3e4047] text-slate-200 text-[10px] cursor-pointer"
                  >
                    Key All
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyPose}
                    className="flex items-center justify-center gap-1 py-1 rounded bg-[#2e3036] hover:bg-[#3a3d45] text-[10px] text-slate-200 cursor-pointer"
                  >
                    <ClipboardCopy className="w-3 h-3" />
                    Copy Pose
                  </button>
                  <button
                    type="button"
                    disabled={!copiedPose}
                    onClick={() => handlePastePose(false)}
                    className="flex items-center justify-center gap-1 py-1 rounded bg-[#2e3036] hover:bg-[#3a3d45] disabled:opacity-40 text-[10px] text-slate-200 cursor-pointer"
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    Paste Pose
                  </button>
                  <button
                    type="button"
                    onClick={handleMirrorPose}
                    className="flex items-center justify-center gap-1 py-1 rounded bg-[#2e3036] hover:bg-[#3a3d45] text-[10px] text-slate-200 cursor-pointer"
                  >
                    <FlipHorizontal2 className="w-3 h-3" />
                    Mirror L↔R
                  </button>
                  <button
                    type="button"
                    onClick={handleResetAllBones}
                    className="flex items-center justify-center gap-1 py-1 rounded bg-[#2e3036] hover:bg-rose-900/50 text-[10px] text-rose-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Pose
                  </button>
                </div>
              </div>

              {/* Clip Settings */}
              <div className="rounded bg-[#1a1b1f] border border-[#34363c] p-2 space-y-2">
                <div className="text-[10px] text-slate-400 uppercase font-semibold">Clip Settings</div>
                <input
                  type="text"
                  value={activeClip.name}
                  onChange={(e) => updateActiveClip({ name: e.target.value })}
                  className="w-full bg-[#141518] border border-[#34363c] rounded px-2 py-1 text-xs text-slate-100 outline-none focus:border-[#f59e0b]"
                  placeholder="ชื่ออนิเมชั่น"
                />
                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <label className="space-y-0.5">
                    <span className="text-slate-400">ความยาว (วิ)</span>
                    <input
                      type="number"
                      min={0.2}
                      max={60}
                      step={0.1}
                      value={activeClip.duration}
                      onChange={(e) => {
                        const d = Math.max(0.2, Math.min(60, Number(e.target.value) || 1));
                        updateActiveClip({ duration: Number(d.toFixed(2)) });
                        if (currentTime > d) setCurrentTime(d);
                      }}
                      className="w-full bg-[#141518] border border-[#34363c] rounded px-1.5 py-1 text-slate-100 font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">FPS</span>
                    <select
                      value={fps}
                      onChange={(e) => updateActiveClip({ fps: Number(e.target.value) })}
                      className="w-full bg-[#141518] border border-[#34363c] rounded px-1.5 py-1 text-slate-100 font-mono"
                    >
                      <option value={24}>24 FPS</option>
                      <option value={30}>30 FPS</option>
                      <option value={60}>60 FPS</option>
                    </select>
                  </label>
                </div>
                <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
                  <span>Onion Skin Opacity</span>
                  <input
                    type="range"
                    min={0.08}
                    max={0.5}
                    step={0.02}
                    value={onionOpacity}
                    onChange={(e) => setOnionOpacity(Number(e.target.value))}
                    className="w-24 accent-amber-500"
                  />
                </label>
              </div>

              {/* Event Markers */}
              <div className="rounded bg-[#1a1b1f] border border-[#34363c] p-2 space-y-1.5">
                <div className="text-[10px] text-slate-400 uppercase font-semibold flex items-center gap-1">
                  <Flag className="w-3 h-3 text-amber-400" />
                  Event Markers ({activeClip.events?.length || 0})
                </div>
                <div className="flex gap-1">
                  <select
                    value={newEventName}
                    onChange={(e) => setNewEventName(e.target.value)}
                    className="flex-1 bg-[#141518] border border-[#34363c] rounded px-1.5 py-1 text-[10px] text-slate-100"
                  >
                    {EVENT_PRESETS.map((ev) => (
                      <option key={ev} value={ev}>
                        {ev}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const ev: AnimationEventMarker = {
                        id: createId('ev'),
                        time: Number(currentTime.toFixed(2)),
                        name: newEventName,
                      };
                      updateActiveClip({ events: [...(activeClip.events || []), ev] });
                      onToast(`ปักมาร์กเกอร์ "${newEventName}" ที่ ${formatTime(ev.time)}`);
                    }}
                    className="px-2 py-1 rounded bg-amber-600/30 hover:bg-amber-600/50 border border-amber-500/40 text-amber-200 text-[10px] cursor-pointer"
                  >
                    + ปัก
                  </button>
                </div>
                {(activeClip.events || []).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between text-[10px] px-1.5 py-1 rounded bg-[#23252b]"
                  >
                    <button
                      type="button"
                      onClick={() => setCurrentTime(ev.time)}
                      className="text-amber-300 hover:underline font-mono cursor-pointer"
                    >
                      {ev.name} @ {formatTime(ev.time)}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveClip({
                          events: (activeClip.events || []).filter((x) => x.id !== ev.id),
                        })
                      }
                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* RESIZABLE BOTTOM TIMELINE / DOPE SHEET / GRAPH EDITOR */}
      <div
        onPointerDown={handleResizeDock}
        className="h-1.5 shrink-0 bg-[#1a1b1f] hover:bg-[#e87d0d]/70 border-t border-[#34363c] cursor-ns-resize transition-colors"
      />
      <section
        style={{ height: `${effectiveDockHeight}px` }}
        className="shrink-0 flex flex-col bg-[#1e1f24] overflow-hidden"
      >
        {/* Dock Header & Transport (single-row scrollable so tabs & buttons never wrap or clip) */}
        <div className="h-9 shrink-0 px-2 flex items-center justify-between gap-2 bg-[#25272d] border-b border-[#34363c] text-xs overflow-x-auto whitespace-nowrap">
          <div className="flex items-center gap-1 shrink-0">
            {(
              [
                { id: 'dopesheet', short: 'Dope', full: 'Dope Sheet' },
                { id: 'graph', short: 'Graph', full: 'Graph Editor (F-Curves)' },
                { id: 'json', short: 'JSON', full: 'JSON' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setDockTab(t.id)}
                className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer shrink-0 whitespace-nowrap ${
                  dockTab === t.id
                    ? 'bg-[#e87d0d] text-black font-semibold'
                    : 'text-slate-300 hover:bg-[#34363c]'
                }`}
              >
                <span className="sm:hidden">{t.short}</span>
                <span className="hidden sm:inline">{t.full}</span>
              </button>
            ))}
          </div>

          {/* Playback Transport */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setCurrentTime(0)}
              className="p-1 rounded hover:bg-[#34363c] text-slate-300 cursor-pointer"
              title="เฟรมแรก"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleJumpPrevNextKey(-1)}
              className="px-1.5 py-0.5 rounded hover:bg-[#34363c] text-[10px] text-slate-300 cursor-pointer"
              title="คีย์เฟรมก่อนหน้า"
            >
              ◂K
            </button>
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className={`px-2.5 py-1 rounded flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
                playing ? 'bg-amber-500 text-black' : 'bg-[#34363c] hover:bg-[#43464f] text-white'
              }`}
              title="Play / Pause (Space)"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => handleJumpPrevNextKey(1)}
              className="px-1.5 py-0.5 rounded hover:bg-[#34363c] text-[10px] text-slate-300 cursor-pointer"
              title="คีย์เฟรมถัดไป"
            >
              K▸
            </button>
            <button
              type="button"
              onClick={() => setCurrentTime(clipDuration)}
              className="p-1 rounded hover:bg-[#34363c] text-slate-300 cursor-pointer"
              title="เฟรมสุดท้าย"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => updateActiveClip({ loop: !activeClip.loop })}
              className={`p-1 rounded cursor-pointer ${
                activeClip.loop ? 'bg-sky-600/35 text-sky-300' : 'text-slate-500 hover:bg-[#34363c]'
              }`}
              title="Loop Playback"
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>

            <div className="h-4 w-px bg-[#3a3c44] mx-1" />

            <button
              type="button"
              onClick={() => setTimeDisplayMode((m) => (m === 'frames' ? 'seconds' : 'frames'))}
              className="px-2 py-0.5 rounded bg-[#18191c] border border-[#3a3c44] font-mono text-[10px] text-amber-300 cursor-pointer"
              title="สลับแสดง เฟรม / วินาที"
            >
              {timeDisplayMode === 'frames' ? `F ${currentFrame}/${totalFrames}` : `${currentTime.toFixed(2)}s/${clipDuration}s`}
            </button>

            <select
              value={playbackSpeed}
              onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
              className="bg-[#18191c] border border-[#3a3c44] rounded px-1.5 py-0.5 text-[10px] font-mono text-slate-200 hidden sm:block"
            >
              <option value={0.25}>0.25x</option>
              <option value={0.5}>0.5x</option>
              <option value={1}>1.0x</option>
              <option value={1.5}>1.5x</option>
              <option value={2}>2.0x</option>
            </select>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setAutoKey((v) => !v)}
              className={`px-2 py-1 rounded text-[10px] font-semibold cursor-pointer shrink-0 whitespace-nowrap ${
                autoKey ? 'bg-rose-600 text-white' : 'bg-[#2e3036] text-slate-300'
              }`}
              title="บันทึกคีย์เฟรมอัตโนมัติ"
            >
              ● Auto-Key
            </button>
            <button
              type="button"
              onClick={handleDeleteSelectedKey}
              className="px-2 py-1 rounded bg-[#2e3036] hover:bg-rose-900/60 text-rose-300 text-[10px] cursor-pointer shrink-0 whitespace-nowrap"
              title="ลบคีย์เฟรมที่เลือก (Delete)"
            >
              ลบ Key
            </button>
          </div>
        </div>

        {/* Dock Body */}
        {dockTab === 'dopesheet' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Ruler row */}
            <div className="flex shrink-0 bg-[#18191c] border-b border-[#34363c]">
              <div className="w-24 sm:w-40 shrink-0 px-2 sm:px-2.5 py-1 text-[10px] font-semibold text-slate-400 border-r border-[#34363c] truncate">
                Bone
              </div>
              <div
                ref={rulerRef}
                onPointerDown={handleScrubPointer}
                className="flex-1 relative h-9 sm:h-7 cursor-ew-resize overflow-hidden touch-none select-none"
              >
                {[0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((r) => (
                  <div
                    key={r}
                    style={{ left: `${r * 100}%` }}
                    className="absolute top-0 bottom-0 border-l border-[#34363c] pl-1 text-[9px] font-mono text-slate-400 pointer-events-none select-none"
                  >
                    {formatTime(r * clipDuration)}
                  </div>
                ))}
                {(activeClip.events || []).map((ev) => (
                  <div
                    key={ev.id}
                    style={{ left: `${(ev.time / clipDuration) * 100}%` }}
                    title={`Event: ${ev.name} @ ${formatTime(ev.time)}`}
                    className="absolute bottom-0 w-2 h-2 -translate-x-1/2 bg-amber-400 rotate-45 pointer-events-none"
                  />
                ))}
                {/* Playhead marker + touch-friendly thumb knob */}
                <div
                  style={{ left: `${(currentTime / clipDuration) * 100}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-[#f43f5e] pointer-events-none"
                >
                  <div className="absolute -top-0.5 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#f43f5e] border-2 border-white shadow" />
                </div>
              </div>
            </div>

            {/* Tracks scroll area */}
            <div className="flex-1 overflow-y-auto divide-y divide-[#2a2c32] touch-pan-y select-none">
              {/* Summary Row (also scrubbable on touch) */}
              <div className="flex h-8 sm:h-6 bg-[#24262c]">
                <div className="w-24 sm:w-40 shrink-0 px-2 sm:px-2.5 flex items-center text-[10px] font-semibold text-amber-200 border-r border-[#34363c] truncate">
                  Summary
                </div>
                <div
                  onPointerDown={handleScrubPointer}
                  className="flex-1 relative cursor-ew-resize touch-none select-none"
                >
                  <div
                    style={{ left: `${(currentTime / clipDuration) * 100}%` }}
                    className="absolute top-0 bottom-0 w-px bg-[#f43f5e]/70 pointer-events-none"
                  />
                  {summaryTimes.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onPointerDown={(ev) => {
                        ev.stopPropagation();
                        playingRef.current = false;
                        setPlaying(false);
                        timeRef.current = t;
                        setCurrentTime(t);
                      }}
                      style={{ left: `${(t / clipDuration) * 100}%` }}
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center cursor-pointer touch-none"
                      title={`Summary @ ${formatTime(t)}`}
                    >
                      <span className="w-2.5 h-2.5 rotate-45 bg-amber-300 border border-black block" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Per-bone Keyframe Rows */}
              {orderedBones.map(({ bone }) => {
                const isSel = bone.id === activeBone?.id;
                const boneKfs = activeClip.keyframes
                  .map((kf, origIdx) => ({ kf, origIdx }))
                  .filter((e) => e.kf.boneId === bone.id);
                return (
                  <div
                    key={bone.id}
                    onClick={() => setSelectedBoneId(bone.id)}
                    className={`flex h-9 sm:h-6 transition-colors ${
                      isSel ? 'bg-[#e87d0d]/12' : 'hover:bg-[#25272d]'
                    }`}
                  >
                    <div className="w-24 sm:w-40 shrink-0 px-2 sm:px-2.5 flex items-center justify-between text-[11px] border-r border-[#34363c] cursor-pointer">
                      <span className={`truncate ${isSel ? 'text-amber-200 font-medium' : 'text-slate-300'}`}>
                        {bone.name}
                      </span>
                      <span className="text-[9px] font-mono text-slate-500">{boneKfs.length}</span>
                    </div>
                    <div className="flex-1 relative">
                      <div
                        style={{ left: `${(currentTime / clipDuration) * 100}%` }}
                        className="absolute top-0 bottom-0 w-px bg-[#f43f5e]/70 pointer-events-none"
                      />
                      {boneKfs.map(({ kf, origIdx }) => {
                        const isKfSel =
                          selectedKfIndex === origIdx ||
                          (isSel && Math.abs(kf.time - currentTime) < 0.03);
                        return (
                          <div
                            key={`kf_${origIdx}`}
                            onPointerDown={(ev) => {
                              ev.stopPropagation();
                              try {
                                ev.currentTarget.setPointerCapture(ev.pointerId);
                              } catch {}
                              playingRef.current = false;
                              setPlaying(false);
                              timeRef.current = kf.time;
                              setSelectedBoneId(bone.id);
                              setSelectedKfIndex(origIdx);
                              setCurrentTime(kf.time);
                              setDraggingKfIndex(origIdx);
                            }}
                            style={{ left: `${(kf.time / clipDuration) * 100}%` }}
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 sm:w-5 sm:h-5 flex items-center justify-center cursor-ew-resize touch-none select-none z-10"
                            title={`${bone.name} @ ${formatTime(kf.time)} (${kf.easing || 'easeInOut'}) — ลากซ้าย/ขวาเพื่อเลื่อนเวลา`}
                          >
                            <span
                              className={`w-3 h-3 sm:w-2.5 sm:h-2.5 rotate-45 border border-black transition-transform block ${
                                isKfSel ? 'bg-[#f59e0b] scale-115 shadow-[0_0_8px_rgba(245,158,11,0.7)]' : 'bg-sky-300'
                              }`}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {dockTab === 'graph' && activeClip && activeBone && (
          <div className="flex-1 min-h-0 overflow-y-auto p-2 bg-[#16171b]">
            <AnimationGraphEditor
              clip={activeClip}
              boneId={activeBone.id}
              boneName={activeBone.name}
              currentTime={currentTime}
              readOnly={false}
              onSeek={(t) => {
                playingRef.current = false;
                setPlaying(false);
                timeRef.current = t;
                setCurrentTime(t);
              }}
              onUpdateKeyframes={(next) => updateActiveClip({ keyframes: next })}
            />
          </div>
        )}

        {dockTab === 'json' && (
          <div className="flex-1 min-h-0 flex flex-col p-2 bg-[#16171b] gap-1.5 overflow-hidden">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>ข้อมูลไฟล์ .koranim.json สำหรับส่งเข้า KoraBox Studio</span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(jsonPreview);
                    onToast('คัดลอก JSON แล้ว');
                  } catch {
                    onToast('ไม่สามารถคัดลอกได้');
                  }
                }}
                className="px-2 py-0.5 rounded bg-[#2e3036] hover:bg-[#3a3d45] text-slate-200 cursor-pointer"
              >
                คัดลอก JSON
              </button>
            </div>
            <pre className="flex-1 overflow-auto rounded bg-[#101114] border border-[#2f3138] p-2 text-[10px] font-mono text-emerald-300 select-text">
              {jsonPreview}
            </pre>
          </div>
        )}
      </section>

      {/* Video-to-Animation Modal */}
      {videoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3">
          <div className="w-full max-w-lg rounded-xl border border-[#3e4047] bg-[#1e1f24] shadow-2xl overflow-hidden text-xs">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#34363c] bg-[#25272d]">
              <div className="flex items-center gap-2 font-semibold text-white text-sm">
                <Video className="w-4 h-4 text-violet-400" />
                <span>แปลงวิดีโอเป็นอนิเมชั่น (Video → R6 Animation)</span>
              </div>
              <button
                type="button"
                onClick={() => !videoConverting && setVideoModalOpen(false)}
                className="p-1 rounded text-slate-400 hover:bg-[#34363c] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-300">
                  เลือกไฟล์วิดีโออ้างอิง (.mp4, .webm, .mov)
                </label>
                <label className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-dashed border-violet-500/50 bg-[#15161a] hover:bg-violet-500/10 text-violet-200 cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span className="truncate">{videoFile ? videoFile.name : 'อัปโหลดวิดีโอท่าทางตัวละคร'}</span>
                  <input type="file" accept="video/*" onChange={handleVideoFileSelect} className="hidden" />
                </label>
              </div>

              {videoPreviewUrl && (
                <video
                  src={videoPreviewUrl}
                  controls
                  muted
                  playsInline
                  className="w-full max-h-48 rounded-lg bg-black border border-[#34363c]"
                />
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-300">ชื่อคลิปอนิเมชั่น</span>
                  <input
                    type="text"
                    value={videoClipName}
                    onChange={(e) => setVideoClipName(e.target.value.slice(0, 48))}
                    className="w-full bg-[#141518] border border-[#3a3c44] rounded px-2.5 py-1.5 text-slate-100 outline-none focus:border-violet-400"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-300">จำนวนเฟรมที่วิเคราะห์ ({videoFrameCount} เฟรม)</span>
                  <input
                    type="range"
                    min={4}
                    max={14}
                    step={1}
                    value={videoFrameCount}
                    onChange={(e) => setVideoFrameCount(Number(e.target.value))}
                    className="w-full accent-violet-400 mt-1.5"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-slate-300">คำใบ้ท่าทางเพิ่มเติม (ไม่บังคับ)</span>
                <input
                  type="text"
                  value={videoHint}
                  onChange={(e) => setVideoHint(e.target.value.slice(0, 200))}
                  placeholder="เช่น ท่าเต้น, ท่าเดินช้า, ท่าว่ายน้ำฟรีสไตล์, ท่าฟันดาบ"
                  className="w-full bg-[#141518] border border-[#3a3c44] rounded px-2.5 py-1.5 text-slate-100 placeholder:text-slate-500 outline-none focus:border-violet-400"
                />
              </label>

              <label className="flex items-center justify-between text-slate-200 cursor-pointer">
                <span>เล่นวนซ้ำ (Loop Animation)</span>
                <input
                  type="checkbox"
                  checked={videoLoop}
                  onChange={(e) => setVideoLoop(e.target.checked)}
                  className="accent-violet-400 w-4 h-4"
                />
              </label>

              {videoError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-[11px] text-rose-200">
                  {videoError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#34363c]">
                <button
                  type="button"
                  disabled={videoConverting}
                  onClick={() => setVideoModalOpen(false)}
                  className="px-3 py-1.5 rounded bg-[#2e3036] hover:bg-[#3a3d45] text-slate-200 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={!videoFile || videoConverting}
                  onClick={handleConvertVideoToAnim}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-45 text-white font-semibold cursor-pointer"
                >
                  {videoConverting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{videoConverting ? 'กำลังวิเคราะห์และสร้างคีย์เฟรม...' : 'แปลงเป็นอนิเมชั่น'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {animContextMenu && (
        <>
          <div
            className="fixed inset-0 z-[125]"
            onClick={() => setAnimContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setAnimContextMenu(null);
            }}
          />
          <div
            style={{
              left: Math.max(8, Math.min(animContextMenu.x, (typeof window !== 'undefined' ? window.innerWidth : 1280) - 228)),
              top: Math.max(8, Math.min(animContextMenu.y, (typeof window !== 'undefined' ? window.innerHeight : 720) - 260)),
            }}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[130] w-[220px] rounded-xl bg-[#222327] border border-[#3e4047] shadow-2xl text-xs text-slate-200 p-1.5 space-y-0.5 select-none"
          >
            <div className="px-2.5 py-1 text-[10px] font-bold text-[#f59e0b] border-b border-[#34363c] mb-1 truncate">
              {animContextMenu.boneId ? `กระดูก: ${animContextMenu.boneId}` : 'Animations Studio'}
            </div>
            <button type="button" onClick={() => { handleInsertKeyBone(); setAnimContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#32343b] cursor-pointer">
              + เพิ่มคีย์เฟรมกระดูกนี้ (Key)
            </button>
            <button type="button" onClick={() => { handleKeyAllBones(); setAnimContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#32343b] cursor-pointer">
              Key ทุกกระดูก (Key All)
            </button>
            <button type="button" onClick={() => { handleMirrorPose(); setAnimContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#32343b] cursor-pointer">
              สมมาตรท่าซ้าย ↔ ขวา (Mirror)
            </button>
            <button type="button" onClick={() => { handleCopyPose(); setAnimContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#32343b] cursor-pointer">
              คัดลอกท่าปัจจุบัน (Copy Pose)
            </button>
            <button type="button" onClick={() => { handlePastePose(false); setAnimContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#32343b] cursor-pointer">
              วางท่า (Paste Pose)
            </button>
            <button type="button" onClick={() => { handleResetAllBones(); setAnimContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-500/20 text-rose-300 cursor-pointer">
              รีเซ็ตท่ากระดูกทั้งหมด
            </button>
          </div>
        </>
      )}
    </div>
  );
}
