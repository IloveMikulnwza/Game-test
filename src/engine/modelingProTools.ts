import * as THREE from 'three';
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg';
import type { ModelingPart } from './modelingEngine.ts';
import type { Vec3 } from './types.ts';

export type ViewportShadingMode = 'pbr' | 'toon' | 'matcap' | 'solid' | 'wire';
export type LightingRigPreset = 'studio' | 'anime' | 'dramatic' | 'sunset' | 'night';
export type ProportionalFalloff = 'smooth' | 'sharp' | 'sphere';
export type ProceduralTexturePreset =
  | 'anime_eye'
  | 'hair_ring'
  | 'blush_face'
  | 'fabric'
  | 'carbon'
  | 'brushed_metal';

export interface ModelingCurveSpec {
  points: Vec3[];
  radiusRoot: number;
  radiusTip: number;
  flatten: number; // 0.25..1.5
  twist: number; // radians
  tubularSegments: number;
  radialSegments: number;
}

export interface ModelingShapeKey {
  id: string;
  name: string;
  /** Delta or target local positions matching part.positions length */
  positions: number[];
  weight: number; // 0..1
}

export interface ModelingReferencePlane {
  id: string;
  name: string;
  dataUrl: string;
  position: Vec3;
  rotation: Vec3; // radians XYZ
  scale: number;
  opacity: number;
  visible: boolean;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function serializeGeo(geo: THREE.BufferGeometry): {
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
  const idx = geo.getIndex();
  const indices = idx ? Array.from(idx.array as ArrayLike<number>) : undefined;
  const uv = geo.getAttribute('uv');
  const uvs: number[] | undefined = uv
    ? Array.from({ length: uv.count * 2 }, (_, k) => {
        const i = Math.floor(k / 2);
        return Number((k % 2 === 0 ? uv.getX(i) : uv.getY(i)).toFixed(4));
      })
    : undefined;
  return { positions, indices, uvs };
}

function buildGeo(part: Pick<ModelingPart, 'positions' | 'indices' | 'uvs'>): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(part.positions, 3));
  if (part.indices && part.indices.length > 0) geo.setIndex(part.indices);
  if (part.uvs && part.uvs.length > 0) geo.setAttribute('uv', new THREE.Float32BufferAttribute(part.uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function ensureNonIndexedWithAttrs(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  if (!out.getAttribute('uv')) {
    const c = out.getAttribute('position').count;
    out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(c * 2), 2));
  }
  return out;
}

// ---------- 1) Anime Curve-Based Hair / Tube / Ribbon Builder (Kumo Blender Workflow) ----------

