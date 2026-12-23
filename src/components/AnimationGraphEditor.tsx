import React, { useMemo, useRef, useState } from 'react';
import { evaluateAnimationEasing } from '../engine/outfitCatalog.ts';
import type { AnimationClip, AnimationEasing, AnimationKeyframe } from '../engine/types.ts';

export type GraphChannel = 'rotX' | 'rotY' | 'rotZ' | 'posX' | 'posY' | 'posZ' | 'sclY';

interface AnimationGraphEditorProps {
  clip: AnimationClip;
  boneId: string;
  boneName: string;
  currentTime: number;
  readOnly: boolean;
  onSeek: (time: number) => void;
  onUpdateKeyframes: (next: AnimationKeyframe[]) => void;
}

const CHANNEL_META: Array<{
  id: GraphChannel;
  label: string;
  color: string;
  min: number;
  max: number;
  unit: string;
  toDisplay: (v: number) => string;
}> = [
  { id: 'rotX', label: 'Rot X', color: '#f87171', min: -3.14, max: 3.14, unit: '°', toDisplay: (v) => `${Math.round((v * 180) / Math.PI)}°` },
  { id: 'rotY', label: 'Rot Y', color: '#4ade80', min: -3.14, max: 3.14, unit: '°', toDisplay: (v) => `${Math.round((v * 180) / Math.PI)}°` },
  { id: 'rotZ', label: 'Rot Z', color: '#60a5fa', min: -3.14, max: 3.14, unit: '°', toDisplay: (v) => `${Math.round((v * 180) / Math.PI)}°` },
  { id: 'posX', label: 'Pos X', color: '#fb923c', min: -2, max: 2, unit: '', toDisplay: (v) => v.toFixed(2) },
  { id: 'posY', label: 'Pos Y', color: '#facc15', min: -2, max: 2, unit: '', toDisplay: (v) => v.toFixed(2) },
  { id: 'posZ', label: 'Pos Z', color: '#c084fc', min: -2, max: 2, unit: '', toDisplay: (v) => v.toFixed(2) },
  { id: 'sclY', label: 'Scale', color: '#22d3ee', min: 0.2, max: 2.5, unit: '×', toDisplay: (v) => `${v.toFixed(2)}×` },
];

const CURVE_PRESETS: Array<{ id: AnimationEasing; label: string; bezier?: [number, number, number, number] }> = [
  { id: 'linear', label: 'Linear' },
  { id: 'easeInOut', label: 'Smooth' },
  { id: 'easeIn', label: 'In' },
  { id: 'easeOut', label: 'Out' },
  { id: 'constant', label: 'Step' },
  { id: 'back', label: 'Back' },
  { id: 'elastic', label: 'Elastic' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'bezier', label: 'Bezier', bezier: [0.34, 1.4, 0.64, 1] },
];

function getChannelValue(kf: AnimationKeyframe, ch: GraphChannel): number {
  switch (ch) {
    case 'rotX':
      return kf.rotation[0];
    case 'rotY':
      return kf.rotation[1];
    case 'rotZ':
      return kf.rotation[2];
    case 'posX':
      return kf.positionOffset?.[0] ?? 0;
    case 'posY':
      return kf.positionOffset?.[1] ?? 0;
    case 'posZ':
      return kf.positionOffset?.[2] ?? 0;
    case 'sclY':
      return kf.scale?.[1] ?? 1;
  }
}

function setChannelValue(kf: AnimationKeyframe, ch: GraphChannel, val: number): AnimationKeyframe {
  const clean = Number(val.toFixed(3));
  switch (ch) {
    case 'rotX':
      return { ...kf, rotation: [clean, kf.rotation[1], kf.rotation[2]] };
    case 'rotY':
      return { ...kf, rotation: [kf.rotation[0], clean, kf.rotation[2]] };
    case 'rotZ':
      return { ...kf, rotation: [kf.rotation[0], kf.rotation[1], clean] };
    case 'posX': {
      const p = kf.positionOffset || [0, 0, 0];
      return { ...kf, positionOffset: [clean, p[1], p[2]] };
    }
    case 'posY': {
      const p = kf.positionOffset || [0, 0, 0];
      return { ...kf, positionOffset: [p[0], clean, p[2]] };
    }
    case 'posZ': {
      const p = kf.positionOffset || [0, 0, 0];
      return { ...kf, positionOffset: [p[0], p[1], clean] };
    }
    case 'sclY':
      return { ...kf, scale: [clean, clean, clean] };
  }
}

