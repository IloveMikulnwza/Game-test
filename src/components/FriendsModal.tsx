import React, { useState } from 'react';
import { FriendRecord, FriendRequest, LeaderboardEntry } from '../engine/types';

interface FriendsModalProps {
  isOpen: boolean;
  onClose: () => void;
  friends: FriendRecord[];
  requests: FriendRequest[];
  allPlayers: LeaderboardEntry[];
  onAcceptRequest: (requestId: string) => void;
  onDeclineRequest: (requestId: string) => void;
  onRemoveFriend: (userId: string) => void;
  onSendFriendRequest: (userId: string, username: string) => void;
  onViewProfile: (entry: LeaderboardEntry) => void;
}

export const FriendsModal: React.FC<FriendsModalProps> = ({
  isOpen,
  onClose,
  friends,
  requests,
  allPlayers,
  onAcceptRequest,
  onDeclineRequest,
  onRemoveFriend,
  onSendFriendRequest,
  onViewProfile,
}) => {
  const [activeTab, setActiveTab] = useState<'friends' | 'requests' | 'search'>('friends');
  const [searchQuery, setSearchQuery] = useState('');

  if (!isOpen) return null;

  // Filter players for search
  const searchResults = allPlayers.filter(
    (p) =>
      p.username.toLowerCase().includes(searchQuery.toLowerCase()) &&
      !friends.some((f) => f.userId === p.userId)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-neutral-900 border border-neutral-700/80 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden text-white flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-900/60 to-neutral-900 border-b border-neutral-800 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <span className="text-xl">👥</span>
            <h3 className="font-bold text-lg tracking-wide">Friends & Social</h3>
          </div>
          <button
            onClick={onClose}
            className="text-neutral-400 hover:text-white p-1.5 rounded-lg hover:bg-neutral-800 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-neutral-800 bg-neutral-950/40 px-6 shrink-0 space-x-4">
          <button
            onClick={() => setActiveTab('friends')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors relative ${
              activeTab === 'friends'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            Friends ({friends.length})
          </button>
          <button
            onClick={() => setActiveTab('requests')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors relative flex items-center space-x-1.5 ${
              activeTab === 'requests'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            <span>Requests</span>
            {requests.length > 0 && (
              <span className="px-1.5 py-0.2 bg-red-600 text-white rounded-full text-[10px] font-bold">
                {requests.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('search')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors ${
              activeTab === 'search'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-neutral-400 hover:text-white'
            }`}
          >
            Find Friends
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {activeTab === 'friends' && (
            <div className="space-y-3">
              {friends.length === 0 ? (
                <div className="text-center py-12 text-neutral-500">
                  <p className="text-3xl mb-2">👋</p>
                  <p className="font-medium text-neutral-400">No friends added yet</p>
                  <p className="text-xs text-neutral-500 mt-1">Search for players or click on leaderboard names to add friends.</p>
                </div>
              ) : (
                friends.map((friend) => {
                  const playerEntry = allPlayers.find((p) => p.userId === friend.userId);
                  return (
                    <div
                      key={friend.userId}
                      className="flex items-center justify-between p-3 bg-neutral-950/50 rounded-xl border border-neutral-800 hover:border-neutral-700 transition-colors"
                    >
                      <div className="flex items-center space-x-3">
                        <div className="relative">
                          <div
                            className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-white shadow"
                            style={{
                              backgroundColor: friend.outfit?.skinColor || '#4f46e5',
                            }}
                          >
                            {friend.username.charAt(0).toUpperCase()}
                          </div>
                          <div
                            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-neutral-900 ${
                              friend.status === 'online' || friend.status === 'ingame'
                                ? 'bg-emerald-500'
                                : 'bg-neutral-500'
                            }`}
                          />
                        </div>
                        <div>
                          <div className="font-bold text-sm text-neutral-200">{friend.username}</div>
                          <div className="text-xs text-neutral-400 capitalize">{friend.status}</div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2">
                        {playerEntry && (
                          <button
                            onClick={() => onViewProfile(playerEntry)}
                            className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg text-xs font-semibold transition-colors"
                          >
                            Profile
                          </button>
                        )}
                        <button
                          onClick={() => onRemoveFriend(friend.userId)}
                          className="px-3 py-1.5 bg-red-600/20 hover:bg-red-600/30 text-red-300 rounded-lg text-xs font-semibold transition-colors border border-red-500/30"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'requests' && (
            <div className="space-y-3">
              {requests.length === 0 ? (
                <div className="text-center py-12 text-neutral-500">
                  <p className="text-3xl mb-2">📭</p>
                  <p className="font-medium text-neutral-400">No pending friend requests</p>
                </div>
              ) : (
                requests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between p-3 bg-neutral-950/50 rounded-xl border border-neutral-800"
                  >
                    <div className="flex items-center space-x-3">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-white shadow"
                        style={{
                          backgroundColor: req.outfit?.skinColor || '#4f46e5',
                        }}
                      >
                        {req.fromUserName.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-bold text-sm text-neutral-200">{req.fromUserName}</div>
                        <div className="text-xs text-neutral-400">Wants to be your friend</div>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2">
                      <button
                        onClick={() => onAcceptRequest(req.id)}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition-colors shadow"
                      >
                        Accept
                      </button>
                      <button
                        onClick={() => onDeclineRequest(req.id)}
                        className="px-3.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg text-xs font-semibold transition-colors"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'search' && (
            <div className="space-y-4">
              <div>
                <input
                  type="text"
                  placeholder="Search player username..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-indigo-500 transition-colors"
                />
              </div>

              <div className="space-y-2">
                {searchResults.length === 0 ? (
                  <div className="text-center py-8 text-neutral-500 text-sm">
                    {searchQuery ? 'No players found matching query' : 'Type a username to search players'}
                  </div>
                ) : (
                  searchResults.map((player) => (
                    <div
                      key={player.userId}
                      className="flex items-center justify-between p-3 bg-neutral-950/50 rounded-xl border border-neutral-800 hover:border-neutral-700 transition-colors"
                    >
                      <div className="flex items-center space-x-3">
                        <div
                          className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-white text-sm shadow"
                          style={{
                            backgroundColor: player.outfit?.skinColor || '#4f46e5',
                          }}
                        >
                          {player.username.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-bold text-sm text-neutral-200">{player.username}</div>
                          <div className="text-xs text-neutral-400 font-mono">Score: {player.score}</div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2">
                        <button
                          onClick={() => onViewProfile(player)}
                          className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg text-xs font-semibold transition-colors"
                        >
                          Profile
                        </button>
                        <button
                          onClick={() => onSendFriendRequest(player.userId, player.username)}
                          className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition-colors shadow"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
