import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { buildZipArchive, collectStaticDistEntries, type ZipEntry } from './src/server/zipBuilder.ts';

dotenv.config();

const studioAiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface RoomChatPolicy {
  enabled: boolean;
  maxLength: number;
  cooldownMs: number;
  filterProfanity: boolean;
  systemMessages: boolean;
  maxPlayers: number;
}

interface StoredChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  text: string;
  kind: 'user' | 'system';
  timestamp: number;
}

interface PlayerPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  walkPhase: number;
  shirtColor: string;
  updatedAt: number;
}

type ClientPlatform = 'pc' | 'mobile';

type ClothingFaceKeyServer = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';
type FaceTextureMapServer = Partial<Record<ClothingFaceKeyServer, string>>;

interface ServerOutfitConfig {
  skinColor: string;
  shirtPattern: string;
  shirtColor: string;
  customShirt2d?: string;
  detailedShirt2d?: {
    torso?: FaceTextureMapServer;
    leftArm?: FaceTextureMapServer;
    rightArm?: FaceTextureMapServer;
    sleeveLength?: 'none' | 'short' | 'medium' | 'full';
    shellOffset?: number;
  };
  pantsPattern: string;
  pantsColor: string;
  customPants2d?: string;
  detailedPants2d?: {
    waist?: FaceTextureMapServer;
    leftLeg?: FaceTextureMapServer;
    rightLeg?: FaceTextureMapServer;
    pantLength?: 'short' | 'knee' | 'full';
    shellOffset?: number;
  };
  clothingFit?: {
    sleeveLength?: 'none' | 'short' | 'medium' | 'full';
    pantLength?: 'short' | 'knee' | 'full';
    sleeveOffset?: number;
    shirt3dBulk?: number;
    pants3dBulk?: number;
  };
  shirt3d: string;
  shirt3dColor: string;
  pants3d: string;
  pants3dColor: string;
  custom3dPieces?: unknown[];
  faceStyle: string;
  hatType: string;
  hatColor: string;
  torsoAccessory: string;
  torsoAccessoryColor: string;
  backAccessory: string;
  backColor: string;
  leftShoulderAccessory: string;
  leftShoulderColor: string;
  rightShoulderAccessory: string;
  rightShoulderColor: string;
  leftArmAccessory: string;
  leftArmColor: string;
  rightArmAccessory: string;
  rightArmColor: string;
  leftLegAccessory: string;
  leftLegColor: string;
  rightLegAccessory: string;
  rightLegColor: string;
}

interface CommunityOutfitRecord {
  id: string;
  name: string;
  creatorId: string;
  creatorName: string;
  outfit: ServerOutfitConfig;
  likes: number;
  likedBy?: string[];
  createdAt: number;
}

interface PublishedGameRecord {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  ownerName: string;
  thumbnail?: string;
  access: 'public' | 'friends' | 'private';
  genre: string;
  maxPlayersPerServer: number;
  updatedAt: number;
  publishedAt: number;
  project: Record<string, unknown>;
}

interface ClientSession {
  id: string;
  roomId: string;
  name: string;
  platform: ClientPlatform;
  lastSentAt: number;
  lastPoseAt: number;
  pose: PlayerPose;
  outfit?: ServerOutfitConfig;
  ws: WebSocket;
}

interface UserOutOfGameSettings {
  graphicsLevel: number;
  cameraSensitivity: number;
  showSpeechBubbles: boolean;
  showOtherPlayers: boolean;
  defaultScriptLanguage: 'js' | 'kscript' | 'hybrid';
  language?: 'th' | 'en' | 'ja' | 'ko' | 'zh' | 'vi' | 'id' | 'es';
  languageMode?: 'auto' | 'manual';
  equippedOutfit?: ServerOutfitConfig;
}

interface StoredUserRecord {
  id: string;
  username: string;
  usernameLower: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: number;
  settings: UserOutOfGameSettings;
}

interface PublicUser {
  id: string;
  username: string;
  createdAt: number;
  settings: UserOutOfGameSettings;
}

const DEFAULT_OUTFIT_SERVER: ServerOutfitConfig = {
  skinColor: '#f5d08a',
  shirtPattern: 'solid',
  shirtColor: '#2563eb',
  pantsPattern: 'solid',
  pantsColor: '#1e3a8a',
  shirt3d: 'none',
  shirt3dColor: '#1e293b',
  pants3d: 'none',
  pants3dColor: '#0f172a',
  faceStyle: 'classic',
  hatType: 'none',
  hatColor: '#1e293b',
  torsoAccessory: 'none',
  torsoAccessoryColor: '#ef4444',
  backAccessory: 'none',
  backColor: '#ef4444',
  leftShoulderAccessory: 'none',
  leftShoulderColor: '#94a3b8',
  rightShoulderAccessory: 'none',
  rightShoulderColor: '#94a3b8',
  leftArmAccessory: 'none',
  leftArmColor: '#334155',
  rightArmAccessory: 'none',
  rightArmColor: '#334155',
  leftLegAccessory: 'none',
  leftLegColor: '#334155',
  rightLegAccessory: 'none',
  rightLegColor: '#334155',
};

const DEFAULT_USER_SETTINGS: UserOutOfGameSettings = {
  graphicsLevel: 6,
  cameraSensitivity: 1.0,
  showSpeechBubbles: true,
  showOtherPlayers: true,
  defaultScriptLanguage: 'js',
};

// The bundled server runs from dist/, which is served publicly: keep data outside it.
const APP_ROOT = path.basename(__dirname) === 'dist' ? path.dirname(__dirname) : __dirname;
const configuredDataDir = process.env.DATA_DIR?.trim();
const IS_RENDER = process.env.RENDER === 'true';
if (IS_RENDER && !configuredDataDir) {
  throw new Error('Set DATA_DIR to the mount path of a Render Persistent Disk (for example, /var/data).');
}
// A mounted volume keeps accounts and session signing keys across deploys.
const DATA_DIR = path.resolve(
  configuredDataDir || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(APP_ROOT, 'data')
);
const USERS_FILE = path.resolve(DATA_DIR, 'users.json');
const OUTFITS_FILE = path.resolve(DATA_DIR, 'outfits.json');
const PUBLISHED_GAMES_FILE = path.resolve(DATA_DIR, 'published-games.json');
const LEGACY_DATA_DIR = path.resolve(APP_ROOT, 'data');

function migrateLegacyData(): void {
  if (DATA_DIR === LEGACY_DATA_DIR) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });

  for (const fileName of ['users.json', 'outfits.json', 'published-games.json', 'session-secret']) {
    const sourcePath = path.join(LEGACY_DATA_DIR, fileName);
    const destinationPath = assertSafeDataPath(path.join(DATA_DIR, fileName));
    if (!fs.existsSync(sourcePath) || fs.existsSync(destinationPath)) continue;

    const tempPath = assertSafeDataPath(path.join(DATA_DIR, `migration.${crypto.randomUUID()}.tmp`));
    try {
      fs.copyFileSync(sourcePath, tempPath, fs.constants.COPYFILE_EXCL);
      fs.chmodSync(tempPath, 0o600);
      try {
        fs.linkSync(tempPath, destinationPath);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      }
    } finally {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    }
  }
}

migrateLegacyData();

const SESSION_SECRET = process.env.SESSION_SECRET || loadOrCreateSessionSecret();
const TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;

function assertSafeDataPath(target: string): string {
  const resolved = path.resolve(target);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Unsafe storage path');
  }
  return resolved;
}

// Stored next to the accounts so a restart or update does not sign everyone out.
function loadOrCreateSessionSecret(): string {
  const file = assertSafeDataPath(path.join(DATA_DIR, 'session-secret'));
  try {
    const saved = fs.readFileSync(file, 'utf8').trim();
    if (saved) return saved;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(file, secret, { encoding: 'utf8', mode: 0o600 });
  return secret;
}

function loadUsers(): StoredUserRecord[] {
  const safePath = assertSafeDataPath(USERS_FILE);
  let raw: string;
  try {
    raw = fs.readFileSync(safePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Stored users file must contain a JSON array.');
  return parsed as StoredUserRecord[];
}

function saveUsers(users: StoredUserRecord[]) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const safePath = assertSafeDataPath(USERS_FILE);
  const tmpPath = assertSafeDataPath(path.join(DATA_DIR, `users.${crypto.randomUUID()}.tmp`));
  fs.writeFileSync(tmpPath, JSON.stringify(users, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, safePath);
}

const usersDb: StoredUserRecord[] = loadUsers();

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyPassword(password: string, saltHex: string, expectedHashHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, saltHex), 'hex');
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function sanitizeUsernameInput(raw: unknown): string {
  return String(raw || '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim();
}

function validateUsername(username: string): { ok: boolean; reason?: string } {
  if (username.length < 3) return { ok: false, reason: 'ชื่อบัญชีต้องมีอย่างน้อย 3 ตัวอักษร' };
  if (username.length > 20) return { ok: false, reason: 'ชื่อบัญชีต้องไม่เกิน 20 ตัวอักษร' };
  if (!/^[a-zA-Z0-9_\u0E00-\u0E7F]+$/.test(username)) {
    return { ok: false, reason: 'ใช้ได้เฉพาะตัวอักษรไทย/อังกฤษ ตัวเลข และ _' };
  }
  return { ok: true };
}

const VALID_SHIRT_PATTERNS = new Set(['none', 'solid', 'stripe', 'hoodie', 'armor', 'jacket', 'neon', 'jersey', 'tuxedo']);
const VALID_PANTS_PATTERNS = new Set(['none', 'solid', 'jeans', 'cargo', 'shorts', 'stripes', 'armor', 'neon']);
const VALID_SHIRTS_3D = new Set(['none', 'jacket', 'hoodie', 'vest', 'chestplate', 'trenchcoat']);
const VALID_PANTS_3D = new Set(['none', 'cargo', 'baggy', 'skirt', 'armored', 'boots']);
const VALID_FACE_STYLES = new Set(['classic', 'cool', 'happy', 'cyber']);
const VALID_HAT_TYPES = new Set(['none', 'cap', 'crown', 'horns', 'headphones', 'halo', 'visor', 'tophat', 'helmet', 'bunny']);
const VALID_BACK_ACC = new Set(['none', 'cape', 'backpack', 'wings', 'jetpack', 'katana']);
const VALID_TORSO_ACC = new Set(['none', 'scarf', 'bowtie', 'medal', 'belt', 'bandolier', 'core']);
const VALID_SHOULDER_ACC = new Set(['none', 'pauldron', 'orb', 'parrot', 'spikes', 'shield']);
const VALID_ARM_ACC = new Set(['none', 'bracer', 'watch', 'gauntlet', 'blade', 'shield', 'armband']);
const VALID_LEG_ACC = new Set(['none', 'kneepad', 'holster', 'greave', 'anklet', 'rocket']);

function safeHexColor(val: unknown, fallback: string): string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val) ? val : fallback;
}

function safeEnum(val: unknown, valid: Set<string>, fallback: string): string {
  return valid.has(String(val)) ? String(val) : fallback;
}

function safeOutfitImageUrl(val: unknown): string | undefined {
  return typeof val === 'string' &&
    val.length <= 220000 &&
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val)
    ? val
    : undefined;
}

