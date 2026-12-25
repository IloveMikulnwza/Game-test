import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCode2,
  GraduationCap,
  Plus,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createId } from '../engine/coreKernel.ts';
import { checkScriptSyntax, detectScriptLanguage } from '../engine/sandbox.ts';
import type {
  AnimationClip,
  LogicNode,
  SceneObject,
  ScriptAsset,
  ScriptLanguage,
} from '../engine/types.ts';
import { CodeAssistantSidebar, type AssistantSidebarTab } from './CodeAssistantSidebar.tsx';

interface CodeEditorProps {
  scripts: ScriptAsset[];
  scriptLanguage?: ScriptLanguage;
  projectObjects?: SceneObject[];
  projectAnimations?: AnimationClip[];
  projectNodes?: LogicNode[];
  onChangeLanguage?: (lang: ScriptLanguage) => void;
  onChange: (scripts: ScriptAsset[]) => void;
}

const JS_SNIPPETS: { label: string; code: string }[] = [
  {
    label: 'รับ Trigger',
    code: `\nEvents.on('touchTrigger', (data) => {\n  Log.info('แตะแท็ก: ' + data.tag);\n});\n`,
  },
  {
    label: 'แท่นกระโดด',
    code: `\nEvents.on('touchTrigger', (data) => {\n  if (data.tag === 'jump') {\n    Player.bounce(18);\n    Player.notify('เด้งสูง!');\n  }\n});\n`,
  },
  {
    label: 'กับดัก / ฮีล',
    code: `\nEvents.on('touchTrigger', (data) => {\n  if (data.tag === 'lava') {\n    Player.damage(25);\n    Player.notify('โดนลาวา -25 HP');\n  } else if (data.tag === 'heal') {\n    Player.heal(25);\n  }\n});\n`,
  },
  {
    label: 'คำสั่งแชต',
    code: `\nEvents.on('chatMessage', (data) => {\n  if (data.text === '/respawn') {\n    Player.respawn();\n    Chat.announce('กลับจุดเกิดแล้ว!');\n  }\n});\n`,
  },
  {
    label: 'เล่นอนิเมชั่น',
    code: `\nHumanoid.playAnimation('GuideNPC', 'Wave');\n`,
  },
  {
    label: 'เพิ่มไอเทม',
    code: `\nInventory.addItem('ดาบฝึกหัด', '#38bdf8', 1);\n`,
  },
  {
    label: 'เปลี่ยนสีวัตถุ',
    code: `\nWorld.setObjectColor('jump_pad_1', '#10b981');\n`,
  },
];

const KSCRIPT_SNIPPETS: { label: string; code: string }[] = [
  {
    label: 'รับ Trigger',
    code: `\non('touchTrigger', function(data)\n  print('แตะแท็ก: ' .. data.tag)\n  Humanoid.playAnimation('GuideNPC', 'Wave')\nend)\n`,
  },
  {
    label: 'แท่นกระโดด',
    code: `\non('touchTrigger', function(data)\n  if data.tag == 'jump' then\n    Player.bounce(18)\n    Player.notify('เด้งสูง!')\n  end\nend)\n`,
  },
  {
    label: 'ตัวแปร & เงื่อนไข',
    code: `\nlocal score = 10\nif score >= 10 then\n  Chat.announce('คะแนนครบแล้ว!')\nend\n`,
  },
  {
    label: 'คำสั่งแชต',
    code: `\non('chatMessage', function(data)\n  if data.text == '/spawn' then\n    Player.respawn()\n  end\nend)\n`,
  },
  {
    label: 'เพิ่มไอเทม',
    code: `\nInventory.addItem('เหรียญพิเศษ', '#f59e0b', 1)\n`,
  },
];

interface ApiDocGroup {
  title: string;
  accent: string;
  items: { sig: string; desc: string; exampleJs: string; exampleK: string }[];
}

