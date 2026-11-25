import { useMemo, useState } from 'react';
import type { Mode, Params, ParamKey, SimEvent, SimResult } from '../types';
import { PARAM_META } from '../data/params';
import { MODE_LABEL } from '../simulation/stateMachine';
import { fmtTime } from './LineChart';

export function modeClass(m: Mode): 'road' | 'transition' | 'maglev' | 'air' | 'fault' {
  if (m === 'MAGLEV_ACCEL' || m === 'MAGLEV_CRUISE' || m === 'MAGLEV_BRAKE') return 'maglev';
  if (m === 'ABORT' || m === 'SAFE_STOP' || m === 'MAINTENANCE' || m === 'PARACHUTE') return 'fault';
  if (m === 'VERTICAL_CLIMB' || m === 'TRANSITION' || m === 'AIR_CRUISE' || m === 'APPROACH' || m === 'LANDING') return 'air';
  if (m === 'PARKED' || m === 'ROAD_READY' || m === 'ROAD_DRIVE') return 'road';
  return 'transition';
}

const CLASS_LABEL = { road: 'Road', transition: 'Mode change', maglev: 'Maglev highway', air: 'Flight', fault: 'Fault / stop' };

/** Horizontal state timeline: one band per mode span, click to jump. */
export function StateTimeline({ result, t, onScrub }: { result: SimResult; t: number; onScrub: (t: number) => void }) {
  const spans = useMemo(() => {
    const out: { mode: Mode; t0: number; t1: number }[] = [];
    for (const r of result.records) {
      const last = out[out.length - 1];
      if (last && last.mode === r.mode) last.t1 = r.timeS;
      else {
        if (last) last.t1 = r.timeS;
        out.push({ mode: r.mode, t0: r.timeS, t1: r.timeS });
      }
    }
    return out;
  }, [result]);
  const T = Math.max(1, result.totalTimeS);
  return (
    <div className="timeline">
      <div className="timeline-strip" role="list" aria-label="State timeline">
        {spans.map((s, i) => (
          <button
            key={i}
            role="listitem"
            className={`span span-${modeClass(s.mode)}`}
            style={{ left: `${(s.t0 / T) * 100}%`, width: `max(3px, ${((s.t1 - s.t0) / T) * 100}%)` }}
            title={`${MODE_LABEL[s.mode]} ${fmtTime(s.t0)} to ${fmtTime(s.t1)}`}
            aria-label={`${MODE_LABEL[s.mode]} from ${fmtTime(s.t0)}`}
            onClick={() => onScrub(s.t0)}
          />
        ))}
        <div className="timeline-head" style={{ left: `${(t / T) * 100}%` }} aria-hidden="true" />
      </div>
      <div className="timeline-legend">
        {(['road', 'transition', 'maglev', 'air', 'fault'] as const).map((k) => (
          <span key={k} className="legend-item">
            <i className={`sw span-${k}`} aria-hidden="true" />
            {CLASS_LABEL[k]}
          </span>
        ))}
      </div>
    </div>
  );
}

const EVENT_ICON: Record<SimEvent['type'], string> = {
  transition: '→',
  refusal: '⛔',
  fault: '⚠',
  warning: '!',
  info: 'i',
  invalid: '✖',
};
const EVENT_LABEL: Record<SimEvent['type'], string> = {
  transition: 'Transition',
  refusal: 'Refused',
  fault: 'Fault',
  warning: 'Warning',
  info: 'Info',
  invalid: 'Invalid',
};

export function EventLog({ result, t, onScrub }: { result: SimResult; t: number; onScrub: (t: number) => void }) {
  const [filter, setFilter] = useState<'all' | 'issues'>('all');
  const events = result.events.filter((e) => filter === 'all' || e.type !== 'transition');
  return (
    <div className="eventlog">
      <div className="row between">
        <h3>State log and interlock messages</h3>
        <div className="seg" role="group" aria-label="Filter events">
          <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            All
          </button>
          <button aria-pressed={filter === 'issues'} onClick={() => setFilter('issues')}>
            Refusals and faults
          </button>
        </div>
      </div>
      <ol className="events">
        {events.map((e, i) => (
          <li key={i} className={`ev ev-${e.type} ${e.timeS <= t ? 'past' : 'future'}`}>
            <button className="ev-time" onClick={() => onScrub(e.timeS)} aria-label={`Jump to ${fmtTime(e.timeS)}`}>
              {fmtTime(e.timeS)}
            </button>
            <span className="ev-badge">
              <span aria-hidden="true">{EVENT_ICON[e.type]}</span> {EVENT_LABEL[e.type]}
            </span>
            <span className="ev-msg">
              {e.to && <b>{e.to}</b>} {e.message}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const ASSUMPTION_LABEL = { constant: 'Constant', brief: 'Brief', spec: 'Spec', bible: 'Bible', assumed: 'Assumed', scenario: 'Scenario' };

export function ParamEditor({
  params,
  edits,
  onChange,
  onReset,
  overrides,
}: {
  params: Params;
  edits: Partial<Params>;
  onChange: (k: ParamKey, v: number) => void;
  onReset: () => void;
  overrides?: Partial<Params>;
}) {
  const groups = Array.from(new Set(PARAM_META.map((m) => m.group)));
  return (
    <div className="params">
      <div className="row between">
        <p className="muted small">
          Every coefficient is editable within its range. Class shows where a value comes from; none is validated engineering. Edited values are marked.
        </p>
        <button onClick={onReset}>Reset all parameters</button>
      </div>
      {groups.map((g) => (
        <fieldset key={g}>
          <legend>{g}</legend>
          <div className="param-grid">
            {PARAM_META.filter((m) => m.group === g).map((m) => {
              const v = params[m.key];
              const ov = overrides?.[m.key];
              const invalid = !(v >= m.min && v <= m.max);
              return (
                <label key={m.key} className={`param ${m.key in edits ? 'edited' : ''} ${invalid ? 'invalid' : ''}`}>
                  <span className="param-label">
                    {m.label}
                    <span className={`tag tag-${m.assumption}`}>{ASSUMPTION_LABEL[m.assumption]}</span>
                  </span>
                  <span className="param-input">
                    <input
                      type="number"
                      value={Number.isFinite(v) ? v : ''}
                      min={m.min}
                      max={m.max}
                      step={m.step}
                      disabled={m.readOnly}
                      aria-invalid={invalid}
                      onChange={(e) => onChange(m.key, e.target.value === '' ? NaN : Number(e.target.value))}
                    />
                    <span className="unit">{m.unit}</span>
                  </span>
                  <span className="param-src muted">
                    {m.min} to {m.max}
                    {m.source ? ` · ${m.source}` : ''}
                    {ov !== undefined ? ` · route preset overrides to ${ov}` : ''}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
