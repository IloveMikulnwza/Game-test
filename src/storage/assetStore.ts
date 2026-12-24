import { registerCustomNumericAsset } from '../engine/assetIds.ts';

export type ImportedAssetKind = 'image' | 'audio' | 'model';

export interface ImportedAssetRecord {
  id: string;
  numericId?: number;
  kind: ImportedAssetKind;
  name: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
  blob: Blob;
}

export interface ImportedAssetSummary {
  id: string;
  numericId: number;
  kind: ImportedAssetKind;
  name: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
}

const DB_NAME = 'korabox-assets-db';
const DB_VERSION = 1;
const STORE_ASSETS = 'assets';

const MAX_SIZE_BY_KIND: Record<ImportedAssetKind, number> = {
  image: 5 * 1024 * 1024, // 5 MB
  audio: 10 * 1024 * 1024, // 10 MB
  model: 15 * 1024 * 1024, // 15 MB
};

const objectUrlCache = new Map<string, string>();

function openAssetsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        db.createObjectStore(STORE_ASSETS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function formatAssetBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function detectAssetKind(file: File): ImportedAssetKind | null {
  const lower = file.name.toLowerCase();
  if (/\.(png|jpe?g|webp|gif)$/i.test(lower) || file.type.startsWith('image/')) {
    return 'image';
  }
  if (/\.(mp3|wav|ogg|m4a|webm)$/i.test(lower) || file.type.startsWith('audio/')) {
    return 'audio';
  }
  if (/\.(glb|gltf|obj)$/i.test(lower)) {
    return 'model';
  }
  return null;
}

export async function saveImportedAsset(
  file: File,
  expectedKind?: ImportedAssetKind
): Promise<{ ok: boolean; asset?: ImportedAssetSummary; error?: string }> {
  const kind = expectedKind ?? detectAssetKind(file);
  if (!kind) {
    return { ok: false, error: 'ไม่รองรับชนิดไฟล์นี้ (รองรับภาพ PNG/JPG/WebP, เสียง MP3/WAV/OGG, โมเดล GLB/GLTF/OBJ)' };
  }
  const cap = MAX_SIZE_BY_KIND[kind];
  if (file.size > cap) {
    return {
      ok: false,
      error: `ไฟล์ใหญ่เกินขีดจำกัด (${formatAssetBytes(cap)})`,
    };
  }

  const baseName = file.name.replace(/\.[^/.]+$/, '').slice(0, 48) || 'Asset';
  const id = `ast_${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const numericId = registerCustomNumericAsset(id, kind, baseName);
  const record: ImportedAssetRecord = {
    id,
    numericId,
    kind,
    name: baseName,
    fileName: file.name.slice(0, 96),
    mimeType: file.type || (kind === 'model' ? 'model/gltf-binary' : 'application/octet-stream'),
    sizeBytes: file.size,
    createdAt: Date.now(),
    blob: file,
  };

  try {
    const db = await openAssetsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ASSETS, 'readwrite');
      tx.objectStore(STORE_ASSETS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    objectUrlCache.set(id, URL.createObjectURL(file));
    const { blob: _ignored, ...rest } = record;
    void _ignored;
    return { ok: true, asset: { ...rest, numericId } };
  } catch {
    return { ok: false, error: 'บันทึกไฟล์ลงคลังในเครื่องไม่สำเร็จ' };
  }
}

export async function listImportedAssets(): Promise<ImportedAssetSummary[]> {
  try {
    const db = await openAssetsDb();
    const rows = await new Promise<ImportedAssetRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_ASSETS, 'readonly');
      const req = tx.objectStore(STORE_ASSETS).getAll();
      req.onsuccess = () => resolve(req.result as ImportedAssetRecord[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map(({ blob: _b, ...summary }) => {
        void _b;
        const numericId = registerCustomNumericAsset(summary.id, summary.kind, summary.name, summary.numericId);
        return { ...summary, numericId };
      });
  } catch {
    return [];
  }
}

export async function getImportedAsset(id: string): Promise<ImportedAssetRecord | null> {
  try {
    const db = await openAssetsDb();
    const row = await new Promise<ImportedAssetRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_ASSETS, 'readonly');
      const req = tx.objectStore(STORE_ASSETS).get(id);
      req.onsuccess = () => resolve(req.result as ImportedAssetRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return row ?? null;
  } catch {
    return null;
  }
}

export async function getAssetObjectUrl(id: string): Promise<string | null> {
  const cached = objectUrlCache.get(id);
  if (cached) return cached;
  const rec = await getImportedAsset(id);
  if (!rec) return null;
  const url = URL.createObjectURL(rec.blob);
  objectUrlCache.set(id, url);
  return url;
}

export async function deleteImportedAsset(id: string): Promise<void> {
  const url = objectUrlCache.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    objectUrlCache.delete(id);
  }
  try {
    const db = await openAssetsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ASSETS, 'readwrite');
      tx.objectStore(STORE_ASSETS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}