export function buildCurveHairGeometry(spec: ModelingCurveSpec): THREE.BufferGeometry {
  const pts = (spec.points.length >= 2 ? spec.points : [[0, 0, 0], [0, -0.5, 0.15], [0, -1, 0.08]]).map(
    (p) => new THREE.Vector3(p[0], p[1], p[2])
  );
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
  const tSeg = Math.max(6, Math.min(36, Math.round(spec.tubularSegments || 16)));
  const rSeg = Math.max(5, Math.min(18, Math.round(spec.radialSegments || 10)));
  const frames = curve.computeFrenetFrames(tSeg, false);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const v = new THREE.Vector3();

  for (let i = 0; i <= tSeg; i++) {
    const u = i / tSeg;
    const P = curve.getPointAt(u);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Smooth tapered anime hair silhouette (bulges gently near upper mid, sharp at tip)
    const bulge = 1 + Math.sin(u * Math.PI) * 0.28;
    const baseR = THREE.MathUtils.lerp(spec.radiusRoot, spec.radiusTip, Math.pow(u, 1.35)) * bulge;
    const twistAng = u * (spec.twist || 0);

    for (let j = 0; j <= rSeg; j++) {
      const vv = j / rSeg;
      const theta = vv * Math.PI * 2 + twistAng;
      const rx = Math.sin(theta) * baseR * 1.15;
      const ry = Math.cos(theta) * baseR * Math.max(0.25, spec.flatten || 0.55);
      v.copy(P).addScaledVector(N, rx).addScaledVector(B, ry);
      positions.push(v.x, v.y, v.z);
      uvs.push(vv, 1 - u);
    }
  }

  for (let i = 0; i < tSeg; i++) {
    for (let j = 0; j < rSeg; j++) {
      const a = i * (rSeg + 1) + j;
      const b = (i + 1) * (rSeg + 1) + j;
      const c = (i + 1) * (rSeg + 1) + j + 1;
      const d = i * (rSeg + 1) + j + 1;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function createCurveHairPart(
  boneId: string,
  opts?: {
    name?: string;
    color?: string;
    position?: Vec3;
    spec?: Partial<ModelingCurveSpec>;
  }
): ModelingPart & { curve: ModelingCurveSpec } {
  const spec: ModelingCurveSpec = {
    points: opts?.spec?.points || [
      [0, 0.35, 0],
      [0.04, 0.08, 0.14],
      [0.08, -0.25, 0.22],
      [0.02, -0.62, 0.12],
    ],
    radiusRoot: opts?.spec?.radiusRoot ?? 0.14,
    radiusTip: opts?.spec?.radiusTip ?? 0.014,
    flatten: opts?.spec?.flatten ?? 0.52,
    twist: opts?.spec?.twist ?? 0.2,
    tubularSegments: opts?.spec?.tubularSegments ?? 18,
    radialSegments: opts?.spec?.radialSegments ?? 10,
  };
  const geo = buildCurveHairGeometry(spec);
  const ser = serializeGeo(geo);
  geo.dispose();
  return {
    id: makeId('curve'),
    name: opts?.name || 'Anime Hair Curve',
    primitive: 'hair_strand',
    position: opts?.position ? [...opts.position] : [0, 2.38, 0.28],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    positions: ser.positions,
    indices: ser.indices,
    uvs: ser.uvs,
    material: {
      color: opts?.color || '#0ea5e9',
      roughness: 0.42,
      metalness: 0.1,
      opacity: 1,
      doubleSide: true,
    },
    visible: true,
    locked: false,
    boneId,
    weights: [{ boneId, weight: 1 }],
    subdivLevel: 1,
    smoothShaded: true,
    curve: spec,
  };
}

export function applyCurveSpecToPart(part: ModelingPart, spec: ModelingCurveSpec): ModelingPart & { curve: ModelingCurveSpec } {
  const geo = buildCurveHairGeometry(spec);
  const ser = serializeGeo(geo);
  geo.dispose();
  return {
    ...part,
    positions: ser.positions,
    indices: ser.indices,
    uvs: ser.uvs,
    vertexWeights: undefined,
    curve: spec,
  } as ModelingPart & { curve: ModelingCurveSpec };
}

// ---------- 2) REAL Boolean CSG Operations (three-bvh-csg) ----------

const csgEvaluator = new Evaluator();
csgEvaluator.useGroups = false;
csgEvaluator.attributes = ['position', 'normal', 'uv'];

export function applyBooleanCsg(
  partA: ModelingPart,
  partB: ModelingPart,
  op: 'union' | 'subtract' | 'intersect'
): ModelingPart | null {
  try {
    const geoA = ensureNonIndexedWithAttrs(buildGeo(partA));
    const geoB = ensureNonIndexedWithAttrs(buildGeo(partB));

    const matA = new THREE.Matrix4().compose(
      new THREE.Vector3(...partA.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...partA.rotation, 'XYZ')),
      new THREE.Vector3(...partA.scale)
    );
    const matB = new THREE.Matrix4().compose(
      new THREE.Vector3(...partB.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...partB.rotation, 'XYZ')),
      new THREE.Vector3(...partB.scale)
    );
    const invA = matA.clone().invert();
    const relB = invA.multiply(matB);

    const brushA = new Brush(geoA);
    brushA.updateMatrixWorld();
    const brushB = new Brush(geoB);
    brushB.applyMatrix4(relB);
    brushB.updateMatrixWorld();

    const csgOp = op === 'union' ? ADDITION : op === 'subtract' ? SUBTRACTION : INTERSECTION;
    const resBrush = csgEvaluator.evaluate(brushA, brushB, csgOp);
    const resultGeo = resBrush.geometry;
    resultGeo.computeVertexNormals();
    resultGeo.computeBoundingBox();

    const ser = serializeGeo(resultGeo);
    geoA.dispose();
    geoB.dispose();
    resultGeo.dispose();

    const label = op === 'union' ? 'Union' : op === 'subtract' ? 'Cut' : 'Intersect';
    return {
      ...partA,
      id: makeId('csg'),
      name: `${partA.name} (${label})`,
      positions: ser.positions,
      indices: ser.indices,
      uvs: ser.uvs,
      vertexWeights: undefined,
    };
  } catch {
    return null;
  }
}

// ---------- 3) Blender Edit Mode Topology Tools ----------

/** Subdivide triangles crossing a midpoint plane along X/Y/Z (Clean Loop Cut) */
export function applyMeshLoopCut(part: ModelingPart, axis: 'x' | 'y' | 'z'): ModelingPart {
  const geo = buildGeo(part);
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const pos = nonIdx.getAttribute('position');
  const uv = nonIdx.getAttribute('uv');
  const axIdx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;

  const outPos: number[] = [];
  const outUv: number[] = [];
  const pushV = (p: THREE.Vector3, u: [number, number]) => {
    outPos.push(p.x, p.y, p.z);
    outUv.push(u[0], u[1]);
  };
  const getP = (i: number) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
  const getU = (i: number): [number, number] => (uv ? [uv.getX(i), uv.getY(i)] : [0, 0]);
  const midP = (a: THREE.Vector3, b: THREE.Vector3) => a.clone().add(b).multiplyScalar(0.5);
  const midU = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];

  for (let i = 0; i < pos.count; i += 3) {
    const p0 = getP(i), p1 = getP(i + 1), p2 = getP(i + 2);
    const u0 = getU(i), u1 = getU(i + 1), u2 = getU(i + 2);
    const vals = [p0.getComponent(axIdx), p1.getComponent(axIdx), p2.getComponent(axIdx)];
    const spansMid = Math.min(...vals) < 0 && Math.max(...vals) > 0;
    const largeSpan = Math.max(...vals) - Math.min(...vals) > 0.14;
    if (spansMid || largeSpan) {
      const m01 = midP(p0, p1), m12 = midP(p1, p2), m20 = midP(p2, p0);
      const uv01 = midU(u0, u1), uv12 = midU(u1, u2), uv20 = midU(u2, u0);
      pushV(p0, u0); pushV(m01, uv01); pushV(m20, uv20);
      pushV(m01, uv01); pushV(p1, u1); pushV(m12, uv12);
      pushV(m20, uv20); pushV(m12, uv12); pushV(p2, u2);
      pushV(m01, uv01); pushV(m12, uv12); pushV(m20, uv20);
    } else {
      pushV(p0, u0); pushV(p1, u1); pushV(p2, u2);
    }
  }

  const res = new THREE.BufferGeometry();
  res.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  res.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  res.computeVertexNormals();
  const ser = serializeGeo(res);
  geo.dispose();
  if (nonIdx !== geo) nonIdx.dispose();
  res.dispose();
  return { ...part, positions: ser.positions, indices: undefined, uvs: ser.uvs, vertexWeights: undefined };
}

