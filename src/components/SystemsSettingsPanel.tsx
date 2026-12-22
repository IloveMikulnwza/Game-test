import {
  Backpack,
  Camera,
  Code2,
  Gauge,
  Heart,
  Lock,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Sun,
  Wind,
} from 'lucide-react';
import {
  DEFAULT_CAMERA_SYSTEM,
  DEFAULT_HEALTH_SYSTEM,
  LOCKED_CORE_SUBSYSTEMS,
} from '../engine/coreKernel.ts';
import {
  deriveGraphicsProfile,
  type GameSystemsConfig,
  type LightingPreset,
  type LightingSettings,
  type RenderStats,
  type ScriptLanguage,
} from '../engine/types.ts';

interface SystemsSettingsPanelProps {
  systems: GameSystemsConfig;
  lighting: LightingSettings;
  graphicsLevel: number;
  cameraSensitivity: number;
  renderStats: RenderStats;
  scriptLanguage?: ScriptLanguage;
  onChangeSystems: (next: GameSystemsConfig) => void;
  onChangeLighting: (next: LightingSettings) => void;
  onChangeGraphicsLevel: (level: number) => void;
  onChangeCameraSensitivity: (sens: number) => void;
  onChangeScriptLanguage?: (lang: ScriptLanguage) => void;
  onBakeLights?: () => void;
}

const LIGHTING_PRESETS: { id: LightingPreset; label: string }[] = [
  { id: 'daylight', label: 'กลางวันใส' },
  { id: 'golden', label: 'เย็นแสงทอง' },
  { id: 'studio_night', label: 'สตูดิโอกลางคืน' },
];

const SCRIPT_LANGUAGES: { id: ScriptLanguage; label: string; desc: string }[] = [
  { id: 'js', label: 'JavaScript Sandbox', desc: 'ยืดหยุ่นสูง เขียนสคริปต์สมัยใหม่ได้เต็มที่' },
  { id: 'kscript', label: 'KoraScript (คล้าย Lua)', desc: 'ไวยากรณ์สั้นอ่านง่าย แบบสไตล์เกมบล็อก' },
  { id: 'hybrid', label: 'Hybrid (โหนด + โค้ด)', desc: 'เชื่อม Visual Nodes ร่วมกับสคริปต์ได้อย่างอิสระ' },
];

