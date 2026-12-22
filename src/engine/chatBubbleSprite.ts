import * as THREE from 'three';

export const BUBBLE_LIFETIME_MS = 5500;
export const BUBBLE_FADE_MS = 800;
export const BUBBLE_FULL_DIST = 18; // <= 18m: full text box
export const BUBBLE_DOTS_DIST = 34; // 18..34m: frame + ellipsis dots
export const BUBBLE_HIDE_DIST = 44; // > 44m: completely faded out

export interface BubbleSpriteBundle {
  group: THREE.Group;
  fullSprite: THREE.Sprite;
  dotsSprite: THREE.Sprite;
  fullTex: THREE.CanvasTexture;
  dotsTex: THREE.CanvasTexture;
  createdAt: number;
  fullAspect: number;
  dotsAspect: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const chars = Array.from(text.trim());
  const lines: string[] = [];
  let current = '';

  for (const ch of chars) {
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch === ' ' ? '' : ch;
      if (lines.length === maxLines - 1) {
        break;
      }
    } else {
      current = candidate;
    }
  }

  const usedCount = lines.reduce((sum, l) => sum + Array.from(l).length, 0);
  if (usedCount < chars.length) {
    let rest = chars.slice(usedCount).join('').trim();
    if (rest.length > 0) {
      while (rest.length > 1 && ctx.measureText(`${rest}…`).width > maxWidth) {
        rest = Array.from(rest).slice(0, -1).join('');
      }
      if (lines.length < maxLines) {
        lines.push(rest.length < chars.length - usedCount ? `${rest}…` : rest);
      }
    }
  } else if (current) {
    lines.push(current);
  }

  return lines.length > 0 ? lines : [text.slice(0, 24)];
}

function createFullBubbleTexture(text: string): { tex: THREE.CanvasTexture; aspect: number; worldHeight: number } {
  const probe = document.createElement('canvas').getContext('2d')!;
  const font = '600 34px "Noto Sans Thai", "Inter", system-ui, sans-serif';
  probe.font = font;

  const maxTextW = 460;
  const lines = wrapTextLines(probe, text, maxTextW, 3);
  const measuredW = Math.max(
    110,
    ...lines.map((line) => Math.ceil(probe.measureText(line).width))
  );

  const padX = 36;
  const padY = 24;
  const lineH = 44;
  const tailH = 22;
  const margin = 10;

  const boxW = measuredW + padX * 2;
  const boxH = lines.length * lineH + padY * 2;
  const canvasW = boxW + margin * 2;
  const canvasH = boxH + tailH + margin * 2;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvasW, canvasH);

  // Subtle shadow
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;

  // Rounded box body
  const bx = margin;
  const by = margin;
  drawRoundedRect(ctx, bx, by, boxW, boxH, 22);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  // Downward pointer tail
  const cx = bx + boxW * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx - 16, by + boxH - 2);
  ctx.lineTo(cx, by + boxH + tailH);
  ctx.lineTo(cx + 16, by + boxH - 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crisp Roblox-style border outline
  drawRoundedRect(ctx, bx, by, boxW, boxH, 22);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Draw text centered
  ctx.font = font;
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, idx) => {
    ctx.fillText(line, bx + boxW * 0.5, by + padY + lineH * (idx + 0.5));
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;

  const aspect = canvasW / canvasH;
  const worldHeight = 0.72 + (lines.length - 1) * 0.32;
  return { tex, aspect, worldHeight };
}

let cachedDotsBundle: { tex: THREE.CanvasTexture; aspect: number } | null = null;

