import { describe, it, expect } from 'vitest';
import { runSimulation } from '../simulation/simulator';
import { DEFAULT_PARAMS, paramsForModel } from '../data/params';
import { MODELS } from '../data/models';
import { NO_FAULTS, routeById } from '../data/routes';
import { airEnergyPerKm, airHopEnergyKWh, airHopTimingModelMin, airRangeKm, climbPowerW, cruisePowerParts, discAreaM2, discLoading, hoverBudgetKWh, hoverPowerW, kmhToMps, optimisticAir, worstMotorOneOutKW } from '../simulation/physics';
import type { AirLeg, FaultConfig, ModelId, Params, RoutePreset, SimConfig, SimResult } from '../types';

function cfg(routeId: string, opts: { model?: ModelId; faults?: Partial<FaultConfig>; params?: Partial<Params>; route?: RoutePreset } = {}): SimConfig {
  const route = opts.route ?? routeById(routeId);
  const model = opts.model ?? 'five';
  return {
    params: { ...paramsForModel(DEFAULT_PARAMS, model), ...(opts.params ?? {}) },
    route,
    platoonSize: route.defaultPlatoonSize,
    faults: { ...NO_FAULTS, ...(opts.faults ?? {}) },
    modelId: model,
  };
}
const airRoute = (km: number, leg: Partial<AirLeg> = {}): RoutePreset => ({
  id: `air${km}`,
  name: 't',
  description: '',
  defaultPlatoonSize: 1,
  legs: [
    { kind: 'air', label: 'a', lengthM: km * 1000, takeoffFrom: 'village-pad', clearCircleM: 30, landingAt: 'pad', ...leg },
    { kind: 'road', label: 'r', lengthM: 500, limitKmh: 40 },
  ],
});
const modesOf = (r: SimResult) => r.events.filter((e) => e.type !== 'info' && e.to).map((e) => e.to!);
const visited = (r: SimResult, m: string) => r.records.some((x) => x.mode === m) || modesOf(r).includes(m as never);
const maxAlt = (r: SimResult) => Math.max(...r.records.map((x) => x.altitudeM));
const evt = (r: SimResult, to: string) => r.events.find((e) => e.to === to)!;
const P = (m: ModelId, extra: Partial<Params> = {}) => ({ ...paramsForModel(DEFAULT_PARAMS, m), ...extra });

