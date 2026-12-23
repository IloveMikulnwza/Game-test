import React, { useCallback, useEffect, useRef, useState } from 'react';

interface ResizableFloatingWindowProps {
  title: string;
  icon?: React.ReactNode;
  initialWidth?: number;
  initialHeight?: number;
  initialX?: number;
  initialY?: number;
  onClose: () => void;
  children: React.ReactNode;
}

function getViewportBounds() {
  if (typeof window === 'undefined') return { vw: 1280, vh: 720 };
  const vv = window.visualViewport;
  return {
    vw: Math.round(vv?.width || window.innerWidth),
    vh: Math.round(vv?.height || window.innerHeight),
  };
}

function clampRect(
  x: number,
  y: number,
  w: number,
  h: number,
  vw: number,
  vh: number
) {
  const padX = vw < 640 ? 6 : 12;
  const padTop = vh < 500 ? 6 : 42;
  const padBottom = 8;
  const maxW = Math.max(240, vw - padX * 2);
  const maxH = Math.max(180, vh - padTop - padBottom);
  const cw = Math.max(Math.min(280, maxW), Math.min(w, maxW));
  const ch = Math.max(Math.min(200, maxH), Math.min(h, maxH));
  const cx = Math.max(padX, Math.min(x, vw - cw - padX));
  const cy = Math.max(padTop, Math.min(y, vh - ch - padBottom));
  return { x: cx, y: cy, width: cw, height: ch };
}

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

