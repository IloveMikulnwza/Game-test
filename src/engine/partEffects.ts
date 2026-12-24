import * as THREE from 'three';
import { getAssetObjectUrl } from '../storage/assetStore.ts';
import { resolveTextureByInput } from './assetIds.ts';
import { getBuiltinTexture, type BuiltinTextureId } from './textureLibrary.ts';
import type { DecalFace, PartDecalConfig, PartEffectConfig, SceneObject } from './types.ts';

let sharedParticleTex: THREE.CanvasTexture | null = null;
let sharedSparkleTex: THREE.CanvasTexture | null = null;

function getSoftParticleTexture(): THREE.CanvasTexture {
  if (sharedParticleTex) return sharedParticleTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.userData.shared = true;
  sharedParticleTex = tex;
  return tex;
}

function getSparkleTexture(): THREE.CanvasTexture {
  if (sharedSparkleTex) return sharedSparkleTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 1, c, c, c * 0.6);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.3)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  // 4-point star flare
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.moveTo(c, 2);
  ctx.lineTo(c + 4, c - 4);
  ctx.lineTo(size - 2, c);
  ctx.lineTo(c + 4, c + 4);
  ctx.lineTo(c, size - 2);
  ctx.lineTo(c - 4, c + 4);
  ctx.lineTo(2, c);
  ctx.lineTo(c - 4, c - 4);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.userData.shared = true;
  sharedSparkleTex = tex;
  return tex;
}

export interface ParticleEmitterRuntime {
  points: THREE.Points;
  config: PartEffectConfig;
  positions: Float32Array;
  velocities: Float32Array;
  ages: Float32Array;
  lifetimes: Float32Array;
  count: number;
}

const VOLUMETRIC_CONE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VOLUMETRIC_CONE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    float edgeFade = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.35);
    float lengthFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
    float dust = 0.85 + 0.15 * sin(vUv.x * 18.0 + uTime * 0.9) * cos(vUv.y * 8.0 - uTime * 0.6);
    float alpha = edgeFade * lengthFade * uOpacity * dust;
    gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.85));
  }
