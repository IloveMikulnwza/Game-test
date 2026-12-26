export type Vec3 = [number, number, number];

export type SceneObjectType =
  | 'block'
  | 'sphere'
  | 'cylinder'
  | 'wedge'
  | 'corner_wedge'
  | 'cone'
  | 'torus'
  | 'arch'
  | 'stairs'
  | 'truss'
  | 'water'
  | 'spawn'
  | 'trigger'
  | 'collectible'
  | 'prop_tree'
  | 'light'
  | 'model';

export type PrimitiveShapeType =
  | 'block'
  | 'sphere'
  | 'cylinder'
  | 'wedge'
  | 'corner_wedge'
  | 'cone'
  | 'torus'
  | 'arch'
  | 'stairs'
  | 'truss'
  | 'water';

export interface CsgPartSnapshot {
  type: PrimitiveShapeType;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  color: string;
  roughness: number;
  metalness: number;
  opacity: number;
  negate?: boolean;
  bevelRadius?: number;
}

export interface CsgRecipe {
  operation: 'union' | 'intersect';
  parts: CsgPartSnapshot[];
}

export type AppLanguage = 'th' | 'en' | 'ja' | 'ko' | 'zh' | 'vi' | 'id' | 'es';
export type LanguageMode = 'auto' | 'manual';

export type ScriptLanguage = 'js' | 'kscript' | 'hybrid';
export type ClientPlatform = 'pc' | 'mobile';

export interface BoneDef {
  id: string;
  name: string;
  parentBoneId: string | null;
  offset: Vec3;
  size: Vec3;
  color: string;
}

export interface HumanoidConfig {
  enabled: boolean;
  displayName: string;
  maxHealth: number;
  walkSpeed: number;
  jumpPower: number;
  autoIdleAnim: string;
  behaviorScript: string;
  bones: BoneDef[];
}

export type AnimationEasing =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'bounce'
  | 'constant'
  | 'elastic'
  | 'back'
  | 'bezier';

export interface AnimationEventMarker {
  id: string;
  time: number; // seconds
  name: string;
  data?: string;
}

export interface AnimationCameraKeyframe {
  time: number; // seconds
  position: Vec3;
  target: Vec3;
  fov: number;
  easing?: AnimationEasing;
}

export interface AnimationKeyframe {
  time: number; // seconds
  boneId: string;
  rotation: Vec3; // radians
  positionOffset?: Vec3;
  scale?: Vec3;
  easing?: AnimationEasing;
  bezier?: [number, number, number, number]; // [x1, y1, x2, y2] for 'bezier' easing
}

export interface AnimationClip {
  id: string;
  name: string;
  duration: number; // seconds
  loop: boolean;
  fps?: number; // e.g. 24, 30, 60 (default 60)
  keyframes: AnimationKeyframe[];
  events?: AnimationEventMarker[];
  cameraKeyframes?: AnimationCameraKeyframe[];
}

export type PartEffectType =
  | 'particle'
  | 'fire'
  | 'smoke'
  | 'sparkles'
  | 'explosion'
  | 'beam'
  | 'volumetric_cone'
  | 'highlight';

export type PartEffectDirection =
  | 'up'
  | 'down'
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'outward';

export interface PartEffectConfig {
  id: string;
  type: PartEffectType;
  enabled: boolean;
  color: string;
  secondaryColor?: string;
  intensity?: number;
  size: number;
  sizeStart?: number;
  sizeMid?: number;
  sizeEnd?: number;
  rate: number; // particles/sec or intensity
  speed: number;
  opacity?: number;
  lifetime?: number;
  spawnDistance?: number;
  spread?: number;
  direction?: PartEffectDirection;
  offset?: Vec3;
  lightEmission?: number;
}

export type DecalFace = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

export interface PartDecalConfig {
  id: string;
  face: DecalFace;
  assetId?: string;
  textureId?: string;
  imageUrl?: string;
  numericId?: number;
  colorTint?: string;
  opacity?: number;
}