/** Extrude vertices facing a direction outward with optional inset scale */
export function applyMeshExtrudeRegion(
  part: ModelingPart,
  dir: 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right',
  distance = 0.26,
  insetScale = 0.88
): ModelingPart {
  const geo = buildGeo(part);
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const pos = geo.getAttribute('position');
  const next = new Float32Array(pos.array.length);

  const center = new THREE.Vector3();
  box.getCenter(center);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const match =
      (dir === 'top' && y >= box.max.y - (box.max.y - box.min.y) * 0.22) ||
      (dir === 'bottom' && y <= box.min.y + (box.max.y - box.min.y) * 0.22) ||
      (dir === 'front' && z >= box.max.z - (box.max.z - box.min.z) * 0.22) ||
      (dir === 'back' && z <= box.min.z + (box.max.z - box.min.z) * 0.22) ||
      (dir === 'left' && x >= box.max.x - (box.max.x - box.min.x) * 0.22) ||
      (dir === 'right' && x <= box.min.x + (box.max.x - box.min.x) * 0.22);

    if (match) {
      if (dir === 'top') { y += distance; x = center.x + (x - center.x) * insetScale; z = center.z + (z - center.z) * insetScale; }
      else if (dir === 'bottom') { y -= distance; x = center.x + (x - center.x) * insetScale; z = center.z + (z - center.z) * insetScale; }
      else if (dir === 'front') { z += distance; x = center.x + (x - center.x) * insetScale; y = center.y + (y - center.y) * insetScale; }
      else if (dir === 'back') { z -= distance; x = center.x + (x - center.x) * insetScale; y = center.y + (y - center.y) * insetScale; }
      else if (dir === 'left') { x += distance; y = center.y + (y - center.y) * insetScale; z = center.z + (z - center.z) * insetScale; }
      else if (dir === 'right') { x -= distance; y = center.y + (y - center.y) * insetScale; z = center.z + (z - center.z) * insetScale; }
    }
    next[i * 3] = Number(x.toFixed(4));
    next[i * 3 + 1] = Number(y.toFixed(4));
    next[i * 3 + 2] = Number(z.toFixed(4));
  }
  geo.dispose();
  return { ...part, positions: Array.from(next) };
}

