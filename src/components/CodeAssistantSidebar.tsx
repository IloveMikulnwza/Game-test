import {
  AlertCircle,
  BookOpen,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Link2,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  buildAgentContextPrompt,
  extractProjectKnowledge,
  filterCodePrompt,
  filterGeneratedCode,
  generateCodeFromKnowledge,
  learnFromScript,
  loadExternalAgentConfig,
  loadLearnedMemory,
  saveExternalAgentConfig,
  saveLearnedMemory,
  validateAgentEndpointUrl,
  type ExternalAgentConfig,
  type GeneratedCodeResult,
  type LearnedKnowledgeEntry,
} from '../engine/codeKnowledgeAgent.ts';
import { checkScriptSyntax } from '../engine/sandbox.ts';
import type {
  AnimationClip,
  LogicNode,
  SceneObject,
  ScriptAsset,
  ScriptLanguage,
} from '../engine/types.ts';

export type AssistantSidebarTab = 'ai' | 'knowledge' | 'docs';

interface ApiDocGroup {
  title: string;
  accent: string;
  items: { sig: string; desc: string; exampleJs: string; exampleK: string }[];
}

interface CodeAssistantSidebarProps {
  activeTab: AssistantSidebarTab;
  onChangeTab: (tab: AssistantSidebarTab) => void;
  onClose: () => void;
  scriptLanguage: ScriptLanguage;
  activeScript: ScriptAsset | null;
  scripts: ScriptAsset[];
  projectObjects?: SceneObject[];
  projectAnimations?: AnimationClip[];
  projectNodes?: LogicNode[];
  apiDocs: ApiDocGroup[];
  onInsertCode: (code: string) => void;
  onReplaceCode: (code: string) => void;
  onCreateScriptWithCode: (name: string, code: string) => void;
}

const QUICK_PROMPTS = [
  'เมื่อชนแท่น jump ให้เด้งแรง 22 เปลี่ยนสีเขียว และแจ้งเตือน',
  'เมื่อชน lava ลดเลือด 30 แล้วเกิดใหม่',
  'ทำคำสั่งแชต /heal เพิ่มเลือด 40 และประกาศข้อความ',
  'เมื่อชน win ให้เพิ่มไอเทมเหรียญ 1 ชิ้น และเล่นท่า Wave',
  'เมื่อชน coin ให้นับคะแนนเพิ่มทีละ 1',
];