describe('air physics: v3 roof rotors (bible §3, ROOF_ROTOR_DESIGN.md §2)', () => {
  it('hover shaft power, 4 coaxial pairs of 2.3 m rotors with 7 % roof download: Five Air about 450 kW (±2 %)', () => {
    const kw = hoverPowerW(P('five')) / 1000;
    expect(Math.abs(kw - 450) / 450).toBeLessThan(0.02);
    expect(Math.abs(discLoading(P('five')) - 1074) / 1074).toBeLessThan(0.01);
    expect(Math.abs(discAreaM2(P('five')) - 16.6) / 16.6).toBeLessThan(0.01);
    // sensitivity rows of the design table: 1,780 kg → 483 kW, 1,850 kg → 512 kW
    expect(Math.abs(hoverPowerW(P('five'), 1780) / 1000 - 483) / 483).toBeLessThan(0.02);
    expect(Math.abs(hoverPowerW(P('five'), 1850) / 1000 - 512) / 512).toBeLessThan(0.02);
    // 13 % below the old ducted 518 kW
    expect(kw).toBeLessThan(518 * 0.9);
  });

  it('Duo Air: 8 × 2.0 m rotors (bible §3), hover about 307 kW, air range about 115-142 km (planning to optimistic)', () => {
    const d = P('duo');
    expect(d.rotorDiameterM).toBe(2.0);
    expect(Math.abs(hoverPowerW(d) / 1000 - 307) / 307).toBeLessThan(0.02);
    expect(Math.abs(airRangeKm(d) - 115)).toBeLessThan(2);
    expect(Math.abs(airRangeKm(optimisticAir(d)) - 142)).toBeLessThan(2);
  });

  it('one rotor out: about 477 kW in total; worst motor about 82 kW (93 kW at 1,850 kg), inside the 100 kW rating (bible §3: Duo 70, Five 100, Access 110)', () => {
    const p = P('five');
    expect(Math.abs((hoverPowerW(p) * p.oneRotorOutFactor) / 1000 - 477) / 477).toBeLessThan(0.02);
    expect(Math.abs(worstMotorOneOutKW(p) - 82)).toBeLessThan(1.5);
    expect(worstMotorOneOutKW(p)).toBeLessThan(p.motorRatingKW);
    expect(Math.abs(worstMotorOneOutKW(p, 1850) - 93)).toBeLessThan(1.5);
    expect(worstMotorOneOutKW(p, 1850)).toBeLessThan(p.motorRatingKW); // the raised rating covers the 1,850 kg case
    expect(worstMotorOneOutKW(p, 1950)).toBeGreaterThan(p.motorRatingKW);
    expect([P('duo').motorRatingKW, p.motorRatingKW, P('access').motorRatingKW]).toEqual([70, 100, 110]);
    // every flying model stays inside its own motor rating at its take-off mass
    for (const id of ['duo', 'five', 'access'] as ModelId[]) expect(worstMotorOneOutKW(P(id)), id).toBeLessThanOrEqual(P(id).motorRatingKW);
  });

  it('climb power reduces to hover power at zero climb rate and grows with climb rate', () => {
    const p = P('five');
    expect(climbPowerW(p, 0)).toBeCloseTo(hoverPowerW(p), 6);
    expect(climbPowerW(p, 5)).toBeGreaterThan(hoverPowerW(p));
  });

  it('cruise at 250 km/h, rotors tilted 11°: about 119 + 131 + 61 = 311 kW shaft, 1.1-1.35 kWh/km (corrects the old 0.5-1.0)', () => {
    const p = P('five');
    const c = cruisePowerParts(p, kmhToMps(250));
    expect(Math.abs(c.inducedW / 1000 - 119)).toBeLessThan(2);
    expect(Math.abs(c.parasiteW / 1000 - 131)).toBeLessThan(2);
    expect(Math.abs(c.profileW / 1000 - 61)).toBeLessThan(2);
    expect(Math.abs(c.shaftW / 1000 - 311)).toBeLessThan(3);
    const plan = airEnergyPerKm(p);
    const opt = airEnergyPerKm(optimisticAir(p));
    expect(plan).toBeCloseTo(1.35, 2);
    expect(opt).toBeCloseTo(1.08, 1);
    for (const e of [plan, opt]) {
      expect(e).toBeGreaterThanOrEqual(1.05);
      expect(e).toBeLessThanOrEqual(1.36);
    }
    // flying slower does not help much: about 1.4 kWh/km at 215 km/h
    expect(airEnergyPerKm({ ...p, airCruiseKmh: 215 })).toBeGreaterThan(1.35);
    expect(DEFAULT_PARAMS.airCruiseKmh).toBe(250);
    expect(p.cdA_m2 + p.flightCdAAdd_m2).toBeCloseTo(0.64, 6);
  });

  it('air range with a 20 % reserve: Five Air about 130-160 km (planning to optimistic), every flying model inside its band', () => {
    for (const id of ['duo', 'five', 'access'] as ModelId[]) {
      const [lo, hi] = MODELS[id].air!.rangeBandKm;
      for (const q of [P(id), optimisticAir(P(id))]) {
        const km = airRangeKm(q);
        expect(km, id).toBeGreaterThanOrEqual(lo);
        expect(km, id).toBeLessThanOrEqual(hi);
      }
    }
    expect(Math.abs(airRangeKm(P('five')) - 130)).toBeLessThan(2);
    expect(Math.abs(airRangeKm(optimisticAir(P('five'))) - 160)).toBeLessThan(4);
    // 176 kWh usable after the reserve and two hovers
    const p = P('five');
    expect(0.8 * 240 - hoverBudgetKWh(p)).toBeCloseTo(176, 0);
  });

  it('a 30 km hop is planned at about 57 kWh (Five Air, planning case) and the Lounge has no air range', () => {
    expect(Math.abs(airHopEnergyKWh(P('five'), 30) - 57)).toBeLessThan(1);
    expect(airRangeKm(P('lounge'))).toBe(0);
  });
});

