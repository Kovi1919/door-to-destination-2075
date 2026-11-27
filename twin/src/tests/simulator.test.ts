import { describe, it, expect } from 'vitest';
import { Simulator, runSimulation } from '../simulation/simulator';
import { FixedStepAccumulator } from '../simulation/accumulator';
import { toCSV, toJSON } from '../simulation/export';
import { DEFAULT_PARAMS, paramsForModel } from '../data/params';
import { NO_FAULTS, routeById } from '../data/routes';
import { G, kmhToMps, waysideEnergyPerPodKm } from '../simulation/physics';
import type { FaultConfig, ModelId, Params, RoutePreset, SimConfig, SimResult } from '../types';

function cfg(routeId: string, opts: { model?: ModelId; train?: number; faults?: Partial<FaultConfig>; params?: Partial<Params>; route?: RoutePreset } = {}): SimConfig {
  const route = opts.route ?? routeById(routeId);
  const model = opts.model ?? 'five';
  return {
    params: { ...paramsForModel(DEFAULT_PARAMS, model), ...(opts.params ?? {}) },
    route,
    platoonSize: opts.train ?? route.defaultPlatoonSize,
    faults: { ...NO_FAULTS, ...(opts.faults ?? {}) },
    modelId: model,
  };
}

const modesOf = (r: SimResult) => r.events.filter((e) => e.type !== 'info' && e.to).map((e) => e.to!);
const visited = (r: SimResult, m: string) => r.records.some((x) => x.mode === m) || modesOf(r).includes(m as never);
const maxKmh = (r: SimResult) => Math.max(...r.records.map((x) => x.speedMps)) * 3.6;
const evtTime = (r: SimResult, to: string) => r.events.find((e) => e.to === to)?.timeS ?? NaN;

const intercity = runSimulation(cfg('intercity')); // baseline: solo at the 2 s headway (bible 14, 26 Nov 2026)
const intercityPlatoon = runSimulation(cfg('intercity', { train: 12 })); // LATER UPGRADE only: 12-pod close-gap platoon at 6 m [S]

