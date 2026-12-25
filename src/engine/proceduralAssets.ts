import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  buildCsgRecipeGeometry,
  buildSubtractedGeometry,
  isCsgSupportedObject,
} from './csgUtils.ts';
import {
  buildStudioPartsGroup,
  cloneWithTint,
  getCustom2DTexture,
  loadCustomOutfitModel,
} from './customAssetRuntime.ts';
import { DEFAULT_OUTFIT } from './outfitCatalog.ts';
import { getBuiltinPbrMaps, getBuiltinTexture, type BuiltinTextureId } from './textureLibrary.ts';
import { attachPartEffectsAndDecals } from './partEffects.ts';
import {
  applyWorldTiledBoxUVs,
  createWaterVolumeMaterial,
  getSharedWaterCausticTexture,
  isWaterObject,
} from './waterSystem.ts';
import type {
  ArmAccessory,
  AvatarOutfitConfig,
  ClothingFaceKey,
  FaceStyle,
  FaceTextureMap,
  HumanoidConfig,
  LegAccessory,
  OutfitAttachBone,
  PantsPattern,
  SceneObject,
  ShirtPattern,
  ShoulderAccessory,
} from './types.ts';

/**
 * Generates a subtle stud-grid procedural CanvasTexture reminiscent of Roblox baseplates,
 * keeping textures 100% procedural with zero external network requests.
 */
export function createBaseplateStudTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d4dbe5';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.lineWidth = 2;
  const step = size / 4;
  for (let i = 0; i <= 4; i += 1) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const cx = col * step + step * 0.5;
      const cy = row * step + step * 0.5;
      const r = step * 0.24;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
      ctx.beginPath();
      ctx.arc(cx + 1.5, cy + 1.5, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(15, 23, 42, 0.10)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a soft radial contact shadow texture for grounding objects and avatar.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.2)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a right-triangle wedge geometry centered at origin with unit dimensions (1x1x1).
 */
export function createWedgeGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  shape.lineTo(0.5, 0.5);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Roblox-style CornerWedgePart centered at origin within [-0.5, 0.5]^3:
 * Base covers y = -0.5, apex rises to (+0.5, +0.5, +0.5).
 */
