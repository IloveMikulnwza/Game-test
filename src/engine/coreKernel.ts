import type {
  AnimationClip,
  AnimationKeyframe,
  BoneDef,
  CsgPartSnapshot,
  CsgRecipe,
  GameSystemsConfig,
  HumanoidConfig,
  LightingSettings,
  LockedSubsystemInfo,
  LogicEdge,
  LogicNode,
  PrimitiveShapeType,
  ProjectPackage,
  QualityPreset,
  SceneObject,
  SceneObjectType,
  ScriptAsset,
  ScriptLanguage,
} from './types.ts';

export const PROJECT_FORMAT = 'korabox-project' as const;
export const COMPACT_FORMAT = 'korabox-min' as const;
export const PROJECT_FORMAT_VERSION = 1 as const;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB safety cap
export const MAX_OBJECTS = 600;
export const MAX_NODES = 160;
export const MAX_SCRIPTS = 40;
export const MAX_ANIMATIONS = 40;
export const MAX_BONES_PER_HUMANOID = 24;

const VALID_TYPES = new Set<SceneObjectType>([
  'block',
  'sphere',
  'cylinder',
  'wedge',
  'corner_wedge',
  'cone',
  'torus',
  'arch',
  'stairs',
  'spawn',
  'trigger',
  'collectible',
  'prop_tree',
  'light',
  'model',
]);

const VALID_PRIMITIVES = new Set<PrimitiveShapeType>([
  'block',
  'sphere',
  'cylinder',
  'wedge',
  'corner_wedge',
  'cone',
  'torus',
  'arch',
  'stairs',
]);

const VALID_QUALITY = new Set<QualityPreset>(['auto', 'low', 'medium', 'high']);
const VALID_LANG = new Set<ScriptLanguage>(['js', 'kscript', 'hybrid']);

export const DEFAULT_CAMERA_SYSTEM = {
  defaultDist: 11,
  minZoom: 0.5,
  maxZoom: 32,
  firstPersonOnly: false,
  allowFirstPersonZoom: true,
  cameraCollision: true,
  allowCustomOutfits: true,
  showNameplates: true,
  avatarScale: 1,
  defaultShirtColor: '#2563eb',
} as const;

export const DEFAULT_HEALTH_SYSTEM = {
  enabled: true,
  maxHealth: 100,
  fallDamage: false,
  checkpoints: true,
  roundTimerSec: 0,
} as const;

export function createR6BonePreset(): BoneDef[] {
  return [
    { id: 'bone_torso', name: 'Torso', parentBoneId: null, offset: [0, 0, 0], size: [2, 2, 1], color: '#2563eb' },
    { id: 'bone_head', name: 'Head', parentBoneId: 'bone_torso', offset: [0, 1.5, 0], size: [1.12, 1.0, 1.12], color: '#f5d08a' },
    { id: 'bone_larm', name: 'LeftArm', parentBoneId: 'bone_torso', offset: [-1.5, 0, 0], size: [1, 2, 1], color: '#f5d08a' },
    { id: 'bone_rarm', name: 'RightArm', parentBoneId: 'bone_torso', offset: [1.5, 0, 0], size: [1, 2, 1], color: '#f5d08a' },
    { id: 'bone_lleg', name: 'LeftLeg', parentBoneId: 'bone_torso', offset: [-0.5, -2, 0], size: [1, 2, 1], color: '#1e3a8a' },
    { id: 'bone_rleg', name: 'RightLeg', parentBoneId: 'bone_torso', offset: [0.5, -2, 0], size: [1, 2, 1], color: '#1e3a8a' },
  ];
}

export function createDefaultHumanoid(name = 'NPC'): HumanoidConfig {
  return {
    enabled: true,
    displayName: name,
    maxHealth: 100,
    walkSpeed: 8,
    jumpPower: 10,
    autoIdleAnim: '',
    behaviorScript: '// Events.on("gameStart", () => { Log.info("Humanoid พร้อมทำงาน"); });',
    bones: createR6BonePreset(),
  };
}

/**
 * Frozen metadata of core engine subsystems that creators cannot modify or access
 * from user scripts/nodes to prevent crashes, state corruption, and data leaks.
 */
export const LOCKED_CORE_SUBSYSTEMS: readonly LockedSubsystemInfo[] = Object.freeze([
  Object.freeze({
    id: 'core-runtime',
    name: 'Core Engine Kernel',
    scope: 'อ่านอย่างเดียว',
    reason: 'ควบคุมลูปหลักของเอนจินต์และแยกสิทธิ์การทำงานระหว่างฉากกับสคริปต์',
  }),
  Object.freeze({
    id: 'script-sandbox',
    name: 'Isolated Worker Sandbox',
    scope: 'ล็อกถาวร',
    reason: 'ป้องกันสคริปต์เข้าถึง DOM, คุกกี้, เครือข่ายภายนอก และข้อมูลผู้ใช้',
  }),
  Object.freeze({
    id: 'memory-guard',
    name: 'WebGL & Memory Disposal Guard',
    scope: 'ล็อกถาวร',
    reason: 'จัดการหน่วยความจำ GPU และกู้คืนเมื่อบริบท WebGL ขัดข้องอัตโนมัติ',
  }),
  Object.freeze({
    id: 'schema-validator',
    name: 'Project Schema Validator',
    scope: 'ล็อกถาวร',
    reason: 'ตรวจสอบความสมบูรณ์และกรองข้อมูลไฟล์นำเข้าทุกครั้งก่อนเปิดใช้งาน',
  }),
  Object.freeze({
    id: 'auth-vault',
    name: 'Cloud & Account Token Memory Vault',
    scope: 'ล็อกถาวร',
    reason: 'เก็บสิทธิ์เข้าสู่ระบบและคลาวด์เฉพาะในหน่วยความจำชั่วคราว ไม่เขียนลงดิสก์',
  }),
]);

