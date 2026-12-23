import * as THREE from 'three';
import type { SceneObject } from './types.ts';

export interface CachedCsgPartCollider {
  collider: CachedCollider;
  negate: boolean;
}

export interface CachedCollider {
  obj: SceneObject;
  worldMatrix: THREE.Matrix4;
  invMatrix: THREE.Matrix4;
  /** World-space bounding sphere center & radius for fast broad-phase rejection */
  center: THREE.Vector3;
  radius: number;
  /** Non-uniform scale clamped >= 0.05 */
  scale: THREE.Vector3;
  /** Cached active negate cutters that carve this object */
  cutters: CachedCollider[];
  /** Optional CSG Union/Intersect child colliders evaluated in world space */
  csgParts?: CachedCsgPartCollider[];
  csgOperation?: 'union' | 'intersect';
}

const _tmpLocal = new THREE.Vector3();
const _tmpWorld = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpNormal = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();
const _tmpPos = new THREE.Vector3();
const _tmpClosestLocal = new THREE.Vector3();
const _tmpChildMat = new THREE.Matrix4();
const _tmpWorldChildMat = new THREE.Matrix4();
const _tmpChildPos = new THREE.Vector3();
const _tmpChildQuat = new THREE.Quaternion();
const _tmpChildEuler = new THREE.Euler();
const _tmpChildScale = new THREE.Vector3();

// Precomputed 8-direction ring on XZ plane (plus center at index 0 is handled separately)
const RING_DIRS: ReadonlyArray<[number, number]> = [
  [1, 0],
  [0.7071, 0.7071],
  [0, 1],
  [-0.7071, 0.7071],
  [-1, 0],
  [-0.7071, -0.7071],
  [0, -1],
  [0.7071, -0.7071],
];

// Precomputed 12-point perimeter of a unit rectangle [-1, 1] x [-1, 1] for the rectangular head hitbox
const RECT_PERIMETER_DIRS: ReadonlyArray<[number, number]> = [
  [1, 1],
  [1, 0.33],
  [1, -0.33],
  [1, -1],
  [0.33, -1],
  [-0.33, -1],
  [-1, -1],
  [-1, -0.33],
  [-1, 0.33],
  [-1, 1],
  [-0.33, 1],
  [0.33, 1],
];

const SUPPORTED_EXACT_SHAPES = new Set([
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
  'prop_tree',
  'model',
]);

/**
 * Builds a precomputed collider descriptor (matrices + broad-phase sphere) for a scene object.
 */
export function buildCachedCollider(
  obj: SceneObject,
  cutters: SceneObject[] = []
): CachedCollider {
  _tmpPos.set(obj.position[0], obj.position[1], obj.position[2]);
  _tmpEuler.set(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
  _tmpQuat.setFromEuler(_tmpEuler);
  _tmpScale.set(
    Math.max(0.05, Math.abs(obj.scale[0])),
    Math.max(0.05, Math.abs(obj.scale[1])),
    Math.max(0.05, Math.abs(obj.scale[2]))
  );
  const worldMatrix = new THREE.Matrix4().compose(_tmpPos, _tmpQuat, _tmpScale);
  const invMatrix = worldMatrix.clone().invert();

  const center = _tmpPos.clone();
  let radius = Math.hypot(_tmpScale.x, _tmpScale.y, _tmpScale.z) * 0.55;
  if (obj.type === 'spawn') {
    center.y += _tmpScale.y * 0.4;
  } else if (obj.type === 'prop_tree') {
    center.y += _tmpScale.y * 2.5;
    radius = Math.max(_tmpScale.x, _tmpScale.z) * 1.6 + _tmpScale.y * 3.0;
  }

  let csgParts: CachedCsgPartCollider[] | undefined;
  let csgOperation: 'union' | 'intersect' | undefined;

  if (obj.csgRecipe && obj.csgRecipe.parts.length > 0) {
    csgOperation = obj.csgRecipe.operation;
    csgParts = [];
    for (let i = 0; i < obj.csgRecipe.parts.length; i += 1) {
      const part = obj.csgRecipe.parts[i];
      _tmpChildPos.set(part.position[0], part.position[1], part.position[2]);
      _tmpChildEuler.set(part.rotation[0], part.rotation[1], part.rotation[2]);
      _tmpChildQuat.setFromEuler(_tmpChildEuler);
      _tmpChildScale.set(
        Math.max(0.05, Math.abs(part.scale[0])),
        Math.max(0.05, Math.abs(part.scale[1])),
        Math.max(0.05, Math.abs(part.scale[2]))
      );
      _tmpChildMat.compose(_tmpChildPos, _tmpChildQuat, _tmpChildScale);
      _tmpWorldChildMat.copy(worldMatrix).multiply(_tmpChildMat);
      _tmpWorldChildMat.decompose(_tmpChildPos, _tmpChildQuat, _tmpChildScale);
      _tmpChildEuler.setFromQuaternion(_tmpChildQuat);

      const childObj: SceneObject = {
        ...obj,
        id: `${obj.id}_csg_${i}`,
        type: part.type,
        position: [_tmpChildPos.x, _tmpChildPos.y, _tmpChildPos.z],
        rotation: [_tmpChildEuler.x, _tmpChildEuler.y, _tmpChildEuler.z],
        scale: [_tmpChildScale.x, _tmpChildScale.y, _tmpChildScale.z],
        negate: Boolean(part.negate),
        csgRecipe: undefined,
      };
      const childCollider = buildCachedCollider(childObj, []);
      csgParts.push({
        collider: childCollider,
        negate: Boolean(part.negate),
      });
      if (!part.negate) {
        const distToCenter = center.distanceTo(childCollider.center);
        radius = Math.max(radius, distToCenter + childCollider.radius);
      }
    }
  }

  return {
    obj,
    worldMatrix,
    invMatrix,
    center,
    radius,
    scale: _tmpScale.clone(),
    cutters: cutters.map((c) => buildCachedCollider(c, [])),
    csgParts,
    csgOperation,
  };
}

export function isWideLowStepCandidate(
  col: CachedCollider,
  feetPos: THREE.Vector3,
  yaw: number,
  avatarScale: number,
  maxStepHeight: number
): boolean {
  if (col.obj.type === 'prop_tree' || col.obj.type === 'spawn') return false;

  const e = col.worldMatrix.elements;
  const halfHeight = (Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9])) * 0.5;
  const topY = col.center.y + halfHeight;
  const stepHeight = topY - feetPos.y;
  if (stepHeight <= 0.02 || stepHeight > maxStepHeight + 0.02) return false;

  const lateralX = Math.cos(yaw);
  const lateralZ = -Math.sin(yaw);
  const halfWidth =
    0.5 *
    (Math.abs(lateralX * e[0] + lateralZ * e[2]) +
      Math.abs(lateralX * e[4] + lateralZ * e[6]) +
      Math.abs(lateralX * e[8] + lateralZ * e[10]));
  const lateralOffset =
    (col.center.x - feetPos.x) * lateralX + (col.center.z - feetPos.z) * lateralZ;
  const armSpanHalf = 0.92 * Math.max(0.25, avatarScale);

  return lateralOffset - halfWidth <= -armSpanHalf && lateralOffset + halfWidth >= armSpanHalf;
}

