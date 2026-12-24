import * as THREE from 'three';
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg';
import {
  createArchGeometry,
  createConeGeometry,
  createCornerWedgeGeometry,
  createStairsGeometry,
  createTorusGeometry,
  createTrussGeometry,
  createWedgeGeometry,
} from './proceduralAssets.ts';
import type { CsgPartSnapshot, PrimitiveShapeType, SceneObject, Vec3 } from './types.ts';

const CSG_SUPPORTED_TYPES = new Set<string>([
  'block',
  'sphere',
  'cylinder',
  'wedge',
  'corner_wedge',
  'cone',
  'torus',
  'arch',
  'stairs',
  'truss',
]);

export function isCsgSupportedObject(obj: SceneObject): boolean {
  return (CSG_SUPPORTED_TYPES.has(obj.type) || Boolean(obj.csgRecipe)) && !obj.humanoid?.enabled;
}

export function isPrimitiveShapeType(type: string): type is PrimitiveShapeType {
  return CSG_SUPPORTED_TYPES.has(type);
}

function buildUnitGeometry(type: SceneObject['type'] | PrimitiveShapeType): THREE.BufferGeometry {
  let geo: THREE.BufferGeometry;
  if (type === 'sphere') {
    geo = new THREE.SphereGeometry(0.5, 16, 12);
  } else if (type === 'cylinder') {
    geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 18);
  } else if (type === 'wedge') {
    geo = createWedgeGeometry();
  } else if (type === 'corner_wedge') {
    geo = createCornerWedgeGeometry();
  } else if (type === 'cone') {
    geo = createConeGeometry();
  } else if (type === 'torus') {
    geo = createTorusGeometry();
  } else if (type === 'arch') {
    geo = createArchGeometry();
  } else if (type === 'stairs') {
    geo = createStairsGeometry();
  } else if (type === 'truss') {
    geo = createTrussGeometry();
  } else {
    geo = new THREE.BoxGeometry(1, 1, 1);
  }
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (nonIdx !== geo) geo.dispose();
  if (!nonIdx.getAttribute('normal')) {
    nonIdx.computeVertexNormals();
  }
  if (!nonIdx.getAttribute('uv')) {
    const count = nonIdx.getAttribute('position').count;
    nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return nonIdx;
}

function computeMatrix(position: Vec3, rotation: Vec3, scale: Vec3): THREE.Matrix4 {
  const pos = new THREE.Vector3(position[0], position[1], position[2]);
  const euler = new THREE.Euler(rotation[0], rotation[1], rotation[2]);
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const scl = new THREE.Vector3(
    Math.max(0.05, Math.abs(scale[0])),
    Math.max(0.05, Math.abs(scale[1])),
    Math.max(0.05, Math.abs(scale[2]))
  );
  return new THREE.Matrix4().compose(pos, quat, scl);
}

function computeObjectMatrix(obj: SceneObject): THREE.Matrix4 {
  return computeMatrix(obj.position, obj.rotation, obj.scale);
}

function getApproxObjectRadius(obj: SceneObject): number {
  if (obj.csgRecipe && obj.csgRecipe.parts.length > 0) {
    let maxR = Math.hypot(obj.scale[0], obj.scale[1], obj.scale[2]) * 0.52;
    const maxScale = Math.max(Math.abs(obj.scale[0]), Math.abs(obj.scale[1]), Math.abs(obj.scale[2]));
    for (const p of obj.csgRecipe.parts) {
      const distFromOrigin = Math.hypot(p.position[0], p.position[1], p.position[2]) * maxScale;
      const partR = Math.hypot(p.scale[0], p.scale[1], p.scale[2]) * 0.55 * maxScale;
      maxR = Math.max(maxR, distFromOrigin + partR);
    }
    return maxR;
  }
  return Math.hypot(obj.scale[0], obj.scale[1], obj.scale[2]) * 0.52;
}

/**
 * Fast bounding-sphere overlap pre-check so CSG only runs when a Negate part actually overlaps a target.
 */
