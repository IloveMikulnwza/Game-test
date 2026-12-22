import {
  Copy,
  Eraser,
  FlipHorizontal2,
  Grid3x3,
  ImagePlus,
  Layers,
  Minus,
  PaintBucket,
  Paintbrush,
  Pipette,
  Redo2,
  Sparkles,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AvatarOutfitConfig,
  ClothingFaceKey,
  DetailedPants2D,
  DetailedShirt2D,
  FaceTextureMap,
  PantsPartKey,
  ShirtPartKey,
} from '../engine/types.ts';

interface ClothingDesigner2DProps {
  outfit: AvatarOutfitConfig;
  onChangeOutfit: (updater: (prev: AvatarOutfitConfig) => AvatarOutfitConfig) => void;
  onToast: (msg: string) => void;
}

type PaintTool = 'brush' | 'eraser' | 'fill' | 'eyedropper' | 'line' | 'rect';
type ClothingCategory = 'shirt' | 'pants';
type PartKey = ShirtPartKey | PantsPartKey;
type StampId = 'collar' | 'zipper' | 'pocket' | 'stripe' | 'circuit' | 'buttons' | 'ripped';

const FACE_LABELS: Record<ClothingFaceKey, string> = {
  front: 'ด้านหน้า',
  back: 'ด้านหลัง',
  left: 'ด้านซ้าย',
  right: 'ด้านขวา',
  top: 'ด้านบน',
  bottom: 'ด้านล่าง',
};

const ALL_FACES: ClothingFaceKey[] = ['front', 'back', 'left', 'right', 'top', 'bottom'];

const SHIRT_PARTS: { id: ShirtPartKey; label: string; hint: string }[] = [
  { id: 'torso', label: 'ลำตัว (Torso)', hint: 'อก / หลัง / ไหล่ / เอว' },
  { id: 'leftArm', label: 'แขนซ้าย (L-Arm)', hint: 'แขนเสื้อซ้ายทุกด้าน' },
  { id: 'rightArm', label: 'แขนขวา (R-Arm)', hint: 'แขนเสื้อขวาทุกด้าน' },
];

const PANTS_PARTS: { id: PantsPartKey; label: string; hint: string }[] = [
  { id: 'waist', label: 'ช่วงเอว (Waist)', hint: 'ขอบเอว / เข็มขัด / สะโพก' },
  { id: 'leftLeg', label: 'ขาซ้าย (L-Leg)', hint: 'ขากางเกงซ้ายทุกด้าน' },
  { id: 'rightLeg', label: 'ขาขวา (R-Leg)', hint: 'ขากางเกงขวาทุกด้าน' },
];

const PRO_PALETTE = [
  '#ffffff',
  '#cbd5e1',
  '#64748b',
  '#0f172a',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#06b6d4',
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#78350f',
];

function getFaceDimensions(part: PartKey, face: ClothingFaceKey): { w: number; h: number } {
  if (part === 'torso') {
    if (face === 'front' || face === 'back') return { w: 128, h: 128 };
    if (face === 'left' || face === 'right') return { w: 64, h: 128 };
    return { w: 128, h: 64 };
  }
  if (part === 'waist') {
    if (face === 'front' || face === 'back') return { w: 128, h: 48 };
    if (face === 'left' || face === 'right') return { w: 64, h: 48 };
    return { w: 128, h: 64 };
  }
  // Arms & Legs (1:2:1 R6 proportions)
  if (face === 'top' || face === 'bottom') return { w: 64, h: 64 };
  return { w: 64, h: 128 };
}

function encodeFaceCanvas(canvas: HTMLCanvasElement): string {
  const png = canvas.toDataURL('image/png');
  if (png.length <= 120_000) return png;
  const webp = canvas.toDataURL('image/webp', 0.85);
  return webp.length <= 140_000 ? webp : png.slice(0, 150_000);
}

function isCanvasBlank(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx) return true;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 4) return false;
  }
  return true;
}

function hexToRgba(hex: string): [number, number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255, 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function floodFillCanvas(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  fillHex: string
) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const sx = Math.max(0, Math.min(w - 1, Math.floor(startX)));
  const sy = Math.max(0, Math.min(h - 1, Math.floor(startY)));
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const idx = (sy * w + sx) * 4;
  const targetR = data[idx];
  const targetG = data[idx + 1];
  const targetB = data[idx + 2];
  const targetA = data[idx + 3];
  const [fr, fg, fb, fa] = hexToRgba(fillHex);

  if (
    Math.abs(targetR - fr) <= 3 &&
    Math.abs(targetG - fg) <= 3 &&
    Math.abs(targetB - fb) <= 3 &&
    Math.abs(targetA - fa) <= 3
  ) {
    return;
  }

  const tol = 28;
  const matches = (p: number) =>
    Math.abs(data[p] - targetR) <= tol &&
    Math.abs(data[p + 1] - targetG) <= tol &&
    Math.abs(data[p + 2] - targetB) <= tol &&
    Math.abs(data[p + 3] - targetA) <= tol;

  const visited = new Uint8Array(w * h);
  const stack: number[] = [sx, sy];
  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    const cell = y * w + x;
    if (visited[cell]) continue;
    const p = cell * 4;
    if (!matches(p)) continue;

    visited[cell] = 1;
    data[p] = fr;
    data[p + 1] = fg;
    data[p + 2] = fb;
    data[p + 3] = fa;

    if (x > 0) stack.push(x - 1, y);
    if (x + 1 < w) stack.push(x + 1, y);
    if (y > 0) stack.push(x, y - 1);
    if (y + 1 < h) stack.push(x, y + 1);
  }
  ctx.putImageData(img, 0, 0);
}