export interface PartSoundConfig {
  id: string;
  name: string;
  assetId?: string; // builtin sfx_id or ast_audio_id
  soundId?: string;
  numericId?: number;
  volume: number;
  pitch?: number;
  looped?: boolean;
  loop?: boolean;
  playing?: boolean;
  playOnStart?: boolean;
  autoPlay?: boolean;
  rollOffMaxDist?: number;
}

export type TextureTileMode = 'world' | 'stretch' | 'custom';

export type EyeAdaptDirection = 'any' | 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

export interface EyeAdaptConfig {
  enabled: boolean;
  direction: EyeAdaptDirection;
  cooldownSec: number;
  blurStrength: number; // px (0..12)
  bloomStrength: number; // 0..2
  durationSec: number; // seconds total fade-in + hold + fade-out
  affectBlur: boolean;
  affectBloom: boolean;
  affectKeyLight: boolean;
  ignoreAtNight: boolean;
  checkNearbyLight: boolean;
  triggerOnce?: boolean;
  showGuideInStudio?: boolean;
}

export interface SceneObjectMaterial {
  color: string;
  roughness: number;
  metalness: number;
  opacity: number;
  emissive?: string;
  emissiveIntensity?: number;
  reflectance?: number; // 0..1 specular reflectance
  clearcoat?: number; // 0..1 lacquered clearcoat
  clearcoatRoughness?: number; // 0..1
}

export interface SceneObject {
  id: string;
  name: string;
  type: SceneObjectType;
  position: Vec3;
  rotation: Vec3; // radians
  scale: Vec3;
  material: SceneObjectMaterial;
  anchored: boolean;
  collidable: boolean;
  canTouch?: boolean;
  collisionGroup?: string;
  visible: boolean;
  locked: boolean;
  castShadow?: boolean;
  mass?: number;
  friction?: number;
  triggerTag?: string;
  itemName?: string;
  itemColor?: string;
  isTool?: boolean;
  toolKind?: 'generic' | 'flashlight';
  toolGripOffset?: Vec3; // hand grip offset relative to right hand
  toolGripRotation?: Vec3; // hand grip rotation in degrees
  toolGripScale?: number; // scale multiplier when held
  toolHideOnPickup?: boolean; // hide world pickup when collected
  instancedGroup?: string;
  humanoid?: HumanoidConfig;
  negate?: boolean;
  cutTargetIds?: string[];
  bevelRadius?: number;
  csgRecipe?: CsgRecipe;
  surfacePreset?: string;
  textureId?: string;
  textureTileMode?: TextureTileMode;
  textureRepeat?: [number, number];
  textureOffset?: [number, number];
  customTextureAssetId?: string;
  customModelAssetId?: string;
  customModelFormat?: 'glb' | 'gltf' | 'obj';
  // Real Light properties (model-less light objects)
  lightKind?: LightKind;
  lightIntensity?: number;
  lightRange?: number;
  lightDecay?: number;
  lightAngle?: number; // degrees for SpotLight
  lightPenumbra?: number; // 0..1 for SpotLight
  lightCastShadow?: boolean;
  // Water volume properties (can be toggled on any block/part or via dedicated 'water' part)
  isWater?: boolean;
  waterWaveStrength?: number;
  waterWaveSpeed?: number;
  waterDeepColor?: string;
  // Creator-placed Eye Adaptation Zone config (replaces automatic eye-adaptation raycasting)
  eyeAdapt?: EyeAdaptConfig;
  // Attached Roblox-Studio-style children (VFX, Decals, Audio, Script/Node links)
  effects?: PartEffectConfig[];
  decals?: PartDecalConfig[];
  sounds?: PartSoundConfig[];
  linkedScriptIds?: string[];
  linkedNodeIds?: string[];
}

