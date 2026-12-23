import {
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Globe,
  Home,
  Lock,
  Play,
  Plus,
  Search,
  Settings,
  Shirt,
  Sliders,
  Sparkles,
  Trophy,
  User,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { THUMB_BLANK } from '../engine/templates.ts';
import type {
  AuthUser,
  AvatarOutfitConfig,
  FriendRecord,
  FriendRequest,
  LeaderboardEntry,
  ProjectPackage,
} from '../engine/types.ts';
import { isProjectOwnedBy, type CreatorIdentity } from '../storage/identity.ts';
import type { LocalProjectSummary } from '../storage/localStore.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import { localizeGameDescription, localizeGameTitle } from '../i18n/translations.ts';
import { AvatarThumbnail } from './AvatarThumbnail.tsx';
import { DownloadCenterButtons } from './DownloadCenterButtons.tsx';
import { FullscreenButton } from './FullscreenButton.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

const KORABOX_GAME_LOGO = './assets/aistudio/1798018418733_52d96471.jpg';
const KORABOX_STUDIO_LOGO = './assets/aistudio/1798017416392_cbd91e6c.jpg';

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
  friends?: FriendRecord[];
  friendRequests?: FriendRequest[];
  equippedOutfit?: AvatarOutfitConfig;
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
  onOpenLanguage?: () => void;
  onOpenFriends?: () => void;
  onOpenProfile?: () => void;
  onViewFriendProfile?: (entry: LeaderboardEntry) => void;
  onToast?: (text: string) => void;
}

type LobbyTab = 'for_you' | 'charts' | 'mine';

type SelectedGameDetail =
  | {
      kind: 'starter';
      id: string;
      name: string;
      description: string;
      ownerName: string;
      thumbnail: string;
      maxPlayers: number;
      owned: false;
      raw: ProjectPackage;
    }
  | {
      kind: 'local';
      id: string;
      name: string;
      description: string;
      ownerName: string;
      thumbnail: string;
      maxPlayers: number;
      owned: boolean;
      raw: LocalProjectSummary;
    }
  | {
      kind: 'web';
      id: string;
      name: string;
      description: string;
      ownerName: string;
      thumbnail: string;
      maxPlayers: number;
      owned: boolean;
      raw: WebPublishedSummary;
    };

function GameShelfRow({
  title,
  icon,
  count,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  count: number;
  children: React.ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(260, el.clientWidth * 0.72), behavior: 'smooth' });
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {icon}
          <h2 className="text-base sm:text-lg font-bold text-white truncate flex items-center gap-1">
            <span>{title}</span>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </h2>
          <span className="text-xs text-slate-500 font-mono-num shrink-0">{count}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => scrollByDir(-1)}
            className="p-1.5 rounded-lg bg-[#0d0f14] hover:bg-[#141821] border border-[#202633] text-slate-300 cursor-pointer"
            aria-label="เลื่อนซ้าย"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByDir(1)}
            className="p-1.5 rounded-lg bg-[#0d0f14] hover:bg-[#141821] border border-[#202633] text-slate-300 cursor-pointer"
            aria-label="เลื่อนขวา"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="flex items-start gap-3 sm:gap-4 overflow-x-auto pb-2 snap-x snap-mandatory [scrollbar-width:thin] [scrollbar-color:#232a3a_transparent]"
      >
        {children}
      </div>
    </section>
  );
}

/**
 * Roblox-style minimal square game tile:
 * Shows ONLY the square cover image, title below, and active player count.
 * Clicking opens the detail modal where the Play button lives.
 */