export function objectsMayOverlap(a: SceneObject, b: SceneObject): boolean {
  const rA = getApproxObjectRadius(a);
  const rB = getApproxObjectRadius(b);
  const dx = a.position[0] - b.position[0];
  const dy = a.position[1] - b.position[1];
  const dz = a.position[2] - b.position[2];
  return dx * dx + dy * dy + dz * dz <= (rA + rB) * (rA + rB);
}

/**
 * Returns all active Negate cutter objects that apply to the given solid target object.
 */
export function getCuttersForTarget(target: SceneObject, allObjects: SceneObject[]): SceneObject[] {
  if (!isCsgSupportedObject(target) || target.negate) return [];
  const result: SceneObject[] = [];

  for (const cand of allObjects) {
    if (!cand.negate || !cand.visible || cand.id === target.id || !isCsgSupportedObject(cand)) {
      continue;
    }
    const explicitTargets = cand.cutTargetIds;
    if (explicitTargets && explicitTargets.length > 0) {
      if (!explicitTargets.includes(target.id)) continue;
    } else if (target.id === 'baseplate_main') {
      continue;
    }
    if (objectsMayOverlap(target, cand)) {
      result.push(cand);
    }
  }
  return result;
}

const sharedEvaluator = new Evaluator();
sharedEvaluator.useGroups = false;
sharedEvaluator.attributes = ['position', 'normal', 'uv'];

/**
 * Performs real 3D Boolean subtraction (CSG) in target's local coordinate space
 * so transforms, selection gizmos, and materials remain seamless.
 */
export function buildSubtractedGeometry(
  target: SceneObject,
  cutters: SceneObject[]
): THREE.BufferGeometry | null {
  if (cutters.length === 0 || !isCsgSupportedObject(target)) return null;

  const tempGeos: THREE.BufferGeometry[] = [];
  try {
    const targetGeo = buildUnitGeometry(target.type);
    tempGeos.push(targetGeo);

    const targetWorld = computeObjectMatrix(target);
    const targetInv = targetWorld.clone().invert();

    let resultBrush = new Brush(targetGeo);
    resultBrush.updateMatrixWorld();

    const safeCutters = cutters.slice(0, 8);
    for (const cutter of safeCutters) {
      const cutterGeo = buildUnitGeometry(cutter.type);
      tempGeos.push(cutterGeo);

      const cutterWorld = computeObjectMatrix(cutter);
      const relative = targetInv.clone().multiply(cutterWorld);

      const cutterBrush = new Brush(cutterGeo);
      cutterBrush.applyMatrix4(relative);
      cutterBrush.updateMatrixWorld();

      const nextBrush = sharedEvaluator.evaluate(resultBrush, cutterBrush, SUBTRACTION);
      if (resultBrush.geometry !== targetGeo) {
        resultBrush.geometry.dispose();
      }
      resultBrush = nextBrush;
    }

    const finalGeo = resultBrush.geometry;
    finalGeo.computeVertexNormals();
    finalGeo.computeBoundingBox();
    finalGeo.computeBoundingSphere();

    for (const g of tempGeos) {
      if (g !== finalGeo) g.dispose();
    }
    return finalGeo;
  } catch {
    for (const g of tempGeos) {
      g.dispose();
    }
    return null;
  }
}

/**
 * Evaluates a saved Union / Intersect CSG Recipe into normalized unit geometry (fitting target's [-0.5, 0.5]^3 box),
 * plus any live overlapping negate cutters.
 */
