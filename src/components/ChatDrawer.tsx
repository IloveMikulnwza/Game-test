import { Check, MessageSquare, Monitor, Send, Smartphone, Users, X } from 'lucide-react';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type {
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
  const [presenceUsers, setPresenceUsers] = useState<PresenceUser[]>([]);
  const [showPresence, setShowPresence] = useState(false);
  const [connectionState, setConnectionState] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [myClientId, setMyClientId] = useState<string | null>(null);
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const platformRef = useRef<ClientPlatform>(detectPlatform());
  const shirtColorRef = useRef(shirtColor);
  shirtColorRef.current = shirtColor;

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
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws/chat`;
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
            shirtColor: shirtColorRef.current,
            policy: configRef.current,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data));
          if (data.type === 'room:init' && Array.isArray(data.history)) {
            const cid = typeof data.clientId === 'string' ? data.clientId : null;
            myClientIdRef.current = cid;
            setMyClientId(cid);
            if (cid) onClientIdRef.current?.(cid);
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
            if (Array.isArray(data.players)) {
              setPresenceUsers(
                (data.players as Array<{ id: string; name: string; platform?: string }>).map((p) => ({
                  id: p.id,
                  name: p.name,
                  platform: p.platform === 'mobile' ? 'mobile' : 'pc',
                }))
              );
            }
          } else if (data.type === 'chat:error') {
            setErrorMsg(String(data.message || 'ส่งข้อความไม่สำเร็จ'));
            window.setTimeout(() => setErrorMsg(null), 2600);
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

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={onToggleOpen}
        className="flex items-center gap-2 px-3 py-2 rounded-md bg-[#181b22]/95 border border-[#282e3a] hover:border-blue-500/70 text-xs text-slate-200 cursor-pointer"
      >
        <MessageSquare className="w-3.5 h-3.5 text-blue-400" />
        <span>แชตเซิร์ฟเวอร์</span>
        <span className="text-[11px] text-slate-400 font-mono-num">{presenceCount}</span>
      </button>
    );
  }

  return (
    <div className="w-80 max-w-[calc(100vw-2rem)] h-76 flex flex-col bg-[#14171d]/92 border border-[#2c3342] rounded-lg overflow-hidden shadow-xl">
      <div className="flex items-center justify-between px-3 py-2 border-b border-[#282e3a] bg-[#181b22]">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <span className="text-xs font-medium text-slate-100 truncate">แชตห้องทดสอบ</span>
          <button
            type="button"
            onClick={() => setShowPresence((p) => !p)}
            className="text-[11px] text-slate-300 hover:text-white flex items-center gap-1 font-mono-num shrink-0 px-1.5 py-0.5 rounded bg-[#20242d] cursor-pointer"
            title="ดูรายชื่อผู้เล่นข้ามแพลตฟอร์มในห้อง"
          >
            <Users className="w-3 h-3" />
            {presenceCount}
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-slate-400">
            {connectionState === 'connected' ? 'เชื่อมต่อแล้ว' : connectionState === 'connecting' ? 'กำลังเชื่อม' : 'หลุด'}
          </span>
          <button
            type="button"
            onClick={onToggleOpen}
            className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer"
            title="ซ่อนแชต"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-[#282e3a] text-[11px] bg-[#14171d]">
        <span className="text-slate-500 shrink-0">ชื่อของคุณ:</span>
        <input
          type="text"
          value={playerName}
          onChange={(e) => setPlayerName(e.target.value.slice(0, 24))}
          onBlur={() => {
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({ type: 'rename', senderName: playerName }));
            }
          }}
          className="flex-1 bg-transparent text-slate-200 outline-none border-b border-transparent focus:border-blue-500 min-w-0"
        />
        <span className="flex items-center gap-0.5 text-[10px] text-slate-400 shrink-0">
          {platformRef.current === 'mobile' ? <Smartphone className="w-3 h-3 text-emerald-400" /> : <Monitor className="w-3 h-3 text-sky-400" />}
          {platformRef.current === 'mobile' ? 'มือถือ' : 'PC'}
        </span>
      </div>

      {showPresence && (
        <div className="px-2.5 py-1.5 border-b border-[#282e3a] bg-[#12151c] flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
          {presenceUsers.length === 0 ? (
            <span className="text-[10px] text-slate-400">
              {playerName} [{platformRef.current === 'mobile' ? 'มือถือ' : 'PC'}]
            </span>
          ) : (
            presenceUsers.map((u) => (
              <span
                key={u.id}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1d2230] border border-[#2c3342] text-[10px] text-slate-200"
              >
                {u.platform === 'mobile' ? (
                  <Smartphone className="w-2.5 h-2.5 text-emerald-400" />
                ) : (
                  <Monitor className="w-2.5 h-2.5 text-sky-400" />
                )}
                <span className="truncate max-w-[90px]">{u.name}</span>
                <span className="text-slate-400">[{u.platform === 'mobile' ? 'มือถือ' : 'PC'}]</span>
              </span>
            ))
          )}
        </div>
      )}

      <div ref={listRef} className="flex-1 overflow-y-auto px-2.5 py-2 space-y-2 text-xs">
        {!config.enabled ? (
          <div className="h-full flex items-center justify-center text-slate-500 text-center">
            ผู้สร้างเกมปิดการใช้งานแชตในหน้าตั้งค่าระบบเกม
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-slate-500 text-center px-3">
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
                  className="px-2.5 py-1.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-200 text-[11px] leading-snug break-words"
                >
                  <span className="font-semibold mr-1">[{m.senderName}]</span>
                  <span>{m.text}</span>
                </div>
              );
            }

            // Roblox-style crisp rectangular chat box when confirmed sent
            return (
              <div
                key={m.id}
                className={`px-2.5 py-1.5 rounded-md border leading-snug break-words transition-colors ${
                  isConfirmed
                    ? isMine
                      ? 'bg-[#f8fafc] text-[#0f172a] border-slate-300 shadow-sm'
                      : 'bg-[#1e2430] text-slate-100 border-slate-500/60'
                    : 'bg-[#181b22] text-slate-400 border-dashed border-[#384152]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span
                      className={`font-semibold mr-1.5 ${
                        isConfirmed && isMine ? 'text-blue-700' : 'text-blue-300'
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
        <div className="px-3 py-1 bg-red-500/15 text-red-300 text-[11px] border-t border-red-500/20">
          {errorMsg}
        </div>
      )}

      <div className="flex items-center gap-1.5 p-2 border-t border-[#282e3a] bg-[#181b22]">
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
          className="flex-1 bg-[#111317] border border-[#282e3a] focus:border-blue-500 rounded px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none disabled:opacity-50"
        />
        <button
          type="button"
          disabled={!config.enabled}
          onClick={handleSend}
          className="p-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 cursor-pointer"
          title="ส่งข้อความ"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
