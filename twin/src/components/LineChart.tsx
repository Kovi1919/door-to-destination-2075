import { useMemo, useRef, useState } from 'react';
import type { TelemetryRecord } from '../types';
import { findIndex } from '../app/playback';

export interface Series {
  key: string;
  label: string;
  color: string;
  get: (r: TelemetryRecord) => number;
}

interface Props {
  id: string;
  title: string;
  unit: string;
  series: Series[];
  records: TelemetryRecord[];
  t: number;
  totalT: number;
  onScrub: (t: number) => void;
  fmt?: (v: number) => string;
  yMinZero?: boolean;
}

const W = 600;
const H = 170;
const M = { l: 48, r: 10, t: 10, b: 24 };

function niceTicks(lo: number, hi: number, n = 3): number[] {
  if (hi - lo < 1e-9) return [lo];
  const raw = (hi - lo) / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}

export function fmtTime(s: number): string {
  if (s >= 3600) return `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
  if (s >= 60) return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  return `${s.toFixed(0)}s`;
}

export function LineChart({ id, title, unit, series, records, t, totalT, onScrub, fmt = (v) => v.toFixed(1), yMinZero = true }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const dragging = useRef(false);

  const { paths, yLo, yHi, ticks } = useMemo(() => {
    const step = Math.max(1, Math.floor(records.length / 700));
    const pts: TelemetryRecord[] = [];
    for (let i = 0; i < records.length; i += step) pts.push(records[i]);
    if (pts[pts.length - 1] !== records[records.length - 1]) pts.push(records[records.length - 1]);
    let lo = yMinZero ? 0 : Infinity;
    let hi = -Infinity;
    for (const s of series)
      for (const r of records) {
        const v = s.get(r);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    if (!Number.isFinite(hi) || hi - lo < 1e-6) hi = lo + 1;
    const pad = (hi - lo) * 0.06;
    hi += pad;
    if (lo < 0) lo -= pad;
    const tt = Math.max(1, totalT);
    const x = (time: number) => M.l + (time / tt) * (W - M.l - M.r);
    const y = (v: number) => M.t + (1 - (v - lo) / (hi - lo)) * (H - M.t - M.b);
    const paths = series.map((s) => pts.map((r, i) => `${i ? 'L' : 'M'}${x(r.timeS).toFixed(1)},${y(s.get(r)).toFixed(1)}`).join(''));
    return { paths, yLo: lo, yHi: hi, ticks: niceTicks(lo, hi) };
  }, [records, series, totalT, yMinZero]);

  const tt = Math.max(1, totalT);
  const xOf = (time: number) => M.l + (time / tt) * (W - M.l - M.r);
  const yOf = (v: number) => M.t + (1 - (v - yLo) / (yHi - yLo)) * (H - M.t - M.b);
  const timeAt = (clientX: number) => {
    const rect = svgRef.current!.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * W;
    return Math.min(tt, Math.max(0, ((px - M.l) / (W - M.l - M.r)) * tt));
  };
  const hoverRec = hover !== null ? records[findIndex(records, hover)] : null;
  const xt = niceTicks(0, tt, 4);

  return (
    <figure className="chart" aria-labelledby={`${id}-t`}>
      <figcaption>
        <span id={`${id}-t`} className="chart-title">
          {title} <span className="muted">({unit})</span>
        </span>
        {series.length > 1 && (
          <span className="legend">
            {series.map((s) => (
              <span key={s.key} className="legend-item">
                <i style={{ background: s.color }} aria-hidden="true" />
                {s.label}
              </span>
            ))}
          </span>
        )}
      </figcaption>
      <div className="chart-box">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${title} versus time. Simulated values.`}
          onPointerMove={(e) => {
            const time = timeAt(e.clientX);
            setHover(time);
            if (dragging.current) onScrub(time);
          }}
          onPointerLeave={() => {
            setHover(null);
            dragging.current = false;
          }}
          onPointerDown={(e) => {
            dragging.current = true;
            onScrub(timeAt(e.clientX));
          }}
          onPointerUp={() => (dragging.current = false)}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={M.l} x2={W - M.r} y1={yOf(v)} y2={yOf(v)} className="grid" />
              <text x={M.l - 6} y={yOf(v) + 4} className="tick" textAnchor="end">
                {fmt(v)}
              </text>
            </g>
          ))}
          {xt.map((v) => (
            <text key={v} x={xOf(v)} y={H - 6} className="tick" textAnchor="middle">
              {fmtTime(v)}
            </text>
          ))}
          {paths.map((d, i) => (
            <path key={series[i].key} d={d} fill="none" stroke={series[i].color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          ))}
          <line x1={xOf(t)} x2={xOf(t)} y1={M.t} y2={H - M.b} className="playhead" vectorEffect="non-scaling-stroke" />
          {hover !== null && <line x1={xOf(hover)} x2={xOf(hover)} y1={M.t} y2={H - M.b} className="crosshair" vectorEffect="non-scaling-stroke" />}
        </svg>
        {hoverRec && hover !== null && (
          <div className="tooltip" style={{ left: `${(xOf(hover) / W) * 100}%` }}>
            <div className="muted">t = {fmtTime(hoverRec.timeS)} · {hoverRec.mode}</div>
            {series.map((s) => (
              <div key={s.key}>
                <i style={{ background: s.color }} aria-hidden="true" /> {s.label}: <b>{fmt(s.get(hoverRec))}</b> {unit}
              </div>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}