export type LightKind = 'point' | 'spot' | 'directional';
export type SkyPreset = 'day' | 'sunset' | 'night' | 'aurora' | 'cyber' | 'space' | 'custom';
export type LightingPreset = 'daylight' | 'golden' | 'studio_night';
export type QualityPreset = 'auto' | 'low' | 'medium' | 'high';

export type LightingMode = 'basic' | 'realistic';
export type ToneMappingMode = 'aces' | 'agx' | 'reinhard' | 'cineon' | 'linear';
export type FogMode = 'none' | 'exp2' | 'linear';

export interface LightingSettings {
  preset: LightingPreset;
  mode?: LightingMode;
  shadowEnabled: boolean;
  fogDensity: number;
  exposure: number;
  bakeStaticLights?: boolean;
  bakedAt?: number;
  // Detailed Roblox-style World, Sky & Lighting controls
  skyPreset?: SkyPreset;
  skyTopColor?: string;
  skyHorizonColor?: string;
  skyBottomColor?: string;
  skyTextureAssetId?: string;
  cloudDensity?: number;
  starIntensity?: number;
  sunDiscSize?: number;
  clockTime?: number; // 0..24
  sunAzimuth?: number; // 0..360 deg
  brightness?: number; // key directional intensity
  sunColor?: string;
  ambientColor?: string;
  ambientIntensity?: number;
  groundBounceColor?: string;
  rimColor?: string;
  rimIntensity?: number;
  rimEnabled?: boolean;
  envIntensity?: number;
  fogEnabled?: boolean;
  fogMode?: FogMode;
  fogNear?: number;
  fogFar?: number;
  fogColor?: string;
  volumetricFog?: boolean;
  volumetricDensity?: number;
  volumetricColor?: string;
  godRaysEnabled?: boolean;
  godRaysIntensity?: number;
  godRaysThreshold?: number; // min luminance difference (source - local) required to emit shafts (default 2.0)
  godRaysDustMotes?: boolean;
  lightColorTint?: string;
  ambientTint?: string;
  shadowSoftness?: number;
  shadowMapResolution?: number; // e.g. 512, 1024, 2048, 4096
  shadowBias?: number;
  shadowNormalBias?: number;
  shadowDistance?: number;
  toneMappingMode?: ToneMappingMode;
  contrast?: number; // 1 = default
  saturation?: number; // 1 = default
  warmth?: number; // 0 = neutral
  specularBoost?: number; // 1 = default
  skyReflections?: boolean;
}

export interface PhysicsSystemConfig {
  enabled: boolean;
  gravity: number;
  walkSpeed: number;
  runSpeed?: number;
  jumpForce: number;
  allowDoubleJump: boolean;
  airControl?: number; // 0..1
  coyoteTime?: number; // seconds
  respawnY: number;
}

export interface CameraPlayerSystemConfig {
  defaultDist: number;
  minZoom: number;
  maxZoom: number;
  firstPersonOnly: boolean;
  allowFirstPersonZoom?: boolean;
  trueFirstPerson?: boolean;
  headBobbing?: boolean;
  cameraCollision?: boolean;
  showNameplates: boolean;
  avatarScale: number;
  defaultShirtColor: string;
  allowCustomOutfits?: boolean;
}

export interface HealthRulesSystemConfig {
  enabled: boolean;
  maxHealth: number;
  fallDamage: boolean;
  checkpoints: boolean;
  roundTimerSec: number; // 0 = disabled
}

export interface InventorySystemConfig {
  enabled: boolean;
  maxSlots: number;
  allowDrop: boolean;
  stackLimit: number;
  starterFlashlight?: boolean;
  currencyName?: string;
  startingCurrency?: number;
}

export interface ChatSystemConfig {
  enabled: boolean;
  maxLength: number;
  cooldownMs: number;
  filterProfanity: boolean;
  systemMessages: boolean;
  bubbleEnabled?: boolean;
  bubbleMaxDist?: number;
  allowCrossPlatform?: boolean;
  maxPlayersPerServer?: number;
}

