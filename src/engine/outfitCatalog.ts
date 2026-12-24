import type {
  AnimationEasing,
  AvatarOutfitConfig,
  ClothingFaceKey,
  ClothingFitConfig,
  CommunityOutfitRecord,
  Custom3DPieceConfig,
  DetailedPants2D,
  DetailedShirt2D,
  FaceTextureMap,
  OutfitAttachBone,
  SceneObject,
  StudioOutfitPartSpec,
  StudioSavedOutfitModel,
} from './types.ts';

export const DEFAULT_OUTFIT: AvatarOutfitConfig = {
  id: 'starter_classic',
  name: 'R6 คลาสสิก (2D)',
  skinColor: '#c9cdd3',
  shirtPattern: 'solid',
  shirtColor: '#c9cdd3',
  pantsPattern: 'solid',
  pantsColor: '#c9cdd3',
  shirt3d: 'none',
  shirt3dColor: '#1e293b',
  pants3d: 'none',
  pants3dColor: '#0f172a',
  custom3dPieces: [],
  faceStyle: 'classic',
  hatType: 'none',
  hatColor: '#1e293b',
  torsoAccessory: 'none',
  torsoAccessoryColor: '#ef4444',
  backAccessory: 'none',
  backColor: '#ef4444',
  leftShoulderAccessory: 'none',
  leftShoulderColor: '#94a3b8',
  rightShoulderAccessory: 'none',
  rightShoulderColor: '#94a3b8',
  leftArmAccessory: 'none',
  leftArmColor: '#334155',
  rightArmAccessory: 'none',
  rightArmColor: '#334155',
  leftLegAccessory: 'none',
  leftLegColor: '#334155',
  rightLegAccessory: 'none',
  rightLegColor: '#334155',
};

