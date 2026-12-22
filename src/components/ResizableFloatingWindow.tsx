import React, { useState, useRef, useEffect } from 'react';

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
  const [pos, setPos] = useState({ x: initialX, y: initialY });
  const [size, setSize] = useState({ width: initialWidth, height: initialHeight });
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const resizeStartRef = useRef<{ w: number; h: number; x: number; y: number }>({ w: 0, h: 0, x: 0, y: 0 });

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        const dx = e.clientX - dragStartRef.current.x;
        const dy = e.clientY - dragStartRef.current.y;
        setPos((p) => ({
          x: Math.max(0, Math.min(window.innerWidth - 100, p.x + dx)),
          y: Math.max(0, Math.min(window.innerHeight - 80, p.y + dy)),
        }));
        dragStartRef.current = { x: e.clientX, y: e.clientY };
      } else if (isResizing) {
        const dw = e.clientX - resizeStartRef.current.x;
        const dh = e.clientY - resizeStartRef.current.y;
        setSize({
          width: Math.max(320, resizeStartRef.current.w + dw),
          height: Math.max(240, resizeStartRef.current.h + dh),
        });
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing(false);
    };

    if (isDragging || isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, isResizing]);

  return (
    <div
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        width: `${size.width}px`,
        height: `${size.height}px`,
      }}
      className="fixed z-50 bg-[#14171d] border border-[#2c3342] rounded-xl shadow-2xl flex flex-col overflow-hidden text-slate-100 animate-in fade-in zoom-in-95 duration-150"
    >
      {/* Draggable Header */}
      <div
        onMouseDown={(e) => {
          setIsDragging(true);
          dragStartRef.current = { x: e.clientX, y: e.clientY };
        }}
        className="h-9 shrink-0 bg-[#1a1e26] border-b border-[#2c3342] px-3 flex items-center justify-between cursor-move select-none"
      >
        <div className="flex items-center space-x-2 text-xs font-semibold text-slate-200 truncate">
          {icon && <span className="text-sky-400">{icon}</span>}
          <span className="truncate">{title}</span>
        </div>
        <div className="flex items-center space-x-1">
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded hover:bg-[#252b36] transition-colors"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-hidden flex flex-col relative">{children}</div>

      {/* Resizable Corner Handle */}
      <div
        onMouseDown={(e) => {
          e.stopPropagation();
          setIsResizing(true);
          resizeStartRef.current = { w: size.width, h: size.height, x: e.clientX, y: e.clientY };
        }}
        className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize z-20 flex items-end justify-end p-0.5 text-slate-500 hover:text-slate-300 select-none"
        title="Resize window"
      >
        <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
          <path d="M9 1L1 9M9 5L5 9M9 8L8 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
};