describe('nominal journeys', () => {
  it('urban road-only route completes on battery', () => {
    const r = runSimulation(cfg('urban'));
    expect(r.outcome).toBe('Arrived');
    expect(r.totalDistanceM).toBeCloseTo(14000, 0);
    expect(r.energy.waysideGridKWh).toBe(0);
    expect(r.energy.batteryNetKWh).toBeGreaterThan(0);
    expect(visited(r, 'PORT_APPROACH')).toBe(false);
  });

  it('intercity 500 km: own built-in maglev, speed-up lane, MERGE, full-speed lane, EXIT lane, road', () => {
    expect(intercity.outcome).toBe('Arrived');
    expect(intercity.valid).toBe(true);
    expect(intercity.invariantViolations).toEqual([]);
    const order = ['ROAD_READY', 'ROAD_DRIVE', 'PORT_APPROACH', 'GUIDEWAY_ENTRY', 'MAGLEV_ACCEL', 'MERGE', 'MAGLEV_CRUISE', 'EXIT', 'MAGLEV_BRAKE', 'GUIDEWAY_EXIT', 'ROAD_READY', 'ROAD_DRIVE', 'PARKED'];
    expect(modesOf(intercity)).toEqual(order);
    expect(intercity.totalDistanceM).toBeCloseTo(520000, -1);
    expect(maxKmh(intercity)).toBeCloseTo(600, 0); // J105: 600 km/h
  });

  it('intercity guideway leg takes about 52 minutes at 600 km/h and the 2 s baseline headway; solo it costs about 1.24 MWh per pod at the wayside', () => {
    const min = (evtTime(intercity, 'GUIDEWAY_EXIT') - evtTime(intercity, 'MAGLEV_ACCEL')) / 60;
    expect(min).toBeGreaterThan(51.5);
    expect(min).toBeLessThan(53.5);
    expect(intercity.platoonSize).toBe(1);
    expect(intercity.headwayM).toBeCloseTo(333.3, 0);
    expect(intercity.records.filter((x) => x.mode === 'MAGLEV_CRUISE').every((x) => x.platoonSize === 1 && x.laneOffset === 1)).toBe(true);
    expect(intercity.events.some((e) => /Baseline: solo at the 2 s headway \(333 m to the pod ahead, block braking\)/.test(e.message))).toBe(true);
    // 500 km x about 2.5 kWh per pod-km (solo drag at 600 km/h, no drafting at about 333 m)
    const net = intercity.energy.waysideGridKWh - intercity.energy.waysideRecoveredKWh;
    expect(net).toBeGreaterThan(1190);
    expect(net).toBeLessThan(1290);
    // the guideway time does not depend on the spacing: the later-upgrade platoon takes the same time
    const minP = (evtTime(intercityPlatoon, 'GUIDEWAY_EXIT') - evtTime(intercityPlatoon, 'MAGLEV_ACCEL')) / 60;
    expect(Math.abs(minP - min)).toBeLessThan(0.05);
  });

  it('later upgrade only (if trials prove it): a 12-pod close-gap platoon costs about 0.97 MWh per pod at the wayside', () => {
    // 500 km x about 1.97 kWh per pod-km (uncoupled pods 6 m apart), against about 0.35 MWh in the superseded coupled train
    const net = intercityPlatoon.energy.waysideGridKWh - intercityPlatoon.energy.waysideRecoveredKWh;
    expect(net).toBeGreaterThan(930);
    expect(net).toBeLessThan(1010);
  });

  it('later upgrade only: full-speed lane cruise in a 12-pod close-gap platoon draws the analytic platoon energy (about 1.97 kWh per pod-km at 600 km/h)', () => {
    const perKmOf = (r: SimResult) => {
      const c = r.records.filter((x) => x.mode === 'MAGLEV_CRUISE');
      return (c[c.length - 10].waysideGridKWh - c[10].waysideGridKWh) / ((c[c.length - 10].positionM - c[10].positionM) / 1000);
    };
    const p = paramsForModel(DEFAULT_PARAMS, 'five');
    const v = kmhToMps(600);
    const perKm = perKmOf(intercityPlatoon);
    expect(Math.abs(perKm - waysideEnergyPerPodKm(p, v, 12)) / perKm).toBeLessThan(0.01);
    expect(perKm).toBeGreaterThan(1.9);
    expect(perKm).toBeLessThan(2.05);
    expect(intercityPlatoon.records.filter((x) => x.mode === 'MAGLEV_CRUISE').every((x) => x.platoonSize === 12 && x.laneOffset === 1 && x.platoonGapM === 6)).toBe(true);
    // with only aerodynamic and Halbach magnetic drag, it matches the closed form exactly
    const q = { guidewayLossN: 0, levitationKWPerT: 0 };
    const dragOnly = runSimulation(cfg('intercity', { train: 12, params: q }));
    expect(perKmOf(dragOnly)).toBeCloseTo(waysideEnergyPerPodKm({ ...p, ...q }, v, 12), 2);
  });

  it('a solo pod is no longer capped (J35): it runs 600 km/h (J105) and pays the solo drag of about 2.54 kWh per pod-km', () => {
    const r = runSimulation(cfg('mixed', { train: 1 }));
    expect(r.outcome).toBe('Arrived');
    expect(maxKmh(r)).toBeGreaterThan(599.9);
    expect(r.events.some((e) => /Solo pod limited/.test(e.message))).toBe(false);
    expect(visited(r, 'MERGE')).toBe(true);
    expect(r.records.every((x) => x.platoonSize === 1)).toBe(true);
    const c = r.records.filter((x) => x.mode === 'MAGLEV_CRUISE');
    const perKm = (c[c.length - 5].waysideGridKWh - c[5].waysideGridKWh) / ((c[c.length - 5].positionM - c[5].positionM) / 1000);
    expect(perKm).toBeGreaterThan(2.45);
    expect(perKm).toBeLessThan(2.6);
    // the optional limit still works when set
    const capped = runSimulation(cfg('mixed', { train: 1, params: { soloMaxKmh: 400 } }));
    expect(maxKmh(capped)).toBeLessThanOrEqual(400.01);
  });

  it('merge and exit are lane changes at full speed; the pod never stops in a full-speed lane', () => {
    const m = evtTime(intercity, 'MERGE');
    const c = evtTime(intercity, 'MAGLEV_CRUISE');
    const x = evtTime(intercity, 'EXIT');
    const b = evtTime(intercity, 'MAGLEV_BRAKE');
    expect(c - m).toBeCloseTo(DEFAULT_PARAMS.laneChangeTimeS, 1);
    expect(b - x).toBeCloseTo(DEFAULT_PARAMS.laneChangeTimeS, 1);
    const across = intercity.records.filter((r) => r.mode === 'MERGE' || r.mode === 'EXIT');
    expect(across.every((r) => Math.abs(r.speedMps * 3.6 - 600) < 0.1)).toBe(true);
    // in the full-speed lane only at cruise speed; braking happens in the exit lane
    expect(intercity.records.filter((r) => r.laneOffset > 0.01).every((r) => r.speedMps * 3.6 > 599.9)).toBe(true);
    expect(intercity.records.filter((r) => r.mode === 'MAGLEV_BRAKE').every((r) => r.laneOffset === 0)).toBe(true);
  });

  it('followers that brake weaker than the worst leader force the gap open; above 50 m the pod runs solo', () => {
    const r = runSimulation(cfg('intercity', { train: 12, params: { followerBrakeG: 0.25 } }));
    expect(r.events.some((e) => /Platoon refused/.test(e.message))).toBe(true);
    expect(r.records.every((x) => x.platoonSize === 1)).toBe(true);
    expect(r.outcome).toBe('Arrived');
  });

  it('0-600 km/h at 0.15 g covers about 9.4 km in the simulator', () => {
    const route: RoutePreset = {
      id: 't600',
      name: 'test',
      description: '',
      defaultPlatoonSize: 12,
      legs: [
        { kind: 'road', label: 'r', lengthM: 1000, limitKmh: 50 },
        { kind: 'guideway', label: 'g', lengthM: 60000, cruiseKmh: 600 },
        { kind: 'road', label: 'r2', lengthM: 1000, limitKmh: 50 },
      ],
    };
    const r = runSimulation(cfg('', { route, params: { maglevComfortG: 0.15 } }));
    const s0 = r.events.find((e) => e.to === 'MAGLEV_ACCEL')!.positionM;
    const s1 = r.events.find((e) => e.to === 'MERGE')!; // cruise speed reached in the speed-up lane
    expect((s1.positionM - s0) / 1000).toBeGreaterThan(9.3);
    expect((s1.positionM - s0) / 1000).toBeLessThan(9.5);
    expect(s1.timeS - r.events.find((e) => e.to === 'MAGLEV_ACCEL')!.timeS).toBeCloseTo(113.3, 0);
  });

  it('800 km/h research scenario runs and is flagged unvalidated', () => {
    const r = runSimulation(cfg('research800'));
    expect(maxKmh(r)).toBeCloseTo(800, 0);
    expect(r.warnings.join(' ')).toMatch(/UNVALIDATED/);
    expect(r.events.some((e) => /UNVALIDATED/.test(e.message))).toBe(true);
  });

  it('200 km guideway uses exactly the segment distance; an impossible profile is marked invalid', () => {
    const mk = (km: number): RoutePreset => ({
      id: `g${km}`,
      name: 't',
      description: '',
      defaultPlatoonSize: 12,
      legs: [
        { kind: 'road', label: 'r', lengthM: 1000, limitKmh: 50 },
        { kind: 'guideway', label: 'g', lengthM: km * 1000 },
        { kind: 'road', label: 'r2', lengthM: 1000, limitKmh: 50 },
      ],
    });
    const ok = runSimulation(cfg('', { route: mk(200) }));
    expect(ok.valid).toBe(true);
    expect(ok.totalDistanceM).toBeCloseTo(202000, -1);
    const landing = ok.events.find((e) => e.to === 'GUIDEWAY_EXIT')!;
    expect(landing.positionM).toBeLessThanOrEqual(201000);
    const bad = runSimulation(cfg('', { route: mk(15) }));
    expect(bad.valid).toBe(false);
    expect(bad.events.some((e) => e.type === 'invalid')).toBe(true);
    expect(maxKmh(bad)).toBeLessThan(550);
    expect(bad.totalDistanceM).toBeCloseTo(17000, -1);
  });
});

