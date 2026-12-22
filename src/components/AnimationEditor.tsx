import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ClipboardCopy,
  ClipboardPaste,
  FlipHorizontal2,
  Ghost,
  Move,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { createDefaultHumanoid, createId } from '../engine/coreKernel.ts';
import { evaluateAnimationEasing } from '../engine/outfitCatalog.ts';
import { buildHumanoidBoneRig, disposeObjectGroup } from '../engine/proceduralAssets.ts';
import type { AnimationClip, AnimationEasing, AnimationKeyframe, SceneObject, Vec3 } from '../engine/types.ts';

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
  const alpha = evaluateAnimationEasing(rawAlpha, next.easing || prev.easing || 'linear');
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

const ECLIPSE_PRESETS: Array<{
  id: string;
  label: string;
  duration: number;
  loop: boolean;
  build: () => AnimationKeyframe[];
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
    build: () => [
      { time: 0, boneId: 'bone_torso', rotation: [0, -0.4, 0], easing: 'easeOut' },
      { time: 0.3, boneId: 'bone_torso', rotation: [-0.2, 0.65, 0], easing: 'easeInOut' },
      { time: 0.7, boneId: 'bone_torso', rotation: [0, 0, 0], easing: 'easeOut' },
      { time: 0, boneId: 'bone_rarm', rotation: [-2.4, -0.3, -0.5], easing: 'easeOut' },
      { time: 0.3, boneId: 'bone_rarm', rotation: [0.45, 0.5, 0.35], easing: 'easeIn' },
      { time: 0.7, boneId: 'bone_rarm', rotation: [0, 0, 0], easing: 'easeOut' },
    ],
  },
];

