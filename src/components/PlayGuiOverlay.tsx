import { useEffect, useState } from 'react';
import type { GuiElement } from '../engine/types.ts';
import { computeGuiPositionStyle } from './GuiDesigner.tsx';

interface PlayGuiOverlayProps {
  guis: GuiElement[];
  onAction: (el: GuiElement, inputValue?: string) => void;
}

export function PlayGuiOverlay({ guis, onAction }: PlayGuiOverlayProps) {
  const [hiddenOverride, setHiddenOverride] = useState<Record<string, boolean>>({});
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [inputValues, setInputValues] = useState<Record<string, string>>({});

  useEffect(() => {
    setHiddenOverride({});
  }, [guis]);

  if (!guis || guis.length === 0) return null;

  const sorted = [...guis].sort((a, b) => (a.zIndex ?? 10) - (b.zIndex ?? 10));

  const handlePress = (el: GuiElement) => {
    if (el.actionType === 'toggle_gui' && el.actionTargetGuiId) {
      const targetId = el.actionTargetGuiId;
      setHiddenOverride((prev) => {
        const target = guis.find((g) => g.id === targetId);
        const currentlyVisible = targetId in prev ? !prev[targetId] : target?.visible !== false;
        return { ...prev, [targetId]: currentlyVisible };
      });
    }
    onAction(el, inputValues[el.id]);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
      {sorted.map((el) => {
        if (el.showInPlay === false) return null;
        const overriddenHidden = el.id in hiddenOverride ? hiddenOverride[el.id] : !el.visible;
        if (overriddenHidden) return null;

        const isHovered = hoveredId === el.id && el.type === 'button';
        const style = computeGuiPositionStyle(el);
        if (isHovered && el.hoverColor) {
          style.backgroundColor = el.hoverColor;
          style.backgroundImage = undefined;
        }

        const justifyClass =
          el.textAlign === 'left'
            ? 'justify-start'
            : el.textAlign === 'right'
            ? 'justify-end'
            : 'justify-center';

        if (el.type === 'button') {
          return (
            <button
              key={el.id}
              type="button"
              style={style}
              onMouseEnter={() => setHoveredId(el.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => handlePress(el)}
              className={`pointer-events-auto flex items-center ${justifyClass} cursor-pointer transition-transform active:scale-95`}
            >
              <span className="truncate">{el.text ?? ''}</span>
            </button>
          );
        }

        if (el.type === 'input') {
          return (
            <input
              key={el.id}
              type="text"
              style={style}
              value={inputValues[el.id] ?? el.text ?? ''}
              placeholder={el.placeholder || ''}
              onChange={(e) => setInputValues((prev) => ({ ...prev, [el.id]: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  onAction(el, inputValues[el.id] ?? el.text ?? '');
                }
              }}
              className="pointer-events-auto outline-none focus:ring-2 focus:ring-sky-400"
            />
          );
        }

        if (el.type === 'progressbar') {
          const pct = Math.max(0, Math.min(100, el.progressValue ?? 65));
          return (
            <div
              key={el.id}
              style={style}
              className={`pointer-events-none flex items-center ${justifyClass} overflow-hidden`}
            >
              <div
                className="absolute inset-y-0 left-0 transition-all"
                style={{ width: `${pct}%`, backgroundColor: el.progressColor || '#22c55e' }}
              />
              <span className="relative z-10 truncate px-1">{el.text || `${pct}%`}</span>
            </div>
          );
        }

        if (el.type === 'image') {
          return (
            <div key={el.id} style={style} className="pointer-events-none overflow-hidden">
              {el.imageUrl && (
                <img
                  src={el.imageUrl}
                  alt={el.name}
                  className="w-full h-full object-cover rounded-[inherit]"
                />
              )}
            </div>
          );
        }

        return (
          <div
            key={el.id}
            style={style}
            className={`pointer-events-none flex items-center ${justifyClass}`}
          >
            <span className="truncate">{el.text ?? ''}</span>
          </div>
        );
      })}
    </div>
  );
}
