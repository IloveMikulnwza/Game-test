import { Check, Loader2 } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext.tsx';
import type { TranslationKey } from '../i18n/translations.ts';

const KORABOX_GAME_LOGO = './assets/aistudio/1798018418733_52d96471.jpg';

export interface LoadingStages {
  dataVerified: boolean;
  sceneReady: boolean;
  sandboxReady: boolean;
  chatReady: boolean;
}

interface LoadingOverlayProps {
  gameName: string;
  thumbnail?: string;
  stages: LoadingStages;
  cacheStatusKey?: TranslationKey;
}

const STAGE_ITEMS: { key: keyof LoadingStages; label: TranslationKey }[] = [
  { key: 'dataVerified', label: 'play.stageData' },
  { key: 'sceneReady', label: 'play.stageScene' },
  { key: 'sandboxReady', label: 'play.stageRuntime' },
  { key: 'chatReady', label: 'play.stageChat' },
];

export function LoadingOverlay({ gameName, thumbnail, stages, cacheStatusKey = 'play.preparing' }: LoadingOverlayProps) {
  const { t } = useI18n();
  const completedCount = STAGE_ITEMS.filter((item) => stages[item.key]).length;
  const percent = Math.round((completedCount / STAGE_ITEMS.length) * 100);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#07080d] text-slate-100 p-4 sm:p-6 overflow-hidden">
      {/* Subtle Architectural Backdrop */}
      <div className="pointer-events-none absolute inset-0 opacity-25">
        {thumbnail && (
          <img
            src={thumbnail}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover blur-2xl scale-110"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#07080d]/85 via-[#07080d]/92 to-[#07080d]" />
      </div>

      {/* Main Card */}
      <div className="relative w-full max-w-lg rounded-xl border border-[#232938] bg-[#0e1118]/95 shadow-2xl overflow-hidden backdrop-blur-md">
        <div className="h-[3px] w-full brand-split-bar" />

        <div className="p-5 sm:p-6 space-y-5">
          {/* Top Brand + Animated Geometric Emblem */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-lg border-2 border-[#00a2ff]/60 border-t-[#ff2a3c] animate-spin"
                  style={{ animationDuration: '2.4s' }}
                />
                <img
                  src={KORABOX_GAME_LOGO}
                  alt="KoraBox"
                  className="w-8 h-8 rounded object-cover bg-black"
                />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold tracking-wider uppercase text-[#00a2ff]">
                  {t('play.loading')}
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-white truncate">{gameName}</h2>
              </div>
            </div>
            <div className="shrink-0 text-right font-mono-num">
              <div className="text-lg font-bold text-white">{percent}%</div>
              <div className="text-[10px] text-slate-400">
                {completedCount}/{STAGE_ITEMS.length}
              </div>
            </div>
          </div>

          {/* Game Cover Preview */}
          {thumbnail && (
            <div className="relative aspect-video w-full rounded-lg overflow-hidden border border-[#242b3a] bg-[#090b10]">
              <img
                src={thumbnail}
                alt={gameName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#090b10]/90 to-transparent" />
              <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] text-slate-300 font-mono-num">
                <span>{t(cacheStatusKey)}</span>
                <span className="px-1.5 py-0.5 rounded-[4px] bg-[#141822]/90 border border-[#2c3446] text-[10px] text-sky-300">
                  3D Engine
                </span>
              </div>
            </div>
          )}

          {/* Animated Progress Bar */}
          <div className="space-y-1.5">
            <div className="relative h-2 w-full rounded-[4px] bg-[#181d29] overflow-hidden border border-[#242b3a]">
              <div
                className="h-full bg-gradient-to-r from-[#00a2ff] via-[#38bdf8] to-[#ff2a3c] transition-all duration-300 ease-out"
                style={{ width: `${Math.max(6, percent)}%` }}
              />
            </div>
            {!thumbnail && (
              <div className="flex justify-between text-[11px] text-slate-400 font-mono-num">
                <span>{t(cacheStatusKey)}</span>
                <span>{percent}%</span>
              </div>
            )}
          </div>

          {/* Stages Grid */}
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            {STAGE_ITEMS.map(({ key, label }) => {
              const done = stages[key];
              return (
                <li
                  key={key}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs transition-colors ${
                    done
                      ? 'bg-[#121824] border-emerald-500/35 text-slate-100'
                      : 'bg-[#0b0e14] border-[#1f2533] text-slate-400'
                  }`}
                >
                  {done ? (
                    <span className="w-4 h-4 rounded-[4px] bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                      <Check className="w-3 h-3" />
                    </span>
                  ) : (
                    <Loader2 className="w-4 h-4 text-[#00a2ff] animate-spin shrink-0" />
                  )}
                  <span className="truncate">{t(label)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
