import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type { SceneObject, StudioOutfitPartSpec, Vec3 } from './types.ts';
import {
  evaluateShapeKeysIntoPositions,
  type ModelingCurveSpec,
  type ModelingReferencePlane,
  type ModelingShapeKey,
} from './modelingProTools.ts';

export type ModelingCategory =
  | 'character'
  | 'hair'
  | 'clothing'
  | 'accessory'
  | 'weapon'
  | 'prop'
  | 'custom';

export type ModelingPrimitiveKind =
  | 'box'
  | 'sphere'
  | 'icosphere'
  | 'cylinder'
  | 'cone'
  | 'capsule'
  | 'torus'
  | 'torus_knot'
  | 'plane'
  | 'wedge'
  | 'pyramid'
  | 'prism'
  | 'pipe'
  | 'arch'
  | 'crystal'
  | 'visor'
  | 'hair_strand'
  | 'cape_plane'
  | 'wing'
  | 'blade'
  | 'shield'
  | 'armor_plate'
  | 'halo_ring'
  | 'cat_ear'
  | 'horn';

export type ModelingRigPreset = 'none' | 'r6_balanced' | 'r15_anime' | 'prop_single';

export type ModelingStudioMode =
  | 'object'
  | 'sculpt'
  | 'vertex'
  | 'paint'
  | 'weight'
  | 'rig'
  | 'pose';

export type SculptBrushKind =
  | 'grab'
  | 'inflate'
  | 'carve'
  | 'smooth'
  | 'flatten'
  | 'pinch'
  | 'crease'
  | 'noise';

export type WeightPaintBrushKind = 'paint' | 'add' | 'subtract' | 'smooth' | 'stiffen' | 'erase';

export type WearableSlot =
  | 'hat'
  | 'hair'
  | 'face'
  | 'shirt'
  | 'pants'
  | 'cape'
  | 'wings'
  | 'back'
  | 'hand'
  | 'full_avatar';

export interface ModelingMaterialProps {
  color: string;
  roughness: number;
  metalness: number;
  emissive?: string;
  emissiveIntensity?: number;
  opacity?: number;
  flatShading?: boolean;
  doubleSide?: boolean;
  toonLike?: boolean;
}

export interface ModelingBoneWeight {
  boneId: string;
  weight: number; // 0..1 normalized
}

export interface ModelingGroup {
  id: string;
  name: string;
  collapsed?: boolean;
  visible: boolean;
  locked: boolean;
  color: string;
}

export interface ModelingWeld {
  id: string;
  partId: string;
  targetType: 'part' | 'bone';
  targetId: string;
  /** Local position offset inside the target's coordinate frame */
  offsetPos: Vec3;
  /** Local rotation offset (Euler XYZ radians) inside the target's coordinate frame */
  offsetRot: Vec3;
  enabled: boolean;
}

export interface ModelingPart {
  id: string;
  name: string;
  primitive: ModelingPrimitiveKind;
  position: Vec3;
  rotation: Vec3; // radians XYZ
  scale: Vec3;
  /** Serialized indexed BufferGeometry positions (local space) */
  positions: number[];
  /** Optional triangle indices */
  indices?: number[];
  /** Optional UVs */
  uvs?: number[];
  material: ModelingMaterialProps;
  visible: boolean;
  locked: boolean;
  mirrorX?: boolean;
  mirrorSourceId?: string;
  /** Optional group membership */
  groupId?: string | null;
  /** Primary bound bone ID for rigging */
  boneId: string;
  /** Normalized multi-bone weights (balanced summing to 1.0) */
  weights: ModelingBoneWeight[];
  /**
   * Optional per-vertex weight map keyed by boneId (array length == vertexCount, values 0..1).
   * Used by Weight Paint mode, Mix/Join preservation, and real-time LBS deformation.
   */
  vertexWeights?: Record<string, number[]>;
  /** Optional procedural anime hair / ribbon curve parameters */
  curve?: ModelingCurveSpec;
  /** Optional facial expression / blendshape morph targets */
  shapeKeys?: ModelingShapeKey[];
  /** Optional UV-painted texture data URL (baked directly into GLB export) */
  textureDataUrl?: string;
  /** Non-destructive live mirror preview across X=0 */
  mirrorLiveX?: boolean;
  subdivLevel: number;
  smoothShaded: boolean;
}

export interface ModelingBone {
  id: string;
  name: string;
  parentId: string | null;
  /** Position relative to parent bone (or world root if parentId is null) */
  localPosition: Vec3;
  /** Rest rotation in radians XYZ */
  restRotation: Vec3;
  /** Live test pose rotation offset in radians XYZ */
  poseRotation: Vec3;
  /** Bone visual length */
  length: number;
  /** Opposite mirror bone id for L/R symmetry balancing */
  mirrorId?: string;
  /** Rotation limits in degrees [min, max] for balanced posing */
  limitX?: [number, number];
  limitY?: [number, number];
  limitZ?: [number, number];
  isCustom?: boolean;
  color: string;
}

export interface ModelingWearableConfig {
  enabled: boolean;
  slot: WearableSlot;
  attachBoneId: string;
  offset: Vec3;
  rotation: Vec3; // degrees
  scale: Vec3;
}

export interface ModelingProject {
  id: string;
  name: string;
  category: ModelingCategory;
  rigPreset: ModelingRigPreset;
  parts: ModelingPart[];
  bones: ModelingBone[];
  groups?: ModelingGroup[];
  welds?: ModelingWeld[];
  references?: ModelingReferencePlane[];
  wearable: ModelingWearableConfig;
  thumbnail?: string;
  createdAt: number;
  updatedAt: number;
}

export interface RigBalanceReport {
  score: number; // 0..100
  symmetryPct: number;
  boundPartsPct: number;
  boneCount: number;
  partCount: number;
  issues: string[];
  centerOfMass: Vec3;
}

export interface BonePoseTransform {
  restPos: THREE.Vector3;
  restQuat: THREE.Quaternion;
  posePos: THREE.Vector3;
  poseQuat: THREE.Quaternion;
}