const API_DOCS: ApiDocGroup[] = [
  {
    title: 'Events — รับและส่งอีเวนต์',
    accent: 'text-sky-400',
    items: [
      {
        sig: "Events.on('gameStart', fn)",
        desc: 'ทำงานทันทีเมื่อผู้เล่นเข้าสู่เกม',
        exampleJs: "Events.on('gameStart', () => {\n  Chat.announce('ยินดีต้อนรับสู่เกม!');\n});\n",
        exampleK: "on('gameStart', function()\n  Chat.announce('ยินดีต้อนรับสู่เกม!')\nend)\n",
      },
      {
        sig: "Events.on('touchTrigger', (data) => ...)",
        desc: 'ทำงานเมื่อผู้เล่นชน Trigger หรือเก็บไอเทม (มี data.tag)',
        exampleJs: "Events.on('touchTrigger', (data) => {\n  if (data.tag === 'win') {\n    Player.notify('ชนะแล้ว!');\n  }\n});\n",
        exampleK: "on('touchTrigger', function(data)\n  if data.tag == 'win' then\n    Player.notify('ชนะแล้ว!')\n  end\nend)\n",
      },
      {
        sig: "Events.on('chatMessage', (data) => ...)",
        desc: 'ทำงานเมื่อมีคนพิมพ์แชต (มี data.text)',
        exampleJs: "Events.on('chatMessage', (data) => {\n  if (data.text === '/hello') Chat.announce('สวัสดี!');\n});\n",
        exampleK: "on('chatMessage', function(data)\n  if data.text == '/hello' then Chat.announce('สวัสดี!') end\nend)\n",
      },
      {
        sig: "Events.on('itemUsed', (data) => ...)",
        desc: 'ทำงานเมื่อผู้เล่นกดใช้ไอเทมใน Hotbar (มี data.name)',
        exampleJs: "Events.on('itemUsed', (data) => {\n  if (data.name === 'ยาฟื้นฟู') Player.heal(30);\n});\n",
        exampleK: "on('itemUsed', function(data)\n  if data.name == 'ยาฟื้นฟู' then Player.heal(30) end\nend)\n",
      },
      {
        sig: "Events.on('guiClick', (data) => ...)",
        desc: 'ทำงานเมื่อผู้เล่นกดปุ่ม GUI ที่ตั้ง Action เป็น emit_event (มี data.name, data.eventName, data.text)',
        exampleJs: "Events.on('guiClick', (data) => {\n  if (data.eventName === 'openShop') {\n    Player.notify('เปิดร้านค้าแล้ว!');\n  }\n});\n",
        exampleK: "on('guiClick', function(data)\n  if data.eventName == 'openShop' then\n    Player.notify('เปิดร้านค้าแล้ว!')\n  end\nend)\n",
      },
      {
        sig: "Events.emit('ชื่ออีเวนต์', payload)",
        desc: 'ส่งอีเวนต์เองเพื่อเชื่อมระหว่างสคริปต์และโหนด (จำกัดความลึก 12 ชั้น)',
        exampleJs: "Events.emit('myEvent', { score: 1 });\n",
        exampleK: "emit('myEvent', { score: 1 })\n",
      },
    ],
  },
  {
    title: 'Player — ควบคุมผู้เล่น',
    accent: 'text-emerald-400',
    items: [
      {
        sig: 'Player.notify(message)',
        desc: 'แสดงข้อความแจ้งเตือน (Toast) บนหน้าจอผู้เล่น',
        exampleJs: "Player.notify('เก็บเหรียญได้แล้ว!');\n",
        exampleK: "Player.notify('เก็บเหรียญได้แล้ว!')\n",
      },
      {
        sig: 'Player.bounce(forceY)',
        desc: 'ดีดผู้เล่นขึ้นด้านบน (ค่าระหว่าง 4–35)',
        exampleJs: 'Player.bounce(20);\n',
        exampleK: 'Player.bounce(20)\n',
      },
      {
        sig: 'Player.respawn()',
        desc: 'ส่งผู้เล่นกลับไปจุดเกิด (Spawn)',
        exampleJs: 'Player.respawn();\n',
        exampleK: 'Player.respawn()\n',
      },
      {
        sig: 'Player.damage(amount) / Player.heal(amount)',
        desc: 'ลดหรือเพิ่มพลังชีวิต HP ของผู้เล่น',
        exampleJs: 'Player.damage(20);\n',
        exampleK: 'Player.damage(20)\n',
      },
    ],
  },
  {
    title: 'World & Humanoid — วัตถุและตัวละคร',
    accent: 'text-amber-400',
    items: [
      {
        sig: "World.setObjectColor(idOrName, '#rrggbb')",
        desc: 'เปลี่ยนสีวัตถุในฉากแบบเรียลไทม์ด้วย ID หรือชื่อวัตถุ',
        exampleJs: "World.setObjectColor('Door1', '#22c55e');\n",
        exampleK: "World.setObjectColor('Door1', '#22c55e')\n",
      },
      {
        sig: 'Humanoid.playAnimation(idOrName, clipName)',
        desc: 'สั่ง NPC/Humanoid เล่นคลิปอนิเมชั่น เช่น Wave, Idle, Jump',
        exampleJs: "Humanoid.playAnimation('GuideNPC', 'Wave');\n",
        exampleK: "Humanoid.playAnimation('GuideNPC', 'Wave')\n",
      },
    ],
  },
  {
    title: 'Inventory, Chat & Log',
    accent: 'text-violet-400',
    items: [
      {
        sig: "Inventory.addItem(name, '#color', count)",
        desc: 'เพิ่มไอเทมลงช่องเก็บของ Hotbar ของผู้เล่น',
        exampleJs: "Inventory.addItem('กุญแจทอง', '#f59e0b', 1);\n",
        exampleK: "Inventory.addItem('กุญแจทอง', '#f59e0b', 1)\n",
      },
      {
        sig: 'Chat.announce(message)',
        desc: 'ส่งข้อความประกาศลงห้องแชตของเกม',
        exampleJs: "Chat.announce('เริ่มรอบใหม่แล้ว!');\n",
        exampleK: "Chat.announce('เริ่มรอบใหม่แล้ว!')\n",
      },
      {
        sig: 'Log.info(msg) / Log.warn(msg)',
        desc: 'พิมพ์ข้อความไว้ดูในแผง Output เพื่อตรวจบั๊ก',
        exampleJs: "Log.info('ค่าตัวแปรทำงานปกติ');\n",
        exampleK: "print('ค่าตัวแปรทำงานปกติ')\n",
      },
    ],
  },
];