export const STARTER_OUTFITS: CommunityOutfitRecord[] = [
  {
    id: 'starter_classic',
    name: 'R6 คลาสสิก (2D)',
    description: 'หุ่น R6 คลาสสิกสีเทาเรียบพร้อมชุด 2D เริ่มต้น (ไม่มีชิ้นส่วน 3D)',
    creatorId: 'korabox_official',
    creatorName: 'KoraBox Official',
    category: 'starter',
    likes: 120,
    createdAt: 1700000001000,
    outfit: { ...DEFAULT_OUTFIT },
  },
  {
    id: 'starter_cyber',
    name: 'ไซเบอร์นีออน',
    description: 'เสื้อ 3D แจ็กเก็ต + เกราะขา + หน้ากากไซเบอร์และเจ็ตแพ็ก',
    creatorId: 'korabox_official',
    creatorName: 'KoraBox Official',
    category: 'starter',
    likes: 94,
    createdAt: 1700000002000,
    outfit: {
      ...DEFAULT_OUTFIT,
      id: 'starter_cyber',
      name: 'ไซเบอร์นีออน',
      skinColor: '#e2e8f0',
      shirtPattern: 'neon',
      shirtColor: '#22d3ee',
      pantsPattern: 'neon',
      pantsColor: '#1e1b4b',
      shirt3d: 'jacket',
      shirt3dColor: '#0f172a',
      pants3d: 'armored',
      pants3dColor: '#1e293b',
      hatType: 'visor',
      hatColor: '#22d3ee',
      faceStyle: 'cyber',
      torsoAccessory: 'core',
      torsoAccessoryColor: '#22d3ee',
      backAccessory: 'wings',
      backColor: '#a855f7',
      leftShoulderAccessory: 'orb',
      leftShoulderColor: '#22d3ee',
      rightShoulderAccessory: 'pauldron',
      rightShoulderColor: '#a855f7',
      leftArmAccessory: 'gauntlet',
      leftArmColor: '#22d3ee',
      rightArmAccessory: 'blade',
      rightArmColor: '#a855f7',
      leftLegAccessory: 'rocket',
      leftLegColor: '#22d3ee',
      rightLegAccessory: 'rocket',
      rightLegColor: '#22d3ee',
    },
  },
  {
    id: 'starter_knight',
    name: 'อัศวินชุดเกราะ',
    description: 'เกราะ 3D เต็มตัว มงกุฎทอง ผ้าคลุม และเกราะไหล่คู่',
    creatorId: 'korabox_official',
    creatorName: 'KoraBox Official',
    category: 'starter',
    likes: 88,
    createdAt: 1700000003000,
    outfit: {
      ...DEFAULT_OUTFIT,
      id: 'starter_knight',
      name: 'อัศวินชุดเกราะ',
      skinColor: '#f5d08a',
      shirtPattern: 'armor',
      shirtColor: '#64748b',
      pantsPattern: 'armor',
      pantsColor: '#334155',
      shirt3d: 'chestplate',
      shirt3dColor: '#94a3b8',
      pants3d: 'armored',
      pants3dColor: '#475569',
      hatType: 'crown',
      hatColor: '#f59e0b',
      faceStyle: 'cool',
      torsoAccessory: 'belt',
      torsoAccessoryColor: '#f59e0b',
      backAccessory: 'cape',
      backColor: '#dc2626',
      leftShoulderAccessory: 'pauldron',
      leftShoulderColor: '#cbd5e1',
      rightShoulderAccessory: 'pauldron',
      rightShoulderColor: '#cbd5e1',
      leftArmAccessory: 'shield',
      leftArmColor: '#f59e0b',
      rightArmAccessory: 'bracer',
      rightArmColor: '#cbd5e1',
      leftLegAccessory: 'greave',
      leftLegColor: '#94a3b8',
      rightLegAccessory: 'greave',
      rightLegColor: '#94a3b8',
    },
  },
  {
    id: 'starter_street',
    name: 'สตรีทฮู้ดดี้ 3D',
    description: 'เสื้อฮู้ด 3D + กางเกงคาร์โก้ 3D + หมวกแก๊ปและสนับเข่า',
    creatorId: 'korabox_official',
    creatorName: 'KoraBox Official',
    category: 'starter',
    likes: 76,
    createdAt: 1700000004000,
    outfit: {
      ...DEFAULT_OUTFIT,
      id: 'starter_street',
      name: 'สตรีทฮู้ดดี้ 3D',
      skinColor: '#f1c27d',
      shirtPattern: 'hoodie',
      shirtColor: '#ef4444',
      pantsPattern: 'cargo',
      pantsColor: '#1e293b',
      shirt3d: 'hoodie',
      shirt3dColor: '#dc2626',
      pants3d: 'cargo',
      pants3dColor: '#334155',
      hatType: 'cap',
      hatColor: '#0f172a',
      faceStyle: 'cool',
      torsoAccessory: 'scarf',
      torsoAccessoryColor: '#f8fafc',
      backAccessory: 'backpack',
      backColor: '#334155',
      leftArmAccessory: 'watch',
      leftArmColor: '#f59e0b',
      rightArmAccessory: 'armband',
      rightArmColor: '#ef4444',
      leftLegAccessory: 'kneepad',
      leftLegColor: '#0f172a',
      rightLegAccessory: 'kneepad',
      rightLegColor: '#0f172a',
    },
  },
  {
    id: 'starter_dj',
    name: 'สตรีมเมอร์หูฟัง',
    description: 'เสื้อลายขวาง กางเกงขาสั้น 2D และเสื้อกั๊ก 3D พร้อมหูฟัง',
    creatorId: 'korabox_official',
    creatorName: 'KoraBox Official',
    category: 'starter',
    likes: 69,
    createdAt: 1700000005000,
    outfit: {
      ...DEFAULT_OUTFIT,
      id: 'starter_dj',
      name: 'สตรีมเมอร์หูฟัง',
      skinColor: '#ffdbac',
      shirtPattern: 'stripe',
      shirtColor: '#8b5cf6',
      pantsPattern: 'shorts',
      pantsColor: '#1e293b',
      shirt3d: 'vest',
      shirt3dColor: '#0f172a',
      pants3d: 'boots',
      pants3dColor: '#38bdf8',
      hatType: 'headphones',
      hatColor: '#38bdf8',
      faceStyle: 'happy',
      torsoAccessory: 'medal',
      torsoAccessoryColor: '#fbbf24',
      backAccessory: 'backpack',
      backColor: '#2563eb',
      rightArmAccessory: 'armband',
      rightArmColor: '#38bdf8',
      leftLegAccessory: 'anklet',
      leftLegColor: '#38bdf8',
    },
  },
  {
    id: 'starter_angel',
    name: 'ผู้พิทักษ์แสงทอง',
    description: 'เสื้อคลุมยาว 3D + กระโปรง/ชายเสื้อ + วงแหวนเทพและปีกทอง',
    creatorId: 'korabox_official',
    creatorName: 'KoraBox Official',
    category: 'starter',
    likes: 105,
    createdAt: 1700000006000,
    outfit: {
      ...DEFAULT_OUTFIT,
      id: 'starter_angel',
      name: 'ผู้พิทักษ์แสงทอง',
      skinColor: '#ffe0bd',
      shirtPattern: 'jacket',
      shirtColor: '#f8fafc',
      pantsPattern: 'solid',
      pantsColor: '#cbd5e1',
      shirt3d: 'trenchcoat',
      shirt3dColor: '#f8fafc',
      pants3d: 'skirt',
      pants3dColor: '#e2e8f0',
      hatType: 'halo',
      hatColor: '#fbbf24',
      faceStyle: 'happy',
      torsoAccessory: 'bowtie',
      torsoAccessoryColor: '#fbbf24',
      backAccessory: 'wings',
      backColor: '#fef08a',
      leftShoulderAccessory: 'orb',
      leftShoulderColor: '#fbbf24',
      rightShoulderAccessory: 'orb',
      rightShoulderColor: '#fbbf24',
    },
  },
  {
    id: 'starter_demon',
    name: 'นักรบเงามืด',
    description: 'เขามาร ไหล่หนาม ดาบสะพายหลัง และเกราะแขนทมิฬ',
    creatorId: 'korabox_official',
    creatorName: 'KoraBox Official',
    category: 'starter',
    likes: 82,
    createdAt: 1700000007000,
    outfit: {
      ...DEFAULT_OUTFIT,
      id: 'starter_demon',
      name: 'นักรบเงามืด',
      skinColor: '#cbd5e1',
      shirtPattern: 'armor',
      shirtColor: '#18181b',
      pantsPattern: 'armor',
      pantsColor: '#09090b',
      shirt3d: 'chestplate',
      shirt3dColor: '#27272a',
      pants3d: 'boots',
      pants3dColor: '#991b1b',
      hatType: 'horns',
      hatColor: '#ef4444',
      faceStyle: 'cyber',
      torsoAccessory: 'bandolier',
      torsoAccessoryColor: '#dc2626',
      backAccessory: 'katana',
      backColor: '#ef4444',
      leftShoulderAccessory: 'spikes',
      leftShoulderColor: '#ef4444',
      rightShoulderAccessory: 'spikes',
      rightShoulderColor: '#ef4444',
      leftArmAccessory: 'bracer',
      leftArmColor: '#ef4444',
      rightArmAccessory: 'blade',
      rightArmColor: '#ef4444',
    },
  },
  {
    id: 'starter_ranger',
    name: 'กัปตันโจรสลัด & นกแก้ว',
    description: 'เสื้อกั๊ก + กางเกง 3D ทรงหลวม + นกแก้วเกาะไหล่',
    creatorId: 'korabox_official',
    creatorName: 'KoraBox Official',
    category: 'starter',
    likes: 54,
    createdAt: 1700000008000,
    outfit: {
      ...DEFAULT_OUTFIT,
      id: 'starter_ranger',
      name: 'กัปตันนักผจญภัย',
      skinColor: '#e0ac69',
      shirtPattern: 'tuxedo',
      shirtColor: '#065f46',
      pantsPattern: 'cargo',
      pantsColor: '#3f2e21',
      shirt3d: 'trenchcoat',
      shirt3dColor: '#14532d',
      pants3d: 'baggy',
      pants3dColor: '#292524',
      hatType: 'tophat',
      hatColor: '#1c1917',
      faceStyle: 'classic',
      torsoAccessory: 'belt',
      torsoAccessoryColor: '#d97706',
      backAccessory: 'backpack',
      backColor: '#78350f',
      leftShoulderAccessory: 'parrot',
      leftShoulderColor: '#10b981',
      rightLegAccessory: 'holster',
      rightLegColor: '#78350f',
    },
  },
];

