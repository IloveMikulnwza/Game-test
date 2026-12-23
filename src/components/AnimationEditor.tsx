import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Activity,
  Camera,
  ClipboardCopy,
  ClipboardPaste,
  Code2,
  Crosshair,
  Flag,
  FlipHorizontal2,
  Ghost,
  Keyboard,
  Move,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Scaling,
  Sparkles,
  Spline,
  Trash2,
  X,
} from 'lucide-react';
import { createDefaultHumanoid, createId } from '../engine/coreKernel.ts';
import { evaluateAnimationEasing } from '../engine/outfitCatalog.ts';
import { buildHumanoidBoneRig, disposeObjectGroup } from '../engine/proceduralAssets.ts';
import { NumericSlider } from './NumericSlider.tsx';
import type {
  AnimationCameraKeyframe,
  AnimationClip,
  AnimationEasing,
  AnimationEventMarker,
  AnimationKeyframe,
  SceneObject,
  Vec3,
} from '../engine/types.ts';
import { AnimationGraphEditor } from './AnimationGraphEditor.tsx';

interface AnimationEditorProps {
  objects: SceneObject[];
  animations: AnimationClip[];
  readOnly: boolean;
  onChangeAnimations: (next: AnimationClip[]) => void;
  onToast: (msg: string) => void;
}

interface PoseSample {
  rotation: Vec3;
  positionOffset: Vec3;
  scale: Vec3;
}

const LIMB_BONE_IDS = new Set(['bone_larm', 'bone_rarm', 'bone_lleg', 'bone_rleg']);
const EVENT_QUICK_PRESETS = ['Hit', 'Swing', 'Step', 'VFX', 'Sound'];

function interpolateBonePose(clip: AnimationClip, boneId: string, time: number): PoseSample {
  const kfs = clip.keyframes
    .filter((k) => k.boneId === boneId)
    .sort((a, b) => a.time - b.time);
  if (kfs.length === 0) return { rotation: [0, 0, 0], positionOffset: [0, 0, 0], scale: [1, 1, 1] };
  let prev = kfs[0];
  let next = kfs[kfs.length - 1];
  for (let i = 0; i < kfs.length; i += 1) {
    if (kfs[i].time <= time) prev = kfs[i];
    if (kfs[i].time >= time) {
      next = kfs[i];
      break;
    }
  }
  const span = next.time - prev.time;
  const rawAlpha = span > 0.0001 ? Math.max(0, Math.min(1, (time - prev.time) / span)) : 0;
  const alpha = evaluateAnimationEasing(
    rawAlpha,
    next.easing || prev.easing || 'linear',
    next.bezier || prev.bezier
  );
  const prevPos = prev.positionOffset || [0, 0, 0];
  const nextPos = next.positionOffset || [0, 0, 0];
  const prevScale = prev.scale || [1, 1, 1];
  const nextScale = next.scale || [1, 1, 1];
  return {
    rotation: [
      THREE.MathUtils.lerp(prev.rotation[0], next.rotation[0], alpha),
      THREE.MathUtils.lerp(prev.rotation[1], next.rotation[1], alpha),
      THREE.MathUtils.lerp(prev.rotation[2], next.rotation[2], alpha),
    ],
    positionOffset: [
      THREE.MathUtils.lerp(prevPos[0], nextPos[0], alpha),
      THREE.MathUtils.lerp(prevPos[1], nextPos[1], alpha),
      THREE.MathUtils.lerp(prevPos[2], nextPos[2], alpha),
    ],
    scale: [
      THREE.MathUtils.lerp(prevScale[0], nextScale[0], alpha),
      THREE.MathUtils.lerp(prevScale[1], nextScale[1], alpha),
      THREE.MathUtils.lerp(prevScale[2], nextScale[2], alpha),
    ],
  };
}

function interpolateCameraKeyframe(
  kfs: AnimationCameraKeyframe[] | undefined,
  time: number
): AnimationCameraKeyframe | null {
  if (!kfs || kfs.length === 0) return null;
  const sorted = [...kfs].sort((a, b) => a.time - b.time);
  let prev = sorted[0];
  let next = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length; i += 1) {
    if (sorted[i].time <= time) prev = sorted[i];
    if (sorted[i].time >= time) {
      next = sorted[i];
      break;
    }
  }
  const span = next.time - prev.time;
  const rawAlpha = span > 0.0001 ? Math.max(0, Math.min(1, (time - prev.time) / span)) : 0;
  const alpha = evaluateAnimationEasing(rawAlpha, next.easing || prev.easing || 'easeInOut');
  return {
    time,
    position: [
      THREE.MathUtils.lerp(prev.position[0], next.position[0], alpha),
      THREE.MathUtils.lerp(prev.position[1], next.position[1], alpha),
      THREE.MathUtils.lerp(prev.position[2], next.position[2], alpha),
    ],
    target: [
      THREE.MathUtils.lerp(prev.target[0], next.target[0], alpha),
      THREE.MathUtils.lerp(prev.target[1], next.target[1], alpha),
      THREE.MathUtils.lerp(prev.target[2], next.target[2], alpha),
    ],
    fov: THREE.MathUtils.lerp(prev.fov, next.fov, alpha),
  };
}