interface LanguageGuideItem {
  token: string;
  howToRead: string;
  role: string;
  sample: string;
}

const KORASCRIPT_GUIDE: LanguageGuideItem[] = [
  {
    token: '-- ข้อความ',
    howToRead: 'เขียนไว้หน้าคำอธิบาย (เทียบ JS: // ข้อความ)',
    role: 'คอมเมนต์ไว้กันลืม ไม่ถูกรันเป็นโค้ด',
    sample: '-- อธิบายการทำงานของโค้ดส่วนนี้\n',
  },
  {
    token: 'local x = 10',
    howToRead: 'สร้างตัวแปรชื่อ x เก็บค่า 10 (เทียบ JS: let x = 10;)',
    role: 'เก็บตัวเลข/ข้อความไว้คำนวณหรือนับคะแนน',
    sample: 'local score = 0\n',
  },
  {
    token: 'if ... then ... end',
    howToRead: 'ถ้าเงื่อนไขเป็นจริงให้ทำบรรทัดข้างใน แล้วปิดด้วย end',
    role: 'ใช้ตรวจแท็ก Trigger, ข้อความแชต หรือคะแนน',
    sample: "if data.tag == 'jump' then\n  Player.bounce(18)\nend\n",
  },
  {
    token: "on('อีเวนต์', function(data) ... end)",
    howToRead: 'ดักเหตุการณ์ที่เกิดขึ้นในเกม แล้วรับข้อมูลผ่าน data',
    role: 'จุดเริ่มต้นให้โค้ดทำงานเมื่อเริ่มเกม/ชน/แชต',
    sample: "on('touchTrigger', function(data)\n  print('แตะ: ' .. data.tag)\nend)\n",
  },
  {
    token: "emit('ชื่อ', payload)",
    howToRead: 'ส่งสัญญาณออกไปยังโหนดหรือสคริปต์อื่น',
    role: 'ประสานงานระหว่างโค้ดกับโหนดภาพ',
    sample: "emit('myEvent', { ok = true })\n",
  },
  {
    token: 'print(...) / .. / ~=',
    howToRead: 'print=แสดงผล, ..=ต่อข้อความ, ~= แปลว่าไม่เท่ากับ',
    role: 'ใช้ตรวจบั๊กและเชื่อมข้อความกับตัวแปร',
    sample: "if data.tag ~= '' then\n  print('แท็กคือ ' .. data.tag)\nend\n",
  },
  {
    token: 'and / or / not / nil',
    howToRead: 'และ / หรือ / ไม่ / ค่าว่าง (null)',
    role: 'รวมเงื่อนไขหลายอย่างเข้าด้วยกัน',
    sample: "if data ~= nil and data.tag == 'win' then\n  Player.notify('ชนะ!')\nend\n",
  },
  {
    token: 'Events.onScript(function(data) ... end)',
    howToRead: 'รับคำสั่งตรงจากโหนด "สั่งรันสคริปต์ตามชื่อ"',
    role: 'ให้โหนดสั่งสคริปต์ไฟล์นี้ทำงานเฉพาะเจาะจง',
    sample: "Events.onScript(function(data)\n  print('โหนดสั่งรันไฟล์นี้แล้ว')\nend)\n",
  },
];

