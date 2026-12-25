import * as THREE from 'three';
import type { SceneObject } from './types.ts';

let sharedWaterNormalTex: THREE.CanvasTexture | null = null;
let sharedWaterFoamTex: THREE.CanvasTexture | null = null;

function buildSeamlessNoise(x: number, y: number, freq: number, seed: number): number {
  const px = (x * freq * Math.PI * 2) / 1;
  const py = (y * freq * Math.PI * 2) / 1;
  return (
    Math.sin(px + seed) * Math.cos(py - seed * 0.7) +
    0.5 * Math.sin(px * 2.0 - py * 1.0 + seed * 1.7) +
    0.25 * Math.cos(px * 3.0 + py * 2.0 - seed * 2.3)
  );
}

/**
 * Generates a seamless tileable water normal map so ripples shimmer naturally
 * under directional light, sky reflections, and grazing angles.
 */
export function getSharedWaterNormalTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  if (sharedWaterNormalTex) return sharedWaterNormalTex;
  const size = 256;
  const heightField = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const h =
        buildSeamlessNoise(u, v, 2, 0.4) * 0.45 +
        buildSeamlessNoise(u, v, 4, 2.1) * 0.3 +
        buildSeamlessNoise(u, v, 7, 4.9) * 0.18 +
        buildSeamlessNoise(u, v, 11, 1.3) * 0.08;
      heightField[y * size + x] = h;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const strength = 2.6;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = heightField[y * size + ((x - 1 + size) % size)];
      const r = heightField[y * size + ((x + 1) % size)];
      const u = heightField[((y - 1 + size) % size) * size + x];
      const d = heightField[((y + 1) % size) * size + x];
      let nx = (l - r) * strength;
      let ny = (u - d) * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.userData.shared = true;
  tex.needsUpdate = true;
  sharedWaterNormalTex = tex;
  return tex;
}

/**
 * Generates a subtle tileable caustic/foam shimmer map for water albedo.
 */
export function getSharedWaterCausticTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  if (sharedWaterFoamTex) return sharedWaterFoamTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n1 = Math.sin(u * Math.PI * 6 + Math.cos(v * Math.PI * 4) * 1.4);
      const n2 = Math.cos(v * Math.PI * 6 - Math.sin(u * Math.PI * 4) * 1.3);
      const caustic = Math.pow(Math.max(0, 1 - Math.abs(n1 + n2) * 0.58), 3.0);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.min(255, Math.round(180 + caustic * 75));
      img.data[idx + 1] = Math.min(255, Math.round(230 + caustic * 25));
      img.data[idx + 2] = 255;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.userData.shared = true;
  tex.needsUpdate = true;
  sharedWaterFoamTex = tex;
  return tex;
}

export function isWaterObject(obj: SceneObject | null | undefined): boolean {
  if (!obj) return false;
  return obj.type === 'water' || obj.isWater === true;
}

/**
 * Builds a subdivided water volume material using MeshPhysicalMaterial extended
 * with gentle animated surface ripples via normal scroll + Fresnel feel.
 */