const ECLIPSE_PRESETS: Array<{
  id: string;
  label: string;
  duration: number;
  loop: boolean;
  build: () => AnimationKeyframe[];
  events?: AnimationEventMarker[];
}> = [
  {
    id: 'idle',
    label: 'Idle (หายใจ)',
    duration: 2.0,
    loop: true,
    build: () => [
      { time: 0, boneId: 'bone_torso', rotation: [0, 0, 0], positionOffset: [0, 0, 0], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_torso', rotation: [0.03, 0, 0], positionOffset: [0, 0.06, 0], easing: 'easeInOut' },
      { time: 2.0, boneId: 'bone_torso', rotation: [0, 0, 0], positionOffset: [0, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_larm', rotation: [0.06, 0, 0.08], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_larm', rotation: [-0.04, 0, 0.14], easing: 'easeInOut' },
      { time: 2.0, boneId: 'bone_larm', rotation: [0.06, 0, 0.08], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rarm', rotation: [-0.04, 0, -0.08], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_rarm', rotation: [0.06, 0, -0.14], easing: 'easeInOut' },
      { time: 2.0, boneId: 'bone_rarm', rotation: [-0.04, 0, -0.08], easing: 'easeInOut' },
    ],
  },
  {
    id: 'walk',
    label: 'Walk (เดิน)',
    duration: 1.0,
    loop: true,
    events: [
      { id: 'ev_step_l', time: 0.0, name: 'Step' },
      { id: 'ev_step_r', time: 0.5, name: 'Step' },
    ],
    build: () => [
      { time: 0, boneId: 'bone_larm', rotation: [0.6, 0, 0.05], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_larm', rotation: [-0.6, 0, 0.05], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_larm', rotation: [0.6, 0, 0.05], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rarm', rotation: [-0.6, 0, -0.05], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_rarm', rotation: [0.6, 0, -0.05], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_rarm', rotation: [-0.6, 0, -0.05], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_lleg', rotation: [-0.65, 0, 0], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_lleg', rotation: [0.65, 0, 0], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_lleg', rotation: [-0.65, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rleg', rotation: [0.65, 0, 0], easing: 'easeInOut' },
      { time: 0.5, boneId: 'bone_rleg', rotation: [-0.65, 0, 0], easing: 'easeInOut' },
      { time: 1.0, boneId: 'bone_rleg', rotation: [0.65, 0, 0], easing: 'easeInOut' },
    ],
  },
  {
    id: 'run',
    label: 'Run (วิ่งเร็ว)',
    duration: 0.6,
    loop: true,
    events: [
      { id: 'ev_run_1', time: 0.0, name: 'Step' },
      { id: 'ev_run_2', time: 0.3, name: 'Step' },
    ],
    build: () => [
      { time: 0, boneId: 'bone_torso', rotation: [-0.18, 0, 0], positionOffset: [0, 0.08, 0], easing: 'easeInOut' },
      { time: 0.3, boneId: 'bone_torso', rotation: [-0.22, 0, 0], positionOffset: [0, 0, 0], easing: 'easeInOut' },
      { time: 0.6, boneId: 'bone_torso', rotation: [-0.18, 0, 0], positionOffset: [0, 0.08, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_larm', rotation: [1.05, 0, 0.12], easing: 'easeInOut' },
      { time: 0.3, boneId: 'bone_larm', rotation: [-1.05, 0, 0.12], easing: 'easeInOut' },
      { time: 0.6, boneId: 'bone_larm', rotation: [1.05, 0, 0.12], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rarm', rotation: [-1.05, 0, -0.12], easing: 'easeInOut' },
      { time: 0.3, boneId: 'bone_rarm', rotation: [1.05, 0, -0.12], easing: 'easeInOut' },
      { time: 0.6, boneId: 'bone_rarm', rotation: [-1.05, 0, -0.12], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_lleg', rotation: [-1.05, 0, 0], easing: 'easeInOut' },
      { time: 0.3, boneId: 'bone_lleg', rotation: [1.05, 0, 0], easing: 'easeInOut' },
      { time: 0.6, boneId: 'bone_lleg', rotation: [-1.05, 0, 0], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_rleg', rotation: [1.05, 0, 0], easing: 'easeInOut' },
      { time: 0.3, boneId: 'bone_rleg', rotation: [-1.05, 0, 0], easing: 'easeInOut' },
      { time: 0.6, boneId: 'bone_rleg', rotation: [1.05, 0, 0], easing: 'easeInOut' },
    ],
  },
  {
    id: 'jump',
    label: 'Jump (กระโดด)',
    duration: 1.0,
    loop: false,
    events: [
      { id: 'ev_jmp_1', time: 0.05, name: 'Sound' },
      { id: 'ev_jmp_2', time: 0.95, name: 'Step' },
    ],
    build: () => [
      { time: 0, boneId: 'bone_torso', rotation: [0, 0, 0], positionOffset: [0, 0, 0], easing: 'easeOut' },
      { time: 0.4, boneId: 'bone_torso', rotation: [-0.1, 0, 0], positionOffset: [0, 0.4, 0], easing: 'easeOut' },
      { time: 1.0, boneId: 'bone_torso', rotation: [0, 0, 0], positionOffset: [0, 0, 0], easing: 'bounce' },
      { time: 0, boneId: 'bone_larm', rotation: [0, 0, 0], easing: 'easeOut' },
      { time: 0.4, boneId: 'bone_larm', rotation: [-2.4, 0, 0.45], easing: 'easeOut' },
      { time: 1.0, boneId: 'bone_larm', rotation: [0, 0, 0], easing: 'easeIn' },
      { time: 0, boneId: 'bone_rarm', rotation: [0, 0, 0], easing: 'easeOut' },
      { time: 0.4, boneId: 'bone_rarm', rotation: [-2.4, 0, -0.45], easing: 'easeOut' },
      { time: 1.0, boneId: 'bone_rarm', rotation: [0, 0, 0], easing: 'easeIn' },
    ],
  },
  {
    id: 'wave',
    label: 'Wave (โบกมือ)',
    duration: 1.4,
    loop: true,
    build: () => [
      { time: 0, boneId: 'bone_rarm', rotation: [-2.5, 0, -0.25], easing: 'easeInOut' },
      { time: 0.35, boneId: 'bone_rarm', rotation: [-2.5, 0, -0.85], easing: 'easeInOut' },
      { time: 0.7, boneId: 'bone_rarm', rotation: [-2.5, 0, -0.25], easing: 'easeInOut' },
      { time: 1.05, boneId: 'bone_rarm', rotation: [-2.5, 0, -0.85], easing: 'easeInOut' },
      { time: 1.4, boneId: 'bone_rarm', rotation: [-2.5, 0, -0.25], easing: 'easeInOut' },
      { time: 0, boneId: 'bone_head', rotation: [0, 0, -0.08], easing: 'easeInOut' },
      { time: 0.7, boneId: 'bone_head', rotation: [0, 0.12, 0.08], easing: 'easeInOut' },
      { time: 1.4, boneId: 'bone_head', rotation: [0, 0, -0.08], easing: 'easeInOut' },
    ],
  },
  {
    id: 'slash',
    label: 'Slash (ฟันดาบ)',
    duration: 0.7,
    loop: false,
    events: [
      { id: 'ev_sl_1', time: 0.15, name: 'Swing' },
      { id: 'ev_sl_2', time: 0.3, name: 'Hit' },
      { id: 'ev_sl_3', time: 0.32, name: 'VFX' },
    ],
    build: () => [
      { time: 0, boneId: 'bone_torso', rotation: [0, -0.4, 0], easing: 'back' },
      { time: 0.3, boneId: 'bone_torso', rotation: [-0.2, 0.65, 0], easing: 'bezier', bezier: [0.22, 1.15, 0.36, 1] },
      { time: 0.7, boneId: 'bone_torso', rotation: [0, 0, 0], easing: 'easeOut' },
      { time: 0, boneId: 'bone_rarm', rotation: [-2.4, -0.3, -0.5], easing: 'back' },
      { time: 0.3, boneId: 'bone_rarm', rotation: [0.45, 0.5, 0.35], easing: 'bezier', bezier: [0.16, 1.1, 0.3, 1] },
      { time: 0.7, boneId: 'bone_rarm', rotation: [0, 0, 0], easing: 'easeOut' },
    ],
  },
];

const EASING_LABELS: { id: AnimationEasing; label: string }[] = [
  { id: 'linear', label: 'Linear (คงที่)' },
  { id: 'constant', label: 'Constant (ค้างเฟรม / Step)' },
  { id: 'easeIn', label: 'Ease In (เร่งตอนท้าย)' },
  { id: 'easeOut', label: 'Ease Out (นุ่มตอนจบ)' },
  { id: 'easeInOut', label: 'Ease In-Out (เนียนสมูท)' },
  { id: 'back', label: 'Back (ดึงกลับนิดๆ)' },
  { id: 'elastic', label: 'Elastic (ดีดสปริง)' },
  { id: 'bounce', label: 'Bounce (เด้งจังหวะ)' },
  { id: 'bezier', label: 'Bezier (เส้นโค้งกำหนดเอง)' },
];

export function AnimationEditor({
  objects,
  animations,
  readOnly,
  onChangeAnimations,
  onToast,
}: AnimationEditorProps) {
  const humanoidObjects = objects.filter((o) => o.humanoid?.enabled);
  const [selectedRigId, setSelectedRigId] = useState<string>(humanoidObjects[0]?.id || '');
  const [selectedClipId, setSelectedClipId] = useState<string>(animations[0]?.id || '');
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [gizmoMode, setGizmoMode] = useState<'rotate' | 'translate' | 'scale' | 'none'>('rotate');
  const [kinematicsMode, setKinematicsMode] = useState<'fk' | 'ik'>('fk');
  const [autoKey, setAutoKey] = useState(true);
  const [onionSkin, setOnionSkin] = useState(true);
  const [onionOpacity, setOnionOpacity] = useState(0.22);
  const [showMotionPath, setShowMotionPath] = useState(true);
  const [timelineTab, setTimelineTab] = useState<'dopesheet' | 'graph'>('dopesheet');
  const [timeDisplayMode, setTimeDisplayMode] = useState<'frames' | 'seconds'>('frames');
  const [showPresetMenu, setShowPresetMenu] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [showEventForm, setShowEventForm] = useState(false);
  const [newEventName, setNewEventName] = useState('Hit');
  const [activeEventFlash, setActiveEventFlash] = useState<string | null>(null);
  const [cameraPreview, setCameraPreview] = useState(false);
  const [cameraFov, setCameraFov] = useState(45);
  const [copiedPose, setCopiedPose] = useState<Record<string, PoseSample> | null>(null);
  const [draggingKf, setDraggingKf] = useState<{ index: number } | null>(null);

  // Auto-init 1 ready clip if none exist
  const autoInitRef = useRef(false);
  useEffect(() => {
    if (animations.length === 0 && !readOnly && !autoInitRef.current) {
      autoInitRef.current = true;
      const starterClip: AnimationClip = {
        id: createId('anim'),
        name: 'RigAnim_1',
        duration: 1.5,
        loop: true,
        fps: 60,
        keyframes: [
          {
            time: 0,
            boneId: 'bone_torso',
            rotation: [0, 0, 0],
            positionOffset: [0, 0, 0],
            scale: [1, 1, 1],
            easing: 'easeInOut',
          },
        ],
      };
      onChangeAnimations([starterClip]);
      setSelectedClipId(starterClip.id);
    }
  }, [animations.length, readOnly, onChangeAnimations]);

  useEffect(() => {
    if (animations.length > 0 && !animations.some((c) => c.id === selectedClipId)) {
      setSelectedClipId(animations[0].id);
    }
  }, [animations, selectedClipId]);

  const selectedObj = humanoidObjects.find((o) => o.id === selectedRigId) || humanoidObjects[0];
  const rigConfig = selectedObj?.humanoid || createDefaultHumanoid('Rig_1');
  const activeClip = animations.find((c) => c.id === selectedClipId) || animations[0] || null;
  const [selectedBoneId, setSelectedBoneId] = useState<string>(rigConfig.bones[0]?.id || 'bone_rarm');

  const activeBone = rigConfig.bones.find((b) => b.id === selectedBoneId) || rigConfig.bones[0];
  const fps = activeClip?.fps || 60;
  const clipDuration = Math.max(0.2, activeClip?.duration || 1.6);
  const totalFrames = Math.max(1, Math.round(clipDuration * fps));
  const currentFrame = Math.round(currentTime * fps);
  const isLimbSelected = activeBone ? LIMB_BONE_IDS.has(activeBone.id) : false;

  const currentPose: PoseSample =
    activeClip && activeBone
      ? interpolateBonePose(activeClip, activeBone.id, currentTime)
      : { rotation: [0, 0, 0], positionOffset: [0, 0, 0], scale: [1, 1, 1] };
  const exactKfAtPlayhead = activeClip?.keyframes.find(
    (k) => k.boneId === activeBone?.id && Math.abs(k.time - currentTime) < 0.04
  );

  // Refs for Three.js animation loop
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
  const lastEventTimeRef = useRef(-1);

  const previewClipRef = useRef(activeClip);
  const animationsRef = useRef(animations);
  const timeRef = useRef(currentTime);
  const playingRef = useRef(playing);
  const speedRef = useRef(playbackSpeed);
  const rigConfigRef = useRef(rigConfig);
  const selectedBoneIdRef = useRef(selectedBoneId);
  const gizmoModeRef = useRef(gizmoMode);
  const kinematicsModeRef = useRef(kinematicsMode);
  const autoKeyRef = useRef(autoKey);
  const onionSkinRef = useRef(onionSkin);
  const onionOpacityRef = useRef(onionOpacity);
  const showMotionPathRef = useRef(showMotionPath);
  const cameraPreviewRef = useRef(cameraPreview);
  const cameraFovRef = useRef(cameraFov);
  const readOnlyRef = useRef(readOnly);
  const fpsRef = useRef(fps);

  previewClipRef.current = activeClip;
  animationsRef.current = animations;
  timeRef.current = currentTime;
  playingRef.current = playing;
  speedRef.current = playbackSpeed;
  rigConfigRef.current = rigConfig;
  selectedBoneIdRef.current = selectedBoneId;
  gizmoModeRef.current = gizmoMode;
  kinematicsModeRef.current = kinematicsMode;
  autoKeyRef.current = autoKey;
  onionSkinRef.current = onionSkin;
  onionOpacityRef.current = onionOpacity;
  showMotionPathRef.current = showMotionPath;
  cameraPreviewRef.current = cameraPreview;
  cameraFovRef.current = cameraFov;
  readOnlyRef.current = readOnly;
  fpsRef.current = fps;

  // Helpers to mutate clip/keyframes
  const updateClip = (patch: Partial<AnimationClip>) => {
    if (!activeClip || readOnly) return;
    onChangeAnimations(animations.map((c) => (c.id === activeClip.id ? { ...c, ...patch } : c)));
  };

  const commitPoseRef = useRef<
    (boneId: string, rot: Vec3, posOffset: Vec3, scaleVal?: Vec3, force?: boolean) => void
  >(() => {});
  commitPoseRef.current = (
    boneId: string,
    rot: Vec3,
    posOffset: Vec3,
    scaleVal?: Vec3,
    force = false
  ) => {
    const clip = previewClipRef.current;
    if (!clip || readOnlyRef.current) return;
    if (!force && !autoKeyRef.current) return;
    const snapped = Number(timeRef.current.toFixed(2));
    const idx = clip.keyframes.findIndex(
      (k) => k.boneId === boneId && Math.abs(k.time - snapped) < 0.045
    );
    const nextKfs = [...clip.keyframes];
    const cleanRot: Vec3 = [
      Number(rot[0].toFixed(3)),
      Number(rot[1].toFixed(3)),
      Number(rot[2].toFixed(3)),
    ];
    const cleanPos: Vec3 = [
      Number(posOffset[0].toFixed(3)),
      Number(posOffset[1].toFixed(3)),
      Number(posOffset[2].toFixed(3)),
    ];
    const cleanScale: Vec3 = scaleVal
      ? [
          Math.max(0.2, Math.min(3, Number(scaleVal[0].toFixed(3)))),
          Math.max(0.2, Math.min(3, Number(scaleVal[1].toFixed(3)))),
          Math.max(0.2, Math.min(3, Number(scaleVal[2].toFixed(3)))),
        ]
      : idx >= 0 && nextKfs[idx].scale
      ? nextKfs[idx].scale!
      : [1, 1, 1];
    if (idx >= 0) {
      nextKfs[idx] = {
        ...nextKfs[idx],
        rotation: cleanRot,
        positionOffset: cleanPos,
        scale: cleanScale,
      };
    } else {
      nextKfs.push({
        time: snapped,
        boneId,
        rotation: cleanRot,
        positionOffset: cleanPos,
        scale: cleanScale,
        easing: 'easeInOut',
      });
    }
    onChangeAnimations(
      animationsRef.current.map((c) => (c.id === clip.id ? { ...c, keyframes: nextKfs } : c))
    );
  };

  // Detect event marker crossings during playback
  const onEventCrossRef = useRef<(name: string) => void>(() => {});
  onEventCrossRef.current = (name: string) => {
    setActiveEventFlash(name);
    window.setTimeout(() => {
      setActiveEventFlash((prev) => (prev === name ? null : prev));
    }, 650);
  };

  // Flash active event when scrubbing too
  const activeEventAtPlayhead = useMemo(() => {
    if (!activeClip?.events?.length) return null;
    return activeClip.events.find((e) => Math.abs(e.time - currentTime) < 0.04) || null;
  }, [activeClip?.events, currentTime]);

  // Dedicated 3D Eclipse Viewport (Dual Onion Skin + Motion Path Arc + IK Target Handle + Camera Preview)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(container.clientWidth || 400, container.clientHeight || 260);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#10141d');
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTex.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      cameraFovRef.current,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      60
    );
    camera.position.set(0.8, 2.2, 5.2);
    cameraRef.current = camera;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(0, 1.4, 0);
    orbit.enableDamping = false;
    orbit.update();
    orbitRef.current = orbit;

    scene.add(new THREE.HemisphereLight('#bfdbfe', '#334155', 0.95));
    const key = new THREE.DirectionalLight('#ffffff', 1.85);
    key.position.set(5, 8, 6);
    scene.add(key);

    const grid = new THREE.GridHelper(12, 12, '#475569', '#1e2533');
    scene.add(grid);

    const rig = buildHumanoidBoneRig(rigConfigRef.current, 'preview');
    scene.add(rig.group);
    boneMapRef.current = rig.bones;

    // Previous Onion Skin ghost (Cyan)
    const prevMats: THREE.MeshBasicMaterial[] = [];
    const prevOnionRig = buildHumanoidBoneRig(rigConfigRef.current, 'onion_prev');
    prevOnionRig.group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mat = new THREE.MeshBasicMaterial({
          color: '#38bdf8',
          transparent: true,
          opacity: onionOpacityRef.current,
          depthWrite: false,
        });
        prevMats.push(mat);
        (child as THREE.Mesh).material = mat;
      }
    });
    prevOnionRig.group.visible = onionSkinRef.current;
    scene.add(prevOnionRig.group);
    prevOnionRootRef.current = prevOnionRig.group;
    prevOnionBoneMapRef.current = prevOnionRig.bones;
    prevOnionMatsRef.current = prevMats;

    // Next Onion Skin ghost (Amber)
    const nextMats: THREE.MeshBasicMaterial[] = [];
    const nextOnionRig = buildHumanoidBoneRig(rigConfigRef.current, 'onion_next');
    nextOnionRig.group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mat = new THREE.MeshBasicMaterial({
          color: '#f59e0b',
          transparent: true,
          opacity: onionOpacityRef.current * 0.85,
          depthWrite: false,
        });
        nextMats.push(mat);
        (child as THREE.Mesh).material = mat;
      }
    });
    nextOnionRig.group.visible = onionSkinRef.current;
    scene.add(nextOnionRig.group);
    nextOnionRootRef.current = nextOnionRig.group;
    nextOnionBoneMapRef.current = nextOnionRig.bones;
    nextOnionMatsRef.current = nextMats;

    // 3D Motion Path Arc for active bone
    const motionLineGeo = new THREE.BufferGeometry();
    const motionLineMat = new THREE.LineBasicMaterial({
      color: '#22d3ee',
      transparent: true,
      opacity: 0.78,
      depthTest: false,
    });
    const motionLine = new THREE.Line(motionLineGeo, motionLineMat);
    motionLine.renderOrder = 950;
    scene.add(motionLine);
    motionLineRef.current = motionLine;

    const motionDotsGeo = new THREE.BufferGeometry();
    const motionDotsMat = new THREE.PointsMaterial({
      color: '#fbbf24',
      size: 0.14,
      depthTest: false,
    });
    const motionDots = new THREE.Points(motionDotsGeo, motionDotsMat);
    motionDots.renderOrder = 955;
    scene.add(motionDots);
    motionDotsRef.current = motionDots;

    // IK Target Handle (glowing magenta diamond)
    const ikTarget = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshBasicMaterial({
        color: '#e879f9',
        wireframe: false,
        transparent: true,
        opacity: 0.9,
        depthTest: false,
      })
    );
    ikTarget.renderOrder = 998;
    ikTarget.visible = false;
    scene.add(ikTarget);
    ikTargetRef.current = ikTarget;

    // TransformControls Gizmo
    const tc = new TransformControls(camera, renderer.domElement);
    tc.setSpace('local');
    tc.setSize(2.2);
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

    const _rigBox = new THREE.Box3();
    const _rigSize = new THREE.Vector3();
    const _boneBox = new THREE.Box3();
    const _boneSize = new THREE.Vector3();
    const _boneWorldPos = new THREE.Vector3();
    const _parentWorldPos = new THREE.Vector3();
    const _dirLocal = new THREE.Vector3();
    const _downVec = new THREE.Vector3(0, -1, 0);
    const _quat = new THREE.Quaternion();
    const _euler = new THREE.Euler();
    const _invParentQuat = new THREE.Quaternion();

    const solveLimbIK = (boneId: string, bObj: THREE.Object3D, targetWorldPos: THREE.Vector3) => {
      if (!bObj.parent) return;
      bObj.getWorldPosition(_boneWorldPos);
      bObj.parent.getWorldQuaternion(_invParentQuat);
      _invParentQuat.invert();
      _dirLocal
        .copy(targetWorldPos)
        .sub(_boneWorldPos)
        .applyQuaternion(_invParentQuat);
      if (_dirLocal.lengthSq() < 0.0001) return;
      _dirLocal.normalize();
      // R6 limbs hang downward along local -Y, so rotate -Y onto target direction
      _quat.setFromUnitVectors(_downVec, _dirLocal);
      _euler.setFromQuaternion(_quat, 'XYZ');
      bObj.rotation.set(_euler.x, _euler.y, _euler.z);

      const basePos = (bObj.userData?.basePos as THREE.Vector3 | undefined) || new THREE.Vector3();
      const offset: Vec3 = [
        bObj.position.x - basePos.x,
        bObj.position.y - basePos.y,
        bObj.position.z - basePos.z,
      ];
      commitPoseRef.current(
        boneId,
        [_euler.x, _euler.y, _euler.z],
        offset,
        [bObj.scale.x, bObj.scale.y, bObj.scale.z]
      );
    };

    const handleDraggingChanged = (event: { value?: unknown }) => {
      const isDragging = Boolean(event.value);
      draggingGizmoRef.current = isDragging;
      orbit.enabled = !isDragging;
      if (isDragging) {
        setPlaying(false);
      }
    };

    const handleObjectChange = () => {
      if (!draggingGizmoRef.current) return;
      const bId = selectedBoneIdRef.current;
      const bObj = boneMapRef.current.get(bId);
      if (!bObj) return;
      if (kinematicsModeRef.current === 'ik' && LIMB_BONE_IDS.has(bId) && tc.object === ikTarget) {
        solveLimbIK(bId, bObj, ikTarget.position);
        return;
      }
      const basePos = (bObj.userData?.basePos as THREE.Vector3 | undefined) || new THREE.Vector3();
      const offset: Vec3 = [
        bObj.position.x - basePos.x,
        bObj.position.y - basePos.y,
        bObj.position.z - basePos.z,
      ];
      commitPoseRef.current(
        bId,
        [bObj.rotation.x, bObj.rotation.y, bObj.rotation.z],
        offset,
        [bObj.scale.x, bObj.scale.y, bObj.scale.z]
      );
    };

    tc.addEventListener('dragging-changed', handleDraggingChanged as never);
    tc.addEventListener('objectChange', handleObjectChange);

    // Click bone in 3D scene to pick & pose immediately
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPt: { x: number; y: number } | null = null;
    const onPointerDown = (ev: PointerEvent) => {
      downPt = { x: ev.clientX, y: ev.clientY };
    };
    const onPointerUp = (ev: PointerEvent) => {
      if (!downPt || draggingGizmoRef.current) return;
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
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let lastPathSig = '';
    const applyRigPoseAtTime = (
      bMap: Map<string, THREE.Object3D>,
      clip: AnimationClip,
      t: number
    ) => {
      for (const [bId, bObj] of bMap.entries()) {
        const sample = interpolateBonePose(clip, bId, t);
        bObj.rotation.set(sample.rotation[0], sample.rotation[1], sample.rotation[2]);
        bObj.scale.set(sample.scale[0], sample.scale[1], sample.scale[2]);
        const basePos = bObj.userData?.basePos as THREE.Vector3 | undefined;
        if (basePos) {
          bObj.position.set(
            basePos.x + sample.positionOffset[0],
            basePos.y + sample.positionOffset[1],
            basePos.z + sample.positionOffset[2]
          );
        }
      }
    };

    const rebuildMotionPath = (clip: AnimationClip, boneId: string) => {
      const targetBone = prevOnionBoneMapRef.current.get(boneId);
      if (!targetBone) return;
      const tipOffset = LIMB_BONE_IDS.has(boneId)
        ? new THREE.Vector3(0, -0.5, 0)
        : boneId === 'bone_head'
        ? new THREE.Vector3(0, 0.3, 0)
        : new THREE.Vector3(0, 0, 0);
      const samples = 28;
      const linePts: number[] = [];
      for (let i = 0; i <= samples; i += 1) {
        const st = (i / samples) * clip.duration;
        applyRigPoseAtTime(prevOnionBoneMapRef.current, clip, st);
        prevOnionRootRef.current?.updateMatrixWorld(true);
        _parentWorldPos.copy(tipOffset);
        targetBone.localToWorld(_parentWorldPos);
        linePts.push(_parentWorldPos.x, _parentWorldPos.y, _parentWorldPos.z);
      }
      motionLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
      motionLineGeo.computeBoundingSphere();

      const kfTimes = Array.from(
        new Set(clip.keyframes.filter((k) => k.boneId === boneId).map((k) => k.time))
      );
      const dotPts: number[] = [];
      for (const kt of kfTimes) {
        applyRigPoseAtTime(prevOnionBoneMapRef.current, clip, kt);
        prevOnionRootRef.current?.updateMatrixWorld(true);
        _parentWorldPos.copy(tipOffset);
        targetBone.localToWorld(_parentWorldPos);
        dotPts.push(_parentWorldPos.x, _parentWorldPos.y, _parentWorldPos.z);
      }
      motionDotsGeo.setAttribute('position', new THREE.Float32BufferAttribute(dotPts, 3));
      motionDotsGeo.computeBoundingSphere();
    };

    let rafId = 0;
    let lastTs = performance.now();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const clip = previewClipRef.current;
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
        // Check timeline event triggers crossed in this tick
        if (clip.events?.length && Math.abs(t - prevT) < clip.duration * 0.6) {
          for (const ev of clip.events) {
            const crossed =
              (prevT < ev.time && t >= ev.time) ||
              (t < prevT && (ev.time >= prevT || ev.time <= t));
            if (crossed && Math.abs(lastEventTimeRef.current - ev.time) > 0.02) {
              lastEventTimeRef.current = ev.time;
              onEventCrossRef.current(ev.name);
            }
          }
        }
        timeRef.current = t;
        setCurrentTime(Number(t.toFixed(2)));
      } else {
        lastEventTimeRef.current = -1;
      }

      if (clip && !draggingGizmoRef.current) {
        applyRigPoseAtTime(boneMapRef.current, clip, t);
      }

      // Camera preview playback or live FOV slider
      if (cameraPreviewRef.current && clip?.cameraKeyframes?.length) {
        const ck = interpolateCameraKeyframe(clip.cameraKeyframes, t);
        if (ck) {
          camera.position.set(ck.position[0], ck.position[1], ck.position[2]);
          orbit.target.set(ck.target[0], ck.target[1], ck.target[2]);
          if (Math.abs(camera.fov - ck.fov) > 0.1) {
            camera.fov = ck.fov;
            camera.updateProjectionMatrix();
          }
          orbit.update();
        }
      } else if (Math.abs(camera.fov - cameraFovRef.current) > 0.1) {
        camera.fov = cameraFovRef.current;
        camera.updateProjectionMatrix();
      }

      // Softly highlight active bone
      for (const [bId, bObj] of boneMapRef.current.entries()) {
        const isSel = bId === selectedBoneIdRef.current;
        bObj.traverse((node) => {
          const mesh = node as THREE.Mesh;
          if (mesh.isMesh && mesh.material instanceof THREE.MeshStandardMaterial) {
            mesh.material.emissive.set(isSel ? (kinematicsModeRef.current === 'ik' && LIMB_BONE_IDS.has(bId) ? '#d946ef' : '#38bdf8') : '#000000');
            mesh.material.emissiveIntensity = isSel ? 0.28 : 0;
          }
        });
      }

      // Update 3D Motion Path arc when clip/keyframes/selected bone changes
      const canShowPath = showMotionPathRef.current && Boolean(clip);
      motionLine.visible = canShowPath;
      motionDots.visible = canShowPath;
      if (canShowPath && clip) {
        const sig = `${clip.id}_${selectedBoneIdRef.current}_${clip.duration}_${clip.keyframes
          .filter((k) => k.boneId === selectedBoneIdRef.current)
          .map((k) => `${k.time}:${k.rotation.join(',')}:${k.positionOffset?.join(',') || ''}:${k.easing || ''}:${k.bezier?.join(',') || ''}`)
          .join('|')}`;
        if (sig !== lastPathSig) {
          lastPathSig = sig;
          rebuildMotionPath(clip, selectedBoneIdRef.current);
        }
      }

      // Update Dual Onion Skin Ghost Rigs (Previous cyan + Next amber)
      const stepSec = Math.max(0.08, Math.min(0.28, (clip?.duration || 1.5) * 0.14));
      const showOnion = onionSkinRef.current && Boolean(clip) && !playingRef.current;
      if (prevOnionRootRef.current) {
        prevOnionRootRef.current.visible = showOnion;
        if (showOnion && clip) {
          prevOnionMatsRef.current.forEach((m) => {
            m.opacity = onionOpacityRef.current;
          });
          applyRigPoseAtTime(prevOnionBoneMapRef.current, clip, Math.max(0, t - stepSec));
        }
      }
      if (nextOnionRootRef.current) {
        nextOnionRootRef.current.visible = showOnion;
        if (showOnion && clip) {
          nextOnionMatsRef.current.forEach((m) => {
            m.opacity = onionOpacityRef.current * 0.85;
          });
          applyRigPoseAtTime(
            nextOnionBoneMapRef.current,
            clip,
            Math.min(clip.duration, t + stepSec)
          );
        }
      }

      // Sync TransformControls (FK on bone OR IK on limb target diamond)
      const bId = selectedBoneIdRef.current;
      const activeObj = boneMapRef.current.get(bId);
      const useIK =
        kinematicsModeRef.current === 'ik' &&
        LIMB_BONE_IDS.has(bId) &&
        Boolean(activeObj) &&
        !readOnlyRef.current &&
        !playingRef.current &&
        Boolean(clip);

      if (useIK && activeObj) {
        ikTarget.visible = true;
        if (!draggingGizmoRef.current) {
          rig.group.updateMatrixWorld(true);
          _parentWorldPos.set(0, -0.58, 0);
          activeObj.localToWorld(_parentWorldPos);
          ikTarget.position.copy(_parentWorldPos);
        }
        tc.setMode('translate');
        tc.setSpace('world');
        if (tc.object !== ikTarget) tc.attach(ikTarget);
        tc.setSize(1.55);
        tcHelper.visible = true;
      } else {
        ikTarget.visible = false;
        if (
          activeObj &&
          gizmoModeRef.current !== 'none' &&
          !readOnlyRef.current &&
          !playingRef.current &&
          clip
        ) {
          tc.setSpace('local');
          tc.setMode(gizmoModeRef.current);
          if (tc.object !== activeObj) tc.attach(activeObj);
          _rigBox.setFromObject(rig.group);
          _rigBox.getSize(_rigSize);
          _boneBox.setFromObject(activeObj);
          _boneBox.getSize(_boneSize);
          activeObj.getWorldPosition(_boneWorldPos);
          const camDist = Math.max(1.6, camera.position.distanceTo(_boneWorldPos));
          const modelExtent = Math.max(_rigSize.length() * 0.42, _boneSize.length() * 0.85, 1.35);
          const modeMultiplier = gizmoModeRef.current === 'rotate' ? 1.45 : 1.3;
          const dynSize = Math.max(1.7, Math.min(4.4, (modelExtent * modeMultiplier) / (camDist * 0.14)));
          tc.setSize(dynSize);
          tcHelper.visible = true;
        } else {
          if (tc.object) tc.detach();
          tcHelper.visible = false;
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
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      tc.removeEventListener('dragging-changed', handleDraggingChanged as never);
      tc.removeEventListener('objectChange', handleObjectChange);
      tc.dispose();
      orbit.dispose();
      motionLineGeo.dispose();
      motionLineMat.dispose();
      motionDotsGeo.dispose();
      motionDotsMat.dispose();
      ikTarget.geometry.dispose();
      (ikTarget.material as THREE.Material).dispose();
      disposeObjectGroup(rig.group);
      disposeObjectGroup(prevOnionRig.group);
      disposeObjectGroup(nextOnionRig.group);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [selectedObj?.id, rigConfig.bones.length]);

  // Dragging keyframe diamonds horizontally inside Dopesheet
  useEffect(() => {
    if (!draggingKf) return;
    const stop = () => setDraggingKf(null);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [draggingKf]);

  // Actions
  const handleCreateClip = () => {
    if (readOnly) return;
    const clip: AnimationClip = {
      id: createId('anim'),
      name: `EclipseClip_${animations.length + 1}`,
      duration: 1.4,
      loop: true,
      fps: 60,
      keyframes: ECLIPSE_PRESETS[4].build(),
    };
    onChangeAnimations([...animations, clip]);
    setSelectedClipId(clip.id);
    setCurrentTime(0);
    onToast(`สร้างอนิเมชั่น "${clip.name}" แล้ว`);
  };

  const applyPresetToClip = (presetId: string) => {
    if (readOnly) return;
    const preset = ECLIPSE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (!activeClip) {
      const clip: AnimationClip = {
        id: createId('anim'),
        name: preset.id[0].toUpperCase() + preset.id.slice(1),
        duration: preset.duration,
        loop: preset.loop,
        fps: 60,
        keyframes: preset.build(),
        events: preset.events ? preset.events.map((e) => ({ ...e, id: createId('ev') })) : undefined,
      };
      onChangeAnimations([...animations, clip]);
      setSelectedClipId(clip.id);
      setCurrentTime(0);
      onToast(`สร้างอนิเมชั่นจากเทมเพลต ${preset.label}`);
      return;
    }
    updateClip({
      duration: preset.duration,
      loop: preset.loop,
      keyframes: preset.build(),
      events: preset.events ? preset.events.map((e) => ({ ...e, id: createId('ev') })) : undefined,
    });
    setCurrentTime(0);
    onToast(`ใส่ท่า Eclipse: ${preset.label}`);
  };

  const setBoneKeyframe = (axis: 0 | 1 | 2, rad: number) => {
    if (!activeClip || !activeBone || readOnly) return;
    const bObj = boneMapRef.current.get(activeBone.id);
    const nextRot: Vec3 = [...currentPose.rotation];
    nextRot[axis] = Number(rad.toFixed(3));
    if (bObj) bObj.rotation.set(nextRot[0], nextRot[1], nextRot[2]);
    if (!autoKey) return;
    commitPoseRef.current(activeBone.id, nextRot, currentPose.positionOffset, currentPose.scale, true);
  };

  const setKeyframeEasing = (easing: AnimationEasing) => {
    if (!activeClip || !activeBone || readOnly) return;
    const snapped = Number(currentTime.toFixed(2));
    const idx = activeClip.keyframes.findIndex(
      (k) => k.boneId === activeBone.id && Math.abs(k.time - snapped) < 0.05
    );
    const nextKfs = [...activeClip.keyframes];
    const bezier = easing === 'bezier' ? nextKfs[idx]?.bezier || [0.34, 1.35, 0.64, 1] : undefined;
    if (idx >= 0) {
      nextKfs[idx] = { ...nextKfs[idx], easing, ...(bezier ? { bezier } : {}) };
    } else {
      nextKfs.push({
        time: snapped,
        boneId: activeBone.id,
        rotation: [...currentPose.rotation],
        positionOffset: [...currentPose.positionOffset],
        scale: [...currentPose.scale],
        easing,
        ...(bezier ? { bezier } : {}),
      });
    }
    updateClip({ keyframes: nextKfs });
  };

  const handleInsertBoneKey = () => {
    if (!activeClip || !activeBone || readOnly) return;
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
    onToast(`เพิ่มคีย์เฟรม ${activeBone.name} ที่ ${formatTimeLabel(currentTime)}`);
  };

  const handleRecordAllBonesAtTime = () => {
    if (!activeClip || readOnly) return;
    const snapped = Number(currentTime.toFixed(2));
    const nextKfs = [...activeClip.keyframes];
    for (const bone of rigConfig.bones) {
      const bObj = boneMapRef.current.get(bone.id);
      const sample = interpolateBonePose(activeClip, bone.id, snapped);
      const rot: Vec3 = bObj ? [Number(bObj.rotation.x.toFixed(3)), Number(bObj.rotation.y.toFixed(3)), Number(bObj.rotation.z.toFixed(3))] : sample.rotation;
      const pos: Vec3 = sample.positionOffset;
      const idx = nextKfs.findIndex((k) => k.boneId === bone.id && Math.abs(k.time - snapped) < 0.05);
      if (idx >= 0) {
        nextKfs[idx] = { ...nextKfs[idx], rotation: rot, positionOffset: pos };
      } else {
        nextKfs.push({
          time: snapped,
          boneId: bone.id,
          rotation: rot,
          positionOffset: pos,
          scale: sample.scale,
          easing: 'easeInOut',
        });
      }
    }
    updateClip({ keyframes: nextKfs });
    onToast(`บันทึกคีย์เฟรมทั้งตัวที่ ${formatTimeLabel(snapped)}`);
  };

  const handleResetBone = (what: 'rot' | 'pos') => {
    if (!activeClip || !activeBone || readOnly) return;
    const bObj = boneMapRef.current.get(activeBone.id);
    const nextRot: Vec3 = what === 'rot' ? [0, 0, 0] : [...currentPose.rotation];
    const nextPos: Vec3 = what === 'pos' ? [0, 0, 0] : [...currentPose.positionOffset];
    if (bObj) {
      bObj.rotation.set(nextRot[0], nextRot[1], nextRot[2]);
      const basePos = bObj.userData?.basePos as THREE.Vector3 | undefined;
      if (basePos) bObj.position.set(basePos.x + nextPos[0], basePos.y + nextPos[1], basePos.z + nextPos[2]);
    }
    commitPoseRef.current(activeBone.id, nextRot, nextPos, currentPose.scale, true);
  };

  const handleCopyPose = () => {
    if (!activeClip) return;
    const snapshot: Record<string, PoseSample> = {};
    for (const bone of rigConfig.bones) {
      snapshot[bone.id] = interpolateBonePose(activeClip, bone.id, currentTime);
    }
    setCopiedPose(snapshot);
    onToast('คัดลอกท่าทาง (Pose) แล้ว');
  };

  const handlePastePose = (mirror = false) => {
    if (!activeClip || !copiedPose || readOnly) return;
    const snapped = Number(currentTime.toFixed(2));
    const nextKfs = [...activeClip.keyframes];
    const swapPair = (id: string) =>
      id === 'bone_larm' ? 'bone_rarm' : id === 'bone_rarm' ? 'bone_larm' : id === 'bone_lleg' ? 'bone_rleg' : id === 'bone_rleg' ? 'bone_lleg' : id;
    for (const bone of rigConfig.bones) {
      const sample = copiedPose[mirror ? swapPair(bone.id) : bone.id];
      if (!sample) continue;
      const rot: Vec3 = mirror ? [sample.rotation[0], -sample.rotation[1], -sample.rotation[2]] : [...sample.rotation];
      const pos: Vec3 = mirror ? [-sample.positionOffset[0], sample.positionOffset[1], sample.positionOffset[2]] : [...sample.positionOffset];
      const idx = nextKfs.findIndex((k) => k.boneId === bone.id && Math.abs(k.time - snapped) < 0.05);
      if (idx >= 0) nextKfs[idx] = { ...nextKfs[idx], rotation: rot, positionOffset: pos };
      else nextKfs.push({ time: snapped, boneId: bone.id, rotation: rot, positionOffset: pos, easing: 'easeInOut' });
    }
    updateClip({ keyframes: nextKfs });
    onToast(mirror ? 'วางท่าแบบกลับด้าน L↔R แล้ว' : 'วางท่าทางที่คีย์เฟรมนี้แล้ว');
  };

  const handleMirrorCurrentFrame = () => {
    if (!activeClip || readOnly) return;
    const snapped = Number(currentTime.toFixed(2));
    const currentSnapshot: Record<string, PoseSample> = {};
    for (const bone of rigConfig.bones) {
      currentSnapshot[bone.id] = interpolateBonePose(activeClip, bone.id, snapped);
    }
    const nextKfs = [...activeClip.keyframes];
    const swapPair = (id: string) =>
      id === 'bone_larm' ? 'bone_rarm' : id === 'bone_rarm' ? 'bone_larm' : id === 'bone_lleg' ? 'bone_rleg' : id === 'bone_rleg' ? 'bone_lleg' : id;
    for (const bone of rigConfig.bones) {
      const sample = currentSnapshot[swapPair(bone.id)];
      if (!sample) continue;
      const rot: Vec3 = [sample.rotation[0], -sample.rotation[1], -sample.rotation[2]];
      const pos: Vec3 = [-sample.positionOffset[0], sample.positionOffset[1], sample.positionOffset[2]];
      const idx = nextKfs.findIndex((k) => k.boneId === bone.id && Math.abs(k.time - snapped) < 0.05);
      if (idx >= 0) nextKfs[idx] = { ...nextKfs[idx], rotation: rot, positionOffset: pos };
      else nextKfs.push({ time: snapped, boneId: bone.id, rotation: rot, positionOffset: pos, easing: 'easeInOut' });
    }
    updateClip({ keyframes: nextKfs });
    onToast('กลับด้านท่าทางซ้าย-ขวาแล้ว');
  };

  const deleteKeyframeAtNow = () => {
    if (!activeClip || !activeBone || readOnly) return;
    const nextKfs = activeClip.keyframes.filter(
      (k) => !(k.boneId === activeBone.id && Math.abs(k.time - currentTime) < 0.06)
    );
    updateClip({ keyframes: nextKfs });
    onToast(`ลบคีย์เฟรม ${activeBone.name} ที่เวลานี้แล้ว`);
  };

  const handleScaleTiming = (factor: number) => {
    if (!activeClip || readOnly) return;
    const nextDur = Math.max(0.2, Math.min(30, Number((activeClip.duration * factor).toFixed(2))));
    const nextKfs = activeClip.keyframes.map((k) => ({
      ...k,
      time: Number(Math.min(nextDur, k.time * factor).toFixed(2)),
    }));
    const nextEvents = activeClip.events?.map((e) => ({
      ...e,
      time: Number(Math.min(nextDur, e.time * factor).toFixed(2)),
    }));
    const nextCams = activeClip.cameraKeyframes?.map((c) => ({
      ...c,
      time: Number(Math.min(nextDur, c.time * factor).toFixed(2)),
    }));
    updateClip({ duration: nextDur, keyframes: nextKfs, events: nextEvents, cameraKeyframes: nextCams });
    setCurrentTime((t) => Math.min(nextDur, Number((t * factor).toFixed(2))));
    onToast(`ปรับสเกลเวลา ×${factor} → ${nextDur}s`);
  };

  const handleAddEventMarker = (nameRaw?: string) => {
    if (!activeClip || readOnly) return;
    const name = (nameRaw ?? newEventName).trim().slice(0, 32) || 'Event';
    const nextEvents: AnimationEventMarker[] = [
      ...(activeClip.events || []),
      { id: createId('ev'), time: Number(currentTime.toFixed(2)), name },
    ].sort((a, b) => a.time - b.time);
    updateClip({ events: nextEvents });
    setShowEventForm(false);
    onToast(`ปักมาร์คเกอร์ "${name}" ที่ ${formatTimeLabel(currentTime)}`);
  };

  const handleAddCameraKeyframe = () => {
    if (!activeClip || readOnly || !cameraRef.current || !orbitRef.current) return;
    const pos = cameraRef.current.position;
    const tgt = orbitRef.current.target;
    const snapped = Number(currentTime.toFixed(2));
    const existing = activeClip.cameraKeyframes || [];
    const idx = existing.findIndex((c) => Math.abs(c.time - snapped) < 0.05);
    const ck: AnimationCameraKeyframe = {
      time: snapped,
      position: [Number(pos.x.toFixed(2)), Number(pos.y.toFixed(2)), Number(pos.z.toFixed(2))],
      target: [Number(tgt.x.toFixed(2)), Number(tgt.y.toFixed(2)), Number(tgt.z.toFixed(2))],
      fov: Math.round(cameraFov),
      easing: 'easeInOut',
    };
    const next = idx >= 0 ? existing.map((item, i) => (i === idx ? ck : item)) : [...existing, ck].sort((a, b) => a.time - b.time);
    updateClip({ cameraKeyframes: next });
    onToast(`บันทึกมุมกล้อง (Cam Key) ที่ ${formatTimeLabel(snapped)}`);
  };

  const handleImportClip = () => {
    if (readOnly) return;
    try {
      const parsed = JSON.parse(importText) as Partial<AnimationClip>;
      if (!parsed || !Array.isArray(parsed.keyframes)) {
        onToast('รูปแบบ JSON ไม่ถูกต้อง (ต้องมี keyframes)');
        return;
      }
      const imported: AnimationClip = {
        id: createId('anim'),
        name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim().slice(0, 40) : `Import_${animations.length + 1}`,
        duration: typeof parsed.duration === 'number' ? Math.max(0.2, Math.min(30, parsed.duration)) : 1.5,
        loop: parsed.loop !== false,
        fps: typeof parsed.fps === 'number' ? Math.max(12, Math.min(120, Math.round(parsed.fps))) : 60,
        keyframes: parsed.keyframes,
        ...(Array.isArray(parsed.events) ? { events: parsed.events } : {}),
        ...(Array.isArray(parsed.cameraKeyframes) ? { cameraKeyframes: parsed.cameraKeyframes } : {}),
      };
      onChangeAnimations([...animations, imported]);
      setSelectedClipId(imported.id);
      setCurrentTime(0);
      setImportText('');
      setShowExportModal(false);
      onToast(`นำเข้าคลิป "${imported.name}" เรียบร้อย`);
    } catch {
      onToast('อ่าน JSON ไม่สำเร็จ กรุณาตรวจสอบรูปแบบ');
    }
  };

  const formatTimeLabel = (sec: number) => {
    if (timeDisplayMode === 'frames') {
      return `F${String(Math.round(sec * fps)).padStart(3, '0')}`;
    }
    return `${sec.toFixed(2)}s`;
  };

  // Blender / Eclipse Keyboard Shortcuts
  const shortcutHandlersRef = useRef({
    setGizmoMode,
    setPlaying,
    setKinematicsMode,
    handleInsertBoneKey,
    handleRecordAllBonesAtTime,
    deleteKeyframeAtNow,
    handleResetBone,
    stepFrames: (delta: number) => {
      const step = delta / fpsRef.current;
      setPlaying(false);
      setCurrentTime((t) => {
        const dur = Math.max(0.2, previewClipRef.current?.duration || 1.5);
        return Math.max(0, Math.min(dur, Number((t + step).toFixed(2))));
      });
    },
  });
  shortcutHandlersRef.current = {
    setGizmoMode,
    setPlaying,
    setKinematicsMode,
    handleInsertBoneKey,
    handleRecordAllBonesAtTime,
    deleteKeyframeAtNow,
    handleResetBone,
    stepFrames: (delta: number) => {
      const step = delta / fpsRef.current;
      setPlaying(false);
      setCurrentTime((t) => {
        const dur = Math.max(0.2, previewClipRef.current?.duration || 1.5);
        return Math.max(0, Math.min(dur, Number((t + step).toFixed(2))));
      });
    },
  };

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) {
        return;
      }
      const key = ev.key.toLowerCase();
      const h = shortcutHandlersRef.current;
      if (ev.code === 'Space') {
        ev.preventDefault();
        h.setPlaying((p) => !p);
      } else if (key === 'g' && !ev.ctrlKey && !ev.metaKey) {
        h.setKinematicsMode('fk');
        h.setGizmoMode('translate');
      } else if (key === 'r' && !ev.ctrlKey && !ev.metaKey) {
        h.setKinematicsMode('fk');
        h.setGizmoMode('rotate');
      } else if (key === 's' && !ev.ctrlKey && !ev.metaKey) {
        h.setKinematicsMode('fk');
        h.setGizmoMode('scale');
      } else if (key === 'i' && !ev.ctrlKey && !ev.metaKey) {
        h.setKinematicsMode((m) => (m === 'fk' ? 'ik' : 'fk'));
      } else if (key === 'v' && !ev.ctrlKey && !ev.metaKey) {
        ev.preventDefault();
        if (ev.shiftKey) h.handleRecordAllBonesAtTime();
        else h.handleInsertBoneKey();
      } else if ((key === 'x' || ev.key === 'Delete') && !ev.ctrlKey && !ev.metaKey) {
        h.deleteKeyframeAtNow();
      } else if (key === 'u' && !ev.ctrlKey && !ev.metaKey) {
        h.handleResetBone('rot');
      } else if (key === 'p' && !ev.ctrlKey && !ev.metaKey) {
        h.handleResetBone('pos');
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        h.stepFrames(ev.shiftKey ? -5 : -1);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        h.stepFrames(ev.shiftKey ? 5 : 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const exportJson = useMemo(() => {
    if (!activeClip) return '';
    return JSON.stringify(activeClip, null, 2);
  }, [activeClip]);

  const handleDopesheetPointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingKf || !activeClip || readOnly) return;
    const rect = ev.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
    const nextTime = Number((ratio * clipDuration).toFixed(2));
    const nextKfs = activeClip.keyframes.map((k, idx) =>
      idx === draggingKf.index ? { ...k, time: nextTime } : k
    );
    updateClip({ keyframes: nextKfs });
    setCurrentTime(nextTime);
  };

  return (
    <div className="relative flex h-full w-full flex-1 min-h-0 flex-col lg:flex-row bg-[#0c0f16] text-slate-100 overflow-y-auto lg:overflow-hidden">
      {/* Left Sidebar: Clips + Rig + Export */}
      <aside className="w-full lg:w-44 shrink-0 border-b lg:border-b-0 lg:border-r border-[#212734] bg-[#12161f] p-2 flex flex-col gap-2 lg:overflow-y-auto">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-200">Clips ({animations.length})</span>
          <button
            type="button"
            disabled={readOnly}
            onClick={handleCreateClip}
            className="flex items-center gap-0.5 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="h-3 w-3" /> ใหม่
          </button>
        </div>

        <select
          value={selectedObj?.id || ''}
          onChange={(e) => setSelectedRigId(e.target.value)}
          className="w-full rounded border border-[#2a3140] bg-[#0b0e14] px-1.5 py-1 text-[10px] text-slate-200"
          title="เลือกหุ่น Rig"
        >
          {humanoidObjects.length === 0 ? (
            <option value="">R6 Standard Rig</option>
          ) : (
            humanoidObjects.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))
          )}
        </select>

        <div className="space-y-1 max-h-28 lg:max-h-48 overflow-y-auto pr-0.5">
          {animations.map((clip) => (
            <button
              key={clip.id}
              type="button"
              onClick={() => {
                setSelectedClipId(clip.id);
                setCurrentTime(0);
              }}
              className={`w-full rounded px-2 py-1 text-left text-[11px] cursor-pointer ${
                activeClip?.id === clip.id
                  ? 'bg-blue-600/25 border border-blue-500/40 text-blue-200'
                  : 'border border-transparent text-slate-300 hover:bg-[#1b202c]'
              }`}
            >
              <div className="font-medium truncate">{clip.name}</div>
              <div className="text-[9px] text-slate-400">
                {clip.duration.toFixed(1)}s · {clip.fps || 60}fps · {clip.keyframes.length} keys
              </div>
            </button>
          ))}
        </div>

        {activeClip && !readOnly && (
          <div className="space-y-1.5 border-t border-[#212734] pt-2 text-[10px] mt-auto">
            <input
              type="text"
              value={activeClip.name}
              onChange={(e) => updateClip({ name: e.target.value })}
              className="w-full rounded border border-[#2a3140] bg-[#0b0e14] px-1.5 py-1 text-[11px] text-white"
            />
            <div className="flex items-center justify-between gap-1">
              <span className="text-slate-400">ยาว (วิ)</span>
              <input
                type="number"
                min={0.2}
                max={30}
                step={0.1}
                value={activeClip.duration}
                onChange={(e) => updateClip({ duration: Math.max(0.2, Number(e.target.value) || 1) })}
                className="w-14 rounded border border-[#2a3140] bg-[#0b0e14] px-1 py-0.5 text-right font-mono text-[10px]"
              />
            </div>
            <div className="flex items-center justify-between gap-1">
              <span className="text-slate-400">FPS</span>
              <div className="flex gap-0.5">
                {[24, 30, 60].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => updateClip({ fps: v })}
                    className={`rounded px-1.5 py-0.5 font-mono text-[9px] cursor-pointer ${
                      fps === v ? 'bg-blue-600 text-white' : 'bg-[#1a1f2b] text-slate-400 hover:text-white'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-1">
              <span className="text-slate-400">ยืด/หดเวลา</span>
              <div className="flex gap-0.5">
                {[0.5, 0.75, 1.5, 2].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => handleScaleTiming(f)}
                    className="rounded bg-[#1a1f2b] hover:bg-[#272f40] px-1 py-0.5 font-mono text-[9px] text-slate-300 cursor-pointer"
                    title={`ปรับความเร็วคลิป ×${f}`}
                  >
                    ×{f}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between text-slate-300 cursor-pointer">
              <span>วนซ้ำ (Loop)</span>
              <input
                type="checkbox"
                checked={activeClip.loop}
                onChange={(e) => updateClip({ loop: e.target.checked })}
                className="accent-blue-500"
              />
            </label>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setShowExportModal(true)}
                className="flex flex-1 items-center justify-center gap-1 rounded border border-[#2f384a] bg-[#191f2b] py-1 text-[10px] text-slate-200 hover:bg-[#242c3c] cursor-pointer"
              >
                <Code2 className="h-3 w-3" /> JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeAnimations(animations.filter((c) => c.id !== activeClip.id));
                  setSelectedClipId(animations.find((c) => c.id !== activeClip.id)?.id || '');
                }}
                className="flex items-center justify-center rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[10px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                title="ลบคลิปนี้"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Center: Compact Eclipse Toolbar + 3D Viewport + Timeline (Dopesheet / Graph Editor) */}
      <div className="flex flex-1 flex-col min-w-0 min-h-0">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-1 border-b border-[#212734] bg-[#12161f] px-2 py-1.5 text-[10px]">
          <div className="flex flex-wrap items-center gap-1">
            {/* Transform Tools (R / G / S) */}
            <button
              type="button"
              onClick={() => {
                setKinematicsMode('fk');
                setGizmoMode('rotate');
              }}
              className={`flex items-center gap-1 rounded px-2 py-1 font-medium cursor-pointer ${
                kinematicsMode === 'fk' && gizmoMode === 'rotate'
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#1a1f2b] text-slate-300 hover:text-white'
              }`}
              title="หมุนกระดูก (คีย์ลัด: R)"
            >
              <RotateCw className="h-3 w-3" /> R
            </button>
            <button
              type="button"
              onClick={() => {
                setKinematicsMode('fk');
                setGizmoMode('translate');
              }}
              className={`flex items-center gap-1 rounded px-2 py-1 font-medium cursor-pointer ${
                kinematicsMode === 'fk' && gizmoMode === 'translate'
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#1a1f2b] text-slate-300 hover:text-white'
              }`}
              title="ย้ายกระดูก (คีย์ลัด: G)"
            >
              <Move className="h-3 w-3" /> G
            </button>
            <button
              type="button"
              onClick={() => {
                setKinematicsMode('fk');
                setGizmoMode('scale');
              }}
              className={`flex items-center gap-1 rounded px-2 py-1 font-medium cursor-pointer ${
                kinematicsMode === 'fk' && gizmoMode === 'scale'
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#1a1f2b] text-slate-300 hover:text-white'
              }`}
              title="ขยาย/ย่อกระดูก (คีย์ลัด: S)"
            >
              <Scaling className="h-3 w-3" /> S
            </button>

            {/* IK / FK Toggle */}
            <button
              type="button"
              onClick={() => setKinematicsMode((m) => (m === 'fk' ? 'ik' : 'fk'))}
              className={`flex items-center gap-1 rounded px-2 py-1 font-semibold cursor-pointer ${
                kinematicsMode === 'ik'
                  ? 'bg-fuchsia-600/35 border border-fuchsia-400/60 text-fuchsia-200'
                  : 'bg-[#1a1f2b] text-slate-300 hover:text-white'
              }`}
              title="สลับโหมด FK / IK สำหรับแขน-ขา (คีย์ลัด: I)"
            >
              <Crosshair className="h-3 w-3" /> {kinematicsMode.toUpperCase()}
            </button>

            {/* Dual Onion Skin */}
            <button
              type="button"
              onClick={() => setOnionSkin((o) => !o)}
              className={`flex items-center gap-1 rounded px-1.5 py-1 cursor-pointer ${
                onionSkin ? 'bg-cyan-600/25 border border-cyan-500/40 text-cyan-200' : 'bg-[#1a1f2b] text-slate-400'
              }`}
              title="เปิด/ปิด Dual Onion Skin (ฟ้า=ก่อนหน้า, ส้ม=ถัดไป)"
            >
              <Ghost className="h-3 w-3" /> Onion
            </button>

            {/* Motion Path Arc */}
            <button
              type="button"
              onClick={() => setShowMotionPath((p) => !p)}
              className={`flex items-center gap-1 rounded px-1.5 py-1 cursor-pointer ${
                showMotionPath ? 'bg-amber-500/20 border border-amber-400/40 text-amber-200' : 'bg-[#1a1f2b] text-slate-400'
              }`}
              title="แสดงเส้นทางโค้ง 3D (Motion Path Arc)"
            >
              <Spline className="h-3 w-3" /> Arc
            </button>

            {/* Camera Preview */}
            <button
              type="button"
              onClick={() => setCameraPreview((p) => !p)}
              className={`flex items-center gap-1 rounded px-1.5 py-1 cursor-pointer ${
                cameraPreview ? 'bg-rose-500/25 border border-rose-400/50 text-rose-200' : 'bg-[#1a1f2b] text-slate-400'
              }`}
              title="พรีวิวมุมกล้อง Cutscene"
            >
              <Camera className="h-3 w-3" /> Cam
            </button>

            {!readOnly && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowPresetMenu((p) => !p)}
                  className="flex items-center gap-1 rounded bg-[#1a1f2b] hover:bg-[#252c3b] px-1.5 py-1 text-amber-300 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" /> ท่า ▾
                </button>
                {showPresetMenu && (
                  <div className="absolute left-0 top-full mt-1 z-30 w-40 rounded-lg border border-[#2c3342] bg-[#14171f] p-1 shadow-xl space-y-0.5">
                    {ECLIPSE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          applyPresetToClip(preset.id);
                          setShowPresetMenu(false);
                        }}
                        className="w-full rounded px-2 py-1 text-left text-[10px] text-slate-200 hover:bg-blue-600/25 cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {!readOnly && activeClip && (
              <>
                <button
                  type="button"
                  onClick={() => setAutoKey((a) => !a)}
                  className={`flex items-center gap-1 rounded px-1.5 py-1 font-medium cursor-pointer ${
                    autoKey
                      ? 'bg-rose-600/30 border border-rose-500/50 text-rose-200'
                      : 'bg-[#1a1f2b] text-slate-400'
                  }`}
                  title="Auto-Key: บันทึกคีย์เฟรมอัตโนมัติเมื่อขยับกระดูก"
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${autoKey ? 'bg-rose-400' : 'bg-slate-500'}`} />
                  Auto
                </button>
                <button
                  type="button"
                  onClick={handleInsertBoneKey}
                  className="flex items-center gap-0.5 rounded bg-sky-600 hover:bg-sky-500 px-1.5 py-1 font-medium text-white cursor-pointer"
                  title="เพิ่มคีย์เฟรมเฉพาะกระดูกนี้ (V)"
                >
                  <Plus className="h-3 w-3" /> Key (V)
                </button>
                <button
                  type="button"
                  onClick={handleRecordAllBonesAtTime}
                  className="flex items-center gap-0.5 rounded bg-emerald-600 hover:bg-emerald-500 px-1.5 py-1 font-medium text-white cursor-pointer"
                  title="เพิ่มคีย์เฟรมทุกกระดูก (Shift+V)"
                >
                  Pose
                </button>
                <button
                  type="button"
                  onClick={handleCopyPose}
                  className="rounded bg-[#1a1f2b] hover:bg-[#252c3b] p-1 text-slate-200 cursor-pointer"
                  title="คัดลอกท่าทาง"
                >
                  <ClipboardCopy className="h-3 w-3" />
                </button>
                {copiedPose && (
                  <button
                    type="button"
                    onClick={() => handlePastePose(false)}
                    className="rounded bg-[#1a1f2b] hover:bg-[#252c3b] p-1 text-blue-300 cursor-pointer"
                    title="วางท่าทาง"
                  >
                    <ClipboardPaste className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleMirrorCurrentFrame}
                  className="rounded bg-[#1a1f2b] hover:bg-[#252c3b] p-1 text-slate-200 cursor-pointer"
                  title="กลับซ้าย-ขวา (Mirror L↔R)"
                >
                  <FlipHorizontal2 className="h-3 w-3" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowShortcuts((s) => !s)}
              className={`rounded p-1 cursor-pointer ${
                showShortcuts ? 'bg-blue-600/30 text-blue-200' : 'bg-[#1a1f2b] text-slate-400 hover:text-white'
              }`}
              title="ดูคีย์ลัด Blender / Eclipse"
            >
              <Keyboard className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* 3D Rig Stage */}
        <div ref={mountRef} className="relative h-[220px] sm:h-[260px] lg:h-auto lg:flex-1 lg:min-h-[180px] shrink-0 touch-none">
          <div className="pointer-events-none absolute left-2 top-2 flex flex-wrap items-center gap-1.5">
            <div className="rounded bg-[#0f131b]/85 border border-[#283042] px-2 py-0.5 text-[10px] text-slate-300">
              {kinematicsMode === 'ik' && isLimbSelected ? (
                <span className="text-fuchsia-300 font-semibold">IK: ลากเพชรสีม่วง</span>
              ) : (
                <span className="text-cyan-300 font-semibold">{activeBone?.name}</span>
              )}
              <span className="text-slate-500 mx-1">·</span>
              <span className="font-mono">{formatTimeLabel(currentTime)}</span>
            </div>
            {(activeEventFlash || activeEventAtPlayhead) && (
              <div className="rounded bg-amber-500/90 px-2 py-0.5 text-[10px] font-semibold text-slate-950 shadow">
                ⚡ Event: {activeEventFlash || activeEventAtPlayhead?.name}
              </div>
            )}
          </div>

          {onionSkin && (
            <div className="pointer-events-none absolute right-2 top-2 flex items-center gap-2 rounded bg-[#0f131b]/80 border border-[#283042] px-2 py-0.5 text-[9px] text-slate-300">
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400" /> ก่อนหน้า
              </span>
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" /> ถัดไป
              </span>
            </div>
          )}

          {showShortcuts && (
            <div className="absolute right-2 bottom-2 z-20 w-56 rounded-lg border border-[#2f394c] bg-[#0f131b]/95 p-2.5 text-[10px] text-slate-200 shadow-2xl space-y-1">
              <div className="flex items-center justify-between border-b border-[#242c3c] pb-1 mb-1">
                <span className="font-semibold text-cyan-300">คีย์ลัด Eclipse / Blender</span>
                <button type="button" onClick={() => setShowShortcuts(false)} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="h-3 w-3" />
                </button>
              </div>
              {[
                ['G / R / S', 'ย้าย / หมุน / ขยายกระดูก'],
                ['I', 'สลับ FK ↔ IK (แขน/ขา)'],
                ['V / Shift+V', 'เพิ่มคีย์เฟรมกระดูก / ทั้งตัว'],
                ['X / Del', 'ลบคีย์เฟรมที่เวลานี้'],
                ['U / P', 'รีเซ็ตมุม / ตำแหน่งเป็น 0'],
                ['Space', 'เล่น / หยุดอนิเมชั่น'],
                ['← / →', 'ขยับทีละ 1 เฟรม (Shift = 5)'],
              ].map(([k, desc]) => (
                <div key={k} className="flex items-center justify-between gap-2">
                  <kbd className="rounded bg-[#1e2636] border border-[#323d54] px-1 py-0.5 font-mono text-[9px] text-amber-200">
                    {k}
                  </kbd>
                  <span className="text-slate-400">{desc}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bottom Timeline Panel: Dopesheet | Graph Editor + Events */}
        <div className="border-t border-[#212734] bg-[#11151e] p-2 space-y-1.5 shrink-0">
          {/* Playback & View Switch Bar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (activeClip && currentTime >= activeClip.duration - 0.02) setCurrentTime(0);
                setPlaying((p) => !p);
              }}
              className="flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-500 cursor-pointer"
            >
              {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {playing ? 'หยุด' : 'เล่น'}
            </button>

            <div className="flex items-center rounded bg-[#0b0e14] border border-[#242b3a] p-0.5 text-[9px]">
              {[0.25, 0.5, 1, 1.5, 2].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setPlaybackSpeed(spd)}
                  className={`px-1 py-0.5 rounded font-mono cursor-pointer ${
                    playbackSpeed === spd ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>

            <div className="flex items-center rounded bg-[#0b0e14] border border-[#242b3a] p-0.5 text-[9px]">
              <button
                type="button"
                onClick={() => setTimelineTab('dopesheet')}
                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                  timelineTab === 'dopesheet' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Dopesheet
              </button>
              <button
                type="button"
                onClick={() => setTimelineTab('graph')}
                className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded cursor-pointer ${
                  timelineTab === 'graph' ? 'bg-amber-600/80 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Activity className="h-2.5 w-2.5" /> Graph
              </button>
            </div>

            <input
              type="range"
              min={0}
              max={clipDuration}
              step={Number((1 / fps).toFixed(3))}
              value={Math.min(currentTime, clipDuration)}
              onChange={(e) => {
                setPlaying(false);
                setCurrentTime(Number(e.target.value));
              }}
              className="flex-1 min-w-[80px] accent-rose-500"
            />

            <button
              type="button"
              onClick={() => setTimeDisplayMode((m) => (m === 'frames' ? 'seconds' : 'frames'))}
              className="rounded bg-[#0b0e14] border border-[#242b3a] px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:text-white cursor-pointer"
              title="สลับแสดงผล เฟรม / วินาที"
            >
              {timeDisplayMode === 'frames'
                ? `F${String(currentFrame).padStart(3, '0')}/${totalFrames}`
                : `${currentTime.toFixed(2)}s/${clipDuration.toFixed(1)}s`}
            </button>
          </div>

          {/* Dopesheet OR Interactive Graph Editor */}
          {activeClip && timelineTab === 'graph' ? (
            <AnimationGraphEditor
              clip={activeClip}
              boneId={activeBone?.id || 'bone_torso'}
              boneName={activeBone?.name || 'Bone'}
              currentTime={currentTime}
              readOnly={readOnly}
              onSeek={(t) => {
                setPlaying(false);
                setCurrentTime(t);
              }}
              onUpdateKeyframes={(nextKfs) => updateClip({ keyframes: nextKfs })}
            />
          ) : (
            activeClip && (
              <div className="rounded border border-[#212734] bg-[#0b0e14] overflow-hidden max-h-36 overflow-y-auto">
                {/* Events / Markers Row */}
                <div className="flex items-center border-b border-[#252d3e] bg-[#141925]">
                  <div className="w-24 shrink-0 px-2 py-1 flex items-center justify-between border-r border-[#212734]">
                    <span className="flex items-center gap-1 text-[9px] font-semibold text-amber-300">
                      <Flag className="h-2.5 w-2.5" /> Events
                    </span>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => setShowEventForm((v) => !v)}
                        className="rounded bg-amber-500/20 hover:bg-amber-500/35 px-1 text-[9px] text-amber-200 cursor-pointer"
                        title="เพิ่ม Event Marker ที่เวลานี้"
                      >
                        +
                      </button>
                    )}
                  </div>
                  <div
                    className="relative flex-1 h-5 cursor-crosshair select-none"
                    onClick={(ev) => {
                      const rect = ev.currentTarget.getBoundingClientRect();
                      const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
                      setPlaying(false);
                      setCurrentTime(Number((ratio * clipDuration).toFixed(2)));
                    }}
                  >
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-rose-500/80 z-10"
                      style={{ left: `${Math.min(100, (currentTime / clipDuration) * 100)}%` }}
                    />
                    {(activeClip.events || []).map((ev) => {
                      const pct = Math.max(0, Math.min(100, (ev.time / clipDuration) * 100));
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPlaying(false);
                            setCurrentTime(ev.time);
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            if (readOnly) return;
                            updateClip({ events: (activeClip.events || []).filter((x) => x.id !== ev.id) });
                            onToast(`ลบ Event "${ev.name}"`);
                          }}
                          style={{ left: `${pct}%` }}
                          title={`Event: ${ev.name} @ ${ev.time.toFixed(2)}s (คลิกขวาเพื่อลบ)`}
                          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-0.5 rounded bg-amber-500/90 px-1 py-0 text-[8px] font-bold text-slate-950 z-20 cursor-pointer hover:bg-amber-300"
                        >
                          {ev.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Inline quick Event creator */}
                {showEventForm && !readOnly && (
                  <div className="flex flex-wrap items-center gap-1 px-2 py-1 bg-[#181f2e] border-b border-[#252d3e] text-[9px]">
                    <input
                      type="text"
                      value={newEventName}
                      onChange={(e) => setNewEventName(e.target.value)}
                      placeholder="ชื่อ Event..."
                      className="w-24 rounded border border-[#2f3a4f] bg-[#0b0e14] px-1.5 py-0.5 text-white"
                    />
                    {EVENT_QUICK_PRESETS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => handleAddEventMarker(p)}
                        className="rounded bg-[#222a3b] hover:bg-amber-500/30 px-1.5 py-0.5 text-amber-200 cursor-pointer"
                      >
                        {p}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleAddEventMarker()}
                      className="rounded bg-amber-500 px-2 py-0.5 font-semibold text-slate-950 cursor-pointer"
                    >
                      ปัก
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEventForm(false)}
                      className="text-slate-400 hover:text-white cursor-pointer ml-auto"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {/* Bone Keyframe Tracks (drag diamonds to re-time!) */}
                {rigConfig.bones.map((bone) => {
                  const boneEntries = activeClip.keyframes
                    .map((kf, origIndex) => ({ kf, origIndex }))
                    .filter((e) => e.kf.boneId === bone.id)
                    .sort((a, b) => a.kf.time - b.kf.time);
                  const isSelectedRow = bone.id === activeBone?.id;
                  return (
                    <div
                      key={bone.id}
                      className={`flex items-center border-b border-[#191f2a] last:border-b-0 ${
                        isSelectedRow ? 'bg-blue-600/10' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedBoneId(bone.id)}
                        className={`w-24 shrink-0 px-2 py-1 text-left text-[10px] font-medium truncate border-r border-[#191f2a] cursor-pointer ${
                          isSelectedRow ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {bone.name}
                      </button>
                      <div
                        className="relative flex-1 h-5 cursor-crosshair select-none touch-none"
                        onPointerMove={handleDopesheetPointerMove}
                        onClick={(ev) => {
                          const rect = ev.currentTarget.getBoundingClientRect();
                          const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
                          setPlaying(false);
                          setSelectedBoneId(bone.id);
                          setCurrentTime(Number((ratio * clipDuration).toFixed(2)));
                        }}
                      >
                        <div
                          className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-rose-500/80 z-10"
                          style={{ left: `${Math.min(100, (currentTime / clipDuration) * 100)}%` }}
                        />
                        {boneEntries.map(({ kf, origIndex }) => {
                          const pct = Math.max(0, Math.min(100, (kf.time / clipDuration) * 100));
                          const isAtPlayhead = isSelectedRow && Math.abs(kf.time - currentTime) < 0.05;
                          const colorClass =
                            kf.easing === 'bezier'
                              ? 'bg-fuchsia-400'
                              : kf.easing === 'constant'
                              ? 'bg-rose-400'
                              : isAtPlayhead
                              ? 'bg-amber-400'
                              : 'bg-sky-400';
                          return (
                            <button
                              key={`${origIndex}_${kf.boneId}`}
                              type="button"
                              onPointerDown={(ev) => {
                                ev.stopPropagation();
                                setPlaying(false);
                                setSelectedBoneId(bone.id);
                                setCurrentTime(kf.time);
                                if (!readOnly) setDraggingKf({ index: origIndex });
                              }}
                              style={{ left: `${pct}%` }}
                              title={`${bone.name} @ ${kf.time.toFixed(2)}s (${kf.easing || 'linear'}) — ลากเพื่อย้ายเวลา`}
                              className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border cursor-ew-resize transition-transform hover:scale-125 ${colorClass} ${
                                isAtPlayhead ? 'border-white scale-110 z-20' : 'border-slate-950 z-10'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>
      </div>

      {/* Right Sidebar: Compact Bone / Easing / Onion / Camera Inspector */}
      <aside className="w-full lg:w-52 shrink-0 border-t lg:border-t-0 lg:border-l border-[#212734] bg-[#12161f] p-2 space-y-2 text-[11px] overflow-y-auto">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-200 text-[11px]">Bone & Curve</span>
          {!readOnly && activeClip && activeBone && (
            <button
              type="button"
              onClick={() => handleResetBone('rot')}
              className="flex items-center gap-0.5 text-[9px] text-slate-400 hover:text-white cursor-pointer"
              title="รีเซ็ตมุมเป็น 0° (U)"
            >
              <RotateCcw className="h-2.5 w-2.5" /> 0° (U)
            </button>
          )}
        </div>

        <select
          value={activeBone?.id || ''}
          onChange={(e) => setSelectedBoneId(e.target.value)}
          className="w-full rounded border border-[#2a3140] bg-[#0b0e14] px-1.5 py-1 text-[11px] text-white"
        >
          {rigConfig.bones.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} {LIMB_BONE_IDS.has(b.id) ? '(IK)' : ''}
            </option>
          ))}
        </select>

        {(['X (ก้ม/เงย)', 'Y (หัน)', 'Z (เอียง)'] as const).map((label, axisIdx) => (
          <div key={label} className="block space-y-0.5">
            <NumericSlider
              label={label}
              value={Number(((currentPose.rotation[axisIdx as 0 | 1 | 2] * 180) / Math.PI).toFixed(1))}
              min={-180}
              max={180}
              step={1}
              decimals={1}
              unit="°"
              disabled={readOnly || !activeClip}
              labelClassName="text-[10px] text-slate-300"
              accentClass="accent-blue-500"
              onChange={(deg) => setBoneKeyframe(axisIdx as 0 | 1 | 2, (deg * Math.PI) / 180)}
            />
          </div>
        ))}

        {/* Easing Selector */}
        <label className="block space-y-1 border-t border-[#212734] pt-2">
          <div className="flex items-center justify-between text-[10px] text-slate-300">
            <span>Easing Curve</span>
            <button
              type="button"
              onClick={() => setTimelineTab('graph')}
              className="text-[9px] text-amber-300 hover:underline cursor-pointer"
            >
              เปิด Graph →
            </button>
          </div>
          <select
            disabled={readOnly || !activeClip}
            value={exactKfAtPlayhead?.easing || 'easeInOut'}
            onChange={(e) => setKeyframeEasing(e.target.value as AnimationEasing)}
            className="w-full rounded border border-[#2a3140] bg-[#0b0e14] px-1.5 py-1 text-[10px] text-slate-100 disabled:opacity-40"
          >
            {EASING_LABELS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>

        {/* Onion Skin Opacity */}
        {onionSkin && (
          <div className="border-t border-[#212734] pt-2">
            <NumericSlider
              label="ความชัด Onion Skin"
              value={Math.round(onionOpacity * 100)}
              min={6}
              max={55}
              step={2}
              decimals={0}
              unit="%"
              labelClassName="text-[10px] text-slate-300"
              accentClass="accent-cyan-400"
              onChange={(pct) => setOnionOpacity(pct / 100)}
            />
          </div>
        )}

        {/* Camera & FOV */}
        <div className="space-y-1 border-t border-[#212734] pt-2">
          <NumericSlider
            label="Camera FOV"
            value={cameraFov}
            min={25}
            max={95}
            step={1}
            decimals={0}
            unit="°"
            labelClassName="text-[10px] text-slate-300"
            accentClass="accent-rose-400"
            onChange={(v) => setCameraFov(Math.round(v))}
          />
          {!readOnly && activeClip && (
            <button
              type="button"
              onClick={handleAddCameraKeyframe}
              className="w-full rounded border border-rose-500/35 bg-rose-500/15 hover:bg-rose-500/25 py-1 text-[10px] text-rose-200 cursor-pointer"
            >
              + บันทึกมุมกล้อง ({activeClip.cameraKeyframes?.length || 0})
            </button>
          )}
        </div>

        {activeClip && !readOnly && (
          <button
            type="button"
            onClick={deleteKeyframeAtNow}
            className="w-full rounded border border-[#343c4e] bg-[#1a1f2c] py-1 text-[10px] text-slate-300 hover:bg-[#252c3d] cursor-pointer"
          >
            ลบคีย์เฟรมนี้ (X)
          </button>
        )}

        <div className="rounded bg-[#0b0e14] p-2 text-[9px] leading-relaxed text-slate-400">
          เรียกเล่นในสคริปต์:
          <code className="mt-0.5 block text-blue-300 break-all">
            Humanoid.playAnimation(&apos;{selectedObj?.name || 'NPC'}&apos;, &apos;{activeClip?.name || 'Anim'}&apos;)
          </code>
        </div>
      </aside>

      {/* Export / Import JSON Modal */}
      {showExportModal && activeClip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          onClick={() => setShowExportModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-[#2d3648] bg-[#12161f] p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-white">Export / Import Animation JSON</span>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span>Export: {activeClip.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(exportJson);
                    onToast('คัดลอก JSON คลิปอนิเมชั่นแล้ว');
                  }}
                  className="rounded bg-blue-600 hover:bg-blue-500 px-2 py-0.5 text-[10px] text-white cursor-pointer"
                >
                  คัดลอก JSON
                </button>
              </div>
              <textarea
                readOnly
                value={exportJson}
                className="h-32 w-full rounded border border-[#2a3140] bg-[#090c12] p-2 font-mono text-[10px] text-sky-200"
              />
            </div>
            {!readOnly && (
              <div className="space-y-1.5 border-t border-[#242c3c] pt-2">
                <span className="text-[11px] text-slate-300">Import คลิปจาก JSON (วางด้านล่างแล้วกดนำเข้า)</span>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder='{"name":"MyAnim","duration":1.2,"loop":true,"keyframes":[...]}'
                  className="h-24 w-full rounded border border-[#2a3140] bg-[#090c12] p-2 font-mono text-[10px] text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleImportClip}
                  className="w-full rounded bg-emerald-600 hover:bg-emerald-500 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  นำเข้าเป็นคลิปใหม่
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