export interface AudioSystemConfig {
  enabled: boolean;
  footstepsEnabled: boolean;
  jumpSoundEnabled: boolean;
  volume: number; // 0..1
  customJumpAudioId?: string;
  ambientAudioId?: string;
}

export interface PlayerAnimationSlots {
  idle?: string; // AnimationClip id
  walk?: string;
  run?: string;
  jump?: string;
  climb?: string;
  swim?: string;
}

export interface GameSystemsConfig {
  physics: PhysicsSystemConfig;
  inventory: InventorySystemConfig;
  chat: ChatSystemConfig;
  camera?: CameraPlayerSystemConfig;
  health?: HealthRulesSystemConfig;
  audio?: AudioSystemConfig;
  playerAnimations?: PlayerAnimationSlots;
}

export interface InventoryItem {
  id: string;
  name: string;
  color: string;
  count: number;
  toolKind?: 'generic' | 'flashlight';
  sourceObjectId?: string;
  sourceObject?: SceneObject;
}

export type LogicNodeKind =
  | 'event_start'
  | 'event_touch'
  | 'event_chat'
  | 'event_item_used'
  | 'event_custom'
  | 'action_toast'
  | 'action_chat'
  | 'action_add_item'
  | 'action_bounce'
  | 'action_respawn'
  | 'action_set_color'
  | 'action_play_animation'
  | 'action_health'
  | 'action_emit_event'
  | 'action_run_script'
  | 'action_delay'
  | 'logic_if_equals'
  | 'logic_counter';

export interface LogicNode {
  id: string;
  kind: LogicNodeKind;
  title: string;
  x: number;
  y: number;
  config: Record<string, string | number | boolean>;
}

export interface LogicEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  fromPort: string;
  toPort: string;
}

export interface ScriptAsset {
  id: string;
  name: string;
  enabled: boolean;
  code: string;
  updatedAt: number;
}

export type ExperienceGenre = 'all' | 'obby' | 'adventure' | 'city' | 'tycoon' | 'combat' | 'hangout' | 'horror';
export type ExperienceAccess = 'public' | 'friends' | 'private';

export interface ExperienceMetaConfig {
  genre: ExperienceGenre;
  access: ExperienceAccess;
  allowWebJoin: boolean;
  allowCopying: boolean;
  publishedAt?: number;
  isReleasedImmediately?: boolean;
  releaseAt?: number; // epoch ms when scheduled to unlock publicly
}

export interface TeamCreateMember {
  userId: string;
  username: string;
  role: 'leader' | 'editor';
  joinedAt: number;
}

export interface TeamCreateConfig {
  enabled: boolean;
  inviteCode: string;
  leaderId: string;
  leaderName: string;
  allowedUsernames?: string[];
  members?: TeamCreateMember[];
}

export interface SavedAccountEntry {
  userId: string;
  username: string;
  token?: string;
  savedPassword?: string;
  rememberedPassword?: string;
  outfitSnapshot?: AvatarOutfitConfig;
  lastUsedAt: number;
}

export type GuiElementType =
  | 'frame'
  | 'label'
  | 'button'
  | 'image'
  | 'progressbar'
  | 'input';

export type GuiAnchor =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export type GuiActionType =
  | 'none'
  | 'emit_event'
  | 'add_score'
  | 'heal'
  | 'damage'
  | 'respawn'
  | 'play_sound'
  | 'toggle_gui'
  | 'notify';