describe('air mode in the simulator', () => {
  const hop = runSimulation(cfg('airhop30'));

  it('air hop 30 km: full state sequence, arrival, no invariant violations', () => {
    expect(hop.outcome).toBe('Arrived');
    expect(hop.invariantViolations).toEqual([]);
    expect(modesOf(hop)).toEqual(['ROAD_READY', 'AIR_CLEARANCE', 'ROTORS_OUT', 'VERTICAL_CLIMB', 'TRANSITION', 'AIR_CRUISE', 'APPROACH', 'LANDING', 'ROTORS_STOWED', 'ROAD_READY', 'ROAD_DRIVE', 'PARKED']);
    expect(Math.abs(hop.totalDistanceM - 30800)).toBeLessThan(1);
  });

  it('Hive clearance in under 10 s; vertical climb to 150 m before any forward speed; cruise at 250 km/h', () => {
    expect(evt(hop, 'ROTORS_OUT').timeS - evt(hop, 'AIR_CLEARANCE').timeS).toBeLessThan(10);
    const climb = hop.records.filter((x) => x.mode === 'VERTICAL_CLIMB');
    expect(climb.every((x) => x.speedMps === 0)).toBe(true);
    expect(evt(hop, 'TRANSITION').positionM).toBe(0);
    const atTransition = hop.records.find((x) => x.mode === 'TRANSITION')!;
    expect(Math.abs(atTransition.altitudeM - 150)).toBeLessThan(0.5);
    expect(Math.abs(Math.max(...hop.records.map((x) => x.speedMps)) * 3.6 - 250)).toBeLessThan(0.1);
    expect(Math.abs(maxAlt(hop) - DEFAULT_PARAMS.airCruiseAltM)).toBeLessThan(0.5);
    // all four ducts out whenever airborne; stowed again on the road
    expect(hop.records.filter((x) => x.altitudeM > 0).every((x) => x.rotorDeploy === 1)).toBe(true);
    expect(hop.records[hop.records.length - 1].rotorDeploy).toBe(0);
  });

  it('steady cruise draws the analytic 1.35 kWh/km; the whole hop matches the plan within 10 % and the timing model', () => {
    const level = hop.records.filter((x) => x.mode === 'AIR_CRUISE' && x.verticalSpeedMps === 0);
    const a = level[5];
    const b = level[level.length - 5];
    const perKm = (b.batteryNetKWh - a.batteryNetKWh) / ((b.positionM - a.positionM) / 1000);
    expect(Math.abs(perKm - airEnergyPerKm(P('five'))) / airEnergyPerKm(P('five'))).toBeLessThan(0.01);
    expect(Math.abs(hop.energy.airKWh - airHopEnergyKWh(P('five'), 30)) / airHopEnergyKWh(P('five'), 30)).toBeLessThan(0.1);
    const backOnRoad = hop.events.filter((e) => e.to === 'ROAD_READY')[1].timeS;
    const blockMin = (backOnRoad - evt(hop, 'AIR_CLEARANCE').timeS) / 60;
    // the timing model (4 + d/250 x 60 min) is conservative but close
    expect(blockMin).toBeLessThanOrEqual(airHopTimingModelMin(30) + 0.01);
    expect(blockMin).toBeGreaterThan(airHopTimingModelMin(30) - 3);
  });

  it('the Lounge refuses AIR and drives instead', () => {
    const r = runSimulation(cfg('airhop30', { model: 'lounge' }));
    expect(r.events.some((e) => e.type === 'refusal' && /Lounge.*has no rotors/.test(e.message))).toBe(true);
    expect(visited(r, 'ROTORS_OUT')).toBe(false);
    expect(maxAlt(r)).toBe(0);
    expect(r.energy.airKWh).toBe(0);
    expect(r.outcome).toBe('Arrived (with road fallback)');
  });

  it('a take-off request in moving traffic is refused; the pod never leaves the ground', () => {
    const r = runSimulation(cfg('trafficRequest'));
    const ref = r.events.find((e) => e.type === 'refusal')!;
    expect(ref.message).toMatch(/moving traffic/);
    expect(r.records.find((x) => x.timeS >= ref.timeS)!.speedMps).toBeGreaterThan(5); // it was rolling
    expect(visited(r, 'AIR_CLEARANCE')).toBe(false);
    expect(maxAlt(r)).toBe(0);
    expect(r.outcome).toBe('Arrived (with road fallback)');
    // a request from a grid trunk is refused too
    const trunk = runSimulation(cfg('', { route: airRoute(20, { takeoffFrom: 'trunk' }) }));
    expect(trunk.events.some((e) => e.type === 'refusal' && /grid trunk/.test(e.message))).toBe(true);
    expect(maxAlt(trunk)).toBe(0);
  });

  it('weight, clear circle, weather and reserve guards keep the pod on the road', () => {
    const cases: [Partial<Params>, Partial<AirLeg>, RegExp][] = [
      [{ massKg: 1800 }, {}, /maximum take-off mass/],
      [{ massKg: 1950, maxTakeoffKg: 2000 }, {}, /One-rotor-out margin/],
      [{}, { clearCircleM: 20 }, /Clear circle 20 m/],
      [{ windGustMps: 25 }, {}, /Gusts/],
      [{ windSteadyMps: 18 }, {}, /Steady wind/],
      [{ icing: 1 }, {}, /Icing/],
      [{}, { lengthM: 250000 }, /reserve/],
    ];
    for (const [params, leg, re] of cases) {
      const r = runSimulation(cfg('', { params, route: airRoute(20, leg) }));
      expect(
        r.events.some((e) => e.type === 'refusal' && re.test(e.message)),
        String(re),
      ).toBe(true);
      expect(maxAlt(r)).toBe(0);
    }
    // the Duo needs only a 24 m circle
    expect(maxAlt(runSimulation(cfg('', { model: 'duo', route: airRoute(20, { clearCircleM: 24 }) })))).toBeGreaterThan(100);
  });

  it('a 125 km flight (just inside the 130 km planning range) is cleared and lands with at least the 20 % reserve', () => {
    const r = runSimulation(cfg('', { route: airRoute(125) }));
    expect(r.outcome).toBe('Arrived');
    const touch = r.records.find((x) => x.mode === 'ROTORS_STOWED')!;
    expect(touch.batterySOC).toBeGreaterThanOrEqual(0.2);
    expect(r.warnings.join(' ')).not.toMatch(/below the battery reserve/);
  });

  it('Village → port by air → maglev (Őrség chain): 32 km air, then 367 km on its own built-in maglev in a virtual platoon', () => {
    const r = runSimulation(cfg('orseg'));
    expect(r.outcome).toBe('Arrived');
    expect(r.invariantViolations).toEqual([]);
    const m = modesOf(r);
    expect(m.indexOf('LANDING')).toBeLessThan(m.indexOf('GUIDEWAY_ENTRY'));
    for (const s of ['VERTICAL_CLIMB', 'AIR_CRUISE', 'ROTORS_STOWED', 'GUIDEWAY_ENTRY', 'MERGE', 'MAGLEV_CRUISE', 'EXIT', 'GUIDEWAY_EXIT']) expect(m, s).toContain(s);
    expect(Math.abs(Math.max(...r.records.map((x) => x.speedMps)) * 3.6 - 550)).toBeLessThan(0.1);
    // air leg energy close to the plan (16.3 + 32 × 1.35 = 59.6 kWh)
    expect(Math.abs(r.energy.airKWh - airHopEnergyKWh(P('five'), 32)) / airHopEnergyKWh(P('five'), 32)).toBeLessThan(0.1);
    // door to the Pula sled-port exit inside the timing model: air 4 + 32/250 x 60 = 11.7 min, high-speed 9 + 367/550 x 60 = 49 min
    const offSled = r.events.filter((e) => e.to === 'ROAD_READY').pop()!.timeS / 60;
    expect(offSled).toBeLessThan(11.7 + 49 + 2);
    expect(r.records.some((x) => x.onGuideway && x.platoonSize === 12 && x.laneOffset === 1)).toBe(true);
  });
});