function SquareGameTile({
  name,
  thumbnail,
  playerCount,
  onClick,
}: {
  name: string;
  thumbnail: string;
  playerCount: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-[124px] sm:w-[152px] lg:w-[172px] shrink-0 snap-start text-left flex flex-col gap-2 cursor-pointer focus:outline-none"
    >
      <div className="aspect-square w-full rounded-xl overflow-hidden bg-[#0d0f14] border border-[#202633] group-hover:border-[#00a2ff] transition-all duration-200 group-hover:shadow-lg group-hover:shadow-[#00a2ff]/20">
        <img
          src={thumbnail || THUMB_BLANK}
          alt={name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      </div>
      <div className="px-0.5 space-y-0.5 min-w-0">
        <div className="text-[13px] sm:text-sm font-semibold text-white truncate group-hover:text-[#00a2ff] transition-colors">
          {name}
        </div>
        <div className="flex items-center gap-1 text-xs text-slate-400 font-mono-num">
          <Users className="w-3.5 h-3.5 text-[#ff2a3c] shrink-0" />
          <span>{playerCount}</span>
        </div>
      </div>
    </button>
  );
}

/**
 * Wide showcase tile for the Roblox "Recommended For You" 16:9 top spotlight & pair grid.
 */
function WideSpotlightTile({
  name,
  thumbnail,
  playerCount,
  playingLabel,
  featured = false,
  onClick,
}: {
  name: string;
  thumbnail: string;
  playerCount: number;
  playingLabel: string;
  featured?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group text-left flex flex-col gap-2 cursor-pointer focus:outline-none w-full"
    >
      <div
        className={`w-full overflow-hidden bg-[#0d0f14] border border-[#202633] group-hover:border-[#00a2ff] transition-all duration-200 group-hover:shadow-lg group-hover:shadow-[#00a2ff]/20 ${
          featured ? 'aspect-[16/9] rounded-2xl' : 'aspect-[16/10] rounded-xl'
        }`}
      >
        <img
          src={thumbnail || THUMB_BLANK}
          alt={name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      </div>
      <div className="px-0.5 space-y-0.5 min-w-0">
        <div
          className={`${
            featured ? 'text-base sm:text-lg' : 'text-xs sm:text-sm'
          } font-bold text-white truncate group-hover:text-[#00a2ff] transition-colors`}
        >
          {name}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono-num">
          <Users className="w-3.5 h-3.5 text-[#ff2a3c] shrink-0" />
          <span>{playerCount} {playingLabel}</span>
        </div>
      </div>
    </button>
  );
}

export function GameLobby({
  creator,
  authUser,
  starterGames,
  localProjects,
  friends = [],
  friendRequests = [],
  equippedOutfit,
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
  onOpenLanguage,
  onOpenFriends,
  onOpenProfile,
  onViewFriendProfile,
  onToast,
}: GameLobbyProps) {
  const { language, t } = useI18n();
  const [activeTab, setActiveTab] = useState<LobbyTab>('for_you');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDetail, setSelectedDetail] = useState<SelectedGameDetail | null>(null);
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
    const timer = window.setInterval(loadRooms, 6000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!selectedDetail) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedDetail(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedDetail]);

  const starterIds = new Set(starterGames.map((g) => g.id));
  const checkOwned = (ownerId?: string) =>
    isOwned ? isOwned(ownerId) : isProjectOwnedBy(ownerId, creator.id);
  const getPlayerCount = (id: string) => liveRooms.get(id)?.count ?? 0;

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredStarters = useMemo(() => {
    const base = normalizedQuery
      ? starterGames.filter((g) => {
          const locName = localizeGameTitle(g.id, g.name, language).toLowerCase();
          const locDesc = localizeGameDescription(g.id, g.description || '', language).toLowerCase();
          return (
            g.name.toLowerCase().includes(normalizedQuery) ||
            locName.includes(normalizedQuery) ||
            (g.description || '').toLowerCase().includes(normalizedQuery) ||
            locDesc.includes(normalizedQuery)
          );
        })
      : starterGames;
    if (activeTab === 'charts') {
      return [...base].sort((a, b) => getPlayerCount(b.id) - getPlayerCount(a.id));
    }
    return base;
  }, [starterGames, normalizedQuery, activeTab, liveRooms, language]);

  const filteredWebGames = useMemo(() => {
    const base = normalizedQuery
      ? webGames.filter((g) => {
          const locName = localizeGameTitle(g.id, g.name, language).toLowerCase();
          const locDesc = localizeGameDescription(g.id, g.description || '', language).toLowerCase();
          return (
            g.name.toLowerCase().includes(normalizedQuery) ||
            locName.includes(normalizedQuery) ||
            (g.description || '').toLowerCase().includes(normalizedQuery) ||
            locDesc.includes(normalizedQuery)
          );
        })
      : webGames;
    if (activeTab === 'charts') {
      return [...base].sort((a, b) => getPlayerCount(b.id) - getPlayerCount(a.id));
    }
    return base;
  }, [webGames, normalizedQuery, activeTab, liveRooms, language]);

  const savedOnly = useMemo(() => {
    const base = localProjects.filter((p) => !starterIds.has(p.id));
    if (!normalizedQuery) return base;
    return base.filter((p) => {
      const locName = localizeGameTitle(p.id, p.name, language).toLowerCase();
      return p.name.toLowerCase().includes(normalizedQuery) || locName.includes(normalizedQuery);
    });
  }, [localProjects, starterIds, normalizedQuery, language]);

  // Unified list of playable games for the Roblox-style Top Spotlight + Pair Grid
  const allDiscoverable: SelectedGameDetail[] = useMemo(() => {
    const list: SelectedGameDetail[] = [
      ...filteredStarters.map((game) => ({
        kind: 'starter' as const,
        id: game.id,
        name: localizeGameTitle(game.id, game.name, language),
        description: localizeGameDescription(
          game.id,
          game.description || t('lobby.officialDesc'),
          language
        ),
        ownerName: game.ownerName || 'KoraBox Official',
        thumbnail: game.thumbnail || THUMB_BLANK,
        maxPlayers:
          liveRooms.get(game.id)?.maxPlayers ?? game.systems.chat.maxPlayersPerServer ?? 12,
        owned: false as const,
        raw: game,
      })),
      ...filteredWebGames.map((g) => ({
        kind: 'web' as const,
        id: g.id,
        name: localizeGameTitle(g.id, g.name, language),
        description: localizeGameDescription(
          g.id,
          g.description || t('lobby.webDesc'),
          language
        ),
        ownerName: g.ownerName || 'KoraBox Creator',
        thumbnail: g.thumbnail || THUMB_BLANK,
        maxPlayers: liveRooms.get(g.id)?.maxPlayers ?? g.maxPlayersPerServer ?? 12,
        owned: checkOwned(g.ownerId),
        raw: g,
      })),
    ];
    if (activeTab === 'charts') {
      list.sort((a, b) => getPlayerCount(b.id) - getPlayerCount(a.id));
    }
    return list;
  }, [filteredStarters, filteredWebGames, liveRooms, activeTab, language, t]);

  const heroGame = allDiscoverable[0] ?? null;
  const secondarySpotlights = allDiscoverable.slice(1, 5);

  const openFriendProfile = (friend: FriendRecord) => {
    if (onViewFriendProfile) {
      onViewFriendProfile({
        userId: friend.userId,
        username: friend.username,
        score: 0,
        kills: 0,
        deaths: 0,
        level: 1,
        ping: 0,
        outfit: friend.outfit || equippedOutfit!,
        status: friend.status,
      });
    } else if (onOpenFriends) {
      onOpenFriends();
    }
  };

  return (
    <div className="min-h-dvh w-full max-w-dvw flex flex-col bg-[#07080b] text-[#f8fafc] overflow-x-hidden">
      {/* Top Bar: Left Brand + Desktop Nav Pills | Right Search, Avatar/Settings, Create */}
      <header className="sticky top-0 z-30 shrink-0 bg-[#0d0f14]/95 backdrop-blur-md select-none">
        <div className="min-h-12 sm:h-14 flex items-center justify-between gap-2 sm:gap-4 safe-px safe-pt py-1.5 sm:py-0">
          {/* Left: K Logo + KoraBox Wordmark + Desktop Pill Tabs */}
          <div className="flex items-center gap-3 sm:gap-5 min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab('for_you')}
              className="flex items-center gap-2.5 shrink-0 cursor-pointer"
            >
              <img
                src={KORABOX_GAME_LOGO}
                alt="KoraBox"
                className="w-8 h-8 rounded-lg object-cover bg-black border border-[#00a2ff]/60 shadow-sm shrink-0"
              />
              <span className="text-base sm:text-lg font-extrabold tracking-tight text-white whitespace-nowrap">
                KoraBox
              </span>
            </button>

            {/* Desktop Roblox-style top navigation */}
            <nav className="hidden md:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('for_you')}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'for_you'
                    ? 'bg-white text-black'
                    : 'text-slate-300 hover:text-white hover:bg-[#141821]'
                }`}
              >
                <Home className="w-3.5 h-3.5" />
                <span>{t('nav.home')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('charts')}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'charts'
                    ? 'bg-white text-black'
                    : 'text-slate-300 hover:text-white hover:bg-[#141821]'
                }`}
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>{t('nav.charts')}</span>
              </button>
              {onOpenWardrobe && (
                <button
                  type="button"
                  onClick={onOpenWardrobe}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-slate-300 hover:text-white hover:bg-[#141821] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Shirt className="w-3.5 h-3.5 text-[#00a2ff]" />
                  <span>{t('nav.avatar')}</span>
                </button>
              )}
              {onOpenFriends && (
                <button
                  type="button"
                  onClick={onOpenFriends}
                  className="relative flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-slate-300 hover:text-white hover:bg-[#141821] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-[#ff2a3c]" />
                  <span>{t('nav.connect')}</span>
                  {friendRequests.length > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-[#ff2a3c] text-[10px] font-bold text-white">
                      {friendRequests.length}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('mine')}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'mine'
                    ? 'bg-white text-black'
                    : 'text-slate-300 hover:text-white hover:bg-[#141821]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t('nav.myGames')}</span>
              </button>
            </nav>
          </div>

          {/* Right: Search Toggle, Storage, Account, Language, Settings, Create Studio */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen((p) => !p)}
              className={`p-2 rounded-full border transition-colors cursor-pointer shrink-0 ${
                searchOpen || searchQuery
                  ? 'bg-[#00a2ff]/20 border-[#00a2ff] text-white'
                  : 'bg-[#141821] hover:bg-[#1d2330] border-[#202633] text-slate-200'
              }`}
              title={t('nav.searchPlaceholder')}
              aria-label={t('nav.searchPlaceholder')}
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenStorage}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#141821] hover:bg-[#1d2330] border border-[#202633] text-xs text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              title={t('nav.openFile')}
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#00a2ff]" />
              <span className="hidden lg:inline">{t('nav.openFile')}</span>
            </button>

            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>

            {onOpenAccount && (
              <button
                type="button"
                onClick={onOpenAccount}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#141821] hover:bg-[#1d2330] border border-[#202633] text-xs text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                title={t('nav.account')}
              >
                <User className="w-3.5 h-3.5 text-[#00a2ff]" />
                <span className="max-w-[78px] truncate">
                  {authUser ? authUser.username : t('nav.account')}
                </span>
              </button>
            )}

            <FullscreenButton onToast={onToast} />

            {onOpenLanguage && (
              <button
                type="button"
                onClick={onOpenLanguage}
                className="flex items-center gap-1 px-2 py-1.5 rounded-full bg-[#141821] hover:bg-[#1d2330] border border-[#202633] text-[11px] font-bold text-[#00a2ff] shrink-0 cursor-pointer"
                title={t('settings.tabLanguage')}
              >
                <Globe className="w-3.5 h-3.5" />
                <span className="uppercase">{language}</span>
              </button>
            )}

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="p-2 rounded-full bg-[#141821] hover:bg-[#1d2330] border border-[#202633] text-slate-200 shrink-0 cursor-pointer"
                title={t('nav.settings')}
                aria-label={t('nav.settings')}
              >
                <Settings className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onCreateNew}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-r from-[#00a2ff] to-[#ff2a3c] hover:brightness-110 text-xs font-bold text-white transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
              title={t('nav.createGame')}
            >
              <img
                src={KORABOX_STUDIO_LOGO}
                alt=""
                className="w-4 h-4 rounded object-cover bg-white shrink-0"
              />
              {authUser ? <Plus className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{t('nav.createGame')}</span>
            </button>
          </div>
        </div>

        {/* Mobile/Tablet Roblox-style 2-Tab Bar: For you / Charts */}
        <div className="grid grid-cols-2 border-t border-b border-[#202633] bg-[#0d0f14] md:hidden">
          {[
            { id: 'for_you' as const, label: t('nav.forYou') },
            { id: 'charts' as const, label: t('nav.topCharts') },
          ].map((tab) => {
            const active = activeTab === tab.id || (tab.id === 'for_you' && activeTab === 'mine');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-2.5 text-xs sm:text-sm font-semibold text-center border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#00a2ff] text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Optional expandable Search Bar */}
        {searchOpen && (
          <div className="safe-px py-2 bg-[#0a0c10] border-b border-[#202633] flex items-center gap-2">
            <Search className="w-4 h-4 text-[#00a2ff] shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('nav.searchPlaceholder')}
              className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs text-slate-400 hover:text-white px-2 py-1 cursor-pointer"
              >
                ล้าง
              </button>
            )}
          </div>
        )}

        <div className="h-[2px] w-full brand-split-bar" />
      </header>

      {/* Main Scrollable Discovery Feed */}
      <main className="flex-1 overflow-y-auto safe-px pt-4 sm:pt-6 pb-20 md:pb-8">
        <div className="w-full max-w-[1600px] mx-auto space-y-7">
          {/* 1) Roblox-style Friends / Connections Circle Row */}
          {activeTab !== 'mine' && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-1.5">
                  <span>{t('lobby.friendsTitle')} ({friends.length})</span>
                </h2>
                {onOpenFriends && (
                  <button
                    type="button"
                    onClick={onOpenFriends}
                    className="text-xs font-medium text-[#00a2ff] hover:underline cursor-pointer"
                  >
                    {t('lobby.friendsTitle')}
                  </button>
                )}
              </div>

              <div className="flex items-start gap-3.5 sm:gap-4 overflow-x-auto pb-1 [scrollbar-width:none]">
                {/* Add Friends Circle */}
                {onOpenFriends && (
                  <button
                    type="button"
                    onClick={onOpenFriends}
                    className="group w-16 sm:w-[74px] shrink-0 flex flex-col items-center gap-1.5 text-center cursor-pointer"
                  >
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#141821] group-hover:bg-[#1c2331] border border-[#202633] group-hover:border-[#00a2ff] flex items-center justify-center transition-colors relative">
                      <UserPlus className="w-6 h-6 text-slate-200 group-hover:text-[#00a2ff]" />
                      {friendRequests.length > 0 && (
                        <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 rounded-full bg-[#ff2a3c] text-[10px] font-bold text-white flex items-center justify-center">
                          {friendRequests.length}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-slate-200 truncate w-full">
                      {t('lobby.addFriends')}
                    </span>
                  </button>
                )}

                {/* Own Avatar Quick Card (Head + Upper Torso Bust) */}
                {onOpenProfile && (
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    className="group w-16 sm:w-[74px] shrink-0 flex flex-col items-center gap-1 text-center cursor-pointer"
                  >
                    <div className="relative w-14 h-14 sm:w-16 sm:h-16">
                      <AvatarThumbnail
                        outfit={equippedOutfit}
                        username={authUser ? authUser.username : creator.name}
                        variant="bust"
                        className="w-full h-full rounded-full border-2 border-[#00a2ff]"
                      />
                      <span
                        className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-[#07080b]"
                        title={t('lobby.online')}
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-white truncate w-full">
                      {authUser ? authUser.username : creator.name}
                    </span>
                    <span className="text-[10px] text-[#00a2ff] truncate w-full">{t('lobby.profile')}</span>
                  </button>
                )}

                {/* Real Friend Circles (Head + Upper Torso Bust) */}
                {friends.map((friend) => {
                  const isOnline = friend.status === 'online' || friend.status === 'ingame';
                  return (
                    <button
                      key={friend.userId}
                      type="button"
                      onClick={() => openFriendProfile(friend)}
                      className="group w-16 sm:w-[74px] shrink-0 flex flex-col items-center gap-1 text-center cursor-pointer"
                    >
                      <div className="relative w-14 h-14 sm:w-16 sm:h-16">
                        <AvatarThumbnail
                          outfit={friend.outfit}
                          username={friend.username}
                          variant="bust"
                          className="w-full h-full rounded-full border border-[#202633] group-hover:border-[#00a2ff] transition-colors"
                        />
                        {isOnline && (
                          <span
                            className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-[#07080b] ${
                              friend.status === 'ingame' ? 'bg-[#00a2ff]' : 'bg-emerald-500'
                            }`}
                          />
                        )}
                      </div>
                      <span className="text-[11px] font-medium text-slate-200 truncate w-full">
                        {friend.username}
                      </span>
                      {friend.status === 'ingame' ? (
                        <span className="text-[10px] text-slate-400 truncate w-full">{t('lobby.playingShort')}</span>
                      ) : friend.status === 'online' ? (
                        <span className="text-[10px] text-emerald-400 truncate w-full">{t('lobby.online')}</span>
                      ) : (
                        <span className="text-[10px] text-slate-500 truncate w-full">{t('lobby.offline')}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* 2) Roblox-style "Recommended For You" Featured Hero + 2-col Grid (For You / Charts) */}
          {activeTab !== 'mine' && heroGame && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h1 className="text-lg sm:text-xl font-bold text-white">
                  {activeTab === 'charts' ? t('lobby.topRightNow') : t('lobby.recommended')}
                </h1>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Large Featured Card */}
                <div className="lg:col-span-6">
                  <WideSpotlightTile
                    name={heroGame.name}
                    thumbnail={heroGame.thumbnail}
                    playerCount={getPlayerCount(heroGame.id)}
                    playingLabel={t('lobby.playingShort')}
                    featured
                    onClick={() => setSelectedDetail(heroGame)}
                  />
                </div>

                {/* Secondary 2-column Pair Grid next to Featured on Desktop / below on Mobile */}
                {secondarySpotlights.length > 0 && (
                  <div className="lg:col-span-6 grid grid-cols-2 gap-3 sm:gap-4">
                    {secondarySpotlights.map((item) => (
                      <WideSpotlightTile
                        key={`${item.kind}_${item.id}`}
                        name={item.name}
                        thumbnail={item.thumbnail}
                        playerCount={getPlayerCount(item.id)}
                        playingLabel={t('lobby.playingShort')}
                        onClick={() => setSelectedDetail(item)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 3) Roblox-style "Continue / My Games" Horizontal Square Row */}
          <GameShelfRow
            title={activeTab === 'mine' ? t('nav.myGames') : t('lobby.continueAndMine')}
            icon={
              <img
                src={KORABOX_STUDIO_LOGO}
                alt=""
                className="w-5 h-5 rounded object-cover bg-white shrink-0"
              />
            }
            count={savedOnly.length}
          >
            {/* Create New Studio Square Tile (KS Logo) */}
            <button
              type="button"
              onClick={onCreateNew}
              className="group w-[124px] sm:w-[152px] lg:w-[172px] shrink-0 snap-start text-left flex flex-col gap-2 cursor-pointer"
            >
              <div className="aspect-square w-full rounded-xl border border-dashed border-[#00a2ff]/60 group-hover:border-[#ff2a3c] bg-white overflow-hidden relative flex flex-col items-center justify-center transition-all shadow-sm group-hover:shadow-lg group-hover:shadow-[#ff2a3c]/20">
                <img
                  src={KORABOX_STUDIO_LOGO}
                  alt="KoraBox Studio"
                  className="w-full h-full object-contain p-2 transition-transform duration-300 group-hover:scale-105"
                />
                <span className="absolute bottom-2 inset-x-2 py-1 rounded-lg bg-black/85 text-[11px] font-bold text-white flex items-center justify-center gap-1 border border-[#00a2ff]/60">
                  <Plus className="w-3.5 h-3.5 text-[#00a2ff]" />
                  <span>{t('lobby.newCreate')}</span>
                </span>
              </div>
              <div className="px-0.5 space-y-0.5">
                <div className="text-[13px] sm:text-sm font-semibold text-white truncate group-hover:text-[#00a2ff] transition-colors">
                  KoraBox Studio
                </div>
                <div className="text-xs text-slate-400">{t('lobby.openStudioSub')}</div>
              </div>
            </button>

            {savedOnly.map((item) => {
              const owned = checkOwned(item.ownerId);
              const displayTitle = localizeGameTitle(item.id, item.name, language);
              return (
                <SquareGameTile
                  key={item.id}
                  name={displayTitle}
                  thumbnail={item.thumbnail || THUMB_BLANK}
                  playerCount={getPlayerCount(item.id)}
                  onClick={() =>
                    setSelectedDetail({
                      kind: 'local',
                      id: item.id,
                      name: displayTitle,
                      description: owned
                        ? t('lobby.localOwnedDesc')
                        : t('lobby.localOtherDesc'),
                      ownerName: item.ownerName || (owned ? creator.name : 'Creator'),
                      thumbnail: item.thumbnail || THUMB_BLANK,
                      maxPlayers:
                        liveRooms.get(item.id)?.maxPlayers ?? item.maxPlayersPerServer ?? 12,
                      owned,
                      raw: item,
                    })
                  }
                />
              );
            })}
          </GameShelfRow>

          {/* 4) Horizontal Square Shelf: All Official & Template Experiences */}
          {activeTab !== 'mine' && (
            <GameShelfRow title={t('lobby.allExperiences')} count={filteredStarters.length}>
              {filteredStarters.map((game) => {
                const displayTitle = localizeGameTitle(game.id, game.name, language);
                const displayDesc = localizeGameDescription(
                  game.id,
                  game.description || t('lobby.officialDesc'),
                  language
                );
                return (
                  <SquareGameTile
                    key={game.id}
                    name={displayTitle}
                    thumbnail={game.thumbnail || THUMB_BLANK}
                    playerCount={getPlayerCount(game.id)}
                    onClick={() =>
                      setSelectedDetail({
                        kind: 'starter',
                        id: game.id,
                        name: displayTitle,
                        description: displayDesc,
                        ownerName: game.ownerName || 'KoraBox Official',
                        thumbnail: game.thumbnail || THUMB_BLANK,
                        maxPlayers:
                          liveRooms.get(game.id)?.maxPlayers ??
                          game.systems.chat.maxPlayersPerServer ??
                          12,
                        owned: false,
                        raw: game,
                      })
                    }
                  />
                );
              })}
            </GameShelfRow>
          )}

          {/* 5) Horizontal Square Shelf: Online Published Web Games */}
          {activeTab !== 'mine' && filteredWebGames.length > 0 && onPlayPublishedWeb && (
            <GameShelfRow
              title={t('lobby.onlineCreators')}
              icon={<Globe className="w-4 h-4 text-[#00a2ff] shrink-0" />}
              count={filteredWebGames.length}
            >
              {filteredWebGames.map((g) => {
                const displayTitle = localizeGameTitle(g.id, g.name, language);
                const displayDesc = localizeGameDescription(
                  g.id,
                  g.description || t('lobby.webDesc'),
                  language
                );
                return (
                  <SquareGameTile
                    key={g.id}
                    name={displayTitle}
                    thumbnail={g.thumbnail || THUMB_BLANK}
                    playerCount={getPlayerCount(g.id)}
                    onClick={() =>
                      setSelectedDetail({
                        kind: 'web',
                        id: g.id,
                        name: displayTitle,
                        description: displayDesc,
                        ownerName: g.ownerName || 'KoraBox Creator',
                        thumbnail: g.thumbnail || THUMB_BLANK,
                        maxPlayers: liveRooms.get(g.id)?.maxPlayers ?? g.maxPlayersPerServer ?? 12,
                        owned: checkOwned(g.ownerId),
                        raw: g,
                      })
                    }
                  />
                );
              })}
            </GameShelfRow>
          )}

          {/* Download Strip (PC / Android) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#0d0f14] border border-[#202633] px-4 py-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={KORABOX_STUDIO_LOGO}
                alt="KoraBox Studio"
                className="w-9 h-9 rounded-lg object-cover bg-white border border-[#202633] shrink-0"
              />
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-semibold text-white">
                  {t('lobby.downloadTitle')}
                </div>
                <div className="text-[11px] text-slate-400">
                  {t('lobby.downloadSub')}
                </div>
              </div>
            </div>
            <DownloadCenterButtons onToast={onToast} />
          </div>
        </div>
      </main>

      {/* Mobile Bottom Tab Navigation (Roblox Mobile Style: Home, Charts, Build, Friends, Me) */}
      <nav
        className="fixed bottom-0 inset-x-0 z-30 md:hidden bg-[#0d0f14]/95 backdrop-blur-md border-t border-[#202633] safe-pb"
        aria-label="แถบนำทางหลัก"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('for_you')}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeTab === 'for_you' ? 'text-white' : 'text-slate-400'
            }`}
          >
            <Home className={`w-5 h-5 ${activeTab === 'for_you' ? 'text-[#00a2ff]' : ''}`} />
            <span className="text-[10px] font-medium">{t('nav.home')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('charts')}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              activeTab === 'charts' ? 'text-white' : 'text-slate-400'
            }`}
          >
            <Trophy className={`w-5 h-5 ${activeTab === 'charts' ? 'text-[#00a2ff]' : ''}`} />
            <span className="text-[10px] font-medium">{t('nav.charts')}</span>
          </button>

          <button
            type="button"
            onClick={onCreateNew}
            className="flex flex-col items-center justify-center gap-0.5 h-full text-slate-200 cursor-pointer"
          >
            <img
              src={KORABOX_STUDIO_LOGO}
              alt="Build"
              className="w-5 h-5 rounded object-cover bg-white border border-[#ff2a3c]/60"
            />
            <span className="text-[10px] font-semibold text-[#ff6b78]">{t('nav.build')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenFriends || onOpenStorage}
            className="relative flex flex-col items-center justify-center gap-0.5 h-full text-slate-400 hover:text-white cursor-pointer"
          >
            <Users className="w-5 h-5" />
            {friendRequests.length > 0 && (
              <span className="absolute top-1.5 right-4 min-w-4 h-4 px-1 rounded-full bg-[#ff2a3c] text-[9px] font-bold text-white flex items-center justify-center">
                {friendRequests.length}
              </span>
            )}
            <span className="text-[10px] font-medium">{t('nav.friends')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenWardrobe || onOpenProfile || onOpenAccount}
            className="flex flex-col items-center justify-center gap-0.5 h-full text-slate-300 hover:text-white cursor-pointer"
          >
            <AvatarThumbnail
              outfit={equippedOutfit}
              username={authUser?.username || creator.name || 'Me'}
              variant="bust"
              className="w-5 h-5 rounded-full border border-[#00a2ff]"
            />
            <span className="text-[10px] font-medium">{t('nav.me')}</span>
          </button>
        </div>
      </nav>

      {/* Game Detail Modal (Play button lives inside, Roblox-style) */}
      {selectedDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => setSelectedDetail(null)}
        >
          <div
            className="relative w-full max-w-2xl bg-[#0d0f14] border border-[#202633] rounded-2xl shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-[3px] w-full brand-split-bar shrink-0" />
            <button
              type="button"
              onClick={() => setSelectedDetail(null)}
              className="absolute top-3.5 right-3.5 z-10 p-1.5 rounded-full bg-black/70 hover:bg-[#ff2a3c] text-white cursor-pointer transition-colors"
              aria-label="ปิดรายละเอียดเกม"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="overflow-y-auto flex-1">
              <div className="p-5 sm:p-6 flex flex-col sm:flex-row gap-5">
                {/* Square Cover */}
                <div className="w-full max-w-[240px] sm:w-52 aspect-square rounded-2xl overflow-hidden bg-black border border-[#00a2ff]/40 shrink-0 mx-auto sm:mx-0">
                  <img
                    src={selectedDetail.thumbnail || THUMB_BLANK}
                    alt={selectedDetail.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>

                {/* Metadata + Actions */}
                <div className="flex-1 flex flex-col justify-between gap-4 min-w-0">
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <img
                        src={
                          selectedDetail.kind === 'local' ? KORABOX_STUDIO_LOGO : KORABOX_GAME_LOGO
                        }
                        alt=""
                        className="w-4 h-4 rounded object-cover bg-black"
                      />
                      <span>{t('lobby.creator')} {selectedDetail.ownerName}</span>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug">
                      {selectedDetail.name}
                    </h2>
                    <div className="flex items-center gap-4 text-xs text-slate-300 font-mono-num">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-[#ff2a3c]" />
                        <span>{getPlayerCount(selectedDetail.id)} {t('lobby.playingNow')}</span>
                      </span>
                      <span className="text-slate-500">
                        Max {selectedDetail.maxPlayers}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-400 leading-relaxed pt-1">
                      {selectedDetail.description}
                    </p>
                  </div>

                  {/* Primary Play Button + Owner Studio Actions */}
                  <div className="space-y-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedDetail;
                        setSelectedDetail(null);
                        if (target.kind === 'starter') onPlayStarter(target.raw);
                        else if (target.kind === 'local') onPlayLocal(target.id);
                        else if (target.kind === 'web' && onPlayPublishedWeb)
                          onPlayPublishedWeb(target.id);
                      }}
                      className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#00a2ff] hover:bg-[#1ab0ff] text-white text-sm font-bold transition-colors cursor-pointer shadow-lg shadow-[#00a2ff]/25"
                    >
                      <Play className="w-5 h-5 fill-current" />
                      <span>{t('lobby.playGame')}</span>
                    </button>

                    {selectedDetail.kind === 'local' && selectedDetail.owned ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const id = selectedDetail.id;
                            setSelectedDetail(null);
                            onEditLocal(id);
                          }}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#141821] hover:bg-[#1d2230] border border-[#00a2ff]/40 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <Wrench className="w-3.5 h-3.5 text-[#00a2ff]" />
                          <span>{t('lobby.editInStudio')}</span>
                        </button>
                        {onConfigureLocal && (
                          <button
                            type="button"
                            onClick={() => {
                              const id = selectedDetail.id;
                              setSelectedDetail(null);
                              onConfigureLocal(id);
                            }}
                            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#141821] hover:bg-[#1d2230] border border-[#ff2a3c]/40 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <Sliders className="w-3.5 h-3.5 text-[#ff2a3c]" />
                            <span>{t('lobby.configure')}</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 pt-0.5">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('lobby.editLockedNotice')}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