function solveCubicBezier(x: number, x1: number, y1: number, x2: number, y2: number): number {
  const cx1 = Math.max(0, Math.min(1, x1));
  const cx2 = Math.max(0, Math.min(1, x2));
  const sampleX = (u: number) =>
    3 * (1 - u) * (1 - u) * u * cx1 + 3 * (1 - u) * u * u * cx2 + u * u * u;
  const sampleDX = (u: number) =>
    3 * (1 - u) * (1 - u) * cx1 + 6 * (1 - u) * u * (cx2 - cx1) + 3 * u * u * (1 - cx2);
  const sampleY = (u: number) =>
    3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;

  let u = x;
  for (let i = 0; i < 6; i += 1) {
    const err = sampleX(u) - x;
    const dx = sampleDX(u);
    if (Math.abs(err) < 1e-4) break;
    if (Math.abs(dx) < 1e-5) break;
    u = Math.max(0, Math.min(1, u - err / dx));
  }
  return sampleY(u);
}

export function evaluateAnimationEasing(
  t: number,
  easing?: AnimationEasing,
  bezier?: [number, number, number, number]
): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'constant':
      return x >= 1 ? 1 : 0;
    case 'easeIn':
      return x * x * x;
    case 'easeOut':
      return 1 - (1 - x) ** 3;
    case 'easeInOut':
      return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
    case 'back': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
    }
    case 'elastic': {
      if (x === 0) return 0;
      if (x === 1) return 1;
      const c4 = (2 * Math.PI) / 3;
      return 2 ** (-10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
    }
    case 'bezier': {
      const b = bezier || [0.42, 0, 0.58, 1];
      return solveCubicBezier(x, b[0], b[1], b[2], b[3]);
    }
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) {
        const y = x - 1.5 / d1;
        return n1 * y * y + 0.75;
      }
      if (x < 2.5 / d1) {
        const y = x - 2.25 / d1;
        return n1 * y * y + 0.9375;
      }
      const y = x - 2.625 / d1;
      return n1 * y * y + 0.984375;
    }
    case 'linear':
    default:
      return x;
  }
}

