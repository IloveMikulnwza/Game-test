import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { buildSignedPackage, MAX_IMPORT_BYTES, validateProjectPackage } from '../engine/coreKernel.ts';
import type { ProjectPackage } from '../engine/types.ts';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let isSigningIn = false;
// Keep OAuth access token strictly in memory — NEVER in localStorage or sessionStorage.
let cachedAccessToken: string | null = null;

function getFirebaseAuth(): Auth {
  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  if (!authInstance) {
    authInstance = getAuth(appInstance);
  }
  return authInstance;
}

export function subscribeDriveAuth(
  onAuthReady: (user: User | null, accessToken: string | null) => void
) {
  const auth = getFirebaseAuth();
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onAuthReady(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) cachedAccessToken = null;
      onAuthReady(user, cachedAccessToken);
    }
  });
}

export async function signInWithGoogleForDrive(): Promise<{ user: User; accessToken: string }> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_SCOPE);

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่ได้รับสิทธิ์เชื่อมต่อ Google Drive กรุณาลองอีกครั้ง');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleDrive(): Promise<void> {
  const auth = getFirebaseAuth();
  cachedAccessToken = null;
  await auth.signOut();
}

export function getInMemoryDriveToken(): string | null {
  return cachedAccessToken;
}

export interface DriveProjectFile {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: string;
}

export async function listDriveProjectFiles(accessToken: string): Promise<DriveProjectFile[]> {
  const query = encodeURIComponent(
    "trashed = false and (name contains '.kblox.json' or mimeType = 'application/json')"
  );
  const fields = encodeURIComponent('files(id, name, modifiedTime, size)');
  const res = await fetch(`${DRIVE_API}?q=${query}&fields=${fields}&orderBy=modifiedTime desc&pageSize=30`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('AUTH_EXPIRED');
  }
  if (!res.ok) {
    throw new Error('ไม่สามารถดึงรายการไฟล์จาก Google Drive ได้');
  }
  const data = (await res.json()) as { files?: DriveProjectFile[] };
  return data.files ?? [];
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  jsonContent: string,
  boundary: string
): string {
  return [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    jsonContent,
    `--${boundary}--`,
  ].join('\r\n');
}

export async function createDriveProjectFile(
  accessToken: string,
  project: ProjectPackage
): Promise<DriveProjectFile> {
  const signed = buildSignedPackage({
    id: project.id,
    name: project.name,
    description: project.description,
    ownerId: project.ownerId,
    ownerName: project.ownerName,
    thumbnail: project.thumbnail,
    objects: project.objects,
    nodes: project.nodes,
    edges: project.edges,
    scripts: project.scripts,
    systems: project.systems,
    lighting: project.lighting,
    quality: project.quality,
    graphicsLevel: project.graphicsLevel,
  });

  const safeSlug =
    signed.name
      .trim()
      .replace(/[^\p{L}\p{N}_-]+/gu, '_')
      .slice(0, 40) || 'project';
  const fileName = `${safeSlug}.kblox.json`;
  const boundary = `korabox_${Date.now()}`;
  const body = buildMultipartBody(
    {
      name: fileName,
      mimeType: 'application/json',
      description: 'KoraBox Studio 3D Game Project Package',
    },
    JSON.stringify(signed, null, 2),
    boundary
  );

  const res = await fetch(`${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,modifiedTime,size`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('AUTH_EXPIRED');
  }
  if (!res.ok) {
    throw new Error('อัปโหลดไฟล์ไปยัง Google Drive ไม่สำเร็จ');
  }
  return (await res.json()) as DriveProjectFile;
}

export async function overwriteDriveProjectFile(
  accessToken: string,
  fileId: string,
  project: ProjectPackage
): Promise<DriveProjectFile> {
  const signed = buildSignedPackage({
    id: project.id,
    name: project.name,
    description: project.description,
    ownerId: project.ownerId,
    ownerName: project.ownerName,
    thumbnail: project.thumbnail,
    objects: project.objects,
    nodes: project.nodes,
    edges: project.edges,
    scripts: project.scripts,
    systems: project.systems,
    lighting: project.lighting,
    quality: project.quality,
    graphicsLevel: project.graphicsLevel,
  });

  const res = await fetch(
    `${DRIVE_UPLOAD_API}/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,modifiedTime,size`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(signed, null, 2),
    }
  );
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('AUTH_EXPIRED');
  }
  if (!res.ok) {
    throw new Error('อัปเดตไฟล์บน Google Drive ไม่สำเร็จ');
  }
  return (await res.json()) as DriveProjectFile;
}

export async function downloadDriveProjectFile(
  accessToken: string,
  fileId: string
): Promise<{
  ok: boolean;
  project?: ProjectPackage;
  warning?: string;
  error?: string;
  ownerTampered?: boolean;
}> {
  const res = await fetch(`${DRIVE_API}/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('AUTH_EXPIRED');
  }
  if (!res.ok) {
    return { ok: false, error: 'ดาวน์โหลดไฟล์จาก Google Drive ไม่สำเร็จ' };
  }
  const text = await res.text();
  if (text.length > MAX_IMPORT_BYTES) {
    return { ok: false, error: 'ไฟล์มีขนาดใหญ่เกิน 5 MB ระบบปฏิเสธเพื่อความปลอดภัย' };
  }
  try {
    return validateProjectPackage(JSON.parse(text));
  } catch {
    return { ok: false, error: 'ไฟล์บน Google Drive เสียหายหรือไม่ใช่รูปแบบโปรเจกต์ที่รองรับ' };
  }
}

export async function deleteDriveProjectFile(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_API}/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('AUTH_EXPIRED');
  }
  if (!res.ok) {
    throw new Error('ลบไฟล์บน Google Drive ไม่สำเร็จ');
  }
}
