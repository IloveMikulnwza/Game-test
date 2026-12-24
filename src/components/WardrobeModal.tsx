import {
  Box,
  Check,
  Heart,
  Paintbrush,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shirt,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClothingDesigner2D } from './ClothingDesigner2D.tsx';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DEFAULT_OUTFIT,
  STARTER_OUTFITS,
  deleteStudioOutfitModel,
  loadStudioOutfitModels,
  sanitizeOutfitClient,
  sceneObjectsToOutfitParts,
} from '../engine/outfitCatalog.ts';
import { createPlayerAvatar, disposeObjectGroup } from '../engine/proceduralAssets.ts';
import type {
  ArmAccessory,
  AvatarOutfitConfig,
  BackAccessory,
  CommunityOutfitRecord,
  Custom3DPieceConfig,
  FaceStyle,
  HatType,
  LegAccessory,
  OutfitAttachBone,
  Pants3DType,
  PantsPattern,
  SceneObject,
  Shirt3DType,
  ShirtPattern,
  ShoulderAccessory,
  StudioOutfitPartSpec,
  StudioSavedOutfitModel,
  TorsoAccessory,
} from '../engine/types.ts';
import {
  formatAssetBytes,
  listImportedAssets,
  saveImportedAsset,
  type ImportedAssetSummary,
} from '../storage/assetStore.ts';

interface WardrobeModalProps {
  currentOutfit: AvatarOutfitConfig;
  authToken: string | null;
  currentUsername: string | null;
  studioObjects?: SceneObject[];
  onEquipOutfit: (outfit: AvatarOutfitConfig, label?: string) => void;
  onClose: () => void;
  onRequireLogin: () => void;
  onToast: (msg: string) => void;
}

const SHIRT_2D_PATTERNS: { id: ShirtPattern; label: string }[] = [
  { id: 'none', label: 'ไม่ใส่เสื้อ 2D (เห็นผิว)' },
  { id: 'solid', label: 'เสื้อเรียบ' },
  { id: 'stripe', label: 'ลายขวาง' },
  { id: 'hoodie', label: 'พิมพ์ฮู้ดดี้' },
  { id: 'jacket', label: 'พิมพ์แจ็กเก็ตซิป' },
  { id: 'jersey', label: 'เสื้อกีฬาเบอร์ 7' },
  { id: 'tuxedo', label: 'สูททางการ' },
  { id: 'armor', label: 'ลายเกราะ' },
  { id: 'neon', label: 'นีออนไซเบอร์' },
];

const PANTS_2D_PATTERNS: { id: PantsPattern; label: string }[] = [
  { id: 'none', label: 'ไม่ใส่กางเกง 2D (เห็นผิว)' },
  { id: 'solid', label: 'กางเกงขายาวเรียบ' },
  { id: 'jeans', label: 'กางเกงยีนส์' },
  { id: 'cargo', label: 'ลายกระเป๋าคาร์โก้' },
  { id: 'shorts', label: 'กางเกงขาสั้น' },
  { id: 'stripes', label: 'กางเกงวอร์มแถบข้าง' },
  { id: 'armor', label: 'ลายเกราะขา' },
  { id: 'neon', label: 'นีออนไซเบอร์' },
];

const SHIRTS_3D: { id: Shirt3DType; label: string }[] = [
  { id: 'none', label: 'ไม่ใส่เสื้อ 3D' },
  { id: 'jacket', label: 'แจ็กเก็ต 3D เปิดอก' },
  { id: 'hoodie', label: 'ฮู้ดดี้ 3D พร้อมหมวกพับ' },
  { id: 'vest', label: 'เสื้อกั๊ก 3D (โชว์แขน)' },
  { id: 'chestplate', label: 'เกราะอก 3D นักรบ' },
  { id: 'trenchcoat', label: 'เสื้อโค้ทยาว 3D' },
];

const PANTS_3D: { id: Pants3DType; label: string }[] = [
  { id: 'none', label: 'ไม่ใส่กางเกง 3D' },
  { id: 'cargo', label: 'กางเกงคาร์โก้ 3D' },
  { id: 'baggy', label: 'กางเกงทรงหลวม 3D' },
  { id: 'skirt', label: 'กระโปรง/ผ้าคาด 3D' },
  { id: 'armored', label: 'เกราะขา 3D เต็มชุด' },
  { id: 'boots', label: 'รองเท้าบูทหุ้มแข้ง 3D' },
];

const FACE_STYLES: { id: FaceStyle; label: string }[] = [
  { id: 'classic', label: 'ยิ้มคลาสสิก' },
  { id: 'happy', label: 'ร่าเริงสุดๆ' },
  { id: 'cool', label: 'แว่นกันแดดเท่' },
  { id: 'cyber', label: 'ตาไซเบอร์เรืองแสง' },
];

const HEAD_ACCESSORIES: { id: HatType; label: string }[] = [
  { id: 'none', label: 'ไม่มี' },
  { id: 'cap', label: 'หมวกแก๊ป' },
  { id: 'crown', label: 'มงกุฎทอง' },
  { id: 'horns', label: 'เขามาร' },
  { id: 'headphones', label: 'หูฟังเกมมิ่ง' },
  { id: 'halo', label: 'วงแหวนเทพ' },
  { id: 'visor', label: 'หน้ากากไซเบอร์' },
  { id: 'tophat', label: 'หมวกทรงสูง' },
  { id: 'helmet', label: 'หมวกกันน็อกอวกาศ' },
  { id: 'bunny', label: 'หูกระต่าย' },
];

const TORSO_ACCESSORIES: { id: TorsoAccessory; label: string }[] = [
  { id: 'none', label: 'ไม่มี' },
  { id: 'scarf', label: 'ผ้าพันคอ' },
  { id: 'bowtie', label: 'หูกระต่าย' },
  { id: 'medal', label: 'เหรียญรางวัล' },
  { id: 'belt', label: 'เข็มขัดหัวเหล็ก' },
  { id: 'bandolier', label: 'สายสะพายพาดอก' },
  { id: 'core', label: 'แกนพลังงานกลางอก' },
];

const BACK_ACCESSORIES: { id: BackAccessory; label: string }[] = [
  { id: 'none', label: 'ไม่มี' },
  { id: 'cape', label: 'ผ้าคลุมหลัง' },
  { id: 'backpack', label: 'กระเป๋าเป้' },
  { id: 'wings', label: 'ปีกเรืองแสง' },
  { id: 'jetpack', label: 'เจ็ตแพ็กไอพ่น' },
  { id: 'katana', label: 'ดาบคาตานะคู่สะพายหลัง' },
];

