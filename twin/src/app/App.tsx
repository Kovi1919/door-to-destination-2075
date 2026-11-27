import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FaultConfig, FaultKey, ModelId, Params, ParamKey, SimResult, TelemetryRecord } from '../types';
import { DEFAULT_PARAMS, MODEL_KEYS, paramsForModel, validateParams } from '../data/params';
import { MODELS, MODEL_IDS, maxPlatoonFor } from '../data/models';
import { NO_FAULTS, ROUTES, routeById } from '../data/routes';
import { runSimulation } from '../simulation/simulator';
import { MODE_LABEL } from '../simulation/stateMachine';
import { airEnergyPerKm, airRangeKm, draftRatio, headwaySpacingM, hoverPowerW, kmhToMph, kmhToMps, laneCapacityPerH, platoonFeasible, platoonGap, safeGapM, waysideEnergyPerPodKm, roadRangeKm } from '../simulation/physics';
import { download, eventsToCSV, toCSV, toJSON } from '../simulation/export';
import { PlaybackClock, findIndex, sampleAt } from './playback';
import { demoPose, rotorStageLabel } from '../scene/rotorAnimation';
import { Scene3D, type CameraMode } from '../scene/Scene3D';
import { LineChart, fmtTime, type Series } from '../components/LineChart';
import { EventLog, ParamEditor, StateTimeline, modeClass } from '../components/Panels';

const FAULTS: { key: FaultKey; label: string; help: string; group: 'Air' | 'High-speed' }[] = [
  { key: 'rotorOut', group: 'Air', label: 'One of 8 rotors out', help: 'The arms are re-trimmed (72 % / 128 %): about 477 kW in all, worst motor about 82 kW of 100; the pod lands at the nearest pad and finishes by road.' },
  { key: 'armLost', group: 'Air', label: 'Whole arm lost', help: 'Three arms cannot be trimmed. Above 60 m: the rotors brake in 0.4 s and the whole-pod parachute fires aft and up from the tail deck. Below 60 m: descent on the remaining thrust (the weakest case).' },
  { key: 'batteryString', group: 'Air', label: 'Battery string fault', help: 'Eight strings, one per rotor: the string stops its rotor, the other seven fly the one-rotor-out trim, "land now".' },
  { key: 'hiveLinkLost', group: 'Air', label: 'Hive link lost', help: 'The pod flies its filed plan on its own sensors; other pods know its tube.' },
  { key: 'reservationCancelled', group: 'High-speed', label: 'Highway slot cancelled', help: 'Slot withdrawn before the on-ramp: the approach is refused and the pod stays in road mode.' },
  { key: 'misalignment', group: 'High-speed', label: 'Pod off-centre in the guide channel', help: 'Lateral error outside tolerance: re-centre once, then abort. The linear motor never takes a misaligned pod.' },
  { key: 'lossOfLift', group: 'High-speed', label: 'Loss of lift at cruise', help: 'Skid damage: the pod settles on its skid glide pads and brakes at the emergency rate; the wheels stay up. In the later-upgrade platoon, followers brake together.' },
  { key: 'guidewayPowerLoss', group: 'High-speed', label: 'Guideway power loss', help: 'No thrust: eddy-current braking; the passive Halbach skids keep lifting with no power; wheels down at low speed, safe stop.' },
];

const SPEEDS = [1, 5, 20, 60, 200];
const LANE_LABEL: Partial<Record<string, string>> = {
  MAGLEV_ACCEL: ' · speed-up lane',
  MERGE: ' · merging into the full-speed lane',
  MAGLEV_CRUISE: ' · full-speed lane',
  EXIT: ' · moving to the exit lane',
  MAGLEV_BRAKE: ' · exit lane',
};
const SLOW_MO_SPEED = 2;
const DEFAULT_SPEED: Record<string, number> = { csorvas: 60, airhop30: 20, trafficRequest: 20, urban: 5, mixed: 20, intercity: 60, research800: 60 };

const COLORS = {
  battery: 'var(--series-1)',
  wayside: 'var(--series-2)',
  speed: 'var(--series-3)',
  accel: 'var(--series-7)',
  altitude: 'var(--mode-air)',
};

