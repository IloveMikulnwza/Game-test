import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Edit3,
  Globe,
  KeyRound,
  LogOut,
  MapPin,
  Plus,
  Settings,
  ShieldCheck,
  Shirt,
  Sparkles,
  Trash2,
  User,
  UserCheck,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  deriveGraphicsProfile,
  resolvePlayerShadowSharpness,
  type AccountSettings,
  type AppLanguage,
  type AuthUser,
  type SavedAccountEntry,
  type ScriptLanguage,
} from '../engine/types.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import { clearGameCache, getGameCacheStats, type GameCacheStats } from '../storage/gameCache.ts';
import {
  loadSavedAccounts,
  removeSavedAccount,
  upsertSavedAccount,
} from '../storage/identity.ts';
import { DownloadCenterButtons } from './DownloadCenterButtons.tsx';
import { NumericSlider } from './NumericSlider.tsx';

interface AccountSettingsModalProps {
  open: boolean;
  initialTab?: 'account' | 'settings' | 'language' | 'install';
  user: AuthUser | null;
  authToken: string | null;
  settings: AccountSettings;
  onClose: () => void;
  onAuthChange: (user: AuthUser | null, token: string | null, savedPassword?: string) => void;
  onUpdateSettings: (next: AccountSettings) => void;
  onOpenWardrobe?: () => void;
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
  onOpenWardrobe,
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
  const [rememberPassword, setRememberPassword] = useState(true);
  const [showAddAccountForm, setShowAddAccountForm] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountEntry[]>(() => loadSavedAccounts());

