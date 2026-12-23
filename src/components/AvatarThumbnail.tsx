import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { DEFAULT_OUTFIT } from '../engine/outfitCatalog.ts';
import { createPlayerAvatar } from '../engine/proceduralAssets.ts';
import type { AvatarOutfitConfig } from '../engine/types.ts';

type ThumbnailVariant = 'bust' | 'full';

const THUMB_SIZE = 224;
const MAX_CACHE_ENTRIES = 120;
const thumbCache = new Map<string, string>();

interface OffscreenThumbRenderer {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
}

let sharedStudio: OffscreenThumbRenderer | null = null;

function getSharedStudio(): OffscreenThumbRenderer | null {
  if (typeof window === 'undefined') return null;
  if (sharedStudio) return sharedStudio;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_SIZE;
    canvas.height = THUMB_SIZE;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
    renderer.setSize(THUMB_SIZE, THUMB_SIZE, false);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const hemi = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.05);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.25);
    keyLight.position.set(1.8, 3.6, -3.2);
    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.55);
    rimLight.position.set(-2.2, 2.2, 2.5);
    scene.add(hemi, keyLight, rimLight);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
    sharedStudio = { renderer, scene, camera };
    return sharedStudio;
  } catch {
    return null;
  }
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && typeof m.dispose === 'function') {
          m.dispose();
        }
      }
    }
  });
}

function renderPortraitSync(
  outfit: AvatarOutfitConfig,
  variant: ThumbnailVariant,
  onAsyncReady?: () => void
): string | null {
  const studio = getSharedStudio();
  if (!studio) return null;

  const { renderer, scene, camera } = studio;
  const rig = createPlayerAvatar(outfit, onAsyncReady);
  const root = rig.root;
  scene.add(root);

  if (variant === 'bust') {
    camera.fov = 33;
    camera.updateProjectionMatrix();
    camera.position.set(0.14, 2.02, -2.08);
    camera.lookAt(0, 1.97, 0);
  } else {
    camera.fov = 38;
    camera.updateProjectionMatrix();
    camera.position.set(0.58, 1.48, -4.15);
    camera.lookAt(0, 1.32, 0);
  }

  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(root);
  disposeObject3D(root);
  return url;
}

function rememberThumb(key: string, dataUrl: string): void {
  if (thumbCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = thumbCache.keys().next().value;
    if (oldestKey) thumbCache.delete(oldestKey);
  }
  thumbCache.set(key, dataUrl);
}

interface AvatarThumbnailProps {
  outfit?: AvatarOutfitConfig;
  username?: string;
  variant?: ThumbnailVariant;
  className?: string;
  imgClassName?: string;
}

export function AvatarThumbnail({
  outfit,
  username = 'Player',
  variant = 'bust',
  className = '',
  imgClassName = '',
}: AvatarThumbnailProps) {
  const mergedOutfit = useMemo<AvatarOutfitConfig>(
    () => ({ ...DEFAULT_OUTFIT, ...(outfit || {}) }),
    [outfit]
  );

  const cacheKey = useMemo(
    () => `${variant}:${JSON.stringify(mergedOutfit)}`,
    [variant, mergedOutfit]
  );

  const [src, setSrc] = useState<string | null>(() => thumbCache.get(cacheKey) ?? null);

  useEffect(() => {
    const cached = thumbCache.get(cacheKey);
    if (cached) {
      setSrc(cached);
      return;
    }

    let cancelled = false;
    let asyncTimer: number | null = null;

    const handleAsyncReady = () => {
      if (cancelled || asyncTimer !== null) return;
      asyncTimer = window.setTimeout(() => {
        asyncTimer = null;
        if (cancelled) return;
        const updated = renderPortraitSync(mergedOutfit, variant);
        if (updated) {
          rememberThumb(cacheKey, updated);
          setSrc(updated);
        }
      }, 60);
    };

    const dataUrl = renderPortraitSync(mergedOutfit, variant, handleAsyncReady);
    if (dataUrl && !cancelled) {
      rememberThumb(cacheKey, dataUrl);
      setSrc(dataUrl);
    }

    return () => {
      cancelled = true;
      if (asyncTimer !== null) window.clearTimeout(asyncTimer);
    };
  }, [cacheKey, mergedOutfit, variant]);

  const skin = mergedOutfit.skinColor || '#f5d08a';
  const shirt = mergedOutfit.shirtColor || '#2563eb';

  return (
    <div
      className={`relative overflow-hidden select-none bg-gradient-to-b from-[#eaedf2] via-[#dce1ea] to-[#cfd6e2] ${className}`}
    >
      {src ? (
        <img
          src={src}
          alt={username}
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover ${imgClassName}`}
        />
      ) : (
        <svg
          viewBox="0 0 100 100"
          className="w-full h-full"
          aria-hidden="true"
        >
          <rect x="22" y="64" width="56" height="42" rx="10" fill={shirt} />
          <rect x="36" y="24" width="28" height="34" rx="10" fill={skin} />
          <circle cx="45" cy="40" r="2.2" fill="#111827" />
          <circle cx="55" cy="40" r="2.2" fill="#111827" />
          <path d="M43 47 Q50 52 57 47" stroke="#111827" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </svg>
      )}
    </div>
  );
}