export function sanitizeOutfitClient(raw: unknown): AvatarOutfitConfig {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const hex = (v: unknown, fb: string) =>
    typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : fb;
  const pick = <T extends string>(v: unknown, valid: Set<string>, fb: T): T =>
    valid.has(String(v)) ? (v as T) : fb;

  const patterns2d = new Set(['none', 'solid', 'stripe', 'hoodie', 'armor', 'jacket', 'neon', 'jersey', 'tuxedo']);
  const pants2d = new Set(['none', 'solid', 'jeans', 'cargo', 'shorts', 'stripes', 'armor', 'neon']);
  const shirts3d = new Set(['none', 'jacket', 'hoodie', 'vest', 'chestplate', 'trenchcoat']);
  const pants3d = new Set(['none', 'cargo', 'baggy', 'skirt', 'armored', 'boots']);
  const hats = new Set(['none', 'cap', 'crown', 'horns', 'headphones', 'halo', 'visor', 'tophat', 'helmet', 'bunny']);
  const faces = new Set(['classic', 'cool', 'happy', 'cyber']);
  const backs = new Set(['none', 'cape', 'backpack', 'wings', 'jetpack', 'katana']);
  const torsos = new Set(['none', 'scarf', 'bowtie', 'medal', 'belt', 'bandolier', 'core']);
  const shoulders = new Set(['none', 'pauldron', 'orb', 'parrot', 'spikes', 'shield']);
  const arms = new Set(['none', 'bracer', 'watch', 'gauntlet', 'blade', 'shield', 'armband']);
  const legs = new Set(['none', 'kneepad', 'holster', 'greave', 'anklet', 'rocket']);

  const clampNum = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const safeImageUrl = (v: unknown) =>
    typeof v === 'string' &&
    v.length <= 220000 &&
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)
      ? v
      : undefined;

  const validBones = new Set<string>([
    'head',
    'torso',
    'back',
    'leftShoulder',
    'rightShoulder',
    'leftArm',
    'rightArm',
    'leftLeg',
    'rightLeg',
  ]);
  const validShapes = new Set(['block', 'sphere', 'cylinder', 'wedge']);

  const sanitizeStudioParts = (rawParts: unknown): StudioOutfitPartSpec[] => {
    if (!Array.isArray(rawParts)) return [];
    const out: StudioOutfitPartSpec[] = [];
    for (const item of rawParts.slice(0, 16)) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      const pos = Array.isArray(p.position) ? p.position : [0, 0, 0];
      const rot = Array.isArray(p.rotation) ? p.rotation : [0, 0, 0];
      const scl = Array.isArray(p.scale) ? p.scale : [1, 1, 1];
      out.push({
        shape: validShapes.has(String(p.shape)) ? (p.shape as StudioOutfitPartSpec['shape']) : 'block',
        color: hex(p.color, '#3b82f6'),
        position: [
          clampNum(pos[0], -3, 3, 0),
          clampNum(pos[1], -3, 3, 0),
          clampNum(pos[2], -3, 3, 0),
        ],
        rotation: [
          clampNum(rot[0], -Math.PI * 2, Math.PI * 2, 0),
          clampNum(rot[1], -Math.PI * 2, Math.PI * 2, 0),
          clampNum(rot[2], -Math.PI * 2, Math.PI * 2, 0),
        ],
        scale: [
          clampNum(scl[0], 0.05, 4, 0.5),
          clampNum(scl[1], 0.05, 4, 0.5),
          clampNum(scl[2], 0.05, 4, 0.5),
        ],
        roughness: clampNum(p.roughness, 0, 1, 0.45),
        metalness: clampNum(p.metalness, 0, 1, 0.1),
      });
    }
    return out;
  };

  const sanitizePieces = (rawPieces: unknown): Custom3DPieceConfig[] => {
    if (!Array.isArray(rawPieces)) return [];
    const out: Custom3DPieceConfig[] = [];
    for (const row of rawPieces.slice(0, 12)) {
      if (!row || typeof row !== 'object') continue;
      const item = row as Record<string, unknown>;
      const pos = Array.isArray(item.position) ? item.position : [0, 0, 0];
      const rot = Array.isArray(item.rotation) ? item.rotation : [0, 0, 0];
      const scl = Array.isArray(item.scale) ? item.scale : [1, 1, 1];
      const source: Custom3DPieceConfig['source'] = item.source === 'asset' ? 'asset' : 'studio';
      const fmt = item.format === 'obj' ? 'obj' : item.format === 'gltf' ? 'gltf' : 'glb';
      out.push({
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.slice(0, 48)
            : `piece_${Math.random().toString(36).slice(2, 8)}`,
        name:
          typeof item.name === 'string' && item.name.trim()
            ? item.name.trim().slice(0, 36)
            : 'โมเดล 3D',
        source,
        assetId: typeof item.assetId === 'string' ? item.assetId.slice(0, 80) : undefined,
        format: fmt,
        studioParts: source === 'studio' ? sanitizeStudioParts(item.studioParts) : undefined,
        attachTo: validBones.has(String(item.attachTo))
          ? (item.attachTo as OutfitAttachBone)
          : 'torso',
        position: [
          clampNum(pos[0], -2.5, 2.5, 0),
          clampNum(pos[1], -2.5, 2.5, 0),
          clampNum(pos[2], -2.5, 2.5, 0),
        ],
        rotation: [
          clampNum(rot[0], -180, 180, 0),
          clampNum(rot[1], -180, 180, 0),
          clampNum(rot[2], -180, 180, 0),
        ],
        scale: [
          clampNum(scl[0], 0.05, 4, 1),
          clampNum(scl[1], 0.05, 4, 1),
          clampNum(scl[2], 0.05, 4, 1),
        ],
        tintColor: typeof item.tintColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.tintColor) ? item.tintColor : undefined,
      });
    }
    return out;
  };

  const FACE_KEYS: ClothingFaceKey[] = ['front', 'back', 'left', 'right', 'top', 'bottom'];
  const sanitizeFaceMap = (rawMap: unknown): FaceTextureMap | undefined => {
    if (!rawMap || typeof rawMap !== 'object') return undefined;
    const rec = rawMap as Record<string, unknown>;
    const out: FaceTextureMap = {};
    let count = 0;
    for (const k of FACE_KEYS) {
      const url = safeImageUrl(rec[k]);
      if (url) {
        out[k] = url;
        count += 1;
      }
    }
    return count > 0 ? out : undefined;
  };

  const sleeveLens = new Set(['none', 'short', 'medium', 'full']);
  const pantLens = new Set(['short', 'knee', 'full']);

  const sanitizeDetailedShirt = (rawShirt: unknown): DetailedShirt2D | undefined => {
    if (!rawShirt || typeof rawShirt !== 'object') return undefined;
    const s = rawShirt as Record<string, unknown>;
    const torso = sanitizeFaceMap(s.torso);
    const leftArm = sanitizeFaceMap(s.leftArm);
    const rightArm = sanitizeFaceMap(s.rightArm);
    const sleeveLength = sleeveLens.has(String(s.sleeveLength))
      ? (s.sleeveLength as DetailedShirt2D['sleeveLength'])
      : undefined;
    const shellOffset =
      typeof s.shellOffset === 'number' && Number.isFinite(s.shellOffset)
        ? clampNum(s.shellOffset, 0, 0.2, 0.06)
        : undefined;
    if (!torso && !leftArm && !rightArm && !sleeveLength && shellOffset === undefined) return undefined;
    return {
      ...(torso ? { torso } : {}),
      ...(leftArm ? { leftArm } : {}),
      ...(rightArm ? { rightArm } : {}),
      ...(sleeveLength ? { sleeveLength } : {}),
      ...(shellOffset !== undefined ? { shellOffset } : {}),
    };
  };

  const sanitizeDetailedPants = (rawPants: unknown): DetailedPants2D | undefined => {
    if (!rawPants || typeof rawPants !== 'object') return undefined;
    const p = rawPants as Record<string, unknown>;
    const waist = sanitizeFaceMap(p.waist);
    const leftLeg = sanitizeFaceMap(p.leftLeg);
    const rightLeg = sanitizeFaceMap(p.rightLeg);
    const pantLength = pantLens.has(String(p.pantLength))
      ? (p.pantLength as DetailedPants2D['pantLength'])
      : undefined;
    const shellOffset =
      typeof p.shellOffset === 'number' && Number.isFinite(p.shellOffset)
        ? clampNum(p.shellOffset, 0, 0.2, 0.06)
        : undefined;
    if (!waist && !leftLeg && !rightLeg && !pantLength && shellOffset === undefined) return undefined;
    return {
      ...(waist ? { waist } : {}),
      ...(leftLeg ? { leftLeg } : {}),
      ...(rightLeg ? { rightLeg } : {}),
      ...(pantLength ? { pantLength } : {}),
      ...(shellOffset !== undefined ? { shellOffset } : {}),
    };
  };

  const sanitizeClothingFit = (rawFit: unknown): ClothingFitConfig | undefined => {
    if (!rawFit || typeof rawFit !== 'object') return undefined;
    const f = rawFit as Record<string, unknown>;
    return {
      ...(sleeveLens.has(String(f.sleeveLength))
        ? { sleeveLength: f.sleeveLength as ClothingFitConfig['sleeveLength'] }
        : {}),
      ...(pantLens.has(String(f.pantLength))
        ? { pantLength: f.pantLength as ClothingFitConfig['pantLength'] }
        : {}),
      ...(typeof f.sleeveOffset === 'number'
        ? { sleeveOffset: clampNum(f.sleeveOffset, 0, 0.2, 0.06) }
        : {}),
      ...(typeof f.shirt3dBulk === 'number'
        ? { shirt3dBulk: clampNum(f.shirt3dBulk, 0, 0.25, 0.04) }
        : {}),
      ...(typeof f.pants3dBulk === 'number'
        ? { pants3dBulk: clampNum(f.pants3dBulk, 0, 0.25, 0.04) }
        : {}),
    };
  };

  const detailedShirt2d = sanitizeDetailedShirt(o.detailedShirt2d);
  const detailedPants2d = sanitizeDetailedPants(o.detailedPants2d);
  const clothingFit = sanitizeClothingFit(o.clothingFit);

  return {
    id: typeof o.id === 'string' ? o.id.slice(0, 64) : undefined,
    name: typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 32) : 'ชุดของฉัน',
    skinColor: hex(o.skinColor, DEFAULT_OUTFIT.skinColor),
    shirtPattern: pick(o.shirtPattern, patterns2d, 'solid'),
    shirtColor: hex(o.shirtColor, DEFAULT_OUTFIT.shirtColor),
    customShirt2d: safeImageUrl(o.customShirt2d),
    ...(detailedShirt2d ? { detailedShirt2d } : {}),
    pantsPattern: pick(o.pantsPattern, pants2d, 'solid'),
    pantsColor: hex(o.pantsColor, DEFAULT_OUTFIT.pantsColor),
    customPants2d: safeImageUrl(o.customPants2d),
    ...(detailedPants2d ? { detailedPants2d } : {}),
    ...(clothingFit ? { clothingFit } : {}),
    shirt3d: pick(o.shirt3d, shirts3d, 'none'),
    shirt3dColor: hex(o.shirt3dColor, DEFAULT_OUTFIT.shirt3dColor!),
    pants3d: pick(o.pants3d, pants3d, 'none'),
    pants3dColor: hex(o.pants3dColor, DEFAULT_OUTFIT.pants3dColor!),
    custom3dPieces: sanitizePieces(o.custom3dPieces),
    faceStyle: pick(o.faceStyle, faces, 'classic'),
    hatType: pick(o.hatType, hats, 'none'),
    hatColor: hex(o.hatColor, DEFAULT_OUTFIT.hatColor),
    torsoAccessory: pick(o.torsoAccessory, torsos, 'none'),
    torsoAccessoryColor: hex(o.torsoAccessoryColor, DEFAULT_OUTFIT.torsoAccessoryColor!),
    backAccessory: pick(o.backAccessory, backs, 'none'),
    backColor: hex(o.backColor, DEFAULT_OUTFIT.backColor),
    leftShoulderAccessory: pick(o.leftShoulderAccessory, shoulders, 'none'),
    leftShoulderColor: hex(o.leftShoulderColor, DEFAULT_OUTFIT.leftShoulderColor!),
    rightShoulderAccessory: pick(o.rightShoulderAccessory, shoulders, 'none'),
    rightShoulderColor: hex(o.rightShoulderColor, DEFAULT_OUTFIT.rightShoulderColor!),
    leftArmAccessory: pick(o.leftArmAccessory, arms, 'none'),
    leftArmColor: hex(o.leftArmColor, DEFAULT_OUTFIT.leftArmColor!),
    rightArmAccessory: pick(o.rightArmAccessory, arms, 'none'),
    rightArmColor: hex(o.rightArmColor, DEFAULT_OUTFIT.rightArmColor!),
    leftLegAccessory: pick(o.leftLegAccessory, legs, 'none'),
    leftLegColor: hex(o.leftLegColor, DEFAULT_OUTFIT.leftLegColor!),
    rightLegAccessory: pick(o.rightLegAccessory, legs, 'none'),
    rightLegColor: hex(o.rightLegColor, DEFAULT_OUTFIT.rightLegColor!),
  };
}