export function buildCsgRecipeGeometry(
  target: SceneObject,
  extraCutters?: SceneObject[]
): THREE.BufferGeometry | null {
  const recipe = target.csgRecipe;
  if (!recipe || recipe.parts.length === 0) return null;

  const tempGeos: THREE.BufferGeometry[] = [];
  try {
    const ordered = [
      ...recipe.parts.filter((p) => !p.negate),
      ...recipe.parts.filter((p) => p.negate),
    ];
    if (ordered.length === 0) return null;

    const first = ordered[0];
    const firstGeo = buildUnitGeometry(first.type);
    tempGeos.push(firstGeo);
    let resultBrush = new Brush(firstGeo);
    resultBrush.applyMatrix4(computeMatrix(first.position, first.rotation, first.scale));
    resultBrush.updateMatrixWorld();

    for (let i = 1; i < Math.min(ordered.length, 24); i += 1) {
      const part = ordered[i];
      const partGeo = buildUnitGeometry(part.type);
      tempGeos.push(partGeo);
      const brush = new Brush(partGeo);
      brush.applyMatrix4(computeMatrix(part.position, part.rotation, part.scale));
      brush.updateMatrixWorld();

      const csgOp = part.negate
        ? SUBTRACTION
        : recipe.operation === 'intersect'
        ? INTERSECTION
        : ADDITION;
      const nextBrush = sharedEvaluator.evaluate(resultBrush, brush, csgOp);
      if (resultBrush.geometry !== firstGeo) {
        resultBrush.geometry.dispose();
      }
      resultBrush = nextBrush;
    }

    if (extraCutters && extraCutters.length > 0) {
      const targetWorld = computeObjectMatrix(target);
      const targetInv = targetWorld.clone().invert();
      for (const cutter of extraCutters.slice(0, 8)) {
        const cGeo = buildUnitGeometry(cutter.type);
        tempGeos.push(cGeo);
        const rel = targetInv.clone().multiply(computeObjectMatrix(cutter));
        const cBrush = new Brush(cGeo);
        cBrush.applyMatrix4(rel);
        cBrush.updateMatrixWorld();
        const nextBrush = sharedEvaluator.evaluate(resultBrush, cBrush, SUBTRACTION);
        resultBrush.geometry.dispose();
        resultBrush = nextBrush;
      }
    }

    const finalGeo = resultBrush.geometry;
    finalGeo.computeVertexNormals();
    finalGeo.computeBoundingBox();
    finalGeo.computeBoundingSphere();

    for (const g of tempGeos) {
      if (g !== finalGeo) g.dispose();
    }
    return finalGeo;
  } catch {
    for (const g of tempGeos) {
      g.dispose();
    }
    return null;
  }
}

function flattenObjectSnapshots(obj: SceneObject): CsgPartSnapshot[] {
  if (obj.csgRecipe && obj.csgRecipe.parts.length > 0) {
    const parentMat = computeObjectMatrix(obj);
    const out: CsgPartSnapshot[] = [];
    for (const child of obj.csgRecipe.parts) {
      const localMat = computeMatrix(child.position, child.rotation, child.scale);
      const worldMat = parentMat.clone().multiply(localMat);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      worldMat.decompose(pos, quat, scl);
      const euler = new THREE.Euler().setFromQuaternion(quat);
      out.push({
        ...child,
        position: [Number(pos.x.toFixed(3)), Number(pos.y.toFixed(3)), Number(pos.z.toFixed(3))],
        rotation: [Number(euler.x.toFixed(4)), Number(euler.y.toFixed(4)), Number(euler.z.toFixed(4))],
        scale: [
          Math.max(0.05, Number(scl.x.toFixed(3))),
          Math.max(0.05, Number(scl.y.toFixed(3))),
          Math.max(0.05, Number(scl.z.toFixed(3))),
        ],
      });
    }
    return out;
  }

  const pType: PrimitiveShapeType = isPrimitiveShapeType(obj.type) ? obj.type : 'block';
  return [
    {
      type: pType,
      position: [...obj.position],
      rotation: [...obj.rotation],
      scale: [...obj.scale],
      color: obj.material.color,
      roughness: obj.material.roughness,
      metalness: obj.material.metalness,
      opacity: obj.material.opacity,
      negate: Boolean(obj.negate),
      bevelRadius: obj.bevelRadius,
    },
  ];
}

/**
 * Combines 2+ selected primitive or CSG parts into a permanent Roblox-style Union or Intersect object.
 */