const CLOTHING_FACE_KEYS_SERVER: ClothingFaceKeyServer[] = ['front', 'back', 'left', 'right', 'top', 'bottom'];
const VALID_SLEEVE_LENS_SERVER = new Set(['none', 'short', 'medium', 'full']);
const VALID_PANT_LENS_SERVER = new Set(['short', 'knee', 'full']);

function sanitizeFaceMapServer(rawMap: unknown): FaceTextureMapServer | undefined {
  if (!rawMap || typeof rawMap !== 'object') return undefined;
  const rec = rawMap as Record<string, unknown>;
  const out: FaceTextureMapServer = {};
  let count = 0;
  for (const k of CLOTHING_FACE_KEYS_SERVER) {
    const url = safeOutfitImageUrl(rec[k]);
    if (url) {
      out[k] = url;
      count += 1;
    }
  }
  return count > 0 ? out : undefined;
}

function sanitizeOutfitServer(raw: unknown): ServerOutfitConfig {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const pieces = Array.isArray(o.custom3dPieces) ? o.custom3dPieces.slice(0, 12) : [];

  let detailedShirt2d: ServerOutfitConfig['detailedShirt2d'];
  if (o.detailedShirt2d && typeof o.detailedShirt2d === 'object') {
    const s = o.detailedShirt2d as Record<string, unknown>;
    const torso = sanitizeFaceMapServer(s.torso);
    const leftArm = sanitizeFaceMapServer(s.leftArm);
    const rightArm = sanitizeFaceMapServer(s.rightArm);
    const sleeveLength = VALID_SLEEVE_LENS_SERVER.has(String(s.sleeveLength))
      ? (String(s.sleeveLength) as 'none' | 'short' | 'medium' | 'full')
      : undefined;
    const shellOffset =
      typeof s.shellOffset === 'number' && Number.isFinite(s.shellOffset)
        ? clampNum(s.shellOffset, 0.03, 0, 0.2)
        : undefined;
    if (torso || leftArm || rightArm || sleeveLength || shellOffset !== undefined) {
      detailedShirt2d = {
        ...(torso ? { torso } : {}),
        ...(leftArm ? { leftArm } : {}),
        ...(rightArm ? { rightArm } : {}),
        ...(sleeveLength ? { sleeveLength } : {}),
        ...(shellOffset !== undefined ? { shellOffset } : {}),
      };
    }
  }

  let detailedPants2d: ServerOutfitConfig['detailedPants2d'];
  if (o.detailedPants2d && typeof o.detailedPants2d === 'object') {
    const p = o.detailedPants2d as Record<string, unknown>;
    const waist = sanitizeFaceMapServer(p.waist);
    const leftLeg = sanitizeFaceMapServer(p.leftLeg);
    const rightLeg = sanitizeFaceMapServer(p.rightLeg);
    const pantLength = VALID_PANT_LENS_SERVER.has(String(p.pantLength))
      ? (String(p.pantLength) as 'short' | 'knee' | 'full')
      : undefined;
    const shellOffset =
      typeof p.shellOffset === 'number' && Number.isFinite(p.shellOffset)
        ? clampNum(p.shellOffset, 0.03, 0, 0.2)
        : undefined;
    if (waist || leftLeg || rightLeg || pantLength || shellOffset !== undefined) {
      detailedPants2d = {
        ...(waist ? { waist } : {}),
        ...(leftLeg ? { leftLeg } : {}),
        ...(rightLeg ? { rightLeg } : {}),
        ...(pantLength ? { pantLength } : {}),
        ...(shellOffset !== undefined ? { shellOffset } : {}),
      };
    }
  }

  let clothingFit: ServerOutfitConfig['clothingFit'];
  if (o.clothingFit && typeof o.clothingFit === 'object') {
    const f = o.clothingFit as Record<string, unknown>;
    clothingFit = {
      ...(VALID_SLEEVE_LENS_SERVER.has(String(f.sleeveLength))
        ? { sleeveLength: String(f.sleeveLength) as 'none' | 'short' | 'medium' | 'full' }
        : {}),
      ...(VALID_PANT_LENS_SERVER.has(String(f.pantLength))
        ? { pantLength: String(f.pantLength) as 'short' | 'knee' | 'full' }
        : {}),
      ...(typeof f.sleeveOffset === 'number'
        ? { sleeveOffset: clampNum(f.sleeveOffset, 0.03, 0, 0.2) }
        : {}),
      ...(typeof f.shirt3dBulk === 'number'
        ? { shirt3dBulk: clampNum(f.shirt3dBulk, 0.03, 0, 0.25) }
        : {}),
      ...(typeof f.pants3dBulk === 'number'
        ? { pants3dBulk: clampNum(f.pants3dBulk, 0.03, 0, 0.25) }
        : {}),
    };
  }

  return {
    skinColor: safeHexColor(o.skinColor, DEFAULT_OUTFIT_SERVER.skinColor),
    shirtPattern: safeEnum(o.shirtPattern, VALID_SHIRT_PATTERNS, 'solid'),
    shirtColor: safeHexColor(o.shirtColor, DEFAULT_OUTFIT_SERVER.shirtColor),
    customShirt2d: safeOutfitImageUrl(o.customShirt2d),
    ...(detailedShirt2d ? { detailedShirt2d } : {}),
    pantsPattern: safeEnum(o.pantsPattern, VALID_PANTS_PATTERNS, 'solid'),
    pantsColor: safeHexColor(o.pantsColor, DEFAULT_OUTFIT_SERVER.pantsColor),
    customPants2d: safeOutfitImageUrl(o.customPants2d),
    ...(detailedPants2d ? { detailedPants2d } : {}),
    ...(clothingFit ? { clothingFit } : {}),
    shirt3d: safeEnum(o.shirt3d, VALID_SHIRTS_3D, 'none'),
    shirt3dColor: safeHexColor(o.shirt3dColor, DEFAULT_OUTFIT_SERVER.shirt3dColor),
    pants3d: safeEnum(o.pants3d, VALID_PANTS_3D, 'none'),
    pants3dColor: safeHexColor(o.pants3dColor, DEFAULT_OUTFIT_SERVER.pants3dColor),
    custom3dPieces: pieces,
    faceStyle: safeEnum(o.faceStyle, VALID_FACE_STYLES, 'classic'),
    hatType: safeEnum(o.hatType, VALID_HAT_TYPES, 'none'),
    hatColor: safeHexColor(o.hatColor, DEFAULT_OUTFIT_SERVER.hatColor),
    torsoAccessory: safeEnum(o.torsoAccessory, VALID_TORSO_ACC, 'none'),
    torsoAccessoryColor: safeHexColor(o.torsoAccessoryColor, DEFAULT_OUTFIT_SERVER.torsoAccessoryColor),
    backAccessory: safeEnum(o.backAccessory, VALID_BACK_ACC, 'none'),
    backColor: safeHexColor(o.backColor, DEFAULT_OUTFIT_SERVER.backColor),
    leftShoulderAccessory: safeEnum(o.leftShoulderAccessory, VALID_SHOULDER_ACC, 'none'),
    leftShoulderColor: safeHexColor(o.leftShoulderColor, DEFAULT_OUTFIT_SERVER.leftShoulderColor),
    rightShoulderAccessory: safeEnum(o.rightShoulderAccessory, VALID_SHOULDER_ACC, 'none'),
    rightShoulderColor: safeHexColor(o.rightShoulderColor, DEFAULT_OUTFIT_SERVER.rightShoulderColor),
    leftArmAccessory: safeEnum(o.leftArmAccessory, VALID_ARM_ACC, 'none'),
    leftArmColor: safeHexColor(o.leftArmColor, DEFAULT_OUTFIT_SERVER.leftArmColor),
    rightArmAccessory: safeEnum(o.rightArmAccessory, VALID_ARM_ACC, 'none'),
    rightArmColor: safeHexColor(o.rightArmColor, DEFAULT_OUTFIT_SERVER.rightArmColor),
    leftLegAccessory: safeEnum(o.leftLegAccessory, VALID_LEG_ACC, 'none'),
    leftLegColor: safeHexColor(o.leftLegColor, DEFAULT_OUTFIT_SERVER.leftLegColor),
    rightLegAccessory: safeEnum(o.rightLegAccessory, VALID_LEG_ACC, 'none'),
    rightLegColor: safeHexColor(o.rightLegColor, DEFAULT_OUTFIT_SERVER.rightLegColor),
  };
}

