import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Globe,
  LogOut,
  MapPin,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  deriveGraphicsProfile,
  type AccountSettings,
  type AppLanguage,
  type AuthUser,
  type ScriptLanguage,
} from '../engine/types.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import { clearGameCache, getGameCacheStats, type GameCacheStats } from '../storage/gameCache.ts';
import { DownloadCenterButtons } from './DownloadCenterButtons.tsx';
import { NumericSlider } from './NumericSlider.tsx';

interface AccountSettingsModalProps {
  open: boolean;
  initialTab?: 'account' | 'settings' | 'language' | 'install';
  user: AuthUser | null;
  authToken: string | null;
  settings: AccountSettings;
  onClose: () => void;
  onAuthChange: (user: AuthUser | null, token: string | null) => void;
  onUpdateSettings: (next: AccountSettings) => void;
  onDownloadGameBundle?: () => void;
  onToast: (msg: string) => void;
}

export function AccountSettingsModal({
  open,
  initialTab = 'account',
  user,
  authToken,
  settings,
  onClose,
  onAuthChange,
  onUpdateSettings,
  onDownloadGameBundle,
  onToast,
}: AccountSettingsModalProps) {
  const {
    language,
    languageMode,
    detectedCountry,
    detectedLanguage,
    options: languageOptions,
    t,
    setLanguage,
    setAutoLanguage,
  } = useI18n();
  const [tab, setTab] = useState<'account' | 'settings' | 'language' | 'install'>(initialTab);
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameStatus, setNameStatus] = useState<{ checking: boolean; available?: boolean; reason?: string }>({
    checking: false,
  });
  const [cacheStats, setCacheStats] = useState<GameCacheStats>({ count: 0, totalBytes: 0, items: [] });

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
      getGameCacheStats().then(setCacheStats);
    }
  }, [open, initialTab]);

  // Live unique username availability check when registering
  useEffect(() => {
    if (!open || mode !== 'register' || user) return;
    const cleaned = username.trim();
    if (cleaned.length === 0) {
      setNameStatus({ checking: false });
      return;
    }
    setNameStatus({ checking: true });
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/auth/check-username?username=${encodeURIComponent(cleaned)}`);
        const data = (await res.json()) as { available: boolean; reason?: string };
        setNameStatus({ checking: false, available: data.available, reason: data.reason });
      } catch {
        setNameStatus({ checking: false });
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [username, mode, open, user]);

  if (!open) return null;

  const profile = deriveGraphicsProfile(settings.graphicsLevel);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password, settings }),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'ไม่สามารถดำเนินการได้');
        return;
      }
      onAuthChange(data.user, data.token);
      if (data.user.settings) {
        onUpdateSettings(data.user.settings);
      }
      setPassword('');
      onToast(mode === 'register' ? `สร้างบัญชี ${data.user.username} สำเร็จ` : `ยินดีต้อนรับกลับ ${data.user.username}`);
    } catch {
      setError('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    onAuthChange(null, null);
    setUsername('');
    setPassword('');
    onToast('ออกจากระบบเรียบร้อย');
  };

  const persistSettingPatch = async (next: AccountSettings) => {
    onUpdateSettings(next);
    if (authToken) {
      try {
        await fetch('/api/auth/settings', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(next),
        });
      } catch {
        // Local state stays updated
      }
    }
  };

  const handleClearCache = async () => {
    await clearGameCache();
    setCacheStats({ count: 0, totalBytes: 0, items: [] });
    onToast('ล้างแคชข้อมูลเกมเรียบร้อย');
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-2 sm:p-4 safe-pt safe-pb">
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#2c3342] bg-[#14171f] text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#252b38] px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Settings className="h-4 w-4 text-blue-400" />
            {t('settings.modalTitle')}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-[#222734] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-[#252b38] bg-[#11131a] px-3 pt-2 text-xs overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('account')}
            className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'account' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <User className="h-3.5 w-3.5" /> {t('settings.tabAccount')}
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'settings' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Settings className="h-3.5 w-3.5" /> {t('settings.tabSettings')}
          </button>
          <button
            type="button"
            onClick={() => setTab('language')}
            className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'language' ? 'border-[#00a2ff] text-[#00a2ff]' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Globe className="h-3.5 w-3.5" /> {t('settings.tabLanguage')}
          </button>
          <button
            type="button"
            onClick={() => setTab('install')}
            className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'install' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Download className="h-3.5 w-3.5" /> {t('settings.tabInstall')}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'account' && (
            <div className="space-y-4">
              {user ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs text-emerald-300">เข้าสู่ระบบแล้ว</div>
                        <div className="mt-0.5 text-lg font-semibold text-white">{user.username}</div>
                        <div className="mt-1 text-[11px] text-slate-300">
                          รหัสผ่านถูกเข้ารหัสฝั่งเซิร์ฟเวอร์ และโทเคนเก็บเฉพาะในหน่วยความจำเท่านั้น
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex items-center gap-1.5 rounded-md border border-[#3a4254] bg-[#1e2330] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#2a3142]"
                      >
                        <LogOut className="h-3.5 w-3.5" /> ออกจากระบบ
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAuthSubmit} className="space-y-4">
                  <div className="flex gap-2 rounded-lg bg-[#0d1016] p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setError(null);
                      }}
                      className={`flex-1 rounded-md py-1.5 font-medium ${
                        mode === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      สร้างบัญชีใหม่
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setError(null);
                      }}
                      className={`flex-1 rounded-md py-1.5 font-medium ${
                        mode === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      เข้าสู่ระบบ
                    </button>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs text-slate-300">ชื่อบัญชี (กันชื่อซ้ำอัตโนมัติ)</span>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="เช่น KoraPlayer_01"
                      maxLength={20}
                      required
                      className="w-full rounded-md border border-[#2c3342] bg-[#0e1117] px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                    />
                    {mode === 'register' && username.trim().length > 0 && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        {nameStatus.checking ? (
                          <span className="text-slate-400">กำลังตรวจสอบชื่อบัญชี...</span>
                        ) : nameStatus.available ? (
                          <span className="flex items-center gap-1 text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" /> ใช้ชื่อนี้ได้ (ไม่ซ้ำ)
                          </span>
                        ) : nameStatus.reason ? (
                          <span className="flex items-center gap-1 text-rose-400">
                            <AlertCircle className="h-3.5 w-3.5" /> {nameStatus.reason}
                          </span>
                        ) : null}
                      </div>
                    )}
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs text-slate-300">รหัสผ่าน (อย่างน้อย 6 ตัวอักษร)</span>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      minLength={6}
                      required
                      className="w-full rounded-md border border-[#2c3342] bg-[#0e1117] px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                    />
                  </label>

                  {error && (
                    <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || (mode === 'register' && nameStatus.available === false)}
                    className="w-full rounded-md bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    {submitting
                      ? 'กำลังดำเนินการ...'
                      : mode === 'register'
                      ? 'สมัครสมาชิกและเข้าสู่ระบบ'
                      : 'เข้าสู่ระบบ'}
                  </button>

                  <div className="flex items-start gap-2 rounded-md bg-[#0e1117] p-3 text-[11px] text-slate-400">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-400" />
                    <span>ชื่อบัญชีจะถูกตรวจสอบไม่ให้ซ้ำกันทั้งตัวพิมพ์เล็ก-ใหญ่ และรหัสผ่านถูกแฮชอย่างปลอดภัยก่อนบันทึก</span>
                  </div>
                </form>
              )}
            </div>
          )}

          {tab === 'settings' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 space-y-2">
                <NumericSlider
                  label={t('settings.graphicsLabel')}
                  value={settings.graphicsLevel}
                  min={1}
                  max={10}
                  step={1}
                  decimals={0}
                  unit="/10"
                  labelClassName="text-xs font-medium text-slate-200"
                  accentClass="accent-blue-500"
                  onChange={(v) =>
                    persistSettingPatch({ ...settings, graphicsLevel: Math.round(v) })
                  }
                />
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span className="text-blue-400">{profile.tierLabel}</span>
                  <span>{profile.viewDistance}m · {Math.round(profile.pixelScale * 100)}%</span>
                </div>
              </div>

              <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 space-y-2">
                <NumericSlider
                  label={t('settings.cameraSensLabel')}
                  value={settings.cameraSensitivity}
                  min={0.2}
                  max={2.5}
                  step={0.05}
                  decimals={2}
                  unit="x"
                  labelClassName="text-xs font-medium text-slate-200"
                  accentClass="accent-blue-500"
                  onChange={(v) =>
                    persistSettingPatch({ ...settings, cameraSensitivity: v })
                  }
                />
              </div>

              <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 space-y-3 text-xs">
                <label className="flex items-center justify-between">
                  <span className="text-slate-200">{t('settings.speechBubbles')}</span>
                  <input
                    type="checkbox"
                    checked={settings.showSpeechBubbles}
                    onChange={(e) =>
                      persistSettingPatch({ ...settings, showSpeechBubbles: e.target.checked })
                    }
                    className="accent-blue-500"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span className="text-slate-200">{t('settings.crossPlatformPlayers')}</span>
                  <input
                    type="checkbox"
                    checked={settings.showOtherPlayers}
                    onChange={(e) =>
                      persistSettingPatch({ ...settings, showOtherPlayers: e.target.checked })
                    }
                    className="accent-blue-500"
                  />
                </label>
                <label className="flex items-center justify-between gap-3">
                  <span className="text-slate-200">{t('settings.defaultScriptLang')}</span>
                  <select
                    value={settings.defaultScriptLanguage}
                    onChange={(e) =>
                      persistSettingPatch({
                        ...settings,
                        defaultScriptLanguage: e.target.value as ScriptLanguage,
                      })
                    }
                    className="rounded border border-[#2c3342] bg-[#0e1117] px-2 py-1 text-xs text-slate-100"
                  >
                    <option value="js">JavaScript Sandbox</option>
                    <option value="kscript">KoraScript (Lua-style)</option>
                    <option value="hybrid">Hybrid (Nodes + Code)</option>
                  </select>
                </label>
              </div>

              <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 flex items-center justify-between gap-3">
                <div className="text-xs">
                  <div className="flex items-center gap-1.5 font-medium text-slate-200">
                    <Database className="h-3.5 w-3.5 text-blue-400" />
                    {t('settings.cacheTitle')}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {cacheStats.count} ({(cacheStats.totalBytes / 1024).toFixed(1)} KB)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearCache}
                  className="flex items-center gap-1 rounded-md border border-[#3a4254] bg-[#1d2230] px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-[#2a3142]"
                >
                  <Trash2 className="h-3 w-3" /> {t('settings.clearCache')}
                </button>
              </div>
            </div>
          )}

          {tab === 'language' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#202633] bg-[#0d0f14] p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Globe className="h-4 w-4 text-[#00a2ff]" />
                  <span>{t('settings.langSectionTitle')}</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {t('settings.langSectionDesc')}
                </p>
              </div>

              {/* Country Auto-Detection Card */}
              <div className="rounded-xl border border-[#202633] bg-[#10131a] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <MapPin className="h-3.5 w-3.5 text-[#ff2a3c] shrink-0" />
                    <span>{t('settings.langAutoTitle')}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">{t('settings.langAutoDesc')}</div>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                    <span className="text-slate-400">{t('settings.langDetectedCountry')}:</span>
                    <span className="px-2 py-0.5 rounded bg-[#181d27] border border-[#283142] text-[#00a2ff] font-mono-num font-semibold">
                      {detectedCountry || 'AUTO'} → {languageOptions.find((o) => o.code === detectedLanguage)?.nativeName || detectedLanguage.toUpperCase()}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAutoLanguage();
                    persistSettingPatch({
                      ...settings,
                      language: detectedLanguage,
                      languageMode: 'auto',
                    });
                    onToast(`${t('settings.langChangedToast')} (${detectedCountry || 'AUTO'})`);
                  }}
                  className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    languageMode === 'auto'
                      ? 'bg-[#00a2ff]/20 border-[#00a2ff] text-white'
                      : 'bg-[#181d27] border-[#2c3444] text-slate-300 hover:border-[#00a2ff]/60'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#00a2ff]" />
                  <span>{t('settings.langUseAuto')}</span>
                </button>
              </div>

              {/* Language Picker Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {languageOptions.map((opt) => {
                  const active = language === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => {
                        setLanguage(opt.code as AppLanguage);
                        persistSettingPatch({
                          ...settings,
                          language: opt.code as AppLanguage,
                          languageMode: 'manual',
                        });
                        onToast(`${opt.nativeName} · ${t('settings.langChangedToast')}`);
                      }}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-[#00a2ff]/20 to-[#ff2a3c]/12 border-[#00a2ff] text-white shadow-sm'
                          : 'bg-[#10131a] border-[#202633] text-slate-200 hover:border-[#333d52] hover:bg-[#141923]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-bold font-mono-num shrink-0 ${
                            active
                              ? 'bg-[#00a2ff] text-white'
                              : 'bg-[#181d27] text-slate-300 border border-[#262f40]'
                          }`}
                        >
                          {opt.shortBadge}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{opt.nativeName}</div>
                          <div className="text-[10px] text-slate-400 truncate">{opt.regionLabel}</div>
                        </div>
                      </div>
                      {active && <CheckCircle2 className="h-4 w-4 text-[#00a2ff] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'install' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 space-y-3">
                <div className="text-sm font-medium text-white">ดาวน์โหลดแยกสำหรับคอมและมือถือ</div>
                <p className="text-xs leading-relaxed text-slate-400">
                  เลือกดาวน์โหลดไฟล์ <strong>.zip</strong> สำหรับแตกไฟล์ใช้งานบนคอม (Windows / macOS / Linux)
                  หรือเลือกติดตั้งบนมือถือ / ดาวน์โหลดชุดสร้างไฟล์ <strong>.apk</strong> สำหรับ Android
                </p>
                <DownloadCenterButtons layout="stacked" onToast={onToast} />
              </div>

              {onDownloadGameBundle && (
                <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 space-y-3">
                  <div className="text-sm font-medium text-white">ไฟล์แพ็กเกจทดสอบสำหรับส่งให้เพื่อน</div>
                  <p className="text-xs leading-relaxed text-slate-400">
                    สร้างไฟล์ขนาดกะทัดรัด (.html) ที่มีข้อมูลเกมบีบอัดแล้ว พร้อมส่งให้เพื่อนเปิดทดสอบได้ทั้งบนคอมและมือถือ
                  </p>
                  <button
                    type="button"
                    onClick={onDownloadGameBundle}
                    className="flex w-full items-center justify-center gap-2 rounded-md border border-[#3a4254] bg-[#1e2432] py-2 text-xs font-medium text-slate-100 hover:bg-[#293145]"
                  >
                    <Download className="h-3.5 w-3.5" /> ดาวน์โหลดแพ็กเกจทดสอบ (.html)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