export function createWaterVolumeMaterial(
  obj: SceneObject,
  maxAnisotropy = 4,
  options?: { realisticMode?: boolean; specularBoost?: number }
): THREE.MeshPhysicalMaterial {
  const normalMap = getSharedWaterNormalTexture(maxAnisotropy).clone();
  const causticMap = getSharedWaterCausticTexture(maxAnisotropy).clone();
  normalMap.needsUpdate = true;
  causticMap.needsUpdate = true;

  const repX = Math.max(0.5, obj.textureRepeat ? obj.textureRepeat[0] : obj.scale[0] / 6);
  const repZ = Math.max(0.5, obj.textureRepeat ? obj.textureRepeat[1] : obj.scale[2] / 6);
  normalMap.repeat.set(repX, repZ);
  causticMap.repeat.set(repX * 0.85, repZ * 0.85);

  const isReal = options?.realisticMode !== false;
  const specBoost = options?.specularBoost ?? 1.2;
  const waveStrength = obj.waterWaveStrength ?? 0.55;
  const baseOpacity = obj.material.opacity >= 0.99 ? 0.58 : Math.max(0.08, Math.min(0.98, obj.material.opacity));
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(obj.material.color || '#0ea5e9'),
    map: causticMap,
    normalMap,
    normalScale: new THREE.Vector2(waveStrength, waveStrength),
    roughness: isReal ? Math.min(0.09, Math.max(0.02, obj.material.roughness ?? 0.04)) : Math.min(0.18, Math.max(0.04, obj.material.roughness ?? 0.08)),
    metalness: isReal ? 0.06 : 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: isReal ? 0.025 : 0.06,
    reflectivity: 1.0,
    ior: 1.333,
    specularIntensity: isReal ? 1.35 * specBoost : 1.0,
    specularColor: new THREE.Color('#ffffff'),
    transparent: true,
    opacity: baseOpacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: isReal ? 2.35 * specBoost : 1.5,
  });

  if (isReal) {
    // Physical Schlick Fresnel grazing-angle mirror boost (clear view looking down, bright reflection at shallow angle)
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        vec3 _fresnelV = normalize(vViewPosition);
        float _fresnelCos = clamp(abs(dot(normalize(normal), _fresnelV)), 0.0, 1.0);
        float _fresnelR = 0.02 + 0.98 * pow(1.0 - _fresnelCos, 4.0);
        gl_FragColor.a = clamp(mix(gl_FragColor.a * 0.78, 0.96, _fresnelR), 0.12, 0.98);
        `
      );
    };
  }

  mat.userData.isAnimatedWater = true;
  mat.userData.waterWaveSpeed = obj.waterWaveSpeed ?? 1.0;
  mat.userData.waterWaveStrength = waveStrength;
  mat.userData.waterBaseRepeat = [repX, repZ];
  return mat;
}

const _waterInvQuat = new THREE.Quaternion();
const _waterEuler = new THREE.Euler();
const _waterLocal = new THREE.Vector3();

/**
 * Checks whether a world-space point is inside any visible water volume (OBB check).
 */
export function findWaterVolumeAtPoint(
  point: THREE.Vector3,
  objects: SceneObject[]
): { obj: SceneObject; surfaceY: number; depth: number } | null {
  let best: { obj: SceneObject; surfaceY: number; depth: number } | null = null;

  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i];
    if (!obj.visible || obj.negate || !isWaterObject(obj)) continue;
    const sx = Math.max(0.05, Math.abs(obj.scale[0]));
    const sy = Math.max(0.05, Math.abs(obj.scale[1]));
    const sz = Math.max(0.05, Math.abs(obj.scale[2]));

    _waterLocal.set(point.x - obj.position[0], point.y - obj.position[1], point.z - obj.position[2]);
    if (obj.rotation[0] !== 0 || obj.rotation[1] !== 0 || obj.rotation[2] !== 0) {
      _waterEuler.set(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
      _waterInvQuat.setFromEuler(_waterEuler).invert();
      _waterLocal.applyQuaternion(_waterInvQuat);
    }

    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    if (
      Math.abs(_waterLocal.x) <= hx + 0.05 &&
      Math.abs(_waterLocal.z) <= hz + 0.05 &&
      _waterLocal.y >= -hy - 0.1 &&
      _waterLocal.y <= hy + 0.15
    ) {
      const surfaceY = obj.position[1] + hy;
      const depth = Math.max(0, surfaceY - point.y);
      if (!best || surfaceY > best.surfaceY) {
        best = { obj, surfaceY, depth };
      }
    }
  }
  return best;
}

/**
 * Animates all scrolling water materials inside a scene root without GC allocation.
 */
export function updateAnimatedWaterInRoot(root: THREE.Object3D, elapsedSec: number) {
  root.traverse((node) => {
    if (!(node as THREE.Mesh).isMesh) return;
    const mat = (node as THREE.Mesh).material as THREE.MeshPhysicalMaterial | THREE.MeshBasicMaterial | undefined;
    if (!mat) return;
    if (mat.userData?.isAnimatedWater) {
      const phys = mat as THREE.MeshPhysicalMaterial;
      const spd = Number(phys.userData.waterWaveSpeed ?? 1.0);
      const t = elapsedSec * spd;
      if (phys.normalMap) {
        phys.normalMap.offset.set((t * 0.055) % 1, (t * 0.032) % 1);
      }
      if (phys.map) {
        phys.map.offset.set((-t * 0.025) % 1, (t * 0.018) % 1);
      }
    } else if (mat.userData?.isWaterCausticOverlay) {
      const spd = Number(mat.userData.waterWaveSpeed ?? 1.0);
      const t = elapsedSec * spd;
      if (mat.map) {
        mat.map.offset.set((t * 0.042) % 1, (-t * 0.034) % 1);
      }
    }
  });
}

/**
 * Re-projects a BoxGeometry's UVs directly from the mesh's world scale so textures
 * TILE cleanly on stretched walls/floors instead of stretching the image.
 */
export function applyWorldTiledBoxUVs(
  geo: THREE.BufferGeometry,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
  tileSizeWorld = 4.0,
  manualRepeat?: [number, number]
): THREE.BufferGeometry {
  const cloned = geo.clone();
  const pos = cloned.attributes.position;
  const norm = cloned.attributes.normal;
  const uv = cloned.attributes.uv;
  if (!pos || !norm || !uv) return cloned;

  const multU = manualRepeat ? Math.max(0.05, manualRepeat[0]) : 1;
  const multV = manualRepeat ? Math.max(0.05, manualRepeat[1]) : 1;
  const sx = Math.max(0.1, Math.abs(scaleX));
  const sy = Math.max(0.1, Math.abs(scaleY));
  const sz = Math.max(0.1, Math.abs(scaleZ));
  const denom = Math.max(0.25, tileSizeWorld);

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    let u = 0;
    let v = 0;
    if (ny >= nx && ny >= nz) {
      // Top / bottom face -> X by Z
      u = (px + 0.5) * (manualRepeat ? multU : sx / denom);
      v = (pz + 0.5) * (manualRepeat ? multV : sz / denom);
    } else if (nx >= ny && nx >= nz) {
      // Left / right face -> Z by Y
      u = (pz + 0.5) * (manualRepeat ? multU : sz / denom);
      v = (py + 0.5) * (manualRepeat ? multV : sy / denom);
    } else {
      // Front / back face -> X by Y
      u = (px + 0.5) * (manualRepeat ? multU : sx / denom);
      v = (py + 0.5) * (manualRepeat ? multV : sy / denom);
    }
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  cloned.userData.shared = false;
  return cloned;
}