const SHOULDER_ACCESSORIES: { id: ShoulderAccessory; label: string }[] = [
  { id: 'none', label: 'ไม่มี' },
  { id: 'pauldron', label: 'เกราะไหล่' },
  { id: 'orb', label: 'ลูกแก้วเวทลอยตัว' },
  { id: 'parrot', label: 'นกแก้วเกาะไหล่' },
  { id: 'spikes', label: 'หนามเหล็กบนไหล่' },
  { id: 'shield', label: 'โล่ติดไหล่' },
];

const ARM_ACCESSORIES: { id: ArmAccessory; label: string }[] = [
  { id: 'none', label: 'ไม่มี' },
  { id: 'bracer', label: 'ปลอกแขนนักรบ' },
  { id: 'watch', label: 'นาฬิกาข้อมือ' },
  { id: 'gauntlet', label: 'ถุงมือเกราะหุ้มข้อ' },
  { id: 'blade', label: 'ดาบพลังงานติดแขน' },
  { id: 'shield', label: 'โล่ติดแขน' },
  { id: 'armband', label: 'ปลอกรัดต้นแขน' },
];

const LEG_ACCESSORIES: { id: LegAccessory; label: string }[] = [
  { id: 'none', label: 'ไม่มี' },
  { id: 'kneepad', label: 'สนับเข่า' },
  { id: 'holster', label: 'กระเป๋า/ซองคาดต้นขา' },
  { id: 'greave', label: 'เกราะหน้าแข้ง' },
  { id: 'anklet', label: 'วงแหวนเรืองแสงข้อเท้า' },
  { id: 'rocket', label: 'ไอพ่นข้อเท้า' },
];

const ATTACH_BONES: { id: OutfitAttachBone; label: string }[] = [
  { id: 'head', label: 'หัว (Head)' },
  { id: 'torso', label: 'ลำตัว / อก (Torso)' },
  { id: 'back', label: 'ด้านหลัง (Back)' },
  { id: 'leftShoulder', label: 'ไหล่ซ้าย (Left Shoulder)' },
  { id: 'rightShoulder', label: 'ไหล่ขวา (Right Shoulder)' },
  { id: 'leftArm', label: 'แขนซ้าย (Left Arm)' },
  { id: 'rightArm', label: 'แขนขวา (Right Arm)' },
  { id: 'leftLeg', label: 'ขาซ้าย (Left Leg)' },
  { id: 'rightLeg', label: 'ขาขวา (Right Leg)' },
];

function OutfitPreviewSwatches({ outfit }: { outfit: AvatarOutfitConfig }) {
  return (
    <div className="flex items-center gap-1 shrink-0">
      <span
        className="w-3.5 h-3.5 rounded-sm border border-white/20"
        style={{ backgroundColor: outfit.skinColor }}
        title="สีผิว"
      />
      <span
        className="w-3.5 h-3.5 rounded-sm border border-white/20"
        style={{ backgroundColor: outfit.shirtColor }}
        title="สีเสื้อ 2D"
      />
      <span
        className="w-3.5 h-3.5 rounded-sm border border-white/20"
        style={{ backgroundColor: outfit.pantsColor }}
        title="สีกางเกง 2D"
      />
      {(outfit.custom3dPieces?.length || 0) > 0 && (
        <span
          className="px-1 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-[9px] text-cyan-200 font-mono-num"
          title="มีโมเดล 3D ปรับแต่งเอง"
        >
          {outfit.custom3dPieces?.length}×3D
        </span>
      )}
    </div>
  );
}

interface SlotSelectorProps<T extends string> {
  label: string;
  value: T;
  color: string;
  options: { id: T; label: string }[];
  onChangeValue: (v: T) => void;
  onChangeColor: (c: string) => void;
}

