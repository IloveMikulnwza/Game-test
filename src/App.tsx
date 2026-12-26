import {
  AlignCenterHorizontal,
  Anchor,
  ArrowDownToLine,
  Blend,
  Bot,
  Box,
  Boxes,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Circle,
  Clapperboard,
  Code2,
  Combine,
  Cone,
  Copy,
  Crosshair,
  Cylinder,
  Donut,
  Flag,
  FlipHorizontal2,
  FolderTree,
  Gauge,
  Gem,
  Globe,
  Grid,
  Heart,
  Home,
  Landmark,
  Layers,
  LayoutTemplate,
  Lightbulb,
  Lock,
  Maximize2,
  Move,
  Package,
  PanelLeft,
  PanelRight,
  Play,
  Redo2,
  RefreshCw,
  RotateCw,
  Save,
  Scissors,
  Settings,
  Shield,
  Shirt,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Split,
  Sun,
  Terminal,
  Trash2,
  Trees,
  Triangle,
  Undo2,
  Upload,
  User,
  Users,
  Volume2,
  VolumeX,
  Waves,
  Workflow,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountSettingsModal } from './components/AccountSettingsModal.tsx';
import { AdvanceModelingStudio } from './components/AdvanceModelingStudio.tsx';
import { AnimationsStudio } from './components/AnimationsStudio.tsx';
import { AssetsPanel } from './components/AssetsPanel.tsx';
import { ChatDrawer } from './components/ChatDrawer.tsx';
import { CodeEditor } from './components/CodeEditor.tsx';
import { ContextMenu } from './components/ContextMenu.tsx';
import { EngineViewport, type EngineViewportHandle } from './components/EngineViewport.tsx';
const KORABOX_STUDIO_LOGO = './assets/aistudio/1798017416392_cbd91e6c.jpg';
import { ExplorerPanel } from './components/ExplorerPanel.tsx';
import { FullscreenButton } from './components/FullscreenButton.tsx';
import { GameLobby } from './components/GameLobby.tsx';
import { GuiDesigner } from './components/GuiDesigner.tsx';
import { InspectorPanel } from './components/InspectorPanel.tsx';
import { LoadingOverlay, type LoadingStages } from './components/LoadingOverlay.tsx';
import { NodeEditor } from './components/NodeEditor.tsx';
import { NumericSlider } from './components/NumericSlider.tsx';
import { PlayGuiOverlay } from './components/PlayGuiOverlay.tsx';
import { SaveCloudModal } from './components/SaveCloudModal.tsx';
import { StudioAIPanel } from './components/StudioAIPanel.tsx';
import { StudioToolbox } from './components/StudioToolbox.tsx';
import { SystemsSettingsPanel } from './components/SystemsSettingsPanel.tsx';
import { WardrobeModal } from './components/WardrobeModal.tsx';
import { LeaderboardWidget } from './components/LeaderboardWidget.tsx';
import { FriendsModal } from './components/FriendsModal.tsx';
import { PlayerProfileModal } from './components/PlayerProfileModal.tsx';
import { parseAnimationImportJson } from './storage/animationStore.ts';

import { resolveSoundByInput, resolveTextureByInput } from './engine/assetIds.ts';
import { buildSignedPackage, createId, deepClone, validateProjectPackage } from './engine/coreKernel.ts';
import { createCsgCombinedObject, isCsgSupportedObject, separateCsgObject } from './engine/csgUtils.ts';
import {
  loadLocalEquippedOutfit,
  sanitizeOutfitClient,
  saveLocalEquippedOutfit,
  saveStudioOutfitModel,
  sceneObjectsToOutfitParts,
} from './engine/outfitCatalog.ts';
import { CreatorLogicSandbox } from './engine/sandbox.ts';
import { soundEngine } from './engine/soundEngine.ts';
import {
  createBlankBaseplateProject,
  getStarterCatalog,
} from './engine/templates.ts';
import {
  deriveGraphicsProfile,
  resolvePlayerShadowSharpness,
  type AccountSettings,
  type AppLanguage,
  type AppViewMode,
  type AuthUser,
  type AvatarOutfitConfig,
  type ChatMessage,
  type Custom3DPieceConfig,
  type DecalFace,
  type ExperienceAccess,
  type GizmoMode,
  type GuiElement,
  type InventoryItem,
  type LanguageMode,
  type OutfitAttachBone,
  type OutputLogEntry,
  type PartDecalConfig,
  type PartEffectType,
  type PlayerTransformPacket,
  type ProjectPackage,
  type RenderStats,
  type SceneObject,
  type SceneObjectType,
  type StudioCameraPacket,
  type StudioCollaboratorState,
  type StudioRibbonTab,
  type TeamCreateConfig,
  type WorkspaceMode,
  type LeaderboardEntry,
  type FriendRecord,
  type FriendRequest,
  type RemotePlayerState,
  type Vec3,
} from './engine/types.ts';
import { I18nProvider } from './i18n/I18nContext.tsx';
import {
  detectLocalCountryAndLanguage,
  LANGUAGE_OPTIONS,
  localizeGameTitle,
  mapCountryToLanguage,
  translate,
  type TranslationKey,
} from './i18n/translations.ts';
import { cacheGamePayload, getCachedGame } from './storage/gameCache.ts';
import {
  cloneProjectAsOwned,
  getLocalCreatorIdentity,
  isProjectOwnedBy,
  loadAuthToken,
  loadCameraSensitivity,
  loadRecentlyPlayedGames,
  recordRecentlyPlayedGame,
  saveAuthToken,
  saveCameraSensitivity,
  upsertSavedAccount,
  type RecentlyPlayedEntry,
} from './storage/identity.ts';
import {
  decodeProjectFromShareHash,
  encodeProjectForShareHash,
  exportProjectToFile,
  exportStandaloneHtmlBundle,
  listLocalProjects,
  loadProjectLocal,
  saveProjectLocal,
  type LocalProjectSummary,
} from './storage/localStore.ts';

const INITIAL_STATS: RenderStats = {
  fps: 60,
  drawCalls: 0,
  triangles: 0,
  objectCount: 0,
  instancedCount: 0,
  isSoftwareGl: false,
  activeQuality: 'medium',
  viewDistance: 275,
  pixelScale: 1.4,
  bakedLightsCount: 0,
};

const INITIAL_LOADING_STAGES: LoadingStages = {
  dataVerified: false,
  sceneReady: false,
  sandboxReady: false,
  chatReady: false,
};

function createDefaultObject(type: SceneObjectType, count: number): SceneObject {
  const offset = ((count % 5) - 2) * 2.2;
  const base: SceneObject = {
    id: createId(type),
    name: `${type.charAt(0).toUpperCase() + type.slice(1)}_${count + 1}`,
    type,
    position: [offset, type === 'prop_tree' || type === 'spawn' ? 0 : 1.5, 0],
    rotation: [0, 0, 0],
    scale:
      type === 'prop_tree'
        ? [1, 1, 1]
        : type === 'spawn'
        ? [4, 0.35, 4]
        : type === 'collectible'
        ? [1, 1, 1]
        : [2, 2, 2],
    material: { color: '#64748b', roughness: 0.5, metalness: 0.12, opacity: 1 },
    anchored: true,
    collidable: type !== 'collectible' && type !== 'light',
    visible: true,
    locked: false,
  };

  if (type === 'spawn') {
    base.material.color = '#2563eb';
    base.triggerTag = 'spawn';
  } else if (type === 'trigger') {
    base.scale = [3, 0.3, 3];
    base.position = [offset, 0.15, 0];
    base.material.color = '#0ea5e9';
    base.material.emissive = '#0284c7';
    base.material.emissiveIntensity = 0.5;
    base.triggerTag = 'boost_pad';
  } else if (type === 'collectible') {
    base.material.color = '#f59e0b';
    base.material.metalness = 0.8;
    base.material.roughness = 0.2;
    base.triggerTag = 'coin';
    base.itemName = 'เหรียญทอง';
    base.itemColor = '#f59e0b';
  } else if (type === 'prop_tree') {
    base.material.color = '#2f6f4e';
    base.material.roughness = 0.85;
  } else if (type === 'light') {
    base.position = [offset, 5, 0];
    base.scale = [1, 1, 1];
    base.collidable = false;
    base.castShadow = false;
    base.lightKind = 'point';
    base.lightIntensity = 28;
    base.lightRange = 32;
    base.lightDecay = 1.5;
    base.lightCastShadow = true;
    base.material.color = '#fff4d2';
  } else if (type === 'sphere') {
    base.material.color = '#3b82f6';
  } else if (type === 'cylinder') {
    base.material.color = '#10b981';
  } else if (type === 'wedge') {
    base.material.color = '#94a3b8';
  } else if (type === 'corner_wedge') {
    base.scale = [3, 2, 3];
    base.material.color = '#64748b';
  } else if (type === 'cone') {
    base.scale = [2.5, 3, 2.5];
    base.material.color = '#f59e0b';
  } else if (type === 'torus') {
    base.scale = [3.2, 3.2, 1.4];
    base.material.color = '#06b6d4';
  } else if (type === 'arch') {
    base.position = [offset, 2.5, 0];
    base.scale = [6, 5, 2];
    base.material.color = '#64748b';
  } else if (type === 'stairs') {
    base.position = [offset, 1.2, 0];
    base.scale = [4.5, 2.4, 3.2];
    base.material.color = '#475569';
  } else if (type === 'truss') {
    base.position = [offset, 4, 0];
    base.scale = [1.8, 8, 1.8];
    base.material.color = '#64748b';
    base.material.roughness = 0.35;
    base.material.metalness = 0.72;
  } else if (type === 'water') {
    base.name = `Water_${count + 1}`;
    base.position = [offset, 2, 0];
    base.scale = [12, 4, 12];
    base.isWater = true;
    base.waterWaveStrength = 0.6;
    base.waterWaveSpeed = 1.0;
    base.waterDeepColor = '#0369a1';
    base.material.color = '#0ea5e9';
    base.material.roughness = 0.08;
    base.material.metalness = 0.05;
    base.material.opacity = 0.62;
    base.collidable = false;
    base.castShadow = false;
  }

  return base;
}