export interface GuiElement {
  id: string;
  name: string;
  type: GuiElementType;
  visible: boolean;
  zIndex: number;
  anchor: GuiAnchor;
  x: number; // px offset from anchor
  y: number; // px offset from anchor
  width: number; // px (or % when widthUnit === '%')
  height: number; // px (or % when heightUnit === '%')
  widthUnit?: 'px' | '%';
  heightUnit?: 'px' | '%';
  rotation?: number; // deg
  opacity: number; // 0..1
  paddingX?: number;
  paddingY?: number;
  text?: string;
  placeholder?: string;
  imageUrl?: string;
  fontSize?: number;
  fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold' | 'extrabold';
  textAlign?: 'left' | 'center' | 'right';
  textColor?: string;
  backgroundColor?: string;
  backgroundGradientTo?: string;
  hoverColor?: string;
  borderColor?: string;
  borderWidth?: number;
  borderStyle?: 'solid' | 'dashed' | 'dotted' | 'none';
  borderRadius?: number;
  shadow?: boolean;
  backdropBlur?: boolean;
  progressValue?: number; // 0..100
  progressColor?: string;
  actionType?: GuiActionType;
  actionEventName?: string;
  actionValue?: string;
  actionTargetGuiId?: string;
  showInPlay?: boolean;
}

export interface ProjectPackage {
  format: 'korabox-project';
  formatVersion: 1;
  id: string;
  name: string;
  description: string;
  ownerId?: string;
  ownerName?: string;
  thumbnail?: string;
  updatedAt: number;
  checksum: string;
  scriptLanguage?: ScriptLanguage;
  animations?: AnimationClip[];
  playerAnimations?: PlayerAnimationSlots;
  guis?: GuiElement[];
  objects: SceneObject[];
  nodes: LogicNode[];
  edges: LogicEdge[];
  scripts: ScriptAsset[];
  systems: GameSystemsConfig;
  lighting: LightingSettings;
  quality: QualityPreset;
  graphicsLevel: number; // Unified slider 1..10 (quality, view distance, lighting, resolution)
  experience?: ExperienceMetaConfig;
  teamCreate?: TeamCreateConfig;
}

export interface GraphicsProfile {
  level: number;
  tierLabel: string;
  activeQuality: 'low' | 'medium' | 'high';
  pixelScale: number;
  viewDistance: number;
  fogMultiplier: number;
  shadowsEnabled: boolean;
  shadowMapSize: 1024 | 2048 | 4096;
  exposureBoost: number;
  rimMultiplier: number;
}

export function deriveGraphicsProfile(level: number): GraphicsProfile {
  const clamped = Math.max(1, Math.min(10, Math.round(level)));
  const t = (clamped - 1) / 9; // 0..1
  const pixelScale = Number((0.65 + t * 1.35).toFixed(2)); // 0.65x..2.00x
  const viewDistance = Math.round(70 + t * 410); // 70m..480m
  const fogMultiplier = Number((1.9 - t * 1.3).toFixed(2)); // heavier fog close at low, clear far at high
  const shadowsEnabled = clamped >= 3;
  const shadowMapSize: 1024 | 2048 | 4096 = clamped >= 8 ? 4096 : clamped >= 4 ? 2048 : 1024;
  const activeQuality: 'low' | 'medium' | 'high' = clamped <= 3 ? 'low' : clamped <= 7 ? 'medium' : 'high';
  const tierLabel = clamped <= 3 ? 'ประหยัด' : clamped <= 7 ? 'สมดุล' : 'ละเอียด';
  const exposureBoost = Number((0.92 + t * 0.2).toFixed(2));
  const rimMultiplier = Number((0.55 + t * 0.7).toFixed(2));

  return {
    level: clamped,
    tierLabel,
    activeQuality,
    pixelScale,
    viewDistance,
    fogMultiplier,
    shadowsEnabled,
    shadowMapSize,
    exposureBoost,
    rimMultiplier,
  };
}

export function resolvePlayerShadowSharpness(
  graphicsLevel: number,
  manualMultiplier?: number | null
): number {
  if (typeof manualMultiplier === 'number' && Number.isFinite(manualMultiplier) && manualMultiplier > 0) {
    return Math.max(1, Math.min(3, Math.round(manualMultiplier * 4) / 4));
  }
  const lv = Math.max(1, Math.min(10, Math.round(graphicsLevel)));
  if (lv >= 9) return 3;
  if (lv >= 8) return 2;
  if (lv >= 5) return 1.5;
  return 1;
}

