import * as THREE from 'three';
import { getAssetObjectUrl } from '../storage/assetStore.ts';
import { resolveTextureByInput } from './assetIds.ts';
import { getBuiltinTexture, type BuiltinTextureId } from './textureLibrary.ts';
import type {
  DecalFace,
  PartDecalConfig,
  PartEffectConfig,
  PartEffectDirection,
  SceneObject,
} from './types.ts';

let sharedParticleTex: THREE.CanvasTexture | null = null;
let sharedSparkleTex: THREE.CanvasTexture | null = null;
let sharedSmokeTex: THREE.CanvasTexture | null = null;
let sharedFireTex: THREE.CanvasTexture | null = null;
let sharedExplosionTex: THREE.CanvasTexture | null = null;

function createSeededRand(seed: number) {
  let s = (seed % 2147483647) || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function getSoftParticleTexture(): THREE.CanvasTexture {
  if (sharedParticleTex) return sharedParticleTex;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 2, c, c, c);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.82)');
  grad.addColorStop(0.66, 'rgba(255,255,255,0.24)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  sharedParticleTex = tex;
  return tex;
}

function getSparkleTexture(): THREE.CanvasTexture {
  if (sharedSparkleTex) return sharedSparkleTex;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 1, c, c, c * 0.65);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.38)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(255,255,255,0.98)';
  ctx.beginPath();
  ctx.moveTo(c, 3);
  ctx.lineTo(c + 6, c - 6);
  ctx.lineTo(size - 3, c);
  ctx.lineTo(c + 6, c + 6);
  ctx.lineTo(c, size - 3);
  ctx.lineTo(c - 6, c + 6);
  ctx.lineTo(3, c);
  ctx.lineTo(c - 6, c - 6);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  sharedSparkleTex = tex;
  return tex;
}

/**
 * Multi-lobe turbulent cloud puff texture (matches fluffy layered smoke reference).
 */
