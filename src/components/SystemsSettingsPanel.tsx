import {
  Backpack,
  Camera,
  Check,
  Cloud,
  Code2,
  Copy,
  Gauge,
  Globe,
  Heart,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Rocket,
  ShieldCheck,
  Sliders,
  Sun,
  Upload,
  Volume2,
  Wind,
} from 'lucide-react';
import { useEffect, useState, type ChangeEvent } from 'react';
import {
  DEFAULT_CAMERA_SYSTEM,
  DEFAULT_HEALTH_SYSTEM,
  LOCKED_CORE_SUBSYSTEMS,
} from '../engine/coreKernel.ts';
import {
  SKY_PRESETS,
  resolveLightingFromSettings,
  type SkyPresetDefinition,
} from '../engine/skySystem.ts';
import {
  deriveGraphicsProfile,
  type ExperienceAccess,
  type ExperienceGenre,
  type ExperienceMetaConfig,
  type GameSystemsConfig,
  type LightingSettings,
  type RenderStats,
  type ScriptLanguage,
} from '../engine/types.ts';
import { listImportedAssets, type ImportedAssetSummary } from '../storage/assetStore.ts';

interface SystemsSettingsPanelProps {
  gameId: string;
  projectName: string;
  projectDescription: string;
  projectThumbnail?: string;
  experience?: ExperienceMetaConfig;
  systems: GameSystemsConfig;
  lighting: LightingSettings;
  graphicsLevel: number;
  cameraSensitivity: number;
  renderStats: RenderStats;
  scriptLanguage?: ScriptLanguage;
  publishingWeb?: boolean;
  webShareUrl?: string | null;
  onUpdateMeta: (patch: {
    name?: string;
    description?: string;
    thumbnail?: string;
    experience?: ExperienceMetaConfig;
  }) => void;
  onChangeSystems: (next: GameSystemsConfig) => void;
  onChangeLighting: (next: LightingSettings) => void;
  onChangeGraphicsLevel: (level: number) => void;
  onChangeCameraSensitivity: (sens: number) => void;
  onChangeScriptLanguage?: (lang: ScriptLanguage) => void;
  onBakeLights?: () => void;
  onPublishToWeb?: () => void;
  onBuildGithubShareLink?: (customBaseUrl?: string) => Promise<string>;
  onDownloadGithubHtml?: (customBaseUrl?: string) => Promise<void>;
  onSwitchToBuild?: () => void;
  onToast?: (msg: string) => void;
}

type ConfigTab = 'general' | 'world' | 'avatar' | 'gameplay' | 'network' | 'publish';