const STUDIO_OUTFIT_MODELS_KEY = 'korabox_studio_outfit_models';

export function loadStudioOutfitModels(): StudioSavedOutfitModel[] {
  try {
    const raw = localStorage.getItem(STUDIO_OUTFIT_MODELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudioSavedOutfitModel[]) : [];
  } catch {
    return [];
  }
}

export function saveStudioOutfitModel(model: StudioSavedOutfitModel): StudioSavedOutfitModel[] {
  const existing = loadStudioOutfitModels().filter((m) => m.id !== model.id);
  const next = [model, ...existing].slice(0, 40);
  try {
    localStorage.setItem(STUDIO_OUTFIT_MODELS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota
  }
  return next;
}

export function deleteStudioOutfitModel(id: string): StudioSavedOutfitModel[] {
  const next = loadStudioOutfitModels().filter((m) => m.id !== id);
  try {
    localStorage.setItem(STUDIO_OUTFIT_MODELS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function sceneObjectsToOutfitParts(selectedObjects: SceneObject[]): StudioOutfitPartSpec[] {
  if (selectedObjects.length === 0) return [];
  const origin = selectedObjects[0].position;
  const maxExtent = Math.max(
    1,
    ...selectedObjects.map((o) => Math.max(o.scale[0], o.scale[1], o.scale[2]))
  );
  const norm = maxExtent > 1.2 ? 0.65 / maxExtent : 0.5;
  return selectedObjects.slice(0, 12).map((o) => {
    const shape: StudioOutfitPartSpec['shape'] =
      o.type === 'sphere'
        ? 'sphere'
        : o.type === 'cylinder'
        ? 'cylinder'
        : o.type === 'wedge'
        ? 'wedge'
        : 'block';
    return {
      shape,
      color: o.material?.color || '#3b82f6',
      position: [
        Number(((o.position[0] - origin[0]) * norm).toFixed(3)),
        Number(((o.position[1] - origin[1]) * norm).toFixed(3)),
        Number(((o.position[2] - origin[2]) * norm).toFixed(3)),
      ],
      rotation: [o.rotation[0], o.rotation[1], o.rotation[2]],
      scale: [
        Math.max(0.08, Number((o.scale[0] * norm).toFixed(3))),
        Math.max(0.08, Number((o.scale[1] * norm).toFixed(3))),
        Math.max(0.08, Number((o.scale[2] * norm).toFixed(3))),
      ],
      roughness: o.material?.roughness ?? 0.45,
      metalness: o.material?.metalness ?? 0.1,
    };
  });
}

export function loadLocalEquippedOutfit(): AvatarOutfitConfig {
  try {
    const raw = localStorage.getItem('korabox_equipped_outfit');
    if (raw) return sanitizeOutfitClient(JSON.parse(raw));
  } catch {
    // ignore
  }
  return { ...DEFAULT_OUTFIT };
}

export function saveLocalEquippedOutfit(outfit: AvatarOutfitConfig): AvatarOutfitConfig {
  const clean = sanitizeOutfitClient(outfit);
  try {
    localStorage.setItem('korabox_equipped_outfit', JSON.stringify(clean));
  } catch {
    // ignore
  }
  return clean;
}
