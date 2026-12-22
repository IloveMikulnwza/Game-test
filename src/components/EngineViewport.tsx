import { ChevronDown, ChevronUp, Gamepad2, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import * as THREE from 'three';
import { VirtualThumbstick } from './VirtualThumbstick.tsx';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getCuttersForTarget } from '../engine/csgUtils.ts';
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
  createBakedLightTexture,
  createBaseplateStudTexture,
  createContactShadowTexture,
  createPlayerAvatar,
  createWedgeGeometry,
  disposeObjectGroup,
  type AvatarRig,
} from '../engine/proceduralAssets.ts';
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
  isPlaying: boolean;
  gizmoMode: GizmoMode;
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
  onCommitTransform: (id: string, position: Vec3, rotation: Vec3, scale: Vec3) => void;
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
    isPlaying,
    gizmoMode,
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
    onCommitTransform,
    onTriggerTouch,
    onCollectItem,
    onStatsUpdate,
  },
  ref
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || window.innerWidth < 768;
  });
  const [showStudioJoystick, setShowStudioJoystick] = useState<boolean>(true);
  const studioMoveInputRef = useRef<{ x: number; z: number; y: number }>({ x: 0, z: 0, y: 0 });
  const studioMoveRafRef = useRef<number | null>(null);
  const studioMoveLastRef = useRef<number>(0);

  // Refs for latest props inside stable Three.js lifecycle
  const objectsRef = useRef(objects);
  const animationsRef = useRef(animations);
  const selectedIdRef = useRef(selectedId);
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
  const onCommitRef = useRef(onCommitTransform);
  const onTriggerRef = useRef(onTriggerTouch);
  const onCollectRef = useRef(onCollectItem);
  const onStatsRef = useRef(onStatsUpdate);

  objectsRef.current = objects;
  animationsRef.current = animations;
  selectedIdRef.current = selectedId;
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
  onCommitRef.current = onCommitTransform;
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
    walkPhase: number;
    lastStepIndex: number;
    groundObject: SceneObject | null;
    collectedIds: Set<string>;
    triggerCooldown: Map<string, number>;
    keys: Set<string>;
    touchMove: { x: number; z: number; jump: boolean };
    cameraYaw: number;
    cameraPitch: number;
    cameraDist: number;
    targetCameraDist: number;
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
    walkPhase: 0,
    lastStepIndex: 0,
    groundObject: null,
    collectedIds: new Set(),
    triggerCooldown: new Map(),
    keys: new Set(),
    touchMove: { x: 0, z: 0, jump: false },
    cameraYaw: 0,
    cameraPitch: 0.34,
    cameraDist: 10.5,
    targetCameraDist: 10.5,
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
      rt.grounded = false;
      rt.coyoteTimer = 0;
    },
    respawnPlayer: () => {
      const rt = runtimeStateRef.current;
      const sp = getSpawnPoint(objectsRef.current);
      rt.playerPos.copy(sp);
      rt.playerVel.set(0, 0, 0);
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

    // Selection outline box helper
    const selectionHelper = new THREE.BoxHelper(new THREE.Mesh(), 0x3b82f6);
    selectionHelper.visible = false;
    scene.add(selectionHelper);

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
      clearWorld();
      const list = objectsRef.current;
      const selId = isPlayingRef.current ? null : selectedIdRef.current;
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
          obj.id !== selId &&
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

      runBakeStaticLights();
      syncSelection();
      requestRender();
    };
    rebuildSceneRef.current = rebuildScene;

    const syncSelection = () => {
      if (isPlayingRef.current) {
        transformControls.detach();
        selectionHelper.visible = false;
        return;
      }
      const selId = selectedIdRef.current;
      const objDef = selId ? objectsRef.current.find((o) => o.id === selId) : null;
      const group = selId ? objectMap.get(selId) : undefined;
      if (group && objDef && objDef.visible && !objDef.locked) {
        transformControls.attach(group);
        const box = new THREE.Box3().setFromObject(group);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const modelRadius = Math.max(0.8, size.length() * 0.55);
        const camDist = Math.max(2, camera.position.distanceTo(center));
        const desiredSize = Math.max(1.35, Math.min(3.4, (modelRadius * 1.4) / (camDist * 0.14)));
        transformControls.setSize(desiredSize);
        selectionHelper.setFromObject(group);
        selectionHelper.visible = true;
      } else if (group && objDef && objDef.visible) {
        transformControls.detach();
        selectionHelper.setFromObject(group);
        selectionHelper.visible = true;
      } else {
        transformControls.detach();
        selectionHelper.visible = false;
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

    // TransformControls event wiring
    transformControls.addEventListener('dragging-changed', (ev) => {
      orbit.enabled = !ev.value;
      if (!ev.value && transformControls.object) {
        const g = transformControls.object;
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
    });

    transformControls.addEventListener('objectChange', () => {
      if (selectionHelper.visible) selectionHelper.update();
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
      if (hits.length > 0) {
        const hit = hits[0];
        if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
          const key = hit.object.userData.instancedKey as string;
          const info = instancedInfoMap.get(key);
          const id = info?.instanceIds[hit.instanceId] ?? null;
          onSelectRef.current(id);
        } else {
          const id = (hit.object.userData.objectId as string) || null;
          onSelectRef.current(id);
        }
      } else {
        onSelectRef.current(null);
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
          snap: boolean;
          snapStep?: number;
          rotateSnapDeg?: number;
        }>
      ).detail;
      if (!detail) return;
      const tStep = Math.max(0.01, detail.snapStep ?? 0.5);
      const rRad = ((detail.rotateSnapDeg ?? 15) * Math.PI) / 180;
      transformControls.setMode(detail.mode);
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

    // Keyboard input for Play Mode movement
    const onKeyDown = (ev: KeyboardEvent) => {
      soundEngine.unlock();
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      runtimeStateRef.current.keys.add(ev.code);
      if (isPlayingRef.current && ev.code === 'Space') {
        ev.preventDefault();
      }
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      runtimeStateRef.current.keys.delete(ev.code);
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
          const alpha = evaluateAnimationEasing(rawAlpha, next.easing || prev.easing || 'linear');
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
        if (mag > 0.01) {
          moveX /= Math.max(1, mag);
          moveZ /= Math.max(1, mag);
          const sinY = Math.sin(rt.cameraYaw);
          const cosY = Math.cos(rt.cameraYaw);
          const worldDx = moveX * cosY + moveZ * sinY;
          const worldDz = -moveX * sinY + moveZ * cosY;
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
          rt.playerVel.x = THREE.MathUtils.damp(rt.playerVel.x, 0, 14, dt);
          rt.playerVel.z = THREE.MathUtils.damp(rt.playerVel.z, 0, 14, dt);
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
        if (wantJump) {
          const canFirstJump = rt.coyoteTimer > 0;
          const canDouble = phys.allowDoubleJump && rt.jumpsUsed === 1 && !rt.grounded;
          if (canFirstJump) {
            rt.playerVel.y = phys.jumpForce;
            rt.grounded = false;
            rt.coyoteTimer = 0;
            rt.jumpsUsed = 1;
            rt.keys.delete('Space');
            rt.touchMove.jump = false;
            if (jumpSfxOn) soundEngine.playJump(false, aCfg?.customJumpAudioId);
          } else if (canDouble) {
            rt.playerVel.y = phys.jumpForce * 0.92;
            rt.jumpsUsed = 2;
            rt.keys.delete('Space');
            rt.touchMove.jump = false;
            if (jumpSfxOn) soundEngine.playJump(true, aCfg?.customJumpAudioId);
          }
        }

        const prevVy = rt.playerVel.y;
        const wasGrounded = rt.grounded;
        rt.playerVel.y += phys.gravity * dt;

        const scale = camCfg?.avatarScale ?? 1;
        const halfR = 0.52 * scale;
        const playerH = 2.6 * scale;
        const nextPos = _vec3.copy(rt.playerPos);
        nextPos.x += rt.playerVel.x * dt;
        nextPos.z += rt.playerVel.z * dt;
        nextPos.y += rt.playerVel.y * dt;

        let isGrounded = false;
        let groundObj: SceneObject | null = null;
        let shadowGroundY = -999;

        for (const obj of list) {
          if (!obj.visible || obj.negate || obj.type === 'light' || rt.collectedIds.has(obj.id)) continue;

          const hx = obj.type === 'prop_tree' ? obj.scale[0] * 0.7 : obj.scale[0] * 0.5;
          const hz = obj.type === 'prop_tree' ? obj.scale[2] * 0.7 : obj.scale[2] * 0.5;
          const minY = obj.type === 'prop_tree' || obj.type === 'spawn' ? obj.position[1] : obj.position[1] - obj.scale[1] * 0.5;
          const maxY =
            obj.type === 'prop_tree'
              ? obj.position[1] + obj.scale[1] * 5.2
              : obj.type === 'spawn'
              ? obj.position[1] + obj.scale[1] * 0.85
              : obj.position[1] + obj.scale[1] * 0.5;

          const minX = obj.position[0] - hx;
          const maxX = obj.position[0] + hx;
          const minZ = obj.position[2] - hz;
          const maxZ = obj.position[2] + hz;

          const overlapXZ =
            nextPos.x + halfR > minX &&
            nextPos.x - halfR < maxX &&
            nextPos.z + halfR > minZ &&
            nextPos.z - halfR < maxZ;

          if (overlapXZ && maxY <= nextPos.y + 0.3 && maxY > shadowGroundY) {
            shadowGroundY = maxY;
          }

          const overlapY = nextPos.y + playerH > minY && nextPos.y < maxY;

          if (overlapXZ && overlapY) {
            if (obj.type === 'collectible') {
              rt.collectedIds.add(obj.id);
              const meshGrp = objectMap.get(obj.id);
              if (meshGrp) meshGrp.visible = false;
              onCollectRef.current(obj);
              if (obj.triggerTag) {
                onTriggerRef.current(obj.triggerTag, obj.id);
              }
              continue;
            }
            if (obj.type === 'trigger' && obj.triggerTag) {
              const lastHit = rt.triggerCooldown.get(obj.id) ?? 0;
              if (elapsedSec - lastHit > 0.65) {
                rt.triggerCooldown.set(obj.id, elapsedSec);
                onTriggerRef.current(obj.triggerTag, obj.id);
              }
            }
          }

          if (!obj.collidable) continue;

          if (overlapXZ && overlapY) {
            const prevFeet = rt.playerPos.y;
            if (rt.playerVel.y <= 0 && prevFeet >= maxY - 0.55) {
              if (!rt.grounded && prevVy < -20 && onFallDamageRef.current) {
                onFallDamageRef.current(Math.round((Math.abs(prevVy) - 18) * 3));
              }
              nextPos.y = maxY;
              rt.playerVel.y = 0;
              isGrounded = true;
              groundObj = obj;
            } else if (rt.playerVel.y > 0 && rt.playerPos.y + playerH <= minY + 0.45) {
              nextPos.y = minY - playerH;
              rt.playerVel.y = 0;
            } else {
              const pushLeft = nextPos.x + halfR - minX;
              const pushRight = maxX - (nextPos.x - halfR);
              const pushFront = nextPos.z + halfR - minZ;
              const pushBack = maxZ - (nextPos.z - halfR);
              const minPush = Math.min(pushLeft, pushRight, pushFront, pushBack);
              if (minPush === pushLeft) nextPos.x = minX - halfR;
              else if (minPush === pushRight) nextPos.x = maxX + halfR;
              else if (minPush === pushFront) nextPos.z = minZ - halfR;
              else nextPos.z = maxZ + halfR;
            }
          }
        }

        if (nextPos.y < phys.respawnY) {
          const sp = getSpawnPoint(list);
          nextPos.copy(sp);
          rt.playerVel.set(0, 0, 0);
          isGrounded = false;
          groundObj = null;
        }

        rt.playerPos.copy(nextPos);
        rt.grounded = isGrounded;
        if (groundObj) {
          rt.groundObject = groundObj;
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

      // Roblox-style zoom (wheel / I & O keys / pinch / +/-) + dynamic First-Person + zero-delay follow
      if (rt.keys.has('KeyI')) adjustTargetZoom(-14 * dt);
      if (rt.keys.has('KeyO')) adjustTargetZoom(14 * dt);
      rt.cameraDist = THREE.MathUtils.damp(rt.cameraDist, rt.targetCameraDist, 28, dt);

      const isFirstPerson =
        Boolean(camCfg?.firstPersonOnly) ||
        (camCfg?.allowFirstPersonZoom !== false && rt.cameraDist <= 0.85);

      if (isFirstPerson) {
        // Hide own character completely when zoomed all the way in & lock character facing to camera front immediately
        rt.playerYaw = rt.cameraYaw;
        avatar.root.rotation.y = rt.playerYaw;
        avatar.root.visible = false;
        avatarShadow.visible = false;
        camera.position.set(rt.playerPos.x, rt.playerPos.y + 2.35 * avatarScale, rt.playerPos.z);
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
        const headX = rt.playerPos.x;
        const headY = rt.playerPos.y + 2.15 * avatarScale;
        const headZ = rt.playerPos.z;
        const offsetX = Math.sin(rt.cameraYaw) * Math.cos(rt.cameraPitch) * rt.cameraDist;
        const offsetY = Math.sin(rt.cameraPitch) * rt.cameraDist;
        const offsetZ = Math.cos(rt.cameraYaw) * Math.cos(rt.cameraPitch) * rt.cameraDist;

        let effectiveCamX = headX + offsetX;
        let effectiveCamY = headY + offsetY;
        let effectiveCamZ = headZ + offsetZ;

        if (camCfg?.cameraCollision !== false) {
          _vec3.set(headX, headY, headZ);
          _vec3b.set(offsetX, offsetY, offsetZ);
          const desiredDist = _vec3b.length();
          if (desiredDist > 0.5) {
            _vec3b.normalize();
            camCollisionRaycaster.set(_vec3, _vec3b);
            camCollisionRaycaster.near = 0.25;
            camCollisionRaycaster.far = desiredDist;
            const hits = camCollisionRaycaster.intersectObjects(
              [...worldGroup.children, ...instancedGroup.children],
              true
            );
            if (hits.length > 0 && hits[0].distance < desiredDist) {
              const clampedDist = Math.max(0.45, hits[0].distance - 0.35);
              effectiveCamX = headX + _vec3b.x * clampedDist;
              effectiveCamY = headY + _vec3b.y * clampedDist;
              effectiveCamZ = headZ + _vec3b.z * clampedDist;
            }
          }
        }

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
        rt.keys.clear();
        const sp = getSpawnPoint(objectsRef.current);
        rt.playerPos.copy(sp);
        rt.playerVel.set(0, 0, 0);
        rt.playerYaw = 0;
        rt.grounded = false;
        rt.jumpsUsed = 0;
        rt.cameraYaw = 0;
        rt.cameraPitch = 0.34;
        const initDist = cameraCfgRef.current?.defaultDist ?? 11;
        const initScale = cameraCfgRef.current?.avatarScale ?? 1;
        rt.cameraDist = initDist;
        rt.targetCameraDist = initDist;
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
  }, [selectedId, isPlaying]);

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

  // Apply gizmo mode & fine snap
  useEffect(() => {
    const evt = new CustomEvent('korabox:gizmo', {
      detail: { mode: gizmoMode, snap: snapEnabled, snapStep, rotateSnapDeg },
    });
    window.dispatchEvent(evt);
  }, [gizmoMode, snapEnabled, snapStep, rotateSnapDeg]);

  useEffect(() => {
    const updateTouch = () => {
      setIsTouchDevice(
        window.matchMedia('(pointer: coarse)').matches ||
          navigator.maxTouchPoints > 0 ||
          window.innerWidth < 768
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

  const setTouchDir = (x: number, z: number) => {
    runtimeStateRef.current.touchMove.x = x;
    runtimeStateRef.current.touchMove.z = z;
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#111317] touch-none">
      {/* Isolated WebGL canvas mount container */}
      <div ref={mountRef} className="w-full h-full" />

      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#111317]/95 text-center p-6">
          <div className="max-w-sm space-y-2">
            <div className="text-sm font-semibold text-amber-300">การแสดงผล 3 มิติหยุดชั่วคราว</div>
            <p className="text-xs text-slate-400">
              บริบท WebGL ถูกตัดการเชื่อมต่อ ระบบกำลังพยายามกู้คืนอัตโนมัติ
            </p>
          </div>
        </div>
      )}

      {/* Play Mode: Roblox-style quick zoom buttons (works great on both touch & trackpad) */}
      {isPlaying && (
        <div className="absolute right-3 top-14 z-10 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => {
              const camCfg = cameraCfgRef.current;
              const minZ = camCfg?.allowFirstPersonZoom !== false ? Math.min(0.5, camCfg?.minZoom ?? 0.5) : Math.max(1.2, camCfg?.minZoom ?? 2);
              runtimeStateRef.current.targetCameraDist = Math.max(minZ, runtimeStateRef.current.targetCameraDist - 2.4);
            }}
            className="w-9 h-9 rounded-md bg-[#181b22]/80 hover:bg-[#222733] border border-[#2c3342] text-slate-200 flex items-center justify-center cursor-pointer shadow"
            title="ซูมเข้า (กด I หรือหมุนเมาส์)"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const maxZ = cameraCfgRef.current?.maxZoom ?? 32;
              runtimeStateRef.current.targetCameraDist = Math.min(maxZ, runtimeStateRef.current.targetCameraDist + 2.4);
            }}
            className="w-9 h-9 rounded-md bg-[#181b22]/80 hover:bg-[#222733] border border-[#2c3342] text-slate-200 flex items-center justify-center cursor-pointer shadow"
            title="ซูมออก (กด O หรือหมุนเมาส์)"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Play Mode: Roblox-style analog drag thumbstick + circular Jump button */}
      {isPlaying && isTouchDevice && (
        <div className="absolute inset-x-5 bottom-8 z-10 flex items-end justify-between pointer-events-none">
          <VirtualThumbstick size={116} onChange={setTouchDir} />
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
            className="pointer-events-auto touch-none select-none w-16 h-16 rounded-full bg-[#181b22]/60 active:bg-blue-600/80 border border-white/35 text-white text-xs font-semibold shadow-lg active:scale-95 transition-transform"
          >
            กระโดด
          </button>
        </div>
      )}

      {/* Studio Editor Mode (Mobile / Touch): Analog drag thumbstick + Elevation controls */}
      {!isPlaying && isTouchDevice && (
        <>
          <button
            type="button"
            onClick={() => setShowStudioJoystick((p) => !p)}
            className={`absolute top-3 right-3 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold shadow-lg cursor-pointer ${
              showStudioJoystick
                ? 'bg-blue-600/35 border-blue-400/60 text-blue-100 shadow-blue-500/20'
                : 'bg-[#181b22]/95 border-[#282e3a] text-slate-300'
            }`}
            title="แสดง/ซ่อนปุ่มเดินใน Studio"
          >
            <Gamepad2 className="w-4 h-4 text-sky-400" />
            <span>จอยเดิน & ลอย</span>
          </button>

          {showStudioJoystick && (
            <div className="absolute inset-x-4 bottom-20 sm:bottom-12 z-30 flex items-end justify-between pointer-events-none pb-[env(safe-area-inset-bottom,20px)]">
              <div className="flex flex-col items-center gap-1.5 pointer-events-auto">
                <VirtualThumbstick size={112} label="เดินกล้อง" onChange={setStudioMoveDir} />
                <span className="text-[10px] font-bold bg-[#14171d]/95 text-sky-200 px-2.5 py-0.5 rounded-full border border-sky-500/50 shadow-xl backdrop-blur-md">
                  จอยเดิน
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
                    aria-label="ลอยขึ้น"
                    title="ลอยขึ้น"
                  >
                    <ChevronUp className="w-5 h-5 text-sky-200" />
                    <span className="text-[9px] font-bold text-sky-100 leading-none">ลอยขึ้น</span>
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
                    aria-label="ลงต่ำ"
                    title="ลงต่ำ"
                  >
                    <ChevronDown className="w-5 h-5 text-sky-200" />
                    <span className="text-[9px] font-bold text-sky-100 leading-none">ลงต่ำ</span>
                  </button>
                </div>
                <span className="text-[10px] font-bold bg-[#14171d]/95 text-sky-200 px-2.5 py-0.5 rounded-full border border-sky-500/50 shadow-xl backdrop-blur-md">
                  ปุ่มลอยตัว
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
});
