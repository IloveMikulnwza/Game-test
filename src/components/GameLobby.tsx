import {
  Boxes,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Clock,
  Copy,
  Eye,
  Flame,
  FolderOpen,
  Globe,
  Home,
  KeyRound,
  Lock,
  Play,
  Plus,
  RefreshCw,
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
  ExperienceAccess,
  FriendRecord,
  FriendRequest,
  LeaderboardEntry,
  ProjectPackage,
  TeamCreateConfig,
} from '../engine/types.ts';
import {
  isProjectOwnedBy,
  type CreatorIdentity,
  type RecentlyPlayedEntry,
} from '../storage/identity.ts';
import { loadProjectLocal, type LocalProjectSummary } from '../storage/localStore.ts';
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
  leaderId?: string;
  thumbnail?: string;
  access?: ExperienceAccess;
  genre?: string;
  maxPlayersPerServer: number;
  isReleasedImmediately?: boolean;
  releaseAt?: number;
  isReleased?: boolean;
  updatedAt?: number;
  publishedAt?: number;
  totalVisits?: number;
  recentPlayers?: number;
  activePlayers?: number;
}

interface GameStatsSummary {
  totalVisits: number;
  recentPlayers: number;
  activePlayers: number;
}

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatReleaseCountdown(releaseAt?: number): string {
  if (!releaseAt || releaseAt <= Date.now()) return 'พร้อมเปิดเล่น';
  const diffMs = releaseAt - Date.now();
  const totalMins = Math.max(1, Math.ceil(diffMs / 60000));
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `เปิดใน ${days} วัน ${hours} ชม.`;
  if (hours > 0) return `เปิดใน ${hours} ชม. ${mins} นาที`;
  return `เปิดใน ${mins} นาที`;
}

interface GameLobbyProps {
  creator: CreatorIdentity;
  authUser?: AuthUser | null;
  authToken?: string | null;
  starterGames: ProjectPackage[];
  localProjects: LocalProjectSummary[];
  recentlyPlayed?: RecentlyPlayedEntry[];
  friends?: FriendRecord[];
  friendRequests?: FriendRequest[];
  equippedOutfit?: AvatarOutfitConfig;
  isOwned?: (ownerId?: string) => boolean;
  onPlayStarter: (game: ProjectPackage) => void;
  onPlayLocal: (id: string) => void;
  onPlayPublishedWeb?: (id: string) => void;
  onEditLocal: (id: string) => void;
  onConfigureLocal?: (id: string) => void;
  onToggleGameAccess?: (gameId: string, nextAccess: ExperienceAccess) => Promise<boolean> | void;
  onCreateNew: () => void;
  onCreateFromTemplate?: (template: ProjectPackage) => void;
  onOpenTeamProject?: (
    teamProject: ProjectPackage,
    team: TeamCreateConfig,
    teamAuth?: { token: string; userId: string; username: string; code: string }
  ) => void;
  onOpenStorage: () => void;
  onOpenWardrobe?: () => void;
  onOpenAnimationsStudio?: () => void;
  onOpenAdvanceModeling?: () => void;
  onOpenAccount?: () => void;
  onOpenSettings?: () => void;
  onOpenLanguage?: () => void;
  onOpenFriends?: () => void;
  onOpenProfile?: () => void;
  onViewFriendProfile?: (entry: LeaderboardEntry) => void;
  onToast?: (text: string) => void;
}