function loadJsonArray<T>(filePath: string): T[] {
  const safePath = assertSafeDataPath(filePath);
  let raw: string;
  try {
    raw = fs.readFileSync(safePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error(`Stored data file "${path.basename(filePath)}" must contain a JSON array.`);
  return parsed as T[];
}

function saveJsonArray(filePath: string, rows: unknown[]) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const safePath = assertSafeDataPath(filePath);
  const tmpPath = assertSafeDataPath(path.join(DATA_DIR, `tmp.${crypto.randomUUID()}.json`));
  fs.writeFileSync(tmpPath, JSON.stringify(rows, null, 2), 'utf8');
  fs.renameSync(tmpPath, safePath);
}

const outfitsDb: CommunityOutfitRecord[] = loadJsonArray<CommunityOutfitRecord>(OUTFITS_FILE);
const publishedGamesDb: PublishedGameRecord[] = loadJsonArray<PublishedGameRecord>(PUBLISHED_GAMES_FILE);

const VALID_APP_LANGS = new Set(['th', 'en', 'ja', 'ko', 'zh', 'vi', 'id', 'es']);

function sanitizeUserSettings(raw: unknown, base: UserOutOfGameSettings = DEFAULT_USER_SETTINGS): UserOutOfGameSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const langRaw = obj.defaultScriptLanguage;
  const defaultScriptLanguage: 'js' | 'kscript' | 'hybrid' =
    langRaw === 'kscript' || langRaw === 'hybrid' || langRaw === 'js'
      ? langRaw
      : base.defaultScriptLanguage;
  const appLangRaw = typeof obj.language === 'string' ? obj.language.toLowerCase() : '';
  const language = VALID_APP_LANGS.has(appLangRaw)
    ? (appLangRaw as UserOutOfGameSettings['language'])
    : base.language;
  const languageMode: 'auto' | 'manual' | undefined =
    obj.languageMode === 'auto' || obj.languageMode === 'manual' ? obj.languageMode : base.languageMode;
  const equippedOutfit =
    obj.equippedOutfit && typeof obj.equippedOutfit === 'object'
      ? sanitizeOutfitServer(obj.equippedOutfit)
      : base.equippedOutfit;
  return {
    graphicsLevel: Math.round(clampNum(obj.graphicsLevel, base.graphicsLevel, 1, 10)),
    cameraSensitivity: Number(clampNum(obj.cameraSensitivity, base.cameraSensitivity, 0.2, 2.5).toFixed(2)),
    showSpeechBubbles: typeof obj.showSpeechBubbles === 'boolean' ? obj.showSpeechBubbles : base.showSpeechBubbles,
    showOtherPlayers: typeof obj.showOtherPlayers === 'boolean' ? obj.showOtherPlayers : base.showOtherPlayers,
    defaultScriptLanguage,
    ...(language ? { language } : {}),
    ...(languageMode ? { languageMode } : {}),
    ...(equippedOutfit ? { equippedOutfit } : {}),
  };
}

function toPublicUser(u: StoredUserRecord): PublicUser {
  return {
    id: u.id,
    username: u.username,
    createdAt: u.createdAt,
    settings: sanitizeUserSettings(u.settings),
  };
}

function signAuthToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + TOKEN_TTL_MS }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAuthToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

function extractBearerUser(req: express.Request): StoredUserRecord | null {
  const auth = String(req.headers.authorization || '');
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  const uid = verifyAuthToken(token);
  if (!uid) return null;
  return usersDb.find((u) => u.id === uid) || null;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function authRateLimiter(req: express.Request, res: express.Response, next: express.NextFunction) {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  entry.count += 1;
  if (entry.count > 35) {
    res.status(429).json({ error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่' });
    return;
  }
  next();
}

function sanitizePlatform(raw: unknown): ClientPlatform {
  return raw === 'mobile' ? 'mobile' : 'pc';
}

interface ChatRoom {
  id: string;
  policy: RoomChatPolicy;
  history: StoredChatMessage[];
  clients: Map<string, ClientSession>;
}

const DEFAULT_POLICY: RoomChatPolicy = {
  enabled: true,
  maxLength: 140,
  cooldownMs: 800,
  filterProfanity: true,
  systemMessages: true,
  maxPlayers: 12,
};

// Lightweight profanity filter list (English + Thai common words)
const FILTERED_TERMS = ['fuck', 'shit', 'bitch', 'asshole', 'ควย', 'เหี้ย', 'สัส', 'เย็ด', 'มึง', 'กู'];

const rooms = new Map<string, ChatRoom>();

function sanitizeRoomId(raw: unknown): string {
  const cleaned = String(raw || 'default-room')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 48);
  return cleaned || 'default-room';
}

function sanitizeDisplayName(raw: unknown): string {
  const cleaned = String(raw || 'Player')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 24);
  return cleaned || 'Player';
}

function sanitizeMessageText(raw: unknown, maxLength: number, filterProfanity: boolean): string {
  let text = String(raw || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, Math.max(10, Math.min(300, maxLength)));

  if (!text) return '';

  if (filterProfanity) {
    for (const term of FILTERED_TERMS) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'gi');
      text = text.replace(regex, '*'.repeat(Math.min(term.length, 4)));
    }
  }
  return text;
}

function clampPolicy(raw: Partial<RoomChatPolicy & { maxPlayersPerServer?: number }> | undefined): RoomChatPolicy {
  const rawMax = raw?.maxPlayers ?? raw?.maxPlayersPerServer ?? DEFAULT_POLICY.maxPlayers;
  const maxPlayers = Math.max(1, Math.min(100, Math.round(Number(rawMax) || DEFAULT_POLICY.maxPlayers)));
  return {
    enabled: raw?.enabled ?? DEFAULT_POLICY.enabled,
    maxLength: Math.max(20, Math.min(280, Number(raw?.maxLength) || DEFAULT_POLICY.maxLength)),
    cooldownMs: Math.max(200, Math.min(10000, Number(raw?.cooldownMs) || DEFAULT_POLICY.cooldownMs)),
    filterProfanity: raw?.filterProfanity ?? DEFAULT_POLICY.filterProfanity,
    systemMessages: raw?.systemMessages ?? DEFAULT_POLICY.systemMessages,
    maxPlayers,
  };
}

function getOrCreateRoom(roomId: string): ChatRoom {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      id: roomId,
      policy: { ...DEFAULT_POLICY },
      history: [],
      clients: new Map(),
    };
    rooms.set(roomId, room);
  }
  return room;
}

function clampNum(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

const SHIRT_PALETTE = [
  '#2563eb',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#ef4444',
  '#14b8a6',
];

function colorFromClientId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return SHIRT_PALETTE[hash % SHIRT_PALETTE.length];
}

function broadcastRoom(room: ChatRoom, payload: Record<string, unknown>, excludeId?: string) {
  const encoded = JSON.stringify(payload);
  for (const session of room.clients.values()) {
    if (excludeId && session.id === excludeId) continue;
    if (session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(encoded);
    }
  }
}

function pushMessage(room: ChatRoom, msg: StoredChatMessage) {
  // Idempotency guard against duplicate IDs
  if (room.history.some((m) => m.id === msg.id)) return;
  room.history.push(msg);
  if (room.history.length > 60) {
    room.history.splice(0, room.history.length - 60);
  }
  broadcastRoom(room, { type: 'chat:message', message: msg });
}