/**
 * Translates a CachedCollider (and any nested cutters / CSG parts) to a new world position
 * without mutating the source SceneObject definition. Also updates the Three.js Group transform.
 */
export function syncDynamicColliderTransform(
  col: CachedCollider,
  worldPos: THREE.Vector3,
  meshGroup?: THREE.Object3D
): void {
  const dx = worldPos.x - col.worldMatrix.elements[12];
  const dy = worldPos.y - col.worldMatrix.elements[13];
  const dz = worldPos.z - col.worldMatrix.elements[14];

  if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1e-7) {
    col.center.x += dx;
    col.center.y += dy;
    col.center.z += dz;
    col.worldMatrix.elements[12] += dx;
    col.worldMatrix.elements[13] += dy;
    col.worldMatrix.elements[14] += dz;
    col.invMatrix.copy(col.worldMatrix).invert();

    for (let i = 0; i < col.cutters.length; i += 1) {
      const c = col.cutters[i];
      _tmpPos.set(
        c.worldMatrix.elements[12] + dx,
        c.worldMatrix.elements[13] + dy,
        c.worldMatrix.elements[14] + dz
      );
      syncDynamicColliderTransform(c, _tmpPos);
    }
    if (col.csgParts) {
      for (let i = 0; i < col.csgParts.length; i += 1) {
        const p = col.csgParts[i].collider;
        _tmpPos.set(
          p.worldMatrix.elements[12] + dx,
          p.worldMatrix.elements[13] + dy,
          p.worldMatrix.elements[14] + dz
        );
        syncDynamicColliderTransform(p, _tmpPos);
      }
    }
  }

  if (meshGroup) {
    meshGroup.position.copy(worldPos);
    meshGroup.updateMatrixWorld(true);
  }
}

/**
 * Returns true if a world-space point lies strictly inside the primitive shape volume
 * defined by the collider's exact position, rotation, and scale.
 * Matches procedural geometry in proceduralAssets.ts (including wedge, corner_wedge, cone, torus, arch, stairs).
 */
export function isPointInsideColliderShape(
  worldPt: THREE.Vector3,
  col: CachedCollider,
  margin = 0
): boolean {
  if (col.csgParts && col.csgParts.length > 0) {
    const isIntersect = col.csgOperation === 'intersect';
    let insideSolid = isIntersect;
    let solidCount = 0;

    for (let i = 0; i < col.csgParts.length; i += 1) {
      const part = col.csgParts[i];
      if (part.negate) {
        if (isPointInsideColliderShape(worldPt, part.collider, 0.015)) {
          return false;
        }
      } else {
        solidCount += 1;
        const hit = isPointInsideColliderShape(worldPt, part.collider, margin);
        if (isIntersect) {
          if (!hit) return false;
        } else if (hit) {
          insideSolid = true;
        }
      }
    }
    return solidCount > 0 && insideSolid;
  }

  const type = col.obj.type;

  // Tree uses a world-space trunk cylinder so players can walk smoothly under foliage
  if (type === 'prop_tree') {
    const bx = col.worldMatrix.elements[12];
    const by = col.worldMatrix.elements[13];
    const bz = col.worldMatrix.elements[14];
    const sy = col.scale.y;
    const trunkR = Math.max(col.scale.x, col.scale.z) * 0.36 + margin;
    const dx = worldPt.x - bx;
    const dz = worldPt.z - bz;
    if (worldPt.y < by - margin || worldPt.y > by + sy * 3.4 + margin) return false;
    return dx * dx + dz * dz <= trunkR * trunkR;
  }

  _tmpLocal.copy(worldPt).applyMatrix4(col.invMatrix);
  const mx = margin / col.scale.x;
  const my = margin / col.scale.y;
  const mz = margin / col.scale.z;

  if (type === 'sphere') {
    const rx = 0.5 + mx;
    const ry = 0.5 + my;
    const rz = 0.5 + mz;
    const nx = _tmpLocal.x / rx;
    const ny = _tmpLocal.y / ry;
    const nz = _tmpLocal.z / rz;
    return nx * nx + ny * ny + nz * nz <= 1.0;
  }

  if (type === 'cylinder') {
    if (_tmpLocal.y < -0.5 - my || _tmpLocal.y > 0.5 + my) return false;
    const rx = 0.5 + mx;
    const rz = 0.5 + mz;
    const nx = _tmpLocal.x / rx;
    const nz = _tmpLocal.z / rz;
    return nx * nx + nz * nz <= 1.0;
  }

  if (type === 'cone') {
    if (_tmpLocal.y < -0.5 - my || _tmpLocal.y > 0.5 + my) return false;
    // Radius tapers linearly from 0.5 at y=-0.5 to 0 at y=+0.5
    const t = Math.max(0, Math.min(1, 0.5 - _tmpLocal.y));
    const rx = Math.max(0.02, 0.5 * t) + mx;
    const rz = Math.max(0.02, 0.5 * t) + mz;
    const nx = _tmpLocal.x / rx;
    const nz = _tmpLocal.z / rz;
    return nx * nx + nz * nz <= 1.0;
  }

  if (type === 'torus') {
    const majorR = 0.36;
    const minorR = 0.14 + Math.max(mx, my, mz);
    const radialXY = Math.hypot(_tmpLocal.x, _tmpLocal.y) - majorR;
    return radialXY * radialXY + _tmpLocal.z * _tmpLocal.z <= minorR * minorR;
  }

  if (type === 'wedge') {
    // createWedgeGeometry(): triangle (-0.5,-0.5) -> (0.5,-0.5) -> (0.5,0.5), z in [-0.5, 0.5]
    if (
      _tmpLocal.x < -0.5 - mx ||
      _tmpLocal.x > 0.5 + mx ||
      _tmpLocal.z < -0.5 - mz ||
      _tmpLocal.z > 0.5 + mz ||
      _tmpLocal.y < -0.5 - my
    ) {
      return false;
    }
    // Slope plane: y - x <= 0 (with margin along plane normal (-1, 1, 0)/sqrt2)
    return _tmpLocal.y <= _tmpLocal.x + (mx + my) * 0.7071;
  }

  if (type === 'corner_wedge') {
    if (
      _tmpLocal.x < -0.5 - mx ||
      _tmpLocal.x > 0.5 + mx ||
      _tmpLocal.z < -0.5 - mz ||
      _tmpLocal.z > 0.5 + mz ||
      _tmpLocal.y < -0.5 - my
    ) {
      return false;
    }
    const padX = (mx + my) * 0.7071;
    const padZ = (mz + my) * 0.7071;
    return _tmpLocal.y <= _tmpLocal.x + padX && _tmpLocal.y <= _tmpLocal.z + padZ;
  }

  if (type === 'arch') {
    if (
      _tmpLocal.x < -0.5 - mx ||
      _tmpLocal.x > 0.5 + mx ||
      _tmpLocal.y < -0.5 - my ||
      _tmpLocal.y > 0.5 + my ||
      _tmpLocal.z < -0.5 - mz ||
      _tmpLocal.z > 0.5 + mz
    ) {
      return false;
    }
    // Inside central doorway cutout?
    const holeHalfW = Math.max(0.02, 0.22 - mx);
    if (Math.abs(_tmpLocal.x) < holeHalfW) {
      if (_tmpLocal.y < -0.02) return false;
      const dy = _tmpLocal.y + 0.02;
      if (_tmpLocal.x * _tmpLocal.x + dy * dy < holeHalfW * holeHalfW) return false;
    }
    return true;
  }

  if (type === 'stairs') {
    if (
      _tmpLocal.x < -0.5 - mx ||
      _tmpLocal.x > 0.5 + mx ||
      _tmpLocal.z < -0.5 - mz ||
      _tmpLocal.z > 0.5 + mz ||
      _tmpLocal.y < -0.5 - my
    ) {
      return false;
    }
    const normX = Math.max(0, Math.min(0.9999, _tmpLocal.x + 0.5));
    const stepIdx = Math.min(3, Math.floor(normX * 4));
    const stepTop = -0.5 + (stepIdx + 1) * 0.25 + my;
    return _tmpLocal.y <= stepTop;
  }

  if (type === 'spawn') {
    return (
      _tmpLocal.x >= -0.5 - mx &&
      _tmpLocal.x <= 0.5 + mx &&
      _tmpLocal.z >= -0.5 - mz &&
      _tmpLocal.z <= 0.5 + mz &&
      _tmpLocal.y >= -my &&
      _tmpLocal.y <= 0.85 + my
    );
  }

  // Default: rotated OBB ('block' and fallback 'model')
  return (
    _tmpLocal.x >= -0.5 - mx &&
    _tmpLocal.x <= 0.5 + mx &&
    _tmpLocal.y >= -0.5 - my &&
    _tmpLocal.y <= 0.5 + my &&
    _tmpLocal.z >= -0.5 - mz &&
    _tmpLocal.z <= 0.5 + mz
  );
}