/** Real Solidify Modifier: extrude outer + inner offset shells to give flat capes/clothes true thickness */
export function applyMeshSolidify(part: ModelingPart, thickness = 0.06): ModelingPart {
  const geo = buildGeo(part);
  geo.computeVertexNormals();
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const pos = nonIdx.getAttribute('position');
  const norm = nonIdx.getAttribute('normal');
  const uv = nonIdx.getAttribute('uv');
  const half = thickness * 0.5;

  const outPos: number[] = [];
  const outUv: number[] = [];

  for (let i = 0; i < pos.count; i += 3) {
    // Outer shell
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      outPos.push(
        pos.getX(idx) + norm.getX(idx) * half,
        pos.getY(idx) + norm.getY(idx) * half,
        pos.getZ(idx) + norm.getZ(idx) * half
      );
      outUv.push(uv ? uv.getX(idx) : 0, uv ? uv.getY(idx) : 0);
    }
    // Inner shell (reversed winding)
    for (const k of [0, 2, 1]) {
      const idx = i + k;
      outPos.push(
        pos.getX(idx) - norm.getX(idx) * half,
        pos.getY(idx) - norm.getY(idx) * half,
        pos.getZ(idx) - norm.getZ(idx) * half
      );
      outUv.push(uv ? uv.getX(idx) : 0, uv ? uv.getY(idx) : 0);
    }
  }

  const res = new THREE.BufferGeometry();
  res.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  res.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  res.computeVertexNormals();
  const ser = serializeGeo(res);
  geo.dispose();
  if (nonIdx !== geo) nonIdx.dispose();
  res.dispose();
  return { ...part, positions: ser.positions, indices: undefined, uvs: ser.uvs, vertexWeights: undefined };
}

/** Bake Mirror X: combines original mesh with its X-mirrored copy into one clean symmetric mesh */
export function applyMeshMirrorBake(part: ModelingPart): ModelingPart {
  const geo = buildGeo(part);
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const pos = nonIdx.getAttribute('position');
  const uv = nonIdx.getAttribute('uv');
  const outPos: number[] = [];
  const outUv: number[] = [];

  for (let i = 0; i < pos.count; i += 3) {
    // Original triangle
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      outPos.push(pos.getX(idx) + part.position[0], pos.getY(idx), pos.getZ(idx));
      outUv.push(uv ? uv.getX(idx) : 0, uv ? uv.getY(idx) : 0);
    }
    // Mirrored triangle (flip X and swap winding order)
    for (const k of [0, 2, 1]) {
      const idx = i + k;
      outPos.push(-(pos.getX(idx) + part.position[0]), pos.getY(idx), pos.getZ(idx));
      outUv.push(uv ? uv.getX(idx) : 0, uv ? uv.getY(idx) : 0);
    }
  }

  const res = new THREE.BufferGeometry();
  res.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  res.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  res.computeVertexNormals();
  const ser = serializeGeo(res);
  geo.dispose();
  if (nonIdx !== geo) nonIdx.dispose();
  res.dispose();
  return {
    ...part,
    position: [0, part.position[1], part.position[2]],
    positions: ser.positions,
    indices: undefined,
    uvs: ser.uvs,
    vertexWeights: undefined,
    name: `${part.name} (Mirrored)`,
  };
}

