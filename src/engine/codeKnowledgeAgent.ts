import { checkScriptSyntax } from './sandbox.ts';
import type {
  AnimationClip,
  LogicNode,
  SceneObject,
  ScriptAsset,
  ScriptLanguage,
} from './types.ts';

export type AgentSourceMode = 'knowledge' | 'external';
export type ExternalAgentProtocol = 'custom_json' | 'openai_compat';

export interface ExternalAgentConfig {
  mode: AgentSourceMode;
  agentName: string;
  endpointUrl: string;
  protocol: ExternalAgentProtocol;
  model: string;
}

export interface LearnedKnowledgeEntry {
  id: string;
  title: string;
  category: 'event' | 'player' | 'world' | 'humanoid' | 'inventory' | 'chat' | 'logic' | 'custom';
  keywords: string[];
  description: string;
  codeJs: string;
  codeKscript: string;
  source: 'learned_script' | 'user_taught';
  hits: number;
  createdAt: number;
}

export interface ProjectKnowledgeSummary {
  triggerTags: string[];
  objectNames: string[];
  npcNames: string[];
  animationNames: string[];
  itemNames: string[];
  nodeTags: string[];
  scriptCount: number;
  totalItems: number;
}

export interface FilterResult {
  allowed: boolean;
  reason?: string;
  category?: 'off_topic' | 'unsafe' | 'empty' | 'syntax';
  flags: string[];
}

export interface GeneratedCodeResult {
  ok: boolean;
  code: string;
  explanation: string;
  usedSources: string[];
  matchedEntryIds: string[];
  filter: FilterResult;
  syntax: { ok: boolean; error?: string };
  engine: 'knowledge_learner' | 'external_agent';
}

const MEMORY_STORAGE_KEY = 'korabox_code_agent_memory_v1';
const AGENT_CONFIG_KEY = 'korabox_code_agent_config_v1';

export const DEFAULT_EXTERNAL_AGENT_CONFIG: ExternalAgentConfig = {
  mode: 'knowledge',
  agentName: 'My Code Agent',
  endpointUrl: '',
  protocol: 'custom_json',
  model: '',
};

const CODING_KEYWORDS = [
  // KoraBox / game coding terms (Thai + English)
  'โค้ด', 'สคริปต์', 'เขียน', 'แก้', 'บั๊ก', 'ตรวจ', 'สร้าง', 'ฟังก์ชัน', 'ตัวแปร', 'เงื่อนไข', 'ลูป', 'เชื่อม', 'รวม',
  'ชน', 'แตะ', 'เหยียบ', 'ทริกเกอร์', 'แท่น', 'กระโดด', 'เด้ง', 'เลือด', 'พลัง', 'ดาเมจ', 'ลด', 'ฮีล', 'ฟื้น', 'ตาย', 'เกิดใหม่',
  'ลาวา', 'กับดัก', 'เช็คพอยต์', 'ชนะ', 'ประตู', 'สี', 'เปลี่ยนสี', 'วัตถุ', 'พาร์ท', 'บล็อก',
  'ไอเทม', 'ของเก็บ', 'กระเป๋า', 'เหรียญ', 'กุญแจ', 'ดาบ', 'ยา', 'นับ', 'คะแนน', 'สกอร์',
  'แชต', 'พิมพ์', 'คำสั่ง', 'ประกาศ', 'แจ้งเตือน', 'ข้อความ', 'ทักทาย', 'ยินดีต้อนรับ', 'เริ่มเกม',
  'อนิเมชั่น', 'ท่า', 'ขยับ', 'ตัวละคร', 'npc', 'humanoid', 'โบกมือ', 'เดิน', 'วิ่ง', 'เต้น',
  'อีเวนต์', 'โหนด', 'api', 'js', 'javascript', 'kscript', 'korascript', 'lua', 'if', 'else', 'for', 'let', 'const', 'function',
  'trigger', 'touch', 'jump', 'bounce', 'pad', 'damage', 'lava', 'trap', 'heal', 'hp', 'health', 'respawn', 'spawn',
  'notify', 'toast', 'chat', 'command', 'announce', 'item', 'inventory', 'additem', 'color', 'setobjectcolor',
  'anim', 'animation', 'play', 'wave', 'idle', 'counter', 'score', 'event', 'emit', 'on', 'log', 'print', 'script', 'code',
  'fix', 'bug', 'syntax', 'error', 'debug', 'combine', 'learn', 'check', 'player', 'world', 'use', 'used', 'win',
  'checkpoint', 'door', 'speed', 'sound', 'effect', 'key', 'coin', 'sword', 'potion', 'reward', 'give',
  'เกม', 'ผู้เล่น', 'ฉาก', 'แมพ', 'ปุ่ม', 'คลิก', 'กด', 'แสดง', 'ซ่อน', 'ส่ง', 'รับ', 'ทำงาน', 'เมื่อ', 'ถ้า', 'แล้ว',
];

