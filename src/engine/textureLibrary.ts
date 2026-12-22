import * as THREE from 'three';
import type { SceneObject } from './types.ts';

export type BuiltinTextureId =
  | 'none'
  | 'studs'
  | 'grass'
  | 'wood'
  | 'brick'
  | 'concrete'
  | 'metal'
  | 'sand'
  | 'water'
  | 'checker'
  | 'glass';

export type SurfaceSoundType =
  | 'default'
  | 'studs'
  | 'grass'
  | 'wood'
  | 'brick'
  | 'concrete'
  | 'metal'
  | 'sand'
  | 'water'
  | 'glass';

export interface TextureDefinition {
  id: BuiltinTextureId;
  label: string;
  soundSurface: SurfaceSoundType;
  swatchColor: string;
  defaultRoughness: number;
  defaultMetalness: number;
  defaultOpacity?: number;
}

export const TEXTURE_LIBRARY: readonly TextureDefinition[] = [
  { id: 'none', label: 'เรียบ', soundSurface: 'default', swatchColor: '#64748b', defaultRoughness: 0.55, defaultMetalness: 0.1 },
  { id: 'studs', label: 'หมุด Studs', soundSurface: 'studs', swatchColor: '#cbd5e1', defaultRoughness: 0.52, defaultMetalness: 0.08 },
  { id: 'grass', label: 'หญ้า', soundSurface: 'grass', swatchColor: '#3f8f4b', defaultRoughness: 0.92, defaultMetalness: 0.0 },
  { id: 'wood', label: 'ไม้', soundSurface: 'wood', swatchColor: '#9c6b43', defaultRoughness: 0.82, defaultMetalness: 0.02 },
  { id: 'brick', label: 'อิฐ', soundSurface: 'brick', swatchColor: '#b05344', defaultRoughness: 0.88, defaultMetalness: 0.02 },
  { id: 'concrete', label: 'คอนกรีต', soundSurface: 'concrete', swatchColor: '#94a3b8', defaultRoughness: 0.94, defaultMetalness: 0.04 },
  { id: 'metal', label: 'โลหะ', soundSurface: 'metal', swatchColor: '#64748b', defaultRoughness: 0.28, defaultMetalness: 0.85 },
  { id: 'sand', label: 'ทราย', soundSurface: 'sand', swatchColor: '#d9be7a', defaultRoughness: 0.95, defaultMetalness: 0.0 },
  { id: 'water', label: 'น้ำ', soundSurface: 'water', swatchColor: '#38bdf8', defaultRoughness: 0.12, defaultMetalness: 0.2, defaultOpacity: 0.78 },
  { id: 'checker', label: 'ตาราง', soundSurface: 'concrete', swatchColor: '#cbd5e1', defaultRoughness: 0.45, defaultMetalness: 0.08 },
  { id: 'glass', label: 'กระจก', soundSurface: 'glass', swatchColor: '#bae6fd', defaultRoughness: 0.08, defaultMetalness: 0.15, defaultOpacity: 0.42 },
];