type LobbyTab = 'for_you' | 'charts' | 'mine' | 'studio';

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
      access?: ExperienceAccess;
      isReleased?: boolean;
      releaseAt?: number;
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
      access?: ExperienceAccess;
      isReleased?: boolean;
      releaseAt?: number;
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
      access?: ExperienceAccess;
      isReleased: boolean;
      releaseAt?: number;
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
  totalVisits,
  subtitle,
  isPrivateBadge = false,
  lockedReleaseText,
  onClick,
}: {
  name: string;
  thumbnail: string;
  playerCount: number;
  totalVisits?: number;
  subtitle?: string;
  isPrivateBadge?: boolean;
  lockedReleaseText?: string | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-[124px] sm:w-[152px] lg:w-[172px] shrink-0 snap-start text-left flex flex-col gap-2 cursor-pointer focus:outline-none"
    >
      <div className="aspect-square w-full relative rounded-xl overflow-hidden bg-[#0d0f14] border border-[#202633] group-hover:border-[#00a2ff] transition-all duration-200 group-hover:shadow-lg group-hover:shadow-[#00a2ff]/20">
        <img
          src={thumbnail || THUMB_BLANK}
          alt={name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        {isPrivateBadge && (
          <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/85 border border-amber-500/50 text-[10px] font-semibold text-amber-300 flex items-center gap-1">
            <Lock className="w-2.5 h-2.5 shrink-0" />
            <span>ส่วนตัว</span>
          </div>
        )}
        {lockedReleaseText && (
          <div className="absolute inset-x-0 bottom-0 px-2 py-1 bg-black/85 border-t border-amber-500/40 text-[10px] font-semibold text-amber-300 flex items-center gap-1">
            <Clock className="w-3 h-3 shrink-0" />
            <span className="truncate">{lockedReleaseText}</span>
          </div>
        )}
      </div>
      <div className="px-0.5 space-y-0.5 min-w-0">
        <div className="text-[13px] sm:text-sm font-semibold text-white truncate group-hover:text-[#00a2ff] transition-colors">
          {name}
        </div>
        <div className="flex items-center justify-between gap-1 text-xs text-slate-400 font-mono-num">
          <span className="flex items-center gap-1 truncate">
            <Users className="w-3.5 h-3.5 text-[#ff2a3c] shrink-0" />
            <span>{playerCount}</span>
          </span>
          {typeof totalVisits === 'number' ? (
            <span className="flex items-center gap-1 text-[10px] text-slate-400 truncate" title="ยอดผู้เข้าชมสะสม">
              <Eye className="w-3 h-3 text-[#00a2ff] shrink-0" />
              <span>{formatCompactCount(totalVisits)}</span>
            </span>
          ) : (
            subtitle && <span className="text-[10px] text-slate-500 truncate">{subtitle}</span>
          )}
        </div>
        {subtitle && typeof totalVisits === 'number' && (
          <div className="text-[10px] text-slate-500 truncate">
            {subtitle}
          </div>
        )}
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
  authToken,
  starterGames,
  localProjects,
  recentlyPlayed = [],
  friends = [],
  friendRequests = [],
  equippedOutfit,
  isOwned,
  onPlayStarter,
  onPlayLocal,
  onPlayPublishedWeb,
  onEditLocal,
  onConfigureLocal,
  onToggleGameAccess,
  onCreateNew,
  onCreateFromTemplate,
  onOpenTeamProject,
  onOpenStorage,
  onOpenWardrobe,
  onOpenAnimationsStudio,
  onOpenAdvanceModeling,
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
  const [gameStatsMap, setGameStatsMap] = useState<Record<string, GameStatsSummary>>({});
  const [webGames, setWebGames] = useState<WebPublishedSummary[]>([]);
  const [accessBusyId, setAccessBusyId] = useState<string | null>(null);
  const [teamInviteInput, setTeamInviteInput] = useState('');
  const [teamPlayerNameInput, setTeamPlayerNameInput] = useState(() => authUser?.username || '');
  const [ownerProjectCodeInput, setOwnerProjectCodeInput] = useState('');
  const [ownerAllowedNamesInput, setOwnerAllowedNamesInput] = useState('');
  const [teamBusy, setTeamBusy] = useState(false);
  const [activeTeamInfo, setActiveTeamInfo] = useState<TeamCreateConfig | null>(null);
  const [activeTeamProjectId, setActiveTeamProjectId] = useState<string | null>(null);
  const loadLobbyDataRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    let active = true;
    const loadRooms = async () => {
      try {
        const headers: Record<string, string> = {};
        if (authToken) headers.Authorization = `Bearer ${authToken}`;
        const [roomsRes, webRes, statsRes] = await Promise.all([
          fetch('/api/rooms', { cache: 'no-store' }),
          fetch('/api/published-games', { headers, cache: 'no-store' }),
          fetch('/api/game-stats', { cache: 'no-store' }),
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
        if (statsRes.ok) {
          const statsData = (await statsRes.json()) as { stats?: Record<string, GameStatsSummary> };
          if (active && statsData.stats && typeof statsData.stats === 'object') {
            setGameStatsMap(statsData.stats);
          }
        }
      } catch {
        // Offline / static preview without backend endpoints
      }
    };
    loadLobbyDataRef.current = loadRooms;
    loadRooms();
    const timer = window.setInterval(loadRooms, 6000);
    return () => {
      active = false;
      loadLobbyDataRef.current = null;
      window.clearInterval(timer);
    };
  }, [authToken]);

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
  const getPlayerCount = (id: string) =>
    liveRooms.get(id)?.count ?? gameStatsMap[id]?.activePlayers ?? 0;
  const getTotalVisits = (id: string, fallback?: number) =>
    gameStatsMap[id]?.totalVisits ?? fallback ?? 0;
  const getRecentPlayers = (id: string, fallback?: number) =>
    gameStatsMap[id]?.recentPlayers ?? fallback ?? 0;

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

  const myCreatedGames = useMemo(() => {
    const base = localProjects.filter((p) => !starterIds.has(p.id) && checkOwned(p.ownerId));
    if (!normalizedQuery) return base;
    return base.filter((p) => {
      const locName = localizeGameTitle(p.id, p.name, language).toLowerCase();
      return p.name.toLowerCase().includes(normalizedQuery) || locName.includes(normalizedQuery);
    });
  }, [localProjects, starterIds, normalizedQuery, language, creator.id, isOwned]);

  const recentPlayedFiltered = useMemo(() => {
    const base = recentlyPlayed.filter((entry) => entry && entry.id);
    if (!normalizedQuery) return base;
    return base.filter((entry) => entry.name.toLowerCase().includes(normalizedQuery));
  }, [recentlyPlayed, normalizedQuery]);

  // "เกมใหม่" (New Games): newly uploaded/published games by other players & ourselves
  const newPlayerGames = useMemo(() => {
    return [...filteredWebGames].sort(
      (a, b) => (b.publishedAt || b.updatedAt || 0) - (a.publishedAt || a.updatedAt || 0)
    );
  }, [filteredWebGames]);

  // "เกมมาแรง" (Trending Games): player-created games with the most players during that period
  const trendingPlayerGames = useMemo(() => {
    const scoreOf = (g: WebPublishedSummary) => {
      const live = getPlayerCount(g.id);
      const recent = getRecentPlayers(g.id, g.recentPlayers);
      const visits = getTotalVisits(g.id, g.totalVisits);
      return live * 100 + recent * 10 + visits;
    };
    return [...filteredWebGames]
      .filter((g) => g.access === 'public' || checkOwned(g.ownerId))
      .sort((a, b) => {
        const diff = scoreOf(b) - scoreOf(a);
        if (diff !== 0) return diff;
        return (b.publishedAt || b.updatedAt || 0) - (a.publishedAt || a.updatedAt || 0);
      });
  }, [filteredWebGames, liveRooms, gameStatsMap, creator.id, isOwned]);

  // Unified list of playable games for the Top Spotlight + Pair Grid
  const allDiscoverable: SelectedGameDetail[] = useMemo(() => {
    const list: SelectedGameDetail[] = [
      ...filteredWebGames
        .filter((g) => g.isReleased !== false)
        .map((g) => ({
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
          access: g.access || 'private',
          isReleased: g.isReleased !== false,
          releaseAt: g.releaseAt,
          raw: g,
        })),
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
        isReleased: true,
        raw: game,
      })),
    ];
    if (activeTab === 'charts') {
      list.sort((a, b) => getPlayerCount(b.id) - getPlayerCount(a.id));
    }
    return list;
  }, [filteredStarters, filteredWebGames, liveRooms, activeTab, language, t]);

  const heroGame = allDiscoverable[0] ?? null;
  const secondarySpotlights = allDiscoverable.slice(1, 5);

  const handleJoinTeamByCode = async () => {
    const cleanName = (teamPlayerNameInput || authUser?.username || '').trim();
    const cleanCode = teamInviteInput.trim().toUpperCase();
    if (cleanName.length < 2) {
      onToast?.('กรุณาใส่ชื่อผู้เล่นที่จะร่วมสร้างด้วย');
      return;
    }
    if (cleanCode.length < 4) {
      onToast?.('กรุณากรอกรหัสโปรเจกต์ที่เจ้าของโปรเจกต์สร้างไว้');
      return;
    }
    setTeamBusy(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch('/api/studio/team/join', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: cleanCode, username: cleanName }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        team?: TeamCreateConfig;
        project?: ProjectPackage | null;
        teamToken?: string;
        collaborator?: { id: string; username: string };
      };
      if (!res.ok || !data.ok || !data.team) {
        onToast?.(data.error || 'เข้าร่วมทีมไม่สำเร็จ');
        return;
      }
      setActiveTeamInfo(data.team);
      setTeamInviteInput('');
      const teamAuth =
        data.teamToken && data.collaborator
          ? {
              token: data.teamToken,
              userId: data.collaborator.id,
              username: data.collaborator.username,
              code: data.team.inviteCode,
            }
          : undefined;
      if (data.project && onOpenTeamProject) {
        onToast?.(`เข้าร่วมทีม "${data.team.leaderName}" สำเร็จ! กำลังเปิด Studio...`);
        onOpenTeamProject(data.project, data.team, teamAuth);
      } else {
        onToast?.(`เข้าร่วมทีมรหัส ${data.team.inviteCode} แล้ว (รอเจ้าของโปรเจกต์ส่งสแนปช็อต)`);
      }
    } catch {
      onToast?.('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ทีมได้');
    } finally {
      setTeamBusy(false);
    }
  };

  const handleGenerateTeamInvite = async (projectId: string, rotate = false) => {
    if (!authUser || !authToken) {
      onOpenAccount?.();
      onToast?.('กรุณาเข้าสู่ระบบก่อนสร้างรหัสโปรเจกต์สำหรับทีม');
      return;
    }
    setTeamBusy(true);
    try {
      const loaded = await loadProjectLocal(projectId);
      if (!loaded) {
        onToast?.('ไม่พบข้อมูลโปรเจกต์ในเครื่อง');
        return;
      }
      const res = await fetch('/api/studio/team/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          projectId: loaded.id,
          projectName: loaded.name,
          project: loaded,
          projectCode: rotate ? undefined : ownerProjectCodeInput.trim().toUpperCase() || undefined,
          allowedUsernames: ownerAllowedNamesInput.trim(),
          rotate,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; team?: TeamCreateConfig };
      if (!res.ok || !data.ok || !data.team) {
        onToast?.(data.error || 'สร้างรหัสทีมไม่สำเร็จ');
        return;
      }
      setActiveTeamInfo(data.team);
      setActiveTeamProjectId(loaded.id);
      setOwnerProjectCodeInput(data.team.inviteCode);
      onToast?.(`เปิด Team Create แล้ว · รหัสโปรเจกต์: ${data.team.inviteCode}`);
    } catch {
      onToast?.('เชื่อมต่อเซิร์ฟเวอร์ทีมไม่สำเร็จ');
    } finally {
      setTeamBusy(false);
    }
  };

  const handlePlayRecentEntry = (entry: RecentlyPlayedEntry) => {
    const starterMatch = starterGames.find((g) => g.id === entry.id);
    if (starterMatch) {
      onPlayStarter(starterMatch);
      return;
    }
    if (entry.source === 'local') {
      onPlayLocal(entry.id);
      return;
    }
    if (onPlayPublishedWeb) {
      onPlayPublishedWeb(entry.id);
      return;
    }
    onPlayLocal(entry.id);
  };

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
        <div className="min-h-12 sm:h-14 flex items-center justify-between gap-2 sm:gap-3 safe-px safe-pt py-1.5 sm:py-0">
          {/* Left: K Logo + KoraBox Wordmark + Wide Desktop Pill Tabs (xl+) */}
          <div className="flex items-center gap-3 xl:gap-4 min-w-0 flex-1 overflow-hidden">
            <button
              type="button"
              onClick={() => setActiveTab('for_you')}
              className="flex items-center gap-2 sm:gap-2.5 shrink-0 cursor-pointer"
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

            {/* Wide desktop inline navigation (xl+ prevents overlap on landscape phones & tablets) */}
            <nav className="hidden xl:flex items-center gap-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setActiveTab('for_you')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-[#141821] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Shirt className="w-3.5 h-3.5 text-[#00a2ff]" />
                  <span>{t('nav.avatar')}</span>
                </button>
              )}
              {onOpenAnimationsStudio && (
                <button
                  type="button"
                  onClick={onOpenAnimationsStudio}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-amber-200 hover:text-white hover:bg-[#141821] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Animations Studio"
                >
                  <Clapperboard className="w-3.5 h-3.5 text-[#f59e0b]" />
                  <span>Animations Studio</span>
                </button>
              )}
              {onOpenAdvanceModeling && (
                <button
                  type="button"
                  onClick={onOpenAdvanceModeling}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-sky-200 hover:text-white hover:bg-[#141821] border border-[#00a2ff]/35 hover:border-[#00a2ff]/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Advance Modeling & Rigging Studio"
                >
                  <Boxes className="w-3.5 h-3.5 text-[#00a2ff]" />
                  <span>Advance Modeling</span>
                </button>
              )}
              {onOpenFriends && (
                <button
                  type="button"
                  onClick={onOpenFriends}
                  className="relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-[#141821] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-[#ff2a3c]" />
                  <span>{t('nav.connect')}</span>
                  {friendRequests.length > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded bg-[#ff2a3c] text-[10px] font-bold text-white">
                      {friendRequests.length}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('mine')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'mine'
                    ? 'bg-white text-black'
                    : 'text-slate-300 hover:text-white hover:bg-[#141821]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t('nav.myGames')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('studio')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'studio'
                    ? 'bg-[#00a2ff] text-white'
                    : 'text-sky-300 hover:text-white hover:bg-[#141821]'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Studio Hub & Team</span>
              </button>
            </nav>
          </div>

          {/* Right: Search Toggle, Storage, Account, Language, Settings, Create Studio */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen((p) => !p)}
              className={`p-2 rounded-lg border transition-colors cursor-pointer shrink-0 ${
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
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#141821] hover:bg-[#1d2330] border border-[#202633] text-xs text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              title={t('nav.openFile')}
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#00a2ff]" />
              <span className="hidden 2xl:inline">{t('nav.openFile')}</span>
            </button>

            <div className="hidden lg:block shrink-0">
              <PWAInstallButton compact />
            </div>

            {onOpenAccount && (
              <button
                type="button"
                onClick={onOpenAccount}
                className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg bg-[#141821] hover:bg-[#1d2330] border border-[#202633] text-xs text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                title={t('nav.account')}
              >
                <User className="w-3.5 h-3.5 text-[#00a2ff]" />
                <span className="hidden sm:inline max-w-[78px] truncate">
                  {authUser ? authUser.username : t('nav.account')}
                </span>
              </button>
            )}

            <FullscreenButton onToast={onToast} />

            {onOpenLanguage && (
              <button
                type="button"
                onClick={onOpenLanguage}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#141821] hover:bg-[#1d2330] border border-[#202633] text-[11px] font-bold text-[#00a2ff] shrink-0 cursor-pointer"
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
                className="p-2 rounded-lg bg-[#141821] hover:bg-[#1d2330] border border-[#202633] text-slate-200 shrink-0 cursor-pointer"
                title={t('nav.settings')}
                aria-label={t('nav.settings')}
              >
                <Settings className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onCreateNew}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#00a2ff] to-[#ff2a3c] hover:brightness-110 text-xs font-bold text-white transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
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

        {/* Landscape phone / tablet secondary scrollable navigation strip (md to xl) */}
        <nav
          className="hidden md:flex xl:hidden items-center gap-1.5 safe-px py-1.5 border-t border-[#202633]/80 bg-[#0b0d12] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label="แถบนำทางหลัก"
        >
          <button
            type="button"
            onClick={() => setActiveTab('for_you')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-[#141821] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Shirt className="w-3.5 h-3.5 text-[#00a2ff]" />
              <span>{t('nav.avatar')}</span>
            </button>
          )}
          {onOpenAnimationsStudio && (
            <button
              type="button"
              onClick={onOpenAnimationsStudio}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold text-amber-200 hover:text-white hover:bg-[#141821] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Animations Studio"
            >
              <Clapperboard className="w-3.5 h-3.5 text-[#f59e0b]" />
              <span>Animations Studio</span>
            </button>
          )}
          {onOpenAdvanceModeling && (
            <button
              type="button"
              onClick={onOpenAdvanceModeling}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold text-sky-200 hover:text-white hover:bg-[#141821] border border-[#00a2ff]/35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Advance Modeling & Rigging Studio"
            >
              <Boxes className="w-3.5 h-3.5 text-[#00a2ff]" />
              <span>Advance Modeling</span>
            </button>
          )}
          {onOpenFriends && (
            <button
              type="button"
              onClick={onOpenFriends}
              className="relative flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-[#141821] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-[#ff2a3c]" />
              <span>{t('nav.connect')}</span>
              {friendRequests.length > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded bg-[#ff2a3c] text-[10px] font-bold text-white">
                  {friendRequests.length}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('mine')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'mine'
                ? 'bg-white text-black'
                : 'text-slate-300 hover:text-white hover:bg-[#141821]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('nav.myGames')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'studio'
                ? 'bg-[#00a2ff] text-white'
                : 'text-sky-300 hover:text-white hover:bg-[#141821]'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Studio Hub & Team</span>
          </button>
        </nav>

        {/* Mobile/Tablet 3-Tab Bar: For you / Charts / Studio Hub */}
        <div className="grid grid-cols-3 border-t border-b border-[#202633] bg-[#0d0f14] md:hidden">
          {[
            { id: 'for_you' as const, label: t('nav.forYou') },
            { id: 'charts' as const, label: t('nav.topCharts') },
            { id: 'studio' as const, label: 'Studio & Team' },
          ].map((tab) => {
            const active = activeTab === tab.id || (tab.id === 'for_you' && activeTab === 'mine');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-2.5 text-xs font-semibold text-center border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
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
          {/* STUDIO HUB & TEAM CREATE TAB */}
          {activeTab === 'studio' && (
            <div className="space-y-6">
              <section className="rounded-2xl bg-[#0d0f14] border border-[#202633] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <img
                    src={KORABOX_STUDIO_LOGO}
                    alt="KoraBox Studio"
                    className="w-12 h-12 rounded-xl object-cover bg-white border border-[#ff2a3c]/60 shrink-0"
                  />
                  <div>
                    <h1 className="text-lg sm:text-xl font-bold text-white">
                      KoraBox Studio Hub & Team Create
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-400 mt-1">
                      สร้างแมพใหม่จากเทมเพลตมาตรฐาน หรือเข้าร่วมทีมสร้างเกมแบบเรียลไทม์ด้วยรหัสเชิญ
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onCreateNew}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#00a2ff] to-[#ff2a3c] hover:brightness-110 text-xs font-bold text-white cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>สร้างแผนที่ว่าง (Blank Baseplate)</span>
                  </button>
                  {onOpenAnimationsStudio && (
                    <button
                      type="button"
                      onClick={onOpenAnimationsStudio}
                      className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#141821] hover:bg-[#1c2331] border border-amber-500/40 text-xs font-semibold text-amber-200 cursor-pointer"
                    >
                      <Clapperboard className="w-4 h-4 text-amber-400" />
                      <span>Animations Studio</span>
                    </button>
                  )}
                  {onOpenAdvanceModeling && (
                    <button
                      type="button"
                      onClick={onOpenAdvanceModeling}
                      className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#141821] hover:bg-[#1c2331] border border-[#00a2ff]/50 text-xs font-semibold text-sky-200 cursor-pointer"
                    >
                      <Boxes className="w-4 h-4 text-[#00a2ff]" />
                      <span>Advance Modeling & Rig</span>
                    </button>
                  )}
                </div>
              </section>

              {/* Team Create Join & Invite Panel */}
              <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-[#0d0f14] border border-[#202633] p-5 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <Users className="w-4 h-4 text-[#00a2ff]" />
                    <span>เข้าร่วมสตูดิโอแบบทีม (Team Create)</span>
                  </div>
                  <p className="text-xs text-slate-400">
                    ใส่ชื่อผู้เล่นที่จะร่วมสร้างด้วย และรหัสโปรเจกต์ที่เจ้าของโปรเจกต์สร้างไว้เพื่อเข้าสร้างแมพด้วยกันทันที
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={teamPlayerNameInput}
                      onChange={(e) => setTeamPlayerNameInput(e.target.value.slice(0, 24))}
                      placeholder="ชื่อผู้เล่นที่จะร่วมสร้าง"
                      className="bg-[#141821] border border-[#202633] focus:border-[#00a2ff] rounded-lg px-3 py-2 text-xs text-white outline-none"
                    />
                    <input
                      type="text"
                      value={teamInviteInput}
                      onChange={(e) => setTeamInviteInput(e.target.value.toUpperCase())}
                      placeholder="รหัสโปรเจกต์ (เช่น MAP2026)"
                      className="bg-[#141821] border border-[#202633] focus:border-[#00a2ff] rounded-lg px-3 py-2 text-xs font-mono-num text-white uppercase outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={teamBusy}
                    onClick={handleJoinTeamByCode}
                    className="w-full sm:w-auto px-4 py-2 rounded-lg bg-[#00a2ff] hover:bg-[#1ab0ff] disabled:opacity-50 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                  >
                    {teamBusy ? 'กำลังเข้า...' : 'เข้าร่วมสร้างในสตูดิโอ'}
                  </button>
                </div>

                <div className="rounded-2xl bg-[#0d0f14] border border-[#202633] p-5 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <KeyRound className="w-4 h-4 text-[#ff2a3c]" />
                    <span>กำหนดผู้ร่วมสร้าง & รหัสโปรเจกต์ (เจ้าของโปรเจกต์)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={ownerAllowedNamesInput}
                      onChange={(e) => setOwnerAllowedNamesInput(e.target.value)}
                      placeholder="ชื่อผู้เล่นที่จะสร้างด้วย (คั่นด้วย , )"
                      className="bg-[#141821] border border-[#202633] focus:border-[#00a2ff] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                    />
                    <input
                      type="text"
                      value={ownerProjectCodeInput}
                      onChange={(e) => setOwnerProjectCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16))}
                      placeholder="ตั้งรหัสโปรเจกต์ (ว่าง=สุ่มอัตโนมัติ)"
                      className="bg-[#141821] border border-[#202633] focus:border-[#00a2ff] rounded-lg px-3 py-1.5 text-xs font-mono-num text-white uppercase outline-none"
                    />
                  </div>
                  {myCreatedGames.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      ยังไม่มีเกมของคุณ กดสร้างแผนที่ใหม่ก่อนเพื่อเปิดใช้งานทีมสตูดิโอ
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                      {myCreatedGames.map((proj) => (
                        <div
                          key={proj.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#141821] border border-[#202633]"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">{proj.name}</div>
                            <div className="text-[10px] text-slate-400">
                              {proj.objectCount} ชิ้นส่วน · สูงสุด {proj.maxPlayersPerServer ?? 12} คน
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={teamBusy}
                              onClick={() => handleGenerateTeamInvite(proj.id, false)}
                              className="px-2.5 py-1.5 rounded-md bg-[#00a2ff]/20 hover:bg-[#00a2ff]/30 border border-[#00a2ff]/40 text-[11px] font-semibold text-sky-200 cursor-pointer whitespace-nowrap"
                            >
                              ตั้งค่า & เปิดทีม
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditLocal(proj.id)}
                              className="px-2.5 py-1.5 rounded-md bg-[#202633] hover:bg-[#2a3242] text-[11px] text-slate-200 cursor-pointer whitespace-nowrap"
                            >
                              Studio
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeTeamInfo && (
                    <div className="rounded-xl bg-[#11151d] border border-[#00a2ff]/40 p-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="text-[11px] text-slate-400">
                          รหัสโปรเจกต์ (เจ้าของ: {activeTeamInfo.leaderName})
                          {activeTeamInfo.allowedUsernames && activeTeamInfo.allowedUsernames.length > 0 && (
                            <span className="ml-1.5 text-sky-300">
                              · ผู้ร่วมสร้าง: {activeTeamInfo.allowedUsernames.join(', ')}
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-mono-num font-bold tracking-wider text-sky-300">
                          {activeTeamInfo.inviteCode}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard?.writeText(activeTeamInfo.inviteCode);
                              onToast?.(`คัดลอกรหัสโปรเจกต์ ${activeTeamInfo.inviteCode} แล้ว`);
                            } catch {
                              onToast?.(`รหัสโปรเจกต์: ${activeTeamInfo.inviteCode}`);
                            }
                          }}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#00a2ff] hover:bg-[#1ab0ff] text-[11px] font-semibold text-white cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>คัดลอก</span>
                        </button>
                        {activeTeamInfo.leaderId === (authUser?.id || creator.id) && activeTeamProjectId && (
                          <button
                            type="button"
                            disabled={teamBusy}
                            onClick={() => handleGenerateTeamInvite(activeTeamProjectId, true)}
                            title="สุ่มรหัสโปรเจกต์ใหม่"
                            className="p-1.5 rounded-md bg-[#141821] hover:bg-[#1c2331] border border-[#202633] text-slate-300 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Studio Starter Templates Gallery */}
              <section className="space-y-3">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#00a2ff]" />
                  <span>แม่แบบสำหรับสร้างเกมใหม่ (Starter Templates)</span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {starterGames.map((tpl) => {
                    const displayTitle = localizeGameTitle(tpl.id, tpl.name, language);
                    const displayDesc = localizeGameDescription(
                      tpl.id,
                      tpl.description || t('lobby.officialDesc'),
                      language
                    );
                    return (
                      <div
                        key={tpl.id}
                        className="rounded-xl bg-[#0d0f14] border border-[#202633] overflow-hidden flex flex-col"
                      >
                        <div className="aspect-[16/9] bg-black overflow-hidden">
                          <img
                            src={tpl.thumbnail || THUMB_BLANK}
                            alt={displayTitle}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                          <div>
                            <div className="text-sm font-bold text-white truncate">{displayTitle}</div>
                            <p className="text-[11px] text-slate-400 line-clamp-2 mt-1">{displayDesc}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onCreateFromTemplate ? onCreateFromTemplate(tpl) : onCreateNew()
                            }
                            className="w-full py-2 px-3 rounded-lg bg-[#141821] hover:bg-[#00a2ff] border border-[#00a2ff]/40 text-xs font-semibold text-white transition-colors cursor-pointer"
                          >
                            ใช้แม่แบบนี้สร้างเกมของฉัน
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* 1) Friends / Connections Circle Row */}
          {activeTab !== 'mine' && activeTab !== 'studio' && (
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

                {/* Real Friend Circles */}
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

          {/* 2) Featured Hero + 2-col Grid (For You / Charts) */}
          {activeTab !== 'mine' && activeTab !== 'studio' && heroGame && (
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

                {/* Secondary 2-column Pair Grid */}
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

          {/* 3A) SEPARATE ROW: Recently Played Games (เล่นล่าสุด) */}
          {activeTab !== 'mine' && activeTab !== 'studio' && recentPlayedFiltered.length > 0 && (
            <GameShelfRow
              title="เล่นล่าสุด (Recently Played)"
              icon={<Clock className="w-4 h-4 text-emerald-400 shrink-0" />}
              count={recentPlayedFiltered.length}
            >
              {recentPlayedFiltered.map((entry) => (
                <SquareGameTile
                  key={`recent_${entry.id}`}
                  name={localizeGameTitle(entry.id, entry.name, language)}
                  thumbnail={entry.thumbnail || THUMB_BLANK}
                  playerCount={getPlayerCount(entry.id)}
                  totalVisits={getTotalVisits(entry.id)}
                  subtitle={entry.ownerName}
                  onClick={() => handlePlayRecentEntry(entry)}
                />
              ))}
            </GameShelfRow>
          )}

          {/* 3B) SEPARATE ROW: My Created Games (เกมที่ฉันสร้าง) */}
          {activeTab !== 'studio' && (
            <GameShelfRow
              title={activeTab === 'mine' ? t('nav.myGames') : 'เกมที่ฉันสร้าง (My Created Games)'}
              icon={
                <img
                  src={KORABOX_STUDIO_LOGO}
                  alt=""
                  className="w-5 h-5 rounded object-cover bg-white shrink-0"
                />
              }
              count={myCreatedGames.length}
            >
              {/* Create New Studio Square Tile */}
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

              {myCreatedGames.map((item) => {
                const displayTitle = localizeGameTitle(item.id, item.name, language);
                const serverMatch = webGames.find((wg) => wg.id === item.id);
                const effectiveAccess: ExperienceAccess = serverMatch?.access || item.access || 'private';
                return (
                  <SquareGameTile
                    key={item.id}
                    name={displayTitle}
                    thumbnail={item.thumbnail || THUMB_BLANK}
                    playerCount={getPlayerCount(item.id)}
                    totalVisits={getTotalVisits(item.id, serverMatch?.totalVisits)}
                    isPrivateBadge={effectiveAccess === 'private'}
                    onClick={() =>
                      setSelectedDetail({
                        kind: 'local',
                        id: item.id,
                        name: displayTitle,
                        description: t('lobby.localOwnedDesc'),
                        ownerName: item.ownerName || creator.name,
                        thumbnail: item.thumbnail || THUMB_BLANK,
                        maxPlayers:
                          liveRooms.get(item.id)?.maxPlayers ?? item.maxPlayersPerServer ?? 12,
                        owned: true,
                        access: effectiveAccess,
                        isReleased: true,
                        raw: item,
                      })
                    }
                  />
                );
              })}
            </GameShelfRow>
          )}

          {/* 4A) NEW CATEGORY: เกมมาแรง (Trending Player-Created Games) */}
          {activeTab !== 'mine' && activeTab !== 'studio' && onPlayPublishedWeb && (
            <GameShelfRow
              title="เกมมาแรง"
              icon={<Flame className="w-4 h-4 text-[#ff2a3c] shrink-0" />}
              count={trendingPlayerGames.length}
            >
              {trendingPlayerGames.length === 0 ? (
                <div className="w-full rounded-xl bg-[#0d0f14] border border-[#202633] px-4 py-5 text-xs text-slate-400">
                  ยังไม่มีเกมจากผู้เล่นที่เปิดเป็นสาธารณะ — สร้างเกมใน KoraBox Studio แล้วกดเปลี่ยนเป็นสาธารณะ (Public) เพื่อติดอันดับเกมมาแรง
                </div>
              ) : (
                trendingPlayerGames.map((g) => {
                  const displayTitle = localizeGameTitle(g.id, g.name, language);
                  const displayDesc = localizeGameDescription(
                    g.id,
                    g.description || t('lobby.webDesc'),
                    language
                  );
                  const owned = checkOwned(g.ownerId);
                  const released = g.isReleased !== false;
                  const lockedText = !released && !owned ? formatReleaseCountdown(g.releaseAt) : null;
                  return (
                    <SquareGameTile
                      key={`trending_${g.id}`}
                      name={displayTitle}
                      thumbnail={g.thumbnail || THUMB_BLANK}
                      playerCount={getPlayerCount(g.id)}
                      totalVisits={getTotalVisits(g.id, g.totalVisits)}
                      subtitle={g.ownerName}
                      isPrivateBadge={g.access === 'private'}
                      lockedReleaseText={lockedText}
                      onClick={() =>
                        setSelectedDetail({
                          kind: 'web',
                          id: g.id,
                          name: displayTitle,
                          description: displayDesc,
                          ownerName: g.ownerName || 'KoraBox Creator',
                          thumbnail: g.thumbnail || THUMB_BLANK,
                          maxPlayers: liveRooms.get(g.id)?.maxPlayers ?? g.maxPlayersPerServer ?? 12,
                          owned,
                          access: g.access || 'private',
                          isReleased: released,
                          releaseAt: g.releaseAt,
                          raw: g,
                        })
                      }
                    />
                  );
                })
              )}
            </GameShelfRow>
          )}

          {/* 4B) NEW CATEGORY: เกมใหม่ (Newly Published Games by Other Players & Us) */}
          {activeTab !== 'mine' && activeTab !== 'studio' && onPlayPublishedWeb && (
            <GameShelfRow
              title="เกมใหม่"
              icon={<Sparkles className="w-4 h-4 text-[#00a2ff] shrink-0" />}
              count={newPlayerGames.length}
            >
              {newPlayerGames.length === 0 ? (
                <div className="w-full rounded-xl bg-[#0d0f14] border border-[#202633] px-4 py-5 text-xs text-slate-400">
                  ยังไม่มีเกมอัปโหลดใหม่บนเว็บ — เมื่อผู้เล่นหรือคุณอัปโหลดเกมและเปิดเป็นสาธารณะ เกมจะแสดงที่นี่ทันที
                </div>
              ) : (
                newPlayerGames.map((g) => {
                  const displayTitle = localizeGameTitle(g.id, g.name, language);
                  const displayDesc = localizeGameDescription(
                    g.id,
                    g.description || t('lobby.webDesc'),
                    language
                  );
                  const owned = checkOwned(g.ownerId);
                  const released = g.isReleased !== false;
                  const lockedText = !released && !owned ? formatReleaseCountdown(g.releaseAt) : null;
                  return (
                    <SquareGameTile
                      key={`new_${g.id}`}
                      name={displayTitle}
                      thumbnail={g.thumbnail || THUMB_BLANK}
                      playerCount={getPlayerCount(g.id)}
                      totalVisits={getTotalVisits(g.id, g.totalVisits)}
                      subtitle={g.ownerName}
                      isPrivateBadge={g.access === 'private'}
                      lockedReleaseText={lockedText}
                      onClick={() =>
                        setSelectedDetail({
                          kind: 'web',
                          id: g.id,
                          name: displayTitle,
                          description: displayDesc,
                          ownerName: g.ownerName || 'KoraBox Creator',
                          thumbnail: g.thumbnail || THUMB_BLANK,
                          maxPlayers: liveRooms.get(g.id)?.maxPlayers ?? g.maxPlayersPerServer ?? 12,
                          owned,
                          access: g.access || 'private',
                          isReleased: released,
                          releaseAt: g.releaseAt,
                          raw: g,
                        })
                      }
                    />
                  );
                })
              )}
            </GameShelfRow>
          )}

          {/* 5) Horizontal Square Shelf: Official & Template Experiences */}
          {activeTab !== 'mine' && activeTab !== 'studio' && (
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
                    totalVisits={getTotalVisits(game.id)}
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
                        access: 'public',
                        isReleased: true,
                        raw: game,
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
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300 font-mono-num">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-[#ff2a3c]" />
                        <span>{getPlayerCount(selectedDetail.id)} {t('lobby.playingNow')}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-sky-200">
                        <Eye className="w-4 h-4 text-[#00a2ff]" />
                        <span>ยอดผู้เข้าชมสะสม {getTotalVisits(selectedDetail.id).toLocaleString()} บัญชี</span>
                      </span>
                      <span className="text-slate-500">
                        Max {selectedDetail.maxPlayers}
                      </span>
                    </div>
                    {selectedDetail.owned && (
                      <div className="flex items-center gap-2 text-[11px] font-semibold">
                        <span
                          className={
                            selectedDetail.access === 'public'
                              ? 'text-emerald-300'
                              : selectedDetail.access === 'friends'
                              ? 'text-amber-300'
                              : 'text-amber-200'
                          }
                        >
                          สถานะ: {selectedDetail.access === 'public' ? 'สาธารณะ (ทุกคนเห็นและเล่นได้)' : selectedDetail.access === 'friends' ? 'เฉพาะคนที่มีลิงก์' : 'ส่วนตัว (Private · ยังไม่เปิดให้คนอื่นเล่น)'}
                        </span>
                      </div>
                    )}
                    <p className="text-xs sm:text-sm text-slate-400 leading-relaxed pt-1">
                      {selectedDetail.description}
                    </p>
                  </div>

                  {/* Primary Play Button + Scheduled Countdown Lock + Owner Studio Actions */}
                  <div className="space-y-2.5 pt-2">
                    {selectedDetail.kind === 'web' && !selectedDetail.isReleased && !selectedDetail.owned ? (
                      <div className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-bold">
                        <Clock className="w-4 h-4 shrink-0" />
                        <span>
                          ยังไม่ถึงเวลาเปิดให้เล่น ({formatReleaseCountdown(selectedDetail.releaseAt)})
                        </span>
                      </div>
                    ) : (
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
                    )}

                    {selectedDetail.owned ? (
                      <div className="space-y-2">
                        {onToggleGameAccess && (
                          <button
                            type="button"
                            disabled={accessBusyId === selectedDetail.id}
                            onClick={async () => {
                              const targetId = selectedDetail.id;
                              const nextAccess: ExperienceAccess =
                                selectedDetail.access === 'public' ? 'private' : 'public';
                              setAccessBusyId(targetId);
                              try {
                                const ok = await onToggleGameAccess(targetId, nextAccess);
                                if (ok !== false) {
                                  setSelectedDetail((prev) =>
                                    prev && prev.id === targetId ? { ...prev, access: nextAccess } : prev
                                  );
                                  loadLobbyDataRef.current?.();
                                }
                              } finally {
                                setAccessBusyId(null);
                              }
                            }}
                            className={`w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors ${
                              selectedDetail.access === 'public'
                                ? 'bg-[#141821] hover:bg-[#1d2230] border-amber-500/50 text-amber-200'
                                : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white'
                            }`}
                          >
                            {selectedDetail.access === 'public' ? (
                              <>
                                <Lock className="w-3.5 h-3.5" />
                                <span>
                                  {accessBusyId === selectedDetail.id
                                    ? 'กำลังอัปเดต...'
                                    : 'เปลี่ยนกลับเป็นส่วนตัว (Private)'}
                                </span>
                              </>
                            ) : (
                              <>
                                <Globe className="w-3.5 h-3.5" />
                                <span>
                                  {accessBusyId === selectedDetail.id
                                    ? 'กำลังเปิดสาธารณะ...'
                                    : 'เปิดให้คนอื่นเล่น (Public)'}
                                </span>
                              </>
                            )}
                          </button>
                        )}
                        {selectedDetail.kind === 'local' && (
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
                        )}
                      </div>
                    ) : null}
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
