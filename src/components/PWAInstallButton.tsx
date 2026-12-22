import { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  const isIos =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as unknown as { MSStream?: unknown }).MSStream;

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) {
      setInstalled(true);
      return;
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) {
    return compact ? null : (
      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
        ติดตั้งแอพบนอุปกรณ์นี้แล้ว เปิดใช้งานได้ทันทีจากหน้าจอหลัก
      </div>
    );
  }

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const res = await deferredPrompt.userChoice;
      if (res.outcome === 'accepted') {
        setInstalled(true);
      }
      setDeferredPrompt(null);
    } else if (isIos) {
      setShowIosGuide(true);
    } else {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstall}
        className={
          compact
            ? 'flex items-center gap-1.5 rounded-md border border-[#2c3342] bg-[#181c24] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#232936]'
            : 'flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500'
        }
      >
        {isIos ? <Smartphone className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
        {compact ? 'ติดตั้งแอพ' : 'ติดตั้งแอพลงเครื่อง (PC / มือถือ)'}
      </button>

      {showIosGuide && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-xl border border-[#2c3342] bg-[#151820] p-5 text-slate-100">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-sm font-semibold">วิธีติดตั้ง KoraBox Studio</div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="rounded p-1 text-slate-400 hover:bg-[#222734] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {isIos ? (
              <ol className="space-y-2 text-xs leading-relaxed text-slate-300">
                <li>1. กดปุ่มแชร์ (Share) ด้านล่างของ Safari</li>
                <li>2. เลื่อนลงแล้วเลือก "เพิ่มไปยังหน้าจอโฮม" (Add to Home Screen)</li>
                <li>3. กด "เพิ่ม" จะได้ไอคอน KoraBox บนมือถือพร้อมเล่นทันที</li>
              </ol>
            ) : (
              <ol className="space-y-2 text-xs leading-relaxed text-slate-300">
                <li>1. บน PC (Chrome/Edge): กดไอคอน "ติดตั้ง" ทางขวาของแถบที่อยู่เว็บ</li>
                <li>2. บนมือถือ Android: เปิดเมนู ⋮ แล้วเลือก "ติดตั้งแอป" หรือ "เพิ่มลงหน้าจอหลัก"</li>
                <li>3. แอพจะเปิดแบบเต็มจอและแคชฉากเกมให้อัตโนมัติ</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="mt-4 w-full rounded-md bg-blue-600 py-2 text-xs font-medium text-white hover:bg-blue-500"
            >
              เข้าใจแล้ว
            </button>
          </div>
        </div>
      )}
    </>
  );
}
