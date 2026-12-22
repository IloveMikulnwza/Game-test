import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export interface ZipEntry {
  name: string;
  data: Buffer;
  executable?: boolean;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  return { dosTime, dosDate };
}

function sanitizeZipPath(rawName: string): string {
  const normalized = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').filter((p) => p && p !== '.' && p !== '..');
  return parts.join('/');
}

/**
 * Pure Node.js (v22+) ZIP archive builder using native deflateRaw + crc32.
 * Produces standard UTF-8 ZIP files compatible with Windows Explorer, macOS, Linux, and 7-Zip.
 */
export function buildZipArchive(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  const { dosTime, dosDate } = toDosTimeDate(new Date());

  let count = 0;
  for (const entry of entries) {
    const safeName = sanitizeZipPath(entry.name);
    if (!safeName) continue;

    const nameBuf = Buffer.from(safeName, 'utf8');
    const uncompressed = entry.data;
    const crc = zlib.crc32(uncompressed) >>> 0;
    const compressed = zlib.deflateRawSync(uncompressed, { level: 6 });

    // Local File Header
    const lfh = Buffer.alloc(30 + nameBuf.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed (2.0)
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(8, 8); // Deflate
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(compressed.length, 18);
    lfh.writeUInt32LE(uncompressed.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);
    nameBuf.copy(lfh, 30);

    localParts.push(lfh, compressed);

    // Central Directory Header
    const cdh = Buffer.alloc(46 + nameBuf.length);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(0x0314, 4); // made by Unix / 2.0
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0x0800, 8); // UTF-8
    cdh.writeUInt16LE(8, 10); // Deflate
    cdh.writeUInt16LE(dosTime, 12);
    cdh.writeUInt16LE(dosDate, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(compressed.length, 20);
    cdh.writeUInt32LE(uncompressed.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30); // extra length
    cdh.writeUInt16LE(0, 32); // comment length
    cdh.writeUInt16LE(0, 34); // disk start
    cdh.writeUInt16LE(0, 36); // internal attrs
    const mode = entry.executable ? 0o100755 : 0o100644;
    cdh.writeUInt32LE((mode << 16) >>> 0, 38);
    cdh.writeUInt32LE(offset, 42);
    nameBuf.copy(cdh, 46);

    centralParts.push(cdh);
    offset += lfh.length + compressed.length;
    count += 1;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

const MAX_STATIC_BYTES = 25 * 1024 * 1024;
const SKIP_FILES = new Set(['server.js', 'server.js.map']);

/**
 * Recursively collects safe static web build files inside distDir (excluding server bundle and dotfiles).
 */
export function collectStaticDistEntries(distDir: string, zipPrefix = ''): ZipEntry[] {
  const entries: ZipEntry[] = [];
  const rootResolved = path.resolve(distDir);
  let totalBytes = 0;

  const walk = (dir: string) => {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    for (const item of items) {
      if (item.name.startsWith('.')) continue;
      if (dir === rootResolved && SKIP_FILES.has(item.name)) continue;

      const fullPath = path.resolve(dir, item.name);
      if (!fullPath.startsWith(rootResolved + path.sep)) continue;

      if (item.isDirectory()) {
        walk(fullPath);
      } else if (item.isFile()) {
        const stat = fs.statSync(fullPath);
        totalBytes += stat.size;
        if (totalBytes > MAX_STATIC_BYTES) {
          throw new Error('Static bundle exceeded safe size limit');
        }
        const rel = path.relative(rootResolved, fullPath).replace(/\\/g, '/');
        const zipName = zipPrefix ? `${zipPrefix}/${rel}` : rel;
        entries.push({
          name: zipName,
          data: fs.readFileSync(fullPath),
        });
      }
    }
  };

  walk(rootResolved);
  return entries;
}