function SlotSelector<T extends string>({
  label,
  value,
  color,
  options,
  onChangeValue,
  onChangeColor,
}: SlotSelectorProps<T>) {
  return (
    <div className="space-y-1.5 bg-[#181b22] border border-[#282e3a] rounded-lg p-2.5">
      <div className="text-[11px] font-medium text-slate-300">{label}</div>
      <div className="flex items-center gap-2">
        <select
          value={value}
          onChange={(e) => onChangeValue(e.target.value as T)}
          className="flex-1 min-w-0 bg-[#111317] border border-[#282e3a] rounded px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-blue-500"
        >
          {options.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
        <input
          type="color"
          value={color}
          onChange={(e) => onChangeColor(e.target.value)}
          className="w-8 h-8 shrink-0 rounded border border-[#282e3a] bg-transparent cursor-pointer"
          title={`สีของ${label}`}
        />
      </div>
    </div>
  );
}

export function WardrobeModal({
  currentOutfit,
  authToken,
  currentUsername,
  studioObjects,
  onEquipOutfit,
  onClose,
  onRequireLogin,
  onToast,
}: WardrobeModalProps) {
  const [tab, setTab] = useState<'creator' | 'starter' | 'community'>('creator');
  const [creatorSubTab, setCreatorSubTab] = useState<'clothes2d' | 'clothes3d' | 'accessories'>('clothes2d');
  const [draftOutfit, setDraftOutfit] = useState<AvatarOutfitConfig>(() =>
    sanitizeOutfitClient(currentOutfit)
  );
  const [uploadName, setUploadName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);

  const [communityList, setCommunityList] = useState<CommunityOutfitRecord[]>([]);
  const [loadingCommunity, setLoadingCommunity] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'likes'>('newest');

  // 3D Outfit Models Library state
  const [importedModels, setImportedModels] = useState<ImportedAssetSummary[]>([]);
  const [studioModels, setStudioModels] = useState<StudioSavedOutfitModel[]>(() =>
    loadStudioOutfitModels()
  );
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [quickShape, setQuickShape] = useState<StudioOutfitPartSpec['shape']>('block');
  const [quickColor, setQuickColor] = useState('#38bdf8');
  const [quickBone, setQuickBone] = useState<OutfitAttachBone>('torso');

  const mountRef = useRef<HTMLDivElement | null>(null);
  const avatarGroupRef = useRef<THREE.Group | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const autoRotateRef = useRef(true);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  const refreshModelLibraries = useCallback(async () => {
    const all = await listImportedAssets();
    setImportedModels(all.filter((a) => a.kind === 'model'));
    setStudioModels(loadStudioOutfitModels());
  }, []);

  useEffect(() => {
    void refreshModelLibraries();
  }, [refreshModelLibraries]);

  const fetchCommunity = async () => {
    setLoadingCommunity(true);
    try {
      const res = await fetch('/api/outfits');
      if (res.ok) {
        const data = (await res.json()) as { outfits?: CommunityOutfitRecord[] };
        if (Array.isArray(data.outfits)) {
          setCommunityList(data.outfits);
        }
      }
    } catch {
      // Ignore offline fetch failure
    } finally {
      setLoadingCommunity(false);
    }
  };

  useEffect(() => {
    void fetchCommunity();
  }, []);

  // Dedicated 3D R6 Preview Stage
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(container.clientWidth || 300, container.clientHeight || 340);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f141e');
    sceneRef.current = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTex.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      40
    );
    camera.position.set(0, 1.85, 4.4);
    cameraRef.current = camera;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(0, 1.35, 0);
    orbit.enablePan = false;
    orbit.minDistance = 1.6;
    orbit.maxDistance = 7;
    orbit.update();
    orbitRef.current = orbit;

    scene.add(new THREE.HemisphereLight('#dbeafe', '#1e293b', 0.95));
    const key = new THREE.DirectionalLight('#ffffff', 1.85);
    key.position.set(4, 6, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#38bdf8', 0.75);
    rim.position.set(-4, 3, -4);
    scene.add(rim);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.25, 0.16, 28),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.35 })
    );
    pedestal.position.y = -0.08;
    scene.add(pedestal);

    let rafId = 0;
    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      if (avatarGroupRef.current && autoRotateRef.current) {
        avatarGroupRef.current.rotation.y += 0.006;
      }
      orbit.update();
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
      orbit.dispose();
      if (avatarGroupRef.current) {
        scene.remove(avatarGroupRef.current);
        disposeObjectGroup(avatarGroupRef.current);
        avatarGroupRef.current = null;
      }
      pedestal.geometry.dispose();
      (pedestal.material as THREE.Material).dispose();
      envTex.dispose();
      renderer.dispose();
      sceneRef.current = null;
      orbitRef.current = null;
      cameraRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Update 3D avatar mesh whenever draftOutfit changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    let prevYaw = Math.PI;
    if (avatarGroupRef.current) {
      prevYaw = avatarGroupRef.current.rotation.y;
      scene.remove(avatarGroupRef.current);
      disposeObjectGroup(avatarGroupRef.current);
      avatarGroupRef.current = null;
    }
    const rig = createPlayerAvatar(draftOutfit);
    rig.root.rotation.y = prevYaw;
    scene.add(rig.root);
    avatarGroupRef.current = rig.root;
  }, [draftOutfit]);

  const focusPreviewAngle = (preset: 'full' | 'head' | 'back' | 'legs') => {
    const cam = cameraRef.current;
    const orb = orbitRef.current;
    if (!cam || !orb) return;
    if (avatarGroupRef.current) {
      avatarGroupRef.current.rotation.y = preset === 'back' ? 0 : Math.PI;
    }
    if (preset === 'head') {
      orb.target.set(0, 2.25, 0);
      cam.position.set(0, 2.45, 2.5);
    } else if (preset === 'legs') {
      orb.target.set(0, 0.75, 0);
      cam.position.set(0.4, 1.05, 2.8);
    } else if (preset === 'back') {
      orb.target.set(0, 1.45, 0);
      cam.position.set(0, 1.9, 4.2);
    } else {
      orb.target.set(0, 1.35, 0);
      cam.position.set(0, 1.85, 4.4);
    }
    orb.update();
  };

  // --- 3D Pieces Management ---
  const addCustom3DPiece = (piece: Custom3DPieceConfig) => {
    const existing = draftOutfit.custom3dPieces || [];
    if (existing.length >= 12) {
      onToast('ใส่ชิ้นส่วนโมเดล 3D ปรับแต่งได้สูงสุด 12 ชิ้น');
      return;
    }
    setDraftOutfit((prev) => ({
      ...prev,
      custom3dPieces: [...(prev.custom3dPieces || []), piece],
    }));
    setSelectedPieceId(piece.id);
  };

  const handleImportExternal3DModel = async (file: File | undefined) => {
    if (!file) return;
    const res = await saveImportedAsset(file, 'model');
    if (!res.ok || !res.asset) {
      onToast(res.error || 'นำเข้าโมเดล 3D ไม่สำเร็จ');
      return;
    }
    await refreshModelLibraries();
    const ext = file.name.toLowerCase();
    const fmt: 'glb' | 'gltf' | 'obj' = ext.endsWith('.obj')
      ? 'obj'
      : ext.endsWith('.gltf')
      ? 'gltf'
      : 'glb';

    addCustom3DPiece({
      id: `p3d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: res.asset.name.slice(0, 32),
      source: 'asset',
      assetId: res.asset.id,
      format: fmt,
      attachTo: quickBone,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });
    onToast(`นำเข้าโมเดล 3D "${res.asset.name}" ลงบนตัวละครแล้ว`);
  };

  const handleAddImportedAssetPiece = (asset: ImportedAssetSummary) => {
    const ext = asset.fileName.toLowerCase();
    const fmt: 'glb' | 'gltf' | 'obj' = ext.endsWith('.obj')
      ? 'obj'
      : ext.endsWith('.gltf')
      ? 'gltf'
      : 'glb';
    addCustom3DPiece({
      id: `p3d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: asset.name.slice(0, 32),
      source: 'asset',
      assetId: asset.id,
      format: fmt,
      attachTo: quickBone,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });
  };

  const handleAddStudioModelPiece = (model: StudioSavedOutfitModel) => {
    addCustom3DPiece({
      id: `p3d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: model.name.slice(0, 32),
      source: 'studio',
      studioParts: model.parts,
      attachTo: quickBone,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });
    onToast(`สวมโมเดลจาก Studio "${model.name}" แล้ว`);
  };

  const handleAddQuickPrimitivePiece = () => {
    const shapeLabel =
      quickShape === 'sphere'
        ? 'เกราะกลม'
        : quickShape === 'cylinder'
        ? 'กระบอก 3D'
        : quickShape === 'wedge'
        ? 'ปีก/ลาด 3D'
        : 'บล็อก 3D';
    addCustom3DPiece({
      id: `p3d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: `${shapeLabel} (${ATTACH_BONES.find((b) => b.id === quickBone)?.id || 'torso'})`.slice(0, 32),
      source: 'studio',
      studioParts: [
        {
          shape: quickShape,
          color: quickColor,
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scale: [0.55, 0.55, 0.55],
          roughness: 0.4,
          metalness: 0.2,
        },
      ],
      attachTo: quickBone,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });
  };

  const handleGrabActiveStudioSceneParts = () => {
    if (!studioObjects) return;
    const partsSource = studioObjects.filter(
      (o) =>
        o.visible &&
        !o.id.includes('floor') &&
        o.name !== 'Ground' &&
        o.name !== 'Baseplate' &&
        (o.type === 'block' || o.type === 'sphere' || o.type === 'cylinder' || o.type === 'wedge')
    );
    if (partsSource.length === 0) {
      onToast('ไม่พบชิ้นส่วน 3D ที่สร้างไว้ในฉาก Studio ปัจจุบัน');
      return;
    }
    const parts = sceneObjectsToOutfitParts(partsSource);
    addCustom3DPiece({
      id: `p3d_${Date.now().toString(36)}`,
      name: `งานจาก Studio (${parts.length} ชิ้น)`,
      source: 'studio',
      studioParts: parts,
      attachTo: quickBone,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });
    onToast(`ดึงชิ้นส่วนจาก Studio ${parts.length} ชิ้น มาจัดวางบนตัวละครแล้ว`);
  };

  const updatePiece = (id: string, patch: Partial<Custom3DPieceConfig>) => {
    setDraftOutfit((prev) => ({
      ...prev,
      custom3dPieces: (prev.custom3dPieces || []).map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const removePiece = (id: string) => {
    setDraftOutfit((prev) => ({
      ...prev,
      custom3dPieces: (prev.custom3dPieces || []).filter((p) => p.id !== id),
    }));
    if (selectedPieceId === id) setSelectedPieceId(null);
  };

  const pieces = draftOutfit.custom3dPieces || [];
  const activePiece = pieces.find((p) => p.id === selectedPieceId) || pieces[0] || null;

  const filteredCommunity = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = communityList.filter(
      (item) =>
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.creatorName.toLowerCase().includes(q)
    );
    if (sortBy === 'likes') {
      return [...list].sort((a, b) => (b.likes || 0) - (a.likes || 0));
    }
    return list;
  }, [communityList, searchQuery, sortBy]);

  const handleLikeOutfit = async (id: string) => {
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch(`/api/outfits/${encodeURIComponent(id)}/like`, {
        method: 'POST',
        headers,
      });
      if (res.ok) {
        const data = (await res.json()) as { id: string; likes: number };
        setCommunityList((prev) =>
          prev.map((item) => (item.id === data.id ? { ...item, likes: data.likes } : item))
        );
      }
    } catch {
      // Ignore transient error
    }
  };

  const handleUploadOutfit = async () => {
    if (!authToken) {
      onRequireLogin();
      return;
    }
    const trimmed = uploadName.trim();
    if (trimmed.length < 2) {
      onToast('กรุณาตั้งชื่อชุดอย่างน้อย 2 ตัวอักษร');
      return;
    }
    const hasExternalAssets = (draftOutfit.custom3dPieces || []).some((p) => p.source === 'asset');
    setUploading(true);
    try {
      const res = await fetch('/api/outfits', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: trimmed,
          outfit: draftOutfit,
        }),
      });
      const data = (await res.json()) as { outfit?: CommunityOutfitRecord; error?: string };
      if (!res.ok || !data.outfit) {
        onToast(data.error || 'อัปโหลดชุดไม่สำเร็จ');
        return;
      }
      setCommunityList((prev) => [data.outfit!, ...prev]);
      setUploadName('');
      onEquipOutfit(draftOutfit, data.outfit.name);
      onToast(
        hasExternalAssets
          ? `อัปโหลดชุด "${data.outfit.name}" แล้ว (หมายเหตุ: โมเดลจากไฟล์ในเครื่องจะแสดงเฉพาะบนเครื่องของคุณ)`
          : `อัปโหลดและใส่ชุด "${data.outfit.name}" เรียบร้อย!`
      );
      setTab('community');
    } catch {
      onToast('เชื่อมต่อเซิร์ฟเวอร์อัปโหลดชุดไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 safe-pt safe-pb"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[94dvh] md:h-[92dvh] md:max-h-[860px] bg-[#14171d] border border-[#2c3342] rounded-xl overflow-y-auto md:overflow-hidden shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-center justify-between px-4 py-3 border-b border-[#282e3a] bg-[#181b22]">
          <div className="flex items-center gap-2.5">
            <Shirt className="w-4 h-4 text-amber-300" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                ห้องทำชุด &amp; แต่งตัว KoraBox Studio
              </h2>
              <p className="text-[11px] text-slate-400">
                วาด/นำเข้าชุด 2D • นำเข้าหรือสร้างโมเดล 3D มาจัดวางรอบตัว 9 ตำแหน่ง (เปลี่ยนได้นอกเกมเท่านั้น)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#222733] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Left: 3D Avatar Preview */}
          <div className="w-full md:w-72 shrink-0 border-b md:border-b-0 md:border-r border-[#282e3a] bg-[#0f141e] flex flex-col">
            <div ref={mountRef} className="relative h-44 sm:h-52 md:flex-1 md:min-h-[200px]">
              <div className="pointer-events-none absolute top-2.5 left-2.5 rounded bg-[#14171d]/85 border border-[#282e3a] px-2 py-0.5 text-[10px] text-slate-300">
                ลากหมุนดู 360°
              </div>
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className="absolute top-2 right-2 rounded bg-[#14171d]/90 border border-[#282e3a] hover:border-blue-500 px-2 py-1 text-[10px] text-slate-200 flex items-center gap-1 cursor-pointer"
                title={autoRotate ? 'หยุดหมุนอัตโนมัติ' : 'หมุนอัตโนมัติ'}
              >
                {autoRotate ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{autoRotate ? 'พัก' : 'หมุน'}</span>
              </button>
              <div className="absolute bottom-2 left-2 right-2 flex flex-wrap justify-center gap-1">
                {(
                  [
                    { id: 'full', label: 'ทั้งตัว' },
                    { id: 'head', label: 'หัว/ตัว' },
                    { id: 'back', label: 'ด้านหลัง' },
                    { id: 'legs', label: 'ขา/บูท' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => focusPreviewAngle(p.id)}
                    className="px-2 py-0.5 rounded bg-[#14171d]/90 border border-[#282e3a] hover:border-blue-400 text-[10px] text-slate-200 cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="p-3 border-t border-[#242a37] bg-[#141822] space-y-2">
              <button
                type="button"
                onClick={() => {
                  onEquipOutfit(draftOutfit);
                  onClose();
                }}
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>บันทึกและใส่ชุดนี้</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftOutfit({ ...DEFAULT_OUTFIT });
                  setSelectedPieceId(null);
                }}
                className="w-full flex items-center justify-center gap-1 py-1.5 rounded-md bg-[#1e2330] hover:bg-[#272e3e] text-[11px] text-slate-300 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>ล้างชุดเป็นค่าเริ่มต้น</span>
              </button>
            </div>
          </div>

          {/* Right: Tabs */}
          <div className="flex-1 min-w-0 flex flex-col">
            <nav className="flex items-center gap-1 px-4 pt-3 border-b border-[#282e3a] bg-[#161a22] overflow-x-auto">
              <button
                type="button"
                onClick={() => setTab('creator')}
                className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                  tab === 'creator'
                    ? 'border-blue-500 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5 text-cyan-400" />
                <span>สร้าง/ทำชุด 2D &amp; 3D</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('starter')}
                className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                  tab === 'starter'
                    ? 'border-blue-500 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>ชุดสำเร็จรูป ({STARTER_OUTFITS.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('community')}
                className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                  tab === 'community'
                    ? 'border-blue-500 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                <span>ชุดจากผู้เล่น ({communityList.length})</span>
              </button>
            </nav>

            <div className="flex-1 overflow-y-auto p-4">
              {tab === 'starter' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {STARTER_OUTFITS.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => setDraftOutfit(sanitizeOutfitClient(item.outfit))}
                      className="rounded-lg border border-[#282e3a] bg-[#181b22] hover:border-blue-500/60 p-3 space-y-2.5 cursor-pointer transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100 truncate">{item.name}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">{item.description}</div>
                        </div>
                        <OutfitPreviewSwatches outfit={item.outfit} />
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[10px] text-slate-500 truncate">
                          เสื้อ 3D: {SHIRTS_3D.find((s) => s.id === (item.outfit.shirt3d || 'none'))?.label}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const clean = sanitizeOutfitClient(item.outfit);
                            setDraftOutfit(clean);
                            onEquipOutfit(clean, item.name);
                          }}
                          className="px-2.5 py-1 rounded bg-blue-600/80 hover:bg-blue-500 text-[11px] font-medium text-white cursor-pointer shrink-0"
                        >
                          ใส่ชุดนี้
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'community' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="ค้นหาชื่อชุด หรือชื่อผู้สร้าง..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[#111317] border border-[#282e3a] text-xs text-slate-100 outline-none focus:border-blue-500"
                      />
                    </div>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as 'newest' | 'likes')}
                      className="rounded-md bg-[#111317] border border-[#282e3a] px-2.5 py-1.5 text-xs text-slate-200 outline-none cursor-pointer"
                    >
                      <option value="newest">มาใหม่ล่าสุด</option>
                      <option value="likes">ยอดถูกใจสูงสุด</option>
                    </select>
                  </div>

                  {loadingCommunity ? (
                    <div className="py-12 text-center text-xs text-slate-400">กำลังโหลดชุดจากผู้เล่น...</div>
                  ) : filteredCommunity.length === 0 ? (
                    <div className="border border-dashed border-[#282e3a] rounded-lg py-10 px-4 text-center space-y-2">
                      <div className="text-xs text-slate-300">ยังไม่มีชุดที่ผู้เล่นอัปโหลดในขณะนี้</div>
                      <button
                        type="button"
                        onClick={() => setTab('creator')}
                        className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-xs text-white font-medium cursor-pointer"
                      >
                        เป็นคนแรกที่อัปโหลดชุด!
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {filteredCommunity.map((item) => (
                        <div
                          key={item.id}
                          onClick={() => setDraftOutfit(sanitizeOutfitClient(item.outfit))}
                          className="rounded-lg border border-[#282e3a] bg-[#181b22] hover:border-blue-500/60 p-3 space-y-2.5 cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-100 truncate">{item.name}</div>
                              <div className="text-[11px] text-slate-400">โดย {item.creatorName}</div>
                            </div>
                            <OutfitPreviewSwatches outfit={item.outfit} />
                          </div>
                          <div className="flex items-center justify-between pt-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleLikeOutfit(item.id);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#12151c] border border-[#282e3a] hover:border-rose-500/50 text-[11px] text-rose-300 cursor-pointer"
                            >
                              <Heart className="w-3 h-3" />
                              <span className="font-mono-num">{item.likes || 0}</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const clean = sanitizeOutfitClient(item.outfit);
                                setDraftOutfit(clean);
                                onEquipOutfit(clean, item.name);
                              }}
                              className="px-2.5 py-1 rounded bg-blue-600/80 hover:bg-blue-500 text-[11px] font-medium text-white cursor-pointer"
                            >
                              ใส่ชุดนี้
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'creator' && (
                <div className="space-y-4">
                  {/* Modular sub-tabs */}
                  <div className="flex flex-wrap items-center gap-1.5 bg-[#101319] p-1 rounded-lg border border-[#282e3a]">
                    <button
                      type="button"
                      onClick={() => setCreatorSubTab('clothes2d')}
                      className={`flex-1 min-w-[130px] py-1.5 px-2.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                        creatorSubTab === 'clothes2d'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      1. ชุด 2D (ค่าเริ่มต้น)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreatorSubTab('clothes3d')}
                      className={`flex-1 min-w-[130px] py-1.5 px-2.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                        creatorSubTab === 'clothes3d'
                          ? 'bg-cyan-600 text-white'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      2. ชุด 3D (ตัวเลือกเสริม)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreatorSubTab('accessories')}
                      className={`flex-1 min-w-[130px] py-1.5 px-2.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                        creatorSubTab === 'accessories'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      3. เครื่องประดับ 3D (ตัวเลือกเสริม)
                    </button>
                  </div>

                  {creatorSubTab === 'clothes2d' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5 bg-[#181b22] border border-[#282e3a] rounded-lg p-3">
                          <div className="text-[11px] font-medium text-slate-300">สีผิวตัวละคร (Skin Color)</div>
                          <input
                            type="color"
                            value={draftOutfit.skinColor}
                            onChange={(e) => setDraftOutfit({ ...draftOutfit, skinColor: e.target.value })}
                            className="w-full h-9 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                          />
                        </div>
                        <label className="space-y-1.5 bg-[#181b22] border border-[#282e3a] rounded-lg p-3">
                          <div className="text-[11px] font-medium text-slate-300">ใบหน้า (Face Style)</div>
                          <select
                            value={draftOutfit.faceStyle}
                            onChange={(e) =>
                              setDraftOutfit({ ...draftOutfit, faceStyle: e.target.value as FaceStyle })
                            }
                            className="w-full bg-[#111317] border border-[#282e3a] rounded px-2.5 py-2 text-xs text-slate-100"
                          >
                            {FACE_STYLES.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <SlotSelector
                          label="ลายพื้นฐาน เสื้อ 2D"
                          value={draftOutfit.shirtPattern}
                          color={draftOutfit.shirtColor}
                          options={SHIRT_2D_PATTERNS}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, shirtPattern: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, shirtColor: c })}
                        />
                        <SlotSelector
                          label="ลายพื้นฐาน กางเกง 2D"
                          value={draftOutfit.pantsPattern || 'solid'}
                          color={draftOutfit.pantsColor}
                          options={PANTS_2D_PATTERNS}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, pantsPattern: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, pantsColor: c })}
                        />
                      </div>

                      <ClothingDesigner2D
                        outfit={draftOutfit}
                        onChangeOutfit={setDraftOutfit}
                        onToast={onToast}
                      />
                    </div>
                  )}

                  {creatorSubTab === 'clothes3d' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/30 bg-cyan-950/20 px-3 py-2 text-[11px] text-cyan-100">
                        <span>
                          ชุด 3D เป็นตัวเลือกเสริมเท่านั้น — ค่าเริ่มต้นของตัวละครจะใช้ชุด 2D แบบคลาสสิก
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftOutfit((prev) => ({
                              ...prev,
                              shirt3d: 'none',
                              pants3d: 'none',
                              custom3dPieces: [],
                            }))
                          }
                          className="px-2 py-1 rounded bg-[#181b22] hover:bg-[#232a38] border border-[#2c3445] text-[10px] font-medium text-slate-200 cursor-pointer shrink-0"
                        >
                          ปิดชุด 3D (กลับเป็นชุด 2D ล้วน)
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <SlotSelector
                          label="เสื้อ 3D พื้นฐาน (Layered Shirt)"
                          value={draftOutfit.shirt3d || 'none'}
                          color={draftOutfit.shirt3dColor || '#1e293b'}
                          options={SHIRTS_3D}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, shirt3d: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, shirt3dColor: c })}
                        />
                        <SlotSelector
                          label="กางเกง 3D พื้นฐาน (Layered Pants)"
                          value={draftOutfit.pants3d || 'none'}
                          color={draftOutfit.pants3dColor || '#0f172a'}
                          options={PANTS_3D}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, pants3d: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, pants3dColor: c })}
                        />
                      </div>

                      {/* 3D Layered Outerwear Bulk / Clearance Sliders */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#161a24] border border-[#282e3a] rounded-lg p-3">
                        <label className="space-y-1 text-[11px]">
                          <div className="flex items-center justify-between text-slate-300">
                            <span>ความพองแขน/ตัว เสื้อ 3D (กันแขนจม)</span>
                            <span className="font-mono-num text-cyan-300">
                              +{(draftOutfit.clothingFit?.shirt3dBulk ?? 0.03).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={0.18}
                            step={0.01}
                            value={draftOutfit.clothingFit?.shirt3dBulk ?? 0.03}
                            onChange={(e) =>
                              setDraftOutfit((prev) => ({
                                ...prev,
                                clothingFit: {
                                  ...(prev.clothingFit || {}),
                                  shirt3dBulk: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-cyan-400 cursor-pointer"
                          />
                        </label>
                        <label className="space-y-1 text-[11px]">
                          <div className="flex items-center justify-between text-slate-300">
                            <span>ความพองขากางเกง 3D (กันขาจม)</span>
                            <span className="font-mono-num text-cyan-300">
                              +{(draftOutfit.clothingFit?.pants3dBulk ?? 0.03).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={0.18}
                            step={0.01}
                            value={draftOutfit.clothingFit?.pants3dBulk ?? 0.03}
                            onChange={(e) =>
                              setDraftOutfit((prev) => ({
                                ...prev,
                                clothingFit: {
                                  ...(prev.clothingFit || {}),
                                  pants3dBulk: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-cyan-400 cursor-pointer"
                          />
                        </label>
                      </div>

                      {/* Add Custom 3D Models (External + Studio-created + Quick Build) */}
                      <div className="rounded-lg border border-cyan-500/30 bg-[#141a24] p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-cyan-200">
                              นำเข้าโมเดล 3D จากภายนอก หรือใช้โมเดลที่สร้างใน Studio มาจัดวางเป็นชุด
                            </div>
                            <div className="text-[11px] text-slate-400">
                              รองรับไฟล์ .glb / .gltf / .obj หรือชิ้นส่วนที่สร้างใน KoraBox Studio แล้วปรับตำแหน่ง/หมุน/ขนาดได้อิสระ
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-400">จุดติดเริ่มต้น:</span>
                            <select
                              value={quickBone}
                              onChange={(e) => setQuickBone(e.target.value as OutfitAttachBone)}
                              className="bg-[#101319] border border-[#282e3a] rounded px-2 py-1 text-[11px] text-slate-200"
                            >
                              {ATTACH_BONES.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Actions row */}
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            <span>นำเข้าโมเดล 3D ใหม่ (.glb/.gltf/.obj)</span>
                            <input
                              type="file"
                              accept=".glb,.gltf,.obj"
                              className="hidden"
                              onChange={(e) => {
                                void handleImportExternal3DModel(e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>

                          {studioObjects && studioObjects.length > 0 && (
                            <button
                              type="button"
                              onClick={handleGrabActiveStudioSceneParts}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              <Box className="w-3.5 h-3.5" />
                              <span>ดึงโมเดลจากฉาก Studio ปัจจุบัน</span>
                            </button>
                          )}

                          {/* Quick inline 3D part creator */}
                          <div className="flex items-center gap-1.5 bg-[#101319] border border-[#282e3a] rounded-md px-2 py-1">
                            <select
                              value={quickShape}
                              onChange={(e) =>
                                setQuickShape(e.target.value as StudioOutfitPartSpec['shape'])
                              }
                              className="bg-transparent text-[11px] text-slate-200 outline-none"
                            >
                              <option value="block">สร้างบล็อก 3D</option>
                              <option value="sphere">สร้างทรงกลม 3D</option>
                              <option value="cylinder">สร้างทรงกระบอก 3D</option>
                              <option value="wedge">สร้างทรงลาด 3D</option>
                            </select>
                            <input
                              type="color"
                              value={quickColor}
                              onChange={(e) => setQuickColor(e.target.value)}
                              className="w-5 h-5 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                            />
                            <button
                              type="button"
                              onClick={handleAddQuickPrimitivePiece}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] text-white cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>เพิ่มชิ้นส่วน</span>
                            </button>
                          </div>
                        </div>

                        {/* Library lists: Imported external 3D + Saved Studio 3D */}
                        {(importedModels.length > 0 || studioModels.length > 0) && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                            {studioModels.length > 0 && (
                              <div className="bg-[#101319] border border-[#262c38] rounded-md p-2.5 space-y-1.5">
                                <div className="text-[11px] font-medium text-indigo-300">
                                  โมเดลที่บันทึกจาก Studio ({studioModels.length})
                                </div>
                                <div className="max-h-28 overflow-y-auto space-y-1">
                                  {studioModels.map((m) => (
                                    <div
                                      key={m.id}
                                      className="flex items-center justify-between gap-1.5 bg-[#171c26] px-2 py-1 rounded text-[11px]"
                                    >
                                      <span className="truncate text-slate-200">
                                        {m.name} ({m.parts.length} ชิ้น)
                                      </span>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => handleAddStudioModelPiece(m)}
                                          className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] cursor-pointer"
                                        >
                                          สวมใส่
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setStudioModels(deleteStudioOutfitModel(m.id))}
                                          className="p-0.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                                          title="ลบโมเดลนี้จากคลัง"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {importedModels.length > 0 && (
                              <div className="bg-[#101319] border border-[#262c38] rounded-md p-2.5 space-y-1.5">
                                <div className="text-[11px] font-medium text-cyan-300">
                                  โมเดล 3D ที่นำเข้าจากภายนอก ({importedModels.length})
                                </div>
                                <div className="max-h-28 overflow-y-auto space-y-1">
                                  {importedModels.map((ast) => (
                                    <div
                                      key={ast.id}
                                      className="flex items-center justify-between gap-1.5 bg-[#171c26] px-2 py-1 rounded text-[11px]"
                                    >
                                      <span className="truncate text-slate-200" title={ast.fileName}>
                                        {ast.name} ({formatAssetBytes(ast.sizeBytes)})
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleAddImportedAssetPiece(ast)}
                                        className="px-2 py-0.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] cursor-pointer shrink-0"
                                      >
                                        สวมใส่
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Equipped 3D Pieces List + Transform Inspector */}
                      <div className="rounded-lg border border-[#282e3a] bg-[#161a23] p-3.5 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="text-xs font-semibold text-slate-100">
                            โมเดล 3D ที่กำลังสวมและจัดวาง ({pieces.length}/12)
                          </div>
                          {pieces.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setDraftOutfit({ ...draftOutfit, custom3dPieces: [] });
                                setSelectedPieceId(null);
                              }}
                              className="text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
                            >
                              ถอดโมเดล 3D ทั้งหมด
                            </button>
                          )}
                        </div>

                        {pieces.length === 0 ? (
                          <div className="text-center py-5 text-[11px] text-slate-500 border border-dashed border-[#282e3a] rounded-md">
                            ยังไม่มีโมเดล 3D เพิ่มเติม กดนำเข้าไฟล์ .glb/.gltf/.obj หรือสร้างชิ้นส่วนด้านบนเพื่อนำมาติดบนตัวละครได้เลย
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr] gap-3">
                            {/* Pieces list */}
                            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                              {pieces.map((p) => {
                                const isSel = activePiece?.id === p.id;
                                return (
                                  <div
                                    key={p.id}
                                    onClick={() => setSelectedPieceId(p.id)}
                                    className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-md border text-xs cursor-pointer ${
                                      isSel
                                        ? 'bg-cyan-600/20 border-cyan-500/60 text-white'
                                        : 'bg-[#11141b] border-[#282e3a] text-slate-300 hover:border-slate-500'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="truncate font-medium text-[11px]">{p.name}</div>
                                      <div className="text-[10px] text-slate-400">
                                        {p.source === 'asset' ? 'โมเดลภายนอก' : 'สร้างในสตูดิโอ'} •{' '}
                                        {ATTACH_BONES.find((b) => b.id === p.attachTo)?.id}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        removePiece(p.id);
                                      }}
                                      className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 shrink-0 cursor-pointer"
                                      title="ถอดชิ้นนี้"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>

                            {/* Selected piece position/rotation/scale/bone editor */}
                            {activePiece && (
                              <div className="bg-[#11141b] border border-[#282e3a] rounded-md p-3 space-y-2.5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <label className="space-y-1">
                                    <span className="text-[10px] text-slate-400">ชื่อชิ้นส่วน</span>
                                    <input
                                      type="text"
                                      value={activePiece.name}
                                      onChange={(e) =>
                                        updatePiece(activePiece.id, { name: e.target.value.slice(0, 32) })
                                      }
                                      className="w-full bg-[#181c26] border border-[#2c3445] rounded px-2 py-1 text-xs text-slate-100 outline-none"
                                    />
                                  </label>
                                  <label className="space-y-1">
                                    <span className="text-[10px] text-slate-400">ตำแหน่งกระดูก (Attach Bone)</span>
                                    <select
                                      value={activePiece.attachTo}
                                      onChange={(e) =>
                                        updatePiece(activePiece.id, {
                                          attachTo: e.target.value as OutfitAttachBone,
                                        })
                                      }
                                      className="w-full bg-[#181c26] border border-[#2c3445] rounded px-2 py-1 text-xs text-slate-100 outline-none"
                                    >
                                      {ATTACH_BONES.map((b) => (
                                        <option key={b.id} value={b.id}>
                                          {b.label}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                </div>

                                {/* Position XYZ */}
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                                    <span>ตำแหน่ง (Position X / Y / Z)</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updatePiece(activePiece.id, {
                                          position: [0, 0, 0],
                                          rotation: [0, 0, 0],
                                          scale: [1, 1, 1],
                                        })
                                      }
                                      className="text-cyan-400 hover:underline cursor-pointer"
                                    >
                                      รีเซ็ตตำแหน่ง/ขนาด
                                    </button>
                                  </div>
                                  <div className="grid grid-cols-3 gap-2">
                                    {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                                      <label key={axis} className="space-y-0.5">
                                        <div className="flex justify-between text-[10px] font-mono-num text-slate-300">
                                          <span>{axis}</span>
                                          <span>{activePiece.position[idx].toFixed(2)}</span>
                                        </div>
                                        <input
                                          type="range"
                                          min={-1.5}
                                          max={1.5}
                                          step={0.02}
                                          value={activePiece.position[idx]}
                                          onChange={(e) => {
                                            const next: [number, number, number] = [...activePiece.position];
                                            next[idx] = Number(e.target.value);
                                            updatePiece(activePiece.id, { position: next });
                                          }}
                                          className="w-full accent-cyan-400 cursor-pointer"
                                        />
                                      </label>
                                    ))}
                                  </div>
                                </div>

                                {/* Rotation XYZ */}
                                <div className="space-y-1">
                                  <div className="text-[10px] text-slate-400">หมุน (Rotation X / Y / Z องศา)</div>
                                  <div className="grid grid-cols-3 gap-2">
                                    {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                                      <label key={axis} className="space-y-0.5">
                                        <div className="flex justify-between text-[10px] font-mono-num text-slate-300">
                                          <span>{axis}</span>
                                          <span>{Math.round(activePiece.rotation[idx])}°</span>
                                        </div>
                                        <input
                                          type="range"
                                          min={-180}
                                          max={180}
                                          step={5}
                                          value={activePiece.rotation[idx]}
                                          onChange={(e) => {
                                            const next: [number, number, number] = [...activePiece.rotation];
                                            next[idx] = Number(e.target.value);
                                            updatePiece(activePiece.id, { rotation: next });
                                          }}
                                          className="w-full accent-amber-400 cursor-pointer"
                                        />
                                      </label>
                                    ))}
                                  </div>
                                </div>

                                {/* Scale XYZ + Tint */}
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                                    <span>ขนาด (Scale X / Y / Z)</span>
                                    <div className="flex items-center gap-1">
                                      {[0.5, 1, 1.5].map((u) => (
                                        <button
                                          key={u}
                                          type="button"
                                          onClick={() => updatePiece(activePiece.id, { scale: [u, u, u] })}
                                          className="px-1.5 py-0.5 rounded bg-[#1a202c] hover:bg-[#252d3d] text-slate-200 cursor-pointer"
                                        >
                                          {u}x
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-3 gap-2">
                                    {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                                      <label key={axis} className="space-y-0.5">
                                        <div className="flex justify-between text-[10px] font-mono-num text-slate-300">
                                          <span>{axis}</span>
                                          <span>{activePiece.scale[idx].toFixed(2)}</span>
                                        </div>
                                        <input
                                          type="range"
                                          min={0.1}
                                          max={3}
                                          step={0.05}
                                          value={activePiece.scale[idx]}
                                          onChange={(e) => {
                                            const next: [number, number, number] = [...activePiece.scale];
                                            next[idx] = Number(e.target.value);
                                            updatePiece(activePiece.id, { scale: next });
                                          }}
                                          className="w-full accent-emerald-400 cursor-pointer"
                                        />
                                      </label>
                                    ))}
                                  </div>
                                </div>

                                {/* Tint Color */}
                                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#202634]">
                                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(activePiece.tintColor)}
                                      onChange={(e) =>
                                        updatePiece(activePiece.id, {
                                          tintColor: e.target.checked ? '#38bdf8' : undefined,
                                        })
                                      }
                                      className="accent-blue-500"
                                    />
                                    <span>ย้อมสีทับโมเดล (Tint Color)</span>
                                  </label>
                                  {activePiece.tintColor && (
                                    <input
                                      type="color"
                                      value={activePiece.tintColor}
                                      onChange={(e) =>
                                        updatePiece(activePiece.id, { tintColor: e.target.value })
                                      }
                                      className="w-8 h-6 rounded border border-[#2c3445] bg-transparent cursor-pointer"
                                    />
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {creatorSubTab === 'accessories' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <SlotSelector
                          label="หัว (Head)"
                          value={draftOutfit.hatType}
                          color={draftOutfit.hatColor}
                          options={HEAD_ACCESSORIES}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, hatType: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, hatColor: c })}
                        />
                        <SlotSelector
                          label="บนตัว / อก-เอว (Torso)"
                          value={draftOutfit.torsoAccessory || 'none'}
                          color={draftOutfit.torsoAccessoryColor || '#ef4444'}
                          options={TORSO_ACCESSORIES}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, torsoAccessory: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, torsoAccessoryColor: c })}
                        />
                        <SlotSelector
                          label="บนหลัง (Back)"
                          value={draftOutfit.backAccessory}
                          color={draftOutfit.backColor}
                          options={BACK_ACCESSORIES}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, backAccessory: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, backColor: c })}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <SlotSelector
                          label="ไหล่ซ้าย (Left Shoulder)"
                          value={draftOutfit.leftShoulderAccessory || 'none'}
                          color={draftOutfit.leftShoulderColor || '#94a3b8'}
                          options={SHOULDER_ACCESSORIES}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, leftShoulderAccessory: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, leftShoulderColor: c })}
                        />
                        <SlotSelector
                          label="ไหล่ขวา (Right Shoulder)"
                          value={draftOutfit.rightShoulderAccessory || 'none'}
                          color={draftOutfit.rightShoulderColor || '#94a3b8'}
                          options={SHOULDER_ACCESSORIES}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, rightShoulderAccessory: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, rightShoulderColor: c })}
                        />

                        <SlotSelector
                          label="แขนซ้าย (Left Arm)"
                          value={draftOutfit.leftArmAccessory || 'none'}
                          color={draftOutfit.leftArmColor || '#334155'}
                          options={ARM_ACCESSORIES}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, leftArmAccessory: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, leftArmColor: c })}
                        />
                        <SlotSelector
                          label="แขนขวา (Right Arm)"
                          value={draftOutfit.rightArmAccessory || 'none'}
                          color={draftOutfit.rightArmColor || '#334155'}
                          options={ARM_ACCESSORIES}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, rightArmAccessory: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, rightArmColor: c })}
                        />

                        <SlotSelector
                          label="ขาซ้าย (Left Leg)"
                          value={draftOutfit.leftLegAccessory || 'none'}
                          color={draftOutfit.leftLegColor || '#334155'}
                          options={LEG_ACCESSORIES}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, leftLegAccessory: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, leftLegColor: c })}
                        />
                        <SlotSelector
                          label="ขาขวา (Right Leg)"
                          value={draftOutfit.rightLegAccessory || 'none'}
                          color={draftOutfit.rightLegColor || '#334155'}
                          options={LEG_ACCESSORIES}
                          onChangeValue={(v) => setDraftOutfit({ ...draftOutfit, rightLegAccessory: v })}
                          onChangeColor={(c) => setDraftOutfit({ ...draftOutfit, rightLegColor: c })}
                        />
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftOutfit((prev) => ({
                              ...prev,
                              rightShoulderAccessory: prev.leftShoulderAccessory,
                              rightShoulderColor: prev.leftShoulderColor,
                              rightArmAccessory: prev.leftArmAccessory,
                              rightArmColor: prev.leftArmColor,
                              rightLegAccessory: prev.leftLegAccessory,
                              rightLegColor: prev.leftLegColor,
                            }))
                          }
                          className="px-2.5 py-1 rounded bg-[#1d222d] border border-[#2d3545] hover:border-blue-400 text-[11px] text-slate-300 cursor-pointer"
                        >
                          คัดลอกของฝั่งซ้าย → ขวาทั้งหมด
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Upload to community outfits */}
                  <div className="bg-[#12161f] border border-blue-500/30 rounded-lg p-3.5 space-y-2.5">
                    <div>
                      <div className="text-xs font-semibold text-slate-100">อัปโหลดชุดเข้าชุมชน KoraBox</div>
                      <div className="text-[11px] text-slate-400">
                        {currentUsername
                          ? `อัปโหลดในชื่อผู้สร้าง: ${currentUsername}`
                          : 'ต้องเข้าสู่ระบบก่อนจึงจะอัปโหลดชุดให้ผู้เล่นอื่นได้'}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={uploadName}
                        onChange={(e) => setUploadName(e.target.value.slice(0, 36))}
                        placeholder="ตั้งชื่อชุดของคุณ เช่น Cyber Gold..."
                        className="flex-1 min-w-[180px] bg-[#111317] border border-[#282e3a] focus:border-blue-500 rounded-md px-3 py-1.5 text-xs text-slate-100 outline-none"
                      />
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={handleUploadOutfit}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploading ? 'กำลังอัปโหลด...' : authToken ? 'อัปโหลดและใส่เลย' : 'เข้าสู่ระบบเพื่ออัปโหลด'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
