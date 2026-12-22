import { CheckCircle2, FileCode2, Plus, Shield, Trash2, AlertCircle } from 'lucide-react';
import { useState } from 'react';
import { createId } from '../engine/coreKernel.ts';
import { checkScriptSyntax } from '../engine/sandbox.ts';
import type { ScriptAsset, ScriptLanguage } from '../engine/types.ts';

interface CodeEditorProps {
  scripts: ScriptAsset[];
  scriptLanguage?: ScriptLanguage;
  onChangeLanguage?: (lang: ScriptLanguage) => void;
  onChange: (scripts: ScriptAsset[]) => void;
}

const JS_SNIPPETS: { label: string; code: string }[] = [
  {
    label: 'รับ Trigger',
    code: `\nEvents.on('touchTrigger', (data) => {\n  Log.info('แตะแท็ก: ' + data.tag);\n});\n`,
  },
  {
    label: 'เล่นอนิเมชั่น Humanoid',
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
  {
    label: 'ประกาศแชต',
    code: `\nChat.announce('ข้อความจากสคริปต์');\n`,
  },
];

const KSCRIPT_SNIPPETS: { label: string; code: string }[] = [
  {
    label: 'รับ Trigger (KoraScript)',
    code: `\non('touchTrigger', function(data)\n  print('แตะแท็ก: ' .. data.tag)\n  Humanoid.playAnimation('GuideNPC', 'Wave')\nend)\n`,
  },
  {
    label: 'ตัวแปรและเงื่อนไข',
    code: `\nlocal score = 10\nif score >= 10 then\n  Chat.announce('คะแนนครบแล้ว!')\nend\n`,
  },
  {
    label: 'เพิ่มไอเทม',
    code: `\nInventory.addItem('เหรียญพิเศษ', '#f59e0b', 1)\n`,
  },
];

export function CodeEditor({
  scripts,
  scriptLanguage = 'hybrid',
  onChangeLanguage,
  onChange,
}: CodeEditorProps) {
  const [activeId, setActiveId] = useState<string | null>(scripts[0]?.id ?? null);
  const [syntaxResult, setSyntaxResult] = useState<{ ok: boolean; error?: string } | null>(null);

  const activeScript = scripts.find((s) => s.id === activeId) ?? scripts[0] ?? null;
  const isKScript = scriptLanguage === 'kscript';
  const snippets = isKScript ? KSCRIPT_SNIPPETS : JS_SNIPPETS;

  const addScript = () => {
    const ext = isKScript ? 'kscript' : 'js';
    const starterCode = isKScript
      ? `-- สคริปต์ KoraScript (คล้าย Lua) ทำงานใน Sandbox ปลอดภัย\non('gameStart', function()\n  print('KoraScript พร้อมทำงาน')\n  Humanoid.playAnimation('GuideNPC', 'Wave')\nend)\n`
      : `// สคริปต์ทำงานใน Sandbox ปลอดภัย\nEvents.on('gameStart', () => {\n  Log.info('พร้อมทำงาน');\n});\n`;

    const newScript: ScriptAsset = {
      id: createId('script'),
      name: `Script_${scripts.length + 1}.${ext}`,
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
    setSyntaxResult(null);
  };

  const runCheck = () => {
    if (!activeScript) return;
    setSyntaxResult(checkScriptSyntax(activeScript.code, scriptLanguage));
  };

  const lineCount = Math.max(1, (activeScript?.code || '').split('\n').length);

  return (
    <div className="flex flex-1 min-h-0 bg-[#111317]">
      {/* Script List */}
      <aside className="w-60 shrink-0 bg-[#181b22] border-r border-[#282e3a] flex flex-col">
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#282e3a]">
          <h2 className="text-xs font-semibold text-slate-100">
            {isKScript ? 'สคริปต์ (KoraScript)' : scriptLanguage === 'hybrid' ? 'สคริปต์ (Hybrid)' : 'สคริปต์ (Safe JS)'}
          </h2>
          <button
            type="button"
            onClick={addScript}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-[#20242d] hover:bg-[#2a303c] text-slate-200 cursor-pointer"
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
              : 'เรียกใช้ได้เฉพาะ API ของเกม (Events, Player, Humanoid, World, Inventory, Chat, Log) แยกขาดจากโค้ดหลัก'}
          </p>
        </div>
      </aside>

      {/* Main Editor */}
      <div className="flex-1 flex flex-col min-w-0">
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
                  className="bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1 text-xs font-mono-num text-slate-100 outline-none w-48"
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
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={runCheck}
                  className="px-3 py-1 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  ตรวจไวยากรณ์
                </button>
              </div>
            </div>

            {/* Quick snippets */}
            <div className="flex items-center gap-1.5 px-4 py-1.5 border-b border-[#282e3a] bg-[#14171d] overflow-x-auto">
              <span className="text-[11px] text-slate-500 shrink-0 mr-1">แทรกคำสั่ง:</span>
              {snippets.map((sn) => (
                <button
                  key={sn.label}
                  type="button"
                  onClick={() => updateActive({ code: activeScript.code + sn.code })}
                  className="px-2 py-0.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-[11px] text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  + {sn.label}
                </button>
              ))}
            </div>

            {syntaxResult && (
              <div
                className={`flex items-center gap-2 px-4 py-1.5 text-xs border-b ${
                  syntaxResult.ok
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                    : 'bg-red-500/10 border-red-500/20 text-red-300'
                }`}
              >
                {syntaxResult.ok ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>ไม่พบข้อผิดพลาดด้านไวยากรณ์</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{syntaxResult.error}</span>
                  </>
                )}
              </div>
            )}

            <div className="flex-1 flex overflow-auto bg-[#0f1217] font-mono-num text-[13px] leading-6">
              <div className="py-3 px-3 text-right text-slate-600 select-none bg-[#11141a] border-r border-[#222833] shrink-0">
                {Array.from({ length: lineCount }).map((_, idx) => (
                  <div key={idx}>{idx + 1}</div>
                ))}
              </div>
              <textarea
                value={activeScript.code}
                spellCheck={false}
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
                className="flex-1 p-3 bg-transparent text-slate-100 outline-none resize-none min-w-[420px]"
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
