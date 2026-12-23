import React from 'react';
import { LeaderboardEntry } from '../engine/types';
import { useI18n } from '../i18n/I18nContext.tsx';

interface LeaderboardWidgetProps {
  isOpen: boolean;
  onClose: () => void;
  entries: LeaderboardEntry[];
  currentUserId: string;
  onSelectPlayer?: (entry: LeaderboardEntry) => void;
}

export const LeaderboardWidget: React.FC<LeaderboardWidgetProps> = ({
  isOpen,
  onClose,
  entries,
  currentUserId,
  onSelectPlayer,
}) => {
  const { t } = useI18n();
  if (!isOpen) return null;

  const serverPlayers = entries.filter((e) => e.status === 'ingame' || e.userId === currentUserId);
  const sorted = [...serverPlayers].sort((a, b) => b.score - a.score);

  return (
    <div className="pointer-events-auto w-[min(15rem,calc(100dvw-1.5rem))] bg-neutral-900/90 backdrop-blur-md border border-neutral-700/60 rounded-lg shadow-2xl overflow-hidden text-white text-xs">
      {/* Header */}
      <div className="px-2.5 py-1.5 bg-neutral-800/85 border-b border-neutral-700/60 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-amber-400 text-xs shrink-0">🏆</span>
          <span className="font-bold tracking-wide truncate text-[11px]">
            {t('play.playersInRoom')} ({sorted.length})
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-neutral-400 hover:text-white px-1 py-0.5 rounded hover:bg-neutral-700/60 transition-colors cursor-pointer shrink-0"
          aria-label={t('social.close')}
        >
          ✕
        </button>
      </div>

      {/* Table List */}
      <div className="max-h-[min(12rem,calc(100dvh-7.5rem))] overflow-y-auto divide-y divide-neutral-800">
        <div className="grid grid-cols-12 px-2.5 py-1 text-[10px] font-semibold text-neutral-400 bg-neutral-900/60 sticky top-0">
          <span className="col-span-2 text-center">#</span>
          <span className="col-span-6">{t('social.playerName')}</span>
          <span className="col-span-4 text-right">{t('social.score')}</span>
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
              onClick={() => onSelectPlayer?.(entry)}
              className={`grid grid-cols-12 px-2.5 py-1.5 items-center transition-colors ${
                onSelectPlayer ? 'cursor-pointer hover:bg-neutral-800/70' : ''
              } ${isMe ? 'bg-indigo-600/20 border-l-2 border-indigo-500' : ''}`}
            >
              <div className="col-span-2 flex justify-center">
                <span className={`w-4 h-4 rounded-full flex items-center justify-center font-bold text-[10px] ${rankColor}`}>
                  {rank}
                </span>
              </div>
              <div className="col-span-6 flex items-center gap-1.5 truncate pr-1">
                <div
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: entry.outfit?.skinColor || '#fbcfe8',
                  }}
                />
                <span className={`truncate font-medium text-[11px] ${isMe ? 'text-indigo-300' : 'text-neutral-200'}`}>
                  {entry.username} {isMe && `(${t('social.youBadge')})`}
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
