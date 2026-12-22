import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { getAssetObjectUrl } from '../storage/assetStore.ts';
import type { StudioOutfitPartSpec } from './types.ts';

const dataUrlTextureCache = new Map<string, THREE.Texture>();
const loadedModelCache = new Map<string, THREE.Object3D>();
const pendingModelLoads = new Map<string, Promise<THREE.Object3D | null>>();

const gltfLoader = new GLTFLoader();
const objLoader = new OBJLoader();

function buildLocalWedgeGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  shape.lineTo(0.5, 0.5);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -0.5);
  geo.computeVertexNormals();
  return geo;
}

export function getCustom2DTexture(
  dataUrl: string,
  onReady?: () => void
): THREE.Texture {
  const cached = dataUrlTextureCache.get(dataUrl);
  if (cached) return cached;

  const img = new Image();
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.userData.shared = true;
  img.onload = () => {
    tex.needsUpdate = true;
    onReady?.();
  };
  img.src = dataUrl;

  if (dataUrlTextureCache.size > 48) {
    const firstKey = dataUrlTextureCache.keys().next().value;
    if (firstKey) dataUrlTextureCache.delete(firstKey);
  }
  dataUrlTextureCache.set(dataUrl, tex);
  return tex;
}

export async function loadCustomOutfitModel(
  assetId: string,
  format: 'glb' | 'gltf' | 'obj' = 'glb'
): Promise<THREE.Object3D | null> {
  const cached = loadedModelCache.get(assetId);
  if (cached) return cached.clone(true);

  let inflight = pendingModelLoads.get(assetId);
  if (!inflight) {
    inflight = (async () => {
      try {
        const url = await getAssetObjectUrl(assetId);
        if (!url) return null;
        const root = await new Promise<THREE.Object3D>((resolve, reject) => {
          if (format === 'obj') {
            objLoader.load(url, resolve, undefined, reject);
          } else {
            gltfLoader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
          }
        });

        // Normalize model center to origin and normalize largest dimension to ~0.7m
        const box = new THREE.Box3().setFromObject(root);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const normScale = 0.72 / maxDim;

        const wrapper = new THREE.Group();
        root.position.sub(center);
        wrapper.add(root);
        wrapper.scale.setScalar(normScale);

        const baker = new THREE.Group();
        baker.add(wrapper);
        baker.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const m = child as THREE.Mesh;
            if (m.geometry) m.geometry.userData.shared = true;
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const mat of mats) {
              if (!mat) continue;
              const std = mat as THREE.MeshStandardMaterial;
              if (std.map) std.map.userData.shared = true;
              if (std.normalMap) std.normalMap.userData.shared = true;
              if (std.roughnessMap) std.roughnessMap.userData.shared = true;
              if (std.metalnessMap) std.metalnessMap.userData.shared = true;
              if (std.emissiveMap) std.emissiveMap.userData.shared = true;
            }
          }
        });
        loadedModelCache.set(assetId, baker);
        return baker;
      } catch {
        return null;
      } finally {
        pendingModelLoads.delete(assetId);
      }
    })();
    pendingModelLoads.set(assetId, inflight);
  }

  const base = await inflight;
  return base ? base.clone(true) : null;
}

export function cloneWithTint(
  source: THREE.Object3D,
  tintColor?: string
): THREE.Object3D {
  const clone = source.clone(true);
  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      if (m.material) {
        const origMats = Array.isArray(m.material) ? m.material : [m.material];
        const clonedMats = origMats.map((mat) => {
          const cm = mat.clone() as THREE.MeshStandardMaterial;
          if (tintColor && cm.color) cm.color.set(tintColor);
          return cm;
        });
        m.material = Array.isArray(m.material) ? clonedMats : clonedMats[0];
      }
    }
  });
  return clone;
}

export function buildStudioPartsGroup(
  parts: StudioOutfitPartSpec[],
  tintColor?: string
): THREE.Group {
  const grp = new THREE.Group();
  for (const part of parts) {
    let geo: THREE.BufferGeometry;
    if (part.shape === 'sphere') {
      geo = new THREE.SphereGeometry(0.5, 16, 12);
    } else if (part.shape === 'cylinder') {
      geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
    } else if (part.shape === 'wedge') {
      geo = buildLocalWedgeGeo();
    } else {
      geo = new RoundedBoxGeometry(1, 1, 1, 2, 0.08);
    }
    const mat = new THREE.MeshStandardMaterial({
      color: tintColor || part.color || '#3b82f6',
      roughness: part.roughness ?? 0.45,
      metalness: part.metalness ?? 0.1,
      emissive: part.emissive ? new THREE.Color(part.emissive) : new THREE.Color('#000000'),
      emissiveIntensity: part.emissiveIntensity ?? 0,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(part.position[0], part.position[1], part.position[2]);
    mesh.rotation.set(part.rotation[0], part.rotation[1], part.rotation[2]);
    mesh.scale.set(part.scale[0], part.scale[1], part.scale[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    grp.add(mesh);
  }
  return grp;
}
