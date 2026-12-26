import { ChevronDown, ChevronUp, Gamepad2, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import * as THREE from 'three';
import { VirtualThumbstick } from './VirtualThumbstick.tsx';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { getCuttersForTarget } from '../engine/csgUtils.ts';
import {
  buildCachedCollider,
  detectRobloxClimbSurface,
  doesCapsuleOverlapCollider,
  getLegStepUpHeight,
  isHitInsideAnyCutter,
  resolveAvatarPartsHorizontalVsCollider,
  resolveDynamicBodyHorizontalVsCollider,
  syncDynamicColliderTransform,
  type CachedCollider,
} from '../engine/collisionUtils.ts';
import { attachPartEffectsAndDecals, hydratePendingDecals, updatePartEffectsInRoot } from '../engine/partEffects.ts';
import { DEFAULT_OUTFIT, evaluateAnimationEasing } from '../engine/outfitCatalog.ts';
import {
  computeSunDirection,
  createProceduralSkyDome,
  resolveLightingFromSettings,
} from '../engine/skySystem.ts';
import { soundEngine } from '../engine/soundEngine.ts';
import { resolveSurfaceSoundType } from '../engine/textureLibrary.ts';
import { getAssetObjectUrl } from '../storage/assetStore.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import {
  buildSceneObjectGroup,
  createArchGeometry,
  createBakedContactAOTexture,
  createBakedLightTexture,
  createBaseplateStudTexture,
  createConeGeometry,
  createCornerWedgeGeometry,
  createPlayerAvatar,
  createStairsGeometry,
  createTorusGeometry,
  createTrussGeometry,
  createWedgeGeometry,
  disposeObjectGroup,
  type AvatarRig,
} from '../engine/proceduralAssets.ts';
import { sampleAnimationClipPose } from '../engine/animationSampler.ts';
import {
  applyWorldTiledBoxUVs,
  findWaterVolumeAtPoint,
  isWaterObject,
  updateAnimatedWaterInRoot,
} from '../engine/waterSystem.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import {
  createChatBubbleBillboard,
  createNameplateSprite,
  disposeBubbleBillboard,
  updateBubbleBillboardLOD,
  type BubbleSpriteBundle,
} from '../engine/chatBubbleSprite.ts';
import {
  computePlayerShadowConfig,
  deriveGraphicsProfile,
  type AnimationClip,
  type AudioSystemConfig,
  type AvatarOutfitConfig,
  type CameraPlayerSystemConfig,
  type GizmoMode,
  type InventoryItem,
  type LightingSettings,
  type PartEffectType,
  type PhysicsSystemConfig,
  type PlayerAnimationSlots,
  type PlayerTransformPacket,
  type RemotePlayerState,
  type RenderStats,
  type SceneObject,
  type StudioCameraPacket,
  type StudioCollaboratorState,
  type Vec3,
} from '../engine/types.ts';

export interface EngineViewportHandle {
  focusObject: (id: string) => void;
  bouncePlayer: (forceY: number) => void;
  respawnPlayer: () => void;
  setRuntimeObjectColor: (idOrName: string, hex: string) => void;
  playHumanoidAnimation: (targetIdOrName: string, clipName: string) => void;
  emitRuntimeEffect: (targetIdOrName: string, effectType: PartEffectType) => void;
  playRuntimeSound: (idOrName: string, volume?: number, loop?: boolean) => void;
  bakeLights: () => number;
  getPlacementPosition: (scale?: Vec3, opts?: { bottomPivot?: boolean }) => Vec3;
  showPlayerBubble: (senderId: string, text: string, isOwn: boolean) => void;
  setRemotePlayers: (players: RemotePlayerState[]) => void;
  upsertRemotePlayer: (player: RemotePlayerState) => void;
  removeRemotePlayer: (playerId: string) => void;
}

interface EngineViewportProps {
  objects: SceneObject[];
  animations?: AnimationClip[];
  selectedId: string | null;
  selectedIds?: string[];
  multiSelectMode?: boolean;
  isPlaying: boolean;
  gizmoMode: GizmoMode;
  transformSpace?: 'world' | 'local';
  snapEnabled: boolean;
  snapStep?: number;
  rotateSnapDeg?: number;
  lighting: LightingSettings;
  graphicsLevel: number;
  cameraSensitivity?: number;
  physicsConfig: PhysicsSystemConfig;
  cameraConfig?: CameraPlayerSystemConfig;
  playerOutfit?: AvatarOutfitConfig;
  audioConfig?: AudioSystemConfig;
  chatBubbleEnabled?: boolean;
  chatBubbleMaxDist?: number;
  showOtherPlayers?: boolean;
  playerAnimations?: PlayerAnimationSlots;
  focusSharpnessEnabled?: boolean;
  maxFpsMode?: boolean;
  playerShadowSharpness?: number;
  equippedTool?: InventoryItem | null;
  onFallDamage?: (amount: number) => void;
  onLocalPose?: (pose: PlayerTransformPacket) => void;
  onSceneReady?: () => void;
  onSelectObject: (id: string | null) => void;
  onSelectObjects?: (ids: string[], primaryId: string | null) => void;
  onObjectContextMenu?: (payload: { objectId: string | null; clientX: number; clientY: number }) => void;
  onCommitTransform: (id: string, position: Vec3, rotation: Vec3, scale: Vec3) => void;
  onCommitTransformsBatch?: (updates: Array<{ id: string; position: Vec3; rotation: Vec3; scale: Vec3 }>) => void;
  onTriggerTouch: (tag: string, objectId: string) => void;
  onCollectItem: (obj: SceneObject) => void;
  onStatsUpdate: (stats: RenderStats) => void;
  studioCollaborators?: StudioCollaboratorState[];
  onStudioCameraChange?: (cam: StudioCameraPacket) => void;
}

// Pre-allocated math helpers at module scope to prevent GC churn in render loop
const _vec3 = new THREE.Vector3();
const _vec3b = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();
const _euler = new THREE.Euler();
const _pointer = new THREE.Vector2();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function getSpawnPoint(objects: SceneObject[]): THREE.Vector3 {
  const spawn = objects.find((o) => o.type === 'spawn' && o.visible);
  if (spawn) {
    return new THREE.Vector3(spawn.position[0], spawn.position[1] + Math.max(0.5, spawn.scale[1]) + 0.1, spawn.position[2]);
  }
  return new THREE.Vector3(0, 2, 0);
}