export function computePlayerShadowConfig(params: {
  graphicsLevel: number;
  focusSharp: boolean;
  baseShadowDistance: number;
  resolvedMapResolution: number;
  profileMapSize: 1024 | 2048 | 4096;
  maxTextureSize: number;
  bakeOn: boolean;
  isRealMode: boolean;
  manualSharpness?: number | null;
}): {
  sharpness: number;
  mapSize: number;
  frustumHalfSpan: number;
  radiusScale: number;
  texelWorld: number;
} {
  const {
    graphicsLevel,
    focusSharp,
    baseShadowDistance,
    resolvedMapResolution,
    profileMapSize,
    maxTextureSize,
    bakeOn,
    isRealMode,
    manualSharpness,
  } = params;

  const sharpness = resolvePlayerShadowSharpness(graphicsLevel, manualSharpness);
  const safeMaxTex = Math.max(1024, Math.min(4096, maxTextureSize || 2048));
  const baseSDist = focusSharp
    ? Math.max(28, Math.min(48, (baseShadowDistance || 42) * 0.85))
    : Math.max(36, Math.min(72, baseShadowDistance || 48));

  const baseRequested =
    bakeOn || isRealMode || focusSharp
      ? Math.max(1024, Math.min(2048, resolvedMapResolution || profileMapSize || 2048))
      : Math.max(1024, Math.min(2048, profileMapSize));

  // Unlock 4096 shadow maps when sharpness >= 1.75x or high graphics tier so limbs/hair stay razor-crisp
  const want4k = sharpness >= 1.75 || graphicsLevel >= 8 || profileMapSize >= 4096;
  const rawMap = want4k ? Math.max(baseRequested, 4096) : baseRequested;
  const mapSize = Math.min(safeMaxTex, rawMap);

  const mapScale = mapSize / 2048;
  const frustumHalfSpan = Math.max(14, Math.min(72, baseSDist * (mapScale / sharpness)));
  const texelWorld = (frustumHalfSpan * 2) / Math.max(256, mapSize);
  // Gradually tighten PCF radius at higher sharpness (1x -> 1.0, 3x -> 0.5)
  const t = (sharpness - 1) / 2;
  const radiusScale = 1 - t * 0.5;

  return {
    sharpness,
    mapSize,
    frustumHalfSpan,
    radiusScale,
    texelWorld,
  };
}

export interface RenderStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  objectCount: number;
  instancedCount: number;
  isSoftwareGl: boolean;
  activeQuality: 'low' | 'medium' | 'high';
  viewDistance: number;
  pixelScale: number;
  bakedLightsCount?: number;
}

export interface OutputLogEntry {
  id: string;
  level: 'info' | 'warn' | 'error' | 'event';
  source: string;
  message: string;
  timestamp: number;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  text: string;
  kind: 'user' | 'system';
  timestamp: number;
  confirmed?: boolean;
}

export interface SpeechBubbleState {
  id: string;
  senderId: string;
  text: string;
  senderName: string;
  createdAt: number;
}

export type HatType =
  | 'none'
  | 'cap'
  | 'crown'
  | 'horns'
  | 'headphones'
  | 'halo'
  | 'visor'
  | 'tophat'
  | 'helmet'
  | 'bunny';

export type HairType =
  | 'none'
  | 'spiky'
  | 'afro'
  | 'pony'
  | 'long'
  | 'mohawk'
  | 'bun'
  | 'dreads';
export type ShirtPattern =
  | 'none'
  | 'solid'
  | 'stripe'
  | 'hoodie'
  | 'armor'
  | 'jacket'
  | 'neon'
  | 'jersey'
  | 'tuxedo';