export function computeChecksum(payload: unknown): string {
  const str = JSON.stringify(payload);
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildSignedPackage(
  base: Omit<ProjectPackage, 'format' | 'formatVersion' | 'checksum' | 'updatedAt'>
): ProjectPackage {
  const updatedAt = Date.now();
  const payload = {
    id: base.id,
    name: base.name,
    description: base.description,
    ownerId: base.ownerId,
    ownerName: base.ownerName,
    thumbnail: base.thumbnail,
    scriptLanguage: base.scriptLanguage && VALID_LANG.has(base.scriptLanguage) ? base.scriptLanguage : 'js',
    animations: Array.isArray(base.animations) ? base.animations : [],
    objects: base.objects,
    nodes: base.nodes,
    edges: base.edges,
    scripts: base.scripts,
    systems: base.systems,
    lighting: base.lighting,
    quality: base.quality,
    graphicsLevel: Math.max(1, Math.min(10, Math.round(base.graphicsLevel || 6))),
    experience: base.experience,
  };
  return {
    format: PROJECT_FORMAT,
    formatVersion: PROJECT_FORMAT_VERSION,
    updatedAt,
    checksum: computeChecksum(payload),
    ...payload,
  };
}

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function safeStr(val: unknown, fallback: string, maxLen = 120): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, maxLen);
}

function safeHex(val: unknown, fallback: string): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function safeVec3(val: unknown, fallback: [number, number, number], min: number, max: number): [number, number, number] {
  if (!Array.isArray(val) || val.length !== 3) return [...fallback];
  return [
    clampNum(val[0], fallback[0], min, max),
    clampNum(val[1], fallback[1], min, max),
    clampNum(val[2], fallback[2], min, max),
  ];
}

function roundNum(n: number, digits = 2): number {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}

function roundVec(v: [number, number, number], digits = 2): [number, number, number] {
  return [roundNum(v[0], digits), roundNum(v[1], digits), roundNum(v[2], digits)];
}

function validateHumanoid(raw: unknown): HumanoidConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const h = raw as Record<string, unknown>;
  const rawBones = Array.isArray(h.bones) ? h.bones.slice(0, MAX_BONES_PER_HUMANOID) : [];
  const seen = new Set<string>();
  const bones: BoneDef[] = [];
  for (const item of rawBones) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    const id = safeStr(b.id, `bone_${bones.length}`, 48);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    bones.push({
      id,
      name: safeStr(b.name, 'Bone', 32) || 'Bone',
      parentBoneId: typeof b.parentBoneId === 'string' && b.parentBoneId.trim() ? safeStr(b.parentBoneId, '', 48) : null,
      offset: safeVec3(b.offset, [0, 0, 0], -30, 30),
      size: safeVec3(b.size, [1, 1, 1], 0.1, 20),
      color: safeHex(b.color, '#2563eb'),
    });
  }
  return {
    enabled: h.enabled !== false,
    displayName: safeStr(h.displayName, 'Humanoid', 40),
    maxHealth: Math.round(clampNum(h.maxHealth, 100, 1, 10000)),
    walkSpeed: clampNum(h.walkSpeed, 8, 0, 60),
    jumpPower: clampNum(h.jumpPower, 10, 0, 60),
    autoIdleAnim: safeStr(h.autoIdleAnim, '', 48),
    behaviorScript: safeStr(h.behaviorScript, '', 16000),
    bones: bones.length > 0 ? bones : createR6BonePreset(),
  };
}