export function createCsgCombinedObject(
  selected: SceneObject[],
  operation: 'union' | 'intersect',
  newId: string
): SceneObject | null {
  const valid = selected.filter((o) => isCsgSupportedObject(o));
  if (valid.length < 2) return null;

  const worldSnapshots = valid.flatMap(flattenObjectSnapshots);
  const solids = worldSnapshots.filter((p) => !p.negate);
  if (solids.length === 0) return null;

  // Compute bounding box center of solid parts
  const box = new THREE.Box3();
  const unitCorners = [
    new THREE.Vector3(-0.5, -0.5, -0.5),
    new THREE.Vector3(0.5, -0.5, -0.5),
    new THREE.Vector3(-0.5, 0.5, -0.5),
    new THREE.Vector3(0.5, 0.5, -0.5),
    new THREE.Vector3(-0.5, -0.5, 0.5),
    new THREE.Vector3(0.5, -0.5, 0.5),
    new THREE.Vector3(-0.5, 0.5, 0.5),
    new THREE.Vector3(0.5, 0.5, 0.5),
  ];

  for (const part of solids) {
    const m = computeMatrix(part.position, part.rotation, part.scale);
    for (const c of unitCorners) {
      box.expandByPoint(c.clone().applyMatrix4(m));
    }
  }

  const center = box.getCenter(new THREE.Vector3());
  const localParts: CsgPartSnapshot[] = worldSnapshots.map((p) => ({
    ...p,
    position: [
      Number((p.position[0] - center.x).toFixed(3)),
      Number((p.position[1] - center.y).toFixed(3)),
      Number((p.position[2] - center.z).toFixed(3)),
    ],
  }));

  const primary = valid.find((o) => !o.negate) || valid[0];
  return {
    id: newId,
    name: operation === 'intersect' ? `Intersect_${primary.name}` : `Union_${primary.name}`,
    type: 'block',
    position: [
      Number(center.x.toFixed(2)),
      Number(center.y.toFixed(2)),
      Number(center.z.toFixed(2)),
    ],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    material: { ...primary.material },
    anchored: valid.every((o) => o.anchored),
    collidable: valid.some((o) => o.collidable),
    visible: true,
    locked: false,
    castShadow: primary.castShadow !== false,
    textureId: primary.textureId,
    textureRepeat: primary.textureRepeat,
    csgRecipe: {
      operation,
      parts: localParts,
    },
  };
}

/**
 * Separates a Union / Intersect CSG object back into individual world-space SceneObjects.
 */
export function separateCsgObject(
  obj: SceneObject,
  makeId: (prefix: string) => string
): SceneObject[] | null {
  if (!obj.csgRecipe || obj.csgRecipe.parts.length === 0) return null;
  const snapshots = flattenObjectSnapshots(obj);
  return snapshots.map((part, idx) => ({
    id: makeId(part.type),
    name: `${part.type.charAt(0).toUpperCase() + part.type.slice(1)}_${idx + 1}`,
    type: part.type,
    position: [
      Number(part.position[0].toFixed(2)),
      Number(part.position[1].toFixed(2)),
      Number(part.position[2].toFixed(2)),
    ],
    rotation: [
      Number(part.rotation[0].toFixed(3)),
      Number(part.rotation[1].toFixed(3)),
      Number(part.rotation[2].toFixed(3)),
    ],
    scale: [
      Math.max(0.1, Number(part.scale[0].toFixed(2))),
      Math.max(0.1, Number(part.scale[1].toFixed(2))),
      Math.max(0.1, Number(part.scale[2].toFixed(2))),
    ],
    material: {
      color: part.color,
      roughness: part.roughness,
      metalness: part.metalness,
      opacity: part.opacity,
    },
    anchored: obj.anchored,
    collidable: obj.collidable,
    visible: true,
    locked: false,
    castShadow: obj.castShadow !== false,
    negate: Boolean(part.negate),
    bevelRadius: part.bevelRadius,
  }));
}