export default function App() {
  const creator = useMemo(() => getLocalCreatorIdentity(), []);
  const starterGames = useMemo(() => getStarterCatalog(), []);

  const [appView, setAppView] = useState<AppViewMode>(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname.toLowerCase();
      const params = new URLSearchParams(window.location.search);
      if (path.endsWith('/animations-studio') || params.get('view') === 'animations-studio') {
        return 'animations-studio';
      }
      if (path.endsWith('/advance-modeling') || params.get('view') === 'advance-modeling') {
        return 'advance-modeling';
      }
    }
    return 'lobby';
  });
  const [animReturnTarget, setAnimReturnTarget] = useState<'lobby' | 'editor'>('lobby');
  const [modelingReturnTarget, setModelingReturnTarget] = useState<'lobby' | 'editor'>('lobby');
  const [playSessionKey, setPlaySessionKey] = useState(0);
  const [localProjects, setLocalProjects] = useState<LocalProjectSummary[]>([]);

  const [project, setProject] = useState<ProjectPackage>(() => starterGames[0]);
  const [mode, setMode] = useState<WorkspaceMode>('scene');
  const [ribbonTab, setRibbonTab] = useState<StudioRibbonTab>('home');
  const [leftDockTab, setLeftDockTab] = useState<'explorer' | 'toolbox' | 'assets'>('explorer');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [transformSpace, setTransformSpace] = useState<'world' | 'local'>('world');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapStep, setSnapStep] = useState<number>(0.5);
  const [rotateSnapDeg, setRotateSnapDeg] = useState<number>(15);
  const [showLeftDock, setShowLeftDock] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [showOutput, setShowOutput] = useState(false);

  // Edge-resizable docked panels (persisted in localStorage)
  const [leftDockWidth, setLeftDockWidth] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('korabox_left_dock_w'));
      return Number.isFinite(v) && v >= 180 && v <= 520 ? v : 244;
    } catch {
      return 244;
    }
  });
  const [rightDockWidth, setRightDockWidth] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('korabox_right_dock_w'));
      return Number.isFinite(v) && v >= 200 && v <= 540 ? v : 272;
    } catch {
      return 272;
    }
  });
  const [leftDockHeightPct, setLeftDockHeightPct] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('korabox_left_dock_h'));
      return Number.isFinite(v) && v >= 16 && v <= 50 ? v : 26;
    } catch {
      return 26;
    }
  });
  const [rightDockHeightPct, setRightDockHeightPct] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('korabox_right_dock_h'));
      return Number.isFinite(v) && v >= 16 && v <= 50 ? v : 26;
    } catch {
      return 26;
    }
  });
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [resizingDock, setResizingDock] = useState<'left-x' | 'right-x' | 'left-y' | 'right-y' | null>(null);
  const dockResizeStartRef = useRef<{ pos: number; size: number }>({ pos: 0, size: 0 });

  useEffect(() => {
    const onResize = () => setIsDesktopViewport(window.innerWidth >= 768);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  useEffect(() => {
    if (!resizingDock) return;
    const onMove = (e: PointerEvent) => {
      const { pos, size } = dockResizeStartRef.current;
      if (resizingDock === 'left-x') {
        const next = Math.max(180, Math.min(Math.min(520, window.innerWidth * 0.45), size + (e.clientX - pos)));
        setLeftDockWidth(Math.round(next));
      } else if (resizingDock === 'right-x') {
        const next = Math.max(200, Math.min(Math.min(540, window.innerWidth * 0.48), size - (e.clientX - pos)));
        setRightDockWidth(Math.round(next));
      } else if (resizingDock === 'left-y') {
        const deltaPct = ((e.clientY - pos) / Math.max(300, window.innerHeight)) * 100;
        setLeftDockHeightPct(Math.round(Math.max(16, Math.min(50, size + deltaPct))));
      } else if (resizingDock === 'right-y') {
        const deltaPct = ((e.clientY - pos) / Math.max(300, window.innerHeight)) * 100;
        setRightDockHeightPct(Math.round(Math.max(16, Math.min(50, size - deltaPct))));
      }
    };
    const onUp = () => {
      setResizingDock(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [resizingDock]);

  useEffect(() => {
    try {
      localStorage.setItem('korabox_left_dock_w', String(leftDockWidth));
      localStorage.setItem('korabox_right_dock_w', String(rightDockWidth));
      localStorage.setItem('korabox_left_dock_h', String(leftDockHeightPct));
      localStorage.setItem('korabox_right_dock_h', String(rightDockHeightPct));
    } catch {
      // ignore storage errors
    }
  }, [leftDockWidth, rightDockWidth, leftDockHeightPct, rightDockHeightPct]);
  const [commandInput, setCommandInput] = useState('');
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showQuickSettings, setShowQuickSettings] = useState(false);
  const [chatOpen, setChatOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [renderStats, setRenderStats] = useState<RenderStats>(INITIAL_STATS);
  const [outputLogs, setOutputLogs] = useState<OutputLogEntry[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [activeSlot, setActiveSlot] = useState<number | null>(null);
  const [equippedSlot, setEquippedSlot] = useState<number | null>(null);
  const [pendingChatAnnounce, setPendingChatAnnounce] = useState<{ id: number; text: string } | null>(null);
  const [dirtySaveState, setDirtySaveState] = useState<'saved' | 'saving'>('saved');
  const [cameraSensitivity, setCameraSensitivity] = useState<number>(() => loadCameraSensitivity());
  const [duplicateInPlace, setDuplicateInPlace] = useState<boolean>(() => {
    try {
      return localStorage.getItem('korabox_dup_in_place') !== '0';
    } catch {
      return true;
    }
  });

  // Account & Out-of-Game Settings (the signed session token is saved so sign-in survives reloads)
  const localGeo = useMemo(() => detectLocalCountryAndLanguage(), []);
  const [detectedCountry, setDetectedCountry] = useState<string | null>(localGeo.countryCode);
  const [languageMode, setLanguageMode] = useState<LanguageMode>(() => {
    try {
      return localStorage.getItem('korabox_lang_mode') === 'manual' ? 'manual' : 'auto';
    } catch {
      return 'auto';
    }
  });
  const [language, setLanguage] = useState<AppLanguage>(() => {
    try {
      const savedMode = localStorage.getItem('korabox_lang_mode');
      const savedLang = localStorage.getItem('korabox_lang') as AppLanguage | null;
      if (
        savedMode === 'manual' &&
        savedLang &&
        LANGUAGE_OPTIONS.some((o) => o.code === savedLang)
      ) {
        return savedLang;
      }
    } catch {
      // ignore storage errors
    }
    return localGeo.language;
  });
  const t = useCallback((key: TranslationKey) => translate(language, key), [language]);

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [teamSession, setTeamSession] = useState<{
    token: string;
    userId: string;
    username: string;
    code: string;
  } | null>(null);
  const teamSessionRef = useRef<{
    token: string;
    userId: string;
    username: string;
    code: string;
  } | null>(null);
  const [showTeamSetupModal, setShowTeamSetupModal] = useState(false);
  const [teamCodeDraft, setTeamCodeDraft] = useState('');
  const [teamAllowedNamesDraft, setTeamAllowedNamesDraft] = useState('');
  const [teamSetupBusy, setTeamSetupBusy] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalTab, setAccountModalTab] = useState<'account' | 'settings' | 'language' | 'install'>('account');
  const [accountSettings, setAccountSettings] = useState<AccountSettings>(() => {
    let savedFocus = true;
    let savedMaxFps = false;
    let savedPlayerShadowSharpness = 0;
    try {
      const f = localStorage.getItem('korabox_focus_sharpness');
      if (f === '0') savedFocus = false;
      const m = localStorage.getItem('korabox_max_fps');
      if (m === '1') savedMaxFps = true;
      const ps = Number(localStorage.getItem('korabox_player_shadow_sharpness'));
      if (Number.isFinite(ps) && ps >= 0 && ps <= 3) savedPlayerShadowSharpness = ps;
    } catch {
      // ignore storage errors
    }
    return {
      graphicsLevel: 6,
      cameraSensitivity: loadCameraSensitivity(),
      showSpeechBubbles: true,
      showOtherPlayers: true,
      defaultScriptLanguage: 'hybrid',
      language,
      languageMode,
      focusSharpnessEnabled: savedFocus,
      maxFpsMode: savedMaxFps,
      playerShadowSharpness: savedPlayerShadowSharpness,
    };
  });
  const [playerHealth, setPlayerHealth] = useState<number>(100);
  const [guiBonusScore, setGuiBonusScore] = useState<number>(0);
  const [cacheStatusKey, setCacheStatusKey] = useState<TranslationKey>('play.preparing');
  const [equippedOutfit, setEquippedOutfit] = useState<AvatarOutfitConfig>(() =>
    loadLocalEquippedOutfit()
  );
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const importAnimInputRef = useRef<HTMLInputElement | null>(null);
  const [publishingWeb, setPublishingWeb] = useState(false);
  const [webShareUrl, setWebShareUrl] = useState<string | null>(null);
  const [recentlyPlayed, setRecentlyPlayed] = useState<RecentlyPlayedEntry[]>(() =>
    loadRecentlyPlayedGames()
  );
  const [clipboardObject, setClipboardObject] = useState<SceneObject | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    objectId: string | null;
    x: number;
    y: number;
  } | null>(null);
  const [studioCollaborators, setStudioCollaborators] = useState<StudioCollaboratorState[]>([]);
  const [localStudioClientId, setLocalStudioClientId] = useState<string | null>(null);
  const studioWsRef = useRef<WebSocket | null>(null);
  const isApplyingRemotePatchRef = useRef(false);
  const teamPatchTimerRef = useRef<number | null>(null);

  // Leaderboard & Friends State
  const [showLeaderboard, setShowLeaderboard] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [selectedProfilePlayer, setSelectedProfilePlayer] = useState<LeaderboardEntry | null>(null);

  const [friends, setFriends] = useState<FriendRecord[]>(() => {
    try {
      const saved = localStorage.getItem('korabox_friends');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>(() => {
    try {
      const saved = localStorage.getItem('korabox_friend_requests');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('korabox_friends', JSON.stringify(friends));
    } catch {}
  }, [friends]);

  useEffect(() => {
    try {
      localStorage.setItem('korabox_friend_requests', JSON.stringify(friendRequests));
    } catch {}
  }, [friendRequests]);

  const localUserId = authUser?.id || teamSession?.userId || getLocalCreatorIdentity().id;
  const localUsername = authUser?.username || teamSession?.username || getLocalCreatorIdentity().name;

  // Real connected multiplayer players in the current game room session
  const [activeServerPlayers, setActiveServerPlayers] = useState<RemotePlayerState[]>([]);
  const [localClientId, setLocalClientId] = useState<string | null>(null);

  const leaderboardEntries = useMemo<LeaderboardEntry[]>(() => {
    // Current user in this game session
    const totalItems = inventory.reduce((sum, item) => sum + item.count, 0);
    const calculatedScore = totalItems * 100 + 100 + guiBonusScore;
    const entries: LeaderboardEntry[] = [
      {
        userId: localUserId,
        username: localUsername,
        score: calculatedScore,
        kills: 0,
        deaths: 0,
        level: Math.max(1, Math.min(99, Math.floor(calculatedScore / 100))),
        ping: 24,
        outfit: equippedOutfit,
        status: 'ingame',
      },
    ];

    // Only real remote players connected to this active server session (dedupe self socket id)
    for (const p of activeServerPlayers) {
      if (p.id && p.id !== localUserId && p.id !== localClientId) {
        entries.push({
          userId: p.id,
          username: p.name || `Player_${p.id.slice(0, 4)}`,
          score: 100,
          kills: 0,
          deaths: 0,
          level: 1,
          ping: 32,
          outfit: p.outfit,
          status: 'ingame',
        });
      }
    }

    return entries;
  }, [localUserId, localUsername, equippedOutfit, activeServerPlayers, localClientId, inventory, guiBonusScore]);


  const handleAddFriend = (targetUserId: string, targetUsername: string, outfit?: AvatarOutfitConfig) => {
    if (friends.some((f) => f.userId === targetUserId)) {
      showToast(`${targetUsername} is already your friend!`);
      return;
    }
    setFriends((prev) => [...prev, { userId: targetUserId, username: targetUsername, status: 'online', outfit }]);
    showToast(`Added ${targetUsername} to friends!`);
  };

  const handleRemoveFriend = (targetUserId: string) => {
    setFriends((prev) => prev.filter((f) => f.userId !== targetUserId));
    showToast('Removed friend.');
  };

  const handleSendFriendRequest = (
    targetUserId: string,
    targetUsername: string,
    targetOutfit?: AvatarOutfitConfig
  ) => {
    showToast(`Friend request sent to ${targetUsername}!`);
    setTimeout(() => {
      setFriends((prev) => {
        if (prev.some((f) => f.userId === targetUserId)) return prev;
        const targetPlayer = leaderboardEntries.find((p) => p.userId === targetUserId);
        return [
          ...prev,
          {
            userId: targetUserId,
            username: targetUsername,
            status: 'online',
            outfit: targetOutfit || targetPlayer?.outfit,
          },
        ];
      });
      showToast(`${targetUsername} accepted your friend request!`);
    }, 1200);
  };

  const handleAcceptRequest = (requestId: string) => {
    const req = friendRequests.find((r) => r.id === requestId);
    if (!req) return;
    setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
    setFriends((prev) => [...prev, { userId: req.fromUserId, username: req.fromUserName, status: 'online', outfit: req.outfit }]);
    showToast(`You are now friends with ${req.fromUserName}!`);
  };

  const handleDeclineRequest = (requestId: string) => {
    setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
    showToast('Friend request declined.');
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (appView === 'playing' && e.key === 'Tab') {
        e.preventDefault();
        setShowLeaderboard((p) => !p);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [appView]);


  // Staged loading state for Play Mode
  const [loadingStages, setLoadingStages] = useState<LoadingStages>(INITIAL_LOADING_STAGES);
  const [showLoadingOverlay, setShowLoadingOverlay] = useState(false);

  // Undo/Redo history for scene edits
  const [undoStack, setUndoStack] = useState<SceneObject[][]>([]);
  const [redoStack, setRedoStack] = useState<SceneObject[][]>([]);

  const viewportRef = useRef<EngineViewportHandle | null>(null);
  const sandboxRef = useRef<CreatorLogicSandbox | null>(null);
  const sendPoseRef = useRef<((pose: PlayerTransformPacket) => void) | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const initialBuildIdRef = useRef<string | null>(null);
  const hasEditedInSessionRef = useRef(false);
  const appViewRef = useRef(appView);
  const projectRef = useRef(project);

  appViewRef.current = appView;
  projectRef.current = project;

  const effectiveCreator = useMemo(
    () => (authUser ? { ...creator, id: authUser.id, name: authUser.username } : creator),
    [authUser, creator]
  );

  const isOwnedByMe = useCallback(
    (ownerId?: string) =>
      isProjectOwnedBy(ownerId, creator.id) || Boolean(authUser && ownerId === authUser.id),
    [authUser, creator.id]
  );

  const hasActiveTeamSessionFor = useCallback(
    (target?: { teamCreate?: TeamCreateConfig } | null) => {
      const session = teamSessionRef.current || teamSession;
      if (!session || !target?.teamCreate?.enabled) return false;
      return Boolean(target.teamCreate.inviteCode && target.teamCreate.inviteCode === session.code);
    },
    [teamSession]
  );

  const canEditProject = useCallback(
    (target?: { ownerId?: string; teamCreate?: TeamCreateConfig } | null) => {
      if (!target) return false;
      if (isOwnedByMe(target.ownerId)) return true;
      if (hasActiveTeamSessionFor(target)) return true;
      if (
        authUser &&
        target.teamCreate?.enabled &&
        (target.teamCreate.leaderId === authUser.id ||
          target.teamCreate.members?.some((m) => m.userId === authUser.id) ||
          target.teamCreate.allowedUsernames?.some(
            (n) => n.toLowerCase() === authUser.username.toLowerCase()
          ))
      ) {
        return true;
      }
      return false;
    },
    [authUser, hasActiveTeamSessionFor, isOwnedByMe]
  );

  const isOwnedCurrent = isOwnedByMe(project.ownerId);
  const canEditCurrent = canEditProject(project);
  const allSystemsReady =
    loadingStages.dataVerified &&
    loadingStages.sceneReady &&
    loadingStages.sandboxReady &&
    loadingStages.chatReady;

  const pushLog = useCallback((entry: Omit<OutputLogEntry, 'id' | 'timestamp'>) => {
    setOutputLogs((prev) => [
      ...prev.slice(-99),
      { ...entry, id: createId('log'), timestamp: Date.now() },
    ]);
  }, []);

  const showToast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToast({ id, text });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  // Hard guard: require signed-in account OR active Team Create collaborator session
  useEffect(() => {
    if (appView !== 'editor') return;
    const teamAllowed = hasActiveTeamSessionFor(project);
    if (!authUser && !teamAllowed) {
      setAppView('lobby');
      setAccountModalTab('account');
      setAccountModalOpen(true);
      showToast('กรุณาสมัครสมาชิกหรือเข้าสู่ระบบก่อนสร้างและแก้ไขเกม');
      return;
    }
    if (!canEditCurrent) {
      setAppView('lobby');
      showToast('ไม่มีสิทธิ์แก้ไขเกมที่ไม่ใช่ของคุณ');
    }
  }, [appView, authUser, canEditCurrent, hasActiveTeamSessionFor, project, showToast]);

  const refreshLocalProjects = useCallback(() => {
    listLocalProjects().then((items) => setLocalProjects(items));
  }, []);

  useEffect(() => {
    refreshLocalProjects();
  }, [refreshLocalProjects]);

  useEffect(() => {
    if (appView === 'lobby') {
      refreshLocalProjects();
    }
  }, [appView, refreshLocalProjects]);

  // Debounced auto-save to local IndexedDB when editing an owned/team game in Studio
  useEffect(() => {
    if (appView !== 'editor' || !hasEditedInSessionRef.current) return;
    if (!canEditProject(project)) return;
    setDirtySaveState('saving');
    if (autoSaveTimerRef.current !== null) window.clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = window.setTimeout(() => {
      saveProjectLocal(project).then(() => {
        setDirtySaveState('saved');
        refreshLocalProjects();
      });
    }, 900);
    return () => {
      if (autoSaveTimerRef.current !== null) window.clearTimeout(autoSaveTimerRef.current);
    };
  }, [project, appView, canEditProject, refreshLocalProjects]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Poll live server build version and prompt user to refresh when a newer version is deployed
  useEffect(() => {
    let cancelled = false;
    const checkVersion = async () => {
      try {
        const res = await fetch(`/api/version?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { buildId?: string };
        const serverBuild = typeof data.buildId === 'string' && data.buildId.trim() ? data.buildId.trim() : null;
        if (!serverBuild || cancelled) return;
        if (!initialBuildIdRef.current) {
          initialBuildIdRef.current = serverBuild;
        } else if (initialBuildIdRef.current !== serverBuild) {
          setUpdateAvailable(true);
          setUpdateDismissed(false);
        }
      } catch {
        // Ignore transient offline/network errors
      }
    };

    checkVersion();
    const intervalId = window.setInterval(checkVersion, 45000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkVersion();
    };
    const onOnline = () => {
      checkVersion();
    };
    const onPreloadError = () => {
      if (!cancelled) {
        setUpdateAvailable(true);
        setUpdateDismissed(false);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('vite:preloadError', onPreloadError);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('vite:preloadError', onPreloadError);
    };
  }, []);

  const handleChangeCameraSensitivity = useCallback((value: number) => {
    const saved = saveCameraSensitivity(value);
    setCameraSensitivity(saved);
    setAccountSettings((prev) => ({ ...prev, cameraSensitivity: saved }));
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/locale')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { countryCode?: string | null; detectedLanguage?: AppLanguage } | null) => {
        if (cancelled || !data) return;
        if (data.countryCode) setDetectedCountry(data.countryCode);
        if (languageMode === 'auto') {
          const resolved =
            data.detectedLanguage ||
            (data.countryCode ? mapCountryToLanguage(data.countryCode) : localGeo.language);
          if (resolved) {
            setLanguage(resolved);
            try {
              localStorage.setItem('korabox_lang', resolved);
            } catch {
              // ignore storage errors
            }
          }
        }
      })
      .catch(() => {
        // Offline / local fallback already initialized from timezone/browser locale
      });
    return () => {
      cancelled = true;
    };
  }, [languageMode, localGeo.language]);

  const persistLanguageSettings = useCallback(
    (nextLang: AppLanguage, nextMode: LanguageMode) => {
      setLanguage(nextLang);
      setLanguageMode(nextMode);
      try {
        localStorage.setItem('korabox_lang', nextLang);
        localStorage.setItem('korabox_lang_mode', nextMode);
      } catch {
        // ignore storage errors
      }
      setAccountSettings((prev) => {
        const updated: AccountSettings = {
          ...prev,
          language: nextLang,
          languageMode: nextMode,
        };
        if (authToken) {
          fetch('/api/auth/settings', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify(updated),
          }).catch(() => {});
        }
        return updated;
      });
    },
    [authToken]
  );

  const handleSelectLanguage = useCallback(
    (nextLang: AppLanguage) => {
      persistLanguageSettings(nextLang, 'manual');
      showToast(translate(nextLang, 'settings.langChangedToast'));
    },
    [persistLanguageSettings, showToast]
  );

  const handleEnableAutoLanguage = useCallback(() => {
    const autoLang = detectedCountry
      ? mapCountryToLanguage(detectedCountry)
      : localGeo.language;
    persistLanguageSettings(autoLang, 'auto');
    showToast(translate(autoLang, 'settings.langChangedToast'));
  }, [detectedCountry, localGeo.language, persistLanguageSettings, showToast]);

  const handleUpdateAccountSettings = useCallback((next: AccountSettings) => {
    setAccountSettings(next);
    const savedSens = saveCameraSensitivity(next.cameraSensitivity);
    setCameraSensitivity(savedSens);
    setProject((p) => ({ ...p, graphicsLevel: next.graphicsLevel }));
    try {
      localStorage.setItem(
        'korabox_player_shadow_sharpness',
        String(next.playerShadowSharpness ?? 0)
      );
    } catch {}
    if (next.languageMode) {
      setLanguageMode(next.languageMode);
      try {
        localStorage.setItem('korabox_lang_mode', next.languageMode);
      } catch {}
    }
    if (next.language && LANGUAGE_OPTIONS.some((o) => o.code === next.language)) {
      setLanguage(next.language);
      try {
        localStorage.setItem('korabox_lang', next.language);
      } catch {}
    }
  }, []);

  const handleAuthChange = useCallback(
    (user: AuthUser | null, token: string | null, savedPassword?: string) => {
      setAuthUser(user);
      setAuthToken(token);
      saveAuthToken(token);
      let nextOutfit = equippedOutfit;
      if (user?.settings?.equippedOutfit) {
        const clean = saveLocalEquippedOutfit(sanitizeOutfitClient(user.settings.equippedOutfit));
        setEquippedOutfit(clean);
        nextOutfit = clean;
      }
      if (user) {
        upsertSavedAccount({
          userId: user.id,
          username: user.username,
          token: token || undefined,
          ...(savedPassword !== undefined ? { savedPassword } : {}),
          outfitSnapshot: nextOutfit,
          lastUsedAt: Date.now(),
        });
      }
    },
    [equippedOutfit]
  );

  // Sign back in with the saved session after a reload or an update.
  useEffect(() => {
    const saved = loadAuthToken();
    if (!saved) return;
    fetch('/api/auth/me', { headers: { Authorization: `Bearer ${saved}` } })
      .then(async (res) => {
        // Ignore the answer if someone signed in or out while we were waiting.
        if (loadAuthToken() !== saved) return;
        if (res.status === 401) saveAuthToken(null);
        if (!res.ok) return;
        const data = (await res.json()) as { token: string; user: AuthUser };
        handleAuthChange(data.user, data.token);
        if (data.user.settings) handleUpdateAccountSettings(data.user.settings);
      })
      .catch(() => {
        // Offline: keep the saved session for next time.
      });
  }, [handleAuthChange, handleUpdateAccountSettings]);

  const openAccountModal = useCallback((tab: 'account' | 'settings' | 'language' | 'install') => {
    setAccountModalTab(tab);
    setAccountModalOpen(true);
  }, []);

  const addInventoryItem = useCallback(
    (name: string, color: string, count: number, sourceObj?: SceneObject) => {
      setInventory((prev) => {
        const cfg = projectRef.current.systems.inventory;
        if (!cfg.enabled) return prev;
        const existingIdx = prev.findIndex((it) => it.name === name && it.count < cfg.stackLimit);
        if (existingIdx >= 0) {
          const next = [...prev];
          next[existingIdx] = {
            ...next[existingIdx],
            count: Math.min(cfg.stackLimit, next[existingIdx].count + count),
            ...(sourceObj && !next[existingIdx].sourceObject
              ? { sourceObjectId: sourceObj.id, sourceObject: deepClone(sourceObj) }
              : {}),
          };
          return next;
        }
        if (prev.length >= cfg.maxSlots) {
          showToast('ช่องเก็บของเต็มแล้ว');
          return prev;
        }
        return [
          ...prev,
          {
            id: createId('item'),
            name,
            color,
            count: Math.min(cfg.stackLimit, count),
            ...(sourceObj ? { sourceObjectId: sourceObj.id, sourceObject: deepClone(sourceObj) } : {}),
          },
        ];
      });
    },
    [showToast]
  );

  // Reveal playable scene slightly after all subsystems report ready
  useEffect(() => {
    if (appView !== 'playing' || !showLoadingOverlay) return;
    if (!allSystemsReady) return;
    const t = window.setTimeout(() => {
      setShowLoadingOverlay(false);
    }, 260);
    return () => window.clearTimeout(t);
  }, [appView, showLoadingOverlay, allSystemsReady]);

  // Fail-safe guard so slow headless/offline environments never stay trapped on loading screen
  useEffect(() => {
    if (appView !== 'playing' || !showLoadingOverlay) return;
    const guard = window.setTimeout(() => {
      setLoadingStages({
        dataVerified: true,
        sceneReady: true,
        sandboxReady: true,
        chatReady: true,
      });
    }, 4500);
    return () => window.clearTimeout(guard);
  }, [appView, playSessionKey, showLoadingOverlay]);

  // Start / stop isolated Sandbox Worker when entering/exiting Play Mode
  useEffect(() => {
    if (appView !== 'playing') {
      sandboxRef.current?.stop();
      sandboxRef.current = null;
      return;
    }

    setInventory([]);
    setActiveSlot(null);
    setEquippedSlot(null);
    setGuiBonusScore(0);
    setPlayerHealth(projectRef.current.systems.health?.maxHealth ?? 100);

    const sandbox = new CreatorLogicSandbox({
      onReady: () => {
        setLoadingStages((prev) => (prev.sandboxReady ? prev : { ...prev, sandboxReady: true }));
      },
      onToast: (message) => showToast(message),
      onChatAnnounce: (message) => setPendingChatAnnounce({ id: Date.now() + Math.random(), text: message }),
      onAddItem: (name, color, count) => addInventoryItem(name, color, count),
      onBouncePlayer: (forceY) => viewportRef.current?.bouncePlayer(forceY),
      onRespawnPlayer: () => {
        viewportRef.current?.respawnPlayer();
        setPlayerHealth(projectRef.current.systems.health?.maxHealth ?? 100);
      },
      onSetObjectColor: (target, color) => viewportRef.current?.setRuntimeObjectColor(target, color),
      onPlayAnimation: (target, clipName) => viewportRef.current?.playHumanoidAnimation(target, clipName),
      onPlaySound: (idOrName, opts) => {
        void soundEngine.playSoundByIdOrName(idOrName, opts);
      },
      onStopSound: (idOrName) => {
        soundEngine.stopSoundById(idOrName);
      },
      onEmitEffect: (target, effectType) => {
        viewportRef.current?.emitRuntimeEffect(
          target,
          (effectType as PartEffectType) || 'sparkles'
        );
      },
      onHealthDelta: (delta) => {
        setPlayerHealth((cur) => {
          const maxHp = projectRef.current.systems.health?.maxHealth ?? 100;
          const next = Math.max(0, Math.min(maxHp, cur + delta));
          if (next <= 0) {
            viewportRef.current?.respawnPlayer();
            showToast('พลังชีวิตหมด! เกิดใหม่ที่จุดเริ่มต้น');
            return maxHp;
          }
          return next;
        });
      },
      onLog: (entry) => pushLog(entry),
    });
    sandboxRef.current = sandbox;
    const lang = projectRef.current.scriptLanguage || 'hybrid';
    pushLog({ level: 'info', source: 'Engine', message: `เริ่มโหมดเล่นเกม (${lang}) พร้อม Sandbox แยกอิสระ` });
    sandbox.start(projectRef.current.nodes, projectRef.current.edges, projectRef.current.scripts, lang);

    return () => {
      sandbox.stop();
      sandboxRef.current = null;
    };
  }, [appView, playSessionKey, addInventoryItem, pushLog, showToast]);

  const enterPlayMode = useCallback(
    async (target: ProjectPackage, explicitSource?: 'local' | 'published' | 'template') => {
      const check = validateProjectPackage(target);
      if (!check.ok || !check.project) {
        showToast(check.error || 'ข้อมูลเกมไม่สมบูรณ์ ไม่สามารถเปิดเล่นได้');
        return;
      }
      const verified = check.project;
      const inferredSource: 'local' | 'published' | 'template' =
        explicitSource ||
        (starterGames.some((s) => s.id === verified.id)
          ? 'template'
          : verified.experience?.publishedAt
          ? 'published'
          : 'local');
      setRecentlyPlayed(
        recordRecentlyPlayedGame({
          id: verified.id,
          name: verified.name,
          ownerName: verified.ownerName,
          thumbnail: verified.thumbnail,
          genre: verified.experience?.genre,
          playedAt: Date.now(),
          source: inferredSource,
        })
      );

      setCacheStatusKey('play.checkingCache');
      setProject(verified);
      setSelectedId(null);
      setSelectedIds([]);
      setInventory([]);
      setActiveSlot(null);
      setEquippedSlot(null);
      setPlayerHealth(verified.systems.health?.maxHealth ?? 100);
      setShowQuickSettings(false);
      setWardrobeOpen(false);
      setChatOpen(typeof window !== 'undefined' ? window.innerWidth >= 768 : true);
      setShowLeaderboard(typeof window !== 'undefined' ? window.innerWidth >= 1024 : false);
      setLocalClientId(null);
      setPendingChatAnnounce(null);
      setLoadingStages({
        dataVerified: false,
        sceneReady: false,
        sandboxReady: false,
        chatReady: false,
      });
      setShowLoadingOverlay(true);
      setPlaySessionKey((k) => k + 1);
      setActiveServerPlayers([]);
      setAppView('playing');

      // Record unique account visit for "ยอดผู้เข้าชมสะสม" & trending ranking
      try {
        const visitHeaders: Record<string, string> = {};
        if (authToken) visitHeaders.Authorization = `Bearer ${authToken}`;
        fetch(`/api/games/${encodeURIComponent(verified.id)}/visit`, {
          method: 'POST',
          headers: visitHeaders,
        }).catch(() => {});
      } catch {
        // non-fatal analytics ping
      }

      const isLiveTeamProject = Boolean(verified.teamCreate?.enabled && verified.teamCreate.inviteCode);
      if (isLiveTeamProject && studioWsRef.current?.readyState === WebSocket.OPEN) {
        // Keep the live Team Create scene state as source of truth instead of overwriting with stale cache
        setCacheStatusKey('play.cacheLoaded');
        setLoadingStages((prev) => ({ ...prev, dataVerified: true }));
      } else {
        try {
          const cached = await getCachedGame(verified.id, verified.checksum);
          if (cached) {
            setCacheStatusKey('play.cacheLoaded');
            setProject(cached);
          } else {
            await cacheGamePayload(verified);
            setCacheStatusKey('play.cacheSaved');
          }
        } catch {
          setCacheStatusKey('play.preparing');
        } finally {
          setLoadingStages((prev) => ({ ...prev, dataVerified: true }));
        }
      }
    },
    [authToken, showToast, starterGames]
  );

  // Strict account or active Team Create collaborator check
  const enterEditorMode = useCallback(
    (target: ProjectPackage, initialSection: 'build' | 'configure' = 'build') => {
      const session = teamSessionRef.current;
      const teamAllowed = Boolean(
        session &&
          target.teamCreate?.enabled &&
          target.teamCreate.inviteCode &&
          target.teamCreate.inviteCode === session.code
      );
      if (!authUser && !teamAllowed) {
        openAccountModal('account');
        showToast('กรุณาสมัครสมาชิกหรือเข้าสู่ระบบก่อนสร้างและแก้ไขเกม');
        return;
      }
      if (!teamAllowed && !canEditProject(target)) {
        showToast('ไม่สามารถแก้ไขหรือคัดลอกเกมที่ไม่ใช่ของคุณได้');
        return;
      }
      hasEditedInSessionRef.current = false;
      setProject(target);
      setSelectedId(null);
      setSelectedIds([]);
      setUndoStack([]);
      setRedoStack([]);
      if (initialSection === 'configure') {
        setMode('systems');
        setRibbonTab('systems');
      } else {
        setMode('scene');
        setRibbonTab('home');
      }
      setShowQuickSettings(false);
      setShowLoadingOverlay(false);
      setWebShareUrl(null);
      setAppView('editor');
    },
    [authUser, canEditProject, openAccountModal, showToast]
  );

  const handlePlayLocal = useCallback(
    async (id: string) => {
      const loaded = await loadProjectLocal(id);
      if (loaded) {
        enterPlayMode(loaded, 'local');
      } else {
        showToast('ไม่พบข้อมูลโปรเจกต์ในเครื่อง หรือไฟล์เสียหาย');
      }
    },
    [enterPlayMode, showToast]
  );

  const handlePlayPublishedWeb = useCallback(
    async (id: string) => {
      try {
        const headers: Record<string, string> = {};
        if (authToken) headers.Authorization = `Bearer ${authToken}`;
        const res = await fetch(`/api/published-games/${encodeURIComponent(id)}`, { headers });
        if (!res.ok) {
          try {
            const errData = (await res.json()) as {
              error?: string;
              code?: string;
              releaseAt?: number;
            };
            if (errData.code === 'NOT_RELEASED_YET' && errData.releaseAt) {
              const dt = new Date(errData.releaseAt).toLocaleString('th-TH');
              showToast(`เกมนี้ตั้งเวลาเปิดให้เล่นในวันที่ ${dt}`);
              return;
            }
            if (errData.error) {
              showToast(errData.error);
              return;
            }
          } catch {
            // fallback
          }
          showToast('ไม่พบเกมนี้บนเซิร์ฟเวอร์เว็บ');
          return;
        }
        const data = (await res.json()) as { game?: { project?: ProjectPackage } };
        if (data.game?.project) {
          enterPlayMode(data.game.project, 'published');
        } else {
          showToast('ข้อมูลเกมบนเว็บไม่สมบูรณ์');
        }
      } catch {
        showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อเปิดเกมได้');
      }
    },
    [authToken, enterPlayMode, showToast]
  );

  const handleEditLocal = useCallback(
    async (id: string) => {
      if (!authUser) {
        openAccountModal('account');
        showToast('กรุณาสมัครสมาชิกหรือเข้าสู่ระบบก่อนสร้างและแก้ไขเกม');
        return;
      }
      const loaded = await loadProjectLocal(id);
      if (!loaded) {
        showToast('ไม่พบข้อมูลโปรเจกต์ในเครื่อง หรือไฟล์เสียหาย');
        return;
      }
      enterEditorMode(loaded, 'build');
    },
    [authUser, enterEditorMode, openAccountModal, showToast]
  );

  const handleConfigureLocal = useCallback(
    async (id: string) => {
      if (!authUser) {
        openAccountModal('account');
        showToast('กรุณาเข้าสู่ระบบก่อนปรับแต่งประสบการณ์');
        return;
      }
      const loaded = await loadProjectLocal(id);
      if (!loaded) {
        showToast('ไม่พบข้อมูลโปรเจกต์ในเครื่อง หรือไฟล์เสียหาย');
        return;
      }
      enterEditorMode(loaded, 'configure');
    },
    [authUser, enterEditorMode, openAccountModal, showToast]
  );

  const handleEquipOutfit = useCallback(
    (nextOutfit: AvatarOutfitConfig, label?: string) => {
      const clean = saveLocalEquippedOutfit(sanitizeOutfitClient(nextOutfit));
      setEquippedOutfit(clean);
      setAccountSettings((prev) => ({ ...prev, equippedOutfit: clean }));
      if (authToken) {
        fetch('/api/auth/settings', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ ...accountSettings, equippedOutfit: clean }),
        }).catch(() => {});
      }
      showToast(label ? `ใส่ชุด "${label}" แล้ว` : 'อัปเดตชุดตัวละครเรียบร้อย!');
    },
    [accountSettings, authToken, showToast]
  );

  const handlePublishToWeb = useCallback(
    async (accessOverride?: ExperienceAccess) => {
      if (!authToken || !authUser) {
        openAccountModal('account');
        showToast('กรุณาเข้าสู่ระบบก่อนอัปโหลดเกมขึ้นลิงก์เว็บ');
        return;
      }
      const cur = projectRef.current;
      if (!canEditProject(cur)) {
        showToast('ไม่มีสิทธิ์อัปโหลดเกมของผู้อื่น');
        return;
      }
      const cleanAccess: ExperienceAccess =
        accessOverride === 'public' || accessOverride === 'friends' || accessOverride === 'private'
          ? accessOverride
          : cur.experience?.access || 'private';
      const payloadProject: ProjectPackage = {
        ...cur,
        experience: {
          genre: cur.experience?.genre || 'adventure',
          access: cleanAccess,
          allowWebJoin: true,
          allowCopying: Boolean(cur.experience?.allowCopying),
          isReleasedImmediately: cur.experience?.isReleasedImmediately !== false,
          ...(cur.experience?.releaseAt ? { releaseAt: cur.experience.releaseAt } : {}),
          publishedAt: cur.experience?.publishedAt,
        },
      };
      setPublishingWeb(true);
      try {
        const res = await fetch('/api/published-games', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ project: payloadProject }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          id?: string;
          access?: ExperienceAccess;
          publishedAt?: number;
          sharePath?: string;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          showToast(data.error || 'อัปโหลดขึ้นเว็บไม่สำเร็จ');
          return;
        }
        const savedAccess: ExperienceAccess = data.access || cleanAccess;
        const publishedAt = data.publishedAt || Date.now();
        const shareUrl = `${window.location.origin}${data.sharePath || `/?play=${encodeURIComponent(cur.id)}`}`;
        setWebShareUrl(shareUrl);
        const nextProj: ProjectPackage = {
          ...cur,
          experience: {
            genre: cur.experience?.genre || 'adventure',
            access: savedAccess,
            allowWebJoin: true,
            allowCopying: Boolean(cur.experience?.allowCopying),
            isReleasedImmediately: cur.experience?.isReleasedImmediately !== false,
            ...(cur.experience?.releaseAt ? { releaseAt: cur.experience.releaseAt } : {}),
            publishedAt,
          },
          updatedAt: Date.now(),
        };
        setProject(nextProj);
        saveProjectLocal(nextProj).then(() => refreshLocalProjects());
        if (savedAccess === 'public') {
          showToast('เปิดเกมเป็นสาธารณะเรียบร้อย! ผู้เล่นอื่นเห็นและเข้าเล่นได้ทันที');
        } else if (savedAccess === 'friends') {
          showToast('อัปโหลดเกมแบบเฉพาะลิงก์เรียบร้อย! แชร์ลิงก์ให้เพื่อนเข้าเล่นได้เลย');
        } else {
          showToast('บันทึกเกมขึ้นเว็บแบบส่วนตัว (Private) แล้ว — เปลี่ยนเป็นสาธารณะได้เมื่อพร้อมเปิดให้คนอื่นเล่น');
        }
      } catch {
        showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อเปิดเป็นเว็บได้');
      } finally {
        setPublishingWeb(false);
      }
    },
    [authToken, authUser, canEditProject, openAccountModal, refreshLocalProjects, showToast]
  );

  const handleChangePublishedAccess = useCallback(
    async (gameId: string, nextAccess: ExperienceAccess): Promise<boolean> => {
      if (!authToken || !authUser) {
        openAccountModal('account');
        showToast('กรุณาเข้าสู่ระบบก่อนเปลี่ยนสถานะความเป็นส่วนตัว');
        return false;
      }
      try {
        const res = await fetch(`/api/published-games/${encodeURIComponent(gameId)}/access`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ access: nextAccess }),
        });
        if (res.status === 404) {
          // Game not deployed yet: upload it now with the chosen access level
          const localProj = projectRef.current.id === gameId ? projectRef.current : await loadProjectLocal(gameId);
          if (!localProj) {
            showToast('ไม่พบข้อมูลโปรเจกต์ในเครื่อง');
            return false;
          }
          const uploadProj: ProjectPackage = {
            ...localProj,
            experience: {
              genre: localProj.experience?.genre || 'adventure',
              access: nextAccess,
              allowWebJoin: true,
              allowCopying: Boolean(localProj.experience?.allowCopying),
              isReleasedImmediately: localProj.experience?.isReleasedImmediately !== false,
              ...(localProj.experience?.releaseAt ? { releaseAt: localProj.experience.releaseAt } : {}),
            },
          };
          const pubRes = await fetch('/api/published-games', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({ project: uploadProj }),
          });
          const pubData = (await pubRes.json()) as {
            ok?: boolean;
            access?: ExperienceAccess;
            publishedAt?: number;
            error?: string;
          };
          if (!pubRes.ok || !pubData.ok) {
            showToast(pubData.error || 'อัปเดตสถานะเกมไม่สำเร็จ');
            return false;
          }
          const savedLocal: ProjectPackage = {
            ...uploadProj,
            experience: {
              ...uploadProj.experience!,
              access: pubData.access || nextAccess,
              publishedAt: pubData.publishedAt || Date.now(),
            },
            updatedAt: Date.now(),
          };
          await saveProjectLocal(savedLocal);
          await refreshLocalProjects();
          if (projectRef.current.id === gameId) setProject(savedLocal);
          showToast(
            nextAccess === 'public'
              ? 'เปิดเกมเป็นสาธารณะแล้ว ผู้เล่นอื่นสามารถเห็นและเข้าเล่นได้!'
              : nextAccess === 'friends'
              ? 'เปลี่ยนเป็นเฉพาะคนที่มีลิงก์แล้ว'
              : 'เปลี่ยนเป็นส่วนตัว (Private) เรียบร้อยแล้ว'
          );
          return true;
        }
        const data = (await res.json()) as { ok?: boolean; access?: ExperienceAccess; error?: string };
        if (!res.ok || !data.ok) {
          showToast(data.error || 'เปลี่ยนสถานะความเป็นส่วนตัวไม่สำเร็จ');
          return false;
        }
        const localMatch = projectRef.current.id === gameId ? projectRef.current : await loadProjectLocal(gameId);
        if (localMatch) {
          const updatedLocal: ProjectPackage = {
            ...localMatch,
            experience: {
              genre: localMatch.experience?.genre || 'adventure',
              access: data.access || nextAccess,
              allowWebJoin: localMatch.experience?.allowWebJoin !== false,
              allowCopying: Boolean(localMatch.experience?.allowCopying),
              isReleasedImmediately: localMatch.experience?.isReleasedImmediately !== false,
              ...(localMatch.experience?.releaseAt ? { releaseAt: localMatch.experience.releaseAt } : {}),
              publishedAt: localMatch.experience?.publishedAt || Date.now(),
            },
            updatedAt: Date.now(),
          };
          await saveProjectLocal(updatedLocal);
          await refreshLocalProjects();
          if (projectRef.current.id === gameId) setProject(updatedLocal);
        }
        showToast(
          nextAccess === 'public'
            ? 'เปิดเกมเป็นสาธารณะแล้ว ผู้เล่นอื่นสามารถเห็นและเข้าเล่นได้!'
            : nextAccess === 'friends'
            ? 'เปลี่ยนเป็นเฉพาะคนที่มีลิงก์แล้ว'
            : 'เปลี่ยนเป็นส่วนตัว (Private) เรียบร้อยแล้ว'
        );
        return true;
      } catch {
        showToast('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ');
        return false;
      }
    },
    [authToken, authUser, openAccountModal, refreshLocalProjects, showToast]
  );

  // Suppress default browser right-click menu site-wide so desktop right-click always uses studio actions cleanly
  useEffect(() => {
    const suppressNativeContextMenu = (ev: MouseEvent) => {
      ev.preventDefault();
    };
    window.addEventListener('contextmenu', suppressNativeContextMenu);
    return () => window.removeEventListener('contextmenu', suppressNativeContextMenu);
  }, []);

  // Direct Web Invite Link (#kbg=... for GitHub Pages / ?play=<gameId> for server) auto-launch
  const handledQueryRef = useRef(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const launchFromLocation = async (initial: boolean) => {
      if (window.location.hash && window.location.hash.includes('kbg=')) {
        const hashProject = await decodeProjectFromShareHash(window.location.hash);
        if (hashProject) {
          enterPlayMode(hashProject);
          return;
        }
      }
      if (!initial) return;
      const params = new URLSearchParams(window.location.search);
      const playId = params.get('play')?.trim();
      if (!playId) return;

      const starterMatch = starterGames.find((g) => g.id === playId);
      if (starterMatch) {
        enterPlayMode(starterMatch);
        return;
      }
      const localMatch = await loadProjectLocal(playId);
      if (localMatch) {
        enterPlayMode(localMatch);
        return;
      }
      handlePlayPublishedWeb(playId);
    };

    if (!handledQueryRef.current) {
      handledQueryRef.current = true;
      void launchFromLocation(true);
    }

    const onHashChange = () => {
      void launchFromLocation(false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [starterGames, enterPlayMode, handlePlayPublishedWeb]);

  const markProjectEdited = useCallback(
    (updater: (prev: ProjectPackage) => ProjectPackage) => {
      if (!canEditProject(projectRef.current)) {
        showToast('ไม่สามารถแก้ไขเกมที่ไม่ได้เป็นเจ้าของได้');
        return;
      }
      hasEditedInSessionRef.current = true;
      setProject((prev) => {
        const next = updater(prev);
        if (
          !isApplyingRemotePatchRef.current &&
          studioWsRef.current?.readyState === WebSocket.OPEN &&
          next.teamCreate?.enabled
        ) {
          if (teamPatchTimerRef.current !== null) window.clearTimeout(teamPatchTimerRef.current);
          teamPatchTimerRef.current = window.setTimeout(() => {
            if (studioWsRef.current?.readyState !== WebSocket.OPEN) return;
            const latest = projectRef.current;
            studioWsRef.current.send(
              JSON.stringify({
                type: 'studio:patch',
                patch: {
                  name: latest.name,
                  description: latest.description,
                  objects: latest.objects,
                  nodes: latest.nodes,
                  edges: latest.edges,
                  scripts: latest.scripts,
                  lighting: latest.lighting,
                  animations: latest.animations,
                  playerAnimations: latest.playerAnimations,
                  systems: latest.systems,
                  experience: latest.experience,
                  quality: latest.quality,
                  graphicsLevel: latest.graphicsLevel,
                },
              })
            );
          }, 140);
        }
        return next;
      });
    },
    [canEditProject, showToast]
  );

  // Real-time Team Create Studio WebSocket Sync (stays connected across BOTH Studio Edit & Play Test)
  const activeTeamInviteCode = project.teamCreate?.enabled ? project.teamCreate.inviteCode : undefined;
  const activeTeamToken =
    authToken ||
    (teamSession && activeTeamInviteCode && teamSession.code === activeTeamInviteCode
      ? teamSession.token
      : null);
  const isInTeamView = appView === 'editor' || appView === 'playing';
  useEffect(() => {
    if (!isInTeamView || !activeTeamInviteCode || !activeTeamToken) {
      setStudioCollaborators([]);
      setLocalStudioClientId(null);
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${window.location.host}/ws`);
    studioWsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'studio:join',
          token: activeTeamToken,
          code: activeTeamInviteCode,
        })
      );
      if (appView === 'playing') {
        ws.send(JSON.stringify({ type: 'studio:test_pose', isTesting: true }));
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data || '{}')) as {
          type?: string;
          code?: string;
          clientId?: string;
          color?: string;
          username?: string;
          message?: string;
          team?: TeamCreateConfig;
          project?: Partial<ProjectPackage> | null;
          patch?: Partial<ProjectPackage>;
          camera?: StudioCameraPacket;
          isTesting?: boolean;
          testPose?: PlayerTransformPacket | null;
          collaborators?: StudioCollaboratorState[];
        };
        if (msg.type === 'chat:error' && msg.code?.startsWith('STUDIO_')) {
          showToast(msg.message || 'ไม่สามารถเชื่อมต่อห้อง Team Create ได้');
        } else if (msg.type === 'studio:init') {
          if (msg.clientId) setLocalStudioClientId(msg.clientId);
          setStudioCollaborators(msg.collaborators || []);
          if (msg.project || msg.team) {
            isApplyingRemotePatchRef.current = true;
            setProject((prev) => ({
              ...prev,
              ...(msg.project || {}),
              ...(msg.team ? { teamCreate: msg.team } : {}),
            }));
            window.setTimeout(() => {
              isApplyingRemotePatchRef.current = false;
            }, 0);
          }
        } else if (msg.type === 'studio:presence') {
          setStudioCollaborators(msg.collaborators || []);
        } else if (msg.type === 'studio:camera' && msg.clientId && msg.camera) {
          const cid = msg.clientId;
          const cam = msg.camera;
          setStudioCollaborators((prev) => {
            const idx = prev.findIndex((c) => c.clientId === cid);
            if (idx < 0) return prev;
            const copy = [...prev];
            copy[idx] = {
              ...copy[idx],
              color: msg.color || copy[idx].color,
              username: msg.username || copy[idx].username,
              camera: cam,
            };
            return copy;
          });
        } else if (msg.type === 'studio:test_pose' && msg.clientId) {
          const cid = msg.clientId;
          const isTesting = Boolean(msg.isTesting);
          const testPose = msg.testPose || null;
          setStudioCollaborators((prev) => {
            const idx = prev.findIndex((c) => c.clientId === cid);
            if (idx < 0) return prev;
            const copy = [...prev];
            copy[idx] = {
              ...copy[idx],
              color: msg.color || copy[idx].color,
              username: msg.username || copy[idx].username,
              isTesting,
              testPose,
            };
            return copy;
          });
          if (isTesting && testPose) {
            viewportRef.current?.upsertRemotePlayer({
              id: `studio_test_${cid}`,
              name: msg.username || 'Tester',
              x: testPose.x,
              y: testPose.y,
              z: testPose.z,
              yaw: testPose.yaw,
              walkPhase: testPose.walkPhase,
              shirtColor: msg.color || '#38bdf8',
              updatedAt: Date.now(),
            });
          } else {
            viewportRef.current?.removeRemotePlayer(`studio_test_${cid}`);
          }
        } else if (msg.type === 'studio:patch' && msg.patch) {
          isApplyingRemotePatchRef.current = true;
          setProject((prev) => ({
            ...prev,
            ...msg.patch,
            ...(msg.team ? { teamCreate: msg.team } : {}),
          }));
          window.setTimeout(() => {
            isApplyingRemotePatchRef.current = false;
          }, 0);
        } else if (msg.type === 'studio:settings' && msg.team) {
          isApplyingRemotePatchRef.current = true;
          setProject((prev) => ({
            ...prev,
            teamCreate: msg.team,
          }));
          window.setTimeout(() => {
            isApplyingRemotePatchRef.current = false;
          }, 0);
        }
      } catch {
        // ignore malformed team packet
      }
    };

    return () => {
      if (teamPatchTimerRef.current !== null) {
        window.clearTimeout(teamPatchTimerRef.current);
        teamPatchTimerRef.current = null;
      }
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'studio:leave' }));
      }
      ws.close();
      studioWsRef.current = null;
      setStudioCollaborators([]);
      setLocalStudioClientId(null);
    };
    // Note: intentionally exclude appView so switching between Studio Edit and Play Test stays in the exact same room!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInTeamView, activeTeamInviteCode, activeTeamToken, showToast]);

  // Notify teammates immediately when entering or leaving Play Test
  useEffect(() => {
    const ws = studioWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'studio:test_pose',
        isTesting: appView === 'playing',
      })
    );
  }, [appView]);

  const remoteStudioCollaborators = useMemo(
    () => studioCollaborators.filter((c) => c.clientId !== localStudioClientId),
    [studioCollaborators, localStudioClientId]
  );

  const handleStudioCameraChange = useCallback((camera: StudioCameraPacket) => {
    const ws = studioWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'studio:camera', camera }));
  }, []);

  useEffect(() => {
    if (appView !== 'editor' || studioWsRef.current?.readyState !== WebSocket.OPEN) return;
    studioWsRef.current.send(
      JSON.stringify({
        type: 'studio:presence',
        selectedId,
      })
    );
  }, [appView, selectedId]);

  // Scene mutations with Undo/Redo
  const mutateObjects = useCallback(
    (updater: (prev: SceneObject[]) => SceneObject[]) => {
      markProjectEdited((prev) => {
        setUndoStack((st) => [...st.slice(-24), deepClone(prev.objects)]);
        setRedoStack([]);
        return { ...prev, objects: updater(prev.objects), updatedAt: Date.now() };
      });
    },
    [markProjectEdited]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-24), deepClone(projectRef.current.objects)]);
      markProjectEdited((p) => ({ ...p, objects: last, updatedAt: Date.now() }));
      return prev.slice(0, -1);
    });
  }, [markProjectEdited]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-24), deepClone(projectRef.current.objects)]);
      markProjectEdited((p) => ({ ...p, objects: next, updatedAt: Date.now() }));
      return prev.slice(0, -1);
    });
  }, [markProjectEdited]);

  const placeItemsInFront = useCallback((items: SceneObject[]): SceneObject[] => {
    if (items.length === 0) return items;
    const anchor = viewportRef.current?.getPlacementPosition([2, 0, 2], { bottomPivot: true });
    if (!anchor) return items;
    let sumX = 0;
    let sumZ = 0;
    let minBottom = Infinity;
    for (const o of items) {
      sumX += o.position[0];
      sumZ += o.position[2];
      const isBottomPivot = o.type === 'spawn' || o.type === 'prop_tree' || Boolean(o.csgRecipe);
      const halfH = isBottomPivot ? 0 : Math.abs(o.scale[1] ?? 1) * 0.5;
      minBottom = Math.min(minBottom, o.position[1] - halfH);
    }
    const cx = sumX / items.length;
    const cz = sumZ / items.length;
    const baseBottom = Number.isFinite(minBottom) ? minBottom : 0;
    const dx = anchor[0] - cx;
    const dy = anchor[1] - baseBottom;
    const dz = anchor[2] - cz;
    return items.map((o) => ({
      ...o,
      position: [
        Number((o.position[0] + dx).toFixed(2)),
        Number((o.position[1] + dy).toFixed(2)),
        Number((o.position[2] + dz).toFixed(2)),
      ],
    }));
  }, []);

  const handleAddObject = useCallback(
    (type: SceneObjectType) => {
      const obj = createDefaultObject(type, projectRef.current.objects.length);
      const isBottomPivot = type === 'prop_tree' || type === 'spawn';
      const placed = viewportRef.current?.getPlacementPosition(obj.scale, { bottomPivot: isBottomPivot });
      if (placed) {
        obj.position = [
          placed[0],
          type === 'light' ? Number((placed[1] + 3.2).toFixed(2)) : placed[1],
          placed[2],
        ];
      }
      mutateObjects((prev) => [...prev, obj]);
      setSelectedId(obj.id);
      setSelectedIds([obj.id]);
      if (mode !== 'scene') setMode('scene');
    },
    [mutateObjects, mode]
  );

  const handleInsertObjects = useCallback(
    (items: SceneObject[], spawnInFront = true) => {
      if (items.length === 0) return;
      const placedItems = spawnInFront ? placeItemsInFront(items) : items;
      mutateObjects((prev) => [...prev, ...placedItems]);
      setSelectedId(placedItems[0].id);
      setSelectedIds(placedItems.map((i) => i.id));
      if (mode !== 'scene') setMode('scene');
      showToast(`วาง "${placedItems[0].name}" ลงฉากแล้ว (${placedItems.length} ชิ้น)`);
    },
    [mutateObjects, mode, showToast, placeItemsInFront]
  );

  const handleSelectMany = useCallback((ids: string[], primaryId: string | null) => {
    const clean = Array.from(new Set(ids));
    setSelectedIds(clean);
    setSelectedId(primaryId ?? (clean.length > 0 ? clean[clean.length - 1] : null));
  }, []);

  const handleSelectSingle = useCallback((id: string | null) => {
    setSelectedId(id);
    setSelectedIds(id ? [id] : []);
  }, []);

  const handleUpdateObject = useCallback(
    (id: string, patch: Partial<SceneObject>) => {
      mutateObjects((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
    },
    [mutateObjects]
  );

  const handleUpdateBatch = useCallback(
    (ids: string[], patch: Partial<SceneObject> | ((obj: SceneObject) => Partial<SceneObject>)) => {
      if (ids.length === 0) return;
      const set = new Set(ids);
      mutateObjects((prev) =>
        prev.map((o) => {
          if (!set.has(o.id)) return o;
          const p = typeof patch === 'function' ? patch(o) : patch;
          return { ...o, ...p };
        })
      );
    },
    [mutateObjects]
  );

  const handleCommitTransformsBatch = useCallback(
    (updates: Array<{ id: string; position: Vec3; rotation: Vec3; scale: Vec3 }>) => {
      if (updates.length === 0) return;
      const map = new Map(updates.map((u) => [u.id, u]));
      mutateObjects((prev) =>
        prev.map((o) => {
          const u = map.get(o.id);
          return u ? { ...o, position: u.position, rotation: u.rotation, scale: u.scale } : o;
        })
      );
    },
    [mutateObjects]
  );

  const handleDeleteObject = useCallback(
    (id: string) => {
      mutateObjects((prev) => prev.filter((o) => o.id !== id));
      setSelectedId((prev) => (prev === id ? null : prev));
      setSelectedIds((prev) => prev.filter((x) => x !== id));
    },
    [mutateObjects]
  );

  const handleDeleteBatch = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const set = new Set(ids);
      mutateObjects((prev) => prev.filter((o) => !set.has(o.id)));
      setSelectedId((prev) => (prev && set.has(prev) ? null : prev));
      setSelectedIds([]);
      showToast(`ลบวัตถุ ${ids.length} ชิ้นแล้ว`);
    },
    [mutateObjects, showToast]
  );

  const handleDuplicateObject = useCallback(
    (id: string) => {
      const src = projectRef.current.objects.find((o) => o.id === id);
      if (!src) return;
      const offsetX = duplicateInPlace ? 0 : 2;
      const copy: SceneObject = {
        ...deepClone(src),
        id: createId(src.type),
        name: `${src.name}_copy`,
        position: [src.position[0] + offsetX, src.position[1], src.position[2]],
      };
      mutateObjects((prev) => [...prev, copy]);
      handleSelectSingle(copy.id);
    },
    [mutateObjects, handleSelectSingle, duplicateInPlace]
  );

  const handleDuplicateSelectedBatch = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const set = new Set(ids);
      const sources = projectRef.current.objects.filter((o) => set.has(o.id));
      if (sources.length === 0) return;
      const offsetX = duplicateInPlace ? 0 : 2;
      const copies: SceneObject[] = sources.map((src) => ({
        ...deepClone(src),
        id: createId(src.type),
        name: `${src.name}_copy`,
        position: [src.position[0] + offsetX, src.position[1], src.position[2]],
      }));
      mutateObjects((prev) => [...prev, ...copies]);
      const copyIds = copies.map((c) => c.id);
      handleSelectMany(copyIds, copyIds[copyIds.length - 1] ?? null);
      showToast(`ทำสำเนา ${copies.length} ชิ้นแล้ว (${duplicateInPlace ? 'ซ้อนจุดเดิม' : 'ขยับข้าง +2m'})`);
    },
    [mutateObjects, handleSelectMany, showToast, duplicateInPlace]
  );

  const handleDropToGround = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const set = new Set(ids);
      mutateObjects((prev) =>
        prev.map((o) => {
          if (!set.has(o.id) || o.locked) return o;
          const nextY =
            o.type === 'spawn' || o.type === 'prop_tree'
              ? 0
              : Number((Math.max(0.05, o.scale[1]) * 0.5).toFixed(2));
          return { ...o, position: [o.position[0], nextY, o.position[2]] };
        })
      );
      showToast(`วางวัตถุลงพื้นแล้ว (${ids.length} ชิ้น)`);
    },
    [mutateObjects, showToast]
  );

  const handleCombineCsg = useCallback(
    (operation: 'union' | 'intersect', sourceList: SceneObject[]) => {
      const eligible = sourceList.filter((o) => isCsgSupportedObject(o) && !o.locked);
      if (eligible.length < 2) {
        showToast('กรุณาเลือกอย่างน้อย 2 พาร์ทเพื่อรวมโมเดล (Union / Intersect)');
        return;
      }
      const combined = createCsgCombinedObject(eligible, operation, createId(operation));
      if (!combined) {
        showToast('ไม่สามารถรวม CSG ได้ (ต้องมีพาร์ทหลักที่ไม่เป็น Negate อย่างน้อย 1 ชิ้น)');
        return;
      }
      const removeIds = new Set(eligible.map((o) => o.id));
      mutateObjects((prev) => [...prev.filter((o) => !removeIds.has(o.id)), combined]);
      handleSelectSingle(combined.id);
      showToast(
        `${operation === 'intersect' ? 'Intersect' : 'Union'} สำเร็จ (${eligible.length} ชิ้น -> ${combined.name})`
      );
    },
    [mutateObjects, handleSelectSingle, showToast]
  );

  const handleSeparateCsg = useCallback(
    (id: string) => {
      const target = projectRef.current.objects.find((o) => o.id === id);
      if (!target || !target.csgRecipe) return;
      const parts = separateCsgObject(target, createId);
      if (!parts || parts.length === 0) return;
      mutateObjects((prev) => {
        const idx = prev.findIndex((o) => o.id === id);
        if (idx < 0) return [...prev, ...parts];
        return [...prev.slice(0, idx), ...parts, ...prev.slice(idx + 1)];
      });
      const newIds = parts.map((p) => p.id);
      handleSelectMany(newIds, newIds[0] ?? null);
      showToast(`แยกชิ้นส่วน CSG ออกเป็น ${parts.length} ชิ้นแล้ว`);
    },
    [mutateObjects, handleSelectMany, showToast]
  );

  const handleAlignCenterXZ = useCallback(
    (sourceList: SceneObject[]) => {
      const elig = sourceList.filter((o) => !o.locked);
      if (elig.length < 2) return;
      const cx = elig.reduce((acc, o) => acc + o.position[0], 0) / elig.length;
      const cz = elig.reduce((acc, o) => acc + o.position[2], 0) / elig.length;
      const set = new Set(elig.map((o) => o.id));
      mutateObjects((prev) =>
        prev.map((o) =>
          set.has(o.id)
            ? { ...o, position: [Number(cx.toFixed(2)), o.position[1], Number(cz.toFixed(2))] }
            : o
        )
      );
      showToast(`จัดกึ่งกลางแนว XZ (${elig.length} ชิ้น)`);
    },
    [mutateObjects, showToast]
  );

  const handleMatchBaseY = useCallback(
    (sourceList: SceneObject[]) => {
      const elig = sourceList.filter((o) => !o.locked);
      if (elig.length < 2) return;
      const bottomOf = (o: SceneObject) =>
        o.type === 'spawn' || o.type === 'prop_tree' || o.csgRecipe
          ? o.position[1]
          : o.position[1] - Math.max(0.05, o.scale[1]) * 0.5;
      const minBottom = Math.min(...elig.map(bottomOf));
      const set = new Set(elig.map((o) => o.id));
      mutateObjects((prev) =>
        prev.map((o) => {
          if (!set.has(o.id)) return o;
          const halfH =
            o.type === 'spawn' || o.type === 'prop_tree' || o.csgRecipe
              ? 0
              : Math.max(0.05, o.scale[1]) * 0.5;
          return { ...o, position: [o.position[0], Number((minBottom + halfH).toFixed(2)), o.position[2]] };
        })
      );
      showToast(`เรียงฐานวัตถุให้เสมอกัน (${elig.length} ชิ้น)`);
    },
    [mutateObjects, showToast]
  );

  const handleFlipX = useCallback(
    (sourceList: SceneObject[]) => {
      const elig = sourceList.filter((o) => !o.locked);
      if (elig.length === 0) return;
      const cx = elig.reduce((acc, o) => acc + o.position[0], 0) / elig.length;
      const set = new Set(elig.map((o) => o.id));
      mutateObjects((prev) =>
        prev.map((o) =>
          set.has(o.id)
            ? {
                ...o,
                position: [Number((2 * cx - o.position[0]).toFixed(2)), o.position[1], o.position[2]],
                rotation: [o.rotation[0], Number((-o.rotation[1]).toFixed(4)), o.rotation[2]],
              }
            : o
        )
      );
      showToast(`กลับด้านแนวแกน X (${elig.length} ชิ้น)`);
    },
    [mutateObjects, showToast]
  );

  // Studio Context Menu Actions (Right-Click / Long-Press)
  const handleContextCopy = useCallback(
    (id: string) => {
      const obj = projectRef.current.objects.find((o) => o.id === id);
      if (!obj) return;
      setClipboardObject(deepClone(obj));
      showToast(`คัดลอก "${obj.name}" แล้ว`);
    },
    [showToast]
  );

  const handleContextPaste = useCallback(() => {
    if (!clipboardObject) return;
    const copy: SceneObject = {
      ...deepClone(clipboardObject),
      id: createId(clipboardObject.type),
      name: `${clipboardObject.name}_paste`,
      position: [
        clipboardObject.position[0] + 2,
        clipboardObject.position[1],
        clipboardObject.position[2],
      ],
    };
    mutateObjects((prev) => [...prev, copy]);
    handleSelectSingle(copy.id);
    showToast(`วาง "${copy.name}" ลงฉากแล้ว`);
  }, [clipboardObject, handleSelectSingle, mutateObjects, showToast]);

  const handleContextApplyTexture = useCallback(
    (id: string, rawInput: string) => {
      const clean = rawInput.trim();
      if (!clean) return;
      const resolved = resolveTextureByInput(clean);
      if (resolved?.builtinTextureId) {
        handleUpdateObject(id, {
          textureId: resolved.builtinTextureId,
          customTextureAssetId: undefined,
        });
        showToast(`ใส่เทกเจอร์ "${resolved.builtinTextureId}" แล้ว`);
      } else {
        handleUpdateObject(id, {
          textureId: undefined,
          customTextureAssetId: resolved?.customAssetId || clean,
        });
        showToast(`ใส่เทกเจอร์รหัส "${clean}" แล้ว`);
      }
    },
    [handleUpdateObject, showToast]
  );

  const handleContextAddDecal = useCallback(
    (id: string, face: DecalFace, rawInput: string) => {
      const clean = rawInput.trim();
      if (!clean) return;
      const target = projectRef.current.objects.find((o) => o.id === id);
      if (!target) return;
      const resolved = resolveTextureByInput(clean);
      const isDirectUrl = /^data:|^https?:|^blob:|^\.?\//i.test(clean);
      const decal: PartDecalConfig = {
        id: createId('decal'),
        face,
        ...(resolved?.builtinTextureId ? { textureId: resolved.builtinTextureId } : {}),
        ...(resolved?.customAssetId
          ? { assetId: resolved.customAssetId }
          : !resolved?.builtinTextureId
          ? isDirectUrl
            ? { imageUrl: clean }
            : { assetId: clean }
          : {}),
        opacity: 1,
      };
      handleUpdateObject(id, { decals: [...(target.decals || []), decal] });
      showToast(`ติด Decal บนด้าน ${face} แล้ว`);
    },
    [handleUpdateObject, showToast]
  );

  const handleContextAddSound = useCallback(
    (id: string, rawInput: string) => {
      const clean = rawInput.trim();
      if (!clean) return;
      const target = projectRef.current.objects.find((o) => o.id === id);
      if (!target) return;
      const resolved = resolveSoundByInput(clean);
      const soundRef = resolved?.customAssetId || resolved?.presetId || clean;
      handleUpdateObject(id, {
        sounds: [
          ...(target.sounds || []),
          {
            id: createId('snd'),
            name: resolved?.label || clean,
            assetId: soundRef,
            soundId: soundRef,
            volume: 0.75,
            pitch: 1.0,
            loop: false,
            looped: false,
            playOnStart: false,
            playing: false,
          },
        ],
      });
      showToast(`เพิ่มเสียง "${resolved?.label || clean}" ลงใน "${target.name}" แล้ว`);
    },
    [handleUpdateObject, showToast]
  );

  const handleContextAddEffect = useCallback(
    (id: string, effectType: PartEffectType) => {
      const target = projectRef.current.objects.find((o) => o.id === id);
      if (!target) return;
      handleUpdateObject(id, {
        effects: [
          ...(target.effects || []),
          {
            id: createId('fx'),
            type: effectType,
            enabled: true,
            color: effectType === 'fire' ? '#fb923c' : effectType === 'volumetric_cone' ? '#fff7d6' : '#ffffff',
            rate: 16,
            size: 0.7,
            speed: 1.2,
            intensity: 1.0,
          },
        ],
      });
      showToast(`เพิ่มเอฟเฟค "${effectType}" ลงใน "${target.name}" แล้ว`);
    },
    [handleUpdateObject, showToast]
  );

  const handleLinkObjectToNode = useCallback(
    (obj: SceneObject) => {
      const tag = obj.triggerTag || `part_${obj.id.slice(-5)}`;
      if (!obj.triggerTag) {
        handleUpdateObject(obj.id, { triggerTag: tag });
      }
      const evId = createId('node');
      const actId = createId('node');
      const baseX = 120 + (projectRef.current.nodes.length % 3) * 260;
      const baseY = 90 + Math.floor(projectRef.current.nodes.length / 2) * 140;
      markProjectEdited((p) => ({
        ...p,
        nodes: [
          ...p.nodes,
          {
            id: evId,
            kind: 'event_touch',
            title: `เมื่อแตะ ${obj.name}`,
            x: baseX,
            y: baseY,
            config: { tag },
          },
          {
            id: actId,
            kind: 'action_toast',
            title: `แจ้งเตือน (${obj.name})`,
            x: baseX + 260,
            y: baseY,
            config: { message: `สัมผัส ${obj.name} แล้ว!` },
          },
        ],
        edges: [
          ...p.edges,
          {
            id: createId('edge'),
            fromNodeId: evId,
            toNodeId: actId,
            fromPort: 'out',
            toPort: 'in',
          },
        ],
        updatedAt: Date.now(),
      }));
      setRibbonTab('logic');
      setMode('nodes');
      showToast(`สร้างโหนดเชื่อมกับ "${obj.name}" แล้ว`);
    },
    [handleUpdateObject, markProjectEdited, showToast]
  );

  const handleAddScriptToObject = useCallback(
    (obj: SceneObject) => {
      const tag = obj.triggerTag || `part_${obj.id.slice(-5)}`;
      if (!obj.triggerTag) {
        handleUpdateObject(obj.id, { triggerTag: tag });
      }
      const scriptId = createId('script');
      const scriptName = `${obj.name}_Logic.kscript`;
      const starterCode = `-- Script attached to "${obj.name}" (tag: "${tag}")\nlocal partName = "${obj.name}"\n\non("touchTrigger", function(ev)\n  if ev.objectId == "${obj.id}" or ev.tag == "${tag}" then\n    UI.toast("แตะพาร์ท " .. partName)\n    Audio.play("collect_chime")\n    Effects.emit("${obj.id}", "sparkles")\n  end\nend)\n`;
      markProjectEdited((p) => ({
        ...p,
        scripts: [
          ...p.scripts,
          {
            id: scriptId,
            name: scriptName,
            enabled: true,
            code: starterCode,
            updatedAt: Date.now(),
          },
        ],
        objects: p.objects.map((o) =>
          o.id === obj.id
            ? {
                ...o,
                triggerTag: o.triggerTag || tag,
                linkedScriptIds: [...(o.linkedScriptIds || []), scriptId],
              }
            : o
        ),
        updatedAt: Date.now(),
      }));
      setRibbonTab('logic');
      setMode('code');
      showToast(`เพิ่มสคริปต์ "${scriptName}" ให้ "${obj.name}" แล้ว`);
    },
    [handleUpdateObject, markProjectEdited, showToast]
  );

  const handleOpenTeamSetupModal = useCallback(() => {
    if (!authToken || !authUser) {
      openAccountModal('account');
      showToast('กรุณาเข้าสู่ระบบก่อนตั้งค่า Team Create');
      return;
    }
    const cur = projectRef.current;
    setTeamCodeDraft(cur.teamCreate?.inviteCode || '');
    setTeamAllowedNamesDraft((cur.teamCreate?.allowedUsernames || []).join(', '));
    setShowTeamSetupModal(true);
  }, [authToken, authUser, openAccountModal, showToast]);

  const handleSaveTeamSetupFromStudio = useCallback(async () => {
    if (!authToken || !authUser) {
      openAccountModal('account');
      showToast('กรุณาเข้าสู่ระบบก่อนเปิดรหัสทีม');
      return;
    }
    const cur = projectRef.current;
    const cleanCode = teamCodeDraft.trim().toUpperCase();
    if (cleanCode && cleanCode.length < 4) {
      showToast('รหัสโปรเจกต์ต้องมีอย่างน้อย 4 ตัวอักษร (A-Z / 0-9)');
      return;
    }
    setTeamSetupBusy(true);
    try {
      const res = await fetch('/api/studio/team/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          projectId: cur.id,
          projectName: cur.name,
          project: cur,
          projectCode: cleanCode || undefined,
          allowedUsernames: teamAllowedNamesDraft.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; team?: TeamCreateConfig; error?: string };
      if (!res.ok || !data.ok || !data.team) {
        showToast(data.error || 'บันทึกรหัสทีมไม่สำเร็จ');
        return;
      }
      setProject((p) => ({ ...p, teamCreate: data.team, updatedAt: Date.now() }));
      setTeamCodeDraft(data.team.inviteCode);
      setShowTeamSetupModal(false);
      try {
        await navigator.clipboard?.writeText(data.team.inviteCode);
        showToast(`บันทึก Team Create แล้ว! คัดลอกรหัสโปรเจกต์ ${data.team.inviteCode} ให้เพื่อนได้เลย`);
      } catch {
        showToast(`เปิด Team Create แล้ว · รหัสโปรเจกต์: ${data.team.inviteCode}`);
      }
    } catch {
      showToast('เชื่อมต่อเซิร์ฟเวอร์ทีมไม่สำเร็จ');
    } finally {
      setTeamSetupBusy(false);
    }
  }, [authToken, authUser, openAccountModal, showToast, teamAllowedNamesDraft, teamCodeDraft]);

  // Studio keyboard shortcuts in Editor Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (appViewRef.current !== 'editor') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && mode === 'scene') {
        e.preventDefault();
        const selectable = projectRef.current.objects.filter((o) => !o.locked && o.visible).map((o) => o.id);
        handleSelectMany(selectable, selectable[selectable.length - 1] ?? null);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        const activeIds = selectedIds.length > 0 ? selectedIds : selectedId ? [selectedId] : [];
        if (activeIds.length > 0) {
          e.preventDefault();
          if (activeIds.length > 1) handleDuplicateSelectedBatch(activeIds);
          else handleDuplicateObject(activeIds[0]);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' && mode === 'scene') {
        e.preventDefault();
        setTransformSpace((prev) => {
          const next = prev === 'world' ? 'local' : 'world';
          showToast(`Transform Space: ${next === 'local' ? 'Local' : 'World'}`);
          return next;
        });
        return;
      }
      if (e.key === 'Escape' && mode === 'scene') {
        handleSelectMany([], null);
        return;
      }
      if (e.key === 'Delete' && mode === 'scene') {
        const activeIds = selectedIds.length > 0 ? selectedIds : selectedId ? [selectedId] : [];
        if (activeIds.length > 1) handleDeleteBatch(activeIds);
        else if (activeIds.length === 1) handleDeleteObject(activeIds[0]);
      } else if (e.key.toLowerCase() === 'w' && mode === 'scene') {
        setGizmoMode('translate');
      } else if (e.key.toLowerCase() === 'e' && mode === 'scene') {
        setGizmoMode('rotate');
      } else if (e.key.toLowerCase() === 'r' && mode === 'scene') {
        setGizmoMode('scale');
      } else if (e.key.toLowerCase() === 'f' && selectedId && mode === 'scene') {
        viewportRef.current?.focusObject(selectedId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedId,
    selectedIds,
    mode,
    handleUndo,
    handleRedo,
    handleDuplicateObject,
    handleDuplicateSelectedBatch,
    handleDeleteObject,
    handleDeleteBatch,
    handleSelectMany,
    showToast,
  ]);

  const selectedObject = useMemo(
    () => project.objects.find((o) => o.id === selectedId) ?? null,
    [project.objects, selectedId]
  );

  const selectedObjects = useMemo(() => {
    const ids = selectedIds.length > 0 ? selectedIds : selectedId ? [selectedId] : [];
    const set = new Set(ids);
    return project.objects.filter((o) => set.has(o.id));
  }, [project.objects, selectedId, selectedIds]);

  const graphicsProfile = useMemo(
    () => deriveGraphicsProfile(project.graphicsLevel),
    [project.graphicsLevel]
  );

  const handleSceneReady = useCallback(() => {
    setLoadingStages((prev) => (prev.sceneReady ? prev : { ...prev, sceneReady: true }));
  }, []);

  const handleChatReady = useCallback(() => {
    setLoadingStages((prev) => (prev.chatReady ? prev : { ...prev, chatReady: true }));
  }, []);

  const handleConfirmedMessage = useCallback((msg: ChatMessage, isOwn: boolean) => {
    // Attach true 3D billboard bubble above the sender's head facing every viewer
    viewportRef.current?.showPlayerBubble(msg.senderId, msg.text, isOwn);
  }, []);

  const handleTriggerTouch = useCallback(
    (tag: string, objectId: string) => {
      const obj = projectRef.current.objects.find((o) => o.id === objectId);
      const partName = obj?.name || '';
      pushLog({
        level: 'event',
        source: 'Trigger',
        message: `แตะแท็ก "${tag}"${partName ? ` · พาร์ท "${partName}"` : ''} (${objectId})`,
      });
      sandboxRef.current?.emit('touchTrigger', { tag, objectId, partName });
    },
    [pushLog]
  );

  const handleCollectItem = useCallback(
    (obj: SceneObject) => {
      const name = obj.itemName || obj.name;
      const color = obj.itemColor || obj.material.color;
      addInventoryItem(name, color, 1, obj);
      showToast(`เก็บ "${name}" เข้าช่องเก็บของแล้ว (กดเลือกเพื่อถือในมือ)`);
    },
    [addInventoryItem, showToast]
  );

  const handleChatEvent = useCallback((msg: ChatMessage) => {
    if (appViewRef.current === 'playing') {
      sandboxRef.current?.emit('chatMessage', {
        senderName: msg.senderName,
        text: msg.text,
      });
    }
  }, []);

  const handleUseInventorySlot = (idx: number) => {
    const item = inventory[idx];
    if (!item) return;
    if (equippedSlot === idx || activeSlot === idx) {
      setEquippedSlot(null);
      setActiveSlot(null);
      return;
    }
    setActiveSlot(idx);
    setEquippedSlot(idx);
    sandboxRef.current?.emit('itemUsed', {
      name: item.name,
      color: item.color,
      count: item.count,
      sourceObjectId: item.sourceObjectId,
    });
  };

  const handleDropInventoryItem = (idx: number) => {
    setInventory((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setActiveSlot((cur) => (cur === null || cur === idx ? null : cur > idx ? cur - 1 : cur));
      setEquippedSlot((cur) => (cur === null || cur === idx ? null : cur > idx ? cur - 1 : cur));
      return next;
    });
  };

  const handleLoadProject = useCallback(
    (next: ProjectPackage, notice: string, ownerTampered?: boolean) => {
      if (ownerTampered) {
        const msg = 'ตรวจพบการแก้ไขไฟล์จากภายนอก — ล็อกโหมดแก้ไขเพื่อความปลอดภัย';
        enterPlayMode(next);
        showToast(msg);
        pushLog({ level: 'warn', source: 'Security', message: msg });
        return;
      }
      if (!canEditProject(next)) {
        const msg = `เกมนี้เป็นของ "${next.ownerName || 'ผู้สร้างอื่น'}" — เปิดได้เฉพาะโหมดเล่นเพื่อป้องกันการคัดลอก`;
        enterPlayMode(next);
        showToast(msg);
        pushLog({ level: 'warn', source: 'Security', message: msg });
        return;
      }
      if (!authUser) {
        enterPlayMode(next);
        openAccountModal('account');
        showToast('กรุณาเข้าสู่ระบบก่อนแก้ไขเกม — เปิดโหมดเล่นให้แทน');
        return;
      }
      saveProjectLocal(next).then(() => refreshLocalProjects());
      hasEditedInSessionRef.current = true;
      setProject(next);
      setSelectedId(null);
      setSelectedIds([]);
      setUndoStack([]);
      setRedoStack([]);
      setMode('scene');
      setRibbonTab('home');
      setAppView('editor');
      showToast(notice);
      pushLog({ level: 'info', source: 'Storage', message: notice });
    },
    [authUser, canEditProject, enterPlayMode, openAccountModal, pushLog, refreshLocalProjects, showToast]
  );

  const handleNewFromTemplate = useCallback(
    (_tpl: 'blank') => {
      if (!authUser) {
        openAccountModal('account');
        showToast('กรุณาสมัครสมาชิกหรือเข้าสู่ระบบก่อนสร้างและแก้ไขเกม');
        return;
      }
      const next: ProjectPackage = {
        ...createBlankBaseplateProject(effectiveCreator),
        scriptLanguage: accountSettings.defaultScriptLanguage,
      };
      handleLoadProject(next, `สร้างเกมใหม่ "${next.name}" แล้ว`);
    },
    [
      accountSettings.defaultScriptLanguage,
      authUser,
      effectiveCreator,
      handleLoadProject,
      openAccountModal,
      showToast,
    ]
  );

  const handleChangeGraphicsLevel = useCallback(
    (level: number) => {
      const clamped = Math.max(1, Math.min(10, Math.round(level)));
      if (appViewRef.current === 'editor' && canEditProject(projectRef.current)) {
        hasEditedInSessionRef.current = true;
      }
      setProject((p) => ({ ...p, graphicsLevel: clamped, updatedAt: Date.now() }));
      setAccountSettings((prev) => ({ ...prev, graphicsLevel: clamped }));
    },
    [canEditProject]
  );

  const handleRenameProject = useCallback(
    (name: string) => {
      if (!canEditProject(projectRef.current)) return;
      hasEditedInSessionRef.current = true;
      setProject((p) =>
        buildSignedPackage({
          id: p.id,
          name,
          description: p.description,
          ownerId: p.ownerId,
          ownerName: p.ownerName,
          thumbnail: p.thumbnail,
          scriptLanguage: p.scriptLanguage || 'hybrid',
          animations: p.animations || [],
          playerAnimations: p.playerAnimations,
          objects: p.objects,
          nodes: p.nodes,
          edges: p.edges,
          scripts: p.scripts,
          systems: p.systems,
          lighting: p.lighting,
          quality: p.quality,
          graphicsLevel: p.graphicsLevel,
          experience: p.experience,
          teamCreate: p.teamCreate,
        })
      );
    },
    [canEditProject]
  );

  const handleBakeLights = useCallback(() => {
    const count = viewportRef.current?.bakeLights() ?? 0;
    markProjectEdited((p) => ({
      ...p,
      lighting: { ...p.lighting, bakeStaticLights: true, bakedAt: Date.now() },
      updatedAt: Date.now(),
    }));
    showToast(`Bake แสงนิ่งเรียบร้อย (${count} ดวง)`);
    pushLog({ level: 'info', source: 'Lighting', message: `อบแสงนิ่งล่วงหน้าสำเร็จ ${count} ดวง` });
  }, [markProjectEdited, pushLog, showToast]);

  const handleFallDamage = useCallback(
    (amount: number) => {
      if (!projectRef.current.systems.health?.enabled || !projectRef.current.systems.health?.fallDamage) return;
      setPlayerHealth((cur) => {
        const maxHp = projectRef.current.systems.health?.maxHealth ?? 100;
        const next = Math.max(0, cur - amount);
        if (next <= 0) {
          viewportRef.current?.respawnPlayer();
          showToast('ตกจากที่สูง! เกิดใหม่ที่จุดเริ่มต้น');
          return maxHp;
        }
        return next;
      });
    },
    [showToast]
  );

  const openAnimationsStudio = useCallback((from: 'lobby' | 'editor') => {
    setAnimReturnTarget(from);
    setAppView('animations-studio');
    if (typeof window !== 'undefined' && !window.location.pathname.endsWith('/animations-studio')) {
      try {
        window.history.pushState({ view: 'animations-studio' }, '', '/animations-studio');
      } catch {
        // ignore sandboxed iframe history errors
      }
    }
  }, []);

  const closeAnimationsStudio = useCallback(() => {
    setAppView(animReturnTarget);
    if (typeof window !== 'undefined' && window.location.pathname.endsWith('/animations-studio')) {
      try {
        window.history.pushState({ view: animReturnTarget }, '', '/');
      } catch {
        // ignore
      }
    }
  }, [animReturnTarget]);

  const openAdvanceModeling = useCallback((from: 'lobby' | 'editor') => {
    setModelingReturnTarget(from);
    setAppView('advance-modeling');
    if (typeof window !== 'undefined' && !window.location.pathname.endsWith('/advance-modeling')) {
      try {
        window.history.pushState({ view: 'advance-modeling' }, '', '/advance-modeling');
      } catch {
        // ignore sandboxed iframe history errors
      }
    }
  }, []);

  const closeAdvanceModeling = useCallback(() => {
    setAppView(modelingReturnTarget);
    if (typeof window !== 'undefined' && window.location.pathname.endsWith('/advance-modeling')) {
      try {
        window.history.pushState({ view: modelingReturnTarget }, '', '/');
      } catch {
        // ignore
      }
    }
  }, [modelingReturnTarget]);

  const handlePlayGuiAction = useCallback(
    (el: GuiElement, inputValue?: string) => {
      const action = el.actionType || 'none';
      if (action === 'emit_event') {
        sandboxRef.current?.emit('guiClick', {
          id: el.id,
          name: el.name,
          eventName: el.actionEventName || el.name,
          text: inputValue ?? el.text ?? '',
          value: el.actionValue ?? '',
        });
      } else if (action === 'notify') {
        showToast(el.actionValue || inputValue || el.text || el.name);
      } else if (action === 'add_score') {
        const amt = Number.parseInt(el.actionValue || '10', 10);
        const delta = Number.isFinite(amt) ? amt : 10;
        setGuiBonusScore((cur) => cur + delta);
        showToast(`${delta >= 0 ? '+' : ''}${delta} คะแนน`);
      } else if (action === 'heal') {
        const amt = Math.max(1, Number.parseInt(el.actionValue || '20', 10) || 20);
        setPlayerHealth((cur) => {
          const maxHpNow = projectRef.current.systems.health?.maxHealth ?? 100;
          return Math.min(maxHpNow, cur + amt);
        });
        showToast(`+${amt} HP`);
      } else if (action === 'damage') {
        const amt = Math.max(1, Number.parseInt(el.actionValue || '20', 10) || 20);
        setPlayerHealth((cur) => {
          const maxHpNow = projectRef.current.systems.health?.maxHealth ?? 100;
          const next = Math.max(0, cur - amt);
          if (next <= 0) {
            viewportRef.current?.respawnPlayer();
            showToast('พลังชีวิตหมด! เกิดใหม่ที่จุดเริ่มต้น');
            return maxHpNow;
          }
          return next;
        });
      } else if (action === 'respawn') {
        viewportRef.current?.respawnPlayer();
        setPlayerHealth(projectRef.current.systems.health?.maxHealth ?? 100);
        showToast('กลับจุดเกิดแล้ว');
      } else if (action === 'play_sound') {
        void soundEngine.playSoundByIdOrName(el.actionValue || 'click');
      }
    },
    [showToast]
  );

  const handleRibbonSwitch = (tab: StudioRibbonTab) => {
    setRibbonTab(tab);
    if (tab === 'home' || tab === 'model') setMode('scene');
    else if (tab === 'logic') {
      if (mode !== 'nodes' && mode !== 'code') setMode('nodes');
    } else if (tab === 'gui') setMode('gui');
    else if (tab === 'ai') setMode('ai');
    else if (tab === 'systems') setMode('systems');
  };

  const handleRunCommand = () => {
    const cmd = commandInput.trim();
    if (!cmd) return;
    const lower = cmd.toLowerCase();
    setCommandInput('');
    setShowOutput(true);

    if (lower === 'help') {
      pushLog({
        level: 'info',
        source: 'Command',
        message: 'คำสั่ง: help · count · clear · focus · add block · add coin · add tree · add pad',
      });
    } else if (lower === 'count') {
      pushLog({
        level: 'info',
        source: 'Command',
        message: `ฉากนี้มี ${project.objects.length} วัตถุ · ${project.nodes.length} โหนด · ${project.scripts.length} สคริปต์`,
      });
    } else if (lower === 'clear') {
      setOutputLogs([]);
    } else if (lower === 'focus' && selectedId) {
      viewportRef.current?.focusObject(selectedId);
      pushLog({ level: 'info', source: 'Command', message: `โฟกัสกล้องไปยัง ${selectedId}` });
    } else if (lower === 'add block') {
      handleAddObject('block');
      pushLog({ level: 'event', source: 'Command', message: 'เพิ่มบล็อกลงฉากแล้ว' });
    } else if (lower === 'add coin') {
      handleAddObject('collectible');
      pushLog({ level: 'event', source: 'Command', message: 'เพิ่มเหรียญลงฉากแล้ว' });
    } else if (lower === 'add tree') {
      handleAddObject('prop_tree');
      pushLog({ level: 'event', source: 'Command', message: 'เพิ่มต้นไม้ลงฉากแล้ว' });
    } else if (lower === 'add pad') {
      handleAddObject('trigger');
      pushLog({ level: 'event', source: 'Command', message: 'เพิ่มแท่นดีดตัวลงฉากแล้ว' });
    } else {
      pushLog({ level: 'warn', source: 'Command', message: `ไม่รู้จักคำสั่ง "${cmd}" (พิมพ์ help เพื่อดูรายการ)` });
    }
  };

  // Friends and profile belong to the main menu only.
  const socialModals = (
    <>
      <FriendsModal
        isOpen={showFriendsModal}
        onClose={() => setShowFriendsModal(false)}
        currentUserId={localUserId}
        currentUsername={localUsername}
        friends={friends}
        requests={friendRequests}
        allPlayers={leaderboardEntries}
        onAcceptRequest={handleAcceptRequest}
        onDeclineRequest={handleDeclineRequest}
        onRemoveFriend={handleRemoveFriend}
        onSendFriendRequest={handleSendFriendRequest}
        onViewProfile={(entry) => {
          setSelectedProfilePlayer(entry);
          setShowProfileModal(true);
        }}
      />

      <PlayerProfileModal
        isOpen={showProfileModal}
        onClose={() => {
          setShowProfileModal(false);
          setSelectedProfilePlayer(null);
        }}
        player={selectedProfilePlayer}
        currentUserId={localUserId}
        isFriend={friends.some((f) => f.userId === selectedProfilePlayer?.userId)}
        onAddFriend={(userId, username, outfit) => handleAddFriend(userId, username, outfit)}
        onRemoveFriend={handleRemoveFriend}
        onCustomizeAvatar={() => setWardrobeOpen(true)}
      />
    </>
  );

  const detectedLanguage = detectedCountry
    ? mapCountryToLanguage(detectedCountry)
    : localGeo.language;

  const renderActiveView = () => {
    // ---------- 1) LOBBY VIEW (Default Landing) ----------
    if (appView === 'lobby') {
      return (
        <>
          <GameLobby
            creator={effectiveCreator}
            authUser={authUser}
            authToken={authToken}
            starterGames={starterGames}
            localProjects={localProjects}
            recentlyPlayed={recentlyPlayed}
            friends={friends}
            friendRequests={friendRequests}
            equippedOutfit={equippedOutfit}
            isOwned={isOwnedByMe}
            onPlayStarter={(game) => enterPlayMode(game, 'template')}
            onPlayLocal={handlePlayLocal}
            onPlayPublishedWeb={handlePlayPublishedWeb}
            onEditLocal={handleEditLocal}
            onConfigureLocal={handleConfigureLocal}
            onToggleGameAccess={handleChangePublishedAccess}
            onCreateNew={() => handleNewFromTemplate('blank')}
            onCreateFromTemplate={(tpl) => {
              if (!authUser) {
                openAccountModal('account');
                showToast('กรุณาเข้าสู่ระบบก่อนสร้างเกมจากแม่แบบ');
                return;
              }
              const cloned = cloneProjectAsOwned(tpl, effectiveCreator);
              handleLoadProject(cloned, `สร้างเกมใหม่จากแม่แบบ "${tpl.name}" แล้ว`);
            }}
            onOpenTeamProject={(teamProject, team, teamAuth) => {
              teamSessionRef.current = teamAuth ?? null;
              setTeamSession(teamAuth ?? null);
              const merged: ProjectPackage = {
                ...teamProject,
                teamCreate: team,
              };
              enterEditorMode(merged, 'build');
            }}
            onOpenStorage={() => setShowSaveModal(true)}
            onOpenWardrobe={() => setWardrobeOpen(true)}
            onOpenAnimationsStudio={() => openAnimationsStudio('lobby')}
            onOpenAdvanceModeling={() => openAdvanceModeling('lobby')}
            onOpenAccount={() => openAccountModal('account')}
            onOpenSettings={() => openAccountModal('settings')}
            onOpenLanguage={() => openAccountModal('language')}
            onOpenFriends={() => setShowFriendsModal(true)}
          onOpenProfile={() => {
            const me: LeaderboardEntry = {
              userId: localUserId,
              username: localUsername,
              score: 0,
              kills: 0,
              deaths: 0,
              level: 1,
              ping: 0,
              outfit: equippedOutfit,
              status: 'online',
            };
            setSelectedProfilePlayer(me);
            setShowProfileModal(true);
          }}
          onViewFriendProfile={(entry) => {
            setSelectedProfilePlayer(entry);
            setShowProfileModal(true);
          }}
          onToast={showToast}
        />

        <SaveCloudModal
          isOpen={showSaveModal}
          project={project}
          isOwnedCurrent={canEditCurrent}
          isOwnedProject={isOwnedByMe}
          onClose={() => setShowSaveModal(false)}
          onLoadProject={handleLoadProject}
          onNewFromTemplate={handleNewFromTemplate}
          onRenameProject={handleRenameProject}
        />

        <AccountSettingsModal
          open={accountModalOpen}
          initialTab={accountModalTab}
          user={authUser}
          authToken={authToken}
          settings={accountSettings}
          onClose={() => setAccountModalOpen(false)}
          onAuthChange={handleAuthChange}
          onUpdateSettings={handleUpdateAccountSettings}
          onOpenWardrobe={() => setWardrobeOpen(true)}
          onDownloadGameBundle={
            isOwnedCurrent
              ? async () => {
                  const res = await exportStandaloneHtmlBundle(project);
                  showToast(`ดาวน์โหลด "${res.fileName}" แล้ว`);
                }
              : undefined
          }
          onToast={showToast}
        />

        {wardrobeOpen && (
          <WardrobeModal
            currentOutfit={equippedOutfit}
            authToken={authToken}
            currentUsername={authUser?.username || null}
            studioObjects={project.objects}
            onEquipOutfit={handleEquipOutfit}
            onClose={() => setWardrobeOpen(false)}
            onRequireLogin={() => {
              setWardrobeOpen(false);
              openAccountModal('account');
            }}
            onToast={showToast}
          />
        )}

        {socialModals}

        {toast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-md bg-[#181b22] border border-blue-500/50 text-xs text-slate-100 shadow-lg pointer-events-none whitespace-nowrap max-w-[90vw] truncate">
            {toast.text}
          </div>
        )}
      </>
    );
  }

  // ---------- 1.5) STANDALONE BLENDER-STYLE ANIMATIONS STUDIO ----------
  if (appView === 'animations-studio') {
    return (
      <>
        <AnimationsStudio
          projectName={animReturnTarget === 'editor' ? project.name : undefined}
          objects={project.objects}
          studioAnimations={project.animations || []}
          returnTarget={animReturnTarget}
          onBack={closeAnimationsStudio}
          onExportToStudio={(clip) => {
            if (isOwnedCurrent) {
              markProjectEdited((p) => {
                const existing = p.animations || [];
                const idx = existing.findIndex((c) => c.id === clip.id);
                const next =
                  idx >= 0
                    ? existing.map((c, i) => (i === idx ? clip : c))
                    : [...existing, clip];
                return { ...p, animations: next, updatedAt: Date.now() };
              });
              showToast(`ส่งอนิเมชั่น "${clip.name}" เข้าสตูดิโอ "${project.name}" และบันทึกในคลังแล้ว`);
            } else {
              showToast(`บันทึกอนิเมชั่น "${clip.name}" ลงคลังแล้ว (นำเข้าได้ในสตูดิโอของคุณ)`);
            }
          }}
          onToast={showToast}
        />
        {toast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-md bg-[#181b22] border border-amber-500/60 text-xs text-slate-100 shadow-lg pointer-events-none whitespace-nowrap max-w-[90vw] truncate">
            {toast.text}
          </div>
        )}
      </>
    );
  }

  // ---------- 1.7) STANDALONE ADVANCE MODELING & RIGGING STUDIO ----------
  if (appView === 'advance-modeling') {
    return (
      <>
        <AdvanceModelingStudio
          returnTarget={modelingReturnTarget}
          projectName={modelingReturnTarget === 'editor' ? project.name : undefined}
          currentProjectId={modelingReturnTarget === 'editor' ? project.id : undefined}
          onBack={closeAdvanceModeling}
          onUploadToProject={async (targetProjId, obj) => {
            const loaded = await loadProjectLocal(targetProjId);
            if (!loaded) {
              showToast('ไม่พบโปรเจกต์เป้าหมายที่เลือก');
              return;
            }
            const nextProj: ProjectPackage = {
              ...loaded,
              objects: [...loaded.objects, obj],
              updatedAt: Date.now(),
            };
            await saveProjectLocal(nextProj);
            refreshLocalProjects();
            enterEditorMode(nextProj, 'build');
            setSelectedId(obj.id);
            setSelectedIds([obj.id]);
            if (typeof window !== 'undefined' && window.location.pathname.endsWith('/advance-modeling')) {
              try {
                window.history.pushState({ view: 'editor' }, '', '/');
              } catch {
                // ignore
              }
            }
            showToast(`อัปโหลดโมเดล "${obj.name}" เข้าโปรเจกต์ "${nextProj.name}" เรียบร้อย!`);
          }}
          onUploadToStudio={(obj) => {
            if (isOwnedCurrent && modelingReturnTarget === 'editor') {
              markProjectEdited((p) => ({
                ...p,
                objects: [...p.objects, obj],
                updatedAt: Date.now(),
              }));
              setSelectedId(obj.id);
              setSelectedIds([obj.id]);
              setAppView('editor');
              if (typeof window !== 'undefined' && window.location.pathname.endsWith('/advance-modeling')) {
                try {
                  window.history.pushState({ view: 'editor' }, '', '/');
                } catch {
                  // ignore
                }
              }
              showToast(`อัปโหลดโมเดล "${obj.name}" เข้าสตูดิโอ "${project.name}" แล้ว!`);
            } else if (canEditCurrent && modelingReturnTarget === 'editor') {
              markProjectEdited((p) => ({
                ...p,
                objects: [...p.objects, obj],
                updatedAt: Date.now(),
              }));
              setSelectedId(obj.id);
              setSelectedIds([obj.id]);
              setAppView('editor');
              if (typeof window !== 'undefined' && window.location.pathname.endsWith('/advance-modeling')) {
                try {
                  window.history.pushState({ view: 'editor' }, '', '/');
                } catch {
                  // ignore
                }
              }
              showToast(`อัปโหลดโมเดล "${obj.name}" เข้าโปรเจกต์ "${project.name}" แล้ว!`);
            } else {
              const effectiveCreator = authUser
                ? { id: authUser.id, name: authUser.username }
                : creator;
              const base = cloneProjectAsOwned(
                createBlankBaseplateProject(effectiveCreator),
                effectiveCreator
              );
              const nextProj: ProjectPackage = {
                ...base,
                name: `${obj.name} Scene`,
                objects: [...base.objects, obj],
                updatedAt: Date.now(),
              };
              enterEditorMode(nextProj, 'build');
              setSelectedId(obj.id);
              setSelectedIds([obj.id]);
              if (typeof window !== 'undefined' && window.location.pathname.endsWith('/advance-modeling')) {
                try {
                  window.history.pushState({ view: 'editor' }, '', '/');
                } catch {
                  // ignore
                }
              }
              showToast(`สร้างฉากใหม่พร้อมโมเดล "${obj.name}" ในสตูดิโอแล้ว!`);
            }
          }}
          onEquipWearable={(model, autoEquip, attachTo) => {
            if (!autoEquip) return;
            const piece: Custom3DPieceConfig = {
              id: `adv_piece_${model.id}`,
              name: model.name,
              source: 'studio',
              studioParts: model.parts,
              attachTo: (attachTo || 'torso') as OutfitAttachBone,
              position: [0, 0, 0],
              rotation: [0, 0, 0],
              scale: [1, 1, 1],
            };
            const existing = equippedOutfit.custom3dPieces || [];
            const nextPieces = [...existing.filter((p) => p.id !== piece.id), piece];
            handleEquipOutfit(
              {
                ...equippedOutfit,
                custom3dPieces: nextPieces,
              },
              model.name
            );
          }}
          onToast={showToast}
        />
        {toast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-md bg-[#181b22] border border-[#00a2ff]/60 text-xs text-slate-100 shadow-lg pointer-events-none whitespace-nowrap max-w-[90vw] truncate">
            {toast.text}
          </div>
        )}
      </>
    );
  }

  // ---------- 2) FULLSCREEN PLAY VIEW (With Real Staged Loading & 3D Billboard Chat) ----------
  if (appView === 'playing') {
    const healthEnabled = Boolean(project.systems.health?.enabled);
    const maxHp = project.systems.health?.maxHealth ?? 100;
    const bubbleEnabled =
      accountSettings.showSpeechBubbles && project.systems.chat.bubbleEnabled !== false;

    return (
      <div className="fixed inset-0 h-dvh w-dvw overflow-hidden bg-[#0d1016] text-[#f1f5f9]">
        <EngineViewport
          key={`play_${playSessionKey}`}
          ref={viewportRef}
          objects={project.objects}
          animations={project.animations || []}
          selectedId={null}
          isPlaying
          gizmoMode="translate"
          snapEnabled={false}
          lighting={project.lighting}
          graphicsLevel={project.graphicsLevel}
          cameraSensitivity={cameraSensitivity}
          physicsConfig={project.systems.physics}
          cameraConfig={project.systems.camera}
          playerOutfit={equippedOutfit}
          audioConfig={project.systems.audio}
          playerAnimations={project.systems.playerAnimations}
          focusSharpnessEnabled={accountSettings.focusSharpnessEnabled !== false}
          maxFpsMode={Boolean(accountSettings.maxFpsMode)}
          playerShadowSharpness={accountSettings.playerShadowSharpness ?? 0}
          equippedTool={equippedSlot !== null ? inventory[equippedSlot] ?? null : null}
          chatBubbleEnabled={bubbleEnabled}
          chatBubbleMaxDist={project.systems.chat.bubbleMaxDist}
          showOtherPlayers={
            accountSettings.showOtherPlayers && project.systems.chat.allowCrossPlatform !== false
          }
          onFallDamage={handleFallDamage}
          onLocalPose={(pose) => {
            sendPoseRef.current?.(pose);
            const sws = studioWsRef.current;
            if (sws && sws.readyState === WebSocket.OPEN) {
              sws.send(JSON.stringify({ type: 'studio:test_pose', isTesting: true, pose }));
            }
          }}
          studioCollaborators={remoteStudioCollaborators}
          onSceneReady={handleSceneReady}
          onSelectObject={() => {}}
          onCommitTransform={() => {}}
          onTriggerTouch={handleTriggerTouch}
          onCollectItem={handleCollectItem}
          onStatsUpdate={setRenderStats}
        />

        {/* Unified Top-Right HUD Stack: HP bar + controls + Leaderboard toggle + smooth collapsible panel */}
        <div className="absolute safe-top-right z-20 flex flex-col items-end gap-2 max-w-[48dvw] sm:max-w-none pointer-events-none">
          <div className="flex items-center justify-end gap-1.5 flex-wrap pointer-events-auto">
            {healthEnabled && (
              <div className="play-hud-glass flex items-center gap-2 px-3 py-1.5 rounded-xl text-[11px] font-mono-num">
                <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400/40 shrink-0" />
                <div className="hidden sm:block w-16 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      playerHealth / Math.max(1, maxHp) > 0.55
                        ? 'bg-emerald-400'
                        : playerHealth / Math.max(1, maxHp) > 0.25
                        ? 'bg-amber-400'
                        : 'bg-rose-400'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, (playerHealth / Math.max(1, maxHp)) * 100))}%` }}
                  />
                </div>
                <span className="text-slate-50 font-semibold">{playerHealth}</span>
                <span className="text-slate-400">/{maxHp}</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setAccountSettings((prev) => {
                  const next = !prev.maxFpsMode;
                  try {
                    localStorage.setItem('korabox_max_fps', next ? '1' : '0');
                  } catch {
                    // ignore
                  }
                  showToast(next ? 'เปิดโหมดรีด FPS สูงสุดแล้ว' : 'ปิดโหมดรีด FPS สูงสุด (คืนภาพคมชัด)');
                  return { ...prev, maxFpsMode: next };
                });
              }}
              title="สลับโหมดรีด FPS สูงสุด (Max FPS)"
              className={`play-hud-glass play-hud-btn flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer ${
                accountSettings.maxFpsMode
                  ? '!bg-amber-500/25 !border-amber-400/70 text-amber-200'
                  : 'text-slate-200 hover:!border-white/25'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{accountSettings.maxFpsMode ? 'MAX FPS' : 'FPS'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAccountSettings((prev) => {
                  const next = prev.focusSharpnessEnabled === false;
                  try {
                    localStorage.setItem('korabox_focus_sharpness', next ? '1' : '0');
                  } catch {
                    // ignore
                  }
                  showToast(next ? 'เปิดคมชัดเฉพาะจุดบนจอแล้ว' : 'ปิดคมชัดเฉพาะจุดบนจอแล้ว');
                  return { ...prev, focusSharpnessEnabled: next };
                });
              }}
              title="เปิด/ปิด คมชัดเฉพาะจุดบนจอ (Focus Sharpness)"
              className={`play-hud-glass play-hud-btn hidden sm:flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer ${
                accountSettings.focusSharpnessEnabled !== false
                  ? '!bg-sky-500/22 !border-sky-400/60 text-sky-200'
                  : 'text-slate-400 hover:!border-white/25 hover:text-slate-200'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Sharp</span>
            </button>
            <div className="play-hud-glass hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl text-[11px] text-slate-300 font-mono-num">
              <span className="text-emerald-300">{renderStats.fps} FPS</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>{t('play.controlsHint')}</span>
            </div>
            <button
              type="button"
              onClick={() => setShowLeaderboard((p) => !p)}
              className={`play-hud-glass play-hud-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
                showLeaderboard
                  ? '!bg-amber-500/25 !border-amber-400/65 text-amber-100'
                  : 'text-slate-100 hover:!border-white/25'
              }`}
              title={`${t('play.leaderboard')} (Tab)`}
              aria-label={t('play.leaderboard')}
            >
              <span className="text-amber-300">🏆</span>
              <span className="hidden sm:inline">{t('play.leaderboard')}</span>
              <span className="px-1.5 py-0.5 rounded-md bg-white/[0.08] text-[10px] font-mono-num">
                {leaderboardEntries.length}
              </span>
            </button>
          </div>

          <LeaderboardWidget
            isOpen={showLeaderboard}
            onClose={() => setShowLeaderboard(false)}
            entries={leaderboardEntries}
            currentUserId={localUserId}
          />
        </div>

        {/* Creator-built ScreenGui elements rendered live during Play Mode */}
        <PlayGuiOverlay guis={project.guis || []} onAction={handlePlayGuiAction} />

        {/* Top-left Play Menu + Animated Quick Settings + ChatDrawer */}
        <div className="absolute safe-top-left z-20 flex flex-col items-start gap-2 max-w-[52dvw] sm:max-w-none pointer-events-auto">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setShowQuickSettings(false);
                setAppView('lobby');
              }}
              className="play-hud-glass play-hud-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl hover:!border-white/25 text-xs font-medium text-slate-100 cursor-pointer whitespace-nowrap"
              title={t('play.backLobby')}
            >
              <Home className="w-3.5 h-3.5 text-sky-300" />
              <span className="hidden sm:inline">{t('play.backLobby')}</span>
            </button>

            {canEditCurrent ? (
              <button
                type="button"
                onClick={() => enterEditorMode(project, 'build')}
                className="play-hud-glass play-hud-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl hover:!border-white/25 text-xs font-medium text-slate-100 cursor-pointer whitespace-nowrap"
                title={t('play.editGame')}
              >
                <Wrench className="w-3.5 h-3.5 text-amber-300" />
                <span className="hidden sm:inline">{t('play.editGame')}</span>
              </button>
            ) : (
              <span
                className="play-hud-glass flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs text-slate-400 select-none whitespace-nowrap"
                title={t('play.playOnly')}
              >
                <Lock className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('play.playOnly')}</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowQuickSettings((p) => !p)}
              className={`play-hud-glass play-hud-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap ${
                showQuickSettings
                  ? '!bg-sky-500/25 !border-sky-400/65 text-sky-100'
                  : 'text-slate-100 hover:!border-white/25'
              }`}
              title={t('play.settings')}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('play.settings')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setProject((p) => {
                  const cur = p.systems.audio ?? {
                    enabled: true,
                    footstepsEnabled: true,
                    jumpSoundEnabled: true,
                    volume: 0.65,
                  };
                  return { ...p, systems: { ...p.systems, audio: { ...cur, enabled: !cur.enabled } } };
                });
              }}
              className="play-hud-glass play-hud-btn flex items-center justify-center p-2 rounded-xl hover:!border-white/25 text-slate-100 cursor-pointer"
              title={project.systems.audio?.enabled === false ? t('play.soundOn') : t('play.soundOff')}
              aria-label={project.systems.audio?.enabled === false ? t('play.soundOn') : t('play.soundOff')}
            >
              {project.systems.audio?.enabled === false ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
            </button>

            <FullscreenButton
              showLabel
              onToast={showToast}
              className="play-hud-glass play-hud-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl hover:!border-white/25 text-xs font-medium text-slate-100 cursor-pointer whitespace-nowrap"
            />
          </div>

          {/* Smooth Animated Quick Settings Popover */}
          <div className="relative">
            <div
              data-state={showQuickSettings ? 'open' : 'closed'}
              aria-hidden={!showQuickSettings}
              className={`play-panel-shell play-hud-glass w-76 max-w-[calc(100vw-2rem)] rounded-2xl p-3.5 space-y-3.5 ${
                showQuickSettings ? 'relative mb-2' : 'absolute top-0 left-0 z-30'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/[0.08]">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <span className="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
                    <Gauge className="w-3.5 h-3.5 text-sky-300" />
                  </span>
                  <span>{t('play.quickSettingsTitle')}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuickSettings(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-1.5">
                <NumericSlider
                  label={`${t('play.quality')} (${graphicsProfile.tierLabel})`}
                  value={graphicsProfile.level}
                  min={1}
                  max={10}
                  step={1}
                  unit="/10"
                  onChange={(v) => handleChangeGraphicsLevel(Math.round(v))}
                />
                <div className="grid grid-cols-3 gap-2 pt-1 text-[10px]">
                  <div className="rounded-lg bg-black/25 px-2 py-1 border border-white/[0.06]">
                    <div className="text-slate-400">{t('play.resolution')}</div>
                    <div className="font-mono-num text-slate-100">{graphicsProfile.pixelScale.toFixed(2)}x</div>
                  </div>
                  <div className="rounded-lg bg-black/25 px-2 py-1 border border-white/[0.06]">
                    <div className="text-slate-400">{t('play.viewDistance')}</div>
                    <div className="font-mono-num text-slate-100">{graphicsProfile.viewDistance} ม.</div>
                  </div>
                  <div className="rounded-lg bg-black/25 px-2 py-1 border border-white/[0.06]">
                    <div className="text-slate-400">{t('play.lightingShadows')}</div>
                    <div className="text-slate-100 font-mono-num">
                      {(() => {
                        if (!graphicsProfile.shadowsEnabled || accountSettings.maxFpsMode) return t('play.off');
                        const eff = resolvePlayerShadowSharpness(
                          graphicsProfile.level,
                          accountSettings.playerShadowSharpness ?? 0
                        );
                        const px =
                          eff >= 1.75 || graphicsProfile.level >= 8
                            ? 4096
                            : Math.min(2048, graphicsProfile.shadowMapSize);
                        return `${px}px·${eff}x`;
                      })()}
                    </div>
                  </div>
                </div>
                {(() => {
                  const manualVal = accountSettings.playerShadowSharpness ?? 0;
                  const isAuto = manualVal <= 0;
                  const eff = resolvePlayerShadowSharpness(graphicsProfile.level, manualVal);
                  const updateSharp = (val: number) => {
                    try {
                      localStorage.setItem('korabox_player_shadow_sharpness', String(val));
                    } catch {}
                    setAccountSettings((prev) => ({ ...prev, playerShadowSharpness: val }));
                  };
                  return (
                    <div className="pt-2 space-y-1.5 border-t border-white/[0.06]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-slate-200">
                          คมชัดเงาผู้เล่น
                        </span>
                        <button
                          type="button"
                          onClick={() => updateSharp(isAuto ? 3 : 0)}
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors ${
                            isAuto
                              ? 'bg-[#00a2ff]/25 border-[#00a2ff] text-white'
                              : 'bg-black/30 border-white/15 text-slate-300 hover:border-[#00a2ff]/60'
                          }`}
                        >
                          {isAuto ? `Auto (${eff}x)` : 'ตั้ง Auto'}
                        </button>
                      </div>
                      <NumericSlider
                        label="ความคมชัดเงา"
                        value={isAuto ? eff : manualVal}
                        min={1}
                        max={3}
                        step={0.25}
                        decimals={2}
                        unit="x"
                        onChange={(v) => updateSharp(Math.max(1, Math.min(3, Math.round(v * 4) / 4)))}
                      />
                    </div>
                  );
                })()}
              </div>

              <div className="pt-2.5 border-t border-white/[0.08] space-y-1.5">
                <NumericSlider
                  label={t('play.cameraSpeed')}
                  value={cameraSensitivity}
                  min={0.2}
                  max={2.5}
                  step={0.05}
                  decimals={2}
                  unit="x"
                  onChange={(v) => handleChangeCameraSensitivity(v)}
                />
                <div className="flex justify-between text-[10px] text-slate-400 font-mono-num">
                  <span>{t('play.slow')} (0.2x)</span>
                  <span>{t('play.normal')} (1.0x)</span>
                  <span>{t('play.fast')} (2.5x)</span>
                </div>
              </div>

              <div className="pt-2.5 border-t border-white/[0.08] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-100">
                    <Globe className="w-3.5 h-3.5 text-sky-400" />
                    <span>{t('play.languageLabel')}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleEnableAutoLanguage}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-medium cursor-pointer border transition-colors ${
                      languageMode === 'auto'
                        ? 'bg-sky-500/25 border-sky-400/60 text-sky-200'
                        : 'bg-white/[0.05] border-white/[0.1] text-slate-300 hover:bg-white/[0.1]'
                    }`}
                  >
                    {t('play.auto')} {detectedCountry ? `(${detectedCountry})` : ''}
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => handleSelectLanguage(opt.code)}
                      className={`px-1.5 py-1 rounded-lg text-[10px] font-medium cursor-pointer border truncate transition-colors ${
                        language === opt.code
                          ? 'bg-sky-500/30 border-sky-400/70 text-white'
                          : 'bg-black/25 border-white/[0.08] text-slate-300 hover:border-white/25'
                      }`}
                      title={opt.nativeName}
                    >
                      {opt.shortBadge} · {opt.nativeName}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2.5 border-t border-white/[0.08] space-y-2">
                <div className="text-[11px] font-semibold text-slate-100">
                  {t('play.shareTitle')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      const shareUrl =
                        webShareUrl ||
                        `${window.location.origin}/?play=${encodeURIComponent(project.id)}`;
                      try {
                        if (navigator.clipboard?.writeText) {
                          await navigator.clipboard.writeText(shareUrl);
                        } else {
                          const ta = document.createElement('textarea');
                          ta.value = shareUrl;
                          ta.style.position = 'fixed';
                          ta.style.opacity = '0';
                          document.body.appendChild(ta);
                          ta.select();
                          document.execCommand('copy');
                          document.body.removeChild(ta);
                        }
                        showToast(t('play.inviteCopied'));
                      } catch {
                        showToast(`${t('play.roomLinkPrefix')} ${shareUrl}`);
                      }
                    }}
                    className="play-hud-btn flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[11px] font-semibold text-slate-950 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t('play.copyInvite')}</span>
                  </button>
                  {isOwnedCurrent && (
                    <button
                      type="button"
                      disabled={publishingWeb}
                      onClick={() => handlePublishToWeb()}
                      className="play-hud-btn flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-[11px] font-semibold text-slate-950 cursor-pointer"
                      title={t('play.updateForShare')}
                    >
                      <span>{publishingWeb ? t('play.deploying') : t('play.deploy')}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ChatDrawer mounts immediately during loading so room:init advances chatReady */}
          <ChatDrawer
            key={`chat_${playSessionKey}`}
            roomId={project.id}
            config={project.systems.chat}
            isOpen={chatOpen}
            initialPlayerName={effectiveCreator.name}
            shirtColor={project.systems.camera?.defaultShirtColor}
            outfit={equippedOutfit}
            onToggleOpen={() => setChatOpen((p) => !p)}
            onChatMessageEvent={handleChatEvent}
            onConfirmedMessage={handleConfirmedMessage}
            onConnectionReady={handleChatReady}
            onClientIdReady={setLocalClientId}
            onRemotePlayersInit={(players) => {
              setActiveServerPlayers(players);
              const testingTeammates: RemotePlayerState[] = remoteStudioCollaborators
                .filter((c) => c.isTesting && c.testPose)
                .map((c) => ({
                  id: `studio_test_${c.clientId}`,
                  name: c.username || 'Tester',
                  x: c.testPose!.x,
                  y: c.testPose!.y,
                  z: c.testPose!.z,
                  yaw: c.testPose!.yaw,
                  walkPhase: c.testPose!.walkPhase,
                  shirtColor: c.color || '#38bdf8',
                  updatedAt: Date.now(),
                }));
              viewportRef.current?.setRemotePlayers([...players, ...testingTeammates]);
            }}
            onRemotePlayerPose={(player) => {
              setActiveServerPlayers((prev) => {
                const idx = prev.findIndex((p) => p.id === player.id);
                if (idx >= 0) {
                  const copy = [...prev];
                  copy[idx] = { ...copy[idx], ...player };
                  return copy;
                }
                return [...prev, player];
              });
              viewportRef.current?.upsertRemotePlayer(player);
            }}
            onRemotePlayerLeave={(playerId) => {
              setActiveServerPlayers((prev) => prev.filter((p) => p.id !== playerId));
              viewportRef.current?.removeRemotePlayer(playerId);
            }}
            sendPoseRef={sendPoseRef}
            pendingAnnounce={pendingChatAnnounce}
          />
        </div>

        {/* Dynamic Frosted Inventory Hotbar */}
        {project.systems.inventory.enabled && inventory.length > 0 && (
          <div className="play-hud-glass absolute safe-bottom left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-2.5 py-2 rounded-2xl max-w-[calc(100dvw-1rem)] overflow-x-auto">
            {inventory.map((item, idx) => {
              const isActive = idx === activeSlot;
              const isEquipped = idx === equippedSlot;
              return (
                <div key={item.id} className="relative shrink-0 animate-play-slot">
                  <button
                    type="button"
                    onClick={() => handleUseInventorySlot(idx)}
                    className={`play-hud-btn w-14 h-14 rounded-xl border flex flex-col items-center justify-center p-1.5 cursor-pointer ${
                      isEquipped
                        ? 'border-amber-400/90 bg-amber-500/20 ring-1 ring-amber-400/60 shadow-[0_0_16px_rgba(251,191,36,0.28)]'
                        : isActive
                        ? 'border-sky-400/70 bg-sky-500/20'
                        : 'border-white/[0.1] bg-black/35 hover:border-white/30'
                    }`}
                    title={`${item.name} (${isEquipped ? 'กำลังถือในมือ — กดเพื่อเก็บ' : 'กดเพื่อถือในมือ'})`}
                  >
                    <span
                      className="w-5 h-5 rounded-md mb-1 ring-1 ring-white/25 shadow-inner"
                      style={{ backgroundColor: item.color }}
                    />
                    <span
                      data-no-translate="true"
                      className="text-[10px] text-slate-100 font-medium truncate w-full text-center leading-none"
                    >
                      {item.name}
                    </span>
                    {item.count > 1 && (
                      <span className="absolute top-1 right-1.5 text-[9px] font-mono-num font-bold text-amber-200">
                        {item.count}
                      </span>
                    )}
                  </button>
                  {project.systems.inventory.allowDrop && isActive && (
                    <button
                      type="button"
                      onClick={() => handleDropInventoryItem(idx)}
                      className="play-hud-btn absolute -top-2 -right-2 p-1 rounded-full bg-slate-900 border border-white/20 text-slate-300 hover:text-rose-400 hover:border-rose-400/50 cursor-pointer shadow-md"
                      title={t('play.dropItem')}
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Animated Toast Feedback */}
        {!showLoadingOverlay && toast && (
          <div className="play-hud-glass animate-play-toast absolute top-14 left-1/2 z-30 px-4 py-2 rounded-xl border-sky-400/40 text-xs font-medium text-slate-100 pointer-events-none whitespace-nowrap max-w-[90vw] truncate">
            {toast.text}
          </div>
        )}

        {/* Staged Loading Overlay */}
        {showLoadingOverlay && (
          <LoadingOverlay
            gameName={localizeGameTitle(project.id, project.name, language)}
            thumbnail={project.thumbnail}
            stages={loadingStages}
            cacheStatusKey={cacheStatusKey}
          />
        )}
      </div>
    );
  }

  // ---------- 3) ROBLOX STUDIO-STYLE EDITOR VIEW (Owned Games Only) ----------
  return (
    <div className="h-dvh w-full max-w-dvw flex flex-col bg-[#07080b] text-[#f8fafc] overflow-hidden safe-pt safe-pb">
      {/* Top Studio Tab Header (KS = Studio Logo) */}
      <header className="h-10 sm:h-11 shrink-0 flex items-center justify-between gap-2 sm:gap-4 safe-px bg-[#0d0f14] border-b border-[#202633] select-none overflow-hidden">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAppView('lobby')}
            className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#141821] hover:bg-[#1e2432] border border-[#202633] text-xs text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
            title={t('play.backLobby')}
          >
            <Home className="w-3.5 h-3.5 text-[#00a2ff]" />
            <span className="hidden sm:inline">{t('play.backLobby')}</span>
          </button>
          <img
            src={KORABOX_STUDIO_LOGO}
            alt="KoraBox Studio"
            className="w-6 h-6 rounded-md object-cover bg-white border border-[#ff2a3c]/60 shrink-0"
          />
          <span className="text-xs font-bold tracking-tight whitespace-nowrap">
            <span className="text-white">KoraBox </span>
            <span className="text-[#ff2a3c]">Studio</span>
          </span>
        </div>

        {/* Split Mode Switcher: Create/Edit vs Experience Settings */}
        <nav className="flex items-center gap-1 overflow-x-auto h-full">
          <span className="hidden xl:inline text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-2">
            {t('studio.modeCreate')}
          </span>
          {[
            { id: 'home' as const, label: t('studio.homeTab') },
            { id: 'model' as const, label: t('studio.modelTab') },
            { id: 'logic' as const, label: t('studio.logicTab') },
            { id: 'gui' as const, label: 'GUIs' },
            { id: 'ai' as const, label: t('studio.aiTab') },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleRibbonSwitch(tab.id)}
              className={`h-full px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                ribbonTab === tab.id
                  ? tab.id === 'ai'
                    ? 'border-[#ff2a3c] text-white bg-[#ff2a3c]/15'
                    : tab.id === 'gui'
                    ? 'border-emerald-400 text-white bg-emerald-500/15'
                    : 'border-[#00a2ff] text-white bg-[#00a2ff]/12'
                  : tab.id === 'ai'
                  ? 'border-transparent text-[#ff6b78] hover:text-white'
                  : tab.id === 'gui'
                  ? 'border-transparent text-emerald-300 hover:text-white'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              {tab.id === 'ai' && <Bot className="w-3.5 h-3.5 text-[#ff2a3c]" />}
              {tab.id === 'gui' && <LayoutTemplate className="w-3.5 h-3.5 text-emerald-400" />}
              <span>{tab.label}</span>
            </button>
          ))}

          <div className="w-px h-5 bg-[#202633] mx-1.5 shrink-0" />

          <button
            type="button"
            onClick={() => openAnimationsStudio('editor')}
            className="h-full px-3 flex items-center gap-1.5 text-xs font-medium border-b-2 border-transparent text-amber-300 hover:text-white hover:bg-amber-500/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="เปิด Animations Studio แบบเต็มหน้าจอ"
          >
            <Clapperboard className="w-3.5 h-3.5 text-[#f59e0b]" />
            <span>Animations Studio</span>
          </button>

          <button
            type="button"
            onClick={() => openAdvanceModeling('editor')}
            className="h-full px-3 flex items-center gap-1.5 text-xs font-medium border-b-2 border-transparent text-sky-300 hover:text-white hover:bg-[#00a2ff]/12 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="เปิด Advance Modeling & Rigging Studio แบบเต็มหน้าจอ"
          >
            <Boxes className="w-3.5 h-3.5 text-[#00a2ff]" />
            <span>Advance Modeling</span>
          </button>

          <button
            type="button"
            onClick={() => importAnimInputRef.current?.click()}
            className="h-full px-2.5 flex items-center gap-1 text-[11px] font-medium border-b-2 border-transparent text-slate-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="นำเข้าไฟล์อนิเมชั่น (.koranim.json) เข้าโปรเจกต์นี้"
          >
            <Upload className="w-3 h-3" />
            <span className="hidden lg:inline">นำเข้า Anim</span>
          </button>
          <input
            ref={importAnimInputRef}
            type="file"
            accept=".json,.koranim.json"
            className="hidden"
            onChange={async (ev) => {
              const file = ev.target.files?.[0];
              ev.target.value = '';
              if (!file) return;
              try {
                const raw = await file.text();
                const imported = parseAnimationImportJson(raw);
                if (imported.length === 0) {
                  showToast('ไม่พบข้อมูลอนิเมชั่นที่ถูกต้องในไฟล์นี้');
                  return;
                }
                markProjectEdited((p) => {
                  const map = new Map((p.animations || []).map((c) => [c.id, c]));
                  for (const c of imported) map.set(c.id, c);
                  return { ...p, animations: Array.from(map.values()), updatedAt: Date.now() };
                });
                showToast(`นำเข้าอนิเมชั่น ${imported.length} คลิปเข้า "${project.name}" แล้ว`);
              } catch {
                showToast('อ่านไฟล์ .koranim.json ไม่สำเร็จ');
              }
            }}
          />

          <div className="w-px h-5 bg-[#202633] mx-1.5 shrink-0" />

          <button
            type="button"
            onClick={() => handleRibbonSwitch('systems')}
            className={`h-full px-3 flex items-center gap-1.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              ribbonTab === 'systems'
                ? 'border-[#ff2a3c] text-white bg-[#ff2a3c]/15'
                : 'border-transparent text-[#ff6b78] hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>{t('studio.systemsTab')}</span>
          </button>
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          {project.teamCreate?.enabled ? (
            <button
              type="button"
              onClick={() => {
                if (isOwnedCurrent) {
                  handleOpenTeamSetupModal();
                  return;
                }
                const code = project.teamCreate?.inviteCode || '';
                navigator.clipboard?.writeText(code).catch(() => undefined);
                showToast(`รหัสโปรเจกต์ ${code} · ออนไลน์ ${Math.max(1, studioCollaborators.length)} คน`);
              }}
              className="flex items-center gap-1.5 px-2 py-1.5 rounded bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-xs text-sky-200 whitespace-nowrap cursor-pointer"
              title={isOwnedCurrent ? 'ตั้งค่าชื่อผู้ร่วมสร้างและรหัสโปรเจกต์ Team Create' : 'คัดลอกรหัสโปรเจกต์ Team Create'}
            >
              <Users className="w-3.5 h-3.5 text-sky-400" />
              <span className="font-mono-num">{project.teamCreate.inviteCode}</span>
              <span className="text-[10px] text-sky-300">
                ({Math.max(1, studioCollaborators.length)})
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleOpenTeamSetupModal}
              className="flex items-center gap-1 px-2 py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs text-sky-200 whitespace-nowrap cursor-pointer"
              title="เปิดโหมดสร้างเกมร่วมกับเพื่อน (Team Create)"
            >
              <Users className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">Team Create</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setWardrobeOpen(true)}
            className="hidden sm:flex items-center gap-1 px-2 py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs text-amber-200 whitespace-nowrap cursor-pointer"
            title={t('studio.wardrobe')}
          >
            <Shirt className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{t('studio.wardrobe')}</span>
          </button>
          <button
            type="button"
            onClick={() => openAccountModal('account')}
            className="hidden sm:flex items-center gap-1.5 px-2 py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs text-slate-200 whitespace-nowrap cursor-pointer"
            title={t('nav.account')}
          >
            <User className="w-3.5 h-3.5 text-sky-400" />
            <span className="max-w-[72px] truncate">
              {authUser ? authUser.username : teamSession ? teamSession.username : t('nav.account')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => openAccountModal('language')}
            className="flex items-center gap-1 px-2 py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs text-sky-300 cursor-pointer"
            title={t('settings.tabLanguage')}
            aria-label={t('settings.tabLanguage')}
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden xl:inline text-[10px] font-bold">
              {LANGUAGE_OPTIONS.find((o) => o.code === language)?.shortBadge || 'TH'}
            </span>
          </button>
          <FullscreenButton
            onToast={showToast}
            className="p-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-slate-200 cursor-pointer"
          />
          <button
            type="button"
            onClick={() => openAccountModal('settings')}
            className="p-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-slate-200 cursor-pointer"
            title={t('nav.settings')}
            aria-label={t('nav.settings')}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowSaveModal(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
            title={dirtySaveState === 'saved' ? 'Saved' : 'Saving...'}
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('studio.saveCloud')}</span>
          </button>
          <button
            type="button"
            onClick={() => enterPlayMode(project)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold text-white bg-gradient-to-r from-[#00a2ff] to-[#ff2a3c] hover:brightness-110 whitespace-nowrap cursor-pointer shadow-sm"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{t('studio.testPlay')}</span>
          </button>
        </div>
      </header>
      <div className="h-[2px] w-full brand-split-bar shrink-0" />

      {/* Roblox Studio Ribbon Command Bar */}
      <div className="h-12 sm:h-14 shrink-0 flex items-center gap-2 sm:gap-3 safe-px bg-[#0a0c10] border-b border-[#202633] overflow-x-auto select-none">
        {ribbonTab === 'home' && (
          <>
            {/* History Group */}
            <div className="flex items-center gap-1 pr-3 border-r border-[#282e3a] shrink-0">
              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                className="flex flex-col items-center justify-center w-12 h-11 rounded hover:bg-[#20242d] text-slate-300 disabled:opacity-30 cursor-pointer"
                title={`${t('studio.undo')} (Ctrl+Z)`}
              >
                <Undo2 className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">{t('studio.undo')}</span>
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                className="flex flex-col items-center justify-center w-12 h-11 rounded hover:bg-[#20242d] text-slate-300 disabled:opacity-30 cursor-pointer"
                title={`${t('studio.redo')} (Ctrl+Shift+Z)`}
              >
                <Redo2 className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">{t('studio.redo')}</span>
              </button>
            </div>

            {/* Transform Tools Group */}
            <div className="flex items-center gap-1 pr-3 border-r border-[#282e3a] shrink-0">
              {[
                { id: 'translate' as const, label: t('studio.move'), icon: Move },
                { id: 'rotate' as const, label: t('studio.rotate'), icon: RotateCw },
                { id: 'scale' as const, label: t('studio.scale'), icon: Maximize2 },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setGizmoMode(id)}
                  className={`flex flex-col items-center justify-center w-12 h-11 rounded cursor-pointer ${
                    gizmoMode === id ? 'bg-blue-600/25 text-blue-300' : 'text-slate-300 hover:bg-[#20242d]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] mt-0.5">{label}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSnapEnabled((p) => !p)}
                className={`flex flex-col items-center justify-center w-12 h-11 rounded cursor-pointer ${
                  snapEnabled ? 'bg-blue-600/15 text-blue-300' : 'text-slate-400 hover:bg-[#20242d]'
                }`}
              >
                <Grid className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">{snapEnabled ? `${snapStep}m` : t('studio.grid')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMultiSelectMode((prev) => {
                    const next = !prev;
                    showToast(
                      next ? t('studio.multiPickOn') : t('studio.multiPickOff')
                    );
                    return next;
                  });
                }}
                className={`flex flex-col items-center justify-center w-14 h-11 rounded cursor-pointer transition-colors ${
                  multiSelectMode
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-[#20242d]'
                }`}
                title={t('studio.multiPick')}
              >
                <CheckSquare className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">{t('studio.multiPick')}</span>
              </button>
            </div>

            {/* Quick Insert Group */}
            <div className="flex items-center gap-1 pr-3 border-r border-[#282e3a] shrink-0">
              {[
                { type: 'block' as const, label: t('studio.toolBlock'), icon: Box },
                { type: 'sphere' as const, label: t('studio.toolSphere'), icon: Circle },
                { type: 'wedge' as const, label: t('studio.toolWedge'), icon: Triangle },
                { type: 'spawn' as const, label: t('studio.toolSpawn'), icon: Flag },
                { type: 'trigger' as const, label: t('studio.toolTrigger'), icon: Sparkles },
                { type: 'collectible' as const, label: t('studio.toolItem'), icon: Gem },
              ].map(({ type, label, icon: Icon }) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleAddObject(type)}
                  className="flex flex-col items-center justify-center w-12 h-11 rounded text-slate-300 hover:bg-[#20242d] cursor-pointer"
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] mt-0.5">{label}</span>
                </button>
              ))}
            </div>

            {/* Selected Actions */}
            <div className="flex items-center gap-1 pr-3 border-r border-[#282e3a] shrink-0">
              <button
                type="button"
                disabled={!selectedId}
                onClick={() => selectedId && viewportRef.current?.focusObject(selectedId)}
                className="flex flex-col items-center justify-center w-12 h-11 rounded text-slate-300 hover:bg-[#20242d] disabled:opacity-30 cursor-pointer"
                title={`${t('studio.focus')} (F)`}
              >
                <Crosshair className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">{t('studio.focus')}</span>
              </button>
              <button
                type="button"
                disabled={selectedObjects.length === 0}
                onClick={() => {
                  const ids = selectedObjects.map((o) => o.id);
                  if (ids.length > 1) handleDuplicateSelectedBatch(ids);
                  else if (ids.length === 1) handleDuplicateObject(ids[0]);
                }}
                className="flex flex-col items-center justify-center w-12 h-11 rounded text-slate-300 hover:bg-[#20242d] disabled:opacity-30 cursor-pointer"
                title={`${t('studio.duplicate')} (Ctrl+D)`}
              >
                <Copy className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">{t('studio.duplicate')}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setDuplicateInPlace((prev) => {
                    const next = !prev;
                    try {
                      localStorage.setItem('korabox_dup_in_place', next ? '1' : '0');
                    } catch {
                      // ignore storage error
                    }
                    showToast(
                      next
                        ? 'โหมด Duplicate: ซ้อนจุดเดิม (0m)'
                        : 'โหมด Duplicate: ขยับข้าง (+2m)'
                    );
                    return next;
                  })
                }
                className={`flex flex-col items-center justify-center px-2 h-11 rounded border text-[9px] font-semibold cursor-pointer ${
                  duplicateInPlace
                    ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-200'
                    : 'bg-[#1b1f27] border-[#2c3342] text-slate-300 hover:bg-[#242934]'
                }`}
                title="เลือกรูปแบบตอน Duplicate: ซ้อนจุดเดิม หรือ ขยับข้าง +2m"
              >
                <span>{duplicateInPlace ? 'ซ้อนเดิม' : 'ขยับ+2m'}</span>
                <span className="text-[8px] opacity-75">Duplicate</span>
              </button>
              <button
                type="button"
                disabled={selectedObjects.length === 0}
                onClick={() => handleDropToGround(selectedObjects.map((o) => o.id))}
                className="flex flex-col items-center justify-center w-12 h-11 rounded text-sky-300 hover:bg-sky-500/15 disabled:opacity-30 cursor-pointer"
                title={t('studio.dropGround')}
              >
                <ArrowDownToLine className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">{t('studio.dropGround')}</span>
              </button>
              <button
                type="button"
                disabled={selectedObjects.length === 0}
                onClick={() => {
                  const ids = selectedObjects.map((o) => o.id);
                  if (ids.length > 1) handleDeleteBatch(ids);
                  else if (ids.length === 1) handleDeleteObject(ids[0]);
                }}
                className="flex flex-col items-center justify-center w-12 h-11 rounded text-slate-300 hover:bg-red-500/15 hover:text-red-400 disabled:opacity-30 cursor-pointer"
                title={t('studio.delete')}
              >
                <Trash2 className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">{t('studio.delete')}</span>
              </button>
            </div>
          </>
        )}

        {ribbonTab === 'model' && (
          <>
            {/* Expanded Roblox Studio Primitive Parts + Gameplay Objects */}
            <div className="flex items-center gap-0.5 pr-2.5 border-r border-[#282e3a] shrink-0">
              {[
                { type: 'block' as const, label: t('studio.toolBlock'), icon: Box },
                { type: 'sphere' as const, label: t('studio.toolSphere'), icon: Circle },
                { type: 'cylinder' as const, label: t('studio.toolCylinder'), icon: Cylinder },
                { type: 'wedge' as const, label: t('studio.toolWedge'), icon: Triangle },
                { type: 'corner_wedge' as const, label: t('studio.toolCorner'), icon: Triangle },
                { type: 'cone' as const, label: t('studio.toolCone'), icon: Cone },
                { type: 'torus' as const, label: t('studio.toolTorus'), icon: Donut },
                { type: 'arch' as const, label: t('studio.toolArch'), icon: Landmark },
                { type: 'stairs' as const, label: t('studio.toolStairs'), icon: ArrowDownToLine },
                { type: 'truss' as const, label: t('studio.toolTruss'), icon: Layers },
                { type: 'water' as const, label: 'Water', icon: Waves },
                { type: 'prop_tree' as const, label: t('studio.toolTree'), icon: Trees },
                { type: 'light' as const, label: t('studio.toolLight'), icon: Lightbulb },
                { type: 'spawn' as const, label: t('studio.toolSpawn'), icon: Flag },
                { type: 'trigger' as const, label: t('studio.toolTrigger'), icon: Sparkles },
                { type: 'collectible' as const, label: t('studio.toolItem'), icon: Gem },
              ].map(({ type, label, icon: Icon }) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleAddObject(type)}
                  className="flex flex-col items-center justify-center w-11 h-11 rounded text-slate-300 hover:bg-[#20242d] cursor-pointer"
                  title={label}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="text-[9px] mt-0.5 truncate max-w-[42px]">{label}</span>
                </button>
              ))}
            </div>

            {/* Selection + Local/World Transform Space */}
            <div className="flex items-center gap-1 pr-2.5 border-r border-[#282e3a] shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMultiSelectMode((prev) => {
                    const next = !prev;
                    showToast(
                      next ? t('studio.multiPickOn') : t('studio.multiPickOff')
                    );
                    return next;
                  });
                }}
                className={`flex flex-col items-center justify-center w-13 h-11 rounded cursor-pointer transition-colors ${
                  multiSelectMode
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-[#20242d]'
                }`}
                title={t('studio.multiPick')}
              >
                <CheckSquare className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.multiPick')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const selectable = project.objects.filter((o) => !o.locked && o.visible).map((o) => o.id);
                  handleSelectMany(selectable, selectable[selectable.length - 1] ?? null);
                  showToast(`${selectable.length}`);
                }}
                className="flex flex-col items-center justify-center w-12 h-11 rounded text-sky-300 hover:bg-sky-500/15 cursor-pointer"
                title={`${t('studio.selectAll')} (Ctrl+A)`}
              >
                <CheckSquare className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.selectAll')}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setTransformSpace((prev) => {
                    const next = prev === 'world' ? 'local' : 'world';
                    showToast(`Transform Space: ${next === 'local' ? 'Local' : 'World'}`);
                    return next;
                  })
                }
                className={`flex flex-col items-center justify-center w-12 h-11 rounded cursor-pointer transition-colors ${
                  transformSpace === 'local'
                    ? 'bg-amber-600/25 text-amber-300 border border-amber-500/40'
                    : 'text-slate-300 hover:bg-[#20242d]'
                }`}
                title={`${t('studio.spaceWorld')} / ${t('studio.spaceLocal')} (Ctrl+L)`}
              >
                <Globe className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">
                  {transformSpace === 'local' ? t('studio.spaceLocal') : t('studio.spaceWorld')}
                </span>
              </button>
            </div>

            {/* Solid Modeling CSG Group (Union / Intersect / Negate / Separate) */}
            <div className="flex items-center gap-1 pr-2.5 border-r border-[#282e3a] shrink-0">
              <button
                type="button"
                disabled={selectedObjects.filter((o) => isCsgSupportedObject(o) && !o.locked).length < 2}
                onClick={() => handleCombineCsg('union', selectedObjects)}
                className="flex flex-col items-center justify-center w-12 h-11 rounded text-emerald-300 hover:bg-emerald-500/15 disabled:opacity-30 cursor-pointer"
                title={t('studio.union')}
              >
                <Combine className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.union')}</span>
              </button>
              <button
                type="button"
                disabled={selectedObjects.filter((o) => isCsgSupportedObject(o) && !o.locked).length < 2}
                onClick={() => handleCombineCsg('intersect', selectedObjects)}
                className="flex flex-col items-center justify-center w-12 h-11 rounded text-cyan-300 hover:bg-cyan-500/15 disabled:opacity-30 cursor-pointer"
                title={t('studio.intersect')}
              >
                <Blend className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.intersect')}</span>
              </button>
              <button
                type="button"
                disabled={selectedObjects.filter((o) => isCsgSupportedObject(o)).length === 0}
                onClick={() => {
                  const elig = selectedObjects.filter((o) => isCsgSupportedObject(o));
                  if (elig.length === 0) return;
                  const nextNeg = !elig.every((o) => o.negate);
                  handleUpdateBatch(
                    elig.map((o) => o.id),
                    { negate: nextNeg }
                  );
                }}
                className={`flex flex-col items-center justify-center w-12 h-11 rounded disabled:opacity-30 cursor-pointer ${
                  selectedObjects.some((o) => o.negate)
                    ? 'bg-rose-600/25 text-rose-300 border border-rose-500/40'
                    : 'text-slate-300 hover:bg-[#20242d]'
                }`}
                title={t('studio.negate')}
              >
                <Scissors className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.negate')}</span>
              </button>
              <button
                type="button"
                disabled={!selectedObject?.csgRecipe}
                onClick={() => selectedObject && handleSeparateCsg(selectedObject.id)}
                className="flex flex-col items-center justify-center w-12 h-11 rounded text-amber-300 hover:bg-amber-500/15 disabled:opacity-30 cursor-pointer"
                title={t('studio.separate')}
              >
                <Split className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.separate')}</span>
              </button>
            </div>

            {/* Alignment + Quick Colors + Physics Toggles */}
            <div className="flex items-center gap-1 pr-2.5 border-r border-[#282e3a] shrink-0">
              <button
                type="button"
                disabled={selectedObjects.filter((o) => !o.locked).length < 2}
                onClick={() => handleAlignCenterXZ(selectedObjects)}
                className="flex flex-col items-center justify-center w-12 h-11 rounded text-slate-300 hover:bg-[#20242d] disabled:opacity-30 cursor-pointer"
                title={t('studio.alignCenter')}
              >
                <AlignCenterHorizontal className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.alignCenter')}</span>
              </button>
              <button
                type="button"
                disabled={selectedObjects.filter((o) => !o.locked).length < 2}
                onClick={() => handleMatchBaseY(selectedObjects)}
                className="flex flex-col items-center justify-center w-12 h-11 rounded text-slate-300 hover:bg-[#20242d] disabled:opacity-30 cursor-pointer"
                title={t('studio.matchGround')}
              >
                <ArrowDownToLine className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.matchGround')}</span>
              </button>
              <button
                type="button"
                disabled={selectedObjects.filter((o) => !o.locked).length === 0}
                onClick={() => handleFlipX(selectedObjects)}
                className="flex flex-col items-center justify-center w-11 h-11 rounded text-slate-300 hover:bg-[#20242d] disabled:opacity-30 cursor-pointer"
                title={t('studio.flipX')}
              >
                <FlipHorizontal2 className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.flipX')}</span>
              </button>
              <button
                type="button"
                disabled={selectedObjects.length === 0}
                onClick={() => handleDropToGround(selectedObjects.map((o) => o.id))}
                className="flex flex-col items-center justify-center w-11 h-11 rounded text-slate-300 hover:bg-[#20242d] disabled:opacity-30 cursor-pointer"
                title={`${t('studio.dropGround')} (Y=0)`}
              >
                <ArrowDownToLine className="w-4 h-4 text-sky-300" />
                <span className="text-[9px] mt-0.5">{t('studio.dropGround')}</span>
              </button>

              {/* Quick Paint Color Swatches */}
              <div className="grid grid-cols-4 gap-1 px-1.5 py-1 rounded bg-[#111317] border border-[#242a36]">
                {[
                  '#ef4444',
                  '#f59e0b',
                  '#10b981',
                  '#06b6d4',
                  '#3b82f6',
                  '#8b5cf6',
                  '#f8fafc',
                  '#334155',
                ].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    disabled={selectedObjects.length === 0}
                    onClick={() =>
                      handleUpdateBatch(
                        selectedObjects.map((o) => o.id),
                        (o) => ({ material: { ...o.material, color: hex } })
                      )
                    }
                    className="w-3.5 h-3.5 rounded-sm border border-white/25 hover:scale-110 transition-transform disabled:opacity-30 cursor-pointer"
                    style={{ backgroundColor: hex }}
                    title={`Color ${hex}`}
                  />
                ))}
              </div>

              <button
                type="button"
                disabled={selectedObjects.length === 0}
                onClick={() => {
                  const ids = selectedObjects.map((o) => o.id);
                  const nextVal = !selectedObjects.every((o) => o.anchored);
                  handleUpdateBatch(ids, { anchored: nextVal });
                }}
                className={`flex flex-col items-center justify-center w-11 h-11 rounded disabled:opacity-30 cursor-pointer ${
                  selectedObjects.length > 0 && selectedObjects.every((o) => o.anchored)
                    ? 'bg-blue-600/20 text-blue-300'
                    : 'text-slate-300 hover:bg-[#20242d]'
                }`}
              >
                <Anchor className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.anchor')}</span>
              </button>
              <button
                type="button"
                disabled={selectedObjects.length === 0}
                onClick={() => {
                  const ids = selectedObjects.map((o) => o.id);
                  const nextVal = !selectedObjects.every((o) => o.collidable);
                  handleUpdateBatch(ids, { collidable: nextVal });
                }}
                className={`flex flex-col items-center justify-center w-11 h-11 rounded disabled:opacity-30 cursor-pointer ${
                  selectedObjects.length > 0 && selectedObjects.every((o) => o.collidable)
                    ? 'bg-emerald-600/20 text-emerald-300'
                    : 'text-slate-300 hover:bg-[#20242d]'
                }`}
              >
                <Shield className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.collide')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleRibbonSwitch('systems')}
                className="flex flex-col items-center justify-center w-13 h-11 rounded text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                title={t('studio.worldLight')}
              >
                <Sun className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.worldLight')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const shapes = new Set([
                    'block',
                    'sphere',
                    'cylinder',
                    'wedge',
                    'corner_wedge',
                    'cone',
                    'torus',
                    'arch',
                    'stairs',
                    'truss',
                  ]);
                  const sourceObjs =
                    selectedObject && shapes.has(selectedObject.type)
                      ? [selectedObject]
                      : project.objects.filter(
                          (o) =>
                            o.visible &&
                            !o.id.includes('floor') &&
                            o.name !== 'Ground' &&
                            o.name !== 'Baseplate' &&
                            shapes.has(o.type)
                        );
                  if (sourceObjs.length === 0) {
                    showToast('เลือกชิ้นส่วน 3D หรือสร้างโมเดลในฉากก่อนส่งเข้าห้องแต่งตัว');
                    return;
                  }
                  const parts = sceneObjectsToOutfitParts(sourceObjs);
                  const modelName =
                    selectedObject && shapes.has(selectedObject.type)
                      ? selectedObject.name
                      : `${project.name} Model`;
                  saveStudioOutfitModel({
                    id: `st_${Date.now().toString(36)}`,
                    name: modelName.slice(0, 32),
                    parts,
                    createdAt: Date.now(),
                  });
                  showToast(`บันทึก "${modelName}" เข้าคลังชุด 3D แล้ว`);
                }}
                className="flex flex-col items-center justify-center w-14 h-11 rounded text-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
                title={t('studio.sendOutfit')}
              >
                <Shirt className="w-4 h-4" />
                <span className="text-[9px] mt-0.5">{t('studio.sendOutfit')}</span>
              </button>
            </div>
            <div className="flex items-center gap-2 shrink-0 text-[10px] text-slate-400">
              <label className="flex flex-col gap-0.5">
                <span>{t('studio.grid')}</span>
                <select
                  value={snapStep}
                  onChange={(e) => {
                    setSnapStep(Number(e.target.value));
                    setSnapEnabled(true);
                  }}
                  className="bg-[#111317] border border-[#282e3a] rounded px-1.5 py-0.5 text-[11px] font-mono-num text-slate-200 outline-none cursor-pointer"
                >
                  <option value={0.05}>0.05m</option>
                  <option value={0.1}>0.1m</option>
                  <option value={0.25}>0.25m</option>
                  <option value={0.5}>0.5m</option>
                  <option value={1}>1m</option>
                </select>
              </label>
              <label className="flex flex-col gap-0.5">
                <span>{t('studio.rotateControl')}</span>
                <select
                  value={rotateSnapDeg}
                  onChange={(e) => {
                    setRotateSnapDeg(Number(e.target.value));
                    setSnapEnabled(true);
                  }}
                  className="bg-[#111317] border border-[#282e3a] rounded px-1.5 py-0.5 text-[11px] font-mono-num text-slate-200 outline-none cursor-pointer"
                >
                  <option value={5}>5°</option>
                  <option value={15}>15°</option>
                  <option value={45}>45°</option>
                  <option value={90}>90°</option>
                </select>
              </label>
            </div>
          </>
        )}

        {ribbonTab === 'logic' && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMode('nodes')}
              className={`flex items-center gap-2 px-3.5 h-10 rounded text-xs font-medium cursor-pointer ${
                mode === 'nodes' ? 'bg-blue-600/25 text-blue-200 border border-blue-500/40' : 'bg-[#20242d] text-slate-300 hover:bg-[#2a303c]'
              }`}
            >
              <Workflow className="w-4 h-4" />
              <span>{t('studio.visualNodes')}</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('code')}
              className={`flex items-center gap-2 px-3.5 h-10 rounded text-xs font-medium cursor-pointer ${
                mode === 'code' ? 'bg-blue-600/25 text-blue-200 border border-blue-500/40' : 'bg-[#20242d] text-slate-300 hover:bg-[#2a303c]'
              }`}
            >
              <Code2 className="w-4 h-4" />
              <span>{t('studio.scriptEditor')} ({project.scriptLanguage || 'hybrid'})</span>
            </button>
          </div>
        )}

        {ribbonTab === 'gui' && (
          <div className="flex items-center gap-2.5 text-xs text-emerald-200">
            <LayoutTemplate className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>โหมด GUIs: สร้างและตกแต่งปุ่ม ข้อความ กรอบ แถบพลัง และอินพุต พร้อมผูกอีเวนต์ guiClick เข้าโค้ดได้ทันที</span>
          </div>
        )}

        {ribbonTab === 'ai' && (
          <div className="flex items-center gap-2.5 text-xs text-violet-200">
            <Bot className="w-4 h-4 text-violet-400 shrink-0" />
            <span>{t('studio.aiInfo')}</span>
          </div>
        )}

        {ribbonTab === 'systems' && (
          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span>{t('studio.systemsInfo')}</span>
          </div>
        )}

        {/* Right Dock View Toggles + Metrics */}
        <div className="ml-auto flex items-center gap-2 text-[11px] text-slate-400 shrink-0 pl-3">
          {mode === 'scene' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setLeftDockTab('assets');
                  setShowLeftDock(true);
                }}
                className={`flex items-center gap-1 px-2 py-1.5 rounded cursor-pointer ${
                  showLeftDock && leftDockTab === 'assets'
                    ? 'bg-blue-600/20 text-blue-300'
                    : 'hover:bg-[#20242d] text-slate-400'
                }`}
                title={t('studio.assets')}
              >
                <Upload className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">{t('studio.assets')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeftDockTab('toolbox');
                  setShowLeftDock(true);
                }}
                className={`flex items-center gap-1 px-2 py-1.5 rounded cursor-pointer ${
                  showLeftDock && leftDockTab === 'toolbox'
                    ? 'bg-blue-600/20 text-blue-300'
                    : 'hover:bg-[#20242d] text-slate-400'
                }`}
                title={t('studio.toolbox')}
              >
                <Package className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">{t('studio.toolbox')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeftDockTab('explorer');
                  setShowLeftDock(true);
                }}
                className={`flex items-center gap-1 px-2 py-1.5 rounded cursor-pointer ${
                  showLeftDock && leftDockTab === 'explorer'
                    ? 'bg-blue-600/20 text-blue-300'
                    : 'hover:bg-[#20242d] text-slate-400'
                }`}
                title={t('studio.explorer')}
              >
                <FolderTree className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">{t('studio.explorer')}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowLeftDock((p) => !p)}
                className="p-1.5 rounded hover:bg-[#20242d] text-slate-400 cursor-pointer"
                title={t('studio.hideLeftPanel')}
              >
                <PanelLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowInspector((p) => !p)}
                className={`p-1.5 rounded cursor-pointer ${
                  showInspector ? 'bg-[#20242d] text-slate-100' : 'text-slate-500 hover:bg-[#20242d]'
                }`}
                title={t('studio.hideRightPanel')}
              >
                <PanelRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <span className="hidden xl:inline font-mono-num text-slate-500 pl-2 border-l border-[#282e3a]">
            {t('studio.drawCalls')} {renderStats.drawCalls} · {project.objects.length} {t('studio.objectCount')}
          </span>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col md:flex-row min-h-0 min-w-0 relative overflow-hidden">
        {mode === 'scene' && (
          <>
            {showLeftDock && (
              <>
                <div
                  style={
                    isDesktopViewport
                      ? { width: `${leftDockWidth}px` }
                      : { height: `${leftDockHeightPct}dvh` }
                  }
                  className="flex flex-col w-full md:h-full overflow-y-auto md:overflow-hidden shrink-0 border-b md:border-b-0 md:border-r border-[#282e3a]"
                >
                  {leftDockTab === 'explorer' ? (
                    <ExplorerPanel
                      objects={project.objects}
                      selectedId={selectedId}
                      selectedIds={selectedIds}
                      multiSelectMode={multiSelectMode}
                      onToggleMultiSelectMode={() => {
                        setMultiSelectMode((prev) => {
                          const next = !prev;
                          showToast(
                            next ? t('studio.multiPickOn') : t('studio.multiPickOff')
                          );
                          return next;
                        });
                      }}
                      onSelect={handleSelectSingle}
                      onSelectMany={handleSelectMany}
                      onAddObject={handleAddObject}
                      onToggleVisible={(id) => {
                        const obj = project.objects.find((o) => o.id === id);
                        if (obj) handleUpdateObject(id, { visible: !obj.visible });
                      }}
                      onToggleLock={(id) => {
                        const obj = project.objects.find((o) => o.id === id);
                        if (obj) handleUpdateObject(id, { locked: !obj.locked });
                      }}
                      onDuplicate={handleDuplicateObject}
                      onDelete={handleDeleteObject}
                      onObjectContextMenu={({ objectId, clientX, clientY }) => {
                        handleSelectSingle(objectId);
                        setContextMenu({ objectId, x: clientX, y: clientY });
                      }}
                    />
                  ) : leftDockTab === 'assets' ? (
                    <AssetsPanel
                      selectedObject={selectedObject}
                      customJumpAudioId={project.systems.audio?.customJumpAudioId}
                      ambientAudioId={project.systems.audio?.ambientAudioId}
                      onApplyTextureToSelected={(patch) => {
                        if (selectedObject) handleUpdateObject(selectedObject.id, patch);
                      }}
                      onInsertObjects={handleInsertObjects}
                      onAssignJumpAudio={(customJumpAudioId) =>
                        markProjectEdited((p) => ({
                          ...p,
                          systems: {
                            ...p.systems,
                            audio: {
                              enabled: p.systems.audio?.enabled ?? true,
                              footstepsEnabled: p.systems.audio?.footstepsEnabled ?? true,
                              jumpSoundEnabled: p.systems.audio?.jumpSoundEnabled ?? true,
                              volume: p.systems.audio?.volume ?? 0.65,
                              ambientAudioId: p.systems.audio?.ambientAudioId,
                              customJumpAudioId,
                            },
                          },
                          updatedAt: Date.now(),
                        }))
                      }
                      onAssignAmbientAudio={(ambientAudioId) =>
                        markProjectEdited((p) => ({
                          ...p,
                          systems: {
                            ...p.systems,
                            audio: {
                              enabled: p.systems.audio?.enabled ?? true,
                              footstepsEnabled: p.systems.audio?.footstepsEnabled ?? true,
                              jumpSoundEnabled: p.systems.audio?.jumpSoundEnabled ?? true,
                              volume: p.systems.audio?.volume ?? 0.65,
                              customJumpAudioId: p.systems.audio?.customJumpAudioId,
                              ambientAudioId,
                            },
                          },
                          updatedAt: Date.now(),
                        }))
                      }
                      onToast={showToast}
                    />
                  ) : (
                    <StudioToolbox onInsertObjects={handleInsertObjects} />
                  )}
                </div>
                {/* Drag-resize divider for Left Dock (vertical bar on landscape, horizontal bar on portrait) */}
                <div
                  onPointerDown={(e) => {
                    e.preventDefault();
                    if (isDesktopViewport) {
                      setResizingDock('left-x');
                      dockResizeStartRef.current = { pos: e.clientX, size: leftDockWidth };
                    } else {
                      setResizingDock('left-y');
                      dockResizeStartRef.current = { pos: e.clientY, size: leftDockHeightPct };
                    }
                  }}
                  title={t('studio.resizeLeftPanel')}
                  className={`shrink-0 z-20 touch-none transition-colors ${
                    isDesktopViewport
                      ? 'w-1.5 h-full cursor-col-resize hover:bg-sky-500/45 -ml-0.5'
                      : 'h-1.5 w-full cursor-row-resize hover:bg-sky-500/45 -mt-0.5'
                  } ${
                    resizingDock === 'left-x' || resizingDock === 'left-y'
                      ? 'bg-sky-500/70'
                      : 'bg-transparent'
                  }`}
                />
              </>
            )}

            <div className="flex-1 relative min-w-0 min-h-0">
              <EngineViewport
                ref={viewportRef}
                objects={project.objects}
                animations={project.animations || []}
                selectedId={selectedId}
                selectedIds={selectedIds}
                multiSelectMode={multiSelectMode}
                isPlaying={false}
                gizmoMode={gizmoMode}
                transformSpace={transformSpace}
                snapEnabled={snapEnabled}
                snapStep={snapStep}
                rotateSnapDeg={rotateSnapDeg}
                lighting={project.lighting}
                graphicsLevel={project.graphicsLevel}
                cameraSensitivity={cameraSensitivity}
                physicsConfig={project.systems.physics}
                cameraConfig={project.systems.camera}
                playerAnimations={project.systems.playerAnimations}
                focusSharpnessEnabled={accountSettings.focusSharpnessEnabled !== false}
                maxFpsMode={Boolean(accountSettings.maxFpsMode)}
                playerShadowSharpness={accountSettings.playerShadowSharpness ?? 0}
                onSelectObject={handleSelectSingle}
                onSelectObjects={handleSelectMany}
                onObjectContextMenu={({ objectId, clientX, clientY }) => {
                  if (objectId) handleSelectSingle(objectId);
                  setContextMenu({ objectId, x: clientX, y: clientY });
                }}
                onCommitTransform={(id, position, rotation, scale) =>
                  handleUpdateObject(id, { position, rotation, scale })
                }
                onCommitTransformsBatch={handleCommitTransformsBatch}
                onTriggerTouch={handleTriggerTouch}
                onCollectItem={handleCollectItem}
                onStatsUpdate={setRenderStats}
                studioCollaborators={remoteStudioCollaborators}
                onStudioCameraChange={handleStudioCameraChange}
              />
            </div>

            {showInspector && (
              <>
                {/* Drag-resize divider for Right Dock */}
                <div
                  onPointerDown={(e) => {
                    e.preventDefault();
                    if (isDesktopViewport) {
                      setResizingDock('right-x');
                      dockResizeStartRef.current = { pos: e.clientX, size: rightDockWidth };
                    } else {
                      setResizingDock('right-y');
                      dockResizeStartRef.current = { pos: e.clientY, size: rightDockHeightPct };
                    }
                  }}
                  title={t('studio.resizeRightPanel')}
                  className={`shrink-0 z-20 touch-none transition-colors ${
                    isDesktopViewport
                      ? 'w-1.5 h-full cursor-col-resize hover:bg-sky-500/45 -mr-0.5'
                      : 'h-1.5 w-full cursor-row-resize hover:bg-sky-500/45 -mb-0.5'
                  } ${
                    resizingDock === 'right-x' || resizingDock === 'right-y'
                      ? 'bg-sky-500/70'
                      : 'bg-transparent'
                  }`}
                />
                <div
                  style={
                    isDesktopViewport
                      ? { width: `${rightDockWidth}px` }
                      : { height: `${rightDockHeightPct}dvh` }
                  }
                  className="flex w-full md:h-full overflow-y-auto md:overflow-hidden shrink-0 border-t md:border-t-0 md:border-l border-[#282e3a]"
                >
                  <InspectorPanel
                    selectedObject={selectedObject}
                    selectedObjects={selectedObjects}
                    allObjects={project.objects}
                    onUpdate={handleUpdateObject}
                    onUpdateBatch={handleUpdateBatch}
                    onDuplicate={handleDuplicateObject}
                    onDuplicateBatch={(items) => handleInsertObjects(items, false)}
                    onDuplicateSelectedBatch={handleDuplicateSelectedBatch}
                    onDelete={handleDeleteObject}
                    onDeleteBatch={handleDeleteBatch}
                    onDropToGround={handleDropToGround}
                    onSeparateCsg={handleSeparateCsg}
                    onClearSelection={() => handleSelectMany([], null)}
                    onFocus={(id) => viewportRef.current?.focusObject(id)}
                  />
                </div>
              </>
            )}
          </>
        )}

        {mode === 'nodes' && (
          <NodeEditor
            nodes={project.nodes}
            edges={project.edges}
            objects={project.objects}
            scripts={project.scripts}
            animations={project.animations || []}
            onChange={(nodes, edges) =>
              markProjectEdited((p) => ({ ...p, nodes, edges, updatedAt: Date.now() }))
            }
          />
        )}

        {mode === 'code' && (
          <CodeEditor
            scripts={project.scripts}
            scriptLanguage={project.scriptLanguage || 'hybrid'}
            projectObjects={project.objects}
            projectAnimations={project.animations || []}
            projectNodes={project.nodes}
            onChangeLanguage={(scriptLanguage) =>
              markProjectEdited((p) => ({ ...p, scriptLanguage, updatedAt: Date.now() }))
            }
            onChange={(scripts) =>
              markProjectEdited((p) => ({ ...p, scripts, updatedAt: Date.now() }))
            }
          />
        )}

        {mode === 'gui' && (
          <GuiDesigner
            guis={project.guis || []}
            onChange={(guis) =>
              markProjectEdited((p) => ({ ...p, guis, updatedAt: Date.now() }))
            }
            onNotify={showToast}
          />
        )}

        {mode === 'ai' && (
          <StudioAIPanel
            project={project}
            onAddObjects={(rawObjects) => {
              const built: SceneObject[] = rawObjects.map((r, i) => ({
                id: createId(r.type || 'block'),
                name: r.name || `AI_Part_${i + 1}`,
                type: r.type || 'block',
                position: r.position || [0, 1, 0],
                rotation: r.rotation || [0, 0, 0],
                scale: r.scale || [2, 2, 2],
                material: r.material || { color: '#38bdf8', roughness: 0.45, metalness: 0.1, opacity: 1 },
                anchored: r.anchored !== undefined ? r.anchored : true,
                collidable: r.collidable !== undefined ? r.collidable : r.type !== 'light',
                visible: true,
                locked: false,
                ...(r.textureId ? { textureId: r.textureId } : {}),
                ...(r.triggerTag ? { triggerTag: r.triggerTag } : {}),
                ...(r.itemName ? { itemName: r.itemName } : {}),
                ...(r.lightKind ? { lightKind: r.lightKind } : {}),
                ...(r.lightIntensity !== undefined ? { lightIntensity: r.lightIntensity } : {}),
                ...(r.lightRange !== undefined ? { lightRange: r.lightRange } : {}),
              }));
              if (built.length > 0) {
                const placedBuilt = placeItemsInFront(built);
                mutateObjects((prev) => [...prev, ...placedBuilt]);
                setSelectedId(placedBuilt[0].id);
                setSelectedIds(placedBuilt.map((b) => b.id));
                showToast(`AI เพิ่มวัตถุ 3D ลงในฉากแล้ว ${placedBuilt.length} ชิ้น`);
              }
            }}
            onUpsertScript={(scriptSpec) => {
              markProjectEdited((p) => {
                const existingIdx = p.scripts.findIndex(
                  (s) => s.name.toLowerCase() === scriptSpec.name.toLowerCase()
                );
                const nextScripts = [...p.scripts];
                if (existingIdx >= 0) {
                  nextScripts[existingIdx] = {
                    ...nextScripts[existingIdx],
                    code: scriptSpec.code,
                    enabled: scriptSpec.enabled ?? true,
                    updatedAt: Date.now(),
                  };
                } else {
                  nextScripts.push({
                    id: createId('script'),
                    name: scriptSpec.name,
                    enabled: scriptSpec.enabled ?? true,
                    code: scriptSpec.code,
                    updatedAt: Date.now(),
                  });
                }
                return {
                  ...p,
                  ...(scriptSpec.scriptLanguage && p.scriptLanguage !== 'hybrid'
                    ? { scriptLanguage: 'hybrid' as const }
                    : {}),
                  scripts: nextScripts,
                  updatedAt: Date.now(),
                };
              });
              showToast(`AI บันทึกสคริปต์ "${scriptSpec.name}" แล้ว`);
            }}
            onAddNodesAndEdges={(rawNodes, rawEdges) => {
              const idMap = new Map<string, string>();
              const baseOffset = projectRef.current.nodes.length * 24;
              const newNodes = rawNodes.map((n, idx) => {
                const oldId = n.id || `n_${idx}`;
                const freshId = createId('node');
                idMap.set(oldId, freshId);
                return {
                  id: freshId,
                  kind: n.kind || 'action_toast',
                  title: n.title || 'AI Node',
                  x: typeof n.x === 'number' ? n.x : 80 + (idx % 3) * 240,
                  y: typeof n.y === 'number' ? n.y : 80 + baseOffset + Math.floor(idx / 3) * 140,
                  config: n.config && typeof n.config === 'object' ? n.config : {},
                };
              });
              const newEdges = rawEdges
                .map((e) => {
                  const fromId = idMap.get(String(e.fromNodeId || ''));
                  const toId = idMap.get(String(e.toNodeId || ''));
                  if (!fromId || !toId) return null;
                  return {
                    id: createId('edge'),
                    fromNodeId: fromId,
                    toNodeId: toId,
                    fromPort: e.fromPort || 'out',
                    toPort: e.toPort || 'in',
                  };
                })
                .filter((e): e is NonNullable<typeof e> => e !== null);
              markProjectEdited((p) => ({
                ...p,
                nodes: [...p.nodes, ...newNodes],
                edges: [...p.edges, ...newEdges],
                updatedAt: Date.now(),
              }));
              showToast(`AI เพิ่ม Logic Nodes ${newNodes.length} โหนดแล้ว`);
            }}
            onAddAnimation={(clip) => {
              const builtClip = {
                id: createId('anim'),
                name: String(clip.name || 'AI_Animation').slice(0, 40),
                duration: Math.max(0.2, Math.min(20, Number(clip.duration) || 1.2)),
                loop: Boolean(clip.loop),
                keyframes: Array.isArray(clip.keyframes) ? clip.keyframes : [],
              };
              markProjectEdited((p) => ({
                ...p,
                animations: [...(p.animations || []), builtClip],
                updatedAt: Date.now(),
              }));
              showToast(`AI สร้างคลิปอนิเมชั่น "${builtClip.name}" แล้ว`);
            }}
            onUpdateSystems={(patch) => {
              markProjectEdited((p) => ({
                ...p,
                ...(patch.lighting ? { lighting: { ...p.lighting, ...patch.lighting } } : {}),
                ...(patch.physics
                  ? {
                      systems: {
                        ...p.systems,
                        physics: { ...p.systems.physics, ...patch.physics },
                      },
                    }
                  : {}),
                updatedAt: Date.now(),
              }));
              showToast('AI อัปเดตการตั้งค่าแสง/ท้องฟ้า/ฟิสิกส์แล้ว');
            }}
            onSwitchWorkspace={(dest) => {
              if (dest === 'animations-studio') {
                openAnimationsStudio('editor');
                return;
              }
              if (dest === 'scene') setRibbonTab('home');
              else if (dest === 'nodes' || dest === 'code') setRibbonTab('logic');
              else if (dest === 'gui') setRibbonTab('gui');
              else if (dest === 'systems') setRibbonTab('systems');
              else if (dest === 'ai') setRibbonTab('ai');
              setMode(dest);
            }}
            onToast={showToast}
          />
        )}

        {mode === 'systems' && (
          <SystemsSettingsPanel
            gameId={project.id}
            projectName={project.name}
            projectDescription={project.description}
            projectThumbnail={project.thumbnail}
            experience={project.experience}
            teamCreate={project.teamCreate}
            currentUserId={effectiveCreator.id}
            systems={project.systems}
            lighting={project.lighting}
            graphicsLevel={project.graphicsLevel}
            cameraSensitivity={cameraSensitivity}
            renderStats={renderStats}
            scriptLanguage={project.scriptLanguage || 'hybrid'}
            projectAnimations={project.animations || []}
            publishingWeb={publishingWeb}
            webShareUrl={webShareUrl}
            onUpdateMeta={(patch) =>
              markProjectEdited((p) => ({
                ...p,
                ...(patch.name !== undefined ? { name: patch.name } : {}),
                ...(patch.description !== undefined ? { description: patch.description } : {}),
                ...(patch.thumbnail !== undefined ? { thumbnail: patch.thumbnail } : {}),
                ...(patch.experience !== undefined ? { experience: patch.experience } : {}),
                updatedAt: Date.now(),
              }))
            }
            onChangeSystems={(systems) =>
              markProjectEdited((p) => ({ ...p, systems, updatedAt: Date.now() }))
            }
            onChangeLighting={(lighting) =>
              markProjectEdited((p) => ({ ...p, lighting, updatedAt: Date.now() }))
            }
            onChangeGraphicsLevel={handleChangeGraphicsLevel}
            onChangeCameraSensitivity={handleChangeCameraSensitivity}
            onChangeScriptLanguage={(scriptLanguage) =>
              markProjectEdited((p) => ({ ...p, scriptLanguage, updatedAt: Date.now() }))
            }
            onImportAnimationClip={(clip) =>
              markProjectEdited((p) => {
                const existing = p.animations || [];
                if (existing.some((c) => c.id === clip.id)) return p;
                return { ...p, animations: [...existing, clip], updatedAt: Date.now() };
              })
            }
            onBakeLights={handleBakeLights}
            onPublishToWeb={handlePublishToWeb}
            onChangePublishedAccess={(nextAccess) => {
              if (projectRef.current.experience?.publishedAt) {
                handleChangePublishedAccess(projectRef.current.id, nextAccess);
              }
            }}
            onBuildGithubShareLink={async (customBaseUrl?: string) => {
              const token = await encodeProjectForShareHash(projectRef.current);
              const fallbackBase =
                typeof window !== 'undefined' && window.location.protocol !== 'file:'
                  ? `${window.location.origin}${window.location.pathname}`
                  : 'https://ais-pre-v4kp5zkfnf4y4sjc3z5ky2-1051591487352.asia-east1.run.app/';
              const base = (customBaseUrl?.trim() || fallbackBase).split('#')[0].split('?')[0];
              return `${base}#kbg=${encodeURIComponent(token)}`;
            }}
            onDownloadGithubHtml={async (customBaseUrl?: string) => {
              const res = await exportStandaloneHtmlBundle(projectRef.current, customBaseUrl?.trim() || undefined);
              showToast(`ดาวน์โหลด "${res.fileName}" (${(res.bytes / 1024).toFixed(1)} KB) แล้ว`);
            }}
            onExportJson={() => {
              const exported = exportProjectToFile(projectRef.current);
              showToast(`Export "${exported.name}.json" เรียบร้อย`);
            }}
            onSwitchToBuild={() => handleRibbonSwitch('home')}
            onToast={showToast}
          />
        )}

        {toast && (
          <div className="fixed top-28 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-md bg-[#181b22]/95 border border-blue-500/50 text-xs text-slate-100 shadow-lg pointer-events-none whitespace-nowrap max-w-[90vw] truncate">
            {toast.text}
          </div>
        )}
      </main>

      {/* Docked Output Console + Roblox Studio-style Command Bar */}
      <footer className="shrink-0 bg-[#14171d] border-t border-[#282e3a]">
        <div className="h-8 flex items-center gap-2 px-3">
          <button
            type="button"
            onClick={() => setShowOutput((p) => !p)}
            className="flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Output ({outputLogs.length})</span>
            {showOutput ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          </button>

          <div className="w-px h-4 bg-[#282e3a] mx-1 shrink-0" />

          <div className="flex-1 flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] text-blue-400 font-mono-num shrink-0">&gt;</span>
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRunCommand();
              }}
              placeholder="Command Bar (เช่น help, count, add block, add coin, add tree)"
              className="flex-1 bg-transparent text-[11px] text-slate-200 placeholder:text-slate-600 font-mono-num outline-none min-w-0"
            />
          </div>
        </div>

        {showOutput && (
          <div className="h-36 overflow-y-auto px-4 py-2 border-t border-[#282e3a] font-mono-num text-[11px] space-y-1 bg-[#0f1217]">
            {outputLogs.length === 0 ? (
              <div className="text-slate-500 py-4 text-center">
                ยังไม่มีข้อความ Output กด "ทดลองเล่น" หรือพิมพ์ help ใน Command Bar
              </div>
            ) : (
              outputLogs.map((log) => (
                <div
                  key={log.id}
                  className={`flex items-start gap-2 ${
                    log.level === 'error'
                      ? 'text-red-400'
                      : log.level === 'warn'
                      ? 'text-amber-300'
                      : log.level === 'event'
                      ? 'text-blue-300'
                      : 'text-slate-300'
                  }`}
                >
                  <span className="text-slate-500 shrink-0">[{log.source}]</span>
                  <span className="break-words">{log.message}</span>
                </div>
              ))
            )}
          </div>
        )}
      </footer>

      <SaveCloudModal
        isOpen={showSaveModal}
        project={project}
        isOwnedCurrent={canEditCurrent}
        isOwnedProject={isOwnedByMe}
        onClose={() => setShowSaveModal(false)}
        onLoadProject={handleLoadProject}
        onNewFromTemplate={handleNewFromTemplate}
        onRenameProject={handleRenameProject}
      />

      <AccountSettingsModal
        open={accountModalOpen}
        initialTab={accountModalTab}
        user={authUser}
        authToken={authToken}
        settings={accountSettings}
        onClose={() => setAccountModalOpen(false)}
        onAuthChange={handleAuthChange}
        onUpdateSettings={handleUpdateAccountSettings}
        onOpenWardrobe={() => setWardrobeOpen(true)}
        onDownloadGameBundle={
          isOwnedCurrent
            ? async () => {
                const res = await exportStandaloneHtmlBundle(project);
                showToast(`ดาวน์โหลด "${res.fileName}" แล้ว`);
              }
            : undefined
        }
        onToast={showToast}
      />

      {contextMenu && mode === 'scene' && (
        <ContextMenu
          object={
            contextMenu.objectId
              ? project.objects.find((o) => o.id === contextMenu.objectId) ?? null
              : null
          }
          x={contextMenu.x}
          y={contextMenu.y}
          hasClipboard={Boolean(clipboardObject)}
          onClose={() => setContextMenu(null)}
          onFocus={(id) => viewportRef.current?.focusObject(id)}
          onDuplicate={handleDuplicateObject}
          onCopy={handleContextCopy}
          onPaste={handleContextPaste}
          onDelete={handleDeleteObject}
          onUpdate={handleUpdateObject}
          onApplyTextureByInput={handleContextApplyTexture}
          onAddDecalByInput={handleContextAddDecal}
          onAddSoundByInput={handleContextAddSound}
          onAddEffect={handleContextAddEffect}
          onLinkToNode={handleLinkObjectToNode}
          onAddScript={handleAddScriptToObject}
          onQuickAdd={(type) => handleAddObject(type)}
        />
      )}

      {wardrobeOpen && (
        <WardrobeModal
          currentOutfit={equippedOutfit}
          authToken={authToken}
          currentUsername={authUser?.username || null}
          studioObjects={project.objects}
          onEquipOutfit={handleEquipOutfit}
          onClose={() => setWardrobeOpen(false)}
          onRequireLogin={() => {
            setWardrobeOpen(false);
            openAccountModal('account');
          }}
          onToast={showToast}
        />
      )}

      {showTeamSetupModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#11151d] border border-[#232b3b] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-400" />
                <h3 className="text-sm font-bold text-white">Team Create · ร่วมสร้างโปรเจกต์</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTeamSetupModal(false)}
                className="text-xs text-slate-400 hover:text-white px-2 py-1 rounded bg-[#1a202c] cursor-pointer"
              >
                ปิด
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  ชื่อผู้เล่นที่จะสร้างด้วย (คั่นด้วย , )
                </label>
                <input
                  type="text"
                  value={teamAllowedNamesDraft}
                  onChange={(e) => setTeamAllowedNamesDraft(e.target.value)}
                  placeholder="เช่น PlayerA, FriendB (เว้นว่าง = ใครก็ได้ที่มีรหัส)"
                  className="w-full px-3 py-2 rounded-lg bg-[#0a0d13] border border-[#263042] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  เพื่อนแค่ใส่ชื่อผู้เล่นให้ตรงกับรายการนี้ + รหัสโปรเจกต์ในหน้า Lobby ก็เข้ามาสร้างพร้อมกันได้ทันที
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  รหัสของโปรเจกต์ (4–16 ตัวอักษร A-Z / 0-9)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={teamCodeDraft}
                    onChange={(e) => setTeamCodeDraft(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16))}
                    placeholder="กำหนดเองหรือเว้นว่างให้สุ่มอัตโนมัติ"
                    className="flex-1 px-3 py-2 rounded-lg bg-[#0a0d13] border border-[#263042] text-xs font-mono-num text-sky-200 placeholder-slate-500 focus:outline-none focus:border-sky-500"
                  />
                  {project.teamCreate?.inviteCode && (
                    <button
                      type="button"
                      onClick={() => {
                        const code = project.teamCreate?.inviteCode || '';
                        navigator.clipboard?.writeText(code).catch(() => undefined);
                        showToast(`คัดลอกรหัสโปรเจกต์ ${code} แล้ว`);
                      }}
                      className="px-2.5 py-2 rounded-lg bg-[#1a2230] hover:bg-[#232d40] border border-[#2e3b52] text-xs text-sky-200 cursor-pointer"
                    >
                      คัดลอก
                    </button>
                  )}
                </div>
              </div>

              {studioCollaborators.length > 0 && (
                <div className="rounded-lg bg-[#0b0f16] border border-[#1d2534] px-3 py-2 text-[11px] text-slate-300 space-y-1">
                  <div className="text-sky-300 font-semibold">กำลังออนไลน์ ({studioCollaborators.length})</div>
                  <div className="flex flex-wrap gap-1.5">
                    {studioCollaborators.map((c) => (
                      <span
                        key={c.clientId}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#131a26] border border-[#243045] text-[10px]"
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: c.color || '#38bdf8' }}
                        />
                        <span>{c.username}</span>
                        {c.isTesting && <span className="text-emerald-400">· ทดสอบ</span>}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowTeamSetupModal(false)}
                className="px-3 py-2 rounded-lg bg-[#1a202c] hover:bg-[#232a39] text-xs text-slate-200 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={teamSetupBusy}
                onClick={() => void handleSaveTeamSetupFromStudio()}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer"
              >
                {teamSetupBusy ? 'กำลังบันทึก...' : 'บันทึกรหัส & เปิด Team Create'}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    );
  };

  return (
    <I18nProvider
      language={language}
      languageMode={languageMode}
      detectedCountry={detectedCountry}
      detectedLanguage={detectedLanguage}
      onSelectLanguage={handleSelectLanguage}
      onSelectAuto={handleEnableAutoLanguage}
    >
      {renderActiveView()}
      {updateAvailable && !updateDismissed && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[120] w-[calc(100vw-1.5rem)] max-w-md rounded-xl overflow-hidden bg-[#0c0f16]/95 border border-[#00a2ff]/60 shadow-[0_14px_38px_rgba(0,0,0,0.65),0_0_24px_rgba(0,162,255,0.22)] backdrop-blur-md">
          <div className="h-[2px] w-full brand-split-bar" />
          <div className="flex items-center gap-3 px-3.5 py-2.5">
            <div className="w-8 h-8 shrink-0 rounded-lg bg-[#00a2ff]/15 border border-[#00a2ff]/40 flex items-center justify-center text-[#00a2ff]">
              <RefreshCw className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-white leading-tight">
                พบเวอร์ชันใหม่ของเว็บ
              </div>
              <div className="text-[11px] text-slate-300 leading-tight mt-0.5 truncate">
                กรุณารีเฟรชหน้าเว็บเพื่อใช้งานการอัปเดตล่าสุด
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="brand-btn-primary shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
            >
              รีเฟรช
            </button>
            <button
              type="button"
              onClick={() => setUpdateDismissed(true)}
              aria-label="ปิดแจ้งเตือน"
              className="shrink-0 p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </I18nProvider>
  );
}


