import { Maximize, Minimize } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18nContext.tsx';

interface FullscreenButtonProps {
  onToast?: (text: string) => void;
  showLabel?: boolean;
  className?: string;
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

function getIsFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function FullscreenButton({ onToast, showLabel = false, className }: FullscreenButtonProps) {
  const { t } = useI18n();
  const [isFullscreen, setIsFullscreen] = useState<boolean>(getIsFullscreen);

  useEffect(() => {
    const sync = () => setIsFullscreen(getIsFullscreen());
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, []);

  const handleToggle = async () => {
    const doc = document as FullscreenDocument;
    const el = document.documentElement as FullscreenElement;

    try {
      if (getIsFullscreen()) {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } else {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        } else {
          onToast?.(t('play.fullscreenUnsupported'));
        }
      }
    } catch {
      onToast?.(t('play.fullscreenBlocked'));
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      className={
        className ||
        'flex items-center gap-1.5 p-2 rounded-md bg-[#20242d] hover:bg-[#2a303c] border border-[#2c3342] text-slate-200 shrink-0 cursor-pointer whitespace-nowrap'
      }
      title={isFullscreen ? t('play.exitFullscreen') : t('play.fullscreen')}
      aria-label={isFullscreen ? t('play.exitFullscreen') : t('play.fullscreen')}
    >
      {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
      {showLabel && (
        <span className="hidden sm:inline text-xs">
          {isFullscreen ? t('play.exitFullscreen') : t('play.fullscreen')}
        </span>
      )}
    </button>
  );
}