// Deterministic pseudo-random helper so procedural textures look identical across rebuilds
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawTextureCanvas(id: BuiltinTextureId, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(id.split('').reduce((s, c) => s * 31 + c.charCodeAt(0), 17));

  if (id === 'studs') {
    ctx.fillStyle = '#d8e0ea';
    ctx.fillRect(0, 0, size, size);
    const step = size / 4;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.lineWidth = Math.max(1, size / 128);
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
        ctx.arc(cx + size * 0.008, cy + size * 0.008, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
        ctx.stroke();
      }
    }
  } else if (id === 'grass') {
    ctx.fillStyle = '#4e9a4f';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 650; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const len = (0.025 + rand() * 0.04) * size;
      const tone = rand();
      ctx.strokeStyle = tone > 0.65 ? '#6ac45e' : tone > 0.3 ? '#3b7d3e' : '#2f6532';
      ctx.lineWidth = Math.max(1, size / 128);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * len * 0.7, y - len);
      ctx.stroke();
    }
  } else if (id === 'wood') {
    ctx.fillStyle = '#a57248';
    ctx.fillRect(0, 0, size, size);
    const planks = 4;
    const h = size / planks;
    for (let p = 0; p < planks; p += 1) {
      const y0 = p * h;
      const shade = (rand() - 0.5) * 18;
      ctx.fillStyle = `rgb(${165 + shade}, ${114 + shade * 0.7}, ${72 + shade * 0.5})`;
      ctx.fillRect(0, y0, size, h);
      // Grain lines
      for (let g = 0; g < 18; g += 1) {
        const gy = y0 + rand() * h;
        ctx.strokeStyle = rand() > 0.5 ? 'rgba(72, 42, 20, 0.18)' : 'rgba(255, 224, 185, 0.14)';
        ctx.lineWidth = Math.max(1, (0.5 + rand() * 1.4) * (size / 256));
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(size * 0.33, gy + (rand() - 0.5) * 6, size * 0.66, gy + (rand() - 0.5) * 6, size, gy);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(40, 22, 10, 0.45)';
      ctx.fillRect(0, y0, size, Math.max(1, size / 128));
      const jointX = ((p * 0.37 + 0.18) % 1) * size;
      ctx.fillRect(jointX, y0, Math.max(1, size / 128), h);
    }
  } else if (id === 'brick') {
    ctx.fillStyle = '#cbd5e1'; // mortar
    ctx.fillRect(0, 0, size, size);
    const rows = 8;
    const cols = 4;
    const bw = size / cols;
    const bh = size / rows;
    const gap = Math.max(1.5, size / 96);
    for (let r = 0; r < rows; r += 1) {
      const offset = r % 2 === 0 ? 0 : bw * 0.5;
      for (let c = -1; c <= cols; c += 1) {
        const x = c * bw + offset;
        const y = r * bh;
        const d = (rand() - 0.5) * 28;
        ctx.fillStyle = `rgb(${178 + d}, ${86 + d * 0.5}, ${70 + d * 0.4})`;
        ctx.fillRect(x + gap, y + gap, bw - gap * 2, bh - gap * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.08)';
        ctx.fillRect(x + gap, y + bh - gap * 2.2, bw - gap * 2, gap * 1.2);
      }
    }
  } else if (id === 'concrete') {
    ctx.fillStyle = '#9aa3af';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 900; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const r = (0.008 + rand() * 0.025) * size;
      const bright = rand() > 0.5;
      ctx.fillStyle = bright ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.09)';
      ctx.fillRect(x, y, r, r);
    }
    ctx.strokeStyle = 'rgba(15,23,42,0.14)';
    ctx.lineWidth = Math.max(1, size / 128);
    ctx.strokeRect(0, 0, size, size);
  } else if (id === 'metal') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#94a3b8');
    grad.addColorStop(0.5, '#cbd5e1');
    grad.addColorStop(1, '#64748b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    // Brushed lines
    for (let i = 0; i < 140; i += 1) {
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)';
      ctx.fillRect(0, y, size, 1);
    }
    // Diamond plate rivets
    const pad = size * 0.09;
    const rivets = [
      [pad, pad],
      [size - pad, pad],
      [pad, size - pad],
      [size - pad, size - pad],
    ];
    ctx.strokeStyle = 'rgba(15,23,42,0.28)';
    ctx.lineWidth = Math.max(1.5, size / 85);
    ctx.strokeRect(size * 0.03, size * 0.03, size * 0.94, size * 0.94);
    for (const [rx, ry] of rivets) {
      ctx.fillStyle = 'rgba(30,41,59,0.45)';
      ctx.beginPath();
      ctx.arc(rx, ry, size * 0.028, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.arc(rx - size * 0.008, ry - size * 0.008, size * 0.012, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'sand') {
    ctx.fillStyle = '#dec483';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += Math.max(4, size / 24)) {
      ctx.fillStyle = 'rgba(168, 128, 52, 0.1)';
      ctx.fillRect(0, y, size, Math.max(2, size / 64));
    }
    for (let i = 0; i < 800; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const r = Math.max(1, size / 140);
      ctx.fillStyle = rand() > 0.45 ? 'rgba(255, 248, 220, 0.25)' : 'rgba(145, 108, 42, 0.22)';
      ctx.fillRect(x, y, r, r);
    }
  } else if (id === 'water') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#0ea5e9');
    grad.addColorStop(0.5, '#38bdf8');
    grad.addColorStop(1, '#0284c7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.42)';
    ctx.lineWidth = Math.max(1.5, size / 96);
    for (let row = 0; row < 6; row += 1) {
      const y = ((row + 0.5) / 6) * size;
      ctx.beginPath();
      for (let x = 0; x <= size; x += size / 16) {
        const wave = Math.sin((x / size) * Math.PI * 4 + row * 1.1) * (size * 0.025);
        if (x === 0) ctx.moveTo(x, y + wave);
        else ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }
  } else if (id === 'checker') {
    const cells = 4;
    const cell = size / cells;
    for (let r = 0; r < cells; r += 1) {
      for (let c = 0; c < cells; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f1f5f9' : '#334155';
        ctx.fillRect(c * cell, r * cell, cell, cell);
      }
    }
  } else if (id === 'glass') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, 'rgba(224, 242, 254, 0.72)');
    grad.addColorStop(0.5, 'rgba(186, 230, 253, 0.42)');
    grad.addColorStop(1, 'rgba(125, 211, 252, 0.65)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    // Diagonal sheen stripes
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.moveTo(size * 0.12, 0);
    ctx.lineTo(size * 0.3, 0);
    ctx.lineTo(0, size * 0.3);
    ctx.lineTo(0, size * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(size * 0.48, 0);
    ctx.lineTo(size * 0.56, 0);
    ctx.lineTo(0, size * 0.56);
    ctx.lineTo(0, size * 0.48);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = Math.max(2, size / 64);
    ctx.strokeRect(1, 1, size - 2, size - 2);
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, 0, size, size);
  }

  return canvas;
}