describe('air faults', () => {
  it('one of 8 rotors out: re-trimmed to about 477 kW, worst motor 82 kW; the pod lands at the nearest pad, then finishes by road', () => {
    const r = runSimulation(cfg('airhop30', { faults: { rotorOut: { enabled: true } } }));
    expect(r.events.some((e) => e.type === 'fault' && /one of the 8 rotors out/.test(e.message) && /Hover power 47\d kW/.test(e.message) && /worst motor runs at 82 kW of its 100 kW rating/.test(e.message))).toBe(true);
    const m = modesOf(r);
    expect(m.slice(m.indexOf('AIR_CRUISE'))).toEqual(['AIR_CRUISE', 'APPROACH', 'LANDING', 'ROTORS_STOWED', 'ROAD_READY', 'ROAD_DRIVE', 'PARKED']);
    const leg = r.legs[0];
    expect(leg.divertAtM).toBeGreaterThan(0);
    expect(evt(r, 'LANDING').positionM).toBeLessThan(leg.endM - 5000);
    expect(r.outcome).toBe('Arrived (with road fallback)');
    expect(r.invariantViolations).toEqual([]);
    expect(r.records.filter((x) => x.mode === 'LANDING').every((x) => x.rotorsOnline === 7)).toBe(true);
  });

  it('a whole arm lost above 60 m: rotors braked in 0.4 s, whole-pod parachute fired aft and up from the tail deck', () => {
    const r = runSimulation(cfg('airhop30', { faults: { armLost: { enabled: true } } }));
    const fire = evt(r, 'PARACHUTE');
    expect(r.records.find((x) => x.timeS >= fire.timeS)!.altitudeM).toBeGreaterThan(60);
    expect(modesOf(r).slice(-3)).toEqual(['PARACHUTE', 'SAFE_STOP', 'MAINTENANCE']);
    expect(r.records.some((x) => x.parachute)).toBe(true);
    expect(r.outcome).toMatch(/whole-pod parachute/);
    expect(evt(r, 'PARACHUTE').message).toMatch(/tail deck, aft and up/);
    expect(evt(r, 'PARACHUTE').message).toMatch(/0\.4 s/);
    const after = r.records.filter((x) => x.mode === 'PARACHUTE' && x.timeS > fire.timeS + 0.5);
    expect(after.every((x) => x.rotorsOnline === 0)).toBe(true);
    expect(r.invariantViolations).toEqual([]);
  });

  it('an arm lost below 60 m: no parachute, descent on the remaining thrust', () => {
    const nominal = runSimulation(cfg('airhop30'));
    const t = evt(nominal, 'VERTICAL_CLIMB').timeS + 4; // about 20 m up
    const r = runSimulation(cfg('airhop30', { faults: { armLost: { enabled: true, atTimeS: t } } }));
    expect(visited(r, 'PARACHUTE')).toBe(false);
    expect(evt(r, 'ABORT').message).toMatch(/Below 60 m/);
    expect(modesOf(r).slice(-3)).toEqual(['ABORT', 'SAFE_STOP', 'MAINTENANCE']);
    expect(r.records[r.records.length - 1].altitudeM).toBe(0);
  });

  it('battery string fault: one string per rotor, seven rotors fly the one-rotor-out trim, "land now"', () => {
    const r = runSimulation(cfg('airhop30', { faults: { batteryString: { enabled: true } } }));
    expect(r.events.some((e) => /battery string 2 of 8 isolated; it feeds rotor 2/.test(e.message) && /2\.\d C instead of 2\.0 C/.test(e.message))).toBe(true);
    expect(visited(r, 'LANDING')).toBe(true);
    expect(r.outcome).toBe('Arrived (with road fallback)');
  });

  it('Hive link lost: the pod flies its filed plan and arrives', () => {
    const r = runSimulation(cfg('airhop30', { faults: { hiveLinkLost: { enabled: true } } }));
    expect(r.events.some((e) => /filed plan/.test(e.message))).toBe(true);
    expect(r.outcome).toBe('Arrived');
  });

  it('air runs are deterministic', () => {
    const a = runSimulation(cfg('orseg', { faults: { rotorOut: { enabled: true } } }));
    const b = runSimulation(cfg('orseg', { faults: { rotorOut: { enabled: true } } }));
    expect(JSON.stringify(a)).toEqual(JSON.stringify(b));
  });
});