export function SystemsSettingsPanel({
  systems,
  lighting,
  graphicsLevel,
  cameraSensitivity,
  renderStats,
  scriptLanguage = 'hybrid',
  onChangeSystems,
  onChangeLighting,
  onChangeGraphicsLevel,
  onChangeCameraSensitivity,
  onChangeScriptLanguage,
  onBakeLights,
}: SystemsSettingsPanelProps) {
  const profile = deriveGraphicsProfile(graphicsLevel);
  const cameraCfg = { ...DEFAULT_CAMERA_SYSTEM, ...(systems.camera || {}) };
  const healthCfg = { ...DEFAULT_HEALTH_SYSTEM, ...(systems.health || {}) };
  const bakeEnabled = lighting.bakeStaticLights !== false;

  return (
    <div className="flex-1 overflow-y-auto bg-[#111317] p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">ระบบพื้นฐาน การตั้งค่าขั้นสูง และประสิทธิภาพของเกม</h1>
          <p className="text-xs text-slate-400 mt-1">
            ปรับแต่งฟิสิกส์ กล้อง ตัวละคร พลังชีวิต ช่องเก็บของ แชตข้ามแพลตฟอร์ม แสงนิ่งอบล่วงหน้า และภาษาโค้ดของเกมนี้ได้อย่างละเอียด
          </p>
        </div>

        {/* Script Language + Baked Static Lighting Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Script Language */}
          <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-violet-400 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-100">ภาษาโค้ดสำหรับเกมนี้</h2>
                <p className="text-[11px] text-slate-400">กำหนดภาษาหลักที่ Sandbox ของเกมจะคอมไพล์เมื่อเปิดเล่น</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 pt-1">
              {SCRIPT_LANGUAGES.map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => onChangeScriptLanguage?.(lang.id)}
                  className={`flex items-start justify-between gap-3 px-3 py-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                    scriptLanguage === lang.id
                      ? 'bg-violet-600/15 border-violet-500/50 text-slate-100'
                      : 'bg-[#12151c] border-[#282e3a] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold">{lang.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{lang.desc}</div>
                  </div>
                  <span
                    className={`w-3.5 h-3.5 mt-0.5 rounded-full border shrink-0 ${
                      scriptLanguage === lang.id
                        ? 'border-violet-400 bg-violet-500'
                        : 'border-slate-600'
                    }`}
                  />
                </button>
              ))}
            </div>
          </section>

          {/* Baked Static Lighting */}
          <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">ระบบแสงนิ่งอบล่วงหน้า (Baked Lights)</h2>
                  <p className="text-[11px] text-slate-400">
                    ไฟที่ตั้ง Anchored จะไม่คำนวณเรียลไทม์ ช่วยประหยัด GPU และดัน FPS ให้ลื่นทั้งคอมและมือถือ
                  </p>
                </div>
              </div>
              <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer shrink-0">
                <span>{bakeEnabled ? 'เปิด' : 'ปิด'}</span>
                <input
                  type="checkbox"
                  checked={bakeEnabled}
                  onChange={(e) => onChangeLighting({ ...lighting, bakeStaticLights: e.target.checked })}
                  className="accent-blue-500 w-4 h-4"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-[#12151c] border border-[#282e3a] rounded-md p-3 text-xs">
              <div>
                <div className="text-[11px] text-slate-500">ดวงไฟที่อบแล้ว</div>
                <div className="font-mono-num text-amber-300 text-sm font-semibold mt-0.5">
                  {renderStats.bakedLightsCount ?? 0} ดวง
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">อบครั้งล่าสุด</div>
                <div className="text-slate-200 mt-0.5 font-mono-num">
                  {lighting.bakedAt ? new Date(lighting.bakedAt).toLocaleTimeString('th-TH') : 'ยังไม่เคยอบ'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!onBakeLights}
                onClick={() => onBakeLights?.()}
                className="flex items-center gap-1.5 px-4 py-2 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Bake แสงเดี๋ยวนี้</span>
              </button>
              <div className="flex-1 min-w-[160px] space-y-1 pl-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>ความสว่าง (Exposure)</span>
                  <span className="font-mono-num">{lighting.exposure.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.8}
                  step={0.05}
                  value={lighting.exposure}
                  onChange={(e) => onChangeLighting({ ...lighting, exposure: Number(e.target.value) })}
                  className="w-full accent-blue-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#282e3a]">
              <div className="flex items-center gap-1.5 text-xs text-slate-400 mr-1">
                <Sun className="w-3.5 h-3.5 text-amber-300" />
                <span>โทนแสง:</span>
              </div>
              {LIGHTING_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onChangeLighting({ ...lighting, preset: p.id })}
                  className={`py-1 px-2.5 text-xs rounded cursor-pointer transition-colors ${
                    lighting.preset === p.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-[#20242d] text-slate-300 hover:bg-[#2a303c]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Unified Single-Slider Graphics Control */}
        <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Gauge className="w-4 h-4 text-sky-400 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-100">หลอดปรับคุณภาพรวม (หลอดเดียว)</h2>
                <p className="text-[11px] text-slate-400">
                  ปรับคุณภาพกราฟิก · ระยะการมอง · แสงและเงา · ความละเอียดภาพ พร้อมกันในครั้งเดียว
                </p>
              </div>
            </div>
            <div className="text-xs font-mono-num text-blue-300">
              ระดับ {profile.level}/10 · {profile.tierLabel}
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={profile.level}
              onChange={(e) => onChangeGraphicsLevel(Number(e.target.value))}
              className="w-full accent-blue-500 h-2 cursor-pointer"
              aria-label="ระดับคุณภาพรวม"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono-num px-0.5">
              <span>1 ประหยัดสุด</span>
              <span>4</span>
              <span>6 สมดุล</span>
              <span>8</span>
              <span>10 ละเอียดสุด</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#282e3a] text-xs">
            <div>
              <div className="text-[11px] text-slate-500">ความละเอียดภาพ</div>
              <div className="font-mono-num text-slate-200 mt-0.5">{profile.pixelScale.toFixed(2)}x</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">ระยะการมองเห็น</div>
              <div className="font-mono-num text-slate-200 mt-0.5">{profile.viewDistance} ม.</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">แสงและเงา</div>
              <div className="text-slate-200 mt-0.5">
                {profile.shadowsEnabled ? `เปิด (${profile.shadowMapSize}px)` : 'ปิด (ประหยัด)'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">ประสิทธิภาพปัจจุบัน</div>
              <div className="font-mono-num text-slate-200 mt-0.5">
                {renderStats.drawCalls} calls · {renderStats.triangles.toLocaleString()} tris
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#282e3a] space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-200 font-medium">ความเร็วการหันกล้อง (Mouse / Touch Sensitivity)</span>
              <span className="font-mono-num text-blue-300">{cameraSensitivity.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={2.5}
              step={0.05}
              value={cameraSensitivity}
              onChange={(e) => onChangeCameraSensitivity(Number(e.target.value))}
              className="w-full accent-blue-500 h-2 cursor-pointer"
              aria-label="ความเร็วการหันกล้อง"
            />
          </div>
        </section>

        {/* Detailed 10x Game Systems Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {/* Physics & Movement */}
          <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Wind className="w-4 h-4 text-blue-400 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">ฟิสิกส์และการเคลื่อนที่</h2>
                  <p className="text-[11px] text-slate-400">เดิน, วิ่ง, กระโดด, คุมกลางอากาศ</p>
                </div>
              </div>
              <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer shrink-0">
                <span>{systems.physics.enabled ? 'เปิด' : 'ปิด'}</span>
                <input
                  type="checkbox"
                  checked={systems.physics.enabled}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      physics: { ...systems.physics, enabled: e.target.checked },
                    })
                  }
                  className="accent-blue-500 w-4 h-4"
                />
              </label>
            </div>

            <div className={`space-y-2.5 pt-2 border-t border-[#282e3a] ${!systems.physics.enabled ? 'opacity-45 pointer-events-none' : ''}`}>
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>แรงโน้มถ่วง</span>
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
                  <span>ความเร็วเดิน</span>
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
                  <span>ความเร็ววิ่ง (กด Shift)</span>
                  <span className="font-mono-num text-slate-400">{systems.physics.runSpeed ?? Math.round(systems.physics.walkSpeed * 1.45)}</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={36}
                  step={1}
                  value={systems.physics.runSpeed ?? Math.round(systems.physics.walkSpeed * 1.45)}
                  onChange={(e) =>
                    onChangeSystems({ ...systems, physics: { ...systems.physics, runSpeed: Number(e.target.value) } })
                  }
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>แรงกระโดด</span>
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
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>คุมทิศทางกลางอากาศ (Air Control)</span>
                  <span className="font-mono-num text-slate-400">{Math.round((systems.physics.airControl ?? 0.65) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={systems.physics.airControl ?? 0.65}
                  onChange={(e) =>
                    onChangeSystems({ ...systems, physics: { ...systems.physics, airControl: Number(e.target.value) } })
                  }
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>จังหวะเผื่อกระโดด (Coyote Time)</span>
                  <span className="font-mono-num text-slate-400">{(systems.physics.coyoteTime ?? 0.12).toFixed(2)} วิ</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.35}
                  step={0.02}
                  value={systems.physics.coyoteTime ?? 0.12}
                  onChange={(e) =>
                    onChangeSystems({ ...systems, physics: { ...systems.physics, coyoteTime: Number(e.target.value) } })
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
                    onChangeSystems({ ...systems, physics: { ...systems.physics, allowDoubleJump: e.target.checked } })
                  }
                  className="accent-blue-500 w-4 h-4"
                />
              </label>
            </div>
          </section>

          {/* Camera & Avatar */}
          <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-cyan-400 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-100">กล้องและตัวละครผู้เล่น</h2>
                <p className="text-[11px] text-slate-400">ระยะซูม, มุมมองบุคคลที่ 1, ขนาด R6</p>
              </div>
            </div>
            <div className="space-y-2.5 pt-2 border-t border-[#282e3a]">
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>ระยะกล้องเริ่มต้น</span>
                  <span className="font-mono-num text-slate-400">{cameraCfg.defaultDist} ม.</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={24}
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
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">ซูมใกล้สุด</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={cameraCfg.minZoom}
                    onChange={(e) =>
                      onChangeSystems({
                        ...systems,
                        camera: { ...cameraCfg, minZoom: Math.max(1, Number(e.target.value) || 4) },
                      })
                    }
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs font-mono-num text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">ซูมไกลสุด</span>
                  <input
                    type="number"
                    min={8}
                    max={45}
                    value={cameraCfg.maxZoom}
                    onChange={(e) =>
                      onChangeSystems({
                        ...systems,
                        camera: { ...cameraCfg, maxZoom: Math.max(8, Number(e.target.value) || 24) },
                      })
                    }
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs font-mono-num text-slate-100"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>ขนาดตัวละคร R6</span>
                  <span className="font-mono-num text-slate-400">{cameraCfg.avatarScale.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.8}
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
              <label className="flex items-center justify-between text-xs text-slate-300">
                <span>สีเสื้อเริ่มต้นผู้เล่น</span>
                <input
                  type="color"
                  value={cameraCfg.defaultShirtColor}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      camera: { ...cameraCfg, defaultShirtColor: e.target.value },
                    })
                  }
                  className="w-7 h-6 rounded border border-[#282e3a] bg-transparent cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>บังคับมุมมองบุคคลที่ 1</span>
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
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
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
            </div>
          </section>

          {/* Health & Rules */}
          <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Heart className="w-4 h-4 text-rose-400 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">พลังชีวิตและกติกาเกม</h2>
                  <p className="text-[11px] text-slate-400">HP, ดาเมจตกจากที่สูง, จุดเช็กพอยต์</p>
                </div>
              </div>
              <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer shrink-0">
                <span>{healthCfg.enabled ? 'เปิด' : 'ปิด'}</span>
                <input
                  type="checkbox"
                  checked={healthCfg.enabled}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      health: { ...healthCfg, enabled: e.target.checked },
                    })
                  }
                  className="accent-blue-500 w-4 h-4"
                />
              </label>
            </div>
            <div className={`space-y-2.5 pt-2 border-t border-[#282e3a] ${!healthCfg.enabled ? 'opacity-45 pointer-events-none' : ''}`}>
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
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>เวลารอบเล่น (0 = ไม่จำกัด)</span>
                  <span className="font-mono-num text-slate-400">{healthCfg.roundTimerSec} วิ</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={600}
                  step={15}
                  value={healthCfg.roundTimerSec}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      health: { ...healthCfg, roundTimerSec: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer pt-1">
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
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>บันทึกจุดเช็กพอยต์อัตโนมัติ</span>
                <input
                  type="checkbox"
                  checked={healthCfg.checkpoints}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      health: { ...healthCfg, checkpoints: e.target.checked },
                    })
                  }
                  className="accent-blue-500 w-4 h-4"
                />
              </label>
            </div>
          </section>

          {/* Inventory & Economy */}
          <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Backpack className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">ช่องเก็บของและสกุลเงิน</h2>
                  <p className="text-[11px] text-slate-400">โผล่เฉพาะตอนมีไอเทมเท่านั้น</p>
                </div>
              </div>
              <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer shrink-0">
                <span>{systems.inventory.enabled ? 'เปิด' : 'ปิด'}</span>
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
              </label>
            </div>

            <div className={`space-y-2.5 pt-2 border-t border-[#282e3a] ${!systems.inventory.enabled ? 'opacity-45 pointer-events-none' : ''}`}>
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
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>ซ้อนต่อช่องสูงสุด</span>
                  <span className="font-mono-num text-slate-400">{systems.inventory.stackLimit}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={99}
                  step={1}
                  value={systems.inventory.stackLimit}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      inventory: { ...systems.inventory, stackLimit: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-blue-500"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">ชื่อสกุลเงิน</span>
                  <input
                    type="text"
                    value={systems.inventory.currencyName ?? 'Coins'}
                    onChange={(e) =>
                      onChangeSystems({
                        ...systems,
                        inventory: { ...systems.inventory, currencyName: e.target.value.slice(0, 16) },
                      })
                    }
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">เงินเริ่มต้น</span>
                  <input
                    type="number"
                    min={0}
                    max={999999}
                    value={systems.inventory.startingCurrency ?? 0}
                    onChange={(e) =>
                      onChangeSystems({
                        ...systems,
                        inventory: {
                          ...systems.inventory,
                          startingCurrency: Math.max(0, Number(e.target.value) || 0),
                        },
                      })
                    }
                    className="w-full bg-[#111317] border border-[#282e3a] rounded px-2 py-1 text-xs font-mono-num text-slate-100"
                  />
                </label>
              </div>
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer pt-1">
                <span>อนุญาตให้ทิ้งไอเทมได้</span>
                <input
                  type="checkbox"
                  checked={systems.inventory.allowDrop}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      inventory: { ...systems.inventory, allowDrop: e.target.checked },
                    })
                  }
                  className="accent-blue-500 w-4 h-4"
                />
              </label>
            </div>
          </section>

          {/* Server Chat & Cross-Platform */}
          <section className="bg-[#181b22] border border-[#282e3a] rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">แชตและข้ามแพลตฟอร์ม</h2>
                  <p className="text-[11px] text-slate-400">PC + มือถือในห้องเดียว, กรอบลอยเหนือหัว</p>
                </div>
              </div>
              <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer shrink-0">
                <span>{systems.chat.enabled ? 'เปิด' : 'ปิด'}</span>
                <input
                  type="checkbox"
                  checked={systems.chat.enabled}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      chat: { ...systems.chat, enabled: e.target.checked },
                    })
                  }
                  className="accent-blue-500 w-4 h-4"
                />
              </label>
            </div>

            <div className={`space-y-2.5 pt-2 border-t border-[#282e3a] ${!systems.chat.enabled ? 'opacity-45 pointer-events-none' : ''}`}>
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>ความยาวสูงสุด</span>
                  <span className="font-mono-num text-slate-400">{systems.chat.maxLength} ตัว</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={240}
                  step={10}
                  value={systems.chat.maxLength}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      chat: { ...systems.chat, maxLength: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>ระยะมองแชตลอยเหนือหัว</span>
                  <span className="font-mono-num text-slate-400">{systems.chat.bubbleMaxDist ?? 42} ม.</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={90}
                  step={3}
                  value={systems.chat.bubbleMaxDist ?? 42}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      chat: { ...systems.chat, bubbleMaxDist: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>คูลดาวน์กันสแปม</span>
                  <span className="font-mono-num text-slate-400">{(systems.chat.cooldownMs / 1000).toFixed(1)} วิ</span>
                </div>
                <input
                  type="range"
                  min={300}
                  max={5000}
                  step={100}
                  value={systems.chat.cooldownMs}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      chat: { ...systems.chat, cooldownMs: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>เปิดกรอบแชตลอยเหนือหัว 3D</span>
                <input
                  type="checkbox"
                  checked={systems.chat.bubbleEnabled !== false}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      chat: { ...systems.chat, bubbleEnabled: e.target.checked },
                    })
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
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>แจ้งเตือนเข้า/ออกห้อง</span>
                <input
                  type="checkbox"
                  checked={systems.chat.systemMessages}
                  onChange={(e) =>
                    onChangeSystems({
                      ...systems,
                      chat: { ...systems.chat, systemMessages: e.target.checked },
                    })
                  }
                  className="accent-blue-500 w-4 h-4"
                />
              </label>
            </div>
          </section>
        </div>

        {/* Locked Core Engine Subsystems (Read-Only) */}
        <section className="bg-[#14171d] border border-[#282e3a] rounded-lg p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-slate-300" />
            <h2 className="text-sm font-semibold text-slate-100">ระบบแกนกลางที่ล็อกไว้ (ไม่สามารถแก้ไขได้)</h2>
          </div>
          <p className="text-xs text-slate-400">
            ส่วนประกอบด้านล่างนี้ถูกแยกขาดจากสคริปต์และโหนดของผู้สร้างเกม เพื่อป้องกันข้อมูลรั่วไหล โค้ดแกนโปรแกรมเสียหาย หรือการทำงานผิดพลาด
          </p>
          <div className="divide-y divide-[#282e3a] border-t border-[#282e3a] pt-1">
            {LOCKED_CORE_SUBSYSTEMS.map((sub) => (
              <div key={sub.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Lock className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-200">{sub.name}</div>
                    <div className="text-[11px] text-slate-400">{sub.reason}</div>
                  </div>
                </div>
                <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0 pl-6 sm:pl-0">
                  {sub.scope}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
