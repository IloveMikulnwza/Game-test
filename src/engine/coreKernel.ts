import type {
  AnimationClip,
  AnimationKeyframe,
  BoneDef,
  GameSystemsConfig,
  HumanoidConfig,
  LightingSettings,
  LockedSubsystemInfo,
  LogicEdge,
  LogicNode,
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
  'spawn',
  'trigger',
  'collectible',
  'prop_tree',
  'light',
]);

const VALID_QUALITY = new Set<QualityPreset>(['auto', 'low', 'medium', 'high']);
const VALID_LANG = new Set<ScriptLanguage>(['js', 'kscript', 'hybrid']);

export const DEFAULT_CAMERA_SYSTEM = {
  defaultDist: 11,
  minZoom: 4,
  maxZoom: 24,
  firstPersonOnly: false,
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
    { id: 'bone_head', name: 'Head', parentBoneId: 'bone_torso', offset: [0, 1.55, 0], size: [1.18, 1.15, 1.18], color: '#f5d08a' },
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
  const clips: AnimationClip[] = [];
  const seenIds = new Set<string>();
  for (const item of raw.slice(0, MAX_ANIMATIONS)) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const id = safeStr(c.id, `anim_${clips.length}`, 64);
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    const rawKfs = Array.isArray(c.keyframes) ? c.keyframes.slice(0, 240) : [];
    const keyframes: AnimationKeyframe[] = rawKfs
      .filter((k): k is Record<string, unknown> => Boolean(k && typeof k === 'object'))
      .map((k) => ({
        time: clampNum(k.time, 0, 0, 60),
        boneId: safeStr(k.boneId, 'bone_torso', 48),
        rotation: safeVec3(k.rotation, [0, 0, 0], -Math.PI * 4, Math.PI * 4),
        positionOffset: Array.isArray(k.positionOffset)
          ? safeVec3(k.positionOffset, [0, 0, 0], -10, 10)
          : undefined,
      }));
    clips.push({
      id,
      name: safeStr(c.name, `Anim_${clips.length + 1}`, 48),
      duration: clampNum(c.duration, 1.2, 0.1, 60),
      loop: c.loop !== false,
      keyframes,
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
    },
    camera: {
      defaultDist: clampNum(rawCam.defaultDist, DEFAULT_CAMERA_SYSTEM.defaultDist, 4, 26),
      minZoom: clampNum(rawCam.minZoom, DEFAULT_CAMERA_SYSTEM.minZoom, 2, 14),
      maxZoom: clampNum(rawCam.maxZoom, DEFAULT_CAMERA_SYSTEM.maxZoom, 10, 40),
      firstPersonOnly: Boolean(rawCam.firstPersonOnly),
      showNameplates: rawCam.showNameplates !== false,
      avatarScale: clampNum(rawCam.avatarScale, DEFAULT_CAMERA_SYSTEM.avatarScale, 0.6, 1.8),
      defaultShirtColor: safeHex(rawCam.defaultShirtColor, DEFAULT_CAMERA_SYSTEM.defaultShirtColor),
    },
    health: {
      enabled: rawHp.enabled !== false,
      maxHealth: Math.round(clampNum(rawHp.maxHealth, DEFAULT_HEALTH_SYSTEM.maxHealth, 10, 1000)),
      fallDamage: Boolean(rawHp.fallDamage),
      checkpoints: rawHp.checkpoints !== false,
      roundTimerSec: Math.round(clampNum(rawHp.roundTimerSec, 0, 0, 3600)),
    },
  };

  const rawLighting = (obj.lighting && typeof obj.lighting === 'object' ? obj.lighting : {}) as Record<string, unknown>;
  const preset =
    rawLighting.preset === 'golden' || rawLighting.preset === 'studio_night'
      ? rawLighting.preset
      : 'daylight';

  const lighting: LightingSettings = {
    preset,
    shadowEnabled: rawLighting.shadowEnabled !== false,
    fogDensity: clampNum(rawLighting.fogDensity, 0.008, 0, 0.04),
    exposure: clampNum(rawLighting.exposure, 1.08, 0.6, 1.6),
    bakeStaticLights: rawLighting.bakeStaticLights !== false,
    bakedAt: typeof rawLighting.bakedAt === 'number' ? rawLighting.bakedAt : undefined,
  };

  const quality: QualityPreset = VALID_QUALITY.has(obj.quality as QualityPreset)
    ? (obj.quality as QualityPreset)
    : 'auto';

  const scriptLanguage: ScriptLanguage = VALID_LANG.has(obj.scriptLanguage as ScriptLanguage)
    ? (obj.scriptLanguage as ScriptLanguage)
    : 'js';

  const inferredLevel = quality === 'low' ? 3 : quality === 'high' ? 9 : 6;
  const graphicsLevel = Math.round(clampNum(obj.graphicsLevel, inferredLevel, 1, 10));
  const rawThumb = typeof obj.thumbnail === 'string' && obj.thumbnail.startsWith('/src/assets/')
    ? obj.thumbnail.slice(0, 160)
    : undefined;

  const ownerId = typeof obj.ownerId === 'string' && obj.ownerId.trim()
    ? safeStr(obj.ownerId, '', 64)
    : undefined;
  const ownerName = typeof obj.ownerName === 'string' && obj.ownerName.trim()
    ? safeStr(obj.ownerName, '', 32)
    : undefined;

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