const DEFAULT_WEARABLE: ModelingWearableConfig = {
  enabled: false,
  slot: 'hat',
  attachBoneId: 'head',
  offset: [0, 0.28, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
};

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

// ---------- Geometry Serialization ----------

export function serializeGeometry(geo: THREE.BufferGeometry): {
  positions: number[];
  indices?: number[];
  uvs?: number[];
} {
  const posAttr = geo.getAttribute('position');
  const positions: number[] = [];
  for (let i = 0; i < posAttr.count; i++) {
    positions.push(
      Number(posAttr.getX(i).toFixed(4)),
      Number(posAttr.getY(i).toFixed(4)),
      Number(posAttr.getZ(i).toFixed(4))
    );
  }
  const idxAttr = geo.getIndex();
  let indices: number[] | undefined;
  if (idxAttr) {
    indices = Array.from(idxAttr.array as ArrayLike<number>);
  }
  const uvAttr = geo.getAttribute('uv');
  let uvs: number[] | undefined;
  if (uvAttr) {
    uvs = [];
    for (let i = 0; i < uvAttr.count; i++) {
      uvs.push(Number(uvAttr.getX(i).toFixed(4)), Number(uvAttr.getY(i).toFixed(4)));
    }
  }
  return { positions, indices, uvs };
}

export function deserializeGeometry(
  part: Pick<ModelingPart, 'positions' | 'indices' | 'uvs' | 'smoothShaded'>
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(part.positions, 3));
  if (part.indices && part.indices.length > 0) {
    geo.setIndex(part.indices);
  }
  if (part.uvs && part.uvs.length > 0) {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(part.uvs, 2));
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ---------- Primitive Catalog (25+ Blender & Game Asset Meshes) ----------

export function buildPrimitiveGeometry(kind: ModelingPrimitiveKind, segBoost = 0): THREE.BufferGeometry {
  const s = Math.max(0, Math.min(2, segBoost));
  let geo: THREE.BufferGeometry;
  switch (kind) {
    case 'box': {
      const n = 2 + s * 2;
      geo = new THREE.BoxGeometry(0.9, 0.9, 0.9, n, n, n);
      break;
    }
    case 'sphere':
      geo = new THREE.SphereGeometry(0.48, 16 + s * 10, 12 + s * 8);
      break;
    case 'icosphere':
      geo = new THREE.IcosahedronGeometry(0.48, 1 + s);
      break;
    case 'cylinder':
      geo = new THREE.CylinderGeometry(0.36, 0.36, 1.0, 16 + s * 8, 2 + s * 2);
      break;
    case 'cone':
      geo = new THREE.ConeGeometry(0.42, 1.0, 16 + s * 8, 2 + s * 2);
      break;
    case 'pyramid':
      geo = new THREE.ConeGeometry(0.52, 0.95, 4, 2 + s);
      geo.rotateY(Math.PI * 0.25);
      break;
    case 'prism':
      geo = new THREE.CylinderGeometry(0.42, 0.42, 0.95, 3 + Math.min(3, s * 2), 2 + s);
      break;
    case 'capsule':
      geo = new THREE.CapsuleGeometry(0.3, 0.65, 6 + s * 4, 14 + s * 8);
      break;
    case 'torus':
      geo = new THREE.TorusGeometry(0.42, 0.14, 10 + s * 6, 24 + s * 12);
      break;
    case 'torus_knot':
      geo = new THREE.TorusKnotGeometry(0.34, 0.09, 48 + s * 24, 8 + s * 4);
      break;
    case 'plane':
      geo = new THREE.PlaneGeometry(1.0, 1.0, 4 + s * 4, 4 + s * 4);
      geo.rotateX(-Math.PI * 0.5);
      break;
    case 'pipe': {
      const outer = new THREE.Shape();
      outer.absarc(0, 0, 0.45, 0, Math.PI * 2, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, 0.28, 0, Math.PI * 2, true);
      outer.holes.push(hole);
      geo = new THREE.ExtrudeGeometry(outer, {
        depth: 0.9,
        bevelEnabled: true,
        bevelSize: 0.02,
        bevelThickness: 0.02,
        bevelSegments: 1,
        curveSegments: 18 + s * 8,
      });
      geo.center();
      break;
    }
    case 'arch': {
      const shape = new THREE.Shape();
      shape.absarc(0, 0, 0.55, 0, Math.PI, false);
      shape.lineTo(-0.34, 0);
      shape.absarc(0, 0, 0.34, Math.PI, 0, true);
      shape.closePath();
      geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.32,
        bevelEnabled: true,
        bevelSize: 0.02,
        bevelThickness: 0.02,
        bevelSegments: 1,
        curveSegments: 16 + s * 8,
      });
      geo.center();
      break;
    }
    case 'crystal': {
      const g = new THREE.OctahedronGeometry(0.45, s);
      g.scale(0.65, 1.45, 0.65);
      geo = g;
      break;
    }
    case 'visor': {
      const g = new THREE.CylinderGeometry(0.49, 0.49, 0.24, 18 + s * 8, 2, true, -Math.PI * 0.38, Math.PI * 0.76);
      g.center();
      geo = g;
      break;
    }
    case 'wedge': {
      const shape = new THREE.Shape();
      shape.moveTo(-0.45, -0.45);
      shape.lineTo(0.45, -0.45);
      shape.lineTo(0.45, 0.45);
      shape.closePath();
      geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.75,
        bevelEnabled: true,
        bevelSize: 0.03,
        bevelThickness: 0.03,
        bevelSegments: 1 + s,
      });
      geo.center();
      break;
    }
    case 'hair_strand': {
      const g = new THREE.CylinderGeometry(0.14, 0.015, 0.95, 10 + s * 4, 6 + s * 3, false);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const t = (0.475 - y) / 0.95;
        const curveZ = Math.sin(t * Math.PI * 0.85) * 0.16;
        const bulge = 1 + Math.sin(t * Math.PI) * 0.25;
        pos.setX(i, pos.getX(i) * bulge * 1.15);
        pos.setZ(i, pos.getZ(i) * bulge * 0.65 + curveZ);
      }
      g.translate(0, -0.475, 0);
      geo = g;
      break;
    }
    case 'horn': {
      const g = new THREE.ConeGeometry(0.16, 0.85, 10 + s * 4, 7 + s * 3);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const t = (y + 0.425) / 0.85; // 0 base -> 1 tip
        pos.setZ(i, pos.getZ(i) - Math.pow(t, 1.8) * 0.34);
        pos.setX(i, pos.getX(i) + Math.sin(t * Math.PI) * 0.08);
      }
      g.translate(0, 0.425, 0);
      geo = g;
      break;
    }
    case 'wing': {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(0.28, 0.55);
      shape.lineTo(0.95, 0.85);
      shape.lineTo(1.25, 0.52);
      shape.lineTo(0.88, 0.36);
      shape.lineTo(1.02, 0.06);
      shape.lineTo(0.68, -0.02);
      shape.lineTo(0.75, -0.28);
      shape.lineTo(0.35, -0.18);
      shape.closePath();
      geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.045,
        bevelEnabled: true,
        bevelSize: 0.015,
        bevelThickness: 0.015,
        bevelSegments: 1,
      });
      geo.translate(0, -0.1, -0.02);
      break;
    }
    case 'cape_plane': {
      const g = new THREE.BoxGeometry(0.95, 1.35, 0.06, 6 + s * 4, 8 + s * 4, 1);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const x = pos.getX(i);
        const t = (0.675 - y) / 1.35;
        pos.setX(i, x * (0.72 + t * 0.58));
        pos.setZ(i, pos.getZ(i) - t * t * 0.24 + Math.cos(x * 3.5) * t * 0.05);
      }
      g.translate(0, -0.62, 0);
      geo = g;
      break;
    }
    case 'blade': {
      const shape = new THREE.Shape();
      shape.moveTo(0, 1.15);
      shape.lineTo(0.11, 0.72);
      shape.lineTo(0.08, -0.5);
      shape.lineTo(0.24, -0.5);
      shape.lineTo(0.24, -0.58);
      shape.lineTo(0.055, -0.58);
      shape.lineTo(0.055, -0.92);
      shape.lineTo(-0.055, -0.92);
      shape.lineTo(-0.055, -0.58);
      shape.lineTo(-0.24, -0.58);
      shape.lineTo(-0.24, -0.5);
      shape.lineTo(-0.08, -0.5);
      shape.lineTo(-0.11, 0.72);
      shape.closePath();
      geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.055,
        bevelEnabled: true,
        bevelSize: 0.015,
        bevelThickness: 0.018,
        bevelSegments: 2,
      });
      geo.center();
      break;
    }
    case 'shield': {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0.62);
      shape.lineTo(0.45, 0.45);
      shape.lineTo(0.42, -0.15);
      shape.quadraticCurveTo(0.32, -0.52, 0, -0.72);
      shape.quadraticCurveTo(-0.32, -0.52, -0.42, -0.15);
      shape.lineTo(-0.45, 0.45);
      shape.closePath();
      geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.08,
        bevelEnabled: true,
        bevelSize: 0.03,
        bevelThickness: 0.025,
        bevelSegments: 2,
      });
      geo.center();
      break;
    }
    case 'armor_plate': {
      const g = new THREE.SphereGeometry(0.45, 14 + s * 6, 10 + s * 4, 0, Math.PI * 1.1, 0, Math.PI * 0.55);
      g.scale(1.05, 0.7, 1.0);
      g.center();
      geo = g;
      break;
    }
    case 'halo_ring':
      geo = new THREE.TorusGeometry(0.46, 0.045, 10, 32);
      geo.rotateX(Math.PI * 0.5);
      break;
    case 'cat_ear': {
      const g = new THREE.ConeGeometry(0.18, 0.42, 4 + s * 2, 2);
      g.scale(1.0, 1.0, 0.55);
      g.translate(0, 0.21, 0);
      geo = g;
      break;
    }
    default:
      geo = new THREE.BoxGeometry(0.8, 0.8, 0.8, 2, 2, 2);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createModelingPart(
  primitive: ModelingPrimitiveKind,
  opts?: {
    name?: string;
    position?: Vec3;
    rotation?: Vec3;
    scale?: Vec3;
    color?: string;
    boneId?: string;
    groupId?: string | null;
    roughness?: number;
    metalness?: number;
    emissive?: string;
    emissiveIntensity?: number;
    doubleSide?: boolean;
    segBoost?: number;
  }
): ModelingPart {
  const geo = buildPrimitiveGeometry(primitive, opts?.segBoost ?? 0);
  const ser = serializeGeometry(geo);
  geo.dispose();
  const boneId = opts?.boneId || 'root';
  const labels: Record<ModelingPrimitiveKind, string> = {
    box: 'Cube',
    sphere: 'Sphere',
    icosphere: 'IcoSphere',
    cylinder: 'Cylinder',
    cone: 'Cone',
    pyramid: 'Pyramid',
    prism: 'Prism',
    capsule: 'Capsule',
    torus: 'Torus',
    torus_knot: 'Torus Knot',
    plane: 'Plane',
    pipe: 'Pipe',
    arch: 'Arch',
    crystal: 'Crystal',
    visor: 'Visor',
    wedge: 'Wedge',
    hair_strand: 'Hair Strand',
    horn: 'Horn',
    wing: 'Wing',
    cape_plane: 'Cape',
    blade: 'Sword',
    shield: 'Shield',
    armor_plate: 'Armor Plate',
    halo_ring: 'Halo',
    cat_ear: 'Cat Ear',
  };
  const doubleSidedKinds: ModelingPrimitiveKind[] = ['cape_plane', 'armor_plate', 'plane', 'visor', 'wing'];
  const flatKinds: ModelingPrimitiveKind[] = ['box', 'wedge', 'pyramid', 'prism', 'crystal'];
  return {
    id: makeId('mp'),
    name: opts?.name || labels[primitive] || 'Mesh',
    primitive,
    position: opts?.position ? [...opts.position] : [0, 1.0, 0],
    rotation: opts?.rotation ? [...opts.rotation] : [0, 0, 0],
    scale: opts?.scale ? [...opts.scale] : [1, 1, 1],
    positions: ser.positions,
    indices: ser.indices,
    uvs: ser.uvs,
    material: {
      color: opts?.color || '#38bdf8',
      roughness: opts?.roughness ?? (primitive === 'visor' ? 0.1 : primitive === 'crystal' ? 0.18 : 0.52),
      metalness: opts?.metalness ?? (primitive === 'blade' || primitive === 'shield' ? 0.72 : 0.08),
      emissive: opts?.emissive,
      emissiveIntensity: opts?.emissiveIntensity ?? 0,
      opacity: primitive === 'visor' ? 0.72 : 1,
      flatShading: false,
      doubleSide: opts?.doubleSide ?? doubleSidedKinds.includes(primitive),
    },
    visible: true,
    locked: false,
    groupId: opts?.groupId ?? null,
    boneId,
    weights: [{ boneId, weight: 1 }],
    subdivLevel: opts?.segBoost ?? 0,
    smoothShaded: !flatKinds.includes(primitive),
  };
}

// ---------- Balanced Skeletal Rig Presets & Custom Bone Hierarchy ----------