/** Double-Subdivision (Blender Secrets style smooth quad-like refinement) */
export function applyMeshDoubleSubdiv(part: ModelingPart): ModelingPart {
  const geo = buildGeo(part);
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const pos = nonIdx.getAttribute('position');
  const uv = nonIdx.getAttribute('uv');
  const outPos: number[] = [];
  const outUv: number[] = [];
  const push = (p: THREE.Vector3, u: [number, number]) => { outPos.push(p.x, p.y, p.z); outUv.push(u[0], u[1]); };

  // Limit to avoid runaway vertex explosion on mobile devices
  const maxTris = 2400;
  const triCount = Math.floor(pos.count / 3);
  if (triCount > maxTris) {
    geo.dispose();
    if (nonIdx !== geo) nonIdx.dispose();
    return part;
  }

  for (let i = 0; i < pos.count; i += 3) {
    const p0 = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
    const p1 = new THREE.Vector3(pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1));
    const p2 = new THREE.Vector3(pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
    const u0: [number, number] = uv ? [uv.getX(i), uv.getY(i)] : [0, 0];
    const u1: [number, number] = uv ? [uv.getX(i + 1), uv.getY(i + 1)] : [0, 0];
    const u2: [number, number] = uv ? [uv.getX(i + 2), uv.getY(i + 2)] : [0, 0];
    const m01 = p0.clone().add(p1).multiplyScalar(0.5);
    const m12 = p1.clone().add(p2).multiplyScalar(0.5);
    const m20 = p2.clone().add(p0).multiplyScalar(0.5);
    const uv01: [number, number] = [(u0[0] + u1[0]) * 0.5, (u0[1] + u1[1]) * 0.5];
    const uv12: [number, number] = [(u1[0] + u2[0]) * 0.5, (u1[1] + u2[1]) * 0.5];
    const uv20: [number, number] = [(u2[0] + u0[0]) * 0.5, (u2[1] + u0[1]) * 0.5];
    push(p0, u0); push(m01, uv01); push(m20, uv20);
    push(m01, uv01); push(p1, u1); push(m12, uv12);
    push(m20, uv20); push(m12, uv12); push(p2, u2);
    push(m01, uv01); push(m12, uv12); push(m20, uv20);
  }

  const res = new THREE.BufferGeometry();
  res.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  res.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  res.computeVertexNormals();
  const ser = serializeGeo(res);
  geo.dispose();
  if (nonIdx !== geo) nonIdx.dispose();
  res.dispose();
  return {
    ...part,
    positions: ser.positions,
    indices: undefined,
    uvs: ser.uvs,
    vertexWeights: undefined,
    subdivLevel: Math.min(3, part.subdivLevel + 1),
    smoothShaded: true,
  };
}

/** Vertex Clustering Decimate (simplify dense meshes cleanly for high FPS games) */
export function applyMeshDecimate(part: ModelingPart, cellSize = 0.085): ModelingPart {
  const geo = buildGeo(part);
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const pos = nonIdx.getAttribute('position');
  const uv = nonIdx.getAttribute('uv');
  const quant = (v: number) => Math.round(v / cellSize);

  const cellAcc = new Map<string, { x: number; y: number; z: number; u: number; v: number; n: number }>();
  const keyOf = (i: number) => `${quant(pos.getX(i))},${quant(pos.getY(i))},${quant(pos.getZ(i))}`;

  for (let i = 0; i < pos.count; i++) {
    const k = keyOf(i);
    const cur = cellAcc.get(k) || { x: 0, y: 0, z: 0, u: 0, v: 0, n: 0 };
    cur.x += pos.getX(i); cur.y += pos.getY(i); cur.z += pos.getZ(i);
    if (uv) { cur.u += uv.getX(i); cur.v += uv.getY(i); }
    cur.n++;
    cellAcc.set(k, cur);
  }

  const outPos: number[] = [];
  const outUv: number[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    const k0 = keyOf(i), k1 = keyOf(i + 1), k2 = keyOf(i + 2);
    if (k0 === k1 || k1 === k2 || k2 === k0) continue;
    for (const k of [k0, k1, k2]) {
      const c = cellAcc.get(k)!;
      outPos.push(c.x / c.n, c.y / c.n, c.z / c.n);
      outUv.push(c.u / c.n, c.v / c.n);
    }
  }

  if (outPos.length < 18) {
    geo.dispose();
    if (nonIdx !== geo) nonIdx.dispose();
    return part;
  }

  const res = new THREE.BufferGeometry();
  res.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  res.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  res.computeVertexNormals();
  const ser = serializeGeo(res);
  geo.dispose();
  if (nonIdx !== geo) nonIdx.dispose();
  res.dispose();
  return { ...part, positions: ser.positions, indices: undefined, uvs: ser.uvs, vertexWeights: undefined };
}