export function createCornerWedgeGeometry(): THREE.BufferGeometry {
  // Vertices:
  // A = (-0.5, -0.5, -0.5)
  // B = ( 0.5, -0.5, -0.5)
  // C = ( 0.5, -0.5,  0.5)
  // D = (-0.5, -0.5,  0.5)
  // T = ( 0.5,  0.5,  0.5)
  const positions = new Float32Array([
    // Base triangle 1 (A, B, C) facing -Y
    -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5,
    // Base triangle 2 (A, C, D) facing -Y
    -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5, 0.5,
    // Vertical back-right face (B, T, C) facing +X
    0.5, -0.5, -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, 0.5,
    // Vertical front face (D, C, T) facing +Z
    -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5,
    // Sloped face 1 (A, T, B) facing +Y / -Z
    -0.5, -0.5, -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, -0.5,
    // Sloped face 2 (A, D, T) facing -X / +Y
    -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, 0.5, 0.5, 0.5,
  ]);
  const uvs = new Float32Array([
    // Base -Y (A, B, C) and (A, C, D)
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
    // Right face +X (B, T, C) viewed from outside: left=+Z, right=-Z, up=+Y
    1, 0, 0, 1, 0, 0,
    // Front face +Z (D, C, T) viewed from outside: left=-X, right=+X, up=+Y
    0, 0, 1, 0, 1, 1,
    // Sloped face +Y/-Z (A, T, B) viewed from outside: left=+X, right=-X, up=+Y/+Z
    1, 0, 0, 1, 0, 0,
    // Sloped face -X/+Y (A, D, T) viewed from outside: left=-Z, right=+Z, up=+Y/+X
    0, 0, 1, 0, 1, 1,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

export function createConeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(0.5, 1, 24);
  geo.computeVertexNormals();
  return geo;
}

export function createTorusGeometry(): THREE.BufferGeometry {
  const geo = new THREE.TorusGeometry(0.36, 0.14, 16, 32);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved Archway spanning [-0.5, 0.5]^3 with an open semicircular doorway through Z.
 */
export function createArchGeometry(): THREE.BufferGeometry {
  const outer = new THREE.Shape();
  outer.moveTo(-0.5, -0.5);
  outer.lineTo(-0.22, -0.5);
  outer.lineTo(-0.22, -0.02);
  outer.absarc(0, -0.02, 0.22, Math.PI, 0, true);
  outer.lineTo(0.22, -0.5);
  outer.lineTo(0.5, -0.5);
  outer.lineTo(0.5, 0.5);
  outer.lineTo(-0.5, 0.5);
  outer.closePath();

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: 1,
    bevelEnabled: false,
    curveSegments: 16,
    steps: 1,
  });
  geo.translate(0, 0, -0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 4-Step solid staircase spanning [-0.5, 0.5]^3 ascending along +X.
 */
export function createStairsGeometry(steps = 4): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  shape.lineTo(0.5, 0.5);
  const stepW = 1 / steps;
  const stepH = 1 / steps;
  for (let i = steps - 1; i >= 0; i -= 1) {
    const xLeft = -0.5 + i * stepW;
    const yTop = -0.5 + (i + 1) * stepH;
    shape.lineTo(xLeft, yTop);
    if (i > 0) {
      shape.lineTo(xLeft, yTop - stepH);
    }
  }
  shape.lineTo(-0.5, -0.5);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Roblox-style climbable TrussPart spanning [-0.5, 0.5]^3:
 * 4 vertical corner rails + 5 horizontal wrap-around rung rings climbable on all 4 faces.
 */
export function createTrussGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const appendBox = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => {
    const box = new THREE.BoxGeometry(sx, sy, sz);
    box.translate(cx, cy, cz);
    const nonIdx = box.index ? box.toNonIndexed() : box;
    const p = nonIdx.getAttribute('position').array as Float32Array;
    const n = nonIdx.getAttribute('normal').array as Float32Array;
    const u = nonIdx.getAttribute('uv').array as Float32Array;
    for (let i = 0; i < p.length; i++) positions.push(p[i]);
    for (let i = 0; i < n.length; i++) normals.push(n[i]);
    for (let i = 0; i < u.length; i++) uvs.push(u[i]);
    if (nonIdx !== box) nonIdx.dispose();
    box.dispose();
  };

  const rail = 0.11;
  const railOff = 0.5 - rail * 0.5;
  // 4 vertical corner rails
  appendBox(-railOff, 0, -railOff, rail, 1, rail);
  appendBox(railOff, 0, -railOff, rail, 1, rail);
  appendBox(-railOff, 0, railOff, rail, 1, rail);
  appendBox(railOff, 0, railOff, rail, 1, rail);

  // 5 wrap-around horizontal rung frames (bottom, mid-low, mid, mid-high, top)
  const rungH = 0.068;
  const rungThick = 0.095;
  const rungOff = 0.5 - rungThick * 0.5;
  const innerSpan = 1 - rail * 2 + 0.02;
  const yLevels = [-0.466, -0.233, 0, 0.233, 0.466];
  for (let i = 0; i < yLevels.length; i++) {
    const ry = yLevels[i];
    // Front (+Z) & Back (-Z) rungs
    appendBox(0, ry, rungOff, innerSpan, rungH, rungThick);
    appendBox(0, ry, -rungOff, innerSpan, rungH, rungThick);
    // Left (-X) & Right (+X) rungs
    appendBox(rungOff, ry, 0, rungThick, rungH, innerSpan);
    appendBox(-rungOff, ry, 0, rungThick, rungH, innerSpan);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

export interface AvatarRig {
  root: THREE.Group;
  torso: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  headGroup: THREE.Group;
}

const cachedFaceTextures = new Map<FaceStyle, THREE.CanvasTexture>();
const cachedShirtTextures = new Map<string, THREE.CanvasTexture>();
const cachedPantsTextures = new Map<string, THREE.CanvasTexture>();

function getR6FaceTexture(style: FaceStyle = 'classic'): THREE.CanvasTexture {
  const existing = cachedFaceTextures.get(style);
  if (existing) return existing;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  if (style === 'cool') {
    // Stylish sunglasses + smirk
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(size * 0.16, size * 0.30, size * 0.28, size * 0.17, 8);
    ctx.roundRect(size * 0.56, size * 0.30, size * 0.28, size * 0.17, 8);
    ctx.fill();
    ctx.fillRect(size * 0.43, size * 0.34, size * 0.14, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(size * 0.20, size * 0.33, 18, 5);
    ctx.fillRect(size * 0.60, size * 0.33, 18, 5);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(size * 0.36, size * 0.66);
    ctx.quadraticCurveTo(size * 0.52, size * 0.72, size * 0.64, size * 0.61);
    ctx.stroke();
  } else if (style === 'happy') {
    // Cheerful arc eyes + wide grin + rosy cheeks
    ctx.fillStyle = 'rgba(244, 63, 94, 0.28)';
    ctx.beginPath();
    ctx.arc(size * 0.24, size * 0.54, 15, 0, Math.PI * 2);
    ctx.arc(size * 0.76, size * 0.54, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(size * 0.34, size * 0.44, 16, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(size * 0.66, size * 0.44, 16, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.55, 42, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.66, 16, Math.PI, Math.PI * 2);
    ctx.fill();
  } else if (style === 'cyber') {
    // Glowing cyan cyber optics
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.roundRect(size * 0.16, size * 0.33, size * 0.68, size * 0.16, 10);
    ctx.fill();
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(size * 0.22, size * 0.38, size * 0.2, 8);
    ctx.fillRect(size * 0.58, size * 0.38, size * 0.2, 8);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(size * 0.38, size * 0.64);
    ctx.lineTo(size * 0.62, size * 0.64);
    ctx.stroke();
  } else {
    // Classic Roblox R6 eyes (clean vertical black pills) & smooth U-smile
    ctx.fillStyle = '#0f1115';
    ctx.beginPath();
    ctx.ellipse(size * 0.36, size * 0.37, 13, 25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(size * 0.64, size * 0.37, 13, 25, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#0f1115';
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(size * 0.31, size * 0.59);
    ctx.quadraticCurveTo(size * 0.5, size * 0.87, size * 0.69, size * 0.59);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  cachedFaceTextures.set(style, tex);
  return tex;
}

function getShirtPatternTexture(shirtColor: string, pattern: ShirtPattern): THREE.CanvasTexture | null {
  if (pattern === 'solid' || pattern === 'none') return null;
  const key = `${shirtColor}_${pattern}`;
  const existing = cachedShirtTextures.get(key);
  if (existing) return existing;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = shirtColor;
  ctx.fillRect(0, 0, size, size);

  if (pattern === 'stripe') {
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    for (let y = 16; y < size; y += 44) {
      ctx.fillRect(0, y, size, 16);
    }
  } else if (pattern === 'hoodie') {
    ctx.fillStyle = 'rgba(15,23,42,0.28)';
    ctx.fillRect(size * 0.16, size * 0.58, size * 0.68, size * 0.34);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(size * 0.42, 0);
    ctx.lineTo(size * 0.42, size * 0.36);
    ctx.moveTo(size * 0.58, 0);
    ctx.lineTo(size * 0.58, size * 0.36);
    ctx.stroke();
  } else if (pattern === 'armor') {
    ctx.fillStyle = 'rgba(15,23,42,0.34)';
    ctx.fillRect(0, size * 0.46, size, 18);
    ctx.strokeStyle = 'rgba(226,232,240,0.65)';
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, size - 36, size - 36);
    ctx.fillStyle = 'rgba(226,232,240,0.35)';
    ctx.fillRect(size * 0.43, size * 0.2, size * 0.14, size * 0.2);
  } else if (pattern === 'jacket') {
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(size * 0.24, 0, size * 0.52, size);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(size * 0.48, 0, 10, size);
    ctx.fillStyle = '#e2e8f0';
    for (let y = 20; y < size; y += 28) {
      ctx.fillRect(size * 0.49, y, 6, 12);
    }
  } else if (pattern === 'neon') {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = shirtColor;
    ctx.lineWidth = 14;
    ctx.strokeRect(14, 14, size - 28, size - 28);
    ctx.beginPath();
    ctx.moveTo(24, size * 0.5);
    ctx.lineTo(size * 0.36, size * 0.5);
    ctx.lineTo(size * 0.48, size * 0.28);
    ctx.lineTo(size * 0.56, size * 0.72);
    ctx.lineTo(size * 0.66, size * 0.5);
    ctx.lineTo(size - 24, size * 0.5);
    ctx.stroke();
  } else if (pattern === 'jersey') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, size, 24);
    ctx.fillRect(0, size - 22, size, 22);
    ctx.font = 'bold 116px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('7', size * 0.5, size * 0.54);
  } else if (pattern === 'tuxedo') {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(size * 0.32, 0);
    ctx.lineTo(size * 0.68, 0);
    ctx.lineTo(size * 0.5, size * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(size * 0.47, size * 0.52, 14, size * 0.48);
    ctx.fillStyle = '#e2e8f0';
    for (let y = size * 0.62; y < size * 0.92; y += 26) {
      ctx.beginPath();
      ctx.arc(size * 0.5, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  if (cachedShirtTextures.size > 48) {
    const firstKey = cachedShirtTextures.keys().next().value;
    if (firstKey) cachedShirtTextures.delete(firstKey);
  }
  cachedShirtTextures.set(key, tex);
  return tex;
}

function getPantsPatternTexture(
  pantsColor: string,
  skinColor: string,
  pattern: PantsPattern = 'solid'
): THREE.CanvasTexture | null {
  if (pattern === 'solid' || pattern === 'none') return null;
  const key = `${pantsColor}_${pattern === 'shorts' ? skinColor : 'x'}_${pattern}`;
  const existing = cachedPantsTextures.get(key);
  if (existing) return existing;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = pantsColor;
  ctx.fillRect(0, 0, size, size);

  if (pattern === 'jeans') {
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(16, size * 0.38, size - 32, size * 0.25);
    ctx.strokeStyle = 'rgba(245,158,11,0.55)';
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(10, 8, size - 20, size - 22);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(15,23,42,0.4)';
    ctx.fillRect(0, 0, size, 18);
  } else if (pattern === 'cargo') {
    ctx.fillStyle = 'rgba(15,23,42,0.35)';
    ctx.fillRect(0, 0, size, 22);
    ctx.fillRect(18, size * 0.36, size - 36, size * 0.26);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, size * 0.36, size - 36, size * 0.26);
  } else if (pattern === 'shorts') {
    ctx.fillStyle = skinColor;
    ctx.fillRect(0, size * 0.48, size, size * 0.52);
    ctx.fillStyle = 'rgba(15,23,42,0.28)';
    ctx.fillRect(0, size * 0.44, size, 12);
  } else if (pattern === 'stripes') {
    ctx.fillStyle = 'rgba(248,250,252,0.85)';
    ctx.fillRect(size * 0.14, 0, 18, size);
    ctx.fillRect(size * 0.26, 0, 10, size);
  } else if (pattern === 'armor') {
    ctx.fillStyle = 'rgba(15,23,42,0.42)';
    ctx.fillRect(0, size * 0.42, size, 22);
    ctx.strokeStyle = 'rgba(226,232,240,0.65)';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, size - 28, size * 0.36);
    ctx.strokeRect(14, size * 0.54, size - 28, size * 0.38);
  } else if (pattern === 'neon') {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = pantsColor;
    ctx.lineWidth = 10;
    ctx.strokeRect(16, 16, size - 32, size - 32);
    ctx.fillStyle = pantsColor;
    ctx.fillRect(size * 0.46, 0, 14, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  if (cachedPantsTextures.size > 48) {
    const firstKey = cachedPantsTextures.keys().next().value;
    if (firstKey) cachedPantsTextures.delete(firstKey);
  }
  cachedPantsTextures.set(key, tex);
  return tex;
}

/**
 * Builds a soft radial light-glow CanvasTexture for pre-baked static light decals.
 */
export function createBakedLightTexture(colorHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const col = new THREE.Color(colorHex);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.78)`);
  grad.addColorStop(0.28, `rgba(${r}, ${g}, ${b}, 0.48)`);
  grad.addColorStop(0.62, `rgba(${r}, ${g}, ${b}, 0.16)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a crisp rectangular contact ambient-occlusion shadow texture for baked stationary objects.
 */
export function createBakedContactAOTexture(strength = 0.62): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  const pad = 16;
  const steps = 14;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const inset = pad * (1 - t);
    const rad = Math.max(2, (1 - t) * 18);
    const alpha = Math.pow(t, 1.85) * (strength / (steps * 0.34));
    ctx.fillStyle = `rgba(4, 7, 14, ${Math.min(0.45, alpha).toFixed(4)})`;
    const x = inset;
    const y = inset;
    const w = size - inset * 2;
    const h = size - inset * 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, rad);
    ctx.fill();
  }
  // Crisp inner footprint seam
  ctx.fillStyle = `rgba(2, 4, 10, ${Math.min(0.75, strength * 0.65).toFixed(3)})`;
  ctx.fillRect(pad + 6, pad + 6, size - (pad + 6) * 2, size - (pad + 6) * 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a seamless classic Roblox R6 beveled-cylinder head using LatheGeometry
 * with smooth rounded top and bottom shoulders (zero cap seam lines).
 */
export function createClassicR6HeadGeometry(
  radius: number,
  height: number,
  radialSegments = 32
): THREE.BufferGeometry {
  const bevelR = Math.min(radius * 0.38, height * 0.24);
  const halfH = height * 0.5;
  const innerR = Math.max(0.001, radius - bevelR);
  const straightHalfH = Math.max(0.001, halfH - bevelR);
  const arcSteps = 8;

  const pts: THREE.Vector2[] = [];
  pts.push(new THREE.Vector2(0, -halfH));
  pts.push(new THREE.Vector2(innerR * 0.92, -halfH));
  for (let i = 0; i <= arcSteps; i += 1) {
    const a = -Math.PI * 0.5 + (i / arcSteps) * (Math.PI * 0.5);
    pts.push(new THREE.Vector2(innerR + Math.cos(a) * bevelR, -straightHalfH + Math.sin(a) * bevelR));
  }
  for (let i = 0; i <= arcSteps; i += 1) {
    const a = (i / arcSteps) * (Math.PI * 0.5);
    pts.push(new THREE.Vector2(innerR + Math.cos(a) * bevelR, straightHalfH + Math.sin(a) * bevelR));
  }
  pts.push(new THREE.Vector2(innerR * 0.92, halfH));
  pts.push(new THREE.Vector2(0, halfH));

  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an authentic classic Roblox R6 character avatar with softly beveled edges
 * matching classic 2:2:1 torso, flush 1:2:1 arms/legs, and classic rounded-cylinder head.
 * Default clothing is 2D; 3D clothing & accessories are optional layers.
 * Grounded cleanly at Y=0.
 */
export function createPlayerAvatar(
  outfitOrShirtColor: AvatarOutfitConfig | string = '#c9cdd3',
  onAsyncVisualReady?: () => void
): AvatarRig {
  const outfit: AvatarOutfitConfig =
    typeof outfitOrShirtColor === 'string'
      ? { ...DEFAULT_OUTFIT, shirtColor: outfitOrShirtColor || DEFAULT_OUTFIT.shirtColor }
      : { ...DEFAULT_OUTFIT, ...outfitOrShirtColor };

  const root = new THREE.Group();
  const hasCustomShirt2d = Boolean(outfit.customShirt2d);
  const hasCustomPants2d = Boolean(outfit.customPants2d);
  const has2DShirt = hasCustomShirt2d || outfit.shirtPattern !== 'none';
  const pants2DPattern: PantsPattern = outfit.pantsPattern || 'solid';
  const has2DPants = hasCustomPants2d || pants2DPattern !== 'none';

  const shirtMap = hasCustomShirt2d
    ? getCustom2DTexture(outfit.customShirt2d!, onAsyncVisualReady)
    : getShirtPatternTexture(outfit.shirtColor, outfit.shirtPattern);
  const pantsMap = hasCustomPants2d
    ? getCustom2DTexture(outfit.customPants2d!, onAsyncVisualReady)
    : getPantsPatternTexture(outfit.pantsColor, outfit.skinColor, pants2DPattern);

  const skinMat = new THREE.MeshStandardMaterial({
    color: outfit.skinColor,
    roughness: 0.62,
    metalness: 0.02,
    shadowSide: THREE.FrontSide,
  });

  const shirtMat = has2DShirt
    ? new THREE.MeshStandardMaterial({
        color: shirtMap ? '#ffffff' : outfit.shirtColor,
        map: shirtMap || undefined,
        roughness: outfit.shirtPattern === 'armor' ? 0.28 : 0.6,
        metalness: outfit.shirtPattern === 'armor' ? 0.42 : 0.03,
        shadowSide: THREE.FrontSide,
      })
    : skinMat;

  const sleeveMat = has2DShirt
    ? new THREE.MeshStandardMaterial({
        color: hasCustomShirt2d ? '#ffffff' : outfit.shirtPattern === 'neon' ? '#090d16' : outfit.shirtColor,
        map: hasCustomShirt2d && shirtMap ? shirtMap : undefined,
        roughness: 0.6,
        metalness: 0.03,
        shadowSide: THREE.FrontSide,
      })
    : skinMat;

  const pantsMat = has2DPants
    ? new THREE.MeshStandardMaterial({
        color: pantsMap ? '#ffffff' : outfit.pantsColor,
        map: pantsMap || undefined,
        roughness: pants2DPattern === 'armor' ? 0.3 : 0.62,
        metalness: pants2DPattern === 'armor' ? 0.38 : 0.03,
        shadowSide: THREE.FrontSide,
      })
    : skinMat;

  // Scale factor so total avatar height ~2.9m in world space while preserving exact R6 1:2:1 / 2:2:1 ratios
  const S = 0.5;

  const hasFaceEntries = (fm?: FaceTextureMap): boolean =>
    Boolean(fm && (fm.front || fm.back || fm.left || fm.right || fm.top || fm.bottom));

  // BoxGeometry face material order in Three.js: [+X (right), -X (left), +Y (top), -Y (bottom), +Z (back), -Z (front)]
  const buildSixFaceMaterials = (
    faceMap: FaceTextureMap | undefined,
    fallbackMat: THREE.Material
  ): THREE.Material[] => {
    const faceOrder: ClothingFaceKey[] = ['right', 'left', 'top', 'bottom', 'back', 'front'];
    return faceOrder.map((faceKey) => {
      const url = faceMap?.[faceKey];
      if (!url) {
        return new THREE.MeshBasicMaterial({ visible: false, transparent: true, opacity: 0 });
      }
      const tex = getCustom2DTexture(url, onAsyncVisualReady);
      return new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: tex,
        transparent: true,
        alphaTest: 0.04,
        roughness: 0.48,
        metalness: 0.04,
        depthWrite: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        shadowSide: THREE.DoubleSide,
      });
    });
  };

  const sleeveOffsetVal =
    outfit.clothingFit?.sleeveOffset ?? outfit.detailedShirt2d?.shellOffset ?? 0;
  const sleeveClearance = Math.max(0.014, 0.018 + sleeveOffsetVal * 0.45) * S;
  const shirt3dBulk = (outfit.clothingFit?.shirt3dBulk ?? 0.03) * S;
  const pants3dBulk = (outfit.clothingFit?.pants3dBulk ?? 0.03) * S;

  const detailedTorsoFaces = outfit.detailedShirt2d?.torso;
  const detailedLeftArmFaces = outfit.detailedShirt2d?.leftArm;
  const detailedRightArmFaces = outfit.detailedShirt2d?.rightArm;
  const detailedWaistFaces = outfit.detailedPants2d?.waist;
  const detailedLeftLegFaces = outfit.detailedPants2d?.leftLeg;
  const detailedRightLegFaces = outfit.detailedPants2d?.rightLeg;

  const hasDetailedTorso = hasFaceEntries(detailedTorsoFaces);
  const hasDetailedLeftArm = hasFaceEntries(detailedLeftArmFaces);
  const hasDetailedRightArm = hasFaceEntries(detailedRightArmFaces);
  const hasDetailedWaist = hasFaceEntries(detailedWaistFaces);
  const hasDetailedLeftLeg = hasFaceEntries(detailedLeftLegFaces);
  const hasDetailedRightLeg = hasFaceEntries(detailedRightLegFaces);

  const isClassicMonochrome2D =
    !hasCustomShirt2d &&
    !hasDetailedLeftArm &&
    !hasDetailedRightArm &&
    outfit.shirtPattern === 'solid' &&
    outfit.shirtColor.toLowerCase() === outfit.skinColor.toLowerCase();

  const effectiveSleeveLenMode =
    outfit.clothingFit?.sleeveLength ||
    outfit.detailedShirt2d?.sleeveLength ||
    (hasDetailedLeftArm || hasDetailedRightArm || hasCustomShirt2d
      ? 'full'
      : isClassicMonochrome2D
      ? 'none'
      : 'short');

  const effectivePantLenMode =
    outfit.clothingFit?.pantLength ||
    outfit.detailedPants2d?.pantLength ||
    'full';

  // Helper: attach 3D Pants piece to a single leg pivot
  const attach3DPantsToLeg = (pivot: THREE.Group, sideSign: number) => {
    const p3 = outfit.pants3d || 'none';
    if (p3 === 'none') return;
    const p3Mat = new THREE.MeshStandardMaterial({
      color: outfit.pants3dColor || '#0f172a',
      roughness: p3 === 'armored' ? 0.26 : 0.52,
      metalness: p3 === 'armored' ? 0.55 : 0.08,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.45,
      metalness: 0.2,
    });
    const B = pants3dBulk;

    if (p3 === 'cargo') {
      const shell = new THREE.Mesh(
        new RoundedBoxGeometry(1.12 * S + B, 1.88 * S, 1.12 * S + B, 2, 0.09 * S),
        p3Mat
      );
      shell.position.y = -0.94 * S;
      shell.castShadow = true;
      const sidePocket = new THREE.Mesh(
        new RoundedBoxGeometry(0.18 * S, 0.58 * S, 0.62 * S, 2, 0.04 * S),
        p3Mat
      );
      sidePocket.position.set(sideSign * (0.6 * S + B * 0.5), -0.82 * S, 0);
      sidePocket.castShadow = true;
      pivot.add(shell, sidePocket);
    } else if (p3 === 'baggy') {
      const upper = new THREE.Mesh(
        new RoundedBoxGeometry(1.15 * S + B, 1.15 * S, 1.15 * S + B, 2, 0.09 * S),
        p3Mat
      );
      upper.position.y = -0.62 * S;
      const flare = new THREE.Mesh(
        new RoundedBoxGeometry(1.25 * S + B, 0.92 * S, 1.25 * S + B, 2, 0.09 * S),
        p3Mat
      );
      flare.position.y = -1.46 * S;
      upper.castShadow = true;
      flare.castShadow = true;
      pivot.add(upper, flare);
    } else if (p3 === 'skirt') {
      const upperShort = new THREE.Mesh(
        new RoundedBoxGeometry(1.1 * S + B, 0.68 * S, 1.1 * S + B, 2, 0.07 * S),
        p3Mat
      );
      upperShort.position.y = -0.35 * S;
      pivot.add(upperShort);
    } else if (p3 === 'armored') {
      const thigh = new THREE.Mesh(
        new RoundedBoxGeometry(1.14 * S + B, 0.9 * S, 1.14 * S + B, 2, 0.08 * S),
        p3Mat
      );
      thigh.position.y = -0.48 * S;
      const shin = new THREE.Mesh(
        new RoundedBoxGeometry(1.18 * S + B, 0.96 * S, 1.18 * S + B, 2, 0.08 * S),
        p3Mat
      );
      shin.position.y = -1.48 * S;
      const kneePlate = new THREE.Mesh(
        new RoundedBoxGeometry(0.75 * S, 0.42 * S, 0.22 * S, 2, 0.05 * S),
        trimMat
      );
      kneePlate.position.set(0, -1.0 * S, -0.61 * S - B * 0.5);
      thigh.castShadow = true;
      shin.castShadow = true;
      pivot.add(thigh, shin, kneePlate);
    } else if (p3 === 'boots') {
      const cuff = new THREE.Mesh(
        new RoundedBoxGeometry(1.18 * S + B, 0.98 * S, 1.2 * S + B, 2, 0.08 * S),
        p3Mat
      );
      cuff.position.y = -1.46 * S;
      const sole = new THREE.Mesh(
        new RoundedBoxGeometry(1.22 * S + B, 0.22 * S, 1.36 * S + B, 2, 0.05 * S),
        trimMat
      );
      sole.position.set(0, -1.89 * S, -0.08 * S);
      cuff.castShadow = true;
      sole.castShadow = true;
      pivot.add(cuff, sole);
    }
  };

  // Helper: attach Leg Accessory to left or right leg
  const attachLegAccessory = (
    pivot: THREE.Group,
    acc: LegAccessory | undefined,
    color: string | undefined,
    sideSign: number
  ) => {
    if (!acc || acc === 'none') return;
    const mat = new THREE.MeshStandardMaterial({
      color: color || '#334155',
      roughness: acc === 'greave' ? 0.25 : 0.45,
      metalness: acc === 'greave' || acc === 'rocket' ? 0.55 : 0.15,
    });
    if (acc === 'kneepad') {
      const pad = new THREE.Mesh(new RoundedBoxGeometry(0.84 * S, 0.46 * S, 0.26 * S, 2, 0.06 * S), mat);
      pad.position.set(0, -0.98 * S, -0.58 * S);
      const strap = new THREE.Mesh(
        new RoundedBoxGeometry(1.12 * S, 0.16 * S, 1.1 * S, 2, 0.03 * S),
        new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6 })
      );
      strap.position.set(0, -0.98 * S, 0);
      pad.castShadow = true;
      pivot.add(pad, strap);
    } else if (acc === 'holster') {
      const strap = new THREE.Mesh(
        new RoundedBoxGeometry(1.1 * S, 0.18 * S, 1.1 * S, 2, 0.03 * S),
        new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.65 })
      );
      strap.position.set(0, -0.56 * S, 0);
      const pouch = new THREE.Mesh(new RoundedBoxGeometry(0.28 * S, 0.62 * S, 0.46 * S, 2, 0.05 * S), mat);
      pouch.position.set(sideSign * 0.6 * S, -0.62 * S, 0);
      pouch.castShadow = true;
      pivot.add(strap, pouch);
    } else if (acc === 'greave') {
      const plate = new THREE.Mesh(new RoundedBoxGeometry(1.1 * S, 0.92 * S, 0.26 * S, 2, 0.06 * S), mat);
      plate.position.set(0, -1.42 * S, -0.56 * S);
      plate.castShadow = true;
      pivot.add(plate);
    } else if (acc === 'anklet') {
      const glowMat = new THREE.MeshStandardMaterial({
        color: color || '#38bdf8',
        emissive: new THREE.Color(color || '#38bdf8'),
        emissiveIntensity: 0.55,
        roughness: 0.22,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6 * S, 0.07 * S, 8, 18), glowMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(0, -1.78 * S, 0);
      pivot.add(ring);
    } else if (acc === 'rocket') {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * S, 0.22 * S, 0.64 * S, 12), mat);
      pod.position.set(sideSign * 0.6 * S, -1.55 * S, 0.14 * S);
      pod.castShadow = true;
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.14 * S, 0.26 * S, 10),
        new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 0.9 })
      );
      flame.rotation.x = Math.PI;
      flame.position.set(sideSign * 0.6 * S, -1.95 * S, 0.14 * S);
      pivot.add(pod, flame);
    }
  };

  // Classic R6 legs: 1x2x1 flush down to Y=0 with crisp bevel so leg shadows never detach from the feet
  const legGeo = new RoundedBoxGeometry(0.99 * S, 2.02 * S, 0.99 * S, 3, 0.025 * S);

  const buildLeg = (
    sideX: number,
    sideSign: number,
    legAcc?: LegAccessory,
    legAccCol?: string,
    legFaces?: FaceTextureMap,
    hasDetailedFaces?: boolean
  ) => {
    const pivot = new THREE.Group();
    pivot.position.set(sideX, 2.0 * S, 0);

    // Skin base under detailed per-face pants (or cropped pants) so transparent pixels show real skin
    const baseMat = hasDetailedFaces || effectivePantLenMode !== 'full' ? skinMat : pantsMat;
    const leg = new THREE.Mesh(legGeo, baseMat);
    leg.position.y = -1.005 * S;
    leg.castShadow = true;
    leg.receiveShadow = true;
    pivot.add(leg);

    // Flush flat sole pad inside the rounded foot base so the shadow attaches continuously right at Y=0
    const solePad = new THREE.Mesh(
      new THREE.BoxGeometry(0.95 * S, 0.08 * S, 0.95 * S),
      effectivePantLenMode === 'full' ? pantsMat : baseMat
    );
    solePad.position.y = -1.965 * S;
    solePad.castShadow = true;
    solePad.receiveShadow = true;
    pivot.add(solePad);

    const pantH =
      effectivePantLenMode === 'short'
        ? 0.96 * S
        : effectivePantLenMode === 'knee'
        ? 1.38 * S
        : 2.01 * S;
    const pantCenterY = -pantH * 0.5;

    if (hasDetailedFaces) {
      const shellW = 0.98 * S + sleeveClearance;
      const shellGeo = new THREE.BoxGeometry(shellW, pantH, shellW);
      const legShell = new THREE.Mesh(shellGeo, buildSixFaceMaterials(legFaces, pantsMat));
      legShell.position.y = pantCenterY;
      legShell.castShadow = true;
      legShell.receiveShadow = true;
      pivot.add(legShell);
    } else if (has2DPants && effectivePantLenMode !== 'full') {
      const shellW = 0.98 * S + sleeveClearance;
      const legShell = new THREE.Mesh(
        new RoundedBoxGeometry(shellW, pantH, shellW, 2, 0.07 * S),
        pantsMat
      );
      legShell.position.y = pantCenterY;
      legShell.castShadow = true;
      legShell.receiveShadow = true;
      pivot.add(legShell);
    }

    attach3DPantsToLeg(pivot, sideSign);
    attachLegAccessory(pivot, legAcc, legAccCol, sideSign);
    return pivot;
  };

  const leftLegPivot = buildLeg(
    -0.498 * S,
    -1,
    outfit.leftLegAccessory,
    outfit.leftLegColor,
    detailedLeftLegFaces,
    hasDetailedLeftLeg
  );
  const rightLegPivot = buildLeg(
    0.498 * S,
    1,
    outfit.rightLegAccessory,
    outfit.rightLegColor,
    detailedRightLegFaces,
    hasDetailedRightLeg
  );

  // Classic R6 torso: exact 2x2x1 proportion with crisp subtle rounded bevel
  const torso = new THREE.Mesh(
    new RoundedBoxGeometry(1.985 * S, 1.985 * S, 1.0 * S, 3, 0.055 * S),
    hasDetailedTorso ? skinMat : shirtMat
  );
  torso.position.y = 3.0 * S;
  torso.castShadow = true;
  torso.receiveShadow = true;

  // Per-face 6-sided 2D Torso Shirt overlay shell (renders Front/Back/Left/Right/Top/Bottom cleanly!)
  if (hasDetailedTorso) {
    const tShellGeo = new THREE.BoxGeometry(
      1.98 * S + sleeveClearance,
      1.98 * S + sleeveClearance * 0.6,
      1.0 * S + sleeveClearance
    );
    const torsoShell = new THREE.Mesh(tShellGeo, buildSixFaceMaterials(detailedTorsoFaces, shirtMat));
    torsoShell.castShadow = true;
    torsoShell.receiveShadow = true;
    torso.add(torsoShell);
  }

  // Per-face 6-sided 2D Waist overlay shell (top of Pants on lower torso/hip)
  if (hasDetailedWaist) {
    const wShellGeo = new THREE.BoxGeometry(
      2.02 * S + sleeveClearance,
      0.56 * S,
      1.04 * S + sleeveClearance
    );
    const waistShell = new THREE.Mesh(wShellGeo, buildSixFaceMaterials(detailedWaistFaces, pantsMat));
    waistShell.position.y = -0.73 * S;
    waistShell.castShadow = true;
    torso.add(waistShell);
  } else if (
    has2DPants &&
    (hasCustomPants2d ||
      pants2DPattern !== 'solid' ||
      outfit.pantsColor.toLowerCase() !== outfit.shirtColor.toLowerCase())
  ) {
    // Subtle 2D waistband seam only when wearing contrasting pants (keeps classic dummy seam razor-clean)
    const waistTrim = new THREE.Mesh(
      new RoundedBoxGeometry(1.995 * S, 0.1 * S, 1.01 * S, 2, 0.02 * S),
      new THREE.MeshStandardMaterial({ color: outfit.pantsColor, roughness: 0.6 })
    );
    waistTrim.position.y = -0.945 * S;
    torso.add(waistTrim);
  }

  // Optional 3D Skirt ring around waist on torso
  if (outfit.pants3d === 'skirt') {
    const skirtMat = new THREE.MeshStandardMaterial({
      color: outfit.pants3dColor || '#0f172a',
      roughness: 0.52,
      metalness: 0.05,
    });
    const skirt = new THREE.Mesh(
      new RoundedBoxGeometry(2.38 * S, 0.78 * S, 1.48 * S, 3, 0.1 * S),
      skirtMat
    );
    skirt.position.set(0, -1.02 * S, 0);
    skirt.castShadow = true;
    torso.add(skirt);
  }

  // Optional 3D Shirt / Outerwear on Torso
  const shirt3d = outfit.shirt3d || 'none';
  if (shirt3d !== 'none') {
    const s3Mat = new THREE.MeshStandardMaterial({
      color: outfit.shirt3dColor || '#1e293b',
      roughness: shirt3d === 'chestplate' ? 0.25 : 0.5,
      metalness: shirt3d === 'chestplate' ? 0.62 : 0.08,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.35,
      metalness: 0.45,
    });
    if (shirt3d === 'jacket') {
      const leftPanel = new THREE.Mesh(new RoundedBoxGeometry(0.86 * S, 2.04 * S, 1.14 * S, 2, 0.08 * S), s3Mat);
      leftPanel.position.set(-0.58 * S, 0, 0);
      const rightPanel = new THREE.Mesh(new RoundedBoxGeometry(0.86 * S, 2.04 * S, 1.14 * S, 2, 0.08 * S), s3Mat);
      rightPanel.position.set(0.58 * S, 0, 0);
      const backPanel = new THREE.Mesh(new RoundedBoxGeometry(2.08 * S, 2.04 * S, 0.38 * S, 2, 0.06 * S), s3Mat);
      backPanel.position.set(0, 0, 0.4 * S);
      const collar = new THREE.Mesh(new RoundedBoxGeometry(1.56 * S, 0.26 * S, 0.85 * S, 2, 0.05 * S), s3Mat);
      collar.position.set(0, 0.98 * S, 0.16 * S);
      [leftPanel, rightPanel, backPanel, collar].forEach((m) => {
        m.castShadow = true;
        torso.add(m);
      });
    } else if (shirt3d === 'hoodie') {
      const bodyShell = new THREE.Mesh(new RoundedBoxGeometry(2.1 * S, 2.06 * S, 1.14 * S, 3, 0.1 * S), s3Mat);
      bodyShell.castShadow = true;
      const pocket = new THREE.Mesh(new RoundedBoxGeometry(1.36 * S, 0.62 * S, 0.2 * S, 2, 0.05 * S), s3Mat);
      pocket.position.set(0, -0.45 * S, -0.58 * S);
      const hoodBack = new THREE.Mesh(new RoundedBoxGeometry(1.42 * S, 0.68 * S, 0.62 * S, 2, 0.1 * S), s3Mat);
      hoodBack.position.set(0, 1.02 * S, 0.42 * S);
      hoodBack.rotation.x = -0.25;
      torso.add(bodyShell, pocket, hoodBack);
    } else if (shirt3d === 'vest') {
      const leftVest = new THREE.Mesh(new RoundedBoxGeometry(0.84 * S, 1.96 * S, 1.12 * S, 2, 0.08 * S), s3Mat);
      leftVest.position.set(-0.58 * S, 0.02 * S, 0);
      const rightVest = new THREE.Mesh(new RoundedBoxGeometry(0.84 * S, 1.96 * S, 1.12 * S, 2, 0.08 * S), s3Mat);
      rightVest.position.set(0.58 * S, 0.02 * S, 0);
      const backVest = new THREE.Mesh(new RoundedBoxGeometry(2.06 * S, 1.96 * S, 0.36 * S, 2, 0.06 * S), s3Mat);
      backVest.position.set(0, 0.02 * S, 0.4 * S);
      const clasp = new THREE.Mesh(new RoundedBoxGeometry(0.36 * S, 0.16 * S, 0.2 * S, 1, 0.03 * S), accentMat);
      clasp.position.set(0, -0.2 * S, -0.52 * S);
      torso.add(leftVest, rightVest, backVest, clasp);
    } else if (shirt3d === 'chestplate') {
      const frontPlate = new THREE.Mesh(new RoundedBoxGeometry(1.94 * S, 1.52 * S, 0.38 * S, 3, 0.08 * S), s3Mat);
      frontPlate.position.set(0, 0.2 * S, -0.44 * S);
      const backPlate = new THREE.Mesh(new RoundedBoxGeometry(1.94 * S, 1.52 * S, 0.34 * S, 3, 0.08 * S), s3Mat);
      backPlate.position.set(0, 0.2 * S, 0.44 * S);
      const midStrap = new THREE.Mesh(new RoundedBoxGeometry(2.12 * S, 0.36 * S, 1.12 * S, 2, 0.05 * S), s3Mat);
      midStrap.position.set(0, -0.68 * S, 0);
      const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.22 * S, 0), accentMat);
      crest.position.set(0, 0.32 * S, -0.66 * S);
      [frontPlate, backPlate, midStrap, crest].forEach((m) => {
        m.castShadow = true;
        torso.add(m);
      });
    } else if (shirt3d === 'trenchcoat') {
      const leftCoat = new THREE.Mesh(new RoundedBoxGeometry(0.92 * S, 2.75 * S, 1.18 * S, 2, 0.08 * S), s3Mat);
      leftCoat.position.set(-0.6 * S, -0.34 * S, 0);
      const rightCoat = new THREE.Mesh(new RoundedBoxGeometry(0.92 * S, 2.75 * S, 1.18 * S, 2, 0.08 * S), s3Mat);
      rightCoat.position.set(0.6 * S, -0.34 * S, 0);
      const backCoat = new THREE.Mesh(new RoundedBoxGeometry(2.16 * S, 2.75 * S, 0.42 * S, 2, 0.06 * S), s3Mat);
      backCoat.position.set(0, -0.34 * S, 0.42 * S);
      const highCollar = new THREE.Mesh(new RoundedBoxGeometry(1.66 * S, 0.42 * S, 0.88 * S, 2, 0.05 * S), s3Mat);
      highCollar.position.set(0, 1.06 * S, 0.16 * S);
      [leftCoat, rightCoat, backCoat, highCollar].forEach((m) => {
        m.castShadow = true;
        torso.add(m);
      });
    }
  }

  // Optional 3D Torso Front/Waist Accessory (บนตัว)
  const torsoAcc = outfit.torsoAccessory || 'none';
  if (torsoAcc !== 'none') {
    const tMat = new THREE.MeshStandardMaterial({
      color: outfit.torsoAccessoryColor || '#ef4444',
      roughness: torsoAcc === 'medal' || torsoAcc === 'belt' ? 0.25 : 0.48,
      metalness: torsoAcc === 'medal' || torsoAcc === 'belt' ? 0.65 : 0.08,
    });
    if (torsoAcc === 'scarf') {
      const wrap = new THREE.Mesh(new RoundedBoxGeometry(1.66 * S, 0.34 * S, 1.24 * S, 2, 0.08 * S), tMat);
      wrap.position.set(0, 0.92 * S, 0);
      const tail = new THREE.Mesh(new RoundedBoxGeometry(0.46 * S, 0.98 * S, 0.16 * S, 2, 0.04 * S), tMat);
      tail.position.set(0.28 * S, 0.36 * S, -0.62 * S);
      tail.rotation.z = -0.14;
      torso.add(wrap, tail);
    } else if (torsoAcc === 'bowtie') {
      const knot = new THREE.Mesh(new RoundedBoxGeometry(0.2 * S, 0.18 * S, 0.14 * S, 2, 0.04 * S), tMat);
      knot.position.set(0, 0.78 * S, -0.58 * S);
      const wingL = new THREE.Mesh(new THREE.ConeGeometry(0.22 * S, 0.36 * S, 4), tMat);
      wingL.rotation.z = -Math.PI * 0.5;
      wingL.position.set(-0.24 * S, 0.78 * S, -0.58 * S);
      const wingR = new THREE.Mesh(new THREE.ConeGeometry(0.22 * S, 0.36 * S, 4), tMat);
      wingR.rotation.z = Math.PI * 0.5;
      wingR.position.set(0.24 * S, 0.78 * S, -0.58 * S);
      torso.add(knot, wingL, wingR);
    } else if (torsoAcc === 'medal') {
      const ribbon = new THREE.Mesh(new RoundedBoxGeometry(0.22 * S, 0.56 * S, 0.08 * S, 1, 0.02 * S), new THREE.MeshStandardMaterial({ color: '#dc2626' }));
      ribbon.position.set(0.42 * S, 0.52 * S, -0.56 * S);
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * S, 0.22 * S, 0.08 * S, 16), tMat);
      coin.rotation.x = Math.PI * 0.5;
      coin.position.set(0.42 * S, 0.22 * S, -0.58 * S);
      torso.add(ribbon, coin);
    } else if (torsoAcc === 'belt') {
      const strap = new THREE.Mesh(new RoundedBoxGeometry(2.14 * S, 0.26 * S, 1.16 * S, 2, 0.04 * S), new THREE.MeshStandardMaterial({ color: '#1c1917', roughness: 0.6 }));
      strap.position.set(0, -0.82 * S, 0);
      const buckle = new THREE.Mesh(new RoundedBoxGeometry(0.46 * S, 0.32 * S, 0.16 * S, 2, 0.04 * S), tMat);
      buckle.position.set(0, -0.82 * S, -0.58 * S);
      torso.add(strap, buckle);
    } else if (torsoAcc === 'bandolier') {
      const sling = new THREE.Mesh(new RoundedBoxGeometry(0.32 * S, 2.45 * S, 1.18 * S, 2, 0.05 * S), tMat);
      sling.rotation.z = 0.68;
      sling.position.set(0, 0.02 * S, 0);
      torso.add(sling);
    } else if (torsoAcc === 'core') {
      const coreGlow = new THREE.MeshStandardMaterial({
        color: outfit.torsoAccessoryColor || '#22d3ee',
        emissive: new THREE.Color(outfit.torsoAccessoryColor || '#22d3ee'),
        emissiveIntensity: 0.9,
        roughness: 0.15,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32 * S, 0.07 * S, 10, 22), new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.25 }));
      ring.position.set(0, 0.24 * S, -0.56 * S);
      const gem = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * S, 0.22 * S, 0.12 * S, 16), coreGlow);
      gem.rotation.x = Math.PI * 0.5;
      gem.position.set(0, 0.24 * S, -0.57 * S);
      torso.add(ring, gem);
    }
  }

  // Optional 3D back accessory attached to torso (+Z is behind the player because face is -Z)
  if (outfit.backAccessory !== 'none') {
    const backMat = new THREE.MeshStandardMaterial({
      color: outfit.backColor,
      roughness: 0.45,
      metalness: 0.15,
    });
    if (outfit.backAccessory === 'cape') {
      const cape = new THREE.Mesh(new RoundedBoxGeometry(1.85 * S, 2.6 * S, 0.12 * S, 2, 0.04 * S), backMat);
      cape.position.set(0, -0.35 * S, 0.64 * S);
      cape.rotation.x = 0.14;
      cape.castShadow = true;
      torso.add(cape);
    } else if (outfit.backAccessory === 'backpack') {
      const pack = new THREE.Mesh(new RoundedBoxGeometry(1.45 * S, 1.5 * S, 0.72 * S, 3, 0.12 * S), backMat);
      pack.position.set(0, 0.02 * S, 0.88 * S);
      pack.castShadow = true;
      const pocket = new THREE.Mesh(
        new RoundedBoxGeometry(1.05 * S, 0.65 * S, 0.25 * S, 2, 0.06 * S),
        new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.55 })
      );
      pocket.position.set(0, -0.25 * S, 0.35 * S);
      pack.add(pocket);
      torso.add(pack);
    } else if (outfit.backAccessory === 'wings') {
      const wingMat = new THREE.MeshStandardMaterial({
        color: outfit.backColor,
        roughness: 0.32,
        metalness: 0.15,
        emissive: new THREE.Color(outfit.backColor),
        emissiveIntensity: 0.18,
      });
      const wingGeo = new RoundedBoxGeometry(1.65 * S, 0.85 * S, 0.12 * S, 2, 0.05 * S);
      const leftWing = new THREE.Mesh(wingGeo, wingMat);
      leftWing.position.set(-1.15 * S, 0.35 * S, 0.68 * S);
      leftWing.rotation.set(0.15, -0.36, 0.28);
      leftWing.castShadow = true;
      const rightWing = new THREE.Mesh(wingGeo, wingMat);
      rightWing.position.set(1.15 * S, 0.35 * S, 0.68 * S);
      rightWing.rotation.set(0.15, 0.36, -0.28);
      rightWing.castShadow = true;
      torso.add(leftWing, rightWing);
    } else if (outfit.backAccessory === 'jetpack') {
      const tankGeo = new THREE.CylinderGeometry(0.28 * S, 0.28 * S, 1.45 * S, 14);
      const tankL = new THREE.Mesh(tankGeo, backMat);
      tankL.position.set(-0.42 * S, 0.05 * S, 0.82 * S);
      const tankR = new THREE.Mesh(tankGeo, backMat);
      tankR.position.set(0.42 * S, 0.05 * S, 0.82 * S);
      const bridge = new THREE.Mesh(new RoundedBoxGeometry(1.15 * S, 0.55 * S, 0.42 * S, 2, 0.06 * S), new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6 }));
      bridge.position.set(0, 0.2 * S, 0.78 * S);
      const glow = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 0.9 });
      const nozL = new THREE.Mesh(new THREE.ConeGeometry(0.22 * S, 0.38 * S, 10), glow);
      nozL.rotation.x = Math.PI;
      nozL.position.set(-0.42 * S, -0.82 * S, 0.82 * S);
      const nozR = new THREE.Mesh(new THREE.ConeGeometry(0.22 * S, 0.38 * S, 10), glow);
      nozR.rotation.x = Math.PI;
      nozR.position.set(0.42 * S, -0.82 * S, 0.82 * S);
      torso.add(tankL, tankR, bridge, nozL, nozR);
    } else if (outfit.backAccessory === 'katana') {
      const bladeMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4 });
      const hiltMat = backMat;
      const makeSword = (tiltZ: number) => {
        const g = new THREE.Group();
        const scabbard = new THREE.Mesh(new RoundedBoxGeometry(0.16 * S, 2.55 * S, 0.14 * S, 1, 0.03 * S), bladeMat);
        const hilt = new THREE.Mesh(new RoundedBoxGeometry(0.14 * S, 0.65 * S, 0.14 * S, 1, 0.03 * S), hiltMat);
        hilt.position.y = 1.56 * S;
        const guard = new THREE.Mesh(new RoundedBoxGeometry(0.42 * S, 0.1 * S, 0.26 * S, 1, 0.02 * S), hiltMat);
        guard.position.y = 1.24 * S;
        g.add(scabbard, hilt, guard);
        g.position.set(0, 0.12 * S, 0.68 * S);
        g.rotation.z = tiltZ;
        return g;
      };
      torso.add(makeSword(0.55), makeSword(-0.55));
    }
  }

  // Helper: attach Shoulder Accessory (ไหล่ซ้าย/ขวา) onto arm pivot top
  const attachShoulderAccessory = (
    pivot: THREE.Group,
    acc: ShoulderAccessory | undefined,
    color: string | undefined,
    sideSign: number
  ) => {
    if (!acc || acc === 'none') return;
    const mat = new THREE.MeshStandardMaterial({
      color: color || '#94a3b8',
      roughness: acc === 'pauldron' || acc === 'shield' ? 0.25 : 0.45,
      metalness: acc === 'pauldron' || acc === 'shield' ? 0.55 : 0.1,
    });
    if (acc === 'pauldron') {
      const dome = new THREE.Mesh(new RoundedBoxGeometry(1.26 * S, 0.72 * S, 1.24 * S, 3, 0.14 * S), mat);
      dome.position.set(sideSign * 0.1 * S, 0.05 * S, 0);
      dome.rotation.z = -sideSign * 0.18;
      dome.castShadow = true;
      pivot.add(dome);
    } else if (acc === 'orb') {
      const orbMat = new THREE.MeshStandardMaterial({
        color: color || '#22d3ee',
        emissive: new THREE.Color(color || '#22d3ee'),
        emissiveIntensity: 0.7,
        roughness: 0.15,
      });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.28 * S, 16, 12), orbMat);
      orb.position.set(sideSign * 0.42 * S, 0.66 * S, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42 * S, 0.04 * S, 8, 20), orbMat);
      ring.rotation.x = Math.PI * 0.35;
      ring.position.copy(orb.position);
      pivot.add(orb, ring);
    } else if (acc === 'parrot') {
      const body = new THREE.Mesh(new RoundedBoxGeometry(0.46 * S, 0.58 * S, 0.46 * S, 2, 0.08 * S), mat);
      body.position.set(sideSign * 0.15 * S, 0.46 * S, 0);
      const headP = new THREE.Mesh(new RoundedBoxGeometry(0.36 * S, 0.34 * S, 0.36 * S, 2, 0.06 * S), mat);
      headP.position.set(sideSign * 0.15 * S, 0.84 * S, -0.04 * S);
      const beak = new THREE.Mesh(
        new THREE.ConeGeometry(0.1 * S, 0.24 * S, 4),
        new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.4 })
      );
      beak.rotation.x = -Math.PI * 0.5;
      beak.position.set(sideSign * 0.15 * S, 0.82 * S, -0.3 * S);
      const tailP = new THREE.Mesh(new RoundedBoxGeometry(0.22 * S, 0.45 * S, 0.14 * S, 1, 0.02 * S), mat);
      tailP.position.set(sideSign * 0.15 * S, 0.36 * S, 0.3 * S);
      tailP.rotation.x = 0.45;
      pivot.add(body, headP, beak, tailP);
    } else if (acc === 'spikes') {
      const base = new THREE.Mesh(new RoundedBoxGeometry(1.12 * S, 0.26 * S, 1.12 * S, 2, 0.05 * S), new THREE.MeshStandardMaterial({ color: '#18181b', metalness: 0.4 }));
      base.position.set(sideSign * 0.04 * S, 0.16 * S, 0);
      pivot.add(base);
      for (const zOff of [-0.28, 0, 0.28]) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12 * S, 0.44 * S, 6), mat);
        spike.position.set(sideSign * 0.32 * S, 0.42 * S, zOff * S);
        spike.rotation.z = -sideSign * 0.38;
        pivot.add(spike);
      }
    } else if (acc === 'shield') {
      const crest = new THREE.Mesh(new RoundedBoxGeometry(0.2 * S, 0.88 * S, 0.88 * S, 2, 0.08 * S), mat);
      crest.position.set(sideSign * 0.56 * S, -0.1 * S, 0);
      crest.castShadow = true;
      pivot.add(crest);
    }
  };

  // Helper: attach Arm Accessory (แขนซ้าย/ขวา) onto arm pivot forearm
  const attachArmAccessory = (
    pivot: THREE.Group,
    acc: ArmAccessory | undefined,
    color: string | undefined,
    sideSign: number
  ) => {
    if (!acc || acc === 'none') return;
    const mat = new THREE.MeshStandardMaterial({
      color: color || '#334155',
      roughness: acc === 'watch' || acc === 'gauntlet' || acc === 'blade' ? 0.25 : 0.45,
      metalness: acc === 'gauntlet' || acc === 'shield' ? 0.55 : 0.2,
    });
    if (acc === 'bracer') {
      const cuff = new THREE.Mesh(new RoundedBoxGeometry(1.12 * S, 0.72 * S, 1.12 * S, 2, 0.07 * S), mat);
      cuff.position.y = -1.25 * S;
      cuff.castShadow = true;
      pivot.add(cuff);
    } else if (acc === 'watch') {
      const band = new THREE.Mesh(new RoundedBoxGeometry(1.06 * S, 0.24 * S, 1.06 * S, 2, 0.04 * S), new THREE.MeshStandardMaterial({ color: '#0f172a' }));
      band.position.y = -1.35 * S;
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * S, 0.22 * S, 0.1 * S, 14), mat);
      dial.rotation.z = Math.PI * 0.5;
      dial.position.set(sideSign * 0.54 * S, -1.35 * S, 0);
      pivot.add(band, dial);
    } else if (acc === 'gauntlet') {
      const glove = new THREE.Mesh(new RoundedBoxGeometry(1.22 * S, 0.88 * S, 1.22 * S, 2, 0.1 * S), mat);
      glove.position.y = -1.42 * S;
      glove.castShadow = true;
      pivot.add(glove);
    } else if (acc === 'blade') {
      const mount = new THREE.Mesh(new RoundedBoxGeometry(1.08 * S, 0.45 * S, 1.08 * S, 2, 0.05 * S), new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6 }));
      mount.position.y = -1.22 * S;
      const bladeMat = new THREE.MeshStandardMaterial({
        color: color || '#a855f7',
        emissive: new THREE.Color(color || '#a855f7'),
        emissiveIntensity: 0.75,
        roughness: 0.15,
      });
      const blade = new THREE.Mesh(new RoundedBoxGeometry(0.1 * S, 0.28 * S, 1.55 * S, 1, 0.02 * S), bladeMat);
      blade.position.set(sideSign * 0.54 * S, -1.22 * S, -0.78 * S);
      pivot.add(mount, blade);
    } else if (acc === 'shield') {
      const buckler = new THREE.Mesh(new RoundedBoxGeometry(0.18 * S, 1.45 * S, 1.22 * S, 2, 0.08 * S), mat);
      buckler.position.set(sideSign * 0.58 * S, -0.95 * S, 0);
      buckler.castShadow = true;
      const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * S, 0.24 * S, 0.16 * S, 12), new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.75 }));
      boss.rotation.z = Math.PI * 0.5;
      boss.position.set(sideSign * 0.66 * S, -0.95 * S, 0);
      pivot.add(buckler, boss);
    } else if (acc === 'armband') {
      const band = new THREE.Mesh(new RoundedBoxGeometry(1.08 * S, 0.26 * S, 1.08 * S, 2, 0.04 * S), mat);
      band.position.y = -0.68 * S;
      pivot.add(band);
    }
  };

  // Classic R6 arms: exact 1x2x1 flush beside torso top/bottom with crisp subtle bevel
  const armGeo = new RoundedBoxGeometry(0.985 * S, 1.985 * S, 0.985 * S, 3, 0.05 * S);

  const buildArm = (
    sideX: number,
    sideSign: number,
    shoulderAcc?: ShoulderAccessory,
    shoulderCol?: string,
    armAcc?: ArmAccessory,
    armCol?: string,
    armFaces?: FaceTextureMap,
    hasDetailedArmFaces?: boolean
  ) => {
    const pivot = new THREE.Group();
    pivot.position.set(sideX, 3.85 * S, 0);

    // Core sits centered at y = -0.85 * S (top = +0.1425*S -> 3.9925*S flush with torso top!)
    const armBaseMat =
      isClassicMonochrome2D || (!has2DShirt && !hasDetailedArmFaces) ? skinMat : skinMat;
    const arm = new THREE.Mesh(armGeo, armBaseMat);
    arm.position.y = -0.85 * S;
    arm.castShadow = true;
    arm.receiveShadow = true;
    pivot.add(arm);

    // Non-sinking 2D Arm Sleeve Layer: wraps cleanly OUTSIDE armGeo (width/depth = 0.98*S + sleeveClearance)
    // and supports per-face 6-sided textures as well as variable sleeve lengths!
    if ((has2DShirt || hasDetailedArmFaces) && effectiveSleeveLenMode !== 'none') {
      const sleeveLen =
        effectiveSleeveLenMode === 'short'
          ? 0.62 * S
          : effectiveSleeveLenMode === 'medium'
          ? 1.24 * S
          : 2.0 * S;
      const sleeveTopY = 0.145 * S;
      const sleeveCenterY = sleeveTopY - sleeveLen * 0.5;
      const outerW = 0.98 * S + sleeveClearance;

      if (hasDetailedArmFaces) {
        const sleeveGeo = new THREE.BoxGeometry(outerW, sleeveLen, outerW);
        const sleeveShell = new THREE.Mesh(sleeveGeo, buildSixFaceMaterials(armFaces, sleeveMat));
        sleeveShell.position.y = sleeveCenterY;
        sleeveShell.castShadow = true;
        sleeveShell.receiveShadow = true;
        pivot.add(sleeveShell);
      } else {
        const sleeveMatWithOffset = sleeveMat.clone();
        sleeveMatWithOffset.polygonOffset = true;
        sleeveMatWithOffset.polygonOffsetFactor = -1;
        sleeveMatWithOffset.polygonOffsetUnits = -1;
        const sleeve = new THREE.Mesh(
          new RoundedBoxGeometry(outerW, sleeveLen, outerW, 2, 0.08 * S),
          sleeveMatWithOffset
        );
        sleeve.position.y = sleeveCenterY;
        sleeve.castShadow = true;
        sleeve.receiveShadow = true;
        pivot.add(sleeve);
      }
    }

    // Non-sinking 3D Shirt Sleeve Layer: shifted slightly outward so inner shoulder never clips into torso 3D jacket
    if (shirt3d === 'jacket' || shirt3d === 'hoodie' || shirt3d === 'trenchcoat') {
      const s3SleeveMat = new THREE.MeshStandardMaterial({
        color: outfit.shirt3dColor || '#1e293b',
        roughness: 0.5,
        metalness: 0.08,
      });
      const sleeveLen = shirt3d === 'trenchcoat' ? 1.72 * S : 1.56 * S;
      const sleeveW = 1.18 * S + shirt3dBulk;
      const outX = sideSign * 0.03 * S;
      const sleeveTopY = 0.16 * S;
      const sleeve3d = new THREE.Mesh(
        new RoundedBoxGeometry(sleeveW, sleeveLen, sleeveW, 2, 0.09 * S),
        s3SleeveMat
      );
      sleeve3d.position.set(outX, sleeveTopY - sleeveLen * 0.5, 0);
      sleeve3d.castShadow = true;
      sleeve3d.receiveShadow = true;

      // Crisp wrist cuff so sleeve silhouette ends cleanly outside the forearm
      const cuffMat = new THREE.MeshStandardMaterial({
        color: '#0f172a',
        roughness: 0.45,
        metalness: 0.15,
      });
      const cuff = new THREE.Mesh(
        new RoundedBoxGeometry(sleeveW + 0.04 * S, 0.14 * S, sleeveW + 0.04 * S, 2, 0.04 * S),
        cuffMat
      );
      cuff.position.set(outX, sleeveTopY - sleeveLen + 0.04 * S, 0);
      cuff.castShadow = true;
      pivot.add(sleeve3d, cuff);
    } else if (shirt3d === 'chestplate') {
      const capMat = new THREE.MeshStandardMaterial({
        color: outfit.shirt3dColor || '#94a3b8',
        roughness: 0.25,
        metalness: 0.62,
      });
      const armGuardW = 1.2 * S + shirt3dBulk;
      const armGuard = new THREE.Mesh(
        new RoundedBoxGeometry(armGuardW, 0.66 * S, armGuardW, 2, 0.09 * S),
        capMat
      );
      armGuard.position.set(sideSign * 0.03 * S, -0.18 * S, 0);
      armGuard.castShadow = true;
      pivot.add(armGuard);
    }

    attachShoulderAccessory(pivot, shoulderAcc, shoulderCol, sideSign);
    attachArmAccessory(pivot, armAcc, armCol, sideSign);
    return pivot;
  };

  // Flush classic R6 shoulder placement (extra clearance only when 3D outerwear is equipped)
  const armBaseX = (shirt3d !== 'none' ? 1.58 : 1.498) * S;

  const leftArmPivot = buildArm(
    -armBaseX,
    -1,
    outfit.leftShoulderAccessory,
    outfit.leftShoulderColor,
    outfit.leftArmAccessory,
    outfit.leftArmColor,
    detailedLeftArmFaces,
    hasDetailedLeftArm
  );
  const rightArmPivot = buildArm(
    armBaseX,
    1,
    outfit.rightShoulderAccessory,
    outfit.rightShoulderColor,
    outfit.rightArmAccessory,
    outfit.rightArmColor,
    detailedRightArmFaces,
    hasDetailedRightArm
  );

  // Classic R6 seamless LatheGeometry rounded-cylinder head seated solidly on torso top Y=4.0*S with neck connector
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 4.46 * S, 0);

  const headGeo = createClassicR6HeadGeometry(0.55 * S, 1.04 * S, 32);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.castShadow = true;
  head.receiveShadow = true;

  // Flush skin neck connector eliminating any sky/light gap between the rounded head bottom and torso
  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28 * S, 0.34 * S, 0.28 * S, 18),
    skinMat
  );
  neckMesh.position.y = -0.44 * S;
  neckMesh.castShadow = true;
  neckMesh.receiveShadow = true;

  // Curved face decal hugging the front (-Z) cylindrical surface cleanly at any viewing angle
  const faceArc = Math.PI * 0.48;
  const faceGeo = new THREE.CylinderGeometry(
    0.555 * S,
    0.555 * S,
    0.62 * S,
    24,
    1,
    true,
    Math.PI - faceArc * 0.5,
    faceArc
  );
  const facePlane = new THREE.Mesh(
    faceGeo,
    new THREE.MeshBasicMaterial({
      map: getR6FaceTexture(outfit.faceStyle),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  facePlane.position.set(0, 0.02 * S, 0);

  headGroup.add(head, neckMesh, facePlane);

  // Optional 3D Headgear / Hat attached to headGroup (หัว)
  if (outfit.hatType !== 'none') {
    const hatMat = new THREE.MeshStandardMaterial({
      color: outfit.hatColor,
      roughness: outfit.hatType === 'crown' || outfit.hatType === 'helmet' ? 0.22 : 0.48,
      metalness: outfit.hatType === 'crown' || outfit.hatType === 'visor' || outfit.hatType === 'helmet' ? 0.65 : 0.08,
    });
    if (outfit.hatType === 'cap') {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.61 * S, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
        hatMat
      );
      dome.position.y = 0.28 * S;
      dome.castShadow = true;
      const brim = new THREE.Mesh(new RoundedBoxGeometry(1.12 * S, 0.1 * S, 0.72 * S, 2, 0.03 * S), hatMat);
      brim.position.set(0, 0.3 * S, -0.54 * S);
      brim.castShadow = true;
      headGroup.add(dome, brim);
    } else if (outfit.hatType === 'crown') {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.55 * S, 0.52 * S, 0.24 * S, 16), hatMat);
      band.position.y = 0.56 * S;
      band.castShadow = true;
      headGroup.add(band);
      for (let i = 0; i < 6; i += 1) {
        const angle = (i / 6) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11 * S, 0.28 * S, 6), hatMat);
        spike.position.set(Math.cos(angle) * 0.44 * S, 0.78 * S, Math.sin(angle) * 0.44 * S);
        spike.castShadow = true;
        headGroup.add(spike);
      }
    } else if (outfit.hatType === 'horns') {
      const hornGeo = new THREE.ConeGeometry(0.14 * S, 0.62 * S, 10);
      const lHorn = new THREE.Mesh(hornGeo, hatMat);
      lHorn.position.set(-0.46 * S, 0.62 * S, -0.04 * S);
      lHorn.rotation.z = 0.42;
      lHorn.castShadow = true;
      const rHorn = new THREE.Mesh(hornGeo, hatMat);
      rHorn.position.set(0.46 * S, 0.62 * S, -0.04 * S);
      rHorn.rotation.z = -0.42;
      rHorn.castShadow = true;
      headGroup.add(lHorn, rHorn);
    } else if (outfit.hatType === 'headphones') {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.62 * S, 0.08 * S, 8, 22, Math.PI),
        hatMat
      );
      band.position.y = 0.14 * S;
      const cupGeo = new THREE.CylinderGeometry(0.24 * S, 0.24 * S, 0.16 * S, 14);
      const leftCup = new THREE.Mesh(cupGeo, hatMat);
      leftCup.rotation.z = Math.PI * 0.5;
      leftCup.position.set(-0.62 * S, 0.02 * S, 0);
      const rightCup = new THREE.Mesh(cupGeo, hatMat);
      rightCup.rotation.z = Math.PI * 0.5;
      rightCup.position.set(0.62 * S, 0.02 * S, 0);
      headGroup.add(band, leftCup, rightCup);
    } else if (outfit.hatType === 'halo') {
      const haloMat = new THREE.MeshStandardMaterial({
        color: outfit.hatColor,
        emissive: new THREE.Color(outfit.hatColor),
        emissiveIntensity: 0.75,
        roughness: 0.2,
      });
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.54 * S, 0.065 * S, 10, 28), haloMat);
      halo.rotation.x = Math.PI * 0.5;
      halo.position.y = 0.92 * S;
      headGroup.add(halo);
    } else if (outfit.hatType === 'visor') {
      const visorMat = new THREE.MeshStandardMaterial({
        color: outfit.hatColor,
        emissive: new THREE.Color(outfit.hatColor),
        emissiveIntensity: 0.35,
        roughness: 0.18,
        metalness: 0.7,
      });
      const visor = new THREE.Mesh(new RoundedBoxGeometry(1.16 * S, 0.34 * S, 0.36 * S, 2, 0.06 * S), visorMat);
      visor.position.set(0, 0.06 * S, -0.49 * S);
      headGroup.add(visor);
    } else if (outfit.hatType === 'tophat') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.86 * S, 0.86 * S, 0.09 * S, 20), hatMat);
      brim.position.y = 0.45 * S;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.52 * S, 0.48 * S, 0.78 * S, 20), hatMat);
      crown.position.y = 0.86 * S;
      const ribbon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5 * S, 0.49 * S, 0.16 * S, 20),
        new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 })
      );
      ribbon.position.y = 0.56 * S;
      brim.castShadow = true;
      crown.castShadow = true;
      headGroup.add(brim, crown, ribbon);
    } else if (outfit.hatType === 'helmet') {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.66 * S, 20, 14), hatMat);
      dome.position.y = 0.08 * S;
      dome.castShadow = true;
      const shield = new THREE.Mesh(
        new RoundedBoxGeometry(0.92 * S, 0.36 * S, 0.22 * S, 2, 0.04 * S),
        new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.3, metalness: 0.8, roughness: 0.15 })
      );
      shield.position.set(0, 0.04 * S, -0.58 * S);
      headGroup.add(dome, shield);
    } else if (outfit.hatType === 'bunny') {
      const earGeo = new RoundedBoxGeometry(0.22 * S, 0.92 * S, 0.16 * S, 2, 0.06 * S);
      const earL = new THREE.Mesh(earGeo, hatMat);
      earL.position.set(-0.28 * S, 0.88 * S, 0);
      earL.rotation.z = 0.12;
      const earR = new THREE.Mesh(earGeo, hatMat);
      earR.position.set(0.28 * S, 0.88 * S, 0);
      earR.rotation.z = -0.12;
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.58 * S, 0.06 * S, 8, 20, Math.PI), hatMat);
      band.position.y = 0.2 * S;
      headGroup.add(earL, earR, band);
    }
  }

  root.add(leftLegPivot, rightLegPivot, torso, leftArmPivot, rightArmPivot, headGroup);

  // Attach Custom 3D Pieces (external GLB/GLTF/OBJ or Studio-built multi-part models) onto exact bone anchors
  if (Array.isArray(outfit.custom3dPieces) && outfit.custom3dPieces.length > 0) {
    const anchorByBone: Record<OutfitAttachBone, { parent: THREE.Object3D; baseOffset: [number, number, number] }> = {
      head: { parent: headGroup, baseOffset: [0, 0.35 * S, 0] },
      torso: { parent: torso, baseOffset: [0, 0, -0.35 * S] },
      back: { parent: torso, baseOffset: [0, 0.1 * S, 0.72 * S] },
      leftShoulder: { parent: leftArmPivot, baseOffset: [-0.15 * S, 0.25 * S, 0] },
      rightShoulder: { parent: rightArmPivot, baseOffset: [0.15 * S, 0.25 * S, 0] },
      leftArm: { parent: leftArmPivot, baseOffset: [0, -0.9 * S, 0] },
      rightArm: { parent: rightArmPivot, baseOffset: [0, -0.9 * S, 0] },
      leftLeg: { parent: leftLegPivot, baseOffset: [0, -0.95 * S, 0] },
      rightLeg: { parent: rightLegPivot, baseOffset: [0, -0.95 * S, 0] },
    };

    for (const piece of outfit.custom3dPieces) {
      const anchor = anchorByBone[piece.attachTo] || anchorByBone.torso;
      const mount = new THREE.Group();
      mount.position.set(
        anchor.baseOffset[0] + (piece.position[0] || 0) * S,
        anchor.baseOffset[1] + (piece.position[1] || 0) * S,
        anchor.baseOffset[2] + (piece.position[2] || 0) * S
      );
      mount.rotation.set(
        THREE.MathUtils.degToRad(piece.rotation[0] || 0),
        THREE.MathUtils.degToRad(piece.rotation[1] || 0),
        THREE.MathUtils.degToRad(piece.rotation[2] || 0)
      );
      mount.scale.set(
        Math.max(0.05, piece.scale[0] || 1),
        Math.max(0.05, piece.scale[1] || 1),
        Math.max(0.05, piece.scale[2] || 1)
      );
      anchor.parent.add(mount);

      if (piece.source === 'studio' && Array.isArray(piece.studioParts) && piece.studioParts.length > 0) {
        const built = buildStudioPartsGroup(piece.studioParts, piece.tintColor);
        mount.add(built);
      } else if (piece.source === 'asset' && piece.assetId) {
        loadCustomOutfitModel(piece.assetId, piece.format || 'glb').then((loaded) => {
          if (!loaded || !mount.parent) return;
          mount.add(cloneWithTint(loaded, piece.tintColor));
          onAsyncVisualReady?.();
        });
      }
    }
  }

  return {
    root,
    torso,
    leftArm: leftArmPivot,
    rightArm: rightArmPivot,
    leftLeg: leftLegPivot,
    rightLeg: rightLegPivot,
    headGroup,
  };
}