function renderTemplateFace(
  part: PartKey,
  face: ClothingFaceKey,
  baseColor: string,
  accentColor: string,
  style: 'hoodie' | 'jacket' | 'jersey' | 'neon' | 'jeans' | 'solid'
): string {
  const { w, h } = getFaceDimensions(part, face);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = style === 'neon' ? '#0b101b' : baseColor;
  ctx.fillRect(0, 0, w, h);

  // Subtle fabric shading border
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);

  if (part === 'torso') {
    if (face === 'front') {
      if (style === 'jacket') {
        ctx.fillStyle = accentColor;
        ctx.fillRect(w * 0.28, 0, w * 0.44, h);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(w * 0.48, 0, 4, h);
        ctx.fillStyle = '#e2e8f0';
        for (let y = 10; y < h; y += 14) ctx.fillRect(w * 0.485, y, 3, 6);
      } else if (style === 'hoodie') {
        ctx.fillStyle = 'rgba(15,23,42,0.28)';
        ctx.fillRect(w * 0.16, h * 0.56, w * 0.68, h * 0.34);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(w * 0.42, 0);
        ctx.lineTo(w * 0.42, h * 0.32);
        ctx.moveTo(w * 0.58, 0);
        ctx.lineTo(w * 0.58, h * 0.32);
        ctx.stroke();
      } else if (style === 'jersey') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, 10);
        ctx.fillRect(0, h - 10, w, 10);
        ctx.font = 'bold 58px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('7', w * 0.5, h * 0.54);
      } else if (style === 'neon') {
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 4;
        ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.beginPath();
        ctx.moveTo(14, h * 0.5);
        ctx.lineTo(w * 0.36, h * 0.5);
        ctx.lineTo(w * 0.48, h * 0.28);
        ctx.lineTo(w * 0.58, h * 0.72);
        ctx.lineTo(w * 0.7, h * 0.5);
        ctx.lineTo(w - 14, h * 0.5);
        ctx.stroke();
      }
    } else if (face === 'back') {
      if (style === 'jersey') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, 10);
        ctx.fillRect(0, h - 10, w, 10);
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('KORABOX', w * 0.5, h * 0.26);
        ctx.font = 'bold 52px sans-serif';
        ctx.fillText('07', w * 0.5, h * 0.62);
      } else if (style === 'hoodie') {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(w * 0.2, 4, w * 0.6, h * 0.26);
      } else if (style === 'neon') {
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 4;
        ctx.strokeRect(10, 10, w - 20, h - 20);
      }
    } else if (face === 'top') {
      // Neck opening cleared to transparent so skin shows cleanly
      ctx.clearRect(w * 0.3, h * 0.18, w * 0.4, h * 0.64);
    }
  } else if (part === 'leftArm' || part === 'rightArm') {
    if (face === 'bottom') {
      // Hand cuff opening transparent
      ctx.clearRect(6, 6, w - 12, h - 12);
    } else if (style === 'neon') {
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 6, w - 8, h - 12);
    } else if (style === 'jersey' || style === 'jacket') {
      ctx.fillStyle = accentColor;
      ctx.fillRect(w * 0.36, 0, w * 0.28, h - 10);
      ctx.fillStyle = 'rgba(15,23,42,0.4)';
      ctx.fillRect(0, h - 12, w, 12);
    } else if (style === 'hoodie') {
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(0, h - 14, w, 14);
    }
  } else if (part === 'waist') {
    if (face === 'front') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, 14);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(w * 0.42, 2, w * 0.16, 10);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, 14);
    }
  } else {
    // Legs
    if (style === 'jeans') {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.setLineDash([]);
      if (face === 'front') {
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(10, h * 0.32, w - 20, 8);
        ctx.fillRect(12, h * 0.48, w - 24, 6);
      }
    } else if (style === 'neon') {
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 0);
      ctx.lineTo(w * 0.5, h);
      ctx.stroke();
    }
    // Shoes at bottom of legs
    if (face !== 'top' && face !== 'bottom') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, h - 22, w, 22);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, h - 6, w, 6);
    }
  }

  return encodeFaceCanvas(canvas);
}