const JS_GUIDE: LanguageGuideItem[] = [
  {
    token: 'let x = 10;',
    howToRead: 'ประกาศตัวแปรชื่อ x (เปลี่ยนค่าได้ภายหลัง)',
    role: 'เก็บคะแนน สถานะ หรือข้อความชั่วคราว',
    sample: 'let score = 0;\n',
  },
  {
    token: "Events.on('ชื่อ', (data) => { ... });",
    howToRead: 'ดักอีเวนต์จากเกมหรือโหนด แล้วรับข้อมูลผ่าน data',
    role: 'ใช้เริ่มทำงานเมื่อชน Trigger/พิมพ์แชต/เริ่มเกม',
    sample: "Events.on('touchTrigger', (data) => {\n  Log.info('แตะพาร์ท: ' + data.partName);\n});\n",
  },
  {
    token: 'if (a === b) { ... }',
    howToRead: 'ถ้า a เท่ากับ b เป๊ะๆ ให้ทำงานในวงเล็บปีกกา',
    role: 'แยกเงื่อนไข เช่น แท็ก jump กับ lava',
    sample: "if (data.tag === 'jump') {\n  Player.bounce(18);\n}\n",
  },
  {
    token: 'Events.onScript((data) => { ... });',
    howToRead: 'รอรับคำสั่งตรงจากโหนด "สั่งรันสคริปต์ตามชื่อ"',
    role: 'ประสานงานระหว่างโหนดกับสคริปต์ไฟล์นี้',
    sample: "Events.onScript((data) => {\n  Player.notify('รัน ' + Script.name + ' แล้ว');\n});\n",
  },
];

const KEYWORDS = new Set([
  'if', 'else', 'elseif', 'then', 'end', 'for', 'while', 'do', 'repeat', 'until',
  'return', 'break', 'continue', 'function', 'local', 'let', 'const', 'var',
  'true', 'false', 'null', 'undefined', 'nil', 'and', 'or', 'not',
  'new', 'try', 'catch', 'finally', 'throw', 'async', 'await', 'switch', 'case', 'default', 'in', 'of',
]);

const ENGINE_APIS = new Set([
  'Events', 'Player', 'World', 'Humanoid', 'Inventory', 'Chat', 'Log', 'UI', 'Audio', 'Sound', 'Effects', 'Script', 'Timer', 'Math', 'JSON',
]);

const KNOWN_GLOBAL_FUNCS = new Set([
  'on', 'emit', 'print', 'warn', 'error', 'Number', 'String', 'Boolean', 'Array', 'Object', 'parseInt', 'parseFloat', 'isNaN',
]);

const DANGEROUS_GLOBALS = new Set([
  'window', 'document', 'eval', 'Function', 'fetch', 'XMLHttpRequest', 'localStorage', 'sessionStorage', 'globalThis',
]);

const TOKEN_REGEX = /(\/\/[^\n]*|--[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|\.\.|~=|===|!==|==|!=|<=|>=|=>|[+\-*/%=<>!&|?:.,;()[\]{}])/g;

function highlightCodeLine(line: string, isKScript: boolean): ReactNode[] {
  if (!line) return ['\u00A0'];
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(<span key={`t${keyIdx++}`}>{line.slice(lastIndex, match.index)}</span>);
    }
    const tok = match[0];
    const nextChar = line[match.index + tok.length] ?? '';
    const nextNonSpace = line.slice(match.index + tok.length).trimStart()[0] ?? '';

    if (tok.startsWith('//') || tok.startsWith('/*') || (isKScript && tok.startsWith('--'))) {
      nodes.push(<span key={`c${keyIdx++}`} className="text-slate-500 italic">{tok}</span>);
    } else if (tok === '--' || tok.startsWith('--')) {
      nodes.push(<span key={`c${keyIdx++}`} className="text-slate-500 italic">{tok}</span>);
    } else if (tok.startsWith("'") || tok.startsWith('"') || tok.startsWith('`')) {
      nodes.push(<span key={`s${keyIdx++}`} className="text-emerald-300">{tok}</span>);
    } else if (/^\d/.test(tok)) {
      nodes.push(<span key={`n${keyIdx++}`} className="text-amber-300">{tok}</span>);
    } else if (DANGEROUS_GLOBALS.has(tok)) {
      nodes.push(
        <span
          key={`d${keyIdx++}`}
          className="text-red-300 underline decoration-wavy decoration-red-400"
          title="คำสั่งนี้ถูกบล็อกใน Sandbox เพื่อความปลอดภัย"
        >
          {tok}
        </span>
      );
    } else if (KEYWORDS.has(tok)) {
      nodes.push(<span key={`k${keyIdx++}`} className="text-fuchsia-300 font-semibold">{tok}</span>);
    } else if (ENGINE_APIS.has(tok)) {
      nodes.push(<span key={`a${keyIdx++}`} className="text-sky-300 font-semibold">{tok}</span>);
    } else if (KNOWN_GLOBAL_FUNCS.has(tok) && (nextChar === '(' || nextNonSpace === '(')) {
      nodes.push(<span key={`g${keyIdx++}`} className="text-yellow-200 font-medium">{tok}</span>);
    } else if (/^[A-Za-z_]/.test(tok) && (nextChar === '(' || nextNonSpace === '(')) {
      nodes.push(<span key={`f${keyIdx++}`} className="text-amber-200">{tok}</span>);
    } else if (/^[A-Za-z_]/.test(tok) && match.index > 0 && line[match.index - 1] === '.') {
      nodes.push(<span key={`p${keyIdx++}`} className="text-cyan-200">{tok}</span>);
    } else if (/^[=+\-*/%<>!&|?:.~]+$/.test(tok)) {
      nodes.push(<span key={`o${keyIdx++}`} className="text-sky-200/80">{tok}</span>);
    } else if (/^[()[\]{},;]$/.test(tok)) {
      nodes.push(<span key={`b${keyIdx++}`} className="text-slate-400">{tok}</span>);
    } else {
      nodes.push(<span key={`i${keyIdx++}`} className="text-slate-100">{tok}</span>);
    }
    lastIndex = match.index + tok.length;
  }

  if (lastIndex < line.length) {
    nodes.push(<span key={`e${keyIdx++}`}>{line.slice(lastIndex)}</span>);
  }
  return nodes;
}

