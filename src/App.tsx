import {
  Anchor,
  Bot,
  Box,
  ChevronDown,
  ChevronUp,
  Circle,
  Clapperboard,
  Code2,
  Copy,
  Crosshair,
  Cylinder,
  Flag,
  FolderTree,
  Gauge,
  Gem,
  Grid,
  Heart,
  Home,
  Lightbulb,
  Lock,
  Maximize2,
  Move,
  Package,
  PanelLeft,
  PanelRight,
  Play,
  Redo2,
  RotateCw,
  Save,
  Scissors,
  Settings,
  Shield,
  Shirt,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Terminal,
  Trash2,
  Trees,
  Triangle,
  Undo2,
  Upload,
  User,
  Volume2,
  VolumeX,
  Workflow,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountSettingsModal } from './components/AccountSettingsModal.tsx';
import { AnimationEditor } from './components/AnimationEditor.tsx';
import { AssetsPanel } from './components/AssetsPanel.tsx';
import { ChatDrawer } from './components/ChatDrawer.tsx';
import { CodeEditor } from './components/CodeEditor.tsx';
import { EngineViewport, type EngineViewportHandle } from './components/EngineViewport.tsx';
import { ExplorerPanel } from './components/ExplorerPanel.tsx';
import { FullscreenButton } from './components/FullscreenButton.tsx';
import { GameLobby } from './components/GameLobby.tsx';
import { InspectorPanel } from './components/InspectorPanel.tsx';
import { LoadingOverlay, type LoadingStages } from './components/LoadingOverlay.tsx';
import { NodeEditor } from './components/NodeEditor.tsx';
import { SaveCloudModal } from './components/SaveCloudModal.tsx';
import { StudioAIPanel } from './components/StudioAIPanel.tsx';
import { StudioToolbox } from './components/StudioToolbox.tsx';
import { SystemsSettingsPanel } from './components/SystemsSettingsPanel.tsx';
import { WardrobeModal } from './components/WardrobeModal.tsx';
import { LeaderboardWidget } from './components/LeaderboardWidget.tsx';
import { FriendsModal } from './components/FriendsModal.tsx';
import { PlayerProfileModal } from './components/PlayerProfileModal.tsx';
import { ResizableFloatingWindow } from './components/ResizableFloatingWindow.tsx';


import { buildSignedPackage, createId, deepClone, validateProjectPackage } from './engine/coreKernel.ts';
import { isCsgSupportedObject } from './engine/csgUtils.ts';
import {
  loadLocalEquippedOutfit,
  sanitizeOutfitClient,
  saveLocalEquippedOutfit,
  saveStudioOutfitModel,
  sceneObjectsToOutfitParts,
} from './engine/outfitCatalog.ts';
import { CreatorLogicSandbox } from './engine/sandbox.ts';
import {
  createBlankBaseplateProject,
  getStarterCatalog,
} from './engine/templates.ts';
import {
  deriveGraphicsProfile,
  type AccountSettings,
  type AppViewMode,
  type AuthUser,
  type AvatarOutfitConfig,
  type ChatMessage,
  type GizmoMode,
  type InventoryItem,
  type OutputLogEntry,
  type PlayerTransformPacket,
  type ProjectPackage,
  type RenderStats,
  type SceneObject,
  type SceneObjectType,
  type StudioRibbonTab,
  type WorkspaceMode,
  type LeaderboardEntry,
  type FriendRecord,
  type FriendRequest,
  type RemotePlayerState,
} from './engine/types.ts';
import { cacheGamePayload, getCachedGame } from './storage/gameCache.ts';
import {
  getLocalCreatorIdentity,
  isProjectOwnedBy,
  loadCameraSensitivity,
  saveCameraSensitivity,
} from './storage/identity.ts';
import {
  decodeProjectFromShareHash,
  encodeProjectForShareHash,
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
  }

  return base;
}