/**
 * Returns true if the world point is actually solid (inside target shape AND not carved by any cutter).
 */
export function isPointInsideEffectiveCollider(
  worldPt: THREE.Vector3,
  col: CachedCollider,
  margin = 0
): boolean {
  if (!isPointInsideColliderShape(worldPt, col, margin)) return false;
  if (col.cutters.length > 0) {
    for (let i = 0; i < col.cutters.length; i++) {
      // Slightly shrink the cutter test? No — exact match so the player never snags on carved hole edges.
      if (isPointInsideColliderShape(worldPt, col.cutters[i], 0.015)) {
        return false;
      }
    }
  }
  return true;
}

export interface AvatarHitboxPart {
  name: 'head' | 'torso' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';
  offsetX: number;
  offsetZ: number;
  halfW: number;
  halfD: number;
  bottomY: number;
  topY: number;
  isLeg?: boolean;
}

/**
 * Builds snug per-part hitboxes (Head, Torso, Left/Right Arm, Left/Right Leg) matching
 * exact R6 procedural avatar proportions (total height 2.50 * scale) without oversized halos.
 */
export function buildR6AvatarHitboxParts(
  scale: number,
  allowStepUp: boolean,
  stepUpHeight: number
): AvatarHitboxPart[] {
  const s = Math.max(0.25, scale);
  const legBottom = allowStepUp ? Math.min(0.88 * s, stepUpHeight + 0.08 * s) : 0.08 * s;

  return [
    {
      name: 'head',
      offsetX: 0,
      offsetZ: 0,
      halfW: 0.27 * s,
      halfD: 0.27 * s,
      bottomY: 2.01 * s,
      topY: 2.49 * s,
    },
    {
      name: 'torso',
      offsetX: 0,
      offsetZ: 0,
      halfW: 0.47 * s,
      halfD: 0.24 * s,
      bottomY: 1.01 * s,
      topY: 1.99 * s,
    },
    {
      name: 'leftArm',
      offsetX: -0.72 * s,
      offsetZ: 0,
      halfW: 0.20 * s,
      halfD: 0.21 * s,
      bottomY: 1.04 * s,
      topY: 1.96 * s,
    },
    {
      name: 'rightArm',
      offsetX: 0.72 * s,
      offsetZ: 0,
      halfW: 0.20 * s,
      halfD: 0.21 * s,
      bottomY: 1.04 * s,
      topY: 1.96 * s,
    },
    {
      name: 'leftLeg',
      offsetX: -0.24 * s,
      offsetZ: 0,
      halfW: 0.225 * s,
      halfD: 0.23 * s,
      bottomY: legBottom,
      topY: 0.99 * s,
      isLeg: true,
    },
    {
      name: 'rightLeg',
      offsetX: 0.24 * s,
      offsetZ: 0,
      halfW: 0.225 * s,
      halfD: 0.23 * s,
      bottomY: legBottom,
      topY: 0.99 * s,
      isLeg: true,
    },
  ];
}

/**
 * Checks whether any part of the split R6 avatar (head, torso, arms, legs) overlaps
 * a collider's effective (CSG-subtracted) volume.
 * Used for trigger & collectible detection so cut-out holes do not trigger falsely.
 */
