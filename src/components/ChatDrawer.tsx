import { Check, MessageSquare, Monitor, Send, Smartphone, Users, X } from 'lucide-react';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type {
  AvatarOutfitConfig,
  ChatMessage,
  ChatSystemConfig,
  ClientPlatform,
  PlayerTransformPacket,
  RemotePlayerState,
} from '../engine/types.ts';

function detectPlatform(): ClientPlatform {
  if (typeof navigator === 'undefined') return 'pc';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth < 768
    ? 'mobile'
    : 'pc';
}

const DEFAULT_SHARED_ORIGIN = 'https://ais-pre-v4kp5zkfnf4y4sjc3z5ky2-1051591487352.asia-east1.run.app';

function resolveMultiplayerWsUrl(): string {
  const configured = (import.meta.env?.VITE_MULTIPLAYER_SERVER_URL as string | undefined)?.trim();
  if (configured) {
    try {
      const u = new URL(configured);
      const proto = u.protocol === 'https:' || u.protocol === 'wss:' ? 'wss:' : 'ws:';
      return `${proto}//${u.host}/ws/chat`;
    } catch {
      // fall through
    }
  }
  const { protocol, host, hostname, port } = window.location;
  // Local static PC ZIP launcher (127.0.0.1:4173), GitHub Pages (.github.io), or Capacitor/file wrapper routes to central server
  const isOfflineWrapper =
    protocol === 'file:' ||
    protocol === 'capacitor:' ||
    hostname.endsWith('.github.io') ||
    ((hostname === '127.0.0.1' || hostname === 'localhost') && port !== '3000');

  if (isOfflineWrapper) {
    const u = new URL(DEFAULT_SHARED_ORIGIN);
    return `wss://${u.host}/ws/chat`;
  }

  const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${host}/ws/chat`;
}

interface PresenceUser {
  id: string;
  name: string;
  platform: ClientPlatform;
}

interface ChatDrawerProps {
  roomId: string;
  config: ChatSystemConfig;
  isOpen: boolean;
  initialPlayerName?: string;
  shirtColor?: string;
  outfit?: AvatarOutfitConfig;
  onToggleOpen: () => void;
  onChatMessageEvent: (msg: ChatMessage) => void;
  onConfirmedMessage?: (msg: ChatMessage, isOwn: boolean) => void;
  onConnectionReady?: () => void;
  onClientIdReady?: (clientId: string) => void;
  onRemotePlayersInit?: (players: RemotePlayerState[]) => void;
  onRemotePlayerPose?: (player: RemotePlayerState) => void;
  onRemotePlayerLeave?: (playerId: string) => void;
  sendPoseRef?: MutableRefObject<((pose: PlayerTransformPacket) => void) | null>;
  pendingAnnounce: { id: number; text: string } | null;
}

export function ChatDrawer({
  roomId,
  config,
  isOpen,
  initialPlayerName,
  shirtColor,
  outfit,
  onToggleOpen,
  onChatMessageEvent,
  onConfirmedMessage,
  onConnectionReady,
  onClientIdReady,
  onRemotePlayersInit,
  onRemotePlayerPose,
  onRemotePlayerLeave,
  sendPoseRef,
  pendingAnnounce,
}: ChatDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [playerName, setPlayerName] = useState(
    () => initialPlayerName || `Player_${Math.floor(100 + Math.random() * 899)}`
  );
  const [draft, setDraft] = useState('');
  const [presenceCount, setPresenceCount] = useState(1);
  const [maxPlayers, setMaxPlayers] = useState<number>(config.maxPlayersPerServer ?? 12);
  const [roomFullMsg, setRoomFullMsg] = useState<string | null>(null);
  const [presenceUsers, setPresenceUsers] = useState<PresenceUser[]>([]);
  const [showPresence, setShowPresence] = useState(false);
  const [connectionState, setConnectionState] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [myClientId, setMyClientId] = useState<string | null>(null);
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const platformRef = useRef<ClientPlatform>(detectPlatform());
  const shirtColorRef = useRef(shirtColor);
  shirtColorRef.current = shirtColor;
  const outfitRef = useRef(outfit);
  outfitRef.current = outfit;

  useEffect(() => {
    if (initialPlayerName && initialPlayerName.trim().length > 0) {
      setPlayerName(initialPlayerName.trim().slice(0, 24));
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'rename', senderName: initialPlayerName.trim().slice(0, 24) }));
      }
    }
  }, [initialPlayerName]);

  const wsRef = useRef<WebSocket | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const readyFiredRef = useRef(false);
  const onChatEventRef = useRef(onChatMessageEvent);
  const onConfirmedRef = useRef(onConfirmedMessage);
  const onReadyRef = useRef(onConnectionReady);
  const onClientIdRef = useRef(onClientIdReady);
  const onPlayersInitRef = useRef(onRemotePlayersInit);
  const onPlayerPoseRef = useRef(onRemotePlayerPose);
  const onPlayerLeaveRef = useRef(onRemotePlayerLeave);
  const sendPoseRefContainer = useRef(sendPoseRef);
  const configRef = useRef(config);
  const playerNameRef = useRef(playerName);
  const myClientIdRef = useRef<string | null>(null);
  const pendingIdsRef = useRef<Set<string>>(new Set());

  onChatEventRef.current = onChatMessageEvent;
  onConfirmedRef.current = onConfirmedMessage;
  onReadyRef.current = onConnectionReady;
  onClientIdRef.current = onClientIdReady;
  onPlayersInitRef.current = onRemotePlayersInit;
  onPlayerPoseRef.current = onRemotePlayerPose;
  onPlayerLeaveRef.current = onRemotePlayerLeave;
  sendPoseRefContainer.current = sendPoseRef;
  configRef.current = config;
  playerNameRef.current = playerName;

  useEffect(() => {
    readyFiredRef.current = false;
    const fireReadyOnce = () => {
      if (readyFiredRef.current) return;
      readyFiredRef.current = true;
      onReadyRef.current?.();
    };

    // Fail-safe so offline preview never traps the player on loading screen
    const readyFallbackTimer = window.setTimeout(fireReadyOnce, 2200);
    let closedByUnmount = false;

    const connect = () => {
      if (closedByUnmount) return;
      setConnectionState('connecting');
      const wsUrl = resolveMultiplayerWsUrl();
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (closedByUnmount) return;
        setConnectionState('connected');
        setErrorMsg(null);
        if (sendPoseRefContainer.current) {
          sendPoseRefContainer.current.current = (pose: PlayerTransformPacket) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'pose', ...pose }));
            }
          };
        }
        ws.send(
          JSON.stringify({
            type: 'join',
            roomId,
            senderName: playerNameRef.current,
            platform: platformRef.current,
            shirtColor: outfitRef.current?.shirtColor || shirtColorRef.current,
            outfit: outfitRef.current,
            policy: configRef.current,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data));
          if (data.type === 'room:init' && Array.isArray(data.history)) {
            setRoomFullMsg(null);
            const cid = typeof data.clientId === 'string' ? data.clientId : null;
            myClientIdRef.current = cid;
            setMyClientId(cid);
            if (cid) onClientIdRef.current?.(cid);
            if (typeof data.count === 'number') setPresenceCount(data.count);
            if (typeof data.maxPlayers === 'number') setMaxPlayers(data.maxPlayers);
            if (Array.isArray(data.players)) {
              onPlayersInitRef.current?.(data.players as RemotePlayerState[]);
              setPresenceUsers(
                (data.players as RemotePlayerState[]).map((p) => ({
                  id: p.id,
                  name: p.name,
                  platform: p.platform === 'mobile' ? 'mobile' : 'pc',
                }))
              );
            }
            setMessages(
              (data.history as ChatMessage[]).map((m) => ({
                ...m,
                confirmed: true,
              }))
            );
            fireReadyOnce();
          } else if (data.type === 'player:pose' && data.player) {
            onPlayerPoseRef.current?.(data.player as RemotePlayerState);
          } else if (data.type === 'player:leave' && typeof data.id === 'string') {
            onPlayerLeaveRef.current?.(data.id);
          } else if (data.type === 'chat:message' && data.message) {
            const incoming: ChatMessage = {
              ...(data.message as ChatMessage),
              confirmed: true,
            };
            const isOwn =
              pendingIdsRef.current.has(incoming.id) ||
              (myClientIdRef.current !== null && incoming.senderId === myClientIdRef.current);

            if (pendingIdsRef.current.has(incoming.id)) {
              pendingIdsRef.current.delete(incoming.id);
              setPendingIds(new Set(pendingIdsRef.current));
            }

            setMessages((prev) => {
              const idx = prev.findIndex((m) => m.id === incoming.id);
              if (idx >= 0) {
                const updated = [...prev];
                updated[idx] = incoming;
                return updated;
              }
              return [...prev.slice(-79), incoming];
            });

            if (incoming.kind === 'user') {
              onChatEventRef.current(incoming);
              onConfirmedRef.current?.(incoming, Boolean(isOwn));
            }
          } else if (data.type === 'room:presence') {
            setPresenceCount(Number(data.count) || 1);
            if (typeof data.maxPlayers === 'number') setMaxPlayers(data.maxPlayers);
            const rawList = Array.isArray(data.users)
              ? data.users
              : Array.isArray(data.players)
              ? data.players
              : null;
            if (rawList) {
              setPresenceUsers(
                (rawList as Array<{ id: string; name: string; platform?: string }>).map((p) => ({
                  id: p.id,
                  name: p.name,
                  platform: p.platform === 'mobile' ? 'mobile' : 'pc',
                }))
              );
            }
          } else if (data.type === 'room:policy' && data.policy && typeof data.policy.maxPlayers === 'number') {
            setMaxPlayers(data.policy.maxPlayers);
          } else if (data.type === 'chat:error') {
            if (data.code === 'ROOM_FULL') {
              const fullText = String(data.message || 'เซิร์ฟเวอร์นี้เต็มแล้ว');
              if (typeof data.count === 'number') setPresenceCount(data.count);
              if (typeof data.maxPlayers === 'number') setMaxPlayers(data.maxPlayers);
              setRoomFullMsg(fullText);
              setErrorMsg(fullText);
              fireReadyOnce();
            } else {
              setErrorMsg(String(data.message || 'ส่งข้อความไม่สำเร็จ'));
              window.setTimeout(() => setErrorMsg(null), 2600);
            }
          }
        } catch {
          // Ignore malformed packet
        }
      };

      ws.onclose = () => {
        if (sendPoseRefContainer.current) {
          sendPoseRefContainer.current.current = null;
        }
        if (closedByUnmount) return;
        setConnectionState('disconnected');
        fireReadyOnce();
        reconnectTimerRef.current = window.setTimeout(connect, 2200);
      };

      ws.onerror = () => {
        if (!closedByUnmount) {
          setConnectionState('disconnected');
          fireReadyOnce();
        }
      };
    };

    connect();

    return () => {
      closedByUnmount = true;
      window.clearTimeout(readyFallbackTimer);
      if (sendPoseRefContainer.current) {
        sendPoseRefContainer.current.current = null;
      }
      if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [roomId]);

  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'updatePolicy', policy: config }));
    }
  }, [config]);

  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && outfit) {
      ws.send(JSON.stringify({ type: 'updateOutfit', outfit }));
    }
  }, [outfit]);

  useEffect(() => {
    if (!pendingAnnounce || !pendingAnnounce.text.trim()) return;
    const localSys: ChatMessage = {
      id: `announce_${pendingAnnounce.id}`,
      roomId,
      senderId: 'game',
      senderName: 'เกม',
      text: pendingAnnounce.text,
      kind: 'system',
      timestamp: Date.now(),
      confirmed: true,
    };
    setMessages((prev) => (prev.some((m) => m.id === localSys.id) ? prev : [...prev.slice(-79), localSys]));
  }, [pendingAnnounce, roomId]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, isOpen]);

  const handleSend = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (!config.enabled) {
      setErrorMsg('เจ้าของเกมปิดระบบแชตอยู่');
      return;
    }
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setErrorMsg('กำลังเชื่อมต่อเซิร์ฟเวอร์แชตใหม่...');
      return;
    }
    const msgId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    pendingIdsRef.current.add(msgId);
    setPendingIds(new Set(pendingIdsRef.current));

    ws.send(
      JSON.stringify({
        type: 'message',
        text: trimmed.slice(0, config.maxLength),
        clientMsgId: msgId,
      })
    );
    setDraft('');
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggleOpen}
        aria-hidden={isOpen}
        className={`play-hud-glass play-hud-btn flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-100 cursor-pointer transition-all duration-200 ${
          isOpen
            ? 'opacity-0 scale-95 pointer-events-none absolute top-0 left-0'
            : 'opacity-100 scale-100'
        }`}
      >
        <span className="relative flex items-center justify-center">
          <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
          <span
            className={`absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full ${
              connectionState === 'connected'
                ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                : connectionState === 'connecting'
                ? 'bg-amber-400 animate-pulse'
                : 'bg-rose-400'
            }`}
          />
        </span>
        <span>แชตเซิร์ฟเวอร์</span>
        <span className="px-1.5 py-0.5 rounded-md bg-white/[0.07] text-[10px] text-slate-300 font-mono-num">
          {presenceCount}/{maxPlayers}
        </span>
      </button>

      <div
        data-state={isOpen ? 'open' : 'closed'}
        aria-hidden={!isOpen}
        className={`play-panel-shell play-hud-glass w-[min(20rem,calc(100dvw-1.5rem))] h-[min(19.5rem,calc(100dvh-6.25rem))] flex flex-col rounded-2xl overflow-hidden ${
          isOpen ? 'relative' : 'absolute top-0 left-0'
        }`}
      >
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.08] bg-white/[0.03]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
              <MessageSquare className="w-3.5 h-3.5 text-sky-300" />
            </span>
            <span className="text-xs font-semibold text-slate-100 truncate">แชตห้อง</span>
            <button
              type="button"
              onClick={() => setShowPresence((p) => !p)}
              className={`text-[10px] flex items-center gap-1 font-mono-num shrink-0 px-1.5 py-0.5 rounded-md cursor-pointer transition-colors ${
                presenceCount >= maxPlayers
                  ? 'bg-rose-500/20 text-rose-200 border border-rose-500/30'
                  : showPresence
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                  : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.12] hover:text-white border border-white/[0.06]'
              }`}
              title="ดูรายชื่อผู้เล่นข้ามแพลตฟอร์มในห้อง"
            >
              <Users className="w-3 h-3" />
              {presenceCount}/{maxPlayers}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 text-[10px] text-slate-300">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  roomFullMsg
                    ? 'bg-rose-400'
                    : connectionState === 'connected'
                    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                    : connectionState === 'connecting'
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-rose-400'
                }`}
              />
              {roomFullMsg
                ? 'ห้องเต็ม'
                : connectionState === 'connected'
                ? 'ออนไลน์'
                : connectionState === 'connecting'
                ? 'กำลังเชื่อม'
                : 'ออฟไลน์'}
            </span>
            <button
              type="button"
              onClick={onToggleOpen}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="ซ่อนแชต"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 border-b border-white/[0.06] text-[11px] bg-black/20">
          <span className="text-slate-400 shrink-0">ชื่อของคุณ:</span>
          <input
            type="text"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value.slice(0, 24))}
            onBlur={() => {
              if (wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(JSON.stringify({ type: 'rename', senderName: playerName }));
              }
            }}
            className="flex-1 bg-transparent text-slate-100 outline-none border-b border-transparent focus:border-sky-400 min-w-0 transition-colors"
          />
          <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/[0.05] text-[10px] text-slate-300 shrink-0">
            {platformRef.current === 'mobile' ? <Smartphone className="w-3 h-3 text-emerald-400" /> : <Monitor className="w-3 h-3 text-sky-400" />}
            {platformRef.current === 'mobile' ? 'มือถือ' : 'PC'}
          </span>
        </div>

        <div className="play-collapse-shell" data-state={showPresence ? 'open' : 'closed'}>
          <div className="play-collapse-inner">
            <div className="px-2.5 py-2 border-b border-white/[0.06] bg-black/25 flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
              {presenceUsers.length === 0 ? (
                <span className="text-[10px] text-slate-400">
                  {playerName} [{platformRef.current === 'mobile' ? 'มือถือ' : 'PC'}]
                </span>
              ) : (
                presenceUsers.map((u) => (
                  <span
                    key={u.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/[0.06] border border-white/[0.1] text-[10px] text-slate-200"
                  >
                    {u.platform === 'mobile' ? (
                      <Smartphone className="w-2.5 h-2.5 text-emerald-400" />
                    ) : (
                      <Monitor className="w-2.5 h-2.5 text-sky-400" />
                    )}
                    <span className="truncate max-w-[90px]" data-no-translate="true">{u.name}</span>
                    <span className="text-slate-400">[{u.platform === 'mobile' ? 'มือถือ' : 'PC'}]</span>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>

        <div ref={listRef} className="flex-1 overflow-y-auto px-2.5 py-2 space-y-2 text-xs">
          {roomFullMsg ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-center px-3">
              <div className="text-rose-300 font-semibold">{roomFullMsg}</div>
              <div className="text-[11px] text-slate-400">
                ผู้สร้างจำกัดผู้เล่นสูงสุด {maxPlayers} คนต่อเซิร์ฟเวอร์
              </div>
            </div>
          ) : !config.enabled ? (
            <div className="h-full flex items-center justify-center text-slate-500 text-center">
              ผู้สร้างเกมปิดการใช้งานแชตในหน้าตั้งค่าระบบเกม
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-slate-400/80 text-center px-4 text-[11px] leading-relaxed">
              ยังไม่มีข้อความ ลองพิมพ์ทักทายแล้วดูกรอบยืนยันส่งในแชตและเหนือหัวตัวละคร
            </div>
          ) : (
            messages.map((m) => {
              const isMine = myClientId !== null && m.senderId === myClientId;
              const isConfirmed = Boolean(m.confirmed) && !pendingIds.has(m.id);

              if (m.kind === 'system') {
                return (
                  <div
                    key={m.id}
                    data-no-translate="true"
                    className="px-2.5 py-1.5 rounded-xl border border-amber-400/30 bg-amber-500/12 text-amber-200 text-[11px] leading-snug break-words"
                  >
                    <span className="font-semibold mr-1">[{m.senderName}]</span>
                    <span>{m.text}</span>
                  </div>
                );
              }

              return (
                <div
                  key={m.id}
                  className={`px-2.5 py-1.5 rounded-xl border leading-snug break-words transition-all duration-150 ${
                    isConfirmed
                      ? isMine
                        ? 'bg-slate-50/95 text-slate-900 border-white/60 shadow-sm'
                        : 'bg-white/[0.08] text-slate-100 border-white/[0.12]'
                      : 'bg-white/[0.03] text-slate-400 border-dashed border-white/20'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1" data-no-translate="true">
                      <span
                        className={`font-semibold mr-1.5 ${
                          isConfirmed && isMine ? 'text-sky-700' : 'text-sky-300'
                        }`}
                      >
                        {m.senderName}:
                      </span>
                      <span>{m.text}</span>
                    </div>
                    {isConfirmed && (
                      <Check
                        className={`w-3 h-3 shrink-0 mt-0.5 ${
                          isMine ? 'text-emerald-600' : 'text-emerald-400'
                        }`}
                        aria-label="ยืนยันส่งแล้ว"
                      />
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {errorMsg && (
          <div className="px-3 py-1.5 bg-rose-500/15 text-rose-200 text-[11px] border-t border-rose-500/25">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center gap-1.5 p-2 border-t border-white/[0.08] bg-white/[0.03]">
          <input
            type="text"
            value={draft}
            maxLength={config.maxLength}
            disabled={!config.enabled}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.stopPropagation();
                handleSend();
              }
            }}
            placeholder={config.enabled ? 'พิมพ์ข้อความแชต...' : 'แชตถูกปิด'}
            className="flex-1 bg-black/35 border border-white/[0.1] focus:border-sky-400/70 rounded-xl px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none disabled:opacity-50 transition-colors"
          />
          <button
            type="button"
            disabled={!config.enabled}
            onClick={handleSend}
            className="play-hud-btn p-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold disabled:opacity-40 cursor-pointer shadow-sm shadow-sky-500/30"
            title="ส่งข้อความ"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