export default function App() {
  const creator = useMemo(() => getLocalCreatorIdentity(), []);
  const starterGames = useMemo(() => getStarterCatalog(), []);

  const [appView, setAppView] = useState<AppViewMode>('lobby');
  const [playSessionKey, setPlaySessionKey] = useState(0);
  const [localProjects, setLocalProjects] = useState<LocalProjectSummary[]>([]);

  const [project, setProject] = useState<ProjectPackage>(() => starterGames[0]);
  const [mode, setMode] = useState<WorkspaceMode>('scene');
  const [ribbonTab, setRibbonTab] = useState<StudioRibbonTab>('home');
  const [leftDockTab, setLeftDockTab] = useState<'explorer' | 'toolbox' | 'assets'>('explorer');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapStep, setSnapStep] = useState<number>(0.5);
  const [rotateSnapDeg, setRotateSnapDeg] = useState<number>(15);
  const [showLeftDock, setShowLeftDock] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [showOutput, setShowOutput] = useState(false);
  const [commandInput, setCommandInput] = useState('');
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showQuickSettings, setShowQuickSettings] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [renderStats, setRenderStats] = useState<RenderStats>(INITIAL_STATS);
  const [outputLogs, setOutputLogs] = useState<OutputLogEntry[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [activeSlot, setActiveSlot] = useState<number>(0);
  const [pendingChatAnnounce, setPendingChatAnnounce] = useState<{ id: number; text: string } | null>(null);
  const [dirtySaveState, setDirtySaveState] = useState<'saved' | 'saving'>('saved');
  const [cameraSensitivity, setCameraSensitivity] = useState<number>(() => loadCameraSensitivity());

  // Account & Out-of-Game Settings (authToken kept strictly in React state / memory ONLY)
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalTab, setAccountModalTab] = useState<'account' | 'settings' | 'install'>('account');
  const [accountSettings, setAccountSettings] = useState<AccountSettings>(() => ({
    graphicsLevel: 6,
    cameraSensitivity: loadCameraSensitivity(),
    showSpeechBubbles: true,
    showOtherPlayers: true,
    defaultScriptLanguage: 'hybrid',
  }));
  const [playerHealth, setPlayerHealth] = useState<number>(100);
  const [cacheStatusText, setCacheStatusText] = useState<string>('');
  const [equippedOutfit, setEquippedOutfit] = useState<AvatarOutfitConfig>(() =>
    loadLocalEquippedOutfit()
  );
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const [showAnimationWindow, setShowAnimationWindow] = useState(false);
  const [publishingWeb, setPublishingWeb] = useState(false);
  const [webShareUrl, setWebShareUrl] = useState<string | null>(null);

  // Leaderboard & Friends State
  const [showLeaderboard, setShowLeaderboard] = useState(true);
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

  const localUserId = authUser?.id || getLocalCreatorIdentity().id;
  const localUsername = authUser?.username || getLocalCreatorIdentity().name;

  // Real connected multiplayer players in the current game room session
  const [activeServerPlayers, setActiveServerPlayers] = useState<RemotePlayerState[]>([]);

  const leaderboardEntries = useMemo<LeaderboardEntry[]>(() => {
    // Current user in this game session
    const totalItems = inventory.reduce((sum, item) => sum + item.count, 0);
    const calculatedScore = totalItems * 100 + 100;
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

    // Only real remote players connected to this active server session!
    for (const p of activeServerPlayers) {
      if (p.id && p.id !== localUserId) {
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
  }, [localUserId, localUsername, equippedOutfit, activeServerPlayers, inventory]);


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

  const handleSendFriendRequest = (targetUserId: string, targetUsername: string) => {
    showToast(`Friend request sent to ${targetUsername}!`);
    setTimeout(() => {
      setFriends((prev) => {
        if (prev.some((f) => f.userId === targetUserId)) return prev;
        const targetPlayer = leaderboardEntries.find((p) => p.userId === targetUserId);
        return [...prev, { userId: targetUserId, username: targetUsername, status: 'online', outfit: targetPlayer?.outfit }];
      });
      showToast(`${targetUsername} accepted your friend request!`);
    }, 3000);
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

  const isOwnedCurrent = isOwnedByMe(project.ownerId);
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

  // Hard guard: require signed-in account AND ownership to stay in Editor mode
  useEffect(() => {
    if (appView !== 'editor') return;
    if (!authUser) {
      setAppView('lobby');
      setAccountModalTab('account');
      setAccountModalOpen(true);
      showToast('กรุณาสมัครสมาชิกหรือเข้าสู่ระบบก่อนสร้างและแก้ไขเกม');
      return;
    }
    if (!isOwnedCurrent) {
      setAppView('lobby');
      showToast('ไม่มีสิทธิ์แก้ไขเกมที่ไม่ใช่ของคุณ');
    }
  }, [appView, authUser, isOwnedCurrent, showToast]);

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

  // Debounced auto-save to local IndexedDB ONLY when editing an owned game in Studio
  useEffect(() => {
    if (appView !== 'editor' || !hasEditedInSessionRef.current) return;
    if (!isOwnedByMe(project.ownerId)) return;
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
  }, [project, appView, isOwnedByMe, refreshLocalProjects]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleChangeCameraSensitivity = useCallback((value: number) => {
    const saved = saveCameraSensitivity(value);
    setCameraSensitivity(saved);
    setAccountSettings((prev) => ({ ...prev, cameraSensitivity: saved }));
  }, []);

  const handleUpdateAccountSettings = useCallback((next: AccountSettings) => {
    setAccountSettings(next);
    const savedSens = saveCameraSensitivity(next.cameraSensitivity);
    setCameraSensitivity(savedSens);
    setProject((p) => ({ ...p, graphicsLevel: next.graphicsLevel }));
  }, []);

  const openAccountModal = useCallback((tab: 'account' | 'settings' | 'install') => {
    setAccountModalTab(tab);
    setAccountModalOpen(true);
  }, []);

  const addInventoryItem = useCallback(
    (name: string, color: string, count: number) => {
      setInventory((prev) => {
        const cfg = projectRef.current.systems.inventory;
        if (!cfg.enabled) return prev;
        const existingIdx = prev.findIndex((it) => it.name === name && it.count < cfg.stackLimit);
        if (existingIdx >= 0) {
          const next = [...prev];
          next[existingIdx] = {
            ...next[existingIdx],
            count: Math.min(cfg.stackLimit, next[existingIdx].count + count),
          };
          return next;
        }
        if (prev.length >= cfg.maxSlots) {
          showToast('ช่องเก็บของเต็มแล้ว');
          return prev;
        }
        return [...prev, { id: createId('item'), name, color, count: Math.min(cfg.stackLimit, count) }];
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
    setActiveSlot(0);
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
    async (target: ProjectPackage) => {
      const check = validateProjectPackage(target);
      if (!check.ok || !check.project) {
        showToast(check.error || 'ข้อมูลเกมไม่สมบูรณ์ ไม่สามารถเปิดเล่นได้');
        return;
      }
      const verified = check.project;
      setCacheStatusText('กำลังตรวจแคชระบบเกม...');
      setProject(verified);
      setSelectedId(null);
      setInventory([]);
      setActiveSlot(0);
      setPlayerHealth(verified.systems.health?.maxHealth ?? 100);
      setShowQuickSettings(false);
      setWardrobeOpen(false);
      setChatOpen(true);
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

      try {
        const cached = await getCachedGame(verified.id, verified.checksum);
        if (cached) {
          setCacheStatusText('โหลดระบบเกมจากแคชเครื่องเรียบร้อย');
          setProject(cached);
        } else {
          await cacheGamePayload(verified);
          setCacheStatusText('ดาวน์โหลดและเก็บแคชระบบเกมเรียบร้อย');
        }
      } catch {
        setCacheStatusText('เตรียมระบบพร้อมเล่น');
      } finally {
        setLoadingStages((prev) => ({ ...prev, dataVerified: true }));
      }
    },
    [showToast]
  );

  // Strict account + ownership check: must be signed in and own the game to edit or configure
  const enterEditorMode = useCallback(
    (target: ProjectPackage, initialSection: 'build' | 'configure' = 'build') => {
      if (!authUser) {
        openAccountModal('account');
        showToast('กรุณาสมัครสมาชิกหรือเข้าสู่ระบบก่อนสร้างและแก้ไขเกม');
        return;
      }
      if (!isOwnedByMe(target.ownerId)) {
        showToast('ไม่สามารถแก้ไขหรือคัดลอกเกมที่ไม่ใช่ของคุณได้');
        return;
      }
      hasEditedInSessionRef.current = false;
      setProject(target);
      setSelectedId(null);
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
    [authUser, isOwnedByMe, openAccountModal, showToast]
  );

  const handlePlayLocal = useCallback(
    async (id: string) => {
      const loaded = await loadProjectLocal(id);
      if (loaded) {
        enterPlayMode(loaded);
      } else {
        showToast('ไม่พบข้อมูลโปรเจกต์ในเครื่อง หรือไฟล์เสียหาย');
      }
    },
    [enterPlayMode, showToast]
  );

  const handlePlayPublishedWeb = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/published-games/${encodeURIComponent(id)}`);
        if (!res.ok) {
          showToast('ไม่พบเกมนี้บนเซิร์ฟเวอร์เว็บ');
          return;
        }
        const data = (await res.json()) as { game?: { project?: ProjectPackage } };
        if (data.game?.project) {
          enterPlayMode(data.game.project);
        } else {
          showToast('ข้อมูลเกมบนเว็บไม่สมบูรณ์');
        }
      } catch {
        showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อเปิดเกมได้');
      }
    },
    [enterPlayMode, showToast]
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

  const handlePublishToWeb = useCallback(async () => {
    if (!authToken || !authUser) {
      openAccountModal('account');
      showToast('กรุณาเข้าสู่ระบบก่อนอัปโหลดเกมขึ้นลิงก์เว็บ');
      return;
    }
    const cur = projectRef.current;
    if (!isOwnedByMe(cur.ownerId)) {
      showToast('ไม่มีสิทธิ์อัปโหลดเกมของผู้อื่น');
      return;
    }
    setPublishingWeb(true);
    try {
      const res = await fetch('/api/published-games', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ project: cur }),
      });
      const data = (await res.json()) as { ok?: boolean; id?: string; sharePath?: string; error?: string };
      if (!res.ok || !data.ok) {
        showToast(data.error || 'อัปโหลดขึ้นเว็บไม่สำเร็จ');
        return;
      }
      const shareUrl = `${window.location.origin}${data.sharePath || `/?play=${encodeURIComponent(cur.id)}`}`;
      setWebShareUrl(shareUrl);
      setProject((p) => ({
        ...p,
        experience: {
          genre: p.experience?.genre || 'adventure',
          access: p.experience?.access || 'public',
          allowWebJoin: true,
          allowCopying: Boolean(p.experience?.allowCopying),
          publishedAt: Date.now(),
        },
      }));
      showToast('อัปโหลดเกมขึ้นเว็บเรียบร้อย! คัดลอกลิงก์ไปให้เพื่อนเล่นได้เลย');
    } catch {
      showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อเปิดเป็นเว็บได้');
    } finally {
      setPublishingWeb(false);
    }
  }, [authToken, authUser, isOwnedByMe, openAccountModal, showToast]);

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
      if (!isOwnedByMe(projectRef.current.ownerId)) {
        showToast('ไม่สามารถแก้ไขเกมที่ไม่ได้เป็นเจ้าของได้');
        return;
      }
      hasEditedInSessionRef.current = true;
      setProject(updater);
    },
    [isOwnedByMe, showToast]
  );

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

  const handleAddObject = useCallback(
    (type: SceneObjectType) => {
      const obj = createDefaultObject(type, projectRef.current.objects.length);
      mutateObjects((prev) => [...prev, obj]);
      setSelectedId(obj.id);
      if (mode !== 'scene') setMode('scene');
    },
    [mutateObjects, mode]
  );

  const handleInsertObjects = useCallback(
    (items: SceneObject[]) => {
      if (items.length === 0) return;
      mutateObjects((prev) => [...prev, ...items]);
      setSelectedId(items[0].id);
      if (mode !== 'scene') setMode('scene');
      showToast(`วาง "${items[0].name}" ลงฉากแล้ว (${items.length} ชิ้น)`);
    },
    [mutateObjects, mode, showToast]
  );

  const handleUpdateObject = useCallback(
    (id: string, patch: Partial<SceneObject>) => {
      mutateObjects((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
    },
    [mutateObjects]
  );

  const handleDeleteObject = useCallback(
    (id: string) => {
      mutateObjects((prev) => prev.filter((o) => o.id !== id));
      setSelectedId((prev) => (prev === id ? null : prev));
    },
    [mutateObjects]
  );

  const handleDuplicateObject = useCallback(
    (id: string) => {
      const src = projectRef.current.objects.find((o) => o.id === id);
      if (!src) return;
      const copy: SceneObject = {
        ...deepClone(src),
        id: createId(src.type),
        name: `${src.name}_copy`,
        position: [src.position[0] + 2, src.position[1], src.position[2]],
      };
      mutateObjects((prev) => [...prev, copy]);
      setSelectedId(copy.id);
    },
    [mutateObjects]
  );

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
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && selectedId) {
        e.preventDefault();
        handleDuplicateObject(selectedId);
        return;
      }
      if (e.key === 'Delete' && selectedId && mode === 'scene') {
        handleDeleteObject(selectedId);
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
  }, [selectedId, mode, handleUndo, handleRedo, handleDuplicateObject, handleDeleteObject]);

  const selectedObject = useMemo(
    () => project.objects.find((o) => o.id === selectedId) ?? null,
    [project.objects, selectedId]
  );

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
      pushLog({ level: 'event', source: 'Trigger', message: `แตะแท็ก "${tag}" (${objectId})` });
      sandboxRef.current?.emit('touchTrigger', { tag, objectId });
    },
    [pushLog]
  );

  const handleCollectItem = useCallback(
    (obj: SceneObject) => {
      const name = obj.itemName || obj.name;
      const color = obj.itemColor || obj.material.color;
      addInventoryItem(name, color, 1);
      showToast(`เก็บ "${name}" เข้าช่องเก็บของแล้ว`);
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
    setActiveSlot(idx);
    const item = inventory[idx];
    if (!item) return;
    sandboxRef.current?.emit('itemUsed', { name: item.name, color: item.color, count: item.count });
  };

  const handleDropInventoryItem = (idx: number) => {
    setInventory((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setActiveSlot((cur) => (next.length === 0 ? 0 : Math.min(cur, next.length - 1)));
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
      if (!isOwnedByMe(next.ownerId)) {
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
      setUndoStack([]);
      setRedoStack([]);
      setMode('scene');
      setRibbonTab('home');
      setAppView('editor');
      showToast(notice);
      pushLog({ level: 'info', source: 'Storage', message: notice });
    },
    [authUser, enterPlayMode, isOwnedByMe, openAccountModal, pushLog, refreshLocalProjects, showToast]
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
    [accountSettings.defaultScriptLanguage, authUser, effectiveCreator, handleLoadProject, openAccountModal, showToast]
  );

  const handleChangeGraphicsLevel = useCallback(
    (level: number) => {
      const clamped = Math.max(1, Math.min(10, Math.round(level)));
      if (appViewRef.current === 'editor' && isOwnedByMe(projectRef.current.ownerId)) {
        hasEditedInSessionRef.current = true;
      }
      setProject((p) => ({ ...p, graphicsLevel: clamped, updatedAt: Date.now() }));
      setAccountSettings((prev) => ({ ...prev, graphicsLevel: clamped }));
    },
    [isOwnedByMe]
  );

  const handleRenameProject = useCallback(
    (name: string) => {
      if (!isOwnedByMe(projectRef.current.ownerId)) return;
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
          objects: p.objects,
          nodes: p.nodes,
          edges: p.edges,
          scripts: p.scripts,
          systems: p.systems,
          lighting: p.lighting,
          quality: p.quality,
          graphicsLevel: p.graphicsLevel,
        })
      );
    },
    [isOwnedByMe]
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

  const handleRibbonSwitch = (tab: StudioRibbonTab) => {
    setRibbonTab(tab);
    if (tab === 'home' || tab === 'model') setMode('scene');
    else if (tab === 'logic') {
      if (mode !== 'nodes' && mode !== 'code') setMode('nodes');
    } else if (tab === 'animation') {
      setMode('scene');
      setShowAnimationWindow(true);
    } else if (tab === 'ai') setMode('ai');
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

  // ---------- 1) LOBBY VIEW (Default Landing) ----------
  if (appView === 'lobby') {
    return (
      <>
        <GameLobby
          creator={effectiveCreator}
          authUser={authUser}
          starterGames={starterGames}
          localProjects={localProjects}
          isOwned={isOwnedByMe}
          onPlayStarter={(game) => enterPlayMode(game)}
          onPlayLocal={handlePlayLocal}
          onPlayPublishedWeb={handlePlayPublishedWeb}
          onEditLocal={handleEditLocal}
          onConfigureLocal={handleConfigureLocal}
          onCreateNew={() => handleNewFromTemplate('blank')}
          onOpenStorage={() => setShowSaveModal(true)}
          onOpenWardrobe={() => setWardrobeOpen(true)}
          onOpenAccount={() => openAccountModal('account')}
          onOpenSettings={() => openAccountModal('settings')}
          onOpenFriends={() => setShowFriendsModal(true)}
          onOpenProfile={() => {
            const me: LeaderboardEntry = {
              userId: localUserId,
              username: localUsername,
              score: 1250,
              kills: 14,
              deaths: 3,
              level: 12,
              ping: 24,
              outfit: equippedOutfit,
              status: 'ingame',
            };
            setSelectedProfilePlayer(me);
            setShowProfileModal(true);
          }}
          onToast={showToast}
        />

        <SaveCloudModal
          isOpen={showSaveModal}
          project={project}
          isOwnedCurrent={isOwnedCurrent}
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
          onAuthChange={(user, token) => {
            setAuthUser(user);
            setAuthToken(token);
            if (user?.settings?.equippedOutfit) {
              const clean = saveLocalEquippedOutfit(sanitizeOutfitClient(user.settings.equippedOutfit));
              setEquippedOutfit(clean);
            }
          }}
          onUpdateSettings={handleUpdateAccountSettings}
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
            onEquipOutfit={handleEquipOutfit}
            onClose={() => setWardrobeOpen(false)}
            onRequireLogin={() => {
              setWardrobeOpen(false);
              openAccountModal('account');
            }}
            onToast={showToast}
          />
        )}

        {toast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-md bg-[#181b22] border border-blue-500/50 text-xs text-slate-100 shadow-lg pointer-events-none whitespace-nowrap max-w-[90vw] truncate">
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
          chatBubbleEnabled={bubbleEnabled}
          chatBubbleMaxDist={project.systems.chat.bubbleMaxDist}
          showOtherPlayers={
            accountSettings.showOtherPlayers && project.systems.chat.allowCrossPlatform !== false
          }
          onFallDamage={handleFallDamage}
          onLocalPose={(pose) => sendPoseRef.current?.(pose)}
          onSceneReady={handleSceneReady}
          onSelectObject={() => {}}
          onCommitTransform={() => {}}
          onTriggerTouch={handleTriggerTouch}
          onCollectItem={handleCollectItem}
          onStatsUpdate={setRenderStats}
        />

        {/* Top-Right Social & Leaderboard Bar */}
        <div className="absolute top-3 right-3 z-30 flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setShowLeaderboard((p) => !p)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer shadow-lg transition-colors ${
              showLeaderboard
                ? 'bg-amber-600/30 border-amber-500/60 text-amber-200'
                : 'bg-[#181b22]/95 border-[#282e3a] hover:border-slate-500 text-slate-200'
            }`}
            title="Toggle Leaderboard (Tab)"
          >
            <span className="text-amber-400">🏆</span>
            <span className="hidden sm:inline">Leaderboard</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFriendsModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181b22]/95 border border-[#282e3a] hover:border-slate-500 text-xs font-semibold text-slate-200 cursor-pointer shadow-lg transition-colors"
            title="Friends & Search"
          >
            <span className="text-indigo-400">👥</span>
            <span className="hidden sm:inline">Friends</span>
            {friendRequests.length > 0 && (
              <span className="px-1.5 py-0.2 bg-red-600 text-white rounded-full text-[10px] font-bold">
                {friendRequests.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              const me: LeaderboardEntry = {
                userId: localUserId,
                username: localUsername,
                score: 1250,
                kills: 14,
                deaths: 3,
                level: 12,
                ping: 24,
                outfit: equippedOutfit,
                status: 'ingame',
              };
              setSelectedProfilePlayer(me);
              setShowProfileModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181b22]/95 border border-[#282e3a] hover:border-slate-500 text-xs font-semibold text-slate-200 cursor-pointer shadow-lg transition-colors"
            title="My Profile ID"
          >
            <span className="text-emerald-400">👤</span>
            <span className="hidden sm:inline">Profile</span>
          </button>
        </div>

        {/* Roblox-style Leaderboard Widget */}
        <LeaderboardWidget
          isOpen={showLeaderboard}
          onClose={() => setShowLeaderboard(false)}
          entries={leaderboardEntries}
          currentUserId={localUserId}
          onSelectPlayer={(entry) => {
            setSelectedProfilePlayer(entry);
            setShowProfileModal(true);
          }}
        />

        {/* Top-left Play Menu + ChatDrawer */}

        <div className="absolute top-3 left-3 z-20 flex flex-col items-start gap-2 pointer-events-auto">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setShowQuickSettings(false);
                setAppView('lobby');
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#181b22]/95 border border-[#282e3a] hover:border-slate-500 text-xs text-slate-100 cursor-pointer whitespace-nowrap"
              title="กลับหน้าเลือกเกม"
            >
              <Home className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">หน้าเลือกเกม</span>
            </button>

            {isOwnedCurrent ? (
              <button
                type="button"
                onClick={() => enterEditorMode(project, 'build')}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#181b22]/95 border border-[#282e3a] hover:border-slate-500 text-xs text-slate-200 cursor-pointer whitespace-nowrap"
                title="เปิดแก้ไขเกมของคุณในสตูดิโอ"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">แก้ไขเกม</span>
              </button>
            ) : (
              <span
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#181b22]/85 border border-[#282e3a] text-xs text-slate-400 select-none whitespace-nowrap"
                title="ไม่สามารถแก้ไขหรือคัดลอกเกมที่ไม่ใช่ของคุณได้"
              >
                <Lock className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">เล่นเท่านั้น</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowQuickSettings((p) => !p)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer whitespace-nowrap ${
                showQuickSettings
                  ? 'bg-blue-600/25 border-blue-500/60 text-blue-200'
                  : 'bg-[#181b22]/95 border-[#282e3a] hover:border-slate-500 text-slate-200'
              }`}
              title="ตั้งค่ากราฟิกและความเร็วหันกล้อง"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">ตั้งค่า</span>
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
              className="flex items-center justify-center p-1.5 rounded-md bg-[#181b22]/95 border border-[#282e3a] hover:border-slate-500 text-slate-200 cursor-pointer"
              title={project.systems.audio?.enabled === false ? 'เปิดเสียง' : 'ปิดเสียง'}
              aria-label={project.systems.audio?.enabled === false ? 'เปิดเสียง' : 'ปิดเสียง'}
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
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#181b22]/95 border border-[#282e3a] hover:border-slate-500 text-xs text-slate-200 cursor-pointer whitespace-nowrap"
            />
          </div>

          {/* Quick Settings Popover: Unified Graphics Slider + Camera Turn Speed */}
          {showQuickSettings && (
            <div className="w-76 max-w-[calc(100vw-2rem)] bg-[#14171d]/96 border border-[#2c3342] rounded-lg p-3.5 shadow-xl space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <Gauge className="w-3.5 h-3.5 text-sky-400" />
                  <span>ตั้งค่าการแสดงผลและการควบคุม</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuickSettings(false)}
                  className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] text-slate-300 font-mono-num">
                  <span>คุณภาพรวม ({graphicsProfile.tierLabel})</span>
                  <span>{graphicsProfile.level}/10</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={graphicsProfile.level}
                  onChange={(e) => handleChangeGraphicsLevel(Number(e.target.value))}
                  className="w-full accent-blue-500 h-2 cursor-pointer"
                  aria-label="หลอดปรับคุณภาพรวม"
                />
                <div className="grid grid-cols-3 gap-2 pt-1 text-[10px]">
                  <div>
                    <div className="text-slate-500">ความละเอียด</div>
                    <div className="font-mono-num text-slate-200">{graphicsProfile.pixelScale.toFixed(2)}x</div>
                  </div>
                  <div>
                    <div className="text-slate-500">ระยะมอง</div>
                    <div className="font-mono-num text-slate-200">{graphicsProfile.viewDistance} ม.</div>
                  </div>
                  <div>
                    <div className="text-slate-500">แสง/เงา</div>
                    <div className="text-slate-200">
                      {graphicsProfile.shadowsEnabled ? `${graphicsProfile.shadowMapSize}px` : 'ปิด'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-2.5 border-t border-[#282e3a] space-y-1.5">
                <div className="flex justify-between text-[11px] text-slate-300 font-mono-num">
                  <span>ความเร็วการหันกล้อง</span>
                  <span className="text-blue-300">{cameraSensitivity.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={2.5}
                  step={0.05}
                  value={cameraSensitivity}
                  onChange={(e) => handleChangeCameraSensitivity(Number(e.target.value))}
                  className="w-full accent-blue-500 h-2 cursor-pointer"
                  aria-label="ความเร็วการหันกล้อง"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono-num">
                  <span>ช้า (0.2x)</span>
                  <span>ปกติ (1.0x)</span>
                  <span>เร็ว (2.5x)</span>
                </div>
              </div>
            </div>
          )}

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
            onRemotePlayersInit={(players) => {
              setActiveServerPlayers(players);
              viewportRef.current?.setRemotePlayers(players);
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

        {/* Top-right Controls Hint & HP Readout */}
        <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
          {healthEnabled && (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#181b22]/90 border border-[#282e3a] text-[11px] font-mono-num">
              <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400/40" />
              <span className="text-slate-100">{playerHealth}</span>
              <span className="text-slate-500">/{maxHp}</span>
            </div>
          )}
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#181b22]/90 border border-[#282e3a] text-[11px] text-slate-300 font-mono-num">
            <span>{renderStats.fps} FPS</span>
            <span aria-hidden="true">·</span>
            <span>WASD เดิน</span>
            <span aria-hidden="true">·</span>
            <span>Shift วิ่ง</span>
            <span aria-hidden="true">·</span>
            <span>Space กระโดด</span>
          </div>
        </div>

        {/* Dynamic Inventory Hotbar: hidden when empty, shows ONLY held items */}
        {project.systems.inventory.enabled && inventory.length > 0 && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#181b22]/95 border border-[#282e3a] max-w-[94vw] overflow-x-auto">
            {inventory.map((item, idx) => {
              const isActive = idx === activeSlot;
              return (
                <div key={item.id} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => handleUseInventorySlot(idx)}
                    className={`w-14 h-14 rounded-md border flex flex-col items-center justify-center p-1.5 transition-colors cursor-pointer ${
                      isActive
                        ? 'border-blue-500 bg-blue-600/20'
                        : 'border-[#282e3a] bg-[#111317] hover:border-slate-500'
                    }`}
                    title={`${item.name} (คลิกเพื่อใช้งาน)`}
                  >
                    <span
                      className="w-5 h-5 rounded-sm mb-1"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-[10px] text-slate-200 truncate w-full text-center leading-none">
                      {item.name}
                    </span>
                    {item.count > 1 && (
                      <span className="absolute top-0.5 right-1 text-[9px] font-mono-num text-amber-300">
                        {item.count}
                      </span>
                    )}
                  </button>
                  {project.systems.inventory.allowDrop && isActive && (
                    <button
                      type="button"
                      onClick={() => handleDropInventoryItem(idx)}
                      className="absolute -top-2 -right-2 p-0.5 rounded-full bg-[#20242d] border border-[#282e3a] text-slate-300 hover:text-red-400 cursor-pointer"
                      title="ทิ้งไอเทม"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Toast Feedback (only shown once loading curtain lifts) */}
        {!showLoadingOverlay && toast && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-md bg-[#181b22]/95 border border-blue-500/50 text-xs text-slate-100 shadow-lg pointer-events-none whitespace-nowrap max-w-[90vw] truncate">
            {toast.text}
          </div>
        )}

        {/* Staged Loading Overlay */}
        {showLoadingOverlay && (
          <LoadingOverlay
            gameName={project.name}
            thumbnail={project.thumbnail}
            stages={loadingStages}
            cacheStatusText={cacheStatusText}
          />
        )}
      </div>
    );
  }

  // ---------- 3) ROBLOX STUDIO-STYLE EDITOR VIEW (Owned Games Only) ----------
  return (
    <div className="min-h-dvh lg:h-dvh w-full flex flex-col bg-[#111317] text-[#f1f5f9] lg:overflow-hidden">
      {/* Top Studio Tab Header */}
      <header className="h-11 shrink-0 flex items-center justify-between gap-4 px-3 bg-[#181b22] border-b border-[#282e3a] select-none">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAppView('lobby')}
            className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
            title="กลับหน้าเลือกเกม"
          >
            <Home className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">หน้าเลือกเกม</span>
          </button>
          <span className="text-xs font-semibold tracking-tight text-slate-100 whitespace-nowrap">
            KoraBox Studio
          </span>
        </div>

        {/* Split Mode Switcher: "สร้าง/แก้ไข" vs "ปรับแต่งประสบการณ์" */}
        <nav className="flex items-center gap-1 overflow-x-auto h-full">
          <span className="hidden xl:inline text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-2">
            สร้าง/แก้ไข:
          </span>
          {[
            { id: 'home' as const, label: 'หน้าหลัก' },
            { id: 'model' as const, label: 'โมเดล' },
            { id: 'logic' as const, label: 'ลอจิก & โค้ด' },
            { id: 'animation' as const, label: 'อนิเมชั่น (Eclipse)' },
            { id: 'ai' as const, label: 'เอไอ' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleRibbonSwitch(tab.id)}
              className={`h-full px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                ribbonTab === tab.id
                  ? tab.id === 'ai'
                    ? 'border-violet-400 text-violet-200 bg-violet-500/15'
                    : 'border-blue-500 text-slate-100 bg-[#20242d]/60'
                  : tab.id === 'ai'
                  ? 'border-transparent text-violet-300/85 hover:text-violet-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.id === 'ai' && <Bot className="w-3.5 h-3.5 text-violet-300" />}
              <span>{tab.label}</span>
            </button>
          ))}

          <div className="w-px h-5 bg-[#282e3a] mx-1.5 shrink-0" />

          <button
            type="button"
            onClick={() => handleRibbonSwitch('systems')}
            className={`h-full px-3 flex items-center gap-1.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              ribbonTab === 'systems'
                ? 'border-emerald-400 text-emerald-300 bg-emerald-500/10'
                : 'border-transparent text-emerald-400/80 hover:text-emerald-300'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>ปรับแต่งประสบการณ์</span>
          </button>
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setWardrobeOpen(true)}
            className="hidden sm:flex items-center gap-1 px-2 py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs text-amber-200 whitespace-nowrap cursor-pointer"
            title="ห้องแต่งตัว"
          >
            <Shirt className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">ห้องแต่งตัว</span>
          </button>
          <button
            type="button"
            onClick={() => openAccountModal('account')}
            className="hidden sm:flex items-center gap-1.5 px-2 py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs text-slate-200 whitespace-nowrap cursor-pointer"
            title="บัญชีผู้ใช้"
          >
            <User className="w-3.5 h-3.5 text-sky-400" />
            <span className="max-w-[72px] truncate">{authUser ? authUser.username : 'บัญชี'}</span>
          </button>
          <FullscreenButton
            onToast={showToast}
            className="p-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-slate-200 cursor-pointer"
          />
          <button
            type="button"
            onClick={() => openAccountModal('settings')}
            className="p-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-slate-200 cursor-pointer"
            title="ตั้งค่านอกเกม"
            aria-label="ตั้งค่านอกเกม"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowSaveModal(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
            title={dirtySaveState === 'saved' ? 'บันทึกลงเครื่องแล้ว' : 'กำลังบันทึก...'}
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">บันทึก / คลาวด์</span>
          </button>
          <button
            type="button"
            onClick={() => enterPlayMode(project)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>ทดลองเล่น</span>
          </button>
        </div>
      </header>

      {/* Roblox Studio Ribbon Command Bar */}
      <div className="h-14 shrink-0 flex items-center gap-3 px-3 bg-[#14171d] border-b border-[#282e3a] overflow-x-auto select-none">
        {ribbonTab === 'home' && (
          <>
            {/* History Group */}
            <div className="flex items-center gap-1 pr-3 border-r border-[#282e3a] shrink-0">
              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                className="flex flex-col items-center justify-center w-12 h-11 rounded hover:bg-[#20242d] text-slate-300 disabled:opacity-30 cursor-pointer"
                title="ย้อนกลับ (Ctrl+Z)"
              >
                <Undo2 className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">ย้อน</span>
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                className="flex flex-col items-center justify-center w-12 h-11 rounded hover:bg-[#20242d] text-slate-300 disabled:opacity-30 cursor-pointer"
                title="ทำซ้ำ (Ctrl+Shift+Z)"
              >
                <Redo2 className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">ทำซ้ำ</span>
              </button>
            </div>

            {/* Transform Tools Group */}
            <div className="flex items-center gap-1 pr-3 border-r border-[#282e3a] shrink-0">
              {[
                { id: 'translate' as const, label: 'ย้าย', icon: Move },
                { id: 'rotate' as const, label: 'หมุน', icon: RotateCw },
                { id: 'scale' as const, label: 'ขนาด', icon: Maximize2 },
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
                <span className="text-[10px] mt-0.5">{snapEnabled ? `${snapStep}m` : 'Snap'}</span>
              </button>
            </div>

            {/* Quick Insert Group */}
            <div className="flex items-center gap-1 pr-3 border-r border-[#282e3a] shrink-0">
              {[
                { type: 'block' as const, label: 'บล็อก', icon: Box },
                { type: 'sphere' as const, label: 'กลม', icon: Circle },
                { type: 'wedge' as const, label: 'ลาด', icon: Triangle },
                { type: 'spawn' as const, label: 'จุดเกิด', icon: Flag },
                { type: 'trigger' as const, label: 'Trigger', icon: Sparkles },
                { type: 'collectible' as const, label: 'ไอเทม', icon: Gem },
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
              >
                <Crosshair className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">โฟกัส</span>
              </button>
              <button
                type="button"
                disabled={!selectedId}
                onClick={() => selectedId && handleDuplicateObject(selectedId)}
                className="flex flex-col items-center justify-center w-12 h-11 rounded text-slate-300 hover:bg-[#20242d] disabled:opacity-30 cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">สำเนา</span>
              </button>
              <button
                type="button"
                disabled={!selectedId}
                onClick={() => selectedId && handleDeleteObject(selectedId)}
                className="flex flex-col items-center justify-center w-12 h-11 rounded text-slate-300 hover:bg-red-500/15 hover:text-red-400 disabled:opacity-30 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">ลบ</span>
              </button>
            </div>
          </>
        )}

        {ribbonTab === 'model' && (
          <>
            <div className="flex items-center gap-1 pr-3 border-r border-[#282e3a] shrink-0">
              {[
                { type: 'block' as const, label: 'บล็อก', icon: Box },
                { type: 'sphere' as const, label: 'ทรงกลม', icon: Circle },
                { type: 'cylinder' as const, label: 'กระบอก', icon: Cylinder },
                { type: 'wedge' as const, label: 'ทางลาด', icon: Triangle },
                { type: 'prop_tree' as const, label: 'ต้นไม้', icon: Trees },
                { type: 'light' as const, label: 'ไฟจุด', icon: Lightbulb },
                { type: 'spawn' as const, label: 'จุดเกิด', icon: Flag },
                { type: 'trigger' as const, label: 'Trigger', icon: Sparkles },
                { type: 'collectible' as const, label: 'ของเก็บ', icon: Gem },
              ].map(({ type, label, icon: Icon }) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleAddObject(type)}
                  className="flex flex-col items-center justify-center w-13 h-11 rounded text-slate-300 hover:bg-[#20242d] cursor-pointer"
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] mt-0.5">{label}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 pr-3 border-r border-[#282e3a] shrink-0">
              <button
                type="button"
                disabled={!selectedObject || !isCsgSupportedObject(selectedObject)}
                onClick={() =>
                  selectedObject &&
                  isCsgSupportedObject(selectedObject) &&
                  handleUpdateObject(selectedObject.id, { negate: !selectedObject.negate })
                }
                className={`flex flex-col items-center justify-center w-14 h-11 rounded disabled:opacity-30 cursor-pointer ${
                  selectedObject?.negate
                    ? 'bg-rose-600/25 text-rose-300 border border-rose-500/40'
                    : 'text-slate-300 hover:bg-[#20242d]'
                }`}
                title="ตั้งพาร์ทเป็น Negate เพื่อกัดตัดพาร์ทอื่นที่ซ้อนอยู่"
              >
                <Scissors className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">Negate</span>
              </button>
              <button
                type="button"
                disabled={!selectedObject}
                onClick={() =>
                  selectedObject && handleUpdateObject(selectedObject.id, { anchored: !selectedObject.anchored })
                }
                className={`flex flex-col items-center justify-center w-14 h-11 rounded disabled:opacity-30 cursor-pointer ${
                  selectedObject?.anchored ? 'bg-blue-600/20 text-blue-300' : 'text-slate-300 hover:bg-[#20242d]'
                }`}
              >
                <Anchor className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">Anchor</span>
              </button>
              <button
                type="button"
                disabled={!selectedObject}
                onClick={() =>
                  selectedObject && handleUpdateObject(selectedObject.id, { collidable: !selectedObject.collidable })
                }
                className={`flex flex-col items-center justify-center w-14 h-11 rounded disabled:opacity-30 cursor-pointer ${
                  selectedObject?.collidable ? 'bg-emerald-600/20 text-emerald-300' : 'text-slate-300 hover:bg-[#20242d]'
                }`}
              >
                <Shield className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">Collide</span>
              </button>
              <button
                type="button"
                onClick={() => handleRibbonSwitch('systems')}
                className="flex flex-col items-center justify-center w-16 h-11 rounded text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                title="ปรับแต่งโลก ท้องฟ้า สีแสง และบรรยากาศ"
              >
                <Sun className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">โลก & แสง</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const shapes = new Set(['block', 'sphere', 'cylinder', 'wedge']);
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
                className="flex flex-col items-center justify-center w-16 h-11 rounded text-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
                title="บันทึกชิ้นส่วนที่เลือก (หรือโมเดลในฉาก) ไปจัดวางเป็นชุด 3D ในห้องแต่งตัว"
              >
                <Shirt className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">ส่งเป็นชุด 3D</span>
              </button>
            </div>
            <div className="flex items-center gap-2 shrink-0 text-[10px] text-slate-400">
              <label className="flex flex-col gap-0.5">
                <span>Grid</span>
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
                <span>Rotate</span>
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
              <span>ตัวต่อโหนดภาพ (Visual Nodes)</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('code')}
              className={`flex items-center gap-2 px-3.5 h-10 rounded text-xs font-medium cursor-pointer ${
                mode === 'code' ? 'bg-blue-600/25 text-blue-200 border border-blue-500/40' : 'bg-[#20242d] text-slate-300 hover:bg-[#2a303c]'
              }`}
            >
              <Code2 className="w-4 h-4" />
              <span>เขียนโค้ดสคริปต์ ({project.scriptLanguage || 'hybrid'})</span>
            </button>
          </div>
        )}

        {ribbonTab === 'animation' && (
          <div className="flex items-center gap-2.5 text-xs text-slate-300">
            <Clapperboard className="w-4 h-4 text-sky-400 shrink-0" />
            <span>สร้างคลิปอนิเมชั่นแบบคีย์เฟรมสำหรับกระดูก Humanoid ของเกม "{project.name}"</span>
          </div>
        )}

        {ribbonTab === 'ai' && (
          <div className="flex items-center gap-2.5 text-xs text-violet-200">
            <Bot className="w-4 h-4 text-violet-400 shrink-0" />
            <span>ผู้ช่วย AI อัจฉริยะหลายภาษา — ช่วยเขียนโค้ด แก้บั๊ก สร้างแมพ สร้างอนิเมชั่น และจัดวางระบบเกมอัตโนมัติ</span>
          </div>
        )}

        {ribbonTab === 'systems' && (
          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span>ปรับคุณภาพกราฟิก ภาษาโค้ด แสงนิ่งอบล่วงหน้า ฟิสิกส์ กล้อง HP และแชตข้ามแพลตฟอร์ม</span>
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
                title="นำเข้าภาพ/เสียง/โมเดล และเทกเจอร์"
              >
                <Upload className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">นำเข้า & เทกเจอร์</span>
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
                title="Toolbox"
              >
                <Package className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Toolbox</span>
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
                title="Explorer"
              >
                <FolderTree className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Explorer</span>
              </button>
              <button
                type="button"
                onClick={() => setShowLeftDock((p) => !p)}
                className="p-1.5 rounded hover:bg-[#20242d] text-slate-400 cursor-pointer"
                title="ซ่อน/แสดงแผงซ้าย"
              >
                <PanelLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowInspector((p) => !p)}
                className={`p-1.5 rounded cursor-pointer ${
                  showInspector ? 'bg-[#20242d] text-slate-100' : 'text-slate-500 hover:bg-[#20242d]'
                }`}
                title="ซ่อน/แสดง Inspector"
              >
                <PanelRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <span className="hidden xl:inline font-mono-num text-slate-500 pl-2 border-l border-[#282e3a]">
            Calls {renderStats.drawCalls} · {project.objects.length} วัตถุ
          </span>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col md:flex-row min-h-0 relative overflow-y-auto lg:overflow-hidden">
        {mode === 'scene' && (
          <>
            {showLeftDock && (
              <div className="flex flex-col w-full md:w-auto max-h-72 md:max-h-none overflow-y-auto md:overflow-visible md:h-full shrink-0 border-b md:border-b-0 border-[#282e3a]">
                {leftDockTab === 'explorer' ? (
                  <ExplorerPanel
                    objects={project.objects}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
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
            )}

            <div className="flex-1 relative min-w-0 min-h-[340px] sm:min-h-[420px] md:min-h-0 h-full">
              <EngineViewport
                ref={viewportRef}
                objects={project.objects}
                animations={project.animations || []}
                selectedId={selectedId}
                isPlaying={false}
                gizmoMode={gizmoMode}
                snapEnabled={snapEnabled}
                snapStep={snapStep}
                rotateSnapDeg={rotateSnapDeg}
                lighting={project.lighting}
                graphicsLevel={project.graphicsLevel}
                cameraSensitivity={cameraSensitivity}
                physicsConfig={project.systems.physics}
                cameraConfig={project.systems.camera}
                onSelectObject={setSelectedId}
                onCommitTransform={(id, position, rotation, scale) =>
                  handleUpdateObject(id, { position, rotation, scale })
                }
                onTriggerTouch={handleTriggerTouch}
                onCollectItem={handleCollectItem}
                onStatsUpdate={setRenderStats}
              />
            </div>

            {showInspector && (
              <div className="flex w-full md:w-auto max-h-80 md:max-h-none overflow-y-auto md:overflow-visible md:h-full border-t md:border-t-0 border-[#282e3a]">
                <InspectorPanel
                  selectedObject={selectedObject}
                  allObjects={project.objects}
                  onUpdate={handleUpdateObject}
                  onDuplicate={handleDuplicateObject}
                  onDuplicateBatch={handleInsertObjects}
                  onDelete={handleDeleteObject}
                  onFocus={(id) => viewportRef.current?.focusObject(id)}
                />
              </div>
            )}
          </>
        )}

        {mode === 'nodes' && (
          <NodeEditor
            nodes={project.nodes}
            edges={project.edges}
            onChange={(nodes, edges) =>
              markProjectEdited((p) => ({ ...p, nodes, edges, updatedAt: Date.now() }))
            }
          />
        )}

        {mode === 'code' && (
          <CodeEditor
            scripts={project.scripts}
            scriptLanguage={project.scriptLanguage || 'hybrid'}
            onChangeLanguage={(scriptLanguage) =>
              markProjectEdited((p) => ({ ...p, scriptLanguage, updatedAt: Date.now() }))
            }
            onChange={(scripts) =>
              markProjectEdited((p) => ({ ...p, scripts, updatedAt: Date.now() }))
            }
          />
        )}

        {mode === 'animation' && (
          <AnimationEditor
            objects={project.objects}
            animations={project.animations || []}
            readOnly={!isOwnedCurrent}
            onChangeAnimations={(animations) =>
              markProjectEdited((p) => ({ ...p, animations, updatedAt: Date.now() }))
            }
            onToast={showToast}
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
                mutateObjects((prev) => [...prev, ...built]);
                setSelectedId(built[0].id);
                showToast(`AI เพิ่มวัตถุ 3D ลงในฉากแล้ว ${built.length} ชิ้น`);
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
              if (dest === 'scene') setRibbonTab('home');
              else if (dest === 'nodes' || dest === 'code') setRibbonTab('logic');
              else if (dest === 'animation') setRibbonTab('animation');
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
            systems={project.systems}
            lighting={project.lighting}
            graphicsLevel={project.graphicsLevel}
            cameraSensitivity={cameraSensitivity}
            renderStats={renderStats}
            scriptLanguage={project.scriptLanguage || 'hybrid'}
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
            onBakeLights={handleBakeLights}
            onPublishToWeb={handlePublishToWeb}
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
        isOwnedCurrent={isOwnedCurrent}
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
          onAuthChange={(user, token) => {
            setAuthUser(user);
            setAuthToken(token);
            if (user?.settings?.equippedOutfit) {
              const clean = saveLocalEquippedOutfit(sanitizeOutfitClient(user.settings.equippedOutfit));
              setEquippedOutfit(clean);
            }
          }}
        onUpdateSettings={handleUpdateAccountSettings}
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

      <FriendsModal
        isOpen={showFriendsModal}
        onClose={() => setShowFriendsModal(false)}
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
      />

      {showAnimationWindow && (
        <ResizableFloatingWindow
          title="Eclipse Animation Editor"
          icon="🎬"
          initialWidth={760}
          initialHeight={520}
          initialX={100}
          initialY={80}
          onClose={() => setShowAnimationWindow(false)}
        >
          <div className="flex-1 overflow-auto bg-[#0d1016] p-2">
            <AnimationEditor
              objects={project.objects}
              animations={project.animations || []}
              readOnly={!isOwnedCurrent}
              onChangeAnimations={(animations) =>
                markProjectEdited((p) => ({ ...p, animations, updatedAt: Date.now() }))
              }
              onToast={showToast}
            />
          </div>
        </ResizableFloatingWindow>
      )}
    </div>
  );
}