export function doesCapsuleOverlapCollider(
  feetPos: THREE.Vector3,
  radius: number,
  height: number,
  col: CachedCollider,
  yaw = 0
): boolean {
  const scale = Math.max(0.25, height / 2.5);
  const dx = feetPos.x - col.center.x;
  const dz = feetPos.z - col.center.z;
  const midY = feetPos.y + height * 0.5;
  const dy = midY - col.center.y;
  const maxR = col.radius + Math.max(radius, 1.0 * scale) + height * 0.55;
  if (dx * dx + dy * dy + dz * dz > maxR * maxR) return false;

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const parts = buildR6AvatarHitboxParts(scale, false, 0);

  for (let pi = 0; pi < parts.length; pi++) {
    const part = parts[pi];
    const pCx = feetPos.x + (part.offsetX * cosY + part.offsetZ * sinY);
    const pCz = feetPos.z + (-part.offsetX * sinY + part.offsetZ * cosY);
    const pMidY = feetPos.y + (part.bottomY + part.topY) * 0.5;
    const pYs = [feetPos.y + part.bottomY + 0.04, pMidY, feetPos.y + part.topY - 0.04];

    for (let yi = 0; yi < pYs.length; yi++) {
      const sy = pYs[yi];
      _tmpWorld.set(pCx, sy, pCz);
      if (isPointInsideEffectiveCollider(_tmpWorld, col, 0)) return true;
      for (let ri = 0; ri < RECT_PERIMETER_DIRS.length; ri += 2) {
        const lx = RECT_PERIMETER_DIRS[ri][0] * part.halfW;
        const lz = RECT_PERIMETER_DIRS[ri][1] * part.halfD;
        const wx = lx * cosY + lz * sinY;
        const wz = -lx * sinY + lz * cosY;
        _tmpWorld.set(pCx + wx, sy, pCz + wz);
        if (isPointInsideEffectiveCollider(_tmpWorld, col, 0)) return true;
      }
    }
  }
  return false;
}

/**
 * Computes exact local-space shortest push-out vector for a single point inside an uncut shape.
 * Writes the world-space push vector into `outPush` and returns true if pushing is needed.
 */
function computeUncutPushWorld(
  worldPt: THREE.Vector3,
  col: CachedCollider,
  radius: number,
  outPush: THREE.Vector3
): boolean {
  const type = col.obj.type;
  if (!SUPPORTED_EXACT_SHAPES.has(type)) return false;

  if (type === 'prop_tree') {
    const bx = col.worldMatrix.elements[12];
    const by = col.worldMatrix.elements[13];
    const bz = col.worldMatrix.elements[14];
    const sy = col.scale.y;
    const trunkR = Math.max(col.scale.x, col.scale.z) * 0.36;
    if (worldPt.y < by || worldPt.y > by + sy * 3.4) return false;
    const dx = worldPt.x - bx;
    const dz = worldPt.z - bz;
    const dist = Math.hypot(dx, dz);
    const minDist = trunkR + radius;
    if (dist >= minDist) return false;
    if (dist < 1e-4) {
      outPush.set(minDist, 0, 0);
    } else {
      const pen = minDist - dist;
      outPush.set((dx / dist) * pen, 0, (dz / dist) * pen);
    }
    return true;
  }

  _tmpLocal.copy(worldPt).applyMatrix4(col.invMatrix);
  const sx = col.scale.x;
  const sy = col.scale.y;
  const sz = col.scale.z;

  if (type === 'sphere') {
    // Work in scaled local space (true ellipsoid centered at origin)
    const lx = _tmpLocal.x * sx;
    const ly = _tmpLocal.y * sy;
    const lz = _tmpLocal.z * sz;
    const rx = 0.5 * sx;
    const ry = 0.5 * sy;
    const rz = 0.5 * sz;
    // Normalized radial metric with margin approximated by dividing sphere radius by (r + radius)
    const ax = rx + radius;
    const ay = ry;
    const az = rz + radius;
    const q = (lx * lx) / (ax * ax) + (ly * ly) / (ay * ay) + (lz * lz) / (az * az);
    if (q >= 1.0) return false;

    const k = Math.sqrt(Math.max(1e-6, q));
    // Push along ellipsoid surface normal in XZ
    _tmpNormal.set(lx / (ax * ax), 0, lz / (az * az));
    if (_tmpNormal.lengthSq() < 1e-8) {
      _tmpNormal.set(1, 0, 0);
    } else {
      _tmpNormal.normalize();
    }
    const distToShell = (1.0 - k) * Math.hypot(_tmpNormal.x * ax, _tmpNormal.z * az);
    _tmpNormal.multiplyScalar(distToShell);
    // Rotate local-scaled direction into world space (no scale!)
    _tmpQuat.setFromRotationMatrix(col.worldMatrix);
    outPush.copy(_tmpNormal).applyQuaternion(_tmpQuat);
    return true;
  }

  if (type === 'cylinder' || type === 'cone') {
    const lx = _tmpLocal.x * sx;
    const ly = _tmpLocal.y * sy;
    const lz = _tmpLocal.z * sz;
    const halfY = 0.5 * sy;
    if (ly < -halfY || ly > halfY) return false;

    const taper = type === 'cone' ? Math.max(0.02, 0.5 - _tmpLocal.y) : 1.0;
    const rx = 0.5 * sx * taper + radius;
    const rz = 0.5 * sz * taper + radius;
    const q = (lx * lx) / (rx * rx) + (lz * lz) / (rz * rz);
    if (q >= 1.0) return false;

    const k = Math.sqrt(Math.max(1e-6, q));
    _tmpNormal.set(lx / (rx * rx), 0, lz / (rz * rz));
    if (_tmpNormal.lengthSq() < 1e-8) {
      _tmpNormal.set(1, 0, 0);
    } else {
      _tmpNormal.normalize();
    }
    const distToShell = (1.0 - k) * Math.hypot(_tmpNormal.x * rx, _tmpNormal.z * rz);
    _tmpNormal.multiplyScalar(distToShell);
    _tmpQuat.setFromRotationMatrix(col.worldMatrix);
    outPush.copy(_tmpNormal).applyQuaternion(_tmpQuat);
    return true;
  }

  if (type === 'wedge' || type === 'corner_wedge') {
    const lx = _tmpLocal.x * sx;
    const ly = _tmpLocal.y * sy;
    const lz = _tmpLocal.z * sz;
    const hx = 0.5 * sx;
    const hy = 0.5 * sy;
    const hz = 0.5 * sz;

    // Outside vertical or side expanded bounds
    if (lx < -hx - radius || lx > hx + radius || lz < -hz - radius || lz > hz + radius) return false;
    if (ly < -hy || ly > hy) return false;

    const lenX = Math.hypot(sy, sx);
    const nx = -sy / lenX;
    const ny = sx / lenX;
    const sdSlopeX = nx * lx + ny * ly;
    const horizPadX = Math.abs(nx) * radius;
    if (sdSlopeX > horizPadX) return false;

    let bestPen = horizPadX - sdSlopeX;
    _tmpNormal.set(nx, ny, 0);

    if (type === 'corner_wedge') {
      const lenZ = Math.hypot(sy, sz);
      const nz = -sy / lenZ;
      const nyZ = sz / lenZ;
      const sdSlopeZ = nz * lz + nyZ * ly;
      const horizPadZ = Math.abs(nz) * radius;
      if (sdSlopeZ > horizPadZ) return false;
      const slopePenZ = horizPadZ - sdSlopeZ;
      if (slopePenZ < bestPen) {
        bestPen = slopePenZ;
        _tmpNormal.set(0, nyZ, nz);
      }
    }

    const dLeft = lx - (-hx - radius);
    const dRight = hx + radius - lx;
    const dFront = lz - (-hz - radius);
    const dBack = hz + radius - lz;
    const dBottom = ly - (-hy);

    // Pick the nearest solid face so ramp contact resolves along its surface normal.
    if (dBottom < bestPen) {
      bestPen = dBottom;
      _tmpNormal.set(0, -1, 0);
    }
    if (dLeft < bestPen) {
      bestPen = dLeft;
      _tmpNormal.set(-1, 0, 0);
    }
    if (dRight < bestPen) {
      bestPen = dRight;
      _tmpNormal.set(1, 0, 0);
    }
    if (dFront < bestPen) {
      bestPen = dFront;
      _tmpNormal.set(0, 0, -1);
    }
    if (dBack < bestPen) {
      bestPen = dBack;
      _tmpNormal.set(0, 0, 1);
    }
    if (bestPen <= 0) return false;

    _tmpNormal.multiplyScalar(bestPen);
    _tmpQuat.setFromRotationMatrix(col.worldMatrix);
    outPush.copy(_tmpNormal).applyQuaternion(_tmpQuat);
    return true;
  }

  // Block / Spawn / Model -> Exact oriented bounding box (OBB)
  const lx = _tmpLocal.x * sx;
  const ly = _tmpLocal.y * sy;
  const lz = _tmpLocal.z * sz;
  const hx = 0.5 * sx;
  const hyMin = type === 'spawn' ? 0 : -0.5 * sy;
  const hyMax = type === 'spawn' ? 0.85 * sy : 0.5 * sy;
  const hz = 0.5 * sz;

  if (ly < hyMin || ly > hyMax) return false;

  // Closest point inside box on XZ
  const cx = Math.max(-hx, Math.min(hx, lx));
  const cz = Math.max(-hz, Math.min(hz, lz));
  const dx = lx - cx;
  const dz = lz - cz;
  const distSq = dx * dx + dz * dz;

  if (distSq > radius * radius) return false;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const pen = radius - dist;
    _tmpNormal.set((dx / dist) * pen, 0, (dz / dist) * pen);
  } else {
    // Point is strictly inside box core — push out along nearest face
    const dLeft = lx + hx + radius;
    const dRight = hx - lx + radius;
    const dFront = lz + hz + radius;
    const dBack = hz - lz + radius;
    const minD = Math.min(dLeft, dRight, dFront, dBack);
    if (minD === dLeft) _tmpNormal.set(-dLeft, 0, 0);
    else if (minD === dRight) _tmpNormal.set(dRight, 0, 0);
    else if (minD === dFront) _tmpNormal.set(0, 0, -dFront);
    else _tmpNormal.set(0, 0, dBack);
  }

  _tmpClosestLocal.copy(_tmpNormal);
  _tmpQuat.setFromRotationMatrix(col.worldMatrix);
  outPush.copy(_tmpClosestLocal).applyQuaternion(_tmpQuat);
  return true;
}