export const ResizableFloatingWindow: React.FC<ResizableFloatingWindowProps> = ({
  title,
  icon,
  initialWidth = 640,
  initialHeight = 480,
  initialX = 100,
  initialY = 80,
  onClose,
  children,
}) => {
  const [rect, setRect] = useState(() => {
    const { vw, vh } = getViewportBounds();
    return clampRect(initialX, initialY, initialWidth, initialHeight, vw, vh);
  });
  const [maximized, setMaximized] = useState(() => {
    const { vw, vh } = getViewportBounds();
    return vw < 640 || vh < 460;
  });
  const savedRectRef = useRef(rect);
  const [isDragging, setIsDragging] = useState(false);
  const [resizeDir, setResizeDir] = useState<ResizeDir | null>(null);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const resizeStartRef = useRef<{
    x: number;
    y: number;
    rectX: number;
    rectY: number;
    w: number;
    h: number;
  }>({ x: 0, y: 0, rectX: 0, rectY: 0, w: 0, h: 0 });

  // Always auto-fit / clamp inside viewport when screen resizes or rotates (portrait <-> landscape)
  const syncToViewport = useCallback(() => {
    const { vw, vh } = getViewportBounds();
    setRect((prev) => clampRect(prev.x, prev.y, prev.width, prev.height, vw, vh));
    savedRectRef.current = clampRect(
      savedRectRef.current.x,
      savedRectRef.current.y,
      savedRectRef.current.width,
      savedRectRef.current.height,
      vw,
      vh
    );
  }, []);

  useEffect(() => {
    window.addEventListener('resize', syncToViewport);
    window.addEventListener('orientationchange', syncToViewport);
    window.visualViewport?.addEventListener('resize', syncToViewport);
    return () => {
      window.removeEventListener('resize', syncToViewport);
      window.removeEventListener('orientationchange', syncToViewport);
      window.visualViewport?.removeEventListener('resize', syncToViewport);
    };
  }, [syncToViewport]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const { vw, vh } = getViewportBounds();
      if (isDragging && !maximized) {
        const dx = e.clientX - dragStartRef.current.x;
        const dy = e.clientY - dragStartRef.current.y;
        setRect((p) => clampRect(p.x + dx, p.y + dy, p.width, p.height, vw, vh));
        dragStartRef.current = { x: e.clientX, y: e.clientY };
      } else if (resizeDir && !maximized) {
        const s = resizeStartRef.current;
        const dx = e.clientX - s.x;
        const dy = e.clientY - s.y;
        const minW = Math.min(280, Math.max(220, vw - 24));
        const minH = Math.min(200, Math.max(160, vh - 56));

        let nx = s.rectX;
        let ny = s.rectY;
        let nw = s.w;
        let nh = s.h;

        if (resizeDir.includes('e')) {
          nw = Math.max(minW, s.w + dx);
        }
        if (resizeDir.includes('s')) {
          nh = Math.max(minH, s.h + dy);
        }
        if (resizeDir.includes('w')) {
          const rightEdge = s.rectX + s.w;
          nw = Math.max(minW, s.w - dx);
          nx = rightEdge - nw;
        }
        if (resizeDir.includes('n')) {
          const bottomEdge = s.rectY + s.h;
          nh = Math.max(minH, s.h - dy);
          ny = bottomEdge - nh;
        }

        setRect(clampRect(nx, ny, nw, nh, vw, vh));
      }
    };

    const handlePointerUp = () => {
      setIsDragging(false);
      setResizeDir(null);
    };

    if (isDragging || resizeDir) {
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerUp);
    }
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isDragging, resizeDir, maximized]);

  const startResize = (dir: ResizeDir) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if synthetic event
    }
    setResizeDir(dir);
    resizeStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      rectX: rect.x,
      rectY: rect.y,
      w: rect.width,
      h: rect.height,
    };
  };

  const toggleMaximize = () => {
    if (!maximized) {
      savedRectRef.current = rect;
      setMaximized(true);
    } else {
      const { vw, vh } = getViewportBounds();
      setRect(
        clampRect(
          savedRectRef.current.x,
          savedRectRef.current.y,
          savedRectRef.current.width,
          savedRectRef.current.height,
          vw,
          vh
        )
      );
      setMaximized(false);
    }
  };

  return (
    <div
      style={
        maximized
          ? {
              left: 'max(4px, env(safe-area-inset-left, 0px))',
              right: 'max(4px, env(safe-area-inset-right, 0px))',
              top: 'max(4px, env(safe-area-inset-top, 0px))',
              bottom: 'max(4px, env(safe-area-inset-bottom, 0px))',
            }
          : {
              left: `${rect.x}px`,
              top: `${rect.y}px`,
              width: `${rect.width}px`,
              height: `${rect.height}px`,
            }
      }
      className={`fixed z-50 bg-[#14171d] border rounded-xl shadow-2xl flex flex-col overflow-hidden text-slate-100 ${
        resizeDir ? 'border-sky-500/70' : 'border-[#2c3342]'
      }`}
    >
      {/* Draggable Header */}
      <div
        onPointerDown={(e) => {
          if (maximized || (e.target as HTMLElement).closest('button')) return;
          setIsDragging(true);
          dragStartRef.current = { x: e.clientX, y: e.clientY };
        }}
        onDoubleClick={toggleMaximize}
        className={`h-9 shrink-0 bg-[#1a1e26] border-b border-[#2c3342] px-3 flex items-center justify-between select-none touch-none ${
          maximized ? '' : 'cursor-move'
        }`}
      >
        <div className="flex items-center space-x-2 text-xs font-semibold text-slate-200 truncate min-w-0">
          {icon && <span className="text-sky-400 shrink-0">{icon}</span>}
          <span className="truncate">{title}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              toggleMaximize();
            }}
            className="px-1.5 py-0.5 text-slate-400 hover:text-white rounded hover:bg-[#252b36] transition-colors cursor-pointer text-[11px]"
            aria-label={maximized ? 'ย่อขนาดหน้าต่าง' : 'ขยายเต็มจอ'}
            title={maximized ? 'คืนขนาดเดิม' : 'ขยายพอดีจอ'}
          >
            {maximized ? '❐' : '□'}
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="px-1.5 py-0.5 text-slate-400 hover:text-white rounded hover:bg-[#252b36] transition-colors cursor-pointer"
            aria-label="ปิดหน้าต่าง"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col relative">{children}</div>

      {/* 8-Direction Edge & Corner Resize Handles */}
      {!maximized && (
        <>
          {/* Edges */}
          <div
            onPointerDown={startResize('n')}
            className="absolute top-0 left-3 right-3 h-1.5 cursor-n-resize z-30 hover:bg-sky-500/35 transition-colors touch-none"
            title="ลากขอบบนเพื่อปรับขนาด"
          />
          <div
            onPointerDown={startResize('s')}
            className="absolute bottom-0 left-3 right-3 h-1.5 cursor-s-resize z-30 hover:bg-sky-500/35 transition-colors touch-none"
            title="ลากขอบล่างเพื่อปรับขนาด"
          />
          <div
            onPointerDown={startResize('w')}
            className="absolute top-3 bottom-3 left-0 w-1.5 cursor-w-resize z-30 hover:bg-sky-500/35 transition-colors touch-none"
            title="ลากขอบซ้ายเพื่อปรับขนาด"
          />
          <div
            onPointerDown={startResize('e')}
            className="absolute top-3 bottom-3 right-0 w-1.5 cursor-e-resize z-30 hover:bg-sky-500/35 transition-colors touch-none"
            title="ลากขอบขวาเพื่อปรับขนาด"
          />

          {/* Corners */}
          <div
            onPointerDown={startResize('nw')}
            className="absolute top-0 left-0 w-3.5 h-3.5 cursor-nw-resize z-40 hover:bg-sky-500/40 rounded-tl-xl transition-colors touch-none"
            title="ลากมุมซ้ายบนเพื่อปรับขนาด"
          />
          <div
            onPointerDown={startResize('ne')}
            className="absolute top-0 right-0 w-3.5 h-3.5 cursor-ne-resize z-40 hover:bg-sky-500/40 rounded-tr-xl transition-colors touch-none"
            title="ลากมุมขวาบนเพื่อปรับขนาด"
          />
          <div
            onPointerDown={startResize('sw')}
            className="absolute bottom-0 left-0 w-3.5 h-3.5 cursor-sw-resize z-40 hover:bg-sky-500/40 rounded-bl-xl transition-colors touch-none"
            title="ลากมุมซ้ายล่างเพื่อปรับขนาด"
          />
          <div
            onPointerDown={startResize('se')}
            className="absolute bottom-0 right-0 w-5 h-5 cursor-se-resize z-40 flex items-end justify-end p-0.5 text-slate-500 hover:text-sky-300 select-none touch-none"
            title="ลากมุมขวาล่างเพื่อปรับขนาด"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
              <path
                d="M9 1L1 9M9 5L5 9M9 8L8 9"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </>
      )}
    </div>
  );
};