function getDotsBubbleTexture(): { tex: THREE.CanvasTexture; aspect: number } {
  if (cachedDotsBundle) return cachedDotsBundle;

  const canvasW = 196;
  const canvasH = 124;
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvasW, canvasH);

  const bx = 12;
  const by = 10;
  const boxW = canvasW - 24;
  const boxH = 82;
  const tailH = 20;

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.32)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  drawRoundedRect(ctx, bx, by, boxW, boxH, 24);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  const cx = bx + boxW * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx - 14, by + boxH - 2);
  ctx.lineTo(cx, by + boxH + tailH);
  ctx.lineTo(cx + 14, by + boxH - 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, bx, by, boxW, boxH, 24);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Three clean dots inside the compact frame
  ctx.fillStyle = '#334155';
  [-32, 0, 32].forEach((offset) => {
    ctx.beginPath();
    ctx.arc(cx + offset, by + boxH * 0.5, 9, 0, Math.PI * 2);
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.userData.shared = true;
  tex.needsUpdate = true;

  cachedDotsBundle = { tex, aspect: canvasW / canvasH };
  return cachedDotsBundle;
}

export function createChatBubbleBillboard(text: string): BubbleSpriteBundle {
  const { tex: fullTex, aspect: fullAspect, worldHeight } = createFullBubbleTexture(text);
  const { tex: dotsTex, aspect: dotsAspect } = getDotsBubbleTexture();

  const fullMat = new THREE.SpriteMaterial({
    map: fullTex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const fullSprite = new THREE.Sprite(fullMat);
  fullSprite.center.set(0.5, 0);
  fullSprite.scale.set(worldHeight * fullAspect, worldHeight, 1);

  const dotsMat = new THREE.SpriteMaterial({
    map: dotsTex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const dotsSprite = new THREE.Sprite(dotsMat);
  dotsSprite.center.set(0.5, 0);
  const dotsH = 0.68;
  dotsSprite.scale.set(dotsH * dotsAspect, dotsH, 1);
  dotsSprite.visible = false;

  const group = new THREE.Group();
  group.position.set(0, 3.05, 0);
  group.renderOrder = 20;
  group.add(fullSprite, dotsSprite);

  return {
    group,
    fullSprite,
    dotsSprite,
    fullTex,
    dotsTex,
    createdAt: Date.now(),
    fullAspect,
    dotsAspect,
  };
}

/**
 * Updates billboard visibility and opacity based on distance from the viewer camera
 * and elapsed lifetime. Returns false when expired and ready for disposal.
 */
export function updateBubbleBillboardLOD(
  bundle: BubbleSpriteBundle,
  viewerCameraPos: THREE.Vector3,
  worldAnchorPos: THREE.Vector3,
  nowMs: number,
  maxDistOverride?: number
): boolean {
  const age = nowMs - bundle.createdAt;
  if (age >= BUBBLE_LIFETIME_MS) {
    bundle.group.visible = false;
    return false;
  }

  const hideDist = Math.max(20, Math.min(90, maxDistOverride ?? BUBBLE_HIDE_DIST));
  const fullDist = Math.min(BUBBLE_FULL_DIST, hideDist * 0.42);
  const dotsDist = Math.min(BUBBLE_DOTS_DIST, hideDist * 0.78);

  const dist = viewerCameraPos.distanceTo(worldAnchorPos);
  if (dist >= hideDist) {
    bundle.group.visible = false;
    return true;
  }

  const timeAlpha =
    age > BUBBLE_LIFETIME_MS - BUBBLE_FADE_MS
      ? Math.max(0, (BUBBLE_LIFETIME_MS - age) / BUBBLE_FADE_MS)
      : 1;

  const distAlpha =
    dist > dotsDist
      ? Math.max(0, 1 - (dist - dotsDist) / Math.max(1, hideDist - dotsDist))
      : 1;

  const opacity = timeAlpha * distAlpha;
  bundle.group.visible = opacity > 0.02;

  const useFull = dist <= fullDist;
  bundle.fullSprite.visible = useFull;
  bundle.dotsSprite.visible = !useFull;

  (bundle.fullSprite.material as THREE.SpriteMaterial).opacity = opacity;
  (bundle.dotsSprite.material as THREE.SpriteMaterial).opacity = opacity;

  return true;
}

export function disposeBubbleBillboard(bundle: BubbleSpriteBundle) {
  bundle.group.parent?.remove(bundle.group);
  if (!bundle.fullTex.userData.shared) {
    bundle.fullTex.dispose();
  }
  (bundle.fullSprite.material as THREE.SpriteMaterial).dispose();
  (bundle.dotsSprite.material as THREE.SpriteMaterial).dispose();
}

export function createNameplateSprite(
  name: string,
  platform?: 'pc' | 'mobile'
): { sprite: THREE.Sprite; tex: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 60;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.font = '600 24px "Noto Sans Thai", "Inter", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const badge = platform === 'mobile' ? ' [มือถือ]' : platform === 'pc' ? ' [PC]' : '';
  const label = `${name.slice(0, 16)}${badge}`;
  const w = Math.min(306, Math.max(104, ctx.measureText(label).width + 32));
  drawRoundedRect(ctx, (320 - w) * 0.5, 8, w, 42, 10);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fill();

  ctx.fillStyle = '#f1f5f9';
  ctx.fillText(label, 160, 30);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    })
  );
  sprite.scale.set(2.55, 0.48, 1);
  sprite.position.set(0, 3.05, 0);
  return { sprite, tex };
}
