import * as THREE from 'three';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import { createWedgeGeometry } from './proceduralAssets.ts';
import type { SceneObject } from './types.ts';

const CSG_SUPPORTED_TYPES = new Set(['block', 'sphere', 'cylinder', 'wedge']);

export function isCsgSupportedObject(obj: SceneObject): boolean {
  return CSG_SUPPORTED_TYPES.has(obj.type) && !obj.humanoid?.enabled;
}

function buildUnitGeometry(type: SceneObject['type']): THREE.BufferGeometry {
  let geo: THREE.BufferGeometry;
  if (type === 'sphere') {
    geo = new THREE.SphereGeometry(0.5, 16, 12);
  } else if (type === 'cylinder') {
    geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
  } else if (type === 'wedge') {
    geo = createWedgeGeometry();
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

function computeObjectMatrix(obj: SceneObject): THREE.Matrix4 {
  const pos = new THREE.Vector3(obj.position[0], obj.position[1], obj.position[2]);
  const euler = new THREE.Euler(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const scale = new THREE.Vector3(
    Math.max(0.05, obj.scale[0]),
    Math.max(0.05, obj.scale[1]),
    Math.max(0.05, obj.scale[2])
  );
  return new THREE.Matrix4().compose(pos, quat, scale);
}

/**
 * Fast bounding-sphere overlap pre-check so CSG only runs when a Negate part actually overlaps a target.
 */
export function objectsMayOverlap(a: SceneObject, b: SceneObject): boolean {
  const rA = Math.hypot(a.scale[0], a.scale[1], a.scale[2]) * 0.52;
  const rB = Math.hypot(b.scale[0], b.scale[1], b.scale[2]) * 0.52;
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
      // Never auto-carve the main baseplate unless explicitly selected by the creator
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

    // Dispose temp cutter geometries (do not dispose finalGeo)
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