`;

function createVolumetricConeMesh(ef: PartEffectConfig): THREE.Mesh {
  const height = Math.max(1.2, Math.min(18, ef.size * 2.8));
  const topRadius = 0.08;
  const bottomRadius = Math.max(0.45, Math.min(6, ef.size * 1.15));
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, height, 24, 1, true);
  // Shift down so apex starts near the part center
  geo.translate(0, -height * 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(ef.color || '#fef08a') },
      uOpacity: { value: Math.max(0.04, Math.min(0.65, ef.opacity ?? 0.24)) },
      uTime: { value: 0 },
    },
    vertexShader: VOLUMETRIC_CONE_VERT,
    fragmentShader: VOLUMETRIC_CONE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4;
  mesh.userData.isVolumetricShader = true;
  return mesh;
}

function createBeamMesh(ef: PartEffectConfig): THREE.Mesh {
  const length = Math.max(1.5, Math.min(24, ef.size * 3.5));
  const width = Math.max(0.14, Math.min(2.5, ef.size * 0.35));
  const geo = new THREE.CylinderGeometry(width * 0.5, width * 0.5, length, 16, 1, true);
  geo.translate(0, length * 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(ef.color || '#38bdf8') },
      uOpacity: { value: Math.max(0.08, Math.min(0.8, ef.opacity ?? 0.45)) },
      uTime: { value: 0 },
    },
    vertexShader: VOLUMETRIC_CONE_VERT,
    fragmentShader: VOLUMETRIC_CONE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4;
  mesh.userData.isVolumetricShader = true;
  return mesh;
}

function createHighlightShell(obj: SceneObject, ef: PartEffectConfig): THREE.Mesh {
  const geo =
    obj.type === 'sphere'
      ? new THREE.SphereGeometry(0.535, 18, 12)
      : obj.type === 'cylinder'
      ? new THREE.CylinderGeometry(0.53, 0.53, 1.05, 18)
      : new THREE.BoxGeometry(1.06, 1.06, 1.06);
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(ef.color || '#38bdf8'),
    transparent: true,
    opacity: Math.max(0.08, Math.min(0.65, ef.opacity ?? 0.28)),
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  return mesh;
}

function createParticleEmitter(ef: PartEffectConfig): ParticleEmitterRuntime {
  const count = Math.max(12, Math.min(64, Math.round(ef.rate || 24)));
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const ages = new Float32Array(count);
  const lifetimes = new Float32Array(count);
  const baseLife = Math.max(0.4, ef.lifetime ?? (ef.type === 'smoke' ? 2.4 : ef.type === 'fire' ? 1.1 : 1.6));

  const resetParticle = (i: number, randomAge = false) => {
    const spread = ef.type === 'sparkles' ? 0.65 : 0.35;
    positions[i * 3] = (Math.random() - 0.5) * spread * 2;
    positions[i * 3 + 1] = (Math.random() - 0.5) * (ef.type === 'sparkles' ? spread * 2 : 0.25);
    positions[i * 3 + 2] = (Math.random() - 0.5) * spread * 2;
    const spd = Math.max(0.2, ef.speed || (ef.type === 'smoke' ? 1.4 : ef.type === 'fire' ? 2.2 : 1.2));
    velocities[i * 3] = (Math.random() - 0.5) * spd * (ef.type === 'sparkles' ? 1.3 : 0.45);
    velocities[i * 3 + 1] =
      ef.type === 'sparkles' ? (Math.random() - 0.2) * spd * 0.9 : (0.55 + Math.random() * 0.65) * spd;
    velocities[i * 3 + 2] = (Math.random() - 0.5) * spd * (ef.type === 'sparkles' ? 1.3 : 0.45);
    lifetimes[i] = baseLife * (0.7 + Math.random() * 0.6);
    ages[i] = randomAge ? Math.random() * lifetimes[i] : 0;
  };

  for (let i = 0; i < count; i++) resetParticle(i, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const isSmoke = ef.type === 'smoke';
  const mat = new THREE.PointsMaterial({
    color: new THREE.Color(ef.color || (ef.type === 'fire' ? '#fb923c' : ef.type === 'smoke' ? '#94a3b8' : '#fef08a')),
    map: ef.type === 'sparkles' ? getSparkleTexture() : getSoftParticleTexture(),
    size: Math.max(0.15, Math.min(3.5, (ef.size || 0.7) * (isSmoke ? 1.3 : 0.75))),
    transparent: true,
    opacity: Math.max(0.12, Math.min(0.95, ef.opacity ?? (isSmoke ? 0.46 : 0.85))),
    blending: isSmoke ? THREE.NormalBlending : THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.renderOrder = 5;
  points.frustumCulled = false;

  return {
    points,
    config: ef,
    positions,
    velocities,
    ages,
    lifetimes,
    count,
  };
}

function positionDecalOnFace(plane: THREE.Mesh, face: DecalFace) {
  const eps = 0.504;
  switch (face) {
    case 'front':
      plane.position.set(0, 0, eps);
      plane.rotation.set(0, 0, 0);
      break;
    case 'back':
      plane.position.set(0, 0, -eps);
      plane.rotation.set(0, Math.PI, 0);
      break;
    case 'right':
      plane.position.set(eps, 0, 0);
      plane.rotation.set(0, Math.PI * 0.5, 0);
      break;
    case 'left':
      plane.position.set(-eps, 0, 0);
      plane.rotation.set(0, -Math.PI * 0.5, 0);
      break;
    case 'top':
      plane.position.set(0, eps, 0);
      plane.rotation.set(-Math.PI * 0.5, 0, 0);
      break;
    case 'bottom':
      plane.position.set(0, -eps, 0);
      plane.rotation.set(Math.PI * 0.5, 0, 0);
      break;
  }
}

export function attachPartEffectsAndDecals(
  obj: SceneObject,
  group: THREE.Group,
  maxAnisotropy = 4
) {
  const effects = Array.isArray(obj.effects) ? obj.effects.filter((e) => e.enabled !== false) : [];
  if (effects.length > 0) {
    const emitters: ParticleEmitterRuntime[] = [];
    for (const ef of effects) {
      if (ef.type === 'volumetric_cone') {
        group.add(createVolumetricConeMesh(ef));
      } else if (ef.type === 'beam') {
        group.add(createBeamMesh(ef));
      } else if (ef.type === 'highlight') {
        group.add(createHighlightShell(obj, ef));
      } else {
        const em = createParticleEmitter(ef);
        group.add(em.points);
        emitters.push(em);
      }
    }
    if (emitters.length > 0) {
      group.userData.partEmitters = emitters;
    }
  }

  const decals = Array.isArray(obj.decals) ? obj.decals : [];
  if (decals.length > 0) {
    const pendingCustomDecals: Array<{ mesh: THREE.Mesh; assetId: string }> = [];
    for (const dec of decals) {
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(dec.colorTint || '#ffffff'),
        transparent: true,
        opacity: Math.max(0.05, Math.min(1, dec.opacity ?? 0.96)),
        roughness: 0.45,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        depthWrite: false,
      });

      const resolved = dec.assetId
        ? resolveTextureByInput(dec.assetId)
        : dec.numericId
        ? resolveTextureByInput(dec.numericId)
        : null;

      if (resolved?.textureId && resolved.textureId !== 'none') {
        const builtin = getBuiltinTexture(resolved.textureId as BuiltinTextureId, maxAnisotropy);
        if (builtin) {
          mat.map = builtin;
        }
      } else if (resolved?.customAssetId || dec.assetId) {
        const assetKey = resolved?.customAssetId || dec.assetId!;
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96), mat);
        positionDecalOnFace(plane, dec.face);
        plane.renderOrder = 2;
        plane.userData = { objectId: obj.id, isDecal: true };
        group.add(plane);
        pendingCustomDecals.push({ mesh: plane, assetId: assetKey });
        continue;
      }

      const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96), mat);
      positionDecalOnFace(plane, dec.face);
      plane.renderOrder = 2;
      plane.userData = { objectId: obj.id, isDecal: true };
      group.add(plane);
    }

    if (pendingCustomDecals.length > 0) {
      group.userData.pendingDecals = pendingCustomDecals;
    }
  }
}

export function hydratePendingDecals(
  group: THREE.Group,
  loader: THREE.TextureLoader,
  isCancelled: () => boolean,
  maxAnisotropy: number,
  onLoaded: () => void
) {
  const pending = group.userData.pendingDecals as Array<{ mesh: THREE.Mesh; assetId: string }> | undefined;
  if (!pending || pending.length === 0) return;
  for (const item of pending) {
    getAssetObjectUrl(item.assetId).then((url) => {
      if (!url || isCancelled()) return;
      loader.load(url, (tex) => {
        if (isCancelled()) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAnisotropy;
        tex.needsUpdate = true;
        const m = item.mesh.material as THREE.MeshStandardMaterial;
        if (m) {
          if (m.map && !m.map.userData.shared) m.map.dispose();
          m.map = tex;
          m.needsUpdate = true;
        }
        onLoaded();
      });
    });
  }
}

export function updatePartEffectsInRoot(root: THREE.Object3D, dt: number, elapsedSec: number) {
  const step = Math.min(0.05, Math.max(0.001, dt));
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh && mesh.userData?.isVolumetricShader) {
      const mat = mesh.material as THREE.ShaderMaterial;
      if (mat?.uniforms?.uTime) {
        mat.uniforms.uTime.value = elapsedSec;
      }
    }
    const emitters = node.userData?.partEmitters as ParticleEmitterRuntime[] | undefined;
    if (emitters && emitters.length > 0) {
      for (const em of emitters) {
        const { positions, velocities, ages, lifetimes, count, config } = em;
        const isSparkles = config.type === 'sparkles';
        const isSmoke = config.type === 'smoke';
        for (let i = 0; i < count; i++) {
          ages[i] += step;
          if (ages[i] >= lifetimes[i]) {
            const spread = isSparkles ? 0.65 : 0.35;
            positions[i * 3] = (Math.random() - 0.5) * spread * 2;
            positions[i * 3 + 1] = (Math.random() - 0.5) * (isSparkles ? spread * 2 : 0.2);
            positions[i * 3 + 2] = (Math.random() - 0.5) * spread * 2;
            const spd = Math.max(0.2, config.speed || (isSmoke ? 1.4 : 2.0));
            velocities[i * 3] = (Math.random() - 0.5) * spd * (isSparkles ? 1.3 : 0.45);
            velocities[i * 3 + 1] = isSparkles
              ? (Math.random() - 0.2) * spd * 0.9
              : (0.55 + Math.random() * 0.65) * spd;
            velocities[i * 3 + 2] = (Math.random() - 0.5) * spd * (isSparkles ? 1.3 : 0.45);
            ages[i] = 0;
          } else {
            positions[i * 3] += velocities[i * 3] * step;
            positions[i * 3 + 1] += velocities[i * 3 + 1] * step;
            positions[i * 3 + 2] += velocities[i * 3 + 2] * step;
            if (isSmoke) {
              velocities[i * 3] += Math.sin(elapsedSec * 1.4 + i) * 0.12 * step;
            }
          }
        }
        const attr = em.points.geometry.getAttribute('position') as THREE.BufferAttribute;
        if (attr) attr.needsUpdate = true;
      }
    }
  });
}