export function ClothingDesigner2D({
  outfit,
  onChangeOutfit,
  onToast,
}: ClothingDesigner2DProps) {
  const [category, setCategory] = useState<ClothingCategory>('shirt');
  const [part, setPart] = useState<PartKey>('torso');
  const [face, setFace] = useState<ClothingFaceKey>('front');
  const [tool, setTool] = useState<PaintTool>('brush');
  const [brushColor, setBrushColor] = useState('#38bdf8');
  const [brushSize, setBrushSize] = useState(6);
  const [mirrorX, setMirrorX] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [syncSymmetricalLimbs, setSyncSymmetricalLimbs] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const startPtRef = useRef<{ x: number; y: number } | null>(null);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const strokeSnapshotRef = useRef<ImageData | null>(null);

  const undoStackRef = useRef<ImageData[]>([]);
  const redoStackRef = useRef<ImageData[]>([]);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });

  const { w: canvasW, h: canvasH } = getFaceDimensions(part, face);

  const getFaceUrl = useCallback(
    (targetCat: ClothingCategory, targetPart: PartKey, targetFace: ClothingFaceKey): string | undefined => {
      if (targetCat === 'shirt') {
        const s = outfit.detailedShirt2d;
        const map = s?.[targetPart as ShirtPartKey];
        return map?.[targetFace];
      }
      const p = outfit.detailedPants2d;
      const map = p?.[targetPart as PantsPartKey];
      return map?.[targetFace];
    },
    [outfit.detailedShirt2d, outfit.detailedPants2d]
  );

  const activeFaceUrl = getFaceUrl(category, part, face);

  const setFaceTexture = useCallback(
    (
      targetCat: ClothingCategory,
      targetPart: PartKey,
      targetFace: ClothingFaceKey,
      url: string | undefined,
      alsoSyncLimb = syncSymmetricalLimbs
    ) => {
      onChangeOutfit((prev) => {
        if (targetCat === 'shirt') {
          const sp = targetPart as ShirtPartKey;
          const prevDet: DetailedShirt2D = { ...(prev.detailedShirt2d || {}) };
          const updatePart = (k: ShirtPartKey) => {
            const nextMap: FaceTextureMap = { ...(prevDet[k] || {}) };
            if (url) nextMap[targetFace] = url;
            else delete nextMap[targetFace];
            prevDet[k] = nextMap;
          };
          updatePart(sp);
          if (alsoSyncLimb && (sp === 'leftArm' || sp === 'rightArm')) {
            updatePart(sp === 'leftArm' ? 'rightArm' : 'leftArm');
          }
          return { ...prev, detailedShirt2d: prevDet };
        } else {
          const pp = targetPart as PantsPartKey;
          const prevDet: DetailedPants2D = { ...(prev.detailedPants2d || {}) };
          const updatePart = (k: PantsPartKey) => {
            const nextMap: FaceTextureMap = { ...(prevDet[k] || {}) };
            if (url) nextMap[targetFace] = url;
            else delete nextMap[targetFace];
            prevDet[k] = nextMap;
          };
          updatePart(pp);
          if (alsoSyncLimb && (pp === 'leftLeg' || pp === 'rightLeg')) {
            updatePart(pp === 'leftLeg' ? 'rightLeg' : 'leftLeg');
          }
          return { ...prev, detailedPants2d: prevDet };
        }
      });
    },
    [onChangeOutfit, syncSymmetricalLimbs]
  );

  const pushUndoSnapshot = useCallback((ctx: CanvasRenderingContext2D) => {
    const snap = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    undoStackRef.current.push(snap);
    if (undoStackRef.current.length > 20) undoStackRef.current.shift();
    redoStackRef.current = [];
    setHistoryMeta({
      canUndo: undoStackRef.current.length > 0,
      canRedo: false,
    });
  }, []);

  // Sync category -> default part
  const handleSelectCategory = (nextCat: ClothingCategory) => {
    setCategory(nextCat);
    setPart(nextCat === 'shirt' ? 'torso' : 'leftLeg');
    setFace('front');
  };

  // Load texture onto paint canvas whenever category / part / face changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    undoStackRef.current = [];
    redoStackRef.current = [];
    setHistoryMeta({ canUndo: false, canRedo: false });

    ctx.clearRect(0, 0, canvasW, canvasH);
    if (activeFaceUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvasW, canvasH);
        ctx.drawImage(img, 0, 0, canvasW, canvasH);
      };
      img.src = activeFaceUrl;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, part, face, canvasW, canvasH]);

  const commitActiveCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (isCanvasBlank(canvas)) {
      setFaceTexture(category, part, face, undefined);
      return;
    }
    setFaceTexture(category, part, face, encodeFaceCanvas(canvas));
  }, [category, part, face, setFaceTexture]);

  const handleUndo = () => {
    const canvas = canvasRef.current;
    if (!canvas || undoStackRef.current.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const current = ctx.getImageData(0, 0, canvas.width, canvas.height);
    redoStackRef.current.push(current);
    const prev = undoStackRef.current.pop()!;
    ctx.putImageData(prev, 0, 0);
    setHistoryMeta({
      canUndo: undoStackRef.current.length > 0,
      canRedo: redoStackRef.current.length > 0,
    });
    commitActiveCanvas();
  };

  const handleRedo = () => {
    const canvas = canvasRef.current;
    if (!canvas || redoStackRef.current.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const current = ctx.getImageData(0, 0, canvas.width, canvas.height);
    undoStackRef.current.push(current);
    const next = redoStackRef.current.pop()!;
    ctx.putImageData(next, 0, 0);
    setHistoryMeta({
      canUndo: undoStackRef.current.length > 0,
      canRedo: redoStackRef.current.length > 0,
    });
    commitActiveCanvas();
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(canvas.width - 1, ((e.clientX - rect.left) / rect.width) * canvas.width)),
      y: Math.max(0, Math.min(canvas.height - 1, ((e.clientY - rect.top) / rect.height) * canvas.height)),
    };
  };

  const drawBrushDotOrSegment = (
    ctx: CanvasRenderingContext2D,
    from: { x: number; y: number },
    to: { x: number; y: number },
    isDot: boolean
  ) => {
    const runAt = (fx: number, fy: number, tx: number, ty: number) => {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = brushSize;
      if (tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.fillStyle = 'rgba(0,0,0,1)';
      } else {
        ctx.strokeStyle = brushColor;
        ctx.fillStyle = brushColor;
      }
      if (isDot) {
        ctx.beginPath();
        ctx.arc(tx, ty, brushSize * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      ctx.restore();
    };
    runAt(from.x, from.y, to.x, to.y);
    if (mirrorX) {
      const w = ctx.canvas.width;
      runAt(w - 1 - from.x, from.y, w - 1 - to.x, to.y);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);

    if (tool === 'eyedropper') {
      const px = ctx.getImageData(Math.floor(pt.x), Math.floor(pt.y), 1, 1).data;
      if (px[3] > 0) {
        setBrushColor(rgbToHex(px[0], px[1], px[2]));
        setTool('brush');
      }
      return;
    }

    pushUndoSnapshot(ctx);

    if (tool === 'fill') {
      floodFillCanvas(ctx, pt.x, pt.y, brushColor);
      if (mirrorX) {
        floodFillCanvas(ctx, ctx.canvas.width - 1 - pt.x, pt.y, brushColor);
      }
      commitActiveCanvas();
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    startPtRef.current = pt;
    lastPtRef.current = pt;
    strokeSnapshotRef.current = ctx.getImageData(0, 0, canvas.width, canvas.height);

    if (tool === 'brush' || tool === 'eraser') {
      drawBrushDotOrSegment(ctx, pt, pt, true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);

    if (tool === 'brush' || tool === 'eraser') {
      const prev = lastPtRef.current || pt;
      drawBrushDotOrSegment(ctx, prev, pt, false);
      lastPtRef.current = pt;
      return;
    }

    if ((tool === 'line' || tool === 'rect') && strokeSnapshotRef.current && startPtRef.current) {
      ctx.putImageData(strokeSnapshotRef.current, 0, 0);
      const start = startPtRef.current;
      const drawShape = (sx: number, sy: number, ex: number, ey: number) => {
        ctx.save();
        ctx.strokeStyle = brushColor;
        ctx.fillStyle = brushColor;
        ctx.lineWidth = Math.max(1, Math.round(brushSize * 0.65));
        ctx.lineCap = 'round';
        if (tool === 'line') {
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        } else {
          const rx = Math.min(sx, ex);
          const ry = Math.min(sy, ey);
          const rw = Math.abs(ex - sx);
          const rh = Math.abs(ey - sy);
          ctx.fillRect(rx, ry, Math.max(1, rw), Math.max(1, rh));
        }
        ctx.restore();
      };
      drawShape(start.x, start.y, pt.x, pt.y);
      if (mirrorX) {
        drawShape(canvas.width - 1 - start.x, start.y, canvas.width - 1 - pt.x, pt.y);
      }
    }
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    startPtRef.current = null;
    lastPtRef.current = null;
    strokeSnapshotRef.current = null;
    commitActiveCanvas();
  };

  const handleFillSolidFace = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    pushUndoSnapshot(ctx);
    ctx.fillStyle = brushColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    commitActiveCanvas();
  };

  const handleClearFace = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        pushUndoSnapshot(ctx);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    setFaceTexture(category, part, face, undefined);
  };

  const applyStamp = (stamp: StampId) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    pushUndoSnapshot(ctx);
    const w = canvas.width;
    const h = canvas.height;
    ctx.save();
    if (stamp === 'collar') {
      ctx.fillStyle = brushColor;
      ctx.beginPath();
      ctx.moveTo(w * 0.25, 0);
      ctx.lineTo(w * 0.5, h * 0.22);
      ctx.lineTo(w * 0.75, 0);
      ctx.closePath();
      ctx.fill();
    } else if (stamp === 'zipper') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(w * 0.47, 0, Math.max(4, w * 0.06), h);
      ctx.fillStyle = brushColor;
      for (let y = 6; y < h; y += 10) {
        ctx.fillRect(w * 0.48, y, Math.max(2, w * 0.04), 5);
      }
    } else if (stamp === 'pocket') {
      ctx.fillStyle = brushColor;
      ctx.fillRect(w * 0.2, h * 0.56, w * 0.6, h * 0.28);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(w * 0.2 + 2, h * 0.56 + 2, w * 0.6 - 4, h * 0.28 - 4);
    } else if (stamp === 'stripe') {
      ctx.fillStyle = brushColor;
      ctx.fillRect(w * 0.38, 0, w * 0.24, h);
    } else if (stamp === 'circuit') {
      ctx.strokeStyle = brushColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.15, h * 0.25);
      ctx.lineTo(w * 0.45, h * 0.25);
      ctx.lineTo(w * 0.55, h * 0.5);
      ctx.lineTo(w * 0.85, h * 0.5);
      ctx.moveTo(w * 0.2, h * 0.75);
      ctx.lineTo(w * 0.65, h * 0.75);
      ctx.stroke();
    } else if (stamp === 'buttons') {
      ctx.fillStyle = brushColor;
      for (let i = 1; i <= 4; i += 1) {
        ctx.beginPath();
        ctx.arc(w * 0.5, (h * i) / 5, Math.max(3, Math.min(w, h) * 0.05), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (stamp === 'ripped') {
      ctx.clearRect(w * 0.18, h * 0.36, w * 0.64, h * 0.08);
      ctx.clearRect(w * 0.22, h * 0.56, w * 0.56, h * 0.07);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.18, h * 0.4);
      ctx.lineTo(w * 0.82, h * 0.4);
      ctx.stroke();
    }
    ctx.restore();
    commitActiveCanvas();
  };

  const handleCopyFaceToAll6 = () => {
    const srcUrl = activeFaceUrl;
    if (!srcUrl) {
      onToast('กรุณาวาดหรือใส่ภาพบนด้านนี้ก่อนคัดลอก');
      return;
    }
    onChangeOutfit((prev) => {
      if (category === 'shirt') {
        const sp = part as ShirtPartKey;
        const prevDet: DetailedShirt2D = { ...(prev.detailedShirt2d || {}) };
        const filled: FaceTextureMap = {};
        for (const f of ALL_FACES) filled[f] = srcUrl;
        prevDet[sp] = filled;
        if (syncSymmetricalLimbs && (sp === 'leftArm' || sp === 'rightArm')) {
          prevDet[sp === 'leftArm' ? 'rightArm' : 'leftArm'] = { ...filled };
        }
        return { ...prev, detailedShirt2d: prevDet };
      } else {
        const pp = part as PantsPartKey;
        const prevDet: DetailedPants2D = { ...(prev.detailedPants2d || {}) };
        const filled: FaceTextureMap = {};
        for (const f of ALL_FACES) filled[f] = srcUrl;
        prevDet[pp] = filled;
        if (syncSymmetricalLimbs && (pp === 'leftLeg' || pp === 'rightLeg')) {
          prevDet[pp === 'leftLeg' ? 'rightLeg' : 'leftLeg'] = { ...filled };
        }
        return { ...prev, detailedPants2d: prevDet };
      }
    });
    onToast(`คัดลอกลวดลายจาก "${FACE_LABELS[face]}" ไปครบทั้ง 6 ด้านแล้ว`);
  };

  const handleGenerateStarterTemplate = (
    style: 'hoodie' | 'jacket' | 'jersey' | 'neon' | 'jeans' | 'solid'
  ) => {
    const baseCol = category === 'shirt' ? outfit.shirtColor : outfit.pantsColor;
    onChangeOutfit((prev) => {
      if (category === 'shirt') {
        const parts: ShirtPartKey[] = ['torso', 'leftArm', 'rightArm'];
        const det: DetailedShirt2D = { ...(prev.detailedShirt2d || {}) };
        for (const p of parts) {
          const map: FaceTextureMap = {};
          for (const f of ALL_FACES) {
            map[f] = renderTemplateFace(p, f, baseCol, brushColor, style);
          }
          det[p] = map;
        }
        return { ...prev, detailedShirt2d: det };
      } else {
        const parts: PantsPartKey[] = ['waist', 'leftLeg', 'rightLeg'];
        const det: DetailedPants2D = { ...(prev.detailedPants2d || {}) };
        for (const p of parts) {
          const map: FaceTextureMap = {};
          for (const f of ALL_FACES) {
            map[f] = renderTemplateFace(p, f, baseCol, brushColor, style);
          }
          det[p] = map;
        }
        return { ...prev, detailedPants2d: det };
      }
    });
    // Reload current canvas preview
    setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const freshUrl = renderTemplateFace(part, face, baseCol, brushColor, style);
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = freshUrl;
    }, 30);
    onToast(`สร้างแม่แบบ 6 ด้านสำหรับ${category === 'shirt' ? 'เสื้อ' : 'กางเกง'}พร้อมปรับแต่งแต่ละด้านแล้ว`);
  };

  const handleClearAllDetailed = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    onChangeOutfit((prev) =>
      category === 'shirt'
        ? { ...prev, detailedShirt2d: undefined, customShirt2d: undefined }
        : { ...prev, detailedPants2d: undefined, customPants2d: undefined }
    );
    onToast(`ล้างชุดวาดแยกด้าน (${category === 'shirt' ? 'เสื้อ' : 'กางเกง'}) แล้ว`);
  };

  const handleImportFaceImage = (file: File | undefined) => {
    if (!file) return;
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      pushUndoSnapshot(ctx);
      ctx.clearRect(0, 0, canvasW, canvasH);
      ctx.drawImage(img, 0, 0, canvasW, canvasH);
      const url = encodeFaceCanvas(canvas);
      setFaceTexture(category, part, face, url);
      onToast(`นำเข้าภาพลง "${FACE_LABELS[face]}" เรียบร้อย!`);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      onToast('ไม่สามารถอ่านไฟล์ภาพนี้ได้');
    };
    img.src = objUrl;
  };

  const handleImportFullUVSheet = (file: File | undefined) => {
    if (!file) return;
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      // Slice a 4x3 UV net grid onto the 6 faces of the selected part:
      // col 1 row 0 = top; row 1 cols 0,1,2,3 = left, front, right, back; col 1 row 2 = bottom
      const sw = img.width;
      const sh = img.height;
      const cellMap: Record<ClothingFaceKey, [number, number, number, number]> = {
        top: [0.25, 0, 0.25, 0.333],
        left: [0, 0.333, 0.25, 0.333],
        front: [0.25, 0.333, 0.25, 0.333],
        right: [0.5, 0.333, 0.25, 0.333],
        back: [0.75, 0.333, 0.25, 0.333],
        bottom: [0.25, 0.666, 0.25, 0.334],
      };
      const isWideTemplate = Math.abs(sw / Math.max(1, sh) - 4 / 3) < 0.35;
      const generated: FaceTextureMap = {};
      for (const f of ALL_FACES) {
        const { w, h } = getFaceDimensions(part, f);
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const cctx = c.getContext('2d')!;
        if (isWideTemplate) {
          const [rx, ry, rw, rh] = cellMap[f];
          cctx.drawImage(img, rx * sw, ry * sh, rw * sw, rh * sh, 0, 0, w, h);
        } else {
          cctx.drawImage(img, 0, 0, w, h);
        }
        generated[f] = encodeFaceCanvas(c);
      }

      onChangeOutfit((prev) => {
        if (category === 'shirt') {
          const sp = part as ShirtPartKey;
          const det: DetailedShirt2D = { ...(prev.detailedShirt2d || {}), [sp]: generated };
          if (syncSymmetricalLimbs && (sp === 'leftArm' || sp === 'rightArm')) {
            det[sp === 'leftArm' ? 'rightArm' : 'leftArm'] = { ...generated };
          }
          return { ...prev, detailedShirt2d: det };
        } else {
          const pp = part as PantsPartKey;
          const det: DetailedPants2D = { ...(prev.detailedPants2d || {}), [pp]: generated };
          if (syncSymmetricalLimbs && (pp === 'leftLeg' || pp === 'rightLeg')) {
            det[pp === 'leftLeg' ? 'rightLeg' : 'leftLeg'] = { ...generated };
          }
          return { ...prev, detailedPants2d: det };
        }
      });
      // Sync canvas with active face immediately
      const canvas = canvasRef.current;
      if (canvas && generated[face]) {
        const ctx = canvas.getContext('2d');
        const previewImg = new Image();
        previewImg.onload = () => {
          ctx?.clearRect(0, 0, canvas.width, canvas.height);
          ctx?.drawImage(previewImg, 0, 0, canvas.width, canvas.height);
        };
        previewImg.src = generated[face]!;
      }
      onToast('แยกแผ่น UV ใส่ครบทั้ง 6 ด้านของชิ้นส่วนนี้แล้ว!');
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      onToast('ไม่สามารถอ่านไฟล์ UV Template นี้ได้');
    };
    img.src = objUrl;
  };

  const sleeveLength =
    outfit.clothingFit?.sleeveLength ?? outfit.detailedShirt2d?.sleeveLength ?? 'full';
  const pantLength =
    outfit.clothingFit?.pantLength ?? outfit.detailedPants2d?.pantLength ?? 'full';
  const sleeveOffset =
    outfit.clothingFit?.sleeveOffset ?? outfit.detailedShirt2d?.shellOffset ?? 0.03;

  const partList = category === 'shirt' ? SHIRT_PARTS : PANTS_PARTS;

  const renderUvFaceTile = (f: ClothingFaceKey) => {
    const thumb = getFaceUrl(category, part, f);
    const active = face === f;
    return (
      <button
        key={f}
        type="button"
        onClick={() => setFace(f)}
        className={`relative h-14 w-full rounded-md border text-[10px] flex flex-col items-center justify-center overflow-hidden transition-all cursor-pointer ${
          active
            ? 'border-cyan-400 ring-2 ring-cyan-400/40 bg-cyan-950/40 text-white'
            : 'border-[#2d3546] bg-[#0e121a] text-slate-300 hover:border-slate-500'
        }`}
        style={{
          backgroundImage:
            'linear-gradient(45deg, rgba(255,255,255,0.03) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.03) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.03) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.03) 75%)',
          backgroundSize: '10px 10px',
          backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0',
        }}
      >
        {thumb && (
          <img
            src={thumb}
            alt={FACE_LABELS[f]}
            className="absolute inset-0 w-full h-full object-contain pointer-events-none"
          />
        )}
        <span className="relative z-10 px-1 py-0.5 rounded bg-black/70 text-[9px] font-medium">
          {FACE_LABELS[f]}
        </span>
        {thumb && (
          <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400 z-10" />
        )}
      </button>
    );
  };

  return (
    <div className="rounded-lg border border-blue-500/35 bg-[#131823] p-3.5 space-y-3.5">
      {/* Header + Shirt/Pants toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-cyan-400" />
            <span>สตูดิโอออกแบบชุด 2D แยกชิ้นส่วน &amp; แยก 6 ด้านละเอียด</span>
          </div>
          <div className="text-[11px] text-slate-400">
            วาดแยก หน้า / หลัง / ซ้าย / ขวา / บน / ล่าง ของลำตัว แขนซ้าย-ขวา เอว และขาซ้าย-ขวา (ลบโปร่งใสเห็นผิวได้)
          </div>
        </div>

        <div className="flex items-center gap-1 bg-[#0d1017] p-1 rounded-md border border-[#282e3a]">
          <button
            type="button"
            onClick={() => handleSelectCategory('shirt')}
            className={`px-3 py-1 rounded text-[11px] font-semibold cursor-pointer ${
              category === 'shirt' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            เสื้อ 2D (ลำตัว+2แขน)
          </button>
          <button
            type="button"
            onClick={() => handleSelectCategory('pants')}
            className={`px-3 py-1 rounded text-[11px] font-semibold cursor-pointer ${
              category === 'pants' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            กางเกง 2D (เอว+2ขา)
          </button>
        </div>
      </div>

      {/* Part Selector + Symmetry + Fit Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {partList.map((p) => {
          const isActive = part === p.id;
          const hasAnyFace = ALL_FACES.some((f) => Boolean(getFaceUrl(category, p.id, f)));
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPart(p.id)}
              className={`text-left px-2.5 py-2 rounded-md border transition-colors cursor-pointer ${
                isActive
                  ? 'bg-blue-600/20 border-blue-400 text-white'
                  : 'bg-[#10141d] border-[#262c38] text-slate-300 hover:border-slate-500'
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold">
                <span className="truncate">{p.label}</span>
                {hasAnyFace && (
                  <span className="px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px]">
                    วาดแล้ว
                  </span>
                )}
              </div>
              <div className="text-[10px] text-slate-400 truncate mt-0.5">{p.hint}</div>
            </button>
          );
        })}
      </div>

      {/* Fit & Anti-clip Sleeve / Pant Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-[#0f131c] border border-[#242b38] rounded-md p-2.5 text-[11px]">
        <label className="space-y-1">
          <span className="text-slate-400 block text-[10px]">ความยาวแขนเสื้อ (2D Sleeve)</span>
          <select
            value={sleeveLength}
            onChange={(e) =>
              onChangeOutfit((prev) => ({
                ...prev,
                clothingFit: {
                  ...(prev.clothingFit || {}),
                  sleeveLength: e.target.value as 'none' | 'short' | 'medium' | 'full',
                },
              }))
            }
            className="w-full bg-[#161b26] border border-[#2c3445] rounded px-2 py-1 text-xs text-slate-100"
          >
            <option value="none">แขนกุด (ไม่ใส่แขนเสื้อ)</option>
            <option value="short">แขนสั้น (Short)</option>
            <option value="medium">แขนสามส่วน (3/4)</option>
            <option value="full">แขนยาวเต็มแขน (Full)</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-slate-400 block text-[10px]">ความยาวขากางเกง (2D Pants)</span>
          <select
            value={pantLength}
            onChange={(e) =>
              onChangeOutfit((prev) => ({
                ...prev,
                clothingFit: {
                  ...(prev.clothingFit || {}),
                  pantLength: e.target.value as 'short' | 'knee' | 'full',
                },
              }))
            }
            className="w-full bg-[#161b26] border border-[#2c3445] rounded px-2 py-1 text-xs text-slate-100"
          >
            <option value="short">กางเกงขาสั้น</option>
            <option value="knee">กางเกงคลุมเข่า</option>
            <option value="full">กางเกงขายาวเต็มขา</option>
          </select>
        </label>

        <label className="space-y-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-slate-400">ระยะห่างผ้ากันแขนจม</span>
            <span className="font-mono-num text-cyan-300">+{sleeveOffset.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={0.18}
            step={0.01}
            value={sleeveOffset}
            onChange={(e) =>
              onChangeOutfit((prev) => ({
                ...prev,
                clothingFit: {
                  ...(prev.clothingFit || {}),
                  sleeveOffset: Number(e.target.value),
                },
              }))
            }
            className="w-full accent-cyan-400 cursor-pointer mt-1"
          />
        </label>
      </div>

      {/* Main Layout: Left = 6-Face UV Unwrap Net + Starter Templates; Right = High-Detail Canvas + Tools */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-3.5">
        {/* Left: UV Net + Actions */}
        <div className="space-y-2.5 bg-[#0e121b] border border-[#252b38] rounded-lg p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-200">แผนผัง 6 ด้าน (UV Net)</span>
            <span className="text-[10px] font-mono-num text-cyan-300">
              {canvasW}×{canvasH}px
            </span>
          </div>

          {/* 4x3 Unwrap Cross */}
          <div className="grid grid-cols-4 gap-1">
            <div />
            {renderUvFaceTile('top')}
            <div />
            <div />

            {renderUvFaceTile('left')}
            {renderUvFaceTile('front')}
            {renderUvFaceTile('right')}
            {renderUvFaceTile('back')}

            <div />
            {renderUvFaceTile('bottom')}
            <div />
            <div />
          </div>

          {/* Limb Sync + Quick Face Copies */}
          {(part === 'leftArm' || part === 'rightArm' || part === 'leftLeg' || part === 'rightLeg') && (
            <label className="flex items-center gap-2 text-[11px] text-cyan-200 bg-cyan-950/30 border border-cyan-500/30 rounded px-2 py-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={syncSymmetricalLimbs}
                onChange={(e) => setSyncSymmetricalLimbs(e.target.checked)}
                className="accent-cyan-400"
              />
              <span>
                {category === 'shirt' ? 'ซิงก์แขนซ้าย ↔ ขวาอัตโนมัติ' : 'ซิงก์ขาซ้าย ↔ ขวาอัตโนมัติ'}
              </span>
            </label>
          )}

          <button
            type="button"
            onClick={handleCopyFaceToAll6}
            className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-[#1a2130] hover:bg-[#232d42] border border-[#2d3648] text-[11px] text-slate-200 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-cyan-400" />
            <span>คัดลอกด้านนี้ → ครบ 6 ด้าน</span>
          </button>

          {/* Starter 6-Face Templates */}
          <div className="pt-2 border-t border-[#222836] space-y-1.5">
            <div className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-300" />
              <span>สร้างแม่แบบ 6 ด้านอัตโนมัติ:</span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(category === 'shirt'
                ? ([
                    { id: 'hoodie', label: 'ฮู้ดดี้' },
                    { id: 'jacket', label: 'แจ็กเก็ต' },
                    { id: 'jersey', label: 'เสื้อกีฬา' },
                    { id: 'neon', label: 'ไซเบอร์นีออน' },
                  ] as const)
                : ([
                    { id: 'jeans', label: 'ยีนส์+รองเท้า' },
                    { id: 'solid', label: 'กางเกง+รองเท้า' },
                    { id: 'neon', label: 'นีออนแถบข้าง' },
                  ] as const)
              ).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleGenerateStarterTemplate(tpl.id)}
                  className="px-2 py-1 rounded bg-[#171c28] hover:bg-[#22293a] border border-[#2a3142] text-[10px] text-slate-200 cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Import */}
          <div className="pt-2 border-t border-[#222836] space-y-1.5">
            <label className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-emerald-600/85 hover:bg-emerald-500 text-white text-[11px] font-medium cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5" />
              <span>นำเข้าภาพลง "{FACE_LABELS[face]}"</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleImportFaceImage(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            <label className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-[#192232] hover:bg-[#223048] border border-cyan-500/35 text-cyan-200 text-[11px] cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5" />
              <span>นำเข้าแผ่น UV 6 ด้าน (4×3)</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleImportFullUVSheet(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* Right: Zoomed Face Canvas + Drawing Toolbox */}
        <div className="space-y-2.5 bg-[#0e121b] border border-[#252b38] rounded-lg p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-cyan-200">
              กำลังวาด: {partList.find((x) => x.id === part)?.label} • {FACE_LABELS[face]}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!historyMeta.canUndo}
                onClick={handleUndo}
                className="p-1.5 rounded bg-[#171d29] hover:bg-[#222a3a] disabled:opacity-35 text-slate-200 cursor-pointer"
                title="ย้อนกลับ"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!historyMeta.canRedo}
                onClick={handleRedo}
                className="p-1.5 rounded bg-[#171d29] hover:bg-[#222a3a] disabled:opacity-35 text-slate-200 cursor-pointer"
                title="ทำซ้ำ"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMirrorX((v) => !v)}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] cursor-pointer ${
                  mirrorX ? 'bg-cyan-600 text-white' : 'bg-[#171d29] text-slate-300'
                }`}
                title="วาดสมมาตรซ้าย-ขวา"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                <span>สมมาตร</span>
              </button>
              <button
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                className={`p-1.5 rounded cursor-pointer ${
                  showGrid ? 'bg-blue-600 text-white' : 'bg-[#171d29] text-slate-300'
                }`}
                title="แสดงเส้นไกด์ตาราง"
              >
                <Grid3x3 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-start">
            {/* Zoomed Canvas with checkerboard & optional grid */}
            <div className="shrink-0 space-y-1.5 mx-auto sm:mx-0">
              <div
                className="relative rounded-lg border-2 border-[#343f55] overflow-hidden shadow-inner"
                style={{
                  width: canvasW >= canvasH ? 216 : Math.round((216 * canvasW) / canvasH),
                  height: canvasH >= canvasW ? 216 : Math.round((216 * canvasH) / canvasW),
                  backgroundImage:
                    'linear-gradient(45deg, #1b2230 25%, #121722 25%), linear-gradient(-45deg, #1b2230 25%, #121722 25%), linear-gradient(45deg, #121722 75%, #1b2230 75%), linear-gradient(-45deg, #121722 75%, #1b2230 75%)',
                  backgroundSize: '16px 16px',
                  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
                }}
              >
                <canvas
                  ref={canvasRef}
                  width={canvasW}
                  height={canvasH}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="w-full h-full cursor-crosshair touch-none block"
                  style={{ imageRendering: 'pixelated' }}
                />
                {showGrid && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)',
                      backgroundSize: '27px 27px',
                    }}
                  />
                )}
                {mirrorX && (
                  <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px bg-cyan-400/60" />
                )}
              </div>
              <div className="flex items-center justify-center gap-1.5 text-[10px]">
                <button
                  type="button"
                  onClick={handleFillSolidFace}
                  className="px-2 py-0.5 rounded bg-[#18202e] hover:bg-[#243045] text-slate-200 cursor-pointer"
                >
                  เทสีเต็มด้านนี้
                </button>
                <button
                  type="button"
                  onClick={handleClearFace}
                  className="px-2 py-0.5 rounded bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>ลบด้านนี้</span>
                </button>
              </div>
            </div>

            {/* Right controls: Tools + Colors + Stamps */}
            <div className="flex-1 min-w-0 space-y-2.5 w-full">
              {/* Tools */}
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'brush', label: 'พู่กัน', icon: Paintbrush },
                    { id: 'eraser', label: 'ลบโปร่งใส', icon: Eraser },
                    { id: 'fill', label: 'เทสีพื้นที่', icon: PaintBucket },
                    { id: 'eyedropper', label: 'ดูดสี', icon: Pipette },
                    { id: 'line', label: 'เส้นตรง', icon: Minus },
                    { id: 'rect', label: 'สี่เหลี่ยม', icon: Square },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTool(t.id)}
                      className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded text-[11px] cursor-pointer ${
                        tool === t.id
                          ? t.id === 'eraser'
                            ? 'bg-rose-600 text-white'
                            : 'bg-blue-600 text-white'
                          : 'bg-[#171d29] text-slate-300 hover:bg-[#222a3a]'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Colors */}
              <div className="flex flex-wrap items-center gap-1">
                <input
                  type="color"
                  value={brushColor}
                  onChange={(e) => {
                    setBrushColor(e.target.value);
                    if (tool === 'eraser') setTool('brush');
                  }}
                  className="w-7 h-7 rounded border border-[#2d3545] bg-transparent cursor-pointer"
                  title="เลือกสีอิสระ"
                />
                {PRO_PALETTE.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => {
                      setBrushColor(col);
                      if (tool === 'eraser') setTool('brush');
                    }}
                    className={`w-5 h-5 rounded-sm border cursor-pointer ${
                      brushColor === col ? 'border-white scale-110' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: col }}
                    title={col}
                  />
                ))}
              </div>

              {/* Brush Size */}
              <div className="flex items-center gap-2 text-[11px] text-slate-300">
                <span className="shrink-0">ขนาด: {brushSize}px</span>
                <input
                  type="range"
                  min={1}
                  max={24}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="flex-1 accent-blue-500 cursor-pointer"
                />
              </div>

              {/* Quick Clothing Detail Stamps */}
              <div className="space-y-1 pt-1 border-t border-[#1e2432]">
                <div className="text-[10px] text-slate-400">สแตมป์รายละเอียดชุด (วางทับด้านนี้ทันที):</div>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'collar', label: '+ ปกคอ' },
                      { id: 'zipper', label: '+ ซิป' },
                      { id: 'pocket', label: '+ กระเป๋า' },
                      { id: 'stripe', label: '+ แถบสปอร์ต' },
                      { id: 'circuit', label: '+ วงจรไซเบอร์' },
                      { id: 'buttons', label: '+ กระดุม' },
                      { id: 'ripped', label: '+ รอยขาดยีนส์' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => applyStamp(st.id)}
                      className="px-2 py-0.5 rounded bg-[#18202e] hover:bg-[#243146] border border-[#2a3447] text-[10px] text-slate-200 cursor-pointer"
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reset full category */}
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleClearAllDetailed}
                  className="text-[10px] text-slate-400 hover:text-rose-300 underline cursor-pointer"
                >
                  ล้างภาพวาดแยกด้านของ{category === 'shirt' ? 'เสื้อ' : 'กางเกง'}ทั้งหมด
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