/** Soft Bevel / Round Edges (smooths sharp vertices toward edge midpoints while preserving volume) */
export function applyMeshBevelSoft(part: ModelingPart, amount = 0.22): ModelingPart {
  const geo = buildGeo(part);
  const pos = geo.getAttribute('position');
  const sum = new Float32Array(pos.array.length);
  const cnt = new Int32Array(pos.count);
  const addPair = (a: number, b: number) => {
    sum[a * 3] += pos.getX(b); sum[a * 3 + 1] += pos.getY(b); sum[a * 3 + 2] += pos.getZ(b); cnt[a]++;
  };
  const idx = geo.getIndex();
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
      addPair(a, b); addPair(a, c); addPair(b, a); addPair(b, c); addPair(c, a); addPair(c, b);
    }
  } else {
    for (let i = 0; i < pos.count; i += 3) {
      addPair(i, i + 1); addPair(i, i + 2);
      addPair(i + 1, i); addPair(i + 1, i + 2);
      addPair(i + 2, i); addPair(i + 2, i + 1);
    }
  }
  for (let i = 0; i < pos.count; i++) {
    if (cnt[i] === 0) continue;
    const ax = sum[i * 3] / cnt[i];
    const ay = sum[i * 3 + 1] / cnt[i];
    const az = sum[i * 3 + 2] / cnt[i];
    pos.setXYZ(
      i,
      pos.getX(i) + (ax - pos.getX(i)) * amount,
      pos.getY(i) + (ay - pos.getY(i)) * amount,
      pos.getZ(i) + (az - pos.getZ(i)) * amount
    );
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  const ser = serializeGeo(geo);
  geo.dispose();
  return { ...part, positions: ser.positions, smoothShaded: true };
}

// ---------- 4) Proportional Editing (Blender 'O' Key Soft Falloff!) ----------