type DragTarget =
  | { type: 'playhead' }
  | { type: 'key'; origIndex: number }
  | { type: 'handle'; origIndex: number; which: 1 | 2; prevTime: number; prevVal: number; nextTime: number; nextVal: number };

export function AnimationGraphEditor({
  clip,
  boneId,
  boneName,
  currentTime,
  readOnly,
  onSeek,
  onUpdateKeyframes,
}: AnimationGraphEditorProps) {
  const [channel, setChannel] = useState<GraphChannel>('rotX');
  const [selectedSegIdx, setSelectedSegIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragTarget | null>(null);

  const meta = CHANNEL_META.find((m) => m.id === channel) || CHANNEL_META[0];
  const duration = Math.max(0.2, clip.duration || 1.5);

  // Build sorted list of keyframes for this bone with their original indices in clip.keyframes
  const boneEntries = useMemo(() => {
    const out: Array<{ kf: AnimationKeyframe; origIndex: number }> = [];
    clip.keyframes.forEach((kf, idx) => {
      if (kf.boneId === boneId) out.push({ kf, origIndex: idx });
    });
    out.sort((a, b) => a.kf.time - b.kf.time);
    return out;
  }, [clip.keyframes, boneId]);

  // Dynamic Y bounds so overshoot/custom curves always remain readable
  const { minVal, maxVal } = useMemo(() => {
    let lo = meta.min;
    let hi = meta.max;
    for (const e of boneEntries) {
      const v = getChannelValue(e.kf, channel);
      if (v < lo) lo = v - 0.3;
      if (v > hi) hi = v + 0.3;
    }
    return { minVal: lo, maxVal: hi };
  }, [boneEntries, channel, meta.min, meta.max]);

  const W = 680;
  const H = 136;
  const PAD_L = 38;
  const PAD_R = 14;
  const PAD_T = 12;
  const PAD_B = 18;
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;

  const toX = (t: number) => PAD_L + (Math.max(0, Math.min(duration, t)) / duration) * innerW;
  const toY = (v: number) => PAD_T + (1 - (v - minVal) / Math.max(0.001, maxVal - minVal)) * innerH;
  const fromX = (sx: number) => Math.max(0, Math.min(duration, ((sx - PAD_L) / innerW) * duration));
  const fromY = (sy: number) => minVal + (1 - (sy - PAD_T) / innerH) * (maxVal - minVal);

  // Pick active segment (right-side keyframe index in boneEntries) for Bezier tangent handles
  const activeEntryIdx = useMemo(() => {
    if (boneEntries.length < 2) return -1;
    if (selectedSegIdx !== null && selectedSegIdx > 0 && selectedSegIdx < boneEntries.length) {
      return selectedSegIdx;
    }
    // Default to the segment containing the playhead
    for (let i = 1; i < boneEntries.length; i += 1) {
      if (currentTime <= boneEntries[i].kf.time + 0.01) return i;
    }
    return boneEntries.length - 1;
  }, [boneEntries, selectedSegIdx, currentTime]);

  const activeEntry = activeEntryIdx > 0 ? boneEntries[activeEntryIdx] : null;
  const activePrev = activeEntryIdx > 0 ? boneEntries[activeEntryIdx - 1] : null;

  // Build SVG path for full evaluated curve across clip
  const curvePath = useMemo(() => {
    if (boneEntries.length === 0) return '';
    if (boneEntries.length === 1) {
      const y = toY(getChannelValue(boneEntries[0].kf, channel));
      return `M ${PAD_L} ${y.toFixed(1)} L ${W - PAD_R} ${y.toFixed(1)}`;
    }
    const pts: string[] = [];
    const first = boneEntries[0].kf;
    const last = boneEntries[boneEntries.length - 1].kf;
    const firstY = toY(getChannelValue(first, channel));
    if (first.time > 0) {
      pts.push(`M ${PAD_L} ${firstY.toFixed(1)}`);
      pts.push(`L ${toX(first.time).toFixed(1)} ${firstY.toFixed(1)}`);
    } else {
      pts.push(`M ${toX(first.time).toFixed(1)} ${firstY.toFixed(1)}`);
    }
    for (let i = 1; i < boneEntries.length; i += 1) {
      const a = boneEntries[i - 1].kf;
      const b = boneEntries[i].kf;
      const va = getChannelValue(a, channel);
      const vb = getChannelValue(b, channel);
      const span = b.time - a.time;
      const steps = b.easing === 'constant' ? 2 : 24;
      const ease = b.easing || a.easing || 'linear';
      const bez = b.bezier || a.bezier;
      if (ease === 'constant') {
        pts.push(`L ${toX(b.time).toFixed(1)} ${toY(va).toFixed(1)}`);
        pts.push(`L ${toX(b.time).toFixed(1)} ${toY(vb).toFixed(1)}`);
      } else {
        for (let s = 1; s <= steps; s += 1) {
          const u = s / steps;
          const alpha = evaluateAnimationEasing(u, ease, bez);
          const v = va + (vb - va) * alpha;
          const t = a.time + span * u;
          pts.push(`L ${toX(t).toFixed(1)} ${toY(v).toFixed(1)}`);
        }
      }
    }
    if (last.time < duration) {
      pts.push(`L ${W - PAD_R} ${toY(getChannelValue(last, channel)).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [boneEntries, channel, duration, minVal, maxVal]);

  const getSvgCoords = (ev: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / Math.max(1, rect.width)) * W,
      y: ((ev.clientY - rect.top) / Math.max(1, rect.height)) * H,
    };
  };

  const handlePointerMove = (ev: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const { x, y } = getSvgCoords(ev);
    if (drag.type === 'playhead') {
      onSeek(Number(fromX(x).toFixed(2)));
      return;
    }
    if (readOnly) return;
    if (drag.type === 'key') {
      const nextTime = Number(fromX(x).toFixed(2));
      const nextVal = Math.max(meta.min - 0.8, Math.min(meta.max + 0.8, fromY(y)));
      const nextKfs = [...clip.keyframes];
      const existing = nextKfs[drag.origIndex];
      if (!existing) return;
      nextKfs[drag.origIndex] = setChannelValue({ ...existing, time: nextTime }, channel, nextVal);
      onUpdateKeyframes(nextKfs);
      onSeek(nextTime);
      return;
    }
    if (drag.type === 'handle') {
      const span = Math.max(0.001, drag.nextTime - drag.prevTime);
      const valSpan = drag.nextVal - drag.prevVal;
      const nx = Math.max(0, Math.min(1, (fromX(x) - drag.prevTime) / span));
      const ny =
        Math.abs(valSpan) > 0.01
          ? Math.max(-1.2, Math.min(2.2, (fromY(y) - drag.prevVal) / valSpan))
          : 0.5;
      const nextKfs = [...clip.keyframes];
      const existing = nextKfs[drag.origIndex];
      if (!existing) return;
      const cur: [number, number, number, number] = existing.bezier ? [...existing.bezier] : [0.42, 0, 0.58, 1];
      if (drag.which === 1) {
        cur[0] = Number(nx.toFixed(2));
        cur[1] = Number(ny.toFixed(2));
      } else {
        cur[2] = Number(nx.toFixed(2));
        cur[3] = Number(ny.toFixed(2));
      }
      nextKfs[drag.origIndex] = { ...existing, easing: 'bezier', bezier: cur };
      onUpdateKeyframes(nextKfs);
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const applyCurvePreset = (easing: AnimationEasing, bezier?: [number, number, number, number]) => {
    if (readOnly || !activeEntry) return;
    const nextKfs = [...clip.keyframes];
    const target = nextKfs[activeEntry.origIndex];
    if (!target) return;
    nextKfs[activeEntry.origIndex] = {
      ...target,
      easing,
      ...(easing === 'bezier' ? { bezier: bezier || target.bezier || [0.42, 0, 0.58, 1] } : {}),
    };
    onUpdateKeyframes(nextKfs);
  };

  const activeBezier: [number, number, number, number] =
    activeEntry?.kf.bezier ||
    (activeEntry?.kf.easing === 'easeIn'
      ? [0.42, 0, 1, 1]
      : activeEntry?.kf.easing === 'easeOut'
      ? [0, 0, 0.58, 1]
      : activeEntry?.kf.easing === 'easeInOut'
      ? [0.42, 0, 0.58, 1]
      : activeEntry?.kf.easing === 'back'
      ? [0.34, 1.45, 0.64, 1]
      : [0.33, 0.33, 0.67, 0.67]);

  const showHandles = !readOnly && activeEntry && activePrev && boneEntries.length >= 2;
  const h1 = showHandles
    ? {
        x: toX(activePrev.kf.time + (activeEntry.kf.time - activePrev.kf.time) * activeBezier[0]),
        y: toY(
          getChannelValue(activePrev.kf, channel) +
            (getChannelValue(activeEntry.kf, channel) - getChannelValue(activePrev.kf, channel)) *
              activeBezier[1]
        ),
      }
    : null;
  const h2 = showHandles
    ? {
        x: toX(activePrev.kf.time + (activeEntry.kf.time - activePrev.kf.time) * activeBezier[2]),
        y: toY(
          getChannelValue(activePrev.kf, channel) +
            (getChannelValue(activeEntry.kf, channel) - getChannelValue(activePrev.kf, channel)) *
              activeBezier[3]
        ),
      }
    : null;

  const midVal = (minVal + maxVal) / 2;
  const zeroY = toY(channel === 'sclY' ? 1 : 0);

  return (
    <div className="flex flex-col gap-1.5 rounded border border-[#242a37] bg-[#0c0f15] p-1.5">
      {/* Top Row: Channel Tabs + Curve Preset Chips */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-slate-400 mr-0.5 font-medium truncate max-w-[80px]">{boneName}:</span>
          {CHANNEL_META.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setChannel(ch.id)}
              className={`rounded px-1.5 py-0.5 font-mono cursor-pointer transition-colors ${
                channel === ch.id
                  ? 'bg-[#1e2636] text-white border border-slate-500/60'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <span className="inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle" style={{ backgroundColor: ch.color }} />
              {ch.label}
            </button>
          ))}
        </div>
        {!readOnly && activeEntry && (
          <div className="flex flex-wrap items-center gap-0.5">
            {CURVE_PRESETS.map((p) => {
              const active = (activeEntry.kf.easing || 'linear') === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyCurvePreset(p.id, p.bezier)}
                  className={`rounded px-1.5 py-0.5 text-[9px] cursor-pointer ${
                    active
                      ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                      : 'bg-[#161b26] text-slate-400 hover:text-white border border-[#242a37]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* SVG Graph Canvas */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[126px] select-none touch-none rounded bg-[#090c12] border border-[#1a202c]"
        onPointerDown={(ev) => {
          if (ev.target === ev.currentTarget || (ev.target as SVGElement).dataset.bg === '1') {
            const { x } = getSvgCoords(ev);
            dragRef.current = { type: 'playhead' };
            ev.currentTarget.setPointerCapture(ev.pointerId);
            onSeek(Number(fromX(x).toFixed(2)));
          }
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <rect data-bg="1" x={PAD_L} y={PAD_T} width={innerW} height={innerH} fill="transparent" />

        {/* Horizontal grid lines */}
        {[minVal, midVal, maxVal].map((gv, i) => (
          <g key={i}>
            <line
              data-bg="1"
              x1={PAD_L}
              y1={toY(gv)}
              x2={W - PAD_R}
              y2={toY(gv)}
              stroke="#1e2533"
              strokeWidth={1}
              strokeDasharray={i === 1 ? '3 3' : undefined}
            />
            <text x={PAD_L - 4} y={toY(gv) + 3} textAnchor="end" fontSize={9} fill="#64748b" fontFamily="monospace">
              {meta.toDisplay(gv)}
            </text>
          </g>
        ))}

        {/* Zero reference line */}
        <line
          data-bg="1"
          x1={PAD_L}
          y1={zeroY}
          x2={W - PAD_R}
          y2={zeroY}
          stroke="#334155"
          strokeWidth={1}
        />

        {/* Vertical time ticks */}
        {[0, 0.25, 0.5, 0.75, 1].map((r) => {
          const tx = PAD_L + r * innerW;
          return (
            <g key={r}>
              <line data-bg="1" x1={tx} y1={PAD_T} x2={tx} y2={H - PAD_B} stroke="#1a202c" strokeWidth={1} />
              <text x={tx} y={H - 4} textAnchor="middle" fontSize={9} fill="#64748b" fontFamily="monospace">
                {(r * duration).toFixed(2)}s
              </text>
            </g>
          );
        })}

        {/* Main Curve Path */}
        {curvePath && (
          <path d={curvePath} fill="none" stroke={meta.color} strokeWidth={2.2} strokeLinejoin="round" />
        )}

        {/* Bezier Tangent Handles */}
        {showHandles && h1 && h2 && activePrev && activeEntry && (
          <g>
            <line
              x1={toX(activePrev.kf.time)}
              y1={toY(getChannelValue(activePrev.kf, channel))}
              x2={h1.x}
              y2={h1.y}
              stroke="#fbbf24"
              strokeWidth={1.2}
              strokeDasharray="2 2"
            />
            <line
              x1={toX(activeEntry.kf.time)}
              y1={toY(getChannelValue(activeEntry.kf, channel))}
              x2={h2.x}
              y2={h2.y}
              stroke="#38bdf8"
              strokeWidth={1.2}
              strokeDasharray="2 2"
            />
            <circle
              cx={h1.x}
              cy={h1.y}
              r={4.5}
              fill="#fbbf24"
              stroke="#090c12"
              strokeWidth={1.5}
              className="cursor-grab"
              onPointerDown={(ev) => {
                ev.stopPropagation();
                (ev.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(ev.pointerId);
                dragRef.current = {
                  type: 'handle',
                  origIndex: activeEntry.origIndex,
                  which: 1,
                  prevTime: activePrev.kf.time,
                  prevVal: getChannelValue(activePrev.kf, channel),
                  nextTime: activeEntry.kf.time,
                  nextVal: getChannelValue(activeEntry.kf, channel),
                };
              }}
            />
            <circle
              cx={h2.x}
              cy={h2.y}
              r={4.5}
              fill="#38bdf8"
              stroke="#090c12"
              strokeWidth={1.5}
              className="cursor-grab"
              onPointerDown={(ev) => {
                ev.stopPropagation();
                (ev.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(ev.pointerId);
                dragRef.current = {
                  type: 'handle',
                  origIndex: activeEntry.origIndex,
                  which: 2,
                  prevTime: activePrev.kf.time,
                  prevVal: getChannelValue(activePrev.kf, channel),
                  nextTime: activeEntry.kf.time,
                  nextVal: getChannelValue(activeEntry.kf, channel),
                };
              }}
            />
          </g>
        )}

        {/* Playhead */}
        <line
          x1={toX(currentTime)}
          y1={PAD_T - 2}
          x2={toX(currentTime)}
          y2={H - PAD_B}
          stroke="#f43f5e"
          strokeWidth={1.6}
          pointerEvents="none"
        />

        {/* Keyframe Value Nodes */}
        {boneEntries.map((entry, idx) => {
          const cx = toX(entry.kf.time);
          const cy = toY(getChannelValue(entry.kf, channel));
          const isSelected = idx === activeEntryIdx || Math.abs(entry.kf.time - currentTime) < 0.05;
          return (
            <g key={`${entry.origIndex}_${idx}`}>
              <circle
                cx={cx}
                cy={cy}
                r={isSelected ? 6 : 4.5}
                fill={isSelected ? '#fbbf24' : meta.color}
                stroke="#090c12"
                strokeWidth={1.5}
                className={readOnly ? 'cursor-pointer' : 'cursor-move'}
                onPointerDown={(ev) => {
                  ev.stopPropagation();
                  setSelectedSegIdx(idx > 0 ? idx : 1);
                  onSeek(entry.kf.time);
                  if (!readOnly) {
                    (ev.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(ev.pointerId);
                    dragRef.current = { type: 'key', origIndex: entry.origIndex };
                  }
                }}
              >
                <title>
                  {boneName} @ {entry.kf.time.toFixed(2)}s = {meta.toDisplay(getChannelValue(entry.kf, channel))} ({entry.kf.easing || 'linear'})
                </title>
              </circle>
            </g>
          );
        })}

        {boneEntries.length === 0 && (
          <text x={W / 2} y={H / 2} textAnchor="middle" fontSize={11} fill="#64748b">
            ยังไม่มีคีย์เฟรมสำหรับกระดูกนี้ — กด V หรือลากที่จับบนหุ่น Rig
          </text>
        )}
      </svg>

      {/* Bottom Hint Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] text-slate-400 px-0.5">
        <span>
          ลากจุดคีย์เฟรมขึ้น/ลงเพื่อปรับค่า · ซ้าย/ขวาเพื่อขยับเวลา · ลากจุด{' '}
          <span className="text-amber-300">เหลือง</span>/<span className="text-sky-300">ฟ้า</span> เพื่อดัดเส้น Bezier
        </span>
        {activeEntry && activeEntry.kf.easing === 'bezier' && activeEntry.kf.bezier && (
          <span className="font-mono text-amber-300">
            cubic-bezier({activeEntry.kf.bezier.map((n) => n.toFixed(2)).join(', ')})
          </span>
        )}
      </div>
    </div>
  );
}
