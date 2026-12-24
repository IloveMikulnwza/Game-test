import { useEffect, useState } from 'react';

interface NumericSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  accentClass?: string;
  displayValue?: string;
  labelClassName?: string;
  decimals?: number;
  allowOutOfRange?: boolean;
  disabled?: boolean;
  onChange: (val: number) => void;
}

/**
 * Reusable slider paired with a direct numeric input box so users can either
 * drag smoothly or type an exact value directly.
 */
export function NumericSlider({
  label,
  value,
  min,
  max,
  step = 0.05,
  unit,
  accentClass = 'accent-blue-500',
  displayValue,
  labelClassName = 'text-[11px] text-slate-300',
  decimals,
  allowOutOfRange = true,
  disabled = false,
  onChange,
}: NumericSliderProps) {
  const safeVal = Number.isFinite(value) ? value : min;
  const formatNum = (n: number) => {
    if (decimals !== undefined) return Number(n.toFixed(decimals));
    if (step >= 1) return Math.round(n);
    if (step >= 0.1) return Number(n.toFixed(1));
    return Number(n.toFixed(2));
  };

  const [draft, setDraft] = useState<string>(String(formatNum(safeVal)));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(formatNum(safeVal)));
    }
  }, [safeVal, focused]);

  const commit = (raw: string) => {
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      setDraft(String(formatNum(safeVal)));
      return;
    }
    const clamped = allowOutOfRange ? parsed : Math.max(min, Math.min(max, parsed));
    onChange(clamped);
    setDraft(String(formatNum(clamped)));
  };

  const isBeyondSlider = safeVal < min || safeVal > max;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className={`${labelClassName} truncate`}>
          {label}
          {displayValue ? <span className="ml-1.5 text-slate-500 font-mono-num">({displayValue})</span> : null}
        </span>
        <div
          className={`flex items-center gap-1 shrink-0 bg-[#111317] border focus-within:border-sky-500 rounded px-1.5 py-0.5 ${
            isBeyondSlider ? 'border-amber-500/70' : 'border-[#282e3a]'
          } ${disabled ? 'opacity-45' : ''}`}
          title={allowOutOfRange ? 'พิมพ์ค่าเกินช่วงสไลเดอร์ได้อิสระ' : undefined}
        >
          <input
            type="number"
            min={allowOutOfRange ? undefined : min}
            max={allowOutOfRange ? undefined : max}
            step={step}
            value={draft}
            disabled={disabled}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              commit(draft);
            }}
            onChange={(e) => {
              setDraft(e.target.value);
              const parsed = parseFloat(e.target.value);
              if (Number.isFinite(parsed)) {
                const clamped = allowOutOfRange ? parsed : Math.max(min, Math.min(max, parsed));
                onChange(clamped);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            className="w-16 bg-transparent text-right text-[11px] font-mono-num text-slate-100 outline-none disabled:cursor-not-allowed [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            aria-label={label}
          />
          {unit && <span className="text-[10px] text-slate-500 font-mono-num">{unit}</span>}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={Math.max(min, Math.min(max, safeVal))}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
        className={`w-full cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${accentClass}`}
      />
    </div>
  );
}