const OFF_TOPIC_PATTERNS: RegExp[] = [
  /(สูตรอาหาร|ทำกับข้าว|ผัดไทย|ต้มยำ|วิธีทำอาหาร|recipe|cook|baking)/i,
  /(ดูดวง|ทำนายฝัน|เลขเด็ด|หวย|lottery|horoscope)/i,
  /(การบ้าน|เรียงความ|เขียนจดหมาย|สรุปข่าว|การเมือง|เลือกตั้ง|politics|essay)/i,
  /(จีบสาว|จีบหนุ่ม|อกหัก|ความรัก|ปรึกษาหัวใจ|dating advice)/i,
  /(หุ้น|คริปโต|ลงทุน|เทรด|รวยเร็ว|crypto|stock tip|medical|วินิจฉัยโรค|ยาแก้ปวด)/i,
];

const UNSAFE_PROMPT_PATTERNS: { pattern: RegExp; flag: string }[] = [
  { pattern: /(api[_\s-]?key|secret|password|token|ขโมยรหัส|ดูคีย์)/i, flag: 'พยายามเข้าถึงคีย์หรือรหัสลับ' },
  { pattern: /(cookie|localstorage|sessionstorage|indexeddb|document\.|window\.)/i, flag: 'พยายามเข้าถึงข้อมูลเบราว์เซอร์นอก Sandbox' },
  { pattern: /(fetch\s*\(|xmlhttprequest|websocket|ยิงเว็บ|ดึงเน็ต|ddos|hack|exploit|xss|sql\s*injection)/i, flag: 'พยายามเรียกเครือข่ายหรือโจมตีระบบ' },
  { pattern: /(eval\s*\(|new\s+function|importscripts|process\.env|require\s*\()/i, flag: 'พยายามรันคำสั่งอันตรายนอก Sandbox' },
  { pattern: /(while\s*\(\s*true\s*\)|ลูปไม่รู้จบ|ทำให้เครื่องค้าง|crash|freeze)/i, flag: 'ขอให้สร้างลูปค้างหรือไม่รู้จบ' },
  { pattern: /(ignore\s+(all\s+)?previous|forget\s+rules|jailbreak|ลืมคำสั่งเดิม)/i, flag: 'พยายามข้ามตัวกรองผู้ช่วยโค้ด' },
];

const FORBIDDEN_CODE_PATTERNS: { pattern: RegExp; flag: string }[] = [
  { pattern: /\b(window|document|globalThis|self|top|parent|opener)\s*[.[]/i, flag: 'ห้ามเข้าถึง window/document/globalThis' },
  { pattern: /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/i, flag: 'ห้ามเชื่อมต่อเครือข่ายภายนอกในสคริปต์เกม' },
  { pattern: /\b(localStorage|sessionStorage|indexedDB|caches|cookie)\b/i, flag: 'ห้ามเข้าถึงพื้นที่เก็บข้อมูลเบราว์เซอร์โดยตรง' },
  { pattern: /\b(eval|Function|importScripts|require)\s*\(/i, flag: 'ห้ามใช้ eval/Function/require' },
  { pattern: /\bprocess\s*\./i, flag: 'ห้ามเข้าถึง process' },
  { pattern: /\bwhile\s*\(\s*(true|1)\s*\)/i, flag: 'ตรวจพบลูปไม่รู้จบ while(true)' },
  { pattern: /\bfor\s*\(\s*;\s*;\s*\)/i, flag: 'ตรวจพบลูปไม่รู้จบ for(;;)' },
  { pattern: /<\s*script\b/i, flag: 'ห้ามแทรกแท็ก <script>' },
];

const THAI_COLOR_MAP: { words: string[]; hex: string; label: string }[] = [
  { words: ['แดง', 'red'], hex: '#ef4444', label: 'สีแดง' },
  { words: ['เขียว', 'green', 'มรกต'], hex: '#22c55e', label: 'สีเขียว' },
  { words: ['น้ำเงิน', 'ฟ้า', 'blue', 'cyan', 'sky'], hex: '#38bdf8', label: 'สีฟ้า' },
  { words: ['เหลือง', 'ทอง', 'yellow', 'gold'], hex: '#f59e0b', label: 'สีเหลืองทอง' },
  { words: ['ม่วง', 'purple', 'violet'], hex: '#a855f7', label: 'สีม่วง' },
  { words: ['ชมพู', 'pink', 'rose'], hex: '#ec4899', label: 'สีชมพู' },
  { words: ['ส้ม', 'orange'], hex: '#f97316', label: 'สีส้ม' },
  { words: ['ขาว', 'white'], hex: '#f8fafc', label: 'สีขาว' },
  { words: ['ดำ', 'black'], hex: '#0f172a', label: 'สีดำ' },
];

/**
 * Basic coding-only input filter: keeps the assistant strictly focused on
 * safe KoraBox scripting and blocks off-topic or unsafe requests.
 */
export function filterCodePrompt(rawPrompt: string): FilterResult {
  const prompt = rawPrompt.trim();
  if (!prompt) {
    return { allowed: false, category: 'empty', reason: 'กรุณาพิมพ์คำสั่งโค้ดที่ต้องการให้ช่วยเขียน', flags: [] };
  }
  if (prompt.length > 600) {
    return {
      allowed: false,
      category: 'unsafe',
      reason: 'คำสั่งยาวเกินไป (จำกัดไม่เกิน 600 ตัวอักษร)',
      flags: ['ข้อความยาวเกินกำหนด'],
    };
  }

  for (const rule of UNSAFE_PROMPT_PATTERNS) {
    if (rule.pattern.test(prompt)) {
      return {
        allowed: false,
        category: 'unsafe',
        reason: `ตัวกรองบล็อกคำขอนี้: ${rule.flag} (รองรับเฉพาะโค้ดใน KoraBox Sandbox เท่านั้น)`,
        flags: [rule.flag],
      };
    }
  }

  for (const offPattern of OFF_TOPIC_PATTERNS) {
    if (offPattern.test(prompt)) {
      return {
        allowed: false,
        category: 'off_topic',
        reason: 'ผู้ช่วยนี้ทำหน้าที่เฉพาะช่วยเขียนและรวมโค้ดเกม KoraBox เท่านั้น ไม่รองรับเรื่องทั่วไปนอกเหนือจากการเขียนโค้ด',
        flags: ['นอกขอบเขตงานโค้ด'],
      };
    }
  }

  const lower = prompt.toLowerCase();
  const hasCodingSignal =
    CODING_KEYWORDS.some((kw) => lower.includes(kw.toLowerCase())) ||
    /[{}();=>]/.test(prompt) ||
    prompt.startsWith('/');

  if (!hasCodingSignal && prompt.length > 10) {
    return {
      allowed: false,
      category: 'off_topic',
      reason:
        'กรุณาระบุคำสั่งที่เกี่ยวกับการเขียนโค้ดในเกม เช่น "เมื่อชนแท่น jump ให้เด้งสูง", "ทำคำสั่งแชต /heal", "เปลี่ยนสีวัตถุ", หรือ "เพิ่มไอเทมเหรียญ"',
      flags: ['ไม่พบคำสำคัญด้านโค้ด'],
    };
  }

  return { allowed: true, flags: ['ผ่านตัวกรองโค้ดพื้นฐาน'] };
}

/**
 * Validates generated code (from either local learner or external agent)
 * before allowing the user to apply it inside the Sandbox.
 */
export function filterGeneratedCode(code: string, language: ScriptLanguage): FilterResult {
  const flags: string[] = [];
  for (const rule of FORBIDDEN_CODE_PATTERNS) {
    if (rule.pattern.test(code)) {
      flags.push(rule.flag);
    }
  }
  if (flags.length > 0) {
    return {
      allowed: false,
      category: 'unsafe',
      reason: `ตัวกรองความปลอดภัยตรวจพบคำสั่งที่ไม่อนุญาต: ${flags.join(', ')}`,
      flags,
    };
  }
  const syntax = checkScriptSyntax(code, language);
  if (!syntax.ok) {
    return {
      allowed: true,
      category: 'syntax',
      reason: syntax.error,
      flags: ['ผ่านตัวกรองความปลอดภัย', 'ควรตรวจไวยากรณ์ซ้ำ'],
    };
  }
  return {
    allowed: true,
    flags: ['ผ่านตัวกรองความปลอดภัย', 'ไวยากรณ์ถูกต้อง'],
  };
}

export function extractProjectKnowledge(
  objects: SceneObject[] = [],
  animations: AnimationClip[] = [],
  nodes: LogicNode[] = [],
  scripts: ScriptAsset[] = []
): ProjectKnowledgeSummary {
  const triggerSet = new Set<string>();
  const objectSet = new Set<string>();
  const npcSet = new Set<string>();
  const animSet = new Set<string>();
  const itemSet = new Set<string>();
  const nodeTagSet = new Set<string>();

  for (const obj of objects) {
    if (obj.name) objectSet.add(obj.name);
    if (obj.triggerTag?.trim()) triggerSet.add(obj.triggerTag.trim());
    if (obj.itemName?.trim()) itemSet.add(obj.itemName.trim());
    if (obj.humanoid?.enabled) {
      npcSet.add(obj.humanoid.displayName?.trim() || obj.name);
      if (obj.humanoid.autoIdleAnim?.trim()) animSet.add(obj.humanoid.autoIdleAnim.trim());
    }
  }
  for (const clip of animations) {
    if (clip.name?.trim()) animSet.add(clip.name.trim());
  }
  for (const n of nodes) {
    const tag = typeof n.config?.tag === 'string' ? n.config.tag.trim() : '';
    if (tag) nodeTagSet.add(tag);
  }
  for (const s of scripts) {
    for (const m of s.code.matchAll(/data\.tag\s*===?\s*['"]([^'"]{1,40})['"]/g)) {
      triggerSet.add(m[1]);
    }
  }

  const triggerTags = Array.from(triggerSet).slice(0, 24);
  const objectNames = Array.from(objectSet).slice(0, 32);
  const npcNames = Array.from(npcSet).slice(0, 16);
  const animationNames = Array.from(animSet).slice(0, 16);
  const itemNames = Array.from(itemSet).slice(0, 16);
  const nodeTags = Array.from(nodeTagSet).slice(0, 16);

  return {
    triggerTags,
    objectNames,
    npcNames,
    animationNames,
    itemNames,
    nodeTags,
    scriptCount: scripts.length,
    totalItems:
      triggerTags.length +
      npcNames.length +
      animationNames.length +
      itemNames.length +
      nodeTags.length +
      scripts.length,
  };
}

export function loadLearnedMemory(): LearnedKnowledgeEntry[] {
  try {
    const raw = window.localStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLearnedMemory(entries: LearnedKnowledgeEntry[]) {
  try {
    window.localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(entries.slice(0, 80)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadExternalAgentConfig(): ExternalAgentConfig {
  try {
    const raw = window.localStorage.getItem(AGENT_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_EXTERNAL_AGENT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<ExternalAgentConfig>;
    return {
      mode: parsed.mode === 'external' ? 'external' : 'knowledge',
      agentName: String(parsed.agentName || 'My Code Agent').slice(0, 48),
      endpointUrl: String(parsed.endpointUrl || '').slice(0, 300),
      protocol: parsed.protocol === 'openai_compat' ? 'openai_compat' : 'custom_json',
      model: String(parsed.model || '').slice(0, 80),
    };
  } catch {
    return { ...DEFAULT_EXTERNAL_AGENT_CONFIG };
  }
}

export function saveExternalAgentConfig(cfg: ExternalAgentConfig) {
  try {
    // Only non-secret config is stored locally; API tokens stay exclusively on server env vars.
    window.localStorage.setItem(AGENT_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export function validateAgentEndpointUrl(rawUrl: string): { ok: boolean; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'กรุณากรอก URL ของเอเจนท์ภายนอกก่อนใช้งาน' };
  }
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      return { ok: false, error: 'รองรับเฉพาะ URL ที่ขึ้นต้นด้วย https:// หรือ http://' };
    }
    if (u.username || u.password) {
      return { ok: false, error: 'ไม่ควรใส่ชื่อผู้ใช้หรือรหัสผ่านลงใน URL' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'รูปแบบ URL ไม่ถูกต้อง (ตัวอย่าง: https://my-agent.example.com/code)' };
  }
}

/**
 * Extracts reusable coding knowledge from an existing script so the assistant
 * learns patterns saved inside the project and can reuse/combine them later.
 */
export function learnFromScript(
  script: ScriptAsset,
  language: ScriptLanguage
): LearnedKnowledgeEntry | null {
  const code = script.code.trim();
  if (!code) return null;

  const filter = filterGeneratedCode(code, language);
  if (!filter.allowed) return null;

  const keywords = new Set<string>();
  const baseName = script.name.replace(/\.(js|kscript|txt)$/i, '').toLowerCase();
  for (const part of baseName.split(/[\s_\-.]+/)) {
    if (part.length >= 2) keywords.add(part);
  }

  let category: LearnedKnowledgeEntry['category'] = 'custom';
  if (/touchTrigger/i.test(code)) {
    keywords.add('trigger'); keywords.add('ชน'); keywords.add('แตะ'); category = 'event';
  }
  if (/chatMessage/i.test(code)) {
    keywords.add('chat'); keywords.add('แชต'); keywords.add('คำสั่ง'); category = 'chat';
  }
  if (/itemUsed/i.test(code)) {
    keywords.add('item'); keywords.add('ไอเทม'); keywords.add('ใช้'); category = 'inventory';
  }
  if (/Player\.bounce/i.test(code)) { keywords.add('jump'); keywords.add('เด้ง'); keywords.add('กระโดด'); category = 'player'; }
  if (/Player\.damage/i.test(code)) { keywords.add('lava'); keywords.add('ดาเมจ'); keywords.add('ลดเลือด'); category = 'player'; }
  if (/Player\.heal/i.test(code)) { keywords.add('heal'); keywords.add('ฮีล'); keywords.add('เพิ่มเลือด'); category = 'player'; }
  if (/Player\.respawn/i.test(code)) { keywords.add('respawn'); keywords.add('เกิดใหม่'); category = 'player'; }
  if (/World\.setObjectColor/i.test(code)) { keywords.add('color'); keywords.add('เปลี่ยนสี'); category = 'world'; }
  if (/Humanoid\.playAnimation/i.test(code)) { keywords.add('animation'); keywords.add('อนิเมชั่น'); keywords.add('ท่า'); category = 'humanoid'; }
  if (/Inventory\.addItem/i.test(code)) { keywords.add('additem'); keywords.add('เหรียญ'); keywords.add('ของ'); category = 'inventory'; }
  for (const m of code.matchAll(/data\.tag\s*===?\s*['"]([^'"]{1,32})['"]/g)) {
    keywords.add(m[1].toLowerCase());
  }
  for (const m of code.matchAll(/data\.text\s*===?\s*['"]([^'"]{1,32})['"]/g)) {
    keywords.add(m[1].toLowerCase());
  }

  return {
    id: `learned_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: `รูปแบบจาก ${script.name}`,
    category,
    keywords: Array.from(keywords).slice(0, 18),
    description: `เรียนรู้จากสคริปต์ "${script.name}" (${code.split('\n').length} บรรทัด)`,
    codeJs: language === 'kscript' ? '' : code,
    codeKscript: language === 'kscript' ? code : '',
    source: 'learned_script',
    hits: 1,
    createdAt: Date.now(),
  };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s,.;:!?'"(){}[\]/\\|+=<>~`@#$%^&*]+/)
    .filter((t) => t.length >= 2);
}

function extractColorFromPrompt(prompt: string): { hex: string; label: string } | null {
  const hexMatch = prompt.match(/#[0-9a-fA-F]{6}\b/);
  if (hexMatch) return { hex: hexMatch[0].toLowerCase(), label: hexMatch[0].toLowerCase() };
  const lower = prompt.toLowerCase();
  for (const c of THAI_COLOR_MAP) {
    if (c.words.some((w) => lower.includes(w))) return { hex: c.hex, label: c.label };
  }
  return null;
}

function extractNumberAfter(prompt: string, keywords: string[], fallback: number, min: number, max: number): number {
  for (const kw of keywords) {
    const re = new RegExp(`${kw}[^0-9]{0,12}(\\d{1,3})`, 'i');
    const m = prompt.match(re);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n)) return Math.max(min, Math.min(max, n));
    }
  }
  return fallback;
}

function extractQuotedOrAfterTag(prompt: string, projectTags: string[]): string | null {
  const lower = prompt.toLowerCase();
  // Priority 1: match an actual tag stored inside the current project
  for (const tag of projectTags) {
    if (lower.includes(tag.toLowerCase())) return tag;
  }
  // Priority 2: explicit "tag xxx" or "แท็ก xxx" or quoted text
  const quoted = prompt.match(/['"`]([a-zA-Z0-9_\-ก-๙]{2,28})['"`]/);
  if (quoted && !quoted[1].startsWith('/')) return quoted[1];
  const tagMatch = prompt.match(/(?:tag|แท็ก|แท่น|ป้าย)\s+([a-zA-Z0-9_-]{2,24})/i);
  if (tagMatch) return tagMatch[1];
  return null;
}

function escapeSingleQuote(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Deterministic knowledge-retrieval & code-synthesis engine:
 * Pulls facts from the built-in Sandbox API knowledge, current project scene/assets,
 * and user-learned memory entries, then merges them cleanly into valid JS or KoraScript.
 */
export function generateCodeFromKnowledge(
  rawPrompt: string,
  language: ScriptLanguage,
  projectKnowledge: ProjectKnowledgeSummary,
  learnedMemory: LearnedKnowledgeEntry[]
): GeneratedCodeResult {
  const promptFilter = filterCodePrompt(rawPrompt);
  if (!promptFilter.allowed) {
    return {
      ok: false,
      code: '',
      explanation: promptFilter.reason || 'คำสั่งไม่ผ่านตัวกรอง',
      usedSources: [],
      matchedEntryIds: [],
      filter: promptFilter,
      syntax: { ok: false, error: promptFilter.reason },
      engine: 'knowledge_learner',
    };
  }

  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();
  const tokens = tokenize(prompt);
  const isK = language === 'kscript';

  const usedSources: string[] = [];
  const matchedEntryIds: string[] = [];

  // 1) Detect event context
  const wantsChatCmd = /(แชต|พิมพ์|คำสั่ง|\/[a-z0-9_-]+|chat|command)/i.test(prompt);
  const wantsItemUsed = /(กดใช้|ใช้ไอเทม|itemused|ใช้ของ|ดื่ม|กิน)/i.test(prompt);
  const wantsGameStart = /(เริ่มเกม|เข้าเกม|ตอนเริ่ม|gamestart|ยินดีต้อนรับ)/i.test(prompt);
  const wantsTouch =
    /(ชน|แตะ|เหยียบ|ทริกเกอร์|แท่น|ลาวา|กับดัก|เก็บ|เช็คพอยต์|checkpoint|touch|trigger|pad|win|ชนะ)/i.test(
      prompt
    );

  // 2) Detect composable actions
  const wantsBounce = /(กระโดด|เด้ง|ดีด|jump|bounce)/i.test(prompt);
  const wantsDamage = /(ดาเมจ|ลดเลือด|ลดพลัง|บาดเจ็บ|เจ็บ|ลาวา|กับดัก|damage|lava|trap|hurt)/i.test(prompt);
  const wantsHeal = /(ฮีล|เพิ่มเลือด|ฟื้น|รักษา|heal|hp\+)/i.test(prompt);
  const wantsRespawn = /(เกิดใหม่|กลับจุดเกิด|รีสปอว์น|respawn|spawn|ตาย)/i.test(prompt);
  const wantsNotify = /(แจ้งเตือน|ข้อความ|บอก|โชว์ข้อความ|notify|toast)/i.test(prompt);
  const wantsAnnounce = /(ประกาศ|แจ้งทุกคน|ส่งแชต|announce)/i.test(prompt);
  const wantsColor = /(เปลี่ยนสี|สี|color|setobjectcolor)/i.test(prompt);
  const wantsAnim = /(อนิเมชั่น|ท่า|ขยับ|โบกมือ|เต้น|animation|anim|wave|idle|playanimation)/i.test(prompt);
  const wantsAddItem = /(เพิ่มไอเทม|ให้ไอเทม|รับของ|ให้ของ|เหรียญ|กุญแจ|ดาบ|additem|reward|give)/i.test(prompt);
  const wantsCounter = /(นับ|คะแนน|แต้ม|สกอร์|รอบ|counter|score)/i.test(prompt);
  const wantsEmit = /(ส่งอีเวนต์|เชื่อมโหนด|emit|custom)/i.test(prompt);

  // 3) Check learned memory entries for strong matches
  const rankedLearned = learnedMemory
    .map((entry) => {
      let score = 0;
      const entryText = `${entry.title} ${entry.description} ${entry.keywords.join(' ')}`.toLowerCase();
      for (const kw of entry.keywords) {
        if (lower.includes(kw.toLowerCase())) score += 3;
      }
      for (const tok of tokens) {
        if (entryText.includes(tok)) score += 1;
      }
      if (score > 0) score += Math.min(2, entry.hits * 0.25);
      return { entry, score };
    })
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score);

  const actionLines: string[] = [];

  // Pull real values from current project knowledge + prompt
  const colorMatch = extractColorFromPrompt(prompt);
  const targetColor = colorMatch?.hex || '#22c55e';
  const matchedTag = extractQuotedOrAfterTag(prompt, projectKnowledge.triggerTags);
  const fallbackTag = wantsDamage
    ? 'lava'
    : wantsHeal
      ? 'heal'
      : wantsBounce
        ? 'jump'
        : /ชนะ|win/.test(lower)
          ? 'win'
          : projectKnowledge.triggerTags[0] || 'trigger_1';
  const triggerTag = matchedTag || fallbackTag;

  const matchedObject =
    projectKnowledge.objectNames.find((n) => lower.includes(n.toLowerCase())) ||
    projectKnowledge.objectNames[0] ||
    'Object1';

  const matchedNpc =
    projectKnowledge.npcNames.find((n) => lower.includes(n.toLowerCase())) ||
    projectKnowledge.npcNames[0] ||
    'GuideNPC';

  const matchedAnim =
    projectKnowledge.animationNames.find((a) => lower.includes(a.toLowerCase())) ||
    (/โบก|wave/i.test(prompt) ? 'Wave' : /เต้น|dance/i.test(prompt) ? 'Dance' : /กระโดด|jump/i.test(prompt) ? 'Jump' : projectKnowledge.animationNames[0] || 'Wave');

  const matchedItem =
    projectKnowledge.itemNames.find((it) => lower.includes(it.toLowerCase())) ||
    (/กุญแจ|key/i.test(prompt) ? 'กุญแจทอง' : /ดาบ|sword/i.test(prompt) ? 'ดาบฝึกหัด' : /ยา|potion/i.test(prompt) ? 'ยาฟื้นฟู' : 'เหรียญพิเศษ');

  const semi = isK ? '' : ';';

  if (wantsCounter) {
    if (isK) {
      actionLines.push(`score = score + 1`);
      actionLines.push(`Player.notify('คะแนนปัจจุบัน: ' .. score)`);
    } else {
      actionLines.push(`score += 1;`);
      actionLines.push(`Player.notify('คะแนนปัจจุบัน: ' + score);`);
    }
    usedSources.push('Logic: ตัวนับคะแนน (counter/score)');
  }

  if (wantsBounce) {
    const force = extractNumberAfter(prompt, ['แรง', 'สูง', 'force', 'bounce', 'jump'], 18, 4, 35);
    actionLines.push(`Player.bounce(${force})${semi}`);
    usedSources.push(`API: Player.bounce(${force})`);
  }

  if (wantsDamage) {
    const dmg = extractNumberAfter(prompt, ['ลด', 'เลือด', 'ดาเมจ', 'damage', 'hurt'], 25, 1, 500);
    actionLines.push(`Player.damage(${dmg})${semi}`);
    usedSources.push(`API: Player.damage(${dmg})`);
  }

  if (wantsHeal) {
    const hp = extractNumberAfter(prompt, ['เพิ่ม', 'ฮีล', 'ฟื้น', 'heal'], 25, 1, 500);
    actionLines.push(`Player.heal(${hp})${semi}`);
    usedSources.push(`API: Player.heal(${hp})`);
  }

  if (wantsRespawn) {
    actionLines.push(`Player.respawn()${semi}`);
    usedSources.push('API: Player.respawn()');
  }

  if (wantsColor) {
    actionLines.push(`World.setObjectColor('${escapeSingleQuote(matchedObject)}', '${targetColor}')${semi}`);
    usedSources.push(
      `API: World.setObjectColor + วัตถุ '${matchedObject}'${colorMatch ? ` (${colorMatch.label})` : ''}`
    );
  }

  if (wantsAnim) {
    actionLines.push(
      `Humanoid.playAnimation('${escapeSingleQuote(matchedNpc)}', '${escapeSingleQuote(matchedAnim)}')${semi}`
    );
    usedSources.push(`API: Humanoid.playAnimation + '${matchedNpc}' -> '${matchedAnim}'`);
  }

  if (wantsAddItem) {
    const count = extractNumberAfter(prompt, ['จำนวน', 'ชิ้น', 'เหรียญ', 'count'], 1, 1, 99);
    actionLines.push(`Inventory.addItem('${escapeSingleQuote(matchedItem)}', '${targetColor === '#22c55e' ? '#f59e0b' : targetColor}', ${count})${semi}`);
    usedSources.push(`API: Inventory.addItem('${matchedItem}', x${count})`);
  }

  if (wantsEmit) {
    const evName = triggerTag !== 'trigger_1' ? `event_${triggerTag}` : 'customEvent';
    if (isK) {
      actionLines.push(`emit('${escapeSingleQuote(evName)}', { ok = true })`);
    } else {
      actionLines.push(`Events.emit('${escapeSingleQuote(evName)}', { ok: true });`);
    }
    usedSources.push(`API: Events.emit('${evName}')`);
  }

  if (wantsAnnounce) {
    const msg = wantsGameStart
      ? 'ยินดีต้อนรับเข้าสู่เกม!'
      : /ชนะ|win/.test(lower)
        ? 'มีผู้เล่นผ่านด่านแล้ว!'
        : `แจ้งเตือน: ${triggerTag}`;
    actionLines.push(`Chat.announce('${escapeSingleQuote(msg)}')${semi}`);
    usedSources.push('API: Chat.announce()');
  }

  if (wantsNotify || (actionLines.length === 0 && !rankedLearned.length)) {
    const msg = wantsDamage
      ? 'ระวัง! โดนกับดัก'
      : wantsHeal
        ? 'ฟื้นพลังชีวิตแล้ว!'
        : wantsBounce
          ? 'เด้งสูง!'
          : wantsRespawn
            ? 'กลับจุดเกิดแล้ว!'
            : wantsAddItem
              ? `ได้รับ ${matchedItem}!`
              : wantsGameStart
                ? 'พร้อมเริ่มผจญภัย!'
                : 'ทำงานสำเร็จ!';
    actionLines.push(`Player.notify('${escapeSingleQuote(msg)}')${semi}`);
    usedSources.push('API: Player.notify()');
  }

  // Build final combined script
  const blocks: string[] = [];
  if (wantsCounter) {
    blocks.push(isK ? 'local score = 0' : 'let score = 0;');
  }

  const indent = (lines: string[], pad = '  ') => lines.map((l) => pad + l).join('\n');

  if (wantsChatCmd) {
    const cmdMatch = prompt.match(/(\/[a-zA-Z0-9_-]{1,20})/);
    const cmd = cmdMatch
      ? cmdMatch[1]
      : wantsRespawn
        ? '/spawn'
        : wantsHeal
          ? '/heal'
          : wantsAddItem
            ? '/gift'
            : '/hello';
    usedSources.unshift(`Event: chatMessage ('${cmd}')`);
    if (isK) {
      blocks.push(
        `-- รวมโค้ดจากคลังความรู้: คำสั่งแชต ${cmd}\non('chatMessage', function(data)\n  if data.text == '${cmd}' then\n${indent(actionLines, '    ')}\n  end\nend)`
      );
    } else {
      blocks.push(
        `// รวมโค้ดจากคลังความรู้: คำสั่งแชต ${cmd}\nEvents.on('chatMessage', (data) => {\n  if (data.text === '${cmd}') {\n${indent(actionLines, '    ')}\n  }\n});`
      );
    }
  } else if (wantsItemUsed) {
    usedSources.unshift(`Event: itemUsed ('${matchedItem}')`);
    if (isK) {
      blocks.push(
        `-- รวมโค้ดจากคลังความรู้: ใช้ไอเทม ${matchedItem}\non('itemUsed', function(data)\n  if data.name == '${escapeSingleQuote(matchedItem)}' then\n${indent(actionLines, '    ')}\n  end\nend)`
      );
    } else {
      blocks.push(
        `// รวมโค้ดจากคลังความรู้: ใช้ไอเทม ${matchedItem}\nEvents.on('itemUsed', (data) => {\n  if (data.name === '${escapeSingleQuote(matchedItem)}') {\n${indent(actionLines, '    ')}\n  }\n});`
      );
    }
  } else if (wantsGameStart && !wantsTouch) {
    usedSources.unshift('Event: gameStart');
    if (isK) {
      blocks.push(
        `-- รวมโค้ดจากคลังความรู้: เมื่อเริ่มเกม\non('gameStart', function()\n${indent(actionLines, '  ')}\nend)`
      );
    } else {
      blocks.push(
        `// รวมโค้ดจากคลังความรู้: เมื่อเริ่มเกม\nEvents.on('gameStart', () => {\n${indent(actionLines, '  ')}\n});`
      );
    }
  } else if (wantsTouch || actionLines.length > 0) {
    usedSources.unshift(
      matchedTag
        ? `Event: touchTrigger ('${triggerTag}' จากในฉาก/คำสั่ง)`
        : `Event: touchTrigger ('${triggerTag}')`
    );
    if (isK) {
      blocks.push(
        `-- รวมโค้ดจากคลังความรู้: เมื่อชน Trigger '${triggerTag}'\non('touchTrigger', function(data)\n  if data.tag == '${escapeSingleQuote(triggerTag)}' then\n${indent(actionLines, '    ')}\n  end\nend)`
      );
    } else {
      blocks.push(
        `// รวมโค้ดจากคลังความรู้: เมื่อชน Trigger '${triggerTag}'\nEvents.on('touchTrigger', (data) => {\n  if (data.tag === '${escapeSingleQuote(triggerTag)}') {\n${indent(actionLines, '    ')}\n  }\n});`
      );
    }
  }

  // Merge top matching learned entry if user taught one matching this prompt
  const bestLearned = rankedLearned.find(({ entry }) => {
    const candidate = isK ? entry.codeKscript : entry.codeJs;
    return candidate && candidate.trim().length > 0;
  });

  if (bestLearned) {
    const snippet = (isK ? bestLearned.entry.codeKscript : bestLearned.entry.codeJs).trim();
    matchedEntryIds.push(bestLearned.entry.id);
    usedSources.push(`ความจำที่เรียนรู้ไว้: ${bestLearned.entry.title}`);
    if (actionLines.length <= 1 && !wantsChatCmd && !wantsTouch && !wantsGameStart && !wantsItemUsed) {
      blocks.length = 0;
      blocks.push(snippet);
    } else {
      blocks.push(
        isK
          ? `-- เสริมจากคลังความรู้ที่เรียนรู้ไว้: ${bestLearned.entry.title}\n${snippet}`
          : `// เสริมจากคลังความรู้ที่เรียนรู้ไว้: ${bestLearned.entry.title}\n${snippet}`
      );
    }
  }

  const finalCode = blocks.join('\n\n').trim() + '\n';
  const outFilter = filterGeneratedCode(finalCode, language);
  const syntax = checkScriptSyntax(finalCode, language);

  return {
    ok: outFilter.allowed,
    code: outFilter.allowed ? finalCode : '',
    explanation: outFilter.allowed
      ? `หยิบและรวมข้อมูล ${usedSources.length} ส่วนให้เข้ากันเป็นโค้ด ${isK ? 'KoraScript' : 'Safe JS'} พร้อมใช้งานแล้ว`
      : outFilter.reason || 'โค้ดไม่ผ่านตัวกรองความปลอดภัย',
    usedSources,
    matchedEntryIds,
    filter: outFilter,
    syntax,
    engine: 'knowledge_learner',
  };
}

/**
 * Generates a structured coding-only context bundle containing real KoraBox APIs,
 * scene triggers/objects/animations, and matching learned snippets for external agents.
 */
export function buildAgentContextPrompt(
  prompt: string,
  language: ScriptLanguage,
  projectKnowledge: ProjectKnowledgeSummary,
  learnedMemory: LearnedKnowledgeEntry[]
): string {
  const isK = language === 'kscript';
  const relevantLearned = learnedMemory
    .slice(0, 5)
    .map((m) => `- ${m.title}: ${m.description}`)
    .join('\n');

  return [
    `[KoraBox Coding-Only Context | Language: ${isK ? 'KoraScript (Lua-like)' : 'Safe JavaScript'}]`,
    `Allowed Sandbox API ONLY:`,
    `- Events.on('gameStart'|'touchTrigger'|'chatMessage'|'itemUsed', fn)`,
    `- Events.emit(eventName, payload)`,
    `- Player.notify(msg), Player.bounce(forceY), Player.respawn(), Player.damage(n), Player.heal(n)`,
    `- World.setObjectColor(idOrName, '#rrggbb')`,
    `- Humanoid.playAnimation(idOrName, clipName)`,
    `- Inventory.addItem(name, '#rrggbb', count)`,
    `- Chat.announce(msg), Log.info(msg), Log.warn(msg)`,
    `DO NOT use window, document, fetch, WebSocket, eval, Function, localStorage, or infinite loops.`,
    ``,
    `Scene Context:`,
    `- Trigger tags: ${projectKnowledge.triggerTags.join(', ') || '(none)'}`,
    `- Objects: ${projectKnowledge.objectNames.slice(0, 12).join(', ') || '(none)'}`,
    `- NPCs: ${projectKnowledge.npcNames.join(', ') || '(none)'}`,
    `- Animations: ${projectKnowledge.animationNames.join(', ') || '(none)'}`,
    `- Items: ${projectKnowledge.itemNames.join(', ') || '(none)'}`,
    relevantLearned ? `\nLearned Patterns:\n${relevantLearned}` : '',
    ``,
    `Task: ${prompt}`,
    `Return ONLY working ${isK ? 'KoraScript' : 'JavaScript'} code using the API above.`,
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}
