import type { ModelingCategory, ModelingProject } from '../engine/modelingEngine.ts';

const DB_NAME = 'korabox_advance_modeling_db';
const DB_VERSION = 2;
const STORE_NAME = 'presets';
const SPAWN_STORE_NAME = 'spawn_assets';

export interface SpawnableModelRecord {
  id: string;
  name: string;
  category: ModelingCategory;
  assetId: string;
  thumbnail?: string;
  partCount: number;
  boneCount: number;
  collidable: boolean;
  createdAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(SPAWN_STORE_NAME)) {
        db.createObjectStore(SPAWN_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveModelingPreset(project: ModelingProject): Promise<void> {
  const db = await openDb();
  const record: ModelingProject = { ...project, updatedAt: Date.now() };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listModelingPresets(): Promise<ModelingProject[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<ModelingProject[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as ModelingProject[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    return [];
  }
}

export async function deleteModelingPreset(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

// ---------- Spawnable Model Library (for Main Studio Toolbox) ----------

export async function saveSpawnableModel(record: SpawnableModelRecord): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SPAWN_STORE_NAME, 'readwrite');
    tx.objectStore(SPAWN_STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('korabox-spawn-models-updated'));
  }
}

export async function listSpawnableModels(): Promise<SpawnableModelRecord[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<SpawnableModelRecord[]>((resolve, reject) => {
      const tx = db.transaction(SPAWN_STORE_NAME, 'readonly');
      const req = tx.objectStore(SPAWN_STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as SpawnableModelRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch {
    return [];
  }
}

export async function deleteSpawnableModel(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SPAWN_STORE_NAME, 'readwrite');
    tx.objectStore(SPAWN_STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('korabox-spawn-models-updated'));
  }
}
