import {
  buildSignedPackage,
  compactProjectPackage,
  compressPackageGzip,
  decompressPackageGzip,
  MAX_IMPORT_BYTES,
  validateProjectPackage,
} from '../engine/coreKernel.ts';
import type { ProjectPackage } from '../engine/types.ts';

const DB_NAME = 'korabox-studio-db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const ACTIVE_KEY = 'korabox-active-project-id';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface LocalProjectSummary {
  id: string;
  name: string;
  description: string;
  ownerId?: string;
  ownerName?: string;
  thumbnail?: string;
  updatedAt: number;
  objectCount: number;
  scriptCount: number;
  nodeCount: number;
  maxPlayersPerServer?: number;
  access?: 'public' | 'friends' | 'private';
  publishedAt?: number;
}

function toSignedPackage(project: ProjectPackage): ProjectPackage {
  return buildSignedPackage({
    id: project.id,
    name: project.name,
    description: project.description,
    ownerId: project.ownerId,
    ownerName: project.ownerName,
    thumbnail: project.thumbnail,
    scriptLanguage: project.scriptLanguage || 'js',
    animations: project.animations || [],
    objects: project.objects,
    nodes: project.nodes,
    edges: project.edges,
    scripts: project.scripts,
    systems: project.systems,
    lighting: project.lighting,
    quality: project.quality,
    graphicsLevel: project.graphicsLevel,
    ...(project.experience ? { experience: project.experience } : {}),
    ...(project.teamCreate ? { teamCreate: project.teamCreate } : {}),
  });
}

function slugifyName(name: string): string {
  return (
    name
      .trim()
      .replace(/[^\p{L}\p{N}_-]+/gu, '_')
      .slice(0, 40) || 'project'
  );
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function saveProjectLocal(project: ProjectPackage): Promise<ProjectPackage> {
  const signed = toSignedPackage(project);

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(signed);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    localStorage.setItem(ACTIVE_KEY, signed.id);
  } catch {
    // Graceful fallback if IndexedDB is blocked in private mode
  }
  return signed;
}

export async function listLocalProjects(): Promise<LocalProjectSummary[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<ProjectPackage[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => resolve(req.result as ProjectPackage[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description || '',
        ownerId: p.ownerId,
        ownerName: p.ownerName,
        thumbnail: p.thumbnail,
        updatedAt: p.updatedAt || 0,
        objectCount: Array.isArray(p.objects) ? p.objects.length : 0,
        scriptCount: Array.isArray(p.scripts) ? p.scripts.length : 0,
        nodeCount: Array.isArray(p.nodes) ? p.nodes.length : 0,
        maxPlayersPerServer: p.systems?.chat?.maxPlayersPerServer ?? 12,
        access: p.experience?.access || 'private',
        publishedAt: p.experience?.publishedAt,
      }));
  } catch {
    return [];
  }
}

export async function loadProjectLocal(id: string): Promise<ProjectPackage | null> {
  try {
    const db = await openDb();
    const row = await new Promise<ProjectPackage | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(id);
      req.onsuccess = () => resolve(req.result as ProjectPackage | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!row) return null;
    const check = validateProjectPackage(row);
    return check.ok && check.project ? check.project : null;
  } catch {
    return null;
  }
}