const PERIMETER_SAMPLED_TYPES = new Set(['arch', 'stairs', 'torus', 'corner_wedge']);

/**
 * Resolves horizontal capsule vs. object collision (both uncut shapes and CSG-carved parts).
 * For CSG-carved parts, arches, stairs, tori, and Union/Intersect assemblies, players walk cleanly
 * through cutouts and doorways while colliding accurately with solid geometry.
 *
 * Modifies `nextPos` directly (horizontal X/Z push-out, keeping smooth wall sliding).
 */
export function resolveCapsuleHorizontalVsCollider(
  nextPos: THREE.Vector3,
  radius: number,
  height: number,
  stepUpHeight: number,
  col: CachedCollider,
  allowStepUp = true,
  outPush?: THREE.Vector3
): boolean {
  if (outPush) outPush.set(0, 0, 0);

  // Fast broad-phase check
  const dx = nextPos.x - col.center.x;
  const dz = nextPos.z - col.center.z;
  const midY = nextPos.y + height * 0.5;
  const dy = midY - col.center.y;
  const maxR = col.radius + radius + height * 0.55;
  if (dx * dx + dy * dy + dz * dz > maxR * maxR) return false;

  // Vertical slices of the player's horizontal body.
  // When grounded (allowStepUp=true), skip [0..stepUpHeight] so stairs/ramps can be stepped onto.
  // When airborne (allowStepUp=false), include ankle/shin slices so jumping legs never tunnel into walls/ledges!
  const sampleYs: number[] = allowStepUp
    ? (() => {
        const sliceBottom = nextPos.y + stepUpHeight + 0.08;
        const sliceMid = nextPos.y + Math.max(stepUpHeight + 0.12, height * 0.48);
        const sliceTop = nextPos.y + height * 0.78;
        return sliceTop > sliceBottom + 0.05 ? [sliceBottom, sliceMid, sliceTop] : [sliceMid];
      })()
    : [
        nextPos.y + 0.12,
        nextPos.y + height * 0.30,
        nextPos.y + height * 0.54,
        nextPos.y + height * 0.78,
      ];

  // Fast analytical path for uncut simple shapes
  const useAnalytical =
    col.cutters.length === 0 &&
    (!col.csgParts || col.csgParts.length === 0) &&
    !PERIMETER_SAMPLED_TYPES.has(col.obj.type);

  if (useAnalytical) {
    let bestMagSq = 0;
    let bestX = 0;
    let bestZ = 0;
    const push = _tmpWorld;

    for (let i = 0; i < sampleYs.length; i++) {
      _tmpPos.set(nextPos.x, sampleYs[i], nextPos.z);
      if (computeUncutPushWorld(_tmpPos, col, radius, push)) {
        const horizLenSq = push.x * push.x + push.z * push.z;
        if (horizLenSq > bestMagSq) {
          // Ignore upward walkable ramp push OR downward ceiling-underside push (vertical raycasts handle those)
          const totalLen = Math.sqrt(horizLenSq + push.y * push.y);
          if (totalLen > 1e-5 && Math.abs(push.y) / totalLen > 0.48) continue;
          bestMagSq = horizLenSq;
          bestX = push.x;
          bestZ = push.z;
        }
      }
    }

    if (bestMagSq > 1e-7) {
      nextPos.x += bestX;
      nextPos.z += bestZ;
      if (outPush) outPush.set(bestX, 0, bestZ);
      return true;
    }
    return false;
  }

  // CSG-carved, Union/Intersect, or compound/arch/stairs shapes: sample capsule perimeter points
  // and resolve exact minimum separation along the outward normal to prevent wall bounce/jitter.
  const hasOverlapAt = (px: number, pz: number): boolean => {
    for (let yi = 0; yi < sampleYs.length; yi++) {
      const sy = sampleYs[yi];
      _tmpWorld.set(px, sy, pz);
      if (isPointInsideEffectiveCollider(_tmpWorld, col, 0)) return true;
      for (let ri = 0; ri < RING_DIRS.length; ri++) {
        const [ox, oz] = RING_DIRS[ri];
        _tmpWorld.set(px + ox * radius, sy, pz + oz * radius);
        if (isPointInsideEffectiveCollider(_tmpWorld, col, 0)) return true;
      }
    }
    return false;
  };

  let totalPushX = 0;
  let totalPushZ = 0;

  for (let iter = 0; iter < 2; iter++) {
    let pushX = 0;
    let pushZ = 0;
    let hitCount = 0;

    for (let yi = 0; yi < sampleYs.length; yi++) {
      const sy = sampleYs[yi];

      _tmpWorld.set(nextPos.x, sy, nextPos.z);
      if (isPointInsideEffectiveCollider(_tmpWorld, col, 0)) {
        const toCenterX = nextPos.x - col.center.x;
        const toCenterZ = nextPos.z - col.center.z;
        const len = Math.hypot(toCenterX, toCenterZ);
        if (len > 1e-4) {
          pushX += (toCenterX / len) * 0.28;
          pushZ += (toCenterZ / len) * 0.28;
          hitCount++;
        }
      }

      for (let ri = 0; ri < RING_DIRS.length; ri++) {
        const [ox, oz] = RING_DIRS[ri];
        _tmpWorld.set(nextPos.x + ox * radius, sy, nextPos.z + oz * radius);
        if (isPointInsideEffectiveCollider(_tmpWorld, col, 0)) {
          pushX -= ox;
          pushZ -= oz;
          hitCount++;
        }
      }
    }

    if (hitCount === 0) break;

    const pLen = Math.hypot(pushX, pushZ);
    if (pLen < 1e-5) break;

    const nx = pushX / pLen;
    const nz = pushZ / pLen;

    let lo = 0;
    let hi = radius * 1.05;
    if (!hasOverlapAt(nextPos.x + nx * hi, nextPos.z + nz * hi)) {
      for (let b = 0; b < 5; b++) {
        const mid = (lo + hi) * 0.5;
        if (hasOverlapAt(nextPos.x + nx * mid, nextPos.z + nz * mid)) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
    }
    const exactPush = hi + 0.002;
    nextPos.x += nx * exactPush;
    nextPos.z += nz * exactPush;
    totalPushX += nx * exactPush;
    totalPushZ += nz * exactPush;
  }

  if (outPush) outPush.set(totalPushX, 0, totalPushZ);
  return Math.hypot(totalPushX, totalPushZ) > 1e-6;
}

/**
 * Resolves horizontal collision for an individual oriented rectangular body-part hitbox
 * centered at local `(offsetX, offsetZ)` relative to `nextPos` and spanning `[partBottomY, partTopY]`.
 * Modifies `nextPos` horizontally and accumulates displacement into `outPush`.
 */
function resolveOrientedPartBoxHorizontalVsCollider(
  nextPos: THREE.Vector3,
  offsetX: number,
  offsetZ: number,
  halfW: number,
  halfD: number,
  partBottomY: number,
  partTopY: number,
  yaw: number,
  col: CachedCollider,
  outPush: THREE.Vector3
): boolean {
  outPush.set(0, 0, 0);
  if (partTopY <= partBottomY + 0.02) return false;

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const offWx = offsetX * cosY + offsetZ * sinY;
  const offWz = -offsetX * sinY + offsetZ * cosY;
  const partMidY = (partBottomY + partTopY) * 0.5;
  const maxHalf = Math.max(halfW, halfD);

  const partCx = nextPos.x + offWx;
  const partCz = nextPos.z + offWz;
  const dx = partCx - col.center.x;
  const dy = partMidY - col.center.y;
  const dz = partCz - col.center.z;
  const maxR = col.radius + maxHalf * 1.45 + (partTopY - partBottomY) * 0.55;
  if (dx * dx + dy * dy + dz * dz > maxR * maxR) return false;

  // Let ground probes handle ramp height while avoiding horizontal collision against its walkable face.
  if (
    (col.obj.type === 'wedge' || col.obj.type === 'corner_wedge') &&
    col.cutters.length === 0 &&
    (!col.csgParts || col.csgParts.length === 0)
  ) {
    const pushTest = _tmpWorld;
    _tmpPos.set(partCx, partBottomY + 0.04, partCz);
    if (computeUncutPushWorld(_tmpPos, col, Math.min(halfW, halfD), pushTest)) {
      const len = pushTest.length();
      if (len > 1e-5 && Math.abs(pushTest.y) / len > 0.45) {
        return false;
      }
    }
  }

  const sampleYs = [partBottomY + 0.02, partMidY, partTopY - 0.02];
  const innerSamples: ReadonlyArray<[number, number]> = [
    [0.45 * halfW, 0],
    [-0.45 * halfW, 0],
    [0, 0.45 * halfD],
    [0, -0.45 * halfD],
  ];
  const hasNegatedGeometry =
    col.cutters.length > 0 || Boolean(col.csgParts?.some((part) => part.negate));
  const forEachNegatedSample = (
    cx: number,
    cz: number,
    visit: (x: number, y: number, z: number) => void
  ) => {
    if (!hasNegatedGeometry) return;
    for (let yi = 0; yi < 5; yi++) {
      const y = THREE.MathUtils.lerp(partBottomY + 0.02, partTopY - 0.02, yi / 4);
      for (let xi = 0; xi < 5; xi++) {
        const lx = THREE.MathUtils.lerp(-halfW, halfW, xi / 4);
        for (let zi = 0; zi < 5; zi++) {
          const lz = THREE.MathUtils.lerp(-halfD, halfD, zi / 4);
          const wx = lx * cosY + lz * sinY;
          const wz = -lx * sinY + lz * cosY;
          visit(cx + wx, y, cz + wz);
        }
      }
    }
  };

  const hasRectOverlapAt = (px: number, pz: number): boolean => {
    const cx = px + offWx;
    const cz = pz + offWz;
    for (let yi = 0; yi < sampleYs.length; yi++) {
      const sy = sampleYs[yi];
      _tmpWorld.set(cx, sy, cz);
      if (isPointInsideEffectiveCollider(_tmpWorld, col, 0)) return true;
      for (let ri = 0; ri < RECT_PERIMETER_DIRS.length; ri++) {
        const lx = RECT_PERIMETER_DIRS[ri][0] * halfW;
        const lz = RECT_PERIMETER_DIRS[ri][1] * halfD;
        const wx = lx * cosY + lz * sinY;
        const wz = -lx * sinY + lz * cosY;
        _tmpWorld.set(cx + wx, sy, cz + wz);
        if (isPointInsideEffectiveCollider(_tmpWorld, col, 0)) return true;
      }
      for (let ii = 0; ii < innerSamples.length; ii++) {
        const lx = innerSamples[ii][0];
        const lz = innerSamples[ii][1];
        const wx = lx * cosY + lz * sinY;
        const wz = -lx * sinY + lz * cosY;
        _tmpWorld.set(cx + wx, sy, cz + wz);
        if (isPointInsideEffectiveCollider(_tmpWorld, col, 0)) return true;
      }
    }
    let negatedOverlap = false;
    forEachNegatedSample(cx, cz, (x, y, z) => {
      if (negatedOverlap) return;
      _tmpWorld.set(x, y, z);
      negatedOverlap = isPointInsideEffectiveCollider(_tmpWorld, col, 0);
    });
    if (negatedOverlap) return true;
    return false;
  };

  let totalPushX = 0;
  let totalPushZ = 0;

  for (let iter = 0; iter < 2; iter++) {
    const curCx = nextPos.x + offWx;
    const curCz = nextPos.z + offWz;
    let pushX = 0;
    let pushZ = 0;
    let hitCount = 0;

    for (let yi = 0; yi < sampleYs.length; yi++) {
      const sy = sampleYs[yi];
      _tmpWorld.set(curCx, sy, curCz);
      if (isPointInsideEffectiveCollider(_tmpWorld, col, 0)) {
        const toCenterX = curCx - col.center.x;
        const toCenterZ = curCz - col.center.z;
        const len = Math.hypot(toCenterX, toCenterZ);
        if (len > 1e-4) {
          pushX += (toCenterX / len) * 0.35;
          pushZ += (toCenterZ / len) * 0.35;
          hitCount++;
        }
      }

      for (let ri = 0; ri < RECT_PERIMETER_DIRS.length; ri++) {
        const lx = RECT_PERIMETER_DIRS[ri][0] * halfW;
        const lz = RECT_PERIMETER_DIRS[ri][1] * halfD;
        const wx = lx * cosY + lz * sinY;
        const wz = -lx * sinY + lz * cosY;
        _tmpWorld.set(curCx + wx, sy, curCz + wz);
        if (isPointInsideEffectiveCollider(_tmpWorld, col, 0)) {
          const wLen = Math.hypot(wx, wz) || 1;
          pushX -= wx / wLen;
          pushZ -= wz / wLen;
          hitCount++;
        }
      }

      for (let ii = 0; ii < innerSamples.length; ii++) {
        const lx = innerSamples[ii][0];
        const lz = innerSamples[ii][1];
        const wx = lx * cosY + lz * sinY;
        const wz = -lx * sinY + lz * cosY;
        _tmpWorld.set(curCx + wx, sy, curCz + wz);
        if (isPointInsideEffectiveCollider(_tmpWorld, col, 0)) {
          const wLen = Math.hypot(wx, wz) || 1;
          pushX -= (wx / wLen) * 0.65;
          pushZ -= (wz / wLen) * 0.65;
          hitCount++;
        }
      }
    }
    if (hitCount === 0) {
      forEachNegatedSample(curCx, curCz, (x, y, z) => {
        _tmpWorld.set(x, y, z);
        if (!isPointInsideEffectiveCollider(_tmpWorld, col, 0)) return;
        const fromCenterX = x - col.center.x;
        const fromCenterZ = z - col.center.z;
        const len = Math.hypot(fromCenterX, fromCenterZ);
        if (len > 1e-4) {
          pushX += fromCenterX / len;
          pushZ += fromCenterZ / len;
        } else {
          const awayX = curCx - col.center.x;
          const awayZ = curCz - col.center.z;
          const awayLen = Math.hypot(awayX, awayZ) || 1;
          pushX += (awayX / awayLen) * 0.35;
          pushZ += (awayZ / awayLen) * 0.35;
        }
        hitCount++;
      });
    }

    if (hitCount === 0) break;

    const pLen = Math.hypot(pushX, pushZ);
    if (pLen < 1e-5) break;

    const nx = pushX / pLen;
    const nz = pushZ / pLen;

    let lo = 0;
    let hi = maxHalf * 1.15;
    if (!hasRectOverlapAt(nextPos.x + nx * hi, nextPos.z + nz * hi)) {
      for (let b = 0; b < 5; b++) {
        const mid = (lo + hi) * 0.5;
        if (hasRectOverlapAt(nextPos.x + nx * mid, nextPos.z + nz * mid)) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
    }
    const exactPush = hi + 0.0015;
    nextPos.x += nx * exactPush;
    nextPos.z += nz * exactPush;
    totalPushX += nx * exactPush;
    totalPushZ += nz * exactPush;
  }

  outPush.set(totalPushX, 0, totalPushZ);
  return Math.hypot(totalPushX, totalPushZ) > 1e-6;
}

const _partPushTmp = new THREE.Vector3();

/**
 * Resolves horizontal collision using individual split hitboxes for Head, Torso, Left/Right Arm,
 * and Left/Right Leg rotated by `yaw` so the player fits snugly through doorways and narrow gaps
 * matching exact character body dimensions without oversized cylindrical collision.
 */
export function resolveAvatarPartsHorizontalVsCollider(
  nextPos: THREE.Vector3,
  scale: number,
  stepUpHeight: number,
  yaw: number,
  col: CachedCollider,
  allowStepUp = true,
  includeHead = true,
  outPush?: THREE.Vector3
): boolean {
  if (outPush) outPush.set(0, 0, 0);

  const s = Math.max(0.25, scale);
  const dx = nextPos.x - col.center.x;
  const dz = nextPos.z - col.center.z;
  const midY = nextPos.y + 1.25 * s;
  const dy = midY - col.center.y;
  const maxR = col.radius + 1.25 * s + 1.35 * s;
  if (dx * dx + dy * dy + dz * dz > maxR * maxR) return false;

  const parts = buildR6AvatarHitboxParts(s, allowStepUp, stepUpHeight);
  let totalX = 0;
  let totalZ = 0;

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!includeHead && part.name === 'head') continue;
    if (
      resolveOrientedPartBoxHorizontalVsCollider(
        nextPos,
        part.offsetX,
        part.offsetZ,
        part.halfW,
        part.halfD,
        nextPos.y + part.bottomY,
        nextPos.y + part.topY,
        yaw,
        col,
        _partPushTmp
      )
    ) {
      totalX += _partPushTmp.x;
      totalZ += _partPushTmp.z;
    }
  }

  if (outPush) outPush.set(totalX, 0, totalZ);
  return Math.hypot(totalX, totalZ) > 1e-6;
}