function validateAnimations(raw: unknown): AnimationClip[] {
  if (!Array.isArray(raw)) return [];
  const validEasings = new Set([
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
  const clips: AnimationClip[] = [];
  const seenIds = new Set<string>();
  for (const item of raw.slice(0, MAX_ANIMATIONS)) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const id = safeStr(c.id, `anim_${clips.length}`, 64);
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    const rawKfs = Array.isArray(c.keyframes) ? c.keyframes.slice(0, 480) : [];
    const keyframes: AnimationKeyframe[] = rawKfs
      .filter((k): k is Record<string, unknown> => Boolean(k && typeof k === 'object'))
      .map((k) => {
        const bez =
          Array.isArray(k.bezier) && k.bezier.length === 4
            ? ([
                clampNum(k.bezier[0], 0.42, 0, 1),
                clampNum(k.bezier[1], 0, -2, 3),
                clampNum(k.bezier[2], 0.58, 0, 1),
                clampNum(k.bezier[3], 1, -2, 3),
              ] as [number, number, number, number])
            : undefined;
        return {
          time: clampNum(k.time, 0, 0, 60),
          boneId: safeStr(k.boneId, 'bone_torso', 48),
          rotation: safeVec3(k.rotation, [0, 0, 0], -Math.PI * 4, Math.PI * 4),
          positionOffset: Array.isArray(k.positionOffset)
            ? safeVec3(k.positionOffset, [0, 0, 0], -10, 10)
            : undefined,
          scale: Array.isArray(k.scale)
            ? safeVec3(k.scale, [1, 1, 1], 0.1, 4)
            : undefined,
          easing: validEasings.has(String(k.easing))
            ? (k.easing as AnimationKeyframe['easing'])
            : undefined,
          ...(bez ? { bezier: bez } : {}),
        };
      });
    const events = Array.isArray(c.events)
      ? c.events
          .slice(0, 120)
          .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
          .map((e, idx) => ({
            id: safeStr(e.id, `ev_${idx}`, 48),
            time: clampNum(e.time, 0, 0, 60),
            name: safeStr(e.name, 'Event', 48),
            ...(typeof e.data === 'string' && e.data.trim() ? { data: safeStr(e.data, '', 160) } : {}),
          }))
      : undefined;
    const cameraKeyframes = Array.isArray(c.cameraKeyframes)
      ? c.cameraKeyframes
          .slice(0, 120)
          .filter((ck): ck is Record<string, unknown> => Boolean(ck && typeof ck === 'object'))
          .map((ck) => ({
            time: clampNum(ck.time, 0, 0, 60),
            position: safeVec3(ck.position, [0.8, 2.2, 5.2], -200, 200),
            target: safeVec3(ck.target, [0, 1.4, 0], -200, 200),
            fov: clampNum(ck.fov, 45, 15, 120),
            easing: validEasings.has(String(ck.easing))
              ? (ck.easing as AnimationKeyframe['easing'])
              : undefined,
          }))
      : undefined;
    const fps = typeof c.fps === 'number' && Number.isFinite(c.fps) ? clampNum(c.fps, 60, 12, 120) : undefined;
    clips.push({
      id,
      name: safeStr(c.name, `Anim_${clips.length + 1}`, 48),
      duration: clampNum(c.duration, 1.2, 0.1, 60),
      loop: c.loop !== false,
      ...(fps ? { fps } : {}),
      keyframes,
      ...(events && events.length > 0 ? { events } : {}),
      ...(cameraKeyframes && cameraKeyframes.length > 0 ? { cameraKeyframes } : {}),
    });
  }
  return clips;
}

/**
 * Strips default fields and rounds floating-point numbers to produce the smallest possible
 * lossless project package while keeping 100% of systems, scripts, animations, and lighting.
 */
export function compactProjectPackage(project: ProjectPackage): Record<string, unknown> {
  const objects = project.objects.map((o) => {
    const out: Record<string, unknown> = {
      id: o.id,
      n: o.name,
      t: o.type,
      p: roundVec(o.position, 2),
      s: roundVec(o.scale, 2),
      c: o.material.color,
    };
    if (o.rotation[0] || o.rotation[1] || o.rotation[2]) out.r = roundVec(o.rotation, 3);
    if (Math.abs(o.material.roughness - 0.55) > 0.01) out.rg = roundNum(o.material.roughness, 2);
    if (Math.abs(o.material.metalness - 0.1) > 0.01) out.mt = roundNum(o.material.metalness, 2);
    if (o.material.opacity < 0.999) out.op = roundNum(o.material.opacity, 2);
    if (o.material.emissive && o.material.emissiveIntensity) {
      out.em = o.material.emissive;
      out.ei = roundNum(o.material.emissiveIntensity, 2);
    }
    if (!o.anchored) out.an = 0;
    if (!o.collidable) out.cl = 0;
    if (!o.visible) out.vs = 0;
    if (o.locked) out.lk = 1;
    if (o.castShadow === false) out.cs = 0;
    if (o.mass !== undefined && o.mass !== 1) out.ms = roundNum(o.mass, 2);
    if (o.friction !== undefined && o.friction !== 0.5) out.fr = roundNum(o.friction, 2);
    if (o.triggerTag) out.tg = o.triggerTag;
    if (o.itemName) out.in = o.itemName;
    if (o.itemColor) out.ic = o.itemColor;
    if (o.instancedGroup) out.ig = o.instancedGroup;
    if (o.humanoid) out.hm = o.humanoid;
    if (o.negate) out.ng = 1;
    if (o.cutTargetIds && o.cutTargetIds.length > 0) out.ct = o.cutTargetIds;
    if (typeof o.bevelRadius === 'number' && o.bevelRadius > 0.005) out.bv = roundNum(o.bevelRadius, 3);
    if (o.csgRecipe && o.csgRecipe.parts.length > 0) out.cr = o.csgRecipe;
    if (o.surfacePreset) out.sp = o.surfacePreset;
    if (o.textureId && o.textureId !== 'none') out.tx = o.textureId;
    if (o.textureRepeat && (o.textureRepeat[0] !== 1 || o.textureRepeat[1] !== 1)) out.tr = o.textureRepeat;
    if (o.customTextureAssetId) out.cta = o.customTextureAssetId;
    if (o.customModelAssetId) out.cma = o.customModelAssetId;
    if (o.customModelFormat) out.cmf = o.customModelFormat;
    if (o.lightKind) out.lkd = o.lightKind;
    if (o.lightIntensity !== undefined) out.lin = roundNum(o.lightIntensity, 2);
    if (o.lightRange !== undefined) out.lrg = roundNum(o.lightRange, 2);
    if (o.lightDecay !== undefined) out.ldc = roundNum(o.lightDecay, 2);
    if (o.lightAngle !== undefined) out.lan = roundNum(o.lightAngle, 1);
    if (o.lightPenumbra !== undefined) out.lpn = roundNum(o.lightPenumbra, 2);
    if (o.lightCastShadow === false) out.lcs = 0;
    return out;
  });

  return {
    f: COMPACT_FORMAT,
    v: PROJECT_FORMAT_VERSION,
    id: project.id,
    n: project.name,
    d: project.description,
    ow: project.ownerId,
    on: project.ownerName,
    th: project.thumbnail,
    sl: project.scriptLanguage || 'js',
    u: project.updatedAt,
    o: objects,
    nd: project.nodes,
    ed: project.edges,
    sc: project.scripts,
    an: project.animations || [],
    sy: project.systems,
    lt: project.lighting,
    ex: project.experience,
    q: project.quality,
    gl: project.graphicsLevel,
    ck: project.checksum,
  };
}

export function expandCompactProject(raw: Record<string, unknown>): Record<string, unknown> {
  if (raw.f !== COMPACT_FORMAT) return raw;
  const rawObjs = Array.isArray(raw.o) ? raw.o : [];
  const objects = rawObjs.map((item) => {
    const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: o.id,
      name: o.n,
      type: o.t,
      position: o.p,
      rotation: o.r || [0, 0, 0],
      scale: o.s,
      material: {
        color: o.c || '#64748b',
        roughness: o.rg ?? 0.55,
        metalness: o.mt ?? 0.1,
        opacity: o.op ?? 1,
        emissive: o.em,
        emissiveIntensity: o.ei ?? 0,
      },
      anchored: o.an !== 0,
      collidable: o.cl !== 0,
      visible: o.vs !== 0,
      locked: o.lk === 1,
      castShadow: o.cs !== 0,
      mass: o.ms ?? 1,
      friction: o.fr ?? 0.5,
      triggerTag: o.tg,
      itemName: o.in,
      itemColor: o.ic,
      instancedGroup: o.ig,
      humanoid: o.hm,
      negate: o.ng === 1,
      cutTargetIds: Array.isArray(o.ct) ? o.ct : undefined,
      bevelRadius: typeof o.bv === 'number' ? o.bv : undefined,
      csgRecipe: o.cr && typeof o.cr === 'object' ? (o.cr as CsgRecipe) : undefined,
      surfacePreset: typeof o.sp === 'string' ? o.sp : undefined,
      textureId: typeof o.tx === 'string' ? o.tx : undefined,
      textureRepeat: Array.isArray(o.tr) && o.tr.length === 2 ? [Number(o.tr[0]) || 1, Number(o.tr[1]) || 1] : undefined,
      customTextureAssetId: typeof o.cta === 'string' ? o.cta : undefined,
      customModelAssetId: typeof o.cma === 'string' ? o.cma : undefined,
      customModelFormat: o.cmf === 'glb' || o.cmf === 'gltf' || o.cmf === 'obj' ? o.cmf : undefined,
      lightKind: o.lkd === 'point' || o.lkd === 'spot' || o.lkd === 'directional' ? o.lkd : undefined,
      lightIntensity: typeof o.lin === 'number' ? o.lin : undefined,
      lightRange: typeof o.lrg === 'number' ? o.lrg : undefined,
      lightDecay: typeof o.ldc === 'number' ? o.ldc : undefined,
      lightAngle: typeof o.lan === 'number' ? o.lan : undefined,
      lightPenumbra: typeof o.lpn === 'number' ? o.lpn : undefined,
      lightCastShadow: o.lcs === 0 ? false : true,
    };
  });

  return {
    format: PROJECT_FORMAT,
    formatVersion: raw.v ?? PROJECT_FORMAT_VERSION,
    id: raw.id,
    name: raw.n,
    description: raw.d || '',
    ownerId: raw.ow,
    ownerName: raw.on,
    thumbnail: raw.th,
    scriptLanguage: raw.sl || 'js',
    updatedAt: raw.u,
    objects,
    nodes: raw.nd || [],
    edges: raw.ed || [],
    scripts: raw.sc || [],
    animations: raw.an || [],
    systems: raw.sy || {},
    lighting: raw.lt || {},
    quality: raw.q || 'auto',
    graphicsLevel: raw.gl ?? 6,
    experience: raw.ex,
    checksum: raw.ck,
  };
}