function getSmokePuffTexture(): THREE.CanvasTexture {
  if (sharedSmokeTex) return sharedSmokeTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = createSeededRand(4177);
  const c = size * 0.5;

  // Soft cloudy lobes built from overlapping turbulent radial puffs
  for (let i = 0; i < 48; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.72) * (size * 0.25);
    const px = c + Math.cos(ang) * dist;
    const py = c + Math.sin(ang) * dist;
    const r = size * (0.14 + rand() * 0.19) * (1 - dist / (size * 0.42));
    const shade = Math.round(188 + rand() * 62);
    const alpha = 0.09 + rand() * 0.13;
    const g = ctx.createRadialGradient(px - r * 0.18, py - r * 0.22, r * 0.08, px, py, r);
    g.addColorStop(0, `rgba(${shade},${shade},${Math.min(255, shade + 4)},${alpha})`);
    g.addColorStop(0.55, `rgba(${Math.round(shade * 0.92)},${Math.round(shade * 0.92)},${Math.round(shade * 0.94)},${alpha * 0.65})`);
    g.addColorStop(1, 'rgba(200,205,212,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Smooth radial edge fade so sprite edges are 100% invisible
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(c, c, size * 0.12, c, c, size * 0.48);
  mask.addColorStop(0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.65, 'rgba(255,255,255,0.75)');
  mask.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  sharedSmokeTex = tex;
  return tex;
}

/**
 * Multi-tongue jagged licking flame sprite (matches layered fire reference).
 */
function getFireFlameTexture(): THREE.CanvasTexture {
  if (sharedFireTex) return sharedFireTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = createSeededRand(9923);

  // Outer warm orange-red licking tongues
  for (let i = 0; i < 16; i++) {
    const cx = size * (0.28 + rand() * 0.44);
    const cy = size * (0.48 + rand() * 0.28);
    const w = size * (0.09 + rand() * 0.11);
    const h = size * (0.26 + rand() * 0.28);
    const lean = (rand() - 0.5) * size * 0.14;
    const g = ctx.createLinearGradient(cx, cy + h * 0.35, cx + lean, cy - h * 0.78);
    g.addColorStop(0, 'rgba(255,115,24,0.48)');
    g.addColorStop(0.45, 'rgba(255,175,38,0.42)');
    g.addColorStop(0.85, 'rgba(255,95,20,0.16)');
    g.addColorStop(1, 'rgba(255,70,10,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx - w, cy + h * 0.25);
    ctx.quadraticCurveTo(cx - w * 0.55, cy - h * 0.28, cx + lean, cy - h * 0.78);
    ctx.quadraticCurveTo(cx + w * 0.6, cy - h * 0.22, cx + w, cy + h * 0.25);
    ctx.quadraticCurveTo(cx, cy + h * 0.42, cx - w, cy + h * 0.25);
    ctx.fill();
  }

  // Hot white-yellow inner flame core
  for (let i = 0; i < 7; i++) {
    const cx = size * (0.36 + rand() * 0.28);
    const cy = size * (0.58 + rand() * 0.16);
    const rx = size * (0.07 + rand() * 0.08);
    const ry = size * (0.16 + rand() * 0.14);
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, ry);
    g.addColorStop(0, 'rgba(255,252,210,0.85)');
    g.addColorStop(0.45, 'rgba(255,212,68,0.55)');
    g.addColorStop(1, 'rgba(255,140,20,0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx / ry, 1);
    ctx.translate(-cx, -cy);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, ry, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(size * 0.5, size * 0.55, size * 0.1, size * 0.5, size * 0.5, size * 0.48);
  mask.addColorStop(0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.7, 'rgba(255,255,255,0.72)');
  mask.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  sharedFireTex = tex;
  return tex;
}

/**
 * Fiery explosion sprite with hot orange-gold center and dark smoky wisps (matches explosion reference).
 */
function getExplosionBlastTexture(): THREE.CanvasTexture {
  if (sharedExplosionTex) return sharedExplosionTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = createSeededRand(7731);
  const c = size * 0.5;

  // Outer billowing soot/smoke rim wisps
  for (let i = 0; i < 34; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = size * (0.14 + rand() * 0.24);
    const px = c + Math.cos(ang) * dist;
    const py = c + Math.sin(ang) * dist;
    const r = size * (0.11 + rand() * 0.14);
    const g = ctx.createRadialGradient(px, py, 1, px, py, r);
    g.addColorStop(0, `rgba(92,86,82,${0.25 + rand() * 0.22})`);
    g.addColorStop(0.6, 'rgba(64,60,58,0.16)');
    g.addColorStop(1, 'rgba(50,48,46,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fiery orange outer flare lobes
  for (let i = 0; i < 18; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = rand() * (size * 0.16);
    const px = c + Math.cos(ang) * dist;
    const py = c + Math.sin(ang) * dist;
    const r = size * (0.13 + rand() * 0.14);
    const g = ctx.createRadialGradient(px, py, 1, px, py, r);
    g.addColorStop(0, 'rgba(255,155,34,0.65)');
    g.addColorStop(0.5, 'rgba(249,95,20,0.42)');
    g.addColorStop(1, 'rgba(180,55,12,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Incandescent yellow-white blast core
  const core = ctx.createRadialGradient(c, c, 2, c, c, size * 0.26);
  core.addColorStop(0, 'rgba(255,250,196,0.98)');
  core.addColorStop(0.45, 'rgba(255,202,48,0.86)');
  core.addColorStop(0.85, 'rgba(249,115,22,0.28)');
  core.addColorStop(1, 'rgba(249,115,22,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.26, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(c, c, size * 0.12, c, c, size * 0.49);
  mask.addColorStop(0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.7, 'rgba(255,255,255,0.82)');
  mask.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  sharedExplosionTex = tex;
  return tex;
}

export interface ParticleEmitterRuntime {
  points: THREE.Points;
  config: PartEffectConfig;
  positions: Float32Array;
  velocities: Float32Array;
  ages: Float32Array;
  lifetimes: Float32Array;
  ageNorms: Float32Array;
  spins: Float32Array;
  spinRates: Float32Array;
  count: number;
}

const PARTICLE_VERT = /* glsl */ `
  attribute float aAgeNorm;
  attribute float aSpin;
  attribute float aRand;
  uniform float uSizeStart;
  uniform float uSizeMid;
  uniform float uSizeEnd;
  uniform float uPixelRatio;
  uniform float uProjectionScale;
  varying float vAgeNorm;
  varying float vSpin;
  varying float vRand;
  void main() {
    vAgeNorm = clamp(aAgeNorm, 0.0, 1.0);
    vSpin = aSpin;
    vRand = aRand;
    float s = vAgeNorm < 0.5
      ? mix(uSizeStart, uSizeMid, smoothstep(0.0, 0.5, vAgeNorm))
      : mix(uSizeMid, uSizeEnd, smoothstep(0.5, 1.0, vAgeNorm));
    s *= (0.78 + aRand * 0.44);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.85, -mvPos.z);
    gl_PointSize = clamp(s * (uProjectionScale / dist) * uPixelRatio, 2.0, 240.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform vec3 uSecondaryColor;
  uniform float uHasSecondary;
  uniform float uTintMix;
  uniform float uOpacity;
  varying float vAgeNorm;
  varying float vSpin;
  varying float vRand;
  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float c = cos(vSpin);
    float s = sin(vSpin);
    vec2 rotUv = vec2(c * centered.x - s * centered.y, s * centered.x + c * centered.y) + 0.5;
    if (rotUv.x < 0.0 || rotUv.x > 1.0 || rotUv.y < 0.0 || rotUv.y > 1.0) discard;
    vec4 tex = texture2D(uMap, rotUv);
    if (tex.a < 0.015) discard;
    vec3 tint = uHasSecondary > 0.5 ? mix(uColor, uSecondaryColor, vAgeNorm) : uColor;
    vec3 finalRgb = mix(tex.rgb, tex.rgb * tint, uTintMix);
    float fadeIn = smoothstep(0.0, 0.14, vAgeNorm);
    float fadeOut = 1.0 - smoothstep(0.6, 1.0, vAgeNorm);
    float alpha = tex.a * uOpacity * fadeIn * fadeOut;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(finalRgb, clamp(alpha, 0.0, 1.0));
  }
`;

function resolveDirectionVector(dir: PartEffectDirection | undefined, out: THREE.Vector3) {
  switch (dir) {
    case 'down':
      out.set(0, -1, 0);
      break;
    case 'forward':
      out.set(0, 0, -1);
      break;
    case 'back':
      out.set(0, 0, 1);
      break;
    case 'left':
      out.set(-1, 0, 0);
      break;
    case 'right':
      out.set(1, 0, 0);
      break;
    case 'outward': {
      const th = Math.random() * Math.PI * 2;
      const z = Math.random() * 2 - 1;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      out.set(r * Math.cos(th), z, r * Math.sin(th));
      break;
    }
    case 'up':
    default:
      out.set(0, 1, 0);
      break;
  }
}

const _dirTmp = new THREE.Vector3();

function spawnParticleState(
  em: ParticleEmitterRuntime,
  i: number,
  randomAge: boolean
) {
  const { positions, velocities, ages, lifetimes, ageNorms, spins, spinRates, config } = em;
  const isSmoke = config.type === 'smoke';
  const isFire = config.type === 'fire';
  const isExplosion = config.type === 'explosion';
  const isSparkles = config.type === 'sparkles';

  const offset = config.offset || [0, 0, 0];
  const spawnDist = Math.max(
    0,
    config.spawnDistance ?? (isSparkles ? 0.55 : isExplosion ? 0.25 : 0.2)
  );
  const spread = Math.max(
    0,
    config.spread ?? (isExplosion ? 1.85 : isSparkles ? 1.1 : isSmoke ? 0.55 : isFire ? 0.36 : 0.5)
  );

  // Sample spherical spawn offset within spawnDist around configured offset
  const th = Math.random() * Math.PI * 2;
  const phi = Math.acos(2 * Math.random() - 1);
  const rad = Math.cbrt(Math.random()) * spawnDist;
  positions[i * 3] = (offset[0] || 0) + rad * Math.sin(phi) * Math.cos(th);
  positions[i * 3 + 1] = (offset[1] || 0) + rad * Math.cos(phi);
  positions[i * 3 + 2] = (offset[2] || 0) + rad * Math.sin(phi) * Math.sin(th);

  resolveDirectionVector(config.direction ?? (isExplosion ? 'outward' : 'up'), _dirTmp);
  _dirTmp.x += (Math.random() - 0.5) * 2 * spread;
  _dirTmp.y += (Math.random() - 0.5) * 2 * spread;
  _dirTmp.z += (Math.random() - 0.5) * 2 * spread;
  if (_dirTmp.lengthSq() < 0.0001) _dirTmp.set(0, 1, 0);
  _dirTmp.normalize();

  const defaultSpd = isSmoke ? 1.35 : isFire ? 2.1 : isExplosion ? 3.2 : isSparkles ? 1.1 : 1.4;
  const baseSpd = Math.max(0.05, config.speed ?? defaultSpd);
  const spd = baseSpd * (0.7 + Math.random() * 0.6);
  velocities[i * 3] = _dirTmp.x * spd;
  velocities[i * 3 + 1] = _dirTmp.y * spd;
  velocities[i * 3 + 2] = _dirTmp.z * spd;

  const baseLife = Math.max(
    0.2,
    config.lifetime ?? (isSmoke ? 2.6 : isFire ? 1.05 : isExplosion ? 1.25 : 1.6)
  );
  lifetimes[i] = baseLife * (0.74 + Math.random() * 0.52);
  ages[i] = randomAge ? Math.random() * lifetimes[i] : 0;
  ageNorms[i] = lifetimes[i] > 0 ? ages[i] / lifetimes[i] : 0;
  spins[i] = isFire ? (Math.random() - 0.5) * 0.45 : Math.random() * Math.PI * 2;
  spinRates[i] = isFire ? (Math.random() - 0.5) * 0.6 : (Math.random() - 0.5) * 1.45;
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
  const height = Math.max(1.2, Math.min(18, (ef.size || 1) * 2.8));
  const topRadius = 0.08;
  const bottomRadius = Math.max(0.45, Math.min(6, (ef.size || 1) * 1.15));
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, height, 24, 1, true);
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
  if (ef.offset) mesh.position.set(ef.offset[0] || 0, ef.offset[1] || 0, ef.offset[2] || 0);
  return mesh;
}

function createBeamMesh(ef: PartEffectConfig): THREE.Mesh {
  const length = Math.max(1.5, Math.min(24, (ef.size || 1) * 3.5));
  const width = Math.max(0.14, Math.min(2.5, (ef.size || 1) * 0.35));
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
  if (ef.offset) mesh.position.set(ef.offset[0] || 0, ef.offset[1] || 0, ef.offset[2] || 0);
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
  const count = Math.max(8, Math.min(96, Math.round(ef.rate || 24)));
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const ages = new Float32Array(count);
  const lifetimes = new Float32Array(count);
  const ageNorms = new Float32Array(count);
  const spins = new Float32Array(count);
  const spinRates = new Float32Array(count);
  const rands = new Float32Array(count);

  for (let i = 0; i < count; i++) rands[i] = Math.random();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aAgeNorm', new THREE.BufferAttribute(ageNorms, 1));
  geo.setAttribute('aSpin', new THREE.BufferAttribute(spins, 1));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rands, 1));

  const isSmoke = ef.type === 'smoke';
  const isFire = ef.type === 'fire';
  const isExplosion = ef.type === 'explosion';
  const isSparkles = ef.type === 'sparkles';

  const baseSize = Math.max(0.1, Math.min(8.0, ef.size || (isSmoke || isExplosion ? 1.15 : 0.85)));
  const sizeStart = Math.max(0.05, Math.min(10.0, ef.sizeStart ?? (isSmoke ? baseSize * 0.55 : isExplosion ? baseSize * 0.45 : baseSize * 0.75)));
  const sizeMid = Math.max(0.05, Math.min(12.0, ef.sizeMid ?? (isSmoke ? baseSize * 1.15 : isExplosion ? baseSize * 1.45 : baseSize)));
  const sizeEnd = Math.max(0.0, Math.min(14.0, ef.sizeEnd ?? (isSmoke ? baseSize * 1.65 : isExplosion ? baseSize * 1.8 : baseSize * 0.2)));

  const tex = isSmoke
    ? getSmokePuffTexture()
    : isFire
    ? getFireFlameTexture()
    : isExplosion
    ? getExplosionBlastTexture()
    : isSparkles
    ? getSparkleTexture()
    : getSoftParticleTexture();

  const defaultColor = isFire
    ? '#ffffff'
    : isSmoke
    ? '#cbd5e1'
    : isExplosion
    ? '#ffffff'
    : '#38bdf8';

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uColor: { value: new THREE.Color(ef.color || defaultColor) },
      uSecondaryColor: { value: new THREE.Color(ef.secondaryColor || ef.color || defaultColor) },
      uHasSecondary: { value: ef.secondaryColor ? 1.0 : 0.0 },
      uTintMix: { value: isFire || isExplosion ? 0.45 : 1.0 },
      uOpacity: {
        value: Math.max(
          0.08,
          Math.min(1.0, (ef.opacity ?? (isSmoke ? 0.58 : isExplosion ? 0.86 : 0.88)) * (ef.intensity ?? 1))
        ),
      },
      uSizeStart: { value: sizeStart },
      uSizeMid: { value: sizeMid },
      uSizeEnd: { value: sizeEnd },
      uPixelRatio: { value: Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1) },
      uProjectionScale: { value: 320.0 },
    },
    vertexShader: PARTICLE_VERT,
    fragmentShader: PARTICLE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: isSmoke || isExplosion ? THREE.NormalBlending : THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.renderOrder = isSmoke || isExplosion ? 5 : 6;
  points.frustumCulled = false;

  const runtime: ParticleEmitterRuntime = {
    points,
    config: ef,
    positions,
    velocities,
    ages,
    lifetimes,
    ageNorms,
    spins,
    spinRates,
    count,
  };

  for (let i = 0; i < count; i++) {
    spawnParticleState(runtime, i, true);
  }
  return runtime;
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
        const { positions, velocities, ages, lifetimes, ageNorms, spins, spinRates, count, config } = em;
        const isSmoke = config.type === 'smoke';
        const isFire = config.type === 'fire';
        const isExplosion = config.type === 'explosion';
        for (let i = 0; i < count; i++) {
          ages[i] += step;
          if (ages[i] >= lifetimes[i]) {
            spawnParticleState(em, i, false);
          } else {
            positions[i * 3] += velocities[i * 3] * step;
            positions[i * 3 + 1] += velocities[i * 3 + 1] * step;
            positions[i * 3 + 2] += velocities[i * 3 + 2] * step;
            spins[i] += spinRates[i] * step;
            ageNorms[i] = lifetimes[i] > 0 ? Math.min(1, ages[i] / lifetimes[i]) : 1;

            if (isSmoke) {
              velocities[i * 3] += Math.sin(elapsedSec * 1.45 + i) * 0.22 * step;
              velocities[i * 3 + 2] += Math.cos(elapsedSec * 1.25 + i * 0.7) * 0.22 * step;
            } else if (isFire) {
              velocities[i * 3 + 1] += 0.45 * step;
              velocities[i * 3] += Math.sin(elapsedSec * 4.2 + i) * 0.35 * step;
            } else if (isExplosion) {
              const drag = Math.max(0.1, 1 - 1.45 * step);
              velocities[i * 3] *= drag;
              velocities[i * 3 + 1] = velocities[i * 3 + 1] * drag + 0.35 * step;
              velocities[i * 3 + 2] *= drag;
            }
          }
        }
        const posAttr = em.points.geometry.getAttribute('position') as THREE.BufferAttribute;
        const ageAttr = em.points.geometry.getAttribute('aAgeNorm') as THREE.BufferAttribute;
        const spinAttr = em.points.geometry.getAttribute('aSpin') as THREE.BufferAttribute;
        if (posAttr) posAttr.needsUpdate = true;
        if (ageAttr) ageAttr.needsUpdate = true;
        if (spinAttr) spinAttr.needsUpdate = true;
      }
    }
  });
}