const baseTextureCache = new Map<BuiltinTextureId, THREE.CanvasTexture>();
const previewUrlCache = new Map<BuiltinTextureId, string>();

export function getBuiltinTexture(id: BuiltinTextureId, maxAnisotropy = 4): THREE.CanvasTexture | null {
  if (id === 'none') return null;
  let tex = baseTextureCache.get(id);
  if (!tex) {
    const canvas = drawTextureCanvas(id, 256);
    tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    tex.userData.shared = true;
    tex.needsUpdate = true;
    baseTextureCache.set(id, tex);
  }
  return tex;
}

export function getTexturePreviewDataUrl(id: BuiltinTextureId): string {
  if (id === 'none') return '';
  const cached = previewUrlCache.get(id);
  if (cached) return cached;
  try {
    const canvas = drawTextureCanvas(id, 64);
    const url = canvas.toDataURL('image/png');
    previewUrlCache.set(id, url);
    return url;
  } catch {
    return '';
  }
}

export function resolveSurfaceSoundType(obj: SceneObject | null | undefined): SurfaceSoundType {
  if (!obj) return 'default';
  if (obj.textureId && obj.textureId !== 'none') {
    const def = TEXTURE_LIBRARY.find((t) => t.id === obj.textureId);
    if (def) return def.soundSurface;
  }
  if (obj.surfacePreset) {
    if (obj.surfacePreset === 'wood') return 'wood';
    if (obj.surfacePreset === 'metal') return 'metal';
    if (obj.surfacePreset === 'concrete') return 'concrete';
    if (obj.surfacePreset === 'glass') return 'glass';
    if (obj.surfacePreset === 'fabric') return 'grass';
  }
  if (obj.type === 'prop_tree') return 'wood';
  if (obj.id === 'baseplate_main') return 'studs';
  if (obj.material.metalness >= 0.65) return 'metal';
  if (obj.material.opacity < 0.6) return 'glass';
  return 'default';
}