const reducedMotion = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function App() {
  const [routeId, setRouteId] = useState('csorvas');
  const [modelId, setModelId] = useState<ModelId>('five');
  const [platoonSize, setPlatoonSize] = useState(1);
  const [edits, setEdits] = useState<Partial<Params>>({});
  const [faults, setFaults] = useState<FaultConfig>(NO_FAULTS);
  const [camera, setCamera] = useState<CameraMode>('follow');
  const [night, setNight] = useState(false);
  const [mph, setMph] = useState(false);
  const [showForces, setShowForces] = useState(true);
  const [speedIdx, setSpeedIdx] = useState(3);
  const [playing, setPlaying] = useState(!reducedMotion);
  const [uiT, setUiT] = useState(0);
  const [demoStart, setDemoStart] = useState<number | null>(null);
  const [slowMo, setSlowMo] = useState(false);
  const [, setDemoTick] = useState(0);
  // the rotor demo is visual only: re-render a few times a second so the stage readout follows it
  useEffect(() => {
    if (demoStart === null) return;
    const id = window.setInterval(() => setDemoTick((n) => n + 1), 200);
    return () => window.clearInterval(id);
  }, [demoStart]);
  const [tab, setTab] = useState<'log' | 'params' | 'assumptions'>('log');
  const clock = useRef(new PlaybackClock()).current;
  const slowRef = useRef(false);

  const route = routeById(routeId);
  const model = MODELS[modelId];
  const maxPods = maxPlatoonFor(model);
  const params = useMemo<Params>(() => ({ ...paramsForModel(DEFAULT_PARAMS, modelId), ...edits }), [modelId, edits]);
  const issues = useMemo(() => validateParams(params), [params]);

  const lastGood = useRef<{ result: SimResult; params: Params } | null>(null);
  const sim = useMemo(() => {
    if (issues.length && lastGood.current) return lastGood.current;
    const t0 = performance.now();
    const result = runSimulation({ params, route, platoonSize: Math.min(platoonSize, maxPods), faults, modelId });
    const out = { result, params, ms: performance.now() - t0 };
    lastGood.current = out;
    return out;
  }, [params, route, platoonSize, faults, modelId, maxPods, issues.length]);
  const result = sim.result;
  const effParams = { ...sim.params, ...(route.paramOverrides ?? {}) };

  // keep the playhead inside the new trace
  useEffect(() => {
    if (clock.t > result.totalTimeS) clock.t = result.totalTimeS;
    setUiT(clock.t);
  }, [result, clock]);

  // playback loop: rendering only reads the precomputed trace
  useEffect(() => {
    clock.playing = playing;
    clock.speed = SPEEDS[speedIdx];
  }, [playing, speedIdx, clock]);
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (clock.playing) {
        // slow motion while the roof rotors deploy or stow, so the mechanism can be watched
        const m = result.records[findIndex(result.records, clock.t)].mode;
        const folding = (m === 'ROTORS_OUT' || m === 'ROTORS_STOWED') && !reducedMotion;
        const speed = folding ? Math.min(clock.speed, SLOW_MO_SPEED) : clock.speed;
        if (folding !== slowRef.current) {
          slowRef.current = folding;
          setSlowMo(folding && clock.speed > SLOW_MO_SPEED);
        }
        clock.t = Math.min(result.totalTimeS, clock.t + dt * speed);
        if (clock.t >= result.totalTimeS) {
          clock.playing = false;
          setPlaying(false);
        }
      }
      if (now - lastUi > 120) {
        lastUi = now;
        setUiT((prev) => (prev !== clock.t ? clock.t : prev));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [clock, result]);

  const scrub = useCallback(
    (t: number) => {
      clock.t = Math.max(0, Math.min(result.totalTimeS, t));
      setUiT(clock.t);
    },
    [clock, result],
  );

  // read-only inspection handle for automated UI tests (does not alter simulation state)
  useEffect(() => {
    (window as unknown as { __twin?: unknown }).__twin = {
      result,
      scrub,
      pause: () => {
        clock.playing = false;
        setPlaying(false);
      },
      eventTime: (to: string) => result.events.find((e) => e.to === to)?.timeS,
    };
  }, [result, scrub]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.code === 'Space' && tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'BUTTON' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const selectRoute = (id: string) => {
    const r = routeById(id);
    setRouteId(id);
    setPlatoonSize(Math.min(r.defaultPlatoonSize, maxPods));
    setFaults(NO_FAULTS);
    setSpeedIdx(SPEEDS.indexOf(DEFAULT_SPEED[id] ?? 20));
    clock.t = 0;
    setPlaying(!reducedMotion);
  };
  const selectModel = (id: ModelId) => {
    setModelId(id);
    setEdits((e) => {
      const rest = { ...e };
      for (const k of MODEL_KEYS) delete rest[k];
      return rest;
    });
    setPlatoonSize((n) => Math.min(n, maxPlatoonFor(MODELS[id])));
  };
  const toggleFault = (k: FaultKey, enabled: boolean) => setFaults((f) => ({ ...f, [k]: { enabled } }));
  const injectNow = (k: FaultKey) => setFaults((f) => ({ ...f, [k]: { enabled: true, atTimeS: Math.round(clock.t * 100) / 100 } }));
  const restart = () => {
    clock.t = 0;
    setUiT(0);
    setPlaying(true);
  };

  const smp = sampleAt(result, uiT);
  const spd = (mps: number) => (mph ? kmhToMph(mps * 3.6) : mps * 3.6);
  const spdUnit = mph ? 'mph' : 'km/h';
  const rec = smp.rec;

  const series = useMemo(() => {
    const k = mph ? 3.6 / 1.609344 : 3.6;
    return {
      speed: [{ key: 'v', label: 'Speed', color: COLORS.speed, get: (r: TelemetryRecord) => r.speedMps * k }] as Series[],
      power: [
        { key: 'b', label: 'Onboard battery', color: COLORS.battery, get: (r: TelemetryRecord) => r.onboardPowerKW },
        { key: 'w', label: 'Wayside grid (net)', color: COLORS.wayside, get: (r: TelemetryRecord) => r.waysidePowerKW },
      ] as Series[],
      energy: [
        { key: 'b', label: 'Battery (net)', color: COLORS.battery, get: (r: TelemetryRecord) => r.batteryNetKWh },
        { key: 'w', label: 'Wayside grid', color: COLORS.wayside, get: (r: TelemetryRecord) => r.waysideGridKWh },
      ] as Series[],
      soc: [{ key: 's', label: 'SOC', color: COLORS.battery, get: (r: TelemetryRecord) => r.batterySOC * 100 }] as Series[],
      accel: [{ key: 'a', label: 'Acceleration', color: COLORS.accel, get: (r: TelemetryRecord) => r.accelMps2 / 9.80665 }] as Series[],
      altitude: [{ key: 'h', label: 'Height above ground', color: COLORS.altitude, get: (r: TelemetryRecord) => r.altitudeM }] as Series[],
    };
  }, [mph]);

  const e = result.energy;
  const guidewayKm = result.legs.filter((l) => l.kind === 'guideway' && l.fallbackAtS === undefined).reduce((a, l) => a + (l.endM - l.startM) / 1000, 0);
  const cruiseKmh = result.legs.find((l) => l.cruiseKmhUsed !== undefined)?.cruiseKmhUsed;
  const steadyPerPodKm = cruiseKmh ? waysideEnergyPerPodKm(effParams, kmhToMps(cruiseKmh), result.platoonSize) : undefined;
  const vHw = kmhToMps(cruiseKmh ?? effParams.maglevCruiseKmh);
  const soloPerPodKm = waysideEnergyPerPodKm(effParams, vHw, 1);
  const coupledPerPodKm = waysideEnergyPerPodKm(effParams, vHw, 12, { formation: 'coupled' });
  const gapInfo = safeGapM(effParams, vHw);
  const flownGap = platoonGap(effParams, vHw);
  const platoonOk = platoonFeasible(effParams, vHw);
  const roadRange = roadRangeKm(effParams, kmhToMps(130));
  const flies = !!model.air;
  const hoverKW = flies ? hoverPowerW(effParams) / 1000 : 0;
  const airPerKm = flies ? airEnergyPerKm(effParams) : 0;
  const airRange = flies ? airRangeKm(effParams) : 0;
  const hasAir = route.legs.some((l) => l.kind === 'air');
  const hasGuideway = route.legs.some((l) => l.kind === 'guideway');
  const demo = demoStart !== null && flies ? demoPose(performance.now() / 1000 - demoStart) : null;
  const rotorLabel = demo ? rotorStageLabel(demo.deploy, demo.opening) + (demo.spinning ? (demo.tilt > 0.5 ? ' · tilted for cruise' : ' · spinning, level for hover') : '') : rotorStageLabel(smp.rotorDeploy, rec.mode !== 'ROTORS_STOWED');

  const status = result.finalMode === 'PARKED' ? 'good' : 'critical';

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <h1>AERO X-75 Digital Twin · three modes</h1>
          <p className="sub">Road · air on eight retractable roof rotors · high-speed on its own built-in maglev, multi-lane highway · Door to Destination, NASA “Life in 2075” concept</p>
        </div>
        <div className="caveat" role="note">
          <span aria-hidden="true">⚠</span> SIMULATED · ASSUMPTION-DEPENDENT · NOT CERTIFIED
        </div>
        <div className="top-tools">
          <button aria-pressed={mph} onClick={() => setMph((m) => !m)} title="Toggle speed units">
            {mph ? 'mph' : 'km/h'}
          </button>
          <button aria-pressed={night} onClick={() => setNight((n) => !n)}>
            {night ? 'Night' : 'Day'}
          </button>
        </div>
      </header>

      <main className="layout">
        <section className="viewport card" aria-label="3D view and playback">
          <Scene3D result={result} clock={clock} model={model} camera={camera} night={night} showForces={showForces} alignDistM={effParams.alignDistM} demoStart={flies ? demoStart : null} />
          <div className="hud" aria-live="off">
            <div className={`hud-mode mode-${modeClass(rec.mode)}`}>
              <span className="muted">State</span>
              <b>{MODE_LABEL[rec.mode]}</b>
              <code>{rec.mode}</code>
            </div>
            <div className="hud-grid">
              <Stat label="Speed" value={spd(smp.v).toFixed(0)} unit={spdUnit} />
              <Stat label="Height" value={smp.h.toFixed(0)} unit="m" />
              <Stat label="Accel" value={(smp.a / 9.80665).toFixed(3)} unit="g" />
              <Stat label="Battery" value={rec.onboardPowerKW.toFixed(0)} unit="kW" />
              <Stat label="Wayside" value={rec.waysidePowerKW.toFixed(0)} unit="kW" />
              <Stat label="SOC" value={(rec.batterySOC * 100).toFixed(1)} unit="%" />
            </div>
            <div className="bars">
              <Bar label="Rotors out" v={smp.rotorDeploy} />
              <Bar label="Rotor tilt" v={smp.rotorTilt} />
              <Bar label="Halbach lift" v={smp.liftFraction} />
              <Bar label="Wheels up" v={smp.wheelRetract} />
            </div>
            {flies && (
              <div className="duct-stage small" aria-live="off">
                <span className="muted">Roof rotors:</span> <b>{rotorLabel}</b>
              </div>
            )}
            <div className="hud-foot muted">
              {(smp.s / 1000).toFixed(2)} km · {rec.surface}
              {rec.onGuideway ? ' · own maglev' : ''}
              {rec.platoonSize > 1 ? ` · later-upgrade platoon of ${rec.platoonSize}, ${rec.platoonGapM.toFixed(1)} m gaps` : rec.mode === 'MAGLEV_CRUISE' ? ` · ${effParams.headwayS} s headway, ${result.headwayM.toFixed(0)} m` : ''}
              {rec.surface === 'guideway' ? (LANE_LABEL[rec.mode] ?? '') : ''}
              {rec.skidPadContact ? ' · ON SKID GLIDE PADS' : ''}
              {rec.parachute ? ' · PARACHUTE' : ''}
            </div>
          </div>
          <div className="cam-bar" role="group" aria-label="Camera">
            {(['orbit', 'follow', 'close', 'cutaway'] as CameraMode[]).map((c) => (
              <button key={c} aria-pressed={camera === c} onClick={() => setCamera(c)}>
                {c === 'orbit' ? 'Orbit' : c === 'follow' ? 'Follow' : c === 'close' ? 'Close-up' : 'Side cutaway'}
              </button>
            ))}
            <button aria-pressed={showForces} onClick={() => setShowForces((s) => !s)}>
              Drag vector
            </button>
            <button
              aria-pressed={demoStart !== null}
              disabled={!flies}
              title={flies ? 'Loop the deploy and stow of the roof rotors (visual only; the simulation is unchanged)' : 'This model has no rotors'}
              onClick={() => setDemoStart((d) => (d === null ? performance.now() / 1000 : null))}
            >
              Rotor demo
            </button>
          </div>
          {slowMo && playing && <div className="slowmo-badge">Slow motion ×{SLOW_MO_SPEED}: roof rotors {rec.mode === 'ROTORS_OUT' ? 'deploying' : 'stowing'}</div>}
          {demoStart !== null && flies && <div className="slowmo-badge demo">Rotor demo (visual only): doors open → arms rise → blades unfold → hover → tilt for cruise → stow</div>}
          {camera === 'cutaway' && (
            <div className="cut-legend" aria-label="Cutaway legend">
              <span>
                <i style={{ background: '#d9dde2' }} />
                Seats
              </span>
              <span>
                <i style={{ background: '#e0a526' }} />
                Battery
              </span>
              <span>
                <i style={{ background: '#3aa86b' }} />
                Road motors
              </span>
              <span>
                <i style={{ background: '#2a2f36', outline: '1px solid #2f9bff' }} />
                Roof rotors (stowed in the roof rails)
              </span>
              <span>
                <i style={{ background: '#4c5866' }} />
                Halbach maglev skids (built in, passive)
              </span>
              <span>
                <i style={{ background: '#9b7bd8' }} />
                Luggage cassette
              </span>
              <span className="muted">approximate packaging</span>
            </div>
          )}
          <div className="playbar">
            <button className="primary" onClick={() => (uiT >= result.totalTimeS - 0.01 ? restart() : setPlaying((p) => !p))} aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? '❚❚ Pause' : uiT >= result.totalTimeS - 0.01 ? '↺ Replay' : '▶ Play'}
            </button>
            <label className="sr-only" htmlFor="scrub">
              Scrub simulated time
            </label>
            <input
              id="scrub"
              type="range"
              min={0}
              max={result.totalTimeS}
              step={0.1}
              value={uiT}
              onChange={(e) => scrub(Number(e.target.value))}
              aria-valuetext={`${fmtTime(uiT)} of ${fmtTime(result.totalTimeS)}`}
            />
            <span className="time">
              {fmtTime(uiT)} / {fmtTime(result.totalTimeS)}
            </span>
            <label className="speed">
              <span className="sr-only">Playback speed</span>
              <select value={speedIdx} onChange={(e) => setSpeedIdx(Number(e.target.value))} aria-label="Playback speed">
                {SPEEDS.map((s, i) => (
                  <option key={s} value={i}>
                    {s}×
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        <aside className="controls card" aria-label="Scenario controls">
          <h2>Scenario</h2>
          <label className="field">
            <span>Route preset</span>
            <select value={routeId} onChange={(e) => selectRoute(e.target.value)}>
              {ROUTES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <p className={`small ${route.research ? 'warn-text' : 'muted'}`}>{route.description}</p>
          {route.research && (
            <div className="banner warn" role="alert">
              <b>UNVALIDATED RESEARCH SCENARIO.</b> 800 km/h is outside the 500 to 600 km/h design envelope. Drag, noise, energy, guideway geometry and stopping distances are not validated.
            </div>
          )}
          <label className="field">
            <span>Pod model</span>
            <select value={modelId} onChange={(e) => selectModel(e.target.value as ModelId)}>
              {MODEL_IDS.map((id) => (
                <option key={id} value={id}>
                  {MODELS[id].name}
                </option>
              ))}
            </select>
          </label>
          <p className="small muted">
            {model.seats} · {model.lengthM} × {model.widthM} × {model.heightM} m · {model.massKg.toLocaleString('en')} kg loaded · {model.batteryNominalKWh} kWh {model.batteryType} · CdA {model.cdA_m2} m² (assumed)
          </p>
          {flies ? (
            <p className="small muted air-facts">
              Air: 4 roof arms, 8 rotors × {model.air!.rotorDiameterM} m (4 coaxial pairs) · hover ≈ {hoverKW.toFixed(0)} kW shaft · cruise {effParams.airCruiseKmh} km/h, pods tilted{' '}
              {effParams.cruiseTiltDeg}° ≈ {airPerKm.toFixed(2)} kWh/km · air range with {(effParams.airReserveFraction * 100).toFixed(0)} % reserve ≈ {airRange.toFixed(0)} km (design band, planning to optimistic: {model.air!.rangeBandKm[0]}–
              {model.air!.rangeBandKm[1]} km) · clear circle {model.air!.clearCircleM} m
            </p>
          ) : (
            <p className="small warn-text">This model has no rotors: road and high-speed only. Air legs are refused and driven by road.</p>
          )}
          <label className="field">
            <span>
              Full-speed lane: <b>{Math.min(platoonSize, maxPods) === 1 ? `baseline, ${effParams.headwayS} s headway` : `${Math.min(platoonSize, maxPods)}-pod close-gap platoon (later upgrade, if trials prove it)`}</b>
            </span>
            <input type="range" min={1} max={maxPods} value={Math.min(platoonSize, maxPods)} onChange={(e) => setPlatoonSize(Number(e.target.value))} aria-label="Platoon size" />
            <span className="small muted">
              {hasGuideway ? '' : 'No guideway leg on this route. '}Every pod runs on its own built-in maglev; nothing is coupled. Baseline: {effParams.headwayS} s headway = {headwaySpacingM(effParams, vHw).toFixed(0)} m at {(vHw * 3.6).toFixed(0)} km/h, {laneCapacityPerH(effParams).toFixed(0)} pods an hour per lane, block braking, solo drag {soloPerPodKm.toFixed(2)} kWh per pod-km. Later upgrade [S], slider above 1: gap {flownGap.toFixed(1)} m (safe gap {gapInfo.gapM.toFixed(1)} m
              {gapInfo.equalBraking ? ' = latency ' + gapInfo.latencyM.toFixed(1) + ' m + margin' : ', followers brake weaker: +' + gapInfo.brakingMismatchM.toFixed(0) + ' m'}){platoonOk ? '' : ': too large, pods run solo'}. Follower drag ×
              {draftRatio(effParams, flownGap).toFixed(2)}.
            </span>
          </label>

          <h2>Fault injection</h2>
          <ul className="faults">
            {FAULTS.filter((f) => (f.group === 'Air' ? hasAir : hasGuideway)).map((f) => {
              const fs = faults[f.key];
              return (
                <li key={f.key}>
                  <label className="check">
                    <input type="checkbox" checked={fs.enabled} onChange={(e) => toggleFault(f.key, e.target.checked)} />
                    <span>
                      <b>
                        {f.group}: {f.label}
                      </b>
                      {fs.enabled && <span className="muted"> {fs.atTimeS !== undefined ? `at or after ${fmtTime(fs.atTimeS)}` : '(default timing)'}</span>}
                      <br />
                      <span className="small muted">{f.help}</span>
                    </span>
                  </label>
                  <button className="small-btn" onClick={() => injectNow(f.key)} title="Re-run deterministically with this fault active from the current playhead time">
                    Inject now
                  </button>
                </li>
              );
            })}
          </ul>
          {!hasAir && !hasGuideway && <p className="small muted">Road-only route: no air or highway faults apply.</p>}
          <button onClick={() => setFaults(NO_FAULTS)}>Clear faults</button>

          <h2>Outcome</h2>
          <div className={`outcome status-${status}`} role="status">
            <span aria-hidden="true">{status === 'good' ? '✔' : '⛔'}</span> {result.outcome}
            {!result.valid && <div className="invalid">✖ Run marked INVALID (see log)</div>}
          </div>
          <dl className="summary">
            <dt>Trip time</dt>
            <dd>{fmtTime(result.totalTimeS)}</dd>
            <dt>Distance</dt>
            <dd>{(result.totalDistanceM / 1000).toFixed(1)} km</dd>
            <dt>Battery used (net)</dt>
            <dd>{e.batteryNetKWh.toFixed(2)} kWh</dd>
            {e.airKWh > 0 && (
              <>
                <dt>Of which in the air</dt>
                <dd>{e.airKWh.toFixed(1)} kWh</dd>
              </>
            )}
            <dt>Wayside grid energy / pod</dt>
            <dd>{e.waysideGridKWh.toFixed(1)} kWh</dd>
            <dt>Recovered (regen)</dt>
            <dd>{(e.waysideRecoveredKWh + e.batteryRegenKWh).toFixed(2)} kWh</dd>
            <dt>Dissipated (losses, brakes)</dt>
            <dd>{(e.drivetrainLossKWh + e.motorLossKWh + e.brakeDissipatedKWh).toFixed(2)} kWh</dd>
            {cruiseKmh !== undefined && (
              <>
                <dt>Guideway cruise used</dt>
                <dd>{cruiseKmh} km/h</dd>
                <dt>Steady wayside / pod-km</dt>
                <dd>{steadyPerPodKm?.toFixed(2)} kWh</dd>
              </>
            )}
            {guidewayKm > 0 && (
              <>
                <dt>Guideway distance</dt>
                <dd>{guidewayKm.toFixed(0)} km</dd>
              </>
            )}
            {hasGuideway && (
              <>
                <dt>Same speed, solo pod</dt>
                <dd>{soloPerPodKm.toFixed(2)} kWh / pod-km</dd>
                <dt>Old coupled 12-train (ref.)</dt>
                <dd>{coupledPerPodKm.toFixed(2)} kWh / pod-km</dd>
              </>
            )}
            <dt>Road range at 130 km/h</dt>
            <dd>≈ {roadRange.toFixed(0)} km</dd>
            <dt>Air range (20 % reserve)</dt>
            <dd>{flies ? `≈ ${airRange.toFixed(0)} km` : 'cannot fly'}</dd>
          </dl>
          {result.warnings.length > 0 && (
            <ul className="warnings">
              {result.warnings.map((w) => (
                <li key={w}>⚠ {w}</li>
              ))}
            </ul>
          )}
          {issues.length > 0 && (
            <div className="banner warn" role="alert">
              Parameter errors; showing the last valid run:
              <ul>
                {issues.map((i) => (
                  <li key={i.key}>{i.message}</li>
                ))}
              </ul>
            </div>
          )}
          <h2>Export</h2>
          <div className="row wrap">
            <button onClick={() => download(`x75twin_${route.id}_telemetry.csv`, toCSV(result), 'text/csv')}>Telemetry CSV</button>
            <button onClick={() => download(`x75twin_${route.id}_events.csv`, eventsToCSV(result), 'text/csv')}>Events CSV</button>
            <button onClick={() => download(`x75twin_${route.id}_run.json`, toJSON(result, effParams), 'application/json')}>Full run JSON</button>
          </div>
          <p className="small muted">
            Scenario <code>{result.scenarioId}</code> · {result.paramSetVersion} · fixed step {result.stepSeconds * 1000} ms · {result.steps.toLocaleString('en')} steps · computed in {(sim as { ms?: number }).ms?.toFixed(0) ?? '-'} ms
          </p>
        </aside>

        <section className="timeline-card card" aria-label="State timeline">
          <StateTimeline result={result} t={uiT} onScrub={scrub} />
        </section>

        <section className="charts card" aria-label="Telemetry charts">
          <LineChart id="c-speed" title="Speed" unit={spdUnit} series={series.speed} records={result.records} t={uiT} totalT={result.totalTimeS} onScrub={scrub} fmt={(v) => v.toFixed(0)} />
          <LineChart id="c-alt" title="Height above ground" unit="m" series={series.altitude} records={result.records} t={uiT} totalT={result.totalTimeS} onScrub={scrub} fmt={(v) => v.toFixed(0)} yMinZero />
          <LineChart id="c-power" title="Power per pod" unit="kW" series={series.power} records={result.records} t={uiT} totalT={result.totalTimeS} onScrub={scrub} fmt={(v) => v.toFixed(0)} yMinZero />
          <LineChart id="c-energy" title="Cumulative energy per pod" unit="kWh" series={series.energy} records={result.records} t={uiT} totalT={result.totalTimeS} onScrub={scrub} fmt={(v) => (v < 10 ? v.toFixed(1) : v.toFixed(0))} />
          <LineChart id="c-soc" title="Battery state of charge" unit="% of usable" series={series.soc} records={result.records} t={uiT} totalT={result.totalTimeS} onScrub={scrub} fmt={(v) => v.toFixed(0)} />
          <LineChart id="c-acc" title="Acceleration" unit="g" series={series.accel} records={result.records} t={uiT} totalT={result.totalTimeS} onScrub={scrub} fmt={(v) => v.toFixed(2)} yMinZero={false} />
        </section>

        <section className="lower card">
          <div className="tabs" role="tablist" aria-label="Details">
            <button role="tab" aria-selected={tab === 'log'} onClick={() => setTab('log')}>
              State log
            </button>
            <button role="tab" aria-selected={tab === 'params'} onClick={() => setTab('params')}>
              Parameters
            </button>
            <button role="tab" aria-selected={tab === 'assumptions'} onClick={() => setTab('assumptions')}>
              Assumptions and limits
            </button>
          </div>
          {tab === 'log' && <EventLog result={result} t={uiT} onScrub={scrub} />}
          {tab === 'params' && (
            <ParamEditor
              params={params}
              edits={edits}
              overrides={route.paramOverrides}
              onChange={(k: ParamKey, v: number) => setEdits((e) => ({ ...e, [k]: v }))}
              onReset={() => setEdits({})}
            />
          )}
          {tab === 'assumptions' && <Assumptions />}
        </section>
      </main>

      <footer className="foot">
        <p>
          <b>Simulated, assumption-dependent, not certified.</b> A software concept demonstrator, not a vehicle or flight controller. No claim of safety readiness, validated aerodynamics, real
          magnetic hardware, airworthiness or passenger-transport feasibility; no vehicle is perfectly safe. Battery figures (800 Wh/kg) are 2075 speculation; CdA and L/D values are illustrative
          targets, not CFD results. Baseline physics only: NASA Glenn Research Center, “Drag Equation”; rotor momentum theory (ideal power with a figure of merit); JR Central superconducting
          maglev, 603 km/h record (2015); Shanghai Transrapid, in commercial service since 2004. This page collects no personal data, sets no cookies, has no tracking and makes no network
          requests.
        </p>
      </footer>
    </div>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="stat">
      <span className="muted">{label}</span>
      <b>{value}</b>
      <span className="muted small">{unit}</span>
    </div>
  );
}

function Bar({ label, v }: { label: string; v: number }) {
  return (
    <div className="bar">
      <span className="small">{label}</span>
      <span className="bar-track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label}>
        <span className="bar-fill" style={{ width: `${Math.round(v * 100)}%` }} />
      </span>
      <span className="small muted">{Math.round(v * 100)}%</span>
    </div>
  );
}

function Assumptions() {
  return (
    <div className="assumptions">
      <h3>Model</h3>
      <ul>
        <li>One-dimensional along-track dynamics plus height, fixed 20 ms step, trapezoidal position update. F_drag = ½ρ·CdA·v², F_roll = Crr·m·g·cosθ, F_grade = m·g·sinθ.</li>
        <li>Road: battery-electric, drivetrain efficiency 0.90, regeneration 0.65 wheel-to-battery, motor power limit 250 kW (assumed). Wheels stay in their fairings.</li>
        <li>
          Air (v3 roof rotors: two flush roof rails, four arms in an X, a coaxial pair of open 2.3 m rotors at each tip, 8 motors and 8 battery strings): hover shaft power
          P = T^1.5 / √(2ρA) × 0.905 (coaxial) / FM 0.75, with T = weight × 1.07 (download on the roof) and A = 4 discs (Five Air ≈ 450 kW); 92 % from battery to shaft. Cruise at 250 km/h,
          wingless, rotor pods tilted about 11°: induced k·W²/(2ρv·πb²/4) + parasite ½ρ(CdA + 0.19)v³ + rotor profile power (Five Air ≈ 119 + 131 + 61 = 311 kW shaft, 1.35 kWh/km; optimistic
          case about 1.1). Two-speed rule (J105): hops of 60 to about 105 km fly at 350 km/h with arm-fairing wings and slowed rotors, 1.353 × 1.24 = 1.68 kWh/km [P]; shorter hops, and longer ones under 130 km, fly at 250 km/h. Both limits come from the battery and reserve rule. Transition and approach blend hover and cruise power by speed. Descent and braking energy is not recovered.
        </li>
        <li>Air clearance (the Hive): rotors, take-off mass, clear circle (30 m, 24 m for the Duo), wind 15 m/s and gusts 20 m/s, icing, and a 20 % battery reserve on the planned energy (two minutes of hover + distance × cruise energy). Never from moving traffic, trunks or the guideway.</li>
        <li>
          High-speed: a multi-lane maglev highway. Each pod has its OWN built-in maglev: two passive Halbach-array skids under the floor. It enters the speed-up lane on its wheels, the track's linear
          synchronous motor (0.85 efficiency) takes it, the skids lift it from about 50 km/h (lift grows with speed) and the wheels retract. It MERGES into a slot in the full-speed lane, cruises, moves to the
          EXIT lane, brakes, puts its wheels down and rolls off. No sleds, no trains. Magnetic drag: m·g / (L/D), with L/D 200 at 550 km/h, growing with speed (about 218 at 600) [S]; other losses 20 N (placeholder). The
          track charges the battery by induction while the pod cruises (150 kW, 0.9 efficiency [S]).
        </li>
        <li>
          Spacing: the BASELINE is a 2 s headway in the full-speed lane (about 333 m at 600 km/h, 1,800 pods an hour per lane, block braking), so every pod pays the solo drag (2.54 kWh per pod-km, about 1,520 kW). Close-gap virtual platoons are a LATER UPGRADE only, if trials prove it [S]: the shared traffic model would run uncoupled pods a few metres apart. A follower's drag is solo drag × r, with r = 1 − (1 − 0.267)·exp(−gap / pod length)
          [S]; the leader gets no benefit. The safe gap is v·τ + margin when every follower can brake at least as hard as any pod can (the equal-braking rule; τ = 20 ms brake-command latency through
          the shared model and the track's linear motor); if followers brake weaker, the gap grows by v²/2·(1/a_f − 1/a_l) and above 50 m the pod runs solo at the baseline headway.
        </li>
        <li>Speeds: road 130 km/h service, guideway cruise 600 km/h (J105, was 550; also the maximum). The old 400 km/h solo cap is removed (it was an energy rule, not a safety limit); the solo figure is shown instead. 800 km/h exists only in the research scenario and is unvalidated.</li>
        <li>Loss of lift (skid damage): the pod settles on its skid glide pads and brakes at 0.3 g; the wheels stay up. Guideway power loss: eddy-current braking at 0.2 g; the passive skids keep lifting with no power until the wheels come down at low speed.</li>
        <li>Air faults: one of 8 rotors out (re-trim, about 477 kW, worst motor 82 kW of 100; land at the nearest pad); a whole arm lost (rotors braked in 0.4 s, whole-pod parachute fired aft and up from the tail deck above 60 m; descent on three arms below); a battery string fault (one string per rotor: the one-rotor-out case, land now); Hive link lost (fly the filed plan).</li>
      </ul>
      <h3>Limitations</h3>
      <ul>
        <li>No electromagnetic, structural, thermal, CFD, acoustic, crosswind or gust modelling; wind enters only as a go/no-go limit. No traffic, signalling, airspace or moving-block simulation.</li>
        <li>Noise (65 dBA at 100 m target) is the largest open risk in air mode and is not modelled here.</li>
        <li>An air leg refused or diverted is finished by road over the same distance (simple fallback rule; no route factor).</li>
        <li>The 3D scene is a schematic local set (road, highway entry gate, multi-lane guideway, take-off and landing pads) re-centred on the pod; it is not to scale with the route and is not a packaging study.</li>
        <li>Fault responses are demonstrator behaviours, not validated responses for passenger service.</li>
        <li>Energy is per pod; wayside energy is accounted separately from the city energy balance.</li>
      </ul>
    </div>
  );
}