export function CodeAssistantSidebar({
  activeTab,
  onChangeTab,
  onClose,
  scriptLanguage,
  activeScript,
  scripts,
  projectObjects = [],
  projectAnimations = [],
  projectNodes = [],
  apiDocs,
  onInsertCode,
  onReplaceCode,
  onCreateScriptWithCode,
}: CodeAssistantSidebarProps) {
  const isKScript = scriptLanguage === 'kscript';

  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GeneratedCodeResult | null>(null);
  const [copiedContext, setCopiedContext] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [memory, setMemory] = useState<LearnedKnowledgeEntry[]>(() => loadLearnedMemory());
  const [agentConfig, setAgentConfig] = useState<ExternalAgentConfig>(() => loadExternalAgentConfig());
  const [serverTokenReady, setServerTokenReady] = useState<boolean>(false);
  const [showTeachForm, setShowTeachForm] = useState(false);

  // Teach form state
  const [teachTitle, setTeachTitle] = useState('');
  const [teachKeywords, setTeachKeywords] = useState('');
  const [teachDesc, setTeachDesc] = useState('');
  const [teachCode, setTeachCode] = useState('');
  const [teachError, setTeachError] = useState<string | null>(null);

  const projectKnowledge = useMemo(
    () => extractProjectKnowledge(projectObjects, projectAnimations, projectNodes, scripts),
    [projectObjects, projectAnimations, projectNodes, scripts]
  );

  useEffect(() => {
    saveLearnedMemory(memory);
  }, [memory]);

  useEffect(() => {
    saveExternalAgentConfig(agentConfig);
  }, [agentConfig]);

  useEffect(() => {
    if (activeTab !== 'ai' || agentConfig.mode !== 'external') return;
    let alive = true;
    fetch('/api/code-agent/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { hasServerToken?: boolean } | null) => {
        if (alive && d) setServerTokenReady(Boolean(d.hasServerToken));
      })
      .catch(() => {
        // Ignore offline status check
      });
    return () => {
      alive = false;
    };
  }, [activeTab, agentConfig.mode]);

  const flashFeedback = (text: string) => {
    setFeedbackMsg(text);
    window.setTimeout(() => setFeedbackMsg((prev) => (prev === text ? null : prev)), 2600);
  };

  const handleGenerate = async () => {
    const filter = filterCodePrompt(prompt);
    if (!filter.allowed) {
      setResult({
        ok: false,
        code: '',
        explanation: filter.reason || 'คำสั่งไม่ผ่านตัวกรองโค้ดพื้นฐาน',
        usedSources: [],
        matchedEntryIds: [],
        filter,
        syntax: { ok: false, error: filter.reason },
        engine: agentConfig.mode === 'external' ? 'external_agent' : 'knowledge_learner',
      });
      return;
    }

    if (agentConfig.mode === 'knowledge') {
      const generated = generateCodeFromKnowledge(prompt, scriptLanguage, projectKnowledge, memory);
      setResult(generated);
      return;
    }

    // External connected agent routed through safe server-side proxy
    const urlCheck = validateAgentEndpointUrl(agentConfig.endpointUrl);
    if (!urlCheck.ok) {
      setResult({
        ok: false,
        code: '',
        explanation: urlCheck.error || 'URL เอเจนท์ไม่ถูกต้อง',
        usedSources: [],
        matchedEntryIds: [],
        filter: { allowed: false, category: 'unsafe', reason: urlCheck.error, flags: ['URL ไม่ถูกต้อง'] },
        syntax: { ok: false, error: urlCheck.error },
        engine: 'external_agent',
      });
      return;
    }

    setBusy(true);
    try {
      const contextPrompt = buildAgentContextPrompt(prompt, scriptLanguage, projectKnowledge, memory);
      const res = await fetch('/api/code-agent/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpointUrl: agentConfig.endpointUrl.trim(),
          protocol: agentConfig.protocol,
          model: agentConfig.model.trim(),
          prompt: prompt.trim(),
          language: isKScript ? 'kscript' : 'js',
          contextPrompt,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; code?: string; explanation?: string; error?: string };
      if (!res.ok || !data.ok || !data.code) {
        const msg = data.error || 'ไม่สามารถรับโค้ดจากเอเจนท์ภายนอกได้';
        setResult({
          ok: false,
          code: '',
          explanation: msg,
          usedSources: [],
          matchedEntryIds: [],
          filter: { allowed: false, category: 'unsafe', reason: msg, flags: ['เอเจนท์ภายนอกขัดข้อง'] },
          syntax: { ok: false, error: msg },
          engine: 'external_agent',
        });
        return;
      }

      const outFilter = filterGeneratedCode(data.code, scriptLanguage);
      const syntax = checkScriptSyntax(data.code, scriptLanguage);
      setResult({
        ok: outFilter.allowed,
        code: outFilter.allowed ? data.code : '',
        explanation: outFilter.allowed
          ? data.explanation || `สร้างโดย ${agentConfig.agentName || 'เอเจนท์ภายนอก'} และผ่านตัวกรองแล้ว`
          : outFilter.reason || 'โค้ดไม่ผ่านตัวกรองความปลอดภัย',
        usedSources: [
          `เอเจนท์ภายนอก: ${agentConfig.agentName || agentConfig.endpointUrl}`,
          `ส่งบริบท API + ข้อมูลฉาก (${projectKnowledge.totalItems} รายการ)`,
        ],
        matchedEntryIds: [],
        filter: outFilter,
        syntax,
        engine: 'external_agent',
      });
    } catch {
      const msg = 'เชื่อมต่อเซิร์ฟเวอร์สำหรับเอเจนท์ภายนอกไม่สำเร็จ';
      setResult({
        ok: false,
        code: '',
        explanation: msg,
        usedSources: [],
        matchedEntryIds: [],
        filter: { allowed: false, category: 'unsafe', reason: msg, flags: ['เชื่อมต่อไม่ได้'] },
        syntax: { ok: false, error: msg },
        engine: 'external_agent',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCopyContext = async () => {
    const bundle = buildAgentContextPrompt(
      prompt.trim() || 'เขียนสคริปต์ตัวอย่างตามข้อมูลฉากนี้',
      scriptLanguage,
      projectKnowledge,
      memory
    );
    try {
      await navigator.clipboard.writeText(bundle);
      setCopiedContext(true);
      flashFeedback('คัดลอกบริบท KoraBox สำหรับนำไปวางให้เอเจนท์อื่นแล้ว');
      window.setTimeout(() => setCopiedContext(false), 2000);
    } catch {
      flashFeedback('ไม่สามารถคัดลอกได้ กรุณาอนุญาตการใช้คลิปบอร์ด');
    }
  };

  const handleLearnCurrentScript = () => {
    if (!activeScript || !activeScript.code.trim()) {
      flashFeedback('ยังไม่มีโค้ดในสคริปต์ที่เปิดอยู่');
      return;
    }
    const entry = learnFromScript(activeScript, scriptLanguage);
    if (!entry) {
      flashFeedback('สคริปต์นี้ไม่ผ่านตัวกรองความปลอดภัย จึงไม่ได้ถูกบันทึกเข้าคลัง');
      return;
    }
    setMemory((prev) => [entry, ...prev].slice(0, 80));
    flashFeedback(`เรียนรู้รูปแบบจาก "${activeScript.name}" แล้ว`);
  };

  const handleReinforceResult = () => {
    if (!result || !result.ok || !result.code.trim()) return;
    if (result.matchedEntryIds.length > 0) {
      setMemory((prev) =>
        prev.map((m) => (result.matchedEntryIds.includes(m.id) ? { ...m, hits: m.hits + 1 } : m))
      );
      flashFeedback('เพิ่มน้ำหนักความจำให้รูปแบบนี้แล้ว');
      return;
    }
    const fakeScript: ScriptAsset = {
      id: `tmp_${Date.now()}`,
      name: prompt.trim().slice(0, 26) || 'LearnedSnippet',
      enabled: true,
      updatedAt: Date.now(),
      code: result.code,
    };
    const entry = learnFromScript(fakeScript, scriptLanguage);
    if (entry) {
      entry.title = prompt.trim().slice(0, 34) || 'รูปแบบโค้ดที่จำไว้';
      entry.description = result.usedSources.join(' + ').slice(0, 140);
      setMemory((prev) => [entry, ...prev].slice(0, 80));
      flashFeedback('บันทึกโค้ดนี้เข้าคลังความรู้เพื่อนำกลับมารวมใช้ครั้งหน้าแล้ว');
    }
  };

  const handleTeachSave = () => {
    setTeachError(null);
    const title = teachTitle.trim();
    const code = teachCode.trim();
    if (!title || !code) {
      setTeachError('กรุณากรอกชื่อเรื่องและโค้ดตัวอย่าง');
      return;
    }
    const check = filterGeneratedCode(code, scriptLanguage);
    if (!check.allowed) {
      setTeachError(check.reason || 'โค้ดไม่ผ่านตัวกรองความปลอดภัย');
      return;
    }
    const kwList = teachKeywords
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    const entry: LearnedKnowledgeEntry = {
      id: `taught_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: title.slice(0, 60),
      category: 'custom',
      keywords: kwList.length > 0 ? kwList.slice(0, 16) : [title.toLowerCase()],
      description: teachDesc.trim().slice(0, 180) || 'ความรู้ที่ผู้ใช้สอนเอง',
      codeJs: isKScript ? '' : code,
      codeKscript: isKScript ? code : '',
      source: 'user_taught',
      hits: 1,
      createdAt: Date.now(),
    };
    setMemory((prev) => [entry, ...prev].slice(0, 80));
    setTeachTitle('');
    setTeachKeywords('');
    setTeachDesc('');
    setTeachCode('');
    setShowTeachForm(false);
    flashFeedback('เพิ่มความรู้ใหม่เข้าคลังเรียบร้อย');
  };

  return (
    <aside className="w-full md:w-80 lg:w-[340px] max-h-[42dvh] md:max-h-none shrink-0 bg-[#14171d] border-t md:border-t-0 md:border-l border-[#282e3a] flex flex-col overflow-hidden">
      {/* Header Tabs */}
      <div className="flex items-center justify-between px-2 py-1.5 border-b border-[#282e3a] bg-[#181b22] gap-1 shrink-0">
        <div className="flex items-center gap-1 min-w-0 flex-1">
          {[
            { id: 'ai' as const, label: 'AI โค้ด', icon: Sparkles },
            { id: 'knowledge' as const, label: `คลัง (${memory.length})`, icon: Brain },
            { id: 'docs' as const, label: 'คู่มือ', icon: BookOpen },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTab(id)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                activeTab === id
                  ? 'bg-sky-600/25 text-sky-200 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-[#20242d] border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
          aria-label="ปิดแถบผู้ช่วย"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {feedbackMsg && (
        <div className="px-3 py-1.5 bg-emerald-500/15 border-b border-emerald-500/30 text-[11px] text-emerald-300 flex items-center gap-1.5 shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{feedbackMsg}</span>
        </div>
      )}

      {/* TAB 1: Coding-only AI Assistant */}
      {activeTab === 'ai' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3 text-[11px]">
          <div className="flex items-center justify-between gap-2 text-[10.5px] text-emerald-300/90 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-2.5 py-1.5">
            <span className="flex items-center gap-1.5 min-w-0">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">เฉพาะงานโค้ด + ตัวกรองความปลอดภัยเปิดอยู่</span>
            </span>
          </div>

          {/* Engine Switcher: Local Knowledge Learner vs External Custom Agent */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#111317] border border-[#282e3a]">
            <button
              type="button"
              onClick={() => setAgentConfig((prev) => ({ ...prev, mode: 'knowledge' }))}
              className={`flex items-center justify-center gap-1 py-1.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                agentConfig.mode === 'knowledge'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Database className="w-3 h-3" />
              <span>คลังความรู้ในเว็บ</span>
            </button>
            <button
              type="button"
              onClick={() => setAgentConfig((prev) => ({ ...prev, mode: 'external' }))}
              className={`flex items-center justify-center gap-1 py-1.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                agentConfig.mode === 'external'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Bot className="w-3 h-3" />
              <span>เอเจนท์ภายนอก</span>
            </button>
          </div>

          {/* External Agent Connection Config (NO API key fields in UI) */}
          {agentConfig.mode === 'external' && (
            <div className="rounded-lg bg-[#181b22] border border-violet-500/30 p-2.5 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-violet-300">
                <Link2 className="w-3.5 h-3.5" />
                <span>เชื่อมต่อ AI เอเจนท์ของคุณเอง</span>
              </div>
              <input
                type="text"
                value={agentConfig.agentName}
                onChange={(e) => setAgentConfig((p) => ({ ...p, agentName: e.target.value.slice(0, 48) }))}
                placeholder="ชื่อเอเจนท์ (เช่น Agent ของฉัน)"
                className="w-full rounded bg-[#111317] border border-[#282e3a] px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-violet-400"
              />
              <input
                type="url"
                value={agentConfig.endpointUrl}
                onChange={(e) => setAgentConfig((p) => ({ ...p, endpointUrl: e.target.value.slice(0, 300) }))}
                placeholder="https://my-agent.example.com/code"
                className="w-full rounded bg-[#111317] border border-[#282e3a] px-2 py-1 text-[11px] font-mono-num text-slate-100 outline-none focus:border-violet-400"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={agentConfig.protocol}
                  onChange={(e) =>
                    setAgentConfig((p) => ({
                      ...p,
                      protocol: e.target.value === 'openai_compat' ? 'openai_compat' : 'custom_json',
                    }))
                  }
                  className="rounded bg-[#111317] border border-[#282e3a] px-1.5 py-1 text-[10.5px] text-slate-200 outline-none"
                >
                  <option value="custom_json">Custom JSON</option>
                  <option value="openai_compat">OpenAI-Compat</option>
                </select>
                <input
                  type="text"
                  value={agentConfig.model}
                  onChange={(e) => setAgentConfig((p) => ({ ...p, model: e.target.value.slice(0, 80) }))}
                  placeholder="ชื่อโมเดล (ถ้ามี)"
                  className="rounded bg-[#111317] border border-[#282e3a] px-2 py-1 text-[10.5px] font-mono-num text-slate-200 outline-none"
                />
              </div>
              <p className="text-[10px] text-slate-400 leading-relaxed">
                ส่งคำขอผ่านเซิร์ฟเวอร์แบบปลอดภัย (รองรับ URL สาธารณะ <code className="text-slate-300">https://</code>) ·
                {serverTokenReady
                  ? ' พบโทเค็นเซิร์ฟเวอร์ CUSTOM_CODE_AGENT_TOKEN พร้อมใช้งาน'
                  : ' หากเอเจนท์ต้องใช้โทเค็น ให้ตั้งค่า CUSTOM_CODE_AGENT_TOKEN บนเซิร์ฟเวอร์'}
              </p>
            </div>
          )}

          {/* Local Context Pill Bar */}
          {agentConfig.mode === 'knowledge' && (
            <div className="text-[10.5px] text-slate-400 leading-relaxed bg-[#181b22] border border-[#282e3a] rounded-lg p-2">
              เรียนรู้จากฉากแล้ว: <strong className="text-slate-200">{projectKnowledge.triggerTags.length}</strong> แท็ก,{' '}
              <strong className="text-slate-200">{projectKnowledge.npcNames.length}</strong> NPC,{' '}
              <strong className="text-slate-200">{projectKnowledge.animationNames.length}</strong> ท่า,{' '}
              <strong className="text-slate-200">{memory.length}</strong> ความจำที่สอน
            </div>
          )}

          {/* Prompt Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>บอกโค้ดที่ต้องการให้ช่วยเขียนและรวม</span>
              <span className="text-[10px] font-mono-num text-sky-400">
                {isKScript ? 'KoraScript' : 'Safe JS'}
              </span>
            </div>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleGenerate();
                }
              }}
              placeholder="เช่น เมื่อชนแท่น jump ให้เด้งแรง 22 เปลี่ยนสีเขียว และแจ้งเตือน"
              className="w-full rounded-lg bg-[#111317] border border-[#282e3a] focus:border-sky-500 p-2 text-[11.5px] text-slate-100 outline-none resize-none leading-relaxed"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerate()}
                className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{agentConfig.mode === 'external' ? 'ส่งให้เอเจนท์เขียน' : 'สร้างและรวมโค้ด'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyContext()}
                className="px-2.5 py-1.5 rounded-lg bg-[#20242d] hover:bg-[#2a303c] text-slate-200 cursor-pointer shrink-0"
                title="คัดลอกบริบท KoraBox ไปวางให้ AI เอเจนท์อื่น"
              >
                {copiedContext ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Quick Prompt Chips */}
          <div className="space-y-1">
            <div className="text-[10px] text-slate-500">ตัวอย่างคำสั่งเร็ว:</div>
            <div className="flex flex-wrap gap-1">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setPrompt(q)}
                  className="text-left px-2 py-1 rounded bg-[#181b22] hover:bg-[#242a36] border border-[#282e3a] text-[10px] text-slate-300 cursor-pointer leading-snug"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Generated Result / Filter Output */}
          {result && (
            <div
              className={`rounded-lg border p-2.5 space-y-2 ${
                result.ok
                  ? 'bg-[#181b22] border-sky-500/35'
                  : 'bg-red-500/10 border-red-500/30'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-1.5 min-w-0">
                  {result.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                  )}
                  <p className={`text-[11px] leading-relaxed ${result.ok ? 'text-slate-200' : 'text-red-200'}`}>
                    {result.explanation}
                  </p>
                </div>
              </div>

              {result.usedSources.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] text-slate-400">ข้อมูลที่หยิบมารวมกัน:</div>
                  <div className="flex flex-wrap gap-1">
                    {result.usedSources.map((src, i) => (
                      <span
                        key={`${src}_${i}`}
                        className="px-1.5 py-0.5 rounded bg-sky-500/10 border border-sky-500/25 text-[9.5px] text-sky-300"
                      >
                        {src}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {result.ok && result.code && (
                <>
                  {!result.syntax.ok && (
                    <div className="text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded px-2 py-1">
                      แจ้งเตือนไวยากรณ์: {result.syntax.error}
                    </div>
                  )}
                  <pre className="p-2 rounded bg-[#0f1217] border border-[#222833] text-[10.5px] font-mono-num text-slate-100 overflow-x-auto max-h-52 leading-relaxed whitespace-pre">
                    {result.code}
                  </pre>
                  <div className="grid grid-cols-2 gap-1.5">
                    {activeScript && (
                      <>
                        <button
                          type="button"
                          onClick={() => onInsertCode(result.code)}
                          className="py-1 rounded bg-sky-600 hover:bg-sky-500 text-[10.5px] font-medium text-white cursor-pointer"
                        >
                          แทรกต่อท้าย
                        </button>
                        <button
                          type="button"
                          onClick={() => onReplaceCode(result.code)}
                          className="py-1 rounded bg-[#242a36] hover:bg-[#2f3746] text-[10.5px] text-slate-200 cursor-pointer"
                        >
                          แทนที่ทั้งไฟล์
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const ext = isKScript ? 'kscript' : 'js';
                        onCreateScriptWithCode(`AI_${scripts.length + 1}.${ext}`, result.code);
                      }}
                      className="py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-[10.5px] text-emerald-300 cursor-pointer"
                    >
                      สร้างไฟล์ใหม่
                    </button>
                    <button
                      type="button"
                      onClick={handleReinforceResult}
                      className="flex items-center justify-center gap-1 py-1 rounded bg-[#20242d] hover:bg-[#2b313e] text-[10.5px] text-amber-300 cursor-pointer"
                      title="จำรูปแบบนี้ไว้ในคลังความรู้เพื่อให้ครั้งหน้าเลือกใช้บ่อยขึ้น"
                    >
                      <ThumbsUp className="w-3 h-3" />
                      <span>จำรูปแบบนี้</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Knowledge Base & Learning Memory */}
      {activeTab === 'knowledge' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3 text-[11px]">
          {/* Live scene knowledge */}
          <div className="rounded-lg bg-[#181b22] border border-[#282e3a] p-2.5 space-y-1.5">
            <div className="font-semibold text-sky-300 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5" />
              <span>ข้อมูลที่ดึงจากโปรเจกต์อัตโนมัติ</span>
            </div>
            <div className="text-[10.5px] text-slate-300 space-y-1 leading-relaxed">
              <div>
                <span className="text-slate-500">Trigger Tags:</span>{' '}
                {projectKnowledge.triggerTags.length > 0 ? projectKnowledge.triggerTags.join(', ') : 'ยังไม่มี'}
              </div>
              <div>
                <span className="text-slate-500">NPC / Humanoid:</span>{' '}
                {projectKnowledge.npcNames.length > 0 ? projectKnowledge.npcNames.join(', ') : 'ยังไม่มี'}
              </div>
              <div>
                <span className="text-slate-500">Animations:</span>{' '}
                {projectKnowledge.animationNames.length > 0 ? projectKnowledge.animationNames.join(', ') : 'ยังไม่มี'}
              </div>
              <div>
                <span className="text-slate-500">Items:</span>{' '}
                {projectKnowledge.itemNames.length > 0 ? projectKnowledge.itemNames.join(', ') : 'ยังไม่มี'}
              </div>
            </div>
          </div>

          {/* Learning Actions */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleLearnCurrentScript}
              className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-[10.5px] text-emerald-300 cursor-pointer"
            >
              <Brain className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">เรียนรู้จากสคริปต์นี้</span>
            </button>
            <button
              type="button"
              onClick={() => setShowTeachForm((p) => !p)}
              className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/35 text-[10.5px] text-sky-300 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">สอนความรู้ใหม่</span>
            </button>
          </div>

          {showTeachForm && (
            <div className="rounded-lg bg-[#181b22] border border-sky-500/30 p-2.5 space-y-2">
              <input
                type="text"
                value={teachTitle}
                onChange={(e) => setTeachTitle(e.target.value)}
                placeholder="ชื่อรูปแบบ (เช่น แท่นบูสต์สีทอง)"
                className="w-full rounded bg-[#111317] border border-[#282e3a] px-2 py-1 text-[11px] text-slate-100 outline-none"
              />
              <input
                type="text"
                value={teachKeywords}
                onChange={(e) => setTeachKeywords(e.target.value)}
                placeholder="คำค้นคั่นด้วย , (เช่น boost, บูสต์, ทอง)"
                className="w-full rounded bg-[#111317] border border-[#282e3a] px-2 py-1 text-[11px] text-slate-100 outline-none"
              />
              <input
                type="text"
                value={teachDesc}
                onChange={(e) => setTeachDesc(e.target.value)}
                placeholder="คำอธิบายสั้นๆ"
                className="w-full rounded bg-[#111317] border border-[#282e3a] px-2 py-1 text-[11px] text-slate-100 outline-none"
              />
              <textarea
                rows={4}
                value={teachCode}
                onChange={(e) => setTeachCode(e.target.value)}
                placeholder={
                  isKScript
                    ? "on('touchTrigger', function(data)\n  Player.bounce(25)\nend)"
                    : "Events.on('touchTrigger', (data) => {\n  Player.bounce(25);\n});"
                }
                className="w-full rounded bg-[#0f1217] border border-[#282e3a] p-2 text-[10.5px] font-mono-num text-slate-100 outline-none resize-none"
              />
              {teachError && <div className="text-[10px] text-red-300">{teachError}</div>}
              <button
                type="button"
                onClick={handleTeachSave}
                className="w-full py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-[11px] font-medium text-white cursor-pointer"
              >
                บันทึกเข้าคลังความรู้
              </button>
            </div>
          )}

          {/* Learned Memory List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-300 font-medium">
              <span>ความจำที่บันทึกไว้ ({memory.length})</span>
              {memory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMemory([])}
                  className="text-[10px] text-slate-500 hover:text-red-400 cursor-pointer"
                >
                  ล้างทั้งหมด
                </button>
              )}
            </div>
            {memory.length === 0 ? (
              <div className="text-[10.5px] text-slate-500 text-center py-6 bg-[#181b22] border border-[#282e3a] rounded-lg px-3">
                ยังไม่มีความจำเพิ่มเติมนอกเหนือจากคลังความรู้หลักของเว็บ กด &ldquo;เรียนรู้จากสคริปต์นี้&rdquo; หรือ &ldquo;สอนความรู้ใหม่&rdquo; เพื่อให้ AI นำไปรวมใช้ได้
              </div>
            ) : (
              memory.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-lg bg-[#181b22] border border-[#282e3a] p-2 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-slate-100 truncate">{entry.title}</div>
                      <div className="text-[9.5px] text-slate-500">
                        {entry.source === 'user_taught' ? 'ผู้ใช้สอน' : 'เรียนรู้จากสคริปต์'} · ใช้แล้ว {entry.hits} ครั้ง
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMemory((prev) => prev.filter((m) => m.id !== entry.id))}
                      className="p-0.5 text-slate-500 hover:text-red-400 cursor-pointer shrink-0"
                      title="ลบรายการนี้"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-snug">{entry.description}</p>
                  <div className="flex flex-wrap gap-1">
                    {entry.keywords.slice(0, 6).map((kw) => (
                      <span
                        key={kw}
                        className="px-1.5 py-0.5 rounded bg-[#111317] text-[9.5px] text-slate-400 border border-[#282e3a]"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                  {(isKScript ? entry.codeKscript : entry.codeJs) && activeScript && (
                    <button
                      type="button"
                      onClick={() => onInsertCode(isKScript ? entry.codeKscript : entry.codeJs)}
                      className="text-[10px] text-sky-300 hover:text-sky-200 cursor-pointer"
                    >
                      + แทรกโค้ดนี้ลงสคริปต์
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Existing API Reference & Syntax Guide */}
      {activeTab === 'docs' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-4 text-[11px]">
          <div className="rounded-lg bg-[#181b22] border border-[#282e3a] p-2.5 space-y-1.5">
            <div className="font-semibold text-slate-200">
              {isKScript ? 'ไวยากรณ์พื้นฐาน KoraScript (คล้าย Lua)' : 'ไวยากรณ์พื้นฐาน Safe JavaScript'}
            </div>
            {isKScript ? (
              <ul className="space-y-1 text-slate-400 leading-relaxed">
                <li><code className="text-sky-300">-- ข้อความ</code> = คอมเมนต์อธิบายโค้ด</li>
                <li><code className="text-sky-300">local x = 10</code> = สร้างตัวแปร</li>
                <li><code className="text-sky-300">if x &gt;= 10 then ... else ... end</code> = เงื่อนไข</li>
                <li><code className="text-sky-300">function ชื่อ() ... end</code> = สร้างฟังก์ชัน</li>
                <li><code className="text-sky-300">'สวัสดี ' .. name</code> = ต่อข้อความ</li>
                <li><code className="text-sky-300">and / or / not / ~=</code> = ตรรกะและไม่เท่ากับ</li>
              </ul>
            ) : (
              <ul className="space-y-1 text-slate-400 leading-relaxed">
                <li><code className="text-sky-300">// ข้อความ</code> = คอมเมนต์อธิบายโค้ด</li>
                <li><code className="text-sky-300">let x = 10;</code> = สร้างตัวแปร</li>
                <li><code className="text-sky-300">if (x &gt;= 10) {'{ ... }'}</code> = เงื่อนไข</li>
                <li><code className="text-sky-300">Events.on('ชื่อ', (data) =&gt; {'{...}'})</code> = ดักอีเวนต์</li>
                <li>กดปุ่ม <strong className="text-slate-200">&ldquo;แทรก&rdquo;</strong> ด้านล่างเพื่อเติมโค้ดอัตโนมัติได้ทันที</li>
              </ul>
            )}
          </div>

          {apiDocs.map((group) => (
            <div key={group.title} className="space-y-2">
              <div className={`text-[11px] font-semibold ${group.accent}`}>{group.title}</div>
              <div className="space-y-1.5">
                {group.items.map((item) => (
                  <div
                    key={item.sig}
                    className="rounded-lg bg-[#181b22] border border-[#282e3a] p-2 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <code className="text-[10.5px] font-mono-num text-slate-100 break-all leading-snug">
                        {item.sig}
                      </code>
                      {activeScript && (
                        <button
                          type="button"
                          onClick={() => onInsertCode(isKScript ? item.exampleK : item.exampleJs)}
                          className="px-1.5 py-0.5 rounded bg-sky-600/20 hover:bg-sky-600/35 text-[10px] text-sky-300 shrink-0 cursor-pointer"
                          title="แทรกตัวอย่างลงสคริปต์"
                        >
                          แทรก
                        </button>
                      )}
                    </div>
                    <p className="text-[10.5px] text-slate-400 leading-relaxed">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 p-2.5 space-y-1 text-emerald-200/90 leading-relaxed">
            <div className="font-semibold text-emerald-300">เคล็ดลับการเชื่อมต่อกับฉาก 3D</div>
            <div>1. วางวัตถุชนิด <strong>Trigger</strong> หรือ <strong>ของเก็บ</strong> แล้วตั้งค่า <strong>Tag</strong> (เช่น <code className="text-white">jump</code>, <code className="text-white">win</code>, <code className="text-white">lava</code>)</div>
            <div>2. เขียน <code className="text-white">touchTrigger</code> เช็คค่า <code className="text-white">data.tag</code> ให้ตรงกัน</div>
            <div>3. กด <strong>&ldquo;ตรวจไวยากรณ์&rdquo;</strong> ก่อนกดทดลองเล่นเพื่อเช็คข้อผิดพลาด</div>
          </div>
        </div>
      )}
    </aside>
  );
}