function formatClockTime(hours: number): string {
  const norm = ((hours % 24) + 24) % 24;
  const h = Math.floor(norm);
  const m = Math.round((norm - h) * 60) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const SCRIPT_LANGUAGES: { id: ScriptLanguage; label: string; desc: string }[] = [
  { id: 'js', label: 'JavaScript Sandbox', desc: 'ยืดหยุ่นสูง เขียนสคริปต์สมัยใหม่ได้เต็มที่' },
  { id: 'kscript', label: 'KoraScript (คล้าย Lua)', desc: 'ไวยากรณ์สั้นอ่านง่าย แบบสไตล์เกมบล็อก' },
  { id: 'hybrid', label: 'Hybrid (โหนด + โค้ด)', desc: 'เชื่อม Visual Nodes ร่วมกับสคริปต์ได้อย่างอิสระ' },
];

const GENRES: { id: ExperienceGenre; label: string }[] = [
  { id: 'adventure', label: 'ผจญภัย (Adventure)' },
  { id: 'obby', label: 'กระโดดฝ่าด่าน (Obby)' },
  { id: 'city', label: 'เมือง / Roleplay' },
  { id: 'tycoon', label: 'สร้างฐาน / Tycoon' },
  { id: 'combat', label: 'ต่อสู้ / Arena' },
  { id: 'hangout', label: 'ห้องนั่งเล่นรวมเพื่อน (Hangout)' },
  { id: 'horror', label: 'สยองขวัญ (Horror)' },
  { id: 'all', label: 'ทุกแนว (All Genres)' },
];

const ACCESS_OPTIONS: { id: ExperienceAccess; label: string; desc: string }[] = [
  { id: 'public', label: 'สาธารณะ (Public)', desc: 'ทุกคนที่มีลิงก์หรือเข้าผ่านล็อบบี้สามารถจอยเล่นด้วยกันได้' },
  { id: 'friends', label: 'เฉพาะคนที่มีลิงก์ (Unlisted / Friends)', desc: 'ต้องกดเข้าผ่านลิงก์ ?play= ที่คุณส่งให้เพื่อนเท่านั้น' },
  { id: 'private', label: 'ส่วนตัว (Private)', desc: 'เฉพาะบัญชีผู้สร้างเท่านั้นที่เข้าทดสอบได้' },
];

export function SystemsSettingsPanel({
  gameId,
  projectName,
  projectDescription,
  projectThumbnail,
  experience,
  systems,
  lighting,
  graphicsLevel,
  cameraSensitivity,
  renderStats,
  scriptLanguage = 'hybrid',
  publishingWeb = false,
  webShareUrl,
  onUpdateMeta,
  onChangeSystems,
  onChangeLighting,
  onChangeGraphicsLevel,
  onChangeCameraSensitivity,
  onChangeScriptLanguage,
  onPublishToWeb,
  onBuildGithubShareLink,
  onDownloadGithubHtml,
  onSwitchToBuild,
  onToast,
}: SystemsSettingsPanelProps) {
  const [activeTab, setActiveTab] = useState<ConfigTab>('general');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [githubBaseUrl, setGithubBaseUrl] = useState(() =>
    typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')
      ? `${window.location.origin}${window.location.pathname}`
      : ''
  );
  const [githubShareUrl, setGithubShareUrl] = useState('');
  const [buildingGithubLink, setBuildingGithubLink] = useState(false);

  const profile = deriveGraphicsProfile(graphicsLevel);
  const cameraCfg = { ...DEFAULT_CAMERA_SYSTEM, ...(systems.camera || {}) };
  const healthCfg = { ...DEFAULT_HEALTH_SYSTEM, ...(systems.health || {}) };
  const audioCfg = systems.audio ?? {
    enabled: true,
    footstepsEnabled: true,
    jumpSoundEnabled: true,
    volume: 0.65,
  };
  const expCfg: ExperienceMetaConfig = {
    genre: experience?.genre || 'adventure',
    access: experience?.access || 'public',
    allowWebJoin: experience?.allowWebJoin !== false,
    allowCopying: Boolean(experience?.allowCopying),
    publishedAt: experience?.publishedAt,
  };

  const resolved = resolveLightingFromSettings(lighting);
  const [imageAssets, setImageAssets] = useState<ImportedAssetSummary[]>([]);

  useEffect(() => {
    let active = true;
    listImportedAssets().then((rows) => {
      if (active) setImageAssets(rows.filter((r) => r.kind === 'image'));
    });
    return () => {
      active = false;
    };
  }, []);

  const updateLight = (patch: Partial<LightingSettings>) => {
    onChangeLighting({ ...lighting, ...patch });
  };

  const applySkyPreset = (preset: SkyPresetDefinition) => {
    const legacyPreset: LightingSettings['preset'] =
      preset.id === 'sunset'
        ? 'golden'
        : preset.id === 'night' || preset.id === 'aurora' || preset.id === 'space'
        ? 'studio_night'
        : 'daylight';
    onChangeLighting({
      ...lighting,
      preset: legacyPreset,
      skyPreset: preset.id,
      skyTextureAssetId: undefined,
      skyTopColor: preset.skyTopColor,
      skyHorizonColor: preset.skyHorizonColor,
      skyBottomColor: preset.skyBottomColor,
      cloudDensity: preset.cloudDensity,
      starIntensity: preset.starIntensity,
      sunDiscSize: preset.sunDiscSize,
      clockTime: preset.clockTime,
      sunAzimuth: preset.sunAzimuth,
      brightness: preset.brightness,
      sunColor: preset.sunColor,
      ambientColor: preset.ambientColor,
      ambientIntensity: preset.ambientIntensity,
      groundBounceColor: preset.groundBounceColor,
      rimColor: preset.rimColor,
      rimIntensity: preset.rimIntensity,
      envIntensity: preset.envIntensity,
      exposure: preset.exposure,
      fogEnabled: preset.fogEnabled,
      fogColor: preset.fogColor,
      fogDensity: preset.fogDensity,
      bakeStaticLights: false,
    });
  };

  const handleThumbUpload = (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (file.size > 300 * 1024) {
      onToast?.('รูปภาพปกต้องมีขนาดไม่เกิน 300 KB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        onUpdateMeta({ thumbnail: reader.result });
        onToast?.('อัปเดตรูปปกประสบการณ์แล้ว');
      }
    };
    reader.readAsDataURL(file);
  };

  const fallbackShareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?play=${encodeURIComponent(gameId)}`
      : `/?play=${encodeURIComponent(gameId)}`;
  const effectiveShareUrl = webShareUrl || fallbackShareUrl;

  const copyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(effectiveShareUrl);
      setCopiedUrl(true);
      onToast?.('คัดลอกลิงก์เปิดเล่นเกมให้เพื่อนแล้ว');
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      onToast?.('กรุณาคัดลอกลิงก์จากช่องด้านบน');
    }
  };

  const tabs: { id: ConfigTab; label: string; icon: typeof Sliders }[] = [
    { id: 'general', label: 'ข้อมูลทั่วไป & การเข้าถึง', icon: Sliders },
    { id: 'world', label: 'โลก ท้องฟ้า & แสง', icon: Sun },
    { id: 'avatar', label: 'ตัวละคร กล้อง & ซูม', icon: Camera },
    { id: 'gameplay', label: 'ฟิสิกส์ เสียง & กฎเกม', icon: Wind },
    { id: 'network', label: 'แชต เครือข่าย & สคริปต์', icon: MessageSquare },
    { id: 'publish', label: 'เปิดเป็นเว็บชวนเพื่อนเล่น', icon: Globe },
  ];

  return (
    <div className="flex-1 flex flex-col lg:flex-row bg-[#111317] overflow-y-auto lg:overflow-hidden min-h-0">
      {/* Left Config Navigation */}
      <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-[#282e3a] bg-[#14171d] p-3 flex flex-col gap-2 overflow-x-auto lg:overflow-y-auto">
        <div className="px-2 py-1 hidden lg:block">
          <div className="text-xs font-semibold text-slate-100">ปรับแต่งประสบการณ์</div>
          <div className="text-[11px] text-slate-400 truncate mt-0.5">{projectName}</div>
        </div>
        <nav className="flex lg:flex-col gap-1">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === id
                  ? 'bg-blue-600/20 border border-blue-500/40 text-blue-200'
                  : 'border border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#1c212b]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {onSwitchToBuild && (
          <div className="hidden lg:block mt-auto pt-3 border-t border-[#282e3a]">
            <button
              type="button"
              onClick={onSwitchToBuild}
              className="w-full py-2 px-3 rounded-md bg-[#20242d] hover:bg-[#2a303c] text-xs font-medium text-slate-200 cursor-pointer"
            >
              กลับไปหน้าสร้าง / แก้ไขฉาก 3D
            </button>
          </div>
        )}
      </aside>

      {/* Main Config Body */}
      <div className="flex-1 overflow-y-auto p-5 sm:p-6">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* TAB 1: GENERAL & ACCESS */}
          {activeTab === 'general' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-lg font-semibold text-slate-100">ข้อมูลพื้นฐาน & สิทธิ์เข้าเล่น (Basic Info & Access)</h1>
                <p className="text-xs text-slate-400 mt-1">
                  ตั้งค่าชื่อเกม คำอธิบาย หน้าปก แนวเกม และจำกัดจำนวนผู้เล่นในเซิร์ฟเวอร์แบบละเอียด
                </p>
              </div>

              <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="md:col-span-2 space-y-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-200">ชื่อเกม / ประสบการณ์</span>
                    <input
                      type="text"
                      value={projectName}
                      onChange={(e) => onUpdateMeta({ name: e.target.value.slice(0, 64) })}
                      className="w-full bg-[#111317] border border-[#282e3a] focus:border-blue-500 rounded-md px-3 py-2 text-xs text-slate-100 outline-none"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-200">คำอธิบายเกม</span>
                    <textarea
                      rows={3}
                      value={projectDescription}
                      onChange={(e) => onUpdateMeta({ description: e.target.value.slice(0, 400) })}
                      placeholder="บอกผู้เล่นว่าเกมนี้เล่นอย่างไร มีด่านอะไรบ้าง..."
                      className="w-full bg-[#111317] border border-[#282e3a] focus:border-blue-500 rounded-md px-3 py-2 text-xs text-slate-100 outline-none resize-none"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-slate-200">แนวเกม (Genre)</span>
                      <select
                        value={expCfg.genre}
                        onChange={(e) =>
                          onUpdateMeta({
                            experience: { ...expCfg, genre: e.target.value as ExperienceGenre },
                          })
                        }
                        className="w-full bg-[#111317] border border-[#282e3a] rounded-md px-2.5 py-2 text-xs text-slate-100 outline-none"
                      >
                        {GENRES.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-slate-200">ผู้เล่นสูงสุดต่อเซิร์ฟ</span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={systems.chat.maxPlayersPerServer ?? 12}
                        onChange={(e) =>
                          onChangeSystems({
                            ...systems,
                            chat: {
                              ...systems.chat,
                              maxPlayersPerServer: Math.max(1, Math.min(100, Number(e.target.value) || 12)),
                            },
                          })
                        }
                        className="w-full bg-[#111317] border border-[#282e3a] rounded-md px-2.5 py-2 text-xs font-mono-num text-slate-100 outline-none"
                      />
                    </label>
                  </div>
                </div>

                {/* Thumbnail */}
                <div className="space-y-2.5">
                  <div className="text-xs font-medium text-slate-200">ภาพหน้าปก (Thumbnail)</div>
                  <div className="aspect-video w-full rounded-lg bg-[#111317] border border-[#282e3a] overflow-hidden flex items-center justify-center">
                    {projectThumbnail ? (
                      <img src={projectThumbnail} alt={projectName} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-[11px] text-slate-500">ยังไม่มีภาพหน้าปก</span>
                    )}
                  </div>
                  <label className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#20242d] hover:bg-[#2a303c] text-xs text-slate-200 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-blue-400" />
                    <span>อัปโหลดรูปหน้าปกใหม่</span>
                    <input type="file" accept="image/*" onChange={handleThumbUpload} className="hidden" />
                  </label>
                </div>
              </section>

              <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-3">
                <div className="text-sm font-semibold text-slate-100">ความเป็นส่วนตัวและการเข้าถึง</div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {ACCESS_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateMeta({ experience: { ...expCfg, access: opt.id } })
                      }
                      className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        expCfg.access === opt.id
                          ? 'bg-blue-600/15 border-blue-500 text-slate-100'
                          : 'bg-[#12151c] border-[#282e3a] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div className="text-[11px] text-slate-400 mt-1 leading-relaxed">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: WORLD, SKY & REAL LIGHTS */}
          {activeTab === 'world' && (
            <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Sun className="w-4 h-4 text-amber-300 shrink-0" />
                  <div>
                    <h2 className="text-sm font-semibold text-slate-100">โลก ท้องฟ้า และแสงจริง (สไตล์ Roblox)</h2>
                    <p className="text-[11px] text-slate-400">
                      ไฟที่สร้างในฉากเป็นแสงจริงแบบไม่มีโมเดล ส่องกระทบวัตถุ 3 มิติและเงาจริงทั้งหมด
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SKY_PRESETS.map((preset) => {
                    const active = resolved.skyPreset === preset.id && !lighting.skyTextureAssetId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applySkyPreset(preset)}
                        className={`px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'bg-[#12151c] border border-[#282e3a] text-slate-300 hover:bg-[#20242d]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 bg-[#12151c] border border-[#282e3a] rounded-md p-3">
                <div className="flex items-center gap-2 text-xs text-slate-200 shrink-0">
                  <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
                  <span>เทกเจอร์ท้องฟ้า (Skybox):</span>
                </div>
                <select
                  value={lighting.skyTextureAssetId || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateLight({
                      skyTextureAssetId: val || undefined,
                      skyPreset: val ? 'custom' : resolved.skyPreset === 'custom' ? 'day' : resolved.skyPreset,
                    });
                  }}
                  className="flex-1 min-w-[200px] bg-[#111317] border border-[#282e3a] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none cursor-pointer"
                >
                  <option value="">ท้องฟ้าจำลองในตัว (Procedural Sky Dome)</option>
                  {imageAssets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      รูปนำเข้า: {asset.name}
                    </option>
                  ))}
                </select>
                {lighting.skyTextureAssetId && (
                  <button
                    type="button"
                    onClick={() => updateLight({ skyTextureAssetId: undefined, skyPreset: 'day' })}
                    className="px-2.5 py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs text-slate-200 cursor-pointer"
                  >
                    กลับไปใช้ท้องฟ้าจำลอง
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 pt-1">
                <div className="space-y-3 bg-[#12151c] border border-[#282e3a] rounded-md p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <Cloud className="w-3.5 h-3.5 text-sky-400" />
                    <span>ท้องฟ้าและเวลา</span>
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-300">
                      <span>เวลา (ClockTime)</span>
                      <span className="font-mono-num text-amber-300">{formatClockTime(resolved.clockTime)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      step={0.1}
                      value={resolved.clockTime}
                      onChange={(e) => updateLight({ clockTime: Number(e.target.value) })}
                      className="w-full accent-amber-400"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-300">
                      <span>ทิศดวงอาทิตย์ (Azimuth)</span>
                      <span className="font-mono-num text-slate-400">{Math.round(resolved.sunAzimuth)}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={1}
                      value={resolved.sunAzimuth}
                      onChange={(e) => updateLight({ sunAzimuth: Number(e.target.value) })}
                      className="w-full accent-blue-500"
                    />
                  </label>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <label className="space-y-1 text-[10px] text-slate-400 text-center">
                      <div>ยอดฟ้า</div>
                      <input
                        type="color"
                        value={resolved.skyTopColor}
                        onChange={(e) => updateLight({ skyTopColor: e.target.value, skyPreset: 'custom' })}
                        className="w-full h-7 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                      />
                    </label>
                    <label className="space-y-1 text-[10px] text-slate-400 text-center">
                      <div>เส้นขอบฟ้า</div>
                      <input
                        type="color"
                        value={resolved.skyHorizonColor}
                        onChange={(e) => updateLight({ skyHorizonColor: e.target.value, skyPreset: 'custom' })}
                        className="w-full h-7 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                      />
                    </label>
                    <label className="space-y-1 text-[10px] text-slate-400 text-center">
                      <div>ด้านล่าง</div>
                      <input
                        type="color"
                        value={resolved.skyBottomColor}
                        onChange={(e) => updateLight({ skyBottomColor: e.target.value, skyPreset: 'custom' })}
                        className="w-full h-7 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-300">
                      <span>ความหนาเมฆ</span>
                      <span className="font-mono-num text-slate-400">{Math.round(resolved.cloudDensity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={resolved.cloudDensity}
                      onChange={(e) => updateLight({ cloudDensity: Number(e.target.value) })}
                      className="w-full accent-sky-400"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-300">
                      <span>ความสว่างดวงดาว</span>
                      <span className="font-mono-num text-slate-400">{Math.round(resolved.starIntensity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={resolved.starIntensity}
                      onChange={(e) => updateLight({ starIntensity: Number(e.target.value) })}
                      className="w-full accent-indigo-400"
                    />
                  </label>
                </div>

                <div className="space-y-3 bg-[#12151c] border border-[#282e3a] rounded-md p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <Sun className="w-3.5 h-3.5 text-amber-300" />
                    <span>สีแสงและความสว่าง</span>
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-300">
                      <span>ความสว่างหลัก (Brightness)</span>
                      <span className="font-mono-num text-amber-300">{resolved.brightness.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={4}
                      step={0.05}
                      value={resolved.brightness}
                      onChange={(e) => updateLight({ brightness: Number(e.target.value) })}
                      className="w-full accent-amber-400"
                    />
                  </label>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                    <span>สีแสงหลัก (Sun Color)</span>
                    <input
                      type="color"
                      value={resolved.sunColor}
                      onChange={(e) => updateLight({ sunColor: e.target.value, skyPreset: 'custom' })}
                      className="w-8 h-6 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                    />
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-300">
                      <span>แสงบรรยากาศ (Ambient)</span>
                      <span className="font-mono-num text-slate-400">{resolved.ambientIntensity.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2.5}
                      step={0.05}
                      value={resolved.ambientIntensity}
                      onChange={(e) => updateLight({ ambientIntensity: Number(e.target.value) })}
                      className="w-full accent-blue-500"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>สีฟ้า</span>
                      <input
                        type="color"
                        value={resolved.ambientColor}
                        onChange={(e) => updateLight({ ambientColor: e.target.value, skyPreset: 'custom' })}
                        className="w-7 h-6 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>สะท้อนพื้น</span>
                      <input
                        type="color"
                        value={resolved.groundBounceColor}
                        onChange={(e) => updateLight({ groundBounceColor: e.target.value, skyPreset: 'custom' })}
                        className="w-7 h-6 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-3 bg-[#12151c] border border-[#282e3a] rounded-md p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <Gauge className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Exposure หมอก และเงา</span>
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-300">
                      <span>Exposure</span>
                      <span className="font-mono-num text-slate-400">{resolved.exposure.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={resolved.exposure}
                      onChange={(e) => updateLight({ exposure: Number(e.target.value) })}
                      className="w-full accent-blue-500"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer pt-1">
                    <span>เปิดหมอกบรรยากาศ (Fog)</span>
                    <input
                      type="checkbox"
                      checked={resolved.fogEnabled}
                      onChange={(e) => updateLight({ fogEnabled: e.target.checked })}
                      className="accent-blue-500 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                    <span>เปิดเงาจริง (Global Shadows)</span>
                    <input
                      type="checkbox"
                      checked={resolved.shadowEnabled}
                      onChange={(e) => updateLight({ shadowEnabled: e.target.checked })}
                      className="accent-blue-500 w-4 h-4"
                    />
                  </label>
                </div>
              </div>
            </section>
          )}

          {/* TAB 3: AVATAR, CAMERA & ROBLOX ZOOM */}
          {activeTab === 'avatar' && (
            <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-5">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-cyan-400 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">ตัวละคร กล้อง และระบบซูมสไตล์ Roblox</h2>
                  <p className="text-[11px] text-slate-400">
                    ตั้งค่าระยะซูมเข้า-ออก (ล้อเมาส์ / ปุ่ม I, O / ถ่างนิ้วบนมือถือ) และการเข้ามุมมองบุคคลที่ 1
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-3 bg-[#12151c] border border-[#282e3a] rounded-md p-4">
                  <label className="block space-y-1">
                    <div className="flex justify-between text-xs text-slate-300">
                      <span>ระยะกล้องเริ่มต้น</span>
                      <span className="font-mono-num text-slate-400">{cameraCfg.defaultDist} ม.</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={30}
                      step={1}
                      value={cameraCfg.defaultDist}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          camera: { ...cameraCfg, defaultDist: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-blue-500"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-400">ซูมใกล้สุด (0.5 = มุมมองบุคคลที่ 1)</span>
                      <input
                        type="number"
                        min={0.5}
                        max={12}
                        step={0.5}
                        value={cameraCfg.minZoom}
                        onChange={(e) =>
                          onChangeSystems({
                            ...systems,
                            camera: { ...cameraCfg, minZoom: Math.max(0.5, Number(e.target.value) || 0.5) },
                          })
                        }
                        className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1.5 text-xs font-mono-num text-slate-100"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-400">ซูมไกลสุด</span>
                      <input
                        type="number"
                        min={8}
                        max={80}
                        value={cameraCfg.maxZoom}
                        onChange={(e) =>
                          onChangeSystems({
                            ...systems,
                            camera: { ...cameraCfg, maxZoom: Math.max(8, Number(e.target.value) || 32) },
                          })
                        }
                        className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1.5 text-xs font-mono-num text-slate-100"
                      />
                    </label>
                  </div>

                  <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer pt-1">
                    <span>ซูมเข้าจนเป็นมุมมองบุคคลที่ 1 อัตโนมัติ (แบบ Roblox)</span>
                    <input
                      type="checkbox"
                      checked={cameraCfg.allowFirstPersonZoom !== false}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          camera: { ...cameraCfg, allowFirstPersonZoom: e.target.checked },
                        })
                      }
                      className="accent-blue-500 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                    <span>กล้องชนกำแพงอัตโนมัติ (ไม่มองทะลุผนัง)</span>
                    <input
                      type="checkbox"
                      checked={cameraCfg.cameraCollision !== false}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          camera: { ...cameraCfg, cameraCollision: e.target.checked },
                        })
                      }
                      className="accent-blue-500 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                    <span>บังคับมุมมองบุคคลที่ 1 ตลอดเวลา</span>
                    <input
                      type="checkbox"
                      checked={cameraCfg.firstPersonOnly}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          camera: { ...cameraCfg, firstPersonOnly: e.target.checked },
                        })
                      }
                      className="accent-blue-500 w-4 h-4"
                    />
                  </label>
                </div>

                <div className="space-y-3 bg-[#12151c] border border-[#282e3a] rounded-md p-4">
                  <label className="block space-y-1">
                    <div className="flex justify-between text-xs text-slate-300">
                      <span>ขนาดตัวละคร R6</span>
                      <span className="font-mono-num text-slate-400">{cameraCfg.avatarScale.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.2}
                      step={0.05}
                      value={cameraCfg.avatarScale}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          camera: { ...cameraCfg, avatarScale: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-blue-500"
                    />
                  </label>

                  <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer pt-1">
                    <span>อนุญาตผู้เล่นใส่ชุดจากห้องแต่งตัว</span>
                    <input
                      type="checkbox"
                      checked={cameraCfg.allowCustomOutfits !== false}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          camera: { ...cameraCfg, allowCustomOutfits: e.target.checked },
                        })
                      }
                      className="accent-blue-500 w-4 h-4"
                    />
                  </label>

                  <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                    <span>แสดงป้ายชื่อเหนือหัวผู้เล่น</span>
                    <input
                      type="checkbox"
                      checked={cameraCfg.showNameplates}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          camera: { ...cameraCfg, showNameplates: e.target.checked },
                        })
                      }
                      className="accent-blue-500 w-4 h-4"
                    />
                  </label>

                  <label className="flex items-center justify-between text-xs text-slate-300 pt-1">
                    <span>สีเสื้อมาตรฐาน (กรณีปิดชุดแต่งกาย)</span>
                    <input
                      type="color"
                      value={cameraCfg.defaultShirtColor}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          camera: { ...cameraCfg, defaultShirtColor: e.target.value },
                        })
                      }
                      className="w-8 h-6 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            </section>
          )}

          {/* TAB 4: PHYSICS, AUDIO & RULES */}
          {activeTab === 'gameplay' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Physics */}
              <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Wind className="w-4 h-4 text-blue-400" />
                    <h2 className="text-sm font-semibold text-slate-100">ฟิสิกส์และการเคลื่อนที่</h2>
                  </div>
                  <input
                    type="checkbox"
                    checked={systems.physics.enabled}
                    onChange={(e) =>
                      onChangeSystems({ ...systems, physics: { ...systems.physics, enabled: e.target.checked } })
                    }
                    className="accent-blue-500 w-4 h-4"
                  />
                </div>
                <label className="block space-y-1">
                  <div className="flex justify-between text-xs text-slate-300">
                    <span>แรงโน้มถ่วง (Gravity)</span>
                    <span className="font-mono-num text-slate-400">{systems.physics.gravity}</span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={-6}
                    step={1}
                    value={systems.physics.gravity}
                    onChange={(e) =>
                      onChangeSystems({ ...systems, physics: { ...systems.physics, gravity: Number(e.target.value) } })
                    }
                    className="w-full accent-blue-500"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between text-xs text-slate-300">
                    <span>ความเร็วเดิน (WalkSpeed)</span>
                    <span className="font-mono-num text-slate-400">{systems.physics.walkSpeed}</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={24}
                    step={1}
                    value={systems.physics.walkSpeed}
                    onChange={(e) =>
                      onChangeSystems({ ...systems, physics: { ...systems.physics, walkSpeed: Number(e.target.value) } })
                    }
                    className="w-full accent-blue-500"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between text-xs text-slate-300">
                    <span>แรงกระโดด (JumpPower)</span>
                    <span className="font-mono-num text-slate-400">{systems.physics.jumpForce}</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={24}
                    step={0.5}
                    value={systems.physics.jumpForce}
                    onChange={(e) =>
                      onChangeSystems({ ...systems, physics: { ...systems.physics, jumpForce: Number(e.target.value) } })
                    }
                    className="w-full accent-blue-500"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer pt-1">
                  <span>กระโดดสองจังหวะ (Double Jump)</span>
                  <input
                    type="checkbox"
                    checked={systems.physics.allowDoubleJump}
                    onChange={(e) =>
                      onChangeSystems({
                        ...systems,
                        physics: { ...systems.physics, allowDoubleJump: e.target.checked },
                      })
                    }
                    className="accent-blue-500 w-4 h-4"
                  />
                </label>
              </section>

              {/* Health & Audio */}
              <div className="space-y-5">
                <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Heart className="w-4 h-4 text-rose-400" />
                      <h2 className="text-sm font-semibold text-slate-100">พลังชีวิตและกติกาเกม</h2>
                    </div>
                    <input
                      type="checkbox"
                      checked={healthCfg.enabled}
                      onChange={(e) =>
                        onChangeSystems({ ...systems, health: { ...healthCfg, enabled: e.target.checked } })
                      }
                      className="accent-blue-500 w-4 h-4"
                    />
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-xs text-slate-300">
                      <span>พลังชีวิตสูงสุด (Max HP)</span>
                      <span className="font-mono-num text-slate-400">{healthCfg.maxHealth}</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={500}
                      step={10}
                      value={healthCfg.maxHealth}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          health: { ...healthCfg, maxHealth: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-rose-500"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                    <span>รับดาเมจเมื่อตกจากที่สูง</span>
                    <input
                      type="checkbox"
                      checked={healthCfg.fallDamage}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          health: { ...healthCfg, fallDamage: e.target.checked },
                        })
                      }
                      className="accent-blue-500 w-4 h-4"
                    />
                  </label>
                </section>

                <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Volume2 className="w-4 h-4 text-emerald-400" />
                      <h2 className="text-sm font-semibold text-slate-100">ระบบเสียงและฝีเท้า</h2>
                    </div>
                    <input
                      type="checkbox"
                      checked={audioCfg.enabled !== false}
                      onChange={(e) =>
                        onChangeSystems({ ...systems, audio: { ...audioCfg, enabled: e.target.checked } })
                      }
                      className="accent-emerald-500 w-4 h-4"
                    />
                  </div>
                  <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                    <span>เสียงเดินตามพื้นผิวเทกเจอร์</span>
                    <input
                      type="checkbox"
                      checked={audioCfg.footstepsEnabled !== false}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          audio: { ...audioCfg, footstepsEnabled: e.target.checked },
                        })
                      }
                      className="accent-blue-500 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                    <span>เสียงกระโดด</span>
                    <input
                      type="checkbox"
                      checked={audioCfg.jumpSoundEnabled !== false}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          audio: { ...audioCfg, jumpSoundEnabled: e.target.checked },
                        })
                      }
                      className="accent-blue-500 w-4 h-4"
                    />
                  </label>
                </section>

                {/* Inventory */}
                <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Backpack className="w-4 h-4 text-amber-400" />
                      <h2 className="text-sm font-semibold text-slate-100">ช่องเก็บของ</h2>
                    </div>
                    <input
                      type="checkbox"
                      checked={systems.inventory.enabled}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          inventory: { ...systems.inventory, enabled: e.target.checked },
                        })
                      }
                      className="accent-blue-500 w-4 h-4"
                    />
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-xs text-slate-300">
                      <span>จำนวนช่องสูงสุด</span>
                      <span className="font-mono-num text-slate-400">{systems.inventory.maxSlots} ช่อง</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={16}
                      step={1}
                      value={systems.inventory.maxSlots}
                      onChange={(e) =>
                        onChangeSystems({
                          ...systems,
                          inventory: { ...systems.inventory, maxSlots: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-blue-500"
                    />
                  </label>
                </section>
              </div>
            </div>
          )}

          {/* TAB 5: NETWORK, CHAT, GRAPHICS & SCRIPTING */}
          {activeTab === 'network' && (
            <div className="space-y-5">
              <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Code2 className="w-4 h-4 text-violet-400" />
                  <h2 className="text-sm font-semibold text-slate-100">ภาษาโค้ด & ประสิทธิภาพ</h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {SCRIPT_LANGUAGES.map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => onChangeScriptLanguage?.(lang.id)}
                      className={`px-3 py-2.5 rounded-md border text-left cursor-pointer ${
                        scriptLanguage === lang.id
                          ? 'bg-violet-600/15 border-violet-500/50 text-slate-100'
                          : 'bg-[#12151c] border-[#282e3a] text-slate-300'
                      }`}
                    >
                      <div className="text-xs font-semibold">{lang.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{lang.desc}</div>
                    </button>
                  ))}
                </div>
                <div className="pt-3 border-t border-[#282e3a] space-y-2">
                  <div className="flex justify-between text-xs text-slate-300">
                    <span>คุณภาพกราฟิกรวม ({profile.tierLabel})</span>
                    <span className="font-mono-num text-blue-300">
                      {profile.level}/10 · {renderStats.drawCalls} calls
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={profile.level}
                    onChange={(e) => onChangeGraphicsLevel(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                  <div className="flex justify-between text-xs text-slate-300 pt-1">
                    <span>ความเร็วการหันกล้อง</span>
                    <span className="font-mono-num text-blue-300">{cameraSensitivity.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={2.5}
                    step={0.05}
                    value={cameraSensitivity}
                    onChange={(e) => onChangeCameraSensitivity(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                </div>
              </section>

              <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-emerald-400" />
                    <h2 className="text-sm font-semibold text-slate-100">แชตและข้ามแพลตฟอร์ม</h2>
                  </div>
                  <input
                    type="checkbox"
                    checked={systems.chat.enabled}
                    onChange={(e) =>
                      onChangeSystems({ ...systems, chat: { ...systems.chat, enabled: e.target.checked } })
                    }
                    className="accent-blue-500 w-4 h-4"
                  />
                </div>
                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>เปิดกรอบแชตลอยเหนือหัว 3D</span>
                  <input
                    type="checkbox"
                    checked={systems.chat.bubbleEnabled !== false}
                    onChange={(e) =>
                      onChangeSystems({ ...systems, chat: { ...systems.chat, bubbleEnabled: e.target.checked } })
                    }
                    className="accent-blue-500 w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>อนุญาตเล่นข้ามแพลตฟอร์ม (PC + มือถือ)</span>
                  <input
                    type="checkbox"
                    checked={systems.chat.allowCrossPlatform !== false}
                    onChange={(e) =>
                      onChangeSystems({
                        ...systems,
                        chat: { ...systems.chat, allowCrossPlatform: e.target.checked },
                      })
                    }
                    className="accent-blue-500 w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>กรองคำไม่สุภาพ</span>
                  <input
                    type="checkbox"
                    checked={systems.chat.filterProfanity}
                    onChange={(e) =>
                      onChangeSystems({
                        ...systems,
                        chat: { ...systems.chat, filterProfanity: e.target.checked },
                      })
                    }
                    className="accent-blue-500 w-4 h-4"
                  />
                </label>
              </section>

              <section className="bg-[#14171d] border border-[#282e3a] rounded-lg p-5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-slate-300" />
                  <h2 className="text-sm font-semibold text-slate-100">ระบบแกนกลางที่ล็อกไว้</h2>
                </div>
                <div className="divide-y divide-[#282e3a] border-t border-[#282e3a] pt-1">
                  {LOCKED_CORE_SUBSYSTEMS.map((sub) => (
                    <div key={sub.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="text-slate-200">{sub.name}</span>
                      </div>
                      <span className="text-[11px] text-slate-500">{sub.scope}</span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 6: PUBLISH AS WEB & SHARE WITH FRIENDS */}
          {activeTab === 'publish' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-lg font-semibold text-slate-100">เปิดเกมเป็นเว็บให้เพื่อนเข้าเล่นด้วยกัน</h1>
                <p className="text-xs text-slate-400 mt-1">
                  อัปโหลดเวอร์ชันล่าสุดของเกมขึ้นเซิร์ฟเวอร์ แล้วส่งลิงก์เว็บให้เพื่อนกดเปิดเล่นได้ทั้งบนคอมและมือถือทันที
                </p>
              </div>

              <section className="bg-[#181b22] border border-blue-500/35 rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-slate-100">1. อัปเดตเกมขึ้นเซิร์ฟเวอร์เว็บ</div>
                    <div className="text-xs text-slate-400">
                      จำกัดห้องละ {systems.chat.maxPlayersPerServer ?? 12} คน · แนว {GENRES.find((g) => g.id === expCfg.genre)?.label}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={publishingWeb || !onPublishToWeb}
                    onClick={onPublishToWeb}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Rocket className="w-4 h-4" />
                    <span>{publishingWeb ? 'กำลังอัปโหลด...' : 'อัปโหลดเกมขึ้นลิงก์เว็บ'}</span>
                  </button>
                </div>

                <div className="pt-3 border-t border-[#282e3a] space-y-2">
                  <div className="text-xs font-medium text-slate-200">ลิงก์เข้าเล่นเกมนี้โดยตรง:</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={effectiveShareUrl}
                      className="flex-1 min-w-[220px] bg-[#111317] border border-[#282e3a] rounded-md px-3 py-2 text-xs font-mono-num text-blue-300 outline-none"
                    />
                    <button
                      type="button"
                      onClick={copyShareUrl}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#20242d] hover:bg-[#2a303c] text-xs font-medium text-slate-100 cursor-pointer"
                    >
                      {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedUrl ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}</span>
                    </button>
                  </div>
                </div>
              </section>

              <section className="bg-[#181b22] border border-emerald-500/35 rounded-lg p-5 space-y-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-slate-100">
                    2. เล่นผ่านเว็บ GitHub Pages (ไม่ต้องใช้เซิร์ฟเวอร์)
                  </div>
                  <div className="text-xs text-slate-400">
                    ฝังข้อมูลเกมลงในลิงก์ <code className="text-emerald-300">#kbg=</code> เพื่อให้เปิดเล่นได้ทันทีบนเว็บบน GitHub (<code className="text-slate-300">username.github.io/repo/</code>) ทั้งคอมและมือถือ
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-slate-300">
                    URL เว็บ GitHub Pages ของคุณ (เว้นว่างเพื่อใช้โดเมนปัจจุบัน)
                  </label>
                  <input
                    type="url"
                    value={githubBaseUrl}
                    onChange={(e) => setGithubBaseUrl(e.target.value)}
                    placeholder="https://yourname.github.io/korabox-studio/"
                    className="w-full bg-[#111317] border border-[#282e3a] rounded-md px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={buildingGithubLink || !onBuildGithubShareLink}
                    onClick={async () => {
                      if (!onBuildGithubShareLink) return;
                      setBuildingGithubLink(true);
                      try {
                        const url = await onBuildGithubShareLink(githubBaseUrl);
                        setGithubShareUrl(url);
                        try {
                          await navigator.clipboard.writeText(url);
                          onToast?.('สร้างและคัดลอกลิงก์ GitHub Pages (#kbg=) แล้ว!');
                        } catch {
                          onToast?.('สร้างลิงก์ GitHub Pages แล้ว คัดลอกด้านล่างได้เลย');
                        }
                      } finally {
                        setBuildingGithubLink(false);
                      }
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{buildingGithubLink ? 'กำลังบีบอัดลิงก์...' : 'สร้างและคัดลอกลิงก์เล่นบน GitHub'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!onDownloadGithubHtml}
                    onClick={() => onDownloadGithubHtml?.(githubBaseUrl)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#20242d] hover:bg-[#2a303c] disabled:opacity-50 text-xs font-medium text-slate-100 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>ดาวน์โหลดหน้าเว็บ HTML สำหรับ GitHub</span>
                  </button>
                </div>

                {githubShareUrl && (
                  <div className="pt-2 border-t border-[#282e3a] space-y-1.5">
                    <div className="text-[11px] text-emerald-300">ลิงก์เกมพร้อมเล่นบน GitHub Pages ({githubShareUrl.length.toLocaleString()} ตัวอักษร):</div>
                    <input
                      type="text"
                      readOnly
                      value={githubShareUrl}
                      className="w-full bg-[#111317] border border-[#282e3a] rounded-md px-3 py-2 text-[11px] font-mono-num text-emerald-300 outline-none"
                    />
                  </div>
                )}

                <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-300 leading-relaxed pt-2 border-t border-[#282e3a]">
                  <li>
                    อัปโหลดโปรเจกต์ขึ้น GitHub Repository แล้วเปิด <strong className="text-white">Settings → Pages → Source: GitHub Actions</strong> (เวิร์กโฟลว์พร้อมDeploy ให้อัตโนมัติเมื่อ push)
                  </li>
                  <li>
                    นำ URL จาก GitHub Pages มาวางในช่องด้านบน แล้วกด <strong className="text-emerald-300">สร้างและคัดลอกลิงก์เล่นบน GitHub</strong> ส่งให้เพื่อนเล่นได้ทันที
                  </li>
                  <li>
                    ระหว่างเล่นผ่านลิงก์ GitHub Pages ระบบแชตและผู้เล่นหลายคนยังเชื่อมต่อไปยังเซิร์ฟเวอร์กลางให้อัตโนมัติ
                  </li>
                </ol>
              </section>

              <section className="bg-[#14171d] border border-[#282e3a] rounded-lg p-5 space-y-2.5 text-xs text-slate-300">
                <div className="font-semibold text-slate-100">วิธีเปิดเป็นเว็บสาธารณะ (แบบเชื่อมเซิร์ฟเวอร์เต็มรูปแบบ):</div>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-300 leading-relaxed">
                  <li>
                    กดปุ่ม <strong className="text-white">อัปโหลดเกมขึ้นลิงก์เว็บ</strong> ด้านบนก่อนเพื่อบันทึกด่านล่าสุดไว้บนเซิร์ฟเวอร์
                  </li>
                  <li>
                    กดปุ่ม <strong className="text-blue-300">Publish App / Deploy</strong> ของ AI Studio (ปุ่มมุมขวาบนหรือปุ่มลัดในแชต) เพื่อเปิดแอปเป็นเว็บ URL สาธารณะ
                  </li>
                  <li>
                    นำโดเมนเว็บที่ได้จากการ Publish มาต่อด้วย{' '}
                    <code className="text-amber-300">?play={gameId}</code> แล้วส่งให้เพื่อน เพื่อนเปิดปุ๊บจะเข้าเล่นห้องเดียวกันทั้ง PC และมือถือทันที!
                  </li>
                </ol>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
