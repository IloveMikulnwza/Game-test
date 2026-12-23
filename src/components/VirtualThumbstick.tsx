import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

interface VirtualThumbstickProps {
  size?: number;
  label?: string;
  onChange: (x: number, z: number) => void;
}

/**
 * Roblox-style analog drag thumbstick with isolated pointerId tracking
 * so players can walk, rotate the camera, and jump simultaneously on touchscreens.
 */
export function VirtualThumbstick({ size = 112, label, onChange }: VirtualThumbstickProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const maxRadius = Math.max(24, size * 0.36);
  const knobSize = Math.round(size * 0.42);

  const updateFromClientPos = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnob({ x: dx, y: dy });

    const nx = dx / maxRadius;
    const nz = dy / maxRadius;
    const mag = Math.hypot(nx, nz);
    if (mag < 0.12) {
      onChange(0, 0);
    } else {
      onChange(nx, nz);
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== null) return;
    e.stopPropagation();
    e.preventDefault();
    activePointerRef.current = e.pointerId;
    setActive(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientPos(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    updateFromClientPos(e.clientX, e.clientY);
  };

  const resetStick = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.stopPropagation();
    activePointerRef.current = null;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  useEffect(() => {
    const clearIfLost = () => {
      if (activePointerRef.current !== null) {
        activePointerRef.current = null;
        setActive(false);
        setKnob({ x: 0, y: 0 });
        onChange(0, 0);
      }
    };
    window.addEventListener('blur', clearIfLost);
    document.addEventListener('visibilitychange', clearIfLost);
    return () => {
      window.removeEventListener('blur', clearIfLost);
      document.removeEventListener('visibilitychange', clearIfLost);
    };
  }, [onChange]);

  return (
    <div className="flex flex-col items-center gap-1 select-none touch-none pointer-events-auto">
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={resetStick}
        onPointerCancel={resetStick}
        onLostPointerCapture={resetStick}
        style={{ width: size, height: size }}
        className={`relative rounded-full border transition-colors touch-none select-none cursor-grab active:cursor-grabbing ${
          active
            ? 'bg-[#181b22]/60 border-white/45'
            : 'bg-[#14171d]/40 border-white/25'
        }`}
        aria-label={label || 'จอยสติ๊กเดิน'}
      >
        {/* Subtle cardinal direction ticks */}
        <span className="absolute top-2 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-white/30 pointer-events-none" />
        <span className="absolute bottom-2 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-white/30 pointer-events-none" />
        <span className="absolute left-2 top-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-white/30 pointer-events-none" />
        <span className="absolute right-2 top-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-white/30 pointer-events-none" />

        {/* Draggable Thumb Knob */}
        <div
          style={{
            width: knobSize,
            height: knobSize,
            transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
          }}
          className={`absolute top-1/2 left-1/2 rounded-full border shadow-lg pointer-events-none transition-[background-color,border-color] ${
            active
              ? 'bg-white/45 border-white/80'
              : 'bg-white/25 border-white/50'
          }`}
        />
      </div>
      {label && (
        <span className="text-[10px] text-white/65 drop-shadow pointer-events-none">
          {label}
        </span>
      )}
    </div>
  );
}