/**
 * Builds a hierarchical 3D Bone Rig for any SceneObject that has a Humanoid node attached.
 * Returns the root group and a map of boneId -> pivot Object3D for live keyframe animation playback.
 */
export function buildHumanoidBoneRig(
  humanoid: HumanoidConfig,
  objectId: string,
  options?: { classicNeutral?: boolean }
): { group: THREE.Group; bones: Map<string, THREE.Object3D> } {
  const root = new THREE.Group();
  root.userData.isHumanoidRig = true;
  const boneMap = new Map<string, THREE.Object3D>();
  const S = 0.5;
  const useNeutral = Boolean(options?.classicNeutral);

  // First pass: create pivot groups & meshes
  for (const def of humanoid.bones) {
    const pivot = new THREE.Group();
    pivot.name = def.id;
    pivot.position.set(def.offset[0] * S, def.offset[1] * S, def.offset[2] * S);
    pivot.userData = { boneId: def.id, basePos: pivot.position.clone() };

    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(useNeutral ? '#c9cdd3' : def.color || '#c9cdd3'),
      roughness: 0.62,
      metalness: 0.02,
    });
    const isHead = def.name.toLowerCase().includes('head');
    const geo = isHead
      ? createClassicR6HeadGeometry(def.size[0] * 0.46 * S, def.size[1] * 0.96 * S, 32)
      : new RoundedBoxGeometry(
          Math.max(0.05, def.size[0] * 0.985 * S),
          Math.max(0.05, def.size[1] * 0.985 * S),
          Math.max(0.05, def.size[2] * 0.985 * S),
          3,
          0.05 * S
        );

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.layers.enable(1);
    mesh.userData = { objectId, boneId: def.id };
    pivot.add(mesh);

    if (isHead) {
      const headRadius = def.size[0] * 0.46 * S;
      const faceArc = Math.PI * 0.48;
      const facePlane = new THREE.Mesh(
        new THREE.CylinderGeometry(
          headRadius + 0.006 * S,
          headRadius + 0.006 * S,
          def.size[1] * 0.58 * S,
          24,
          1,
          true,
          Math.PI - faceArc * 0.5,
          faceArc
        ),
        new THREE.MeshBasicMaterial({
          map: getR6FaceTexture('classic'),
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      facePlane.position.set(0, 0.02 * S, 0);
      pivot.add(facePlane);
    }

    boneMap.set(def.id, pivot);
  }

  // Second pass: link parent-child hierarchy (offset relative to parent)
  for (const def of humanoid.bones) {
    const node = boneMap.get(def.id);
    if (!node) continue;
    const parent = def.parentBoneId ? boneMap.get(def.parentBoneId) : undefined;
    if (parent && parent !== node) {
      parent.add(node);
    } else {
      root.add(node);
    }
  }

  // Lift rig so feet rest flush at base Y=0
  root.position.y = 1.5;
  return { group: root, bones: boneMap };
}

/**
 * Builds composite multi-part Object3D for each SceneObject type (zero single-box hero props).
 */
export interface SharedPrimitiveGeometries {
  box: THREE.BufferGeometry;
  sphere: THREE.BufferGeometry;
  cylinder: THREE.BufferGeometry;
  wedge: THREE.BufferGeometry;
  corner_wedge?: THREE.BufferGeometry;
  cone?: THREE.BufferGeometry;
  torus?: THREE.BufferGeometry;
  arch?: THREE.BufferGeometry;
  stairs?: THREE.BufferGeometry;
  truss?: THREE.BufferGeometry;
}

export function buildSceneObjectGroup(
  obj: SceneObject,
  sharedGeos: SharedPrimitiveGeometries,
  studTexture: THREE.CanvasTexture | null,
  options?: {
    bakeStaticLights?: boolean;
    cutters?: SceneObject[];
    isPlaying?: boolean;
    realisticLighting?: boolean;
    isSoftwareGl?: boolean;
    specularBoost?: number;
    maxAnisotropy?: number;
  }
): THREE.Group {
  const group = new THREE.Group();
  group.name = obj.id;
  group.userData = { objectId: obj.id };

  const isWaterCheckEarly = isWaterObject(obj);
  const isGlassEarly =
    !isWaterCheckEarly &&
    (obj.textureId === 'glass' ||
      obj.surfacePreset === 'glass' ||
      (obj.material.opacity < 0.88 && obj.material.metalness < 0.35 && obj.material.roughness < 0.45));
  const wantsShadow = obj.castShadow !== false && !isGlassEarly;
  const isReal = Boolean(options?.realisticLighting);
  const isSwGl = Boolean(options?.isSoftwareGl);
  const specBoost = Math.max(0.2, options?.specularBoost ?? (isReal ? 1.2 : 1.0));
  const maxAniso = options?.maxAnisotropy ?? 4;

  // If a Humanoid node is attached, render its hierarchical Bone Rig directly on this parent object
  if (obj.humanoid?.enabled) {
    const rig = buildHumanoidBoneRig(obj.humanoid, obj.id);
    group.add(rig.group);
    group.userData.boneMap = rig.bones;
    group.userData.humanoid = obj.humanoid;
    group.position.set(obj.position[0], obj.position[1], obj.position[2]);
    group.rotation.set(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
    group.scale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
    group.visible = obj.visible;
    return group;
  }

  const resolveSharedGeo = (type: SceneObject['type']): THREE.BufferGeometry => {
    switch (type) {
      case 'sphere':
        return sharedGeos.sphere;
      case 'cylinder':
        return sharedGeos.cylinder;
      case 'wedge':
        return sharedGeos.wedge;
      case 'corner_wedge':
        return sharedGeos.corner_wedge || createCornerWedgeGeometry();
      case 'cone':
        return sharedGeos.cone || createConeGeometry();
      case 'torus':
        return sharedGeos.torus || createTorusGeometry();
      case 'arch':
        return sharedGeos.arch || createArchGeometry();
      case 'stairs':
        return sharedGeos.stairs || createStairsGeometry();
      case 'truss':
        return sharedGeos.truss || createTrussGeometry();
      default:
        return sharedGeos.box;
    }
  };

  // Negate (CSG cutter) primitive part: hidden in Play Mode, translucent crimson with wireframe in Studio
  if (obj.negate && isCsgSupportedObject(obj)) {
    group.userData.isNegate = true;
    group.position.set(obj.position[0], obj.position[1], obj.position[2]);
    group.rotation.set(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
    group.scale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
    if (options?.isPlaying) {
      group.visible = false;
      return group;
    }
    const baseGeo = resolveSharedGeo(obj.type);
    const negMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ef4444'),
      roughness: 0.4,
      metalness: 0.05,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      emissive: new THREE.Color('#991b1b'),
      emissiveIntensity: 0.35,
    });
    const negMesh = new THREE.Mesh(baseGeo, negMat);
    negMesh.castShadow = false;
    negMesh.receiveShadow = false;
    negMesh.renderOrder = 2;
    negMesh.layers.enable(1);
    negMesh.userData = { objectId: obj.id };
    group.add(negMesh);

    const edgesGeo = new THREE.EdgesGeometry(baseGeo, 20);
    const edgesMat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#fca5a5'),
      transparent: true,
      opacity: 0.9,
    });
    const outline = new THREE.LineSegments(edgesGeo, edgesMat);
    outline.renderOrder = 3;
    outline.userData = { objectId: obj.id };
    group.add(outline);

    group.visible = obj.visible;
    return group;
  }

  const isWater = isWaterObject(obj);
  const isGlassSurface =
    !isWater &&
    (obj.textureId === 'glass' ||
      obj.surfacePreset === 'glass' ||
      (obj.material.opacity < 0.88 && obj.material.metalness < 0.35 && obj.material.roughness < 0.45));
  const refl = obj.material.reflectance;
  const isZeroReflectance = refl !== undefined && refl <= 0.01;
  const cc = obj.material.clearcoat;
  const ccr = obj.material.clearcoatRoughness;
  const usePhysicalPbr =
    isReal &&
    !isWater &&
    !isZeroReflectance &&
    (isGlassSurface ||
      obj.material.metalness >= 0.4 ||
      obj.material.roughness <= 0.38 ||
      obj.textureId === 'metal' ||
      (refl !== undefined && refl > 0.25) ||
      (cc !== undefined && cc > 0.08));

  const tileMode = obj.textureTileMode || 'world';
  const texOffX = obj.textureOffset?.[0] ?? 0;
  const texOffY = obj.textureOffset?.[1] ?? 0;

  let mat: THREE.MeshStandardMaterial;
  if (isWater) {
    mat = createWaterVolumeMaterial(obj, maxAniso, {
      realisticMode: isReal,
      specularBoost: specBoost,
    });
  } else if (usePhysicalPbr) {
    // Glass: default 50% reflectance (0.5), smooth crisp dielectric (non-metallic!), clearly see-through
    const effectiveGlassRefl = refl !== undefined ? Math.max(0, refl) : 0.5;
    const canTransmit = isGlassSurface && !isSwGl && obj.material.opacity < 0.96;
    const reflMul = isGlassSurface ? effectiveGlassRefl * 2.0 : refl !== undefined ? Math.max(0, refl) : 1.0;
    const physMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(obj.material.color),
      roughness: isGlassSurface ? Math.min(0.08, Math.max(0.015, obj.material.roughness)) : obj.material.roughness,
      metalness: isGlassSurface ? 0.0 : obj.material.metalness,
      transparent: obj.material.opacity < 0.99 || isGlassSurface,
      opacity: isGlassSurface
        ? canTransmit
          ? THREE.MathUtils.clamp(obj.material.opacity, 0.28, 0.72)
          : THREE.MathUtils.clamp(obj.material.opacity, 0.25, 0.65)
        : obj.material.opacity,
      emissive: obj.material.emissive ? new THREE.Color(obj.material.emissive) : new THREE.Color('#000000'),
      emissiveIntensity: obj.material.emissiveIntensity ?? 0,
      ior: isGlassSurface ? 1.52 : 1.48,
      reflectivity: isGlassSurface ? Math.max(0, Math.min(1.0, effectiveGlassRefl * 1.1)) : Math.max(0, Math.min(2.0, reflMul)),
      clearcoat: isGlassSurface
        ? Math.min(0.95, 0.25 + effectiveGlassRefl * 1.35)
        : cc !== undefined
        ? Math.max(0, Math.min(1, cc))
        : obj.material.roughness <= 0.28
        ? 0.8
        : 0.25,
      clearcoatRoughness: ccr !== undefined ? Math.max(0.01, Math.min(1, ccr)) : isGlassSurface ? 0.02 : 0.08,
      specularIntensity: isGlassSurface ? Math.min(1.4, 0.95 * reflMul) : 1.15 * specBoost * reflMul,
      specularColor: new THREE.Color('#ffffff'),
      anisotropy: !isGlassSurface && (obj.textureId === 'metal' || obj.material.metalness >= 0.65) ? 0.72 : 0,
      envMapIntensity: isGlassSurface
        ? 1.35 * specBoost * (0.2 + effectiveGlassRefl * 1.6)
        : (obj.material.metalness >= 0.5 ? 1.9 : 1.4) * specBoost * reflMul,
      side: isGlassSurface ? THREE.DoubleSide : THREE.FrontSide,
    });
    if (canTransmit) {
      physMat.transmission = THREE.MathUtils.clamp(1.0 - obj.material.opacity * 0.62, 0.45, 0.9);
      physMat.thickness = Math.max(0.15, Math.min(1.2, Math.min(obj.scale[0], obj.scale[2])));
      physMat.attenuationColor = new THREE.Color(obj.material.color);
      physMat.attenuationDistance = 5.5;
    }
    mat = physMat;
  } else {
    mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(obj.material.color),
      roughness: isZeroReflectance ? Math.max(0.96, obj.material.roughness) : obj.material.roughness,
      metalness: isZeroReflectance ? 0.0 : isGlassSurface ? 0.0 : obj.material.metalness,
      transparent: obj.material.opacity < 0.99 || isGlassSurface,
      opacity: obj.material.opacity,
      emissive: obj.material.emissive ? new THREE.Color(obj.material.emissive) : new THREE.Color('#000000'),
      emissiveIntensity: obj.material.emissiveIntensity ?? 0,
      envMapIntensity: isZeroReflectance
        ? 0.0
        : (obj.material.metalness >= 0.5 ? 1.75 : obj.material.roughness <= 0.25 ? 1.3 : 0.95) *
          (isReal ? specBoost : 1.05) *
          (refl !== undefined ? Math.max(0, refl) : 1.0),
      side: isGlassSurface ? THREE.DoubleSide : THREE.FrontSide,
    });
  }
  if (!isWater && !isGlassSurface && obj.material.opacity >= 0.95) {
    mat.shadowSide = THREE.FrontSide;
  }

  const cutters = options?.cutters;
  let csgGeo: THREE.BufferGeometry | null = null;
  if (!isWater) {
    if (obj.csgRecipe && obj.csgRecipe.parts.length >= 2) {
      csgGeo = buildCsgRecipeGeometry(obj, cutters);
    } else if (cutters && cutters.length > 0 && isCsgSupportedObject(obj)) {
      csgGeo = buildSubtractedGeometry(obj, cutters);
    }
  }

  const manualRepeat: [number, number] | undefined = obj.textureRepeat
    ? [Math.max(0.05, obj.textureRepeat[0]), Math.max(0.05, obj.textureRepeat[1])]
    : undefined;
  const repX = tileMode === 'stretch' ? 1 : manualRepeat ? manualRepeat[0] : Math.max(1, obj.scale[0] / 3.5);
  const repY = tileMode === 'stretch' ? 1 : manualRepeat ? manualRepeat[1] : Math.max(1, obj.scale[2] / 3.5);

  const attachPbrDetailMaps = (texId: BuiltinTextureId, useUnitRepeat: boolean) => {
    if (!isReal) return;
    const pbr = getBuiltinPbrMaps(texId, maxAniso);
    if (!pbr) return;
    const nMap = pbr.normalMap.clone();
    nMap.wrapS = THREE.RepeatWrapping;
    nMap.wrapT = THREE.RepeatWrapping;
    nMap.anisotropy = maxAniso;
    nMap.repeat.set(useUnitRepeat ? 1 : repX, useUnitRepeat ? 1 : repY);
    nMap.offset.set(texOffX, texOffY);
    nMap.needsUpdate = true;

    const rMap = pbr.roughnessMap.clone();
    rMap.wrapS = THREE.RepeatWrapping;
    rMap.wrapT = THREE.RepeatWrapping;
    rMap.anisotropy = maxAniso;
    rMap.repeat.set(useUnitRepeat ? 1 : repX, useUnitRepeat ? 1 : repY);
    rMap.offset.set(texOffX, texOffY);
    rMap.needsUpdate = true;

    mat.normalMap = nMap;
    const nScale = texId === 'brick' || texId === 'studs' ? 0.85 : texId === 'wood' ? 0.72 : 0.55;
    mat.normalScale = new THREE.Vector2(nScale, nScale);
    mat.roughnessMap = rMap;
  };

  // Apply built-in procedural texture (if chosen) to primitive solids — world-tiled by default so stretching repeats cleanly
  const applyPrimitiveTexture = (isBlock: boolean) => {
    if (isWater) return;
    if (obj.customTextureAssetId) {
      // Actual image texture loads asynchronously in EngineViewport with world-tiled UVs
      group.userData.pendingCustomTexture = {
        assetId: obj.customTextureAssetId,
        repeatX: tileMode === 'stretch' ? 1 : manualRepeat ? manualRepeat[0] : 1,
        repeatY: tileMode === 'stretch' ? 1 : manualRepeat ? manualRepeat[1] : 1,
        manualRepeat: Boolean(manualRepeat),
        tileMode,
        offsetX: texOffX,
        offsetY: texOffY,
      };
      return;
    }
    if (obj.textureId === 'none') return;
    if (obj.textureId) {
      const tid = obj.textureId as BuiltinTextureId;
      const baseTex = getBuiltinTexture(tid, maxAniso);
      if (baseTex) {
        const cloned = baseTex.clone();
        cloned.wrapS = THREE.RepeatWrapping;
        cloned.wrapT = THREE.RepeatWrapping;
        cloned.anisotropy = maxAniso;
        // For box geometries with world-tiling UVs already carry world-space tile dimensions, so keep repeat 1x1
        const useUnitRepeat = Boolean(
          tileMode === 'stretch' || (tileMode === 'world' && isBlock && !csgGeo && !obj.bevelRadius)
        );
        if (useUnitRepeat) {
          cloned.repeat.set(1, 1);
        } else {
          cloned.repeat.set(repX, repY);
        }
        cloned.offset.set(texOffX, texOffY);
        cloned.needsUpdate = true;
        mat.map = cloned;
        attachPbrDetailMaps(tid, useUnitRepeat);
        if (obj.textureId === 'water' || obj.textureId === 'glass') {
          mat.transparent = true;
        }
        return;
      }
    }
    // Preserve classic default stud baseplate on large untextured blocks
    if (isBlock && !csgGeo && !obj.bevelRadius && studTexture && obj.scale[0] >= 3 && obj.scale[2] >= 3) {
      const topMap = studTexture.clone();
      topMap.wrapS = THREE.RepeatWrapping;
      topMap.wrapT = THREE.RepeatWrapping;
      topMap.anisotropy = maxAniso;
      topMap.repeat.set(tileMode === 'custom' && manualRepeat ? manualRepeat[0] : 1, tileMode === 'custom' && manualRepeat ? manualRepeat[1] : 1);
      topMap.offset.set(texOffX, texOffY);
      topMap.needsUpdate = true;
      mat.map = topMap;
      mat.polygonOffset = false;
      attachPbrDetailMaps('studs', tileMode !== 'custom');
    }
  };

  if (isWater) {
    const waterGeo = applyWorldTiledBoxUVs(sharedGeos.box, obj.scale[0], obj.scale[1], obj.scale[2], 6.0, manualRepeat);
    const mesh = new THREE.Mesh(waterGeo, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    mesh.layers.enable(1);
    mesh.userData = { objectId: obj.id, isWater: true };
    group.add(mesh);

    // Underwater solar caustics projection plane near pool bottom in Realistic mode
    if (isReal) {
      const cTex = getSharedWaterCausticTexture(maxAniso).clone();
      cTex.wrapS = THREE.RepeatWrapping;
      cTex.wrapT = THREE.RepeatWrapping;
      cTex.repeat.set(Math.max(1, obj.scale[0] / 4.5), Math.max(1, obj.scale[2] / 4.5));
      cTex.needsUpdate = true;
      const cMat = new THREE.MeshBasicMaterial({
        map: cTex,
        color: new THREE.Color('#7dd3fc'),
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      cMat.userData.isWaterCausticOverlay = true;
      cMat.userData.waterWaveSpeed = obj.waterWaveSpeed ?? 1.0;
      const causticMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), cMat);
      causticMesh.rotation.x = -Math.PI * 0.5;
      causticMesh.position.y = -0.485;
      causticMesh.renderOrder = 1;
      causticMesh.userData = { objectId: obj.id, isWaterCaustic: true };
      group.add(causticMesh);
    }
  } else if (csgGeo) {
    applyPrimitiveTexture(false);
    const mesh = new THREE.Mesh(csgGeo, mat);
    mesh.castShadow = wantsShadow && !(obj.id === 'baseplate_main');
    mesh.receiveShadow = true;
    mesh.layers.enable(1);
    mesh.userData = { objectId: obj.id };
    group.add(mesh);
  } else if (obj.type === 'block') {
    const bevel = obj.bevelRadius && obj.bevelRadius > 0.005 ? Math.min(0.32, obj.bevelRadius) : 0;
    const baseGeo = bevel > 0 ? new RoundedBoxGeometry(1, 1, 1, 3, bevel) : sharedGeos.box;
    applyPrimitiveTexture(true);
    const shouldTileBox =
      bevel <= 0 &&
      tileMode === 'world' &&
      (Boolean(obj.customTextureAssetId) ||
        (Boolean(obj.textureId) && obj.textureId !== 'none') ||
        (Boolean(studTexture) && obj.scale[0] >= 3 && obj.scale[2] >= 3));
    const geo = shouldTileBox
      ? applyWorldTiledBoxUVs(baseGeo, obj.scale[0], obj.scale[1], obj.scale[2], 3.5, manualRepeat)
      : baseGeo;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = wantsShadow && !(obj.id === 'baseplate_main');
    mesh.receiveShadow = true;
    mesh.layers.enable(1);
    mesh.userData = { objectId: obj.id };
    group.add(mesh);
  } else if (
    obj.type === 'sphere' ||
    obj.type === 'cylinder' ||
    obj.type === 'wedge' ||
    obj.type === 'corner_wedge' ||
    obj.type === 'cone' ||
    obj.type === 'torus' ||
    obj.type === 'arch' ||
    obj.type === 'stairs' ||
    obj.type === 'truss'
  ) {
    applyPrimitiveTexture(false);
    const mesh = new THREE.Mesh(resolveSharedGeo(obj.type), mat);
    mesh.castShadow = wantsShadow;
    mesh.receiveShadow = true;
    mesh.layers.enable(1);
    mesh.userData = { objectId: obj.id };
    group.add(mesh);
  } else if (obj.type === 'model') {
    // Placeholder wireframe box until GLB/GLTF/OBJ asset finishes loading in EngineViewport
    const holder = new THREE.Mesh(
      sharedGeos.box,
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        wireframe: true,
        transparent: true,
        opacity: 0.45,
      })
    );
    holder.layers.enable(1);
    holder.userData = { objectId: obj.id, isModelPlaceholder: true };
    group.add(holder);
    if (obj.customModelAssetId) {
      group.userData.pendingCustomModel = {
        assetId: obj.customModelAssetId,
        format: obj.customModelFormat || 'glb',
        castShadow: wantsShadow,
      };
    }
  } else if (obj.type === 'spawn') {
    const rimMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.45,
      metalness: 0.6,
    });
    const base = new THREE.Mesh(new RoundedBoxGeometry(1, 0.55, 1, 2, 0.08), rimMat);
    base.position.y = 0.275;
    base.receiveShadow = true;
    base.castShadow = wantsShadow;

    const plate = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.35, 0.84, 2, 0.06), mat);
    plate.position.y = 0.62;
    plate.receiveShadow = true;

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.035, 8, 24),
      new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        roughness: 0.2,
        metalness: 0.85,
        emissive: '#3b82f6',
        emissiveIntensity: 0.4,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.83;

    const marker = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.22, 4),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3, metalness: 0.5 })
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(0, 0.86, -0.22);

    [base, plate, ring, marker].forEach((m) => {
      m.layers.enable(1);
      m.userData = { objectId: obj.id };
    });
    group.add(base, plate, ring, marker);
  } else if (obj.type === 'trigger') {
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.4,
      metalness: 0.7,
    });
    const frame = new THREE.Mesh(new RoundedBoxGeometry(1, 0.65, 1, 2, 0.08), frameMat);
    frame.receiveShadow = true;
    const inner = new THREE.Mesh(new RoundedBoxGeometry(0.78, 0.82, 0.78, 2, 0.06), mat);
    inner.position.y = 0.14;
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.1, 0.14),
      new THREE.MeshStandardMaterial({ color: '#e0f2fe', roughness: 0.2, metalness: 0.4, emissive: '#38bdf8', emissiveIntensity: 0.6 })
    );
    bar.position.y = 0.58;
    [frame, inner, bar].forEach((m) => {
      m.layers.enable(1);
      m.userData = { objectId: obj.id };
    });
    group.add(frame, inner, bar);
  } else if (obj.type === 'collectible') {
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), mat);
    core.position.y = 0.15;
    core.castShadow = wantsShadow;

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.05, 8, 24),
      new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        roughness: 0.18,
        metalness: 0.9,
      })
    );
    halo.rotation.x = Math.PI / 2.6;
    halo.position.y = 0.15;

    [core, halo].forEach((m) => {
      m.layers.enable(1);
      m.userData = { objectId: obj.id };
    });
    group.add(core, halo);
    group.userData.spinTarget = true;
  } else if (obj.type === 'prop_tree') {
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#6b4f3a',
      roughness: 0.92,
      metalness: 0.0,
    });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 2.2, 8), trunkMat);
    trunk.position.y = 1.1;
    trunk.castShadow = wantsShadow;
    trunk.receiveShadow = true;

    const tier1 = new THREE.Mesh(new THREE.ConeGeometry(2.0, 2.3, 10), mat);
    tier1.position.y = 2.65;
    tier1.castShadow = wantsShadow;
    tier1.receiveShadow = true;

    const matMid = mat.clone();
    matMid.color = mat.color.clone().offsetHSL(0, 0.03, 0.06);
    const tier2 = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.1, 10), matMid);
    tier2.position.y = 4.1;
    tier2.castShadow = wantsShadow;

    const matTop = mat.clone();
    matTop.color = mat.color.clone().offsetHSL(0, 0.04, 0.12);
    const tier3 = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.8, 10), matTop);
    tier3.position.y = 5.35;
    tier3.castShadow = wantsShadow;

    [trunk, tier1, tier2, tier3].forEach((m) => {
      m.layers.enable(1);
      m.userData = { objectId: obj.id };
    });
    group.add(trunk, tier1, tier2, tier3);
  } else if (obj.type === 'light') {
    const colorHex = obj.material.color || '#fff4d2';
    const lightColor = new THREE.Color(colorHex);
    const kind = obj.lightKind || 'point';
    const intensity = Math.max(0, obj.lightIntensity ?? 28);
    const range = Math.max(0, obj.lightRange ?? 32);
    const decay = Math.max(0, obj.lightDecay ?? 1.5);
    const castShadow = obj.lightCastShadow !== false;

    let realLight: THREE.PointLight | THREE.SpotLight | THREE.DirectionalLight;
    if (kind === 'spot') {
      const angleRad = THREE.MathUtils.degToRad(Math.max(5, Math.min(85, obj.lightAngle ?? 38)));
      const penumbra = Math.max(0, Math.min(1, obj.lightPenumbra ?? 0.35));
      const spot = new THREE.SpotLight(lightColor, intensity, range, angleRad, penumbra, decay);
      spot.target.position.set(0, -1, 0);
      group.add(spot, spot.target);
      realLight = spot;
    } else if (kind === 'directional') {
      const dir = new THREE.DirectionalLight(lightColor, Math.max(0, intensity / 10));
      dir.target.position.set(0, -1, 0);
      group.add(dir, dir.target);
      realLight = dir;
    } else {
      const pt = new THREE.PointLight(lightColor, intensity, range, decay);
      group.add(pt);
      realLight = pt;
    }

    if (castShadow) {
      realLight.castShadow = true;
      if (realLight instanceof THREE.DirectionalLight) {
        const sd = 16;
        realLight.shadow.mapSize.set(1024, 1024);
        realLight.shadow.camera.near = 0.5;
        realLight.shadow.camera.far = 65;
        realLight.shadow.camera.left = -sd;
        realLight.shadow.camera.right = sd;
        realLight.shadow.camera.top = sd;
        realLight.shadow.camera.bottom = -sd;
        realLight.shadow.bias = -0.00045;
        realLight.shadow.normalBias = 0.035;
        realLight.shadow.radius = 1.15;
      } else if (realLight instanceof THREE.SpotLight) {
        realLight.shadow.mapSize.set(1024, 1024);
        realLight.shadow.camera.near = 0.25;
        realLight.shadow.camera.far = Math.max(6, range || 32);
        realLight.shadow.bias = -0.0004;
        realLight.shadow.normalBias = 0.028;
        realLight.shadow.radius = 1.15;
      } else {
        // PointLight cube shadow map: compact 512 faces + proper texel-scaled normalBias
        realLight.shadow.mapSize.set(512, 512);
        realLight.shadow.camera.near = 0.25;
        realLight.shadow.camera.far = Math.max(6, range || 32);
        realLight.shadow.bias = -0.0006;
        realLight.shadow.normalBias = 0.045;
      }
    }

    // Soft additive volumetric light beam cone for spot/directional lights (hidden during reflections)
    if (!isSwGl && (kind === 'spot' || kind === 'directional') && intensity > 0.5) {
      const beamLen = Math.min(24, Math.max(4, (range || 18) * 0.62));
      const angleDeg = kind === 'spot' ? Math.max(8, Math.min(68, obj.lightAngle ?? 38)) : 24;
      const beamRad = Math.tan(THREE.MathUtils.degToRad(angleDeg)) * beamLen;
      const beamGeo = new THREE.ConeGeometry(beamRad, beamLen, 20, 1, true);
      beamGeo.translate(0, -beamLen * 0.5, 0);
      const beamMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: lightColor.clone() },
          uOpacity: { value: Math.min(0.18, 0.045 + intensity * 0.003) },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          void main() {
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mvPos.xyz;
            vNormalView = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          void main() {
            vec3 viewDir = normalize(vViewPos);
            float edge = pow(abs(dot(vNormalView, viewDir)), 1.6);
            float heightFade = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
            float alpha = uOpacity * edge * heightFade;
            gl_FragColor = vec4(uColor, alpha);
          }
        `,
      });
      const beamMesh = new THREE.Mesh(beamGeo, beamMat);
      beamMesh.userData.isVolumetricRay = true;
      beamMesh.raycast = () => {};
      beamMesh.renderOrder = 2;
      group.add(beamMesh);
    }

    // Cubemap-only emissive core so metallic parts reflect placed lights cleanly without showing orbs in main camera
    if (intensity > 0.08) {
      const glowScale = Math.min(2.6, 0.95 + Math.sqrt(intensity) * 0.18);
      const coreMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 12, 10),
        new THREE.MeshBasicMaterial({
          color: lightColor.clone().multiplyScalar(glowScale),
          toneMapped: false,
        })
      );
      coreMesh.visible = false;
      coreMesh.castShadow = false;
      coreMesh.receiveShadow = false;
      coreMesh.raycast = () => {};
      coreMesh.userData = { objectId: obj.id, isReflectionLightCore: true };
      group.add(coreMesh);
    }

    // Studio Editor only: lightweight wireframe handle + invisible pick sphere (zero model in Play Mode)
    if (!options?.isPlaying) {
      const octGeo = new THREE.OctahedronGeometry(0.42, 0);
      const wireGeo = new THREE.EdgesGeometry(octGeo);
      octGeo.dispose();
      const wireMat = new THREE.LineBasicMaterial({ color: lightColor });
      const wire = new THREE.LineSegments(wireGeo, wireMat);
      group.add(wire);

      if (kind === 'spot' || kind === 'directional') {
        const rayPts = [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, -1.35, 0),
          new THREE.Vector3(-0.32, -1.0, 0),
          new THREE.Vector3(0, -1.35, 0),
          new THREE.Vector3(0.32, -1.0, 0),
          new THREE.Vector3(0, -1.35, 0),
        ];
        const rayGeo = new THREE.BufferGeometry().setFromPoints(rayPts);
        const rayMat = new THREE.LineBasicMaterial({ color: lightColor });
        const ray = new THREE.LineSegments(rayGeo, rayMat);
        group.add(ray);
      }

      const pickSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 8, 6),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      pickSphere.layers.enable(1);
      pickSphere.userData = { objectId: obj.id };
      group.add(pickSphere);
    }
  }

  attachPartEffectsAndDecals(obj, group, maxAniso);

  group.position.set(obj.position[0], obj.position[1], obj.position[2]);
  group.rotation.set(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
  group.scale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
  group.visible = obj.visible;

  return group;
}

export function disposeObjectGroup(group: THREE.Object3D) {
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (!mesh.geometry.userData.shared) {
        mesh.geometry.dispose();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map && !std.map.userData.shared) std.map.dispose();
        if (std.normalMap && !std.normalMap.userData.shared) std.normalMap.dispose();
        if (std.roughnessMap && !std.roughnessMap.userData.shared) std.roughnessMap.dispose();
        m.dispose();
      });
    } else if ((child as THREE.Points).isPoints) {
      const pts = child as THREE.Points;
      pts.geometry.dispose();
      const mats = Array.isArray(pts.material) ? pts.material : [pts.material];
      mats.forEach((m) => m.dispose());
    } else if ((child as THREE.LineSegments).isLineSegments) {
      const lines = child as THREE.LineSegments;
      lines.geometry.dispose();
      const mats = Array.isArray(lines.material) ? lines.material : [lines.material];
      mats.forEach((m) => m.dispose());
    } else if ((child as THREE.Light).isLight) {
      const lt = child as THREE.PointLight | THREE.SpotLight | THREE.DirectionalLight;
      if ('shadow' in lt && lt.shadow?.map) {
        lt.shadow.map.dispose();
        lt.shadow.map = null;
      }
    }
  });
}
