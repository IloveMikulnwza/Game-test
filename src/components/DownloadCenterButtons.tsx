import { Download, Loader2, Monitor, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface DownloadCenterButtonsProps {
  layout?: 'row' | 'stacked';
  onToast?: (text: string) => void;
}

export function DownloadCenterButtons({ layout = 'row', onToast }: DownloadCenterButtonsProps) {
  const [downloadingPc, setDownloadingPc] = useState(false);
  const [downloadingKit, setDownloadingKit] = useState(false);
  const [mobileModalOpen, setMobileModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const triggerApiZipDownload = async (
    endpoint: string,
    fallbackFileName: string,
    setBusy: (busy: boolean) => void
  ) => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch(endpoint);
      if (!res.ok) {
        let message = 'ไม่สามารถสร้างไฟล์ดาวน์โหลดได้ในขณะนี้';
        try {
          const data = (await res.json()) as { error?: string };
          if (data.error) message = data.error;
        } catch {
          // keep default message
        }
        setErrorMsg(message);
        onToast?.(message);
        return;
      }

      const blob = await res.blob();
      const cd = res.headers.get('content-disposition') || '';
      const match = cd.match(/filename="?([^";]+)"?/i);
      const fileName = match?.[1] || fallbackFileName;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);

      onToast?.(`ดาวน์โหลด "${fileName}" เรียบร้อยแล้ว`);
    } catch {
      const msg = 'ดาวน์โหลดไม่สำเร็จ กรุณาลองใหม่อีกครั้ง';
      setErrorMsg(msg);
      onToast?.(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className={layout === 'row' ? 'flex flex-wrap items-center gap-2' : 'space-y-2.5'}>
        <button
          type="button"
          disabled={downloadingPc}
          onClick={() =>
            triggerApiZipDownload('/api/download/pc-zip', 'KoraBox-Studio-PC.zip', setDownloadingPc)
          }
          className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-md bg-[#181b22] border border-[#2c3342] hover:border-blue-500/60 hover:bg-[#1e2430] text-xs font-medium text-slate-100 cursor-pointer disabled:opacity-50 whitespace-nowrap ${
            layout === 'stacked' ? 'w-full py-2.5' : ''
          }`}
        >
          {downloadingPc ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
          ) : (
            <Monitor className="w-3.5 h-3.5 text-blue-400" />
          )}
          <span>{downloadingPc ? 'กำลังแพ็กไฟล์ ZIP...' : 'ดาวน์โหลดสำหรับคอม (.zip)'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setMobileModalOpen(true);
          }}
          className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-md bg-[#181b22] border border-[#2c3342] hover:border-emerald-500/60 hover:bg-[#1e2430] text-xs font-medium text-slate-100 cursor-pointer whitespace-nowrap ${
            layout === 'stacked' ? 'w-full py-2.5' : ''
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
          <span>ดาวน์โหลดสำหรับมือถือ (Android / APK)</span>
        </button>
      </div>

      {errorMsg && !mobileModalOpen && (
        <p className="text-[11px] text-amber-300 mt-1.5">{errorMsg}</p>
      )}

      {mobileModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#2c3342] bg-[#151820] text-slate-100 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#252b38]">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-semibold">ดาวน์โหลดและติดตั้งบนมือถือ</h3>
              </div>
              <button
                type="button"
                onClick={() => setMobileModalOpen(false)}
                className="p-1 rounded hover:bg-[#222734] text-slate-400 hover:text-white cursor-pointer"
                aria-label="ปิด"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-100 leading-relaxed">
                เซิร์ฟเวอร์นี้ไม่มี Android SDK สำหรับคอมไพล์ไฟล์ <strong>.apk</strong> โดยตรง จึงไม่สามารถสร้างไฟล์ APK ที่ติดตั้งได้ทันทีจากหน้านี้ แต่คุณเลือกได้ 2 วิธีด้านล่างครับ
              </div>

              <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 space-y-2.5">
                <div className="font-semibold text-slate-100">วิธีที่ 1: ติดตั้งเป็นแอพบนมือถือทันที (แนะนำ)</div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  ใช้งานเต็มจอเหมือนแอพจริง ไม่ต้องแปลงไฟล์ (ใช้ได้ทั้ง Android และ iPhone เมื่อเปิดผ่านลิงก์เว็บที่เผยแพร่แล้ว)
                </p>
                <PWAInstallButton />
              </div>

              <div className="rounded-lg border border-[#252b38] bg-[#10131a] p-4 space-y-2.5">
                <div className="font-semibold text-slate-100">วิธีที่ 2: ดาวน์โหลดชุดสร้างไฟล์ .apk (Android Studio / Capacitor)</div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  ได้ไฟล์ <strong>.zip</strong> ที่รวมตัวแอพ, ไฟล์ตั้งค่า Capacitor และคู่มือภาษาไทยสำหรับนำไป build เป็นไฟล์ <strong>.apk</strong> จริงบนคอมของคุณ
                </p>
                <button
                  type="button"
                  disabled={downloadingKit}
                  onClick={() =>
                    triggerApiZipDownload(
                      '/api/download/mobile-apk-kit',
                      'KoraBox-Studio-Android-APK-Kit.zip',
                      setDownloadingKit
                    )
                  }
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  {downloadingKit ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {downloadingKit
                      ? 'กำลังแพ็กชุดสร้าง APK...'
                      : 'ดาวน์โหลดชุดสร้าง APK (.zip)'}
                  </span>
                </button>
              </div>

              {errorMsg && (
                <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
                  {errorMsg}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
