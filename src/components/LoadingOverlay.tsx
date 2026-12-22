import { CheckCircle2, Loader2 } from 'lucide-react';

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
  cacheStatusText?: string;
}

const STAGE_ITEMS: { key: keyof LoadingStages; label: string }[] = [
  { key: 'dataVerified', label: 'ตรวจสอบข้อมูลฉากและโครงสร้างโปรเจกต์' },
  { key: 'sceneReady', label: 'เตรียมเอนจินต์ 3 มิติ วัสดุ และแสงเงา' },
  { key: 'sandboxReady', label: 'เริ่มต้นฟิสิกส์ ตัวละคร และระบบโหนด/โค้ด' },
  { key: 'chatReady', label: 'เชื่อมต่อห้องแชตเซิร์ฟเวอร์' },
];

export function LoadingOverlay({ gameName, thumbnail, stages, cacheStatusText }: LoadingOverlayProps) {
  const completedCount = STAGE_ITEMS.filter((item) => stages[item.key]).length;
  const percent = Math.round((completedCount / STAGE_ITEMS.length) * 100);

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#0d1016] text-slate-100 p-6">
      <div className="w-full max-w-md space-y-6">
        {thumbnail && (
          <div className="aspect-video w-full rounded-lg overflow-hidden border border-[#282e3a] bg-[#14171d]">
            <img
              src={thumbnail}
              alt={gameName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="space-y-1.5 text-center">
          <div className="text-xs text-blue-400 font-medium">กำลังเข้าสู่เกม</div>
          <h2 className="text-xl font-semibold text-slate-100 truncate">{gameName}</h2>
        </div>

        <div className="space-y-2">
          <div className="h-2 w-full rounded-full bg-[#1e2430] overflow-hidden">
            <div
              className="h-full bg-blue-500 transition-all duration-300 ease-out"
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] text-slate-400 font-mono-num">
            <span>{cacheStatusText || 'เตรียมระบบพร้อมเล่น'}</span>
            <span>{percent}%</span>
          </div>
        </div>

        <ul className="space-y-2 pt-2 border-t border-[#282e3a]">
          {STAGE_ITEMS.map(({ key, label }) => {
            const done = stages[key];
            return (
              <li key={key} className="flex items-center gap-2.5 text-xs">
                {done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Loader2 className="w-4 h-4 text-blue-400 animate-spin shrink-0" />
                )}
                <span className={done ? 'text-slate-200' : 'text-slate-400'}>{label}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
