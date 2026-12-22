import type { ProjectPackage } from '../engine/types.ts';

const CACHE_DB_NAME = 'korabox-game-cache';
const CACHE_DB_VERSION = 1;
const CACHE_STORE = 'games';

interface CachedGameEntry {
  id: string;
  checksum: string;
  cachedAt: number;
  byteSize: number;
  project: ProjectPackage;
}

export interface GameCacheStats {
  count: number;
  totalBytes: number;
  items: Array<{ id: string; name: string; byteSize: number; cachedAt: number }>;
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(CACHE_DB_NAME, CACHE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        db.createObjectStore(CACHE_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('เปิดแคชเกมไม่สำเร็จ'));
  });
}

export async function getCachedGame(
  gameId: string,
  expectedChecksum?: string
): Promise<ProjectPackage | null> {
  try {
    const db = await openCacheDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).get(gameId);
      req.onsuccess = () => {
        const entry = req.result as CachedGameEntry | undefined;
        db.close();
        if (!entry) {
          resolve(null);
          return;
        }
        if (expectedChecksum && entry.checksum !== expectedChecksum) {
          resolve(null);
          return;
        }
        resolve(entry.project);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function cacheGamePayload(project: ProjectPackage): Promise<number> {
  try {
    const json = JSON.stringify(project);
    const byteSize = new Blob([json]).size;
    const entry: CachedGameEntry = {
      id: project.id,
      checksum: project.checksum,
      cachedAt: Date.now(),
      byteSize,
      project,
    };
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return byteSize;
  } catch {
    return 0;
  }
}

export async function getGameCacheStats(): Promise<GameCacheStats> {
  try {
    const db = await openCacheDb();
    const entries = await new Promise<CachedGameEntry[]>((resolve) => {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).getAll();
      req.onsuccess = () => resolve((req.result as CachedGameEntry[]) || []);
      req.onerror = () => resolve([]);
    });
    db.close();
    const totalBytes = entries.reduce((sum, e) => sum + (e.byteSize || 0), 0);
    return {
      count: entries.length,
      totalBytes,
      items: entries.map((e) => ({
        id: e.id,
        name: e.project?.name || e.id,
        byteSize: e.byteSize || 0,
        cachedAt: e.cachedAt || 0,
      })),
    };
  } catch {
    return { count: 0, totalBytes: 0, items: [] };
  }
}

export async function clearGameCache(): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore cache clear errors
  }
}
