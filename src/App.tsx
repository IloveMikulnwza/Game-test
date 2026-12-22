import {
  Anchor,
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
  Settings,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Trash2,
  Trees,
  Triangle,
  Undo2,
  User,
  Workflow,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountSettingsModal } from './components/AccountSettingsModal.tsx';
import { AnimationEditor } from './components/AnimationEditor.tsx';
import { ChatDrawer } from './components/ChatDrawer.tsx';
import { CodeEditor } from './components/CodeEditor.tsx';
import { EngineViewport, type EngineViewportHandle } from './components/EngineViewport.tsx';
import { ExplorerPanel } from './components/ExplorerPanel.tsx';
import { GameLobby } from './components/GameLobby.tsx';
import { InspectorPanel } from './components/InspectorPanel.tsx';
import { LoadingOverlay, type LoadingStages } from './components/LoadingOverlay.tsx';
import { NodeEditor } from './components/NodeEditor.tsx';
import { SaveCloudModal } from './components/SaveCloudModal.tsx';
import { StudioToolbox } from './components/StudioToolbox.tsx';
import { SystemsSettingsPanel } from './components/SystemsSettingsPanel.tsx';
import { buildSignedPackage, createId, deepClone, validateProjectPackage } from './engine/coreKernel.ts';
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
} from './engine/types.ts';
import { cacheGamePayload, getCachedGame } from './storage/gameCache.ts';
import {
  getLocalCreatorIdentity,
  isProjectOwnedBy,
  loadCameraSensitivity,
  saveCameraSensitivity,
} from './storage/identity.ts';
import {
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
    base.material.color = '#fde68a';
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
  const [leftDockTab, setLeftDockTab] = useState<'explorer' | 'toolbox'>('explorer');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [snapEnabled, setSnapEnabled] = useState(true);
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

  // Hard guard: never allow remaining in Editor mode for a game not owned by the active user
  useEffect(() => {
    if (appView === 'editor' && !isOwnedCurrent) {
      setAppView('lobby');
      showToast('ไม่มีสิทธิ์แก้ไขเกมที่ไม่ใช่ของคุณ');
    }
  }, [appView, isOwnedCurrent, showToast]);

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

  // Strict ownership check: creators can only edit games they own
  const enterEditorMode = useCallback(
    (target: ProjectPackage) => {
      if (!isOwnedByMe(target.ownerId)) {
        showToast('ไม่สามารถแก้ไขหรือคัดลอกเกมที่ไม่ใช่ของคุณได้');
        return;
      }
      hasEditedInSessionRef.current = false;
      setProject(target);
      setSelectedId(null);
      setUndoStack([]);
      setRedoStack([]);
      setMode('scene');
      setRibbonTab('home');
      setShowQuickSettings(false);
      setShowLoadingOverlay(false);
      setAppView('editor');
    },
    [isOwnedByMe, showToast]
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

  const handleEditLocal = useCallback(
    async (id: string) => {
      const loaded = await loadProjectLocal(id);
      if (!loaded) {
        showToast('ไม่พบข้อมูลโปรเจกต์ในเครื่อง หรือไฟล์เสียหาย');
        return;
      }
      enterEditorMode(loaded);
    },
    [enterEditorMode, showToast]
  );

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
    [enterPlayMode, isOwnedByMe, pushLog, refreshLocalProjects, showToast]
  );

  const handleNewFromTemplate = useCallback(
    (_tpl: 'blank') => {
      const next: ProjectPackage = {
        ...createBlankBaseplateProject(effectiveCreator),
        scriptLanguage: accountSettings.defaultScriptLanguage,
      };
      handleLoadProject(next, `สร้างเกมใหม่ "${next.name}" แล้ว`);
    },
    [accountSettings.defaultScriptLanguage, effectiveCreator, handleLoadProject]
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
    } else if (tab === 'animation') setMode('animation');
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
          onEditLocal={handleEditLocal}
          onCreateNew={() => handleNewFromTemplate('blank')}
          onOpenStorage={() => setShowSaveModal(true)}
          onOpenAccount={() => openAccountModal('account')}
          onOpenSettings={() => openAccountModal('settings')}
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
          }}
          onUpdateSettings={handleUpdateAccountSettings}
          onDownloadGameBundle={
            isOwnedCurrent
              ? () => {
                  const res = exportStandaloneHtmlBundle(project);
                  showToast(`ดาวน์โหลด "${res.fileName}" แล้ว`);
                }
              : undefined
          }
          onToast={showToast}
        />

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
      <div className="h-full w-full relative overflow-hidden bg-[#0d1016] text-[#f1f5f9]">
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

        {/* Top-left Play Menu + ChatDrawer */}
        <div className="absolute top-3 left-3 z-20 flex flex-col items-start gap-2 pointer-events-auto">
          <div className="flex items-center gap-1.5">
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
                onClick={() => enterEditorMode(project)}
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
            onToggleOpen={() => setChatOpen((p) => !p)}
            onChatMessageEvent={handleChatEvent}
            onConfirmedMessage={handleConfirmedMessage}
            onConnectionReady={handleChatReady}
            onRemotePlayersInit={(players) => viewportRef.current?.setRemotePlayers(players)}
            onRemotePlayerPose={(player) => viewportRef.current?.upsertRemotePlayer(player)}
            onRemotePlayerLeave={(playerId) => viewportRef.current?.removeRemotePlayer(playerId)}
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
    <div className="h-full w-full flex flex-col bg-[#111317] text-[#f1f5f9] overflow-hidden">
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

        {/* Roblox Studio Ribbon Tabs */}
        <nav className="flex items-center gap-1 overflow-x-auto h-full">
          {[
            { id: 'home' as const, label: 'หน้าหลัก' },
            { id: 'model' as const, label: 'โมเดล' },
            { id: 'logic' as const, label: 'ลอจิก & โค้ด' },
            { id: 'animation' as const, label: 'อนิเมชั่น' },
            { id: 'systems' as const, label: 'ระบบเกม' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleRibbonSwitch(tab.id)}
              className={`h-full px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                ribbonTab === tab.id
                  ? 'border-blue-500 text-slate-100 bg-[#20242d]/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => openAccountModal('account')}
            className="hidden sm:flex items-center gap-1.5 px-2 py-1.5 rounded bg-[#20242d] hover:bg-[#2a303c] text-xs text-slate-200 whitespace-nowrap cursor-pointer"
            title="บัญชีผู้ใช้"
          >
            <User className="w-3.5 h-3.5 text-sky-400" />
            <span className="max-w-[72px] truncate">{authUser ? authUser.username : 'บัญชี'}</span>
          </button>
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
                <span className="text-[10px] mt-0.5">Snap</span>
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
            <div className="flex items-center gap-1 shrink-0">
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
                onClick={handleBakeLights}
                className="flex flex-col items-center justify-center w-16 h-11 rounded text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                title="คำนวณแสงนิ่งล่วงหน้า (ประหยัด GPU)"
              >
                <Sparkles className="w-4 h-4" />
                <span className="text-[10px] mt-0.5">Bake แสง</span>
              </button>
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
      <main className="flex-1 flex min-h-0 relative overflow-hidden">
        {mode === 'scene' && (
          <>
            {showLeftDock && (
              <div className="hidden md:flex flex-col h-full shrink-0">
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
                ) : (
                  <StudioToolbox onInsertObjects={handleInsertObjects} />
                )}
              </div>
            )}

            <div className="flex-1 relative min-w-0 h-full">
              <EngineViewport
                ref={viewportRef}
                objects={project.objects}
                animations={project.animations || []}
                selectedId={selectedId}
                isPlaying={false}
                gizmoMode={gizmoMode}
                snapEnabled={snapEnabled}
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

              {toast && (
                <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-md bg-[#181b22]/95 border border-blue-500/50 text-xs text-slate-100 shadow-lg pointer-events-none whitespace-nowrap max-w-[90vw] truncate">
                  {toast.text}
                </div>
              )}
            </div>

            {showInspector && (
              <div className="hidden md:flex h-full">
                <InspectorPanel
                  selectedObject={selectedObject}
                  onUpdate={handleUpdateObject}
                  onDuplicate={handleDuplicateObject}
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

        {mode === 'systems' && (
          <SystemsSettingsPanel
            systems={project.systems}
            lighting={project.lighting}
            graphicsLevel={project.graphicsLevel}
            cameraSensitivity={cameraSensitivity}
            renderStats={renderStats}
            scriptLanguage={project.scriptLanguage || 'hybrid'}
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
          />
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
        }}
        onUpdateSettings={handleUpdateAccountSettings}
        onDownloadGameBundle={
          isOwnedCurrent
            ? () => {
                const res = exportStandaloneHtmlBundle(project);
                showToast(`ดาวน์โหลด "${res.fileName}" แล้ว`);
              }
            : undefined
        }
        onToast={showToast}
      />
    </div>
  );
}
