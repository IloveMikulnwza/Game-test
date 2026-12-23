import { ChevronDown, ChevronUp, Gamepad2, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import * as THREE from 'three';
import { VirtualThumbstick } from './VirtualThumbstick.tsx';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getCuttersForTarget } from '../engine/csgUtils.ts';
import {
  buildCachedCollider,
  doesCapsuleOverlapCollider,
  isHitInsideAnyCutter,
  isWideLowStepCandidate,
  resolveAvatarPartsHorizontalVsCollider,
  resolveDynamicBodyHorizontalVsCollider,
  syncDynamicColliderTransform,
  type CachedCollider,
} from '../engine/collisionUtils.ts';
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
  createBakedLightTexture,
  createBaseplateStudTexture,
  createConeGeometry,
  createContactShadowTexture,
  createCornerWedgeGeometry,
  createPlayerAvatar,
  createStairsGeometry,
  createTorusGeometry,
  createWedgeGeometry,
  disposeObjectGroup,
  type AvatarRig,
} from '../engine/proceduralAssets.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import {
  createChatBubbleBillboard,
  createNameplateSprite,
  disposeBubbleBillboard,
  updateBubbleBillboardLOD,
  type BubbleSpriteBundle,
} from '../engine/chatBubbleSprite.ts';
import {
  deriveGraphicsProfile,
  type AnimationClip,
  type AudioSystemConfig,
  type AvatarOutfitConfig,
  type CameraPlayerSystemConfig,
  type GizmoMode,
  type LightingSettings,
  type PhysicsSystemConfig,
  type PlayerTransformPacket,
  type RemotePlayerState,
  type RenderStats,
  type SceneObject,
  type Vec3,
} from '../engine/types.ts';