  // Edit Profile / Change Password State
  const [editOpen, setEditOpen] = useState(false);
  const [editUsername, setEditUsername] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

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
      setShowAddAccountForm(false);
      setEditOpen(false);
      setEditUsername(user?.username || '');
      setCurrentPassword('');
      setNewPassword('');
      setSavedAccounts(loadSavedAccounts());
      getGameCacheStats().then(setCacheStats);
    }
  }, [open, initialTab, user]);

  // Live unique username availability check when registering
  useEffect(() => {
    if (!open || mode !== 'register' || (user && !showAddAccountForm)) return;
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
  }, [username, mode, open, user, showAddAccountForm]);

  if (!open) return null;

  const profile = deriveGraphicsProfile(settings.graphicsLevel);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const cleanName = username.trim();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanName, password, settings }),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || t('account.actionFailed'));
        return;
      }
      const nextSaved = upsertSavedAccount({
        userId: data.user.id,
        username: data.user.username,
        token: data.token,
        savedPassword: rememberPassword ? password : '',
        rememberedPassword: rememberPassword ? password : '',
        outfitSnapshot: data.user.settings?.equippedOutfit,
        lastUsedAt: Date.now(),
      });
      setSavedAccounts(nextSaved);
      onAuthChange(data.user, data.token, rememberPassword ? password : undefined);
      if (data.user.settings) {
        onUpdateSettings(data.user.settings);
      }
      setPassword('');
      setUsername('');
      setShowAddAccountForm(false);
      onToast(
        (mode === 'register' ? t('account.registerSuccess') : t('account.welcomeBack')).replace(
          '{username}',
          data.user.username
        )
      );
    } catch {
      setError(t('account.connectionFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickSwitchAccount = async (entry: SavedAccountEntry) => {
    setError(null);
    setSubmitting(true);
    try {
      // 1) Try saved token first via /api/auth/me
      if (entry.token) {
        const meRes = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${entry.token}` },
        });
        if (meRes.ok) {
          const meData = (await meRes.json()) as { token: string; user: AuthUser };
          const nextSaved = upsertSavedAccount({
            userId: meData.user.id,
            username: meData.user.username,
            token: meData.token,
            savedPassword: entry.savedPassword || entry.rememberedPassword,
            outfitSnapshot: meData.user.settings?.equippedOutfit,
            lastUsedAt: Date.now(),
          });
          setSavedAccounts(nextSaved);
          onAuthChange(meData.user, meData.token);
          if (meData.user.settings) onUpdateSettings(meData.user.settings);
          setShowAddAccountForm(false);
          onToast(`สลับมาใช้บัญชี "${meData.user.username}" แล้ว`);
          return;
        }
      }
      // 2) Fallback: auto-login using remembered password if available
      const storedPass = entry.savedPassword || entry.rememberedPassword;
      if (storedPass) {
        const loginRes = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: entry.username, password: storedPass }),
        });
        const loginData = (await loginRes.json()) as { token?: string; user?: AuthUser; error?: string };
        if (loginRes.ok && loginData.token && loginData.user) {
          const nextSaved = upsertSavedAccount({
            userId: loginData.user.id,
            username: loginData.user.username,
            token: loginData.token,
            savedPassword: storedPass,
            outfitSnapshot: loginData.user.settings?.equippedOutfit,
            lastUsedAt: Date.now(),
          });
          setSavedAccounts(nextSaved);
          onAuthChange(loginData.user, loginData.token, storedPass);
          if (loginData.user.settings) onUpdateSettings(loginData.user.settings);
          setShowAddAccountForm(false);
          onToast(`เข้าสู่ระบบ "${loginData.user.username}" เรียบร้อย`);
          return;
        }
      }
      // 3) Otherwise pre-fill login form for user
      setMode('login');
      setUsername(entry.username);
      setPassword('');
      setShowAddAccountForm(true);
      setError(`กรุณากรอกรหัสผ่านของ "${entry.username}" เพื่อต่ออายุเซสชัน`);
    } catch {
      setError(t('account.connectionFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !user) return;
    setError(null);
    setSubmitting(true);
    try {
      const payload: Record<string, string> = {};
      if (editUsername.trim() && editUsername.trim() !== user.username) {
        payload.username = editUsername.trim();
      }
      if (newPassword.trim()) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword.trim();
      }
      if (Object.keys(payload).length === 0) {
        setEditOpen(false);
        return;
      }
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.user || !data.token) {
        setError(data.error || 'บันทึกข้อมูลบัญชีไม่สำเร็จ');
        return;
      }
      const updatedList = upsertSavedAccount({
        userId: data.user.id,
        username: data.user.username,
        token: data.token,
        ...(newPassword.trim() ? { savedPassword: newPassword.trim(), rememberedPassword: newPassword.trim() } : {}),
        outfitSnapshot: data.user.settings?.equippedOutfit,
        lastUsedAt: Date.now(),
      });
      setSavedAccounts(updatedList);
      onAuthChange(data.user, data.token, newPassword.trim() || undefined);
      setCurrentPassword('');
      setNewPassword('');
      setEditOpen(false);
      onToast(`อัปเดตข้อมูลบัญชี "${data.user.username}" เรียบร้อย`);
    } catch {
      setError(t('account.connectionFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    onAuthChange(null, null);
    setUsername('');
    setPassword('');
    onToast(t('account.logoutSuccess'));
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
    onToast(t('account.clearCacheSuccess'));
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
            className="rounded-md p-1 text-slate-400 hover:bg-[#222734] hover:text-white cursor-pointer"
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
              {user && !showAddAccountForm && (
                <div className="space-y-3">
                  <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-emerald-300">{t('account.loggedIn')}</div>
                        <div className="mt-0.5 text-lg font-bold text-white truncate">{user.username}</div>
                        <div className="mt-0.5 text-[11px] text-slate-300">
                          {t('account.securityInfo')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex items-center gap-1.5 rounded-md border border-[#3a4254] bg-[#1e2330] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#2a3142] shrink-0 cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5" /> {t('account.logout')}
                      </button>
                    </div>

                    {/* Quick Actions for Current Account: Wardrobe, Edit Profile, Switch/Create Account */}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {onOpenWardrobe && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenWardrobe();
                          }}
                          className="flex items-center gap-1.5 rounded-md bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          <Shirt className="h-3.5 w-3.5" />
                          <span>แต่งตัวละคร (Wardrobe)</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditUsername(user.username);
                          setEditOpen((p) => !p);
                          setError(null);
                        }}
                        className="flex items-center gap-1.5 rounded-md border border-[#3a4254] bg-[#1a1f2b] hover:bg-[#252c3d] px-3 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5 text-amber-300" />
                        <span>แก้ไขชื่อ / รหัสผ่าน</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddAccountForm(true);
                          setMode('register');
                          setError(null);
                        }}
                        className="flex items-center gap-1.5 rounded-md border border-[#3a4254] bg-[#1a1f2b] hover:bg-[#252c3d] px-3 py-1.5 text-xs font-medium text-sky-300 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>สร้าง / เพิ่มบัญชีอื่น</span>
                      </button>
                    </div>
                  </div>

                  {/* Edit Username & Password Form */}
                  {editOpen && (
                    <form
                      onSubmit={handleProfileSave}
                      className="rounded-lg border border-[#2c3444] bg-[#10131a] p-4 space-y-3"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>แก้ไขบัญชี "{user.username}"</span>
                      </div>
                      <label className="block space-y-1">
                        <span className="text-[11px] text-slate-300">ชื่อผู้ใช้ใหม่</span>
                        <input
                          type="text"
                          value={editUsername}
                          onChange={(e) => setEditUsername(e.target.value)}
                          maxLength={20}
                          required
                          className="w-full rounded-md border border-[#2c3342] bg-[#0e1117] px-3 py-1.5 text-xs text-white outline-none focus:border-sky-500"
                        />
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <label className="block space-y-1">
                          <span className="text-[11px] text-slate-300">รหัสผ่านเดิม (ถ้าเปลี่ยนรหัส)</span>
                          <input
                            type="password"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            placeholder="รหัสผ่านปัจจุบัน"
                            className="w-full rounded-md border border-[#2c3342] bg-[#0e1117] px-3 py-1.5 text-xs text-white outline-none focus:border-sky-500"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] text-slate-300">รหัสผ่านใหม่ (6+ ตัว)</span>
                          <input
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            minLength={newPassword ? 6 : undefined}
                            placeholder="เว้นว่างถ้าไม่เปลี่ยน"
                            className="w-full rounded-md border border-[#2c3342] bg-[#0e1117] px-3 py-1.5 text-xs text-white outline-none focus:border-sky-500"
                          />
                        </label>
                      </div>
                      {error && (
                        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                          {error}
                        </div>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditOpen(false)}
                          className="rounded-md px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="rounded-md bg-amber-600 hover:bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                        >
                          {submitting ? 'กำลังบันทึก...' : 'บันทึกการเปลี่ยนแปลง'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Remembered Accounts Vault */}
              {savedAccounts.length > 0 && (
                <div className="rounded-lg border border-[#262d3d] bg-[#10131a] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                      <UserCheck className="h-3.5 w-3.5 text-sky-400" />
                      <span>บัญชีที่จำไว้ในเครื่อง ({savedAccounts.length})</span>
                    </div>
                    {user && showAddAccountForm && (
                      <button
                        type="button"
                        onClick={() => setShowAddAccountForm(false)}
                        className="text-[11px] text-sky-400 hover:underline cursor-pointer"
                      >
                        กลับบัญชีปัจจุบัน
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {savedAccounts.map((acc) => {
                      const isCurrent = user?.id === acc.userId;
                      const hasPass = Boolean(acc.savedPassword || acc.rememberedPassword);
                      return (
                        <div
                          key={acc.userId}
                          className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs ${
                            isCurrent
                              ? 'border-emerald-500/45 bg-emerald-500/10'
                              : 'border-[#252b38] bg-[#141822]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-white truncate">{acc.username}</span>
                              {isCurrent && (
                                <span className="px-1.5 py-0.5 rounded-[4px] bg-emerald-500/20 text-[10px] font-medium text-emerald-300">
                                  ใช้งานอยู่
                                </span>
                              )}
                              {hasPass && (
                                <span className="text-[10px] text-slate-400 font-mono-num">
                                  · จำรหัสแล้ว
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {!isCurrent && (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleQuickSwitchAccount(acc)}
                                className="rounded bg-blue-600 hover:bg-blue-500 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50 cursor-pointer"
                              >
                                สลับบัญชี
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const next = removeSavedAccount(acc.userId);
                                setSavedAccounts(next);
                                onToast(`ลบบัญชี "${acc.username}" ออกจากรายการที่จำไว้แล้ว`);
                              }}
                              className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                              title="ลบออกจากรายการจำบัญชี"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Register / Login Form (shown when signed out OR adding another account) */}
              {(!user || showAddAccountForm) && (
                <form onSubmit={handleAuthSubmit} className="space-y-4">
                  <div className="flex gap-2 rounded-lg bg-[#0d1016] p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setError(null);
                      }}
                      className={`flex-1 rounded-md py-1.5 font-medium cursor-pointer ${
                        mode === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t('account.createNew')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setError(null);
                      }}
                      className={`flex-1 rounded-md py-1.5 font-medium cursor-pointer ${
                        mode === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t('account.login')}
                    </button>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs text-slate-300">{t('account.usernameLabel')}</span>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={t('account.usernameExample')}
                      maxLength={20}
                      required
                      className="w-full rounded-md border border-[#2c3342] bg-[#0e1117] px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                    />
                    {mode === 'register' && username.trim().length > 0 && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        {nameStatus.checking ? (
                          <span className="text-slate-400">{t('account.checkingUsername')}</span>
                        ) : nameStatus.available ? (
                          <span className="flex items-center gap-1 text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" /> {t('account.availableUsername')}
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
                    <span className="text-xs text-slate-300">{t('account.passwordLabel')}</span>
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

                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberPassword}
                      onChange={(e) => setRememberPassword(e.target.checked)}
                      className="accent-blue-500"
                    />
                    <span>จำบัญชีและรหัสผ่านนี้ไว้ในเครื่อง (สลับบัญชี & แต่งตัวได้ตลอด)</span>
                  </label>

                  {error && (
                    <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || (mode === 'register' && nameStatus.available === false)}
                    className="w-full rounded-md bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                  >
                    {submitting
                      ? t('account.processing')
                      : mode === 'register'
                      ? t('account.registerSubmit')
                      : t('account.login')}
                  </button>

                  <div className="flex items-start gap-2 rounded-md bg-[#0e1117] p-3 text-[11px] text-slate-400">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-400" />
                    <span>{t('account.securityHint')}</span>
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

              {(() => {
                const manualVal = settings.playerShadowSharpness ?? 0;
                const isAuto = manualVal <= 0;
                const effectiveSharp = resolvePlayerShadowSharpness(settings.graphicsLevel, manualVal);
                const approxMap =
                  !profile.shadowsEnabled
                    ? 'ปิด'
                    : effectiveSharp >= 1.75 || settings.graphicsLevel >= 8
                      ? '4096px'
                      : `${Math.min(2048, profile.shadowMapSize)}px`;
                return (
                  <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-medium text-slate-200">
                          ความคมชัดเงาผู้เล่น
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {isAuto
                            ? `อัตโนมัติ (สูงสุด 3x เมื่อกราฟิก 9-10) · ตอนนี้ ${effectiveSharp}x · ${approxMap}`
                            : `ปรับเอง ${effectiveSharp}x · ${approxMap}`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          persistSettingPatch({
                            ...settings,
                            playerShadowSharpness: isAuto ? 3 : 0,
                          })
                        }
                        className={`px-2.5 py-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors shrink-0 ${
                          isAuto
                            ? 'bg-[#00a2ff]/20 border-[#00a2ff] text-white'
                            : 'bg-[#0b0e14] border-[#2c3342] text-slate-300 hover:border-[#00a2ff]/60'
                        }`}
                      >
                        {isAuto ? 'อัตโนมัติ' : 'ตั้งอัตโนมัติ'}
                      </button>
                    </div>
                    <NumericSlider
                      label="ระดับความคมชัดเงา"
                      value={isAuto ? effectiveSharp : manualVal}
                      min={1}
                      max={3}
                      step={0.25}
                      decimals={2}
                      unit="x"
                      labelClassName="text-[11px] text-slate-300"
                      accentClass="accent-[#00a2ff]"
                      onChange={(v) =>
                        persistSettingPatch({
                          ...settings,
                          playerShadowSharpness: Math.max(1, Math.min(3, Math.round(v * 4) / 4)),
                        })
                      }
                    />
                    <div className="flex items-center gap-1.5 pt-0.5">
                      {[1, 1.5, 2, 3].map((preset) => {
                        const active = !isAuto && Math.abs(manualVal - preset) < 0.01;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              persistSettingPatch({ ...settings, playerShadowSharpness: preset })
                            }
                            className={`flex-1 py-1 rounded text-[10px] font-semibold border cursor-pointer transition-colors ${
                              active
                                ? 'bg-gradient-to-r from-[#00a2ff]/30 to-[#ff2a3c]/20 border-[#00a2ff] text-white'
                                : 'bg-[#0b0e14] border-[#252b38] text-slate-400 hover:text-white hover:border-[#00a2ff]/50'
                            }`}
                          >
                            {preset === 3 ? '3x สูงสุด' : `${preset}x`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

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
                <label className="flex items-center justify-between gap-2 pt-1 border-t border-[#252b38]">
                  <div>
                    <div className="text-slate-200">คมชัดเฉพาะจุดบนจอ (Focus Sharpness)</div>
                    <div className="text-[10px] text-slate-400">เร่งความคมชัดจุดที่มองและลดภาระวัตถุที่อยู่นอกระยะ</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.focusSharpnessEnabled !== false}
                    onChange={(e) =>
                      persistSettingPatch({ ...settings, focusSharpnessEnabled: e.target.checked })
                    }
                    className="accent-sky-400 shrink-0"
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-amber-200 font-medium">โหมดรีด FPS สูงสุด (Max FPS Mode)</div>
                    <div className="text-[10px] text-slate-400">ลดความละเอียดเงาและอนิเมชั่นไกล เพื่อเฟรมเรตลื่นที่สุด</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.maxFpsMode)}
                    onChange={(e) =>
                      persistSettingPatch({ ...settings, maxFpsMode: e.target.checked })
                    }
                    className="accent-amber-400 shrink-0"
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
                <div className="text-sm font-medium text-white">{t('account.downloadApps')}</div>
                <p className="text-xs leading-relaxed text-slate-400">
                  {t('account.installPlatformInfo')}
                </p>
                <DownloadCenterButtons layout="stacked" onToast={onToast} />
              </div>

              {onDownloadGameBundle && (
                <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 space-y-3">
                  <div className="text-sm font-medium text-white">{t('account.testPackage')}</div>
                  <p className="text-xs leading-relaxed text-slate-400">
                    {t('account.htmlBundleInfo')}
                  </p>
                  <button
                    type="button"
                    onClick={onDownloadGameBundle}
                    className="flex w-full items-center justify-center gap-2 rounded-md border border-[#3a4254] bg-[#1e2432] py-2 text-xs font-medium text-slate-100 hover:bg-[#293145]"
                  >
                    <Download className="h-3.5 w-3.5" /> {t('account.downloadHtmlPackage')}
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