const EASING_LABELS: { id: AnimationEasing; label: string }[] = [
  { id: 'linear', label: 'Linear (คงที่)' },
  { id: 'easeIn', label: 'Ease In (เร่งตอนท้าย)' },
  { id: 'easeOut', label: 'Ease Out (นุ่มตอนจบ)' },
  { id: 'easeInOut', label: 'Ease In-Out (เนียนสมูท)' },
  { id: 'bounce', label: 'Bounce (เด้งจังหวะ)' },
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
  const [onionSkin, setOnionSkin] = useState(true);
  const [showPresetMenu, setShowPresetMenu] = useState(false);
  const [copiedPose, setCopiedPose] = useState<Record<string, PoseSample> | null>(null);

  // Automatically create 1 ready keyframe clip on the Rig if project has none, so user starts animating directly with keyframes (no preset menu block)
  const autoInitRef = useRef(false);
  useEffect(() => {
    if (animations.length === 0 && !readOnly && !autoInitRef.current) {
      autoInitRef.current = true;
      const starterClip: AnimationClip = {
        id: createId('anim'),
        name: 'RigAnim_1',
        duration: 1.5,
        loop: true,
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
  const currentPose: PoseSample =
    activeClip && activeBone
      ? interpolateBonePose(activeClip, activeBone.id, currentTime)
      : { rotation: [0, 0, 0], positionOffset: [0, 0, 0], scale: [1, 1, 1] };
  const exactKfAtPlayhead = activeClip?.keyframes.find(
    (k) => k.boneId === activeBone?.id && Math.abs(k.time - currentTime) < 0.06
  );

  const mountRef = useRef<HTMLDivElement | null>(null);
  const boneMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const onionBoneMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const onionRootRef = useRef<THREE.Group | null>(null);
  const tcRef = useRef<TransformControls | null>(null);
  const draggingGizmoRef = useRef(false);

  const previewClipRef = useRef(activeClip);
  const animationsRef = useRef(animations);
  const timeRef = useRef(currentTime);
  const playingRef = useRef(playing);
  const speedRef = useRef(playbackSpeed);
  const rigConfigRef = useRef(rigConfig);
  const selectedBoneIdRef = useRef(selectedBoneId);
  const gizmoModeRef = useRef(gizmoMode);
  const onionSkinRef = useRef(onionSkin);
  const readOnlyRef = useRef(readOnly);

  previewClipRef.current = activeClip;
  animationsRef.current = animations;
  playingRef.current = playing;
  speedRef.current = playbackSpeed;
  rigConfigRef.current = rigConfig;
  selectedBoneIdRef.current = selectedBoneId;
  gizmoModeRef.current = gizmoMode;
  onionSkinRef.current = onionSkin;
  readOnlyRef.current = readOnly;

  // The 3D viewport only redraws when something changed
  const needsRenderRef = useRef(true);
  const dopesheetRef = useRef<HTMLDivElement | null>(null);

  // Playback advances timeRef every frame, so only copy state into it when the state itself changes
  useLayoutEffect(() => {
    timeRef.current = currentTime;
  }, [currentTime]);
  useEffect(() => {
    needsRenderRef.current = true;
  });
  // Playheads are positioned through a CSS variable so they move every frame without a React render
  const setPlayhead = (time: number) => {
    const duration = Math.max(0.2, previewClipRef.current?.duration || 1.6);
    dopesheetRef.current?.style.setProperty('--playhead', `${Math.min(100, (time / duration) * 100)}%`);
  };
  useLayoutEffect(() => {
    setPlayhead(playingRef.current ? timeRef.current : currentTime);
  });
  // Show the exact stop time when playback is paused
  useEffect(() => {
    if (!playing) setCurrentTime(Number(timeRef.current.toFixed(2)));
  }, [playing]);

  const commitPoseRef = useRef<(boneId: string, rot: Vec3, posOffset: Vec3, scaleVal?: Vec3) => void>(
    () => {}
  );
  commitPoseRef.current = (boneId: string, rot: Vec3, posOffset: Vec3, scaleVal?: Vec3) => {
    const clip = previewClipRef.current;
    if (!clip || readOnlyRef.current) return;
    const snapped = Number(timeRef.current.toFixed(2));
    const idx = clip.keyframes.findIndex(
      (k) => k.boneId === boneId && Math.abs(k.time - snapped) < 0.06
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

  // Dedicated 3D Eclipse Viewport with bone picking, TransformControls gizmo & Onion Skinning
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(container.clientWidth || 400, container.clientHeight || 280);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#12161f');
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTex.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      45,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      60
    );
    camera.position.set(0.8, 2.2, 5.2);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(0, 1.4, 0);
    orbit.enableDamping = false;
    orbit.update();

    scene.add(new THREE.HemisphereLight('#bfdbfe', '#334155', 0.95));
    const key = new THREE.DirectionalLight('#ffffff', 1.85);
    key.position.set(5, 8, 6);
    scene.add(key);

    const grid = new THREE.GridHelper(12, 12, '#475569', '#252b38');
    scene.add(grid);

    const rig = buildHumanoidBoneRig(rigConfigRef.current, 'preview');
    scene.add(rig.group);
    boneMapRef.current = rig.bones;

    // Onion skin ghost rig (previous keyframe preview)
    const onionRig = buildHumanoidBoneRig(rigConfigRef.current, 'onion');
    onionRig.group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.material = new THREE.MeshBasicMaterial({
          color: '#38bdf8',
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          wireframe: false,
        });
      }
    });
    onionRig.group.visible = onionSkinRef.current;
    scene.add(onionRig.group);
    onionRootRef.current = onionRig.group;
    onionBoneMapRef.current = onionRig.bones;

    // Interactive TransformControls gizmo — sized larger than the Rig/Bone in every mode so handles are always outside the model & easy to grab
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

    const requestRender = () => {
      needsRenderRef.current = true;
    };
    orbit.addEventListener('change', requestRender);
    tc.addEventListener('change', requestRender);
    renderer.domElement.addEventListener('webglcontextrestored', requestRender);
    requestRender();

    let rafId = 0;
    let lastTs = performance.now();
    let lastUiSync = 0;

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      if (!needsRenderRef.current && !playingRef.current && !draggingGizmoRef.current) return;
      needsRenderRef.current = false;

      const clip = previewClipRef.current;
      let t = timeRef.current;
      if (playingRef.current && clip) {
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
        timeRef.current = t;
        setPlayhead(t);
        // Re-rendering the whole editor every frame is what starves playback; refresh the readouts at 10 Hz
        if (now - lastUiSync >= 100) {
          lastUiSync = now;
          setCurrentTime(t);
        }
      }

      if (clip && !draggingGizmoRef.current) {
        for (const [bId, bObj] of boneMapRef.current.entries()) {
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
      }

      // Highlight active bone softly
      for (const [bId, bObj] of boneMapRef.current.entries()) {
        const isSel = bId === selectedBoneIdRef.current;
        bObj.traverse((node) => {
          const mesh = node as THREE.Mesh;
          if (mesh.isMesh && mesh.material instanceof THREE.MeshStandardMaterial) {
            mesh.material.emissive.set(isSel ? '#38bdf8' : '#000000');
            mesh.material.emissiveIntensity = isSel ? 0.25 : 0;
          }
        });
      }

      // Update Onion Skin Ghost Rig (previous time snapshot)
      if (onionRootRef.current) {
        const showOnion = onionSkinRef.current && Boolean(clip) && !playingRef.current;
        onionRootRef.current.visible = showOnion;
        if (showOnion && clip) {
          const onionTime = Math.max(0, t - Math.min(0.25, clip.duration * 0.15));
          for (const [bId, bObj] of onionBoneMapRef.current.entries()) {
            const sample = interpolateBonePose(clip, bId, onionTime);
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
        }
      }

      // Sync TransformControls target and ensure gizmo size ALWAYS exceeds the rig/bone bounds
      const activeObj = boneMapRef.current.get(selectedBoneIdRef.current);
      if (activeObj && gizmoModeRef.current !== 'none' && !readOnlyRef.current && !playingRef.current && clip) {
        tc.setMode(gizmoModeRef.current);
        if (tc.object !== activeObj) tc.attach(activeObj);
        _rigBox.setFromObject(rig.group);
        _rigBox.getSize(_rigSize);
        _boneBox.setFromObject(activeObj);
        _boneBox.getSize(_boneSize);
        activeObj.getWorldPosition(_boneWorldPos);
        const camDist = Math.max(1.6, camera.position.distanceTo(_boneWorldPos));
        const modelExtent = Math.max(_rigSize.length() * 0.45, _boneSize.length() * 0.9, 1.45);
        const modeMultiplier = gizmoModeRef.current === 'rotate' ? 1.55 : 1.4;
        const dynSize = Math.max(1.9, Math.min(4.8, (modelExtent * modeMultiplier) / (camDist * 0.14)));
        tc.setSize(dynSize);
        tcHelper.visible = true;
      } else {
        if (tc.object) tc.detach();
        tcHelper.visible = false;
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
      requestRender();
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
      disposeObjectGroup(rig.group);
      disposeObjectGroup(onionRig.group);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [selectedObj?.id, rigConfig.bones.length]);

  const handleCreateClip = () => {
    if (readOnly) return;
    const clip: AnimationClip = {
      id: createId('anim'),
      name: `EclipseClip_${animations.length + 1}`,
      duration: 1.6,
      loop: true,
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
        keyframes: preset.build(),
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
    });
    setCurrentTime(0);
    onToast(`ใส่ท่า Eclipse: ${preset.label}`);
  };

  const updateClip = (patch: Partial<AnimationClip>) => {
    if (!activeClip || readOnly) return;
    onChangeAnimations(animations.map((c) => (c.id === activeClip.id ? { ...c, ...patch } : c)));
  };

  const setBoneKeyframe = (axis: 0 | 1 | 2, rad: number) => {
    if (!activeClip || !activeBone || readOnly) return;
    const snapped = Number(currentTime.toFixed(2));
    const nextRot: Vec3 = [...currentPose.rotation];
    nextRot[axis] = Number(rad.toFixed(3));
    const idx = activeClip.keyframes.findIndex(
      (k) => k.boneId === activeBone.id && Math.abs(k.time - snapped) < 0.06
    );
    const nextKfs = [...activeClip.keyframes];
    if (idx >= 0) {
      nextKfs[idx] = { ...nextKfs[idx], rotation: nextRot };
    } else {
      nextKfs.push({
        time: snapped,
        boneId: activeBone.id,
        rotation: nextRot,
        positionOffset: [...currentPose.positionOffset],
        easing: 'easeInOut',
      });
    }
    updateClip({ keyframes: nextKfs });
  };

  const setKeyframeEasing = (easing: AnimationEasing) => {
    if (!activeClip || !activeBone || readOnly) return;
    const snapped = Number(currentTime.toFixed(2));
    const idx = activeClip.keyframes.findIndex(
      (k) => k.boneId === activeBone.id && Math.abs(k.time - snapped) < 0.06
    );
    const nextKfs = [...activeClip.keyframes];
    if (idx >= 0) {
      nextKfs[idx] = { ...nextKfs[idx], easing };
    } else {
      nextKfs.push({
        time: snapped,
        boneId: activeBone.id,
        rotation: [...currentPose.rotation],
        positionOffset: [...currentPose.positionOffset],
        easing,
      });
    }
    updateClip({ keyframes: nextKfs });
  };

  const handleRecordAllBonesAtTime = () => {
    if (!activeClip || readOnly) return;
    const snapped = Number(currentTime.toFixed(2));
    const nextKfs = [...activeClip.keyframes];
    for (const bone of rigConfig.bones) {
      const sample = interpolateBonePose(activeClip, bone.id, snapped);
      const idx = nextKfs.findIndex((k) => k.boneId === bone.id && Math.abs(k.time - snapped) < 0.06);
      if (idx >= 0) {
        nextKfs[idx] = { ...nextKfs[idx], rotation: sample.rotation, positionOffset: sample.positionOffset };
      } else {
        nextKfs.push({
          time: snapped,
          boneId: bone.id,
          rotation: sample.rotation,
          positionOffset: sample.positionOffset,
          easing: 'easeInOut',
        });
      }
    }
    updateClip({ keyframes: nextKfs });
    onToast(`บันทึกคีย์เฟรมทุกกระดูกที่ ${snapped.toFixed(2)}s`);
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

    const swapPair = (id: string) => {
      if (id === 'bone_larm') return 'bone_rarm';
      if (id === 'bone_rarm') return 'bone_larm';
      if (id === 'bone_lleg') return 'bone_rleg';
      if (id === 'bone_rleg') return 'bone_lleg';
      return id;
    };

    for (const bone of rigConfig.bones) {
      const srcId = mirror ? swapPair(bone.id) : bone.id;
      const sample = copiedPose[srcId];
      if (!sample) continue;
      const rot: Vec3 = mirror
        ? [sample.rotation[0], -sample.rotation[1], -sample.rotation[2]]
        : [...sample.rotation];
      const pos: Vec3 = mirror
        ? [-sample.positionOffset[0], sample.positionOffset[1], sample.positionOffset[2]]
        : [...sample.positionOffset];
      const idx = nextKfs.findIndex((k) => k.boneId === bone.id && Math.abs(k.time - snapped) < 0.06);
      if (idx >= 0) {
        nextKfs[idx] = { ...nextKfs[idx], rotation: rot, positionOffset: pos };
      } else {
        nextKfs.push({
          time: snapped,
          boneId: bone.id,
          rotation: rot,
          positionOffset: pos,
          easing: 'easeInOut',
        });
      }
    }
    updateClip({ keyframes: nextKfs });
    onToast(mirror ? 'วางท่าแบบกลับด้านซ้าย-ขวา (Mirror) แล้ว' : 'วางท่าทางที่คีย์เฟรมนี้แล้ว');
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
      id === 'bone_larm'
        ? 'bone_rarm'
        : id === 'bone_rarm'
        ? 'bone_larm'
        : id === 'bone_lleg'
        ? 'bone_rleg'
        : id === 'bone_rleg'
        ? 'bone_lleg'
        : id;

    for (const bone of rigConfig.bones) {
      const sample = currentSnapshot[swapPair(bone.id)];
      if (!sample) continue;
      const rot: Vec3 = [sample.rotation[0], -sample.rotation[1], -sample.rotation[2]];
      const pos: Vec3 = [-sample.positionOffset[0], sample.positionOffset[1], sample.positionOffset[2]];
      const idx = nextKfs.findIndex((k) => k.boneId === bone.id && Math.abs(k.time - snapped) < 0.06);
      if (idx >= 0) {
        nextKfs[idx] = { ...nextKfs[idx], rotation: rot, positionOffset: pos };
      } else {
        nextKfs.push({
          time: snapped,
          boneId: bone.id,
          rotation: rot,
          positionOffset: pos,
          easing: 'easeInOut',
        });
      }
    }
    updateClip({ keyframes: nextKfs });
    onToast('กลับด้านท่าทางซ้าย-ขวาแล้ว');
  };

  const deleteKeyframeAtNow = () => {
    if (!activeClip || !activeBone || readOnly) return;
    const nextKfs = activeClip.keyframes.filter(
      (k) => !(k.boneId === activeBone.id && Math.abs(k.time - currentTime) < 0.08)
    );
    updateClip({ keyframes: nextKfs });
  };

  const clipDuration = Math.max(0.2, activeClip?.duration || 1.6);

  return (
    <div className="flex flex-1 min-h-0 flex-col lg:flex-row bg-[#0e1118] text-slate-100 overflow-y-auto lg:overflow-hidden">
      {/* Left: Clips + Rig Selector */}
      <aside className="w-full lg:w-60 shrink-0 border-b lg:border-b-0 lg:border-r border-[#242a37] bg-[#14171f] p-3 flex flex-col gap-3 lg:overflow-y-auto">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200">Keyframe Clips ({animations.length})</span>
          <button
            type="button"
            disabled={readOnly}
            onClick={handleCreateClip}
            className="flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="h-3 w-3" /> คลิปใหม่
          </button>
        </div>

        <label className="block space-y-1 text-[11px]">
          <span className="text-slate-400">หุ่นสร้างอนิเมชั่น (1 Rig พร้อมใช้งาน)</span>
          <select
            value={selectedObj?.id || ''}
            onChange={(e) => setSelectedRigId(e.target.value)}
            className="w-full rounded border border-[#2c3342] bg-[#0e1117] px-2 py-1.5 text-xs text-slate-200"
          >
            {humanoidObjects.length === 0 ? (
              <option value="">หุ่น Rig หลัก (R6 Standard)</option>
            ) : (
              humanoidObjects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))
            )}
          </select>
        </label>

        <div className="space-y-1 max-h-40 overflow-y-auto">
          {animations.map((clip) => (
            <button
              key={clip.id}
              type="button"
              onClick={() => {
                setSelectedClipId(clip.id);
                setCurrentTime(0);
              }}
              className={`w-full rounded-md px-2.5 py-2 text-left text-xs cursor-pointer ${
                activeClip?.id === clip.id
                  ? 'bg-blue-600/25 border border-blue-500/40 text-blue-200'
                  : 'border border-transparent text-slate-300 hover:bg-[#1e2330]'
              }`}
            >
              <div className="font-medium truncate">{clip.name}</div>
              <div className="text-[10px] text-slate-400">
                {clip.duration.toFixed(1)}s · {clip.keyframes.length} คีย์เฟรม · {clip.loop ? 'Loop' : 'Once'}
              </div>
            </button>
          ))}
        </div>

        {activeClip && !readOnly && (
          <div className="space-y-2 border-t border-[#242a37] pt-3 text-xs mt-auto">
            <input
              type="text"
              value={activeClip.name}
              onChange={(e) => updateClip({ name: e.target.value })}
              className="w-full rounded border border-[#2c3342] bg-[#0e1117] px-2 py-1 text-xs text-white"
            />
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400">ความยาว (วินาที)</span>
              <input
                type="number"
                min={0.2}
                max={15}
                step={0.1}
                value={activeClip.duration}
                onChange={(e) => updateClip({ duration: Math.max(0.2, Number(e.target.value) || 1) })}
                className="w-16 rounded border border-[#2c3342] bg-[#0e1117] px-1.5 py-0.5 text-right font-mono"
              />
            </div>
            <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
              <span>เล่นวนซ้ำ (Loop)</span>
              <input
                type="checkbox"
                checked={activeClip.loop}
                onChange={(e) => updateClip({ loop: e.target.checked })}
                className="accent-blue-500"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                onChangeAnimations(animations.filter((c) => c.id !== activeClip.id));
                setSelectedClipId(animations.find((c) => c.id !== activeClip.id)?.id || '');
              }}
              className="flex w-full items-center justify-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 py-1.5 text-[11px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
            >
              <Trash2 className="h-3 w-3" /> ลบคลิปนี้
            </button>
          </div>
        )}
      </aside>

      {/* Center: 3D Rig Keyframe Viewport + Dopesheet */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#242a37] bg-[#14171f] px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setGizmoMode('rotate')}
              className={`flex items-center gap-1 rounded px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                gizmoMode === 'rotate' ? 'bg-blue-600 text-white' : 'bg-[#1c212c] text-slate-300 hover:text-white'
              }`}
              title="โหมดหัน/หมุนกระดูก (ที่จับขนาดใหญ่)"
            >
              <RotateCw className="h-3.5 w-3.5" /> หมุนกระดูก
            </button>
            <button
              type="button"
              onClick={() => setGizmoMode('translate')}
              className={`flex items-center gap-1 rounded px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                gizmoMode === 'translate' ? 'bg-blue-600 text-white' : 'bg-[#1c212c] text-slate-300 hover:text-white'
              }`}
              title="โหมดย้ายตำแหน่งกระดูก"
            >
              <Move className="h-3.5 w-3.5" /> ย้ายจุด
            </button>
            <button
              type="button"
              onClick={() => setGizmoMode('scale')}
              className={`flex items-center gap-1 rounded px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                gizmoMode === 'scale' ? 'bg-blue-600 text-white' : 'bg-[#1c212c] text-slate-300 hover:text-white'
              }`}
              title="โหมดขยาย/ย่อส่วนกระดูก"
            >
              <span>ขนาด (Scale)</span>
            </button>
            <button
              type="button"
              onClick={() => setOnionSkin((o) => !o)}
              className={`flex items-center gap-1 rounded px-2 py-1.5 text-[11px] cursor-pointer ${
                onionSkin ? 'bg-cyan-600/30 border border-cyan-500/40 text-cyan-200' : 'bg-[#1c212c] text-slate-400'
              }`}
              title="แสดงเงาเฟรมก่อนหน้า (Onion Skin)"
            >
              <Ghost className="h-3.5 w-3.5" /> Onion Skin
            </button>
            {!readOnly && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowPresetMenu((p) => !p)}
                  className="flex items-center gap-1 rounded bg-[#1c212c] hover:bg-[#272e3d] px-2 py-1.5 text-[11px] text-amber-300 cursor-pointer"
                  title="เลือกเทมเพลตท่าทาง (ตัวเลือกเสริม)"
                >
                  <Sparkles className="h-3 w-3" /> เทมเพลต ▾
                </button>
                {showPresetMenu && (
                  <div className="absolute left-0 top-full mt-1 z-30 w-44 rounded-lg border border-[#2c3342] bg-[#14171f] p-1.5 shadow-xl space-y-1">
                    {ECLIPSE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          applyPresetToClip(preset.id);
                          setShowPresetMenu(false);
                        }}
                        className="w-full rounded px-2 py-1.5 text-left text-[11px] text-slate-200 hover:bg-blue-600/25 cursor-pointer"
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
                  onClick={handleRecordAllBonesAtTime}
                  className="flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1.5 text-[11px] font-medium text-white cursor-pointer"
                  title="เพิ่มคีย์เฟรมทุกกระดูกที่เวลาปัจจุบัน"
                >
                  <Plus className="h-3.5 w-3.5" /> เพิ่มคีย์เฟรม ({currentTime.toFixed(2)}s)
                </button>
                <button
                  type="button"
                  onClick={handleCopyPose}
                  className="flex items-center gap-1 rounded bg-[#1c212c] hover:bg-[#272e3d] px-2 py-1.5 text-[11px] text-slate-200 cursor-pointer"
                  title="คัดลอกท่าทาง"
                >
                  <ClipboardCopy className="h-3 w-3" /> คัดลอกท่า
                </button>
                {copiedPose && (
                  <button
                    type="button"
                    onClick={() => handlePastePose(false)}
                    className="flex items-center gap-1 rounded bg-[#1c212c] hover:bg-[#272e3d] px-2 py-1.5 text-[11px] text-blue-300 cursor-pointer"
                    title="วางท่าทาง"
                  >
                    <ClipboardPaste className="h-3 w-3" /> วางท่า
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleMirrorCurrentFrame}
                  className="flex items-center gap-1 rounded bg-[#1c212c] hover:bg-[#272e3d] px-2 py-1.5 text-[11px] text-slate-200 cursor-pointer"
                  title="สลับท่าทางซ้าย-ขวา (Mirror L↔R)"
                >
                  <FlipHorizontal2 className="h-3 w-3" /> กลับซ้าย-ขวา
                </button>
              </>
            )}
          </div>
        </div>

        {/* 3D Rig Stage */}
        <div ref={mountRef} className="relative h-[320px] sm:h-[380px] lg:h-auto lg:flex-1 lg:min-h-[240px] shrink-0 touch-none">
          <div className="pointer-events-none absolute left-3 top-3 rounded bg-[#111318]/85 border border-[#282e3a] px-2.5 py-1 text-[10px] text-slate-300">
            คลิกกระดูกบนหุ่น Rig แล้วลากที่จับด้านนอกเพื่อสร้าง Keyframe · ส่วนที่เลือก:{' '}
            <span className="font-semibold text-cyan-300">{activeBone?.name}</span>
          </div>
        </div>

        {/* Eclipse Multi-Track Dopesheet Timeline */}
        <div className="border-t border-[#242a37] bg-[#131720] p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (!playing && activeClip && currentTime >= activeClip.duration - 0.02) {
                  timeRef.current = 0;
                  setCurrentTime(0);
                }
                setPlaying((p) => !p);
              }}
              className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 cursor-pointer"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? 'หยุด' : 'เล่น'}
            </button>

            <div className="flex items-center gap-1 rounded bg-[#0e1117] border border-[#242a37] p-0.5 text-[10px]">
              {[0.25, 0.5, 1, 1.5, 2].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setPlaybackSpeed(spd)}
                  className={`px-1.5 py-0.5 rounded font-mono cursor-pointer ${
                    playbackSpeed === spd ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>

            <input
              type="range"
              min={0}
              max={clipDuration}
              step={0.02}
              value={Math.min(currentTime, clipDuration)}
              onChange={(e) => {
                setPlaying(false);
                setCurrentTime(Number(e.target.value));
              }}
              className="flex-1 min-w-[120px] accent-rose-500"
            />
            <span className="w-24 text-right font-mono text-xs text-slate-300">
              {currentTime.toFixed(2)}s / {clipDuration.toFixed(1)}s
            </span>
          </div>

          {/* Dopesheet Rows (one row per bone) */}
          {activeClip && (
            <div
              ref={dopesheetRef}
              className="rounded border border-[#242a37] bg-[#0c0f15] overflow-hidden max-h-44 overflow-y-auto"
            >
              {rigConfig.bones.map((bone) => {
                const boneKfs = activeClip.keyframes
                  .filter((k) => k.boneId === bone.id)
                  .sort((a, b) => a.time - b.time);
                const isSelectedRow = bone.id === activeBone?.id;
                return (
                  <div
                    key={bone.id}
                    className={`flex items-center border-b border-[#1c212c] last:border-b-0 ${
                      isSelectedRow ? 'bg-blue-600/10' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedBoneId(bone.id)}
                      className={`w-28 shrink-0 px-2.5 py-1.5 text-left text-[11px] font-medium truncate border-r border-[#1c212c] cursor-pointer ${
                        isSelectedRow ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {bone.name}
                    </button>
                    <div
                      className="relative flex-1 h-7 cursor-crosshair select-none"
                      onClick={(ev) => {
                        const rect = ev.currentTarget.getBoundingClientRect();
                        const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
                        setPlaying(false);
                        setSelectedBoneId(bone.id);
                        setCurrentTime(Number((ratio * clipDuration).toFixed(2)));
                      }}
                    >
                      {/* Playhead vertical marker */}
                      <div
                        className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-rose-500/80 z-10"
                        style={{ left: 'var(--playhead)' }}
                      />
                      {boneKfs.map((kf, idx) => {
                        const pct = Math.max(0, Math.min(100, (kf.time / clipDuration) * 100));
                        const isAtPlayhead = isSelectedRow && Math.abs(kf.time - currentTime) < 0.06;
                        return (
                          <button
                            key={`${kf.boneId}_${idx}`}
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setPlaying(false);
                              setSelectedBoneId(bone.id);
                              setCurrentTime(kf.time);
                            }}
                            style={{ left: `${pct}%` }}
                            title={`${bone.name} @ ${kf.time.toFixed(2)}s (${kf.easing || 'linear'})`}
                            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border cursor-pointer transition-transform hover:scale-125 ${
                              isAtPlayhead
                                ? 'bg-amber-400 border-white scale-110 z-20'
                                : 'bg-sky-400 border-slate-900 z-10'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right: Bone Rotation + Easing Curve Inspector */}
      <aside className="w-full lg:w-68 shrink-0 border-t lg:border-t-0 lg:border-l border-[#242a37] bg-[#14171f] p-3 space-y-3 text-xs overflow-y-auto">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-200">ควบคุมกระดูก & เส้นโค้ง</span>
          {!readOnly && activeClip && activeBone && (
            <button
              type="button"
              onClick={() => {
                const idx = activeClip.keyframes.findIndex(
                  (k) => k.boneId === activeBone.id && Math.abs(k.time - currentTime) < 0.06
                );
                if (idx >= 0) {
                  const nextKfs = [...activeClip.keyframes];
                  nextKfs[idx] = { ...nextKfs[idx], rotation: [0, 0, 0], positionOffset: [0, 0, 0] };
                  updateClip({ keyframes: nextKfs });
                } else {
                  updateClip({
                    keyframes: [
                      ...activeClip.keyframes,
                      { time: Number(currentTime.toFixed(2)), boneId: activeBone.id, rotation: [0, 0, 0], easing: 'easeInOut' },
                    ],
                  });
                }
              }}
              className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-white cursor-pointer"
              title="รีเซ็ตมุมกระดูกนี้เป็น 0"
            >
              <RotateCcw className="h-3 w-3" /> รีเซ็ต 0°
            </button>
          )}
        </div>

        <select
          value={activeBone?.id || ''}
          onChange={(e) => setSelectedBoneId(e.target.value)}
          className="w-full rounded border border-[#2c3342] bg-[#0e1117] px-2 py-1.5 text-xs text-white"
        >
          {rigConfig.bones.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} {b.parentBoneId ? `(ลูกของ ${b.parentBoneId})` : '(กระดูกหลัก)'}
            </option>
          ))}
        </select>

        {(['X (ก้ม/เงย)', 'Y (หันซ้าย/ขวา)', 'Z (เอียง/แกว่ง)'] as const).map((label, axisIdx) => (
          <label key={label} className="block space-y-1">
            <div className="flex justify-between text-[11px] text-slate-300">
              <span>{label}</span>
              <span className="font-mono text-blue-400">
                {Math.round((currentPose.rotation[axisIdx as 0 | 1 | 2] * 180) / Math.PI)}°
              </span>
            </div>
            <input
              type="range"
              disabled={readOnly || !activeClip}
              min={-3.14}
              max={3.14}
              step={0.04}
              value={currentPose.rotation[axisIdx as 0 | 1 | 2]}
              onChange={(e) => setBoneKeyframe(axisIdx as 0 | 1 | 2, Number(e.target.value))}
              className="w-full accent-blue-500 disabled:opacity-40"
            />
          </label>
        ))}

        {/* Eclipse Easing Curve */}
        <label className="block space-y-1 border-t border-[#242a37] pt-2.5">
          <span className="text-[11px] text-slate-300 font-medium">รูปแบบความสมูทคีย์เฟรม (Easing)</span>
          <select
            disabled={readOnly || !activeClip}
            value={exactKfAtPlayhead?.easing || 'easeInOut'}
            onChange={(e) => setKeyframeEasing(e.target.value as AnimationEasing)}
            className="w-full rounded border border-[#2c3342] bg-[#0e1117] px-2 py-1.5 text-xs text-slate-100 disabled:opacity-40"
          >
            {EASING_LABELS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>

        {activeClip && !readOnly && (
          <button
            type="button"
            onClick={deleteKeyframeAtNow}
            className="w-full rounded border border-[#3a4254] bg-[#1e2330] py-1.5 text-[11px] text-slate-300 hover:bg-[#2a3142] cursor-pointer"
          >
            ลบคีย์เฟรมกระดูกนี้ที่เวลานี้
          </button>
        )}

        <div className="rounded-md bg-[#0e1117] p-2.5 text-[11px] leading-relaxed text-slate-400">
          เรียกเล่นจากโค้ดได้ด้วยคำสั่ง:
          <code className="mt-1 block text-blue-300">
            Humanoid.playAnimation(&apos;{selectedObj?.name || 'GuideNPC'}&apos;, &apos;{activeClip?.name || 'Wave'}&apos;)
          </code>
        </div>
      </aside>
    </div>
  );
}