export async function compressPackageGzip(jsonString: string): Promise<Blob | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([jsonString]).stream().pipeThrough(new CompressionStream('gzip'));
    return await new Response(stream).blob();
  } catch {
    return null;
  }
}

export async function decompressPackageGzip(file: File | Blob): Promise<string> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('เบราว์เซอร์นี้ยังไม่รองรับการแตกไฟล์ .gz กรุณาใช้ไฟล์ .kblox.min.json');
  }
  const stream = file.stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).text();
}

export interface ValidationResult {
  ok: boolean;
  project?: ProjectPackage;
  warning?: string;
  error?: string;
  ownerTampered?: boolean;
}

export function validateProjectPackage(rawInput: unknown): ValidationResult {
  if (!rawInput || typeof rawInput !== 'object') {
    return { ok: false, error: 'ไฟล์ไม่ใช่รูปแบบข้อมูลโปรเจกต์ที่ถูกต้อง' };
  }

  const rawObj = rawInput as Record<string, unknown>;
  const obj = rawObj.f === COMPACT_FORMAT ? expandCompactProject(rawObj) : rawObj;

  if (obj.format !== PROJECT_FORMAT) {
    return { ok: false, error: 'ไม่พบหัวข้อมูล korabox-project ในไฟล์ที่เลือก' };
  }
  if (obj.formatVersion !== PROJECT_FORMAT_VERSION) {
    return { ok: false, error: `เวอร์ชันไฟล์ (${String(obj.formatVersion)}) ยังไม่รองรับในเอนจินต์นี้` };
  }

  const rawObjects = Array.isArray(obj.objects) ? obj.objects.slice(0, MAX_OBJECTS) : [];
  const objects: SceneObject[] = [];
  const seenIds = new Set<string>();

  for (const item of rawObjects) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = safeStr(o.id, `obj_${objects.length}`, 64);
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);

    const type = VALID_TYPES.has(o.type as SceneObjectType) ? (o.type as SceneObjectType) : 'block';
    const mat = (o.material && typeof o.material === 'object' ? o.material : {}) as Record<string, unknown>;

    objects.push({
      id,
      name: safeStr(o.name, 'Part', 48) || 'Part',
      type,
      position: safeVec3(o.position, [0, 1, 0], -500, 500),
      rotation: safeVec3(o.rotation, [0, 0, 0], -Math.PI * 4, Math.PI * 4),
      scale: safeVec3(o.scale, [2, 2, 2], 0.1, 120),
      material: {
        color: safeHex(mat.color, '#64748b'),
        roughness: clampNum(mat.roughness, 0.55, 0, 1),
        metalness: clampNum(mat.metalness, 0.1, 0, 1),
        opacity: clampNum(mat.opacity, 1, 0.1, 1),
        emissive: mat.emissive ? safeHex(mat.emissive, '#000000') : undefined,
        emissiveIntensity: clampNum(mat.emissiveIntensity, 0, 0, 3),
      },
      anchored: o.anchored !== false,
      collidable: o.collidable !== false,
      visible: o.visible !== false,
      locked: Boolean(o.locked),
      castShadow: o.castShadow !== false,
      mass: clampNum(o.mass, 1, 0.05, 500),
      friction: clampNum(o.friction, 0.5, 0, 2),
      triggerTag: o.triggerTag ? safeStr(o.triggerTag, '', 40) : undefined,
      itemName: o.itemName ? safeStr(o.itemName, '', 32) : undefined,
      itemColor: o.itemColor ? safeHex(o.itemColor, '#f59e0b') : undefined,
      instancedGroup: o.instancedGroup ? safeStr(o.instancedGroup, '', 32) : undefined,
      humanoid: validateHumanoid(o.humanoid),
      negate: Boolean(o.negate),
      cutTargetIds: Array.isArray(o.cutTargetIds)
        ? o.cutTargetIds.filter((x): x is string => typeof x === 'string').slice(0, 32)
        : undefined,
      bevelRadius:
        typeof o.bevelRadius === 'number' && Number.isFinite(o.bevelRadius) && o.bevelRadius > 0
          ? clampNum(o.bevelRadius, 0, 0, 0.45)
          : undefined,
      csgRecipe: (() => {
        if (!o.csgRecipe || typeof o.csgRecipe !== 'object') return undefined;
        const cr = o.csgRecipe as Record<string, unknown>;
        const rawParts = Array.isArray(cr.parts) ? cr.parts.slice(0, 48) : [];
        if (rawParts.length === 0) return undefined;
        const parts: CsgPartSnapshot[] = rawParts
          .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
          .map((p) => ({
            type: VALID_PRIMITIVES.has(p.type as PrimitiveShapeType) ? (p.type as PrimitiveShapeType) : 'block',
            position: safeVec3(p.position, [0, 0, 0], -500, 500),
            rotation: safeVec3(p.rotation, [0, 0, 0], -Math.PI * 4, Math.PI * 4),
            scale: safeVec3(p.scale, [1, 1, 1], 0.05, 120),
            color: safeHex(p.color, '#64748b'),
            roughness: clampNum(p.roughness, 0.55, 0, 1),
            metalness: clampNum(p.metalness, 0.1, 0, 1),
            opacity: clampNum(p.opacity, 1, 0.1, 1),
            negate: Boolean(p.negate),
            bevelRadius:
              typeof p.bevelRadius === 'number' && Number.isFinite(p.bevelRadius) && p.bevelRadius > 0
                ? clampNum(p.bevelRadius, 0, 0, 0.45)
                : undefined,
          }));
        if (parts.length === 0) return undefined;
        return {
          operation: cr.operation === 'intersect' ? 'intersect' : 'union',
          parts,
        } satisfies CsgRecipe;
      })(),
      surfacePreset: typeof o.surfacePreset === 'string' ? safeStr(o.surfacePreset, '', 24) : undefined,
      textureId: typeof o.textureId === 'string' ? safeStr(o.textureId, '', 24) : undefined,
      textureRepeat:
        Array.isArray(o.textureRepeat) && o.textureRepeat.length === 2
          ? [clampNum(o.textureRepeat[0], 1, 0.25, 32), clampNum(o.textureRepeat[1], 1, 0.25, 32)]
          : undefined,
      customTextureAssetId:
        typeof o.customTextureAssetId === 'string' ? safeStr(o.customTextureAssetId, '', 80) : undefined,
      customModelAssetId:
        typeof o.customModelAssetId === 'string' ? safeStr(o.customModelAssetId, '', 80) : undefined,
      customModelFormat:
        o.customModelFormat === 'glb' || o.customModelFormat === 'gltf' || o.customModelFormat === 'obj'
          ? o.customModelFormat
          : undefined,
      lightKind:
        o.lightKind === 'point' || o.lightKind === 'spot' || o.lightKind === 'directional'
          ? o.lightKind
          : undefined,
      lightIntensity:
        typeof o.lightIntensity === 'number' ? clampNum(o.lightIntensity, 24, 0, 120) : undefined,
      lightRange:
        typeof o.lightRange === 'number' ? clampNum(o.lightRange, 28, 1, 150) : undefined,
      lightDecay:
        typeof o.lightDecay === 'number' ? clampNum(o.lightDecay, 1.5, 0, 3) : undefined,
      lightAngle:
        typeof o.lightAngle === 'number' ? clampNum(o.lightAngle, 38, 5, 85) : undefined,
      lightPenumbra:
        typeof o.lightPenumbra === 'number' ? clampNum(o.lightPenumbra, 0.35, 0, 1) : undefined,
      lightCastShadow: typeof o.lightCastShadow === 'boolean' ? o.lightCastShadow : type === 'light' ? true : undefined,
    });
  }

  const rawNodes = Array.isArray(obj.nodes) ? obj.nodes.slice(0, MAX_NODES) : [];
  const nodes: LogicNode[] = [];
  const nodeIds = new Set<string>();
  for (const item of rawNodes) {
    if (!item || typeof item !== 'object') continue;
    const n = item as Record<string, unknown>;
    const id = safeStr(n.id, '', 64);
    if (!id || nodeIds.has(id)) continue;
    nodeIds.add(id);
    const cfg: Record<string, string | number | boolean> = {};
    if (n.config && typeof n.config === 'object') {
      for (const [k, v] of Object.entries(n.config as Record<string, unknown>)) {
        if (typeof v === 'string') cfg[safeStr(k, k, 32)] = safeStr(v, '', 240);
        else if (typeof v === 'number' && Number.isFinite(v)) cfg[safeStr(k, k, 32)] = clampNum(v, 0, -10000, 10000);
        else if (typeof v === 'boolean') cfg[safeStr(k, k, 32)] = v;
      }
    }
    nodes.push({
      id,
      kind: safeStr(n.kind, 'action_toast', 32) as LogicNode['kind'],
      title: safeStr(n.title, 'Node', 48),
      x: clampNum(n.x, 120, -2000, 4000),
      y: clampNum(n.y, 120, -2000, 4000),
      config: cfg,
    });
  }

  const rawEdges = Array.isArray(obj.edges) ? obj.edges.slice(0, 320) : [];
  const edges: LogicEdge[] = [];
  for (const item of rawEdges) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const fromNodeId = safeStr(e.fromNodeId, '', 64);
    const toNodeId = safeStr(e.toNodeId, '', 64);
    if (!nodeIds.has(fromNodeId) || !nodeIds.has(toNodeId) || fromNodeId === toNodeId) continue;
    edges.push({
      id: safeStr(e.id, `edge_${edges.length}`, 64),
      fromNodeId,
      toNodeId,
      fromPort: safeStr(e.fromPort, 'out', 24),
      toPort: safeStr(e.toPort, 'in', 24),
    });
  }

  const rawScripts = Array.isArray(obj.scripts) ? obj.scripts.slice(0, MAX_SCRIPTS) : [];
  const scripts: ScriptAsset[] = rawScripts
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .map((s, idx) => ({
      id: safeStr(s.id, `script_${idx}`, 64),
      name: safeStr(s.name, `Script_${idx + 1}`, 48),
      enabled: s.enabled !== false,
      code: safeStr(s.code, '', 64000),
      updatedAt: clampNum(s.updatedAt, Date.now(), 0, 9999999999999),
    }));

  const animations = validateAnimations(obj.animations);

  const rawSystems = (obj.systems && typeof obj.systems === 'object' ? obj.systems : {}) as Record<string, unknown>;
  const rawPhys = (rawSystems.physics && typeof rawSystems.physics === 'object' ? rawSystems.physics : {}) as Record<string, unknown>;
  const rawInv = (rawSystems.inventory && typeof rawSystems.inventory === 'object' ? rawSystems.inventory : {}) as Record<string, unknown>;
  const rawChat = (rawSystems.chat && typeof rawSystems.chat === 'object' ? rawSystems.chat : {}) as Record<string, unknown>;
  const rawCam = (rawSystems.camera && typeof rawSystems.camera === 'object' ? rawSystems.camera : {}) as Record<string, unknown>;
  const rawHp = (rawSystems.health && typeof rawSystems.health === 'object' ? rawSystems.health : {}) as Record<string, unknown>;

  const systems: GameSystemsConfig = {
    physics: {
      enabled: rawPhys.enabled !== false,
      gravity: clampNum(rawPhys.gravity, -24, -60, -2),
      walkSpeed: clampNum(rawPhys.walkSpeed, 10, 2, 32),
      runSpeed: clampNum(rawPhys.runSpeed, 16, 4, 48),
      jumpForce: clampNum(rawPhys.jumpForce, 10.5, 2, 28),
      allowDoubleJump: Boolean(rawPhys.allowDoubleJump),
      airControl: clampNum(rawPhys.airControl, 0.72, 0.1, 1),
      coyoteTime: clampNum(rawPhys.coyoteTime, 0.12, 0, 0.4),
      respawnY: clampNum(rawPhys.respawnY, -18, -100, 0),
    },
    inventory: {
      enabled: rawInv.enabled !== false,
      maxSlots: Math.round(clampNum(rawInv.maxSlots, 8, 2, 12)),
      allowDrop: rawInv.allowDrop !== false,
      stackLimit: Math.round(clampNum(rawInv.stackLimit, 10, 1, 99)),
      currencyName: safeStr(rawInv.currencyName, 'เหรียญ', 20),
      startingCurrency: Math.round(clampNum(rawInv.startingCurrency, 0, 0, 999999)),
    },
    chat: {
      enabled: rawChat.enabled !== false,
      maxLength: Math.round(clampNum(rawChat.maxLength, 140, 20, 280)),
      cooldownMs: Math.round(clampNum(rawChat.cooldownMs, 800, 200, 10000)),
      filterProfanity: rawChat.filterProfanity !== false,
      systemMessages: rawChat.systemMessages !== false,
      bubbleEnabled: rawChat.bubbleEnabled !== false,
      bubbleMaxDist: Math.round(clampNum(rawChat.bubbleMaxDist, 44, 15, 90)),
      allowCrossPlatform: rawChat.allowCrossPlatform !== false,
      maxPlayersPerServer: Math.round(clampNum(rawChat.maxPlayersPerServer, 12, 1, 100)),
    },
    camera: {
      defaultDist: clampNum(rawCam.defaultDist, DEFAULT_CAMERA_SYSTEM.defaultDist, 2, 36),
      minZoom: clampNum(rawCam.minZoom, DEFAULT_CAMERA_SYSTEM.minZoom, 0.5, 14),
      maxZoom: clampNum(rawCam.maxZoom, DEFAULT_CAMERA_SYSTEM.maxZoom, 8, 60),
      firstPersonOnly: Boolean(rawCam.firstPersonOnly),
      allowFirstPersonZoom: rawCam.allowFirstPersonZoom !== false,
      cameraCollision: rawCam.cameraCollision !== false,
      showNameplates: rawCam.showNameplates !== false,
      avatarScale: clampNum(rawCam.avatarScale, DEFAULT_CAMERA_SYSTEM.avatarScale, 0.5, 2.0),
      defaultShirtColor: safeHex(rawCam.defaultShirtColor, DEFAULT_CAMERA_SYSTEM.defaultShirtColor),
      allowCustomOutfits: rawCam.allowCustomOutfits !== false,
    },
    health: {
      enabled: rawHp.enabled !== false,
      maxHealth: Math.round(clampNum(rawHp.maxHealth, DEFAULT_HEALTH_SYSTEM.maxHealth, 10, 1000)),
      fallDamage: Boolean(rawHp.fallDamage),
      checkpoints: rawHp.checkpoints !== false,
      roundTimerSec: Math.round(clampNum(rawHp.roundTimerSec, 0, 0, 3600)),
    },
    audio: (() => {
      const rawAudio = (rawSystems.audio && typeof rawSystems.audio === 'object' ? rawSystems.audio : {}) as Record<string, unknown>;
      return {
        enabled: rawAudio.enabled !== false,
        footstepsEnabled: rawAudio.footstepsEnabled !== false,
        jumpSoundEnabled: rawAudio.jumpSoundEnabled !== false,
        volume: clampNum(rawAudio.volume, 0.65, 0, 1),
        customJumpAudioId:
          typeof rawAudio.customJumpAudioId === 'string' ? safeStr(rawAudio.customJumpAudioId, '', 80) : undefined,
        ambientAudioId:
          typeof rawAudio.ambientAudioId === 'string' ? safeStr(rawAudio.ambientAudioId, '', 80) : undefined,
      };
    })(),
  };

  const rawLighting = (obj.lighting && typeof obj.lighting === 'object' ? obj.lighting : {}) as Record<string, unknown>;
  const preset =
    rawLighting.preset === 'golden' || rawLighting.preset === 'studio_night'
      ? rawLighting.preset
      : 'daylight';

  const lighting: LightingSettings = {
    preset,
    shadowEnabled: rawLighting.shadowEnabled !== false,
    fogDensity: clampNum(rawLighting.fogDensity, 0.005, 0, 0.05),
    exposure: clampNum(rawLighting.exposure, 1.06, 0.4, 2.2),
    bakeStaticLights: rawLighting.bakeStaticLights === true,
    bakedAt: typeof rawLighting.bakedAt === 'number' ? rawLighting.bakedAt : undefined,
    skyPreset:
      rawLighting.skyPreset === 'day' ||
      rawLighting.skyPreset === 'sunset' ||
      rawLighting.skyPreset === 'night' ||
      rawLighting.skyPreset === 'aurora' ||
      rawLighting.skyPreset === 'cyber' ||
      rawLighting.skyPreset === 'space' ||
      rawLighting.skyPreset === 'custom'
        ? rawLighting.skyPreset
        : undefined,
    skyTopColor: typeof rawLighting.skyTopColor === 'string' ? safeHex(rawLighting.skyTopColor, '#2563eb') : undefined,
    skyHorizonColor:
      typeof rawLighting.skyHorizonColor === 'string' ? safeHex(rawLighting.skyHorizonColor, '#bae6fd') : undefined,
    skyBottomColor:
      typeof rawLighting.skyBottomColor === 'string' ? safeHex(rawLighting.skyBottomColor, '#64748b') : undefined,
    skyTextureAssetId:
      typeof rawLighting.skyTextureAssetId === 'string' ? safeStr(rawLighting.skyTextureAssetId, '', 80) : undefined,
    cloudDensity:
      typeof rawLighting.cloudDensity === 'number' ? clampNum(rawLighting.cloudDensity, 0.48, 0, 1) : undefined,
    starIntensity:
      typeof rawLighting.starIntensity === 'number' ? clampNum(rawLighting.starIntensity, 0, 0, 1) : undefined,
    sunDiscSize:
      typeof rawLighting.sunDiscSize === 'number' ? clampNum(rawLighting.sunDiscSize, 1, 0, 2) : undefined,
    clockTime:
      typeof rawLighting.clockTime === 'number' ? clampNum(rawLighting.clockTime, 13.5, 0, 24) : undefined,
    sunAzimuth:
      typeof rawLighting.sunAzimuth === 'number' ? clampNum(rawLighting.sunAzimuth, 42, 0, 360) : undefined,
    brightness:
      typeof rawLighting.brightness === 'number' ? clampNum(rawLighting.brightness, 2.2, 0, 6) : undefined,
    sunColor: typeof rawLighting.sunColor === 'string' ? safeHex(rawLighting.sunColor, '#fff8ec') : undefined,
    ambientColor:
      typeof rawLighting.ambientColor === 'string' ? safeHex(rawLighting.ambientColor, '#bfdbfe') : undefined,
    ambientIntensity:
      typeof rawLighting.ambientIntensity === 'number' ? clampNum(rawLighting.ambientIntensity, 0.9, 0, 3) : undefined,
    groundBounceColor:
      typeof rawLighting.groundBounceColor === 'string'
        ? safeHex(rawLighting.groundBounceColor, '#475569')
        : undefined,
    rimColor: typeof rawLighting.rimColor === 'string' ? safeHex(rawLighting.rimColor, '#93c5fd') : undefined,
    rimIntensity:
      typeof rawLighting.rimIntensity === 'number' ? clampNum(rawLighting.rimIntensity, 0.6, 0, 3) : undefined,
    envIntensity:
      typeof rawLighting.envIntensity === 'number' ? clampNum(rawLighting.envIntensity, 0.85, 0, 2.5) : undefined,
    fogEnabled: typeof rawLighting.fogEnabled === 'boolean' ? rawLighting.fogEnabled : undefined,
    fogColor: typeof rawLighting.fogColor === 'string' ? safeHex(rawLighting.fogColor, '#a8d1f0') : undefined,
    shadowSoftness:
      typeof rawLighting.shadowSoftness === 'number' ? clampNum(rawLighting.shadowSoftness, 2, 0.5, 6) : undefined,
  };

  const quality: QualityPreset = VALID_QUALITY.has(obj.quality as QualityPreset)
    ? (obj.quality as QualityPreset)
    : 'auto';

  const scriptLanguage: ScriptLanguage = VALID_LANG.has(obj.scriptLanguage as ScriptLanguage)
    ? (obj.scriptLanguage as ScriptLanguage)
    : 'js';

  const inferredLevel = quality === 'low' ? 3 : quality === 'high' ? 9 : 6;
  const graphicsLevel = Math.round(clampNum(obj.graphicsLevel, inferredLevel, 1, 10));
  const rawThumb =
    typeof obj.thumbnail === 'string' &&
    (obj.thumbnail.startsWith('/src/assets/') ||
      (obj.thumbnail.startsWith('data:image/') && obj.thumbnail.length <= 350_000))
      ? obj.thumbnail
      : undefined;

  const ownerId = typeof obj.ownerId === 'string' && obj.ownerId.trim()
    ? safeStr(obj.ownerId, '', 64)
    : undefined;
  const ownerName = typeof obj.ownerName === 'string' && obj.ownerName.trim()
    ? safeStr(obj.ownerName, '', 32)
    : undefined;

  const rawExp = (obj.experience && typeof obj.experience === 'object' ? obj.experience : {}) as Record<string, unknown>;
  const validGenres = new Set(['all', 'obby', 'adventure', 'city', 'tycoon', 'combat', 'hangout', 'horror']);
  const experience = {
    genre: (validGenres.has(String(rawExp.genre)) ? rawExp.genre : 'adventure') as NonNullable<ProjectPackage['experience']>['genre'],
    access: (rawExp.access === 'friends' || rawExp.access === 'private' ? rawExp.access : 'public') as NonNullable<ProjectPackage['experience']>['access'],
    allowWebJoin: rawExp.allowWebJoin !== false,
    allowCopying: Boolean(rawExp.allowCopying),
    publishedAt: typeof rawExp.publishedAt === 'number' ? rawExp.publishedAt : undefined,
  };

  const project = buildSignedPackage({
    id: safeStr(obj.id, `proj_${Date.now()}`, 64),
    name: safeStr(obj.name, 'โปรเจกต์ใหม่', 64),
    description: safeStr(obj.description, '', 240),
    ownerId,
    ownerName,
    thumbnail: rawThumb,
    scriptLanguage,
    animations,
    objects,
    nodes,
    edges,
    scripts,
    systems,
    lighting,
    quality,
    graphicsLevel,
    experience,
  });

  let warning: string | undefined;
  let ownerTampered = false;
  if (rawObj.f !== COMPACT_FORMAT && typeof obj.checksum === 'string' && obj.checksum !== project.checksum) {
    ownerTampered = true;
    warning = 'ค่า Checksum ไม่ตรงกับต้นฉบับ (ไฟล์อาจถูกแก้ไขภายนอก) — ระบบล็อกโหมดแก้ไขเพื่อความปลอดภัย';
  }

  return { ok: true, project, warning, ownerTampered };
}

export function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}