describe('refusals and faults', () => {
  it('an approach above the transition speed is refused with no levitation', () => {
    const r = runSimulation(cfg('mixed', { params: { approachSpeedKmh: 60 } }));
    const ref = r.events.find((e) => e.type === 'refusal' && /exceeds the 20 km\/h transition limit/.test(e.message));
    expect(ref).toBeTruthy();
    expect(visited(r, 'GUIDEWAY_ENTRY')).toBe(false);
    expect(visited(r, 'MAGLEV_ACCEL')).toBe(false);
    expect(r.records.every((x) => x.liftFraction === 0)).toBe(true);
    expect(r.outcome).toMatch(/fallback/);
    expect(r.energy.waysideGridKWh).toBe(0);
  });

  it('reservation cancelled before entry: stays in road mode and shows the refusal', () => {
    const r = runSimulation(cfg('mixed', { faults: { reservationCancelled: { enabled: true } } }));
    expect(r.events.some((e) => e.type === 'refusal' && /reservation cancelled/i.test(e.message))).toBe(true);
    expect(visited(r, 'PORT_APPROACH')).toBe(false);
    expect(r.records.every((x) => x.surface === 'road')).toBe(true);
    expect(r.outcome).toMatch(/Arrived \(with road fallback\)/);
  });

  it('misalignment in the guide channel: re-centres, then aborts; the linear motor never takes the pod', () => {
    const r = runSimulation(cfg('mixed', { faults: { misalignment: { enabled: true } } }));
    expect(r.events.filter((e) => e.type === 'refusal' && /Lateral error/.test(e.message)).length).toBe(2);
    expect(visited(r, 'MAGLEV_ACCEL')).toBe(false);
    expect(visited(r, 'ABORT')).toBe(true);
    expect(r.outcome).toMatch(/fallback/);
  });

  it('loss of lift at cruise: the pod settles on its skid glide pads, 0.3 g braking, wheels stay up', () => {
    const r = runSimulation(cfg('intercity', { train: 12, faults: { lossOfLift: { enabled: true } } })); // with the later-upgrade platoon, to test the equal-braking message
    expect(modesOf(r).slice(-3)).toEqual(['ABORT', 'SAFE_STOP', 'MAINTENANCE']);
    expect(r.invariantViolations).toEqual([]);
    const abortIdx = r.records.findIndex((x) => x.mode === 'ABORT');
    const after = r.records.slice(abortIdx);
    expect(after.every((x) => x.onGuideway && x.wheelRetract === 1 && x.wheelLoad === 0)).toBe(true);
    expect(after.every((x) => x.skidPadContact)).toBe(true);
    expect(r.events.some((e) => /glide pads of its Halbach skids/.test(e.message))).toBe(true);
    // in the later-upgrade platoon the followers get the same brake command (equal-braking rule)
    expect(r.events.some((e) => /equal-braking rule/.test(e.message))).toBe(true);
    const ab = r.events.find((e) => e.to === 'ABORT')!;
    const st = r.events.find((e) => e.to === 'SAFE_STOP')!;
    const expected = kmhToMps(600) ** 2 / (2 * 0.3 * G);
    expect(Math.abs(st.positionM - ab.positionM - expected) / expected).toBeLessThan(0.05);
    expect(r.outcome).toMatch(/recovery required/);
  });

  it('guideway power loss at cruise: eddy braking, passive skids keep lifting, wheels down at low speed, safe stop', () => {
    const r = runSimulation(cfg('intercity', { faults: { guidewayPowerLoss: { enabled: true } } }));
    const m = modesOf(r);
    expect(m.slice(-3)).toEqual(['MAGLEV_BRAKE', 'SAFE_STOP', 'MAINTENANCE']);
    expect(r.events.some((e) => /no battery backup needed/.test(e.message))).toBe(true);
    const stop = r.records[r.records.length - 1];
    expect(stop.wheelRetract).toBe(0);
    expect(stop.wheelLoad).toBe(1);
    expect(r.invariantViolations).toEqual([]);
  });

  it('guideway power lost during the entry handshake: abort, the pod backs out and drives on by road', () => {
    const tAccel = evtTime(runSimulation(cfg('mixed')), 'MAGLEV_ACCEL');
    const r = runSimulation(cfg('mixed', { faults: { guidewayPowerLoss: { enabled: true, atTimeS: tAccel - 1 } } }));
    const m = modesOf(r);
    expect(m).toContain('ABORT');
    expect(m[m.indexOf('ABORT') + 1]).toBe('ROAD_READY');
    expect(visited(r, 'MAGLEV_ACCEL')).toBe(false);
    expect(r.outcome).toMatch(/fallback/);
  });

  it('battery depletion on a long road fallback leads to a safe stop', () => {
    // the type X packs are large, so a small pack is set to force depletion on the 520 km road fallback
    const r = runSimulation(cfg('intercity', { model: 'duo', params: { batteryNominalKWh: 40 }, faults: { reservationCancelled: { enabled: true } } }));
    expect(r.events.some((e) => /Battery depleted/.test(e.message))).toBe(true);
    expect(r.finalMode).toBe('MAINTENANCE');
  });
});