export type PantsPattern =
  | 'none'
  | 'solid'
  | 'jeans'
  | 'cargo'
  | 'shorts'
  | 'stripes'
  | 'armor'
  | 'neon';
export type Shirt3DType = 'none' | 'jacket' | 'hoodie' | 'vest' | 'chestplate' | 'trenchcoat';
export type Pants3DType = 'none' | 'cargo' | 'baggy' | 'skirt' | 'armored' | 'boots';
export type FaceStyle = 'classic' | 'cool' | 'happy' | 'cyber';
export type BackAccessory = 'none' | 'cape' | 'backpack' | 'wings' | 'jetpack' | 'katana';
export type TorsoAccessory = 'none' | 'scarf' | 'bowtie' | 'medal' | 'belt' | 'bandolier' | 'core';
export type ShoulderAccessory = 'none' | 'pauldron' | 'orb' | 'parrot' | 'spikes' | 'shield';
export type ArmAccessory = 'none' | 'bracer' | 'watch' | 'gauntlet' | 'blade' | 'shield' | 'armband';
export type LegAccessory = 'none' | 'kneepad' | 'holster' | 'greave' | 'anklet' | 'rocket';

export type OutfitAttachBone =
  | 'head'
  | 'torso'
  | 'back'
  | 'leftShoulder'
  | 'rightShoulder'
  | 'leftArm'
  | 'rightArm'
  | 'leftLeg'
  | 'rightLeg';

export interface StudioOutfitPartSpec {
  shape: 'block' | 'sphere' | 'cylinder' | 'wedge';
  color: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
}

export interface Custom3DPieceConfig {
  id: string;
  name: string;
  source: 'asset' | 'studio';
  assetId?: string;
  format?: 'glb' | 'gltf' | 'obj';
  studioParts?: StudioOutfitPartSpec[];
  attachTo: OutfitAttachBone;
  position: Vec3;
  rotation: Vec3; // degrees
  scale: Vec3;
  tintColor?: string;
}

export interface StudioSavedOutfitModel {
  id: string;
  name: string;
  createdAt: number;
  parts: StudioOutfitPartSpec[];
}

export type ClothingFaceKey = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';
export type ShirtPartKey = 'torso' | 'leftArm' | 'rightArm';
export type PantsPartKey = 'waist' | 'leftLeg' | 'rightLeg';
export type FaceTextureMap = Partial<Record<ClothingFaceKey, string>>;

export interface DetailedShirt2D {
  torso?: FaceTextureMap;
  leftArm?: FaceTextureMap;
  rightArm?: FaceTextureMap;
  sleeveLength?: 'none' | 'short' | 'medium' | 'full';
  shellOffset?: number;
}

export interface DetailedPants2D {
  waist?: FaceTextureMap;
  leftLeg?: FaceTextureMap;
  rightLeg?: FaceTextureMap;
  pantLength?: 'short' | 'knee' | 'full';
  shellOffset?: number;
}

export interface ClothingFitConfig {
  sleeveLength?: 'none' | 'short' | 'medium' | 'full';
  pantLength?: 'short' | 'knee' | 'full';
  sleeveOffset?: number; // extra radial clearance so sleeves never sink
  shirt3dBulk?: number;
  pants3dBulk?: number;
}