export async function deleteProjectLocal(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export function getLastActiveProjectId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function exportProjectToFile(project: ProjectPackage): ProjectPackage {
  const signed = toSignedPackage(project);
  const fileName = `${slugifyName(signed.name)}.kblox.json`;
  triggerDownload(new Blob([JSON.stringify(signed, null, 2)], { type: 'application/json' }), fileName);
  return signed;
}

export interface OptimizeExportStats {
  originalBytes: number;
  minifiedBytes: number;
  gzipBytes: number | null;
  savedPercent: number;
  formatUsed: 'gz' | 'min.json';
  fileName: string;
}

export async function computeOptimizedExportStats(project: ProjectPackage): Promise<{
  originalBytes: number;
  minifiedBytes: number;
  gzipBytes: number | null;
  savedPercent: number;
}> {
  const signed = toSignedPackage(project);
  const originalJson = JSON.stringify(signed, null, 2);
  const minifiedJson = JSON.stringify(compactProjectPackage(signed));
  const originalBytes = new Blob([originalJson]).size;
  const minifiedBytes = new Blob([minifiedJson]).size;
  const gzBlob = await compressPackageGzip(minifiedJson);
  const gzipBytes = gzBlob ? gzBlob.size : null;
  const bestBytes = gzipBytes ?? minifiedBytes;
  const savedPercent = originalBytes > 0 ? Math.max(0, Math.round(((originalBytes - bestBytes) / originalBytes) * 100)) : 0;
  return { originalBytes, minifiedBytes, gzipBytes, savedPercent };
}

export async function exportProjectOptimized(
  project: ProjectPackage,
  mode: 'min' | 'gz' = 'min'
): Promise<OptimizeExportStats> {
  const signed = toSignedPackage(project);
  const originalBytes = new Blob([JSON.stringify(signed, null, 2)]).size;
  const minifiedJson = JSON.stringify(compactProjectPackage(signed));
  const minifiedBytes = new Blob([minifiedJson]).size;
  const slug = slugifyName(signed.name);

  if (mode === 'gz') {
    const gzBlob = await compressPackageGzip(minifiedJson);
    if (gzBlob) {
      const fileName = `${slug}.kblox.gz`;
      triggerDownload(gzBlob, fileName);
      return {
        originalBytes,
        minifiedBytes,
        gzipBytes: gzBlob.size,
        savedPercent: originalBytes > 0 ? Math.max(0, Math.round(((originalBytes - gzBlob.size) / originalBytes) * 100)) : 0,
        formatUsed: 'gz',
        fileName,
      };
    }
  }

  const fileName = `${slug}.kblox.min.json`;
  triggerDownload(new Blob([minifiedJson], { type: 'application/json' }), fileName);
  return {
    originalBytes,
    minifiedBytes,
    gzipBytes: null,
    savedPercent: originalBytes > 0 ? Math.max(0, Math.round(((originalBytes - minifiedBytes) / originalBytes) * 100)) : 0,
    formatUsed: 'min.json',
    fileName,
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64: string): Uint8Array {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encodes a compacted ProjectPackage into a compact URL hash token (`#kbg=z:...` or `#kbg=j:...`)
 * so a game can be played directly on static web hosts like GitHub Pages without a backend server.
 */
export async function encodeProjectForShareHash(project: ProjectPackage): Promise<string> {
  const signed = toSignedPackage(project);
  const compact = compactProjectPackage(signed);
  const json = JSON.stringify(compact);
  const utf8 = new TextEncoder().encode(json);

  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      await writer.write(utf8);
      await writer.close();
      const ab = await new Response(cs.readable).arrayBuffer();
      return `z:${bytesToBase64Url(new Uint8Array(ab))}`;
    } catch {
      // fall back to uncompressed base64url
    }
  }
  return `j:${bytesToBase64Url(utf8)}`;
}

export async function decodeProjectFromShareHash(hashStr: string): Promise<ProjectPackage | null> {
  if (!hashStr) return null;
  const clean = hashStr.startsWith('#') ? hashStr.slice(1) : hashStr;
  const params = new URLSearchParams(clean);
  const rawToken = params.get('kbg')?.trim();
  if (!rawToken) return null;

  try {
    let jsonText = '';
    if (rawToken.startsWith('z:')) {
      if (typeof DecompressionStream === 'undefined') return null;
      const compressed = base64UrlToBytes(rawToken.slice(2));
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      await writer.write(compressed.buffer.slice(compressed.byteOffset, compressed.byteOffset + compressed.byteLength) as ArrayBuffer);
      await writer.close();
      const ab = await new Response(ds.readable).arrayBuffer();
      jsonText = new TextDecoder().decode(ab);
    } else if (rawToken.startsWith('j:')) {
      jsonText = new TextDecoder().decode(base64UrlToBytes(rawToken.slice(2)));
    } else {
      jsonText = new TextDecoder().decode(base64UrlToBytes(rawToken));
    }
    const parsed = JSON.parse(jsonText);
    const check = validateProjectPackage(parsed);
    return check.ok && check.project ? check.project : null;
  } catch {
    return null;
  }
}

/**
 * Generates a lightweight GitHub Pages / standalone HTML launcher embedding the compacted project
 * and `#kbg=` play hash so friends can launch on web or download the `.kblox.min.json` package.
 */
export async function exportStandaloneHtmlBundle(
  project: ProjectPackage,
  liveAppBaseUrl?: string
): Promise<{ fileName: string; bytes: number }> {
  const signed = toSignedPackage(project);
  const compact = compactProjectPackage(signed);
  const hashToken = await encodeProjectForShareHash(signed);
  const defaultOrigin =
    typeof window !== 'undefined' && window.location.protocol !== 'file:'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://ais-pre-v4kp5zkfnf4y4sjc3z5ky2-1051591487352.asia-east1.run.app/';
  const baseUrl = (liveAppBaseUrl || defaultOrigin).split('#')[0].split('?')[0];
  const playUrl = `${baseUrl}#kbg=${encodeURIComponent(hashToken)}`;
  const safeJson = JSON.stringify(compact).replace(/</g, '\\u003c');
  const escapedTitle = signed.name.replace(/[<>&"']/g, (ch) =>
    ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : ch === '"' ? '&quot;' : '&#39;'
  );
  const escapedPlayUrl = playUrl.replace(/[<>&"']/g, (ch) =>
    ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : ch === '"' ? '&quot;' : '&#39;'
  );
  const html = `<!doctype html>
<html lang="th">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=5" />
<title>${escapedTitle} — KoraBox Web Play</title>
<style>
  body{margin:0;background:#0f172a;color:#e2e8f0;font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:16px}
  .card{max-width:480px;width:100%;background:#1e293b;border:1px solid #334155;border-radius:14px;padding:20px}
  h1{font-size:18px;margin:0 0 6px}
  p{font-size:13px;color:#94a3b8;margin:0 0 14px;line-height:1.5}
  .row{display:flex;justify-content:space-between;font-size:12px;padding:6px 0;border-bottom:1px solid #334155}
  .btn{display:block;text-align:center;text-decoration:none;margin-top:14px;width:100%;box-sizing:border-box;padding:11px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-size:14px;font-weight:600;cursor:pointer}
  .btn.sec{background:#334155;color:#e2e8f0;margin-top:8px;font-size:13px}
</style>
</head>
<body>
  <div class="card">
    <h1>${escapedTitle}</h1>
    <p>แพ็กเกจเกม 3D จาก KoraBox Studio สำหรับเปิดเล่นผ่านเว็บ (รวมถึง GitHub Pages) ได้ทั้งบน PC และมือถือ</p>
    <div class="row"><span>ภาษาโค้ด</span><strong>${signed.scriptLanguage || 'js'}</strong></div>
    <div class="row"><span>จำนวนวัตถุ</span><strong>${signed.objects.length}</strong></div>
    <div class="row"><span>สคริปต์ / โหนด</span><strong>${signed.scripts.length} / ${signed.nodes.length}</strong></div>
    <div class="row"><span>อนิเมชั่น</span><strong>${(signed.animations || []).length}</strong></div>
    <div class="row"><span>แสงนิ่งอบล่วงหน้า</span><strong>${signed.lighting.bakeStaticLights !== false ? 'เปิด' : 'ปิด'}</strong></div>
    <a class="btn" href="${escapedPlayUrl}">เปิดเล่นเกม 3D บนเว็บทันที</a>
    <button class="btn sec" id="dl">ดาวน์โหลดไฟล์โปรเจกต์ (.kblox.min.json)</button>
  </div>
  <script id="korabox-payload" type="application/json">${safeJson}</script>
  <script>
    document.getElementById('dl').addEventListener('click', function(){
      var data = document.getElementById('korabox-payload').textContent || '{}';
      var blob = new Blob([data], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'game.kblox.min.json';
      a.click();
      setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
    });
  </script>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const fileName = `${slugifyName(signed.name)}_github_play.html`;
  triggerDownload(blob, fileName);
  return { fileName, bytes: blob.size };
}

export async function importProjectFromFile(file: File): Promise<{
  ok: boolean;
  project?: ProjectPackage;
  warning?: string;
  error?: string;
  ownerTampered?: boolean;
}> {
  if (file.size > MAX_IMPORT_BYTES) {
    return { ok: false, error: 'ไฟล์มีขนาดใหญ่เกิน 5 MB ระบบปฏิเสธเพื่อความปลอดภัย' };
  }
  try {
    const isGz = file.name.toLowerCase().endsWith('.gz');
    const text = isGz ? await decompressPackageGzip(file) : await file.text();
    const parsed = JSON.parse(text);
    return validateProjectPackage(parsed);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ได้ กรุณาเลือกไฟล์ .kblox.json / .min.json / .gz ที่สมบูรณ์',
    };
  }
}