function extractErrorLine(errorMsg: string | undefined, code: string): number | null {
  if (!errorMsg) return null;
  const lineMatch = errorMsg.match(/(?:line|บรรทัด)\s*(\d+)/i) || errorMsg.match(/<anonymous>:(\d+):/);
  if (lineMatch) {
    const raw = Number.parseInt(lineMatch[1], 10);
    // new Function wraps user code with 2 header lines in V8 stack traces
    if (Number.isFinite(raw) && raw > 0) {
      return Math.max(1, errorMsg.includes('<anonymous>') ? raw - 2 : raw);
    }
  }
  const totalLines = code.split('\n').length;
  if (/unexpected end of input/i.test(errorMsg)) return totalLines;
  return null;
}

export function CodeEditor({
  scripts,
  scriptLanguage = 'hybrid',
  projectObjects = [],
  projectAnimations = [],
  projectNodes = [],
  onChangeLanguage,
  onChange,
}: CodeEditorProps) {
  const [activeId, setActiveId] = useState<string | null>(scripts[0]?.id ?? null);
  const [syntaxResult, setSyntaxResult] = useState<{ ok: boolean; error?: string } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<AssistantSidebarTab>('ai');
  const [showTopGuide, setShowTopGuide] = useState<boolean>(scriptLanguage === 'kscript');
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const activeScript = scripts.find((s) => s.id === activeId) ?? scripts[0] ?? null;
  const detectedLang = activeScript
    ? detectScriptLanguage(activeScript.code, activeScript.name, scriptLanguage)
    : scriptLanguage === 'kscript'
      ? 'kscript'
      : 'js';
  const isKScript = detectedLang === 'kscript';
  const snippets = isKScript ? KSCRIPT_SNIPPETS : JS_SNIPPETS;
  const guideItems = isKScript ? KORASCRIPT_GUIDE : JS_GUIDE;

  // Automatically reveal the top teaching banner when opening/switching to KoraScript
  useEffect(() => {
    if (detectedLang === 'kscript' || scriptLanguage === 'kscript') {
      setShowTopGuide(true);
    }
  }, [detectedLang, scriptLanguage]);

  // Live debounced syntax check so creators immediately see if their code is valid
  useEffect(() => {
    if (!activeScript) {
      setSyntaxResult(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setSyntaxResult(checkScriptSyntax(activeScript.code, scriptLanguage, activeScript.name));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [activeScript?.id, activeScript?.code, activeScript?.name, scriptLanguage]);

  const errorLine = syntaxResult && !syntaxResult.ok ? extractErrorLine(syntaxResult.error, activeScript?.code || '') : null;

  const highlightedLines = useMemo(() => {
    const rawLines = (activeScript?.code || '').split('\n');
    return rawLines.map((line) => highlightCodeLine(line, isKScript));
  }, [activeScript?.code, isKScript]);

  const addScript = (customName?: string, customCode?: string) => {
    const ext = isKScript ? 'kscript' : 'js';
    const starterCode =
      customCode !== undefined
        ? customCode
        : isKScript
          ? `-- สคริปต์ KoraScript (คล้าย Lua) ทำงานใน Sandbox ปลอดภัย\non('gameStart', function()\n  print('KoraScript พร้อมทำงาน')\n  Humanoid.playAnimation('GuideNPC', 'Wave')\nend)\n`
          : `// สคริปต์ทำงานใน Sandbox ปลอดภัย\nEvents.on('gameStart', () => {\n  Log.info('พร้อมทำงาน');\n});\n`;

    const newScript: ScriptAsset = {
      id: createId('script'),
      name: (customName || `Script_${scripts.length + 1}.${ext}`).slice(0, 48),
      enabled: true,
      updatedAt: Date.now(),
      code: starterCode,
    };
    onChange([...scripts, newScript]);
    setActiveId(newScript.id);
    setSyntaxResult(null);
  };

  const deleteScript = (id: string) => {
    const next = scripts.filter((s) => s.id !== id);
    onChange(next);
    if (activeId === id) setActiveId(next[0]?.id ?? null);
    setSyntaxResult(null);
  };

  const updateActive = (patch: Partial<ScriptAsset>) => {
    if (!activeScript) return;
    onChange(
      scripts.map((s) => (s.id === activeScript.id ? { ...s, ...patch, updatedAt: Date.now() } : s))
    );
  };

  const insertCode = (snippet: string) => {
    if (!activeScript) {
      addScript(undefined, snippet);
      return;
    }
    const prefix = activeScript.code && !activeScript.code.endsWith('\n') ? '\n' : '';
    updateActive({ code: activeScript.code + prefix + snippet });
  };

  const replaceActiveCode = (nextCode: string) => {
    if (!activeScript) {
      addScript(undefined, nextCode);
      return;
    }
    updateActive({ code: nextCode });
  };

  const runCheck = () => {
    if (!activeScript) return;
    setSyntaxResult(checkScriptSyntax(activeScript.code, scriptLanguage, activeScript.name));
  };

  const toggleSidebarTab = (tab: AssistantSidebarTab) => {
    if (sidebarOpen && sidebarTab === tab) {
      setSidebarOpen(false);
    } else {
      setSidebarTab(tab);
      setSidebarOpen(true);
    }
  };

  const lineCount = Math.max(1, (activeScript?.code || '').split('\n').length);

  return (
    <div className="flex flex-col md:flex-row flex-1 min-h-0 min-w-0 overflow-hidden bg-[#111317]">
      {/* Script List */}
      <aside className="w-full md:w-48 lg:w-56 max-h-[24dvh] md:max-h-none shrink-0 bg-[#181b22] border-b md:border-b-0 md:border-r border-[#282e3a] flex flex-col">
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#282e3a]">
          <h2 className="text-xs font-semibold text-slate-100 truncate">
            {isKScript ? 'สคริปต์ (KoraScript)' : scriptLanguage === 'hybrid' ? 'สคริปต์ (Hybrid)' : 'สคริปต์ (Safe JS)'}
          </h2>
          <button
            type="button"
            onClick={() => addScript()}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-[#20242d] hover:bg-[#2a303c] text-slate-200 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>สร้าง</span>
          </button>
        </div>

        {/* Language Selector */}
        {onChangeLanguage && (
          <div className="px-3 py-2 border-b border-[#282e3a] bg-[#14171d] space-y-1">
            <div className="text-[10px] text-slate-500">ภาษาโค้ดของเกม</div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'js', label: 'JS' },
                  { id: 'kscript', label: 'Kora' },
                  { id: 'hybrid', label: 'Hybrid' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onChangeLanguage(item.id);
                    setSyntaxResult(null);
                  }}
                  className={`py-1 rounded text-[11px] font-medium cursor-pointer ${
                    scriptLanguage === item.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-[#20242d] text-slate-300 hover:bg-[#2a303c]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto py-1">
          {scripts.length === 0 ? (
            <div className="p-4 text-xs text-slate-500 text-center">ยังไม่มีสคริปต์ กด "สร้าง" เพื่อเพิ่ม</div>
          ) : (
            scripts.map((s) => {
              const isSelected = activeScript?.id === s.id;
              return (
                <div
                  key={s.id}
                  onClick={() => {
                    setActiveId(s.id);
                    setSyntaxResult(null);
                  }}
                  className={`group flex items-center gap-2 px-3 py-2 text-xs cursor-pointer ${
                    isSelected ? 'bg-blue-600/20 text-blue-200' : 'text-slate-300 hover:bg-[#20242d]'
                  }`}
                >
                  <FileCode2 className={`w-3.5 h-3.5 shrink-0 ${s.enabled ? 'text-blue-400' : 'text-slate-600'}`} />
                  <span className={`flex-1 truncate ${!s.enabled ? 'opacity-45 line-through' : ''}`}>
                    {s.name}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteScript(s.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-red-400 cursor-pointer"
                    title="ลบสคริปต์"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="p-3 border-t border-[#282e3a] bg-[#14171d] space-y-1.5 text-[11px] text-slate-400">
          <div className="flex items-center gap-1.5 text-slate-300 font-medium">
            <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>ขอบเขต Sandbox</span>
          </div>
          <p className="leading-relaxed">
            {isKScript
              ? 'รองรับคำสั่งสไตล์ Lua: -- คอมเมนต์, local, if..then..end, function..end, print(), on()'
              : 'เรียกใช้ API ของเกมได้ปลอดภัย แยกขาดจากโค้ดหลัก พร้อมตัดลูปค้างอัตโนมัติ (0.8 วินาที)'}
          </p>
        </div>
      </aside>

      {/* Main Editor */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {!activeScript ? (
          <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
            เลือกหรือสร้างสคริปต์เพื่อเริ่มเขียนโค้ด
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-[#282e3a] bg-[#181b22]">
              <div className="flex items-center gap-3 min-w-0">
                <input
                  type="text"
                  value={activeScript.name}
                  onChange={(e) => updateActive({ name: e.target.value.slice(0, 48) })}
                  className="bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1 text-xs font-mono-num text-slate-100 outline-none w-36 sm:w-48 min-w-0"
                />
                <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={activeScript.enabled}
                    onChange={(e) => updateActive({ enabled: e.target.checked })}
                    className="accent-blue-500"
                  />
                  <span>เปิดใช้งาน</span>
                </label>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => toggleSidebarTab('ai')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs cursor-pointer whitespace-nowrap ${
                    sidebarOpen && (sidebarTab === 'ai' || sidebarTab === 'knowledge')
                      ? 'bg-sky-600/25 text-sky-200 border border-sky-500/40'
                      : 'bg-[#20242d] hover:bg-[#2a303c] text-slate-200'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI ผู้ช่วยโค้ด</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleSidebarTab('docs')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs cursor-pointer whitespace-nowrap ${
                    sidebarOpen && sidebarTab === 'docs'
                      ? 'bg-sky-600/25 text-sky-200 border border-sky-500/40'
                      : 'bg-[#20242d] hover:bg-[#2a303c] text-slate-200'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>คู่มือ API</span>
                </button>
                <button
                  type="button"
                  onClick={runCheck}
                  className="px-3 py-1 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  ตรวจไวยากรณ์
                </button>
              </div>
            </div>

            {/* Quick snippets + Top Language Guide Toggle */}
            <div className="flex items-center justify-between gap-2 px-4 py-1.5 border-b border-[#282e3a] bg-[#14171d] overflow-x-auto">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                <span className="text-[11px] text-slate-500 shrink-0 mr-1">แทรกคำสั่ง:</span>
                {snippets.map((sn) => (
                  <button
                    key={sn.label}
                    type="button"
                    onClick={() => insertCode(sn.code)}
                    className="px-2 py-0.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-[11px] text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    + {sn.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowTopGuide((p) => !p)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] whitespace-nowrap shrink-0 cursor-pointer border ${
                  showTopGuide
                    ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                    : 'bg-[#20242d] border-[#282e3a] text-slate-300 hover:bg-[#2a303c]'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5" />
                <span>{isKScript ? 'คู่มือภาษา KoraScript' : 'คู่มือภาษา JS'}</span>
                {showTopGuide ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>

            {/* Top-of-Editor Language Reference & Teaching Section */}
            {showTopGuide && (
              <div className="px-4 py-2.5 border-b border-amber-500/25 bg-[#161922] space-y-2 max-h-[28dvh] overflow-y-auto shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                    <GraduationCap className="w-4 h-4 shrink-0" />
                    <span>
                      {isKScript
                        ? 'สอนอ่าน / เขียน / ใช้ภาษา KoraScript (ภาษาสคริปต์สไตล์ Lua ของเว็บ)'
                        : 'สอนอ่าน / เขียน / ใช้ภาษา Safe JavaScript (KoraBox Sandbox)'}
                    </span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 font-mono-num">
                    ตรวจพบ: {isKScript ? 'KoraScript → แปลงอัตโนมัติ' : 'Safe JS'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                  {guideItems.map((item) => (
                    <div
                      key={item.token}
                      className="rounded-md bg-[#111317] border border-[#282e3a] p-2 space-y-1 flex flex-col justify-between"
                    >
                      <div className="space-y-0.5">
                        <code className="text-[10.5px] font-mono-num text-amber-200 break-all block">
                          {item.token}
                        </code>
                        <div className="text-[10px] text-slate-300 leading-snug">{item.howToRead}</div>
                        <div className="text-[10px] text-slate-400 leading-snug">หน้าที่: {item.role}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => insertCode(item.sample)}
                        className="mt-1 self-start px-1.5 py-0.5 rounded bg-sky-600/20 hover:bg-sky-600/35 text-[9.5px] text-sky-300 cursor-pointer"
                      >
                        + แทรกตัวอย่าง
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {syntaxResult && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs border-b ${
                  syntaxResult.ok
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                    : 'bg-red-500/10 border-red-500/25 text-red-300'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {syntaxResult.ok ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>โค้ดถูกต้อง พร้อมใช้งาน ({isKScript ? 'KoraScript' : 'Safe JS'})</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {errorLine ? `บรรทัด ${errorLine}: ` : ''}
                        {syntaxResult.error}
                      </span>
                    </>
                  )}
                </div>
                <div className="hidden lg:flex items-center gap-2.5 text-[10px] text-slate-400 shrink-0">
                  <span><span className="inline-block w-2 h-2 rounded-full bg-fuchsia-300 mr-1" />คำสั่ง</span>
                  <span><span className="inline-block w-2 h-2 rounded-full bg-sky-300 mr-1" />API เกม</span>
                  <span><span className="inline-block w-2 h-2 rounded-full bg-amber-200 mr-1" />ฟังก์ชัน</span>
                  <span><span className="inline-block w-2 h-2 rounded-full bg-emerald-300 mr-1" />ข้อความ</span>
                  <span><span className="inline-block w-2 h-2 rounded-full bg-amber-300 mr-1" />ตัวเลข</span>
                </div>
              </div>
            )}

            <div className="flex-1 flex min-h-0 overflow-hidden bg-[#0f1217] font-mono-num text-[13px] leading-6">
              <div
                ref={gutterRef}
                className="py-3 px-2.5 text-right text-slate-600 select-none bg-[#11141a] border-r border-[#222833] shrink-0 overflow-hidden"
              >
                {Array.from({ length: lineCount }).map((_, idx) => {
                  const ln = idx + 1;
                  const isErrLine = errorLine === ln;
                  return (
                    <div
                      key={idx}
                      className={
                        isErrLine
                          ? 'text-red-300 font-bold bg-red-500/20 -mx-2.5 px-2.5 rounded-sm'
                          : ''
                      }
                    >
                      {ln}
                    </div>
                  );
                })}
              </div>
              <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
                <pre
                  ref={preRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 m-0 p-3 overflow-hidden whitespace-pre font-mono-num text-[13px] leading-6"
                >
                  {highlightedLines.map((lineNodes, idx) => {
                    const isErrLine = errorLine === idx + 1;
                    return (
                      <div
                        key={idx}
                        className={isErrLine ? 'bg-red-500/18 -mx-3 px-3 ring-1 ring-inset ring-red-500/40' : ''}
                      >
                        {lineNodes}
                      </div>
                    );
                  })}
                </pre>
                <textarea
                  value={activeScript.code}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  onScroll={(e) => {
                    if (preRef.current) {
                      preRef.current.scrollTop = e.currentTarget.scrollTop;
                      preRef.current.scrollLeft = e.currentTarget.scrollLeft;
                    }
                    if (gutterRef.current) {
                      gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                    }
                  }}
                  onChange={(e) => updateActive({ code: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Tab') {
                      e.preventDefault();
                      const el = e.currentTarget;
                      const start = el.selectionStart;
                      const end = el.selectionEnd;
                      const next = el.value.slice(0, start) + '  ' + el.value.slice(end);
                      updateActive({ code: next });
                      requestAnimationFrame(() => {
                        el.selectionStart = start + 2;
                        el.selectionEnd = start + 2;
                      });
                    }
                  }}
                  className="relative z-10 w-full h-full p-3 bg-transparent text-transparent caret-white selection:bg-sky-500/35 outline-none resize-none whitespace-pre overflow-auto font-mono-num text-[13px] leading-6"
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* Collapsible Coding-Only Assistant, Learning Knowledge Base & API Docs */}
      {sidebarOpen && (
        <CodeAssistantSidebar
          activeTab={sidebarTab}
          onChangeTab={setSidebarTab}
          onClose={() => setSidebarOpen(false)}
          scriptLanguage={scriptLanguage}
          activeScript={activeScript}
          scripts={scripts}
          projectObjects={projectObjects}
          projectAnimations={projectAnimations}
          projectNodes={projectNodes}
          apiDocs={API_DOCS}
          onInsertCode={insertCode}
          onReplaceCode={replaceActiveCode}
          onCreateScriptWithCode={(name, code) => addScript(name, code)}
        />
      )}
    </div>
  );
}
