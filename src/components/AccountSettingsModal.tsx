import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  LogOut,
  Settings,
  ShieldCheck,
  Trash2,
  User,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  deriveGraphicsProfile,
  type AccountSettings,
  type AuthUser,
  type ScriptLanguage,
} from '../engine/types.ts';
import { clearGameCache, getGameCacheStats, type GameCacheStats } from '../storage/gameCache.ts';
import { DownloadCenterButtons } from './DownloadCenterButtons.tsx';

interface AccountSettingsModalProps {
  open: boolean;
  initialTab?: 'account' | 'settings' | 'install';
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
  const [tab, setTab] = useState<'account' | 'settings' | 'install'>(initialTab);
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
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#2c3342] bg-[#14171f] text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#252b38] px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Settings className="h-4 w-4 text-blue-400" />
            บัญชีและการตั้งค่านอกเกม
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
        <div className="flex border-b border-[#252b38] bg-[#11131a] px-3 pt-2 text-xs">
          <button
            type="button"
            onClick={() => setTab('account')}
            className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 font-medium ${
              tab === 'account' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <User className="h-3.5 w-3.5" /> บัญชีผู้ใช้
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 font-medium ${
              tab === 'settings' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Settings className="h-3.5 w-3.5" /> ตั้งค่าและกราฟิก
          </button>
          <button
            type="button"
            onClick={() => setTab('install')}
            className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 font-medium ${
              tab === 'install' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Download className="h-3.5 w-3.5" /> ติดตั้ง PC / มือถือ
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
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">คุณภาพกราฟิก (ระยะมอง / แสง / ความละเอียด)</span>
                  <span className="text-blue-400">
                    ระดับ {profile.level}/10 · {profile.tierLabel}
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={settings.graphicsLevel}
                  onChange={(e) =>
                    persistSettingPatch({ ...settings, graphicsLevel: Number(e.target.value) })
                  }
                  className="w-full accent-blue-500"
                />
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>ระยะมอง {profile.viewDistance}m</span>
                  <span>ความละเอียด {Math.round(profile.pixelScale * 100)}%</span>
                </div>
              </div>

              <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">ความเร็วการหันมุมกล้อง</span>
                  <span className="text-blue-400">{settings.cameraSensitivity.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={2.5}
                  step={0.05}
                  value={settings.cameraSensitivity}
                  onChange={(e) =>
                    persistSettingPatch({ ...settings, cameraSensitivity: Number(e.target.value) })
                  }
                  className="w-full accent-blue-500"
                />
              </div>

              <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 space-y-3 text-xs">
                <label className="flex items-center justify-between">
                  <span className="text-slate-200">แสดงกรอบแชตลอยเหนือหัวผู้เล่น</span>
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
                  <span className="text-slate-200">แสดงผู้เล่นคนอื่นข้ามแพลตฟอร์ม (PC + มือถือ)</span>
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
                  <span className="text-slate-200">ภาษาโค้ดเริ่มต้นเมื่อสร้างเกมใหม่</span>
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
                    <option value="kscript">KoraScript (คล้าย Lua)</option>
                    <option value="hybrid">Hybrid (โหนด + โค้ด)</option>
                  </select>
                </label>
              </div>

              <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 flex items-center justify-between gap-3">
                <div className="text-xs">
                  <div className="flex items-center gap-1.5 font-medium text-slate-200">
                    <Database className="h-3.5 w-3.5 text-blue-400" />
                    แคชข้อมูลเกมบนเครื่อง
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    แคชไว้ {cacheStats.count} เกม ({(cacheStats.totalBytes / 1024).toFixed(1)} KB)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearCache}
                  className="flex items-center gap-1 rounded-md border border-[#3a4254] bg-[#1d2230] px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-[#2a3142]"
                >
                  <Trash2 className="h-3 w-3" /> ล้างแคช
                </button>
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
