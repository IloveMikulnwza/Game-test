import { FolderOpen, Globe, Lock, Play, Plus, Settings, Shirt, Sliders, User, Users, Wrench } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { THUMB_BLANK } from '../engine/templates.ts';
import type { AuthUser, ProjectPackage } from '../engine/types.ts';
import { isProjectOwnedBy, type CreatorIdentity } from '../storage/identity.ts';
import type { LocalProjectSummary } from '../storage/localStore.ts';
import { DownloadCenterButtons } from './DownloadCenterButtons.tsx';
import { FullscreenButton } from './FullscreenButton.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface WebPublishedSummary {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  ownerName: string;
  thumbnail?: string;
  maxPlayersPerServer: number;
}

interface GameLobbyProps {
  creator: CreatorIdentity;
  authUser?: AuthUser | null;
  starterGames: ProjectPackage[];
  localProjects: LocalProjectSummary[];
  isOwned?: (ownerId?: string) => boolean;
  onPlayStarter: (game: ProjectPackage) => void;
  onPlayLocal: (id: string) => void;
  onPlayPublishedWeb?: (id: string) => void;
  onEditLocal: (id: string) => void;
  onConfigureLocal?: (id: string) => void;
  onCreateNew: () => void;
  onOpenStorage: () => void;
  onOpenWardrobe?: () => void;
  onOpenAccount?: () => void;
  onOpenSettings?: () => void;
  onOpenFriends?: () => void;
  onOpenProfile?: () => void;
  onToast?: (text: string) => void;
}

type LobbyFilter = 'all' | 'featured' | 'mine';

