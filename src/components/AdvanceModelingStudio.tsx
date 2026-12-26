import {
  Anchor,
  ArrowLeft,
  Bone,
  Box,
  Camera,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Combine,
  Copy,
  Download,
  Eye,
  EyeOff,
  Flame,
  FlipHorizontal2,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Link2,
  Lock,
  Maximize2,
  Move,
  Orbit,
  Paintbrush,
  Palette,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Scissors,
  ShieldCheck,
  Shirt,
  Sliders,
  Smile,
  Sparkles,
  Spline,
  Sun,
  Trash2,
  Undo2,
  Ungroup,
  Unlock,
  Unlink,
  Upload,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  analyzeRigBalance,
  applyLbsSkinningToGeometry,
  applyMeshApplyScale,
  applyMeshArrayModifier,
  applyMeshBend,
  applyMeshInflate,
  applyMeshNoise,
  applyMeshRecenterPivot,
  applyMeshSmooth,
  applyMeshSubdivide,
  applyMeshTaper,
  applyMeshTwist,
  applySculptBrush,
  applyWeightHeatmapColors,
  autoBindPartsToBones,
  buildStudioSceneObjectFromAsset,
  computeAutoVertexWeights,
  computeBonePoseTransforms,
  createBoneAtPart,
  createModelingPart,
  createRigBones,
  createStarterModelingProject,
  createWeldConstraint,
  deleteBoneSafe,
  deserializeGeometry,
  ensurePartVertexWeights,
  exportModelingProjectToGlb,
  exportModelingProjectToJson,
  exportModelingProjectToObj,
  extrudeChildBone,
  getPartVertexCount,
  getWeldedDescendants,
  mixPartsIntoOne,
  modelingProjectToWearableParts,
  normalizeVertexWeights,
  paintVertexWeightsAtHit,
  parseModelingProjectJson,
  reparentBone,
  resolvePartWorldTransform,
  serializeGeometry,
  symmetrizeBones,
  syncWeldedChildrenFromParent,
  type ModelingBone,
  type ModelingCategory,
  type ModelingGroup,
  type ModelingPart,
  type ModelingPrimitiveKind,
  type ModelingProject,
  type ModelingRigPreset,
  type ModelingStudioMode,
  type ModelingWeld,
  type SculptBrushKind,
  type WearableSlot,
  type WeightPaintBrushKind,
} from '../engine/modelingEngine.ts';
import {
  applyBooleanCsg,
  applyCurveSpecToPart,
  applyMeshBevelSoft,
  applyMeshDecimate,
  applyMeshDoubleSubdiv,
  applyMeshExtrudeRegion,
  applyMeshLoopCut,
  applyMeshMirrorBake,
  applyMeshSolidify,
  applyProportionalVertexMove,
  createCurveHairPart,
  evaluateShapeKeysIntoPositions,
  generateProceduralTextureDataUrl,
  getClayMatCapTexture,
  getToonGradientTexture,
  type LightingRigPreset,
  type ModelingCurveSpec,
  type ModelingReferencePlane,
  type ModelingShapeKey,
  type ProceduralTexturePreset,
  type ProportionalFalloff,
  type ViewportShadingMode,
} from '../engine/modelingProTools.ts';
import type {
  OutfitAttachBone,
  SceneObject,
  StudioSavedOutfitModel,
  Vec3,
} from '../engine/types.ts';
import { saveImportedAsset } from '../storage/assetStore.ts';
import { saveStudioOutfitModel } from '../engine/outfitCatalog.ts';
import { listLocalProjects, type LocalProjectSummary } from '../storage/localStore.ts';
import {
  deleteModelingPreset,
  deleteSpawnableModel,
  listModelingPresets,
  listSpawnableModels,
  saveModelingPreset,
  saveSpawnableModel,
  type SpawnableModelRecord,
} from '../storage/modelingStore.ts';

interface AdvanceModelingStudioProps {
  returnTarget: 'lobby' | 'editor';
  projectName?: string;
  currentProjectId?: string;
  onBack: () => void;
  onUploadToStudio: (obj: SceneObject, source: ModelingProject) => void;
  onUploadToProject?: (projectId: string, obj: SceneObject, source: ModelingProject) => Promise<void> | void;
  onEquipWearable?: (
    model: StudioSavedOutfitModel,
    autoEquip: boolean,
    attachTo?: OutfitAttachBone
  ) => void;
  onToast: (msg: string) => void;
}

const PRIMITIVE_GROUPS: Array<{
  title: string;
  items: Array<{ id: ModelingPrimitiveKind; label: string }>;
}> = [
  {
    title: 'พื้นฐาน (Basic)',
    items: [
      { id: 'box', label: 'Cube' },
      { id: 'sphere', label: 'Sphere' },
      { id: 'icosphere', label: 'IcoSphere' },
      { id: 'capsule', label: 'Capsule' },
      { id: 'cylinder', label: 'Cylinder' },
      { id: 'cone', label: 'Cone' },
      { id: 'pyramid', label: 'Pyramid' },
      { id: 'prism', label: 'Prism' },
      { id: 'torus', label: 'Torus' },
      { id: 'plane', label: 'Plane' },
      { id: 'wedge', label: 'Wedge' },
    ],
  },
  {
    title: 'วิศวกรรม & รูปทรงซับซ้อน',
    items: [
      { id: 'torus_knot', label: 'Knot' },
      { id: 'pipe', label: 'Pipe' },
      { id: 'arch', label: 'Arch' },
      { id: 'crystal', label: 'Crystal' },
      { id: 'visor', label: 'Visor' },
    ],
  },
  {
    title: 'ตัวละคร & แอคเซสซอรี่',
    items: [
      { id: 'hair_strand', label: 'Hair Lock' },
      { id: 'cat_ear', label: 'Cat Ear' },
      { id: 'horn', label: 'Horn' },
      { id: 'wing', label: 'Wing' },
      { id: 'cape_plane', label: 'Cape' },
      { id: 'armor_plate', label: 'Armor' },
      { id: 'halo_ring', label: 'Halo' },
      { id: 'blade', label: 'Sword' },
      { id: 'shield', label: 'Shield' },
    ],
  },
];

const QUICK_POSES: Array<{ id: string; label: string; apply: (b: ModelingBone) => Vec3 }> = [
  { id: 'rest', label: 'Rest', apply: () => [0, 0, 0] },
  {
    id: 'tpose',
    label: 'T-Pose',
    apply: (b) => {
      if (b.id === 'leftArm' || b.id === 'upperArmL') return [0, 0, 1.48];
      if (b.id === 'rightArm' || b.id === 'upperArmR') return [0, 0, -1.48];
      return [0, 0, 0];
    },
  },
  {
    id: 'wave',
    label: 'Wave',
    apply: (b) => {
      if (b.id === 'rightArm' || b.id === 'upperArmR') return [0, 0, -2.2];
      if (b.id === 'foreArmR') return [-0.45, 0, -0.3];
      if (b.id === 'head') return [0, 0.25, 0.1];
      return [0, 0, 0];
    },
  },
  {
    id: 'hero',
    label: 'Hero',
    apply: (b) => {
      if (b.id === 'leftArm' || b.id === 'upperArmL') return [-0.25, 0, 0.35];
      if (b.id === 'rightArm' || b.id === 'upperArmR') return [-0.85, -0.25, -0.4];
      if (b.id === 'leftLeg' || b.id === 'upperLegL') return [-0.28, 0, 0.15];
      if (b.id === 'rightLeg' || b.id === 'upperLegR') return [0.3, 0, -0.15];
      if (b.id === 'torso' || b.id === 'chest') return [0.1, 0.2, 0];
      return [0, 0, 0];
    },
  },
  {
    id: 'bend',
    label: 'Bend Test',
    apply: (b) => {
      if (b.id === 'leftArm' || b.id === 'upperArmL') return [-0.8, 0, 0.65];
      if (b.id === 'rightArm' || b.id === 'upperArmR') return [-0.8, 0, -0.65];
      if (b.id === 'foreArmL' || b.id === 'foreArmR') return [-1.15, 0, 0];
      if (b.id === 'lowerLegL' || b.id === 'lowerLegR') return [1.1, 0, 0];
      if (b.id === 'head') return [0.3, -0.2, 0];
      return [0, 0, 0];
    },
  },
  {
    id: 'sit',
    label: 'Sit',
    apply: (b) => {
      if (b.id === 'leftLeg' || b.id === 'upperLegL') return [-1.45, 0, 0.08];
      if (b.id === 'rightLeg' || b.id === 'upperLegR') return [-1.45, 0, -0.08];
      if (b.id === 'lowerLegL' || b.id === 'lowerLegR') return [1.35, 0, 0];
      return [0, 0, 0];
    },
  },
];

const WEARABLE_SLOTS: Array<{ id: WearableSlot; label: string }> = [
  { id: 'hat', label: 'หมวก / เครื่องประดับหัว' },
  { id: 'hair', label: 'ทรงผม (Hair)' },
  { id: 'face', label: 'หน้ากาก / แว่น' },
  { id: 'shirt', label: 'เสื้อ / เกราะอก' },
  { id: 'pants', label: 'กางเกง / กระโปรง' },
  { id: 'cape', label: 'ผ้าคลุมหลัง (Cape)' },
  { id: 'wings', label: 'ปีก / แบ็คแพ็ก' },
  { id: 'hand', label: 'อาวุธ / ของถือมือ' },
  { id: 'full_avatar', label: 'ทั้งตัว (Full Avatar)' },
];

function cloneProject(p: ModelingProject): ModelingProject {
  return JSON.parse(JSON.stringify(p)) as ModelingProject;
}

function downloadFileBlob(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
}