describe('determinism and energy integrity', () => {
  it('same scenario and seed gives identical output', () => {
    const a = runSimulation(cfg('mixed'));
    const b = runSimulation(cfg('mixed'));
    expect(JSON.stringify(a)).toEqual(JSON.stringify(b));
  });

  it('render frame rate does not change the simulated outcome', () => {
    const c = cfg('mixed');
    const sims = [1 / 30, 1 / 60, 1 / 144, 0.137].map((frame) => {
      const sim = new Simulator(c);
      const acc = new FixedStepAccumulator(sim, c.params.stepSeconds);
      while (acc.stepsTaken < 30000 && !sim.finished) acc.advance(frame * 20);
      return sim;
    });
    // bring all to exactly the same step count
    const target = Math.max(...sims.map((s) => s.stepCount));
    for (const s of sims) while (s.stepCount < target) s.step();
    const snap = (s: Simulator) => JSON.stringify([s.t, s.s, s.v, s.mode, s.socKWh, s.e]);
    for (const s of sims) expect(snap(s)).toEqual(snap(sims[0]));
  });

  it('battery energy drawn is monotonic and regen never exceeds efficiency x kinetic energy released', () => {
    const sim = new Simulator(cfg('urban'));
    let last = 0;
    while (!sim.finished) {
      sim.step();
      expect(sim.e.batteryDrawn).toBeGreaterThanOrEqual(last);
      last = sim.e.batteryDrawn;
    }
    const e = sim.energyTotals();
    expect(e.batteryRegenKWh).toBeGreaterThan(0);
    expect(e.batteryRegenKWh).toBeLessThanOrEqual(DEFAULT_PARAMS.roadRegenEff * e.kineticReleasedKWh + 1e-9);
  });

  it('telemetry values are finite and exports are well-formed', () => {
    const r = runSimulation(cfg('mixed'));
    for (const x of r.records) expect([x.speedMps, x.positionM, x.batterySOC, x.timeS].every(Number.isFinite)).toBe(true);
    const csv = toCSV(r);
    expect(csv.split('\n').length).toBe(r.records.length + 3);
    expect(csv).toMatch(/NOT certified/);
    const json = JSON.parse(toJSON(r, DEFAULT_PARAMS));
    expect(json.scenarioId).toBe(r.scenarioId);
    expect(json.paramSetVersion).toBeTruthy();
    expect(json.telemetry.length).toBe(r.records.length);
  });
});