export function GameLobby({
  creator,
  authUser,
  starterGames,
  localProjects,
  isOwned,
  onPlayStarter,
  onPlayLocal,
  onPlayPublishedWeb,
  onEditLocal,
  onConfigureLocal,
  onCreateNew,
  onOpenStorage,
  onOpenWardrobe,
  onOpenAccount,
  onOpenSettings,
  onOpenFriends,
  onOpenProfile,
  onToast,
}: GameLobbyProps) {
  const [filter, setFilter] = useState<LobbyFilter>('all');
  const [liveRooms, setLiveRooms] = useState<Map<string, { count: number; maxPlayers: number }>>(
    () => new Map()
  );
  const [webGames, setWebGames] = useState<WebPublishedSummary[]>([]);

  useEffect(() => {
    let active = true;
    const loadRooms = async () => {
      try {
        const [roomsRes, webRes] = await Promise.all([
          fetch('/api/rooms'),
          fetch('/api/published-games'),
        ]);
        if (roomsRes.ok) {
          const data = (await roomsRes.json()) as {
            rooms?: Array<{ id: string; count: number; maxPlayers: number }>;
          };
          if (active && Array.isArray(data.rooms)) {
            const next = new Map<string, { count: number; maxPlayers: number }>();
            for (const r of data.rooms) {
              next.set(r.id, { count: r.count, maxPlayers: r.maxPlayers });
            }
            setLiveRooms(next);
          }
        }
        if (webRes.ok) {
          const webData = (await webRes.json()) as { games?: WebPublishedSummary[] };
          if (active && Array.isArray(webData.games)) {
            setWebGames(webData.games);
          }
        }
      } catch {
        // Offline / static preview without backend endpoints
      }
    };
    loadRooms();
    const timer = window.setInterval(loadRooms, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const checkOwned = (ownerId?: string) =>
    isOwned ? isOwned(ownerId) : isProjectOwnedBy(ownerId, creator.id);

  const savedOnly = useMemo(() => {
    const starterIds = new Set(starterGames.map((g) => g.id));
    return localProjects.filter((p) => !starterIds.has(p.id));
  }, [starterGames, localProjects]);

  const showFeatured = filter === 'all' || filter === 'featured';
  const showMine = filter === 'all' || filter === 'mine';

  return (
    <div className="min-h-dvh w-full flex flex-col bg-[#111317] text-[#f1f5f9]">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-20 h-14 shrink-0 flex items-center justify-between gap-4 sm:gap-6 px-4 sm:px-6 bg-[#181b22] border-b border-[#282e3a] select-none overflow-x-auto">
        <span className="text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          KoraBox Studio
        </span>

        <nav className="flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: 'all' as const, label: 'ทั้งหมด' },
            { id: 'featured' as const, label: 'เกมตัวอย่าง' },
            { id: 'mine' as const, label: 'เกมของฉัน' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-[#252b36] text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:block">
            <PWAInstallButton compact />
          </div>
          {onOpenAccount && (
            <button
              type="button"
              onClick={onOpenAccount}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#20242d] hover:bg-[#2a303c] border border-[#2c3342] text-xs text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              title="บัญชีผู้ใช้"
            >
              <User className="w-3.5 h-3.5 text-sky-400" />
              <span className="max-w-[96px] truncate">{authUser ? authUser.username : 'บัญชี'}</span>
            </button>
          )}
          <FullscreenButton onToast={onToast} />
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="p-2 rounded-md bg-[#20242d] hover:bg-[#2a303c] border border-[#2c3342] text-slate-200 shrink-0 cursor-pointer"
              title="ตั้งค่านอกเกม"
              aria-label="ตั้งค่านอกเกม"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          )}
          {onOpenWardrobe && (
            <button
              type="button"
              onClick={onOpenWardrobe}
              className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-semibold text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
              title="ทำชุด 2D/3D และแต่งตัว Avatar"
            >
              <Shirt className="w-3.5 h-3.5 text-amber-300" />
              <span>ทำชุด / แต่งตัว</span>
            </button>
          )}
          {onOpenFriends && (
            <button
              type="button"
              onClick={onOpenFriends}
              className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-xs font-semibold text-indigo-200 whitespace-nowrap shrink-0 cursor-pointer"
              title="เพื่อนและค้นหาเพื่อน"
            >
              <Users className="w-3.5 h-3.5 text-indigo-400" />
              <span>เพื่อน</span>
            </button>
          )}
          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-semibold text-emerald-200 whitespace-nowrap shrink-0 cursor-pointer"
              title="โปรไฟล์ ID ของคุณ"
            >
              <User className="w-3.5 h-3.5 text-emerald-400" />
              <span>โปรไฟล์</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCreateNew}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title={authUser ? 'สร้างเกมใหม่ของคุณ' : 'กรุณาเข้าสู่ระบบก่อนสร้างเกม'}
          >
            {authUser ? <Plus className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>สร้างเกมใหม่</span>
          </button>
        </div>
      </header>

      {/* Main Scrollable Discovery Area */}
      <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="w-full max-w-[1920px] mx-auto space-y-8">
          {/* Calm Intro Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#282e3a] pb-6">
            <div className="space-y-1.5 max-w-2xl">
              <h1 className="text-2xl font-semibold text-slate-100" style={{ textWrap: 'balance' }}>
                เลือกเกมที่ต้องการเล่นหรือเปิดแก้ไขเกมของคุณ
              </h1>
              <p className="text-sm text-slate-400">
                แก้ไข คัดลอก หรือส่งออกได้เฉพาะเกมที่คุณเป็นเจ้าของเท่านั้น เกมของผู้สร้างอื่นจะถูกล็อกเป็นโหมดเล่นอย่างเดียวเพื่อป้องกันการคัดลอกผลงาน
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenStorage}
              className="flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#181b22] border border-[#282e3a] hover:border-slate-500 text-xs text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
              <span>นำเข้าไฟล์ / Google Drive</span>
            </button>
          </div>

          {/* Separate PC (.zip) and Mobile (Android / APK) Download Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg bg-[#14171d] border border-[#252b38] px-4 py-3">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-slate-200">ดาวน์โหลด KoraBox Studio แยกตามอุปกรณ์</div>
              <div className="text-[11px] text-slate-400">
                เลือกแพ็กเกจ .zip สำหรับแตกไฟล์เปิดบนคอม หรือตัวติดตั้ง / ชุดสร้าง APK สำหรับมือถือ Android
              </div>
            </div>
            <DownloadCenterButtons onToast={onToast} />
          </div>

          {/* Featured / Starter Games (Strictly Play-Only) */}
          {showFeatured && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-200">เกมต้นแบบทางการ (เล่นได้อย่างเดียว · ล็อกการแก้ไข)</h2>
                <span className="text-xs text-slate-500 font-mono-num">{starterGames.length} เกม</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {starterGames.map((game) => (
                  <article
                    key={game.id}
                    className="group bg-[#181b22] border border-[#282e3a] hover:border-slate-500 rounded-lg overflow-hidden flex flex-col transition-colors"
                  >
                    <div className="aspect-video w-full bg-[#14171d] relative overflow-hidden">
                      {game.thumbnail ? (
                        <img
                          src={game.thumbnail}
                          alt={game.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-900 flex items-center justify-center text-slate-500 text-xs">
                          {game.name}
                        </div>
                      )}
                    </div>

                    <div className="p-4 flex flex-col flex-1 gap-3">
                      <div className="space-y-1 flex-1">
                        <h3 className="text-sm font-semibold text-slate-100 truncate">{game.name}</h3>
                        <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                          {game.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span className="truncate">โดย {game.ownerName || 'KoraBox Official'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono-num shrink-0 text-slate-300">
                          <Users className="w-3 h-3 text-emerald-400" />
                          {liveRooms.get(game.id)?.count ?? 0}/
                          {liveRooms.get(game.id)?.maxPlayers ?? game.systems.chat.maxPlayersPerServer ?? 12}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onPlayStarter(game)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>เข้าเล่นเกม</span>
                        </button>
                        <div
                          className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#14171d] border border-[#282e3a] text-slate-500 text-xs font-medium whitespace-nowrap select-none"
                          title="ไม่สามารถแก้ไขหรือคัดลอกเกมที่ไม่ใช่ของคุณได้"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>ล็อก</span>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* User Saved Local Projects (Strict Ownership Enforced) */}
          {showMine && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-200">เกมที่บันทึกไว้ในเครื่อง</h2>
                <span className="text-xs text-slate-500 font-mono-num">{savedOnly.length} รายการ</span>
              </div>

              {savedOnly.length === 0 ? (
                <div className="border border-dashed border-[#282e3a] rounded-lg py-10 px-6 text-center space-y-2">
                  <div className="text-xs text-slate-400">ยังไม่มีเกมของคุณในเครื่องนี้</div>
                  <p className="text-[11px] text-slate-500">
                    กดปุ่ม "สร้างเกมใหม่" ด้านบนขวาเพื่อเริ่มต้นสร้างเกมของคุณเอง
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {savedOnly.map((item) => {
                    const owned = checkOwned(item.ownerId);
                    return (
                      <article
                        key={item.id}
                        className="group bg-[#181b22] border border-[#282e3a] hover:border-slate-500 rounded-lg overflow-hidden flex flex-col transition-colors"
                      >
                        <div className="aspect-video w-full bg-[#14171d] overflow-hidden">
                          <img
                            src={item.thumbnail || THUMB_BLANK}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover opacity-90 transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        </div>
                        <div className="p-4 flex flex-col flex-1 gap-3">
                          <div className="space-y-1 flex-1">
                            <h3 className="text-sm font-semibold text-slate-100 truncate">{item.name}</h3>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                              {owned ? (
                                <span className="text-emerald-400">เกมของคุณ</span>
                              ) : (
                                <>
                                  <Lock className="w-3 h-3 shrink-0" />
                                  <span className="truncate">โดย {item.ownerName || 'ผู้สร้างอื่น'}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-mono-num shrink-0 text-slate-300">
                                <Users className="w-3 h-3 text-emerald-400" />
                                {liveRooms.get(item.id)?.count ?? 0}/
                                {liveRooms.get(item.id)?.maxPlayers ?? item.maxPlayersPerServer ?? 12}
                              </span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => onPlayLocal(item.id)}
                              className="flex-1 min-w-[92px] flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>เล่น</span>
                            </button>
                            {owned ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onEditLocal(item.id)}
                                  className="flex items-center justify-center gap-1 py-2 px-2.5 rounded-md bg-[#20242d] hover:bg-[#2a303c] text-slate-200 text-xs font-medium cursor-pointer whitespace-nowrap"
                                  title="สร้าง/แก้ไขฉาก 3 มิติ โหนด โค้ด และอนิเมชั่น"
                                >
                                  <Wrench className="w-3.5 h-3.5 text-blue-300" />
                                  <span>สร้าง/แก้ไข</span>
                                </button>
                                {onConfigureLocal && (
                                  <button
                                    type="button"
                                    onClick={() => onConfigureLocal(item.id)}
                                    className="flex items-center justify-center gap-1 py-2 px-2.5 rounded-md bg-[#20242d] hover:bg-[#2a303c] border border-[#2c3342] text-slate-200 text-xs font-medium cursor-pointer whitespace-nowrap"
                                    title="ปรับแต่งประสบการณ์ ท้องฟ้า กล้อง กฎเกม และเปิดเป็นเว็บ"
                                  >
                                    <Sliders className="w-3.5 h-3.5 text-emerald-400" />
                                    <span>ปรับแต่ง</span>
                                  </button>
                                )}
                              </>
                            ) : (
                              <div
                                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#14171d] border border-[#282e3a] text-slate-500 text-xs font-medium whitespace-nowrap select-none"
                                title="ไม่สามารถแก้ไขหรือคัดลอกเกมที่ไม่ใช่ของคุณได้"
                              >
                                <Lock className="w-3.5 h-3.5" />
                                <span>ล็อก</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Published Online Web Games */}
          {showFeatured && webGames.length > 0 && onPlayPublishedWeb && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-emerald-400" />
                  <span>เกมที่เปิดเป็นเว็บออนไลน์</span>
                </h2>
                <span className="text-xs text-slate-500 font-mono-num">{webGames.length} เกม</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {webGames.map((g) => (
                  <article
                    key={g.id}
                    className="group bg-[#181b22] border border-[#282e3a] hover:border-emerald-500/50 rounded-lg overflow-hidden flex flex-col transition-colors"
                  >
                    <div className="aspect-video w-full bg-[#14171d] overflow-hidden">
                      <img
                        src={g.thumbnail || THUMB_BLANK}
                        alt={g.name}
                        className="w-full h-full object-cover opacity-90"
                      />
                    </div>
                    <div className="p-4 flex flex-col flex-1 gap-3">
                      <div className="space-y-1 flex-1">
                        <h3 className="text-sm font-semibold text-slate-100 truncate">{g.name}</h3>
                        <p className="text-[11px] text-slate-400 line-clamp-2">{g.description || 'เปิดเล่นข้ามแพลตฟอร์มได้ทันที'}</p>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5 pt-1">
                          <span>โดย {g.ownerName}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-slate-300 font-mono-num">
                            <Users className="w-3 h-3 text-emerald-400" />
                            {liveRooms.get(g.id)?.count ?? 0}/{liveRooms.get(g.id)?.maxPlayers ?? g.maxPlayersPerServer}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onPlayPublishedWeb(g.id)}
                        className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>เข้าเล่นออนไลน์</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