export function AdvanceModelingStudio({
  returnTarget,
  projectName,
  currentProjectId,
  onBack,
  onUploadToStudio,
  onUploadToProject,
  onEquipWearable,
  onToast,
}: AdvanceModelingStudioProps) {
  const [project, setProject] = useState<ModelingProject>(() =>
    createStarterModelingProject('blank')
  );
  const [modelContextMenu, setModelContextMenu] = useState<{
    partId: string | null;
    x: number;
    y: number;
  } | null>(null);
  const outlinerHoldTimerRef = useRef<number | null>(null);
  const [presets, setPresets] = useState<ModelingProject[]>([]);
  const [spawnLibrary, setSpawnLibrary] = useState<SpawnableModelRecord[]>([]);
  const [localProjects, setLocalProjects] = useState<LocalProjectSummary[]>([]);
  const [targetProjectId, setTargetProjectId] = useState<string>(currentProjectId || '__current__');

  // Selection (Multi-Select for Desktop & Mobile!)
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [selectedPartIds, setSelectedPartIds] = useState<string[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedBoneId, setSelectedBoneId] = useState<string | null>(null);
  const [selectedVertexIdx, setSelectedVertexIdx] = useState<number | null>(null);

  // Modes & Transform
  const [mode, setMode] = useState<ModelingStudioMode>('object');
  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate' | 'scale'>('translate');
  const [transformSpace, setTransformSpace] = useState<'local' | 'world'>('local');
  const [snapEnabled, setSnapEnabled] = useState(false);

  // Sculpt Settings
  const [sculptBrush, setSculptBrush] = useState<SculptBrushKind>('inflate');
  const [sculptRadius, setSculptRadius] = useState(0.32);
  const [sculptStrength, setSculptStrength] = useState(0.55);
  const [symmetryX, setSymmetryX] = useState(true);

  // Weight Paint Settings
  const [weightBrush, setWeightBrush] = useState<WeightPaintBrushKind>('paint');
  const [weightValue, setWeightValue] = useState(0.85);
  const [weightRadius, setWeightRadius] = useState(0.38);
  const [weightStrength, setWeightStrength] = useState(0.65);

  // View Options & Pro Shading / Render
  const [showBones, setShowBones] = useState(true);
  const [xrayBones, setXrayBones] = useState(true);
  const [wireframeOverlay, setWireframeOverlay] = useState(false);
  const [impactPreview, setImpactPreview] = useState(false);
  const [busyExport, setBusyExport] = useState(false);
  const [shadingMode, setShadingMode] = useState<ViewportShadingMode>('pbr');
  const [outlineEnabled, setOutlineEnabled] = useState(false);
  const [outlineThickness, setOutlineThickness] = useState(0.025);
  const [outlineColor, setOutlineColor] = useState('#050609');
  const [lightingPreset, setLightingPreset] = useState<LightingRigPreset>('studio');
  const [turntable, setTurntable] = useState(false);
  const [proMenuOpen, setProMenuOpen] = useState(false);

  // Proportional Editing (Vertex Mode)
  const [proportionalEnabled, setProportionalEnabled] = useState(true);
  const [proportionalRadius, setProportionalRadius] = useState(0.45);
  const [proportionalFalloff, setProportionalFalloff] = useState<ProportionalFalloff>('smooth');

  // Texture Paint Settings (Paint Mode)
  const [paintColor, setPaintColor] = useState('#00a2ff');
  const [paintSize, setPaintSize] = useState(16);
  const [paintOpacity, setPaintOpacity] = useState(0.85);
  const [paintErase, setPaintErase] = useState(false);

  // Shape Keys
  const [newShapeKeyName, setNewShapeKeyName] = useState('Smile');

  // UI Inputs
  const [newBoneName, setNewBoneName] = useState('New Joint');
  const [newGroupName, setNewGroupName] = useState('Group');
  const [weldTargetType, setWeldTargetType] = useState<'part' | 'bone'>('part');
  const [weldTargetId, setWeldTargetId] = useState<string>('');
  const [arrayCount, setArrayCount] = useState(2);
  const [arrayOffsetX, setArrayOffsetX] = useState(0.55);
  const [primFilter, setPrimFilter] = useState<number>(0); // 0=all, 1=basic, 2=eng, 3=char

  // Undo / Redo
  const [undoStack, setUndoStack] = useState<ModelingProject[]>([]);
  const [redoStack, setRedoStack] = useState<ModelingProject[]>([]);

  // Viewport responsiveness
  const [winSize, setWinSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const isMobilePortrait = winSize.w < 768 && winSize.h >= winSize.w;
  const isCompactLandscape = winSize.h < 540 || (winSize.w < 1024 && winSize.w > winSize.h);
  const isMobileLayout = isMobilePortrait || winSize.w < 840;

  const [leftOpen, setLeftOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true));
  const [rightOpen, setRightOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 900 : true));
  const [mobileTab, setMobileTab] = useState<'add' | 'sculpt' | 'paint' | 'weight' | 'rig' | 'export'>('add');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [rightTab, setRightTab] = useState<'inspector' | 'paint' | 'weight' | 'rig' | 'export'>('inspector');

  const importJsonInputRef = useRef<HTMLInputElement | null>(null);
  const refPlaneInputRef = useRef<HTMLInputElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const tcRef = useRef<TransformControls | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const blueRimRef = useRef<THREE.DirectionalLight | null>(null);
  const redRimRef = useRef<THREE.DirectionalLight | null>(null);
  const modelRootRef = useRef<THREE.Group | null>(null);
  const refPlaneGroupRef = useRef<THREE.Group | null>(null);
  const boneHelperGroupRef = useRef<THREE.Group | null>(null);
  const weldLineGroupRef = useRef<THREE.Group | null>(null);
  const vertexGroupRef = useRef<THREE.Group | null>(null);
  const vertexProxyRef = useRef<THREE.Mesh | null>(null);
  const brushRingRef = useRef<THREE.Mesh | null>(null);
  const partMeshMapRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const paintCanvasMapRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const paintTexMapRef = useRef<Map<string, THREE.CanvasTexture>>(new Map());
  const paintDataUrlMapRef = useRef<Map<string, string>>(new Map());
  const refTexMapRef = useRef<Map<string, THREE.Texture>>(new Map());
  const draggingGizmoRef = useRef(false);
  const sculptingRef = useRef(false);
  const weightPaintingRef = useRef(false);
  const paintingRef = useRef(false);
  const lastPaintUvRef = useRef<{ x: number; y: number } | null>(null);
  const lastSculptLocalRef = useRef<THREE.Vector3 | null>(null);
  const origVertPosRef = useRef<Float32Array | null>(null);
  const origVertAnchorRef = useRef<THREE.Vector3 | null>(null);
  const turntableAngleRef = useRef(0);
  const dragStartTransformsRef = useRef<
    Map<string, { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }>
  >(new Map());

  // Mirror React state to refs for zero-lag RAF & pointer handlers
  const projectRef = useRef(project);
  const modeRef = useRef(mode);
  const gizmoModeRef = useRef(gizmoMode);
  const spaceRef = useRef(transformSpace);
  const snapRef = useRef(snapEnabled);
  const selectedPartIdRef = useRef(selectedPartId);
  const selectedPartIdsRef = useRef(selectedPartIds);
  const multiSelectModeRef = useRef(multiSelectMode);
  const selectedBoneIdRef = useRef(selectedBoneId);
  const selectedVertexIdxRef = useRef(selectedVertexIdx);
  const sculptBrushRef = useRef(sculptBrush);
  const sculptRadiusRef = useRef(sculptRadius);
  const sculptStrengthRef = useRef(sculptStrength);
  const weightBrushRef = useRef(weightBrush);
  const weightValueRef = useRef(weightValue);
  const weightRadiusRef = useRef(weightRadius);
  const weightStrengthRef = useRef(weightStrength);
  const symmetryXRef = useRef(symmetryX);
  const showBonesRef = useRef(showBones);
  const xrayBonesRef = useRef(xrayBones);
  const wireRef = useRef(wireframeOverlay);
  const impactRef = useRef(impactPreview);
  const shadingRef = useRef(shadingMode);
  const outlineRef = useRef(outlineEnabled);
  const outlineThickRef = useRef(outlineThickness);
  const outlineColorRef = useRef(outlineColor);
  const lightingRef = useRef(lightingPreset);
  const turntableRef = useRef(turntable);
  const propEnabledRef = useRef(proportionalEnabled);
  const propRadiusRef = useRef(proportionalRadius);
  const propFalloffRef = useRef(proportionalFalloff);
  const paintColorRef = useRef(paintColor);
  const paintSizeRef = useRef(paintSize);
  const paintOpacityRef = useRef(paintOpacity);
  const paintEraseRef = useRef(paintErase);

  projectRef.current = project;
  modeRef.current = mode;
  gizmoModeRef.current = gizmoMode;
  spaceRef.current = transformSpace;
  snapRef.current = snapEnabled;
  selectedPartIdRef.current = selectedPartId;
  selectedPartIdsRef.current = selectedPartIds;
  multiSelectModeRef.current = multiSelectMode;
  selectedBoneIdRef.current = selectedBoneId;
  selectedVertexIdxRef.current = selectedVertexIdx;
  sculptBrushRef.current = sculptBrush;
  sculptRadiusRef.current = sculptRadius;
  sculptStrengthRef.current = sculptStrength;
  weightBrushRef.current = weightBrush;
  weightValueRef.current = weightValue;
  weightRadiusRef.current = weightRadius;
  weightStrengthRef.current = weightStrength;
  symmetryXRef.current = symmetryX;
  showBonesRef.current = showBones;
  xrayBonesRef.current = xrayBones;
  wireRef.current = wireframeOverlay;
  impactRef.current = impactPreview;
  shadingRef.current = shadingMode;
  outlineRef.current = outlineEnabled;
  outlineThickRef.current = outlineThickness;
  outlineColorRef.current = outlineColor;
  lightingRef.current = lightingPreset;
  turntableRef.current = turntable;
  propEnabledRef.current = proportionalEnabled;
  propRadiusRef.current = proportionalRadius;
  propFalloffRef.current = proportionalFalloff;
  paintColorRef.current = paintColor;
  paintSizeRef.current = paintSize;
  paintOpacityRef.current = paintOpacity;
  paintEraseRef.current = paintErase;

  useEffect(() => {
    const onResize = () => setWinSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    listModelingPresets().then(setPresets);
    listSpawnableModels().then(setSpawnLibrary);
    listLocalProjects().then(setLocalProjects).catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedPartId && project.parts.length > 0) {
      setSelectedPartId(project.parts[0].id);
      setSelectedPartIds([project.parts[0].id]);
    }
    if (!selectedBoneId && project.bones.length > 0) {
      setSelectedBoneId(project.bones[0].id);
    }
  }, [project.parts, project.bones, selectedPartId, selectedBoneId]);

  // Sync rightTab only when active mode changes (never overrides manual tab switches)
  useEffect(() => {
    if (isMobileLayout) return;
    if (mode === 'weight') {
      setRightTab('weight');
    } else if (mode === 'paint') {
      setRightTab('paint');
    } else if (mode === 'rig' || mode === 'pose') {
      setRightTab((prev) => (prev === 'inspector' || prev === 'paint' ? 'rig' : prev));
    } else if (mode === 'sculpt' || mode === 'vertex') {
      setRightTab((prev) => (prev === 'paint' || prev === 'weight' ? 'inspector' : prev));
    }
  }, [mode, isMobileLayout]);

  const groups = project.groups || [];
  const welds = project.welds || [];

  const selectedPart = useMemo(
    () => project.parts.find((p) => p.id === selectedPartId) || null,
    [project.parts, selectedPartId]
  );
  const selectedBone = useMemo(
    () => project.bones.find((b) => b.id === selectedBoneId) || project.bones[0] || null,
    [project.bones, selectedBoneId]
  );
  const selectedPartWeld = useMemo(
    () => (selectedPart ? welds.find((w) => w.partId === selectedPart.id && w.enabled) || null : null),
    [selectedPart, welds]
  );
  const rigReport = useMemo(
    () => analyzeRigBalance(project.parts, project.bones),
    [project.parts, project.bones]
  );
  const sceneStats = useMemo(() => {
    let verts = 0;
    let tris = 0;
    for (const p of project.parts) {
      if (!p.visible) continue;
      verts += getPartVertexCount(p);
      tris += p.indices ? Math.floor(p.indices.length / 3) : Math.floor(p.positions.length / 9);
    }
    return { verts, tris };
  }, [project.parts]);

  const pushUndo = useCallback((snapshot?: ModelingProject) => {
    const snap = cloneProject(snapshot || projectRef.current);
    setUndoStack((prev) => [...prev.slice(-39), snap]);
    setRedoStack([]);
  }, []);

  const updateProject = useCallback(
    (updater: (prev: ModelingProject) => ModelingProject, recordUndo = true) => {
      if (recordUndo) pushUndo();
      setProject((prev) => updater({ ...prev, updatedAt: Date.now() }));
    },
    [pushUndo]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-39), cloneProject(projectRef.current)]);
      setProject(last);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-39), cloneProject(projectRef.current)]);
      setProject(next);
      return prev.slice(0, -1);
    });
  }, []);

  // Multi-select helper (supports Shift/Ctrl click on desktop AND Multi toggle on mobile)
  const selectPart = useCallback((partId: string, additive: boolean) => {
    if (additive) {
      setSelectedPartIds((prev) => {
        if (prev.includes(partId)) {
          const next = prev.filter((id) => id !== partId);
          setSelectedPartId(next[next.length - 1] || null);
          return next;
        }
        setSelectedPartId(partId);
        return [...prev, partId];
      });
    } else {
      setSelectedPartId(partId);
      setSelectedPartIds([partId]);
    }
    setSelectedVertexIdx(null);
  }, []);

  const updatePart = useCallback(
    (id: string, patch: Partial<ModelingPart>, recordUndo = false) => {
      updateProject(
        (p) => ({
          ...p,
          parts: p.parts.map((pt) => (pt.id === id ? { ...pt, ...patch } : pt)),
        }),
        recordUndo
      );
    },
    [updateProject]
  );

  const updatePartFn = useCallback(
    (id: string, fn: (pt: ModelingPart) => ModelingPart, recordUndo = true) => {
      updateProject(
        (p) => ({
          ...p,
          parts: p.parts.map((pt) => (pt.id === id ? fn(pt) : pt)),
        }),
        recordUndo
      );
    },
    [updateProject]
  );

  // Camera Preset Snaps (Front, Back, Left, Right, Top, Focus)
  const snapCameraView = useCallback((view: 'front' | 'back' | 'left' | 'right' | 'top' | 'focus') => {
    const cam = cameraRef.current;
    const orb = orbitRef.current;
    if (!cam || !orb) return;
    const target = new THREE.Vector3(0, 1.35, 0);
    if (view === 'focus' && selectedPartIdRef.current) {
      const part = projectRef.current.parts.find((p) => p.id === selectedPartIdRef.current);
      if (part) target.set(...part.position);
    }
    const d = view === 'focus' ? 2.4 : 4.8;
    if (view === 'front') cam.position.set(target.x, target.y, target.z + d);
    else if (view === 'back') cam.position.set(target.x, target.y, target.z - d);
    else if (view === 'left') cam.position.set(target.x + d, target.y, target.z);
    else if (view === 'right') cam.position.set(target.x - d, target.y, target.z);
    else if (view === 'top') cam.position.set(target.x, target.y + d + 0.6, target.z + 0.01);
    else cam.position.set(target.x + 1.5, target.y + 1.0, target.z + d);
    orb.target.copy(target);
    orb.update();
  }, []);

  // ---------- 3D Viewport Lifecycle ----------
  const rebuildMeshesRef = useRef<() => void>(() => {});
  const rebuildBonesRef = useRef<() => void>(() => {});
  const rebuildVerticesRef = useRef<() => void>(() => {});

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090c12');
    sceneRef.current = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTex.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.05,
      100
    );
    camera.position.set(2.8, 2.35, 4.4);
    cameraRef.current = camera;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(0, 1.35, 0);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.minDistance = 0.6;
    orbit.maxDistance = 20;
    orbit.update();
    orbitRef.current = orbit;

    const hemiLight = new THREE.HemisphereLight('#f1f5f9', '#1e293b', 0.95);
    scene.add(hemiLight);
    hemiLightRef.current = hemiLight;

    const keyLight = new THREE.DirectionalLight('#fff7ed', 1.75);
    keyLight.position.set(4.5, 7, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const blueRim = new THREE.DirectionalLight('#00a2ff', 0.72);
    blueRim.position.set(-4.5, 3.2, -3.5);
    scene.add(blueRim);
    blueRimRef.current = blueRim;

    const redRim = new THREE.DirectionalLight('#ff2a3c', 0.35);
    redRim.position.set(4, 2.2, -4);
    scene.add(redRim);
    redRimRef.current = redRim;

    const grid = new THREE.GridHelper(12, 24, '#00a2ff', '#1c2230');
    (grid.material as THREE.Material).opacity = 0.5;
    (grid.material as THREE.Material).transparent = true;
    scene.add(grid);

    const symLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.005, -6),
      new THREE.Vector3(0, 0.005, 6),
    ]);
    scene.add(new THREE.Line(symLineGeo, new THREE.LineBasicMaterial({ color: '#ff2a3c', opacity: 0.65, transparent: true })));

    const shadowFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.ShadowMaterial({ opacity: 0.35 })
    );
    shadowFloor.rotation.x = -Math.PI * 0.5;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    const refPlaneGroup = new THREE.Group();
    scene.add(refPlaneGroup);
    refPlaneGroupRef.current = refPlaneGroup;

    const modelRoot = new THREE.Group();
    scene.add(modelRoot);
    modelRootRef.current = modelRoot;

    const weldLineGroup = new THREE.Group();
    weldLineGroup.renderOrder = 450;
    scene.add(weldLineGroup);
    weldLineGroupRef.current = weldLineGroup;

    const boneHelperGroup = new THREE.Group();
    boneHelperGroup.renderOrder = 500;
    scene.add(boneHelperGroup);
    boneHelperGroupRef.current = boneHelperGroup;

    const vertexGroup = new THREE.Group();
    vertexGroup.renderOrder = 600;
    scene.add(vertexGroup);
    vertexGroupRef.current = vertexGroup;

    const vertexProxy = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#ff2a3c', depthTest: false })
    );
    vertexProxy.visible = false;
    vertexProxy.renderOrder = 995;
    scene.add(vertexProxy);
    vertexProxyRef.current = vertexProxy;

    const brushRing = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1.0, 32),
      new THREE.MeshBasicMaterial({
        color: '#00a2ff',
        side: THREE.DoubleSide,
        depthTest: false,
        transparent: true,
        opacity: 0.9,
      })
    );
    brushRing.visible = false;
    brushRing.renderOrder = 990;
    scene.add(brushRing);
    brushRingRef.current = brushRing;

    const tc = new TransformControls(camera, renderer.domElement);
    const tcHelper = tc.getHelper();
    tcHelper.traverse((n) => {
      n.renderOrder = 999;
      const m = n as THREE.Mesh;
      if (m.material) {
        const arr = Array.isArray(m.material) ? m.material : [m.material];
        arr.forEach((mm) => {
          mm.depthTest = false;
          mm.transparent = true;
        });
      }
    });
    scene.add(tcHelper);
    tcRef.current = tc;

    const disposeChildren = (grp: THREE.Group) => {
      while (grp.children.length > 0) {
        const ch = grp.children[0];
        ch.traverse((node) => {
          const mesh = node as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          if (mesh.material) {
            const arr = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            arr.forEach((mm) => mm.dispose());
          }
        });
        grp.remove(ch);
      }
    };

    const getOrLoadPartTexture = (part: ModelingPart): THREE.CanvasTexture | null => {
      if (!part.textureDataUrl) {
        if (paintTexMapRef.current.has(part.id)) return paintTexMapRef.current.get(part.id)!;
        return null;
      }
      const existingUrl = paintDataUrlMapRef.current.get(part.id);
      const existingTex = paintTexMapRef.current.get(part.id);
      if (existingTex && existingUrl === part.textureDataUrl) return existingTex;

      let canvas = paintCanvasMapRef.current.get(part.id);
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        paintCanvasMapRef.current.set(part.id, canvas);
      }
      let tex = existingTex;
      if (!tex) {
        tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = false;
        paintTexMapRef.current.set(part.id, tex);
      }
      paintDataUrlMapRef.current.set(part.id, part.textureDataUrl);
      const ctx = canvas.getContext('2d');
      const img = new Image();
      img.onload = () => {
        if (ctx) {
          ctx.clearRect(0, 0, 256, 256);
          ctx.drawImage(img, 0, 0, 256, 256);
          tex!.needsUpdate = true;
        }
      };
      img.src = part.textureDataUrl;
      return tex;
    };

    const applyLightingPreset = (preset: LightingRigPreset, impact: boolean) => {
      const hemi = hemiLightRef.current;
      const key = keyLightRef.current;
      const blue = blueRimRef.current;
      const red = redRimRef.current;
      if (!hemi || !key || !blue || !red) return;
      if (impact) {
        scene.background = new THREE.Color('#f8fafc');
        grid.visible = false;
        return;
      }
      grid.visible = true;
      if (preset === 'anime') {
        scene.background = new THREE.Color('#131b2e');
        hemi.color.set('#e0f2fe'); hemi.groundColor.set('#312e81'); hemi.intensity = 1.25;
        key.color.set('#ffffff'); key.intensity = 1.8; key.position.set(3.5, 6.5, 6);
        blue.color.set('#38bdf8'); blue.intensity = 0.9;
        red.color.set('#f472b6'); red.intensity = 0.55;
      } else if (preset === 'dramatic') {
        scene.background = new THREE.Color('#06070c');
        hemi.color.set('#475569'); hemi.groundColor.set('#020617'); hemi.intensity = 0.45;
        key.color.set('#fde68a'); key.intensity = 2.6; key.position.set(5, 6.5, 2.5);
        blue.color.set('#00a2ff'); blue.intensity = 1.1;
        red.color.set('#ff2a3c'); red.intensity = 0.9;
      } else if (preset === 'sunset') {
        scene.background = new THREE.Color('#1e1118');
        hemi.color.set('#fed7aa'); hemi.groundColor.set('#3b0764'); hemi.intensity = 0.85;
        key.color.set('#fb923c'); key.intensity = 2.2; key.position.set(-5.5, 2.8, 4.5);
        blue.color.set('#c084fc'); blue.intensity = 0.85;
        red.color.set('#f43f5e'); red.intensity = 0.65;
      } else if (preset === 'night') {
        scene.background = new THREE.Color('#04060d');
        hemi.color.set('#1e3a8a'); hemi.groundColor.set('#020617'); hemi.intensity = 0.5;
        key.color.set('#93c5fd'); key.intensity = 1.25; key.position.set(-3, 7, 4);
        blue.color.set('#22d3ee'); blue.intensity = 1.0;
        red.color.set('#6366f1'); red.intensity = 0.6;
      } else {
        scene.background = new THREE.Color('#090c12');
        hemi.color.set('#f1f5f9'); hemi.groundColor.set('#1e293b'); hemi.intensity = 0.95;
        key.color.set('#fff7ed'); key.intensity = 1.75; key.position.set(4.5, 7, 5);
        blue.color.set('#00a2ff'); blue.intensity = 0.72;
        red.color.set('#ff2a3c'); red.intensity = 0.35;
      }
    };

    const rebuildMeshes = () => {
      const proj = projectRef.current;
      const impact = impactRef.current;
      const wire = wireRef.current;
      const curMode = modeRef.current;
      const shading = shadingRef.current;
      const doOutline = outlineRef.current;
      const outThick = outlineThickRef.current;
      const outCol = outlineColorRef.current;
      const usePose = curMode === 'pose' || curMode === 'weight';
      const poseMap = computeBonePoseTransforms(proj.bones);
      const partsById = new Map<string, ModelingPart>();
      proj.parts.forEach((p) => partsById.set(p.id, p));
      const weldsByPart = new Map<string, ModelingWeld>();
      (proj.welds || []).forEach((w) => {
        if (w.enabled) weldsByPart.set(w.partId, w);
      });
      const hiddenGroupIds = new Set((proj.groups || []).filter((g) => !g.visible).map((g) => g.id));
      const activeSelSet = new Set(selectedPartIdsRef.current);
      const activeBoneId = selectedBoneIdRef.current || proj.bones[0]?.id || '';

      disposeChildren(modelRoot);
      disposeChildren(weldLineGroup);
      disposeChildren(refPlaneGroup);
      partMeshMapRef.current.clear();

      applyLightingPreset(lightingRef.current, impact);

      // Render translucent Reference Image Planes (Turnaround Sheets)
      if (!impact && (proj.references || []).length > 0) {
        for (const ref of proj.references || []) {
          if (!ref.visible) continue;
          let rTex = refTexMapRef.current.get(ref.id);
          if (!rTex) {
            const img = new Image();
            rTex = new THREE.Texture(img);
            rTex.colorSpace = THREE.SRGBColorSpace;
            img.onload = () => {
              rTex!.needsUpdate = true;
            };
            img.src = ref.dataUrl;
            refTexMapRef.current.set(ref.id, rTex);
          }
          const planeMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(2.6 * ref.scale, 2.6 * ref.scale),
            new THREE.MeshBasicMaterial({
              map: rTex,
              transparent: true,
              opacity: ref.opacity,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          planeMesh.position.set(...ref.position);
          planeMesh.rotation.set(ref.rotation[0], ref.rotation[1], ref.rotation[2], 'XYZ');
          refPlaneGroup.add(planeMesh);
        }
      }

      const toonRamp = shading === 'toon' ? getToonGradientTexture() : null;
      const matCapTex = shading === 'matcap' ? getClayMatCapTexture() : null;

      for (const part of proj.parts) {
        if (!part.visible || (part.groupId && hiddenGroupIds.has(part.groupId))) continue;
        // Evaluate blendshapes / facial expressions before skinning
        const evalPos = evaluateShapeKeysIntoPositions(part.positions, part.shapeKeys);
        const geo = deserializeGeometry({ ...part, positions: evalPos });
        const isPrimary = part.id === selectedPartIdRef.current;
        const isSecondary = !isPrimary && activeSelSet.has(part.id);
        const showWeightHeatmap = curMode === 'weight' && (isPrimary || isSecondary);

        // Apply real-time Linear Blend Skinning deformation for parts with per-vertex weights!
        if (usePose && part.vertexWeights && Object.keys(part.vertexWeights).length > 0) {
          applyLbsSkinningToGeometry(geo, { ...part, positions: evalPos }, poseMap);
        }

        if (showWeightHeatmap) {
          applyWeightHeatmapColors(geo, part.vertexWeights, activeBoneId, part.boneId);
        }

        const texMap = !impact && !showWeightHeatmap ? getOrLoadPartTexture(part) : null;
        const isWire = wire || shading === 'wire';
        const baseSide = part.material.doubleSide ? THREE.DoubleSide : THREE.FrontSide;
        const isTrans = (part.material.opacity ?? 1) < 0.99;

        let mat: THREE.Material;
        if (impact) {
          mat = new THREE.MeshBasicMaterial({
            color: isPrimary ? '#ff2a3c' : isSecondary ? '#00a2ff' : '#050609',
          });
        } else if (showWeightHeatmap) {
          mat = new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.65,
            metalness: 0.05,
            flatShading: !part.smoothShaded,
            side: baseSide,
            wireframe: isWire,
          });
        } else if (shading === 'toon' && toonRamp) {
          mat = new THREE.MeshToonMaterial({
            color: texMap ? '#ffffff' : part.material.color,
            map: texMap || undefined,
            gradientMap: toonRamp,
            emissive: isPrimary ? '#00a2ff' : isSecondary ? '#22d3ee' : part.material.emissive || '#000000',
            emissiveIntensity: isPrimary ? 0.14 : isSecondary ? 0.09 : part.material.emissiveIntensity || 0,
            side: baseSide,
            transparent: isTrans,
            opacity: part.material.opacity ?? 1,
            wireframe: isWire,
          });
        } else if (shading === 'matcap' && matCapTex) {
          mat = new THREE.MeshMatcapMaterial({
            matcap: matCapTex,
            color: isPrimary ? '#e0f2fe' : '#ffffff',
            flatShading: !part.smoothShaded,
            side: baseSide,
            wireframe: isWire,
          });
        } else if (shading === 'solid') {
          mat = new THREE.MeshStandardMaterial({
            color: isPrimary ? '#7dd3fc' : isSecondary ? '#bae6fd' : '#cbd5e1',
            roughness: 0.72,
            metalness: 0.04,
            flatShading: !part.smoothShaded,
            side: baseSide,
            wireframe: isWire,
          });
        } else {
          mat = new THREE.MeshStandardMaterial({
            color: texMap ? '#ffffff' : part.material.color,
            map: texMap || undefined,
            roughness: part.material.roughness,
            metalness: part.material.metalness,
            emissive: isPrimary
              ? '#00a2ff'
              : isSecondary
              ? '#22d3ee'
              : part.material.emissive || '#000000',
            emissiveIntensity: isPrimary
              ? Math.max(0.18, part.material.emissiveIntensity || 0)
              : isSecondary
              ? Math.max(0.12, part.material.emissiveIntensity || 0)
              : part.material.emissiveIntensity || 0,
            flatShading: !part.smoothShaded,
            side: baseSide,
            transparent: isTrans,
            opacity: part.material.opacity ?? 1,
            wireframe: isWire,
          });
        }

        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = !impact;
        mesh.receiveShadow = !impact;
        mesh.userData = { partId: part.id };

        const resolved = resolvePartWorldTransform(part, partsById, weldsByPart, poseMap, usePose);
        mesh.position.copy(resolved.pos);
        mesh.quaternion.copy(resolved.quat);
        mesh.scale.set(...part.scale);

        // Optional Anime Ink Outline (Inverted Hull)
        if (doOutline && !impact && !isWire) {
          const outlineMesh = new THREE.Mesh(
            geo.clone(),
            new THREE.MeshBasicMaterial({ color: outCol, side: THREE.BackSide })
          );
          outlineMesh.scale.setScalar(1 + outThick);
          outlineMesh.userData = { isOutline: true };
          mesh.add(outlineMesh);
        }

        modelRoot.add(mesh);
        partMeshMapRef.current.set(part.id, mesh);

        // Live Mirror X preview sibling mesh (Blender Mirror modifier feel)
        if (part.mirrorLiveX && !impact) {
          const mirGeo = geo.clone();
          const mirMat = (mat as THREE.Material).clone();
          const mirMesh = new THREE.Mesh(mirGeo, mirMat);
          mirMesh.castShadow = true;
          mirMesh.receiveShadow = true;
          mirMesh.position.set(-resolved.pos.x, resolved.pos.y, resolved.pos.z);
          const eul = new THREE.Euler().setFromQuaternion(resolved.quat, 'XYZ');
          mirMesh.rotation.set(eul.x, -eul.y, -eul.z, 'XYZ');
          mirMesh.scale.set(-part.scale[0], part.scale[1], part.scale[2]);
          mirMesh.userData = { isMirrorPreview: true };
          if (doOutline && !isWire) {
            const mOut = new THREE.Mesh(
              mirGeo.clone(),
              new THREE.MeshBasicMaterial({ color: outCol, side: THREE.BackSide })
            );
            mOut.scale.setScalar(1 + outThick);
            mOut.userData = { isOutline: true };
            mirMesh.add(mOut);
          }
          modelRoot.add(mirMesh);
        }
      }

      // Draw subtle dashed orange/cyan Weld constraint lines
      if (!impact && (proj.welds || []).length > 0) {
        const lineMat = new THREE.LineBasicMaterial({
          color: '#f59e0b',
          transparent: true,
          opacity: 0.72,
          depthTest: false,
        });
        for (const w of proj.welds || []) {
          if (!w.enabled) continue;
          const childMesh = partMeshMapRef.current.get(w.partId);
          if (!childMesh) continue;
          let targetPos: THREE.Vector3 | null = null;
          if (w.targetType === 'part') {
            const tm = partMeshMapRef.current.get(w.targetId);
            if (tm) targetPos = tm.position;
          } else {
            const btf = poseMap.get(w.targetId);
            if (btf) targetPos = usePose ? btf.posePos : btf.restPos;
          }
          if (!targetPos) continue;
          const lGeo = new THREE.BufferGeometry().setFromPoints([childMesh.position.clone(), targetPos.clone()]);
          weldLineGroup.add(new THREE.Line(lGeo, lineMat));
        }
      }
    };

    const rebuildBones = () => {
      disposeChildren(boneHelperGroup);
      const proj = projectRef.current;
      if (!showBonesRef.current || proj.bones.length === 0) {
        boneHelperGroup.visible = false;
        return;
      }
      boneHelperGroup.visible = true;
      const poseMap = computeBonePoseTransforms(proj.bones);
      const xray = xrayBonesRef.current;
      const jointGeo = new THREE.SphereGeometry(0.056, 10, 10);
      const linkMat = new THREE.LineBasicMaterial({
        color: '#00a2ff',
        depthTest: !xray,
        transparent: true,
        opacity: 0.9,
      });

      for (const bone of proj.bones) {
        const btf = poseMap.get(bone.id);
        const bp = btf ? btf.posePos : new THREE.Vector3();
        const isSel = bone.id === selectedBoneIdRef.current;
        const jMat = new THREE.MeshBasicMaterial({
          color: isSel ? '#facc15' : bone.color || '#00a2ff',
          depthTest: !xray,
          transparent: true,
          opacity: isSel ? 1 : 0.88,
        });
        const joint = new THREE.Mesh(jointGeo, jMat);
        joint.position.copy(bp);
        joint.scale.setScalar(isSel ? 1.5 : 1);
        joint.userData = { boneId: bone.id };
        boneHelperGroup.add(joint);

        if (bone.parentId && poseMap.has(bone.parentId)) {
          const pp = poseMap.get(bone.parentId)!.posePos;
          const lineGeo = new THREE.BufferGeometry().setFromPoints([pp, bp]);
          boneHelperGroup.add(new THREE.Line(lineGeo, linkMat));
        }
      }
    };

    const rebuildVertices = () => {
      disposeChildren(vertexGroup);
      if (modeRef.current !== 'vertex') {
        vertexGroup.visible = false;
        return;
      }
      const pId = selectedPartIdRef.current;
      const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
      if (!mesh) {
        vertexGroup.visible = false;
        return;
      }
      vertexGroup.visible = true;
      mesh.updateMatrixWorld(true);
      const pos = mesh.geometry.getAttribute('position');
      const vGeo = new THREE.SphereGeometry(0.032, 6, 6);
      const step = pos.count > 260 ? Math.ceil(pos.count / 240) : 1;
      const tmp = new THREE.Vector3();
      for (let i = 0; i < pos.count; i += step) {
        tmp.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        const isSel = i === selectedVertexIdxRef.current;
        const dot = new THREE.Mesh(
          vGeo,
          new THREE.MeshBasicMaterial({
            color: isSel ? '#ff2a3c' : '#38bdf8',
            depthTest: false,
          })
        );
        dot.position.copy(tmp);
        dot.scale.setScalar(isSel ? 1.6 : 1);
        dot.userData = { vertexIndex: i };
        vertexGroup.add(dot);
      }
    };

    rebuildMeshesRef.current = rebuildMeshes;
    rebuildBonesRef.current = rebuildBones;
    rebuildVerticesRef.current = rebuildVertices;

    rebuildMeshes();
    rebuildBones();
    rebuildVertices();

    const onDraggingChanged = (ev: { value?: unknown }) => {
      const isDrag = Boolean(ev.value);
      if (isDrag && !draggingGizmoRef.current) {
        pushUndo();
        // Record initial transforms for multi-select group drag
        dragStartTransformsRef.current.clear();
        for (const p of projectRef.current.parts) {
          dragStartTransformsRef.current.set(p.id, {
            pos: new THREE.Vector3(...p.position),
            quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rotation, 'XYZ')),
            scale: new THREE.Vector3(...p.scale),
          });
        }
        // Snapshot geometry positions for Proportional Editing (Soft Falloff)
        if (modeRef.current === 'vertex') {
          const pId = selectedPartIdRef.current;
          const vIdx = selectedVertexIdxRef.current;
          const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
          if (mesh && vIdx !== null) {
            const posAttr = mesh.geometry.getAttribute('position');
            origVertPosRef.current = new Float32Array(posAttr.array as Float32Array);
            origVertAnchorRef.current = new THREE.Vector3(
              posAttr.getX(vIdx),
              posAttr.getY(vIdx),
              posAttr.getZ(vIdx)
            );
          }
        }
      }
      draggingGizmoRef.current = isDrag;
      orbit.enabled = !isDrag;
      if (!isDrag) {
        const curMode = modeRef.current;
        if (curMode === 'vertex') {
          const pId = selectedPartIdRef.current;
          const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
          if (mesh && pId) {
            const ser = serializeGeometry(mesh.geometry);
            setProject((prev) => ({
              ...prev,
              updatedAt: Date.now(),
              parts: prev.parts.map((pt) => (pt.id === pId ? { ...pt, positions: ser.positions } : pt)),
            }));
          }
        }
        rebuildBones();
        rebuildVertices();
      }
    };

    const onObjectChange = () => {
      if (!draggingGizmoRef.current) return;
      const curMode = modeRef.current;
      if (curMode === 'object') {
        const pId = selectedPartIdRef.current;
        const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
        if (!mesh || !pId) return;
        const startPrimary = dragStartTransformsRef.current.get(pId);
        const pos: Vec3 = [
          Number(mesh.position.x.toFixed(3)),
          Number(mesh.position.y.toFixed(3)),
          Number(mesh.position.z.toFixed(3)),
        ];
        const rot: Vec3 = [
          Number(mesh.rotation.x.toFixed(4)),
          Number(mesh.rotation.y.toFixed(4)),
          Number(mesh.rotation.z.toFixed(4)),
        ];
        const scl: Vec3 = [
          Math.max(0.05, Math.min(8, Number(mesh.scale.x.toFixed(3)))),
          Math.max(0.05, Math.min(8, Number(mesh.scale.y.toFixed(3)))),
          Math.max(0.05, Math.min(8, Number(mesh.scale.z.toFixed(3)))),
        ];
        mesh.scale.set(...scl);

        const selSet = new Set(selectedPartIdsRef.current);
        const deltaPos = startPrimary ? mesh.position.clone().sub(startPrimary.pos) : new THREE.Vector3();

        setProject((prev) => {
          let nextParts = prev.parts.map((pt) => {
            if (pt.id === pId) return { ...pt, position: pos, rotation: rot, scale: scl };
            // Also move any other multi-selected parts together
            if (selSet.has(pt.id) && startPrimary) {
              const st = dragStartTransformsRef.current.get(pt.id);
              if (st) {
                const np = st.pos.clone().add(deltaPos);
                const otherMesh = partMeshMapRef.current.get(pt.id);
                if (otherMesh) otherMesh.position.copy(np);
                return {
                  ...pt,
                  position: [Number(np.x.toFixed(3)), Number(np.y.toFixed(3)), Number(np.z.toFixed(3))] as Vec3,
                };
              }
            }
            return pt;
          });
          // Sync all welded descendants so they follow instantly!
          if ((prev.welds || []).length > 0) {
            nextParts = syncWeldedChildrenFromParent(nextParts, prev.welds || [], pId, prev.bones);
            for (const dId of getWeldedDescendants(pId, prev.welds || [])) {
              const dp = nextParts.find((x) => x.id === dId);
              const dm = partMeshMapRef.current.get(dId);
              if (dp && dm) {
                dm.position.set(...dp.position);
                dm.rotation.set(dp.rotation[0], dp.rotation[1], dp.rotation[2], 'XYZ');
              }
            }
          }
          return { ...prev, updatedAt: Date.now(), parts: nextParts };
        });
      } else if (curMode === 'vertex') {
        const pId = selectedPartIdRef.current;
        const vIdx = selectedVertexIdxRef.current;
        const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
        if (!mesh || vIdx === null) return;
        mesh.updateMatrixWorld(true);
        const invMat = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
        const localPos = vertexProxy.position.clone().applyMatrix4(invMat);

        if (propEnabledRef.current && origVertPosRef.current && origVertAnchorRef.current) {
          const deltaLocal = localPos.clone().sub(origVertAnchorRef.current);
          applyProportionalVertexMove(
            mesh.geometry,
            origVertPosRef.current,
            origVertAnchorRef.current,
            deltaLocal,
            propRadiusRef.current,
            propFalloffRef.current,
            symmetryXRef.current
          );
          return;
        }

        const posAttr = mesh.geometry.getAttribute('position');
        const oldX = posAttr.getX(vIdx);
        const oldY = posAttr.getY(vIdx);
        const oldZ = posAttr.getZ(vIdx);
        posAttr.setXYZ(vIdx, localPos.x, localPos.y, localPos.z);

        for (let i = 0; i < posAttr.count; i++) {
          if (i === vIdx) continue;
          const x = posAttr.getX(i);
          const y = posAttr.getY(i);
          const z = posAttr.getZ(i);
          if (Math.hypot(x - oldX, y - oldY, z - oldZ) < 0.005) {
            posAttr.setXYZ(i, localPos.x, localPos.y, localPos.z);
          } else if (symmetryXRef.current && Math.hypot(x + oldX, y - oldY, z - oldZ) < 0.03) {
            posAttr.setXYZ(i, -localPos.x, localPos.y, localPos.z);
          }
        }
        posAttr.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
      }
    };

    tc.addEventListener('dragging-changed', onDraggingChanged as never);
    tc.addEventListener('objectChange', onObjectChange);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPt: { x: number; y: number } | null = null;
    const setPtr = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
    };

    const handleSculptStroke = (ev: PointerEvent, isStart: boolean) => {
      const pId = selectedPartIdRef.current;
      const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
      if (!mesh || !pId) {
        brushRing.visible = false;
        return;
      }
      setPtr(ev);
      const hits = raycaster.intersectObject(mesh, false);
      if (hits.length === 0) {
        brushRing.visible = false;
        return;
      }
      const hit = hits[0];
      brushRing.visible = true;
      (brushRing.material as THREE.MeshBasicMaterial).color.set('#00a2ff');
      brushRing.position.copy(hit.point);
      const worldN = hit.face
        ? hit.face.normal.clone().transformDirection(mesh.matrixWorld).normalize()
        : new THREE.Vector3(0, 1, 0);
      brushRing.lookAt(hit.point.clone().add(worldN));
      brushRing.scale.setScalar(sculptRadiusRef.current);

      if (!sculptingRef.current && !isStart) return;
      mesh.updateMatrixWorld(true);
      const invMat = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
      const localHit = hit.point.clone().applyMatrix4(invMat);
      const localNormal = hit.face ? hit.face.normal.clone().normalize() : new THREE.Vector3(0, 1, 0);
      const dragDelta = lastSculptLocalRef.current
        ? localHit.clone().sub(lastSculptLocalRef.current)
        : new THREE.Vector3();
      lastSculptLocalRef.current = localHit.clone();

      applySculptBrush(
        mesh.geometry,
        localHit,
        localNormal,
        dragDelta,
        sculptBrushRef.current,
        sculptRadiusRef.current,
        sculptStrengthRef.current,
        symmetryXRef.current
      );
    };

    const handleWeightStroke = (ev: PointerEvent, isStart: boolean) => {
      const pId = selectedPartIdRef.current;
      const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
      const part = projectRef.current.parts.find((pt) => pt.id === pId);
      const activeBoneId = selectedBoneIdRef.current || projectRef.current.bones[0]?.id;
      if (!mesh || !part || !activeBoneId) {
        brushRing.visible = false;
        return;
      }
      setPtr(ev);
      const hits = raycaster.intersectObject(mesh, false);
      if (hits.length === 0) {
        brushRing.visible = false;
        return;
      }
      const hit = hits[0];
      brushRing.visible = true;
      (brushRing.material as THREE.MeshBasicMaterial).color.set('#facc15');
      brushRing.position.copy(hit.point);
      const worldN = hit.face
        ? hit.face.normal.clone().transformDirection(mesh.matrixWorld).normalize()
        : new THREE.Vector3(0, 1, 0);
      brushRing.lookAt(hit.point.clone().add(worldN));
      brushRing.scale.setScalar(weightRadiusRef.current);

      if (!weightPaintingRef.current && !isStart) return;
      mesh.updateMatrixWorld(true);
      const invMat = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
      const localHit = hit.point.clone().applyMatrix4(invMat);

      const nextVW = paintVertexWeightsAtHit(
        part,
        mesh.geometry,
        localHit,
        weightRadiusRef.current,
        weightStrengthRef.current,
        activeBoneId,
        weightBrushRef.current,
        weightValueRef.current,
        symmetryXRef.current
      );
      applyWeightHeatmapColors(mesh.geometry, nextVW, activeBoneId, part.boneId);
      setProject((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        parts: prev.parts.map((pt) => (pt.id === pId ? { ...pt, vertexWeights: nextVW } : pt)),
      }));
    };

    const ensurePaintCanvas = (part: ModelingPart): { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture } => {
      let canvas = paintCanvasMapRef.current.get(part.id);
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = part.material.color || '#ffffff';
        ctx.fillRect(0, 0, 256, 256);
        paintCanvasMapRef.current.set(part.id, canvas);
      }
      let tex = paintTexMapRef.current.get(part.id);
      if (!tex) {
        tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = false;
        paintTexMapRef.current.set(part.id, tex);
      }
      return { canvas, tex };
    };

    const handlePaintStroke = (ev: PointerEvent, isStart: boolean) => {
      const pId = selectedPartIdRef.current;
      const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
      const part = projectRef.current.parts.find((p) => p.id === pId);
      if (!mesh || !pId || !part) return;
      setPtr(ev);
      const hits = raycaster.intersectObject(mesh, false);
      if (hits.length === 0) {
        brushRing.visible = false;
        return;
      }
      const hit = hits[0];
      brushRing.visible = true;
      brushRing.position.copy(hit.point);
      if (hit.face) {
        const n = hit.face.normal.clone().transformDirection(mesh.matrixWorld);
        brushRing.lookAt(hit.point.clone().add(n));
      }
      brushRing.scale.setScalar(Math.max(0.05, paintSizeRef.current * 0.0045));
      (brushRing.material as THREE.MeshBasicMaterial).color.set(paintEraseRef.current ? '#ff2a3c' : paintColorRef.current);

      if (!paintingRef.current && !isStart) return;
      const uv = hit.uv;
      if (!uv) return;
      const { canvas, tex } = ensurePaintCanvas(part);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const stdMat = mesh.material as THREE.MeshStandardMaterial;
      if ('map' in stdMat && stdMat.map !== tex) {
        stdMat.map = tex;
        stdMat.color.set('#ffffff');
        stdMat.needsUpdate = true;
      }

      const cx = uv.x * 256;
      const cy = uv.y * 256;
      const r = Math.max(2, paintSizeRef.current);
      ctx.save();
      ctx.globalAlpha = paintOpacityRef.current;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const strokeCol = paintEraseRef.current ? part.material.color || '#ffffff' : paintColorRef.current;
      ctx.fillStyle = strokeCol;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = r * 2;

      const prev = lastPaintUvRef.current;
      if (prev && !isStart && Math.hypot(cx - prev.x, cy - prev.y) < 90) {
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(cx, cy);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      lastPaintUvRef.current = { x: cx, y: cy };
      tex.needsUpdate = true;
    };

    let longPressTimer: number | null = null;
    let longPressTriggered = false;
    let contextDownPt = { x: 0, y: 0 };

    const clearLongPress = () => {
      if (longPressTimer !== null) {
        window.clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };

    const openModelingContextAt = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const mHits = raycaster.intersectObjects(modelRoot.children, false);
      let hitPartId: string | null = null;
      for (const h of mHits) {
        const pId = h.object.userData?.partId as string | undefined;
        if (pId) {
          hitPartId = pId;
          break;
        }
      }
      if (hitPartId) {
        selectPart(hitPartId, false);
      }
      setModelContextMenu({ partId: hitPartId, x: clientX, y: clientY });
    };

    const onPointerDown = (ev: PointerEvent) => {
      contextDownPt = { x: ev.clientX, y: ev.clientY };
      longPressTriggered = false;
      clearLongPress();

      if (draggingGizmoRef.current || tc.axis !== null) return;
      if (modeRef.current === 'sculpt') {
        const pId = selectedPartIdRef.current;
        const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
        if (mesh) {
          setPtr(ev);
          if (raycaster.intersectObject(mesh, false).length > 0) {
            pushUndo();
            sculptingRef.current = true;
            orbit.enabled = false;
            lastSculptLocalRef.current = null;
            handleSculptStroke(ev, true);
            return;
          }
        }
      }
      if (modeRef.current === 'weight') {
        const pId = selectedPartIdRef.current;
        const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
        if (mesh) {
          setPtr(ev);
          if (raycaster.intersectObject(mesh, false).length > 0) {
            pushUndo();
            weightPaintingRef.current = true;
            orbit.enabled = false;
            handleWeightStroke(ev, true);
            return;
          }
        }
      }
      if (modeRef.current === 'paint') {
        const pId = selectedPartIdRef.current;
        const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
        if (mesh) {
          setPtr(ev);
          if (raycaster.intersectObject(mesh, false).length > 0) {
            pushUndo();
            paintingRef.current = true;
            orbit.enabled = false;
            lastPaintUvRef.current = null;
            handlePaintStroke(ev, true);
            return;
          }
        }
      }
      if (ev.pointerType === 'touch' && ev.button === 0 && modeRef.current !== 'sculpt' && modeRef.current !== 'weight' && modeRef.current !== 'paint') {
        const cx = ev.clientX;
        const cy = ev.clientY;
        longPressTimer = window.setTimeout(() => {
          longPressTimer = null;
          if (!draggingGizmoRef.current) {
            longPressTriggered = true;
            openModelingContextAt(cx, cy);
          }
        }, 440);
      }
      downPt = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (longPressTimer !== null && Math.hypot(ev.clientX - contextDownPt.x, ev.clientY - contextDownPt.y) > 10) {
        clearLongPress();
      }
      if (modeRef.current === 'sculpt') {
        handleSculptStroke(ev, false);
      } else if (modeRef.current === 'weight') {
        handleWeightStroke(ev, false);
      } else if (modeRef.current === 'paint') {
        handlePaintStroke(ev, false);
      } else {
        brushRing.visible = false;
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      clearLongPress();
      if (sculptingRef.current) {
        sculptingRef.current = false;
        lastSculptLocalRef.current = null;
        orbit.enabled = true;
        const pId = selectedPartIdRef.current;
        const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
        if (mesh && pId) {
          const ser = serializeGeometry(mesh.geometry);
          setProject((prev) => ({
            ...prev,
            updatedAt: Date.now(),
            parts: prev.parts.map((pt) => (pt.id === pId ? { ...pt, positions: ser.positions } : pt)),
          }));
        }
        return;
      }
      if (weightPaintingRef.current) {
        weightPaintingRef.current = false;
        orbit.enabled = true;
        return;
      }
      if (paintingRef.current) {
        paintingRef.current = false;
        lastPaintUvRef.current = null;
        orbit.enabled = true;
        const pId = selectedPartIdRef.current;
        const canvas = pId ? paintCanvasMapRef.current.get(pId) : undefined;
        if (canvas && pId) {
          const url = canvas.toDataURL('image/png');
          paintDataUrlMapRef.current.set(pId, url);
          setProject((prev) => ({
            ...prev,
            updatedAt: Date.now(),
            parts: prev.parts.map((pt) => (pt.id === pId ? { ...pt, textureDataUrl: url } : pt)),
          }));
        }
        return;
      }
      if (longPressTriggered || ev.button === 2) {
        downPt = null;
        return;
      }
      if (!downPt || draggingGizmoRef.current || tc.axis !== null) {
        downPt = null;
        return;
      }
      const dist = Math.hypot(ev.clientX - downPt.x, ev.clientY - downPt.y);
      downPt = null;
      if (dist > 6) return;

      setPtr(ev);
      if (modeRef.current === 'vertex') {
        const vHits = raycaster.intersectObjects(vertexGroup.children, false);
        if (vHits.length > 0) {
          const vIdx = vHits[0].object.userData?.vertexIndex as number | undefined;
          if (typeof vIdx === 'number') {
            setSelectedVertexIdx(vIdx);
            vertexProxy.position.copy(vHits[0].object.position);
            return;
          }
        }
      }
      if (modeRef.current === 'rig' || modeRef.current === 'pose' || modeRef.current === 'weight') {
        const bHits = raycaster.intersectObjects(boneHelperGroup.children, false);
        for (const h of bHits) {
          const bId = h.object.userData?.boneId as string | undefined;
          if (bId) {
            setSelectedBoneId(bId);
            return;
          }
        }
      }
      const mHits = raycaster.intersectObjects(modelRoot.children, false);
      for (const h of mHits) {
        const pId = h.object.userData?.partId as string | undefined;
        if (pId) {
          const additive = ev.shiftKey || ev.ctrlKey || ev.metaKey || multiSelectModeRef.current;
          selectPart(pId, additive);
          break;
        }
      }
    };

    const onContextMenu = (ev: MouseEvent) => {
      ev.preventDefault();
      clearLongPress();
      const dist = Math.hypot(ev.clientX - contextDownPt.x, ev.clientY - contextDownPt.y);
      if (dist > 8) return; // Keep right-click drag OrbitControls pan smooth
      openModelingContextAt(ev.clientX, ev.clientY);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('pointerup', onPointerUp);

    let rafId = 0;
    let lastMode = '';
    let lastSpace = '';
    let lastSnap: boolean | null = null;

    const tick = () => {
      rafId = window.requestAnimationFrame(tick);
      if (turntableRef.current && !draggingGizmoRef.current && !sculptingRef.current && !paintingRef.current) {
        turntableAngleRef.current += 0.008;
        modelRoot.rotation.y = turntableAngleRef.current;
      } else if (modelRoot.rotation.y !== 0 && !turntableRef.current) {
        turntableAngleRef.current = 0;
        modelRoot.rotation.y = 0;
      }
      if (!draggingGizmoRef.current && !sculptingRef.current && !weightPaintingRef.current && !paintingRef.current) {
        orbit.update();

        const wantSnap = snapRef.current;
        if (lastSnap !== wantSnap) {
          lastSnap = wantSnap;
          tc.setTranslationSnap(wantSnap ? 0.1 : null);
          tc.setRotationSnap(wantSnap ? THREE.MathUtils.degToRad(15) : null);
          tc.setScaleSnap(wantSnap ? 0.1 : null);
        }

        const curMode = modeRef.current;
        if (curMode === 'object') {
          const pId = selectedPartIdRef.current;
          const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
          const partObj = projectRef.current.parts.find((p) => p.id === pId);
          if (mesh && partObj && !partObj.locked) {
            if (lastMode !== gizmoModeRef.current) {
              lastMode = gizmoModeRef.current;
              tc.setMode(gizmoModeRef.current);
            }
            if (lastSpace !== spaceRef.current) {
              lastSpace = spaceRef.current;
              tc.setSpace(spaceRef.current);
            }
            if (tc.object !== mesh) tc.attach(mesh);
            tcHelper.visible = true;
          } else {
            if (tc.object) tc.detach();
            tcHelper.visible = false;
          }
          vertexProxy.visible = false;
        } else if (curMode === 'vertex' && selectedVertexIdxRef.current !== null) {
          const pId = selectedPartIdRef.current;
          const mesh = pId ? partMeshMapRef.current.get(pId) : undefined;
          if (mesh) {
            mesh.updateMatrixWorld(true);
            const posAttr = mesh.geometry.getAttribute('position');
            if (selectedVertexIdxRef.current < posAttr.count) {
              vertexProxy.position
                .fromBufferAttribute(posAttr, selectedVertexIdxRef.current)
                .applyMatrix4(mesh.matrixWorld);
              vertexProxy.visible = true;
              if (lastMode !== 'translate') {
                lastMode = 'translate';
                tc.setMode('translate');
              }
              if (tc.object !== vertexProxy) tc.attach(vertexProxy);
              tcHelper.visible = true;
            }
          }
        } else {
          if (tc.object) tc.detach();
          tcHelper.visible = false;
          vertexProxy.visible = false;
        }
      }
      renderer.render(scene, camera);
    };
    tick();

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
      clearLongPress();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('pointerup', onPointerUp);
      tc.removeEventListener('dragging-changed', onDraggingChanged as never);
      tc.removeEventListener('objectChange', onObjectChange);
      tc.dispose();
      orbit.dispose();
      disposeChildren(modelRoot);
      disposeChildren(refPlaneGroup);
      disposeChildren(boneHelperGroup);
      disposeChildren(weldLineGroup);
      disposeChildren(vertexGroup);
      paintTexMapRef.current.forEach((t) => t.dispose());
      paintTexMapRef.current.clear();
      refTexMapRef.current.forEach((t) => t.dispose());
      refTexMapRef.current.clear();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [pushUndo, selectPart]);

  useEffect(() => {
    if (draggingGizmoRef.current || sculptingRef.current || weightPaintingRef.current || paintingRef.current) return;
    rebuildMeshesRef.current();
    rebuildBonesRef.current();
    rebuildVerticesRef.current();
  }, [
    project,
    selectedPartId,
    selectedPartIds,
    selectedBoneId,
    selectedVertexIdx,
    mode,
    showBones,
    xrayBones,
    wireframeOverlay,
    impactPreview,
    shadingMode,
    outlineEnabled,
    outlineThickness,
    outlineColor,
    lightingPreset,
  ]);

  // ---------- Part / Group / Weld / Mix / Bone / Weight Actions ----------
  const handleAddPrimitive = (kind: ModelingPrimitiveKind) => {
    const headLike = ['hair_strand', 'cat_ear', 'halo_ring', 'horn', 'visor'].includes(kind);
    const handLike = ['blade', 'shield'].includes(kind);
    const backLike = ['cape_plane', 'wing'].includes(kind);
    const defaultBone = headLike
      ? project.bones.find((b) => b.id === 'head')?.id || project.bones[0]?.id || 'root'
      : handLike
      ? project.bones.find((b) => b.id.includes('hand') || b.id === 'rightArm')?.id || project.bones[0]?.id || 'root'
      : backLike
      ? project.bones.find((b) => b.id === 'torso' || b.id === 'chest')?.id || project.bones[0]?.id || 'root'
      : selectedBoneId || project.bones.find((b) => b.id === 'torso' || b.id === 'chest')?.id || project.bones[0]?.id || 'root';
    const part = createModelingPart(kind, {
      position: [0, headLike ? 2.45 : backLike ? 1.75 : 1.35, 0],
      boneId: defaultBone,
      color:
        kind === 'hair_strand'
          ? '#1e293b'
          : kind === 'blade' || kind === 'crystal' || kind === 'visor'
          ? '#00a2ff'
          : kind === 'cape_plane' || kind === 'horn'
          ? '#ff2a3c'
          : '#38bdf8',
    });
    updateProject((p) => ({ ...p, parts: [...p.parts, part] }));
    selectPart(part.id, false);
    onToast(`เพิ่ม ${part.name} แล้ว`);
  };

  const handleDuplicateSelected = (mirror = false) => {
    if (!selectedPart) return;
    const copy: ModelingPart = {
      ...JSON.parse(JSON.stringify(selectedPart)),
      id: `mp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: mirror ? `${selectedPart.name} (Mirror)` : `${selectedPart.name} Copy`,
      position: mirror
        ? [-selectedPart.position[0], selectedPart.position[1], selectedPart.position[2]]
        : [selectedPart.position[0] + 0.25, selectedPart.position[1], selectedPart.position[2]],
      rotation: mirror
        ? [selectedPart.rotation[0], -selectedPart.rotation[1], -selectedPart.rotation[2]]
        : [...selectedPart.rotation],
    };
    if (mirror) {
      const bone = project.bones.find((b) => b.id === selectedPart.boneId);
      if (bone?.mirrorId) {
        copy.boneId = bone.mirrorId;
        copy.weights = [{ boneId: bone.mirrorId, weight: 1 }];
        copy.vertexWeights = undefined;
      }
      copy.positions = [...copy.positions];
      for (let i = 0; i < copy.positions.length; i += 3) copy.positions[i] = -copy.positions[i];
    }
    updateProject((p) => ({ ...p, parts: [...p.parts, copy] }));
    selectPart(copy.id, false);
    onToast(mirror ? 'สร้างคู่สมมาตร Mirror X แล้ว' : 'ทำสำเนาพาร์ทแล้ว');
  };

  const handleDeleteSelected = () => {
    const ids = selectedPartIds.length > 0 ? selectedPartIds : selectedPartId ? [selectedPartId] : [];
    if (ids.length === 0) return;
    const rm = new Set(ids);
    updateProject((p) => ({
      ...p,
      parts: p.parts.filter((pt) => !rm.has(pt.id)),
      welds: (p.welds || []).filter((w) => !rm.has(w.partId) && !(w.targetType === 'part' && rm.has(w.targetId))),
    }));
    setSelectedPartId(null);
    setSelectedPartIds([]);
    onToast(`ลบ ${ids.length} ชิ้นส่วนแล้ว`);
  };

  // Grouping
  const handleGroupSelected = () => {
    const ids = selectedPartIds.length > 0 ? selectedPartIds : selectedPartId ? [selectedPartId] : [];
    if (ids.length === 0) {
      onToast('กรุณาเลือกพาร์ทอย่างน้อย 1 ชิ้นก่อนสร้างกรุ๊ป');
      return;
    }
    const g: ModelingGroup = {
      id: `grp_${Date.now().toString(36)}`,
      name: newGroupName.trim() || `Group ${(project.groups || []).length + 1}`,
      collapsed: false,
      visible: true,
      locked: false,
      color: '#00a2ff',
    };
    const idSet = new Set(ids);
    updateProject((p) => ({
      ...p,
      groups: [...(p.groups || []), g],
      parts: p.parts.map((pt) => (idSet.has(pt.id) ? { ...pt, groupId: g.id } : pt)),
    }));
    onToast(`รวม ${ids.length} ชิ้นเป็นกรุ๊ป "${g.name}" แล้ว`);
  };

  const handleUngroup = (groupId: string) => {
    updateProject((p) => ({
      ...p,
      groups: (p.groups || []).filter((g) => g.id !== groupId),
      parts: p.parts.map((pt) => (pt.groupId === groupId ? { ...pt, groupId: null } : pt)),
    }));
    onToast('ยกเลิกกรุ๊ปเรียบร้อย (พาร์ทยังคงอยู่ครบ)');
  };

  // Mix / Join (merge multi-selected parts into ONE unified deformable weighted mesh!)
  const handleMixSelectedParts = () => {
    if (selectedPartIds.length < 2) {
      onToast('กรุณาเลือก 2 พาร์ทขึ้นไป (เปิดปุ่ม Multi หรือกด Shift+คลิก)');
      return;
    }
    const res = mixPartsIntoOne(project.parts, selectedPartIds, project.bones, project.welds || []);
    if (!res) return;
    const removedSet = new Set(res.removedIds);
    updateProject((p) => ({
      ...p,
      parts: [...p.parts.filter((pt) => !removedSet.has(pt.id)), res.merged],
      welds: res.nextWelds,
    }));
    selectPart(res.merged.id, false);
    onToast(`Mix รวม ${res.removedIds.length} พาร์ทเป็นพาร์ทเดียวแล้ว (คงน้ำหนักกระดูกไว้!)`);
  };

  // Weld Constraints
  const handleWeldSelected = (targetType: 'part' | 'bone', targetId: string) => {
    if (!selectedPart || !targetId) return;
    const weld = createWeldConstraint(selectedPart, targetType, targetId, project);
    if (!weld) {
      onToast('ไม่สามารถยึดติดได้ (อาจเกิดวงจรซ้อนกันหรือเลือกตัวเอง)');
      return;
    }
    updateProject((p) => ({
      ...p,
      welds: [...(p.welds || []).filter((w) => w.partId !== selectedPart.id), weld],
    }));
    const targetName =
      targetType === 'part'
        ? project.parts.find((x) => x.id === targetId)?.name
        : project.bones.find((x) => x.id === targetId)?.name;
    onToast(`ยึด (Weld) "${selectedPart.name}" → "${targetName || targetId}" แล้ว`);
  };

  const handleWeldMultiToActive = () => {
    if (!selectedPartId || selectedPartIds.length < 2) {
      onToast('เลือก 2 พาร์ทขึ้นไป โดยพาร์ทสุดท้ายที่เลือกจะเป็นตัวแม่');
      return;
    }
    const childrenIds = selectedPartIds.filter((id) => id !== selectedPartId);
    let nextWelds = [...(project.welds || [])];
    let count = 0;
    for (const cId of childrenIds) {
      const child = project.parts.find((p) => p.id === cId);
      if (!child) continue;
      const w = createWeldConstraint(child, 'part', selectedPartId, { ...project, welds: nextWelds });
      if (w) {
        nextWelds = [...nextWelds.filter((x) => x.partId !== cId), w];
        count++;
      }
    }
    updateProject((p) => ({ ...p, welds: nextWelds }));
    onToast(`ยึด (Weld) ${count} พาร์ทเข้ากับ "${selectedPart?.name}" แล้ว!`);
  };

  const handleUnweldPart = (partId: string) => {
    updateProject((p) => ({
      ...p,
      welds: (p.welds || []).filter((w) => w.partId !== partId),
    }));
    onToast('ปลดยึด (Unweld) แล้ว');
  };

  // Pro Blender Workflows: Curve Hair, Boolean CSG, Shape Keys, Texture Paint & Reference Planes
  const handleAddCurveHair = () => {
    const headBone = project.bones.find((b) => b.id === 'head')?.id || project.bones[0]?.id || 'root';
    const part = createCurveHairPart(headBone, { color: '#0ea5e9' });
    updateProject((p) => ({ ...p, parts: [...p.parts, part] }));
    selectPart(part.id, false);
    onToast('เพิ่มช่อผม Curve (ปรับจุดดัดโค้งได้!)');
  };

  const handleUpdateCurveSpec = (partId: string, patch: Partial<ModelingCurveSpec>) => {
    updatePartFn(
      partId,
      (pt) => {
        if (!pt.curve) return pt;
        return applyCurveSpecToPart(pt, { ...pt.curve, ...patch });
      },
      false
    );
  };

  const handleBooleanCsg = (op: 'union' | 'subtract' | 'intersect') => {
    if (selectedPartIds.length < 2) {
      onToast('เลือก 2 พาร์ทขึ้นไปเพื่อทำ Boolean CSG');
      return;
    }
    const partA = project.parts.find((p) => p.id === selectedPartIds[0]);
    const partB = project.parts.find((p) => p.id === selectedPartIds[1]);
    if (!partA || !partB) return;
    const res = applyBooleanCsg(partA, partB, op);
    if (!res) {
      onToast('ไม่สามารถคำนวณ Boolean CSG คู่นี้ได้');
      return;
    }
    updateProject((p) => ({
      ...p,
      parts: [...p.parts.filter((x) => x.id !== partA.id && x.id !== partB.id), res],
      welds: (p.welds || []).filter((w) => w.partId !== partA.id && w.partId !== partB.id),
    }));
    selectPart(res.id, false);
    const lbl = op === 'union' ? 'Union รวมเนื้อ' : op === 'subtract' ? 'Cut เจาะ/ตัด' : 'Intersect ส่วนซ้อน';
    onToast(`ทำ Boolean ${lbl} สำเร็จ!`);
  };

  const handleAddShapeKey = () => {
    if (!selectedPart) return;
    const name = newShapeKeyName.trim() || `Key ${(selectedPart.shapeKeys?.length || 0) + 1}`;
    const sk: ModelingShapeKey = {
      id: `sk_${Date.now().toString(36)}`,
      name,
      positions: [...selectedPart.positions],
      weight: 0,
    };
    updatePartFn(selectedPart.id, (pt) => ({
      ...pt,
      shapeKeys: [...(pt.shapeKeys || []), sk],
    }));
    onToast(`บันทึก Shape Key "${name}" แล้ว`);
  };

  const handleApplyTexturePreset = (preset: ProceduralTexturePreset) => {
    if (!selectedPart) {
      onToast('เลือกพาร์ทที่ต้องการใส่ลวดลายก่อน');
      return;
    }
    const dataUrl = generateProceduralTextureDataUrl(preset);
    paintDataUrlMapRef.current.delete(selectedPart.id);
    updatePart(selectedPart.id, { textureDataUrl: dataUrl }, true);
    onToast(`ใส่พื้นผิวสำเร็จรูป "${preset}" แล้ว`);
  };

  const handleFillOrClearPaint = (action: 'fill' | 'clear') => {
    if (!selectedPart) return;
    let canvas = paintCanvasMapRef.current.get(selectedPart.id);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      paintCanvasMapRef.current.set(selectedPart.id, canvas);
    }
    const ctx = canvas.getContext('2d')!;
    if (action === 'clear') {
      paintTexMapRef.current.get(selectedPart.id)?.dispose();
      paintDataUrlMapRef.current.delete(selectedPart.id);
      paintTexMapRef.current.delete(selectedPart.id);
      paintCanvasMapRef.current.delete(selectedPart.id);
      updatePart(selectedPart.id, { textureDataUrl: undefined }, true);
      onToast('ล้างลายเพ้นต์กลับเป็นสีเรียบแล้ว');
      return;
    }
    ctx.fillStyle = paintColor;
    ctx.fillRect(0, 0, 256, 256);
    const dataUrl = canvas.toDataURL('image/png');
    paintDataUrlMapRef.current.set(selectedPart.id, dataUrl);
    const tex = paintTexMapRef.current.get(selectedPart.id);
    if (tex) tex.needsUpdate = true;
    updatePart(selectedPart.id, { textureDataUrl: dataUrl }, true);
    onToast('เทสีเต็มพื้นผิวแล้ว');
  };

  const handleAddReferencePlane = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      const ref: ModelingReferencePlane = {
        id: `ref_${Date.now().toString(36)}`,
        name: file.name.slice(0, 24),
        dataUrl,
        position: [0, 1.45, -1.25],
        rotation: [0, 0, 0],
        scale: 1,
        opacity: 0.45,
        visible: true,
      };
      updateProject((p) => ({ ...p, references: [...(p.references || []), ref] }), false);
      onToast(`วางแผ่นภาพอ้างอิง "${ref.name}" แล้ว`);
    };
    reader.readAsDataURL(file);
  };

  const handleRenderPngSnapshot = () => {
    const r = rendererRef.current;
    const s = sceneRef.current;
    const c = cameraRef.current;
    if (!r || !s || !c) return;
    r.render(s, c);
    const url = r.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(project.name || 'model').replace(/\s+/g, '_')}.png`;
    a.click();
    onToast('บันทึกภาพเรนเดอร์ PNG แล้ว!');
  };

  // Custom Bone Creation from Selected Part & Extrusion
  const handleAddBoneAtSelectedPart = () => {
    if (!selectedPart) {
      onToast('เลือกพาร์ทที่ต้องการวางจุดกระดูกแม่ก่อน');
      return;
    }
    const newBone = createBoneAtPart(
      selectedPart,
      project.bones,
      newBoneName.trim() || `${selectedPart.name} Bone`,
      null
    );
    updateProject((p) => ({
      ...p,
      bones: [...p.bones, newBone],
      parts: p.parts.map((pt) =>
        pt.id === selectedPart.id ? { ...pt, boneId: newBone.id, weights: [{ boneId: newBone.id, weight: 1 }] } : pt
      ),
    }));
    setSelectedBoneId(newBone.id);
    onToast(`สร้างกระดูกแม่ "${newBone.name}" ที่จุดพาร์ท "${selectedPart.name}" แล้ว`);
  };

  const handleBranchChildBone = (dir: 'up' | 'down' | 'left' | 'right' | 'forward' | 'back') => {
    const parent = selectedBone || null;
    const bone = extrudeChildBone(parent, dir, 0.36, newBoneName.trim() || undefined);
    updateProject((p) => ({ ...p, bones: [...p.bones, bone] }));
    setSelectedBoneId(bone.id);
    onToast(`แตกแขนงกระดูก "${bone.name}" จาก "${parent?.name || 'Root'}" แล้ว`);
  };

  const handleDeleteBone = (boneId: string) => {
    const res = deleteBoneSafe(project.bones, project.parts, project.welds || [], boneId);
    updateProject((p) => ({ ...p, bones: res.bones, parts: res.parts, welds: res.welds }));
    setSelectedBoneId(res.bones[0]?.id || null);
    onToast('ลบข้อต่อกระดูกและปรับเชื่อมลูกอัตโนมัติแล้ว');
  };

  const handleApplyRigPreset = (preset: ModelingRigPreset) => {
    const bones = createRigBones(preset);
    updateProject((p) => ({
      ...p,
      rigPreset: preset,
      bones,
      parts: bones.length > 0 ? autoBindPartsToBones(p.parts, bones) : p.parts,
    }));
    setSelectedBoneId(bones[0]?.id || null);
    onToast(`ใช้ริก "${preset}" และผูกกระดูกสมดุลแล้ว`);
  };

  // ---------- Save / Export / Upload to Specific Project / Spawnable ----------
  const handleCaptureThumb = (): string | undefined => {
    try {
      return rendererRef.current?.domElement.toDataURL('image/jpeg', 0.65);
    } catch {
      return undefined;
    }
  };

  const handleSavePreset = async () => {
    const thumb = handleCaptureThumb();
    const record: ModelingProject = { ...project, thumbnail: thumb, updatedAt: Date.now() };
    await saveModelingPreset(record);
    setProject(record);
    setPresets(await listModelingPresets());
    onToast(`บันทึกพรีเซ็ต "${record.name}" แล้ว`);
  };

  const handleSaveSpawnableAsset = async () => {
    setBusyExport(true);
    try {
      const thumb = handleCaptureThumb();
      const glbFile = await exportModelingProjectToGlb(project);
      const res = await saveImportedAsset(glbFile, 'model');
      if (!res.ok || !res.asset) {
        onToast(res.error || 'บันทึกไฟล์โมเดลไม่สำเร็จ');
        return;
      }
      const record: SpawnableModelRecord = {
        id: `spawn_${Date.now().toString(36)}`,
        name: project.name.slice(0, 42) || 'Advance Model',
        category: project.category,
        assetId: res.asset.id,
        thumbnail: thumb,
        partCount: project.parts.length,
        boneCount: project.bones.length,
        collidable: project.category !== 'hair' && project.category !== 'accessory',
        createdAt: Date.now(),
      };
      await saveSpawnableModel(record);
      setSpawnLibrary(await listSpawnableModels());
      onToast(`บันทึก "${record.name}" เข้าคลังเสกโมเดล (Toolbox > Advance) แล้ว!`);
    } finally {
      setBusyExport(false);
    }
  };

  const handleUploadToTargetProject = async (savePresetFirst: boolean) => {
    setBusyExport(true);
    try {
      if (savePresetFirst) {
        const thumb = handleCaptureThumb();
        await saveModelingPreset({ ...project, thumbnail: thumb, updatedAt: Date.now() });
        setPresets(await listModelingPresets());
      }
      const glbFile = await exportModelingProjectToGlb(project);
      const res = await saveImportedAsset(glbFile, 'model');
      if (!res.ok || !res.asset) {
        onToast(res.error || 'บันทึกไฟล์โมเดลไม่สำเร็จ');
        return;
      }
      const sceneObj = buildStudioSceneObjectFromAsset(project, res.asset.id, [0, 0, -4]);

      if (
        targetProjectId &&
        targetProjectId !== '__current__' &&
        targetProjectId !== '__new__' &&
        targetProjectId !== currentProjectId &&
        onUploadToProject
      ) {
        await onUploadToProject(targetProjectId, sceneObj, project);
      } else {
        onUploadToStudio(sceneObj, project);
      }
    } finally {
      setBusyExport(false);
    }
  };

  const handleDownloadGlb = async () => {
    setBusyExport(true);
    try {
      const file = await exportModelingProjectToGlb(project);
      downloadFileBlob(file);
      onToast(`ดาวน์โหลด "${file.name}" แล้ว`);
    } catch (e) {
      onToast(`ส่งออกไม่สำเร็จ: ${e instanceof Error ? e.message : 'unknown'}`);
    } finally {
      setBusyExport(false);
    }
  };

  const handleDownloadObj = () => {
    const file = exportModelingProjectToObj(project);
    downloadFileBlob(file);
    onToast(`ดาวน์โหลด "${file.name}" แล้ว`);
  };

  const handleDownloadJson = () => {
    const file = exportModelingProjectToJson(project);
    downloadFileBlob(file);
    onToast(`สำรองโปรเจกต์ "${file.name}" แล้ว`);
  };

  const handleMakeWearable = async (autoEquip: boolean) => {
    setBusyExport(true);
    try {
      const parts = modelingProjectToWearableParts(project);
      const boneMap: Record<WearableSlot, OutfitAttachBone> = {
        hat: 'head',
        hair: 'head',
        face: 'head',
        shirt: 'torso',
        pants: 'torso',
        cape: 'back',
        wings: 'back',
        back: 'back',
        hand: 'rightArm',
        full_avatar: 'torso',
      };
      const outfitModel: StudioSavedOutfitModel = {
        id: `adv_wear_${Date.now().toString(36)}`,
        name: project.name.slice(0, 32) || 'Advance Wearable',
        parts,
        createdAt: Date.now(),
      };
      saveStudioOutfitModel(outfitModel);
      onEquipWearable?.(outfitModel, autoEquip, boneMap[project.wearable.slot] || 'torso');
      onToast(
        autoEquip
          ? `แปลงเป็นของสวมใส่และสวมใส่ "${outfitModel.name}" บนตัวละครแล้ว!`
          : `บันทึก "${outfitModel.name}" เข้าตู้เสื้อผ้าแล้ว!`
      );
    } finally {
      setBusyExport(false);
    }
  };

  // ---------- Reusable Panels ----------
  const renderPartRow = (pt: ModelingPart, indent = false) => {
    const isPrimary = pt.id === selectedPartId;
    const isSelected = selectedPartIds.includes(pt.id);
    const ptWeld = welds.find((w) => w.partId === pt.id && w.enabled);
    return (
      <div
        key={pt.id}
        onClick={(e) => selectPart(pt.id, e.shiftKey || e.ctrlKey || e.metaKey || multiSelectMode)}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          selectPart(pt.id, false);
          setModelContextMenu({ partId: pt.id, x: e.clientX, y: e.clientY });
        }}
        onTouchStart={(e) => {
          if (e.touches.length !== 1) return;
          const t0 = e.touches[0];
          const cx = t0.clientX;
          const cy = t0.clientY;
          if (outlinerHoldTimerRef.current) window.clearTimeout(outlinerHoldTimerRef.current);
          outlinerHoldTimerRef.current = window.setTimeout(() => {
            outlinerHoldTimerRef.current = null;
            selectPart(pt.id, false);
            setModelContextMenu({ partId: pt.id, x: cx, y: cy });
          }, 440);
        }}
        onTouchMove={() => {
          if (outlinerHoldTimerRef.current) {
            window.clearTimeout(outlinerHoldTimerRef.current);
            outlinerHoldTimerRef.current = null;
          }
        }}
        onTouchEnd={() => {
          if (outlinerHoldTimerRef.current) {
            window.clearTimeout(outlinerHoldTimerRef.current);
            outlinerHoldTimerRef.current = null;
          }
        }}
        className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border cursor-pointer ${indent ? 'ml-3' : ''} ${
          isPrimary
            ? 'bg-[#00a2ff]/22 border-[#00a2ff] text-white'
            : isSelected
            ? 'bg-[#22d3ee]/14 border-[#22d3ee]/70 text-sky-100'
            : 'bg-[#0b0e16] border-[#1a202e] text-slate-300 hover:border-[#2a3348]'
        }`}
      >
        <span
          className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/25"
          style={{ backgroundColor: pt.material.color }}
        />
        <span className="flex-1 truncate text-[11px]">{pt.name}</span>
        {ptWeld && <Link2 className="w-3 h-3 text-amber-400 shrink-0" />}
        {pt.vertexWeights && Object.keys(pt.vertexWeights).length > 0 && (
          <Flame className="w-3 h-3 text-rose-400 shrink-0" />
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            updatePart(pt.id, { locked: !pt.locked });
          }}
          className="p-0.5 text-slate-500 hover:text-amber-300 cursor-pointer"
        >
          {pt.locked ? <Lock className="w-3 h-3 text-amber-400" /> : <Unlock className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            updatePart(pt.id, { visible: !pt.visible });
          }}
          className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
        >
          {pt.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
        </button>
      </div>
    );
  };

  const renderPartTools = () => (
    <div className="space-y-3 text-xs">
      {/* Clean Workspace Reset (no low-quality starter presets) */}
      <button
        type="button"
        onClick={() => {
          const next = createStarterModelingProject('blank');
          pushUndo();
          setProject(next);
          selectPart(next.parts[0]?.id || '', false);
          setSelectedBoneId(next.bones[0]?.id || null);
          onToast('เปิดกระดานใหม่ (Base Cube) แล้ว');
        }}
        className="w-full px-2.5 py-1.5 rounded-lg bg-[#0d111a] border border-[#1c2230] hover:border-[#00a2ff] text-[11px] font-semibold text-slate-200 cursor-pointer flex items-center justify-center gap-1.5"
      >
        <Plus className="w-3.5 h-3.5 text-[#00a2ff]" />
        เริ่มใหม่ (กระดานเปล่า / Base Cube)
      </button>

      {/* Add Primitives (25+ meshes) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#00a2ff]">
            เพิ่มพาร์ท (25 ชนิด)
          </span>
          <div className="flex gap-0.5 text-[9px]">
            {[
              [0, 'หมด'],
              [1, 'พื้นฐาน'],
              [2, 'กล'],
              [3, 'ตัวละคร'],
            ].map(([idx, lbl]) => (
              <button
                key={lbl}
                type="button"
                onClick={() => setPrimFilter(idx as number)}
                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                  primFilter === idx ? 'bg-[#00a2ff] text-white' : 'bg-[#0d111a] text-slate-400'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2 max-h-44 overflow-y-auto pr-0.5">
          {PRIMITIVE_GROUPS.filter((_, i) => primFilter === 0 || primFilter === i + 1).map((grp) => (
            <div key={grp.title}>
              <div className="text-[9px] text-slate-500 mb-1">{grp.title}</div>
              <div className="grid grid-cols-3 gap-1">
                {grp.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleAddPrimitive(item.id)}
                    className="px-1.5 py-1.5 rounded-lg bg-[#101521] border border-[#1c2230] hover:border-[#00a2ff] text-[10px] text-slate-100 cursor-pointer truncate"
                  >
                    + {item.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={handleAddCurveHair}
          className="w-full py-1.5 px-2 rounded-lg bg-gradient-to-r from-[#00a2ff]/25 to-[#a855f7]/25 border border-[#00a2ff]/60 hover:border-[#38bdf8] text-[10px] font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
          title="สร้างเส้นผมอนิเมะแบบดัดด้วยจุด Curve (Kumo Blender Workflow)"
        >
          <Spline className="w-3.5 h-3.5 text-[#38bdf8]" /> + Hair Curve (ดัดเส้นผมอนิเมะ)
        </button>
      </div>

      {/* Multi-Select, Group, Weld, Mix & Boolean CSG Action Bar */}
      <div className="rounded-xl bg-[#0d111a] border border-[#1c2230] p-2 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-slate-300">
            เลือกอยู่ {selectedPartIds.length} ชิ้น
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setMultiSelectMode((v) => !v)}
              className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer flex items-center gap-1 ${
                multiSelectMode
                  ? 'bg-[#22d3ee]/20 border-[#22d3ee] text-[#22d3ee]'
                  : 'bg-[#070a10] border-[#1c2230] text-slate-400'
              }`}
            >
              <CheckSquare className="w-3 h-3" /> Multi
            </button>
            <button
              type="button"
              onClick={() => {
                const allIds = project.parts.map((p) => p.id);
                setSelectedPartIds(allIds);
                setSelectedPartId(allIds[0] || null);
              }}
              className="px-1.5 py-0.5 rounded text-[10px] bg-[#131926] border border-[#222c42] text-slate-200 cursor-pointer"
            >
              ทั้งหมด
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={handleMixSelectedParts}
            disabled={selectedPartIds.length < 2}
            className="py-1.5 px-2 rounded-lg bg-[#00a2ff]/20 border border-[#00a2ff]/60 disabled:opacity-40 text-[10px] font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
            title="รวมหลายพาร์ทเป็นเมชเดียวที่ยังบิดงอตามกระดูกได้"
          >
            <Combine className="w-3 h-3" /> Mix รวมเป็น 1
          </button>
          <button
            type="button"
            onClick={handleWeldMultiToActive}
            disabled={selectedPartIds.length < 2}
            className="py-1.5 px-2 rounded-lg bg-amber-500/20 border border-amber-400/60 disabled:opacity-40 text-[10px] font-bold text-amber-200 flex items-center justify-center gap-1 cursor-pointer"
            title="ยึดพาร์ทที่เลือกทั้งหมดเข้ากับพาร์ทล่าสุด"
          >
            <Link2 className="w-3 h-3" /> Weld เข้าตัวแม่
          </button>
        </div>
        {/* Real Boolean CSG Ops */}
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => handleBooleanCsg('union')}
            disabled={selectedPartIds.length < 2}
            className="py-1 rounded bg-[#131926] border border-[#22d3ee]/40 disabled:opacity-35 text-[9px] font-bold text-cyan-200 cursor-pointer"
            title="Boolean Union: หลอมรวมเนื้อเมช 2 ชิ้น"
          >
            Union
          </button>
          <button
            type="button"
            onClick={() => handleBooleanCsg('subtract')}
            disabled={selectedPartIds.length < 2}
            className="py-1 rounded bg-[#1a0f14] border border-[#ff2a3c]/50 disabled:opacity-35 text-[9px] font-bold text-rose-200 flex items-center justify-center gap-0.5 cursor-pointer"
            title="Boolean Subtract: เอาชิ้นที่ 2 เจาะ/ตัดชิ้นที่ 1"
          >
            <Scissors className="w-2.5 h-2.5" /> Cut
          </button>
          <button
            type="button"
            onClick={() => handleBooleanCsg('intersect')}
            disabled={selectedPartIds.length < 2}
            className="py-1 rounded bg-[#131926] border border-purple-400/40 disabled:opacity-35 text-[9px] font-bold text-purple-200 cursor-pointer"
            title="Boolean Intersect: เหลือเฉพาะส่วนที่ซ้อนกัน"
          >
            Intersect
          </button>
        </div>
        <div className="flex gap-1">
          <input
            type="text"
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="ชื่อกรุ๊ป"
            className="flex-1 min-w-0 bg-[#070a10] border border-[#1c2230] rounded px-2 py-1 text-[10px] text-white outline-none"
          />
          <button
            type="button"
            onClick={handleGroupSelected}
            className="px-2 py-1 rounded-lg bg-[#131926] border border-[#00a2ff]/50 text-[10px] text-sky-200 flex items-center gap-1 cursor-pointer shrink-0"
          >
            <FolderPlus className="w-3 h-3" /> กรุ๊ป
          </button>
        </div>
      </div>

      {/* Outliner (Groups + Parts) */}
      <div className="space-y-1 max-h-56 overflow-y-auto pr-0.5">
        {groups.map((grp) => {
          const members = project.parts.filter((p) => p.groupId === grp.id);
          return (
            <div key={grp.id} className="rounded-lg bg-[#080b12] border border-[#1d2638] p-1 space-y-1">
              <div className="flex items-center gap-1 px-1 py-0.5">
                <button
                  type="button"
                  onClick={() =>
                    updateProject((p) => ({
                      ...p,
                      groups: (p.groups || []).map((g) =>
                        g.id === grp.id ? { ...g, collapsed: !g.collapsed } : g
                      ),
                    }), false)
                  }
                  className="text-slate-400 cursor-pointer"
                >
                  {grp.collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                <span
                  className="flex-1 truncate text-[11px] font-bold text-sky-200 cursor-pointer"
                  onClick={() => {
                    const mIds = members.map((m) => m.id);
                    setSelectedPartIds(mIds);
                    setSelectedPartId(mIds[0] || null);
                  }}
                >
                  {grp.name} ({members.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateProject((p) => ({
                      ...p,
                      groups: (p.groups || []).map((g) =>
                        g.id === grp.id ? { ...g, visible: !g.visible } : g
                      ),
                    }), false)
                  }
                  className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  {grp.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleUngroup(grp.id)}
                  className="p-0.5 text-rose-400 hover:text-rose-200 cursor-pointer"
                  title="ยกเลิกกรุ๊ป"
                >
                  <Ungroup className="w-3 h-3" />
                </button>
              </div>
              {!grp.collapsed && members.map((pt) => renderPartRow(pt, true))}
            </div>
          );
        })}
        {project.parts.filter((p) => !p.groupId || !groups.some((g) => g.id === p.groupId)).map((pt) =>
          renderPartRow(pt, false)
        )}
      </div>
    </div>
  );

  const renderSculptAndInspector = () => (
    <div className="space-y-3 text-xs">
      {mode === 'vertex' && (
        <div className="rounded-xl bg-[#0d111a] border border-cyan-500/45 p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-cyan-300">Proportional Editing (O)</span>
            <label className="flex items-center gap-1 text-[10px] text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={proportionalEnabled}
                onChange={(e) => setProportionalEnabled(e.target.checked)}
                className="accent-[#00a2ff]"
              />
              เปิดใช้
            </label>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(['smooth', 'sharp', 'sphere'] as ProportionalFalloff[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setProportionalFalloff(f)}
                className={`py-1 rounded text-[10px] font-semibold capitalize border cursor-pointer ${
                  proportionalFalloff === f
                    ? 'bg-[#00a2ff] border-[#00a2ff] text-white'
                    : 'bg-[#070a10] border-[#1c2230] text-slate-300'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>รัศมีดึงตาม (Falloff)</span>
              <span className="font-mono text-white">{proportionalRadius.toFixed(2)}m</span>
            </div>
            <input
              type="range"
              min={0.12}
              max={1.4}
              step={0.02}
              value={proportionalRadius}
              onChange={(e) => setProportionalRadius(Number(e.target.value))}
              className="w-full accent-[#00a2ff]"
            />
          </div>
          <label className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={symmetryX}
              onChange={(e) => setSymmetryX(e.target.checked)}
              className="accent-[#ff2a3c]"
            />
            ดึงสมมาตรซ้าย-ขวา (Mirror X)
          </label>
        </div>
      )}

      {mode === 'sculpt' && (
        <div className="rounded-xl bg-[#0d111a] border border-[#00a2ff]/40 p-2.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#00a2ff]">แปรงปั้น 3D (Blender Sculpt)</span>
            <label className="flex items-center gap-1 text-[10px] text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={symmetryX}
                onChange={(e) => setSymmetryX(e.target.checked)}
                className="accent-[#ff2a3c]"
              />
              สมมาตร X
            </label>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['grab', 'ดึง'],
                ['inflate', 'พอง'],
                ['carve', 'ขุด'],
                ['smooth', 'เกลี่ย'],
                ['flatten', 'แบน'],
                ['pinch', 'หนีบ'],
                ['crease', 'ร่อง'],
                ['noise', 'ขรุขระ'],
              ] as Array<[SculptBrushKind, string]>
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSculptBrush(id)}
                className={`py-1.5 rounded text-[10px] font-semibold border cursor-pointer ${
                  sculptBrush === id
                    ? 'bg-[#00a2ff] border-[#00a2ff] text-white'
                    : 'bg-[#070a10] border-[#1c2230] text-slate-300'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>ขนาดแปรง</span>
              <span className="text-white font-mono">{sculptRadius.toFixed(2)}m</span>
            </div>
            <input
              type="range"
              min={0.08}
              max={1.2}
              step={0.02}
              value={sculptRadius}
              onChange={(e) => setSculptRadius(Number(e.target.value))}
              className="w-full accent-[#00a2ff]"
            />
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>ความแรง</span>
              <span className="text-white font-mono">{Math.round(sculptStrength * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1.2}
              step={0.05}
              value={sculptStrength}
              onChange={(e) => setSculptStrength(Number(e.target.value))}
              className="w-full accent-[#ff2a3c]"
            />
          </div>
        </div>
      )}

      {selectedPart ? (
        <>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={selectedPart.name}
              onChange={(e) => updatePart(selectedPart.id, { name: e.target.value })}
              className="flex-1 bg-[#0a0d14] border border-[#1c2230] focus:border-[#00a2ff] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
            />
            <button
              type="button"
              onClick={() => handleDuplicateSelected(false)}
              className="p-1.5 rounded-lg bg-[#101521] border border-[#1c2230] hover:border-[#00a2ff] text-slate-200 cursor-pointer"
              title="คัดลอก"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleDuplicateSelected(true)}
              className="p-1.5 rounded-lg bg-[#101521] border border-[#1c2230] hover:border-[#ff2a3c] text-[#ff2a3c] cursor-pointer"
              title="Mirror X"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              className="p-1.5 rounded-lg bg-[#1a0d12] border border-[#ff2a3c]/40 text-[#ff2a3c] cursor-pointer"
              title="ลบ"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Weld Constraint Panel */}
          <div className="rounded-xl bg-[#0d111a] border border-amber-500/35 p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-amber-300 flex items-center gap-1">
                <Link2 className="w-3.5 h-3.5" /> ระบบยึดติด (Weld)
              </span>
              {selectedPartWeld && (
                <button
                  type="button"
                  onClick={() => handleUnweldPart(selectedPart.id)}
                  className="text-[10px] text-rose-400 hover:text-rose-200 flex items-center gap-0.5 cursor-pointer"
                >
                  <Unlink className="w-3 h-3" /> ปลดยึด
                </button>
              )}
            </div>
            {selectedPartWeld && (
              <div className="text-[10px] bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1 text-amber-200">
                ยึดกับ{selectedPartWeld.targetType === 'bone' ? 'กระดูก' : 'พาร์ท'}:{' '}
                <b>
                  {selectedPartWeld.targetType === 'bone'
                    ? project.bones.find((b) => b.id === selectedPartWeld.targetId)?.name || selectedPartWeld.targetId
                    : project.parts.find((p) => p.id === selectedPartWeld.targetId)?.name || selectedPartWeld.targetId}
                </b>
              </div>
            )}
            <div className="flex gap-1">
              <select
                value={weldTargetType}
                onChange={(e) => {
                  const t = e.target.value as 'part' | 'bone';
                  setWeldTargetType(t);
                  setWeldTargetId(
                    t === 'part'
                      ? project.parts.find((p) => p.id !== selectedPart.id)?.id || ''
                      : project.bones[0]?.id || ''
                  );
                }}
                className="bg-[#080b10] border border-[#1c2230] rounded px-1.5 py-1 text-[10px] text-slate-200"
              >
                <option value="part">พาร์ท</option>
                <option value="bone">กระดูก</option>
              </select>
              <select
                value={weldTargetId}
                onChange={(e) => setWeldTargetId(e.target.value)}
                className="flex-1 min-w-0 bg-[#080b10] border border-[#1c2230] rounded px-1.5 py-1 text-[10px] text-slate-100"
              >
                <option value="">— เลือกเป้าหมาย —</option>
                {weldTargetType === 'part'
                  ? project.parts
                      .filter((p) => p.id !== selectedPart.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))
                  : project.bones.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
              </select>
              <button
                type="button"
                onClick={() => handleWeldSelected(weldTargetType, weldTargetId)}
                disabled={!weldTargetId}
                className="px-2 py-1 rounded bg-amber-500/25 border border-amber-400/60 disabled:opacity-40 text-[10px] font-bold text-amber-100 cursor-pointer shrink-0"
              >
                Weld
              </button>
            </div>
          </div>

          {/* Anime Curve Hair Editor (appears when curve hair part selected) */}
          {selectedPart.curve && (
            <div className="rounded-xl bg-[#0d111a] border border-purple-500/45 p-2.5 space-y-2">
              <div className="text-[10px] font-bold text-purple-300 flex items-center gap-1">
                <Spline className="w-3.5 h-3.5" /> ตั้งค่า Curve Hair (Kumo Workflow)
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                <label className="space-y-0.5 text-slate-400">
                  <span>โคน ({selectedPart.curve.radiusRoot.toFixed(2)})</span>
                  <input
                    type="range" min={0.03} max={0.35} step={0.01}
                    value={selectedPart.curve.radiusRoot}
                    onChange={(e) => handleUpdateCurveSpec(selectedPart.id, { radiusRoot: Number(e.target.value) })}
                    className="w-full accent-purple-400"
                  />
                </label>
                <label className="space-y-0.5 text-slate-400">
                  <span>ปลาย ({selectedPart.curve.radiusTip.toFixed(3)})</span>
                  <input
                    type="range" min={0.005} max={0.18} step={0.005}
                    value={selectedPart.curve.radiusTip}
                    onChange={(e) => handleUpdateCurveSpec(selectedPart.id, { radiusTip: Number(e.target.value) })}
                    className="w-full accent-purple-400"
                  />
                </label>
                <label className="space-y-0.5 text-slate-400">
                  <span>แบน ({selectedPart.curve.flatten.toFixed(2)})</span>
                  <input
                    type="range" min={0.25} max={1.4} step={0.05}
                    value={selectedPart.curve.flatten}
                    onChange={(e) => handleUpdateCurveSpec(selectedPart.id, { flatten: Number(e.target.value) })}
                    className="w-full accent-purple-400"
                  />
                </label>
                <label className="space-y-0.5 text-slate-400">
                  <span>บิด ({selectedPart.curve.twist.toFixed(1)} rad)</span>
                  <input
                    type="range" min={-2.5} max={2.5} step={0.1}
                    value={selectedPart.curve.twist}
                    onChange={(e) => handleUpdateCurveSpec(selectedPart.id, { twist: Number(e.target.value) })}
                    className="w-full accent-purple-400"
                  />
                </label>
              </div>
              <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                {selectedPart.curve.points.map((pt, i) => (
                  <div key={i} className="grid grid-cols-4 gap-1 items-center text-[9px] text-slate-400">
                    <span>จุด {i + 1}</span>
                    {([0, 1, 2] as const).map((ax) => (
                      <input
                        key={ax}
                        type="number"
                        step={0.05}
                        value={Number(pt[ax].toFixed(2))}
                        onChange={(e) => {
                          const nextPts = selectedPart.curve!.points.map((p) => [...p] as Vec3);
                          nextPts[i][ax] = Number(e.target.value) || 0;
                          handleUpdateCurveSpec(selectedPart.id, { points: nextPts });
                        }}
                        className="bg-[#070a10] border border-[#1c2230] rounded px-1 py-0.5 text-white w-full"
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Blender Pro Modifiers & Edit Mode Topology */}
          <div className="rounded-xl bg-[#0d111a] border border-[#1c2230] p-2.5 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Modifiers & Edit Topology (Blender)
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button type="button" onClick={() => updatePartFn(selectedPart.id, applyMeshSubdivide)} className="py-1.5 rounded bg-[#131926] border border-[#222c42] hover:border-[#00a2ff] text-[10px] text-white cursor-pointer">Subdivide</button>
              <button type="button" onClick={() => updatePartFn(selectedPart.id, applyMeshDoubleSubdiv)} className="py-1.5 rounded bg-[#131926] border border-cyan-500/40 hover:border-[#00a2ff] text-[10px] text-cyan-200 cursor-pointer" title="Double-Subdiv smooth quad workflow">2× Subdiv</button>
              <button type="button" onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshBevelSoft(pt, 0.25))} className="py-1.5 rounded bg-[#131926] border border-[#222c42] hover:border-[#00a2ff] text-[10px] text-white cursor-pointer">Bevel</button>
              <button type="button" onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshSmooth(pt, 0.35))} className="py-1.5 rounded bg-[#131926] border border-[#222c42] hover:border-[#00a2ff] text-[10px] text-white cursor-pointer">Smooth</button>
              <button type="button" onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshSolidify(pt, 0.06))} className="py-1.5 rounded bg-[#131926] border border-[#222c42] hover:border-[#00a2ff] text-[10px] text-white cursor-pointer" title="เพิ่มความหนาให้แผ่นผ้าคลุม/เสื้อ">Solidify</button>
              <button type="button" onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshDecimate(pt, 0.09))} className="py-1.5 rounded bg-[#131926] border border-[#222c42] hover:border-[#00a2ff] text-[10px] text-amber-200 cursor-pointer" title="ลดโพลีกอนเพื่อ FPS สูง">Decimate</button>
              <button type="button" onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshTaper(pt, 0.4))} className="py-1.5 rounded bg-[#131926] border border-[#222c42] text-[10px] text-white cursor-pointer">Taper</button>
              <button type="button" onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshBend(pt, 0.3))} className="py-1.5 rounded bg-[#131926] border border-[#222c42] text-[10px] text-white cursor-pointer">Bend</button>
              <button type="button" onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshTwist(pt, 0.5))} className="py-1.5 rounded bg-[#131926] border border-[#222c42] text-[10px] text-white cursor-pointer">Twist</button>
              <button type="button" onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshNoise(pt, 0.045))} className="py-1.5 rounded bg-[#131926] border border-[#222c42] text-[10px] text-white cursor-pointer">Noise</button>
              <button type="button" onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshInflate(pt, 0.04))} className="py-1.5 rounded bg-[#131926] border border-[#222c42] text-[10px] text-white cursor-pointer">Inflate +</button>
              <button type="button" onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshInflate(pt, -0.03))} className="py-1.5 rounded bg-[#131926] border border-[#222c42] text-[10px] text-slate-200 cursor-pointer">Shrink -</button>
            </div>
            {/* Loop Cut X/Y/Z */}
            <div className="flex items-center gap-1 text-[10px]">
              <span className="text-slate-400 shrink-0 w-14">Loop Cut</span>
              {(['x', 'y', 'z'] as const).map((ax) => (
                <button
                  key={ax}
                  type="button"
                  onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshLoopCut(pt, ax))}
                  className="flex-1 py-1 rounded bg-[#0a0d14] border border-[#1c2230] hover:border-[#00a2ff] text-sky-200 uppercase font-bold cursor-pointer"
                >
                  {ax}
                </button>
              ))}
            </div>
            {/* Extrude Region */}
            <div className="space-y-1">
              <div className="text-[9px] text-slate-400">Extrude Region (ยืดหน้าโมเดล)</div>
              <div className="grid grid-cols-6 gap-0.5 text-[9px]">
                {(['top', 'bottom', 'front', 'back', 'left', 'right'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshExtrudeRegion(pt, d, 0.22, 0.9))}
                    className="py-1 rounded bg-[#0a0d14] border border-[#1c2230] hover:border-[#00a2ff] text-slate-200 capitalize cursor-pointer"
                  >
                    {d.slice(0, 3)}
                  </button>
                ))}
              </div>
            </div>
            {/* Live Mirror X & Bake Mirror */}
            <div className="grid grid-cols-2 gap-1 pt-0.5">
              <button
                type="button"
                onClick={() => updatePart(selectedPart.id, { mirrorLiveX: !selectedPart.mirrorLiveX }, false)}
                className={`py-1 rounded text-[10px] font-semibold border cursor-pointer ${
                  selectedPart.mirrorLiveX
                    ? 'bg-[#ff2a3c]/25 border-[#ff2a3c] text-white'
                    : 'bg-[#0a0d14] border-[#1c2230] text-slate-300'
                }`}
              >
                {selectedPart.mirrorLiveX ? 'Mirror Live: ON' : 'Mirror Live X'}
              </button>
              <button
                type="button"
                onClick={() => updatePartFn(selectedPart.id, applyMeshMirrorBake)}
                className="py-1 rounded bg-[#131926] border border-[#222c42] text-[10px] text-rose-200 cursor-pointer"
              >
                Bake Mirror X
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1 pt-0.5">
              <button
                type="button"
                onClick={() => updatePart(selectedPart.id, { smoothShaded: !selectedPart.smoothShaded }, true)}
                className={`py-1 rounded text-[10px] border cursor-pointer ${
                  selectedPart.smoothShaded ? 'bg-[#00a2ff]/20 border-[#00a2ff] text-white' : 'bg-[#0a0d14] border-[#1c2230] text-slate-400'
                }`}
              >
                {selectedPart.smoothShaded ? 'Smooth' : 'Flat'}
              </button>
              <button
                type="button"
                onClick={() => updatePartFn(selectedPart.id, (pt) => applyMeshRecenterPivot(pt, 'center'))}
                className="py-1 rounded bg-[#0a0d14] border border-[#1c2230] text-[10px] text-slate-300 cursor-pointer"
              >
                Pivot กลาง
              </button>
              <button
                type="button"
                onClick={() => updatePartFn(selectedPart.id, applyMeshApplyScale)}
                className="py-1 rounded bg-[#0a0d14] border border-[#1c2230] text-[10px] text-sky-200 cursor-pointer"
              >
                Apply Scale
              </button>
            </div>
            {/* Array Modifier */}
            <div className="flex items-center gap-1 pt-1 border-t border-[#1c2230]">
              <span className="text-[10px] text-slate-400 shrink-0">Array</span>
              <input
                type="number"
                min={1}
                max={12}
                value={arrayCount}
                onChange={(e) => setArrayCount(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
                className="w-11 bg-[#080b10] border border-[#1c2230] rounded px-1 py-0.5 text-[10px] text-white"
              />
              <input
                type="number"
                step={0.1}
                value={arrayOffsetX}
                onChange={(e) => setArrayOffsetX(Number(e.target.value) || 0)}
                className="w-13 bg-[#080b10] border border-[#1c2230] rounded px-1 py-0.5 text-[10px] text-white"
                title="ระยะแกน X"
              />
              <button
                type="button"
                onClick={() => {
                  const copies = applyMeshArrayModifier(selectedPart, arrayCount, [arrayOffsetX, 0, 0]);
                  updateProject((p) => ({ ...p, parts: [...p.parts, ...copies] }));
                  onToast(`สร้าง Array ${copies.length} สำเนาแล้ว`);
                }}
                className="flex-1 py-1 rounded bg-[#00a2ff]/20 border border-[#00a2ff]/50 text-[10px] font-semibold text-white cursor-pointer"
              >
                สร้างสำเนา
              </button>
            </div>
          </div>

          {/* Shape Keys / Facial Expressions */}
          <div className="rounded-xl bg-[#0d111a] border border-pink-500/35 p-2.5 space-y-2">
            <div className="text-[10px] font-bold text-pink-300 flex items-center gap-1">
              <Smile className="w-3.5 h-3.5" /> Shape Keys (สีหน้า / แอนิเมชันดัดรูป)
            </div>
            <div className="flex gap-1">
              <input
                type="text"
                value={newShapeKeyName}
                onChange={(e) => setNewShapeKeyName(e.target.value)}
                placeholder="ชื่อ Key เช่น Smile"
                className="flex-1 min-w-0 bg-[#070a10] border border-[#1c2230] rounded px-2 py-1 text-[10px] text-white outline-none"
              />
              <button
                type="button"
                onClick={handleAddShapeKey}
                className="px-2 py-1 rounded bg-pink-500/25 border border-pink-400/50 text-[10px] font-bold text-pink-100 cursor-pointer shrink-0"
              >
                + บันทึก
              </button>
            </div>
            {(selectedPart.shapeKeys || []).length > 0 && (
              <div className="space-y-1.5">
                {(selectedPart.shapeKeys || []).map((sk) => (
                  <div key={sk.id} className="space-y-0.5 bg-[#070a10] p-1.5 rounded border border-[#1c2230]">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-200 truncate">{sk.name}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-pink-300">{Math.round(sk.weight * 100)}%</span>
                        <button
                          type="button"
                          onClick={() =>
                            updatePartFn(selectedPart.id, (pt) => ({
                              ...pt,
                              shapeKeys: (pt.shapeKeys || []).filter((x) => x.id !== sk.id),
                            }))
                          }
                          className="text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={sk.weight}
                      onChange={(e) =>
                        updatePartFn(
                          selectedPart.id,
                          (pt) => ({
                            ...pt,
                            shapeKeys: (pt.shapeKeys || []).map((x) =>
                              x.id === sk.id ? { ...x, weight: Number(e.target.value) } : x
                            ),
                          }),
                          false
                        )
                      }
                      className="w-full accent-pink-400"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Material */}
          <div className="rounded-xl bg-[#0d111a] border border-[#1c2230] p-2.5 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">วัสดุ & กลุ่ม</div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">สีหลัก</span>
              <input
                type="color"
                value={selectedPart.material.color}
                onChange={(e) =>
                  updatePart(selectedPart.id, { material: { ...selectedPart.material, color: e.target.value } })
                }
                className="w-10 h-6 rounded border border-[#28324a] bg-transparent cursor-pointer"
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Roughness</span>
                <span className="font-mono text-white">{selectedPart.material.roughness.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={selectedPart.material.roughness}
                onChange={(e) =>
                  updatePart(selectedPart.id, {
                    material: { ...selectedPart.material, roughness: Number(e.target.value) },
                  })
                }
                className="w-full accent-[#00a2ff]"
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Metalness</span>
                <span className="font-mono text-white">{selectedPart.material.metalness.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={selectedPart.material.metalness}
                onChange={(e) =>
                  updatePart(selectedPart.id, {
                    material: { ...selectedPart.material, metalness: Number(e.target.value) },
                  })
                }
                className="w-full accent-[#ff2a3c]"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">Opacity</span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={selectedPart.material.opacity ?? 1}
                onChange={(e) =>
                  updatePart(selectedPart.id, {
                    material: { ...selectedPart.material, opacity: Number(e.target.value) },
                  })
                }
                className="flex-1 accent-sky-400"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">กรุ๊ป</span>
              <select
                value={selectedPart.groupId || ''}
                onChange={(e) => updatePart(selectedPart.id, { groupId: e.target.value || null }, true)}
                className="bg-[#080b10] border border-[#1c2230] rounded px-2 py-1 text-[10px] text-slate-100 max-w-[130px]"
              >
                <option value="">ไม่มีกรุ๊ป</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">กระดูกหลัก</span>
              <select
                value={selectedPart.boneId}
                onChange={(e) =>
                  updatePart(
                    selectedPart.id,
                    { boneId: e.target.value, weights: [{ boneId: e.target.value, weight: 1 }] },
                    true
                  )
                }
                className="bg-[#080b10] border border-[#1c2230] rounded px-2 py-1 text-[10px] text-slate-100 max-w-[130px]"
              >
                {project.bones.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </>
      ) : (
        <div className="text-[11px] text-slate-500 text-center py-4">แตะเลือกชิ้นส่วนในจอ 3D เพื่อแก้ไข</div>
      )}
    </div>
  );

  const renderWeightPaintPanel = () => (
    <div className="space-y-3 text-xs">
      <div className="rounded-xl bg-[#0d111a] border border-amber-500/45 p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
            <Flame className="w-4 h-4" /> ระบบน้ำหนัก (Weight Paint)
          </span>
          <button
            type="button"
            onClick={() => setMode('weight')}
            className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
              mode === 'weight' ? 'bg-amber-400 text-black' : 'bg-[#1a2030] text-slate-200'
            }`}
          >
            {mode === 'weight' ? 'กำลังระบาย' : 'เปิดโหมดระบาย'}
          </button>
        </div>

        {/* Heatmap Legend */}
        <div className="space-y-1">
          <div className="h-2.5 w-full rounded-full bg-gradient-to-r from-blue-600 via-cyan-400 via-emerald-400 via-yellow-400 to-red-500" />
          <div className="flex justify-between text-[9px] text-slate-400">
            <span>0% แข็ง / ไม่ตาม</span>
            <span>50% ยืดหยุ่น</span>
            <span>100% ตามกระดูกเต็ม</span>
          </div>
        </div>

        {/* Active bone to paint */}
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-300 shrink-0">ระบายให้กระดูก</span>
          <select
            value={selectedBone?.id || ''}
            onChange={(e) => setSelectedBoneId(e.target.value)}
            className="flex-1 min-w-0 bg-[#080b10] border border-[#1c2230] rounded px-2 py-1 text-[11px] text-white"
          >
            {project.bones.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        {/* Brush Modes */}
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              ['paint', 'Paint ระบาย'],
              ['add', 'Add +'],
              ['subtract', 'Sub -'],
              ['smooth', 'Smooth เกลี่ย'],
              ['stiffen', 'Stiffen แข็ง'],
              ['erase', 'Erase ล้าง'],
            ] as Array<[WeightPaintBrushKind, string]>
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setWeightBrush(id);
                setMode('weight');
              }}
              className={`py-1.5 rounded text-[10px] font-semibold border cursor-pointer ${
                weightBrush === id
                  ? 'bg-amber-400 border-amber-300 text-black'
                  : 'bg-[#070a10] border-[#1c2230] text-slate-300'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {/* Weight Intensity Value */}
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-slate-300">
            <span>ความเข้มน้ำหนัก (Weight Level)</span>
            <span className="font-mono font-bold text-amber-300">{Math.round(weightValue * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={weightValue}
            onChange={(e) => setWeightValue(Number(e.target.value))}
            className="w-full accent-amber-400"
          />
          <div className="grid grid-cols-5 gap-1">
            {[0, 0.25, 0.5, 0.75, 1].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setWeightValue(val)}
                className={`py-0.5 rounded text-[9px] font-mono border cursor-pointer ${
                  Math.abs(weightValue - val) < 0.02
                    ? 'bg-amber-400/25 border-amber-300 text-amber-200'
                    : 'bg-[#070a10] border-[#1c2230] text-slate-400'
                }`}
              >
                {Math.round(val * 100)}%
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>ขนาดแปรง</span>
            <span className="font-mono text-white">{weightRadius.toFixed(2)}m</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={1.4}
            step={0.02}
            value={weightRadius}
            onChange={(e) => setWeightRadius(Number(e.target.value))}
            className="w-full accent-[#00a2ff]"
          />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>แรงกดแปรง</span>
            <span className="font-mono text-white">{Math.round(weightStrength * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={1.0}
            step={0.05}
            value={weightStrength}
            onChange={(e) => setWeightStrength(Number(e.target.value))}
            className="w-full accent-[#ff2a3c]"
          />
        </div>
        <label className="flex items-center gap-1.5 text-[10px] text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={symmetryX}
            onChange={(e) => setSymmetryX(e.target.checked)}
            className="accent-[#ff2a3c]"
          />
          ระบายสมมาตร X อัตโนมัติ
        </label>
      </div>

      {/* Auto Weight / Fill / Normalize */}
      {selectedPart && (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              const vw = computeAutoVertexWeights(selectedPart, project.bones);
              updatePart(selectedPart.id, { vertexWeights: vw }, true);
              onToast('คำนวณน้ำหนักอัตโนมัติ (Smooth Falloff) แล้ว');
            }}
            className="py-1.5 rounded-lg bg-[#00a2ff]/20 border border-[#00a2ff]/60 text-[10px] font-bold text-white cursor-pointer"
          >
            Auto Weight
          </button>
          <button
            type="button"
            onClick={() => {
              const vw = ensurePartVertexWeights(selectedPart);
              const norm = normalizeVertexWeights(vw, getPartVertexCount(selectedPart));
              updatePart(selectedPart.id, { vertexWeights: norm }, true);
              onToast('ปรับสมดุลน้ำหนักรวม = 100% แล้ว');
            }}
            className="py-1.5 rounded-lg bg-[#131926] border border-[#222c42] text-[10px] text-slate-200 cursor-pointer"
          >
            Normalize
          </button>
          <button
            type="button"
            onClick={() => {
              if (!selectedBone) return;
              const cnt = getPartVertexCount(selectedPart);
              const next = { ...ensurePartVertexWeights(selectedPart), [selectedBone.id]: new Array(cnt).fill(weightValue) };
              updatePart(selectedPart.id, { vertexWeights: next }, true);
              onToast(`เทน้ำหนัก ${Math.round(weightValue * 100)}% ทั้งพาร์ทแล้ว`);
            }}
            className="py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/50 text-[10px] text-amber-100 cursor-pointer"
          >
            Fill {Math.round(weightValue * 100)}%
          </button>
          <button
            type="button"
            onClick={() => {
              updatePart(selectedPart.id, { vertexWeights: undefined }, true);
              onToast('ล้างน้ำหนักแบบละเอียดแล้ว (กลับเป็นแบบแข็ง Rigid)');
            }}
            className="py-1.5 rounded-lg bg-[#1a0d12] border border-[#ff2a3c]/40 text-[10px] text-rose-300 cursor-pointer"
          >
            ล้าง (Rigid)
          </button>
        </div>
      )}

      {/* Live Bone Test Slider while painting */}
      {selectedBone && (
        <div className="rounded-xl bg-[#0d111a] border border-[#1c2230] p-2.5 space-y-1.5">
          <div className="text-[10px] font-semibold text-amber-300">
            ทดลองหมุนดูการบิดงอ: {selectedBone.name}
          </div>
          {(['X', 'Y', 'Z'] as const).map((ax, idx) => {
            const curD = Math.round(THREE.MathUtils.radToDeg(selectedBone.poseRotation[idx]));
            return (
              <div key={ax} className="flex items-center gap-2 text-[10px]">
                <span className="w-3 text-slate-400">{ax}</span>
                <input
                  type="range"
                  min={-135}
                  max={135}
                  value={curD}
                  onChange={(e) => {
                    const rad = THREE.MathUtils.degToRad(Number(e.target.value));
                    setProject((p) => ({
                      ...p,
                      bones: p.bones.map((b) => {
                        if (b.id !== selectedBone.id) return b;
                        const nextR: Vec3 = [...b.poseRotation];
                        nextR[idx] = rad;
                        return { ...b, poseRotation: nextR };
                      }),
                    }));
                  }}
                  className="flex-1 accent-amber-400"
                />
                <span className="w-8 text-right font-mono text-white">{curD}°</span>
              </div>
            );
          })}
          <button
            type="button"
            onClick={() =>
              setProject((p) => ({ ...p, bones: p.bones.map((b) => ({ ...b, poseRotation: [0, 0, 0] })) }))
            }
            className="w-full py-1 rounded bg-[#131926] border border-[#222c42] text-[10px] text-slate-300 cursor-pointer"
          >
            รีเซ็ตท่าพัก (Rest Pose)
          </button>
        </div>
      )}
    </div>
  );

  const renderRigAndPose = () => (
    <div className="space-y-3 text-xs">
      {/* Balance Score Card */}
      <div className="rounded-xl bg-[#0d111a] border border-[#00a2ff]/45 p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-white">
            <ShieldCheck className="w-4 h-4 text-[#00a2ff]" />
            สมดุลกระดูก (Rig Balance)
          </span>
          <span
            className={`text-sm font-black font-mono ${
              rigReport.score >= 85 ? 'text-emerald-400' : rigReport.score >= 60 ? 'text-amber-300' : 'text-[#ff2a3c]'
            }`}
          >
            {rigReport.score}%
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5 text-[10px]">
          <div className="rounded bg-[#070a10] p-1 text-center border border-[#1c2230]">
            <div className="text-slate-400">สมมาตร L/R</div>
            <div className="font-mono font-bold text-[#00a2ff]">{rigReport.symmetryPct}%</div>
          </div>
          <div className="rounded bg-[#070a10] p-1 text-center border border-[#1c2230]">
            <div className="text-slate-400">ผูกพาร์ท</div>
            <div className="font-mono font-bold text-emerald-400">{rigReport.boundPartsPct}%</div>
          </div>
          <div className="rounded bg-[#070a10] p-1 text-center border border-[#1c2230]">
            <div className="text-slate-400">กระดูก</div>
            <div className="font-mono font-bold text-white">{rigReport.boneCount}</div>
          </div>
        </div>
      </div>

      {/* Custom Bone Builder: Root at Part + Branch Child Joints */}
      <div className="rounded-xl bg-[#0d111a] border border-[#22d3ee]/40 p-2.5 space-y-2">
        <div className="text-[10px] font-bold text-[#22d3ee] flex items-center gap-1">
          <GitBranch className="w-3.5 h-3.5" /> สร้างกระดูกแม่ & แตกข้อต่อ
        </div>
        <input
          type="text"
          value={newBoneName}
          onChange={(e) => setNewBoneName(e.target.value)}
          placeholder="ชื่อกระดูก (เช่น Spine1 / Tail / Wing)"
          className="w-full bg-[#070a10] border border-[#1c2230] rounded-lg px-2 py-1 text-[11px] text-white outline-none"
        />
        <button
          type="button"
          onClick={handleAddBoneAtSelectedPart}
          disabled={!selectedPart}
          className="w-full py-1.5 rounded-lg bg-[#22d3ee]/20 border border-[#22d3ee]/60 disabled:opacity-40 text-[10px] font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
        >
          <Anchor className="w-3 h-3" /> สร้างกระดูกแม่ที่พาร์ท "{selectedPart?.name || '-'}"
        </button>
        <div className="text-[10px] text-slate-400">แตกกระดูกลูกออกจาก "{selectedBone?.name || 'Root'}":</div>
        <div className="grid grid-cols-6 gap-1">
          {(
            [
              ['up', '↑'],
              ['down', '↓'],
              ['left', '←'],
              ['right', '→'],
              ['forward', '↗'],
              ['back', '↙'],
            ] as const
          ).map(([dir, sym]) => (
            <button
              key={dir}
              type="button"
              onClick={() => handleBranchChildBone(dir)}
              className="py-1.5 rounded bg-[#131926] border border-[#222c42] hover:border-[#f59e0b] text-xs font-bold text-amber-300 cursor-pointer"
              title={`แตกแขนงทาง ${dir}`}
            >
              {sym}
            </button>
          ))}
        </div>
      </div>

      {/* Selected Bone Properties & Reparenting */}
      {selectedBone && (
        <div className="rounded-xl bg-[#0d111a] border border-[#1c2230] p-2.5 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={selectedBone.name}
              onChange={(e) =>
                updateProject((p) => ({
                  ...p,
                  bones: p.bones.map((b) => (b.id === selectedBone.id ? { ...b, name: e.target.value } : b)),
                }), false)
              }
              className="flex-1 bg-[#080b10] border border-[#1c2230] rounded px-2 py-1 text-[11px] text-white"
            />
            <button
              type="button"
              onClick={() => handleDeleteBone(selectedBone.id)}
              className="p-1 rounded bg-[#1a0d12] border border-[#ff2a3c]/40 text-rose-400 cursor-pointer"
              title="ลบกระดูกนี้"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2 text-[10px]">
            <span className="text-slate-400 shrink-0">กระดูกแม่ (Parent)</span>
            <select
              value={selectedBone.parentId || ''}
              onChange={(e) => {
                const nextBones = reparentBone(project.bones, selectedBone.id, e.target.value || null);
                updateProject((p) => ({ ...p, bones: nextBones }));
              }}
              className="flex-1 min-w-0 bg-[#080b10] border border-[#1c2230] rounded px-1.5 py-1 text-[10px] text-white"
            >
              <option value="">(Root ไม่มีแม่)</option>
              {project.bones
                .filter((b) => b.id !== selectedBone.id)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-1 pt-0.5">
            {(['X', 'Y', 'Z'] as const).map((ax, i) => (
              <label key={ax} className="text-[9px] text-slate-400 flex flex-col gap-0.5">
                {ax}
                <input
                  type="number"
                  step={0.05}
                  value={selectedBone.localPosition[i]}
                  onChange={(e) => {
                    const val = Number(e.target.value) || 0;
                    updateProject((p) => ({
                      ...p,
                      bones: p.bones.map((b) => {
                        if (b.id !== selectedBone.id) return b;
                        const nextL: Vec3 = [...b.localPosition];
                        nextL[i] = val;
                        return { ...b, localPosition: nextL };
                      }),
                    }), false);
                  }}
                  className="bg-[#080b10] border border-[#1c2230] rounded px-1 py-0.5 text-[10px] text-white font-mono"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Presets & Auto Bind */}
      <div className="grid grid-cols-2 gap-1.5">
        {(
          [
            ['r15_anime', 'R15 Humanoid'],
            ['r6_balanced', 'R6 Balanced'],
            ['prop_single', 'Prop / Weapon'],
            ['none', 'ไม่มีกระดูก'],
          ] as Array<[ModelingRigPreset, string]>
        ).map(([id, lbl]) => (
          <button
            key={id}
            type="button"
            onClick={() => handleApplyRigPreset(id)}
            className={`py-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
              project.rigPreset === id
                ? 'bg-[#00a2ff]/20 border-[#00a2ff] text-white'
                : 'bg-[#0b0e16] border-[#1c2230] text-slate-300'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => {
            updateProject((p) => ({ ...p, parts: autoBindPartsToBones(p.parts, p.bones) }));
            onToast('Auto-Bind ทุกพาร์ทแล้ว');
          }}
          className="py-1.5 rounded-lg bg-[#00a2ff]/20 border border-[#00a2ff]/60 text-[10px] font-semibold text-white cursor-pointer"
        >
          Auto-Bind ทั้งหมด
        </button>
        <button
          type="button"
          onClick={() => {
            updateProject((p) => ({ ...p, bones: symmetrizeBones(p.bones) }));
            onToast('ปรับสมมาตรกระดูก L/R แล้ว');
          }}
          className="py-1.5 rounded-lg bg-[#ff2a3c]/15 border border-[#ff2a3c]/60 text-[10px] font-semibold text-white cursor-pointer"
        >
          สมมาตร L/R
        </button>
      </div>

      {/* Quick Pose Test */}
      <div className="rounded-xl bg-[#0d111a] border border-[#1c2230] p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">ทดสอบท่าทาง (Pose)</span>
          <button
            type="button"
            onClick={() => setImpactPreview((v) => !v)}
            className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer flex items-center gap-1 ${
              impactPreview ? 'bg-white text-black border-white' : 'bg-[#080b10] text-slate-300 border-[#28324a]'
            }`}
          >
            <Zap className="w-3 h-3" /> Impact
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {QUICK_POSES.map((pose) => (
            <button
              key={pose.id}
              type="button"
              onClick={() => {
                setMode('pose');
                updateProject((p) => ({
                  ...p,
                  bones: p.bones.map((b) => ({ ...b, poseRotation: pose.apply(b) })),
                }), false);
              }}
              className="py-1 rounded bg-[#131926] border border-[#222c42] hover:border-[#00a2ff] text-[10px] text-slate-100 cursor-pointer"
            >
              {pose.label}
            </button>
          ))}
        </div>
        {selectedBone && (
          <div className="space-y-1 pt-1 border-t border-[#1c2230]">
            {(['X', 'Y', 'Z'] as const).map((ax, idx) => {
              const curD = Math.round(THREE.MathUtils.radToDeg(selectedBone.poseRotation[idx]));
              return (
                <div key={ax} className="flex items-center gap-2 text-[10px]">
                  <span className="w-3 text-slate-400">{ax}</span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={curD}
                    onChange={(e) => {
                      const rad = THREE.MathUtils.degToRad(Number(e.target.value));
                      setMode('pose');
                      setProject((p) => ({
                        ...p,
                        bones: p.bones.map((b) => {
                          if (b.id !== selectedBone.id) return b;
                          const nextR: Vec3 = [...b.poseRotation];
                          nextR[idx] = rad;
                          return { ...b, poseRotation: nextR };
                        }),
                      }));
                    }}
                    className="flex-1 accent-[#00a2ff]"
                  />
                  <span className="w-8 text-right font-mono text-white">{curD}°</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bone Hierarchy List */}
      <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
        {project.bones.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => setSelectedBoneId(b.id)}
            className={`w-full flex items-center justify-between px-2 py-1 rounded-lg border text-left text-[10px] cursor-pointer ${
              b.id === selectedBoneId
                ? 'bg-[#00a2ff]/20 border-[#00a2ff] text-white'
                : 'bg-[#0a0d14] border-[#1a202e] text-slate-300'
            }`}
          >
            <span className="truncate flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: b.color }} />
              {b.parentId ? '↳ ' : ''}
              {b.name}
            </span>
            {b.mirrorId && <span className="text-[9px] text-slate-500">L↔R</span>}
          </button>
        ))}
      </div>
    </div>
  );

  const renderPaintPanel = () => (
    <div className="space-y-3 text-xs">
      <div className="rounded-xl bg-[#0d111a] border border-[#00a2ff]/45 p-2.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-[#38bdf8] flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5" /> ระบายสีพื้นผิว 3D (UV Paint)
          </span>
          {mode !== 'paint' && (
            <button
              type="button"
              onClick={() => setMode('paint')}
              className="px-2 py-0.5 rounded bg-[#00a2ff] text-white text-[10px] font-bold cursor-pointer"
            >
              เริ่มวาด
            </button>
          )}
        </div>
        <p className="text-[10px] text-slate-400">
          ลากนิ้ว/เมาส์บนโมเดลเพื่อเพ้นต์ลวดลายลง Texture จริง (ส่งออกฝังในไฟล์ .GLB ทันที)
        </p>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={paintColor}
            onChange={(e) => { setPaintColor(e.target.value); setPaintErase(false); }}
            className="w-10 h-7 rounded border border-[#28324a] bg-transparent cursor-pointer"
          />
          <button
            type="button"
            onClick={() => setPaintErase((v) => !v)}
            className={`px-2 py-1 rounded text-[10px] font-bold border cursor-pointer ${
              paintErase
                ? 'bg-[#ff2a3c]/25 border-[#ff2a3c] text-white'
                : 'bg-[#070a10] border-[#1c2230] text-slate-300'
            }`}
          >
            {paintErase ? 'ยางลบ ON' : 'ยางลบ'}
          </button>
          <button
            type="button"
            onClick={() => handleFillOrClearPaint('fill')}
            className="px-2 py-1 rounded bg-[#131926] border border-[#222c42] text-[10px] text-slate-100 cursor-pointer"
          >
            เทสี
          </button>
          <button
            type="button"
            onClick={() => handleFillOrClearPaint('clear')}
            className="px-2 py-1 rounded bg-[#1a0d12] border border-[#ff2a3c]/40 text-[10px] text-rose-200 cursor-pointer"
          >
            ล้าง
          </button>
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>ขนาดแปรง</span>
            <span className="font-mono text-white">{paintSize}px</span>
          </div>
          <input
            type="range" min={3} max={48} step={1} value={paintSize}
            onChange={(e) => setPaintSize(Number(e.target.value))}
            className="w-full accent-[#00a2ff]"
          />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>ความเข้ม (Opacity)</span>
            <span className="font-mono text-white">{Math.round(paintOpacity * 100)}%</span>
          </div>
          <input
            type="range" min={0.1} max={1} step={0.05} value={paintOpacity}
            onChange={(e) => setPaintOpacity(Number(e.target.value))}
            className="w-full accent-[#ff2a3c]"
          />
        </div>
      </div>

      {/* Procedural Anime & PBR Texture Presets */}
      <div className="rounded-xl bg-[#0d111a] border border-[#1c2230] p-2.5 space-y-2">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          ลาย Texture สำเร็จรูป (คลิกใช้เลย)
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              ['anime_eye', 'ตาอนิเมะ'],
              ['hair_ring', 'ไฮไลต์ผม'],
              ['blush_face', 'แก้มแดง/ปาก'],
              ['fabric', 'ลายผ้าทอ'],
              ['carbon', 'คาร์บอนไฟเบอร์'],
              ['brushed_metal', 'เหล็กปัดเงา'],
            ] as Array<[ProceduralTexturePreset, string]>
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => handleApplyTexturePreset(id)}
              className="py-1.5 px-2 rounded-lg bg-[#131926] border border-[#222c42] hover:border-[#00a2ff] text-[10px] text-slate-100 cursor-pointer text-left"
            >
              ✦ {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Reference Image Planes (Turnaround Sheets) */}
      <div className="rounded-xl bg-[#0d111a] border border-[#1c2230] p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1">
            <ImageIcon className="w-3.5 h-3.5 text-[#00a2ff]" /> ภาพอ้างอิง (Ref Sheet)
          </span>
          <button
            type="button"
            onClick={() => refPlaneInputRef.current?.click()}
            className="px-2 py-0.5 rounded bg-[#00a2ff]/20 border border-[#00a2ff]/50 text-[10px] text-sky-200 cursor-pointer"
          >
            + อัปโหลด
          </button>
        </div>
        <input
          ref={refPlaneInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) handleAddReferencePlane(f);
          }}
        />
        {(project.references || []).map((rf) => (
          <div key={rf.id} className="p-1.5 rounded bg-[#070a10] border border-[#1c2230] space-y-1">
            <div className="flex items-center gap-1.5 text-[10px]">
              <button
                type="button"
                onClick={() =>
                  updateProject((p) => ({
                    ...p,
                    references: (p.references || []).map((x) => (x.id === rf.id ? { ...x, visible: !x.visible } : x)),
                  }), false)
                }
                className="text-slate-300 cursor-pointer"
              >
                {rf.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              </button>
              <span className="flex-1 truncate text-slate-200">{rf.name}</span>
              <button
                type="button"
                onClick={() => {
                  refTexMapRef.current.get(rf.id)?.dispose();
                  refTexMapRef.current.delete(rf.id);
                  updateProject((p) => ({
                    ...p,
                    references: (p.references || []).filter((x) => x.id !== rf.id),
                  }), false);
                }}
                className="text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[9px] text-slate-400">
              <label>
                โปร่งใส {Math.round(rf.opacity * 100)}%
                <input
                  type="range" min={0.1} max={1} step={0.05} value={rf.opacity}
                  onChange={(e) =>
                    updateProject((p) => ({
                      ...p,
                      references: (p.references || []).map((x) => (x.id === rf.id ? { ...x, opacity: Number(e.target.value) } : x)),
                    }), false)
                  }
                  className="w-full accent-[#00a2ff]"
                />
              </label>
              <label>
                ขนาด {rf.scale.toFixed(1)}×
                <input
                  type="range" min={0.4} max={2.5} step={0.1} value={rf.scale}
                  onChange={(e) =>
                    updateProject((p) => ({
                      ...p,
                      references: (p.references || []).map((x) => (x.id === rf.id ? { ...x, scale: Number(e.target.value) } : x)),
                    }), false)
                  }
                  className="w-full accent-[#00a2ff]"
                />
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderWearableAndExport = () => (
    <div className="space-y-3 text-xs">
      <div className="space-y-1.5">
        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          ชื่อโมเดล / พรีเซ็ต
        </label>
        <input
          type="text"
          value={project.name}
          onChange={(e) => setProject((p) => ({ ...p, name: e.target.value }))}
          className="w-full bg-[#0a0d14] border border-[#1c2230] focus:border-[#00a2ff] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
        />
        <select
          value={project.category}
          onChange={(e) => setProject((p) => ({ ...p, category: e.target.value as ModelingCategory }))}
          className="w-full bg-[#0a0d14] border border-[#1c2230] rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="character">ตัวละคร (Character)</option>
          <option value="hair">ทรงผม (Hair)</option>
          <option value="clothing">เสื้อผ้า (Clothing)</option>
          <option value="accessory">เครื่องประดับ (Accessory)</option>
          <option value="weapon">อาวุธ (Weapon)</option>
          <option value="prop">พร็อพ (Prop)</option>
          <option value="custom">ทั่วไป (Custom)</option>
        </select>
      </div>

      {/* Upload to Specific Project or New Scene */}
      <div className="rounded-xl bg-[#0d111a] border border-[#00a2ff]/45 p-2.5 space-y-2">
        <div className="text-[11px] font-bold text-white flex items-center gap-1.5">
          <Upload className="w-3.5 h-3.5 text-[#00a2ff]" />
          อัปโหลดเข้าโปรเจกต์ที่เลือก
        </div>
        <select
          value={targetProjectId}
          onChange={(e) => setTargetProjectId(e.target.value)}
          className="w-full bg-[#070a10] border border-[#1c2230] rounded-lg px-2 py-1.5 text-[11px] text-slate-100"
        >
          {returnTarget === 'editor' && (
            <option value={currentProjectId || '__current__'}>
              โปรเจกต์ปัจจุบัน: {projectName || 'Studio'}
            </option>
          )}
          <option value="__new__">+ สร้างฉากใหม่พร้อมโมเดลนี้</option>
          {localProjects
            .filter((lp) => lp.id !== currentProjectId)
            .map((lp) => (
              <option key={lp.id} value={lp.id}>
                {lp.name}
              </option>
            ))}
        </select>
        <button
          type="button"
          disabled={busyExport}
          onClick={() => handleUploadToTargetProject(true)}
          className="brand-btn-primary w-full py-2 rounded-lg text-[11px] font-bold text-white cursor-pointer disabled:opacity-50"
        >
          {busyExport ? 'กำลังส่งออก...' : 'เซฟพรีเซ็ต + อัปโหลดเข้าโปรเจกต์'}
        </button>
        <button
          type="button"
          disabled={busyExport}
          onClick={() => handleUploadToTargetProject(false)}
          className="w-full py-1.5 rounded-lg bg-[#131926] border border-[#00a2ff]/50 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50"
        >
          อัปโหลดเฉพาะโปรเจกต์นี้ (ไม่เซฟพรีเซ็ต)
        </button>
      </div>

      {/* Save as Spawnable Model (for Main Studio Toolbox) */}
      <div className="rounded-xl bg-[#0d111a] border border-emerald-500/40 p-2.5 space-y-2">
        <div className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" />
          คลังเสกโมเดล (Spawn ในสตูดิโอหลัก)
        </div>
        <button
          type="button"
          disabled={busyExport}
          onClick={handleSaveSpawnableAsset}
          className="w-full py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/60 text-[11px] font-bold text-emerald-100 cursor-pointer"
        >
          + บันทึกไว้เสกตอนสร้าง (Toolbox &gt; Advance)
        </button>
        {spawnLibrary.length > 0 && (
          <div className="space-y-1 max-h-24 overflow-y-auto">
            {spawnLibrary.map((sp) => (
              <div key={sp.id} className="flex items-center gap-2 p-1 rounded bg-[#070a10] border border-[#1c2230]">
                {sp.thumbnail && (
                  <img src={sp.thumbnail} alt="" className="w-7 h-7 rounded object-cover shrink-0" />
                )}
                <span className="flex-1 truncate text-[10px] text-slate-200">{sp.name}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteSpawnableModel(sp.id);
                    setSpawnLibrary(await listSpawnableModels());
                  }}
                  className="text-rose-400 p-0.5 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* External Export & Import */}
      <div className="rounded-xl bg-[#0d111a] border border-[#1c2230] p-2.5 space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          ส่งออกภายนอก (External)
        </div>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            disabled={busyExport}
            onClick={handleDownloadGlb}
            className="py-1.5 rounded bg-[#131926] border border-[#222c42] text-[10px] font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" /> .GLB
          </button>
          <button
            type="button"
            onClick={handleDownloadObj}
            className="py-1.5 rounded bg-[#131926] border border-[#222c42] text-[10px] font-bold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" /> .OBJ
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="py-1.5 rounded bg-[#131926] border border-[#222c42] text-[10px] font-bold text-sky-300 flex items-center justify-center gap-1 cursor-pointer"
          >
            <Save className="w-3 h-3" /> .JSON
          </button>
        </div>
        <button
          type="button"
          onClick={() => importJsonInputRef.current?.click()}
          className="w-full py-1 rounded bg-[#070a10] border border-dashed border-[#2c3852] text-[10px] text-slate-300 cursor-pointer"
        >
          นำเข้าไฟล์ .koramodel.json
        </button>
        <input
          ref={importJsonInputRef}
          type="file"
          accept=".json,.koramodel.json"
          className="hidden"
          onChange={async (ev) => {
            const file = ev.target.files?.[0];
            ev.target.value = '';
            if (!file) return;
            const parsed = parseModelingProjectJson(await file.text());
            if (!parsed) {
              onToast('ไฟล์โมเดลไม่ถูกต้อง');
              return;
            }
            pushUndo();
            setProject(parsed);
            selectPart(parsed.parts[0]?.id || '', false);
            setSelectedBoneId(parsed.bones[0]?.id || null);
            onToast(`นำเข้า "${parsed.name}" แล้ว`);
          }}
        />
      </div>

      {/* Wearable Config */}
      <div className="rounded-xl bg-[#0d111a] border border-[#ff2a3c]/40 p-2.5 space-y-2">
        <div className="text-[11px] font-bold text-white flex items-center gap-1.5">
          <Shirt className="w-3.5 h-3.5 text-[#ff2a3c]" />
          ทำเป็นของสวมใส่ (Wearable)
        </div>
        <select
          value={project.wearable.slot}
          onChange={(e) =>
            setProject((p) => ({
              ...p,
              wearable: { ...p.wearable, enabled: true, slot: e.target.value as WearableSlot },
            }))
          }
          className="w-full bg-[#080b10] border border-[#1c2230] rounded-lg px-2 py-1.5 text-[11px] text-slate-100"
        >
          {WEARABLE_SLOTS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={busyExport}
            onClick={() => handleMakeWearable(true)}
            className="py-1.5 rounded-lg bg-[#ff2a3c] text-white text-[11px] font-semibold cursor-pointer"
          >
            สวมใส่ทันที
          </button>
          <button
            type="button"
            disabled={busyExport}
            onClick={() => handleMakeWearable(false)}
            className="py-1.5 rounded-lg bg-[#1a1118] border border-[#ff2a3c]/50 text-slate-100 text-[11px] font-semibold cursor-pointer"
          >
            เก็บเข้าตู้เสื้อผ้า
          </button>
        </div>
      </div>

      {/* Saved Presets Library */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            คลังพรีเซ็ต ({presets.length})
          </span>
          <button
            type="button"
            onClick={handleSavePreset}
            className="px-2 py-1 rounded bg-[#00a2ff]/20 border border-[#00a2ff]/60 text-[10px] font-semibold text-white cursor-pointer flex items-center gap-1"
          >
            <Save className="w-3 h-3" /> เซฟตอนนี้
          </button>
        </div>
        <div className="space-y-1.5 max-h-36 overflow-y-auto">
          {presets.length === 0 ? (
            <div className="text-[10px] text-slate-500 text-center py-2 border border-dashed border-[#1c2230] rounded-lg">
              ยังไม่มีพรีเซ็ตที่บันทึกไว้
            </div>
          ) : (
            presets.map((pr) => (
              <div key={pr.id} className="flex items-center gap-2 p-1.5 rounded-lg bg-[#0b0e16] border border-[#1c2230]">
                {pr.thumbnail ? (
                  <img src={pr.thumbnail} alt="" className="w-8 h-8 rounded object-cover shrink-0 border border-white/10" />
                ) : (
                  <div className="w-8 h-8 rounded bg-[#131926] flex items-center justify-center shrink-0">
                    <Box className="w-4 h-4 text-[#00a2ff]" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-semibold text-white truncate">{pr.name}</div>
                  <div className="text-[9px] text-slate-400">
                    {pr.parts.length} ชิ้น · {pr.bones.length} กระดูก
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    pushUndo();
                    setProject(cloneProject(pr));
                    selectPart(pr.parts[0]?.id || '', false);
                    onToast(`โหลดพรีเซ็ต "${pr.name}" แล้ว`);
                  }}
                  className="p-1 rounded bg-[#00a2ff]/20 text-[#00a2ff] cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteModelingPreset(pr.id);
                    setPresets(await listModelingPresets());
                  }}
                  className="p-1 rounded bg-[#ff2a3c]/15 text-[#ff2a3c] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-dvh w-full max-w-dvw flex flex-col bg-[#050609] text-slate-100 overflow-hidden safe-pt safe-pb select-none">
      <div className="h-[2px] w-full brand-split-bar shrink-0" />

      {/* Top Responsive Header */}
      <header className="h-11 shrink-0 flex items-center justify-between gap-2 px-2 sm:px-3 bg-[#0c0f16] border-b border-[#1c2230]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#121620] hover:bg-[#1a2030] border border-[#222c42] text-xs font-semibold text-slate-200 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{returnTarget === 'editor' ? projectName || 'Studio' : 'Lobby'}</span>
          </button>
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-4 h-4 text-[#00a2ff] shrink-0" />
            <span className="text-xs sm:text-sm font-bold text-white truncate">Advance Modeling</span>
          </div>
          <span className="hidden xl:inline text-[10px] px-2 py-0.5 rounded-md bg-[#00a2ff]/15 border border-[#00a2ff]/40 text-[#38bdf8]">
            Rig {rigReport.score}%
          </span>
        </div>

        {/* Center 7-Mode Switcher */}
        <div className="hidden sm:flex items-center gap-0.5 bg-[#070a10] p-0.5 rounded-lg border border-[#1c2230]">
          {(
            [
              ['object', 'Object', Move],
              ['sculpt', 'Sculpt', Paintbrush],
              ['vertex', 'Vertex', Sliders],
              ['paint', 'Paint', Palette],
              ['weight', 'Weight', Flame],
              ['rig', 'Rig', Bone],
              ['pose', 'Pose', Wand2],
            ] as Array<[ModelingStudioMode, string, typeof Move]>
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                mode === id
                  ? 'bg-gradient-to-r from-[#00a2ff] to-[#ff2a3c] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
              title={label}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">{label}</span>
            </button>
          ))}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="p-1.5 rounded-lg bg-[#121620] border border-[#1c2230] text-slate-300 disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className="p-1.5 rounded-lg bg-[#121620] border border-[#1c2230] text-slate-300 disabled:opacity-35 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          {!isMobileLayout && (
            <>
              <button
                type="button"
                onClick={() => setLeftOpen((v) => !v)}
                className="p-1.5 rounded-lg bg-[#121620] border border-[#1c2230] text-slate-300 cursor-pointer"
              >
                <PanelLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRightOpen((v) => !v)}
                className="p-1.5 rounded-lg bg-[#121620] border border-[#1c2230] text-slate-300 cursor-pointer"
              >
                <PanelRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            disabled={busyExport}
            onClick={() => handleUploadToTargetProject(true)}
            className="brand-btn-primary px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white cursor-pointer flex items-center gap-1"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden md:inline">ส่งเข้าสตูดิโอ</span>
          </button>
        </div>
      </header>

      {/* Main Responsive Workspace */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Desktop Left Dock */}
        {!isMobileLayout && leftOpen && (
          <aside className="w-60 lg:w-64 shrink-0 bg-[#0b0e16] border-r border-[#1c2230] p-2.5 overflow-y-auto">
            {renderPartTools()}
          </aside>
        )}

        {/* Center Full-Bleed 3D Viewport */}
        <main className="flex-1 min-w-0 min-h-0 relative bg-[#090c12]">
          <div ref={mountRef} className="w-full h-full touch-none" />

          {/* Floating Gizmo & Quick Tools Bar (Top Left) */}
          <div className="absolute top-2 left-2 z-10 flex flex-wrap items-center gap-1 bg-[#0c0f16]/92 border border-[#1c2230] rounded-xl p-1 max-w-[calc(100%-80px)]">
            {mode === 'object' && (
              <>
                {(
                  [
                    ['translate', Move, 'Move'],
                    ['rotate', RotateCw, 'Rotate'],
                    ['scale', Maximize2, 'Scale'],
                  ] as Array<['translate' | 'rotate' | 'scale', typeof Move, string]>
                ).map(([id, Icon, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setGizmoMode(id)}
                    className={`p-1.5 rounded-lg text-[10px] cursor-pointer ${
                      gizmoMode === id ? 'bg-[#00a2ff] text-white' : 'text-slate-300 hover:bg-white/10'
                    }`}
                    title={lbl}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setTransformSpace((s) => (s === 'local' ? 'world' : 'local'))}
                  className="px-1.5 py-1 rounded-lg text-[10px] font-semibold bg-[#121620] text-slate-200 cursor-pointer"
                >
                  {transformSpace.toUpperCase()}
                </button>
                <button
                  type="button"
                  onClick={() => setSnapEnabled((s) => !s)}
                  className={`px-1.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                    snapEnabled ? 'bg-[#ff2a3c] text-white' : 'bg-[#121620] text-slate-400'
                  }`}
                >
                  Snap
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setMultiSelectMode((v) => !v)}
              className={`px-1.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-0.5 cursor-pointer ${
                multiSelectMode ? 'bg-[#22d3ee] text-black' : 'bg-[#121620] text-slate-300'
              }`}
              title="เปิดเลือกหลายพาร์ท (แตะหลายชิ้นได้บนมือถือ)"
            >
              <CheckSquare className="w-3 h-3" /> Multi{selectedPartIds.length > 1 ? ` (${selectedPartIds.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setShowBones((v) => !v)}
              className={`p-1.5 rounded-lg cursor-pointer ${
                showBones ? 'bg-[#00a2ff]/25 text-[#38bdf8]' : 'text-slate-400 hover:text-white'
              }`}
              title="แสดง/ซ่อนกระดูก"
            >
              <Bone className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setXrayBones((v) => !v)}
              className={`px-1.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                xrayBones ? 'bg-amber-500/25 text-amber-200' : 'text-slate-400'
              }`}
              title="X-Ray ทะลุโมเดลเห็นกระดูก"
            >
              X-Ray
            </button>
            <button
              type="button"
              onClick={() => setWireframeOverlay((v) => !v)}
              className={`px-1.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                wireframeOverlay ? 'bg-[#00a2ff] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Wire
            </button>
            <button
              type="button"
              onClick={() => setImpactPreview((v) => !v)}
              className={`px-1.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer flex items-center ${
                impactPreview ? 'bg-white text-black' : 'text-slate-400 hover:text-white'
              }`}
              title="Impact Silhouette"
            >
              <Zap className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setProMenuOpen((v) => !v)}
              className={`px-1.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer flex items-center gap-0.5 ${
                proMenuOpen || shadingMode !== 'pbr' || outlineEnabled
                  ? 'bg-[#a855f7]/30 text-purple-200 border border-purple-400/50'
                  : 'bg-[#121620] text-slate-300'
              }`}
              title="Shading / Outline / Lighting / Turntable / Render"
            >
              <Sun className="w-3 h-3" /> <span className="hidden sm:inline">{shadingMode.toUpperCase()}</span>
            </button>
            <button
              type="button"
              onClick={() => setTurntable((v) => !v)}
              className={`p-1.5 rounded-lg cursor-pointer ${
                turntable ? 'bg-emerald-500/30 text-emerald-200' : 'text-slate-400 hover:text-white'
              }`}
              title="หมุนโชว์โมเดลอัตโนมัติ (Turntable)"
            >
              <Orbit className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRenderPngSnapshot}
              className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
              title="ถ่ายภาพเรนเดอร์ PNG"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Popover: Shading Mode, Anime Outline & Lighting Rigs */}
          {proMenuOpen && (
            <div className="absolute top-12 left-2 z-20 w-60 rounded-xl bg-[#0c0f16]/96 border border-[#00a2ff]/50 p-2.5 shadow-2xl space-y-2 text-[10px]">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">Shading & Lighting</span>
                <button type="button" onClick={() => setProMenuOpen(false)} className="text-slate-400 cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-5 gap-0.5">
                {(['pbr', 'toon', 'matcap', 'solid', 'wire'] as ViewportShadingMode[]).map((sm) => (
                  <button
                    key={sm}
                    type="button"
                    onClick={() => setShadingMode(sm)}
                    className={`py-1 rounded font-bold uppercase cursor-pointer ${
                      shadingMode === sm ? 'bg-[#00a2ff] text-white' : 'bg-[#131926] text-slate-300'
                    }`}
                  >
                    {sm === 'matcap' ? 'Clay' : sm}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#1c2230]">
                <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={outlineEnabled}
                    onChange={(e) => setOutlineEnabled(e.target.checked)}
                    className="accent-[#ff2a3c]"
                  />
                  เส้นขอบอนิเมะ (Outline)
                </label>
                <input
                  type="color"
                  value={outlineColor}
                  onChange={(e) => setOutlineColor(e.target.value)}
                  className="w-6 h-5 rounded border border-[#28324a] bg-transparent cursor-pointer"
                />
              </div>
              {outlineEnabled && (
                <input
                  type="range" min={0.008} max={0.08} step={0.002} value={outlineThickness}
                  onChange={(e) => setOutlineThickness(Number(e.target.value))}
                  className="w-full accent-[#ff2a3c]"
                />
              )}
              <div className="pt-1 border-t border-[#1c2230] space-y-1">
                <span className="text-slate-400">ชุดแสง (Lighting Rig)</span>
                <div className="grid grid-cols-5 gap-0.5">
                  {(['studio', 'anime', 'dramatic', 'sunset', 'night'] as LightingRigPreset[]).map((lg) => (
                    <button
                      key={lg}
                      type="button"
                      onClick={() => setLightingPreset(lg)}
                      className={`py-1 rounded capitalize cursor-pointer text-[9px] ${
                        lightingPreset === lg ? 'bg-amber-500 text-black font-bold' : 'bg-[#131926] text-slate-300'
                      }`}
                    >
                      {lg === 'dramatic' ? 'Dram' : lg}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Floating Camera Snap Controls (Top Right on Desktop) */}
          <div className="hidden md:flex absolute top-2 right-2 z-10 items-center gap-0.5 bg-[#0c0f16]/90 border border-[#1c2230] rounded-xl p-1 text-[10px] font-semibold">
            {(
              [
                ['front', 'F'],
                ['back', 'B'],
                ['left', 'L'],
                ['right', 'R'],
                ['top', 'T'],
                ['focus', '◎'],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => snapCameraView(id)}
                className="w-6 h-6 rounded hover:bg-[#00a2ff]/25 text-slate-300 hover:text-white cursor-pointer"
                title={`View: ${id}`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Mobile Compact Rig Score Badge */}
          {isMobileLayout && (
            <div className="absolute top-2 right-2 z-10 px-2 py-1 rounded-lg bg-[#0c0f16]/90 border border-[#00a2ff]/50 text-[10px] font-bold text-[#38bdf8] flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              {rigReport.score}%
            </div>
          )}

          {/* Subtle Poly Stats (Bottom Left Desktop) */}
          <div className="hidden sm:flex absolute bottom-2 left-2 z-10 px-2 py-0.5 rounded bg-[#0c0f16]/80 border border-[#1c2230] text-[10px] text-slate-400 font-mono gap-2 pointer-events-none">
            <span>V:{sceneStats.verts}</span>
            <span>T:{sceneStats.tris}</span>
            <span>B:{project.bones.length}</span>
          </div>

          {/* Mobile Mode Switcher Pills */}
          <div className="sm:hidden absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex items-center gap-0.5 bg-[#0c0f16]/95 border border-[#1c2230] rounded-full p-1 shadow-lg max-w-[96vw] overflow-x-auto">
            {(
              [
                ['object', 'ย้าย'],
                ['sculpt', 'ปั้น'],
                ['vertex', 'จุด'],
                ['paint', 'วาดสี'],
                ['weight', 'น้ำหนัก'],
                ['rig', 'กระดูก'],
                ['pose', 'ท่า'],
              ] as Array<[ModelingStudioMode, string]>
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMode(id)}
                className={`px-2 py-1 rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                  mode === id
                    ? 'bg-gradient-to-r from-[#00a2ff] to-[#ff2a3c] text-white'
                    : 'text-slate-300'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Mobile Drawer Sheet */}
          {isMobileLayout && mobileSheetOpen && (
            <div className="absolute inset-x-0 bottom-0 z-20 max-h-[60dvh] flex flex-col rounded-t-2xl bg-[#0c0f16]/98 border-t border-[#00a2ff]/50 shadow-2xl">
              <div className="flex items-center justify-between px-3 py-2 border-b border-[#1c2230] shrink-0">
                <span className="text-xs font-bold text-white">
                  {mobileTab === 'add'
                    ? 'พาร์ท กรุ๊ป Mix, CSG & Weld'
                    : mobileTab === 'sculpt'
                    ? 'ปั้น ดัดทรง & Modifiers'
                    : mobileTab === 'paint'
                    ? 'ระบายสี Texture & Ref Sheet'
                    : mobileTab === 'weight'
                    ? 'ระบายน้ำหนัก (Weight Paint)'
                    : mobileTab === 'rig'
                    ? 'กระดูก & ทดสอบท่า'
                    : 'ส่งออก & ของสวมใส่'}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  className="p-1 rounded-lg bg-[#161c28] text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3">
                {mobileTab === 'add' && renderPartTools()}
                {mobileTab === 'sculpt' && renderSculptAndInspector()}
                {mobileTab === 'paint' && renderPaintPanel()}
                {mobileTab === 'weight' && renderWeightPaintPanel()}
                {mobileTab === 'rig' && renderRigAndPose()}
                {mobileTab === 'export' && renderWearableAndExport()}
              </div>
            </div>
          )}
        </main>

        {/* Desktop Right Dock */}
        {!isMobileLayout && rightOpen && (
          <aside className="w-70 lg:w-80 shrink-0 bg-[#0b0e16] border-l border-[#1c2230] flex flex-col overflow-hidden">
            <div className="grid grid-cols-5 border-b border-[#1c2230] shrink-0 text-[10px] font-semibold">
              {(
                [
                  ['inspector', 'ปั้น/Weld'],
                  ['paint', 'วาดสี'],
                  ['weight', 'น้ำหนัก'],
                  ['rig', 'กระดูก'],
                  ['export', 'ส่งออก'],
                ] as Array<[typeof rightTab, string]>
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRightTab(id)}
                  className={`py-2 cursor-pointer border-b-2 transition-colors ${
                    rightTab === id
                      ? 'border-[#00a2ff] text-white bg-[#00a2ff]/10'
                      : 'border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {rightTab === 'inspector' && renderSculptAndInspector()}
              {rightTab === 'paint' && renderPaintPanel()}
              {rightTab === 'weight' && renderWeightPaintPanel()}
              {rightTab === 'rig' && renderRigAndPose()}
              {rightTab === 'export' && renderWearableAndExport()}
            </div>
          </aside>
        )}
      </div>

      {/* Mobile Bottom Navigation Bar */}
      {isMobileLayout && (
        <nav
          className={`shrink-0 grid grid-cols-6 bg-[#0c0f16] border-t border-[#1c2230] ${
            isCompactLandscape ? 'h-10' : 'h-13'
          }`}
        >
          {(
            [
              ['add', Plus, 'ชิ้นส่วน'],
              ['sculpt', Paintbrush, 'ปั้น/Mod'],
              ['paint', Palette, 'วาดสี'],
              ['weight', Flame, 'น้ำหนัก'],
              ['rig', Bone, 'กระดูก'],
              ['export', Upload, 'ส่งออก'],
            ] as Array<[typeof mobileTab, typeof Plus, string]>
          ).map(([id, Icon, lbl]) => {
            const active = mobileSheetOpen && mobileTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (active) setMobileSheetOpen(false);
                  else {
                    setMobileTab(id);
                    setMobileSheetOpen(true);
                  }
                }}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                  active ? 'text-[#00a2ff] bg-[#00a2ff]/10' : 'text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                {!isCompactLandscape && <span>{lbl}</span>}
              </button>
            );
          })}
        </nav>
      )}
      {/* Unified Studio Right-Click / Long-Press Context Menu */}
      {modelContextMenu && (
        <>
          <div
            className="fixed inset-0 z-[125]"
            onClick={() => setModelContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setModelContextMenu(null);
            }}
          />
          <div
            style={{
              left: Math.max(8, Math.min(modelContextMenu.x, (typeof window !== 'undefined' ? window.innerWidth : 1280) - 246)),
              top: Math.max(8, Math.min(modelContextMenu.y, (typeof window !== 'undefined' ? window.innerHeight : 720) - 360)),
            }}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[130] w-[238px] rounded-xl bg-[#11151e] border border-[#2a3447] shadow-2xl text-xs text-slate-200 p-1.5 space-y-0.5 select-none"
          >
            {(() => {
              const ctxPart = modelContextMenu.partId
                ? project.parts.find((p) => p.id === modelContextMenu.partId) || null
                : null;
              if (!ctxPart) {
                return (
                  <>
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#00a2ff] border-b border-[#222a3a] mb-1">
                      Studio Quick Actions
                    </div>
                    <button type="button" onClick={() => { handleAddPrimitive('box'); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#1e2636] cursor-pointer flex items-center gap-2">
                      <Plus className="w-3.5 h-3.5 text-[#00a2ff]" /> + เพิ่ม Cube
                    </button>
                    <button type="button" onClick={() => { handleAddPrimitive('sphere'); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#1e2636] cursor-pointer flex items-center gap-2">
                      <Plus className="w-3.5 h-3.5 text-cyan-400" /> + เพิ่ม Sphere
                    </button>
                    <button type="button" onClick={() => { handleAddCurveHair(); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#1e2636] cursor-pointer flex items-center gap-2">
                      <Spline className="w-3.5 h-3.5 text-purple-400" /> + เพิ่ม Hair Curve
                    </button>
                    <button type="button" onClick={() => { snapCameraView('focus'); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#1e2636] cursor-pointer flex items-center gap-2">
                      <Maximize2 className="w-3.5 h-3.5 text-slate-300" /> โฟกัสโมเดล
                    </button>
                    <button type="button" onClick={() => { handleRenderPngSnapshot(); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#1e2636] cursor-pointer flex items-center gap-2">
                      <Camera className="w-3.5 h-3.5 text-emerald-400" /> ถ่ายภาพ PNG
                    </button>
                  </>
                );
              }
              return (
                <>
                  <div className="px-2.5 py-1 text-[10px] font-bold text-[#38bdf8] border-b border-[#222a3a] mb-1 truncate">
                    {ctxPart.name}
                  </div>
                  <button type="button" onClick={() => { selectPart(ctxPart.id, false); snapCameraView('focus'); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#1e2636] cursor-pointer flex items-center gap-2">
                    <Maximize2 className="w-3.5 h-3.5 text-sky-400" /> โฟกัสที่ชิ้นนี้
                  </button>
                  <button type="button" onClick={() => { selectPart(ctxPart.id, false); handleDuplicateSelected(false); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#1e2636] cursor-pointer flex items-center gap-2">
                    <Copy className="w-3.5 h-3.5 text-slate-300" /> ทำสำเนา (Duplicate)
                  </button>
                  <button type="button" onClick={() => { selectPart(ctxPart.id, false); handleDuplicateSelected(true); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#1e2636] cursor-pointer flex items-center gap-2">
                    <FlipHorizontal2 className="w-3.5 h-3.5 text-pink-400" /> Mirror X (สมมาตร)
                  </button>
                  <div className="grid grid-cols-2 gap-1 px-1 py-1 border-y border-[#222a3a] my-0.5 text-[10px]">
                    <button type="button" onClick={() => { updatePartFn(ctxPart.id, applyMeshSubdivide); setModelContextMenu(null); }} className="py-1 rounded bg-[#182030] hover:bg-[#00a2ff]/25 text-center cursor-pointer">Subdivide</button>
                    <button type="button" onClick={() => { updatePartFn(ctxPart.id, applyMeshDoubleSubdiv); setModelContextMenu(null); }} className="py-1 rounded bg-[#182030] hover:bg-[#00a2ff]/25 text-center cursor-pointer">2× Subdiv</button>
                    <button type="button" onClick={() => { updatePartFn(ctxPart.id, (pt) => applyMeshSmooth(pt, 0.35)); setModelContextMenu(null); }} className="py-1 rounded bg-[#182030] hover:bg-[#00a2ff]/25 text-center cursor-pointer">Smooth</button>
                    <button type="button" onClick={() => { updatePartFn(ctxPart.id, (pt) => applyMeshSolidify(pt, 0.06)); setModelContextMenu(null); }} className="py-1 rounded bg-[#182030] hover:bg-[#00a2ff]/25 text-center cursor-pointer">Solidify</button>
                  </div>
                  <button type="button" onClick={() => { selectPart(ctxPart.id, false); setMode('sculpt'); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#1e2636] cursor-pointer flex items-center gap-2">
                    <Paintbrush className="w-3.5 h-3.5 text-[#00a2ff]" /> ปั้น (Sculpt)
                  </button>
                  <button type="button" onClick={() => { selectPart(ctxPart.id, false); setMode('paint'); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#1e2636] cursor-pointer flex items-center gap-2">
                    <Palette className="w-3.5 h-3.5 text-cyan-400" /> วาดสีพื้นผิว (Paint)
                  </button>
                  <button type="button" onClick={() => { selectPart(ctxPart.id, false); handleAddBoneAtSelectedPart(); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#1e2636] cursor-pointer flex items-center gap-2">
                    <Bone className="w-3.5 h-3.5 text-amber-400" /> สร้างกระดูกแม่ที่นี่
                  </button>
                  <button type="button" onClick={() => { updatePart(ctxPart.id, { locked: !ctxPart.locked }); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#1e2636] cursor-pointer flex items-center gap-2">
                    {ctxPart.locked ? <Unlock className="w-3.5 h-3.5 text-amber-400" /> : <Lock className="w-3.5 h-3.5 text-slate-400" />}
                    <span>{ctxPart.locked ? 'ปลดล็อก' : 'ล็อกพาร์ท'}</span>
                  </button>
                  <button type="button" onClick={() => { selectPart(ctxPart.id, false); handleDeleteSelected(); setModelContextMenu(null); }} className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-500/20 text-rose-300 cursor-pointer flex items-center gap-2">
                    <Trash2 className="w-3.5 h-3.5" /> ลบพาร์ท
                  </button>
                </>
              );
            })()}
          </div>
        </>
      )}
    </div>
  );
}