export interface AvatarOutfitConfig {
  id?: string;
  name: string;
  skinColor: string;
  // 2D Clothing
  shirtPattern: ShirtPattern;
  shirtColor: string;
  customShirt2d?: string;
  detailedShirt2d?: DetailedShirt2D;
  pantsPattern?: PantsPattern;
  pantsColor: string;
  customPants2d?: string;
  detailedPants2d?: DetailedPants2D;
  clothingFit?: ClothingFitConfig;
  // 3D Layered Clothing
  shirt3d?: Shirt3DType;
  shirt3dColor?: string;
  pants3d?: Pants3DType;
  pants3dColor?: string;
  // Custom 3D Models (external GLB/GLTF/OBJ or Studio-created 3D parts)
  custom3dPieces?: Custom3DPieceConfig[];
  // Hair
  hairType?: HairType;
  hairColor?: string;
  // Face
  faceStyle: FaceStyle;
  // 9 Accessory Slots
  hatType: HatType;
  hatColor: string;
  torsoAccessory?: TorsoAccessory;
  torsoAccessoryColor?: string;
  backAccessory: BackAccessory;
  backColor: string;
  leftShoulderAccessory?: ShoulderAccessory;
  leftShoulderColor?: string;
  rightShoulderAccessory?: ShoulderAccessory;
  rightShoulderColor?: string;
  leftArmAccessory?: ArmAccessory;
  leftArmColor?: string;
  rightArmAccessory?: ArmAccessory;
  rightArmColor?: string;
  leftLegAccessory?: LegAccessory;
  leftLegColor?: string;
  rightLegAccessory?: LegAccessory;
  rightLegColor?: string;
}

export interface CommunityOutfitRecord {
  id: string;
  name: string;
  description?: string;
  creatorId: string;
  creatorName: string;
  category?: 'starter' | 'community';
  outfit: AvatarOutfitConfig;
  likes: number;
  createdAt: number;
}

export interface RemotePlayerState {
  id: string;
  name: string;
  platform?: ClientPlatform;
  x: number;
  y: number;
  z: number;
  yaw: number;
  walkPhase: number;
  shirtColor: string;
  outfit?: AvatarOutfitConfig;
  updatedAt: number;
}

export interface PlayerTransformPacket {
  x: number;
  y: number;
  z: number;
  yaw: number;
  walkPhase: number;
}

export interface StudioCameraPacket {
  pos: [number, number, number];
  yaw: number;
  pitch: number;
  fov: number;
}

export interface StudioCollaboratorState {
  clientId: string;
  userId: string;
  username: string;
  color: string;
  selectedId?: string | null;
  camera?: StudioCameraPacket | null;
  isTesting?: boolean;
  testPose?: PlayerTransformPacket | null;
}

export interface AccountSettings {
  graphicsLevel: number;
  cameraSensitivity: number;
  showSpeechBubbles: boolean;
  showOtherPlayers: boolean;
  defaultScriptLanguage: ScriptLanguage;
  language?: AppLanguage;
  languageMode?: LanguageMode;
  equippedOutfit?: AvatarOutfitConfig;
  focusSharpnessEnabled?: boolean;
  maxFpsMode?: boolean;
  /** 0 or undefined = Auto (3x on max graphics), or manual 1..3 multiplier */
  playerShadowSharpness?: number;
}

export interface AuthUser {
  id: string;
  username: string;
  createdAt: number;
  settings: AccountSettings;
}

export type AppViewMode = 'lobby' | 'playing' | 'editor' | 'animations-studio' | 'advance-modeling';
export type WorkspaceMode = 'scene' | 'nodes' | 'code' | 'gui' | 'ai' | 'systems';
export type StudioRibbonTab = 'home' | 'model' | 'logic' | 'gui' | 'ai' | 'systems';
export type GizmoMode = 'translate' | 'rotate' | 'scale';

export interface LockedSubsystemInfo {
  id: string;
  name: string;
  scope: string;
  reason: string;
}

export interface LeaderboardEntry {
  userId: string;
  username: string;
  score: number;
  kills?: number;
  deaths?: number;
  level: number;
  ping: number;
  outfit?: AvatarOutfitConfig;
  status: 'online' | 'ingame' | 'offline';
}

export interface FriendRecord {
  userId: string;
  username: string;
  status: 'online' | 'offline' | 'ingame';
  outfit?: AvatarOutfitConfig;
  lastSeen?: number;
}

export interface FriendRequest {
  id: string;
  fromUserId: string;
  fromUserName: string;
  outfit?: AvatarOutfitConfig;
  timestamp: number;
}