export interface EngineViewportHandle {
  focusObject: (id: string) => void;
  bouncePlayer: (forceY: number) => void;
  respawnPlayer: () => void;
  setRuntimeObjectColor: (idOrName: string, hex: string) => void;
  playHumanoidAnimation: (targetIdOrName: string, clipName: string) => void;
  bakeLights: () => number;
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
  onFallDamage?: (amount: number) => void;
  onLocalPose?: (pose: PlayerTransformPacket) => void;
  onSceneReady?: () => void;
  onSelectObject: (id: string | null) => void;
  onSelectObjects?: (ids: string[], primaryId: string | null) => void;
  onCommitTransform: (id: string, position: Vec3, rotation: Vec3, scale: Vec3) => void;
  onCommitTransformsBatch?: (updates: Array<{ id: string; position: Vec3; rotation: Vec3; scale: Vec3 }>) => void;
  onTriggerTouch: (tag: string, objectId: string) => void;
  onCollectItem: (obj: SceneObject) => void;
  onStatsUpdate: (stats: RenderStats) => void;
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
    onFallDamage,
    onLocalPose,
    onSceneReady,
    onSelectObject,
    onSelectObjects,
    onCommitTransform,
    onCommitTransformsBatch,
    onTriggerTouch,
    onCollectItem,
    onStatsUpdate,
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
  const bubbleMaxDistRef = useRef(chatBubbleMaxDist);
  const showOthersRef = useRef(showOtherPlayers);
  const onFallDamageRef = useRef(onFallDamage);
  const onLocalPoseRef = useRef(onLocalPose);
  const onSceneReadyRef = useRef(onSceneReady);
  const sceneReadyFiredRef = useRef(false);
  const onSelectRef = useRef(onSelectObject);
  const onSelectManyRef = useRef(onSelectObjects);
  const onCommitRef = useRef(onCommitTransform);
  const onCommitBatchRef = useRef(onCommitTransformsBatch);
  const onTriggerRef = useRef(onTriggerTouch);
  const onCollectRef = useRef(onCollectItem);
  const onStatsRef = useRef(onStatsUpdate);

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
  onFallDamageRef.current = onFallDamage;
  onLocalPoseRef.current = onLocalPose;
  onSceneReadyRef.current = onSceneReady;
  onSelectRef.current = onSelectObject;
  onSelectManyRef.current = onSelectObjects;
  onCommitRef.current = onCommitTransform;
  onCommitBatchRef.current = onCommitTransformsBatch;
  onTriggerRef.current = onTriggerTouch;
  onCollectRef.current = onCollectItem;
  onStatsRef.current = onStatsUpdate;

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
    moveStudioCamera: () => {},
  });

  // Scene rebuild trigger ref
  const rebuildSceneRef = useRef<() => void>(() => {});
  const syncSelectionRef = useRef<() => void>(() => {});
  const syncEnvironmentRef = useRef<() => void>(() => {});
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
    },
    setRuntimeObjectColor: (idOrName: string, hex: string) => {
      runtimeStateRef.current.applyRuntimeColor(idOrName, hex);
    },
    playHumanoidAnimation: (targetIdOrName: string, clipName: string) => {
      playAnimRef.current(targetIdOrName, clipName);
    },
    bakeLights: () => bakeLightsRef.current(),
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
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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

    // Mandatory procedural RoomEnvironment for PBR reflections on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      55,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      450
    );
    camera.position.set(16, 13, 22);

    // 3-point lighting rig + hemisphere fill + horizon fog
    const hemiLight = new THREE.HemisphereLight('#bfdbfe', '#334155', 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff7ed', 2.0);
    keyLight.position.set(18, 28, 16);
    keyLight.castShadow = !isSoftwareGl && lightingRef.current.shadowEnabled;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 90;
    const d = 24;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#93c5fd', 0.65);
    rimLight.position.set(-20, 14, -18);
    scene.add(rimLight);

    // Subtle editor grid slightly offset below Y=0 to prevent z-fighting
    const gridHelper = new THREE.GridHelper(64, 32, '#475569', '#2b3444');
    gridHelper.position.y = -0.005;
    scene.add(gridHelper);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const studTexture = createBaseplateStudTexture(maxAniso);
    studTexture.userData.shared = true;
    const shadowTex = createContactShadowTexture();
    shadowTex.userData.shared = true;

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
    const activeHumanoidAnims = new Map<string, { clipName: string; elapsed: number }>();

    // Cached shape + CSG colliders rebuilt whenever scene objects change
    let cachedColliders: CachedCollider[] = [];
    const colliderById = new Map<string, CachedCollider>();
    let solidRaycastTargets: THREE.Object3D[] = [];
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
    };
    removeRemoteRef.current = (playerId: string) => {
      const entry = remotes.get(playerId);
      if (entry) {
        disposeRemoteEntry(entry);
        remotes.delete(playerId);
      }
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
      activeHumanoidAnims.set(obj.id, { clipName, elapsed: 0 });
    };

    let lastPoseEmit = 0;

    const avatarShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.7),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.48 })
    );
    avatarShadow.rotation.x = -Math.PI / 2;
    avatarShadow.visible = false;
    scene.add(avatarShadow);

    // Build mode OrbitControls & TransformControls
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = !isSoftwareGl;
    orbit.dampingFactor = 0.08;
    orbit.maxPolarAngle = Math.PI * 0.49;
    orbit.minDistance = 3;
    orbit.maxDistance = 120;
    orbit.target.set(0, 1.5, 0);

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
        orbit.update();
        skyDome.mesh.position.copy(camera.position);
        if (selectionHelper.visible) selectionHelper.update();
        renderer.render(scene, camera);
        emitStats(fpsFrames > 0 ? (fpsFrames * 1000) / Math.max(1, fpsAccum) : 60);
        const done = () => {
          renderBusy = false;
          if (renderDirty && !isPlayingRef.current) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };
    runtimeStateRef.current.requestRender = requestRender;

    const applyEnvironment = () => {
      const l = lightingRef.current;
      const resolved = resolveLightingFromSettings(l);
      const profile = getEffectiveProfile();
      const sunDir = computeSunDirection(resolved.clockTime, resolved.sunAzimuth);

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
      scene.environmentIntensity = resolved.envIntensity;
      const effectiveFog = resolved.fogEnabled && resolved.fogDensity > 0 ? resolved.fogDensity * profile.fogMultiplier : 0;
      scene.fog = effectiveFog > 0 ? new THREE.FogExp2(resolved.fogColor, effectiveFog) : null;

      hemiLight.color.set(resolved.ambientColor);
      hemiLight.groundColor.set(resolved.groundBounceColor);
      hemiLight.intensity = resolved.ambientIntensity;

      keyLight.position.copy(sunDir).multiplyScalar(42);
      keyLight.color.set(resolved.sunColor);
      keyLight.intensity = resolved.brightness;
      keyLight.shadow.radius = resolved.shadowSoftness;

      rimLight.color.set(resolved.rimColor);
      rimLight.intensity = resolved.rimIntensity * profile.rimMultiplier;

      renderer.toneMappingExposure = resolved.exposure * profile.exposureBoost;

      const shadowOn = !isSoftwareGl && resolved.shadowEnabled && profile.shadowsEnabled;
      renderer.shadowMap.enabled = shadowOn;
      keyLight.castShadow = shadowOn;
      if (keyLight.shadow.mapSize.width !== profile.shadowMapSize) {
        keyLight.shadow.mapSize.width = profile.shadowMapSize;
        keyLight.shadow.mapSize.height = profile.shadowMapSize;
        keyLight.shadow.map?.dispose();
        keyLight.shadow.map = null;
      }
      const dpr = isSoftwareGl
        ? Math.min(profile.pixelScale, 1)
        : Math.min(profile.pixelScale, window.devicePixelRatio || 2);
      renderer.setPixelRatio(Math.max(0.5, dpr));
      renderer.setSize(container.clientWidth || 800, container.clientHeight || 500, false);
      requestRender();
    };
    syncEnvironmentRef.current = applyEnvironment;

    const clearBakedLights = () => {
      while (bakedLightGroup.children.length > 0) {
        const child = bakedLightGroup.children[0] as THREE.Mesh;
        bakedLightGroup.remove(child);
        child.geometry?.dispose();
        const mat = child.material as THREE.MeshBasicMaterial | undefined;
        mat?.map?.dispose();
        mat?.dispose();
      }
      bakedLightsCount = 0;
    };

    const runBakeStaticLights = (): number => {
      clearBakedLights();
      if (lightingRef.current.bakeStaticLights !== true) return 0;
      const list = objectsRef.current;
      let count = 0;
      for (const obj of list) {
        if (obj.type !== 'light' || !obj.visible || !obj.anchored) continue;
        // Find nearest surface below the stationary light to project pre-baked lightmap decal
        let bestY = 0;
        let foundSurface = false;
        for (const s of list) {
          if (!s.visible || s.type === 'light' || s.type === 'collectible' || s.humanoid?.enabled) continue;
          const hx = s.scale[0] * 0.5;
          const hz = s.scale[2] * 0.5;
          if (
            obj.position[0] >= s.position[0] - hx &&
            obj.position[0] <= s.position[0] + hx &&
            obj.position[2] >= s.position[2] - hz &&
            obj.position[2] <= s.position[2] + hz
          ) {
            const topY = s.position[1] + s.scale[1] * 0.5;
            if (topY <= obj.position[1] && (!foundSurface || topY > bestY)) {
              bestY = topY;
              foundSurface = true;
            }
          }
        }
        const dropDist = Math.max(0.5, obj.position[1] - bestY);
        const radius = Math.max(4, Math.min(18, 13 - dropDist * 0.45));
        const decalTex = createBakedLightTexture(obj.material.color);
        const decal = new THREE.Mesh(
          new THREE.PlaneGeometry(radius, radius),
          new THREE.MeshBasicMaterial({
            map: decalTex,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            opacity: Math.max(0.22, Math.min(0.6, 0.72 - dropDist * 0.04)),
          })
        );
        decal.rotation.x = -Math.PI / 2;
        decal.position.set(obj.position[0], bestY + 0.04, obj.position[2]);
        bakedLightGroup.add(decal);
        count += 1;
      }
      bakedLightsCount = count;
      requestRender();
      return count;
    };
    bakeLightsRef.current = runBakeStaticLights;

    const clearWorld = () => {
      transformControls.detach();
      clearBakedLights();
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

      for (const obj of list) {
        if (!obj.negate && obj.visible) {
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
        if (!obj.visible || obj.negate || obj.type === 'light') continue;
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
          const bucketKey = `${obj.instancedGroup}:${obj.type}`;
          const arr = batchBuckets.get(bucketKey) || [];
          arr.push(obj);
          batchBuckets.set(bucketKey, arr);
        } else {
          individual.push(obj);
        }
      }

      for (const [key, groupObjs] of batchBuckets.entries()) {
        if (groupObjs.length >= 3) {
          const mat = new THREE.MeshStandardMaterial({
            color: '#ffffff',
            roughness: groupObjs[0].material.roughness,
            metalness: groupObjs[0].material.metalness,
          });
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
        });
        worldGroup.add(group);
        objectMap.set(obj.id, group);
        if (obj.humanoid?.enabled && obj.humanoid.autoIdleAnim && !activeHumanoidAnims.has(obj.id)) {
          activeHumanoidAnims.set(obj.id, { clipName: obj.humanoid.autoIdleAnim, elapsed: 0 });
        }

        // Asynchronously hydrate custom imported image texture
        const pendingTex = group.userData.pendingCustomTexture as
          | { assetId: string; repeatX: number; repeatY: number }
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
              tex.repeat.set(pendingTex.repeatX, pendingTex.repeatY);
              group.traverse((child) => {
                if ((child as THREE.Mesh).isMesh) {
                  const std = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
                  if (std) {
                    if (std.map && !std.map.userData.shared) std.map.dispose();
                    std.map = tex;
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

      // Build solid mesh raycast list for exact CSG floor/ceiling/ramp detection
      solidRaycastTargets = [];
      for (const obj of list) {
        if (!obj.visible || obj.negate || !obj.collidable) continue;
        if (obj.type === 'light' || obj.type === 'trigger' || obj.type === 'collectible') continue;
        if (rt.collectedIds.has(obj.id) && isPlayingRef.current) continue;
        const grp = objectMap.get(obj.id);
        if (grp) {
          solidRaycastTargets.push(grp);
        }
      }
      if (instancedGroup.children.length > 0) {
        solidRaycastTargets.push(...instancedGroup.children);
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
      orbit.target.set(target.position[0], target.position[1], target.position[2]);
      const dist = Math.max(8, Math.max(target.scale[0], target.scale[1], target.scale[2]) * 2.2);
      camera.position.set(
        target.position[0] + dist * 0.7,
        target.position[1] + dist * 0.55,
        target.position[2] + dist * 0.7
      );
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

    // TransformControls event wiring (stable single + multi-select pivot dragging)
    transformControls.addEventListener('dragging-changed', (ev) => {
      const dragging = Boolean(ev.value);
      isDraggingGizmo = dragging;
      orbit.enabled = !dragging;

      const attached = transformControls.object;
      if (dragging && attached === multiPivot) {
        multiPivot.updateMatrixWorld(true);
        multiDragInitialPivotInv = multiPivot.matrixWorld.clone().invert();
        const ids = selectedIdsRef.current.length > 0 ? selectedIdsRef.current : [];
        multiDragTargets = [];
        for (const id of ids) {
          const def = objectsRef.current.find((o) => o.id === id);
          const grp = objectMap.get(id);
          if (def && grp && !def.locked) {
            grp.updateMatrixWorld(true);
            multiDragTargets.push({
              id,
              group: grp,
              startWorld: grp.matrixWorld.clone(),
            });
          }
        }
        return;
      }

      if (!dragging && attached) {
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
        setDragHud(null);
      }
    });

    const _deltaMat = new THREE.Matrix4();
    const _nextMat = new THREE.Matrix4();
    const _decompPos = new THREE.Vector3();
    const _decompQuat = new THREE.Quaternion();
    const _decompScale = new THREE.Vector3();

    transformControls.addEventListener('objectChange', () => {
      if (transformControls.object === multiPivot && isDraggingGizmo && multiDragTargets.length > 0) {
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
      if (isDraggingGizmo && transformControls.object) {
        const obj = transformControls.object;
        const m = transformControls.mode;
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
      if (!isPlayingRef.current) requestRender();
    });

    // Raycasting for object click picking (Build Mode) & right-drag camera look + Pinch Zoom (Play Mode)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const camCollisionRaycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };
    let isLookingPlayCam = false;
    let lastLookPos = { x: 0, y: 0 };
    let lookPointerId: number | null = null;
    const activeTouchPointers = new Map<number, { x: number; y: number }>();
    let prevPinchDist: number | null = null;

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
        }
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (isPlayingRef.current && ev.pointerType === 'touch' && activeTouchPointers.has(ev.pointerId)) {
        activeTouchPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (activeTouchPointers.size === 2) {
          const pts = Array.from(activeTouchPointers.values());
          const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (prevPinchDist !== null && Math.abs(d - prevPinchDist) > 0.5) {
            adjustTargetZoom((prevPinchDist - d) * 0.045);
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
        const camCfg = cameraCfgRef.current;
        const zoomedIn =
          Boolean(camCfg?.firstPersonOnly) ||
          (camCfg?.allowFirstPersonZoom !== false && rt.targetCameraDist <= 0.85);
        const minPitch = zoomedIn ? -1.48 : -0.45;
        const maxPitch = zoomedIn ? 1.48 : 1.35;
        rt.cameraYaw -= dx * 0.007 * sens;
        rt.cameraPitch = Math.max(minPitch, Math.min(maxPitch, rt.cameraPitch + dy * 0.006 * sens));
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      activeTouchPointers.delete(ev.pointerId);
      if (activeTouchPointers.size < 2) {
        prevPinchDist = null;
      }
      if (ev.pointerId === lookPointerId) {
        isLookingPlayCam = false;
        lookPointerId = null;
      }
      if (isPlayingRef.current) return;
      const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (dist > 5) return; // Was orbiting or gizmo dragging

      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_pointer, camera);

      const targets: THREE.Object3D[] = [...worldGroup.children, ...instancedGroup.children];
      const hits = raycaster.intersectObjects(targets, true);
      const additive = ev.shiftKey || ev.ctrlKey || ev.metaKey || multiSelectModeRef.current;
      let pickedId: string | null = null;
      if (hits.length > 0) {
        const hit = hits[0];
        if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
          const key = hit.object.userData.instancedKey as string;
          const info = instancedInfoMap.get(key);
          pickedId = info?.instanceIds[hit.instanceId] ?? null;
        } else {
          pickedId = (hit.object.userData.objectId as string) || null;
        }
      }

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

    const onWheel = (ev: WheelEvent) => {
      if (isPlayingRef.current) {
        adjustTargetZoom(ev.deltaY * 0.012);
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

      // Advance keyframe animations for any Humanoid-rigged objects
      const clips = animationsRef.current;
      for (const [objId, animState] of activeHumanoidAnims.entries()) {
        const grp = objectMap.get(objId);
        const boneMap = grp?.userData.boneMap as Map<string, THREE.Object3D> | undefined;
        const clip = clips.find((c) => c.name === animState.clipName || c.id === animState.clipName);
        if (!boneMap || !clip || clip.keyframes.length === 0) continue;

        animState.elapsed += dt;
        const dur = Math.max(0.1, clip.duration);
        const t = clip.loop ? animState.elapsed % dur : Math.min(dur, animState.elapsed);

        for (const [boneId, boneObj] of boneMap.entries()) {
          const kfs = clip.keyframes
            .filter((k) => k.boneId === boneId)
            .sort((a, b) => a.time - b.time);
          if (kfs.length === 0) continue;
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
          boneObj.rotation.set(
            THREE.MathUtils.lerp(prev.rotation[0], next.rotation[0], alpha),
            THREE.MathUtils.lerp(prev.rotation[1], next.rotation[1], alpha),
            THREE.MathUtils.lerp(prev.rotation[2], next.rotation[2], alpha)
          );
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
          rt.playerVel.x = THREE.MathUtils.damp(rt.playerVel.x, worldDx * targetSpeed, accel, dt);
          rt.playerVel.z = THREE.MathUtils.damp(rt.playerVel.z, worldDz * targetSpeed, accel, dt);
          if (isFirstPersonInput) {
            rt.playerYaw = rt.cameraYaw;
          } else {
            const targetYaw = Math.atan2(-worldDx, -worldDz);
            let diff = targetYaw - rt.playerYaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            rt.playerYaw += diff * Math.min(1, dt * 12);
          }
          rt.walkPhase += dt * (isSprinting ? 14 : 10) * Math.min(1.2, mag);
        } else {
          // Crisp Roblox-style ground stopping friction & faster air stop so character does not glide/slide ("ไม่ไหล")
          const stopRate = rt.grounded ? 34 : 20;
          rt.playerVel.x = THREE.MathUtils.damp(rt.playerVel.x, 0, stopRate, dt);
          rt.playerVel.z = THREE.MathUtils.damp(rt.playerVel.z, 0, stopRate, dt);
          if (Math.hypot(rt.playerVel.x, rt.playerVel.z) < 0.25) {
            rt.playerVel.x = 0;
            rt.playerVel.z = 0;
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
        if (wantJump) {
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
        const stepUpHeight = ((0.99 - 0.08) / 3) * scale;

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

        let isGrounded = false;
        let groundObj: SceneObject | null = null;
        let shadowGroundY = -999;

        const _pushBody = new THREE.Vector3();
        const _dynPush = new THREE.Vector3();
        const ceilRectLocal: ReadonlyArray<[number, number]> = [
          [0, 0],
          [headHalfW, headHalfD],
          [-headHalfW, headHalfD],
          [headHalfW, -headHalfD],
          [-headHalfW, -headHalfD],
          [headHalfW, 0],
          [-headHalfW, 0],
          [0, headHalfD],
          [0, -headHalfD],
        ];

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

          // B) Apply short jump launch thrust + gravity for this substep
          if (rt.jumpThrustTimer > 0) {
            const activeSlice = Math.min(subDt, rt.jumpThrustTimer);
            rt.playerVel.y += rt.jumpThrustAccel * activeSlice;
            rt.jumpThrustTimer = Math.max(0, rt.jumpThrustTimer - subDt);
          }
          rt.playerVel.y += phys.gravity * subDt;

          const prevFeet = rt.playerPos.y;
          const nextPos = _vec3.copy(rt.playerPos);
          nextPos.x += rt.playerVel.x * subDt;
          nextPos.z += rt.playerVel.z * subDt;
          nextPos.y += rt.playerVel.y * subDt;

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
          const allowStepUp = rt.grounded && rt.playerVel.y <= 0.1 && rt.jumpThrustTimer <= 0;
          let hadHorizPush = false;

          for (let pass = 0; pass < 2; pass++) {
            for (const col of cachedColliders) {
              const obj = col.obj;
              if (!obj.collidable || rt.collectedIds.has(obj.id)) continue;
              if (obj.type === 'trigger' || obj.type === 'collectible') continue;

              const canStepUpCollider =
                allowStepUp &&
                isWideLowStepCandidate(col, rt.playerPos, rt.playerYaw, scale, stepUpHeight);
              const pushed = resolveAvatarPartsHorizontalVsCollider(
                nextPos,
                scale,
                stepUpHeight,
                rt.playerYaw,
                col,
                canStepUpCollider,
                !hitCeilingThisSubstep,
                _pushBody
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

          if (mag <= 0.01 && hadHorizPush) {
            rt.playerVel.x = 0;
            rt.playerVel.z = 0;
          }

          // E) Exact vertical downward Raycast against rendered solid CSG meshes
          let stepGrounded = false;
          let stepGroundObj: SceneObject | null = null;
          if (
            solidRaycastTargets.length > 0 &&
            (rt.playerVel.y <= 0 || rt.grounded || stepIdx === subSteps - 1)
          ) {
            const rayStartY = Math.max(prevFeet, nextPos.y) + stepUpHeight + 0.2;
            const groundSupports: Array<{ y: number; obj: SceneObject }> = [];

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
                if (h.point.y <= rayStartY + 0.02) {
                  groundSupports.push({ y: h.point.y, obj: o });
                }
                break;
              }
            };

            castGroundAt(0, 0);
            const footCos = Math.cos(rt.playerYaw);
            const footSin = Math.sin(rt.playerYaw);
            const footOffX = 0.22 * scale;
            const footOffZ = 0.12 * scale;
            castGroundAt(footOffX * footCos, -footOffX * footSin);
            castGroundAt(-footOffX * footCos, footOffX * footSin);
            castGroundAt(footOffZ * footSin, footOffZ * footCos);
            castGroundAt(-footOffZ * footSin, -footOffZ * footCos);

            groundSupports.sort((a, b) => a.y - b.y);
            const support = groundSupports[Math.floor(groundSupports.length / 2)];
            const bestGroundY = support?.y ?? -999;
            const bestGroundObj = support?.obj ?? null;

            if (bestGroundY > -900) {
              shadowGroundY = bestGroundY;
              const landingTolerance = rt.grounded ? stepUpHeight + 0.14 : 0.18;
              if (
                rt.playerVel.y <= 0 &&
                nextPos.y <= bestGroundY + 0.05 &&
                prevFeet >= bestGroundY - landingTolerance
              ) {
                if (!rt.grounded && !wasGrounded && prevVy < -20 && onFallDamageRef.current) {
                  onFallDamageRef.current(Math.round((Math.abs(prevVy) - 18) * 3));
                }
                nextPos.y = bestGroundY;
                rt.playerVel.y = 0;
                stepGrounded = true;
                stepGroundObj = bestGroundObj;
              }
            }
          }

          rt.playerPos.copy(nextPos);
          rt.grounded = stepGrounded;
          if (stepGroundObj) {
            rt.groundObject = stepGroundObj;
            groundObj = stepGroundObj;
          }
          if (stepGrounded) isGrounded = true;
        }

        // Collectibles & Triggers using exact rotated shape + rectangular head box + CSG subtraction
        for (const col of cachedColliders) {
          const obj = col.obj;
          if (rt.collectedIds.has(obj.id)) continue;
          if (obj.type !== 'collectible' && obj.type !== 'trigger') continue;
          if (doesCapsuleOverlapCollider(rt.playerPos, halfR, playerH, col, rt.playerYaw)) {
            if (obj.type === 'collectible') {
              rt.collectedIds.add(obj.id);
              const meshGrp = objectMap.get(obj.id);
              if (meshGrp) meshGrp.visible = false;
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
        }

        // Surface-aware landing thud & stride-synced footsteps
        const stepSfxOn = aCfg?.enabled !== false && aCfg?.footstepsEnabled !== false;
        if (isGrounded && !wasGrounded && prevVy < -3.5 && stepSfxOn) {
          soundEngine.playLand(prevVy, resolveSurfaceSoundType(groundObj ?? rt.groundObject));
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

        if (shadowGroundY > -900) {
          avatarShadow.visible = true;
          avatarShadow.position.set(rt.playerPos.x, shadowGroundY + 0.03, rt.playerPos.z);
          const heightAbove = Math.max(0, rt.playerPos.y - shadowGroundY);
          const s = Math.max(0.4, (1 - heightAbove * 0.08) * scale);
          avatarShadow.scale.set(s, s, 1);
        } else {
          avatarShadow.visible = false;
        }
      }

      // Sync avatar transform, scale, and limb swing animation
      const avatarScale = camCfg?.avatarScale ?? 1;
      avatar.root.scale.setScalar(avatarScale);
      avatar.root.position.copy(rt.playerPos);
      avatar.root.rotation.y = rt.playerYaw;
      const horizSpeed = Math.hypot(rt.playerVel.x, rt.playerVel.z);
      const swing = rt.grounded && horizSpeed > 0.4 ? Math.sin(rt.walkPhase) * 0.65 : rt.grounded ? 0 : 0.45;
      avatar.leftLeg.rotation.x = swing;
      avatar.rightLeg.rotation.x = -swing;
      avatar.leftArm.rotation.x = -swing * 0.85;
      avatar.rightArm.rotation.x = swing * 0.85;

      // Roblox-style zoom (wheel / I & O keys / pinch / +/-) + dynamic First-Person + damped camera anchor (anti-jitter)
      if (rt.keys.has('KeyI')) adjustTargetZoom(-14 * dt);
      if (rt.keys.has('KeyO')) adjustTargetZoom(14 * dt);
      rt.cameraDist = THREE.MathUtils.damp(rt.cameraDist, rt.targetCameraDist, 28, dt);

      if (rt.camLookPos.distanceToSquared(rt.playerPos) > 6.25) {
        rt.camLookPos.copy(rt.playerPos);
      } else {
        rt.camLookPos.x = THREE.MathUtils.damp(rt.camLookPos.x, rt.playerPos.x, 40, dt);
        rt.camLookPos.y = THREE.MathUtils.damp(rt.camLookPos.y, rt.playerPos.y, 42, dt);
        rt.camLookPos.z = THREE.MathUtils.damp(rt.camLookPos.z, rt.playerPos.z, 40, dt);
      }

      const isFirstPerson =
        Boolean(camCfg?.firstPersonOnly) ||
        (camCfg?.allowFirstPersonZoom !== false && rt.cameraDist <= 0.85);

      if (isFirstPerson) {
        // Hide own character completely when zoomed all the way in & lock character facing to camera front immediately
        rt.playerYaw = rt.cameraYaw;
        avatar.root.rotation.y = rt.playerYaw;
        avatar.root.visible = false;
        avatarShadow.visible = false;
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

        camera.position.set(effectiveCamX, Math.max(0.35, effectiveCamY), effectiveCamZ);
        _vec3b.set(headX, headY - 0.15 * avatarScale, headZ);
        camera.lookAt(_vec3b);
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
      remoteGroup.visible = showOthersRef.current;
      const showPlates = camCfg?.showNameplates !== false;
      for (const remote of remotes.values()) {
        const prevX = remote.currentPos.x;
        const prevZ = remote.currentPos.z;
        remote.currentPos.x = THREE.MathUtils.damp(remote.currentPos.x, remote.targetPos.x, 12, dt);
        remote.currentPos.y = THREE.MathUtils.damp(remote.currentPos.y, remote.targetPos.y, 12, dt);
        remote.currentPos.z = THREE.MathUtils.damp(remote.currentPos.z, remote.targetPos.z, 12, dt);

        let yawDiff = remote.targetYaw - remote.currentYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        remote.currentYaw += yawDiff * Math.min(1, dt * 12);

        remote.rig.root.position.copy(remote.currentPos);
        remote.rig.root.rotation.y = remote.currentYaw;

        const moveDist = Math.hypot(remote.currentPos.x - prevX, remote.currentPos.z - prevZ);
        const rSwing = moveDist > 0.008 ? Math.sin(remote.targetWalkPhase) * 0.65 : 0;
        remote.rig.leftLeg.rotation.x = rSwing;
        remote.rig.rightLeg.rotation.x = -rSwing;
        remote.rig.leftArm.rotation.x = -rSwing * 0.85;
        remote.rig.rightArm.rotation.x = rSwing * 0.85;

        if (remote.bubble) {
          _vec3.set(remote.currentPos.x, remote.currentPos.y + 3.05, remote.currentPos.z);
          const alive = updateBubbleBillboardLOD(remote.bubble, camera.position, _vec3, nowMs, maxBubbleDist);
          if (!alive) {
            disposeBubbleBillboard(remote.bubble);
            remote.bubble = null;
          }
        }

        const nameDist = camera.position.distanceTo(remote.currentPos);
        remote.nameplate.sprite.visible = showPlates && nameDist < 42 && !remote.bubble?.group.visible;
      }
    };

    const tickPlay = () => {
      if (disposed || !isPlayingRef.current) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTickTime) / 1000));
      lastTickTime = now;
      fpsAccum += dt * 1000;
      fpsFrames += 1;

      stepPlay(dt, now / 1000);
      skyDome.mesh.position.copy(camera.position);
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

      if (isPlayingRef.current) {
        orbit.enabled = false;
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
        rt.cameraYaw = 0;
        rt.cameraPitch = 0.34;
        const initDist = cameraCfgRef.current?.defaultDist ?? 11;
        const initScale = cameraCfgRef.current?.avatarScale ?? 1;
        rt.cameraDist = initDist;
        rt.targetCameraDist = initDist;
        rt.camCollisionDist = initDist;
        avatar.root.visible = !cameraCfgRef.current?.firstPersonOnly;
        camera.position.set(
          sp.x + Math.sin(rt.cameraYaw) * Math.cos(rt.cameraPitch) * initDist,
          Math.max(0.35, sp.y + 2.15 * initScale + Math.sin(rt.cameraPitch) * initDist),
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
        rebuildScene();

        lastTickTime = performance.now();
        fpsAccum = 0;
        fpsFrames = 0;
        if (isSoftwareGl) afterDraw(tickPlay);
        else frameId = window.requestAnimationFrame(tickPlay);
      } else {
        soundEngine.stopAllCustomAudio();
        avatar.root.visible = false;
        avatarShadow.visible = false;
        orbit.enabled = true;
        tcHelper.visible = true;
        gridHelper.visible = true;
        runtimeStateRef.current.collectedIds.clear();
        runtimeStateRef.current.dynamicBodies.clear();
        runtimeStateRef.current.jumpThrustTimer = 0;
        runtimeStateRef.current.jumpThrustAccel = 0;
        rebuildScene();
        requestRender();
      }
    };
    syncModeRef.current = syncMode;

    // Bind mobile Studio camera movement helper (moves both camera and orbit target along ground plane + Y)
    runtimeStateRef.current.moveStudioCamera = (x: number, z: number, y: number, dt: number) => {
      if (isPlayingRef.current) return;
      const speed = 18;
      const forward = new THREE.Vector3();
      camera.getWorldDirection(forward);
      forward.y = 0;
      if (forward.lengthSq() < 0.0001) forward.set(0, 0, -1);
      else forward.normalize();
      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
      const delta = new THREE.Vector3()
        .addScaledVector(right, x * speed * dt)
        .addScaledVector(forward, -z * speed * dt);
      delta.y += y * speed * 0.75 * dt;
      camera.position.add(delta);
      orbit.target.add(delta);
      orbit.update();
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
      clearAllRemotes();
      clearWorld();
      skyDome.dispose();
      Object.values(sharedGeos).forEach((g) => g.dispose());
      studTexture.dispose();
      shadowTex.dispose();
      envTarget.dispose();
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
    syncEnvironmentRef.current();
    rebuildSceneRef.current();
  }, [lighting, graphicsLevel]);

  useEffect(() => {
    syncModeRef.current();
  }, [isPlaying]);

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
    <div className="relative w-full h-full overflow-hidden bg-[#111317] touch-none">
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

    </div>
  );
});