export const EngineViewport = forwardRef<EngineViewportHandle, EngineViewportProps>(function EngineViewport(
  {
    objects,
    animations = [],
    selectedId,
    selectedIds,
    multiSelectMode = false,
    isPlaying,
    gizmoMode,
    transformSpace = 'world',
    snapEnabled,
    snapStep = 0.5,
    rotateSnapDeg = 15,
    lighting,
    graphicsLevel,
    cameraSensitivity = 1.0,
    physicsConfig,
    cameraConfig,
    playerOutfit,
    audioConfig,
    chatBubbleEnabled = true,
    chatBubbleMaxDist = 44,
    showOtherPlayers = true,
    playerAnimations,
    focusSharpnessEnabled = true,
    maxFpsMode = false,
    playerShadowSharpness = 0,
    equippedTool = null,
    onFallDamage,
    onLocalPose,
    onSceneReady,
    onSelectObject,
    onSelectObjects,
    onObjectContextMenu,
    onCommitTransform,
    onCommitTransformsBatch,
    onTriggerTouch,
    onCollectItem,
    onStatsUpdate,
    studioCollaborators,
    onStudioCameraChange,
  },
  ref
) {
  const { t } = useI18n();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [dragHud, setDragHud] = useState<string | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(pointer: coarse)').matches;
  });
  const [showStudioJoystick, setShowStudioJoystick] = useState<boolean>(true);
  const studioMoveInputRef = useRef<{ x: number; z: number; y: number }>({ x: 0, z: 0, y: 0 });
  const studioMoveRafRef = useRef<number | null>(null);
  const studioMoveLastRef = useRef<number>(0);

  // Refs for latest props inside stable Three.js lifecycle
  const objectsRef = useRef(objects);
  const animationsRef = useRef(animations);
  const selectedIdRef = useRef(selectedId);
  const selectedIdsRef = useRef<string[]>(selectedIds ?? (selectedId ? [selectedId] : []));
  const multiSelectModeRef = useRef(multiSelectMode);
  const isPlayingRef = useRef(isPlaying);
  const lightingRef = useRef(lighting);
  const graphicsLevelRef = useRef(graphicsLevel);
  const cameraSensRef = useRef(cameraSensitivity);
  const physicsRef = useRef(physicsConfig);
  const cameraCfgRef = useRef(cameraConfig);
  const playerOutfitRef = useRef(playerOutfit);
  const audioCfgRef = useRef(audioConfig);
  const bubbleEnabledRef = useRef(chatBubbleEnabled);
  const [underwaterHud, setUnderwaterHud] = useState(false);
  const bubbleMaxDistRef = useRef(chatBubbleMaxDist);
  const showOthersRef = useRef(showOtherPlayers);
  const playerAnimsRef = useRef<PlayerAnimationSlots | undefined>(playerAnimations);
  const focusSharpnessRef = useRef(focusSharpnessEnabled);
  const maxFpsRef = useRef(maxFpsMode);
  const playerShadowSharpnessRef = useRef(playerShadowSharpness);
  const equippedToolRef = useRef<InventoryItem | null>(equippedTool);
  const underwaterHudRef = useRef(false);
  const onFallDamageRef = useRef(onFallDamage);
  const onLocalPoseRef = useRef(onLocalPose);
  const onSceneReadyRef = useRef(onSceneReady);
  const sceneReadyFiredRef = useRef(false);
  const envDebounceRef = useRef<number | null>(null);
  const prevEnvNonGraphicsSigRef = useRef<string>('');
  const onSelectRef = useRef(onSelectObject);
  const onSelectManyRef = useRef(onSelectObjects);
  const onContextMenuRef = useRef(onObjectContextMenu);
  const onCommitRef = useRef(onCommitTransform);
  const onCommitBatchRef = useRef(onCommitTransformsBatch);
  const onTriggerRef = useRef(onTriggerTouch);
  const onCollectRef = useRef(onCollectItem);
  const onStatsRef = useRef(onStatsUpdate);
  const studioCollaboratorsRef = useRef<StudioCollaboratorState[]>(studioCollaborators ?? []);
  const onStudioCameraChangeRef = useRef(onStudioCameraChange);
  const syncStudioCollaboratorsRef = useRef<() => void>(() => {});

  objectsRef.current = objects;
  animationsRef.current = animations;
  selectedIdRef.current = selectedId;
  selectedIdsRef.current = selectedIds ?? (selectedId ? [selectedId] : []);
  multiSelectModeRef.current = multiSelectMode;
  isPlayingRef.current = isPlaying;
  lightingRef.current = lighting;
  graphicsLevelRef.current = graphicsLevel;
  cameraSensRef.current = cameraSensitivity;
  physicsRef.current = physicsConfig;
  cameraCfgRef.current = cameraConfig;
  playerOutfitRef.current = playerOutfit;
  audioCfgRef.current = audioConfig;
  bubbleEnabledRef.current = chatBubbleEnabled;
  bubbleMaxDistRef.current = chatBubbleMaxDist;
  showOthersRef.current = showOtherPlayers;
  playerAnimsRef.current = playerAnimations;
  focusSharpnessRef.current = focusSharpnessEnabled;
  maxFpsRef.current = maxFpsMode;
  playerShadowSharpnessRef.current = playerShadowSharpness;
  equippedToolRef.current = equippedTool;
  onFallDamageRef.current = onFallDamage;
  onLocalPoseRef.current = onLocalPose;
  onSceneReadyRef.current = onSceneReady;
  onSelectRef.current = onSelectObject;
  onSelectManyRef.current = onSelectObjects;
  onContextMenuRef.current = onObjectContextMenu;
  onCommitRef.current = onCommitTransform;
  onCommitBatchRef.current = onCommitTransformsBatch;
  onTriggerRef.current = onTriggerTouch;
  onCollectRef.current = onCollectItem;
  onStatsRef.current = onStatsUpdate;
  studioCollaboratorsRef.current = studioCollaborators ?? [];
  onStudioCameraChangeRef.current = onStudioCameraChange;

  // Imperative handles bridging React/Sandbox to Three.js scene
  const runtimeStateRef = useRef<{
    playerPos: THREE.Vector3;
    playerVel: THREE.Vector3;
    playerYaw: number;
    grounded: boolean;
    jumpsUsed: number;
    coyoteTimer: number;
    jumpThrustTimer: number;
    jumpThrustAccel: number;
    walkPhase: number;
    lastStepIndex: number;
    groundObject: SceneObject | null;
    groundNormal: THREE.Vector3;
    isClimbing: boolean;
    climbNormal: THREE.Vector3;
    climbCooldown: number;
    climbKickTimer: number;
    climbPhase: number;
    climbTopY: number;
    climbColliderId: string | null;
    isSwimming: boolean;
    swimSurfaceY: number;
    swimPhase: number;
    lastSwimStrokeIndex: number;
    waterIdleTimer: number;
    waterJumpGrace: number;
    swimPitch: number;
    customAnimKey: string;
    customAnimElapsed: number;
    poseBlend: {
      stateKey: string;
      fadeElapsed: number;
      fadeDuration: number;
      fromLeftArm: [number, number, number];
      fromRightArm: [number, number, number];
      fromLeftLeg: [number, number, number];
      fromRightLeg: [number, number, number];
      fromHead: [number, number, number];
      fromTorso: [number, number, number];
      fromRootPitch: number;
    };
    squashY: number;
    collectedIds: Set<string>;
    triggerCooldown: Map<string, number>;
    dynamicBodies: Map<
      string,
      {
        id: string;
        pos: THREE.Vector3;
        vel: THREE.Vector3;
        bottomOffset: number;
        halfExtents: THREE.Vector3;
        grounded: boolean;
      }
    >;
    keys: Set<string>;
    touchMove: { x: number; z: number; jump: boolean };
    cameraYaw: number;
    cameraPitch: number;
    cameraDist: number;
    targetCameraDist: number;
    camLookPos: THREE.Vector3;
    camCollisionDist: number;
    requestRender: () => void;
    focusObject: (id: string) => void;
    applyRuntimeColor: (idOrName: string, hex: string) => void;
    emitRuntimeEffect: (targetIdOrName: string, effectType: PartEffectType) => void;
    getPlacementPosition: (scale?: Vec3, opts?: { bottomPivot?: boolean }) => Vec3;
    moveStudioCamera: (x: number, z: number, y: number, dt: number) => void;
  }>({
    playerPos: new THREE.Vector3(0, 2, 8),
    playerVel: new THREE.Vector3(),
    playerYaw: 0,
    grounded: false,
    jumpsUsed: 0,
    coyoteTimer: 0,
    jumpThrustTimer: 0,
    jumpThrustAccel: 0,
    walkPhase: 0,
    lastStepIndex: 0,
    groundObject: null,
    groundNormal: new THREE.Vector3(0, 1, 0),
    isClimbing: false,
    climbNormal: new THREE.Vector3(0, 0, 1),
    climbCooldown: 0,
    climbKickTimer: 0,
    climbPhase: 0,
    climbTopY: 0,
    climbColliderId: null,
    isSwimming: false,
    swimSurfaceY: 0,
    swimPhase: 0,
    lastSwimStrokeIndex: 0,
    waterIdleTimer: 0,
    waterJumpGrace: 0,
    swimPitch: 0,
    customAnimKey: '',
    customAnimElapsed: 0,
    poseBlend: {
      stateKey: '',
      fadeElapsed: 0.1,
      fadeDuration: 0.1,
      fromLeftArm: [0, 0, 0],
      fromRightArm: [0, 0, 0],
      fromLeftLeg: [0, 0, 0],
      fromRightLeg: [0, 0, 0],
      fromHead: [0, 0, 0],
      fromTorso: [0, 0, 0],
      fromRootPitch: 0,
    },
    squashY: 1,
    collectedIds: new Set(),
    triggerCooldown: new Map(),
    dynamicBodies: new Map(),
    keys: new Set(),
    touchMove: { x: 0, z: 0, jump: false },
    cameraYaw: 0,
    cameraPitch: 0.34,
    cameraDist: 10.5,
    targetCameraDist: 10.5,
    camLookPos: new THREE.Vector3(0, 2, 8),
    camCollisionDist: 10.5,
    requestRender: () => {},
    focusObject: () => {},
    applyRuntimeColor: () => {},
    emitRuntimeEffect: () => {},
    getPlacementPosition: (scale = [2, 2, 2], opts) => [
      0,
      opts?.bottomPivot ? 0 : Math.abs(scale[1]) * 0.5,
      0,
    ],
    moveStudioCamera: () => {},
  });

  // Scene rebuild trigger ref
  const rebuildSceneRef = useRef<() => void>(() => {});
  const syncSelectionRef = useRef<() => void>(() => {});
  const syncEnvironmentRef = useRef<() => void>(() => {});
  const prevRebuildSigRef = useRef<string>('');
  const syncModeRef = useRef<() => void>(() => {});
  const syncLocalOutfitRef = useRef<() => void>(() => {});

  // Multiplayer + billboard bubble + animation/bake imperative bridges
  const showBubbleRef = useRef<(senderId: string, text: string, isOwn: boolean) => void>(() => {});
  const setRemotesRef = useRef<(players: RemotePlayerState[]) => void>(() => {});
  const upsertRemoteRef = useRef<(player: RemotePlayerState) => void>(() => {});
  const removeRemoteRef = useRef<(playerId: string) => void>(() => {});
  const playAnimRef = useRef<(targetIdOrName: string, clipName: string) => void>(() => {});
  const bakeLightsRef = useRef<() => number>(() => 0);

  useImperativeHandle(ref, () => ({
    focusObject: (id: string) => runtimeStateRef.current.focusObject(id),
    bouncePlayer: (forceY: number) => {
      const rt = runtimeStateRef.current;
      rt.playerVel.y = forceY;
      rt.jumpThrustTimer = 0;
      rt.jumpThrustAccel = 0;
      rt.grounded = false;
      rt.coyoteTimer = 0;
      rt.isClimbing = false;
      rt.climbCooldown = 0.2;
      rt.climbKickTimer = 0;
      rt.climbColliderId = null;
      rt.groundNormal.set(0, 1, 0);
    },
    respawnPlayer: () => {
      const rt = runtimeStateRef.current;
      const sp = getSpawnPoint(objectsRef.current);
      rt.playerPos.copy(sp);
      rt.camLookPos.copy(sp);
      rt.playerVel.set(0, 0, 0);
      rt.jumpThrustTimer = 0;
      rt.jumpThrustAccel = 0;
      rt.grounded = false;
      rt.jumpsUsed = 0;
      rt.isClimbing = false;
      rt.climbCooldown = 0;
      rt.climbKickTimer = 0;
      rt.climbPhase = 0;
      rt.climbTopY = 0;
      rt.climbColliderId = null;
      rt.isSwimming = false;
      rt.waterIdleTimer = 0;
      rt.waterJumpGrace = 0;
      rt.swimPitch = 0;
      rt.poseBlend.stateKey = '';
      rt.poseBlend.fadeElapsed = rt.poseBlend.fadeDuration;
      rt.groundNormal.set(0, 1, 0);
    },
    setRuntimeObjectColor: (idOrName: string, hex: string) => {
      runtimeStateRef.current.applyRuntimeColor(idOrName, hex);
    },
    playHumanoidAnimation: (targetIdOrName: string, clipName: string) => {
      playAnimRef.current(targetIdOrName, clipName);
    },
    emitRuntimeEffect: (targetIdOrName: string, effectType: PartEffectType) => {
      runtimeStateRef.current.emitRuntimeEffect?.(targetIdOrName, effectType);
    },
    playRuntimeSound: (idOrName: string, volume?: number, loop?: boolean) => {
      soundEngine.playSoundByIdOrName(idOrName, { volume, loop });
    },
    bakeLights: () => bakeLightsRef.current(),
    getPlacementPosition: (scale?: Vec3, opts?: { bottomPivot?: boolean }) =>
      runtimeStateRef.current.getPlacementPosition(scale, opts),
    showPlayerBubble: (senderId: string, text: string, isOwn: boolean) => {
      showBubbleRef.current(senderId, text, isOwn);
    },
    setRemotePlayers: (players: RemotePlayerState[]) => {
      setRemotesRef.current(players);
    },
    upsertRemotePlayer: (player: RemotePlayerState) => {
      upsertRemoteRef.current(player);
    },
    removeRemotePlayer: (playerId: string) => {
      removeRemoteRef.current(playerId);
    },
  }));

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = lightingRef.current.exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl && lightingRef.current.shadowEnabled;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 500);
    container.appendChild(renderer.domElement);

    const onLost = (ev: Event) => {
      ev.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => {
      setContextLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const scene = new THREE.Scene();

    // Procedural GLSL Sky Dome (supports custom imported skybox textures too)
    const skyDome = createProceduralSkyDome();
    scene.add(skyDome.mesh);
    const skyTexLoader = new THREE.TextureLoader();
    let activeSkyAssetId: string | undefined;
    let skyLoadToken = 0;

    // Volumetric atmospheric sun-shaft / radial god-ray scatter dome overlay
    const volumetricHazeGeo = new THREE.SphereGeometry(260, 24, 16);
    const volumetricHazeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.45, 0.78, 0.42).normalize() },
        uColor: { value: new THREE.Color('#fef08a') },
        uDensity: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uColor;
        uniform float uDensity;
        uniform float uTime;
        varying vec3 vWorldDir;
        void main() {
          vec3 d = normalize(vWorldDir);
          vec3 sd = normalize(uSunDir);
          float align = max(0.0, dot(d, sd));
          // Build stable radial screen-like angle around the sun direction for subtle god-ray streaks
          vec3 upRef = abs(sd.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
          vec3 t1 = normalize(cross(upRef, sd));
          vec3 t2 = cross(sd, t1);
          float ang = atan(dot(d, t2), dot(d, t1));
          float rayA = pow(0.5 + 0.5 * sin(ang * 11.0 + uTime * 0.18), 4.0);
          float rayB = pow(0.5 + 0.5 * sin(ang * 19.0 - uTime * 0.11 + 1.4), 6.0);
          float rayStreaks = (rayA * 0.65 + rayB * 0.55) * pow(align, 3.2) * (1.0 - smoothstep(0.92, 1.0, align));
          float mie = pow(align, 8.0) * 0.55 + pow(align, 2.5) * 0.18;
          float horizonBand = smoothstep(0.65, -0.05, abs(d.y));
          float alpha = clamp((mie * 0.65 + rayStreaks * 0.72 + horizonBand * 0.11) * uDensity, 0.0, 0.48);
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });
    const volumetricHazeMesh = new THREE.Mesh(volumetricHazeGeo, volumetricHazeMat);
    volumetricHazeMesh.visible = false;
    volumetricHazeMesh.renderOrder = 0;
    volumetricHazeMesh.raycast = () => {};
    scene.add(volumetricHazeMesh);

    // Aperture-accurate Volumetric Light Shafts (God Rays):
    // - Farther from camera = clearer, closer to camera = softly faded
    // - Strictly starts at the opening plane & extends straight along the light vector (no back-bleed)
    // - Merges adjacent gap cells into clean single shapes (triangle/trapezoid/rectangle) without overlapping cones
    // - Passes through glass without blocking & tints beam + ground splash by the glass's color
    const lightRaysGroup = new THREE.Group();
    lightRaysGroup.name = 'korabox_light_rays';
    scene.add(lightRaysGroup);

    // 4-sided rectangular frustum (open top/bottom) for window/slot trapezoid/rectangle shafts
    const sharedRectShaftGeo = new THREE.CylinderGeometry(0.42, 1.0, 1, 4, 1, true);
    sharedRectShaftGeo.rotateY(Math.PI * 0.25);
    // 3-sided triangular frustum (open top/bottom) for narrow/corner triangular light openings
    const sharedTriShaftGeo = new THREE.CylinderGeometry(0.28, 1.0, 1, 3, 1, true);
    // Smooth wide cylinder frustum for circular/point light holes
    const sharedLightRayGeo = new THREE.PlaneGeometry(1, 1);
    const sharedShaftConeGeo = new THREE.CylinderGeometry(0.32, 1.0, 1, 16, 1, true);
    const sharedGroundPoolGeo = new THREE.PlaneGeometry(1, 1);

    const makeShaftShaderMat = (color: THREE.Color, opacity: number) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: color.clone() },
          uOpacity: { value: opacity },
          uTime: { value: 0.0 },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          void main() {
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mvPos.xyz;
            vNormalView = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          uniform float uTime;
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          float hash21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }
          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash21(i);
            float b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0));
            float d = hash21(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }
          void main() {
            float dist = length(vViewPos);
            vec3 vd = vViewPos / max(0.001, dist);
            // Inverted distance fade: softer/transparent when close, clearer/brighter when farther away
            float camFade = smoothstep(2.0, 15.0, dist);
            // Soft Fresnel silhouette smoothing so edges look silky from any angle
            float edgeFade = pow(smoothstep(0.03, 0.72, abs(dot(vNormalView, vd))), 1.35);
            // Smooth aperture ramp-in at top opening (vUv.y=1) & gradual fade down shaft (vUv.y=0)
            float along = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.90, vUv.y);
            float headBoost = mix(0.38, 1.18, vUv.y);
            // Subtle crisp vertical streaming noise streaks aligned straight with the beam
            float s1 = vnoise(vec2(vUv.x * 10.0, vUv.y * 1.4 - uTime * 0.08));
            float s2 = vnoise(vec2(vUv.x * 22.0 + 1.7, vUv.y * 2.6 - uTime * 0.14));
            float streaks = mix(0.76, 1.24, s1 * 0.65 + s2 * 0.35);
            float alpha = uOpacity * camFade * edgeFade * along * headBoost * streaks;
            gl_FragColor = vec4(uColor, alpha);
          }
        `,
      });

    const makePoolShaderMat = (color: THREE.Color, opacity: number) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: color.clone() },
          uOpacity: { value: opacity },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            vec2 p = abs(vUv - vec2(0.5)) * 2.0;
            float boxEdge = smoothstep(1.0, 0.35, max(p.x, p.y));
            float radial = pow(max(0.0, 1.0 - length(p) * 0.85), 1.8);
            gl_FragColor = vec4(uColor, uOpacity * mix(radial, boxEdge, 0.45));
          }
        `,
      });

    const sharedLightRayMat = makeShaftShaderMat(new THREE.Color('#fff5d6'), 0.14);
    const sharedRibbonRayMat = makeShaftShaderMat(new THREE.Color('#fff5d6'), 0.08);
    const sharedGroundPoolMat = makePoolShaderMat(new THREE.Color('#fff7de'), 0.16);
    const shaftMaterials: THREE.ShaderMaterial[] = [];

    const sharedDustMat = new THREE.PointsMaterial({
      color: '#fffbeb',
      size: 0.11,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const dustGeos: THREE.BufferGeometry[] = [];
    const clearLightRays = () => {
      while (lightRaysGroup.children.length > 0) {
        lightRaysGroup.remove(lightRaysGroup.children[0]);
      }
      while (dustGeos.length > 0) {
        dustGeos.pop()?.dispose();
      }
      while (shaftMaterials.length > 0) {
        shaftMaterials.pop()?.dispose();
      }
    };

    const syncLightRayTime = (t: number) => {
      sharedLightRayMat.uniforms.uTime.value = t;
      sharedRibbonRayMat.uniforms.uTime.value = t;
      for (let i = 0; i < shaftMaterials.length; i++) {
        const m = shaftMaterials[i];
        if (m.uniforms.uTime) m.uniforms.uTime.value = t;
      }
    };

    let lastLightRayAnchor = new THREE.Vector3(Infinity, Infinity, Infinity);
    let lastLightRaySun = new THREE.Vector3(0, 1, 0);
    let lastGodRayCfgSig = '';
    const _rayDirVec = new THREE.Vector3();
    const _rayOrigin = new THREE.Vector3();
    const _rayProbePos = new THREE.Vector3();
    const _rayRight = new THREE.Vector3();
    const _rayUp = new THREE.Vector3();
    const _rayUpAxis = new THREE.Vector3(0, 1, 0);
    const _rayColor = new THREE.Color();
    const _rayWarmWhite = new THREE.Color('#fffbeb');
    const _rayToSource = new THREE.Vector3();
    const _rayDownVec = new THREE.Vector3();
    const lightRayCaster = new THREE.Raycaster();
    lightRayCaster.layers.set(1);

    const isGlassSceneObj = (o: SceneObject | undefined): boolean => {
      if (!o || isWaterObject(o)) return false;
      return (
        o.textureId === 'glass' ||
        o.surfacePreset === 'glass' ||
        (o.material.opacity < 0.9 && o.material.metalness < 0.35 && o.material.roughness < 0.45)
      );
    };

    let sceneObjById = new Map<string, SceneObject>();
    let cachedHasMetal = false;
    let cachedHasWater = false;
    let cachedHasGlass = false;
    let cachedHasEffects = false;
    let lastBakedEnvSig = '';

    const isReflectiveMetalObj = (o: SceneObject): boolean => {
      if (!o.visible || o.negate || isWaterObject(o) || isGlassSceneObj(o)) return false;
      if (o.material.reflectance !== undefined && o.material.reflectance <= 0.02) return false;
      return (
        o.material.metalness >= 0.28 ||
        o.textureId === 'metal' ||
        o.surfacePreset === 'metal' ||
        (o.material.reflectance !== undefined && o.material.reflectance >= 0.6 && o.material.roughness <= 0.45)
      );
    };

    const hasReflectiveWorldParts = (): boolean => cachedHasMetal || cachedHasWater || cachedHasGlass;

    const bindBakedReflectionEnv = (envTex: THREE.Texture | null) => {
      worldGroup.traverse((node) => {
        if (!(node as THREE.Mesh).isMesh) return;
        const m = node as THREE.Mesh;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (let i = 0; i < mats.length; i++) {
          const std = mats[i] as THREE.MeshStandardMaterial;
          if (!std) continue;
          if (std.userData?.noReflection) {
            if (std.envMap !== null) {
              std.envMap = null;
              std.envMapIntensity = 0;
              std.needsUpdate = true;
            }
          } else if (std.userData?.usesBakedReflection && std.envMap !== envTex) {
            std.envMap = envTex;
            std.needsUpdate = true;
          }
        }
      });
    };

    // Shadow-projected Colored Glass / Cup Caustics:
    // Casts a surface-hugging colored light strip away from the directional light matching shadow angle & reach,
    // fading smoothly over distance from bright base caustics out to transparent tip.
    const glassCausticsGroup = new THREE.Group();
    glassCausticsGroup.name = 'korabox_glass_caustics';
    scene.add(glassCausticsGroup);
    const glassCausticMaterials: THREE.ShaderMaterial[] = [];
    const glassCausticGeos: THREE.BufferGeometry[] = [];
    let lastGlassDynTickMs = -999;

    const clearGlassCaustics = () => {
      while (glassCausticsGroup.children.length > 0) {
        glassCausticsGroup.remove(glassCausticsGroup.children[0]);
      }
      while (glassCausticGeos.length > 0) {
        glassCausticGeos.pop()?.dispose();
      }
      while (glassCausticMaterials.length > 0) {
        glassCausticMaterials.pop()?.dispose();
      }
    };

    const makeGlassCausticShaderMat = (
      glassColor: THREE.Color,
      strength: number,
      roundShape: boolean,
      seed: number
    ) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
        uniforms: {
          uColor: { value: glassColor.clone() },
          uStrength: { value: strength },
          uRound: { value: roundShape ? 1.0 : 0.0 },
          uSeed: { value: seed },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uStrength;
          uniform float uRound;
          uniform float uSeed;
          varying vec2 vUv;

          void main() {
            // Plane UV has vUv.y = 0 at glass base -> vUv.y = 1 at shadow tip
            float t = clamp(vUv.y, 0.0, 1.0);
            float u = (vUv.x - 0.5) * 2.0;

            float latSpan = uRound > 0.5
              ? mix(0.84, 0.94, smoothstep(0.0, 0.65, t)) * mix(1.0, 0.78, smoothstep(0.68, 1.0, t))
              : mix(0.92, 0.98, t);
            float distX = abs(u) / max(0.05, latSpan);
            float latMask = 1.0 - smoothstep(0.64, 1.0, distX);

            float tipT = max(0.0, (t - 0.70) / 0.30);
            float tipCurve = uRound > 0.5
              ? 1.0 - smoothstep(0.55, 1.0, length(vec2(u * 0.92, tipT)))
              : 1.0 - smoothstep(0.0, 1.0, tipT);
            float shapeMask = latMask * (t < 0.70 ? 1.0 : mix(tipCurve, 1.0, (1.0 - tipT) * 0.45));

            // Smooth distance falloff matching cast shadow length (bright near base, fades cleanly toward tip)
            float lengthFade = pow(smoothstep(1.0, 0.015, t), 1.32);
            float baseJoin = smoothstep(0.0, 0.03, t);

            // Refractive caustic ribbons & center lens glow
            float ribA = pow(0.5 + 0.5 * cos(u * 7.8 + uSeed * 6.283 + t * 2.6), 2.4);
            float ribB = pow(0.5 + 0.5 * cos(u * 14.5 - t * 4.2 + uSeed * 3.7), 3.0);
            float centerCore = exp(-u * u * 3.4) * smoothstep(0.92, 0.02, t);
            float rimBand = smoothstep(0.54, 0.84, distX) * (1.0 - smoothstep(0.84, 1.0, distX));
            float causticBoost = ribA * 0.32 + ribB * 0.20 + centerCore * 0.58;

            float cMax = max(uColor.r, max(uColor.g, uColor.b));
            float cMin = min(uColor.r, min(uColor.g, uColor.b));
            float sat = cMax - cMin;

            vec3 tinted = mix(uColor, min(vec3(1.0), uColor * 1.35 + vec3(0.24)), causticBoost * 0.55);
            // Subtle darker refractive edge around curved clear/colored glass cups
            tinted = mix(tinted, uColor * 0.52, rimBand * 0.28 * uRound);
            vec3 clearCaustic = mix(vec3(0.76, 0.81, 0.88), vec3(1.0, 0.99, 0.97), clamp(centerCore * 0.9 + causticBoost * 0.65, 0.0, 1.0));
            vec3 outCol = mix(clearCaustic, tinted, smoothstep(0.03, 0.18, sat));

            float bodyAlpha = shapeMask * lengthFade * baseJoin * (0.58 + causticBoost * 0.42 + rimBand * 0.14);
            float finalAlpha = clamp(bodyAlpha * uStrength, 0.0, 0.78);
            if (finalAlpha <= 0.004) discard;
            gl_FragColor = vec4(outCol, finalAlpha);
          }
        `,
      });

    const resolveRayHitId = (hit: THREE.Intersection): string | null => {
      if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
        const key = hit.object.userData.instancedKey as string;
        const info = instancedInfoMap.get(key);
        return info?.instanceIds[hit.instanceId] ?? null;
      }
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        const id = cur.userData?.objectId as string | undefined;
        if (id) return id;
        cur = cur.parent;
      }
      return null;
    };

    // Trace a ray toward light source: ignores glass & non-shadow-casting parts as blockers, accumulates glass tint
    const traceRayWithGlass = (
      origin: THREE.Vector3,
      dir: THREE.Vector3,
      maxDist: number,
      targets: THREE.Object3D[] = solidRaycastTargets
    ): { blocked: boolean; hitDist: number; glassTint: THREE.Color | null } => {
      lightRayCaster.near = 0.15;
      lightRayCaster.far = maxDist;
      lightRayCaster.set(origin, dir);
      const hits = lightRayCaster.intersectObjects(targets, true);
      let glassTint: THREE.Color | null = null;
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        const hitId = resolveRayHitId(h);
        if (!hitId) return { blocked: true, hitDist: h.distance, glassTint };
        const obj = sceneObjById.get(hitId);
        if (isGlassSceneObj(obj) && obj) {
          const gc = new THREE.Color(obj.material.color);
          if (!glassTint) glassTint = gc;
          else glassTint.multiply(gc);
          continue; // Light passes straight through glass!
        }
        if (obj && obj.castShadow === false) {
          continue; // Non-shadow-casting object never blocks light/casts shadows!
        }
        return { blocked: true, hitDist: h.distance, glassTint };
      }
      return { blocked: false, hitDist: maxDist, glassTint };
    };

    const _gcBox = new THREE.Box3();
    const _gcSize = new THREE.Vector3();
    const _gcCenter = new THREE.Vector3();
    const _gcProjDir = new THREE.Vector3();
    const _gcRightDir = new THREE.Vector3();
    const _gcRayOrigin = new THREE.Vector3();
    const _gcLightDir = new THREE.Vector3();
    const _gcDown = new THREE.Vector3(0, -1, 0);

    const rebuildGlassCaustics = () => {
      clearGlassCaustics();
      if (isSoftwareGl || maxFpsRef.current || solidRaycastTargets.length === 0) {
        glassCausticsGroup.visible = false;
        return;
      }
      const resolved = resolveLightingFromSettings(lightingRef.current);
      if (!resolved.shadowEnabled) {
        glassCausticsGroup.visible = false;
        return;
      }
      const sunDir = computeSunDirection(resolved.clockTime, resolved.sunAzimuth);
      const curObjs = objectsRef.current;
      const activeLights = curObjs.filter(
        (o) => o.type === 'light' && o.visible !== false && (o.lightIntensity ?? 0) > 0.25
      );
      const rayCaster = new THREE.Raycaster();
      rayCaster.layers.set(1);

      const sampleSolidGround = (px: number, py: number, pz: number, maxDrop = 34): { y: number; normal: THREE.Vector3 } | null => {
        rayCaster.near = 0.02;
        rayCaster.far = maxDrop;
        rayCaster.set(_gcRayOrigin.set(px, py, pz), _gcDown);
        const hits = rayCaster.intersectObjects(solidRaycastTargets, true);
        for (let i = 0; i < hits.length; i++) {
          const h = hits[i];
          const id = resolveRayHitId(h);
          const o = id ? curObjs.find((x) => x.id === id) : undefined;
          if (!o || isGlassSceneObj(o) || isWaterObject(o)) continue;
          const n = h.face
            ? h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize()
            : new THREE.Vector3(0, 1, 0);
          return { y: h.point.y, normal: n };
        }
        return null;
      };

      let spawnedCount = 0;
      for (let i = 0; i < curObjs.length; i++) {
        const g = curObjs[i];
        if (!g.visible || g.negate || !isGlassSceneObj(g)) continue;

        const grp = objectMap.get(g.id);
        if (grp) {
          grp.updateMatrixWorld(true);
          _gcBox.setFromObject(grp);
        } else {
          const hx = Math.abs(g.scale[0]) * 0.5;
          const hy = Math.abs(g.scale[1]) * 0.5;
          const hz = Math.abs(g.scale[2]) * 0.5;
          _gcBox.min.set(g.position[0] - hx, g.position[1] - hy, g.position[2] - hz);
          _gcBox.max.set(g.position[0] + hx, g.position[1] + hy, g.position[2] + hz);
        }
        if (_gcBox.isEmpty()) continue;

        _gcBox.getSize(_gcSize);
        _gcBox.getCenter(_gcCenter);
        const minY = _gcBox.min.y;
        const maxY = _gcBox.max.y;
        const glassH = Math.max(0.2, maxY - minY);

        // Determine active shadow-casting light hitting this glass object (sun primary, indoor light fallback)
        let lightStrength = 0;
        let usingSun = false;
        if (sunDir.y > 0.05 && resolved.brightness > 0.1) {
          const topProbe = _gcRayOrigin.set(_gcCenter.x, minY + glassH * 0.72, _gcCenter.z);
          const sunTrace = traceRayWithGlass(topProbe, sunDir, 48, shadowCasterRaycastTargets);
          if (!sunTrace.blocked) {
            _gcLightDir.copy(sunDir);
            lightStrength = Math.min(1.0, 0.52 + resolved.brightness * 0.22);
            usingSun = true;
          }
        }
        if (!usingSun && activeLights.length > 0) {
          let bestScore = 0;
          for (let li = 0; li < activeLights.length; li++) {
            const lo = activeLights[li];
            const dx = lo.position[0] - _gcCenter.x;
            const dy = lo.position[1] - _gcCenter.y;
            const dz = lo.position[2] - _gcCenter.z;
            if (dy <= 0.12) continue;
            const dist = Math.hypot(dx, dy, dz);
            const rng = Math.max(4, lo.lightRange || 26);
            if (dist >= rng || dist < 0.25) continue;
            const att = Math.max(0, 1 - dist / rng);
            const score = (lo.lightIntensity ?? 1) * att * att;
            if (score <= bestScore) continue;
            const dirCandidate = new THREE.Vector3(dx / dist, dy / dist, dz / dist);
            const tr = traceRayWithGlass(
              _gcRayOrigin.set(_gcCenter.x, minY + glassH * 0.65, _gcCenter.z),
              dirCandidate,
              Math.max(0.2, dist - 0.35),
              shadowCasterRaycastTargets
            );
            if (!tr.blocked) {
              bestScore = score;
              _gcLightDir.copy(dirCandidate);
              lightStrength = Math.min(0.95, 0.35 + Math.sqrt(score) * 0.16);
            }
          }
        }
        if (lightStrength <= 0.05 || _gcLightDir.y <= 0.05) continue;

        const horizLen = Math.hypot(_gcLightDir.x, _gcLightDir.z);
        if (horizLen > 0.001) {
          _gcProjDir.set(-_gcLightDir.x / horizLen, 0, -_gcLightDir.z / horizLen);
        } else {
          _gcProjDir.set(0, 0, 1);
        }
        _gcRightDir.set(-_gcProjDir.z, 0, _gcProjDir.x);

        const horizSlope = Math.min(5.2, horizLen / Math.max(0.18, _gcLightDir.y));
        // Find receiving surface directly under the glass (or along its ray path if overhanging)
        const baseStartGround = sampleSolidGround(_gcCenter.x, minY + 0.15, _gcCenter.z, 26);
        const midSlopeOffset = Math.max(0.2, (_gcCenter.y - minY + glassH * 0.5) * horizSlope);
        const midFallbackGround = !baseStartGround
          ? sampleSolidGround(
              _gcCenter.x + _gcProjDir.x * midSlopeOffset,
              minY + 0.25,
              _gcCenter.z + _gcProjDir.z * midSlopeOffset,
              32
            )
          : null;
        const startGround = baseStartGround || midFallbackGround;
        if (!startGround) continue;

        const recvY = startGround.y;
        const baseDrop = Math.max(0, minY - recvY);
        const topDrop = Math.max(glassH, maxY - recvY);
        if (baseDrop > 26) continue;

        const isRoundGlass =
          g.type === 'cylinder' || g.type === 'sphere' || g.type === 'cone' || g.type === 'torus';
        const yaw = g.rotation[1] || 0;
        const axisXx = Math.cos(yaw);
        const axisXz = -Math.sin(yaw);
        const axisZx = Math.sin(yaw);
        const axisZz = Math.cos(yaw);
        const sx = Math.abs(g.scale[0]);
        const sz = Math.abs(g.scale[2]);
        const latWidth = isRoundGlass
          ? Math.max(sx, sz) * 1.06
          : Math.max(
              0.25,
              Math.abs(_gcRightDir.x * axisXx + _gcRightDir.z * axisXz) * sx +
                Math.abs(_gcRightDir.x * axisZx + _gcRightDir.z * axisZz) * sz
            );
        const footDepth = isRoundGlass
          ? Math.max(sx, sz) * 0.42
          : Math.max(
              0.2,
              Math.abs(_gcProjDir.x * axisXx + _gcProjDir.z * axisXz) * sx +
                Math.abs(_gcProjDir.x * axisZx + _gcProjDir.z * axisZz) * sz
            );

        const startDist = baseDrop * horizSlope;
        const endDist = topDrop * horizSlope;
        let projLen = Math.max(latWidth * 0.72, endDist - startDist) + footDepth * 0.55;
        projLen = Math.min(24, projLen);

        const startX = _gcCenter.x + _gcProjDir.x * Math.max(0, startDist - footDepth * 0.12);
        const startZ = _gcCenter.z + _gcProjDir.z * Math.max(0, startDist - footDepth * 0.12);

        // Clamp against any solid opaque wall blocking the glass light path
        const wallTrace = traceRayWithGlass(
          _gcRayOrigin.set(startX, recvY + 0.35, startZ),
          _gcProjDir,
          projLen,
          shadowCasterRaycastTargets
        );
        if (wallTrace.blocked) {
          projLen = Math.max(0.25, wallTrace.hitDist + 0.08);
        }

        // Sample receiving surface height along projection so light does not float off table/platform edges
        const segsZ = 8;
        let validLen = projLen;
        for (let sIdx = 1; sIdx <= segsZ; sIdx++) {
          const frac = sIdx / segsZ;
          const sxPos = startX + _gcProjDir.x * (projLen * frac);
          const szPos = startZ + _gcProjDir.z * (projLen * frac);
          const gSample = sampleSolidGround(sxPos, recvY + 0.9, szPos, 1.45);
          if (!gSample || recvY - gSample.y > 0.38) {
            validLen = Math.max(0.22, projLen * ((sIdx - 0.35) / segsZ));
            break;
          }
        }
        projLen = validLen;

        // Build plane whose UV.y=0 starts at base edge and UV.y=1 ends at far tip
        const stripGeo = new THREE.PlaneGeometry(latWidth, projLen, 1, segsZ);
        const posAttr = stripGeo.attributes.position as THREE.BufferAttribute;
        const uvAttr = stripGeo.attributes.uv as THREE.BufferAttribute;
        for (let vi = 0; vi < posAttr.count; vi++) {
          const lx = posAttr.getX(vi);
          const ly = posAttr.getY(vi); // [-projLen/2 .. +projLen/2]
          const distFromStart = ly + projLen * 0.5; // [0 .. projLen]
          const tNorm = projLen > 0.001 ? distFromStart / projLen : 0;
          uvAttr.setY(vi, tNorm);
          const wx = startX + _gcProjDir.x * distFromStart + _gcRightDir.x * lx;
          const wz = startZ + _gcProjDir.z * distFromStart + _gcRightDir.z * lx;
          const rowHit = sampleSolidGround(wx, recvY + 0.85, wz, 1.35);
          const wy = rowHit ? rowHit.y + 0.024 : recvY + 0.024;
          posAttr.setXYZ(vi, wx, wy, wz);
        }
        posAttr.needsUpdate = true;
        uvAttr.needsUpdate = true;
        stripGeo.computeVertexNormals();
        stripGeo.computeBoundingSphere();

        const gCol = new THREE.Color(g.material.color);
        const clarity = THREE.MathUtils.clamp(1.12 - g.material.opacity * 0.55, 0.38, 0.95);
        const mat = makeGlassCausticShaderMat(
          gCol,
          Math.min(0.82, lightStrength * clarity),
          isRoundGlass,
          ((i * 17 + Math.round(Math.abs(g.position[0] + g.position[2]) * 7)) % 97) / 97
        );
        glassCausticGeos.push(stripGeo);
        glassCausticMaterials.push(mat);

        const causticMesh = new THREE.Mesh(stripGeo, mat);
        causticMesh.castShadow = false;
        causticMesh.receiveShadow = false;
        causticMesh.renderOrder = 1;
        causticMesh.raycast = () => {};
        glassCausticsGroup.add(causticMesh);
        spawnedCount += 1;
      }
      glassCausticsGroup.visible = spawnedCount > 0;
    };

    const addShapedVolumetricShaft = (
      openingPos: THREE.Vector3,
      dirTowardDark: THREE.Vector3,
      maxLen: number,
      widthX: number,
      widthZ: number,
      shape: 'rect' | 'tri' | 'cone',
      tintColor: THREE.Color,
      opacity: number,
      poolOpacity: number,
      includeDust: boolean,
      seed: number
    ) => {
      // Clamp shaft length strictly to first solid non-glass surface so it never pokes out the other side!
      const forwardTrace = traceRayWithGlass(openingPos, dirTowardDark, maxLen);
      const beamLen = Math.max(1.8, Math.min(maxLen, forwardTrace.hitDist));

      const shaftMat = makeShaftShaderMat(tintColor, opacity);
      shaftMaterials.push(shaftMat);

      // Start STRICTLY at openingPos and project strictly FORWARD along dirTowardDark (zero back-bleed!)
      const centerPos = openingPos.clone().addScaledVector(dirTowardDark, beamLen * 0.5);
      const geo =
        shape === 'tri'
          ? sharedTriShaftGeo
          : shape === 'rect'
          ? sharedRectShaftGeo
          : sharedShaftConeGeo;
      const mesh = new THREE.Mesh(geo, shaftMat);
      mesh.position.copy(centerPos);
      _rayToSource.copy(dirTowardDark).negate();
      mesh.quaternion.setFromUnitVectors(_rayUpAxis, _rayToSource);
      // Scale X/Z to match the actual opening width/height gently expanding like a real light trapezoid
      const spreadX = Math.max(0.55, widthX * 1.18);
      const spreadZ = Math.max(0.55, widthZ * 1.18);
      mesh.scale.set(spreadX, beamLen, spreadZ);
      mesh.renderOrder = 2;
      mesh.raycast = () => {};
      lightRaysGroup.add(mesh);

      // Crisp tinted ground splash / light pool on landing surface (matching stained glass color if passing through glass!)
      if (forwardTrace.blocked && forwardTrace.hitDist >= 0.8 && forwardTrace.hitDist <= maxLen + 0.5) {
        lightRayCaster.near = 0.15;
        lightRayCaster.far = beamLen + 1.0;
        lightRayCaster.set(openingPos, dirTowardDark);
        const landHits = lightRayCaster.intersectObjects(solidRaycastTargets, true);
        const solidHit = landHits.find((lh) => {
          const id = resolveRayHitId(lh);
          const o = id ? objectsRef.current.find((x) => x.id === id) : undefined;
          return !isGlassSceneObj(o);
        });
        if (solidHit) {
          const pMat = makePoolShaderMat(tintColor, poolOpacity);
          shaftMaterials.push(pMat);
          const pool = new THREE.Mesh(sharedGroundPoolGeo, pMat);
          pool.position.copy(solidHit.point);
          if (solidHit.face) {
            const n = solidHit.face.normal.clone().transformDirection(solidHit.object.matrixWorld).normalize();
            pool.position.addScaledVector(n, 0.035);
            pool.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
          } else {
            pool.position.y += 0.035;
            pool.rotation.x = -Math.PI * 0.5;
          }
          pool.scale.set(spreadX * 1.55, spreadZ * 1.55, 1);
          pool.renderOrder = 2;
          pool.raycast = () => {};
          lightRaysGroup.add(pool);
        }
      }

      if (includeDust) {
        const count = 10;
        const pos = new Float32Array(count * 3);
        let s = seed * 9301 + 49297;
        const rand = () => {
          s = (s * 9301 + 49297) % 233280;
          return s / 233280;
        };
        const uAxis = Math.abs(dirTowardDark.x) > 0.85 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
        const basisR = new THREE.Vector3().crossVectors(dirTowardDark, uAxis).normalize();
        const basisU = new THREE.Vector3().crossVectors(dirTowardDark, basisR).normalize();
        for (let i = 0; i < count; i++) {
          const t = rand();
          const p = openingPos
            .clone()
            .addScaledVector(dirTowardDark, t * beamLen * 0.88)
            .addScaledVector(basisR, (rand() - 0.5) * spreadX * (0.4 + t * 0.7))
            .addScaledVector(basisU, (rand() - 0.5) * spreadZ * (0.4 + t * 0.7));
          pos[i * 3] = p.x;
          pos[i * 3 + 1] = p.y;
          pos[i * 3 + 2] = p.z;
        }
        const dGeo = new THREE.BufferGeometry();
        dGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        dustGeos.push(dGeo);
        const pts = new THREE.Points(dGeo, sharedDustMat);
        pts.renderOrder = 3;
        pts.raycast = () => {};
        lightRaysGroup.add(pts);
      }
    };

    const rebuildLightRays = (_anchorX: number, _anchorY: number, _anchorZ: number, _force = false) => {
      // Automatic procedural god rays / dust motes disabled so creators author light beams manually.
      clearLightRays();
      lightRaysGroup.visible = false;
    };

    // Procedural environment IBL + dynamic Realistic sky/ground-bounce PMREM & CubeCamera reflections
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
    }
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    pmremGenerator.compileCubemapShader();

    const envBounceScene = new THREE.Scene();
    const envSkyGeo = new THREE.SphereGeometry(32, 24, 16);
    const envSkyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color('#2563eb') },
        uHorizon: { value: new THREE.Color('#bae6fd') },
        uBottom: { value: new THREE.Color('#64748b') },
        uSunCol: { value: new THREE.Color('#fff8ec') },
        uSunDir: { value: new THREE.Vector3(0.45, 0.78, 0.42).normalize() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uBottom;
        uniform vec3 uSunCol;
        uniform vec3 uSunDir;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = h >= 0.0
            ? mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55))
            : mix(uHorizon, uBottom, pow(clamp(-h, 0.0, 1.0), 0.65));
          float sunAlign = max(0.0, dot(d, normalize(uSunDir)));
          col += uSunCol * (pow(sunAlign, 48.0) * 3.8 + pow(sunAlign, 5.0) * 0.48);
          // Broad atmospheric scatter lobe opposite the sun (horizon glow & skylight reflection streaks)
          float antiSun = max(0.0, dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(-uSunDir.x, 0.0, -uSunDir.z))));
          col += mix(uHorizon, uSunCol, 0.35) * pow(antiSun, 3.0) * smoothstep(0.65, -0.1, abs(h)) * 0.42;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const envSkyMesh = new THREE.Mesh(envSkyGeo, envSkyMat);
    envBounceScene.add(envSkyMesh);

    const envBounceFloorGeo = new THREE.CircleGeometry(24, 24);
    const envBounceFloorMat = new THREE.MeshBasicMaterial({ color: '#475569' });
    const envBounceFloor = new THREE.Mesh(envBounceFloorGeo, envBounceFloorMat);
    envBounceFloor.rotation.x = -Math.PI / 2;
    envBounceFloor.position.y = -8;
    envBounceScene.add(envBounceFloor);

    const roomEnvScene = new RoomEnvironment();
    let skyEnvTarget: THREE.WebGLRenderTarget = pmremGenerator.fromScene(roomEnvScene, 0.04);
    let activeEnvTarget: THREE.WebGLRenderTarget | null = null;
    scene.environment = skyEnvTarget.texture;

    const cubeReflectionRT = !isSoftwareGl
      ? new THREE.WebGLCubeRenderTarget(128, {
          type: THREE.UnsignedByteType,
          generateMipmaps: true,
          minFilter: THREE.LinearMipmapLinearFilter,
        })
      : null;
    const cubeReflectionCam = cubeReflectionRT ? new THREE.CubeCamera(0.35, 220, cubeReflectionRT) : null;
    let lastCubeEnvCaptureMs = -9999;
    let cubeEnvDirty = true;
    const lastCubeEnvPos = new THREE.Vector3(Infinity, Infinity, Infinity);

    const camera = new THREE.PerspectiveCamera(
      55,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      450
    );
    camera.position.set(16, 13, 22);

    // 3-point lighting rig + subtle sky/ground bounce scatter fill
    const hemiLight = new THREE.HemisphereLight('#bfdbfe', '#334155', 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff7ed', 2.1);
    keyLight.position.set(18, 28, 16);
    keyLight.castShadow = !isSoftwareGl && lightingRef.current.shadowEnabled;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 90;
    const d = 18;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.00045;
    keyLight.shadow.normalBias = 0.032;
    keyLight.shadow.radius = 1.15;
    scene.add(keyLight);

    const _snapTarget = new THREE.Vector3();
    const _worldBounds = new THREE.Box3();
    const _cachedWorldBounds = new THREE.Box3();
    const _worldCenter = new THREE.Vector3();
    const _worldSize = new THREE.Vector3();
    const _sunDirScratch = new THREE.Vector3();
    const _sunDirAdaptScratch = new THREE.Vector3();
    const _tmpHiddenVolRays: THREE.Object3D[] = [];
    const _tmpShownLightCores: THREE.Object3D[] = [];
    const _tmpPrevCasterStates: Array<{ obj: THREE.Object3D; cast: boolean }> = [];
    const _hitNormalMat = new THREE.Matrix3();
    const _hitNormalVec = new THREE.Vector3();
    const _climbPush = new THREE.Vector3();
    const _pushBody = new THREE.Vector3();
    const _dynPush = new THREE.Vector3();
    const _stepGroundNormal = new THREE.Vector3(0, 1, 0);
    const _trussTopMat = new THREE.Matrix3();
    const _trussTopNorm = new THREE.Vector3();
    const _trussLocalO = new THREE.Vector3();
    const _trussLocalP1 = new THREE.Vector3();
    const _groundSupports: Array<{ y: number; obj: SceneObject; nx: number; ny: number; nz: number }> = [];
    const _ceilRectLocal: Array<[number, number]> = [
      [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0],
    ];
    const _cornerOffsets: Array<[number, number]> = [
      [0, 0], [0, 0], [0, 0], [0, 0],
    ];
    const _studioForward = new THREE.Vector3();
    const _studioRight = new THREE.Vector3();
    const _studioUp = new THREE.Vector3(0, 1, 0);
    const _studioDelta = new THREE.Vector3();
    const _sortedNpcTracks = new WeakMap<AnimationClip['keyframes'], Map<string, AnimationClip['keyframes']>>();
    let cachedResolvedLighting = resolveLightingFromSettings(lightingRef.current);
    let cachedEffectiveProfile = deriveGraphicsProfile(graphicsLevelRef.current);
    let lastSkyEnvSig = '';
    let lastKeyLightTx = NaN;
    let lastKeyLightTy = NaN;
    let lastKeyLightTz = NaN;
    let lastKeyLightSpan = NaN;
    let lastKeyLightSunX = NaN;
    let lastKeyLightSunY = NaN;
    let lastKeyLightSunZ = NaN;
    // Creator-placed Eye Adaptation Zone state (replaces automatic shadow-ray eye adaptation)
    let scatterBloomSurge = 0.0;
    let scatterBloomTarget = 0.0;
    let scatterBloomHoldTimer = 0.0;
    let baseCanvasFilter = '';
    let lastAppliedFilter = '';
    const _scatBaseCol = new THREE.Color();
    const _scatSunCol = new THREE.Color();
    const _eaLocalPos = new THREE.Vector3();
    const _eaLocalVel = new THREE.Vector3();
    const _eaInvQuat = new THREE.Quaternion();
    const _eaEuler = new THREE.Euler();
    const eyeAdaptCooldowns = new Map<string, number>();
    const eyeAdaptInside = new Map<string, boolean>();
    const eyeAdaptFiredOnce = new Set<string>();
    let lastPassedLightSec = -999;
    let eyeAdaptActive = false;
    let eyeAdaptElapsed = 0;
    let eyeAdaptDuration = 2.0;
    let eyeAdaptBlurMax = 0;
    let eyeAdaptBloomMax = 0;
    let eyeAdaptAffectBlur = false;
    let eyeAdaptAffectBloom = false;
    let eyeAdaptAffectKeyLight = false;
    let eyeAdaptEnv = 0;

    const resetEyeAdaptState = () => {
      eyeAdaptCooldowns.clear();
      eyeAdaptInside.clear();
      eyeAdaptFiredOnce.clear();
      lastPassedLightSec = -999;
      eyeAdaptActive = false;
      eyeAdaptElapsed = 0;
      eyeAdaptEnv = 0;
      scatterBloomSurge = 0;
      scatterBloomTarget = 0;
      scatterBloomHoldTimer = 0;
      lastAppliedFilter = baseCanvasFilter;
      renderer.domElement.style.filter = baseCanvasFilter;
    };

    const updateKeyLightForTarget = (tx: number, ty: number, tz: number): boolean => {
      const resolvedNow = cachedResolvedLighting;
      const sunDirNow = computeSunDirection(resolvedNow.clockTime, resolvedNow.sunAzimuth, _sunDirScratch);
      const isMaxGraphics = graphicsLevelRef.current >= 9;
      const bakeEditFullMap =
        !isPlayingRef.current && isMaxGraphics && lightingRef.current.bakeStaticLights === true;

      if (bakeEditFullMap) {
        // Edit mode static baking at Max Graphics: cover cached map bounds
        if (_cachedWorldBounds.isEmpty()) {
          _worldBounds.min.set(-24, -2, -24);
          _worldBounds.max.set(24, 16, 24);
        } else {
          _worldBounds.copy(_cachedWorldBounds);
        }
        _worldBounds.getCenter(_worldCenter);
        _worldBounds.getSize(_worldSize);
        const span = Math.max(36, Math.min(92, Math.hypot(_worldSize.x, _worldSize.y, _worldSize.z) * 0.62 + 8));
        if (
          lastKeyLightTx === _worldCenter.x &&
          lastKeyLightTy === _worldCenter.y &&
          lastKeyLightTz === _worldCenter.z &&
          lastKeyLightSpan === span &&
          Math.abs(lastKeyLightSunX - sunDirNow.x) < 1e-4 &&
          Math.abs(lastKeyLightSunY - sunDirNow.y) < 1e-4 &&
          Math.abs(lastKeyLightSunZ - sunDirNow.z) < 1e-4
        ) {
          return false;
        }
        lastKeyLightTx = _worldCenter.x;
        lastKeyLightTy = _worldCenter.y;
        lastKeyLightTz = _worldCenter.z;
        lastKeyLightSpan = span;
        lastKeyLightSunX = sunDirNow.x;
        lastKeyLightSunY = sunDirNow.y;
        lastKeyLightSunZ = sunDirNow.z;

        keyLight.shadow.camera.left = -span;
        keyLight.shadow.camera.right = span;
        keyLight.shadow.camera.top = span;
        keyLight.shadow.camera.bottom = -span;
        const maxTexelWorld = (span * 2) / Math.max(256, keyLight.shadow.mapSize.width);
        keyLight.shadow.normalBias = Math.max(0.016, Math.min(0.045, maxTexelWorld * 0.85));
        const camDist = Math.max(75, span * 1.9);
        keyLight.target.position.copy(_worldCenter);
        if (!keyLight.target.parent) scene.add(keyLight.target);
        keyLight.target.updateMatrixWorld();
        keyLight.position.copy(sunDirNow).multiplyScalar(camDist).add(_worldCenter);
        keyLight.shadow.camera.near = 1;
        keyLight.shadow.camera.far = camDist * 2.5;
        keyLight.shadow.camera.updateProjectionMatrix();
        return true;
      }

      const focusSharp = focusSharpnessRef.current;
      const profileNow = deriveGraphicsProfile(graphicsLevelRef.current);
      const maxTexNow = Math.min(4096, renderer.capabilities.maxTextureSize || 2048);
      const shadowCfg = computePlayerShadowConfig({
        graphicsLevel: graphicsLevelRef.current,
        focusSharp,
        baseShadowDistance: resolvedNow.shadowDistance || 42,
        resolvedMapResolution: resolvedNow.shadowMapResolution || profileNow.shadowMapSize || 2048,
        profileMapSize: profileNow.shadowMapSize,
        maxTextureSize: maxTexNow,
        bakeOn: lightingRef.current.bakeStaticLights === true,
        isRealMode: resolvedNow.mode === 'realistic',
        manualSharpness: playerShadowSharpnessRef.current,
      });
      const sDist = shadowCfg.frustumHalfSpan;
      const texelWorld = (sDist * 2) / Math.max(256, keyLight.shadow.mapSize.width);
      // Snap light target to shadow-map texel grid to eliminate shadow edge swimming/gaps
      const snapX = Math.round(tx / texelWorld) * texelWorld;
      const snapY = Math.round(ty / texelWorld) * texelWorld;
      const snapZ = Math.round(tz / texelWorld) * texelWorld;
      if (
        lastKeyLightTx === snapX &&
        lastKeyLightTy === snapY &&
        lastKeyLightTz === snapZ &&
        lastKeyLightSpan === sDist &&
        Math.abs(lastKeyLightSunX - sunDirNow.x) < 1e-4 &&
        Math.abs(lastKeyLightSunY - sunDirNow.y) < 1e-4 &&
        Math.abs(lastKeyLightSunZ - sunDirNow.z) < 1e-4
      ) {
        return false;
      }
      lastKeyLightTx = snapX;
      lastKeyLightTy = snapY;
      lastKeyLightTz = snapZ;
      lastKeyLightSpan = sDist;
      lastKeyLightSunX = sunDirNow.x;
      lastKeyLightSunY = sunDirNow.y;
      lastKeyLightSunZ = sunDirNow.z;

      keyLight.shadow.camera.left = -sDist;
      keyLight.shadow.camera.right = sDist;
      keyLight.shadow.camera.top = sDist;
      keyLight.shadow.camera.bottom = -sDist;
      keyLight.shadow.normalBias = Math.max(0.008, Math.min(0.042, texelWorld * 0.85));
      _snapTarget.set(snapX, snapY, snapZ);
      keyLight.target.position.copy(_snapTarget);
      if (!keyLight.target.parent) scene.add(keyLight.target);
      keyLight.target.updateMatrixWorld();
      const camDist = Math.max(68, sDist * 1.85);
      keyLight.position.copy(sunDirNow).multiplyScalar(camDist).add(_snapTarget);
      // Keep generous depth range so tall walls and roofs always stay inside the shadow map
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = camDist * 2.5;
      keyLight.shadow.camera.updateProjectionMatrix();
      return true;
    };

    const rimLight = new THREE.DirectionalLight('#93c5fd', 0.28);
    rimLight.position.set(-20, 14, -18);
    scene.add(rimLight);

    // Ground diffuse bounce light (lifts underside & shadow-terminator with warm/sky radiosity bounce)
    const bounceLight = new THREE.DirectionalLight('#64748b', 0.0);
    bounceLight.position.set(-12, -14, -12);
    scene.add(bounceLight);

    // Grazing sky scatter directional fill (simulates air/surface forward & specular scatter)
    const scatterLight = new THREE.DirectionalLight('#bae6fd', 0.0);
    scatterLight.position.set(14, 7, -18);
    scene.add(scatterLight);

    // Soft overhead sky RectAreaLight for broad natural reflections on glass, spheres & water
    const skyRectLight = !isSoftwareGl ? new THREE.RectAreaLight('#e0f2fe', 0.0, 26, 26) : null;
    if (skyRectLight) {
      skyRectLight.position.set(0, 18, 0);
      skyRectLight.lookAt(0, 0, 0);
      scene.add(skyRectLight);
    }

    // Subtle editor grid slightly offset below Y=0 to prevent z-fighting
    const gridHelper = new THREE.GridHelper(64, 32, '#475569', '#2b3444');
    gridHelper.position.y = -0.005;
    scene.add(gridHelper);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const studTexture = createBaseplateStudTexture(maxAniso);
    studTexture.userData.shared = true;

    const sharedGeos = {
      box: new THREE.BoxGeometry(1, 1, 1),
      sphere: new THREE.SphereGeometry(0.5, 20, 16),
      cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
      wedge: createWedgeGeometry(),
      corner_wedge: createCornerWedgeGeometry(),
      cone: createConeGeometry(),
      torus: createTorusGeometry(),
      arch: createArchGeometry(),
      stairs: createStairsGeometry(),
      truss: createTrussGeometry(),
    };
    Object.values(sharedGeos).forEach((g) => {
      g.userData.shared = true;
    });

    // Dedicated container for scene objects + instanced batches + baked static floor lights
    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    const instancedGroup = new THREE.Group();
    scene.add(instancedGroup);

    const bakedLightGroup = new THREE.Group();
    scene.add(bakedLightGroup);

    const objectMap = new Map<string, THREE.Group>();
    const instancedInfoMap = new Map<string, { mesh: THREE.InstancedMesh; instanceIds: string[] }>();
    const activeHumanoidAnims = new Map<
      string,
      {
        clipName: string;
        elapsed: number;
        fadeElapsed: number;
        fadeDuration: number;
        prevRotations: Record<string, [number, number, number]>;
      }
    >();

    // Cached shape + CSG colliders rebuilt whenever scene objects change
    let cachedColliders: CachedCollider[] = [];
    const colliderById = new Map<string, CachedCollider>();
    let solidRaycastTargets: THREE.Object3D[] = [];
    let shadowCasterRaycastTargets: THREE.Object3D[] = [];
    const physicsRaycaster = new THREE.Raycaster();
    const downDir = new THREE.Vector3(0, -1, 0);
    const upDir = new THREE.Vector3(0, 1, 0);

    // Selection outline box helpers (primary + secondary for multi-select)
    const selectionHelper = new THREE.BoxHelper(new THREE.Mesh(), 0x38bdf8);
    selectionHelper.visible = false;
    scene.add(selectionHelper);
    const multiSelectionHelpersGroup = new THREE.Group();
    scene.add(multiSelectionHelpersGroup);
    const multiPivot = new THREE.Group();
    multiPivot.userData = { isMultiPivot: true };
    scene.add(multiPivot);
    let isDraggingGizmo = false;
    let multiDragInitialPivotInv = new THREE.Matrix4();
    let multiDragTargets: Array<{
      id: string;
      group: THREE.Group;
      startWorld: THREE.Matrix4;
    }> = [];
    let pendingRebuildAfterDrag = false;
    const draggedIdsSet = new Set<string>();
    let dragBottomOffset = 0.5;
    const _dragBox = new THREE.Box3();
    const _placeDir = new THREE.Vector3();
    const _placeHoriz = new THREE.Vector3();
    const _placeOrigin = new THREE.Vector3();
    const _placeRaycaster = new THREE.Raycaster();
    const _hitNorm = new THREE.Vector3();
    const _screenCenter = new THREE.Vector2(0, 0);

    const resolveHitObjectId = (hit: THREE.Intersection): string => {
      if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
        const key = hit.object.userData?.instancedKey as string | undefined;
        if (key) {
          const info = instancedInfoMap.get(key);
          if (info && info.instanceIds[hit.instanceId]) {
            return info.instanceIds[hit.instanceId];
          }
        }
      }
      return (hit.object.userData?.objectId as string | undefined) || '';
    };

    const findSupportSurfaceY = (
      x: number,
      z: number,
      maxCheckY: number,
      excludeIds?: Set<string>
    ): number => {
      if (solidRaycastTargets.length > 0) {
        _placeRaycaster.set(_placeOrigin.set(x, maxCheckY, z), downDir);
        _placeRaycaster.far = Math.max(24, maxCheckY + 120);
        const hits = _placeRaycaster.intersectObjects(solidRaycastTargets, true);
        for (const h of hits) {
          const hitId = resolveHitObjectId(h);
          if (excludeIds && hitId && excludeIds.has(hitId)) continue;
          if (h.face?.normal) {
            _hitNorm.copy(h.face.normal).transformDirection(h.object.matrixWorld);
            if (_hitNorm.y < 0.18) continue;
          }
          return h.point.y;
        }
      }
      const bp = objectsRef.current.find((o) => o.id === 'baseplate_main' && o.visible !== false);
      return bp ? bp.position[1] + Math.abs(bp.scale[1]) * 0.5 : 0;
    };

    const clearMultiSelectionHelpers = () => {
      while (multiSelectionHelpersGroup.children.length > 0) {
        const helper = multiSelectionHelpersGroup.children[0] as THREE.BoxHelper;
        multiSelectionHelpersGroup.remove(helper);
        helper.dispose();
      }
    };

    // Playable Avatar Rig + contact shadow
    const resolveEffectiveLocalOutfit = (): AvatarOutfitConfig => {
      const cfg = cameraCfgRef.current;
      if (cfg?.allowCustomOutfits === false || !playerOutfitRef.current) {
        return {
          ...DEFAULT_OUTFIT,
          shirtColor: cfg?.defaultShirtColor || DEFAULT_OUTFIT.shirtColor,
        };
      }
      return playerOutfitRef.current;
    };

    let avatar: AvatarRig = createPlayerAvatar(resolveEffectiveLocalOutfit());
    avatar.root.rotation.order = 'YXZ';
    avatar.root.visible = false;
    scene.add(avatar.root);

    let localBubble: BubbleSpriteBundle | null = null;

    syncLocalOutfitRef.current = () => {
      const wasVisible = avatar.root.visible;
      const pos = avatar.root.position.clone();
      const yaw = avatar.root.rotation.y;
      const scaleVal = avatar.root.scale.x;
      if (localBubble) {
        avatar.root.remove(localBubble.group);
      }
      scene.remove(avatar.root);
      disposeObjectGroup(avatar.root);

      avatar = createPlayerAvatar(resolveEffectiveLocalOutfit());
      avatar.root.rotation.order = 'YXZ';
      avatar.root.position.copy(pos);
      avatar.root.rotation.y = yaw;
      avatar.root.scale.setScalar(scaleVal);
      avatar.root.visible = wasVisible;
      if (localBubble) {
        avatar.root.add(localBubble.group);
      }
      scene.add(avatar.root);
    };

    // Remote multiplayer players container
    interface RemoteEntry {
      id: string;
      name: string;
      platform: 'pc' | 'mobile';
      outfitKey: string;
      rig: AvatarRig;
      nameplate: { sprite: THREE.Sprite; tex: THREE.CanvasTexture };
      bubble: BubbleSpriteBundle | null;
      currentPos: THREE.Vector3;
      targetPos: THREE.Vector3;
      currentYaw: number;
      targetYaw: number;
      targetWalkPhase: number;
      lastMoveAt: number;
    }
    const remoteGroup = new THREE.Group();
    scene.add(remoteGroup);
    const remotes = new Map<string, RemoteEntry>();

    // Team Create Studio collaborator 3D camera markers + nameplates + frustum wireframes
    interface StudioCollabRig {
      clientId: string;
      color: string;
      username: string;
      fov: number;
      group: THREE.Group;
      bodyMat: THREE.MeshBasicMaterial;
      frustumLine: THREE.LineSegments;
      frustumMat: THREE.LineBasicMaterial;
      nameSprite: THREE.Sprite;
      nameTex: THREE.CanvasTexture;
      nameMat: THREE.SpriteMaterial;
      targetPos: THREE.Vector3;
      currentPos: THREE.Vector3;
      targetQuat: THREE.Quaternion;
      currentQuat: THREE.Quaternion;
      visible: boolean;
    }
    const studioCollabGroup = new THREE.Group();
    studioCollabGroup.name = 'korabox_studio_collabs';
    scene.add(studioCollabGroup);
    const studioCollabRigs = new Map<string, StudioCollabRig>();
    const studioTestingIds = new Set<string>();
    const _collabEuler = new THREE.Euler(0, 0, 0, 'YXZ');

    const buildFrustumGeometry = (fovDeg: number, depth = 5.5, aspect = 16 / 9): THREE.BufferGeometry => {
      const halfH = Math.tan(THREE.MathUtils.degToRad(Math.max(25, Math.min(100, fovDeg)) * 0.5)) * depth;
      const halfW = halfH * aspect;
      const z = -depth;
      const verts = new Float32Array([
        // 4 rays from camera origin to far corners
        0, 0, 0, -halfW, halfH, z,
        0, 0, 0, halfW, halfH, z,
        0, 0, 0, halfW, -halfH, z,
        0, 0, 0, -halfW, -halfH, z,
        // far viewport frame rectangle
        -halfW, halfH, z, halfW, halfH, z,
        halfW, halfH, z, halfW, -halfH, z,
        halfW, -halfH, z, -halfW, -halfH, z,
        -halfW, -halfH, z, -halfW, halfH, z,
        // tiny top-center notch showing camera "up" orientation
        -halfW * 0.18, halfH, z, 0, halfH * 1.18, z,
        halfW * 0.18, halfH, z, 0, halfH * 1.18, z,
      ]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      return geo;
    };

    const createCollabNameSprite = (username: string, color: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, 256, 64);
        const label = (username || 'Builder').slice(0, 18);
        ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
        const metrics = ctx.measureText(label);
        const padX = 20;
        const boxW = Math.min(248, Math.max(96, metrics.width + padX * 2 + 16));
        const boxH = 44;
        const x = (256 - boxW) * 0.5;
        const y = 10;
        ctx.fillStyle = 'rgba(10, 14, 22, 0.88)';
        ctx.beginPath();
        ctx.roundRect(x, y, boxW, boxH, 22);
        ctx.fill();
        ctx.strokeStyle = color || '#38bdf8';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        // Color indicator dot
        ctx.fillStyle = color || '#38bdf8';
        ctx.beginPath();
        ctx.arc(x + 20, y + boxH * 0.5, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x + 34, y + boxH * 0.5 + 1);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(3.2, 0.8, 1);
      sprite.position.set(0, 1.35, 0);
      sprite.renderOrder = 25;
      sprite.raycast = () => {};
      return { sprite, tex, mat };
    };

    const disposeStudioCollabRig = (entry: StudioCollabRig) => {
      studioCollabGroup.remove(entry.group);
      entry.group.traverse((child) => {
        const mesh = child as THREE.Mesh | THREE.LineSegments;
        if (mesh.geometry) mesh.geometry.dispose();
      });
      entry.bodyMat.dispose();
      entry.frustumMat.dispose();
      entry.nameTex.dispose();
      entry.nameMat.dispose();
    };

    const clearStudioCollabs = () => {
      for (const entry of studioCollabRigs.values()) {
        disposeStudioCollabRig(entry);
      }
      studioCollabRigs.clear();
    };

    const createStudioCollabRig = (c: StudioCollaboratorState): StudioCollabRig => {
      const group = new THREE.Group();
      const color = c.color || '#38bdf8';
      const bodyMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 });
      const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.72), bodyMat);
      camBody.raycast = () => {};
      group.add(camBody);

      const lensGeo = new THREE.ConeGeometry(0.28, 0.42, 4);
      lensGeo.rotateX(Math.PI * 0.5);
      lensGeo.rotateZ(Math.PI * 0.25);
      const lens = new THREE.Mesh(lensGeo, bodyMat);
      lens.position.set(0, 0, -0.52);
      lens.raycast = () => {};
      group.add(lens);

      const fov = c.camera?.fov ?? 60;
      const frustumMat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      const frustumLine = new THREE.LineSegments(buildFrustumGeometry(fov), frustumMat);
      frustumLine.raycast = () => {};
      group.add(frustumLine);

      const name = createCollabNameSprite(c.username, color);
      group.add(name.sprite);

      const initPos = c.camera?.pos
        ? new THREE.Vector3(c.camera.pos[0], c.camera.pos[1], c.camera.pos[2])
        : new THREE.Vector3(0, 6, 12);
      const initQuat = new THREE.Quaternion();
      if (c.camera) {
        _collabEuler.set(c.camera.pitch, c.camera.yaw, 0, 'YXZ');
        initQuat.setFromEuler(_collabEuler);
      }
      group.position.copy(initPos);
      group.quaternion.copy(initQuat);
      // Keep floating name upright above camera world position
      name.sprite.position.set(0, 1.35, 0);

      studioCollabGroup.add(group);
      return {
        clientId: c.clientId,
        color,
        username: c.username,
        fov,
        group,
        bodyMat,
        frustumLine,
        frustumMat,
        nameSprite: name.sprite,
        nameTex: name.tex,
        nameMat: name.mat,
        targetPos: initPos.clone(),
        currentPos: initPos.clone(),
        targetQuat: initQuat.clone(),
        currentQuat: initQuat.clone(),
        visible: Boolean(c.camera && !c.isTesting),
      };
    };

    const disposeRemoteEntry = (entry: RemoteEntry) => {
      if (entry.bubble) {
        disposeBubbleBillboard(entry.bubble);
        entry.bubble = null;
      }
      entry.rig.root.remove(entry.nameplate.sprite);
      entry.nameplate.tex.dispose();
      (entry.nameplate.sprite.material as THREE.SpriteMaterial).dispose();
      remoteGroup.remove(entry.rig.root);
      disposeObjectGroup(entry.rig.root);
    };

    const clearAllRemotes = () => {
      for (const entry of remotes.values()) {
        disposeRemoteEntry(entry);
      }
      remotes.clear();
    };

    const upsertRemote = (p: RemotePlayerState) => {
      const plat: 'pc' | 'mobile' = p.platform === 'mobile' ? 'mobile' : 'pc';
      const allowOutfits = cameraCfgRef.current?.allowCustomOutfits !== false;
      const outfitOrColor = allowOutfits && p.outfit ? p.outfit : p.shirtColor || '#0ea5e9';
      const nextOutfitKey = JSON.stringify(outfitOrColor);

      const existing = remotes.get(p.id);
      if (existing) {
        existing.targetPos.set(p.x, p.y, p.z);
        existing.targetYaw = p.yaw;
        existing.targetWalkPhase = p.walkPhase;
        existing.lastMoveAt = performance.now();
        if (existing.outfitKey !== nextOutfitKey) {
          existing.outfitKey = nextOutfitKey;
          existing.rig.root.remove(existing.nameplate.sprite);
          if (existing.bubble) existing.rig.root.remove(existing.bubble.group);
          remoteGroup.remove(existing.rig.root);
          disposeObjectGroup(existing.rig.root);

          existing.rig = createPlayerAvatar(outfitOrColor);
          existing.rig.root.position.copy(existing.currentPos);
          existing.rig.root.rotation.y = existing.currentYaw;
          existing.rig.root.add(existing.nameplate.sprite);
          if (existing.bubble) existing.rig.root.add(existing.bubble.group);
          remoteGroup.add(existing.rig.root);
        }
        if ((p.name && p.name !== existing.name) || plat !== existing.platform) {
          existing.name = p.name || existing.name;
          existing.platform = plat;
          existing.rig.root.remove(existing.nameplate.sprite);
          existing.nameplate.tex.dispose();
          (existing.nameplate.sprite.material as THREE.SpriteMaterial).dispose();
          existing.nameplate = createNameplateSprite(existing.name, plat);
          existing.rig.root.add(existing.nameplate.sprite);
        }
        return;
      }
      const rig = createPlayerAvatar(outfitOrColor);
      const nameplate = createNameplateSprite(p.name || 'Player', plat);
      rig.root.add(nameplate.sprite);
      rig.root.position.set(p.x, p.y, p.z);
      rig.root.rotation.y = p.yaw;
      remoteGroup.add(rig.root);

      remotes.set(p.id, {
        id: p.id,
        name: p.name || 'Player',
        platform: plat,
        outfitKey: nextOutfitKey,
        rig,
        nameplate,
        bubble: null,
        currentPos: new THREE.Vector3(p.x, p.y, p.z),
        targetPos: new THREE.Vector3(p.x, p.y, p.z),
        currentYaw: p.yaw,
        targetYaw: p.yaw,
        targetWalkPhase: p.walkPhase,
        lastMoveAt: performance.now(),
      });
    };

    const syncStudioCollaborators = () => {
      const list = studioCollaboratorsRef.current || [];
      const activeClientIds = new Set<string>();
      const nextTestingIds = new Set<string>();

      for (const c of list) {
        activeClientIds.add(c.clientId);
        let rig = studioCollabRigs.get(c.clientId);
        if (!rig) {
          rig = createStudioCollabRig(c);
          studioCollabRigs.set(c.clientId, rig);
        } else {
          if (rig.color !== (c.color || '#38bdf8') || rig.username !== c.username) {
            rig.color = c.color || '#38bdf8';
            rig.username = c.username;
            rig.bodyMat.color.set(rig.color);
            rig.frustumMat.color.set(rig.color);
            rig.group.remove(rig.nameSprite);
            rig.nameTex.dispose();
            rig.nameMat.dispose();
            const rebuilt = createCollabNameSprite(rig.username, rig.color);
            rig.nameSprite = rebuilt.sprite;
            rig.nameTex = rebuilt.tex;
            rig.nameMat = rebuilt.mat;
            rig.group.add(rig.nameSprite);
          }
          if (c.camera) {
            rig.targetPos.set(c.camera.pos[0], c.camera.pos[1], c.camera.pos[2]);
            _collabEuler.set(c.camera.pitch, c.camera.yaw, 0, 'YXZ');
            rig.targetQuat.setFromEuler(_collabEuler);
            const nextFov = c.camera.fov ?? 60;
            if (Math.abs(nextFov - rig.fov) > 0.75) {
              rig.fov = nextFov;
              rig.frustumLine.geometry.dispose();
              rig.frustumLine.geometry = buildFrustumGeometry(nextFov);
            }
          }
        }
        rig.visible = Boolean(c.camera && !c.isTesting && !isPlayingRef.current);
        rig.group.visible = rig.visible;

        // Show teammate's live avatar inside Studio while they are Play Testing
        if (!isPlayingRef.current && c.isTesting && c.testPose) {
          const rid = `studio_test_${c.clientId}`;
          nextTestingIds.add(rid);
          upsertRemote({
            id: rid,
            name: c.username || 'Tester',
            x: c.testPose.x,
            y: c.testPose.y,
            z: c.testPose.z,
            yaw: c.testPose.yaw,
            walkPhase: c.testPose.walkPhase,
            shirtColor: c.color || '#38bdf8',
            updatedAt: Date.now(),
          });
        }
      }

      for (const [id, rig] of studioCollabRigs.entries()) {
        if (!activeClientIds.has(id)) {
          disposeStudioCollabRig(rig);
          studioCollabRigs.delete(id);
        }
      }

      if (!isPlayingRef.current) {
        for (const oldId of studioTestingIds) {
          if (!nextTestingIds.has(oldId)) {
            const entry = remotes.get(oldId);
            if (entry) {
              disposeRemoteEntry(entry);
              remotes.delete(oldId);
            }
          }
        }
        studioTestingIds.clear();
        for (const id of nextTestingIds) studioTestingIds.add(id);
      }
      requestRender();
    };
    syncStudioCollaboratorsRef.current = syncStudioCollaborators;

    const updateStudioCollabRigs = (dt: number): boolean => {
      studioCollabGroup.visible = !isPlayingRef.current;
      if (isPlayingRef.current || studioCollabRigs.size === 0) return false;
      const alpha = 1 - Math.exp(-12 * dt);
      let anyMoving = false;
      for (const rig of studioCollabRigs.values()) {
        if (!rig.visible) {
          rig.group.visible = false;
          continue;
        }
        rig.group.visible = true;
        if (rig.currentPos.distanceToSquared(rig.targetPos) > 0.0004) {
          rig.currentPos.lerp(rig.targetPos, alpha);
          anyMoving = true;
        } else {
          rig.currentPos.copy(rig.targetPos);
        }
        if (rig.currentQuat.angleTo(rig.targetQuat) > 0.003) {
          rig.currentQuat.slerp(rig.targetQuat, alpha);
          anyMoving = true;
        } else {
          rig.currentQuat.copy(rig.targetQuat);
        }
        rig.group.position.copy(rig.currentPos);
        rig.group.quaternion.copy(rig.currentQuat);
        // Keep name label directly above the camera in world Y even when pitched steep
        _vec3.set(0, 1.35, 0).applyQuaternion(_quat.copy(rig.currentQuat).invert());
        rig.nameSprite.position.copy(_vec3);
      }
      return anyMoving;
    };

    const animateRemoteAvatars = (dt: number, elapsedSec: number, nowMs: number, forceVisible: boolean): boolean => {
      remoteGroup.visible = forceVisible || showOthersRef.current;
      const showPlates = forceVisible || cameraCfgRef.current?.showNameplates !== false;
      const maxBubbleDist = bubbleMaxDistRef.current;
      let anyMoving = false;
      for (const remote of remotes.values()) {
        const prevX = remote.currentPos.x;
        const prevY = remote.currentPos.y;
        const prevZ = remote.currentPos.z;
        const distSq = remote.currentPos.distanceToSquared(remote.targetPos);
        if (distSq > 0.0004) anyMoving = true;
        remote.currentPos.x = THREE.MathUtils.damp(remote.currentPos.x, remote.targetPos.x, 12, dt);
        remote.currentPos.y = THREE.MathUtils.damp(remote.currentPos.y, remote.targetPos.y, 12, dt);
        remote.currentPos.z = THREE.MathUtils.damp(remote.currentPos.z, remote.targetPos.z, 12, dt);

        let yawDiff = remote.targetYaw - remote.currentYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        if (Math.abs(yawDiff) > 0.004) anyMoving = true;
        remote.currentYaw += yawDiff * Math.min(1, dt * 12);

        remote.rig.root.position.copy(remote.currentPos);
        remote.rig.root.rotation.y = remote.currentYaw;

        const moveDist = Math.hypot(remote.currentPos.x - prevX, remote.currentPos.z - prevZ);
        const vyEst = (remote.currentPos.y - prevY) / Math.max(0.001, dt);
        let rLA = 0;
        let rRA = 0;
        let rLL = 0;
        let rRL = 0;
        let rHeadX = 0;
        let rLAZ = -0.05;
        let rRAZ = 0.05;
        if (Math.abs(vyEst) > 2.2 && moveDist < 0.04) {
          const cw = Math.sin(elapsedSec * 9.5);
          rLA = 2.28 + cw * 0.55;
          rRA = 2.28 - cw * 0.55;
          rLAZ = -0.14;
          rRAZ = 0.14;
          rLL = 0.42 - cw * 0.45;
          rRL = 0.42 + cw * 0.45;
          rHeadX = vyEst > 0 ? 0.28 : -0.2;
          anyMoving = true;
        } else if (Math.abs(vyEst) > 2.6) {
          const rFallSwing = Math.sin(elapsedSec * 7.2) * 0.22;
          rLA = vyEst > 0 ? 2.38 : 2.618;
          rRA = vyEst > 0 ? 2.38 : 2.618;
          rLAZ = vyEst > 0 ? -0.22 : -0.06;
          rRAZ = vyEst > 0 ? 0.22 : 0.06;
          rLL = vyEst > 0 ? 0.56 : rFallSwing;
          rRL = vyEst > 0 ? -0.42 : -rFallSwing;
          rHeadX = vyEst > 0 ? 0.12 : -0.1;
          anyMoving = true;
        } else if (moveDist > 0.008) {
          const rSwing = Math.sin(remote.targetWalkPhase) * 0.65;
          rLL = rSwing;
          rRL = -rSwing;
          rLA = -rSwing * 0.85;
          rRA = rSwing * 0.85;
          anyMoving = true;
        }
        remote.rig.leftLeg.rotation.x = THREE.MathUtils.damp(remote.rig.leftLeg.rotation.x, rLL, 16, dt);
        remote.rig.rightLeg.rotation.x = THREE.MathUtils.damp(remote.rig.rightLeg.rotation.x, rRL, 16, dt);
        remote.rig.leftArm.rotation.x = THREE.MathUtils.damp(remote.rig.leftArm.rotation.x, rLA, 16, dt);
        remote.rig.rightArm.rotation.x = THREE.MathUtils.damp(remote.rig.rightArm.rotation.x, rRA, 16, dt);
        remote.rig.leftArm.rotation.z = THREE.MathUtils.damp(remote.rig.leftArm.rotation.z, rLAZ, 14, dt);
        remote.rig.rightArm.rotation.z = THREE.MathUtils.damp(remote.rig.rightArm.rotation.z, rRAZ, 14, dt);
        remote.rig.headGroup.rotation.x = THREE.MathUtils.damp(remote.rig.headGroup.rotation.x, rHeadX, 12, dt);

        if (remote.bubble) {
          _vec3.set(remote.currentPos.x, remote.currentPos.y + 3.05, remote.currentPos.z);
          const alive = updateBubbleBillboardLOD(remote.bubble, camera.position, _vec3, nowMs, maxBubbleDist);
          if (!alive) {
            disposeBubbleBillboard(remote.bubble);
            remote.bubble = null;
          }
        }

        const nameDist = camera.position.distanceTo(remote.currentPos);
        remote.nameplate.sprite.visible = showPlates && nameDist < 65 && !remote.bubble?.group.visible;
      }
      return anyMoving;
    };

    upsertRemoteRef.current = upsertRemote;
    setRemotesRef.current = (players: RemotePlayerState[]) => {
      const activeIds = new Set(players.map((p) => p.id));
      for (const [id, entry] of remotes.entries()) {
        if (!activeIds.has(id)) {
          disposeRemoteEntry(entry);
          remotes.delete(id);
        }
      }
      players.forEach(upsertRemote);
      if (!isPlayingRef.current) requestRender();
    };
    removeRemoteRef.current = (playerId: string) => {
      const entry = remotes.get(playerId);
      if (entry) {
        disposeRemoteEntry(entry);
        remotes.delete(playerId);
      }
      if (!isPlayingRef.current) requestRender();
    };
    showBubbleRef.current = (senderId: string, text: string, isOwn: boolean) => {
      if (!bubbleEnabledRef.current || !text.trim()) return;
      if (isOwn) {
        if (localBubble) disposeBubbleBillboard(localBubble);
        localBubble = createChatBubbleBillboard(text);
        avatar.root.add(localBubble.group);
      } else {
        const remote = remotes.get(senderId);
        if (!remote) return;
        if (remote.bubble) disposeBubbleBillboard(remote.bubble);
        remote.bubble = createChatBubbleBillboard(text);
        remote.rig.root.add(remote.bubble.group);
      }
    };
    playAnimRef.current = (targetIdOrName: string, clipName: string) => {
      const obj = objectsRef.current.find((o) => o.id === targetIdOrName || o.name === targetIdOrName);
      if (!obj || !obj.humanoid?.enabled || !clipName) return;
      const grp = objectMap.get(obj.id);
      const boneMap = grp?.userData.boneMap as Map<string, THREE.Object3D> | undefined;
      const prevRotations: Record<string, [number, number, number]> = {};
      if (boneMap) {
        for (const [bId, bObj] of boneMap.entries()) {
          prevRotations[bId] = [bObj.rotation.x, bObj.rotation.y, bObj.rotation.z];
        }
      }
      activeHumanoidAnims.set(obj.id, {
        clipName,
        elapsed: 0,
        fadeElapsed: 0,
        fadeDuration: 0.5,
        prevRotations,
      });
    };

    let lastPoseEmit = 0;

    // Real directional shadows ground the character; no fake circular blob shadow plane.

    // Studio free-look camera state (first-person fly style locked at camera.position — no fixed orbit pivot).
    // OrbitControls is kept disabled and only its target vector is maintained 8m ahead of the camera for legacy helpers.
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enabled = false;
    orbit.target.set(0, 1.5, 0);
    const _studioLookDir = new THREE.Vector3();
    const _studioLookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    let studioCamYaw = 0;
    let studioCamPitch = -0.25;
    let lastStudioCamEmit = 0;
    let lastStudioCamSig = '';

    const syncStudioAnglesFromCamera = () => {
      _studioLookEuler.setFromQuaternion(camera.quaternion, 'YXZ');
      studioCamYaw = _studioLookEuler.y;
      studioCamPitch = Math.max(-Math.PI * 0.495, Math.min(Math.PI * 0.495, _studioLookEuler.x));
      _studioLookDir.set(0, 0, -1).applyQuaternion(camera.quaternion);
      orbit.target.copy(camera.position).addScaledVector(_studioLookDir, 8);
    };

    const emitStudioCamera = (force = false) => {
      if (isPlayingRef.current || !onStudioCameraChangeRef.current) return;
      const now = performance.now();
      if (!force && now - lastStudioCamEmit < 80) return;
      const px = Number(camera.position.x.toFixed(2));
      const py = Number(camera.position.y.toFixed(2));
      const pz = Number(camera.position.z.toFixed(2));
      const yw = Number(studioCamYaw.toFixed(3));
      const pt = Number(studioCamPitch.toFixed(3));
      const fv = Math.round(camera.fov);
      const sig = `${px},${py},${pz},${yw},${pt},${fv}`;
      if (!force && sig === lastStudioCamSig) return;
      lastStudioCamSig = sig;
      lastStudioCamEmit = now;
      onStudioCameraChangeRef.current({ pos: [px, py, pz], yaw: yw, pitch: pt, fov: fv });
    };

    const applyStudioCameraRotation = () => {
      _studioLookEuler.set(studioCamPitch, studioCamYaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(_studioLookEuler);
      _studioLookDir.set(0, 0, -1).applyQuaternion(camera.quaternion);
      orbit.target.copy(camera.position).addScaledVector(_studioLookDir, 8);
      if (keyLight.castShadow) {
        updateKeyLightForTarget(orbit.target.x, orbit.target.y, orbit.target.z);
      }
      emitStudioCamera(false);
    };

    syncStudioAnglesFromCamera();

    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(1.35);
    const tcHelper = transformControls.getHelper();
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

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastTickTime = performance.now();
    let fpsAccum = 0;
    let fpsFrames = 0;
    let lastStatsEmit = 0;
    let instancedBatchCount = 0;

    // On-demand software-WebGL-safe frame pacing
    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const getEffectiveProfile = () => {
      const profile = deriveGraphicsProfile(graphicsLevelRef.current);
      if (isSoftwareGl) {
        return {
          ...profile,
          activeQuality: 'low' as const,
          pixelScale: Math.min(profile.pixelScale, 1),
          shadowsEnabled: false,
        };
      }
      return profile;
    };

    let bakedLightsCount = 0;

    const emitStats = (fpsVal: number) => {
      const profile = getEffectiveProfile();
      onStatsRef.current({
        fps: Math.round(fpsVal),
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        objectCount: objectsRef.current.length,
        instancedCount: instancedBatchCount,
        isSoftwareGl,
        activeQuality: profile.activeQuality,
        viewDistance: profile.viewDistance,
        pixelScale: profile.pixelScale,
        bakedLightsCount,
      });
    };

    let lastStudioVfxMs = performance.now();
    const hasActiveStudioEffects = (): boolean => cachedHasWater || cachedHasEffects;

    const requestRender = () => {
      if (disposed || isPlayingRef.current) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        skyDome.mesh.position.copy(camera.position);
        volumetricHazeMesh.position.copy(camera.position);
        const nowPerf = performance.now();
        const studioDt = Math.min(0.05, Math.max(0.004, (nowPerf - lastStudioVfxMs) * 0.001));
        lastStudioVfxMs = nowPerf;
        volumetricHazeMat.uniforms.uTime.value = nowPerf * 0.001;
        syncLightRayTime(nowPerf * 0.001);
        const collabsMoving = updateStudioCollabRigs(studioDt);
        const remotesMoving = animateRemoteAvatars(studioDt, nowPerf * 0.001, Date.now(), studioTestingIds.size > 0);
        const studioVfxOn = !maxFpsRef.current && !isSoftwareGl && hasActiveStudioEffects();
        if (studioVfxOn) {
          if (cachedHasWater) updateAnimatedWaterInRoot(worldGroup, nowPerf * 0.001);
          if (cachedHasEffects) updatePartEffectsInRoot(worldGroup, studioDt, nowPerf * 0.001);
        }
        if (cubeEnvDirty && hasReflectiveWorldParts()) {
          refreshDynamicCubeEnv(orbit.target.x, orbit.target.y + 2, orbit.target.z);
        }
        if (selectionHelper.visible) selectionHelper.update();
        renderer.render(scene, camera);
        emitStats(fpsFrames > 0 ? (fpsFrames * 1000) / Math.max(1, fpsAccum) : 60);
        const done = () => {
          renderBusy = false;
          if (
            !isPlayingRef.current &&
            (renderDirty ||
              collabsMoving ||
              remotesMoving ||
              studioTestingIds.size > 0 ||
              (!maxFpsRef.current && !isSoftwareGl && hasActiveStudioEffects()))
          ) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };
    runtimeStateRef.current.requestRender = requestRender;

    const computeBakedEnvSig = (): string => {
      const list = objectsRef.current;
      let visCount = 0;
      let lightCount = 0;
      let posHash = 0;
      for (let i = 0; i < list.length; i++) {
        const o = list[i];
        if (!o.visible || o.negate) continue;
        visCount += 1;
        if (o.type === 'light') lightCount += 1;
        posHash = (posHash * 31 + Math.round(o.position[0] * 2) + Math.round(o.position[1] * 2) + Math.round(o.position[2] * 2)) | 0;
      }
      return `${lastSkyEnvSig}|b:${bakedLightsCount}|v:${visCount}|l:${lightCount}|p:${posHash}|w:${cachedHasWater ? 1 : 0}|m:${cachedHasMetal ? 1 : 0}|g:${cachedHasGlass ? 1 : 0}`;
    };

    const refreshDynamicCubeEnv = (anchorX: number, anchorY: number, anchorZ: number, force = false) => {
      if (isSoftwareGl || maxFpsRef.current || !cubeReflectionCam || !cubeReflectionRT) return;
      if (!hasReflectiveWorldParts()) {
        if (activeEnvTarget && activeEnvTarget !== skyEnvTarget) {
          activeEnvTarget.dispose();
          activeEnvTarget = null;
        }
        lastBakedEnvSig = '';
        scene.environment = skyEnvTarget.texture;
        cubeEnvDirty = false;
        return;
      }

      // Reuse already-baked lighting reflection probe whenever static world & lighting match (zero recapture stutter!)
      const nextBakedSig = computeBakedEnvSig();
      if (!force && activeEnvTarget && activeEnvTarget !== skyEnvTarget && nextBakedSig === lastBakedEnvSig) {
        scene.environment = activeEnvTarget.texture;
        bindBakedReflectionEnv(activeEnvTarget.texture);
        cubeEnvDirty = false;
        return;
      }

      // Pick a capture point clear of solid part interiors so metallic reflections see parts & lights crisply
      let capX = anchorX;
      let capY = anchorY;
      let capZ = anchorZ;
      for (const col of cachedColliders) {
        const o = col.obj;
        if (!o.visible || o.id === 'baseplate_main' || o.type === 'light' || isGlassSceneObj(o)) continue;
        const hx = Math.abs(o.scale[0]) * 0.5 + 0.35;
        const hy = Math.abs(o.scale[1]) * 0.5 + 0.35;
        const hz = Math.abs(o.scale[2]) * 0.5 + 0.35;
        if (
          capX >= o.position[0] - hx &&
          capX <= o.position[0] + hx &&
          capY >= o.position[1] - hy &&
          capY <= o.position[1] + hy &&
          capZ >= o.position[2] - hz &&
          capZ <= o.position[2] + hz
        ) {
          capY = o.position[1] + hy + 0.65;
        }
      }

      const wasAvatarVis = avatar.root.visible;
      const wasRemoteVis = remoteGroup.visible;
      const wasBubbleVis = localBubble ? localBubble.group.visible : false;
      const wasGridVis = gridHelper.visible;
      const wasTcVis = tcHelper.visible;
      const wasSelVis = selectionHelper.visible;
      const wasMultiSelVis = multiSelectionHelpersGroup.visible;
      const wasHazeVis = volumetricHazeMesh.visible;
      const wasRaysVis = lightRaysGroup.visible;
      const prevShadowAutoUpdate = renderer.shadowMap.autoUpdate;
      const prevSkyPosX = skyDome.mesh.position.x;
      const prevSkyPosY = skyDome.mesh.position.y;
      const prevSkyPosZ = skyDome.mesh.position.z;

      // Hide volumetric beams, reveal cubemap-only light cores on placed lights,
      // and strictly exclude local player, remote players, bubbles, tools, and player shadows!
      _tmpHiddenVolRays.length = 0;
      _tmpShownLightCores.length = 0;
      _tmpPrevCasterStates.length = 0;
      for (const grp of objectMap.values()) {
        grp.traverse((ch) => {
          if (ch.userData?.isVolumetricRay && ch.visible) {
            ch.visible = false;
            _tmpHiddenVolRays.push(ch);
          } else if (ch.userData?.isReflectionLightCore && !ch.visible) {
            ch.visible = true;
            _tmpShownLightCores.push(ch);
          }
        });
      }
      avatar.root.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh && ch.castShadow) {
          _tmpPrevCasterStates.push({ obj: ch, cast: ch.castShadow });
          ch.castShadow = false;
        }
      });
      remoteGroup.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh && ch.castShadow) {
          _tmpPrevCasterStates.push({ obj: ch, cast: ch.castShadow });
          ch.castShadow = false;
        }
      });

      avatar.root.visible = false;
      remoteGroup.visible = false;
      if (localBubble) localBubble.group.visible = false;
      gridHelper.visible = false;
      tcHelper.visible = false;
      selectionHelper.visible = false;
      multiSelectionHelpersGroup.visible = false;
      volumetricHazeMesh.visible = false;
      lightRaysGroup.visible = false;
      skyDome.mesh.position.set(capX, capY, capZ);

      if (renderer.shadowMap.enabled) {
        renderer.shadowMap.autoUpdate = false;
      }

      scene.environment = skyEnvTarget.texture;
      cubeReflectionCam.position.set(capX, capY, capZ);
      cubeReflectionCam.update(renderer, scene);

      // Restore visibility, player shadow casting, sky center, and shadow updates
      avatar.root.visible = wasAvatarVis;
      remoteGroup.visible = wasRemoteVis;
      if (localBubble) localBubble.group.visible = wasBubbleVis;
      gridHelper.visible = wasGridVis;
      tcHelper.visible = wasTcVis;
      selectionHelper.visible = wasSelVis;
      multiSelectionHelpersGroup.visible = wasMultiSelVis;
      volumetricHazeMesh.visible = wasHazeVis;
      lightRaysGroup.visible = wasRaysVis;
      skyDome.mesh.position.set(prevSkyPosX, prevSkyPosY, prevSkyPosZ);
      for (let i = 0; i < _tmpHiddenVolRays.length; i++) _tmpHiddenVolRays[i].visible = true;
      for (let i = 0; i < _tmpShownLightCores.length; i++) _tmpShownLightCores[i].visible = false;
      for (let i = 0; i < _tmpPrevCasterStates.length; i++) {
        _tmpPrevCasterStates[i].obj.castShadow = _tmpPrevCasterStates[i].cast;
      }
      _tmpHiddenVolRays.length = 0;
      _tmpShownLightCores.length = 0;
      _tmpPrevCasterStates.length = 0;

      renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;

      const nextTarget = pmremGenerator.fromCubemap(cubeReflectionRT.texture);
      if (activeEnvTarget && activeEnvTarget !== skyEnvTarget) {
        activeEnvTarget.dispose();
      }
      activeEnvTarget = nextTarget;
      lastBakedEnvSig = nextBakedSig;
      scene.environment = activeEnvTarget.texture;
      bindBakedReflectionEnv(activeEnvTarget.texture);
      cubeEnvDirty = false;
      lastCubeEnvPos.set(anchorX, anchorY, anchorZ);
      lastCubeEnvCaptureMs = performance.now();
    };

    const applyEnvironment = () => {
      const l = lightingRef.current;
      const resolved = resolveLightingFromSettings(l);
      const profile = getEffectiveProfile();
      cachedResolvedLighting = resolved;
      cachedEffectiveProfile = profile;
      const sunDir = computeSunDirection(resolved.clockTime, resolved.sunAzimuth, _sunDirScratch);

      // Keep far plane beyond the sky dome radius so the sky never clips at low graphics presets
      camera.far = Math.max(420, profile.viewDistance);
      camera.updateProjectionMatrix();

      skyDome.update(resolved, sunDir);
      const targetSkyAssetId = l.skyTextureAssetId || undefined;
      if (targetSkyAssetId !== activeSkyAssetId) {
        activeSkyAssetId = targetSkyAssetId;
        skyLoadToken += 1;
        const myToken = skyLoadToken;
        if (!targetSkyAssetId) {
          skyDome.setCustomTexture(null);
        } else {
          getAssetObjectUrl(targetSkyAssetId).then((url) => {
            if (!url || disposed || myToken !== skyLoadToken) return;
            skyTexLoader.load(
              url,
              (tex) => {
                if (disposed || myToken !== skyLoadToken) {
                  tex.dispose();
                  return;
                }
                tex.anisotropy = maxAniso;
                skyDome.setCustomTexture(tex);
                requestRender();
              },
              undefined,
              () => {
                if (!disposed && myToken === skyLoadToken) {
                  skyDome.setCustomTexture(null);
                  requestRender();
                }
              }
            );
          });
        }
      }

      scene.background = new THREE.Color(resolved.skyHorizonColor);
      const isRealMode = resolved.mode === 'realistic';
      const maxFps = maxFpsRef.current;
      const focusSharp = focusSharpnessRef.current;

      // Update live procedural sky + ground-bounce PMREM environment map
      const envSig = `${isRealMode}|${maxFps}|${resolved.skyTopColor}|${resolved.skyHorizonColor}|${resolved.skyBottomColor}|${resolved.sunColor}|${resolved.groundBounceColor}|${sunDir.x.toFixed(2)},${sunDir.y.toFixed(2)},${sunDir.z.toFixed(2)}`;
      if (envSig !== lastSkyEnvSig) {
        lastSkyEnvSig = envSig;
        envSkyMat.uniforms.uTop.value.set(resolved.skyTopColor);
        envSkyMat.uniforms.uHorizon.value.set(resolved.skyHorizonColor);
        envSkyMat.uniforms.uBottom.value.set(resolved.skyBottomColor);
        envSkyMat.uniforms.uSunCol.value.set(resolved.sunColor);
        envSkyMat.uniforms.uSunDir.value.copy(sunDir);
        envBounceFloorMat.color
          .set(resolved.groundBounceColor)
          .lerp(new THREE.Color(resolved.sunColor), isRealMode ? 0.24 : 0.12);

        const nextSkyTarget = isRealMode && !maxFps
          ? pmremGenerator.fromScene(envBounceScene, 0.025)
          : pmremGenerator.fromScene(roomEnvScene, 0.04);
        skyEnvTarget.dispose();
        skyEnvTarget = nextSkyTarget;
      }

      const wantWorldEnvCapture = !maxFps && !isSoftwareGl && hasReflectiveWorldParts();
      if (!wantWorldEnvCapture) {
        if (activeEnvTarget) {
          activeEnvTarget.dispose();
          activeEnvTarget = null;
        }
        lastBakedEnvSig = '';
        scene.environment = skyEnvTarget.texture;
        cubeEnvDirty = false;
      } else {
        const nextBakedSig = computeBakedEnvSig();
        if (activeEnvTarget && activeEnvTarget !== skyEnvTarget && nextBakedSig === lastBakedEnvSig) {
          scene.environment = activeEnvTarget.texture;
          bindBakedReflectionEnv(activeEnvTarget.texture);
          cubeEnvDirty = false;
        } else {
          scene.environment = activeEnvTarget ? activeEnvTarget.texture : skyEnvTarget.texture;
          cubeEnvDirty = true; // bake once for updated lighting/world
        }
      }

      scene.environmentIntensity = maxFps
        ? 0.35
        : isRealMode
        ? resolved.skyReflections
          ? resolved.envIntensity * 1.25
          : resolved.envIntensity * 0.8
        : resolved.skyReflections
        ? resolved.envIntensity
        : resolved.envIntensity * 0.55;

      // Tone mapping selector
      if (resolved.toneMappingMode === 'agx') renderer.toneMapping = THREE.AgXToneMapping;
      else if (resolved.toneMappingMode === 'reinhard') renderer.toneMapping = THREE.ReinhardToneMapping;
      else if (resolved.toneMappingMode === 'cineon') renderer.toneMapping = THREE.CineonToneMapping;
      else if (resolved.toneMappingMode === 'linear') renderer.toneMapping = THREE.NoToneMapping;
      else renderer.toneMapping = THREE.ACESFilmicToneMapping;

      // Fog mode (none / exp2 / linear)
      if (!resolved.fogEnabled || resolved.fogMode === 'none') {
        scene.fog = null;
      } else if (resolved.fogMode === 'linear') {
        const near = Math.max(0.1, resolved.fogNear);
        const far = Math.max(near + 1, resolved.fogFar * (maxFps ? 0.72 : 1));
        scene.fog = new THREE.Fog(resolved.fogColor, near, far);
      } else {
        const effectiveFog = resolved.fogDensity > 0 ? resolved.fogDensity * profile.fogMultiplier : 0;
        scene.fog = effectiveFog > 0 ? new THREE.FogExp2(resolved.fogColor, effectiveFog) : null;
      }

      hemiLight.color.set(resolved.ambientColor);
      hemiLight.groundColor.set(resolved.groundBounceColor);
      hemiLight.intensity = isRealMode ? resolved.ambientIntensity * 0.62 : resolved.ambientIntensity * 0.78;

      const bakeOn = lightingRef.current.bakeStaticLights === true;
      const shadowOn = !isSoftwareGl && !maxFps && resolved.shadowEnabled && profile.shadowsEnabled;
      renderer.shadowMap.enabled = shadowOn;
      keyLight.castShadow = shadowOn;

      const maxTexSize = Math.min(4096, renderer.capabilities.maxTextureSize || 2048);
      const shadowCfg = computePlayerShadowConfig({
        graphicsLevel: graphicsLevelRef.current,
        focusSharp,
        baseShadowDistance: resolved.shadowDistance || 42,
        resolvedMapResolution: resolved.shadowMapResolution || profile.shadowMapSize || 2048,
        profileMapSize: profile.shadowMapSize,
        maxTextureSize: maxTexSize,
        bakeOn,
        isRealMode,
        manualSharpness: playerShadowSharpnessRef.current,
      });
      const targetMapSize = shadowCfg.mapSize;
      if (shadowOn && keyLight.shadow.mapSize.width !== targetMapSize) {
        keyLight.shadow.mapSize.width = targetMapSize;
        keyLight.shadow.mapSize.height = targetMapSize;
        keyLight.shadow.map?.dispose();
        keyLight.shadow.map = null;
      }

      const sDist = shadowCfg.frustumHalfSpan;
      keyLight.shadow.camera.left = -sDist;
      keyLight.shadow.camera.right = sDist;
      keyLight.shadow.camera.top = sDist;
      keyLight.shadow.camera.bottom = -sDist;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = Math.max(170, sDist * 4.6);
      keyLight.shadow.camera.updateProjectionMatrix();
      keyLight.color.set(resolved.sunColor);
      keyLight.intensity = resolved.brightness;
      const baseRadius = bakeOn ? 1.05 : Math.max(1.05, Math.min(1.65, resolved.shadowSoftness));
      keyLight.shadow.radius = Math.max(0.55, baseRadius * shadowCfg.radiusScale);
      const baseBias = bakeOn ? -0.00035 : Math.max(-0.0006, Math.min(-0.00025, resolved.shadowBias || -0.00045));
      keyLight.shadow.bias = Math.max(-0.0005, Math.min(-0.00018, baseBias / Math.sqrt(shadowCfg.sharpness)));
      const baseTexelWorld = (sDist * 2) / Math.max(256, targetMapSize);
      keyLight.shadow.normalBias = Math.max(0.008, Math.min(0.042, baseTexelWorld * 0.85));
      keyLight.shadow.needsUpdate = true;

      if (!isPlayingRef.current) {
        updateKeyLightForTarget(orbit.target.x, orbit.target.y, orbit.target.z);
      } else {
        const rtNow = runtimeStateRef.current;
        updateKeyLightForTarget(rtNow.playerPos.x, rtNow.playerPos.y, rtNow.playerPos.z);
      }

      const wantVolumetric =
        !maxFps &&
        ((resolved.volumetricFog && resolved.volumetricDensity > 0.005) || isRealMode);
      volumetricHazeMesh.visible = wantVolumetric;
      if (volumetricHazeMesh.visible) {
        volumetricHazeMat.uniforms.uSunDir.value.copy(sunDir);
        volumetricHazeMat.uniforms.uColor.value.set(resolved.volumetricColor).lerp(new THREE.Color(resolved.sunColor), 0.35);
        volumetricHazeMat.uniforms.uDensity.value = Math.min(1.5, Math.max(isRealMode ? 0.24 : 0, resolved.volumetricDensity));
      }

      // Keep unshadowed fill lights gentle so they never wash out shadows or shine hotspots through solid walls
      rimLight.visible = resolved.rimEnabled && !maxFps;
      rimLight.color.set(resolved.rimColor);
      rimLight.intensity = resolved.rimIntensity * profile.rimMultiplier * (isRealMode ? 0.36 : 0.48);

      // Realistic diffuse bounce & atmospheric forward scatter fill lights (subtle, non-bleeding)
      if (isRealMode && !maxFps) {
        bounceLight.visible = true;
        bounceLight.position.set(-sunDir.x * 16, -15, -sunDir.z * 16);
        bounceLight.color
          .set(resolved.groundBounceColor)
          .lerp(new THREE.Color(resolved.sunColor), 0.25);
        bounceLight.intensity = Math.min(0.28, 0.1 + resolved.brightness * 0.05);

        scatterLight.visible = true;
        scatterLight.position.set(-sunDir.x * 18, Math.max(5, sunDir.y * 12 + 4), -sunDir.z * 18);
        scatterLight.color
          .set(resolved.skyHorizonColor)
          .lerp(new THREE.Color(resolved.sunColor), 0.18);
        scatterLight.intensity = Math.min(0.22, 0.08 + resolved.ambientIntensity * 0.1);

        if (skyRectLight) {
          skyRectLight.intensity = 0.28 * Math.max(0.5, resolved.specularBoost);
          skyRectLight.color.set(resolved.skyHorizonColor).lerp(new THREE.Color('#ffffff'), 0.4);
          skyRectLight.position.set(sunDir.x * 16, 26, sunDir.z * 16);
          skyRectLight.lookAt(0, 1, 0);
        }
      } else {
        bounceLight.visible = false;
        scatterLight.visible = false;
        if (skyRectLight) skyRectLight.intensity = 0;
      }

      rebuildGlassCaustics();
      if (isPlayingRef.current) {
        const rtNow = runtimeStateRef.current;
        rebuildLightRays(rtNow.playerPos.x, rtNow.playerPos.y, rtNow.playerPos.z, true);
      } else {
        rebuildLightRays(orbit.target.x, orbit.target.y, orbit.target.z, true);
      }

      renderer.toneMappingExposure = resolved.exposure * profile.exposureBoost;

      if (!isPlayingRef.current) {
        resetEyeAdaptState();
      }

      // Dynamic sharpness vs Max FPS pixel ratio scaling
      const deviceDpr = window.devicePixelRatio || 1;
      let dpr = isSoftwareGl
        ? Math.min(profile.pixelScale, 1)
        : maxFps
        ? Math.max(0.55, Math.min(1.0, deviceDpr * 0.65))
        : focusSharp
        ? Math.min(Math.max(profile.pixelScale, deviceDpr), 2)
        : Math.min(profile.pixelScale, deviceDpr, 1.5);
      renderer.setPixelRatio(Math.max(0.5, dpr));
      renderer.setSize(container.clientWidth || 800, container.clientHeight || 500, false);

      // Optional subtle Realistic color grading (contrast / saturation / warmth)
      const filters: string[] = [];
      if (Math.abs(resolved.contrast - 1) > 0.01) filters.push(`contrast(${Math.max(0.2, resolved.contrast).toFixed(2)})`);
      if (Math.abs(resolved.saturation - 1) > 0.01) filters.push(`saturate(${Math.max(0, resolved.saturation).toFixed(2)})`);
      if (resolved.warmth > 0.01) filters.push(`sepia(${Math.min(1, resolved.warmth).toFixed(2)})`);
      else if (resolved.warmth < -0.01) filters.push(`hue-rotate(${Math.max(-45, resolved.warmth * 35).toFixed(1)}deg)`);
      baseCanvasFilter = filters.length > 0 ? filters.join(' ') : '';
      if (!isPlayingRef.current || scatterBloomSurge <= 0.01) {
        lastAppliedFilter = baseCanvasFilter;
        renderer.domElement.style.filter = baseCanvasFilter;
      }

      if (shadowOn) {
        lastKeyLightSpan = NaN;
        renderer.shadowMap.needsUpdate = true;
      }

      if (bakeOn && bakedLightsCount === 0 && objectsRef.current.length > 0) {
        bakeLightsRef.current();
      } else if (!bakeOn && bakedLightsCount > 0) {
        bakeLightsRef.current();
      }

      requestRender();
    };
    syncEnvironmentRef.current = applyEnvironment;

    const clearBakedLights = () => {
      while (bakedLightGroup.children.length > 0) {
        const child = bakedLightGroup.children[0] as THREE.Mesh;
        bakedLightGroup.remove(child);
        child.geometry?.dispose();
        const mat = child.material as THREE.MeshBasicMaterial | undefined;
        if (mat?.map && !mat.map.userData?.shared) mat.map.dispose();
        mat?.dispose();
      }
      bakedLightsCount = 0;
    };

    const runBakeStaticLights = (): number => {
      clearBakedLights();
      if (lightingRef.current.bakeStaticLights !== true) return 0;
      const list = objectsRef.current;
      let count = 0;

      // Pass 1: Bake crisp contact ambient-occlusion shadow footprints for stationary solid objects
      const sharedAoTex = createBakedContactAOTexture(0.72);
      sharedAoTex.userData.shared = true;
      let hasAoMesh = false;
      for (const obj of list) {
        if (
          !obj.visible ||
          !obj.anchored ||
          obj.id === 'baseplate_main' ||
          obj.type === 'light' ||
          obj.type === 'collectible' ||
          obj.type === 'water' ||
          obj.type === 'spawn' ||
          obj.type === 'trigger' ||
          obj.humanoid?.enabled ||
          isGlassSceneObj(obj)
        ) {
          continue;
        }
        const objBottom = obj.position[1] - Math.abs(obj.scale[1]) * 0.5;
        let bestY = -Infinity;
        for (const s of list) {
          if (s.id === obj.id || !s.visible || s.type === 'light' || s.type === 'collectible' || s.humanoid?.enabled || isWaterObject(s)) {
            continue;
          }
          const hx = Math.abs(s.scale[0]) * 0.5;
          const hz = Math.abs(s.scale[2]) * 0.5;
          if (
            obj.position[0] >= s.position[0] - hx &&
            obj.position[0] <= s.position[0] + hx &&
            obj.position[2] >= s.position[2] - hz &&
            obj.position[2] <= s.position[2] + hz
          ) {
            const topY = s.position[1] + Math.abs(s.scale[1]) * 0.5;
            if (topY <= objBottom + 0.2 && topY > bestY) {
              bestY = topY;
            }
          }
        }
        if (!Number.isFinite(bestY) || objBottom - bestY > 0.7) continue;

        const padX = Math.max(0.42, Math.min(1.1, Math.abs(obj.scale[0]) * 0.14 + 0.36));
        const padZ = Math.max(0.42, Math.min(1.1, Math.abs(obj.scale[2]) * 0.14 + 0.36));
        const aoMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(Math.abs(obj.scale[0]) + padX, Math.abs(obj.scale[2]) + padZ),
          new THREE.MeshBasicMaterial({
            map: sharedAoTex,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -2,
            opacity: Math.max(0.42, Math.min(0.84, 0.78 - Math.max(0, objBottom - bestY) * 0.5)),
          })
        );
        aoMesh.rotation.x = -Math.PI / 2;
        aoMesh.rotation.z = -THREE.MathUtils.degToRad(obj.rotation[1]);
        aoMesh.position.set(obj.position[0], bestY + 0.018, obj.position[2]);
        aoMesh.renderOrder = 1;
        aoMesh.raycast = () => {};
        bakedLightGroup.add(aoMesh);
        hasAoMesh = true;
        count += 1;
      }
      if (!hasAoMesh) {
        sharedAoTex.dispose();
      }

      // Pass 2: Bake crisp wall-safe static light pools for stationary light sources
      for (const obj of list) {
        if (obj.type !== 'light' || !obj.visible || !obj.anchored) continue;
        let bestY = 0;
        let foundSurface = false;
        const downTrace = traceRayWithGlass(
          new THREE.Vector3(obj.position[0], obj.position[1], obj.position[2]),
          new THREE.Vector3(0, -1, 0),
          Math.max(8, obj.lightRange || 20)
        );
        if (downTrace.blocked) {
          bestY = obj.position[1] - downTrace.hitDist;
          foundSurface = true;
        } else {
          for (const s of list) {
            if (!s.visible || s.type === 'light' || s.type === 'collectible' || s.humanoid?.enabled) continue;
            const hx = Math.abs(s.scale[0]) * 0.5;
            const hz = Math.abs(s.scale[2]) * 0.5;
            if (
              obj.position[0] >= s.position[0] - hx &&
              obj.position[0] <= s.position[0] + hx &&
              obj.position[2] >= s.position[2] - hz &&
              obj.position[2] <= s.position[2] + hz
            ) {
              const topY = s.position[1] + Math.abs(s.scale[1]) * 0.5;
              if (topY <= obj.position[1] && (!foundSurface || topY > bestY)) {
                bestY = topY;
                foundSurface = true;
              }
            }
          }
        }
        const dropDist = Math.max(0.5, obj.position[1] - bestY);
        const radius = Math.max(4, Math.min(18, 12.5 - dropDist * 0.42));
        const decalTex = createBakedLightTexture(obj.material.color);
        const decal = new THREE.Mesh(
          new THREE.PlaneGeometry(radius, radius),
          new THREE.MeshBasicMaterial({
            map: decalTex,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            opacity: Math.max(0.24, Math.min(0.68, 0.78 - dropDist * 0.04)),
          })
        );
        decal.rotation.x = -Math.PI / 2;
        decal.position.set(obj.position[0], bestY + 0.032, obj.position[2]);
        decal.raycast = () => {};
        bakedLightGroup.add(decal);
        count += 1;
      }

      // Lock shadow map crispness without shadow-acne striping when baked lighting is active
      keyLight.shadow.radius = 1.05;
      keyLight.shadow.bias = -0.00042;
      keyLight.shadow.normalBias = Math.max(0.024, Math.min(0.065, ((keyLight.shadow.camera.right - keyLight.shadow.camera.left) / Math.max(256, keyLight.shadow.mapSize.width)) * 2.1));
      keyLight.shadow.needsUpdate = true;
      renderer.shadowMap.needsUpdate = true;

      bakedLightsCount = count;
      requestRender();
      return count;
    };
    bakeLightsRef.current = runBakeStaticLights;

    const clearWorld = () => {
      transformControls.detach();
      clearBakedLights();
      clearGlassCaustics();
      while (worldGroup.children.length > 0) {
        const child = worldGroup.children[0];
        worldGroup.remove(child);
        disposeObjectGroup(child);
      }
      while (instancedGroup.children.length > 0) {
        const child = instancedGroup.children[0] as THREE.InstancedMesh;
        instancedGroup.remove(child);
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => m.dispose());
        }
      }
      objectMap.clear();
      instancedInfoMap.clear();
      instancedBatchCount = 0;
    };

    const rebuildScene = () => {
      if (isDraggingGizmo) {
        pendingRebuildAfterDrag = true;
        return;
      }
      clearWorld();
      const list = objectsRef.current;
      const selSet = isPlayingRef.current
        ? new Set<string>()
        : new Set(selectedIdsRef.current);
      if (!isPlayingRef.current && selectedIdRef.current) {
        selSet.add(selectedIdRef.current);
      }
      const rt = runtimeStateRef.current;

      const batchBuckets = new Map<string, SceneObject[]>();
      const individual: SceneObject[] = [];
      const cuttersMap = new Map<string, SceneObject[]>();

      sceneObjById = new Map<string, SceneObject>();
      cachedHasMetal = false;
      cachedHasWater = false;
      cachedHasGlass = false;
      cachedHasEffects = false;
      _cachedWorldBounds.makeEmpty();
      for (const obj of list) {
        sceneObjById.set(obj.id, obj);
        if (!obj.visible) continue;
        if (obj.type !== 'light') {
          const hx = Math.abs(obj.scale[0]) * 0.5 + 1;
          const hy = Math.abs(obj.scale[1]) * 0.5 + 1;
          const hz = Math.abs(obj.scale[2]) * 0.5 + 1;
          _cachedWorldBounds.expandByPoint(_rayProbePos.set(obj.position[0] - hx, obj.position[1] - hy, obj.position[2] - hz));
          _cachedWorldBounds.expandByPoint(_rayProbePos.set(obj.position[0] + hx, obj.position[1] + hy, obj.position[2] + hz));
        }
        if (isWaterObject(obj)) cachedHasWater = true;
        else if (isGlassSceneObj(obj) && (obj.material.reflectance === undefined || obj.material.reflectance > 0.01)) cachedHasGlass = true;
        else if (isReflectiveMetalObj(obj)) cachedHasMetal = true;
        if (!cachedHasEffects && obj.effects && obj.effects.some((ef) => ef.enabled !== false)) {
          cachedHasEffects = true;
        }
        if (!obj.negate) {
          const cutters = getCuttersForTarget(obj, list);
          if (cutters.length > 0) {
            cuttersMap.set(obj.id, cutters);
          }
        }
      }

      // Build cached shape + CSG colliders for exact physics walkthrough
      cachedColliders = [];
      colliderById.clear();
      for (const obj of list) {
        if (!obj.visible || obj.negate || obj.type === 'light' || isWaterObject(obj)) continue;
        const col = buildCachedCollider(obj, cuttersMap.get(obj.id) || []);
        cachedColliders.push(col);
        colliderById.set(obj.id, col);
      }

      for (const obj of list) {
        if (rt.collectedIds.has(obj.id) && isPlayingRef.current) continue;
        const hasCutters = cuttersMap.has(obj.id);
        const eligibleForInstancing =
          obj.visible &&
          obj.anchored &&
          obj.castShadow !== false &&
          !obj.negate &&
          !hasCutters &&
          !obj.textureId &&
          !obj.customTextureAssetId &&
          !obj.humanoid?.enabled &&
          obj.instancedGroup &&
          obj.type === 'block' &&
          !selSet.has(obj.id) &&
          obj.material.opacity >= 0.99;

        if (eligibleForInstancing && obj.instancedGroup) {
          const reflKey =
            obj.material.reflectance !== undefined && obj.material.reflectance <= 0.01
              ? 'nr'
              : (obj.material.reflectance ?? 0.5).toFixed(2);
          const bucketKey = `${obj.instancedGroup}:${obj.type}:${obj.material.metalness.toFixed(2)}:${obj.material.roughness.toFixed(2)}:${reflKey}`;
          const arr = batchBuckets.get(bucketKey) || [];
          arr.push(obj);
          batchBuckets.set(bucketKey, arr);
        } else {
          individual.push(obj);
        }
      }

      const resolvedLightingNow = cachedResolvedLighting;
      const isRealModeNow = resolvedLightingNow.mode === 'realistic';
      for (const [key, groupObjs] of batchBuckets.entries()) {
        if (groupObjs.length >= 3) {
          const sampleMat = groupObjs[0].material;
          const noRefl = sampleMat.reflectance !== undefined && sampleMat.reflectance <= 0.01;
          const mat = new THREE.MeshStandardMaterial({
            color: '#ffffff',
            roughness: noRefl ? 1.0 : sampleMat.roughness,
            metalness: noRefl ? 0.0 : sampleMat.metalness,
            envMapIntensity: noRefl ? 0.0 : isRealModeNow ? 1.12 * resolvedLightingNow.specularBoost : 1.0,
            shadowSide: THREE.FrontSide,
          });
          if (noRefl) {
            mat.envMap = null;
            mat.userData.noReflection = true;
          }
          const inst = new THREE.InstancedMesh(sharedGeos.box, mat, groupObjs.length);
          inst.castShadow = true;
          inst.receiveShadow = true;
          inst.layers.enable(1);
          inst.userData = { instancedKey: key };

          const ids: string[] = [];
          groupObjs.forEach((o, idx) => {
            _euler.set(o.rotation[0], o.rotation[1], o.rotation[2]);
            _quat.setFromEuler(_euler);
            _vec3.set(o.position[0], o.position[1], o.position[2]);
            _vec3b.set(o.scale[0], o.scale[1], o.scale[2]);
            _mat4.compose(_vec3, _quat, _vec3b);
            inst.setMatrixAt(idx, _mat4);
            _color.set(o.material.color);
            inst.setColorAt(idx, _color);
            ids.push(o.id);
          });
          inst.instanceMatrix.needsUpdate = true;
          if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
          inst.computeBoundingSphere();

          instancedGroup.add(inst);
          instancedInfoMap.set(key, { mesh: inst, instanceIds: ids });
          instancedBatchCount += groupObjs.length;
        } else {
          individual.push(...groupObjs);
        }
      }

      const bakeEnabled = lightingRef.current.bakeStaticLights === true;
      const buildToken = (scene.userData.buildToken || 0) + 1;
      scene.userData.buildToken = buildToken;
      const texLoader = new THREE.TextureLoader();
      const gltfLoader = new GLTFLoader();
      const objLoader = new OBJLoader();

      for (const obj of individual) {
        const group = buildSceneObjectGroup(obj, sharedGeos, studTexture, {
          bakeStaticLights: bakeEnabled,
          cutters: cuttersMap.get(obj.id),
          isPlaying: isPlayingRef.current,
          realisticLighting: isRealModeNow,
          isSoftwareGl,
          specularBoost: resolvedLightingNow.specularBoost,
          maxAnisotropy: maxAniso,
        });
        worldGroup.add(group);
        objectMap.set(obj.id, group);
        // Eye Adaptation Zone visual guide (visible in Studio only, invisible trigger in Play mode)
        if (obj.eyeAdapt) {
          if (isPlayingRef.current) {
            group.visible = false;
          } else if (obj.eyeAdapt.showGuideInStudio !== false) {
            const accentHex = obj.eyeAdapt.enabled ? '#00a2ff' : '#64748b';
            const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
            const edgeMat = new THREE.LineBasicMaterial({ color: accentHex, transparent: true, opacity: 0.9 });
            const wire = new THREE.LineSegments(edgeGeo, edgeMat);
            wire.scale.set(
              Math.max(0.1, obj.scale[0]),
              Math.max(0.1, obj.scale[1]),
              Math.max(0.1, obj.scale[2])
            );
            wire.raycast = () => {};
            group.add(wire);

            // Direction arrow showing required entry direction into the zone
            const dirMap: Record<string, THREE.Vector3> = {
              front: new THREE.Vector3(0, 0, -1),
              back: new THREE.Vector3(0, 0, 1),
              left: new THREE.Vector3(-1, 0, 0),
              right: new THREE.Vector3(1, 0, 0),
              top: new THREE.Vector3(0, 1, 0),
              bottom: new THREE.Vector3(0, -1, 0),
            };
            const arrowDir = dirMap[obj.eyeAdapt.direction];
            if (arrowDir) {
              const arrow = new THREE.ArrowHelper(
                arrowDir,
                new THREE.Vector3(0, 0, 0),
                Math.max(1.8, Math.min(4.0, Math.max(obj.scale[0], obj.scale[2]) * 0.45)),
                obj.eyeAdapt.enabled ? 0xff2a3c : 0x94a3b8,
                0.65,
                0.42
              );
              arrow.traverse((n) => {
                n.raycast = () => {};
              });
              group.add(arrow);
            }
          }
        }
        if (obj.humanoid?.enabled && obj.humanoid.autoIdleAnim && !activeHumanoidAnims.has(obj.id)) {
          activeHumanoidAnims.set(obj.id, {
            clipName: obj.humanoid.autoIdleAnim,
            elapsed: 0,
            fadeElapsed: 0.5,
            fadeDuration: 0.5,
            prevRotations: {},
          });
        }

        // Asynchronously hydrate custom imported decal images
        hydratePendingDecals(
          group,
          texLoader,
          () => disposed || scene.userData.buildToken !== buildToken,
          maxAniso,
          requestRender
        );

        // Asynchronously hydrate custom imported image texture (supports world/stretch/custom UV tiling + offsets)
        const pendingTex = group.userData.pendingCustomTexture as
          | {
              assetId: string;
              repeatX: number;
              repeatY: number;
              manualRepeat?: boolean;
              tileMode?: 'world' | 'stretch' | 'custom';
              offsetX?: number;
              offsetY?: number;
            }
          | undefined;
        if (pendingTex) {
          getAssetObjectUrl(pendingTex.assetId).then((url) => {
            if (!url || disposed || scene.userData.buildToken !== buildToken) return;
            texLoader.load(url, (tex) => {
              if (disposed || scene.userData.buildToken !== buildToken) {
                tex.dispose();
                return;
              }
              tex.wrapS = THREE.RepeatWrapping;
              tex.wrapT = THREE.RepeatWrapping;
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.anisotropy = maxAniso;
              const tMode = pendingTex.tileMode || 'world';
              const isBoxTiled = tMode === 'world' && obj.type === 'block' && (!obj.bevelRadius || obj.bevelRadius <= 0.005);
              if (tMode === 'stretch' || isBoxTiled) {
                tex.repeat.set(1, 1);
              } else {
                tex.repeat.set(
                  pendingTex.manualRepeat ? pendingTex.repeatX : Math.max(1, obj.scale[0] / 3.5),
                  pendingTex.manualRepeat ? pendingTex.repeatY : Math.max(1, obj.scale[2] / 3.5)
                );
              }
              tex.offset.set(pendingTex.offsetX ?? 0, pendingTex.offsetY ?? 0);
              group.traverse((child) => {
                if ((child as THREE.Mesh).isMesh && !child.userData?.isDecal) {
                  const mesh = child as THREE.Mesh;
                  if (isBoxTiled && mesh.geometry === sharedGeos.box) {
                    mesh.geometry = applyWorldTiledBoxUVs(
                      sharedGeos.box,
                      obj.scale[0],
                      obj.scale[1],
                      obj.scale[2],
                      3.5,
                      pendingTex.manualRepeat ? [pendingTex.repeatX, pendingTex.repeatY] : undefined
                    );
                  }
                  const std = mesh.material as THREE.MeshStandardMaterial;
                  if (std) {
                    if (std.map && !std.map.userData.shared) std.map.dispose();
                    std.map = tex;
                    if (isRealModeNow && !std.userData?.noReflection) {
                      std.envMapIntensity = Math.max(std.envMapIntensity ?? 1, 1.05 * resolvedLightingNow.specularBoost);
                    }
                    std.needsUpdate = true;
                  }
                }
              });
              requestRender();
            });
          });
        }

        // Asynchronously hydrate custom imported 3D model (.glb / .gltf / .obj)
        const pendingModel = group.userData.pendingCustomModel as
          | { assetId: string; format: 'glb' | 'gltf' | 'obj'; castShadow: boolean }
          | undefined;
        if (pendingModel) {
          getAssetObjectUrl(pendingModel.assetId).then((url) => {
            if (!url || disposed || scene.userData.buildToken !== buildToken) return;
            const mountLoaded = (loadedRoot: THREE.Object3D) => {
              if (disposed || scene.userData.buildToken !== buildToken) {
                disposeObjectGroup(loadedRoot);
                return;
              }
              // Normalize to unit cube centered at origin so group.scale controls real world meters
              const box = new THREE.Box3().setFromObject(loadedRoot);
              const size = new THREE.Vector3();
              const center = new THREE.Vector3();
              box.getSize(size);
              box.getCenter(center);
              const maxDim = Math.max(size.x, size.y, size.z, 0.001);
              const norm = 1 / maxDim;
              loadedRoot.scale.setScalar(norm);
              loadedRoot.position.set(-center.x * norm, -center.y * norm, -center.z * norm);
              loadedRoot.traverse((child) => {
                if ((child as THREE.Mesh).isMesh) {
                  const m = child as THREE.Mesh;
                  m.castShadow = pendingModel.castShadow;
                  m.receiveShadow = true;
                  m.layers.enable(1);
                  m.userData = { ...m.userData, objectId: obj.id };
                }
              });
              // Remove placeholder wireframe
              const placeholders = group.children.filter((c) => c.userData?.isModelPlaceholder);
              placeholders.forEach((p) => {
                group.remove(p);
                disposeObjectGroup(p);
              });
              group.add(loadedRoot);
              syncSelection();
              requestRender();
            };

            if (pendingModel.format === 'obj') {
              objLoader.load(url, (objRoot) => mountLoaded(objRoot), undefined, () => {});
            } else {
              gltfLoader.load(url, (gltf) => mountLoaded(gltf.scene), undefined, () => {});
            }
          });
        }
      }

      // Update world matrices immediately so raycasts inside Play Mode never sample stale origin matrices after a rebuild
      worldGroup.updateMatrixWorld(true);
      instancedGroup.updateMatrixWorld(true);

      // Build solid mesh + shadow-caster raycast lists for CSG collision & hitbox shadow/scattering checks
      solidRaycastTargets = [];
      shadowCasterRaycastTargets = [];
      for (const obj of list) {
        if (!obj.visible || obj.negate || isWaterObject(obj)) continue;
        if (obj.type === 'light' || obj.type === 'trigger' || obj.type === 'collectible') continue;
        if (rt.collectedIds.has(obj.id) && isPlayingRef.current) continue;
        const grp = objectMap.get(obj.id);
        if (!grp) continue;
        if (obj.collidable) {
          solidRaycastTargets.push(grp);
        }
        if (
          obj.id !== 'baseplate_main' &&
          obj.type !== 'spawn' &&
          obj.castShadow !== false &&
          !isGlassSceneObj(obj)
        ) {
          shadowCasterRaycastTargets.push(grp);
        }
      }
      if (instancedGroup.children.length > 0) {
        solidRaycastTargets.push(...instancedGroup.children);
        shadowCasterRaycastTargets.push(...instancedGroup.children);
      }

      // Sync unanchored & unlocked dynamic rigid bodies during Play Mode
      if (isPlayingRef.current) {
        const activeDynIds = new Set<string>();
        const measureBox = new THREE.Box3();
        for (const col of cachedColliders) {
          const o = col.obj;
          if (
            o.anchored ||
            o.locked ||
            !o.collidable ||
            o.type === 'trigger' ||
            o.type === 'collectible' ||
            rt.collectedIds.has(o.id)
          ) {
            continue;
          }
          const grp = objectMap.get(o.id);
          if (!grp) continue;
          activeDynIds.add(o.id);
          const existing = rt.dynamicBodies.get(o.id);
          if (existing) {
            syncDynamicColliderTransform(col, existing.pos, grp);
          } else {
            grp.updateMatrixWorld(true);
            measureBox.setFromObject(grp);
            const bottomOffset = Number.isFinite(measureBox.min.y)
              ? Math.max(0.05, grp.position.y - measureBox.min.y)
              : Math.max(0.25, o.scale[1] * 0.5);
            const halfExtents = new THREE.Vector3(
              Number.isFinite(measureBox.max.x)
                ? Math.max(0.15, (measureBox.max.x - measureBox.min.x) * 0.5)
                : Math.max(0.15, o.scale[0] * 0.5),
              Number.isFinite(measureBox.max.y)
                ? Math.max(0.15, (measureBox.max.y - measureBox.min.y) * 0.5)
                : Math.max(0.15, o.scale[1] * 0.5),
              Number.isFinite(measureBox.max.z)
                ? Math.max(0.15, (measureBox.max.z - measureBox.min.z) * 0.5)
                : Math.max(0.15, o.scale[2] * 0.5)
            );
            rt.dynamicBodies.set(o.id, {
              id: o.id,
              pos: grp.position.clone(),
              vel: new THREE.Vector3(),
              bottomOffset,
              halfExtents,
              grounded: false,
            });
          }
        }
        for (const id of rt.dynamicBodies.keys()) {
          if (!activeDynIds.has(id)) rt.dynamicBodies.delete(id);
        }
      }

      runBakeStaticLights();
      rebuildGlassCaustics();
      if (!hasReflectiveWorldParts()) {
        if (activeEnvTarget && activeEnvTarget !== skyEnvTarget) {
          activeEnvTarget.dispose();
          activeEnvTarget = null;
        }
        lastBakedEnvSig = '';
        scene.environment = skyEnvTarget.texture;
        cubeEnvDirty = false;
      } else {
        const nextBakedSig = computeBakedEnvSig();
        if (activeEnvTarget && activeEnvTarget !== skyEnvTarget && nextBakedSig === lastBakedEnvSig) {
          // Immediately reuse the baked lighting reflection map across newly built water/metal/glass meshes!
          scene.environment = activeEnvTarget.texture;
          bindBakedReflectionEnv(activeEnvTarget.texture);
          cubeEnvDirty = false;
        } else {
          bindBakedReflectionEnv(activeEnvTarget ? activeEnvTarget.texture : skyEnvTarget.texture);
          cubeEnvDirty = true;
        }
      }
      lastKeyLightSpan = NaN;
      renderer.shadowMap.needsUpdate = true;
      if (isPlayingRef.current) {
        const rtNow = runtimeStateRef.current;
        rebuildLightRays(rtNow.playerPos.x, rtNow.playerPos.y, rtNow.playerPos.z, true);
      } else {
        rebuildLightRays(orbit.target.x, orbit.target.y, orbit.target.z, true);
      }
      syncSelection();
      requestRender();
    };
    rebuildSceneRef.current = rebuildScene;

    const syncSelection = () => {
      clearMultiSelectionHelpers();
      if (isPlayingRef.current) {
        transformControls.detach();
        selectionHelper.visible = false;
        return;
      }

      const rawIds = selectedIdsRef.current.length > 0
        ? selectedIdsRef.current
        : selectedIdRef.current
        ? [selectedIdRef.current]
        : [];
      const uniqueIds = Array.from(new Set(rawIds));
      const validPairs: Array<{ obj: SceneObject; group: THREE.Group }> = [];
      let needsUninstance = false;
      for (const id of uniqueIds) {
        const objDef = objectsRef.current.find((o) => o.id === id);
        if (!objDef || !objDef.visible) continue;
        const grp = objectMap.get(id);
        if (grp) {
          validPairs.push({ obj: objDef, group: grp });
        } else if (objDef.instancedGroup && objDef.type === 'block') {
          needsUninstance = true;
        }
      }
      if (needsUninstance && !isDraggingGizmo) {
        rebuildSceneRef.current();
        return;
      }

      if (validPairs.length === 0) {
        transformControls.detach();
        selectionHelper.visible = false;
        requestRender();
        return;
      }

      if (validPairs.length === 1) {
        const { obj: objDef, group } = validPairs[0];
        if (!objDef.locked) {
          transformControls.attach(group);
          const box = new THREE.Box3().setFromObject(group);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const modelRadius = Math.max(0.8, size.length() * 0.55);
          const camDist = Math.max(2, camera.position.distanceTo(center));
          const desiredSize = Math.max(1.35, Math.min(3.4, (modelRadius * 1.4) / (camDist * 0.14)));
          transformControls.setSize(desiredSize);
        } else {
          transformControls.detach();
        }
        selectionHelper.setFromObject(group);
        selectionHelper.visible = true;
        requestRender();
        return;
      }

      // Multi-select: draw BoxHelper around every selected object and attach TransformControls to shared centroid pivot
      const unionBox = new THREE.Box3();
      const centroid = new THREE.Vector3();
      const unlockedPairs = validPairs.filter((p) => !p.obj.locked);

      for (const { obj, group } of validPairs) {
        const color = obj.id === selectedIdRef.current ? 0x38bdf8 : 0x60a5fa;
        const h = new THREE.BoxHelper(group, color);
        h.userData = { targetGroup: group };
        multiSelectionHelpersGroup.add(h);
        unionBox.expandByObject(group);
        centroid.add(group.position);
      }
      selectionHelper.visible = false;

      if (unlockedPairs.length > 0) {
        centroid.multiplyScalar(1 / validPairs.length);
        multiPivot.position.copy(centroid);
        multiPivot.rotation.set(0, 0, 0);
        multiPivot.scale.set(1, 1, 1);
        multiPivot.updateMatrixWorld(true);
        transformControls.attach(multiPivot);

        const size = unionBox.getSize(new THREE.Vector3());
        const modelRadius = Math.max(1.0, size.length() * 0.5);
        const camDist = Math.max(2, camera.position.distanceTo(centroid));
        const desiredSize = Math.max(1.4, Math.min(3.6, (modelRadius * 1.2) / (camDist * 0.14)));
        transformControls.setSize(desiredSize);
      } else {
        transformControls.detach();
      }
      requestRender();
    };
    syncSelectionRef.current = syncSelection;

    runtimeStateRef.current.focusObject = (id: string) => {
      const target = objectsRef.current.find((o) => o.id === id);
      if (!target) return;
      const dist = Math.max(8, Math.max(target.scale[0], target.scale[1], target.scale[2]) * 2.2);
      camera.position.set(
        target.position[0] + dist * 0.7,
        target.position[1] + dist * 0.55,
        target.position[2] + dist * 0.7
      );
      camera.lookAt(target.position[0], target.position[1], target.position[2]);
      syncStudioAnglesFromCamera();
      if (keyLight.castShadow) {
        updateKeyLightForTarget(orbit.target.x, orbit.target.y, orbit.target.z);
      }
      emitStudioCamera(true);
      requestRender();
    };

    runtimeStateRef.current.applyRuntimeColor = (idOrName: string, hex: string) => {
      const target = objectsRef.current.find((o) => o.id === idOrName || o.name === idOrName);
      if (!target) return;
      const grp = objectMap.get(target.id);
      if (grp) {
        grp.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
            if (mat && mat.color) {
              mat.color.set(hex);
            }
          }
        });
        requestRender();
      }
    };

    runtimeStateRef.current.getPlacementPosition = (scale: Vec3 = [2, 2, 2], opts?: { bottomPivot?: boolean }): Vec3 => {
      const halfH = opts?.bottomPivot ? 0 : Math.abs(scale[1] ?? 2) * 0.5;
      // 1) Raycast from the center of the Studio viewport to place directly onto whatever surface the creator is looking at
      if (solidRaycastTargets.length > 0) {
        _placeRaycaster.setFromCamera(_screenCenter, camera);
        _placeRaycaster.far = 36;
        const centerHits = _placeRaycaster.intersectObjects(solidRaycastTargets, true);
        for (const h of centerHits) {
          if (h.distance < 1.8) continue;
          const hitNormY = h.face?.normal
            ? _hitNorm.copy(h.face.normal).transformDirection(h.object.matrixWorld).y
            : 1;
          const baseSurfaceY =
            hitNormY >= 0.45
              ? h.point.y
              : findSupportSurfaceY(h.point.x, h.point.z, Math.max(h.point.y + 2, 60));
          return [
            Number(h.point.x.toFixed(2)),
            Number((baseSurfaceY + halfH).toFixed(2)),
            Number(h.point.z.toFixed(2)),
          ];
        }
      }
      // 2) Fallback: place ~7m directly in front of the Studio camera along horizontal look direction, seated on solid surface below
      camera.getWorldDirection(_placeDir);
      _placeHoriz.set(_placeDir.x, 0, _placeDir.z);
      if (_placeHoriz.lengthSq() < 0.0001) _placeHoriz.set(0, 0, -1);
      else _placeHoriz.normalize();
      const camDist = camera.position.distanceTo(orbit.target);
      const forwardDist = Math.max(4.5, Math.min(11, camDist * 0.72));
      const px = camera.position.x + _placeHoriz.x * forwardDist;
      const pz = camera.position.z + _placeHoriz.z * forwardDist;
      const surfaceY = findSupportSurfaceY(px, pz, Math.max(60, camera.position.y + 12));
      return [
        Number(px.toFixed(2)),
        Number((surfaceY + halfH).toFixed(2)),
        Number(pz.toFixed(2)),
      ];
    };

    runtimeStateRef.current.emitRuntimeEffect = (targetIdOrName: string, effectType: PartEffectType) => {
      const target = objectsRef.current.find((o) => o.id === targetIdOrName || o.name === targetIdOrName);
      if (!target) return;
      const grp = objectMap.get(target.id);
      if (grp) {
        const tempObj: SceneObject = {
          ...target,
          decals: [],
          effects: [
            {
              id: `rt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              type: effectType,
              enabled: true,
              color:
                effectType === 'fire'
                  ? '#fb923c'
                  : effectType === 'explosion'
                  ? '#f97316'
                  : effectType === 'smoke'
                  ? '#cbd5e1'
                  : effectType === 'volumetric_cone'
                  ? '#fef08a'
                  : '#38bdf8',
              secondaryColor: effectType === 'explosion' ? '#64748b' : effectType === 'fire' ? '#ef4444' : undefined,
              size: effectType === 'explosion' || effectType === 'smoke' ? 1.2 : 1.0,
              sizeStart: effectType === 'explosion' ? 0.5 : effectType === 'smoke' ? 0.65 : 0.75,
              sizeMid: effectType === 'explosion' ? 1.6 : effectType === 'smoke' ? 1.3 : 1.0,
              sizeEnd: effectType === 'explosion' ? 2.1 : effectType === 'smoke' ? 1.9 : 0.25,
              rate: effectType === 'explosion' ? 36 : 28,
              speed: effectType === 'explosion' ? 3.2 : 2.0,
              lifetime: effectType === 'smoke' ? 2.4 : 1.3,
              spread: effectType === 'explosion' ? 1.85 : 0.55,
              direction: effectType === 'explosion' ? 'outward' : 'up',
              opacity: effectType === 'volumetric_cone' ? 0.28 : 0.88,
            },
          ],
        };
        attachPartEffectsAndDecals(tempObj, grp, maxAniso);
        requestRender();
      }
    };

    // TransformControls event wiring (stable single + multi-select pivot dragging with non-sinking center clamp)
    transformControls.addEventListener('dragging-changed', (ev) => {
      const dragging = Boolean(ev.value);
      isDraggingGizmo = dragging;
      orbit.enabled = false;

      const attached = transformControls.object;
      if (dragging && attached) {
        draggedIdsSet.clear();
        if (attached === multiPivot) {
          multiPivot.updateMatrixWorld(true);
          multiDragInitialPivotInv = multiPivot.matrixWorld.clone().invert();
          const ids = selectedIdsRef.current.length > 0 ? selectedIdsRef.current : [];
          multiDragTargets = [];
          _dragBox.makeEmpty();
          for (const id of ids) {
            const def = objectsRef.current.find((o) => o.id === id);
            const grp = objectMap.get(id);
            if (def && grp && !def.locked) {
              grp.updateMatrixWorld(true);
              draggedIdsSet.add(id);
              _dragBox.expandByObject(grp);
              multiDragTargets.push({
                id,
                group: grp,
                startWorld: grp.matrixWorld.clone(),
              });
            }
          }
          dragBottomOffset = !_dragBox.isEmpty()
            ? Math.max(0.05, multiPivot.position.y - _dragBox.min.y)
            : 0.5;
        } else {
          const singleId = attached.userData.objectId as string | undefined;
          if (singleId) draggedIdsSet.add(singleId);
          attached.updateMatrixWorld(true);
          _dragBox.setFromObject(attached);
          dragBottomOffset = !_dragBox.isEmpty()
            ? Math.max(0.05, attached.position.y - _dragBox.min.y)
            : Math.max(0.05, Math.abs(attached.scale.y) * 0.5);
        }
        return;
      }

      if (!dragging && attached) {
        draggedIdsSet.clear();
        if (attached === multiPivot && multiDragTargets.length > 0) {
          const updates = multiDragTargets.map(({ id, group }) => ({
            id,
            position: [
              Number(group.position.x.toFixed(2)),
              Number(group.position.y.toFixed(2)),
              Number(group.position.z.toFixed(2)),
            ] as Vec3,
            rotation: [
              Number(group.rotation.x.toFixed(3)),
              Number(group.rotation.y.toFixed(3)),
              Number(group.rotation.z.toFixed(3)),
            ] as Vec3,
            scale: [
              Math.max(0.1, Number(group.scale.x.toFixed(2))),
              Math.max(0.1, Number(group.scale.y.toFixed(2))),
              Math.max(0.1, Number(group.scale.z.toFixed(2))),
            ] as Vec3,
          }));
          multiDragTargets = [];
          if (onCommitBatchRef.current) {
            onCommitBatchRef.current(updates);
          } else {
            updates.forEach((u) => onCommitRef.current(u.id, u.position, u.rotation, u.scale));
          }
        } else {
          const g = attached;
          const id = g.userData.objectId as string | undefined;
          if (id) {
            onCommitRef.current(
              id,
              [Number(g.position.x.toFixed(2)), Number(g.position.y.toFixed(2)), Number(g.position.z.toFixed(2))],
              [Number(g.rotation.x.toFixed(3)), Number(g.rotation.y.toFixed(3)), Number(g.rotation.z.toFixed(3))],
              [
                Math.max(0.1, Number(g.scale.x.toFixed(2))),
                Math.max(0.1, Number(g.scale.y.toFixed(2))),
                Math.max(0.1, Number(g.scale.z.toFixed(2))),
              ]
            );
          }
        }
        if (pendingRebuildAfterDrag) {
          pendingRebuildAfterDrag = false;
          rebuildSceneRef.current();
        }
        setDragHud(null);
      } else if (!dragging) {
        draggedIdsSet.clear();
        setDragHud(null);
      }
    });

    const _deltaMat = new THREE.Matrix4();
    const _nextMat = new THREE.Matrix4();
    const _decompPos = new THREE.Vector3();
    const _decompQuat = new THREE.Quaternion();
    const _decompScale = new THREE.Vector3();

    transformControls.addEventListener('objectChange', () => {
      if (isDraggingGizmo && transformControls.object) {
        const obj = transformControls.object;
        const m = transformControls.mode;
        const axis = transformControls.axis;

        // Only snap onto supporting surfaces when dragging the CENTER free-move handle ('XYZ').
        // Arrow drags (X/Y/Z), planar drags (XY/XZ/YZ), rotate, and scale move freely and may sink under parts.
        if (m === 'translate' && axis === 'XYZ') {
          const isBaseplateDrag = draggedIdsSet.has('baseplate_main');
          if (!isBaseplateDrag) {
            const probeTopY = obj.position.y + dragBottomOffset + 1.8;
            const supportY = findSupportSurfaceY(obj.position.x, obj.position.z, probeTopY, draggedIdsSet);
            const minPivotY = supportY + dragBottomOffset;
            if (obj.position.y < minPivotY) {
              obj.position.y = minPivotY;
              obj.updateMatrixWorld(true);
            }
          }
        }

        if (obj === multiPivot && multiDragTargets.length > 0) {
          multiPivot.updateMatrixWorld(true);
          _deltaMat.copy(multiPivot.matrixWorld).multiply(multiDragInitialPivotInv);
          for (const item of multiDragTargets) {
            _nextMat.copy(_deltaMat).multiply(item.startWorld);
            _nextMat.decompose(_decompPos, _decompQuat, _decompScale);
            item.group.position.copy(_decompPos);
            item.group.quaternion.copy(_decompQuat);
            item.group.scale.set(
              Math.max(0.1, _decompScale.x),
              Math.max(0.1, _decompScale.y),
              Math.max(0.1, _decompScale.z)
            );
            item.group.updateMatrixWorld(true);
          }
        }

        if (m === 'rotate') {
          const deg = (r: number) => Math.round((r * 180) / Math.PI);
          setDragHud(`ROT  X:${deg(obj.rotation.x)}°  Y:${deg(obj.rotation.y)}°  Z:${deg(obj.rotation.z)}°`);
        } else if (m === 'scale') {
          setDragHud(`SIZE  X:${obj.scale.x.toFixed(2)}  Y:${obj.scale.y.toFixed(2)}  Z:${obj.scale.z.toFixed(2)}`);
        } else {
          setDragHud(`POS  X:${obj.position.x.toFixed(2)}  Y:${obj.position.y.toFixed(2)}  Z:${obj.position.z.toFixed(2)}`);
        }
      }
      if (selectionHelper.visible) selectionHelper.update();
      for (const child of multiSelectionHelpersGroup.children) {
        (child as THREE.BoxHelper).update();
      }
      requestRender();
    });

    orbit.addEventListener('change', () => {
      if (!isPlayingRef.current) {
        if (keyLight.castShadow) {
          updateKeyLightForTarget(orbit.target.x, orbit.target.y, orbit.target.z);
        }
        rebuildLightRays(orbit.target.x, orbit.target.y, orbit.target.z, false);
        requestRender();
      }
    });

    // Raycasting for object click picking, right-click & mobile long-press context menu (Build Mode) & camera look (Play Mode)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const camCollisionRaycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };
    let isLookingPlayCam = false;
    let lastLookPos = { x: 0, y: 0 };
    let lookPointerId: number | null = null;
    const activeTouchPointers = new Map<number, { x: number; y: number }>();
    let prevPinchDist: number | null = null;
    let longPressTimer: number | null = null;
    let longPressTriggered = false;

    const clearLongPress = () => {
      if (longPressTimer !== null) {
        window.clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };

    const pickObjectIdAtClient = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_pointer, camera);

      const targets: THREE.Object3D[] = [...worldGroup.children, ...instancedGroup.children];
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const hit = hits[0];
        if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
          const key = hit.object.userData.instancedKey as string;
          const info = instancedInfoMap.get(key);
          return info?.instanceIds[hit.instanceId] ?? null;
        }
        return (hit.object.userData.objectId as string) || null;
      }
      return null;
    };

    const openContextForClient = (clientX: number, clientY: number) => {
      if (isPlayingRef.current || !onContextMenuRef.current) return;
      const pickedId = pickObjectIdAtClient(clientX, clientY);
      if (pickedId) {
        if (!selectedIdsRef.current.includes(pickedId)) {
          if (onSelectManyRef.current) onSelectManyRef.current([pickedId], pickedId);
          else onSelectRef.current(pickedId);
        }
      }
      onContextMenuRef.current({ objectId: pickedId, clientX, clientY });
    };

    const adjustTargetZoom = (deltaDist: number) => {
      const camCfg = cameraCfgRef.current;
      const allowFP = camCfg?.allowFirstPersonZoom !== false;
      const minZ = allowFP ? Math.min(0.5, camCfg?.minZoom ?? 0.5) : Math.max(1.2, camCfg?.minZoom ?? 2);
      const maxZ = camCfg?.maxZoom ?? 32;
      runtimeStateRef.current.targetCameraDist = Math.max(
        minZ,
        Math.min(maxZ, runtimeStateRef.current.targetCameraDist + deltaDist)
      );
    };

    const onPointerDown = (ev: PointerEvent) => {
      soundEngine.unlock();
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
      longPressTriggered = false;
      clearLongPress();

      if (isPlayingRef.current) {
        if (ev.pointerType === 'touch') {
          activeTouchPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
          if (activeTouchPointers.size === 2) {
            const pts = Array.from(activeTouchPointers.values());
            prevPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            isLookingPlayCam = false;
            return;
          }
        }
        if (lookPointerId === null) {
          isLookingPlayCam = true;
          lookPointerId = ev.pointerId;
          lastLookPos = { x: ev.clientX, y: ev.clientY };
          if (ev.button === 2) {
            ev.preventDefault();
          }
          try {
            renderer.domElement.setPointerCapture(ev.pointerId);
          } catch {
            // Ignore capture errors on synthetic events
          }
        }
      } else {
        if (ev.pointerType === 'touch') {
          activeTouchPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
          if (activeTouchPointers.size === 2) {
            const pts = Array.from(activeTouchPointers.values());
            prevPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            lookPointerId = null;
            isLookingPlayCam = false;
            clearLongPress();
            return;
          }
        }
        if (!isDraggingGizmo && transformControls.axis === null && lookPointerId === null) {
          lookPointerId = ev.pointerId;
          isLookingPlayCam = false; // becomes true once dragged past 4px so clicks still select parts
          lastLookPos = { x: ev.clientX, y: ev.clientY };
        }
        if (ev.pointerType === 'touch' && ev.button === 0 && !isDraggingGizmo) {
          const downX = ev.clientX;
          const downY = ev.clientY;
          longPressTimer = window.setTimeout(() => {
            longPressTimer = null;
            if (!isDraggingGizmo && !isPlayingRef.current && !isLookingPlayCam) {
              longPressTriggered = true;
              openContextForClient(downX, downY);
            }
          }, 440);
        }
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!isPlayingRef.current && longPressTimer !== null) {
        if (Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y) > 10) {
          clearLongPress();
        }
      }
      if (ev.pointerType === 'touch' && activeTouchPointers.has(ev.pointerId)) {
        activeTouchPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (activeTouchPointers.size === 2) {
          const pts = Array.from(activeTouchPointers.values());
          const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (prevPinchDist !== null && Math.abs(d - prevPinchDist) > 0.5) {
            if (isPlayingRef.current) {
              adjustTargetZoom((prevPinchDist - d) * 0.045);
            } else {
              _studioLookDir.set(0, 0, -1).applyQuaternion(camera.quaternion);
              camera.position.addScaledVector(_studioLookDir, (d - prevPinchDist) * 0.08);
              orbit.target.copy(camera.position).addScaledVector(_studioLookDir, 8);
              if (keyLight.castShadow) updateKeyLightForTarget(orbit.target.x, orbit.target.y, orbit.target.z);
              emitStudioCamera(false);
              requestRender();
            }
          }
          prevPinchDist = d;
          return;
        }
      }

      if (isPlayingRef.current && isLookingPlayCam && ev.pointerId === lookPointerId) {
        const dx = ev.clientX - lastLookPos.x;
        const dy = ev.clientY - lastLookPos.y;
        lastLookPos = { x: ev.clientX, y: ev.clientY };
        const sens = Math.max(0.2, Math.min(2.5, cameraSensRef.current));
        const rt = runtimeStateRef.current;
        // Free 360° horizontal yaw + strict [-90°, +90°] pitch clamp (no inverted gimbal flip)
        const minPitch = -Math.PI * 0.499;
        const maxPitch = Math.PI * 0.499;
        rt.cameraYaw -= dx * 0.007 * sens;
        rt.cameraPitch = Math.max(minPitch, Math.min(maxPitch, rt.cameraPitch + dy * 0.006 * sens));
      } else if (!isPlayingRef.current && !isDraggingGizmo && ev.pointerId === lookPointerId) {
        if (transformControls.axis !== null) {
          isLookingPlayCam = false;
          lookPointerId = null;
          return;
        }
        const totalMove = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
        if (!isLookingPlayCam && totalMove > 4) {
          isLookingPlayCam = true;
          clearLongPress();
          try {
            renderer.domElement.setPointerCapture(ev.pointerId);
          } catch {
            // ignore
          }
        }
        if (isLookingPlayCam) {
          const dx = ev.clientX - lastLookPos.x;
          const dy = ev.clientY - lastLookPos.y;
          lastLookPos = { x: ev.clientX, y: ev.clientY };
          const sens = Math.max(0.2, Math.min(2.5, cameraSensRef.current));
          const minPitch = -Math.PI * 0.495;
          const maxPitch = Math.PI * 0.495;
          // Free-look rotation directly at camera position (first-person fly style, zero orbit pivot)
          studioCamYaw -= dx * 0.0062 * sens;
          studioCamPitch = Math.max(minPitch, Math.min(maxPitch, studioCamPitch - dy * 0.0056 * sens));
          applyStudioCameraRotation();
          requestRender();
        }
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      clearLongPress();
      activeTouchPointers.delete(ev.pointerId);
      if (activeTouchPointers.size < 2) {
        prevPinchDist = null;
      }
      if (ev.pointerId === lookPointerId) {
        const wasLookingStudio = !isPlayingRef.current && isLookingPlayCam;
        isLookingPlayCam = false;
        lookPointerId = null;
        try {
          if (renderer.domElement.hasPointerCapture(ev.pointerId)) {
            renderer.domElement.releasePointerCapture(ev.pointerId);
          }
        } catch {
          // Ignore
        }
        if (wasLookingStudio) emitStudioCamera(true);
      }
      if (isPlayingRef.current || longPressTriggered || ev.button === 2) return;
      const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (dist > 5) return; // Was rotating camera or gizmo dragging

      const pickedId = pickObjectIdAtClient(ev.clientX, ev.clientY);
      const additive = ev.shiftKey || ev.ctrlKey || ev.metaKey || multiSelectModeRef.current;

      if (additive && onSelectManyRef.current) {
        if (!pickedId) return;
        const current = [...selectedIdsRef.current];
        const idx = current.indexOf(pickedId);
        if (idx >= 0) {
          current.splice(idx, 1);
          const nextPrimary = current.length > 0 ? current[current.length - 1] : null;
          onSelectManyRef.current(current, nextPrimary);
        } else {
          current.push(pickedId);
          onSelectManyRef.current(current, pickedId);
        }
      } else if (onSelectManyRef.current) {
        onSelectManyRef.current(pickedId ? [pickedId] : [], pickedId);
      } else {
        onSelectRef.current(pickedId);
      }
    };

    const onContextMenu = (ev: MouseEvent) => {
      ev.preventDefault();
      if (isPlayingRef.current) return;
      clearLongPress();
      const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (dist > 8) return; // Ignore right-drag look release
      openContextForClient(ev.clientX, ev.clientY);
    };

    const onWheel = (ev: WheelEvent) => {
      if (isPlayingRef.current) {
        adjustTargetZoom(ev.deltaY * 0.012);
      } else {
        _studioLookDir.set(0, 0, -1).applyQuaternion(camera.quaternion);
        camera.position.addScaledVector(_studioLookDir, -ev.deltaY * 0.035);
        orbit.target.copy(camera.position).addScaledVector(_studioLookDir, 8);
        if (keyLight.castShadow) updateKeyLightForTarget(orbit.target.x, orbit.target.y, orbit.target.z);
        emitStudioCamera(false);
        requestRender();
      }
    };

    const onGizmoEvent = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          mode: GizmoMode;
          space?: 'world' | 'local';
          snap: boolean;
          snapStep?: number;
          rotateSnapDeg?: number;
        }>
      ).detail;
      if (!detail) return;
      const tStep = Math.max(0.01, detail.snapStep ?? 0.5);
      const rRad = ((detail.rotateSnapDeg ?? 15) * Math.PI) / 180;
      transformControls.setMode(detail.mode);
      if (detail.space === 'local' || detail.space === 'world') {
        transformControls.setSpace(detail.space);
      }
      transformControls.setTranslationSnap(detail.snap ? tStep : null);
      transformControls.setRotationSnap(detail.snap ? rRad : null);
      transformControls.setScaleSnap(detail.snap ? Math.min(0.25, tStep) : null);
      requestRender();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('korabox:gizmo', onGizmoEvent);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

    // Keyboard movement in Play Mode and keyboard camera movement in Studio.
    const studioCameraKeys = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'KeyE',
      'KeyQ',
      'ArrowUp',
      'ArrowLeft',
      'ArrowDown',
      'ArrowRight',
    ]);
    const onKeyDown = (ev: KeyboardEvent) => {
      soundEngine.unlock();
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      runtimeStateRef.current.keys.add(ev.code);
      if (isPlayingRef.current && ev.code === 'Space') {
        ev.preventDefault();
      } else if (!isPlayingRef.current && studioCameraKeys.has(ev.code)) {
        ev.preventDefault();
        syncStudioKeyboardMove();
      }
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      runtimeStateRef.current.keys.delete(ev.code);
      if (!isPlayingRef.current && studioCameraKeys.has(ev.code)) {
        syncStudioKeyboardMove();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // Responsive ResizeObserver
    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    // Play Mode physics + Humanoid keyframe animation + cross-platform multiplayer loop
    const stepPlay = (dt: number, elapsedSec: number) => {
      const rt = runtimeStateRef.current;
      const phys = physicsRef.current;
      const camCfg = cameraCfgRef.current;
      const list = objectsRef.current;

      // Spin collectible props gently
      for (const grp of objectMap.values()) {
        if (grp.userData.spinTarget && grp.visible) {
          grp.rotation.y += dt * 1.8;
        }
      }

      // Animate water surface ripples & attached part effects (particles / beams / volumetric cones)
      if (!maxFpsRef.current) {
        if (cachedHasWater) updateAnimatedWaterInRoot(worldGroup, elapsedSec);
        if (cachedHasEffects) updatePartEffectsInRoot(worldGroup, dt, elapsedSec);
      }

      // Advance keyframe animations for any Humanoid-rigged objects (cull distant when Focus Sharpness active)
      const clips = animationsRef.current;
      const focusSharpActive = focusSharpnessRef.current || maxFpsRef.current;
      for (const [objId, animState] of activeHumanoidAnims.entries()) {
        const grp = objectMap.get(objId);
        if (focusSharpActive && grp && camera.position.distanceToSquared(grp.position) > 65 * 65) {
          continue;
        }
        const boneMap = grp?.userData.boneMap as Map<string, THREE.Object3D> | undefined;
        const clip = clips.find((c) => c.name === animState.clipName || c.id === animState.clipName);
        if (!boneMap || !clip || clip.keyframes.length === 0) continue;

        let trackMap = _sortedNpcTracks.get(clip.keyframes);
        if (!trackMap) {
          trackMap = new Map();
          for (let ki = 0; ki < clip.keyframes.length; ki++) {
            const kf = clip.keyframes[ki];
            let arr = trackMap.get(kf.boneId);
            if (!arr) {
              arr = [];
              trackMap.set(kf.boneId, arr);
            }
            arr.push(kf);
          }
          for (const arr of trackMap.values()) {
            arr.sort((a, b) => a.time - b.time);
          }
          _sortedNpcTracks.set(clip.keyframes, trackMap);
        }

        animState.elapsed += dt;
        animState.fadeElapsed = Math.min(animState.fadeDuration, animState.fadeElapsed + dt);
        const rawNpcFade = animState.fadeDuration > 0 ? animState.fadeElapsed / animState.fadeDuration : 1;
        const npcFadeW = rawNpcFade * rawNpcFade * (3 - 2 * rawNpcFade);
        const dur = Math.max(0.1, clip.duration);
        const t = clip.loop ? animState.elapsed % dur : Math.min(dur, animState.elapsed);

        for (const [boneId, boneObj] of boneMap.entries()) {
          const kfs = trackMap.get(boneId);
          if (!kfs || kfs.length === 0) continue;
          let prev = kfs[0];
          let next = kfs[kfs.length - 1];
          for (let i = 0; i < kfs.length; i += 1) {
            if (kfs[i].time <= t) prev = kfs[i];
            if (kfs[i].time >= t) {
              next = kfs[i];
              break;
            }
          }
          const span = next.time - prev.time;
          const rawAlpha = span > 0.0001 ? Math.max(0, Math.min(1, (t - prev.time) / span)) : 0;
          const alpha = evaluateAnimationEasing(
            rawAlpha,
            next.easing || prev.easing || 'linear',
            next.bezier || prev.bezier
          );
          const targetRx = THREE.MathUtils.lerp(prev.rotation[0], next.rotation[0], alpha);
          const targetRy = THREE.MathUtils.lerp(prev.rotation[1], next.rotation[1], alpha);
          const targetRz = THREE.MathUtils.lerp(prev.rotation[2], next.rotation[2], alpha);
          const fromRot = animState.prevRotations[boneId];
          if (fromRot && npcFadeW < 1) {
            boneObj.rotation.set(
              THREE.MathUtils.lerp(fromRot[0], targetRx, npcFadeW),
              THREE.MathUtils.lerp(fromRot[1], targetRy, npcFadeW),
              THREE.MathUtils.lerp(fromRot[2], targetRz, npcFadeW)
            );
          } else {
            boneObj.rotation.set(targetRx, targetRy, targetRz);
          }
          const basePos = boneObj.userData?.basePos as THREE.Vector3 | undefined;
          if (basePos && (prev.positionOffset || next.positionOffset)) {
            const p0 = prev.positionOffset || [0, 0, 0];
            const p1 = next.positionOffset || [0, 0, 0];
            boneObj.position.set(
              basePos.x + THREE.MathUtils.lerp(p0[0], p1[0], alpha),
              basePos.y + THREE.MathUtils.lerp(p0[1], p1[1], alpha),
              basePos.z + THREE.MathUtils.lerp(p0[2], p1[2], alpha)
            );
          }
          if (prev.scale || next.scale) {
            const s0 = prev.scale || [1, 1, 1];
            const s1 = next.scale || [1, 1, 1];
            boneObj.scale.set(
              THREE.MathUtils.lerp(s0[0], s1[0], alpha),
              THREE.MathUtils.lerp(s0[1], s1[1], alpha),
              THREE.MathUtils.lerp(s0[2], s1[2], alpha)
            );
          } else {
            boneObj.scale.set(1, 1, 1);
          }
        }
      }

      // Helper to resolve the owning collidable SceneObject from a mesh raycast hit (handles InstancedMesh + nested CSG cutters)
      const resolveHitObject = (hit: THREE.Intersection, ignoreObjectId?: string): SceneObject | null => {
        if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
          const key = hit.object.userData.instancedKey as string;
          const info = instancedInfoMap.get(key);
          const id = info?.instanceIds[hit.instanceId];
          if (!id || id === ignoreObjectId || rt.collectedIds.has(id)) return null;
          const col = colliderById.get(id);
          return col && col.obj.collidable ? col.obj : null;
        }
        let cur: THREE.Object3D | null = hit.object;
        while (cur) {
          const id = cur.userData?.objectId as string | undefined;
          if (id) {
            if (id === ignoreObjectId || rt.collectedIds.has(id)) return null;
            const col = colliderById.get(id);
            if (!col || !col.obj.collidable) return null;
            // Guard against ray hits strictly inside an active negate cutter volume
            if (col.cutters.length > 0 && isHitInsideAnyCutter(hit.point, col)) {
              return null;
            }
            return col.obj;
          }
          cur = cur.parent;
        }
        return null;
      };

      if (phys.enabled) {
        let moveX = rt.touchMove.x;
        let moveZ = rt.touchMove.z;
        if (rt.keys.has('KeyA') || rt.keys.has('ArrowLeft')) moveX -= 1;
        if (rt.keys.has('KeyD') || rt.keys.has('ArrowRight')) moveX += 1;
        if (rt.keys.has('KeyW') || rt.keys.has('ArrowUp')) moveZ -= 1;
        if (rt.keys.has('KeyS') || rt.keys.has('ArrowDown')) moveZ += 1;

        const isSprinting = rt.keys.has('ShiftLeft') || rt.keys.has('ShiftRight');
        const targetSpeed = isSprinting ? (phys.runSpeed ?? phys.walkSpeed * 1.55) : phys.walkSpeed;
        const accel = rt.grounded ? 12 : 12 * (phys.airControl ?? 0.72);

        const isFirstPersonInput =
          Boolean(camCfg?.firstPersonOnly) ||
          (camCfg?.allowFirstPersonZoom !== false && rt.cameraDist <= 0.85);

        rt.climbKickTimer = Math.max(0, rt.climbKickTimer - dt);
        const mag = Math.hypot(moveX, moveZ);
        let desiredWorldX = 0;
        let desiredWorldZ = 0;
        if (mag > 0.01) {
          moveX /= Math.max(1, mag);
          moveZ /= Math.max(1, mag);
          const sinY = Math.sin(rt.cameraYaw);
          const cosY = Math.cos(rt.cameraYaw);
          const worldDx = moveX * cosY + moveZ * sinY;
          const worldDz = -moveX * sinY + moveZ * cosY;
          desiredWorldX = worldDx;
          desiredWorldZ = worldDz;
          if (rt.climbKickTimer > 0) {
            // Preserve outward kickback off a ladder even if W is still held into it
            const outDot = worldDx * rt.climbNormal.x + worldDz * rt.climbNormal.z;
            const steerDx = outDot < 0 ? worldDx - outDot * rt.climbNormal.x : worldDx;
            const steerDz = outDot < 0 ? worldDz - outDot * rt.climbNormal.z : worldDz;
            rt.playerVel.x = THREE.MathUtils.damp(rt.playerVel.x, steerDx * targetSpeed + rt.climbNormal.x * 5.2, 6, dt);
            rt.playerVel.z = THREE.MathUtils.damp(rt.playerVel.z, steerDz * targetSpeed + rt.climbNormal.z * 5.2, 6, dt);
          } else {
            rt.playerVel.x = THREE.MathUtils.damp(rt.playerVel.x, worldDx * targetSpeed, accel, dt);
            rt.playerVel.z = THREE.MathUtils.damp(rt.playerVel.z, worldDz * targetSpeed, accel, dt);
          }
          if (isFirstPersonInput) {
            rt.playerYaw = rt.cameraYaw;
          } else if (rt.climbKickTimer <= 0) {
            const targetYaw = Math.atan2(-worldDx, -worldDz);
            let diff = targetYaw - rt.playerYaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            rt.playerYaw += diff * Math.min(1, dt * 12);
          }
          rt.walkPhase += dt * (isSprinting ? 14 : 10) * Math.min(1.2, mag);
        } else {
          // Crisp Roblox-style ground stopping friction & air stop; keep outward ladder-jump impulse briefly intact
          if (rt.climbKickTimer <= 0) {
            const stopRate = rt.grounded ? 34 : 20;
            rt.playerVel.x = THREE.MathUtils.damp(rt.playerVel.x, 0, stopRate, dt);
            rt.playerVel.z = THREE.MathUtils.damp(rt.playerVel.z, 0, stopRate, dt);
            if (Math.hypot(rt.playerVel.x, rt.playerVel.z) < 0.25) {
              rt.playerVel.x = 0;
              rt.playerVel.z = 0;
            }
          }
          if (isFirstPersonInput) {
            rt.playerYaw = rt.cameraYaw;
          }
        }

        if (rt.grounded) {
          rt.coyoteTimer = phys.coyoteTime ?? 0.12;
          rt.jumpsUsed = 0;
        } else {
          rt.coyoteTimer = Math.max(0, rt.coyoteTimer - dt);
        }

        const wantJump = rt.keys.has('Space') || rt.touchMove.jump;
        const aCfg = audioCfgRef.current;
        const jumpSfxOn = aCfg?.enabled !== false && aCfg?.jumpSoundEnabled !== false;
        const gMag = Math.max(1, Math.abs(phys.gravity));
        if (wantJump && !rt.isClimbing && !rt.isSwimming) {
          const canFirstJump = rt.coyoteTimer > 0;
          const canDouble = phys.allowDoubleJump && rt.jumpsUsed === 1 && !rt.grounded;
          if (canFirstJump || canDouble) {
            const targetV = canFirstJump ? phys.jumpForce : phys.jumpForce * 0.92;
            const thrustDur = 0.075; // Short upward launch impulse burst so forces compute accurately across substeps
            rt.playerVel.y = Math.max(rt.playerVel.y, targetV * 0.25);
            rt.jumpThrustTimer = thrustDur;
            rt.jumpThrustAccel = (targetV * 0.72) / thrustDur + gMag;
            rt.grounded = false;
            rt.coyoteTimer = 0;
            rt.jumpsUsed = canFirstJump ? 1 : 2;
            rt.keys.delete('Space');
            rt.touchMove.jump = false;
            rt.squashY = 1.12;
            if (jumpSfxOn) soundEngine.playJump(!canFirstJump, aCfg?.customJumpAudioId);
          }
        }

        const prevVy = rt.playerVel.y;
        const wasGrounded = rt.grounded;
        const scale = camCfg?.avatarScale ?? 1;
        const halfR = 0.47 * scale;
        const headHalfW = 0.27 * scale;
        const headHalfD = 0.27 * scale;
        const playerH = 2.50 * scale;
        // Exact 1/3 of R6 leg height (0.33 * scale) + small epsilon so ledges <= 1/3 leg climb cleanly
        const stepUpHeight = getLegStepUpHeight(scale) + 0.025 * scale;

        rt.climbCooldown = Math.max(0, rt.climbCooldown - dt);

        // Compute world-space normal helper for raycast hits so steep walls are never treated as walkable ground
        const getHitWorldNormal = (hit: THREE.Intersection): THREE.Vector3 => {
          if (!hit.face) {
            return _hitNormalVec.set(0, 1, 0);
          }
          _hitNormalMat.getNormalMatrix(hit.object.matrixWorld);
          _hitNormalVec.copy(hit.face.normal).applyMatrix3(_hitNormalMat).normalize();
          if (_hitNormalVec.y < 0) _hitNormalVec.negate();
          return _hitNormalVec;
        };

        // 1) Roblox-style climbing detection & active climbing state machine
        //    Player must actually FACE the climbable surface/truss to grab & climb.
        let handledByClimb = false;
        let isGrounded = false;
        let groundObj: SceneObject | null = null;
        let shadowGroundY = -999;

        const climbSpeed = Math.max(6.5, (phys.walkSpeed || 12) * 0.72);
        const avatarFwdX = -Math.sin(rt.playerYaw);
        const avatarFwdZ = -Math.cos(rt.playerYaw);

        if (!rt.isClimbing && !rt.isSwimming && rt.climbCooldown <= 0 && mag > 0.15) {
          const contact = detectRobloxClimbSurface(
            rt.playerPos,
            rt.playerYaw,
            scale,
            cachedColliders,
            rt.collectedIds,
            avatarFwdX,
            avatarFwdZ,
            false
          );
          if (contact) {
            const facingDot = avatarFwdX * -contact.normalX + avatarFwdZ * -contact.normalZ;
            const pushDot = desiredWorldX * -contact.normalX + desiredWorldZ * -contact.normalZ;
            if (facingDot > 0.50 && pushDot > 0.25) {
              rt.isClimbing = true;
              rt.climbNormal.set(contact.normalX, 0, contact.normalZ).normalize();
              rt.climbTopY = contact.rungTopY;
              rt.climbColliderId = contact.colliderId;
              rt.playerYaw = Math.atan2(rt.climbNormal.x, rt.climbNormal.z);
              rt.grounded = false;
              rt.jumpThrustTimer = 0;
              rt.jumpThrustAccel = 0;
              rt.jumpsUsed = 0;
              rt.coyoteTimer = 0;
              rt.playerVel.set(0, 0, 0);
            }
          }
        }

        if (rt.isClimbing) {
          const climbFwdX = -rt.climbNormal.x;
          const climbFwdZ = -rt.climbNormal.z;
          const activeContact = detectRobloxClimbSurface(
            rt.playerPos,
            rt.playerYaw,
            scale,
            cachedColliders,
            rt.collectedIds,
            climbFwdX,
            climbFwdZ,
            true
          );

          const forwardDot = mag > 0.01 ? desiredWorldX * climbFwdX + desiredWorldZ * climbFwdZ : 0;
          const rightDot = mag > 0.01 ? desiredWorldX * -rt.climbNormal.z + desiredWorldZ * rt.climbNormal.x : 0;

          if (wantJump) {
            // Bounce cleanly upward & outward away from the ladder/truss
            const kickOut = Math.max(9.5, (phys.walkSpeed || 12) * 0.85);
            rt.isClimbing = false;
            rt.climbColliderId = null;
            rt.climbCooldown = 0.42;
            rt.climbKickTimer = 0.26;
            rt.playerPos.addScaledVector(rt.climbNormal, 0.16 * scale);
            rt.playerVel.set(
              rt.climbNormal.x * kickOut,
              Math.max(phys.jumpForce * 0.96, 11.5),
              rt.climbNormal.z * kickOut
            );
            rt.jumpThrustTimer = 0;
            rt.jumpThrustAccel = 0;
            rt.grounded = false;
            rt.jumpsUsed = 1;
            rt.coyoteTimer = 0;
            rt.squashY = 1.12;
            rt.keys.delete('Space');
            rt.touchMove.jump = false;
            if (jumpSfxOn) soundEngine.playJump(false, aCfg?.customJumpAudioId);
          } else if (!activeContact) {
            // Reached the top rung while pushing forward -> smooth Roblox top-out mantle onto the ledge!
            const canMantle =
              forwardDot > 0.2 &&
              rt.climbTopY >= rt.playerPos.y - 0.2 &&
              rt.climbTopY <= rt.playerPos.y + 1.85 * scale;
            if (canMantle) {
              const mantleX = rt.playerPos.x + climbFwdX * 0.56 * scale;
              const mantleZ = rt.playerPos.z + climbFwdZ * 0.56 * scale;
              const mantleY = rt.climbTopY + 0.04;
              let headroomClear = true;
              if (solidRaycastTargets.length > 0) {
                _vec3b.set(mantleX, mantleY + 0.25, mantleZ);
                physicsRaycaster.set(_vec3b, upDir);
                physicsRaycaster.near = 0.01;
                physicsRaycaster.far = Math.max(0.5, playerH * 0.85);
                const headHits = physicsRaycaster.intersectObjects(solidRaycastTargets, true);
                for (let i = 0; i < headHits.length; i++) {
                  if (resolveHitObject(headHits[i])) {
                    headroomClear = false;
                    break;
                  }
                }
              }
              if (headroomClear) {
                rt.playerPos.set(mantleX, mantleY, mantleZ);
                rt.playerVel.set(climbFwdX * 3.0, 0, climbFwdZ * 3.0);
                rt.grounded = true;
              }
            }
            rt.isClimbing = false;
            rt.climbColliderId = null;
            rt.climbCooldown = 0.16;
          } else {
            // Active gripping on valid thin climbable bar(s)
            handledByClimb = true;
            rt.climbNormal.set(activeContact.normalX, 0, activeContact.normalZ).normalize();
            rt.climbTopY = Math.max(rt.climbTopY, activeContact.rungTopY);
            rt.climbColliderId = activeContact.colliderId;
            rt.playerYaw = Math.atan2(rt.climbNormal.x, rt.climbNormal.z);
            rt.jumpThrustTimer = 0;
            rt.jumpThrustAccel = 0;
            rt.grounded = false;

            const targetVy = forwardDot > 0.18 ? climbSpeed : forwardDot < -0.18 ? -climbSpeed * 0.9 : 0;
            const targetLat = Math.abs(rightDot) > 0.18 ? rightDot * climbSpeed * 0.65 : 0;
            const tanX = -rt.climbNormal.z;
            const tanZ = rt.climbNormal.x;

            rt.playerVel.set(tanX * targetLat, targetVy, tanZ * targetLat);

            const nextClimbPos = _vec3.copy(rt.playerPos);
            nextClimbPos.x += rt.playerVel.x * dt;
            nextClimbPos.y += rt.playerVel.y * dt;
            nextClimbPos.z += rt.playerVel.z * dt;

            // Block upward climb against ceilings
            if (targetVy > 0 && solidRaycastTargets.length > 0) {
              _vec3b.set(nextClimbPos.x, rt.playerPos.y + playerH * 0.55, nextClimbPos.z);
              physicsRaycaster.set(_vec3b, upDir);
              physicsRaycaster.near = 0.01;
              physicsRaycaster.far = playerH * 0.52 + Math.abs(targetVy * dt);
              const cHits = physicsRaycaster.intersectObjects(solidRaycastTargets, true);
              for (let i = 0; i < cHits.length; i++) {
                if (resolveHitObject(cHits[i])) {
                  nextClimbPos.y = Math.min(nextClimbPos.y, cHits[i].point.y - playerH - 0.02);
                  rt.playerVel.y = 0;
                  break;
                }
              }
            }

            // Prevent lateral sliding from clipping into adjacent side walls
            if (Math.abs(targetLat) > 0.01) {
              for (const col of cachedColliders) {
                const obj = col.obj;
                if (!obj.collidable || rt.collectedIds.has(obj.id)) continue;
                if (obj.type === 'trigger' || obj.type === 'collectible') continue;
                if (obj.id === rt.climbColliderId) continue;
                resolveAvatarPartsHorizontalVsCollider(
                  nextClimbPos,
                  scale,
                  stepUpHeight,
                  rt.playerYaw,
                  col,
                  false,
                  true,
                  _climbPush
                );
              }
              // Confirm both arms still touch a climbable surface after lateral slide
              const sideCheck = detectRobloxClimbSurface(
                nextClimbPos,
                rt.playerYaw,
                scale,
                cachedColliders,
                rt.collectedIds,
                climbFwdX,
                climbFwdZ,
                true
              );
              if (!sideCheck) {
                nextClimbPos.x = rt.playerPos.x;
                nextClimbPos.z = rt.playerPos.z;
                rt.playerVel.x = 0;
                rt.playerVel.z = 0;
              }
            }

            // Detach cleanly when climbing down onto walkable ground
            if (solidRaycastTargets.length > 0) {
              _vec3b.set(nextClimbPos.x, nextClimbPos.y + 0.5, nextClimbPos.z);
              physicsRaycaster.set(_vec3b, downDir);
              physicsRaycaster.near = 0.01;
              physicsRaycaster.far = 60;
              const gHits = physicsRaycaster.intersectObjects(solidRaycastTargets, true);
              for (let i = 0; i < gHits.length; i++) {
                const h = gHits[i];
                const o = resolveHitObject(h);
                if (!o) continue;
                if (getHitWorldNormal(h).y < 0.42) continue;
                shadowGroundY = h.point.y;
                if (targetVy < 0 && nextClimbPos.y <= h.point.y + 0.08) {
                  nextClimbPos.y = h.point.y;
                  rt.playerVel.set(0, 0, 0);
                  rt.isClimbing = false;
                  rt.climbColliderId = null;
                  rt.climbCooldown = 0.14;
                  rt.grounded = true;
                  rt.groundObject = o;
                  rt.groundNormal.copy(getHitWorldNormal(h));
                  isGrounded = true;
                  groundObj = o;
                }
                break;
              }
            }

            rt.playerPos.copy(nextClimbPos);
            const climbMoveSpeed = Math.hypot(rt.playerVel.x, rt.playerVel.y, rt.playerVel.z);
            if (climbMoveSpeed > 0.25) {
              rt.climbPhase += dt * (climbMoveSpeed * 1.45);
            }
          }
        }

        // 0) Water volume check & diving/buoyancy/surface-lunge swimming physics
        rt.waterJumpGrace = Math.max(0, rt.waterJumpGrace - dt);
        const chestCheckPoint = _vec3.set(rt.playerPos.x, rt.playerPos.y + 1.05 * scale, rt.playerPos.z);
        const waterHit = findWaterVolumeAtPoint(chestCheckPoint, list);
        const wasSwimming = rt.isSwimming;
        rt.isSwimming = rt.waterJumpGrace <= 0 && Boolean(waterHit && waterHit.depth >= 0.35 * scale);
        if (rt.isSwimming && waterHit) {
          rt.swimSurfaceY = waterHit.surfaceY;
          rt.isClimbing = false;
          rt.climbColliderId = null;
          rt.grounded = false;
          rt.coyoteTimer = 0;
          rt.jumpsUsed = 0;
          rt.jumpThrustTimer = 0;
          if (!wasSwimming) {
            rt.waterIdleTimer = 0;
            if (aCfg?.enabled !== false) {
              soundEngine.playWaterSplash(Math.min(1.4, Math.max(0.45, Math.abs(prevVy) * 0.08 + 0.45)));
            }
          }
          const swimMoveSpeed = Math.max(6, (phys.walkSpeed || 12) * (isSprinting ? 0.92 : 0.68));
          const diveHeld = rt.keys.has('KeyC') || rt.keys.has('ControlLeft') || rt.keys.has('ControlRight');
          const swimJumpHeld = rt.keys.has('Space') || rt.touchMove.jump;
          const surfaceFloatY = waterHit.surfaceY - 1.50 * scale;
          const isNearSurface = rt.playerPos.y >= waterHit.surfaceY - 2.25 * scale;

          if (swimJumpHeld && isNearSurface && !diveHeld) {
            // Surface lunge jump: leaps upward out of water without getting stuck on the surface plane
            rt.isSwimming = false;
            rt.waterJumpGrace = 0.38;
            rt.waterIdleTimer = 0;
            rt.playerPos.y = Math.max(rt.playerPos.y, waterHit.surfaceY - 1.15 * scale);
            const lungeVy = Math.max(phys.jumpForce * 1.12, 13.5);
            const lungeHoriz = mag > 0.05 ? Math.max(swimMoveSpeed * 1.05, (phys.walkSpeed || 12) * 0.85) : 0;
            rt.playerVel.set(
              mag > 0.05 ? desiredWorldX * lungeHoriz : rt.playerVel.x * 0.65,
              lungeVy,
              mag > 0.05 ? desiredWorldZ * lungeHoriz : rt.playerVel.z * 0.65
            );
            rt.grounded = false;
            rt.jumpsUsed = 1;
            rt.coyoteTimer = 0;
            rt.squashY = 1.16;
            rt.keys.delete('Space');
            rt.touchMove.jump = false;
            if (aCfg?.enabled !== false) soundEngine.playWaterSplash(0.85);
            if (jumpSfxOn) soundEngine.playJump(false, aCfg?.customJumpAudioId);
          } else {
            let swimTargetVx = 0;
            let swimTargetVy = 0;
            let swimTargetVz = 0;
            const sinY = Math.sin(rt.cameraYaw);
            const cosY = Math.cos(rt.cameraYaw);
            const sinPitch = Math.sin(rt.cameraPitch);
            const cosPitch = Math.cos(rt.cameraPitch);

            if (mag > 0.05) {
              // Full 3D camera-directed swimming: looking down while holding W dives; looking up surfaces!
              let dir3x = moveX * cosY + moveZ * sinY * cosPitch;
              let dir3y = moveZ * sinPitch;
              let dir3z = -moveX * sinY + moveZ * cosY * cosPitch;
              const len3 = Math.hypot(dir3x, dir3y, dir3z) || 1;
              dir3x /= len3;
              dir3y /= len3;
              dir3z /= len3;
              swimTargetVx = dir3x * swimMoveSpeed;
              swimTargetVy = dir3y * swimMoveSpeed;
              swimTargetVz = dir3z * swimMoveSpeed;
              // Gently keep player inside water column when swimming horizontally near surface unless jumping
              if (rt.playerPos.y >= surfaceFloatY - 0.08 && swimTargetVy > 0) {
                swimTargetVy = Math.min(swimTargetVy, Math.max(0, (surfaceFloatY - rt.playerPos.y) * 2.5));
              }
              rt.waterIdleTimer = Math.max(0, rt.waterIdleTimer - dt * 1.5);
            } else {
              // Stopped swimming: after a brief pause, buoyancy smoothly floats the player back to the surface
              rt.waterIdleTimer += dt;
              if (rt.waterIdleTimer < 0.42) {
                swimTargetVy = rt.playerVel.y * 0.35;
              } else {
                const buoyFactor = Math.min(1, (rt.waterIdleTimer - 0.42) / 0.55);
                const pull = (surfaceFloatY - rt.playerPos.y) * (1.15 + buoyFactor * 2.5);
                swimTargetVy = THREE.MathUtils.clamp(pull, -1.8, 5.4);
              }
            }

            if (swimJumpHeld) {
              // Underwater: Space swims smoothly up toward the surface (jump lunge only happens near surface)
              rt.waterIdleTimer = 0;
              swimTargetVy = swimMoveSpeed * 0.92;
            } else if (diveHeld) {
              // Hold C/Ctrl to dive underwater
              rt.waterIdleTimer = 0;
              swimTargetVy = -swimMoveSpeed * 0.88;
            }

            rt.playerVel.x = THREE.MathUtils.damp(rt.playerVel.x, swimTargetVx, 6.5, dt);
            rt.playerVel.z = THREE.MathUtils.damp(rt.playerVel.z, swimTargetVz, 6.5, dt);
            rt.playerVel.y = THREE.MathUtils.damp(rt.playerVel.y, swimTargetVy, 5.8, dt);

            const nextSwimPos = _vec3b.copy(rt.playerPos).addScaledVector(rt.playerVel, dt);
            // Prevent swimming through solid walls, pool bottoms, or underwater ceilings
            for (const col of cachedColliders) {
              const obj = col.obj;
              if (!obj.collidable || isWaterObject(obj) || rt.collectedIds.has(obj.id)) continue;
              if (obj.type === 'trigger' || obj.type === 'collectible') continue;
              resolveAvatarPartsHorizontalVsCollider(
                nextSwimPos,
                scale,
                0,
                rt.playerYaw,
                col,
                false,
                true,
                _climbPush
              );
            }
            if (solidRaycastTargets.length > 0) {
              // Underwater floor stop
              _vec3.set(nextSwimPos.x, rt.playerPos.y + 0.65 * scale, nextSwimPos.z);
              physicsRaycaster.set(_vec3, downDir);
              physicsRaycaster.near = 0.01;
              physicsRaycaster.far = 20;
              const fHits = physicsRaycaster.intersectObjects(solidRaycastTargets, true);
              for (let i = 0; i < fHits.length; i++) {
                const o = resolveHitObject(fHits[i]);
                if (!o || isWaterObject(o)) continue;
                if (getHitWorldNormal(fHits[i]).y >= 0.4 && nextSwimPos.y < fHits[i].point.y) {
                  nextSwimPos.y = fHits[i].point.y;
                  rt.playerVel.y = Math.max(0, rt.playerVel.y);
                }
                break;
              }
              // Underwater ceiling stop
              if (rt.playerVel.y > 0) {
                _vec3.set(nextSwimPos.x, rt.playerPos.y + playerH * 0.55, nextSwimPos.z);
                physicsRaycaster.set(_vec3, upDir);
                physicsRaycaster.near = 0.01;
                physicsRaycaster.far = playerH * 0.55 + 0.25;
                const cHits = physicsRaycaster.intersectObjects(solidRaycastTargets, true);
                for (let i = 0; i < cHits.length; i++) {
                  const o = resolveHitObject(cHits[i]);
                  if (!o || isWaterObject(o)) continue;
                  if (nextSwimPos.y + playerH > cHits[i].point.y) {
                    nextSwimPos.y = Math.min(nextSwimPos.y, cHits[i].point.y - playerH - 0.02);
                    rt.playerVel.y = Math.min(0, rt.playerVel.y);
                  }
                  break;
                }
              }
            }

            rt.playerPos.copy(nextSwimPos);
            const swimSpd = Math.hypot(rt.playerVel.x, rt.playerVel.z, rt.playerVel.y * 0.5);
            rt.swimPhase += dt * (2.6 + swimSpd * 0.65);
            const strokeIdx = Math.floor(rt.swimPhase / Math.PI);
            if (strokeIdx !== rt.lastSwimStrokeIndex && swimSpd > 1.0 && aCfg?.enabled !== false && aCfg?.footstepsEnabled !== false) {
              rt.lastSwimStrokeIndex = strokeIdx;
              soundEngine.playSwimStroke();
            }
            handledByClimb = true;
          }
        } else if (wasSwimming && !rt.isSwimming && aCfg?.enabled !== false) {
          soundEngine.playWaterSplash(0.5);
        }

        if (!handledByClimb && !rt.isSwimming) {
          const PLAYER_MASS = 2.0;
          const driveForceMag = isSprinting ? 62 : 46;

          // Compute substeps to guarantee continuous anti-tunneling collision (<= 6.5cm displacement per substep)
          let maxSimSpeed = Math.max(
            Math.abs(rt.playerVel.x),
            Math.abs(rt.playerVel.z),
            Math.abs(rt.playerVel.y),
            rt.jumpThrustTimer > 0 ? phys.jumpForce : 0
          );
          for (const dyn of rt.dynamicBodies.values()) {
            const ds = Math.max(Math.abs(dyn.vel.x), Math.abs(dyn.vel.y), Math.abs(dyn.vel.z));
            if (ds > maxSimSpeed) maxSimSpeed = ds;
          }
          const maxStepDist = Math.max(0.035, 0.065 * scale);
          const subSteps = Math.max(1, Math.min(10, Math.ceil((maxSimSpeed * dt) / maxStepDist)));
          const subDt = dt / subSteps;

          const ceilRectLocal = _ceilRectLocal;
          ceilRectLocal[0][0] = 0; ceilRectLocal[0][1] = 0;
          ceilRectLocal[1][0] = headHalfW; ceilRectLocal[1][1] = headHalfD;
          ceilRectLocal[2][0] = -headHalfW; ceilRectLocal[2][1] = headHalfD;
          ceilRectLocal[3][0] = headHalfW; ceilRectLocal[3][1] = -headHalfD;
          ceilRectLocal[4][0] = -headHalfW; ceilRectLocal[4][1] = -headHalfD;
          ceilRectLocal[5][0] = headHalfW; ceilRectLocal[5][1] = 0;
          ceilRectLocal[6][0] = -headHalfW; ceilRectLocal[6][1] = 0;
          ceilRectLocal[7][0] = 0; ceilRectLocal[7][1] = headHalfD;
          ceilRectLocal[8][0] = 0; ceilRectLocal[8][1] = -headHalfD;

          for (let stepIdx = 0; stepIdx < subSteps; stepIdx++) {
            // A) Step dynamic (unanchored & unlocked) rigid bodies and sync their colliders/meshes
            for (const dyn of rt.dynamicBodies.values()) {
              if (rt.collectedIds.has(dyn.id)) continue;
              const dynCol = colliderById.get(dyn.id);
              const dynGrp = objectMap.get(dyn.id);
              if (!dynCol || !dynGrp) continue;

              const oldDynX = dyn.pos.x;
              const oldDynZ = dyn.pos.z;
              dyn.vel.y += phys.gravity * subDt;
              dyn.pos.x += dyn.vel.x * subDt;
              dyn.pos.z += dyn.vel.z * subDt;
              dyn.pos.y += dyn.vel.y * subDt;

              if (dyn.pos.y < phys.respawnY - 25) {
                dyn.vel.set(0, 0, 0);
                continue;
              }

              syncDynamicColliderTransform(dynCol, dyn.pos);

              // Resolve horizontal collisions for moving dynamic bodies against fixed & other bodies
              const dynHorizSpeed = Math.hypot(dyn.vel.x, dyn.vel.z);
              if (dynHorizSpeed > 1e-4) {
                for (const otherCol of cachedColliders) {
                  const otherObj = otherCol.obj;
                  if (
                    !otherObj.collidable ||
                    otherObj.id === dyn.id ||
                    rt.collectedIds.has(otherObj.id) ||
                    otherObj.type === 'trigger' ||
                    otherObj.type === 'collectible'
                  ) {
                    continue;
                  }
                  if (resolveDynamicBodyHorizontalVsCollider(dyn.pos, dynCol, dyn.halfExtents, otherCol, _dynPush)) {
                    const pLen = Math.hypot(_dynPush.x, _dynPush.z);
                    if (pLen > 1e-5) {
                      const outX = _dynPush.x / pLen;
                      const outZ = _dynPush.z / pLen;
                      const inX = -outX;
                      const inZ = -outZ;
                      const otherFixed = otherObj.anchored || otherObj.locked;
                      const otherDyn = !otherFixed ? rt.dynamicBodies.get(otherObj.id) : undefined;
                      const vIn = Math.max(0, dyn.vel.x * inX + dyn.vel.z * inZ);
                      const dynMass = Math.max(0.1, dynCol.obj.mass ?? 1);
                      const impactF = dynMass * vIn * 4.5;

                      if (!otherFixed && otherDyn) {
                        const otherMass = Math.max(0.1, otherObj.mass ?? 1);
                        const reqOtherF = otherMass * gMag * Math.max(0.05, otherObj.friction ?? 0.5);
                        if (impactF >= reqOtherF) {
                          const share = THREE.MathUtils.clamp(dynMass / (dynMass + otherMass), 0.12, 0.55);
                          otherDyn.pos.x += inX * pLen * share;
                          otherDyn.pos.z += inZ * pLen * share;
                          dyn.pos.x -= _dynPush.x * share;
                          dyn.pos.z -= _dynPush.z * share;
                          const netF = impactF - reqOtherF * 0.72;
                          otherDyn.vel.x += inX * (netF / otherMass) * subDt;
                          otherDyn.vel.z += inZ * (netF / otherMass) * subDt;
                          syncDynamicColliderTransform(otherCol, otherDyn.pos, objectMap.get(otherObj.id));
                        }
                      }

                      // Cancel inward normal velocity into fixed or heavy body
                      const vDotIn = dyn.vel.x * inX + dyn.vel.z * inZ;
                      if (vDotIn > 0) {
                        const damp = otherFixed ? 1.0 : 0.75;
                        dyn.vel.x -= vDotIn * damp * inX;
                        dyn.vel.z -= vDotIn * damp * inZ;
                      }
                      syncDynamicColliderTransform(dynCol, dyn.pos);
                    }
                  }
                }
              }

              // Downward support raycast for dynamic object (ignoring itself)
              if (solidRaycastTargets.length > 0 && (!dyn.grounded || dyn.vel.y <= 0 || dynHorizSpeed > 1e-3)) {
                const rayStart = dyn.pos.y + Math.max(0.25, dyn.halfExtents.y * 0.5);
                _vec3b.set(dyn.pos.x, rayStart, dyn.pos.z);
                physicsRaycaster.set(_vec3b, downDir);
                physicsRaycaster.near = 0.01;
                physicsRaycaster.far = 120;
                const hits = physicsRaycaster.intersectObjects(solidRaycastTargets, true);
                let bestDynGroundY = -999;
                for (let i = 0; i < hits.length; i++) {
                  const h = hits[i];
                  const o = resolveHitObject(h, dyn.id);
                  if (!o) continue;
                  if (h.point.y <= rayStart + 0.02) {
                    bestDynGroundY = h.point.y;
                  }
                  break;
                }
                if (bestDynGroundY > -900 && dyn.vel.y <= 0 && dyn.pos.y - dyn.bottomOffset <= bestDynGroundY + 0.04) {
                  dyn.pos.y = bestDynGroundY + dyn.bottomOffset;
                  dyn.vel.y = 0;
                  dyn.grounded = true;
                } else {
                  dyn.grounded = false;
                }
              }

              if (dyn.grounded && (Math.abs(dyn.vel.x) > 0 || Math.abs(dyn.vel.z) > 0)) {
                const fricDamp = Math.max(2, (dynCol.obj.friction ?? 0.5) * 20);
                dyn.vel.x = THREE.MathUtils.damp(dyn.vel.x, 0, fricDamp, subDt);
                dyn.vel.z = THREE.MathUtils.damp(dyn.vel.z, 0, fricDamp, subDt);
                if (Math.hypot(dyn.vel.x, dyn.vel.z) < 0.05) {
                  dyn.vel.x = 0;
                  dyn.vel.z = 0;
                }
              }

              syncDynamicColliderTransform(dynCol, dyn.pos, dynGrp);

              // Carry player smoothly if standing on top of this dynamic object
              if (rt.grounded && rt.groundObject?.id === dyn.id) {
                rt.playerPos.x += dyn.pos.x - oldDynX;
                rt.playerPos.z += dyn.pos.z - oldDynZ;
              }
            }

            // B) Apply short jump launch thrust + gravity (skip gravity downhill pull when standing idle on a walkable slope)
            const standingStillOnSlope =
              rt.grounded && rt.groundNormal.y >= 0.42 && mag <= 0.01 && rt.jumpThrustTimer <= 0;

            if (rt.jumpThrustTimer > 0) {
              const activeSlice = Math.min(subDt, rt.jumpThrustTimer);
              rt.playerVel.y += rt.jumpThrustAccel * activeSlice;
              rt.jumpThrustTimer = Math.max(0, rt.jumpThrustTimer - subDt);
            }
            if (!standingStillOnSlope) {
              rt.playerVel.y += phys.gravity * subDt;
            } else {
              rt.playerVel.set(0, 0, 0);
            }

            const prevFeet = rt.playerPos.y;
            const nextPos = _vec3.copy(rt.playerPos);
            if (!standingStillOnSlope) {
              nextPos.x += rt.playerVel.x * subDt;
              nextPos.z += rt.playerVel.z * subDt;
              nextPos.y += rt.playerVel.y * subDt;
            }

            // C) Upward 9-ray rectangular head hitbox ceiling check FIRST (stops jump thrust cleanly on contact)
            let hitCeilingThisSubstep = false;
            const headCosYaw = Math.cos(rt.playerYaw);
            const headSinYaw = Math.sin(rt.playerYaw);
            if (rt.playerVel.y > 0 && solidRaycastTargets.length > 0) {
              const headOriginY = rt.playerPos.y + playerH * 0.48;
              const headTopY = nextPos.y + playerH;
              const headReach = Math.max(0.2, headTopY - headOriginY + 0.08);
              let minCeilY = Infinity;
              let minCeilObj: SceneObject | null = null;
              for (let ci = 0; ci < ceilRectLocal.length; ci++) {
                const [lx, lz] = ceilRectLocal[ci];
                const ox = lx * headCosYaw + lz * headSinYaw;
                const oz = -lx * headSinYaw + lz * headCosYaw;
                _vec3b.set(nextPos.x + ox, headOriginY, nextPos.z + oz);
                physicsRaycaster.set(_vec3b, upDir);
                physicsRaycaster.near = 0.01;
                physicsRaycaster.far = headReach;
                const upHits = physicsRaycaster.intersectObjects(solidRaycastTargets, true);
                for (let i = 0; i < upHits.length; i++) {
                  const h = upHits[i];
                  const o = resolveHitObject(h);
                  if (!o) continue;
                  if (h.point.y < minCeilY) {
                    minCeilY = h.point.y;
                    minCeilObj = o;
                  }
                  break;
                }
              }
              if (minCeilY <= headTopY + 0.01 && minCeilY > headOriginY) {
                hitCeilingThisSubstep = true;
                // Optional upward impulse transfer to unanchored & unlocked ceiling objects if player force exceeds weight
                if (minCeilObj && !minCeilObj.anchored && !minCeilObj.locked) {
                  const ceilDyn = rt.dynamicBodies.get(minCeilObj.id);
                  const ceilCol = colliderById.get(minCeilObj.id);
                  if (ceilDyn && ceilCol) {
                    const ceilMass = Math.max(0.1, minCeilObj.mass ?? 1);
                    const upForce =
                      PLAYER_MASS * Math.max(0, rt.playerVel.y) * 5.0 +
                      (rt.jumpThrustTimer > 0 ? rt.jumpThrustAccel * PLAYER_MASS * 0.45 : 0);
                    const weightForce = ceilMass * gMag;
                    if (upForce >= weightForce) {
                      const liftVy = Math.min(4.5, ((upForce - weightForce) / ceilMass) * subDt * 6);
                      ceilDyn.vel.y = Math.max(ceilDyn.vel.y, liftVy);
                      ceilDyn.grounded = false;
                    }
                  }
                }
                rt.jumpThrustTimer = 0;
                rt.jumpThrustAccel = 0;
                nextPos.y = Math.max(rt.playerPos.y, Math.min(nextPos.y, minCeilY - playerH - 0.02));
                nextPos.x = rt.playerPos.x;
                nextPos.z = rt.playerPos.z;
                rt.playerVel.set(0, 0, 0);
              }
            }

            // D) Horizontal 2-pass collision: split per-part hitboxes (Head, Torso, Left/Right Arm, Left/Right Leg) + force/mass push
            // Any stepped ledge <= 1/3 of leg height walks straight up cleanly (even narrow steps or diagonal corners).
            const allowStepUp = rt.grounded && rt.playerVel.y <= 0.1 && rt.jumpThrustTimer <= 0;
            let hadHorizPush = false;

            if (!standingStillOnSlope) {
              for (let pass = 0; pass < 2; pass++) {
                for (const col of cachedColliders) {
                  const obj = col.obj;
                  if (!obj.collidable || rt.collectedIds.has(obj.id)) continue;
                  if (obj.type === 'trigger' || obj.type === 'collectible') continue;

                  const ignoreLowerBodyForSlope =
                    rt.grounded &&
                    rt.groundNormal.y >= 0.40 &&
                    rt.groundObject?.id === obj.id;
                  const pushed = resolveAvatarPartsHorizontalVsCollider(
                    nextPos,
                    scale,
                    stepUpHeight,
                    rt.playerYaw,
                    col,
                    allowStepUp,
                    !hitCeilingThisSubstep,
                    _pushBody,
                    ignoreLowerBodyForSlope
                  );
                  if (!pushed) continue;

                  const pushX = _pushBody.x;
                  const pushZ = _pushBody.z;
                  const pushLen = Math.hypot(pushX, pushZ);
                  if (pushLen <= 1e-5) continue;
                  hadHorizPush = true;

                  const outX = pushX / pushLen;
                  const outZ = pushZ / pushLen;
                  const inX = -outX;
                  const inZ = -outZ;

                  const isLockedOrAnchored = obj.anchored || obj.locked;
                  const dyn = !isLockedOrAnchored ? rt.dynamicBodies.get(obj.id) : undefined;

                  if (isLockedOrAnchored || !dyn) {
                    // Anchored / locked object: transmitted force is ALWAYS 0; object stays fixed and blocks player solidly
                    const vIn = rt.playerVel.x * inX + rt.playerVel.z * inZ;
                    if (vIn > 0) {
                      rt.playerVel.x -= vIn * inX;
                      rt.playerVel.z -= vIn * inZ;
                    }
                  } else {
                    // Unanchored & unlocked object: compare player push force vs static friction threshold (mass * g * mu)
                    const driveDot = mag > 0.01 ? Math.max(0, desiredWorldX * inX + desiredWorldZ * inZ) : 0;
                    const driveForce = driveDot * driveForceMag;
                    const vIn = Math.max(0, rt.playerVel.x * inX + rt.playerVel.z * inZ);
                    const impactForce = PLAYER_MASS * vIn * 4.5;
                    const totalPushForce = driveForce + impactForce;

                    const objMass = Math.max(0.1, obj.mass ?? 1);
                    const objFriction = Math.max(0.05, obj.friction ?? 0.5);
                    const requiredForce = objMass * gMag * objFriction;

                    if (totalPushForce < requiredForce) {
                      // Insufficient force to overcome static friction -> transmitted force = 0, object does not budge, player cannot pass through
                      if (vIn > 0) {
                        rt.playerVel.x -= vIn * inX;
                        rt.playerVel.z -= vIn * inZ;
                      }
                    } else {
                      // Sufficient force -> impart acceleration proportional to net force / mass & share separation safely
                      const netForce = totalPushForce - requiredForce * 0.72;
                      const objAccel = netForce / objMass;
                      dyn.vel.x += inX * objAccel * subDt;
                      dyn.vel.z += inZ * objAccel * subDt;
                      const maxPushSpeed = Math.max(1.2, targetSpeed * (PLAYER_MASS / (PLAYER_MASS + objMass * 0.55)));
                      const currDynSpd = Math.hypot(dyn.vel.x, dyn.vel.z);
                      if (currDynSpd > maxPushSpeed) {
                        dyn.vel.x = (dyn.vel.x / currDynSpd) * maxPushSpeed;
                        dyn.vel.z = (dyn.vel.z / currDynSpd) * maxPushSpeed;
                      }

                      const objShare = THREE.MathUtils.clamp(PLAYER_MASS / (PLAYER_MASS + objMass), 0.12, 0.55);
                      const shiftX = inX * pushLen * objShare;
                      const shiftZ = inZ * pushLen * objShare;
                      dyn.pos.x += shiftX;
                      dyn.pos.z += shiftZ;
                      syncDynamicColliderTransform(col, dyn.pos);

                      // Prevent pushed dynamic body from overlapping fixed walls (so player never tunnels through a pinned box)
                      let blockedByWall = false;
                      for (const wallCol of cachedColliders) {
                        const wallObj = wallCol.obj;
                        if (
                          !wallObj.collidable ||
                          wallObj.id === dyn.id ||
                          rt.collectedIds.has(wallObj.id) ||
                          wallObj.type === 'trigger' ||
                          wallObj.type === 'collectible'
                        ) {
                          continue;
                        }
                        if (!wallObj.anchored && !wallObj.locked) continue;
                        if (resolveDynamicBodyHorizontalVsCollider(dyn.pos, col, dyn.halfExtents, wallCol, _dynPush)) {
                          blockedByWall = true;
                          syncDynamicColliderTransform(col, dyn.pos);
                        }
                      }

                      syncDynamicColliderTransform(col, dyn.pos, objectMap.get(obj.id));

                      if (!blockedByWall) {
                        nextPos.x += shiftX * 0.85;
                        nextPos.z += shiftZ * 0.85;
                      }

                      // Resist player inward momentum proportionally to object mass
                      if (vIn > 0) {
                        const resist = blockedByWall
                          ? 1.0
                          : THREE.MathUtils.clamp(objMass / (PLAYER_MASS + objMass), 0.2, 0.85);
                        rt.playerVel.x -= vIn * resist * inX;
                        rt.playerVel.z -= vIn * resist * inZ;
                      }
                    }
                  }
                }
              }

              if (mag <= 0.01 && (hadHorizPush || rt.jumpThrustTimer > 0)) {
                rt.playerVel.x = 0;
                rt.playerVel.z = 0;
              }
            }

            // E) Exact vertical downward Raycast against rendered solid CSG meshes (filters out steep walls via world normal)
            let stepGrounded = false;
            let stepGroundObj: SceneObject | null = null;
            const stepGroundNormal = _stepGroundNormal.set(0, 1, 0);
            if (
              solidRaycastTargets.length > 0 &&
              (rt.playerVel.y <= 0 || rt.grounded || stepIdx === subSteps - 1)
            ) {
              const rayStartY = Math.max(prevFeet, nextPos.y) + stepUpHeight + 0.24;
              const groundSupports = _groundSupports;
              groundSupports.length = 0;

              const castGroundAt = (ox: number, oz: number) => {
                _vec3b.set(nextPos.x + ox, rayStartY, nextPos.z + oz);
                physicsRaycaster.set(_vec3b, downDir);
                physicsRaycaster.near = 0.01;
                physicsRaycaster.far = 160;
                const hits = physicsRaycaster.intersectObjects(solidRaycastTargets, true);
                for (let i = 0; i < hits.length; i++) {
                  const h = hits[i];
                  const o = resolveHitObject(h);
                  if (!o) continue;
                  const wn = getHitWorldNormal(h);
                  // Ignore steep side walls so players never bounce or slide off wall faces as "ground"
                  if (wn.y < 0.40) continue;
                  if (h.point.y <= rayStartY + 0.02) {
                    groundSupports.push({ y: h.point.y, obj: o, nx: wn.x, ny: wn.y, nz: wn.z });
                  }
                  break;
                }
                // Solid top-cap support for hollow-lattice Climb Truss parts so players stand firmly anywhere on top
                for (let ti = 0; ti < cachedColliders.length; ti++) {
                  const tCol = cachedColliders[ti];
                  const to = tCol.obj;
                  if (to.type !== 'truss' || !to.collidable || to.negate || rt.collectedIds.has(to.id)) continue;
                  _trussTopMat.getNormalMatrix(tCol.worldMatrix);
                  _trussTopNorm.set(0, 1, 0).applyMatrix3(_trussTopMat).normalize();
                  const localTopY = _trussTopNorm.y < 0 ? -0.5 : 0.5;
                  if (_trussTopNorm.y < 0) _trussTopNorm.negate();
                  if (_trussTopNorm.y < 0.40) continue;
                  _trussLocalO.set(nextPos.x + ox, rayStartY, nextPos.z + oz).applyMatrix4(tCol.invMatrix);
                  _trussLocalP1.set(nextPos.x + ox, rayStartY - 1, nextPos.z + oz).applyMatrix4(tCol.invMatrix);
                  const dyLoc = _trussLocalP1.y - _trussLocalO.y;
                  if (Math.abs(dyLoc) < 1e-4) continue;
                  const tHit = (localTopY - _trussLocalO.y) / dyLoc;
                  if (tHit < -0.02 || tHit > 160) continue;
                  const lxHit = _trussLocalO.x + (_trussLocalP1.x - _trussLocalO.x) * tHit;
                  const lzHit = _trussLocalO.z + (_trussLocalP1.z - _trussLocalO.z) * tHit;
                  if (Math.abs(lxHit) <= 0.52 && Math.abs(lzHit) <= 0.52) {
                    const hitWorldY = rayStartY - tHit;
                    if (hitWorldY <= rayStartY + 0.02) {
                      groundSupports.push({
                        y: hitWorldY,
                        obj: to,
                        nx: _trussTopNorm.x,
                        ny: _trussTopNorm.y,
                        nz: _trussTopNorm.z,
                      });
                    }
                  }
                }
              };

              castGroundAt(0, 0);
              const footCos = Math.cos(rt.playerYaw);
              const footSin = Math.sin(rt.playerYaw);
              const footOffX = 0.23 * scale;
              const footOffZ = 0.23 * scale;
              castGroundAt(footOffX * footCos, -footOffX * footSin);
              castGroundAt(-footOffX * footCos, footOffX * footSin);
              castGroundAt(footOffZ * footSin, footOffZ * footCos);
              castGroundAt(-footOffZ * footSin, -footOffZ * footCos);
              // Forward toe look-ahead ray picks up <= 1/3-leg steps smoothly as you walk onto them
              if (mag > 0.05) {
                castGroundAt(desiredWorldX * 0.30 * scale, desiredWorldZ * 0.30 * scale);
              }

              if (groundSupports.length > 0) {
                groundSupports.sort((a, b) => a.y - b.y);
                const horizSpd = Math.hypot(rt.playerVel.x, rt.playerVel.z);
                const slopeStickDown = rt.grounded
                  ? Math.max(stepUpHeight + 0.28, horizSpd * subDt * 2.8)
                  : 0.22;
                // Prefer the highest walkable hit within 1/3-leg step-up window when grounded on stairs/ramps/edges
                let support = groundSupports[Math.floor(groundSupports.length / 2)];
                if (rt.grounded) {
                  const maxSupY = prevFeet + stepUpHeight + 0.08;
                  const minSupY = prevFeet - slopeStickDown;
                  for (let gi = groundSupports.length - 1; gi >= 0; gi--) {
                    const g = groundSupports[gi];
                    if (g.y <= maxSupY && g.y >= minSupY) {
                      support = g;
                      break;
                    }
                  }
                }
                const bestGroundY = support.y;
                shadowGroundY = bestGroundY;

                const rescueFloorMargin = Math.max(slopeStickDown, 2.8 * scale);
                const canStickToSlope =
                  standingStillOnSlope ||
                  (rt.playerVel.y <= 0 &&
                    nextPos.y <= bestGroundY + (rt.grounded ? slopeStickDown : 0.14) &&
                    prevFeet >= bestGroundY - rescueFloorMargin);

                if (canStickToSlope) {
                  if (!rt.grounded && !wasGrounded && prevVy < -20 && onFallDamageRef.current) {
                    onFallDamageRef.current(Math.round((Math.abs(prevVy) - 18) * 3));
                  }
                  if (!rt.grounded && mag <= 0.01) {
                    // Stop cleanly on landing spot after jumping straight up on a slope (zero downhill slip)
                    rt.playerVel.x = 0;
                    rt.playerVel.z = 0;
                  }
                  nextPos.y = bestGroundY;
                  rt.playerVel.y = 0;
                  stepGrounded = true;
                  stepGroundObj = support.obj;
                  stepGroundNormal.set(support.nx, support.ny, support.nz);
                }
              }
            }

            rt.playerPos.copy(nextPos);
            rt.grounded = stepGrounded;
            if (stepGrounded && stepGroundObj) {
              rt.groundObject = stepGroundObj;
              rt.groundNormal.copy(stepGroundNormal);
              groundObj = stepGroundObj;
              isGrounded = true;
            } else {
              rt.groundNormal.set(0, 1, 0);
            }
          }
        }

        // Collectibles, Custom Tools & Triggers using exact rotated shape + rectangular head box + CSG subtraction
        for (const col of cachedColliders) {
          const obj = col.obj;
          if (rt.collectedIds.has(obj.id)) continue;
          const isPickup = obj.type === 'collectible' || obj.isTool === true;
          if (!isPickup && obj.type !== 'trigger') continue;
          if (doesCapsuleOverlapCollider(rt.playerPos, halfR, playerH, col, rt.playerYaw)) {
            if (isPickup) {
              if (obj.toolHideOnPickup !== false) {
                rt.collectedIds.add(obj.id);
                const meshGrp = objectMap.get(obj.id);
                if (meshGrp) meshGrp.visible = false;
              } else {
                const lastHit = rt.triggerCooldown.get(obj.id) ?? 0;
                if (elapsedSec - lastHit < 1.2) continue;
                rt.triggerCooldown.set(obj.id, elapsedSec);
              }
              onCollectRef.current(obj);
              if (obj.triggerTag) {
                onTriggerRef.current(obj.triggerTag, obj.id);
              }
            } else if (obj.type === 'trigger' && obj.triggerTag) {
              const lastHit = rt.triggerCooldown.get(obj.id) ?? 0;
              if (elapsedSec - lastHit > 0.65) {
                rt.triggerCooldown.set(obj.id, elapsedSec);
                onTriggerRef.current(obj.triggerTag, obj.id);
              }
            }
          }
        }

        if (rt.playerPos.y < phys.respawnY) {
          const sp = getSpawnPoint(list);
          rt.playerPos.copy(sp);
          rt.camLookPos.copy(sp);
          rt.playerVel.set(0, 0, 0);
          rt.jumpThrustTimer = 0;
          rt.jumpThrustAccel = 0;
          isGrounded = false;
          groundObj = null;
          rt.grounded = false;
          rt.isClimbing = false;
          rt.climbCooldown = 0;
          rt.climbKickTimer = 0;
          rt.climbPhase = 0;
          rt.climbTopY = 0;
          rt.climbColliderId = null;
          rt.isSwimming = false;
          rt.waterIdleTimer = 0;
          rt.waterJumpGrace = 0;
          rt.swimPitch = 0;
          rt.poseBlend.stateKey = '';
          rt.poseBlend.fadeElapsed = rt.poseBlend.fadeDuration;
          rt.groundNormal.set(0, 1, 0);
        }

        // Surface-aware landing thud & stride-synced footsteps
        const stepSfxOn = aCfg?.enabled !== false && aCfg?.footstepsEnabled !== false;
        if (isGrounded && !wasGrounded && prevVy < -3.5) {
          rt.squashY = Math.max(0.82, 1 - Math.min(0.18, Math.abs(prevVy) * 0.009));
          if (stepSfxOn) {
            soundEngine.playLand(prevVy, resolveSurfaceSoundType(groundObj ?? rt.groundObject));
          }
        }
        const currHorizSpeed = Math.hypot(rt.playerVel.x, rt.playerVel.z);
        if (isGrounded && currHorizSpeed > 0.85 && stepSfxOn) {
          const stepIndex = Math.floor(rt.walkPhase / Math.PI);
          if (stepIndex !== rt.lastStepIndex) {
            rt.lastStepIndex = stepIndex;
            soundEngine.playFootstep(resolveSurfaceSoundType(groundObj ?? rt.groundObject));
          }
        } else if (!isGrounded || currHorizSpeed <= 0.4) {
          rt.lastStepIndex = Math.floor(rt.walkPhase / Math.PI);
        }
      }

      // Sync avatar transform, squash/stretch spring, and smooth swim / climb / jump / hover / fall / walk animations
      const avatarScale = camCfg?.avatarScale ?? 1;
      const horizSpeedNow = Math.hypot(rt.playerVel.x, rt.playerVel.z);
      const isSprintKey = rt.keys.has('ShiftLeft') || rt.keys.has('ShiftRight');

      const activeLocomotionKey: keyof PlayerAnimationSlots = rt.isSwimming
        ? 'swim'
        : rt.isClimbing
        ? 'climb'
        : !rt.grounded
        ? 'jump'
        : horizSpeedNow > 0.4
        ? isSprintKey && horizSpeedNow > (phys.walkSpeed || 12) * 1.05
          ? 'run'
          : 'walk'
        : 'idle';

      const slotClipId = playerAnimsRef.current?.[activeLocomotionKey];
      const customClip = slotClipId
        ? animationsRef.current.find((c) => c.id === slotClipId || c.name === slotClipId)
        : undefined;

      const airSubState = !rt.grounded && !rt.isClimbing && !rt.isSwimming
        ? rt.playerVel.y > 1.8
          ? 'rise'
          : rt.playerVel.y >= -1.8
          ? 'hover'
          : 'fall'
        : rt.isSwimming
        ? horizSpeedNow > 0.5
          ? 'swim_move'
          : 'swim_tread'
        : rt.isClimbing
        ? Math.hypot(rt.playerVel.x, rt.playerVel.y, rt.playerVel.z) > 0.25
          ? 'climb_move'
          : 'climb_hold'
        : horizSpeedNow > 0.4
        ? isSprintKey && horizSpeedNow > (phys.walkSpeed || 12) * 1.05
          ? 'run'
          : 'walk'
        : 'idle';

      const nextPoseKey =
        customClip && customClip.keyframes.length > 0
          ? `clip:${customClip.id}`
          : `proc:${airSubState}`;

      const isClimbTransition =
        rt.isClimbing ||
        rt.poseBlend.stateKey.startsWith('proc:climb_') ||
        nextPoseKey.startsWith('proc:climb_');

      const prevPoseKey = rt.poseBlend.stateKey;
      if (prevPoseKey !== nextPoseKey) {
        if (prevPoseKey !== '' && !isClimbTransition) {
          const isGroundOrAirPose = (k: string) =>
            k === 'proc:idle' ||
            k === 'proc:walk' ||
            k === 'proc:run' ||
            k === 'proc:rise' ||
            k === 'proc:hover' ||
            k === 'proc:fall' ||
            k.startsWith('clip:');
          const isGroundTouchTransition =
            (rt.grounded && !rt.isSwimming && !rt.isClimbing) ||
            isGroundOrAirPose(prevPoseKey) ||
            isGroundOrAirPose(nextPoseKey);
          rt.poseBlend.fadeDuration = isGroundTouchTransition ? 0.1 : 0.25;
          rt.poseBlend.fromLeftArm = [avatar.leftArm.rotation.x, avatar.leftArm.rotation.y, avatar.leftArm.rotation.z];
          rt.poseBlend.fromRightArm = [avatar.rightArm.rotation.x, avatar.rightArm.rotation.y, avatar.rightArm.rotation.z];
          rt.poseBlend.fromLeftLeg = [avatar.leftLeg.rotation.x, avatar.leftLeg.rotation.y, avatar.leftLeg.rotation.z];
          rt.poseBlend.fromRightLeg = [avatar.rightLeg.rotation.x, avatar.rightLeg.rotation.y, avatar.rightLeg.rotation.z];
          rt.poseBlend.fromHead = [avatar.headGroup.rotation.x, avatar.headGroup.rotation.y, avatar.headGroup.rotation.z];
          rt.poseBlend.fromTorso = [avatar.torso.rotation.x, avatar.torso.rotation.y, avatar.torso.rotation.z];
          rt.poseBlend.fromRootPitch = avatar.root.rotation.x;
          rt.poseBlend.fadeElapsed = 0;
        } else {
          // Climb uses instantaneous zero fade-in/fade-out per Roblox standard
          rt.poseBlend.fadeDuration = 0.1;
          rt.poseBlend.fadeElapsed = rt.poseBlend.fadeDuration;
        }
        rt.poseBlend.stateKey = nextPoseKey;
      } else {
        rt.poseBlend.fadeElapsed = Math.min(rt.poseBlend.fadeDuration, rt.poseBlend.fadeElapsed + dt);
      }

      const rawFadeT =
        rt.poseBlend.fadeDuration > 0
          ? Math.min(1, rt.poseBlend.fadeElapsed / rt.poseBlend.fadeDuration)
          : 1;
      const fadeW = isClimbTransition ? 1 : rawFadeT * rawFadeT * (3 - 2 * rawFadeT);

      const swimSpdTotal = Math.hypot(rt.playerVel.x, rt.playerVel.y, rt.playerVel.z);
      const diveAngleTilt = rt.isSwimming && swimSpdTotal > 0.5
        ? THREE.MathUtils.clamp(rt.playerVel.y / Math.max(4, swimSpdTotal), -0.7, 0.7) * 0.55
        : 0;
      const wantSwimPitch = !customClip && rt.isSwimming && horizSpeedNow > 0.5
        ? -0.88 + diveAngleTilt
        : rt.isSwimming && Math.abs(rt.playerVel.y) > 0.8
        ? diveAngleTilt * 0.75
        : 0;
      rt.swimPitch =
        fadeW < 1
          ? THREE.MathUtils.lerp(rt.poseBlend.fromRootPitch, wantSwimPitch, fadeW)
          : THREE.MathUtils.damp(rt.swimPitch, wantSwimPitch, 14, dt);

      rt.squashY = THREE.MathUtils.damp(rt.squashY, 1, 14, dt);
      const squashXZ = 1 / Math.sqrt(Math.max(0.5, rt.squashY));
      avatar.root.scale.set(avatarScale * squashXZ, avatarScale * rt.squashY, avatarScale * squashXZ);
      const swimVisualLift = rt.isSwimming
        ? Math.max(0, -rt.swimPitch) * 0.42 * avatarScale + (horizSpeedNow <= 0.5 ? Math.sin(elapsedSec * 3.6) * 0.045 * avatarScale : 0)
        : 0;
      avatar.root.position.set(rt.playerPos.x, rt.playerPos.y + swimVisualLift, rt.playerPos.z);
      avatar.root.rotation.order = 'YXZ';
      avatar.root.rotation.y = rt.playerYaw;
      avatar.root.rotation.x = rt.swimPitch;
      if (keyLight.castShadow) {
        updateKeyLightForTarget(avatar.root.position.x, avatar.root.position.y, avatar.root.position.z);
      }

      const applyBlendedBone = (
        obj: THREE.Object3D,
        fromRot: [number, number, number],
        tx: number,
        ty: number,
        tz: number,
        damping = 20
      ) => {
        if (fadeW < 1) {
          obj.rotation.set(
            THREE.MathUtils.lerp(fromRot[0], tx, fadeW),
            THREE.MathUtils.lerp(fromRot[1], ty, fadeW),
            THREE.MathUtils.lerp(fromRot[2], tz, fadeW)
          );
        } else {
          obj.rotation.x = THREE.MathUtils.damp(obj.rotation.x, tx, damping, dt);
          obj.rotation.y = THREE.MathUtils.damp(obj.rotation.y, ty, damping, dt);
          obj.rotation.z = THREE.MathUtils.damp(obj.rotation.z, tz, damping, dt);
        }
      };

      if (customClip && customClip.keyframes.length > 0) {
        if (rt.customAnimKey !== customClip.id) {
          rt.customAnimKey = customClip.id;
          rt.customAnimElapsed = 0;
        } else {
          rt.customAnimElapsed += dt;
        }
        const pose = sampleAnimationClipPose(customClip, rt.customAnimElapsed);
        const lArm = pose.leftArm?.rotation ?? [0, 0, 0];
        const rArm = pose.rightArm?.rotation ?? [0, 0, 0];
        const lLeg = pose.leftLeg?.rotation ?? [0, 0, 0];
        const rLeg = pose.rightLeg?.rotation ?? [0, 0, 0];
        const headR = pose.head?.rotation ?? [0, 0, 0];
        const torsoR = pose.torso?.rotation ?? [0, 0, 0];

        applyBlendedBone(avatar.leftArm, rt.poseBlend.fromLeftArm, lArm[0], lArm[1], lArm[2]);
        applyBlendedBone(avatar.rightArm, rt.poseBlend.fromRightArm, rArm[0], rArm[1], rArm[2]);
        applyBlendedBone(avatar.leftLeg, rt.poseBlend.fromLeftLeg, lLeg[0], lLeg[1], lLeg[2]);
        applyBlendedBone(avatar.rightLeg, rt.poseBlend.fromRightLeg, rLeg[0], rLeg[1], rLeg[2]);
        applyBlendedBone(avatar.headGroup, rt.poseBlend.fromHead, headR[0], headR[1], headR[2], 16);
        applyBlendedBone(avatar.torso, rt.poseBlend.fromTorso, torsoR[0], torsoR[1], torsoR[2], 18);
      } else {
        rt.customAnimKey = '';
        let tLeftArmX = 0;
        let tRightArmX = 0;
        let tLeftArmZ = 0;
        let tRightArmZ = 0;
        let tLeftLegX = 0;
        let tRightLegX = 0;
        let tHeadX = 0;
        let tTorsoX = 0;
        let poseDamp = 18;

        // Note: R6 limbs hang along -Y facing -Z, so +rx swings/raises FORWARD (-Z) & -rx swings BACKWARD (+Z).
        if (rt.isSwimming) {
          poseDamp = 16;
          const sw = Math.sin(rt.swimPhase);
          const sw2 = Math.cos(rt.swimPhase);
          const moving = horizSpeedNow > 0.5;
          if (moving) {
            // Forward freestyle crawl strokes (+rx reaches forward into water) + flutter kick behind
            tLeftArmX = 2.05 + sw * 1.15;
            tRightArmX = 2.05 - sw * 1.15;
            tLeftArmZ = -0.32 - Math.max(0, sw2) * 0.28;
            tRightArmZ = 0.32 + Math.max(0, -sw2) * 0.28;
            tLeftLegX = -0.18 + sw * 0.38;
            tRightLegX = -0.18 - sw * 0.38;
            tHeadX = 0.58;
          } else {
            // Treading water: sculling / arm-paddling pose ("ท่าตีมือลอยตัวบนน้ำ")
            const treadT = elapsedSec * 5.4;
            const paddle = Math.sin(treadT);
            const flare = Math.cos(treadT);
            tLeftArmX = 0.72 + paddle * 0.30;
            tRightArmX = 0.72 - paddle * 0.30;
            tLeftArmZ = -0.68 - flare * 0.32;
            tRightArmZ = 0.68 + flare * 0.32;
            tLeftLegX = 0.16 + Math.sin(treadT * 1.1) * 0.38;
            tRightLegX = 0.16 - Math.sin(treadT * 1.1) * 0.38;
            tHeadX = 0.06;
          }
        } else if (rt.isClimbing) {
          poseDamp = 65;
          const climbMoving = Math.hypot(rt.playerVel.x, rt.playerVel.y, rt.playerVel.z) > 0.25;
          if (climbMoving) {
            const wave = Math.sin(rt.climbPhase);
            // Alternating overhead hand-over-hand grab FORWARD onto rungs + counter-phase forward knees
            tLeftArmX = 2.28 + wave * 0.55;
            tRightArmX = 2.28 - wave * 0.55;
            tLeftArmZ = -0.14 - Math.max(0, wave) * 0.10;
            tRightArmZ = 0.14 + Math.max(0, -wave) * 0.10;
            tLeftLegX = 0.42 - wave * 0.48;
            tRightLegX = 0.42 + wave * 0.48;
            tHeadX = rt.playerVel.y > 0.2 ? 0.32 : rt.playerVel.y < -0.2 ? -0.24 : 0.14;
          } else {
            // Natural staggered idle hang pose gripping the rungs forward
            tLeftArmX = 2.48;
            tRightArmX = 1.98;
            tLeftArmZ = -0.12;
            tRightArmZ = 0.12;
            tLeftLegX = 0.22;
            tRightLegX = 0.52;
            tHeadX = 0.18;
          }
        } else if (!rt.grounded) {
          poseDamp = 16;
          if (rt.playerVel.y > 1.8) {
            // Jump launch: arms reach FORWARD & UP, lead knee drives forward, trailing leg sweeps back
            tLeftArmX = 2.38;
            tRightArmX = 2.38;
            tLeftArmZ = -0.22;
            tRightArmZ = 0.22;
            tLeftLegX = 0.58;
            tRightLegX = -0.44;
            tHeadX = 0.12;
          } else if (rt.playerVel.y >= -1.8) {
            // Distinct mid-air apex hover / floating balance pose
            const hoverSway = Math.sin(elapsedSec * 6.0) * 0.12;
            tLeftArmX = 1.35 + hoverSway;
            tRightArmX = 1.35 - hoverSway;
            tLeftArmZ = -0.52;
            tRightArmZ = 0.52;
            tLeftLegX = 0.24;
            tRightLegX = 0.10;
            tHeadX = 0.0;
          } else {
            // Falling pose: both arms raised FORWARD 60° above horizontal (90° + 60° = 150° = 2.618 rad),
            // straight legs with subtle gentle front/back alternating swing
            const legSwing = Math.sin(elapsedSec * 7.2) * 0.22;
            tLeftArmX = 2.618;
            tRightArmX = 2.618;
            tLeftArmZ = -0.06;
            tRightArmZ = 0.06;
            tLeftLegX = legSwing;
            tRightLegX = -legSwing;
            tTorsoX = 0;
            tHeadX = -0.10;
          }
        } else {
          if (horizSpeedNow > 0.4) {
            const swing = Math.sin(rt.walkPhase) * Math.min(0.92, 0.5 + horizSpeedNow * 0.025);
            tLeftLegX = swing;
            tRightLegX = -swing;
            tLeftArmX = -swing * 0.88;
            tRightArmX = swing * 0.88;
            tLeftArmZ = -0.05;
            tRightArmZ = 0.05;
            if (isSprintKey) tTorsoX = -0.12;
            poseDamp = 22;
          } else {
            // Subtle breathing idle sway
            const breathe = Math.sin(elapsedSec * 2.2) * 0.03;
            tLeftArmZ = -0.04 - breathe;
            tRightArmZ = 0.04 + breathe;
            poseDamp = 16;
          }
        }

        // Raise right arm forward smoothly while holding a creator-built tool
        if (equippedToolRef.current && !rt.isClimbing && !rt.isSwimming) {
          tRightArmX = 1.48;
          tRightArmZ = 0.08;
        }

        applyBlendedBone(avatar.leftArm, rt.poseBlend.fromLeftArm, tLeftArmX, 0, tLeftArmZ, poseDamp);
        applyBlendedBone(avatar.rightArm, rt.poseBlend.fromRightArm, tRightArmX, 0, tRightArmZ, poseDamp);
        applyBlendedBone(avatar.leftLeg, rt.poseBlend.fromLeftLeg, tLeftLegX, 0, 0, poseDamp);
        applyBlendedBone(avatar.rightLeg, rt.poseBlend.fromRightLeg, tRightLegX, 0, 0, poseDamp);
        applyBlendedBone(avatar.headGroup, rt.poseBlend.fromHead, tHeadX, 0, 0, 14);
        applyBlendedBone(avatar.torso, rt.poseBlend.fromTorso, tTorsoX, 0, 0, 16);
      }

      // Sync custom holdable Tool/Item welded to player's right hand (Roblox Handle style!)
      const activeTool = equippedToolRef.current;
      const desiredToolSig = activeTool
        ? `${activeTool.id}|${activeTool.sourceObjectId || ''}|${activeTool.color}|${activeTool.name}`
        : '';
      if (avatar.rightArm.userData.heldToolSig !== desiredToolSig) {
        avatar.rightArm.userData.heldToolSig = desiredToolSig;
        const oldMount = avatar.rightArm.getObjectByName('korabox_held_tool_mount');
        if (oldMount) {
          oldMount.traverse((c) => {
            if ((c as THREE.Mesh).isMesh) {
              const m = c as THREE.Mesh;
              if (m.material && !Array.isArray(m.material)) {
                (m.material as THREE.Material).dispose?.();
              }
            }
          });
          avatar.rightArm.remove(oldMount);
        }
        if (activeTool) {
          const mount = new THREE.Group();
          mount.name = 'korabox_held_tool_mount';
          const srcObj: SceneObject = activeTool.sourceObject
            ? {
                ...activeTool.sourceObject,
                position: [0, 0, 0],
                rotation: [0, 0, 0],
                collidable: false,
                visible: true,
                anchored: true,
              }
            : {
                id: `tool_${activeTool.id}`,
                name: activeTool.name,
                type: 'collectible',
                position: [0, 0, 0],
                rotation: [0, 0, 0],
                scale: [0.85, 0.85, 0.85],
                material: { color: activeTool.color || '#f59e0b', roughness: 0.3, metalness: 0.2, opacity: 1 },
                anchored: true,
                collidable: false,
                visible: true,
                locked: false,
              };
          const toolGrp = buildSceneObjectGroup(srcObj, sharedGeos, studTexture, {
            realisticLighting: resolveLightingFromSettings(lightingRef.current).mode === 'realistic',
            isSoftwareGl,
            maxAnisotropy: maxAniso,
          });
          const gripOff = srcObj.toolGripOffset || [0, -0.35, -0.35];
          const gripRot = srcObj.toolGripRotation || [-65, 0, 0];
          const gripScale = srcObj.toolGripScale ?? 0.65;
          // Mount anchored to R6 right hand bottom (Y=-0.95*0.5 inside rightArm pivot)
          mount.position.set(gripOff[0], -0.46 + gripOff[1], gripOff[2]);
          mount.rotation.set(
            THREE.MathUtils.degToRad(gripRot[0]),
            THREE.MathUtils.degToRad(gripRot[1]),
            THREE.MathUtils.degToRad(gripRot[2])
          );
          toolGrp.scale.multiplyScalar(gripScale);
          toolGrp.position.set(0, 0, 0);
          toolGrp.traverse((c: THREE.Object3D) => {
            if ((c as THREE.Mesh).isMesh) {
              c.castShadow = true;
              c.receiveShadow = true;
            }
          });
          mount.add(toolGrp);
          avatar.rightArm.add(mount);
        }
      }

      // Roblox-style zoom (wheel / I & O keys / pinch / +/-) + dynamic First-Person + damped camera anchor (anti-jitter)
      if (rt.keys.has('KeyI')) adjustTargetZoom(-14 * dt);
      if (rt.keys.has('KeyO')) adjustTargetZoom(14 * dt);
      rt.cameraDist = THREE.MathUtils.damp(rt.cameraDist, rt.targetCameraDist, 28, dt);

      // Lock camera anchor directly to playerPos so walking stays completely solid with zero rubber-band jitter or snap
      rt.camLookPos.copy(rt.playerPos);

      const isFirstPerson =
        Boolean(camCfg?.firstPersonOnly) ||
        (camCfg?.allowFirstPersonZoom !== false && rt.cameraDist <= 0.85);

      if (isFirstPerson) {
        // Hide own character completely when zoomed all the way in & lock character facing to camera front immediately
        rt.playerYaw = rt.cameraYaw;
        avatar.root.rotation.y = rt.playerYaw;
        avatar.root.visible = false;
        camera.position.set(rt.camLookPos.x, rt.camLookPos.y + 2.35 * avatarScale, rt.camLookPos.z);
        const cosPitch = Math.cos(rt.cameraPitch);
        _vec3b.set(
          camera.position.x - Math.sin(rt.cameraYaw) * cosPitch * 8,
          camera.position.y - Math.sin(rt.cameraPitch) * 8,
          camera.position.z - Math.cos(rt.cameraYaw) * cosPitch * 8
        );
        camera.lookAt(_vec3b);
      } else {
        avatar.root.visible = true;
        avatar.headGroup.visible = true;
        const headX = rt.camLookPos.x;
        const headY = rt.camLookPos.y + 2.15 * avatarScale;
        const headZ = rt.camLookPos.z;
        const dirX = Math.sin(rt.cameraYaw) * Math.cos(rt.cameraPitch);
        const dirY = Math.sin(rt.cameraPitch);
        const dirZ = Math.cos(rt.cameraYaw) * Math.cos(rt.cameraPitch);

        let targetCamDist = rt.cameraDist;
        if (camCfg?.cameraCollision !== false && solidRaycastTargets.length > 0 && rt.cameraDist > 0.5) {
          _vec3.set(headX, headY, headZ);
          _vec3b.set(dirX, dirY, dirZ).normalize();
          camCollisionRaycaster.set(_vec3, _vec3b);
          camCollisionRaycaster.near = 0.25;
          camCollisionRaycaster.far = rt.cameraDist;
          const hits = camCollisionRaycaster.intersectObjects(solidRaycastTargets, true);
          for (let i = 0; i < hits.length; i++) {
            const h = hits[i];
            if (!resolveHitObject(h)) continue;
            if (h.distance < rt.cameraDist) {
              targetCamDist = Math.max(0.55, h.distance - 0.35);
            }
            break;
          }
        }

        const camDistSpeed = targetCamDist < rt.camCollisionDist ? 30 : 14;
        rt.camCollisionDist = THREE.MathUtils.damp(rt.camCollisionDist, targetCamDist, camDistSpeed, dt);
        const effectiveDist = Math.min(rt.cameraDist, rt.camCollisionDist);

        const effectiveCamX = headX + dirX * effectiveDist;
        const effectiveCamY = headY + dirY * effectiveDist;
        const effectiveCamZ = headZ + dirZ * effectiveDist;

        camera.position.set(effectiveCamX, effectiveCamY, effectiveCamZ);
        _vec3b.set(headX, headY - 0.15 * avatarScale, headZ);
        camera.lookAt(_vec3b);
      }

      // Check if camera itself is submerged underwater for tint & muffled audio
      const camWater = findWaterVolumeAtPoint(camera.position, list);
      const isCamSubmerged = Boolean(camWater);
      soundEngine.setUnderwater(isCamSubmerged);
      if (underwaterHudRef.current !== isCamSubmerged) {
        underwaterHudRef.current = isCamSubmerged;
        setUnderwaterHud(isCamSubmerged);
      }

      const nowMs = Date.now();
      const nowPerf = performance.now();

      if (nowPerf - lastPoseEmit > 80 && onLocalPoseRef.current) {
        lastPoseEmit = nowPerf;
        onLocalPoseRef.current({
          x: Number(rt.playerPos.x.toFixed(2)),
          y: Number(rt.playerPos.y.toFixed(2)),
          z: Number(rt.playerPos.z.toFixed(2)),
          yaw: Number(rt.playerYaw.toFixed(3)),
          walkPhase: Number(rt.walkPhase.toFixed(2)),
        });
      }

      const maxBubbleDist = bubbleMaxDistRef.current;

      if (localBubble) {
        _vec3.set(rt.playerPos.x, rt.playerPos.y + 3.05 * avatarScale, rt.playerPos.z);
        const alive = updateBubbleBillboardLOD(localBubble, camera.position, _vec3, nowMs, maxBubbleDist);
        if (!alive) {
          disposeBubbleBillboard(localBubble);
          localBubble = null;
        }
      }

      // Cross-platform remote multiplayer avatars & bubbles
      animateRemoteAvatars(dt, elapsedSec, nowMs, false);
    };

    const tickPlay = () => {
      if (disposed || !isPlayingRef.current) return;
      const now = performance.now();
      const dt = Math.min(0.033, Math.max(0.001, (now - lastTickTime) / 1000));
      lastTickTime = now;
      fpsAccum += dt * 1000;
      fpsFrames += 1;

      stepPlay(dt, now / 1000);
      skyDome.mesh.position.copy(camera.position);
      volumetricHazeMesh.position.copy(camera.position);
      volumetricHazeMat.uniforms.uTime.value = now * 0.001;
      syncLightRayTime(now * 0.001);
      const rtNow = runtimeStateRef.current;

      // Creator-placed Eye Adaptation Zone triggers (never runs automatically in darkness or at night/lit shade)
      {
        const resolvedAdapt = cachedResolvedLighting;
        const profileAdapt = cachedEffectiveProfile;
        const isRealAdapt = resolvedAdapt.mode === 'realistic';
        const maxFpsNow = maxFpsRef.current;
        const sunDirAdapt = computeSunDirection(resolvedAdapt.clockTime, resolvedAdapt.sunAzimuth, _sunDirAdaptScratch);
        const isNightNow = sunDirAdapt.y <= 0.05;
        const nowSec = now * 0.001;
        const avScale = cameraCfgRef.current?.avatarScale ?? 1;
        const px = rtNow.playerPos.x;
        const py = rtNow.playerPos.y + 1.2 * avScale;
        const pz = rtNow.playerPos.z;

        // Check if player is currently standing inside / just walked through any active bright light inside shade
        const objsNow = objectsRef.current;
        let playerInPlacedLight = false;
        for (let i = 0; i < objsNow.length; i++) {
          const o = objsNow[i];
          if (o.type !== 'light' || o.visible === false) continue;
          const li = o.lightIntensity ?? 1.5;
          if (li <= 0.25) continue;
          const rng = Math.max(2.5, o.lightRange || 14);
          const dx = px - o.position[0];
          const dy = py - o.position[1];
          const dz = pz - o.position[2];
          if (dx * dx + dy * dy + dz * dz <= rng * rng) {
            playerInPlacedLight = true;
            lastPassedLightSec = nowSec;
            break;
          }
        }
        const recentlyPassedLight = playerInPlacedLight || nowSec - lastPassedLightSec < 6.0;

        // Evaluate each creator-placed Eye Adaptation Zone volume
        for (let i = 0; i < objsNow.length; i++) {
          const zObj = objsNow[i];
          const cfg = zObj.eyeAdapt;
          if (!cfg || !cfg.enabled || !zObj.visible) continue;
          const hx = Math.max(0.25, Math.abs(zObj.scale[0]) * 0.5);
          const hy = Math.max(0.25, Math.abs(zObj.scale[1]) * 0.5);
          const hz = Math.max(0.25, Math.abs(zObj.scale[2]) * 0.5);

          _eaEuler.set(zObj.rotation[0], zObj.rotation[1], zObj.rotation[2]);
          _eaInvQuat.setFromEuler(_eaEuler).invert();
          _eaLocalPos.set(px - zObj.position[0], py - zObj.position[1], pz - zObj.position[2]).applyQuaternion(_eaInvQuat);

          const isInside =
            Math.abs(_eaLocalPos.x) <= hx &&
            Math.abs(_eaLocalPos.y) <= hy &&
            Math.abs(_eaLocalPos.z) <= hz;
          const wasInside = Boolean(eyeAdaptInside.get(zObj.id));
          eyeAdaptInside.set(zObj.id, isInside);

          if (!isInside || wasInside) continue;
          if (cfg.triggerOnce && eyeAdaptFiredOnce.has(zObj.id)) continue;
          if (cfg.ignoreAtNight !== false && isNightNow) continue;
          if (cfg.checkNearbyLight !== false && recentlyPassedLight) continue;

          const lastCd = eyeAdaptCooldowns.get(zObj.id) ?? -999;
          const cdSec = Math.max(0, cfg.cooldownSec ?? 5);
          if (nowSec - lastCd < cdSec) continue;

          // Verify entry direction matches zone setting (velocity dot in zone local space)
          if (cfg.direction && cfg.direction !== 'any') {
            _eaLocalVel.copy(rtNow.playerVel).applyQuaternion(_eaInvQuat);
            const minSpeed = 0.08;
            let okDir = false;
            if (cfg.direction === 'front') okDir = _eaLocalVel.z < -minSpeed;
            else if (cfg.direction === 'back') okDir = _eaLocalVel.z > minSpeed;
            else if (cfg.direction === 'left') okDir = _eaLocalVel.x < -minSpeed;
            else if (cfg.direction === 'right') okDir = _eaLocalVel.x > minSpeed;
            else if (cfg.direction === 'top') okDir = _eaLocalVel.y < -minSpeed;
            else if (cfg.direction === 'bottom') okDir = _eaLocalVel.y > minSpeed;
            if (!okDir) continue;
          }

          // Trigger this zone's eye-adaptation envelope
          eyeAdaptCooldowns.set(zObj.id, nowSec);
          if (cfg.triggerOnce) eyeAdaptFiredOnce.add(zObj.id);
          eyeAdaptActive = true;
          eyeAdaptElapsed = 0;
          eyeAdaptDuration = Math.max(0.25, Math.min(20, cfg.durationSec ?? 2.2));
          eyeAdaptBlurMax = Math.max(0, Math.min(12, cfg.blurStrength ?? 2.5));
          eyeAdaptBloomMax = Math.max(0, Math.min(2.0, cfg.bloomStrength ?? 0.55));
          eyeAdaptAffectBlur = cfg.affectBlur !== false;
          eyeAdaptAffectBloom = cfg.affectBloom !== false;
          eyeAdaptAffectKeyLight = cfg.affectKeyLight !== false;
        }

        // Advance active zone envelope (smooth 15% ease-in -> 35% hold -> 50% ease-out)
        if (eyeAdaptActive) {
          eyeAdaptElapsed += dt;
          const p = eyeAdaptElapsed / Math.max(0.1, eyeAdaptDuration);
          if (p >= 1) {
            eyeAdaptActive = false;
            eyeAdaptEnv = 0;
          } else if (p < 0.15) {
            const t = p / 0.15;
            eyeAdaptEnv = t * t * (3 - 2 * t);
          } else if (p < 0.5) {
            eyeAdaptEnv = 1;
          } else {
            const t = 1 - (p - 0.5) / 0.5;
            eyeAdaptEnv = t * t * (3 - 2 * t);
          }
        } else {
          eyeAdaptEnv = 0;
        }

        const bloomBoost = eyeAdaptAffectBloom ? eyeAdaptEnv * eyeAdaptBloomMax : 0;
        const keyBoost = eyeAdaptAffectKeyLight ? eyeAdaptEnv * eyeAdaptBloomMax * 0.55 : 0;
        const blurPx = eyeAdaptAffectBlur && eyeAdaptEnv > 0.01 ? Number((eyeAdaptEnv * eyeAdaptBlurMax).toFixed(2)) : 0;

        scatterBloomSurge = bloomBoost;
        keyLight.intensity = resolvedAdapt.brightness * (1 + keyBoost);
        hemiLight.intensity = (isRealAdapt ? resolvedAdapt.ambientIntensity * 0.62 : resolvedAdapt.ambientIntensity * 0.78) * 0.42;
        if (rimLight.visible) {
          rimLight.intensity =
            resolvedAdapt.rimIntensity * profileAdapt.rimMultiplier * (isRealAdapt ? 0.36 : 0.48) * (0.24 + bloomBoost * 0.35);
        }
        if (bounceLight.visible) {
          bounceLight.intensity = Math.min(0.28, 0.1 + resolvedAdapt.brightness * 0.05) * (0.24 + bloomBoost * 0.35);
        }
        const baseScatter = Math.min(0.22, 0.08 + resolvedAdapt.ambientIntensity * 0.1);
        scatterLight.visible = (isRealAdapt && !maxFpsNow) || bloomBoost > 0.02;
        if (scatterLight.visible) {
          scatterLight.intensity = baseScatter * (0.2 + bloomBoost * 3.0);
        }
        if (skyRectLight) {
          const baseRect = 0.28 * Math.max(0.5, resolvedAdapt.specularBoost);
          skyRectLight.intensity = isRealAdapt ? baseRect * (0.1 + bloomBoost * 0.5) : 0;
        }
        if (!maxFpsNow) {
          const baseVol = Math.min(1.5, Math.max(isRealAdapt ? 0.24 : 0, resolvedAdapt.volumetricDensity));
          const wantVol =
            (resolvedAdapt.volumetricFog && resolvedAdapt.volumetricDensity > 0.005) ||
            isRealAdapt ||
            bloomBoost > 0.02;
          volumetricHazeMesh.visible = wantVol;
          if (wantVol) {
            _scatBaseCol.set(resolvedAdapt.volumetricColor);
            _scatSunCol.set(resolvedAdapt.sunColor);
            _scatBaseCol.lerp(_scatSunCol, 0.38 + bloomBoost * 0.42);
            volumetricHazeMat.uniforms.uColor.value.copy(_scatBaseCol);
            volumetricHazeMat.uniforms.uDensity.value = Math.min(2.3, baseVol + bloomBoost * 0.9);
          }
        }
        const baseExp = resolvedAdapt.exposure * profileAdapt.exposureBoost;
        renderer.toneMappingExposure = baseExp * (1 + bloomBoost * 0.38);
        const nextFilter =
          blurPx > 0
            ? baseCanvasFilter
              ? `${baseCanvasFilter} blur(${blurPx}px)`
              : `blur(${blurPx}px)`
            : baseCanvasFilter;
        if (nextFilter !== lastAppliedFilter) {
          lastAppliedFilter = nextFilter;
          renderer.domElement.style.filter = nextFilter;
        }
      }

      rebuildLightRays(rtNow.playerPos.x, rtNow.playerPos.y, rtNow.playerPos.z, false);
      if (rtNow.dynamicBodies.size > 0 && now - lastGlassDynTickMs > 120) {
        let hasDynGlass = false;
        for (const dynId of rtNow.dynamicBodies.keys()) {
          const dynObj = sceneObjById.get(dynId);
          if (isGlassSceneObj(dynObj)) {
            hasDynGlass = true;
            break;
          }
        }
        if (hasDynGlass) {
          lastGlassDynTickMs = now;
          rebuildGlassCaustics();
        }
      }
      // Bake reflections once per scene/lighting state — NEVER recapture while walking so water/metal/glass stay stutter-free!
      if (cubeEnvDirty && hasReflectiveWorldParts()) {
        refreshDynamicCubeEnv(rtNow.playerPos.x, rtNow.playerPos.y + 2.2, rtNow.playerPos.z);
      }
      renderer.render(scene, camera);

      if (now - lastStatsEmit > 450) {
        emitStats((fpsFrames * 1000) / Math.max(1, fpsAccum));
        fpsAccum = 0;
        fpsFrames = 0;
        lastStatsEmit = now;
      }

      if (isSoftwareGl) afterDraw(tickPlay);
      else frameId = window.requestAnimationFrame(tickPlay);
    };

    const syncMode = () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      renderBusy = false;
      renderDirty = false;
      resetEyeAdaptState();

      if (isPlayingRef.current) {
        orbit.enabled = false;
        studioCollabGroup.visible = false;
        transformControls.detach();
        tcHelper.visible = false;
        selectionHelper.visible = false;
        gridHelper.visible = false;

        const rt = runtimeStateRef.current;
        rt.collectedIds.clear();
        rt.triggerCooldown.clear();
        rt.dynamicBodies.clear();
        rt.keys.clear();
        const sp = getSpawnPoint(objectsRef.current);
        rt.playerPos.copy(sp);
        rt.camLookPos.copy(sp);
        rt.playerVel.set(0, 0, 0);
        rt.jumpThrustTimer = 0;
        rt.jumpThrustAccel = 0;
        rt.playerYaw = 0;
        rt.grounded = false;
        rt.jumpsUsed = 0;
        rt.isClimbing = false;
        rt.climbCooldown = 0;
        rt.climbPhase = 0;
        rt.climbTopY = 0;
        rt.climbColliderId = null;
        rt.groundNormal.set(0, 1, 0);
        rt.cameraYaw = 0;
        rt.cameraPitch = 0.34;
        rt.poseBlend.stateKey = '';
        rt.poseBlend.fadeElapsed = rt.poseBlend.fadeDuration;
        const initDist = cameraCfgRef.current?.defaultDist ?? 11;
        const initScale = cameraCfgRef.current?.avatarScale ?? 1;
        rt.cameraDist = initDist;
        rt.targetCameraDist = initDist;
        rt.camCollisionDist = initDist;
        avatar.root.visible = !cameraCfgRef.current?.firstPersonOnly;
        camera.position.set(
          sp.x + Math.sin(rt.cameraYaw) * Math.cos(rt.cameraPitch) * initDist,
          sp.y + 2.15 * initScale + Math.sin(rt.cameraPitch) * initDist,
          sp.z + Math.cos(rt.cameraYaw) * Math.cos(rt.cameraPitch) * initDist
        );
        camera.lookAt(sp.x, sp.y + 2.0 * initScale, sp.z);
        const aCfg = audioCfgRef.current;
        soundEngine.setVolume(aCfg?.volume ?? 0.65);
        soundEngine.setMuted(aCfg?.enabled === false);
        if (aCfg?.enabled !== false && aCfg?.ambientAudioId) {
          soundEngine.startAmbientAsset(aCfg.ambientAudioId);
        } else {
          soundEngine.stopAmbient();
        }
        if (aCfg?.enabled !== false) {
          for (const obj of objectsRef.current) {
            if (!obj.sounds || obj.sounds.length === 0) continue;
            for (const snd of obj.sounds) {
              if (snd.autoPlay === false || snd.playOnStart === false || snd.playing === false) continue;
              const src = snd.assetId || snd.soundId || (snd.numericId ? String(snd.numericId) : '');
              if (src) {
                soundEngine.playSoundByIdOrName(src, {
                  volume: snd.volume,
                  loop: Boolean(snd.loop ?? snd.looped),
                  pitch: snd.pitch,
                });
              }
            }
          }
        }
        rebuildScene();

        lastTickTime = performance.now();
        fpsAccum = 0;
        fpsFrames = 0;
        if (isSoftwareGl) afterDraw(tickPlay);
        else frameId = window.requestAnimationFrame(tickPlay);
      } else {
        soundEngine.setUnderwater(false);
        if (underwaterHudRef.current) {
          underwaterHudRef.current = false;
          setUnderwaterHud(false);
        }
        soundEngine.stopAllCustomAudio();
        avatar.root.visible = false;
        orbit.enabled = false;
        tcHelper.visible = true;
        gridHelper.visible = true;
        runtimeStateRef.current.collectedIds.clear();
        runtimeStateRef.current.dynamicBodies.clear();
        runtimeStateRef.current.jumpThrustTimer = 0;
        runtimeStateRef.current.jumpThrustAccel = 0;
        runtimeStateRef.current.isClimbing = false;
        runtimeStateRef.current.climbCooldown = 0;
        runtimeStateRef.current.climbColliderId = null;
        runtimeStateRef.current.isSwimming = false;
        runtimeStateRef.current.swimPhase = 0;
        runtimeStateRef.current.groundNormal.set(0, 1, 0);
        syncStudioAnglesFromCamera();
        studioCollabGroup.visible = true;
        syncStudioCollaborators();
        emitStudioCamera(true);
        rebuildScene();
        requestRender();
      }
    };
    syncModeRef.current = syncMode;

    // Bind Studio free-fly camera movement helper (flies relative to full camera look direction + vertical Y)
    runtimeStateRef.current.moveStudioCamera = (x: number, z: number, y: number, dt: number) => {
      if (isPlayingRef.current) return;
      const speed = 18;
      camera.getWorldDirection(_studioForward);
      if (_studioForward.lengthSq() < 0.0001) _studioForward.set(0, 0, -1);
      else _studioForward.normalize();
      _studioRight.crossVectors(_studioForward, _studioUp);
      if (_studioRight.lengthSq() < 0.0001) _studioRight.set(1, 0, 0);
      else _studioRight.normalize();
      _studioDelta
        .set(0, y * speed * 0.75 * dt, 0)
        .addScaledVector(_studioRight, x * speed * dt)
        .addScaledVector(_studioForward, -z * speed * dt);
      camera.position.add(_studioDelta);
      orbit.target.copy(camera.position).addScaledVector(_studioForward, 8);
      if (keyLight.castShadow) updateKeyLightForTarget(orbit.target.x, orbit.target.y, orbit.target.z);
      emitStudioCamera(false);
      requestRender();
    };

    // Initial setup
    applyEnvironment();
    rebuildScene();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    renderer.render(scene, camera);
    emitStats(60);
    syncStudioCollaborators();
    emitStudioCamera(true);
    if (!sceneReadyFiredRef.current) {
      sceneReadyFiredRef.current = true;
      onSceneReadyRef.current?.();
    }
    requestRender();

    return () => {
      disposed = true;
      soundEngine.stopAllCustomAudio();
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      clearLongPress();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('korabox:gizmo', onGizmoEvent);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      orbit.dispose();
      transformControls.dispose();
      if (localBubble) {
        disposeBubbleBillboard(localBubble);
        localBubble = null;
      }
      clearMultiSelectionHelpers();
      clearStudioCollabs();
      clearAllRemotes();
      clearWorld();
      clearLightRays();
      clearGlassCaustics();
      sharedLightRayGeo.dispose();
      sharedRectShaftGeo.dispose();
      sharedTriShaftGeo.dispose();
      sharedShaftConeGeo.dispose();
      sharedGroundPoolGeo.dispose();
      sharedLightRayMat.dispose();
      sharedRibbonRayMat.dispose();
      sharedGroundPoolMat.dispose();
      sharedDustMat.dispose();
      skyDome.dispose();
      volumetricHazeGeo.dispose();
      volumetricHazeMat.dispose();
      Object.values(sharedGeos).forEach((g) => g.dispose());
      studTexture.dispose();
      skyEnvTarget.dispose();
      activeEnvTarget?.dispose();
      cubeReflectionRT?.dispose();
      envSkyGeo.dispose();
      envSkyMat.dispose();
      envBounceFloorGeo.dispose();
      envBounceFloorMat.dispose();
      roomEnvScene.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Reactive scene/settings sync without remounting WebGL canvas
  useEffect(() => {
    rebuildSceneRef.current();
  }, [objects]);

  useEffect(() => {
    syncSelectionRef.current();
  }, [selectedId, selectedIds, isPlaying]);

  useEffect(() => {
    const rebuildSig = `${lighting.mode ?? 'realistic'}|${lighting.bakeStaticLights === true}|${maxFpsMode === true}`;
    const nonGraphicsSig = `${JSON.stringify(lighting)}|${focusSharpnessEnabled === true}|${maxFpsMode === true}`;
    const isGraphicsOnlyBurst =
      prevEnvNonGraphicsSigRef.current !== '' && prevEnvNonGraphicsSigRef.current === nonGraphicsSig;
    prevEnvNonGraphicsSigRef.current = nonGraphicsSig;

    if (envDebounceRef.current !== null) {
      window.clearTimeout(envDebounceRef.current);
      envDebounceRef.current = null;
    }

    const applyNow = () => {
      syncEnvironmentRef.current();
      if (prevRebuildSigRef.current && prevRebuildSigRef.current !== rebuildSig) {
        rebuildSceneRef.current();
      }
      prevRebuildSigRef.current = rebuildSig;
    };

    // Coalesce rapid graphics-slider sweeps so shadow maps & canvas DPR aren't recreated dozens of times per second
    if (isGraphicsOnlyBurst) {
      envDebounceRef.current = window.setTimeout(() => {
        envDebounceRef.current = null;
        applyNow();
      }, 90);
    } else {
      applyNow();
    }

    return () => {
      if (envDebounceRef.current !== null) {
        window.clearTimeout(envDebounceRef.current);
        envDebounceRef.current = null;
      }
    };
  }, [lighting, graphicsLevel, focusSharpnessEnabled, maxFpsMode, playerShadowSharpness]);

  useEffect(() => {
    syncModeRef.current();
  }, [isPlaying]);

  useEffect(() => {
    syncStudioCollaboratorsRef.current();
  }, [studioCollaborators, isPlaying]);

  useEffect(() => {
    syncLocalOutfitRef.current();
  }, [playerOutfit, cameraConfig?.allowCustomOutfits, cameraConfig?.defaultShirtColor]);

  useEffect(() => {
    const aCfg = audioConfig;
    soundEngine.setVolume(aCfg?.volume ?? 0.65);
    soundEngine.setMuted(aCfg?.enabled === false);
    if (isPlaying && aCfg?.enabled !== false && aCfg?.ambientAudioId) {
      soundEngine.startAmbientAsset(aCfg.ambientAudioId);
    } else if (!isPlaying || aCfg?.enabled === false || !aCfg?.ambientAudioId) {
      soundEngine.stopAmbient();
    }
  }, [audioConfig, isPlaying]);

  // Apply gizmo mode, space & fine snap
  useEffect(() => {
    const evt = new CustomEvent('korabox:gizmo', {
      detail: { mode: gizmoMode, space: transformSpace, snap: snapEnabled, snapStep, rotateSnapDeg },
    });
    window.dispatchEvent(evt);
  }, [gizmoMode, transformSpace, snapEnabled, snapStep, rotateSnapDeg]);

  useEffect(() => {
    const updateTouch = () => {
      setIsTouchDevice(
        window.matchMedia('(pointer: coarse)').matches
      );
    };
    window.addEventListener('resize', updateTouch);
    return () => {
      window.removeEventListener('resize', updateTouch);
      if (studioMoveRafRef.current !== null) {
        window.cancelAnimationFrame(studioMoveRafRef.current);
        studioMoveRafRef.current = null;
      }
    };
  }, []);

  const ensureStudioMoveLoop = () => {
    if (studioMoveRafRef.current !== null) return;
    studioMoveLastRef.current = performance.now();
    const tick = () => {
      const inp = studioMoveInputRef.current;
      if (Math.abs(inp.x) < 0.01 && Math.abs(inp.z) < 0.01 && Math.abs(inp.y) < 0.01) {
        studioMoveRafRef.current = null;
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.008, (now - studioMoveLastRef.current) / 1000));
      studioMoveLastRef.current = now;
      runtimeStateRef.current.moveStudioCamera(inp.x, inp.z, inp.y, dt);
      studioMoveRafRef.current = window.requestAnimationFrame(tick);
    };
    studioMoveRafRef.current = window.requestAnimationFrame(tick);
  };

  const setStudioMoveDir = (x: number, z: number) => {
    studioMoveInputRef.current.x = x;
    studioMoveInputRef.current.z = z;
    if (Math.abs(x) >= 0.01 || Math.abs(z) >= 0.01) {
      ensureStudioMoveLoop();
    }
  };

  const setStudioElev = (y: number) => {
    studioMoveInputRef.current.y = y;
    if (Math.abs(y) >= 0.01) {
      ensureStudioMoveLoop();
    }
  };

  const syncStudioKeyboardMove = () => {
    if (isPlayingRef.current) return;
    const keys = runtimeStateRef.current.keys;
    const x =
      Number(keys.has('KeyD') || keys.has('ArrowRight')) -
      Number(keys.has('KeyA') || keys.has('ArrowLeft'));
    const z =
      Number(keys.has('KeyS') || keys.has('ArrowDown')) -
      Number(keys.has('KeyW') || keys.has('ArrowUp'));
    const y = Number(keys.has('KeyE')) - Number(keys.has('KeyQ'));
    studioMoveInputRef.current.x = x;
    studioMoveInputRef.current.z = z;
    studioMoveInputRef.current.y = y;
    if (x || z || y) ensureStudioMoveLoop();
  };

  const setTouchDir = (x: number, z: number) => {
    runtimeStateRef.current.touchMove.x = x;
    runtimeStateRef.current.touchMove.z = z;
  };

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-[#111317] touch-none select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Isolated WebGL canvas mount container */}
      <div ref={mountRef} className="w-full h-full" />

      {!isPlaying && multiSelectMode && (
        <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-[#0284c7] border border-sky-300/60 text-[11px] font-semibold text-white shadow-lg flex items-center gap-1.5 whitespace-nowrap">
          <span>{t('studio.multiPick')}</span>
          {(selectedIds?.length ?? 0) > 0 && (
            <span className="font-mono-num bg-white/20 px-1.5 rounded-full">{selectedIds?.length}</span>
          )}
        </div>
      )}

      {!isPlaying && dragHud && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-md bg-[#0f131b]/95 border border-[#00a2ff]/60 text-[11px] font-mono-num font-semibold text-sky-200 shadow-lg whitespace-nowrap">
          {dragHud}
        </div>
      )}

      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#111317]/95 text-center p-6">
          <div className="max-w-sm space-y-2">
            <div className="text-sm font-semibold text-amber-300">{t('play.webglPaused')}</div>
            <p className="text-xs text-slate-400">
              {t('play.webglRecovering')}
            </p>
          </div>
        </div>
      )}

      {/* Play Mode: Roblox-style quick zoom buttons (positioned away from leaderboard/HUD) */}
      {isPlaying && (
        <div
          className={`absolute right-3 z-20 flex flex-col gap-1.5 mr-[env(safe-area-inset-right,0px)] ${
            isTouchDevice ? 'bottom-28 pb-[env(safe-area-inset-bottom,0px)]' : 'bottom-4'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              const camCfg = cameraCfgRef.current;
              const minZ = camCfg?.allowFirstPersonZoom !== false ? Math.min(0.5, camCfg?.minZoom ?? 0.5) : Math.max(1.2, camCfg?.minZoom ?? 2);
              runtimeStateRef.current.targetCameraDist = Math.max(minZ, runtimeStateRef.current.targetCameraDist - 2.4);
            }}
            className="w-9 h-9 rounded-md bg-[#181b22]/85 hover:bg-[#222733] border border-[#2c3342] text-slate-200 flex items-center justify-center cursor-pointer shadow-lg"
            title={`${t('play.zoomIn')} (I / scroll)`}
            aria-label={t('play.zoomIn')}
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const maxZ = cameraCfgRef.current?.maxZoom ?? 32;
              runtimeStateRef.current.targetCameraDist = Math.min(maxZ, runtimeStateRef.current.targetCameraDist + 2.4);
            }}
            className="w-9 h-9 rounded-md bg-[#181b22]/85 hover:bg-[#222733] border border-[#2c3342] text-slate-200 flex items-center justify-center cursor-pointer shadow-lg"
            title={`${t('play.zoomOut')} (O / scroll)`}
            aria-label={t('play.zoomOut')}
          >
            <ZoomOut className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Play Mode: Roblox-style analog drag thumbstick + circular Jump button */}
      {isPlaying && isTouchDevice && (
        <div className="absolute inset-x-4 bottom-5 pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] z-20 flex items-end justify-between pointer-events-none">
          <VirtualThumbstick size={104} onChange={setTouchDir} />
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              runtimeStateRef.current.touchMove.jump = true;
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              runtimeStateRef.current.touchMove.jump = false;
            }}
            onPointerCancel={() => {
              runtimeStateRef.current.touchMove.jump = false;
            }}
            className="pointer-events-auto touch-none select-none w-15 h-15 rounded-full bg-[#181b22]/85 active:bg-blue-600 border border-white/35 text-white text-xs font-semibold shadow-lg active:scale-95 transition-transform"
          >
            {t('play.jump')}
          </button>
        </div>
      )}

      {/* Studio Editor Mode (Mobile / Touch): Analog drag thumbstick + Elevation controls */}
      {!isPlaying && isTouchDevice && (
        <>
          <button
            type="button"
            onClick={() => setShowStudioJoystick((p) => !p)}
            className={`absolute top-2.5 right-2.5 z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold shadow-lg cursor-pointer ${
              showStudioJoystick
                ? 'bg-blue-600/35 border-blue-400/60 text-blue-100 shadow-blue-500/20'
                : 'bg-[#181b22]/95 border-[#282e3a] text-slate-300'
            }`}
            title={t('play.joystickAndFly')}
          >
            <Gamepad2 className="w-4 h-4 text-sky-400" />
            <span>{t('play.joystickAndFly')}</span>
          </button>

          {showStudioJoystick && (
            <div className="absolute inset-x-3 bottom-3 z-30 flex items-end justify-between pointer-events-none pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)]">
              <div className="flex flex-col items-center gap-1 pointer-events-auto">
                <VirtualThumbstick size={96} label={t('play.walkCamera')} onChange={setStudioMoveDir} />
                <span className="text-[10px] font-bold bg-[#14171d]/95 text-sky-200 px-2 py-0.5 rounded-full border border-sky-500/50 shadow-xl backdrop-blur-md">
                  {t('play.joystick')}
                </span>
              </div>
              <div className="flex flex-col items-center gap-1.5 pointer-events-auto">
                <div className="flex flex-col gap-2.5 bg-[#14171d]/95 p-2 rounded-2xl border border-sky-500/50 shadow-2xl backdrop-blur-md">
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setStudioElev(1);
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      setStudioElev(0);
                    }}
                    onPointerCancel={() => setStudioElev(0)}
                    onPointerLeave={() => setStudioElev(0)}
                    className="w-14 h-14 rounded-full bg-blue-600/30 hover:bg-blue-600/50 active:bg-blue-500 border border-blue-400/60 text-white flex flex-col items-center justify-center touch-none select-none shadow-lg active:scale-95 transition-transform"
                    aria-label={t('play.flyUp')}
                    title={t('play.flyUp')}
                  >
                    <ChevronUp className="w-5 h-5 text-sky-200" />
                    <span className="text-[9px] font-bold text-sky-100 leading-none">{t('play.flyUp')}</span>
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setStudioElev(-1);
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      setStudioElev(0);
                    }}
                    onPointerCancel={() => setStudioElev(0)}
                    onPointerLeave={() => setStudioElev(0)}
                    className="w-14 h-14 rounded-full bg-blue-600/30 hover:bg-blue-600/50 active:bg-blue-500 border border-blue-400/60 text-white flex flex-col items-center justify-center touch-none select-none shadow-lg active:scale-95 transition-transform"
                    aria-label={t('play.flyDown')}
                    title={t('play.flyDown')}
                  >
                    <ChevronDown className="w-5 h-5 text-sky-200" />
                    <span className="text-[9px] font-bold text-sky-100 leading-none">{t('play.flyDown')}</span>
                  </button>
                </div>
                <span className="text-[10px] font-bold bg-[#14171d]/95 text-sky-200 px-2.5 py-0.5 rounded-full border border-sky-500/50 shadow-xl backdrop-blur-md">
                  {t('play.flyButton')}
                </span>
              </div>
            </div>
          )}
        </>
      )}

      {/* Subtle underwater camera immersion tint */}
      {isPlaying && underwaterHud && (
        <div
          className="pointer-events-none absolute inset-0 z-10 bg-sky-700/35 mix-blend-multiply transition-opacity duration-150"
          aria-hidden="true"
        />
      )}
    </div>
  );
});