export function createRigBones(preset: ModelingRigPreset): ModelingBone[] {
  if (preset === 'none') return [];
  if (preset === 'prop_single') {
    return [
      { id: 'root', name: 'Root', parentId: null, localPosition: [0, 0, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.4, color: '#00a2ff' },
      { id: 'handle', name: 'Handle / Grip', parentId: 'root', localPosition: [0, 0.5, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.45, color: '#f59e0b' },
      { id: 'tip', name: 'Tip / Effect', parentId: 'handle', localPosition: [0, 0.85, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.4, color: '#ff2a3c' },
    ];
  }
  if (preset === 'r6_balanced') {
    return [
      { id: 'root', name: 'Root', parentId: null, localPosition: [0, 0.95, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.3, color: '#f8fafc' },
      { id: 'torso', name: 'Torso', parentId: 'root', localPosition: [0, 0.55, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.65, limitX: [-45, 55], limitY: [-60, 60], limitZ: [-35, 35], color: '#00a2ff' },
      { id: 'head', name: 'Head', parentId: 'torso', localPosition: [0, 0.82, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.52, limitX: [-48, 48], limitY: [-75, 75], limitZ: [-35, 35], color: '#facc15' },
      { id: 'leftArm', name: 'Arm L', parentId: 'torso', localPosition: [0.78, 0.38, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.82, mirrorId: 'rightArm', limitX: [-160, 80], limitY: [-70, 70], limitZ: [-15, 165], color: '#38bdf8' },
      { id: 'rightArm', name: 'Arm R', parentId: 'torso', localPosition: [-0.78, 0.38, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.82, mirrorId: 'leftArm', limitX: [-160, 80], limitY: [-70, 70], limitZ: [-165, 15], color: '#ff2a3c' },
      { id: 'leftLeg', name: 'Leg L', parentId: 'root', localPosition: [0.27, 0.0, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.92, mirrorId: 'rightLeg', limitX: [-110, 70], limitY: [-35, 35], limitZ: [-10, 45], color: '#38bdf8' },
      { id: 'rightLeg', name: 'Leg R', parentId: 'root', localPosition: [-0.27, 0.0, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.92, mirrorId: 'leftLeg', limitX: [-110, 70], limitY: [-35, 35], limitZ: [-45, 10], color: '#ff2a3c' },
    ];
  }
  return [
    { id: 'root', name: 'Root', parentId: null, localPosition: [0, 0, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.2, color: '#f8fafc' },
    { id: 'pelvis', name: 'Pelvis / Hips', parentId: 'root', localPosition: [0, 1.0, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.28, limitX: [-40, 45], limitY: [-50, 50], limitZ: [-30, 30], color: '#00a2ff' },
    { id: 'spine', name: 'Spine / Waist', parentId: 'pelvis', localPosition: [0, 0.28, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.28, limitX: [-35, 45], limitY: [-45, 45], limitZ: [-25, 25], color: '#00a2ff' },
    { id: 'chest', name: 'Chest / Upper', parentId: 'spine', localPosition: [0, 0.34, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.34, limitX: [-35, 40], limitY: [-45, 45], limitZ: [-25, 25], color: '#00a2ff' },
    { id: 'neck', name: 'Neck', parentId: 'chest', localPosition: [0, 0.32, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.16, limitX: [-35, 35], limitY: [-45, 45], limitZ: [-25, 25], color: '#facc15' },
    { id: 'head', name: 'Head', parentId: 'neck', localPosition: [0, 0.22, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.44, limitX: [-48, 48], limitY: [-75, 75], limitZ: [-35, 35], color: '#facc15' },
    { id: 'shoulderL', name: 'Shoulder L', parentId: 'chest', localPosition: [0.22, 0.24, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.22, mirrorId: 'shoulderR', color: '#38bdf8' },
    { id: 'upperArmL', name: 'UpperArm L', parentId: 'shoulderL', localPosition: [0.24, -0.02, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.42, mirrorId: 'upperArmR', limitX: [-160, 80], limitY: [-80, 80], limitZ: [-20, 165], color: '#38bdf8' },
    { id: 'foreArmL', name: 'ForeArm L', parentId: 'upperArmL', localPosition: [0.16, -0.34, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.38, mirrorId: 'foreArmR', limitX: [-145, 5], limitY: [-30, 30], limitZ: [-15, 15], color: '#38bdf8' },
    { id: 'handL', name: 'Hand L', parentId: 'foreArmL', localPosition: [0.06, -0.32, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.2, mirrorId: 'handR', color: '#38bdf8' },
    { id: 'shoulderR', name: 'Shoulder R', parentId: 'chest', localPosition: [-0.22, 0.24, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.22, mirrorId: 'shoulderL', color: '#ff2a3c' },
    { id: 'upperArmR', name: 'UpperArm R', parentId: 'shoulderR', localPosition: [-0.24, -0.02, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.42, mirrorId: 'upperArmL', limitX: [-160, 80], limitY: [-80, 80], limitZ: [-165, 20], color: '#ff2a3c' },
    { id: 'foreArmR', name: 'ForeArm R', parentId: 'upperArmR', localPosition: [-0.16, -0.34, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.38, mirrorId: 'foreArmL', limitX: [-145, 5], limitY: [-30, 30], limitZ: [-15, 15], color: '#ff2a3c' },
    { id: 'handR', name: 'Hand R', parentId: 'foreArmR', localPosition: [-0.06, -0.32, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.2, mirrorId: 'handL', color: '#ff2a3c' },
    { id: 'upperLegL', name: 'UpperLeg L', parentId: 'pelvis', localPosition: [0.18, -0.05, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.46, mirrorId: 'upperLegR', limitX: [-110, 70], limitY: [-35, 35], limitZ: [-15, 45], color: '#38bdf8' },
    { id: 'lowerLegL', name: 'LowerLeg L', parentId: 'upperLegL', localPosition: [0, -0.45, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.44, mirrorId: 'lowerLegR', limitX: [0, 145], color: '#38bdf8' },
    { id: 'upperLegR', name: 'UpperLeg R', parentId: 'pelvis', localPosition: [-0.18, -0.05, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.46, mirrorId: 'upperLegL', limitX: [-110, 70], limitY: [-35, 35], limitZ: [-45, 15], color: '#ff2a3c' },
    { id: 'lowerLegR', name: 'LowerLeg R', parentId: 'upperLegR', localPosition: [0, -0.45, 0], restRotation: [0, 0, 0], poseRotation: [0, 0, 0], length: 0.44, mirrorId: 'lowerLegL', limitX: [0, 145], color: '#ff2a3c' },
  ];
}

export function computeBonePoseTransforms(bones: ModelingBone[]): Map<string, BonePoseTransform> {
  const byId = new Map<string, ModelingBone>();
  bones.forEach((b) => byId.set(b.id, b));
  const result = new Map<string, BonePoseTransform>();

  const resolve = (id: string, depth = 0): BonePoseTransform => {
    const existing = result.get(id);
    if (existing) return existing;
    const bone = byId.get(id);
    if (!bone || depth > 32) {
      return {
        restPos: new THREE.Vector3(),
        restQuat: new THREE.Quaternion(),
        posePos: new THREE.Vector3(),
        poseQuat: new THREE.Quaternion(),
      };
    }
    const localP = new THREE.Vector3(...bone.localPosition);
    const restLocalQ = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(bone.restRotation[0], bone.restRotation[1], bone.restRotation[2], 'XYZ')
    );
    const poseLocalQ = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        bone.restRotation[0] + bone.poseRotation[0],
        bone.restRotation[1] + bone.poseRotation[1],
        bone.restRotation[2] + bone.poseRotation[2],
        'XYZ'
      )
    );
    let tf: BonePoseTransform;
    if (!bone.parentId || !byId.has(bone.parentId)) {
      tf = {
        restPos: localP.clone(),
        restQuat: restLocalQ,
        posePos: localP.clone(),
        poseQuat: poseLocalQ,
      };
    } else {
      const parent = resolve(bone.parentId, depth + 1);
      tf = {
        restPos: localP.clone().applyQuaternion(parent.restQuat).add(parent.restPos),
        restQuat: parent.restQuat.clone().multiply(restLocalQ),
        posePos: localP.clone().applyQuaternion(parent.poseQuat).add(parent.posePos),
        poseQuat: parent.poseQuat.clone().multiply(poseLocalQ),
      };
    }
    result.set(id, tf);
    return tf;
  };

  bones.forEach((b) => resolve(b.id));
  return result;
}

export function computeBoneWorldPositions(bones: ModelingBone[]): Map<string, THREE.Vector3> {
  const poseMap = computeBonePoseTransforms(bones);
  const out = new Map<string, THREE.Vector3>();
  poseMap.forEach((tf, id) => out.set(id, tf.posePos));
  return out;
}

/** Create a new bone anchored precisely at a selected part's world position */
export function createBoneAtPart(
  part: ModelingPart,
  bones: ModelingBone[],
  name?: string,
  parentId?: string | null
): ModelingBone {
  const tfMap = computeBonePoseTransforms(bones);
  const targetWorld = new THREE.Vector3(...part.position);
  const resolvedParent = parentId && tfMap.has(parentId) ? parentId : null;
  let localPos: Vec3 = [
    Number(targetWorld.x.toFixed(3)),
    Number(targetWorld.y.toFixed(3)),
    Number(targetWorld.z.toFixed(3)),
  ];
  if (resolvedParent) {
    const ptf = tfMap.get(resolvedParent)!;
    const invQ = ptf.restQuat.clone().invert();
    const rel = targetWorld.clone().sub(ptf.restPos).applyQuaternion(invQ);
    localPos = [Number(rel.x.toFixed(3)), Number(rel.y.toFixed(3)), Number(rel.z.toFixed(3))];
  }
  return {
    id: makeId('bone'),
    name: name?.trim() || `${part.name} Root`,
    parentId: resolvedParent,
    localPosition: localPos,
    restRotation: [0, 0, 0],
    poseRotation: [0, 0, 0],
    length: Math.max(0.22, Math.min(0.85, Math.max(part.scale[0], part.scale[1], part.scale[2]) * 0.4)),
    isCustom: true,
    color: resolvedParent ? '#f59e0b' : '#22d3ee',
  };
}

/** Extrude/branch a child bone outward from a parent bone in a chosen direction */
export function extrudeChildBone(
  parentBone: ModelingBone | null,
  dir: 'up' | 'down' | 'left' | 'right' | 'forward' | 'back',
  length = 0.38,
  name?: string
): ModelingBone {
  const dirVec: Record<typeof dir, Vec3> = {
    up: [0, length, 0],
    down: [0, -length, 0],
    left: [length, 0, 0],
    right: [-length, 0, 0],
    forward: [0, 0, length],
    back: [0, 0, -length],
  };
  return {
    id: makeId('bone'),
    name: name?.trim() || (parentBone ? `${parentBone.name} →` : 'New Joint'),
    parentId: parentBone ? parentBone.id : null,
    localPosition: dirVec[dir].map((v) => Number(v.toFixed(3))) as Vec3,
    restRotation: [0, 0, 0],
    poseRotation: [0, 0, 0],
    length: Number(length.toFixed(3)),
    isCustom: true,
    color: '#f59e0b',
  };
}

/** Reparent a bone while keeping its world rest position intact and preventing cycles */
export function reparentBone(
  bones: ModelingBone[],
  boneId: string,
  newParentId: string | null
): ModelingBone[] {
  const byId = new Map<string, ModelingBone>();
  bones.forEach((b) => byId.set(b.id, b));
  const target = byId.get(boneId);
  if (!target) return bones;
  if (newParentId === boneId) return bones;
  // Cycle check
  let cursor = newParentId;
  let guard = 0;
  while (cursor && guard < 64) {
    if (cursor === boneId) return bones;
    cursor = byId.get(cursor)?.parentId || null;
    guard++;
  }
  const tfMap = computeBonePoseTransforms(bones);
  const myRest = tfMap.get(boneId)?.restPos || new THREE.Vector3();
  let newLocal: Vec3 = [
    Number(myRest.x.toFixed(3)),
    Number(myRest.y.toFixed(3)),
    Number(myRest.z.toFixed(3)),
  ];
  if (newParentId && tfMap.has(newParentId)) {
    const ptf = tfMap.get(newParentId)!;
    const rel = myRest.clone().sub(ptf.restPos).applyQuaternion(ptf.restQuat.clone().invert());
    newLocal = [Number(rel.x.toFixed(3)), Number(rel.y.toFixed(3)), Number(rel.z.toFixed(3))];
  }
  return bones.map((b) =>
    b.id === boneId ? { ...b, parentId: newParentId, localPosition: newLocal } : b
  );
}

/** Safely remove a bone, re-parenting its child bones and re-binding any attached parts */
export function deleteBoneSafe(
  bones: ModelingBone[],
  parts: ModelingPart[],
  welds: ModelingWeld[],
  boneId: string
): { bones: ModelingBone[]; parts: ModelingPart[]; welds: ModelingWeld[] } {
  const target = bones.find((b) => b.id === boneId);
  if (!target) return { bones, parts, welds };
  const tfMap = computeBonePoseTransforms(bones);
  const fallbackParent = target.parentId;
  const remaining = bones.filter((b) => b.id !== boneId);
  const fallbackBoneId = fallbackParent || remaining[0]?.id || 'root';

  const nextBones = remaining.map((b) => {
    if (b.parentId !== boneId) return b;
    const myRest = tfMap.get(b.id)?.restPos || new THREE.Vector3();
    if (fallbackParent && tfMap.has(fallbackParent)) {
      const ptf = tfMap.get(fallbackParent)!;
      const rel = myRest.clone().sub(ptf.restPos).applyQuaternion(ptf.restQuat.clone().invert());
      return {
        ...b,
        parentId: fallbackParent,
        localPosition: [Number(rel.x.toFixed(3)), Number(rel.y.toFixed(3)), Number(rel.z.toFixed(3))] as Vec3,
      };
    }
    return {
      ...b,
      parentId: null,
      localPosition: [Number(myRest.x.toFixed(3)), Number(myRest.y.toFixed(3)), Number(myRest.z.toFixed(3))] as Vec3,
    };
  });

  const nextParts = parts.map((p) => {
    let nextP = p;
    if (p.boneId === boneId) {
      nextP = {
        ...nextP,
        boneId: fallbackBoneId,
        weights: [{ boneId: fallbackBoneId, weight: 1 }],
      };
    }
    if (p.vertexWeights && p.vertexWeights[boneId]) {
      const vw = { ...p.vertexWeights };
      const oldArr = vw[boneId];
      delete vw[boneId];
      if (fallbackBoneId && fallbackBoneId !== boneId) {
        const dst = vw[fallbackBoneId] ? [...vw[fallbackBoneId]] : new Array(oldArr.length).fill(0);
        for (let i = 0; i < oldArr.length; i++) dst[i] = Math.min(1, (dst[i] || 0) + oldArr[i]);
        vw[fallbackBoneId] = dst;
      }
      nextP = { ...nextP, vertexWeights: vw };
    }
    return nextP;
  });

  const nextWelds = welds.filter((w) => !(w.targetType === 'bone' && w.targetId === boneId));
  return { bones: nextBones, parts: nextParts, welds: nextWelds };
}

export function autoBindPartsToBones(parts: ModelingPart[], bones: ModelingBone[]): ModelingPart[] {
  if (bones.length === 0) return parts;
  const worldBones = computeBoneWorldPositions(bones);
  return parts.map((part) => {
    const pPos = new THREE.Vector3(...part.position);
    const scored = bones
      .map((b) => {
        const bp = worldBones.get(b.id) || new THREE.Vector3();
        return { boneId: b.id, dist: pPos.distanceTo(bp) };
      })
      .sort((a, b) => a.dist - b.dist);
    const primary = scored[0]?.boneId || bones[0].id;
    const secondary = scored[1];
    let weights: ModelingBoneWeight[];
    if (secondary && secondary.dist < (scored[0].dist + 0.01) * 1.45) {
      const inv1 = 1 / Math.max(0.05, scored[0].dist);
      const inv2 = 1 / Math.max(0.05, secondary.dist);
      const sum = inv1 + inv2;
      const w1 = Number((inv1 / sum).toFixed(2));
      weights = [
        { boneId: primary, weight: w1 },
        { boneId: secondary.boneId, weight: Number((1 - w1).toFixed(2)) },
      ];
    } else {
      weights = [{ boneId: primary, weight: 1 }];
    }
    return { ...part, boneId: primary, weights };
  });
}

export function analyzeRigBalance(parts: ModelingPart[], bones: ModelingBone[]): RigBalanceReport {
  if (bones.length === 0) {
    return {
      score: 0,
      symmetryPct: 0,
      boundPartsPct: 0,
      boneCount: 0,
      partCount: parts.length,
      issues: ['ยังไม่มีกระดูก (กดเลือกพรีเซ็ต R6 / R15 Anime หรือสร้างกระดูกที่พาร์ทได้เลย)'],
      centerOfMass: [0, 0, 0],
    };
  }
  const byId = new Map<string, ModelingBone>();
  bones.forEach((b) => byId.set(b.id, b));
  const issues: string[] = [];

  let pairs = 0;
  let balancedScoreSum = 0;
  const seen = new Set<string>();
  for (const b of bones) {
    if (!b.mirrorId || seen.has(b.id)) continue;
    const m = byId.get(b.mirrorId);
    if (!m) {
      issues.push(`กระดูก "${b.name}" ยังไม่มีคู่สมมาตรฝั่งตรงข้าม`);
      pairs++;
      continue;
    }
    seen.add(b.id);
    seen.add(m.id);
    pairs++;
    const dx = Math.abs(b.localPosition[0] + m.localPosition[0]);
    const dy = Math.abs(b.localPosition[1] - m.localPosition[1]);
    const dz = Math.abs(b.localPosition[2] - m.localPosition[2]);
    const dl = Math.abs(b.length - m.length);
    const err = dx + dy + dz + dl;
    if (err > 0.08) {
      issues.push(`คู่ "${b.name} ↔ ${m.name}" คลาดเคลื่อน ${err.toFixed(2)}m`);
    }
    balancedScoreSum += Math.max(0, 1 - err / 0.5);
  }
  const symmetryPct = pairs === 0 ? 100 : Math.round((balancedScoreSum / pairs) * 100);

  let bound = 0;
  for (const p of parts) {
    if (p.boneId && byId.has(p.boneId)) bound++;
    else issues.push(`พาร์ท "${p.name}" ยังไม่ได้ผูกกระดูก`);
  }
  const boundPartsPct = parts.length === 0 ? 100 : Math.round((bound / parts.length) * 100);

  const com = new THREE.Vector3();
  if (parts.length > 0) {
    for (const p of parts) {
      com.x += p.position[0];
      com.y += p.position[1];
      com.z += p.position[2];
    }
    com.divideScalar(parts.length);
    if (Math.abs(com.x) > 0.28) {
      issues.push(`จุดศูนย์ถ่วงเอียงแกน X (${com.x.toFixed(2)}m)`);
    }
  }

  const comScore = parts.length === 0 ? 100 : Math.max(0, 100 - Math.abs(com.x) * 120);
  const score = Math.round(symmetryPct * 0.45 + boundPartsPct * 0.4 + comScore * 0.15);

  return {
    score: Math.max(0, Math.min(100, score)),
    symmetryPct,
    boundPartsPct,
    boneCount: bones.length,
    partCount: parts.length,
    issues,
    centerOfMass: [Number(com.x.toFixed(2)), Number(com.y.toFixed(2)), Number(com.z.toFixed(2))],
  };
}

export function symmetrizeBones(bones: ModelingBone[]): ModelingBone[] {
  const byId = new Map<string, ModelingBone>();
  bones.forEach((b) => byId.set(b.id, { ...b }));
  const seen = new Set<string>();
  for (const b of byId.values()) {
    if (!b.mirrorId || seen.has(b.id)) continue;
    const m = byId.get(b.mirrorId);
    if (!m) continue;
    seen.add(b.id);
    seen.add(m.id);
    const absX = (Math.abs(b.localPosition[0]) + Math.abs(m.localPosition[0])) * 0.5;
    const signB = b.localPosition[0] >= 0 ? 1 : -1;
    const avgY = (b.localPosition[1] + m.localPosition[1]) * 0.5;
    const avgZ = (b.localPosition[2] + m.localPosition[2]) * 0.5;
    const avgLen = (b.length + m.length) * 0.5;
    b.localPosition = [Number((signB * absX).toFixed(3)), Number(avgY.toFixed(3)), Number(avgZ.toFixed(3))];
    m.localPosition = [Number((-signB * absX).toFixed(3)), Number(avgY.toFixed(3)), Number(avgZ.toFixed(3))];
    b.length = Number(avgLen.toFixed(3));
    m.length = Number(avgLen.toFixed(3));
  }
  return Array.from(byId.values());
}

// ---------- Weld Constraint System ----------

/** Check if welding partId -> targetPartId would form a cycle */
function wouldWeldCycle(welds: ModelingWeld[], partId: string, targetPartId: string): boolean {
  if (partId === targetPartId) return true;
  let cur: string | null = targetPartId;
  let guard = 0;
  while (cur && guard < 48) {
    const w = welds.find((x) => x.enabled && x.partId === cur && x.targetType === 'part');
    if (!w) break;
    if (w.targetId === partId) return true;
    cur = w.targetId;
    guard++;
  }
  return false;
}

/** Create a Weld between a part and another part or bone, preserving its exact current world placement */
export function createWeldConstraint(
  part: ModelingPart,
  targetType: 'part' | 'bone',
  targetId: string,
  project: ModelingProject
): ModelingWeld | null {
  const existingWelds = project.welds || [];
  if (targetType === 'part') {
    if (part.id === targetId) return null;
    if (wouldWeldCycle(existingWelds, part.id, targetId)) return null;
  }
  const partPos = new THREE.Vector3(...part.position);
  const partQuat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(part.rotation[0], part.rotation[1], part.rotation[2], 'XYZ')
  );

  let targetPos = new THREE.Vector3();
  let targetQuat = new THREE.Quaternion();
  if (targetType === 'part') {
    const target = project.parts.find((p) => p.id === targetId);
    if (!target) return null;
    targetPos.set(...target.position);
    targetQuat.setFromEuler(new THREE.Euler(target.rotation[0], target.rotation[1], target.rotation[2], 'XYZ'));
  } else {
    const tfMap = computeBonePoseTransforms(project.bones);
    const btf = tfMap.get(targetId);
    if (!btf) return null;
    targetPos.copy(btf.restPos);
    targetQuat.copy(btf.restQuat);
  }

  const invTargetQ = targetQuat.clone().invert();
  const relPos = partPos.clone().sub(targetPos).applyQuaternion(invTargetQ);
  const relQuat = invTargetQ.multiply(partQuat);
  const relEuler = new THREE.Euler().setFromQuaternion(relQuat, 'XYZ');

  return {
    id: makeId('weld'),
    partId: part.id,
    targetType,
    targetId,
    offsetPos: [
      Number(relPos.x.toFixed(4)),
      Number(relPos.y.toFixed(4)),
      Number(relPos.z.toFixed(4)),
    ],
    offsetRot: [
      Number(relEuler.x.toFixed(4)),
      Number(relEuler.y.toFixed(4)),
      Number(relEuler.z.toFixed(4)),
    ],
    enabled: true,
  };
}

/** Resolve world position/quaternion of a part accounting for active Weld chains and Bone Pose */
export function resolvePartWorldTransform(
  part: ModelingPart,
  partsById: Map<string, ModelingPart>,
  weldsByPart: Map<string, ModelingWeld>,
  poseMap: Map<string, BonePoseTransform>,
  usePose: boolean,
  visited = new Set<string>()
): { pos: THREE.Vector3; quat: THREE.Quaternion; welded: boolean } {
  if (visited.has(part.id)) {
    return {
      pos: new THREE.Vector3(...part.position),
      quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(...part.rotation, 'XYZ')),
      welded: false,
    };
  }
  visited.add(part.id);

  const w = weldsByPart.get(part.id);
  if (w && w.enabled) {
    const offP = new THREE.Vector3(...w.offsetPos);
    const offQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(...w.offsetRot, 'XYZ'));
    if (w.targetType === 'bone') {
      const btf = poseMap.get(w.targetId);
      if (btf) {
        const bp = usePose ? btf.posePos : btf.restPos;
        const bq = usePose ? btf.poseQuat : btf.restQuat;
        return {
          pos: offP.applyQuaternion(bq).add(bp),
          quat: bq.clone().multiply(offQ),
          welded: true,
        };
      }
    } else {
      const targetPart = partsById.get(w.targetId);
      if (targetPart) {
        const parentTf = resolvePartWorldTransform(targetPart, partsById, weldsByPart, poseMap, usePose, visited);
        return {
          pos: offP.applyQuaternion(parentTf.quat).add(parentTf.pos),
          quat: parentTf.quat.clone().multiply(offQ),
          welded: true,
        };
      }
    }
  }

  // Non-welded part: apply rigid bone pose if in pose mode and part has NO per-vertex weights
  const partQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(...part.rotation, 'XYZ'));
  const hasVertexWeights = part.vertexWeights && Object.keys(part.vertexWeights).length > 0;
  if (usePose && !hasVertexWeights && part.boneId && poseMap.has(part.boneId)) {
    const btf = poseMap.get(part.boneId)!;
    const relP = new THREE.Vector3(...part.position).sub(btf.restPos);
    const invRestQ = btf.restQuat.clone().invert();
    const localInBone = relP.applyQuaternion(invRestQ);
    const posedPos = localInBone.applyQuaternion(btf.poseQuat).add(btf.posePos);
    const deltaQ = btf.poseQuat.clone().multiply(invRestQ);
    return { pos: posedPos, quat: deltaQ.multiply(partQ), welded: false };
  }

  return {
    pos: new THREE.Vector3(...part.position),
    quat: partQ,
    welded: false,
  };
}

/** Return all descendant part IDs welded (directly or transitively) to parentPartId */
export function getWeldedDescendants(parentPartId: string, welds: ModelingWeld[]): string[] {
  const out: string[] = [];
  const queue = [parentPartId];
  const seen = new Set<string>([parentPartId]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const w of welds) {
      if (w.enabled && w.targetType === 'part' && w.targetId === cur && !seen.has(w.partId)) {
        seen.add(w.partId);
        out.push(w.partId);
        queue.push(w.partId);
      }
    }
  }
  return out;
}

/** Sync welded child part rest positions when their parent part is moved/rotated in Object mode */
export function syncWeldedChildrenFromParent(
  parts: ModelingPart[],
  welds: ModelingWeld[],
  parentPartId: string,
  bones: ModelingBone[]
): ModelingPart[] {
  const desc = getWeldedDescendants(parentPartId, welds);
  if (desc.length === 0) return parts;
  const partsById = new Map<string, ModelingPart>();
  parts.forEach((p) => partsById.set(p.id, p));
  const weldsByPart = new Map<string, ModelingWeld>();
  welds.forEach((w) => {
    if (w.enabled) weldsByPart.set(w.partId, w);
  });
  const poseMap = computeBonePoseTransforms(bones);
  const descSet = new Set(desc);
  return parts.map((p) => {
    if (!descSet.has(p.id)) return p;
    const tf = resolvePartWorldTransform(p, partsById, weldsByPart, poseMap, false);
    const e = new THREE.Euler().setFromQuaternion(tf.quat, 'XYZ');
    return {
      ...p,
      position: [Number(tf.pos.x.toFixed(3)), Number(tf.pos.y.toFixed(3)), Number(tf.pos.z.toFixed(3))],
      rotation: [Number(e.x.toFixed(4)), Number(e.y.toFixed(4)), Number(e.z.toFixed(4))],
    };
  });
}

// ---------- Vertex Weight Painting & Real-Time Linear Blend Skinning (LBS) ----------

export function getPartVertexCount(part: Pick<ModelingPart, 'positions'>): number {
  return Math.floor(part.positions.length / 3);
}

/** Ensure a part has a valid per-vertex weight map initialized from its primary bone */
export function ensurePartVertexWeights(part: ModelingPart): Record<string, number[]> {
  const count = getPartVertexCount(part);
  if (part.vertexWeights && Object.keys(part.vertexWeights).length > 0) {
    const out: Record<string, number[]> = {};
    for (const [bId, arr] of Object.entries(part.vertexWeights)) {
      if (arr.length === count) out[bId] = arr;
      else {
        const resized = new Array(count).fill(0);
        for (let i = 0; i < Math.min(arr.length, count); i++) resized[i] = arr[i];
        out[bId] = resized;
      }
    }
    if (Object.keys(out).length > 0) return out;
  }
  const init: Record<string, number[]> = {};
  if (part.weights && part.weights.length > 0) {
    for (const w of part.weights) {
      if (w.boneId) init[w.boneId] = new Array(count).fill(Math.max(0, Math.min(1, w.weight)));
    }
  } else if (part.boneId) {
    init[part.boneId] = new Array(count).fill(1);
  }
  return init;
}

/** Compute smooth distance-falloff vertex weights across the skeleton so mixed meshes bend naturally */
export function computeAutoVertexWeights(
  part: ModelingPart,
  bones: ModelingBone[]
): Record<string, number[]> {
  const count = getPartVertexCount(part);
  if (bones.length === 0 || count === 0) return {};
  const tfMap = computeBonePoseTransforms(bones);
  const boneRestList = bones.map((b) => ({
    id: b.id,
    pos: tfMap.get(b.id)?.restPos || new THREE.Vector3(),
  }));

  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...part.position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...part.rotation, 'XYZ')),
    new THREE.Vector3(...part.scale)
  );
  const vw: Record<string, number[]> = {};
  const v = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    v.set(part.positions[i * 3], part.positions[i * 3 + 1], part.positions[i * 3 + 2]).applyMatrix4(m);
    const ranked = boneRestList
      .map((b) => ({ id: b.id, d: v.distanceTo(b.pos) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);
    const raw = ranked.map((r) => 1 / Math.pow(Math.max(0.06, r.d), 2.4));
    const sum = raw.reduce((a, b) => a + b, 0) || 1;
    ranked.forEach((r, idx) => {
      const w = raw[idx] / sum;
      if (w < 0.02) return;
      if (!vw[r.id]) vw[r.id] = new Array(count).fill(0);
      vw[r.id][i] = Number(w.toFixed(3));
    });
  }
  return normalizeVertexWeights(vw, count);
}

/** Normalize per-vertex weights so every vertex sums to 1.0 across active bones */
export function normalizeVertexWeights(
  weights: Record<string, number[]>,
  vertexCount: number
): Record<string, number[]> {
  const keys = Object.keys(weights);
  if (keys.length === 0) return weights;
  const out: Record<string, number[]> = {};
  for (const k of keys) out[k] = new Array(vertexCount).fill(0);
  for (let i = 0; i < vertexCount; i++) {
    let sum = 0;
    for (const k of keys) sum += Math.max(0, weights[k][i] || 0);
    if (sum > 0.0001) {
      for (const k of keys) {
        out[k][i] = Number((Math.max(0, weights[k][i] || 0) / sum).toFixed(3));
      }
    }
  }
  // Drop completely zero bones to keep JSON compact
  for (const k of keys) {
    if (out[k].every((val) => val < 0.001)) delete out[k];
  }
  return out;
}

/** Paint vertex weights directly on a mesh in 3D space (with optional X-symmetry!) */
export function paintVertexWeightsAtHit(
  part: ModelingPart,
  geo: THREE.BufferGeometry,
  localHit: THREE.Vector3,
  radius: number,
  strength: number,
  activeBoneId: string,
  paintMode: WeightPaintBrushKind,
  targetWeight: number,
  symmetryX: boolean
): Record<string, number[]> {
  const pos = geo.getAttribute('position');
  const count = pos.count;
  const vw = ensurePartVertexWeights(part);
  // Clone arrays so React state stays immutable
  const next: Record<string, number[]> = {};
  for (const [k, arr] of Object.entries(vw)) next[k] = [...arr];
  if (!next[activeBoneId]) next[activeBoneId] = new Array(count).fill(0);

  const hits: THREE.Vector3[] = [localHit.clone()];
  if (symmetryX && Math.abs(localHit.x) > 0.02) {
    hits.push(new THREE.Vector3(-localHit.x, localHit.y, localHit.z));
  }
  const r2 = radius * radius;
  const v = new THREE.Vector3();

  // Compute average weight under brush for smooth mode
  let avgW = 0;
  let avgN = 0;
  if (paintMode === 'smooth') {
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(pos, i);
      for (const h of hits) {
        if (v.distanceToSquared(h) < r2) {
          avgW += next[activeBoneId][i];
          avgN++;
          break;
        }
      }
    }
    avgW = avgN > 0 ? avgW / avgN : 0;
  }

  let changed = false;
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(pos, i);
    let maxFalloff = 0;
    for (const h of hits) {
      const d2 = v.distanceToSquared(h);
      if (d2 >= r2) continue;
      const t = 1 - Math.sqrt(d2) / radius;
      const f = t * t * (3 - 2 * t);
      if (f > maxFalloff) maxFalloff = f;
    }
    if (maxFalloff <= 0) continue;
    const amt = maxFalloff * strength;
    const cur = next[activeBoneId][i] || 0;
    let updated = cur;
    if (paintMode === 'paint') {
      updated = THREE.MathUtils.lerp(cur, targetWeight, Math.min(1, amt));
    } else if (paintMode === 'add') {
      updated = Math.min(1, cur + amt * 0.55);
    } else if (paintMode === 'subtract') {
      updated = Math.max(0, cur - amt * 0.55);
    } else if (paintMode === 'smooth') {
      updated = THREE.MathUtils.lerp(cur, avgW, Math.min(0.85, amt * 0.7));
    } else if (paintMode === 'stiffen') {
      // Lock strongly toward active bone (1.0) so it resists bending/distortion
      updated = THREE.MathUtils.lerp(cur, 1.0, Math.min(1, amt * 0.95));
      for (const k of Object.keys(next)) {
        if (k !== activeBoneId) next[k][i] = next[k][i] * Math.max(0, 1 - amt * 0.95);
      }
    } else if (paintMode === 'erase') {
      updated = Math.max(0, cur * (1 - amt));
    }
    next[activeBoneId][i] = Math.max(0, Math.min(1, Number(updated.toFixed(3))));
    changed = true;
  }

  return changed ? next : vw;
}

/** Write Blender-style weight heatmap colors (Blue=0.0 stiff/unaffected -> Cyan -> Green -> Yellow -> Red=1.0 full deform) */
export function applyWeightHeatmapColors(
  geo: THREE.BufferGeometry,
  vertexWeights: Record<string, number[]> | undefined,
  activeBoneId: string,
  fallbackBoneId: string
): void {
  const pos = geo.getAttribute('position');
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const wArr = vertexWeights?.[activeBoneId];
  const color = new THREE.Color();

  for (let i = 0; i < count; i++) {
    let w = 0;
    if (wArr && i < wArr.length) w = wArr[i];
    else if (!vertexWeights && fallbackBoneId === activeBoneId) w = 1;
    w = Math.max(0, Math.min(1, w));

    // Standard scientific/Blender weight ramp: Blue (0) -> Cyan (0.25) -> Green (0.5) -> Yellow (0.75) -> Red (1)
    if (w < 0.25) {
      const t = w / 0.25;
      color.setRGB(0.06 * (1 - t), 0.14 + 0.72 * t, 0.72 + 0.28 * t);
    } else if (w < 0.5) {
      const t = (w - 0.25) / 0.25;
      color.setRGB(0.08 + 0.14 * t, 0.86 + 0.08 * t, 1.0 * (1 - t) + 0.2 * t);
    } else if (w < 0.75) {
      const t = (w - 0.5) / 0.25;
      color.setRGB(0.22 + 0.76 * t, 0.94 - 0.06 * t, 0.2 * (1 - t));
    } else {
      const t = (w - 0.75) / 0.25;
      color.setRGB(0.98, 0.88 * (1 - t) + 0.14 * t, 0.05);
    }
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/** Real-time Linear Blend Skinning (LBS) deformation for Pose / Weight modes */
export function applyLbsSkinningToGeometry(
  geo: THREE.BufferGeometry,
  part: ModelingPart,
  poseMap: Map<string, BonePoseTransform>
): void {
  const vw = part.vertexWeights;
  if (!vw) return;
  const boneKeys = Object.keys(vw).filter((k) => poseMap.has(k));
  if (boneKeys.length === 0) return;

  // Build world-space part rest matrix & inverse
  const partMat = new THREE.Matrix4().compose(
    new THREE.Vector3(...part.position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...part.rotation, 'XYZ')),
    new THREE.Vector3(...part.scale)
  );
  const invPartMat = partMat.clone().invert();

  // Skin matrix per bone: M_part^-1 * (M_pose * M_rest^-1) * M_part
  const boneSkinMats = new Map<string, THREE.Matrix4>();
  const restM = new THREE.Matrix4();
  const poseM = new THREE.Matrix4();
  const unitS = new THREE.Vector3(1, 1, 1);

  for (const bId of boneKeys) {
    const tf = poseMap.get(bId)!;
    restM.compose(tf.restPos, tf.restQuat, unitS);
    poseM.compose(tf.posePos, tf.poseQuat, unitS);
    const skinM = poseM.clone().multiply(restM.clone().invert());
    const localSkinM = invPartMat.clone().multiply(skinM).multiply(partMat);
    boneSkinMats.set(bId, localSkinM);
  }

  const pos = geo.getAttribute('position');
  const count = pos.count;
  const srcPos = part.positions;
  const p = new THREE.Vector3();
  const acc = new THREE.Vector3();
  const tmp = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    p.set(srcPos[i * 3], srcPos[i * 3 + 1], srcPos[i * 3 + 2]);
    let wSum = 0;
    acc.set(0, 0, 0);
    for (const bId of boneKeys) {
      const w = vw[bId][i] || 0;
      if (w <= 0.0005) continue;
      tmp.copy(p).applyMatrix4(boneSkinMats.get(bId)!);
      acc.addScaledVector(tmp, w);
      wSum += w;
    }
    if (wSum > 0.0005) {
      if (wSum < 0.999) {
        // Blend remaining unweighted fraction with rest pose (rigid stay-put)
        acc.addScaledVector(p, 1 - wSum);
      } else {
        acc.divideScalar(wSum);
      }
      pos.setXYZ(i, acc.x, acc.y, acc.z);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

// ---------- Mix / Join (Merge Multiple Parts into ONE Unified Skinned Mesh) ----------

export function mixPartsIntoOne(
  parts: ModelingPart[],
  selectedIds: string[],
  bones: ModelingBone[],
  welds: ModelingWeld[],
  mergedName?: string
): { merged: ModelingPart; removedIds: string[]; nextWelds: ModelingWeld[] } | null {
  const uniqueIds = Array.from(new Set(selectedIds));
  const selected = parts.filter((p) => uniqueIds.includes(p.id));
  if (selected.length < 2) return null;

  // Compute centroid of selected parts so the merged mesh's pivot sits cleanly in the middle
  const center = new THREE.Vector3();
  selected.forEach((p) => center.add(new THREE.Vector3(...p.position)));
  center.divideScalar(selected.length);

  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const mergedWeights: Record<string, number[]> = {};
  const allBoneIds = new Set<string>();
  const boneWeightTotal = new Map<string, number>();

  const tmpGeoCache: Array<{ part: ModelingPart; count: number; vw: Record<string, number[]> }> = [];
  let vertexOffset = 0;

  for (const p of selected) {
    const geo = deserializeGeometry(p);
    const mat4 = new THREE.Matrix4().compose(
      new THREE.Vector3(...p.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rotation, 'XYZ')),
      new THREE.Vector3(...p.scale)
    );
    const posAttr = geo.getAttribute('position');
    const uvAttr = geo.getAttribute('uv');
    const idxAttr = geo.getIndex();
    const v = new THREE.Vector3();
    const count = posAttr.count;

    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(mat4).sub(center);
      positions.push(Number(v.x.toFixed(4)), Number(v.y.toFixed(4)), Number(v.z.toFixed(4)));
      if (uvAttr) {
        uvs.push(Number(uvAttr.getX(i).toFixed(4)), Number(uvAttr.getY(i).toFixed(4)));
      } else {
        uvs.push(0, 0);
      }
    }

    if (idxAttr) {
      for (let i = 0; i < idxAttr.count; i++) {
        indices.push(idxAttr.getX(i) + vertexOffset);
      }
    } else {
      for (let i = 0; i < count; i++) indices.push(i + vertexOffset);
    }

    const vw = ensurePartVertexWeights(p);
    Object.keys(vw).forEach((bId) => {
      allBoneIds.add(bId);
      const sum = vw[bId].reduce((a, b) => a + b, 0);
      boneWeightTotal.set(bId, (boneWeightTotal.get(bId) || 0) + sum);
    });
    if (Object.keys(vw).length === 0 && p.boneId) {
      allBoneIds.add(p.boneId);
      boneWeightTotal.set(p.boneId, (boneWeightTotal.get(p.boneId) || 0) + count);
    }
    tmpGeoCache.push({ part: p, count, vw });
    vertexOffset += count;
    geo.dispose();
  }

  // Merge per-vertex weight channels cleanly across the combined vertex array!
  allBoneIds.forEach((bId) => {
    mergedWeights[bId] = new Array(vertexOffset).fill(0);
  });
  let cursor = 0;
  for (const item of tmpGeoCache) {
    const keys = Object.keys(item.vw);
    if (keys.length > 0) {
      for (const bId of keys) {
        const arr = item.vw[bId];
        for (let i = 0; i < item.count; i++) {
          mergedWeights[bId][cursor + i] = arr[i] || 0;
        }
      }
    } else if (item.part.boneId && mergedWeights[item.part.boneId]) {
      for (let i = 0; i < item.count; i++) {
        mergedWeights[item.part.boneId][cursor + i] = 1;
      }
    }
    cursor += item.count;
  }

  const normalizedVW = normalizeVertexWeights(mergedWeights, vertexOffset);
  const dominantBone =
    Array.from(boneWeightTotal.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ||
    selected[0].boneId ||
    bones[0]?.id ||
    'root';

  const primary = selected[0];
  const merged: ModelingPart = {
    id: makeId('mix'),
    name: mergedName?.trim() || `${primary.name} (Mixed ${selected.length})`,
    primitive: primary.primitive,
    position: [Number(center.x.toFixed(3)), Number(center.y.toFixed(3)), Number(center.z.toFixed(3))],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    positions,
    indices,
    uvs,
    material: {
      ...primary.material,
      doubleSide: selected.some((s) => s.material.doubleSide),
    },
    visible: true,
    locked: false,
    groupId: primary.groupId ?? null,
    boneId: dominantBone,
    weights: Array.from(boneWeightTotal.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([boneId, val]) => ({
        boneId,
        weight: Number((val / Math.max(1, vertexOffset)).toFixed(3)),
      })),
    vertexWeights: normalizedVW,
    subdivLevel: Math.max(...selected.map((s) => s.subdivLevel)),
    smoothShaded: selected.some((s) => s.smoothShaded),
  };

  const removedSet = new Set(uniqueIds);
  const nextWelds = welds.filter((w) => !removedSet.has(w.partId) && !(w.targetType === 'part' && removedSet.has(w.targetId)));
  return { merged, removedIds: uniqueIds, nextWelds };
}

// ---------- Mesh Deform / Blender Modifiers ----------

export function applyMeshSmooth(part: ModelingPart, strength = 0.35): ModelingPart {
  const geo = deserializeGeometry(part);
  const pos = geo.getAttribute('position');
  const idx = geo.getIndex();
  const count = pos.count;
  const neighbors: Set<number>[] = Array.from({ length: count }, () => new Set<number>());

  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      neighbors[a].add(b); neighbors[a].add(c);
      neighbors[b].add(a); neighbors[b].add(c);
      neighbors[c].add(a); neighbors[c].add(b);
    }
  } else {
    for (let i = 0; i < count; i += 3) {
      neighbors[i].add(i + 1); neighbors[i].add(i + 2);
      neighbors[i + 1].add(i); neighbors[i + 1].add(i + 2);
      neighbors[i + 2].add(i); neighbors[i + 2].add(i + 1);
    }
  }

  const next = new Float32Array(pos.array.length);
  for (let i = 0; i < count; i++) {
    const nb = neighbors[i];
    if (nb.size === 0) {
      next[i * 3] = pos.getX(i);
      next[i * 3 + 1] = pos.getY(i);
      next[i * 3 + 2] = pos.getZ(i);
      continue;
    }
    let ax = 0, ay = 0, az = 0;
    nb.forEach((j) => {
      ax += pos.getX(j);
      ay += pos.getY(j);
      az += pos.getZ(j);
    });
    ax /= nb.size; ay /= nb.size; az /= nb.size;
    next[i * 3] = pos.getX(i) + (ax - pos.getX(i)) * strength;
    next[i * 3 + 1] = pos.getY(i) + (ay - pos.getY(i)) * strength;
    next[i * 3 + 2] = pos.getZ(i) + (az - pos.getZ(i)) * strength;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(next, 3));
  geo.computeVertexNormals();
  const ser = serializeGeometry(geo);
  geo.dispose();
  return { ...part, positions: ser.positions, smoothShaded: true };
}

export function applyMeshSubdivide(part: ModelingPart): ModelingPart {
  const nextLevel = Math.min(2, part.subdivLevel + 1);
  if (nextLevel === part.subdivLevel) {
    return applyMeshSmooth(part, 0.25);
  }
  const geo = buildPrimitiveGeometry(part.primitive, nextLevel);
  const ser = serializeGeometry(geo);
  geo.dispose();
  return {
    ...part,
    positions: ser.positions,
    indices: ser.indices,
    uvs: ser.uvs,
    vertexWeights: undefined,
    subdivLevel: nextLevel,
    smoothShaded: true,
  };
}

export function applyMeshInflate(part: ModelingPart, amount: number): ModelingPart {
  const geo = deserializeGeometry(part);
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + norm.getX(i) * amount,
      pos.getY(i) + norm.getY(i) * amount,
      pos.getZ(i) + norm.getZ(i) * amount
    );
  }
  pos.needsUpdate = true;
  const ser = serializeGeometry(geo);
  geo.dispose();
  return { ...part, positions: ser.positions };
}

export function applyMeshTaper(part: ModelingPart, factor = 0.45): ModelingPart {
  const geo = deserializeGeometry(part);
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const minY = box.min.y;
  const spanY = Math.max(0.001, box.max.y - minY);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - minY) / spanY;
    const s = 1 - factor * t;
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i), pos.getZ(i) * s);
  }
  pos.needsUpdate = true;
  const ser = serializeGeometry(geo);
  geo.dispose();
  return { ...part, positions: ser.positions };
}

export function applyMeshBend(part: ModelingPart, strength = 0.35): ModelingPart {
  const geo = deserializeGeometry(part);
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const midY = (box.min.y + box.max.y) * 0.5;
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const dy = pos.getY(i) - midY;
    pos.setZ(i, pos.getZ(i) + dy * dy * strength);
  }
  pos.needsUpdate = true;
  const ser = serializeGeometry(geo);
  geo.dispose();
  return { ...part, positions: ser.positions };
}

export function applyMeshTwist(part: ModelingPart, radians = 0.55): ModelingPart {
  const geo = deserializeGeometry(part);
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const minY = box.min.y;
  const spanY = Math.max(0.001, box.max.y - minY);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (y - minY) / spanY - 0.5;
    const ang = t * radians;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    pos.setXYZ(i, x * cos - z * sin, y, x * sin + z * cos);
  }
  pos.needsUpdate = true;
  const ser = serializeGeometry(geo);
  geo.dispose();
  return { ...part, positions: ser.positions };
}

export function applyMeshNoise(part: ModelingPart, strength = 0.045): ModelingPart {
  const geo = deserializeGeometry(part);
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = Math.sin(x * 13.7 + y * 9.3) * Math.cos(z * 11.1 + y * 5.9);
    const disp = n * strength;
    pos.setXYZ(i, x + norm.getX(i) * disp, y + norm.getY(i) * disp, z + norm.getZ(i) * disp);
  }
  pos.needsUpdate = true;
  const ser = serializeGeometry(geo);
  geo.dispose();
  return { ...part, positions: ser.positions };
}

/** Bake current scale into geometry vertices and reset scale to [1,1,1] (like Blender Ctrl+A Apply Scale) */
export function applyMeshApplyScale(part: ModelingPart): ModelingPart {
  const [sx, sy, sz] = part.scale;
  const nextPositions = [...part.positions];
  for (let i = 0; i < nextPositions.length; i += 3) {
    nextPositions[i] = Number((nextPositions[i] * sx).toFixed(4));
    nextPositions[i + 1] = Number((nextPositions[i + 1] * sy).toFixed(4));
    nextPositions[i + 2] = Number((nextPositions[i + 2] * sz).toFixed(4));
  }
  return { ...part, positions: nextPositions, scale: [1, 1, 1] };
}

/** Recenter mesh origin/pivot to geometry center or bottom */
export function applyMeshRecenterPivot(part: ModelingPart, mode: 'center' | 'bottom'): ModelingPart {
  const geo = deserializeGeometry(part);
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const off = new THREE.Vector3();
  box.getCenter(off);
  if (mode === 'bottom') off.y = box.min.y;
  const nextPositions = [...part.positions];
  for (let i = 0; i < nextPositions.length; i += 3) {
    nextPositions[i] = Number((nextPositions[i] - off.x).toFixed(4));
    nextPositions[i + 1] = Number((nextPositions[i + 1] - off.y).toFixed(4));
    nextPositions[i + 2] = Number((nextPositions[i + 2] - off.z).toFixed(4));
  }
  geo.dispose();
  return {
    ...part,
    positions: nextPositions,
    position: [
      Number((part.position[0] + off.x * part.scale[0]).toFixed(3)),
      Number((part.position[1] + off.y * part.scale[1]).toFixed(3)),
      Number((part.position[2] + off.z * part.scale[2]).toFixed(3)),
    ],
  };
}

/** Array Modifier: duplicate part N times along an offset */
export function applyMeshArrayModifier(part: ModelingPart, count: number, offset: Vec3): ModelingPart[] {
  const copies: ModelingPart[] = [];
  for (let i = 1; i <= count; i++) {
    copies.push({
      ...JSON.parse(JSON.stringify(part)),
      id: makeId('mp'),
      name: `${part.name} #${i + 1}`,
      position: [
        Number((part.position[0] + offset[0] * i).toFixed(3)),
        Number((part.position[1] + offset[1] * i).toFixed(3)),
        Number((part.position[2] + offset[2] * i).toFixed(3)),
      ],
    });
  }
  return copies;
}

/** Sculpt Brush stroke applied directly to BufferGeometry in local space */
export function applySculptBrush(
  geo: THREE.BufferGeometry,
  localHit: THREE.Vector3,
  localNormal: THREE.Vector3,
  dragDelta: THREE.Vector3,
  brush: SculptBrushKind,
  radius: number,
  strength: number,
  symmetryX: boolean
): boolean {
  const pos = geo.getAttribute('position');
  geo.computeVertexNormals();
  const norm = geo.getAttribute('normal');
  const r2 = radius * radius;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  let modified = false;

  const hits: Array<{ pt: THREE.Vector3; nrm: THREE.Vector3; dlt: THREE.Vector3 }> = [
    { pt: localHit.clone(), nrm: localNormal.clone(), dlt: dragDelta.clone() },
  ];
  if (symmetryX && Math.abs(localHit.x) > 0.02) {
    hits.push({
      pt: new THREE.Vector3(-localHit.x, localHit.y, localHit.z),
      nrm: new THREE.Vector3(-localNormal.x, localNormal.y, localNormal.z),
      dlt: new THREE.Vector3(-dragDelta.x, dragDelta.y, dragDelta.z),
    });
  }

  const avgCenters: THREE.Vector3[] = hits.map(() => new THREE.Vector3());
  const avgCounts: number[] = hits.map(() => 0);
  if (brush === 'smooth' || brush === 'flatten') {
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      for (let hi = 0; hi < hits.length; hi++) {
        if (v.distanceToSquared(hits[hi].pt) < r2) {
          avgCenters[hi].add(v);
          avgCounts[hi]++;
        }
      }
    }
    for (let hi = 0; hi < hits.length; hi++) {
      if (avgCounts[hi] > 0) avgCenters[hi].divideScalar(avgCounts[hi]);
    }
  }

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    for (let hi = 0; hi < hits.length; hi++) {
      const h = hits[hi];
      const d2 = v.distanceToSquared(h.pt);
      if (d2 >= r2) continue;
      const dist = Math.sqrt(d2);
      const t = 1 - dist / radius;
      const falloff = t * t * (3 - 2 * t);
      const amt = falloff * strength;

      if (brush === 'grab') {
        v.addScaledVector(h.dlt, falloff * Math.min(1.4, strength * 3));
      } else if (brush === 'inflate') {
        n.fromBufferAttribute(norm, i);
        v.addScaledVector(n, amt * 0.14);
      } else if (brush === 'carve') {
        n.fromBufferAttribute(norm, i);
        v.addScaledVector(n, -amt * 0.14);
      } else if (brush === 'smooth') {
        v.lerp(avgCenters[hi], Math.min(0.85, amt * 0.55));
      } else if (brush === 'flatten') {
        const diff = v.clone().sub(avgCenters[hi]).dot(h.nrm);
        v.addScaledVector(h.nrm, -diff * Math.min(0.9, amt * 0.6));
      } else if (brush === 'pinch') {
        v.lerp(h.pt, Math.min(0.45, amt * 0.25));
      } else if (brush === 'crease') {
        n.fromBufferAttribute(norm, i);
        v.lerp(h.pt, Math.min(0.35, amt * 0.18));
        v.addScaledVector(n, -amt * amt * 0.14);
      } else if (brush === 'noise') {
        n.fromBufferAttribute(norm, i);
        const wave = Math.sin(v.x * 17 + v.y * 13) * Math.cos(v.z * 15);
        v.addScaledVector(n, wave * amt * 0.06);
      }
      modified = true;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  if (modified) {
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }
  return modified;
}

// ---------- Starter Templates ----------

export function createStarterModelingProject(
  templateId: 'blank' | 'anime_base' | 'r6_hero' | 'hair_pack' | 'sword_set'
): ModelingProject {
  const now = Date.now();
  if (templateId === 'blank') {
    return {
      id: makeId('mproj'),
      name: 'โมเดลใหม่ (Advance)',
      category: 'custom',
      rigPreset: 'r6_balanced',
      parts: [
        createModelingPart('box', { name: 'Base Cube', position: [0, 1.2, 0], color: '#38bdf8', boneId: 'torso', segBoost: 1 }),
      ],
      bones: createRigBones('r6_balanced'),
      groups: [],
      welds: [],
      wearable: { ...DEFAULT_WEARABLE },
      createdAt: now,
      updatedAt: now,
    };
  }
  if (templateId === 'anime_base') {
    const bones = createRigBones('r15_anime');
    const parts: ModelingPart[] = [
      createModelingPart('sphere', { name: 'Head (หัว)', position: [0, 2.28, 0], scale: [0.95, 1.0, 0.92], color: '#fde2c8', boneId: 'head', roughness: 0.68, segBoost: 1 }),
      createModelingPart('capsule', { name: 'Torso (ลำตัว)', position: [0, 1.56, 0], scale: [0.85, 0.92, 0.65], color: '#00a2ff', boneId: 'chest', roughness: 0.55 }),
      createModelingPart('cylinder', { name: 'Skirt (กระโปรง)', position: [0, 1.04, 0], scale: [1.18, 0.56, 0.98], color: '#1e293b', boneId: 'pelvis', roughness: 0.68 }),
      createModelingPart('capsule', { name: 'Arm L', position: [0.54, 1.52, 0], rotation: [0, 0, -0.22], scale: [0.36, 0.85, 0.36], color: '#fde2c8', boneId: 'upperArmL' }),
      createModelingPart('capsule', { name: 'Arm R', position: [-0.54, 1.52, 0], rotation: [0, 0, 0.22], scale: [0.36, 0.85, 0.36], color: '#fde2c8', boneId: 'upperArmR' }),
      createModelingPart('capsule', { name: 'Leg L', position: [0.18, 0.56, 0], scale: [0.42, 0.95, 0.42], color: '#fde2c8', boneId: 'upperLegL' }),
      createModelingPart('capsule', { name: 'Leg R', position: [-0.18, 0.56, 0], scale: [0.42, 0.95, 0.42], color: '#fde2c8', boneId: 'upperLegR' }),
      createModelingPart('hair_strand', { name: 'Hair Bangs C', position: [0, 2.52, 0.38], rotation: [-0.18, 0, 0], scale: [0.95, 0.52, 0.8], color: '#0f172a', boneId: 'head', doubleSide: true }),
      createModelingPart('hair_strand', { name: 'Hair Side L', position: [0.38, 2.48, 0.14], rotation: [0, 0.2, 0.12], scale: [0.85, 0.78, 0.8], color: '#0f172a', boneId: 'head', doubleSide: true }),
      createModelingPart('hair_strand', { name: 'Hair Side R', position: [-0.38, 2.48, 0.14], rotation: [0, -0.2, -0.12], scale: [0.85, 0.78, 0.8], color: '#0f172a', boneId: 'head', doubleSide: true }),
      createModelingPart('hair_strand', { name: 'Hair Back', position: [0, 2.46, -0.34], rotation: [0.22, 0, 0], scale: [1.85, 1.05, 1.1], color: '#1e293b', boneId: 'head', doubleSide: true }),
      createModelingPart('cat_ear', { name: 'Ear L', position: [0.28, 2.62, 0], rotation: [0, 0, -0.32], scale: [1, 1, 1], color: '#ff2a3c', boneId: 'head' }),
      createModelingPart('cat_ear', { name: 'Ear R', position: [-0.28, 2.62, 0], rotation: [0, 0, 0.32], scale: [1, 1, 1], color: '#ff2a3c', boneId: 'head' }),
    ];
    return {
      id: makeId('mproj'),
      name: 'Anime Base Character',
      category: 'character',
      rigPreset: 'r15_anime',
      parts: autoBindPartsToBones(parts, bones),
      bones,
      groups: [],
      welds: [],
      wearable: { ...DEFAULT_WEARABLE, slot: 'full_avatar', attachBoneId: 'root' },
      createdAt: now,
      updatedAt: now,
    };
  }
  if (templateId === 'hair_pack') {
    const bones = createRigBones('r6_balanced');
    const parts: ModelingPart[] = [
      createModelingPart('sphere', { name: 'Hair Cap', position: [0, 2.55, -0.04], scale: [1.05, 0.85, 1.05], color: '#00a2ff', boneId: 'head', segBoost: 1 }),
      createModelingPart('hair_strand', { name: 'Bang L', position: [0.22, 2.75, 0.42], rotation: [-0.1, 0.15, 0.15], scale: [0.9, 0.56, 0.9], color: '#38bdf8', boneId: 'head' }),
      createModelingPart('hair_strand', { name: 'Bang R', position: [-0.22, 2.75, 0.42], rotation: [-0.1, -0.15, -0.15], scale: [0.9, 0.56, 0.9], color: '#38bdf8', boneId: 'head' }),
      createModelingPart('hair_strand', { name: 'Long Back L', position: [0.28, 2.5, -0.45], rotation: [0.25, 0, 0.1], scale: [1.2, 1.15, 1.1], color: '#0284c7', boneId: 'head' }),
      createModelingPart('hair_strand', { name: 'Long Back R', position: [-0.28, 2.5, -0.45], rotation: [0.25, 0, -0.1], scale: [1.2, 1.15, 1.1], color: '#0284c7', boneId: 'head' }),
      createModelingPart('halo_ring', { name: 'Halo Accent', position: [0, 3.05, -0.06], scale: [0.9, 0.9, 0.9], color: '#f8fafc', emissive: '#00a2ff', emissiveIntensity: 0.9, boneId: 'head' }),
    ];
    return {
      id: makeId('mproj'),
      name: 'Styled Hair Accessory',
      category: 'hair',
      rigPreset: 'r6_balanced',
      parts: autoBindPartsToBones(parts, bones),
      bones,
      groups: [],
      welds: [],
      wearable: { enabled: true, slot: 'hair', attachBoneId: 'head', offset: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      createdAt: now,
      updatedAt: now,
    };
  }
  if (templateId === 'sword_set') {
    const bones = createRigBones('prop_single');
    const parts: ModelingPart[] = [
      createModelingPart('blade', { name: 'Plasma Blade', position: [0, 1.15, 0], scale: [1.15, 1.15, 1.15], color: '#00a2ff', metalness: 0.85, roughness: 0.18, emissive: '#00a2ff', emissiveIntensity: 0.35, boneId: 'handle' }),
      createModelingPart('torus', { name: 'Energy Guard', position: [0, 0.62, 0], rotation: [Math.PI * 0.5, 0, 0], scale: [0.55, 0.55, 0.4], color: '#ff2a3c', metalness: 0.6, roughness: 0.25, emissive: '#ff2a3c', emissiveIntensity: 0.45, boneId: 'handle' }),
    ];
    return {
      id: makeId('mproj'),
      name: 'KS Plasma Blade',
      category: 'weapon',
      rigPreset: 'prop_single',
      parts: autoBindPartsToBones(parts, bones),
      bones,
      groups: [],
      welds: [],
      wearable: { enabled: true, slot: 'hand', attachBoneId: 'rightArm', offset: [0, -0.5, 0.3], rotation: [90, 0, 0], scale: [0.85, 0.85, 0.85] },
      createdAt: now,
      updatedAt: now,
    };
  }
  const bones = createRigBones('r6_balanced');
  const parts: ModelingPart[] = [
    createModelingPart('box', { name: 'Head', position: [0, 2.48, 0], scale: [0.8, 0.8, 0.8], color: '#f5d0a9', boneId: 'head', segBoost: 1 }),
    createModelingPart('box', { name: 'Torso', position: [0, 1.5, 0], scale: [1.15, 1.15, 0.62], color: '#0f172a', boneId: 'torso', segBoost: 1 }),
    createModelingPart('box', { name: 'Left Arm', position: [0.82, 1.48, 0], scale: [0.52, 1.12, 0.52], color: '#00a2ff', boneId: 'leftArm' }),
    createModelingPart('box', { name: 'Right Arm', position: [-0.82, 1.48, 0], scale: [0.52, 1.12, 0.52], color: '#ff2a3c', boneId: 'rightArm' }),
    createModelingPart('box', { name: 'Left Leg', position: [0.27, 0.5, 0], scale: [0.52, 1.05, 0.52], color: '#1e293b', boneId: 'leftLeg' }),
    createModelingPart('box', { name: 'Right Leg', position: [-0.27, 0.5, 0], scale: [0.52, 1.05, 0.52], color: '#1e293b', boneId: 'rightLeg' }),
    createModelingPart('cape_plane', { name: 'Hero Cape', position: [0, 2.02, -0.32], scale: [1.05, 1.0, 1.0], color: '#ff2a3c', boneId: 'torso', doubleSide: true }),
    createModelingPart('armor_plate', { name: 'Shoulder Guard L', position: [0.82, 2.02, 0], rotation: [0, 0, -0.22], scale: [0.82, 0.65, 0.85], color: '#00a2ff', metalness: 0.72, roughness: 0.25, boneId: 'leftArm', doubleSide: true }),
    createModelingPart('armor_plate', { name: 'Shoulder Guard R', position: [-0.82, 2.02, 0], rotation: [0, 0, 0.22], scale: [0.82, 0.65, 0.85], color: '#ff2a3c', metalness: 0.72, roughness: 0.25, boneId: 'rightArm', doubleSide: true }),
  ];
  return {
    id: makeId('mproj'),
    name: 'R6 Cyber Hero + Cape',
    category: 'character',
    rigPreset: 'r6_balanced',
    parts: autoBindPartsToBones(parts, bones),
    bones,
    groups: [],
    welds: [],
    wearable: { ...DEFAULT_WEARABLE, slot: 'full_avatar', attachBoneId: 'root' },
    createdAt: now,
    updatedAt: now,
  };
}

// ---------- Exporters: Binary GLB (Weld & Rig aware), OBJ, and Project JSON ----------

export async function exportModelingProjectToGlb(project: ModelingProject): Promise<File> {
  const root = new THREE.Group();
  root.name = project.name || 'AdvanceModel';

  const boneNodeMap = new Map<string, THREE.Object3D>();
  for (const b of project.bones) {
    const node = new THREE.Object3D();
    node.name = b.name || b.id;
    node.position.set(...b.localPosition);
    node.rotation.set(b.restRotation[0], b.restRotation[1], b.restRotation[2], 'XYZ');
    boneNodeMap.set(b.id, node);
  }
  for (const b of project.bones) {
    const node = boneNodeMap.get(b.id)!;
    if (b.parentId && boneNodeMap.has(b.parentId)) {
      boneNodeMap.get(b.parentId)!.add(node);
    } else {
      root.add(node);
    }
  }

  root.updateMatrixWorld(true);
  const partsById = new Map<string, ModelingPart>();
  project.parts.forEach((p) => partsById.set(p.id, p));
  const weldsByPart = new Map<string, ModelingWeld>();
  (project.welds || []).forEach((w) => {
    if (w.enabled) weldsByPart.set(w.partId, w);
  });
  const poseMap = computeBonePoseTransforms(project.bones);

  const invBoneMat = new THREE.Matrix4();
  const partMat = new THREE.Matrix4();

  for (const part of project.parts) {
    if (!part.visible) continue;
    const evalPos = evaluateShapeKeysIntoPositions(part.positions, part.shapeKeys);
    const geo = deserializeGeometry({ ...part, positions: evalPos });
    let loadedMap: THREE.Texture | null = null;
    if (part.textureDataUrl) {
      const img = new Image();
      img.src = part.textureDataUrl;
      await new Promise<void>((resolve) => {
        if (img.complete) return resolve();
        img.onload = () => resolve();
        img.onerror = () => resolve();
      });
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      tex.needsUpdate = true;
      loadedMap = tex;
    }
    const mat = new THREE.MeshStandardMaterial({
      color: loadedMap ? '#ffffff' : part.material.color,
      map: loadedMap,
      roughness: part.material.roughness,
      metalness: part.material.metalness,
      emissive: part.material.emissive || '#000000',
      emissiveIntensity: part.material.emissiveIntensity || 0,
      flatShading: !part.smoothShaded,
      side: part.material.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      transparent: (part.material.opacity ?? 1) < 0.99,
      opacity: part.material.opacity ?? 1,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = part.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const resolved = resolvePartWorldTransform(part, partsById, weldsByPart, poseMap, false);
    const weld = weldsByPart.get(part.id);
    const targetBoneId = weld?.targetType === 'bone' ? weld.targetId : part.boneId;
    const targetBone = boneNodeMap.get(targetBoneId);
    if (targetBone) {
      partMat.compose(resolved.pos, resolved.quat, new THREE.Vector3(...part.scale));
      invBoneMat.copy(targetBone.matrixWorld).invert().multiply(partMat);
      invBoneMat.decompose(mesh.position, mesh.quaternion, mesh.scale);
      targetBone.add(mesh);
    } else {
      mesh.position.copy(resolved.pos);
      mesh.quaternion.copy(resolved.quat);
      mesh.scale.set(...part.scale);
      root.add(mesh);
    }
  }

  const exporter = new GLTFExporter();
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      root,
      (res) => {
        if (res instanceof ArrayBuffer) resolve(res);
        else resolve(new TextEncoder().encode(JSON.stringify(res)).buffer);
      },
      (err) => reject(err),
      { binary: true }
    );
  });

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mm) => mm.dispose());
    }
  });

  const safeName = project.name.replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_').slice(0, 36) || 'advance_model';
  return new File([buffer], `${safeName}.glb`, { type: 'model/gltf-binary' });
}

export function exportModelingProjectToObj(project: ModelingProject): File {
  const partsById = new Map<string, ModelingPart>();
  project.parts.forEach((p) => partsById.set(p.id, p));
  const weldsByPart = new Map<string, ModelingWeld>();
  (project.welds || []).forEach((w) => {
    if (w.enabled) weldsByPart.set(w.partId, w);
  });
  const poseMap = computeBonePoseTransforms(project.bones);

  const lines: string[] = [`# Exported from KoraBox Advance Modeling`, `# Model: ${project.name}`];
  let vOffset = 1;
  const v = new THREE.Vector3();

  for (const part of project.parts) {
    if (!part.visible) continue;
    lines.push(`o ${part.name.replace(/\s+/g, '_')}`);
    const tf = resolvePartWorldTransform(part, partsById, weldsByPart, poseMap, false);
    const mat4 = new THREE.Matrix4().compose(tf.pos, tf.quat, new THREE.Vector3(...part.scale));
    const count = Math.floor(part.positions.length / 3);
    for (let i = 0; i < count; i++) {
      v.set(part.positions[i * 3], part.positions[i * 3 + 1], part.positions[i * 3 + 2]).applyMatrix4(mat4);
      lines.push(`v ${v.x.toFixed(4)} ${v.y.toFixed(4)} ${v.z.toFixed(4)}`);
    }
    if (part.indices && part.indices.length > 0) {
      for (let i = 0; i < part.indices.length; i += 3) {
        lines.push(`f ${part.indices[i] + vOffset} ${part.indices[i + 1] + vOffset} ${part.indices[i + 2] + vOffset}`);
      }
    } else {
      for (let i = 0; i < count; i += 3) {
        lines.push(`f ${i + vOffset} ${i + 1 + vOffset} ${i + 2 + vOffset}`);
      }
    }
    vOffset += count;
  }

  const safeName = project.name.replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_').slice(0, 36) || 'advance_model';
  return new File([lines.join('\n')], `${safeName}.obj`, { type: 'text/plain;charset=utf-8' });
}

export function exportModelingProjectToJson(project: ModelingProject): File {
  const safeName = project.name.replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_').slice(0, 36) || 'advance_model';
  const payload = JSON.stringify({ format: 'korabox_advance_model_v2', project }, null, 2);
  return new File([payload], `${safeName}.koramodel.json`, { type: 'application/json' });
}

export function parseModelingProjectJson(raw: string): ModelingProject | null {
  try {
    const parsed = JSON.parse(raw);
    const candidate = parsed?.project || parsed;
    if (candidate && Array.isArray(candidate.parts) && Array.isArray(candidate.bones)) {
      return {
        ...candidate,
        id: candidate.id || makeId('mproj'),
        groups: Array.isArray(candidate.groups) ? candidate.groups : [],
        welds: Array.isArray(candidate.welds) ? candidate.welds : [],
        updatedAt: Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

/** Convert ModelingProject into a Wearable StudioOutfitPartSpec[] bundle for Avatar Wardrobe */
export function modelingProjectToWearableParts(project: ModelingProject): StudioOutfitPartSpec[] {
  const worldBones = computeBoneWorldPositions(project.bones);
  const validShape = (p: ModelingPrimitiveKind): StudioOutfitPartSpec['shape'] => {
    if (p === 'sphere' || p === 'icosphere' || p === 'hair_strand' || p === 'halo_ring') return 'sphere';
    if (p === 'cylinder' || p === 'capsule' || p === 'pipe') return 'cylinder';
    if (p === 'wedge' || p === 'blade' || p === 'cone' || p === 'cat_ear' || p === 'horn' || p === 'pyramid' || p === 'crystal') return 'wedge';
    return 'block';
  };
  return project.parts.filter((p) => p.visible).map((p) => {
    const bp = worldBones.get(p.boneId) || new THREE.Vector3(0, 1.5, 0);
    return {
      shape: validShape(p.primitive),
      color: p.material.color,
      position: [
        Number((p.position[0] - bp.x + project.wearable.offset[0]).toFixed(3)),
        Number((p.position[1] - bp.y + project.wearable.offset[1]).toFixed(3)),
        Number((p.position[2] - bp.z + project.wearable.offset[2]).toFixed(3)),
      ],
      rotation: [
        Number((THREE.MathUtils.radToDeg(p.rotation[0]) + project.wearable.rotation[0]).toFixed(1)),
        Number((THREE.MathUtils.radToDeg(p.rotation[1]) + project.wearable.rotation[1]).toFixed(1)),
        Number((THREE.MathUtils.radToDeg(p.rotation[2]) + project.wearable.rotation[2]).toFixed(1)),
      ],
      scale: [
        Number(Math.max(0.08, p.scale[0] * project.wearable.scale[0]).toFixed(3)),
        Number(Math.max(0.08, p.scale[1] * project.wearable.scale[1]).toFixed(3)),
        Number(Math.max(0.08, p.scale[2] * project.wearable.scale[2]).toFixed(3)),
      ],
      roughness: p.material.roughness,
      metalness: p.material.metalness,
      emissive: p.material.emissive,
      emissiveIntensity: p.material.emissiveIntensity,
    };
  });
}

/** Build a SceneObject ready to drop into the Main Studio */
export function buildStudioSceneObjectFromAsset(
  project: ModelingProject,
  assetId: string,
  spawnPos: Vec3 = [0, 0, -4]
): SceneObject {
  const firstMat = project.parts[0]?.material;
  return {
    id: `model_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: project.name.slice(0, 42) || 'Advance Model',
    type: 'model',
    position: spawnPos,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    material: {
      color: firstMat?.color || '#ffffff',
      roughness: firstMat?.roughness ?? 0.55,
      metalness: firstMat?.metalness ?? 0.08,
      opacity: firstMat?.opacity ?? 1,
    },
    anchored: true,
    collidable: project.category !== 'hair' && project.category !== 'accessory',
    visible: true,
    locked: false,
    castShadow: true,
    customModelAssetId: assetId,
    customModelFormat: 'glb',
  };
}
