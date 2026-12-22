import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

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

interface ClientSession {
  id: string;
  roomId: string;
  name: string;
  platform: ClientPlatform;
  lastSentAt: number;
  lastPoseAt: number;
  pose: PlayerPose;
  ws: WebSocket;
}

interface UserOutOfGameSettings {
  graphicsLevel: number;
  cameraSensitivity: number;
  showSpeechBubbles: boolean;
  showOtherPlayers: boolean;
  defaultScriptLanguage: 'js' | 'kscript' | 'hybrid';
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

const DEFAULT_USER_SETTINGS: UserOutOfGameSettings = {
  graphicsLevel: 6,
  cameraSensitivity: 1.0,
  showSpeechBubbles: true,
  showOtherPlayers: true,
  defaultScriptLanguage: 'js',
};

const DATA_DIR = path.resolve(__dirname, 'data');
const USERS_FILE = path.resolve(DATA_DIR, 'users.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function assertSafeDataPath(target: string): string {
  const resolved = path.resolve(target);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Unsafe storage path');
  }
  return resolved;
}

function loadUsers(): StoredUserRecord[] {
  try {
    const safePath = assertSafeDataPath(USERS_FILE);
    if (!fs.existsSync(safePath)) return [];
    const raw = fs.readFileSync(safePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveUsers(users: StoredUserRecord[]) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const safePath = assertSafeDataPath(USERS_FILE);
  const tmpPath = assertSafeDataPath(path.join(DATA_DIR, `users.${crypto.randomUUID()}.tmp`));
  fs.writeFileSync(tmpPath, JSON.stringify(users, null, 2), 'utf8');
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

function sanitizeUserSettings(raw: unknown, base: UserOutOfGameSettings = DEFAULT_USER_SETTINGS): UserOutOfGameSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const langRaw = obj.defaultScriptLanguage;
  const defaultScriptLanguage: 'js' | 'kscript' | 'hybrid' =
    langRaw === 'kscript' || langRaw === 'hybrid' || langRaw === 'js'
      ? langRaw
      : base.defaultScriptLanguage;
  return {
    graphicsLevel: Math.round(clampNum(obj.graphicsLevel, base.graphicsLevel, 1, 10)),
    cameraSensitivity: Number(clampNum(obj.cameraSensitivity, base.cameraSensitivity, 0.2, 2.5).toFixed(2)),
    showSpeechBubbles: typeof obj.showSpeechBubbles === 'boolean' ? obj.showSpeechBubbles : base.showSpeechBubbles,
    showOtherPlayers: typeof obj.showOtherPlayers === 'boolean' ? obj.showOtherPlayers : base.showOtherPlayers,
    defaultScriptLanguage,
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

function clampPolicy(raw: Partial<RoomChatPolicy> | undefined): RoomChatPolicy {
  return {
    enabled: raw?.enabled ?? DEFAULT_POLICY.enabled,
    maxLength: Math.max(20, Math.min(280, Number(raw?.maxLength) || DEFAULT_POLICY.maxLength)),
    cooldownMs: Math.max(200, Math.min(10000, Number(raw?.cooldownMs) || DEFAULT_POLICY.cooldownMs)),
    filterProfanity: raw?.filterProfanity ?? DEFAULT_POLICY.filterProfanity,
    systemMessages: raw?.systemMessages ?? DEFAULT_POLICY.systemMessages,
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
    users: users.slice(0, 30),
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, users: usersDb.length });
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
    res.json({ user: toPublicUser(record) });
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

  const server = http.createServer(app);

  // Attach real WebSocket server for cross-platform game room chat & pose sync
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024,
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
        if (data.policy && typeof data.policy === 'object') {
          room.policy = clampPolicy(data.policy as Partial<RoomChatPolicy>);
        }

        const pose: PlayerPose = {
          x: 0,
          y: 2,
          z: 0,
          yaw: 0,
          walkPhase: 0,
          shirtColor: typeof data.shirtColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(data.shirtColor)
            ? data.shirtColor
            : colorFromClientId(clientId),
          updatedAt: Date.now(),
        };
        session = { id: clientId, roomId, name, platform, lastSentAt: 0, lastPoseAt: 0, pose, ws };
        room.clients.set(clientId, session);

        const existingPlayers = Array.from(room.clients.values())
          .filter((c) => c.id !== clientId)
          .slice(0, 24)
          .map((c) => ({
            id: c.id,
            name: c.name,
            platform: c.platform,
            ...c.pose,
          }));

        ws.send(
          JSON.stringify({
            type: 'room:init',
            roomId,
            clientId,
            policy: room.policy,
            history: room.history,
            players: existingPlayers,
          })
        );

        broadcastRoom(
          room,
          {
            type: 'player:pose',
            player: { id: session.id, name: session.name, platform: session.platform, ...session.pose },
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
          room.policy = clampPolicy(data.policy as Partial<RoomChatPolicy>);
          broadcastRoom(room, { type: 'room:policy', policy: room.policy });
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
            player: { id: session.id, name: session.name, platform: session.platform, ...session.pose },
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
            player: { id: session.id, name: session.name, platform: session.platform, ...session.pose },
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
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const directIndex = path.resolve(__dirname, 'index.html');
    const distPath = fs.existsSync(directIndex) ? __dirname : path.resolve(__dirname, 'dist');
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
