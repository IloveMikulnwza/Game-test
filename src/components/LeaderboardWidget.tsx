import React from 'react';
import { Trophy, X } from 'lucide-react';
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

  const serverPlayers = entries.filter((e) => e.status === 'ingame' || e.userId === currentUserId);
  const sorted = [...serverPlayers].sort((a, b) => b.score - a.score);

  return (
    <div
      data-state={isOpen ? 'open' : 'closed'}
      aria-hidden={!isOpen}
      className="play-panel-shell play-panel-right w-[min(16rem,calc(100dvw-1.5rem))] play-hud-glass rounded-2xl overflow-hidden text-white text-xs"
    >
      {/* Header */}
      <div className="px-3 py-2.5 bg-white/[0.03] border-b border-white/[0.08] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
            <Trophy className="w-3.5 h-3.5 text-amber-300" />
          </span>
          <span className="font-semibold tracking-wide truncate text-[12px] text-slate-100">
            {t('play.playersInRoom')}
          </span>
          <span className="px-1.5 py-0.5 rounded-md bg-white/[0.06] text-[10px] font-mono-num text-amber-200">
            {sorted.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          aria-label={t('social.close')}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Table List */}
      <div className="max-h-[min(14rem,calc(100dvh-7.5rem))] overflow-y-auto divide-y divide-white/[0.05]">
        <div className="grid grid-cols-12 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 bg-black/25 sticky top-0 backdrop-blur-sm">
          <span className="col-span-2 text-center">#</span>
          <span className="col-span-6">{t('social.playerName')}</span>
          <span className="col-span-4 text-right">{t('social.score')}</span>
        </div>

        {sorted.map((entry, idx) => {
          const isMe = entry.userId === currentUserId;
          const rank = idx + 1;
          const rankColor =
            rank === 1
              ? 'text-amber-200 bg-amber-500/20 border border-amber-400/45 shadow-sm shadow-amber-500/20'
              : rank === 2
              ? 'text-slate-200 bg-slate-400/15 border border-slate-300/30'
              : rank === 3
              ? 'text-orange-200 bg-orange-500/15 border border-orange-400/30'
              : 'text-slate-400 bg-white/[0.04] border border-white/[0.06]';

          return (
            <div
              key={entry.userId}
              onClick={() => onSelectPlayer?.(entry)}
              className={`grid grid-cols-12 px-3 py-2 items-center transition-colors ${
                onSelectPlayer ? 'cursor-pointer hover:bg-white/[0.07]' : 'hover:bg-white/[0.03]'
              } ${isMe ? 'bg-sky-500/12 border-l-2 border-sky-400' : ''}`}
            >
              <div className="col-span-2 flex justify-center">
                <span className={`w-5 h-5 rounded-md flex items-center justify-center font-bold text-[10px] font-mono-num ${rankColor}`}>
                  {rank}
                </span>
              </div>
              <div className="col-span-6 flex items-center gap-2 truncate pr-1">
                <div
                  className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/25"
                  style={{
                    backgroundColor: entry.outfit?.skinColor || '#fbcfe8',
                  }}
                />
                <span className={`truncate font-medium text-[11px] ${isMe ? 'text-sky-200' : 'text-slate-100'}`}>
                  {entry.username} {isMe && `(${t('social.youBadge')})`}
                </span>
              </div>
              <div className="col-span-4 text-right font-mono-num font-bold text-emerald-300 text-[11px]">
                {entry.score.toLocaleString()}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