export function applyProportionalVertexMove(
  geo: THREE.BufferGeometry,
  origPos: Float32Array,
  anchorPos: THREE.Vector3,
  deltaLocal: THREE.Vector3,
  radius: number,
  falloff: ProportionalFalloff,
  symmetryX: boolean
): void {
  const pos = geo.getAttribute('position');
  const r2 = radius * radius;
  const v = new THREE.Vector3();
  const mirAnchor = new THREE.Vector3(-anchorPos.x, anchorPos.y, anchorPos.z);
  const mirDelta = new THREE.Vector3(-deltaLocal.x, deltaLocal.y, deltaLocal.z);

  const calcW = (d: number) => {
    const t = Math.max(0, 1 - d / radius);
    if (falloff === 'sharp') return t * t;
    if (falloff === 'sphere') return Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
    return t * t * (3 - 2 * t);
  };

  for (let i = 0; i < pos.count; i++) {
    v.set(origPos[i * 3], origPos[i * 3 + 1], origPos[i * 3 + 2]);
    let mx = 0, my = 0, mz = 0;
    const d2 = v.distanceToSquared(anchorPos);
    if (d2 < r2) {
      const w = calcW(Math.sqrt(d2));
      mx += deltaLocal.x * w;
      my += deltaLocal.y * w;
      mz += deltaLocal.z * w;
    } else if (symmetryX && Math.abs(anchorPos.x) > 0.02) {
      const md2 = v.distanceToSquared(mirAnchor);
      if (md2 < r2) {
        const w = calcW(Math.sqrt(md2));
        mx += mirDelta.x * w;
        my += mirDelta.y * w;
        mz += mirDelta.z * w;
      }
    }
    pos.setXYZ(i, v.x + mx, v.y + my, v.z + mz);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

// ---------- 5) Shape Keys (Facial Expressions / Blendshapes) ----------

export function evaluateShapeKeysIntoPositions(
  basePositions: number[],
  shapeKeys: ModelingShapeKey[] | undefined
): number[] {
  if (!shapeKeys || shapeKeys.length === 0) return basePositions;
  const out = [...basePositions];
  for (const sk of shapeKeys) {
    if (sk.weight <= 0.001 || sk.positions.length !== out.length) continue;
    for (let i = 0; i < out.length; i++) {
      out[i] += (sk.positions[i] - basePositions[i]) * sk.weight;
    }
  }
  return out;
}

// ---------- 6) Anime Toon Gradient, MatCap Clay & Procedural UV Textures ----------

let cachedToonRamp: THREE.DataTexture | null = null;
export function getToonGradientTexture(): THREE.DataTexture {
  if (cachedToonRamp) return cachedToonRamp;
  // Crisp 3-step anime cel ramp: shadow / mid / lit
  const data = new Uint8Array([
    85, 85, 95, 255,
    175, 175, 185, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  cachedToonRamp = tex;
  return tex;
}

let cachedMatCap: THREE.CanvasTexture | null = null;
export function getClayMatCapTexture(): THREE.CanvasTexture {
  if (cachedMatCap) return cachedMatCap;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(92, 76, 12, 128, 128, 128);
  grad.addColorStop(0, '#ffd8c4');
  grad.addColorStop(0.35, '#d48d72');
  grad.addColorStop(0.75, '#7c3f34');
  grad.addColorStop(1, '#261414');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedMatCap = tex;
  return tex;
}

export function generateProceduralTextureDataUrl(preset: ProceduralTexturePreset): string {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d')!;
  if (preset === 'anime_eye') {
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, 256, 256);
    const g = ctx.createLinearGradient(0, 30, 0, 225);
    g.addColorStop(0, '#020617');
    g.addColorStop(0.45, '#00a2ff');
    g.addColorStop(0.85, '#38bdf8');
    g.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(128, 130, 74, 92, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#020617';
    ctx.beginPath(); ctx.ellipse(128, 126, 30, 42, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(98, 92, 18, 22, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(158, 152, 9, 0, Math.PI * 2); ctx.fill();
  } else if (preset === 'hair_ring') {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#0f172a');
    g.addColorStop(0.28, '#1e3a8a');
    g.addColorStop(0.36, '#7dd3fc');
    g.addColorStop(0.44, '#0284c7');
    g.addColorStop(1, '#090f20');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    for (let x = 0; x < 256; x += 12) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
    }
  } else if (preset === 'blush_face') {
    ctx.fillStyle = '#fde2c8'; ctx.fillRect(0, 0, 256, 256);
    for (const cx of [70, 186]) {
      const g = ctx.createRadialGradient(cx, 150, 4, cx, 150, 38);
      g.addColorStop(0, 'rgba(255, 86, 120, 0.58)');
      g.addColorStop(1, 'rgba(255, 86, 120, 0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, 150, 38, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(128, 175, 16, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  } else if (preset === 'fabric') {
    ctx.fillStyle = '#1e293b'; ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 8) {
      for (let x = 0; x < 256; x += 8) {
        ctx.fillStyle = ((x + y) / 8) % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.18)';
        ctx.fillRect(x, y, 8, 8);
      }
    }
  } else if (preset === 'carbon') {
    ctx.fillStyle = '#0f1219'; ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 16) {
      for (let x = 0; x < 256; x += 16) {
        ctx.fillStyle = ((x / 16 + y / 16) % 2 === 0) ? '#1f2937' : '#111827';
        ctx.fillRect(x, y, 16, 8);
        ctx.fillStyle = ((x / 16 + y / 16) % 2 === 0) ? '#111827' : '#1f2937';
        ctx.fillRect(x, y + 8, 16, 8);
      }
    }
  } else {
    // brushed_metal
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#94a3b8'); g.addColorStop(0.5, '#cbd5e1'); g.addColorStop(1, '#64748b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      ctx.fillStyle = `rgba(255,255,255,${(Math.sin(y * 1.7) * 0.5 + 0.5) * 0.14})`;
      ctx.fillRect(0, y, 256, 1);
    }
  }
  return c.toDataURL('image/png');
}
