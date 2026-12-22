import React from 'react';
import { LeaderboardEntry } from '../engine/types';

interface LeaderboardWidgetProps {
  isOpen: boolean;
  onClose: () => void;
  entries: LeaderboardEntry[];
  currentUserId: string;
  onSelectPlayer: (entry: LeaderboardEntry) => void;
}

export const LeaderboardWidget: React.FC<LeaderboardWidgetProps> = ({
  isOpen,
  onClose,
  entries,
  currentUserId,
  onSelectPlayer,
}) => {
  if (!isOpen) return null;

  // Filter to show only active server players (local player + active ingame bots)
  const serverPlayers = entries.filter((e) => e.status === 'ingame' || e.userId === currentUserId);
  const sorted = [...serverPlayers].sort((a, b) => b.score - a.score);

  return (
    <div className="absolute top-14 right-3 w-64 bg-neutral-900/90 backdrop-blur-md border border-neutral-700/60 rounded-lg shadow-2xl overflow-hidden z-40 text-white text-xs animate-in fade-in zoom-in-95 duration-150">
      {/* Header */}
      <div className="px-3 py-2 bg-neutral-800/80 border-b border-neutral-700/60 flex items-center justify-between">
        <div className="flex items-center space-x-1.5">
          <span className="text-amber-400 text-sm">🏆</span>
          <span className="font-bold tracking-wide">Server Players ({sorted.length})</span>
        </div>
        <button
          onClick={onClose}
          className="text-neutral-400 hover:text-white p-0.5 rounded hover:bg-neutral-700/50 transition-colors"
        >
          ✕
        </button>
      </div>

      {/* Table List */}
      <div className="max-h-56 overflow-y-auto divide-y divide-neutral-800">
        <div className="grid grid-cols-12 px-3 py-1.5 text-[10px] font-semibold text-neutral-400 bg-neutral-900/50 sticky top-0">
          <span className="col-span-2 text-center">#</span>
          <span className="col-span-6">Player</span>
          <span className="col-span-4 text-right">Score</span>
        </div>

        {sorted.map((entry, idx) => {
          const isMe = entry.userId === currentUserId;
          const rank = idx + 1;
          const rankColor =
            rank === 1
              ? 'text-amber-400 bg-amber-500/10 border border-amber-500/30'
              : rank === 2
              ? 'text-slate-300 bg-slate-500/10'
              : 'text-neutral-400';

          return (
            <div
              key={entry.userId}
              onClick={() => onSelectPlayer(entry)}
              className={`grid grid-cols-12 px-3 py-2 items-center cursor-pointer transition-colors hover:bg-neutral-800/70 ${
                isMe ? 'bg-indigo-600/20 border-l-2 border-indigo-500' : ''
              }`}
            >
              <div className="col-span-2 flex justify-center">
                <span className={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] ${rankColor}`}>
                  {rank}
                </span>
              </div>
              <div className="col-span-6 flex items-center space-x-1.5 truncate">
                <div
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: entry.outfit?.skinColor || '#fbcfe8',
                  }}
                />
                <span className={`truncate font-medium ${isMe ? 'text-indigo-300' : 'text-neutral-200'}`}>
                  {entry.username} {isMe && '(You)'}
                </span>
              </div>
              <div className="col-span-4 text-right font-mono font-bold text-emerald-400 text-[11px]">
                {entry.score.toLocaleString()}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
