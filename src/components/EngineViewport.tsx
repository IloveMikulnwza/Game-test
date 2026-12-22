import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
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
  lighting: LightingSettings;
  graphicsLevel: number;
  cameraSensitivity?: number;
  physicsConfig: PhysicsSystemConfig;
  cameraConfig?: CameraPlayerSystemConfig;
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

function getLightingPalette(preset: LightingSettings['preset']) {
  if (preset === 'golden') {
    return {
      bg: '#2c2231',
      fog: '#49333d',
      hemiSky: '#fde68a',
      hemiGround: '#3f2e3e',
      hemiIntensity: 0.72,
      keyColor: '#ffb76b',
      keyIntensity: 2.1,
      rimColor: '#93c5fd',
      rimIntensity: 0.65,
    };
  }
  if (preset === 'studio_night') {
    return {
      bg: '#0d111a',
      fog: '#111827',
      hemiSky: '#60a5fa',
      hemiGround: '#0f172a',
      hemiIntensity: 0.55,
      keyColor: '#cbd5e1',
      keyIntensity: 1.5,
      rimColor: '#38bdf8',
      rimIntensity: 0.9,
    };
  }
  return {
    bg: '#1c2430',
    fog: '#232e3d',
    hemiSky: '#bfdbfe',
    hemiGround: '#334155',
    hemiIntensity: 0.85,
    keyColor: '#fff7ed',
    keyIntensity: 2.0,
    rimColor: '#93c5fd',
    rimIntensity: 0.65,
  };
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
    lighting,
    graphicsLevel,
    cameraSensitivity = 1.0,
    physicsConfig,
    cameraConfig,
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
    collectedIds: Set<string>;
    triggerCooldown: Map<string, number>;
    keys: Set<string>;
    touchMove: { x: number; z: number; jump: boolean };
    cameraYaw: number;
    cameraPitch: number;
    cameraDist: number;
    requestRender: () => void;
    focusObject: (id: string) => void;
    applyRuntimeColor: (idOrName: string, hex: string) => void;
  }>({
    playerPos: new THREE.Vector3(0, 2, 8),
    playerVel: new THREE.Vector3(),
    playerYaw: 0,
    grounded: false,
    jumpsUsed: 0,
    coyoteTimer: 0,
    walkPhase: 0,
    collectedIds: new Set(),
    triggerCooldown: new Map(),
    keys: new Set(),
    touchMove: { x: 0, z: 0, jump: false },
    cameraYaw: 0,
    cameraPitch: 0.34,
    cameraDist: 10.5,
    requestRender: () => {},
    focusObject: () => {},
    applyRuntimeColor: () => {},
  });

  // Scene rebuild trigger ref
  const rebuildSceneRef = useRef<() => void>(() => {});
  const syncSelectionRef = useRef<() => void>(() => {});
  const syncEnvironmentRef = useRef<() => void>(() => {});
  const syncModeRef = useRef<() => void>(() => {});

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
    const avatar: AvatarRig = createPlayerAvatar(cameraCfgRef.current?.defaultShirtColor || '#2563eb');
    avatar.root.visible = false;
    scene.add(avatar.root);

    let localBubble: BubbleSpriteBundle | null = null;

    // Remote multiplayer players container
    interface RemoteEntry {
      id: string;
      name: string;
      platform: 'pc' | 'mobile';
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
      const existing = remotes.get(p.id);
      if (existing) {
        existing.targetPos.set(p.x, p.y, p.z);
        existing.targetYaw = p.yaw;
        existing.targetWalkPhase = p.walkPhase;
        existing.lastMoveAt = performance.now();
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
      const rig = createPlayerAvatar(p.shirtColor || '#0ea5e9');
      const nameplate = createNameplateSprite(p.name || 'Player', plat);
      rig.root.add(nameplate.sprite);
      rig.root.position.set(p.x, p.y, p.z);
      rig.root.rotation.y = p.yaw;
      remoteGroup.add(rig.root);

      remotes.set(p.id, {
        id: p.id,
        name: p.name || 'Player',
        platform: plat,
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
    transformControls.setSize(0.85);
    const tcHelper = transformControls.getHelper();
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
      const palette = getLightingPalette(l.preset);
      const profile = getEffectiveProfile();

      camera.far = profile.viewDistance;
      camera.updateProjectionMatrix();

      scene.background = new THREE.Color(palette.bg);
      const effectiveFog = l.fogDensity > 0 ? l.fogDensity * profile.fogMultiplier : 0;
      scene.fog = effectiveFog > 0 ? new THREE.FogExp2(palette.fog, effectiveFog) : null;
      hemiLight.color.set(palette.hemiSky);
      hemiLight.groundColor.set(palette.hemiGround);
      hemiLight.intensity = palette.hemiIntensity;
      keyLight.color.set(palette.keyColor);
      keyLight.intensity = palette.keyIntensity;
      rimLight.color.set(palette.rimColor);
      rimLight.intensity = palette.rimIntensity * profile.rimMultiplier;
      renderer.toneMappingExposure = l.exposure * profile.exposureBoost;

      const shadowOn = !isSoftwareGl && l.shadowEnabled && profile.shadowsEnabled;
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
      if (lightingRef.current.bakeStaticLights === false) return 0;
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

      for (const obj of list) {
        if (rt.collectedIds.has(obj.id) && isPlayingRef.current) continue;
        const eligibleForInstancing =
          obj.visible &&
          obj.anchored &&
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

      const bakeEnabled = lightingRef.current.bakeStaticLights !== false;
      for (const obj of individual) {
        const group = buildSceneObjectGroup(obj, sharedGeos, studTexture, { bakeStaticLights: bakeEnabled });
        worldGroup.add(group);
        objectMap.set(obj.id, group);
        if (obj.humanoid?.enabled && obj.humanoid.autoIdleAnim && !activeHumanoidAnims.has(obj.id)) {
          activeHumanoidAnims.set(obj.id, { clipName: obj.humanoid.autoIdleAnim, elapsed: 0 });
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

    // Raycasting for object click picking (Build Mode) & right-drag camera look (Play Mode)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    let pointerDownPos = { x: 0, y: 0 };
    let isLookingPlayCam = false;
    let lastLookPos = { x: 0, y: 0 };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
      if (isPlayingRef.current) {
        isLookingPlayCam = true;
        lastLookPos = { x: ev.clientX, y: ev.clientY };
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (isPlayingRef.current && isLookingPlayCam) {
        const dx = ev.clientX - lastLookPos.x;
        const dy = ev.clientY - lastLookPos.y;
        lastLookPos = { x: ev.clientX, y: ev.clientY };
        const sens = Math.max(0.2, Math.min(2.5, cameraSensRef.current));
        runtimeStateRef.current.cameraYaw -= dx * 0.007 * sens;
        runtimeStateRef.current.cameraPitch = Math.max(
          0.08,
          Math.min(1.15, runtimeStateRef.current.cameraPitch + dy * 0.006 * sens)
        );
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      isLookingPlayCam = false;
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
        const camCfg = cameraCfgRef.current;
        const minZ = camCfg?.minZoom ?? 4;
        const maxZ = camCfg?.maxZoom ?? 24;
        runtimeStateRef.current.cameraDist = Math.max(
          minZ,
          Math.min(maxZ, runtimeStateRef.current.cameraDist + ev.deltaY * 0.01)
        );
      }
    };

    const onGizmoEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode: GizmoMode; snap: boolean }>).detail;
      if (!detail) return;
      transformControls.setMode(detail.mode);
      transformControls.setTranslationSnap(detail.snap ? 0.5 : null);
      transformControls.setRotationSnap(detail.snap ? Math.PI / 12 : null);
      transformControls.setScaleSnap(detail.snap ? 0.25 : null);
      requestRender();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('korabox:gizmo', onGizmoEvent);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

    // Keyboard input for Play Mode movement
    const onKeyDown = (ev: KeyboardEvent) => {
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
          const alpha = span > 0.0001 ? Math.max(0, Math.min(1, (t - prev.time) / span)) : 0;
          boneObj.rotation.set(
            THREE.MathUtils.lerp(prev.rotation[0], next.rotation[0], alpha),
            THREE.MathUtils.lerp(prev.rotation[1], next.rotation[1], alpha),
            THREE.MathUtils.lerp(prev.rotation[2], next.rotation[2], alpha)
          );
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
          const targetYaw = Math.atan2(-worldDx, -worldDz);
          let diff = targetYaw - rt.playerYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          rt.playerYaw += diff * Math.min(1, dt * 12);
          rt.walkPhase += dt * (isSprinting ? 14 : 10) * Math.min(1.2, mag);
        } else {
          rt.playerVel.x = THREE.MathUtils.damp(rt.playerVel.x, 0, 14, dt);
          rt.playerVel.z = THREE.MathUtils.damp(rt.playerVel.z, 0, 14, dt);
        }

        if (rt.grounded) {
          rt.coyoteTimer = phys.coyoteTime ?? 0.12;
          rt.jumpsUsed = 0;
        } else {
          rt.coyoteTimer = Math.max(0, rt.coyoteTimer - dt);
        }

        const wantJump = rt.keys.has('Space') || rt.touchMove.jump;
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
          } else if (canDouble) {
            rt.playerVel.y = phys.jumpForce * 0.92;
            rt.jumpsUsed = 2;
            rt.keys.delete('Space');
            rt.touchMove.jump = false;
          }
        }

        const prevVy = rt.playerVel.y;
        rt.playerVel.y += phys.gravity * dt;

        const scale = camCfg?.avatarScale ?? 1;
        const halfR = 0.52 * scale;
        const playerH = 2.6 * scale;
        const nextPos = _vec3.copy(rt.playerPos);
        nextPos.x += rt.playerVel.x * dt;
        nextPos.z += rt.playerVel.z * dt;
        nextPos.y += rt.playerVel.y * dt;

        let isGrounded = false;
        let shadowGroundY = -999;

        for (const obj of list) {
          if (!obj.visible || rt.collectedIds.has(obj.id)) continue;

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
        }

        rt.playerPos.copy(nextPos);
        rt.grounded = isGrounded;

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

      // First-person or smooth damped third-person camera tracking
      if (camCfg?.firstPersonOnly) {
        avatar.root.visible = false;
        camera.position.set(rt.playerPos.x, rt.playerPos.y + 2.35 * avatarScale, rt.playerPos.z);
        _vec3b.set(
          camera.position.x - Math.sin(rt.cameraYaw) * 8,
          camera.position.y - Math.sin(rt.cameraPitch - 0.34) * 5,
          camera.position.z - Math.cos(rt.cameraYaw) * 8
        );
        camera.lookAt(_vec3b);
      } else {
        avatar.root.visible = true;
        const targetCamX = rt.playerPos.x + Math.sin(rt.cameraYaw) * Math.cos(rt.cameraPitch) * rt.cameraDist;
        const targetCamY = rt.playerPos.y + 2.3 * avatarScale + Math.sin(rt.cameraPitch) * rt.cameraDist;
        const targetCamZ = rt.playerPos.z + Math.cos(rt.cameraYaw) * Math.cos(rt.cameraPitch) * rt.cameraDist;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 10, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 10, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 10, dt);
        _vec3b.set(rt.playerPos.x, rt.playerPos.y + 2.0 * avatarScale, rt.playerPos.z);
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
        rt.cameraDist = cameraCfgRef.current?.defaultDist ?? 11;
        avatar.root.visible = !cameraCfgRef.current?.firstPersonOnly;
        rebuildScene();

        lastTickTime = performance.now();
        fpsAccum = 0;
        fpsFrames = 0;
        if (isSoftwareGl) afterDraw(tickPlay);
        else frameId = window.requestAnimationFrame(tickPlay);
      } else {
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
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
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

  // Apply gizmo mode & snap
  useEffect(() => {
    // TransformControls is bound inside effect scope; trigger via keyboard-free rebuild or window ref
    const evt = new CustomEvent('korabox:gizmo', { detail: { mode: gizmoMode, snap: snapEnabled } });
    window.dispatchEvent(evt);
  }, [gizmoMode, snapEnabled]);

  const setTouchDir = (x: number, z: number) => {
    runtimeStateRef.current.touchMove.x = x;
    runtimeStateRef.current.touchMove.z = z;
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#111317]">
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

      {/* Touch Controls (shown in Play Mode on compact/touch screens) */}
      {isPlaying && (
        <div className="md:hidden absolute inset-x-4 bottom-24 z-10 flex items-end justify-between pointer-events-none">
          <div className="grid grid-cols-3 gap-1 pointer-events-auto">
            <div />
            <button
              type="button"
              onPointerDown={() => setTouchDir(0, -1)}
              onPointerUp={() => setTouchDir(0, 0)}
              onPointerLeave={() => setTouchDir(0, 0)}
              className="w-11 h-11 rounded-md bg-[#181b22]/90 border border-[#282e3a] text-slate-200 text-sm"
            >
              ↑
            </button>
            <div />
            <button
              type="button"
              onPointerDown={() => setTouchDir(-1, 0)}
              onPointerUp={() => setTouchDir(0, 0)}
              onPointerLeave={() => setTouchDir(0, 0)}
              className="w-11 h-11 rounded-md bg-[#181b22]/90 border border-[#282e3a] text-slate-200 text-sm"
            >
              ←
            </button>
            <button
              type="button"
              onPointerDown={() => setTouchDir(0, 1)}
              onPointerUp={() => setTouchDir(0, 0)}
              onPointerLeave={() => setTouchDir(0, 0)}
              className="w-11 h-11 rounded-md bg-[#181b22]/90 border border-[#282e3a] text-slate-200 text-sm"
            >
              ↓
            </button>
            <button
              type="button"
              onPointerDown={() => setTouchDir(1, 0)}
              onPointerUp={() => setTouchDir(0, 0)}
              onPointerLeave={() => setTouchDir(0, 0)}
              className="w-11 h-11 rounded-md bg-[#181b22]/90 border border-[#282e3a] text-slate-200 text-sm"
            >
              →
            </button>
          </div>
          <button
            type="button"
            onPointerDown={() => {
              runtimeStateRef.current.touchMove.jump = true;
            }}
            onPointerUp={() => {
              runtimeStateRef.current.touchMove.jump = false;
            }}
            className="pointer-events-auto px-5 h-12 rounded-md bg-blue-600/90 text-white text-xs font-semibold"
          >
            กระโดด
          </button>
        </div>
      )}
    </div>
  );
});