describe('built-in maglev (bible §3, corrected): no sleds, Halbach lift-off, induction charging', () => {
  const r = runSimulation(cfg('intercity'));

  it('the pod lifts off on its own skids at about 50 km/h, then retracts its wheels; wheels come down again only below 75 km/h', () => {
    const lift = r.events.find((e) => /Lift-off at/.test(e.message))!;
    const v = r.records.find((x) => x.timeS >= lift.timeS)!.speedMps * 3.6;
    expect(v).toBeGreaterThan(48);
    expect(v).toBeLessThan(53);
    expect(r.records.filter((x) => x.speedMps * 3.6 > 76 && x.onGuideway).every((x) => x.wheelRetract === 1 && x.wheelLoad === 0)).toBe(true);
    expect(r.records.filter((x) => x.wheelRetract > 0).every((x) => x.liftFraction === 1 || x.wheelLoad === 0)).toBe(true);
    expect(r.events.some((e) => /Wheels down and locked/.test(e.message))).toBe(true);
    expect(r.invariantViolations).toEqual([]);
  });

  it('on the highway the track drives the pod: no battery draw for the maglev legs, the track charges it by induction', () => {
    const cruise = r.records.filter((x) => x.mode === 'MAGLEV_CRUISE');
    expect(cruise.every((x) => x.onboardPowerKW <= 0.001)).toBe(true);
    const o = runSimulation(cfg('csorvas'));
    // after the 20 km air hop to the Békéscsaba port (about 43 kWh) the track recharges about 47 kWh; it reaches the off-ramp full again
    expect(o.energy.trackChargeKWh).toBeGreaterThan(40);
    expect(o.energy.trackChargeKWh).toBeLessThan(55);
    const exitRec = o.records.find((x) => x.mode === 'GUIDEWAY_EXIT')!;
    expect(exitRec.batterySOC).toBeGreaterThan(0.999);
  });
});
