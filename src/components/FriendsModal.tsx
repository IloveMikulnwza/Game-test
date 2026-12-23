import { ArrowLeft, Check, Copy, Search, UserCheck, UserPlus, Users, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AvatarOutfitConfig, FriendRecord, FriendRequest, LeaderboardEntry } from '../engine/types.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import { AvatarThumbnail } from './AvatarThumbnail.tsx';

interface FriendsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserId: string;
  currentUsername: string;
  friends: FriendRecord[];
  requests: FriendRequest[];
  allPlayers: LeaderboardEntry[];
  onAcceptRequest: (requestId: string) => void;
  onDeclineRequest: (requestId: string) => void;
  onRemoveFriend: (userId: string) => void;
  onSendFriendRequest: (userId: string, username: string, outfit?: AvatarOutfitConfig) => void;
  onViewProfile: (entry: LeaderboardEntry) => void;
}

export const FriendsModal: React.FC<FriendsModalProps> = ({
  isOpen,
  onClose,
  currentUserId,
  currentUsername,
  friends,
  requests,
  allPlayers,
  onAcceptRequest,
  onDeclineRequest,
  onRemoveFriend,
  onSendFriendRequest,
  onViewProfile,
}) => {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<'add' | 'friends'>('add');
  const [searchQuery, setSearchQuery] = useState('');
  const [directoryPlayers, setDirectoryPlayers] = useState<LeaderboardEntry[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(false);
  const [sentIds, setSentIds] = useState<Set<string>>(() => new Set());
  const [copiedSelf, setCopiedSelf] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoadingDirectory(true);
      try {
        const params = new URLSearchParams({
          q: searchQuery.trim(),
          excludeId: currentUserId,
        });
        const res = await fetch(`/api/players/search?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as { players?: LeaderboardEntry[] };
          if (active && Array.isArray(data.players)) {
            setDirectoryPlayers(data.players);
          }
        }
      } catch {
        // Offline / preview fallback uses local allPlayers list
      } finally {
        if (active) setLoadingDirectory(false);
      }
    }, 160);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isOpen, searchQuery, currentUserId]);

  const friendIdSet = useMemo(() => new Set(friends.map((f) => f.userId)), [friends]);

  // Merge active session players + server directory players cleanly without duplicates
  const mergedDiscoverable = useMemo(() => {
    const map = new Map<string, LeaderboardEntry>();
    for (const p of allPlayers) {
      if (!p.userId || p.userId === currentUserId) continue;
      map.set(p.userId, p);
    }
    for (const p of directoryPlayers) {
      if (!p.userId || p.userId === currentUserId) continue;
      if (!map.has(p.userId)) {
        map.set(p.userId, p);
      }
    }
    return Array.from(map.values());
  }, [allPlayers, directoryPlayers, currentUserId]);

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const isSearching = trimmedQuery.length > 0;

  const searchGridResults = useMemo(() => {
    if (!isSearching) return [];
    return mergedDiscoverable.filter(
      (p) =>
        p.username.toLowerCase().includes(trimmedQuery) ||
        p.userId.toLowerCase().includes(trimmedQuery)
    );
  }, [mergedDiscoverable, isSearching, trimmedQuery]);

  const suggestedPlayers = useMemo(
    () => mergedDiscoverable.filter((p) => !friendIdSet.has(p.userId)),
    [mergedDiscoverable, friendIdSet]
  );

  const filteredFriends = useMemo(() => {
    if (!trimmedQuery) return friends;
    return friends.filter(
      (f) =>
        f.username.toLowerCase().includes(trimmedQuery) ||
        f.userId.toLowerCase().includes(trimmedQuery)
    );
  }, [friends, trimmedQuery]);

  if (!isOpen) return null;

  const handleCopyMyId = () => {
    const shareText = `${currentUsername} (${currentUserId})`;
    navigator.clipboard?.writeText(shareText).catch(() => {});
    setCopiedSelf(true);
    window.setTimeout(() => setCopiedSelf(false), 1800);
  };

  const handleQuickAdd = (player: LeaderboardEntry) => {
    if (friendIdSet.has(player.userId) || sentIds.has(player.userId)) return;
    setSentIds((prev) => new Set(prev).add(player.userId));
    onSendFriendRequest(player.userId, player.username, player.outfit);
  };

  const toFriendProfileEntry = (friend: FriendRecord): LeaderboardEntry => {
    const liveMatch = mergedDiscoverable.find((p) => p.userId === friend.userId);
    if (liveMatch) return liveMatch;
    return {
      userId: friend.userId,
      username: friend.username,
      score: 0,
      kills: 0,
      deaths: 0,
      level: 1,
      ping: 0,
      outfit: friend.outfit,
      status: friend.status,
    };
  };

  const getStatusLabel = (status: 'online' | 'offline' | 'ingame') => {
    if (status === 'ingame') return t('lobby.playingShort');
    if (status === 'online') return t('lobby.online');
    return t('lobby.offline');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="bg-[#0d0f14] border border-[#202633] sm:rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden text-white flex flex-col h-dvh sm:h-auto sm:max-h-[86dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-[3px] w-full brand-split-bar shrink-0" />

        {/* Roblox-style Top Search Header */}
        <div className="px-4 py-3 bg-[#0d0f14] flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-slate-300 hover:text-white hover:bg-[#141821] transition-colors cursor-pointer shrink-0"
            aria-label={t('social.close')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex-1 flex items-center gap-2 bg-[#141821] border border-[#202633] focus-within:border-[#00a2ff] rounded-full px-3.5 py-2 transition-colors min-w-0">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('social.searchPeople')}
              className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 outline-none min-w-0"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-0.5 rounded-full bg-[#202633] text-slate-300 hover:text-white cursor-pointer shrink-0"
                aria-label={t('social.cancel')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {isSearching && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-sm font-semibold text-slate-200 hover:text-white px-2 py-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              {t('social.cancel')}
            </button>
          )}
        </div>

        {/* 2-Tab Bar: Add friends | Friends */}
        {!isSearching && (
          <div className="grid grid-cols-2 border-b border-[#202633] bg-[#0d0f14] shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('add')}
              className={`py-3 text-sm font-semibold text-center border-b-2 transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'add'
                  ? 'border-[#00a2ff] text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>{t('social.addFriendsTab')}</span>
              {requests.length > 0 && (
                <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#ff2a3c] text-[11px] font-bold text-white flex items-center justify-center font-mono-num">
                  {requests.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('friends')}
              className={`py-3 text-sm font-semibold text-center border-b-2 transition-colors cursor-pointer font-mono-num ${
                activeTab === 'friends'
                  ? 'border-[#00a2ff] text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {t('social.friendsTab')} ({friends.length})
            </button>
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-6 bg-[#07080b]">
          {/* SEARCH RESULTS GRID (Roblox Screenshot 171108 style: 2-col Square Full Avatar + Add icon button) */}
          {isSearching ? (
            loadingDirectory && searchGridResults.length === 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                {[0, 1, 2, 3].map((k) => (
                  <div key={k} className="space-y-2 animate-pulse">
                    <div className="aspect-square rounded-2xl bg-[#141821]" />
                    <div className="h-4 w-2/3 rounded bg-[#141821]" />
                    <div className="h-3 w-1/2 rounded bg-[#141821]" />
                  </div>
                ))}
              </div>
            ) : searchGridResults.length === 0 ? (
              <div className="text-center py-16 text-slate-400 space-y-2">
                <Users className="w-10 h-10 mx-auto text-slate-600" />
                <p className="text-sm font-medium">{t('social.noSearchResults')}</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
                {searchGridResults.map((player) => {
                  const alreadyFriend = friendIdSet.has(player.userId);
                  const pending = sentIds.has(player.userId);
                  return (
                    <div key={player.userId} className="flex flex-col gap-2 min-w-0">
                      <div className="relative aspect-square w-full rounded-2xl overflow-hidden border border-[#202633] hover:border-[#00a2ff] transition-colors group bg-[#141821]">
                        <button
                          type="button"
                          onClick={() => onViewProfile(player)}
                          className="w-full h-full block cursor-pointer"
                          aria-label={player.username}
                        >
                          <AvatarThumbnail
                            outfit={player.outfit}
                            username={player.username}
                            variant="full"
                            className="w-full h-full"
                            imgClassName="transition-transform duration-200 group-hover:scale-105"
                          />
                        </button>

                        <button
                          type="button"
                          disabled={alreadyFriend || pending}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleQuickAdd(player);
                          }}
                          className={`absolute bottom-2 right-2 min-h-[38px] px-3.5 rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold shadow-lg transition-all cursor-pointer ${
                            alreadyFriend
                              ? 'bg-emerald-600/90 text-white cursor-default'
                              : pending
                              ? 'bg-[#00a2ff]/85 text-white cursor-default'
                              : 'bg-black/75 hover:bg-[#00a2ff] text-white border border-white/15'
                          }`}
                          title={
                            alreadyFriend
                              ? t('social.added')
                              : pending
                              ? t('social.pending')
                              : t('social.add')
                          }
                        >
                          {alreadyFriend ? (
                            <UserCheck className="w-4 h-4" />
                          ) : pending ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <UserPlus className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onViewProfile(player)}
                        className="text-left px-0.5 space-y-0.5 min-w-0 cursor-pointer"
                      >
                        <div className="text-sm font-bold text-white truncate hover:text-[#00a2ff] transition-colors">
                          {player.username}
                        </div>
                        <div className="text-xs text-slate-400 truncate font-mono-num">
                          @{player.userId}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            )
          ) : activeTab === 'add' ? (
            /* ADD FRIENDS TAB (Roblox Screenshot 171058 style) */
            <div className="space-y-6">
              {/* Quick Actions Circle Row */}
              <div className="flex items-start gap-5 pt-1">
                <button
                  type="button"
                  onClick={() => searchInputRef.current?.focus()}
                  className="flex flex-col items-center gap-1.5 cursor-pointer group"
                >
                  <div className="w-16 h-16 rounded-full bg-[#141821] group-hover:bg-[#1c2331] border border-[#202633] group-hover:border-[#00a2ff] flex items-center justify-center transition-colors">
                    <Search className="w-6 h-6 text-slate-200 group-hover:text-[#00a2ff]" />
                  </div>
                  <span className="text-xs font-medium text-slate-300">
                    {t('social.searchPeople').replace(/\.\.\.$/, '')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyMyId}
                  className="flex flex-col items-center gap-1.5 cursor-pointer group"
                >
                  <div className="w-16 h-16 rounded-full bg-[#141821] group-hover:bg-[#1c2331] border border-[#202633] group-hover:border-[#00a2ff] flex items-center justify-center transition-colors">
                    {copiedSelf ? (
                      <Check className="w-6 h-6 text-emerald-400" />
                    ) : (
                      <Copy className="w-6 h-6 text-slate-200 group-hover:text-[#00a2ff]" />
                    )}
                  </div>
                  <span className="text-xs font-medium text-slate-300">
                    {copiedSelf ? t('social.copiedId') : t('social.copyMyId')}
                  </span>
                </button>
              </div>

              {/* Friend Requests Section */}
              <section className="space-y-3">
                <h3 className="text-base font-bold text-white font-mono-num">
                  {t('social.friendRequests')} ({requests.length})
                </h3>

                {requests.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">{t('social.noRequests')}</p>
                ) : (
                  <div className="divide-y divide-[#181d27]">
                    {requests.map((req) => (
                      <div key={req.id} className="flex items-center justify-between gap-3 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <AvatarThumbnail
                            outfit={req.outfit}
                            username={req.fromUserName}
                            variant="bust"
                            className="w-14 h-14 rounded-full border border-[#202633] shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-white truncate">
                              {req.fromUserName}
                            </div>
                            <div className="text-xs text-slate-400 truncate font-mono-num">
                              @{req.fromUserId}
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              {t('social.wantsFriend')}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onAcceptRequest(req.id)}
                            className="px-4 py-2 rounded-lg bg-[#00a2ff] hover:bg-[#1ab0ff] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {t('social.accept')}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeclineRequest(req.id)}
                            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#141821] transition-colors cursor-pointer"
                            aria-label={t('social.decline')}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* People You May Know / Suggested Real Players */}
              <section className="space-y-3">
                <h3 className="text-base font-bold text-white">{t('social.suggestedPeople')}</h3>

                {suggestedPlayers.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">
                    {loadingDirectory ? '...' : t('social.noSearchResults')}
                  </p>
                ) : (
                  <div className="divide-y divide-[#181d27]">
                    {suggestedPlayers.map((player) => {
                      const pending = sentIds.has(player.userId);
                      return (
                        <div
                          key={player.userId}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <button
                            type="button"
                            onClick={() => onViewProfile(player)}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                          >
                            <div className="relative shrink-0">
                              <AvatarThumbnail
                                outfit={player.outfit}
                                username={player.username}
                                variant="bust"
                                className="w-14 h-14 rounded-full border border-[#202633] group-hover:border-[#00a2ff] transition-colors"
                              />
                              {(player.status === 'online' || player.status === 'ingame') && (
                                <span
                                  className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-[#07080b] ${
                                    player.status === 'ingame' ? 'bg-[#00a2ff]' : 'bg-emerald-500'
                                  }`}
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-sm text-white truncate group-hover:text-[#00a2ff] transition-colors">
                                {player.username}
                              </div>
                              <div className="text-xs text-slate-400 truncate font-mono-num">
                                @{player.userId}
                              </div>
                              <div className="text-xs text-slate-500 truncate">
                                {player.status === 'ingame'
                                  ? t('social.activeInGame')
                                  : getStatusLabel(player.status)}
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => handleQuickAdd(player)}
                            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
                              pending
                                ? 'bg-[#141821] text-slate-400 border border-[#202633] cursor-default'
                                : 'bg-[#00a2ff] hover:bg-[#1ab0ff] text-white'
                            }`}
                          >
                            {pending ? t('social.pending') : t('social.add')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          ) : (
            /* FRIENDS LIST TAB */
            <div className="space-y-2">
              {filteredFriends.length === 0 ? (
                <div className="text-center py-14 text-slate-400 space-y-2">
                  <Users className="w-10 h-10 mx-auto text-slate-600" />
                  <p className="text-sm font-semibold text-slate-200">{t('social.noFriends')}</p>
                  <p className="text-xs text-slate-500">{t('social.noFriendsHint')}</p>
                </div>
              ) : (
                <div className="divide-y divide-[#181d27]">
                  {filteredFriends.map((friend) => {
                    const entry = toFriendProfileEntry(friend);
                    const isOnline = entry.status === 'online' || entry.status === 'ingame';
                    return (
                      <div
                        key={friend.userId}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <button
                          type="button"
                          onClick={() => onViewProfile(entry)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                        >
                          <div className="relative shrink-0">
                            <AvatarThumbnail
                              outfit={entry.outfit}
                              username={friend.username}
                              variant="bust"
                              className="w-14 h-14 rounded-full border border-[#202633] group-hover:border-[#00a2ff] transition-colors"
                            />
                            {isOnline && (
                              <span
                                className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-[#07080b] ${
                                  entry.status === 'ingame' ? 'bg-[#00a2ff]' : 'bg-emerald-500'
                                }`}
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-white truncate group-hover:text-[#00a2ff] transition-colors">
                              {friend.username}
                            </div>
                            <div className="text-xs text-slate-400 truncate font-mono-num">
                              @{friend.userId}
                            </div>
                            <div
                              className={`text-xs truncate ${
                                entry.status === 'ingame'
                                  ? 'text-[#00a2ff]'
                                  : entry.status === 'online'
                                  ? 'text-emerald-400'
                                  : 'text-slate-500'
                              }`}
                            >
                              {getStatusLabel(entry.status)}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onViewProfile(entry)}
                            className="px-3.5 py-2 rounded-lg bg-[#141821] hover:bg-[#1e2432] border border-[#202633] text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {t('social.profile')}
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveFriend(friend.userId)}
                            className="px-3 py-2 rounded-lg bg-[#ff2a3c]/15 hover:bg-[#ff2a3c]/25 border border-[#ff2a3c]/35 text-[#ff6b78] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {t('social.remove')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