/**
 * Resolves horizontal collision specifically for the rectangular prism (box) head hitbox
 * spanning [headBottomY, headTopY] with half-width `halfW` and half-depth `halfD` rotated by `yaw`.
 */
export function resolveHeadBoxHorizontalVsCollider(
  nextPos: THREE.Vector3,
  halfW: number,
  halfD: number,
  headBottomY: number,
  headTopY: number,
  yaw: number,
  col: CachedCollider,
  outPush?: THREE.Vector3
): boolean {
  const tmp = outPush ?? _partPushTmp;
  return resolveOrientedPartBoxHorizontalVsCollider(
    nextPos,
    0,
    0,
    halfW,
    halfD,
    headBottomY,
    headTopY,
    yaw,
    col,
    tmp
  );
}

/**
 * Resolves horizontal collision between a movable dynamic body and another collider,
 * preventing pushed objects from passing through anchored/locked walls or other rigid bodies.
 */
export function resolveDynamicBodyHorizontalVsCollider(
  dynPos: THREE.Vector3,
  dynCol: CachedCollider,
  halfExtents: THREE.Vector3,
  otherCol: CachedCollider,
  outPush: THREE.Vector3
): boolean {
  outPush.set(0, 0, 0);
  const dx = dynCol.center.x - otherCol.center.x;
  const dy = dynCol.center.y - otherCol.center.y;
  const dz = dynCol.center.z - otherCol.center.z;
  const maxR = dynCol.radius + otherCol.radius + 0.25;
  if (dx * dx + dy * dy + dz * dz > maxR * maxR) return false;

  // Vertical overlap check (skip ground surface underneath dynamic object by lifting bottom sample slightly)
  const yCenter = dynCol.center.y;
  const hy = Math.max(0.1, halfExtents.y - 0.14);
  const sampleYs = [yCenter - hy, yCenter, yCenter + hy];
  const halfW = Math.max(0.15, halfExtents.x);
  const halfD = Math.max(0.15, halfExtents.z);
  const maxStep = Math.min(0.65, Math.max(halfW, halfD) * 0.75);

  const hasOverlap = (ox: number, oz: number): boolean => {
    for (let yi = 0; yi < sampleYs.length; yi++) {
      const sy = sampleYs[yi];
      for (let ri = 0; ri < RECT_PERIMETER_DIRS.length; ri += 2) {
        _tmpWorld.set(
          dynCol.center.x + ox + RECT_PERIMETER_DIRS[ri][0] * halfW * 0.94,
          sy,
          dynCol.center.z + oz + RECT_PERIMETER_DIRS[ri][1] * halfD * 0.94
        );
        if (isPointInsideEffectiveCollider(_tmpWorld, otherCol, 0)) return true;
      }
      _tmpWorld.set(dynCol.center.x + ox, sy, dynCol.center.z + oz);
      if (isPointInsideEffectiveCollider(_tmpWorld, otherCol, 0)) return true;
    }
    return false;
  };

  let pushX = 0;
  let pushZ = 0;
  let hitCount = 0;

  for (let yi = 0; yi < sampleYs.length; yi++) {
    const sy = sampleYs[yi];
    for (let ri = 0; ri < RECT_PERIMETER_DIRS.length; ri++) {
      const px = RECT_PERIMETER_DIRS[ri][0] * halfW * 0.94;
      const pz = RECT_PERIMETER_DIRS[ri][1] * halfD * 0.94;
      _tmpWorld.set(dynCol.center.x + px, sy, dynCol.center.z + pz);
      if (isPointInsideEffectiveCollider(_tmpWorld, otherCol, 0)) {
        const len = Math.hypot(px, pz) || 1;
        pushX -= px / len;
        pushZ -= pz / len;
        hitCount++;
      }
    }
    _tmpWorld.set(dynCol.center.x, sy, dynCol.center.z);
    if (isPointInsideEffectiveCollider(_tmpWorld, otherCol, 0)) {
      const len = Math.hypot(dx, dz);
      if (len > 1e-4) {
        pushX += dx / len;
        pushZ += dz / len;
        hitCount++;
      }
    }
  }

  if (hitCount === 0) return false;
  const pLen = Math.hypot(pushX, pushZ);
  if (pLen < 1e-5) return false;

  const nx = pushX / pLen;
  const nz = pushZ / pLen;

  let lo = 0;
  let hi = maxStep;
  if (!hasOverlap(nx * hi, nz * hi)) {
    for (let b = 0; b < 5; b++) {
      const mid = (lo + hi) * 0.5;
      if (hasOverlap(nx * mid, nz * mid)) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
  }
  const exactPush = hi + 0.002;
  dynPos.x += nx * exactPush;
  dynPos.z += nz * exactPush;
  outPush.set(nx * exactPush, 0, nz * exactPush);
  return true;
}

/**
 * Checks whether a single world point lies inside any cutter object attached to a collider.
 * Useful to double-check vertical raycast hits on edge cases.
 */
export function isHitInsideAnyCutter(hitPt: THREE.Vector3, col: CachedCollider): boolean {
  for (let i = 0; i < col.cutters.length; i++) {
    if (isPointInsideColliderShape(hitPt, col.cutters[i], 0.005)) {
      return true;
    }
  }
  return false;
}