function broadcastPresence(room: ChatRoom) {
  const users = Array.from(room.clients.values()).map((c) => ({
    id: c.id,
    name: c.name,
    platform: c.platform,
  }));
  broadcastRoom(room, {
    type: 'room:presence',
    roomId: room.id,
    count: users.length,
    maxPlayers: room.policy.maxPlayers,
    users: users.slice(0, 40),
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, users: usersDb.length, aiReady: Boolean(studioAiClient) });
  });

  app.get('/api/locale', (req, res) => {
    const countryHeader =
      req.headers['cf-ipcountry'] ||
      req.headers['x-appengine-country'] ||
      req.headers['x-vercel-ip-country'] ||
      req.headers['x-country-code'] ||
      req.headers['x-geo-country'] ||
      '';
    const rawCountry = String(countryHeader).trim().toUpperCase();
    const countryCode = /^[A-Z]{2}$/.test(rawCountry) && rawCountry !== 'XX' && rawCountry !== 'ZZ' ? rawCountry : null;
    const countryMap: Record<string, 'th' | 'en' | 'ja' | 'ko' | 'zh' | 'vi' | 'id' | 'es'> = {
      TH: 'th',
      JP: 'ja',
      KR: 'ko',
      CN: 'zh',
      TW: 'zh',
      HK: 'zh',
      MO: 'zh',
      VN: 'vi',
      ID: 'id',
      ES: 'es',
      MX: 'es',
      AR: 'es',
      CO: 'es',
      CL: 'es',
      PE: 'es',
      US: 'en',
      GB: 'en',
      AU: 'en',
      CA: 'en',
      NZ: 'en',
      SG: 'en',
      MY: 'en',
      PH: 'en',
      IN: 'en',
    };
    let detectedLanguage: 'th' | 'en' | 'ja' | 'ko' | 'zh' | 'vi' | 'id' | 'es' | null =
      countryCode ? countryMap[countryCode] || 'en' : null;
    if (!detectedLanguage) {
      const acceptLang = String(req.headers['accept-language'] || '').toLowerCase();
      const firstTag = acceptLang.split(',')[0]?.split(';')[0]?.trim() || '';
      const baseTag = firstTag.split('-')[0];
      if (VALID_APP_LANGS.has(baseTag)) {
        detectedLanguage = baseTag as 'th' | 'en' | 'ja' | 'ko' | 'zh' | 'vi' | 'id' | 'es';
      }
    }
    res.json({ countryCode, detectedLanguage });
  });

  app.get('/api/rooms', (_req, res) => {
    const list: Array<{ id: string; count: number; maxPlayers: number }> = [];
    for (const [id, room] of rooms.entries()) {
      if (room.clients.size > 0) {
        list.push({ id, count: room.clients.size, maxPlayers: room.policy.maxPlayers });
      }
    }
    res.json({ rooms: list });
  });

  // Safe public player directory & live room search for Find Friends (never exposes hashes/secrets)
  app.get('/api/players/search', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const excludeId = String(req.query.excludeId || '').trim();
    const results: Array<{
      userId: string;
      username: string;
      score: number;
      kills: number;
      deaths: number;
      level: number;
      ping: number;
      status: 'online' | 'offline' | 'ingame';
      roomId?: string;
      outfit?: ServerOutfitConfig;
    }> = [];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();

    // 1) Active live players across all rooms
    for (const [roomId, room] of rooms.entries()) {
      for (const client of room.clients.values()) {
        if (!client.id || client.id === excludeId) continue;
        const nameLower = client.name.toLowerCase();
        if (q && !nameLower.includes(q) && !client.id.toLowerCase().includes(q)) continue;
        seenIds.add(client.id);
        seenNames.add(nameLower);
        results.push({
          userId: client.id,
          username: client.name,
          score: 100,
          kills: 0,
          deaths: 0,
          level: 1,
          ping: 24,
          status: 'ingame',
          roomId,
          outfit: client.outfit || DEFAULT_OUTFIT_SERVER,
        });
      }
    }

    // 2) Registered platform accounts
    for (let i = usersDb.length - 1; i >= 0; i -= 1) {
      const u = usersDb[i];
      if (!u.id || u.id === excludeId) continue;
      if (seenIds.has(u.id) || seenNames.has(u.usernameLower)) continue;
      if (q && !u.usernameLower.includes(q) && !u.id.toLowerCase().includes(q)) continue;
      seenIds.add(u.id);
      seenNames.add(u.usernameLower);
      results.push({
        userId: u.id,
        username: u.username,
        score: 0,
        kills: 0,
        deaths: 0,
        level: 1,
        ping: 0,
        status: 'offline',
        outfit: u.settings?.equippedOutfit || DEFAULT_OUTFIT_SERVER,
      });
      if (results.length >= 36) break;
    }

    res.json({ players: results.slice(0, 36) });
  });

  // Account routes with unique username check, salted scrypt password hashing, and in-memory Bearer token
  app.get('/api/auth/check-username', authRateLimiter, (req, res) => {
    const username = sanitizeUsernameInput(req.query.username);
    const check = validateUsername(username);
    if (!check.ok) {
      res.json({ available: false, reason: check.reason });
      return;
    }
    const lower = username.toLowerCase();
    const exists = usersDb.some((u) => u.usernameLower === lower);
    if (exists) {
      res.json({ available: false, reason: 'ชื่อบัญชีนี้ถูกใช้งานแล้ว' });
      return;
    }
    res.json({ available: true });
  });

  app.post('/api/auth/register', authRateLimiter, (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const username = sanitizeUsernameInput(body.username);
    const password = typeof body.password === 'string' ? body.password : '';

    const check = validateUsername(username);
    if (!check.ok) {
      res.status(400).json({ error: check.reason });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'รหัสผ่านต้องมีความยาว 6–128 ตัวอักษร' });
      return;
    }

    const lower = username.toLowerCase();
    if (usersDb.some((u) => u.usernameLower === lower)) {
      res.status(409).json({ error: 'ชื่อบัญชีนี้ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const record: StoredUserRecord = {
      id: `usr_${crypto.randomUUID()}`,
      username,
      usernameLower: lower,
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
      createdAt: Date.now(),
      settings: sanitizeUserSettings(body.settings),
    };
    usersDb.push(record);
    try {
      saveUsers(usersDb);
    } catch {
      usersDb.pop();
      res.status(500).json({ error: 'ไม่สามารถบันทึกบัญชีได้ในขณะนี้' });
      return;
    }

    const token = signAuthToken(record.id);
    res.status(201).json({ token, user: toPublicUser(record) });
  });

  app.post('/api/auth/login', authRateLimiter, (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const username = sanitizeUsernameInput(body.username);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) {
      res.status(400).json({ error: 'กรุณากรอกชื่อบัญชีและรหัสผ่าน' });
      return;
    }

    const lower = username.toLowerCase();
    const record = usersDb.find((u) => u.usernameLower === lower);
    if (!record || !verifyPassword(password, record.passwordSalt, record.passwordHash)) {
      res.status(401).json({ error: 'ชื่อบัญชีหรือรหัสผ่านไม่ถูกต้อง' });
      return;
    }

    const token = signAuthToken(record.id);
    res.json({ token, user: toPublicUser(record) });
  });

  app.get('/api/auth/me', authRateLimiter, (req, res) => {
    const record = extractBearerUser(req);
    if (!record) {
      res.status(401).json({ error: 'ไม่ได้เข้าสู่ระบบหรือเซสชันหมดอายุ' });
      return;
    }
    // A fresh token on every visit keeps active players signed in.
    res.json({ token: signAuthToken(record.id), user: toPublicUser(record) });
  });

  app.patch('/api/auth/settings', authRateLimiter, (req, res) => {
    const record = extractBearerUser(req);
    if (!record) {
      res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนบันทึกการตั้งค่าบัญชี' });
      return;
    }
    record.settings = sanitizeUserSettings(req.body, record.settings);
    try {
      saveUsers(usersDb);
    } catch {
      res.status(500).json({ error: 'บันทึกการตั้งค่าไม่สำเร็จ' });
      return;
    }
    res.json({ user: toPublicUser(record) });
  });

  // Community Outfits API
  app.get('/api/outfits', (_req, res) => {
    const publicList = outfitsDb.map((item) => ({
      id: item.id,
      name: item.name,
      creatorId: item.creatorId,
      creatorName: item.creatorName,
      outfit: sanitizeOutfitServer(item.outfit),
      likes: item.likes || 0,
      createdAt: item.createdAt,
    }));
    res.json({ outfits: publicList });
  });

  app.post('/api/outfits', authRateLimiter, (req, res) => {
    const record = extractBearerUser(req);
    if (!record) {
      res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนอัปโหลดชุดเข้าห้องแต่งตัวชุมชน' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawName = sanitizeUsernameInput(body.name).slice(0, 36);
    if (rawName.length < 2) {
      res.status(400).json({ error: 'กรุณาตั้งชื่อชุดอย่างน้อย 2 ตัวอักษร' });
      return;
    }
    const outfit = sanitizeOutfitServer(body.outfit);
    const created: CommunityOutfitRecord = {
      id: `outfit_${crypto.randomUUID().slice(0, 12)}`,
      name: rawName,
      creatorId: record.id,
      creatorName: record.username,
      outfit,
      likes: 0,
      likedBy: [],
      createdAt: Date.now(),
    };
    outfitsDb.unshift(created);
    if (outfitsDb.length > 250) {
      outfitsDb.length = 250;
    }
    try {
      saveJsonArray(OUTFITS_FILE, outfitsDb);
    } catch {
      outfitsDb.shift();
      res.status(500).json({ error: 'ไม่สามารถบันทึกชุดชุมชนได้ในขณะนี้' });
      return;
    }
    res.status(201).json({
      outfit: {
        id: created.id,
        name: created.name,
        creatorId: created.creatorId,
        creatorName: created.creatorName,
        outfit: created.outfit,
        likes: created.likes,
        createdAt: created.createdAt,
      },
    });
  });

  app.post('/api/outfits/:id/like', authRateLimiter, (req, res) => {
    const targetId = String(req.params.id || '').slice(0, 64);
    const found = outfitsDb.find((o) => o.id === targetId);
    if (!found) {
      res.status(404).json({ error: 'ไม่พบชุดนี้ในระบบ' });
      return;
    }
    const user = extractBearerUser(req);
    const actorKey = user ? user.id : String(req.ip || 'anon');
    if (!Array.isArray(found.likedBy)) found.likedBy = [];
    if (!found.likedBy.includes(actorKey)) {
      found.likedBy.push(actorKey);
      found.likes = (found.likes || 0) + 1;
      try {
        saveJsonArray(OUTFITS_FILE, outfitsDb);
      } catch {
        // Ignore non-fatal disk write error on like
      }
    }
    res.json({ id: found.id, likes: found.likes });
  });

  // Published Web Games API (for ?play=<gameId> web sharing with friends)
  app.get('/api/published-games', (_req, res) => {
    const list = publishedGamesDb
      .filter((g) => g.access !== 'private')
      .map((g) => ({
        id: g.id,
        name: g.name,
        description: g.description,
        ownerId: g.ownerId,
        ownerName: g.ownerName,
        thumbnail: g.thumbnail,
        genre: g.genre,
        maxPlayersPerServer: g.maxPlayersPerServer,
        publishedAt: g.publishedAt,
      }));
    res.json({ games: list });
  });

  app.get('/api/published-games/:id', (req, res) => {
    const rawId = sanitizeRoomId(req.params.id);
    const found = publishedGamesDb.find((g) => g.id === rawId);
    if (!found) {
      res.status(404).json({ error: 'ไม่พบเกมนี้บนเซิร์ฟเวอร์เว็บ หรือผู้สร้างยังไม่ได้กดเปิดเป็นเว็บ' });
      return;
    }
    res.json({ game: found });
  });

  app.post('/api/published-games', express.json({ limit: '3mb' }), authRateLimiter, (req, res) => {
    const user = extractBearerUser(req);
    if (!user) {
      res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนเปิดเกมเป็นเว็บให้เพื่อนเล่น' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawProject = (body.project && typeof body.project === 'object' ? body.project : null) as Record<
      string,
      unknown
    > | null;
    if (!rawProject || typeof rawProject.id !== 'string' || !Array.isArray(rawProject.objects)) {
      res.status(400).json({ error: 'ข้อมูลโปรเจกต์ไม่สมบูรณ์' });
      return;
    }
    const gameId = sanitizeRoomId(rawProject.id);
    const existingIdx = publishedGamesDb.findIndex((g) => g.id === gameId);
    if (existingIdx >= 0 && publishedGamesDb[existingIdx].ownerId !== user.id) {
      res.status(403).json({ error: 'ไม่มีสิทธิ์ทับลิงก์เกมของบัญชีอื่น' });
      return;
    }

    const name = sanitizeUsernameInput(rawProject.name).slice(0, 64) || 'KoraBox Experience';
    const description = String(rawProject.description || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 400);
    const rawThumb =
      typeof rawProject.thumbnail === 'string' &&
      (rawProject.thumbnail.startsWith('/src/assets/') ||
        (rawProject.thumbnail.startsWith('data:image/') && rawProject.thumbnail.length <= 350_000))
        ? rawProject.thumbnail
        : undefined;
    const rawExp = (rawProject.experience && typeof rawProject.experience === 'object'
      ? rawProject.experience
      : {}) as Record<string, unknown>;
    const access: 'public' | 'friends' | 'private' =
      rawExp.access === 'friends' || rawExp.access === 'private' ? rawExp.access : 'public';
    const genre = typeof rawExp.genre === 'string' ? rawExp.genre.slice(0, 24) : 'adventure';
    const rawSys = (rawProject.systems && typeof rawProject.systems === 'object'
      ? rawProject.systems
      : {}) as Record<string, unknown>;
    const rawChat = (rawSys.chat && typeof rawSys.chat === 'object' ? rawSys.chat : {}) as Record<string, unknown>;
    const maxPlayersPerServer = Math.round(clampNum(rawChat.maxPlayersPerServer, 12, 1, 100));
    const now = Date.now();

    const record: PublishedGameRecord = {
      id: gameId,
      name,
      description,
      ownerId: user.id,
      ownerName: user.username,
      thumbnail: rawThumb,
      access,
      genre,
      maxPlayersPerServer,
      updatedAt: now,
      publishedAt: now,
      project: {
        ...rawProject,
        id: gameId,
        ownerId: user.id,
        ownerName: user.username,
        experience: {
          ...rawExp,
          access,
          genre,
          allowWebJoin: true,
          publishedAt: now,
        },
      },
    };

    if (existingIdx >= 0) {
      publishedGamesDb[existingIdx] = record;
    } else {
      publishedGamesDb.unshift(record);
      if (publishedGamesDb.length > 150) publishedGamesDb.length = 150;
    }

    try {
      saveJsonArray(PUBLISHED_GAMES_FILE, publishedGamesDb);
    } catch {
      res.status(500).json({ error: 'บันทึกเกมที่เปิดเป็นเว็บไม่สำเร็จ' });
      return;
    }

    res.json({
      ok: true,
      id: record.id,
      publishedAt: now,
      sharePath: `/?play=${encodeURIComponent(record.id)}`,
    });
  });

  // Multilingual Studio AI Coding & World-Building Assistant (Gemini Interactions API)
  const aiRateBuckets = new Map<string, { count: number; resetAt: number }>();
  app.post('/api/ai/studio-assist', async (req, res) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const bucket = aiRateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      aiRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    } else {
      bucket.count += 1;
      if (bucket.count > 20) {
        res.status(429).json({ error: 'ส่งคำขอ AI ถี่เกินไป กรุณารอสักครู่แล้วลองใหม่' });
        return;
      }
    }

    if (!studioAiClient) {
      res.status(503).json({
        error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์ (กรุณาเพิ่มใน Settings > Secrets)',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const message = String(body.message || '').trim().slice(0, 4000);
    if (!message) {
      res.status(400).json({ error: 'กรุณาพิมพ์คำสั่งหรือคำถามถึง AI' });
      return;
    }

    const languagePref = String(body.languagePref || 'auto').slice(0, 24);
    const modelMode = body.modelMode === 'fast' ? 'fast' : 'deep';
    const historyRaw = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const ctxObj =
      body.projectContext && typeof body.projectContext === 'object'
        ? (body.projectContext as Record<string, unknown>)
        : {};

    const languageDirective =
      languagePref === 'auto'
        ? 'Reply naturally in the EXACT same language as the user message (e.g., Thai, English, Japanese, Chinese, Korean, Spanish, etc.). If mixed, match the primary language.'
        : `Reply fluently in the user-selected language (${languagePref}) while keeping code symbols/API identifiers accurate.`;

    const systemInstruction = `You are KoraBox Studio AI, an elite senior game engineer, Roblox-style world architect, technical artist, and animation programmer built inside the KoraBox Studio 3D game engine.
${languageDirective}

You have two superpowers:
1) Expert Coding & Debugging: Write clean, bug-free, production-ready code in JavaScript ('js') or Lua-like KoraScript ('kscript', transpiled via \`local\`, \`function f() ... end\`, \`if ... then ... else ... end\`, \`on("event", function(p) ... end)\`, \`print(...)\`).
Exact Sandbox API available to scripts:
- Events.on(eventName, handler) / Events.emit(eventName, payload)
  Built-in events: "gameStart", "touchTrigger" (payload: { tag, objectName }), "chatMessage" (payload: { text, senderName }), "itemUsed" (payload: { name, count }), plus custom events.
- Player.notify(message)
- Player.bounce(forceY)  // range 4..35
- Player.respawn()
- Player.damage(amount) / Player.heal(amount)
- Humanoid.playAnimation(targetIdOrName, clipName)
- World.setObjectColor(targetIdOrName, hexColor) // e.g. "#22d3ee"
- Inventory.addItem(name, hexColor, count)
- Chat.announce(message)
- Log.info(message) / Log.warn(message)
IMPORTANT Sandbox rule: Scripts run in an isolated Web Worker with NO DOM/window/fetch access. Never write infinite \`while (true)\` loops or browser DOM calls.

2) Direct Studio Actions: Whenever the user asks to create/build a map, stage, obby, buildings, props, lights, scripts, visual logic nodes, Eclipse keyframe animations, or sky/lighting/physics systems, return structured \`actions\` that can be applied to the open project with 1 click!
Valid \`actions\` types and exact \`payloadJson\` formats:
- type "add_objects": JSON array of objects, each:
  { "name": string, "type": "block"|"sphere"|"cylinder"|"wedge"|"spawn"|"trigger"|"collectible"|"prop_tree"|"light", "position": [x,y,z], "rotation": [rx,ry,rz], "scale": [sx,sy,sz], "color": "#rrggbb", "roughness": 0..1, "metalness": 0..1, "emissive": "#rrggbb", "emissiveIntensity": number, "anchored": boolean, "collidable": boolean, "textureId": "wood"|"stone"|"brick"|"metal"|"grass"|"sand"|"neon_grid"|"ice"|"water"|"concrete", "triggerTag"?: string, "itemName"?: string, "lightKind"?: "point"|"spot"|"directional", "lightIntensity"?: number, "lightRange"?: number }
  Remember Y=0 is ground surface (a block of scale [w,h,d] resting on ground has position y = h/2). Be generous and architectural (10-35 well-arranged parts for detailed maps!).
- type "upsert_script": JSON object:
  { "name": string, "code": string, "enabled": true, "scriptLanguage"?: "js"|"kscript" }
- type "add_nodes": JSON object:
  { "nodes": [{ "id": string, "kind": "event_start"|"event_touch"|"event_chat"|"event_item_used"|"event_custom"|"action_toast"|"action_chat"|"action_add_item"|"action_bounce"|"action_respawn"|"action_set_color"|"action_emit_event"|"logic_if_equals"|"logic_counter", "title": string, "x": number, "y": number, "config": object }], "edges": [{ "fromNodeId": string, "toNodeId": string }] }
- type "add_animation": JSON object (Eclipse R6 Animation Clip):
  { "name": string, "duration": number, "loop": boolean, "keyframes": [{ "time": number, "boneId": "bone_torso"|"bone_head"|"bone_larm"|"bone_rarm"|"bone_lleg"|"bone_rleg", "rotation": [rx,ry,rz], "positionOffset"?: [px,py,pz], "easing": "linear"|"easeIn"|"easeOut"|"easeInOut"|"bounce" }] }
- type "update_systems": JSON object (partial updates merged cleanly):
  { "lighting"?: { "skyPreset": "day"|"sunset"|"night"|"aurora"|"cyber"|"space"|"custom", "clockTime": 0..24, "brightness": number, "sunColor": "#hex", "ambientColor": "#hex", "ambientIntensity": number, "fogEnabled": boolean, "fogDensity": number, "fogColor": "#hex", "shadowEnabled": boolean }, "physics"?: { "gravity": number, "walkSpeed": number, "runSpeed": number, "jumpForce": number, "allowDoubleJump": boolean } }

If the user is just asking a question or wants a code explanation without changing the project, return \`actions: []\`.
Always output valid JSON matching the requested schema.`;

    const contextText = JSON.stringify({
      projectName: ctxObj.name || 'Untitled',
      scriptLanguage: ctxObj.scriptLanguage || 'js',
      objectCount: Number(ctxObj.objectCount || 0),
      sampleObjects: Array.isArray(ctxObj.objectNames) ? ctxObj.objectNames.slice(0, 20) : [],
      existingScripts: Array.isArray(ctxObj.scriptNames) ? ctxObj.scriptNames.slice(0, 12) : [],
      existingAnimations: Array.isArray(ctxObj.animationNames) ? ctxObj.animationNames.slice(0, 12) : [],
      skyPreset: ctxObj.skyPreset || 'day',
      gravity: ctxObj.gravity,
    });

    const historyLines = historyRaw
      .map((item) => {
        const h = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        const role = h.role === 'assistant' ? 'Assistant' : 'User';
        const text = String(h.text || '').slice(0, 1200);
        return text ? `${role}: ${text}` : '';
      })
      .filter(Boolean)
      .join('\n');

    const promptInput = [
      `[Open KoraBox Project Context]\n${contextText}`,
      historyLines ? `[Recent Conversation]\n${historyLines}` : '',
      `[Current User Request]\n${message}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const modelId = modelMode === 'fast' ? 'gemini-helium' : 'gemini-4-hydrogen';
      const thinkingLevel = modelMode === 'fast' ? 'low' : 'high';
      const interaction = await studioAiClient.interactions.create({
        model: modelId,
        input: promptInput,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: thinkingLevel,
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: {
                type: 'string',
                description: 'Full helpful response in the user language with explanations and code snippets if relevant.',
              },
              detectedLanguage: {
                type: 'string',
                description: 'Language name used in reply.',
              },
              summary: {
                type: 'string',
                description: 'Short 1-sentence summary of actions taken or answer provided.',
              },
              actions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: {
                      type: 'string',
                      description: 'add_objects | upsert_script | add_nodes | add_animation | update_systems',
                    },
                    label: {
                      type: 'string',
                      description: 'Concise action button title.',
                    },
                    payloadJson: {
                      type: 'string',
                      description: 'Serialized JSON payload for the action.',
                    },
                  },
                  required: ['type', 'label', 'payloadJson'],
                },
              },
            },
            required: ['reply', 'detectedLanguage', 'summary', 'actions'],
          },
        },
        store: false,
      });

      const rawText = (interaction.output_text || '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'AI ไม่ได้ส่งข้อความตอบกลับมา กรุณาลองใหม่อีกครั้ง' });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        // If response isn't strictly valid JSON, return raw text cleanly as reply
        res.json({
          reply: rawText,
          detectedLanguage: languagePref,
          summary: '',
          actions: [],
          modelUsed: modelId,
        });
        return;
      }

      const validActionTypes = new Set([
        'add_objects',
        'upsert_script',
        'add_nodes',
        'add_animation',
        'update_systems',
      ]);
      const rawActions = Array.isArray(parsed.actions) ? parsed.actions : [];
      const cleanActions: Array<{ type: string; label: string; payload: unknown }> = [];
      for (const act of rawActions.slice(0, 8)) {
        if (!act || typeof act !== 'object') continue;
        const a = act as Record<string, unknown>;
        const t = String(a.type || '');
        if (!validActionTypes.has(t)) continue;
        let payload: unknown = null;
        if (typeof a.payloadJson === 'string') {
          try {
            payload = JSON.parse(a.payloadJson);
          } catch {
            continue;
          }
        } else if (a.payload !== undefined) {
          payload = a.payload;
        }
        if (payload !== null) {
          cleanActions.push({
            type: t,
            label: String(a.label || t).slice(0, 80),
            payload,
          });
        }
      }

      res.json({
        reply: String(parsed.reply || rawText),
        detectedLanguage: String(parsed.detectedLanguage || languagePref),
        summary: String(parsed.summary || ''),
        actions: cleanActions,
        modelUsed: modelId,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(502).json({ error: `เรียกใช้ Gemini AI ไม่สำเร็จ: ${msg}` });
    }
  });

  function resolveStaticDistDir(): string | null {
    const candidates = [
      path.resolve(APP_ROOT, 'dist'),
      path.resolve(__dirname, 'dist'),
    ];
    for (const dir of candidates) {
      if (fs.existsSync(path.join(dir, 'index.html')) && fs.existsSync(path.join(dir, 'assets'))) {
        return dir;
      }
    }
    return null;
  }

  // Safe server-side proxy for user-connected external coding agents (no client API keys, strict URL/IP validation)
  const codeAgentBuckets = new Map<string, { count: number; resetAt: number }>();

  function getAllowedCodeAgentHosts(): string[] {
    return String(process.env.CUSTOM_CODE_AGENT_ALLOWED_HOSTS || '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
  }

  function isBlockedIpAddress(rawIp: string): boolean {
    const ip = rawIp.trim().toLowerCase();
    if (!ip) return true;
    // Strip IPv6 brackets or zone id
    const clean = ip.replace(/^\[|\]$/g, '').split('%')[0];
    // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1)
    if (clean.startsWith('::ffff:')) {
      return isBlockedIpAddress(clean.slice(7));
    }
    const family = net.isIP(clean);
    if (family === 4) {
      const parts = clean.split('.').map(Number);
      if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return true;
      const [a, b] = parts;
      if (a === 0 || a === 10 || a === 127) return true;
      if (a === 169 && b === 254) return true; // Link-local & cloud metadata
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
      if (a >= 224) return true; // Multicast & reserved
      return false;
    }
    if (family === 6) {
      if (clean === '::' || clean === '::1') return true;
      if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA
      if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
        return true; // Link-local
      }
      if (clean.startsWith('ff')) return true; // Multicast
      return false;
    }
    return true;
  }

  async function validateExternalAgentUrl(rawUrl: string): Promise<{ ok: true; url: URL } | { ok: false; error: string }> {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl.trim());
    } catch {
      return { ok: false, error: 'รูปแบบ URL ของเอเจนท์ไม่ถูกต้อง' };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, error: 'ไม่อนุญาตให้ใส่ชื่อผู้ใช้หรือรหัสผ่านใน URL' };
    }
    const host = parsed.hostname.toLowerCase();
    const allowlist = getAllowedCodeAgentHosts();
    if (allowlist.length > 0 && !allowlist.includes(host)) {
      return {
        ok: false,
        error: 'โฮสต์นี้ไม่อยู่ในรายการที่อนุญาต (CUSTOM_CODE_AGENT_ALLOWED_HOSTS)',
      };
    }
    const isHttpAllowed = parsed.protocol === 'http:' && allowlist.includes(host);
    if (parsed.protocol !== 'https:' && !isHttpAllowed) {
      return { ok: false, error: 'รองรับเฉพาะ URL แบบ https:// เพื่อความปลอดภัยในการเชื่อมต่อ' };
    }
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
      return { ok: false, error: 'ไม่อนุญาตให้เชื่อมต่อที่อยู่ภายในหรือ localhost ผ่านเซิร์ฟเวอร์' };
    }
    if (net.isIP(host) !== 0) {
      if (isBlockedIpAddress(host)) {
        return { ok: false, error: 'ไม่อนุญาตให้เชื่อมต่อ IP ภายในหรือ IP ต้องห้าม' };
      }
      return { ok: true, url: parsed };
    }
    try {
      const records = await dns.lookup(host, { all: true });
      if (!records.length || records.some((r) => isBlockedIpAddress(r.address))) {
        return { ok: false, error: 'โดเมนนี้ชี้ไปยัง IP ภายในหรือไม่อนุญาตให้เชื่อมต่อ' };
      }
    } catch {
      return { ok: false, error: 'ไม่สามารถค้นหาที่อยู่เซิร์ฟเวอร์ของ URL นี้ได้' };
    }
    return { ok: true, url: parsed };
  }

  function extractCodeBlockFromAgentText(rawText: string): { code: string; explanation: string } {
    const trimmed = rawText.trim();
    const fence = trimmed.match(/```(?:js|javascript|lua|kscript)?\s*\n([\s\S]*?)```/i);
    if (fence) {
      const code = fence[1].trim();
      const explanation = trimmed.replace(fence[0], '').trim().slice(0, 400);
      return { code, explanation };
    }
    return { code: trimmed, explanation: '' };
  }

  app.get('/api/code-agent/status', (_req, res) => {
    const allowlist = getAllowedCodeAgentHosts();
    res.json({
      hasServerToken: Boolean(process.env.CUSTOM_CODE_AGENT_TOKEN),
      allowlistCount: allowlist.length,
    });
  });

  app.post('/api/code-agent/proxy', async (req, res) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const bucket = codeAgentBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      codeAgentBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    } else {
      bucket.count += 1;
      if (bucket.count > 20) {
        res.status(429).json({ error: 'เรียกเอเจนท์ภายนอกถี่เกินไป กรุณารอสักครู่' });
        return;
      }
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const endpointUrl = String(body.endpointUrl || '').trim().slice(0, 300);
    const protocol = body.protocol === 'openai_compat' ? 'openai_compat' : 'custom_json';
    const model = String(body.model || '').trim().slice(0, 80);
    const prompt = String(body.prompt || '').trim().slice(0, 600);
    const language = body.language === 'kscript' ? 'kscript' : 'js';
    const contextPrompt = String(body.contextPrompt || '').trim().slice(0, 4000);

    if (!endpointUrl || !prompt) {
      res.status(400).json({ error: 'กรุณาระบุ URL เอเจนท์และคำสั่งโค้ด' });
      return;
    }

    const checkedUrl = await validateExternalAgentUrl(endpointUrl);
    if (!checkedUrl.ok) {
      res.status(400).json({ error: checkedUrl.error });
      return;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    const serverToken = String(process.env.CUSTOM_CODE_AGENT_TOKEN || '').trim();
    if (serverToken) {
      headers.Authorization = `Bearer ${serverToken}`;
    }

    const payload =
      protocol === 'openai_compat'
        ? {
            model: model || 'default',
            temperature: 0.2,
            messages: [
              {
                role: 'system',
                content:
                  'You are a strict coding-only assistant for KoraBox 3D Sandbox. Use ONLY Events, Player, Humanoid, World, Inventory, Chat, Log APIs. Never output window, document, fetch, WebSocket, eval, Function, localStorage, or infinite loops. Return working code.',
              },
              { role: 'user', content: contextPrompt || prompt },
            ],
          }
        : {
            prompt,
            language,
            contextPrompt,
            source: 'korabox-code-editor',
          };

    try {
      const upstream = await fetch(checkedUrl.url.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
      });

      const rawText = (await upstream.text()).slice(0, 131_072);
      if (!upstream.ok) {
        res.status(502).json({
          error: `เอเจนท์ภายนอกตอบกลับสถานะ ${upstream.status}`,
        });
        return;
      }

      let code = '';
      let explanation = '';
      try {
        const data = JSON.parse(rawText) as Record<string, unknown>;
        if (protocol === 'openai_compat' && Array.isArray(data.choices) && data.choices[0]) {
          const first = data.choices[0] as { message?: { content?: unknown }; text?: unknown };
          const content = String(first.message?.content ?? first.text ?? '');
          const extracted = extractCodeBlockFromAgentText(content);
          code = extracted.code;
          explanation = extracted.explanation;
        } else {
          const rawCode = String(data.code ?? data.script ?? data.output ?? data.reply ?? '');
          const extracted = extractCodeBlockFromAgentText(rawCode);
          code = extracted.code;
          explanation = String(data.explanation ?? extracted.explanation ?? '').slice(0, 400);
        }
      } catch {
        const extracted = extractCodeBlockFromAgentText(rawText);
        code = extracted.code;
        explanation = extracted.explanation;
      }

      if (!code.trim()) {
        res.status(502).json({ error: 'เอเจนท์ภายนอกไม่ได้ส่งโค้ดกลับมา' });
        return;
      }

      // Server-side safety guard before returning code to browser
      const blocked = /\b(window|document|globalThis|fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|eval|Function|importScripts|require|process)\s*[.([]|\bcookie\b|\bwhile\s*\(\s*(true|1)\s*\)|\bfor\s*\(\s*;\s*;\s*\)|<\s*script\b/i.test(
        code
      );
      if (blocked) {
        res.status(400).json({
          error: 'ตัวกรองบนเซิร์ฟเวอร์บล็อกโค้ดจากเอเจนท์ภายนอกเนื่องจากมีคำสั่งนอก Sandbox',
        });
        return;
      }

      res.json({
        ok: true,
        code: code.slice(0, 24_000),
        explanation: explanation || 'รับโค้ดจากเอเจนท์ภายนอกและผ่านตัวกรองความปลอดภัยแล้ว',
      });
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'TimeoutError'
          ? 'หมดเวลาการรอเอเจนท์ภายนอก (12 วินาที)'
          : 'ไม่สามารถเชื่อมต่อเอเจนท์ภายนอกได้ กรุณาตรวจสอบ URL และสถานะเซิร์ฟเวอร์ของเอเจนท์';
      res.status(502).json({ error: message });
    }
  });

  const downloadBuckets = new Map<string, { count: number; resetAt: number }>();
  function downloadRateLimiter(req: express.Request, res: express.Response, next: express.NextFunction) {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const entry = downloadBuckets.get(key);
    if (!entry || now > entry.resetAt) {
      downloadBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > 12) {
      res.status(429).json({ error: 'ดาวน์โหลดถี่เกินไป กรุณารอสักครู่แล้วลองใหม่' });
      return;
    }
    next();
  }

  app.get('/api/download/pc-zip', downloadRateLimiter, (_req, res) => {
    const distDir = resolveStaticDistDir();
    if (!distDir) {
      res.status(503).json({ error: 'ยังไม่มีไฟล์บิลด์หน้าเว็บ กรุณาลองใหม่อีกครั้งหลังจากระบบบิลด์เสร็จ' });
      return;
    }
    try {
      const staticEntries = collectStaticDistEntries(distDir, 'KoraBox-Studio-PC/app');
      const localServerScript = `import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, 'app');
const PORT = 4173;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const server = http.createServer((req, res) => {
  const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const cleanRel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\\/+/, '');
  let target = path.resolve(rootDir, cleanRel);
  if (!target.startsWith(rootDir + path.sep) && target !== rootDir) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    target = path.join(rootDir, 'index.html');
  }
  const ext = path.extname(target).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(target).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + PORT;
  console.log('KoraBox Studio เปิดใช้งานแล้วที่ ' + url);
  console.log('กด Ctrl+C หรือปิดหน้าต่างนี้เมื่อเลิกใช้งาน');
  if (process.platform === 'win32') exec('start "" "' + url + '"');
  else if (process.platform === 'darwin') exec('open "' + url + '"');
  else exec('xdg-open "' + url + '"');
});
`;
      const winBat = `@echo off\r\nchcp 65001 >nul\r\nwhere node >nul 2>nul\r\nif errorlevel 1 (\r\n  echo [KoraBox Studio] ไม่พบ Node.js กรุณาติดตั้ง Node.js LTS จาก https://nodejs.org ก่อนเปิดใช้งาน\r\n  pause\r\n  exit /b 1\r\n)\r\ncd /d "%~dp0"\r\nnode serve-local.mjs\r\npause\r\n`;
      const macLinuxSh = `#!/usr/bin/env bash\ncd "$(dirname "$0")"\nif ! command -v node >/dev/null 2>&1; then\n  echo "[KoraBox Studio] กรุณาติดตั้ง Node.js LTS จาก https://nodejs.org ก่อนเปิดใช้งาน"\n  exit 1\nfi\nnode serve-local.mjs\n`;
      const readmeTh = [
        'KoraBox Studio — แพ็กเกจสำหรับคอมพิวเตอร์ (PC)',
        '================================================',
        '',
        'วิธีใช้งานหลังแตกไฟล์ .zip:',
        '1. บน Windows: ดับเบิลคลิกไฟล์ Start-KoraBox-Windows.bat',
        '2. บน macOS / Linux: เปิด Terminal ในโฟลเดอร์นี้แล้วพิมพ์ ./Start-KoraBox-MacLinux.command',
        '   (ต้องมี Node.js LTS ติดตั้งบนเครื่องจาก https://nodejs.org)',
        '3. ระบบจะเปิด KoraBox Studio บนเบราว์เซอร์ที่ http://127.0.0.1:4173 อัตโนมัติ',
        '   และสามารถกดไอคอน "ติดตั้งแอพ" ใน Chrome/Edge เพื่อใช้งานเต็มจอได้',
        '',
        'หมายเหตุ:',
        '- แพ็กเกจนี้สำหรับเปิดสตูดิโอสร้างเกมและทดสอบบนเครื่องแบบออฟไลน์ (ไฟล์เกมเก็บใน IndexedDB ของเบราว์เซอร์)',
        '- หากต้องการใช้แชตเซิร์ฟเวอร์จริง บัญชีผู้ใช้ และเล่นข้ามแพลตฟอร์มกับมือถือ ให้เปิดผ่านลิงก์เว็บที่เผยแพร่แล้วครับ',
        '',
      ].join('\r\n');

      const entries: ZipEntry[] = [
        ...staticEntries,
        { name: 'KoraBox-Studio-PC/serve-local.mjs', data: Buffer.from(localServerScript, 'utf8') },
        { name: 'KoraBox-Studio-PC/Start-KoraBox-Windows.bat', data: Buffer.from(winBat, 'utf8') },
        { name: 'KoraBox-Studio-PC/Start-KoraBox-MacLinux.command', data: Buffer.from(macLinuxSh, 'utf8'), executable: true },
        { name: 'KoraBox-Studio-PC/README-PC-TH.txt', data: Buffer.from(readmeTh, 'utf8') },
      ];

      const zipBuf = buildZipArchive(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="KoraBox-Studio-PC.zip"');
      res.setHeader('Content-Length', String(zipBuf.length));
      res.send(zipBuf);
    } catch {
      res.status(500).json({ error: 'สร้างไฟล์ ZIP สำหรับคอมไม่สำเร็จ' });
    }
  });

  app.get('/api/download/mobile-apk-kit', downloadRateLimiter, (_req, res) => {
    const distDir = resolveStaticDistDir();
    if (!distDir) {
      res.status(503).json({ error: 'ยังไม่มีไฟล์บิลด์หน้าเว็บ กรุณาลองใหม่อีกครั้งหลังจากระบบบิลด์เสร็จ' });
      return;
    }
    try {
      const staticEntries = collectStaticDistEntries(distDir, 'KoraBox-Android-APK-Kit/www');
      const capacitorConfig = JSON.stringify(
        {
          appId: 'com.korabox.studio',
          appName: 'KoraBox Studio',
          webDir: 'www',
          server: {
            androidScheme: 'https',
          },
        },
        null,
        2
      );
      const kitPackageJson = JSON.stringify(
        {
          name: 'korabox-studio-android',
          private: true,
          version: '1.0.0',
          scripts: {
            'cap:add': 'npx cap add android',
            'cap:sync': 'npx cap sync android',
            'cap:open': 'npx cap open android',
          },
          dependencies: {
            '@capacitor/core': '^7.0.0',
            '@capacitor/android': '^7.0.0',
          },
          devDependencies: {
            '@capacitor/cli': '^7.0.0',
          },
        },
        null,
        2
      );
      const buildGuideTh = [
        'KoraBox Studio — ชุดสร้างไฟล์ Android (.apk)',
        '=============================================',
        '',
        'เนื่องจากเซิร์ฟเวอร์เว็บไม่สามารถคอมไพล์และเซ็นไฟล์ .apk โดยตรงได้',
        'ชุดไฟล์นี้รวมหน้าเว็บที่บิลด์เสร็จแล้ว (www/) พร้อมตั้งค่า Capacitor ให้คุณสร้าง .apk จริงได้ 2 วิธี:',
        '',
        'วิธีที่ 1 (ง่ายที่สุด — ไม่ต้องติดตั้ง Android Studio):',
        '1. กด Publish แอพเพื่อให้ได้ลิงก์เว็บสาธารณะ (https://...)',
        '2. เข้าเว็บไซต์ https://www.pwabuilder.com แล้ววางลิงก์เว็บของคุณ',
        '3. เลือกแพลตฟอร์ม Android -> กด Generate Package เพื่อดาวน์โหลดไฟล์ .apk ที่พร้อมติดตั้งบนมือถือ',
        '',
        'วิธีที่ 2 (Build บนคอมด้วย Android Studio + Capacitor):',
        '1. ติดตั้ง Node.js LTS และ Android Studio บนคอม',
        '2. แตกไฟล์ zip นี้แล้วเปิด Terminal ในโฟลเดอร์ KoraBox-Android-APK-Kit',
        '3. รันคำสั่งตามลำดับ:',
        '   npm install',
        '   npx cap add android',
        '   npx cap open android',
        '4. ใน Android Studio ไปที่ Build -> Build Bundle(s) / APK(s) -> Build APK(s)',
        '5. จะได้ไฟล์ app-debug.apk พร้อมคัดลอกลงมือถือ Android เพื่อติดตั้งและทดสอบ',
        '',
      ].join('\r\n');

      const entries: ZipEntry[] = [
        ...staticEntries,
        { name: 'KoraBox-Android-APK-Kit/capacitor.config.json', data: Buffer.from(capacitorConfig, 'utf8') },
        { name: 'KoraBox-Android-APK-Kit/package.json', data: Buffer.from(kitPackageJson, 'utf8') },
        { name: 'KoraBox-Android-APK-Kit/BUILD-APK-TH.txt', data: Buffer.from(buildGuideTh, 'utf8') },
      ];

      const zipBuf = buildZipArchive(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="KoraBox-Studio-Android-APK-Kit.zip"');
      res.setHeader('Content-Length', String(zipBuf.length));
      res.send(zipBuf);
    } catch {
      res.status(500).json({ error: 'สร้างไฟล์ชุดสร้าง APK ไม่สำเร็จ' });
    }
  });

  const server = http.createServer(app);

  // Attach real WebSocket server for cross-platform game room chat & pose sync
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 1024 * 1024,
  });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/ws/chat') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws) => {
    let session: ClientSession | null = null;
    const clientId = crypto.randomUUID();

    const sendError = (code: string, message: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'chat:error', code, message }));
      }
    };

    ws.on('message', (raw) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(raw.toString('utf8'));
      } catch {
        sendError('INVALID_JSON', 'รูปแบบข้อความไม่ถูกต้อง');
        return;
      }

      const eventType = String(data.type || '');

      if (eventType === 'join') {
        const roomId = sanitizeRoomId(data.roomId);
        const name = sanitizeDisplayName(data.senderName);
        const platform = sanitizePlatform(data.platform);
        if (session) {
          const prev = rooms.get(session.roomId);
          prev?.clients.delete(session.id);
          if (prev) broadcastPresence(prev);
        }

        const room = getOrCreateRoom(roomId);
        // First joiner into an empty room establishes the room's policy/cap
        if (room.clients.size === 0 && data.policy && typeof data.policy === 'object') {
          room.policy = clampPolicy(data.policy as Partial<RoomChatPolicy & { maxPlayersPerServer?: number }>);
        }

        // Enforce creator-configured max players per server
        if (room.clients.size >= room.policy.maxPlayers && !room.clients.has(clientId)) {
          ws.send(
            JSON.stringify({
              type: 'chat:error',
              code: 'ROOM_FULL',
              count: room.clients.size,
              maxPlayers: room.policy.maxPlayers,
              message: `เซิร์ฟเวอร์นี้เต็มแล้ว (${room.clients.size}/${room.policy.maxPlayers} คน) กรุณารอผู้เล่นออกแล้วลองใหม่`,
            })
          );
          return;
        }

        const initialOutfit =
          data.outfit && typeof data.outfit === 'object' ? sanitizeOutfitServer(data.outfit) : undefined;
        const pose: PlayerPose = {
          x: 0,
          y: 2,
          z: 0,
          yaw: 0,
          walkPhase: 0,
          shirtColor:
            initialOutfit?.shirtColor ||
            (typeof data.shirtColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(data.shirtColor)
              ? data.shirtColor
              : colorFromClientId(clientId)),
          updatedAt: Date.now(),
        };
        session = {
          id: clientId,
          roomId,
          name,
          platform,
          lastSentAt: 0,
          lastPoseAt: 0,
          pose,
          outfit: initialOutfit,
          ws,
        };
        room.clients.set(clientId, session);

        const existingPlayers = Array.from(room.clients.values())
          .filter((c) => c.id !== clientId)
          .slice(0, 40)
          .map((c) => ({
            id: c.id,
            name: c.name,
            platform: c.platform,
            ...(c.outfit ? { outfit: c.outfit } : {}),
            ...c.pose,
          }));

        ws.send(
          JSON.stringify({
            type: 'room:init',
            roomId,
            clientId,
            count: room.clients.size,
            maxPlayers: room.policy.maxPlayers,
            policy: room.policy,
            history: room.history,
            players: existingPlayers,
          })
        );

        broadcastRoom(
          room,
          {
            type: 'player:pose',
            player: {
              id: session.id,
              name: session.name,
              platform: session.platform,
              ...(session.outfit ? { outfit: session.outfit } : {}),
              ...session.pose,
            },
          },
          clientId
        );

        broadcastPresence(room);

        if (room.policy.systemMessages) {
          const tag = platform === 'mobile' ? 'มือถือ' : 'PC';
          pushMessage(room, {
            id: crypto.randomUUID(),
            roomId,
            senderId: 'system',
            senderName: 'ระบบ',
            text: `${name} (${tag}) เข้าร่วมเซิร์ฟเวอร์แล้ว`,
            kind: 'system',
            timestamp: Date.now(),
          });
        }
        return;
      }

      if (!session) {
        sendError('NOT_JOINED', 'กรุณาเข้าร่วมห้องก่อนส่งข้อความ');
        return;
      }

      const room = rooms.get(session.roomId);
      if (!room) return;

      if (eventType === 'updatePolicy') {
        if (data.policy && typeof data.policy === 'object') {
          room.policy = clampPolicy(data.policy as Partial<RoomChatPolicy & { maxPlayersPerServer?: number }>);
          broadcastRoom(room, { type: 'room:policy', policy: room.policy });
          broadcastPresence(room);
        }
        return;
      }

      if (eventType === 'updateOutfit') {
        if (data.outfit && typeof data.outfit === 'object') {
          session.outfit = sanitizeOutfitServer(data.outfit);
          session.pose.shirtColor = session.outfit.shirtColor;
          broadcastRoom(
            room,
            {
              type: 'player:pose',
              player: {
                id: session.id,
                name: session.name,
                platform: session.platform,
                outfit: session.outfit,
                ...session.pose,
              },
            },
            session.id
          );
        }
        return;
      }

      if (eventType === 'rename') {
        session.name = sanitizeDisplayName(data.senderName);
        broadcastPresence(room);
        broadcastRoom(
          room,
          {
            type: 'player:pose',
            player: {
              id: session.id,
              name: session.name,
              platform: session.platform,
              ...(session.outfit ? { outfit: session.outfit } : {}),
              ...session.pose,
            },
          },
          session.id
        );
        return;
      }

      if (eventType === 'pose') {
        const now = Date.now();
        if (now - session.lastPoseAt < 65) return; // ~15Hz max per client
        session.lastPoseAt = now;
        session.pose = {
          x: clampNum(data.x, session.pose.x, -400, 400),
          y: clampNum(data.y, session.pose.y, -60, 300),
          z: clampNum(data.z, session.pose.z, -400, 400),
          yaw: clampNum(data.yaw, session.pose.yaw, -Math.PI * 4, Math.PI * 4),
          walkPhase: clampNum(data.walkPhase, session.pose.walkPhase, -100000, 100000),
          shirtColor: session.pose.shirtColor,
          updatedAt: now,
        };
        broadcastRoom(
          room,
          {
            type: 'player:pose',
            player: {
              id: session.id,
              name: session.name,
              platform: session.platform,
              ...(session.outfit ? { outfit: session.outfit } : {}),
              ...session.pose,
            },
          },
          session.id
        );
        return;
      }

      if (eventType === 'message') {
        if (!room.policy.enabled) {
          sendError('CHAT_DISABLED', 'เจ้าของเกมปิดระบบแชตชั่วคราว');
          return;
        }

        const now = Date.now();
        const remaining = room.policy.cooldownMs - (now - session.lastSentAt);
        if (remaining > 0) {
          sendError('COOLDOWN', `กรุณารอ ${(remaining / 1000).toFixed(1)} วินาทีก่อนส่งข้อความถัดไป`);
          return;
        }

        const text = sanitizeMessageText(
          data.text,
          room.policy.maxLength,
          room.policy.filterProfanity
        );
        if (!text) return;

        session.lastSentAt = now;
        const requestedId =
          typeof data.clientMsgId === 'string' && data.clientMsgId.length <= 64
            ? data.clientMsgId
            : crypto.randomUUID();

        pushMessage(room, {
          id: requestedId,
          roomId: room.id,
          senderId: session.id,
          senderName: session.name,
          text,
          kind: 'user',
          timestamp: now,
        });
      }
    });

    ws.on('close', () => {
      if (!session) return;
      const room = rooms.get(session.roomId);
      if (!room) return;
      const leftName = session.name;
      room.clients.delete(session.id);

      if (room.clients.size === 0) {
        if (rooms.size > 40) {
          rooms.delete(room.id);
        }
      } else {
        broadcastRoom(room, { type: 'player:leave', id: session.id });
        broadcastPresence(room);
        if (room.policy.systemMessages) {
          pushMessage(room, {
            id: crypto.randomUUID(),
            roomId: room.id,
            senderId: 'system',
            senderName: 'ระบบ',
            text: `${leftName} ออกจากเซิร์ฟเวอร์`,
            kind: 'system',
            timestamp: Date.now(),
          });
        }
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Only ever serve the build output; the app root holds source and user data.
    const distPath = path.resolve(APP_ROOT, 'dist');
    const indexPath = path.join(distPath, 'index.html');
    if (fs.existsSync(indexPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(indexPath);
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`KoraBox Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
