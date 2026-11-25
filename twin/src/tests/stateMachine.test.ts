import { describe, it, expect } from 'vitest';
import {
  TRANSITIONS,
  AIRBORNE_STATES,
  isAllowed,
  assertTransition,
  IllegalTransitionError,
  guardAccelerate,
  guardAirClearance,
  guardApproach,
  guardGate,
  guardAlign,
  guardWheelsDown,
  guardWheelsUp,
  guardTakeoffRequest,
  guardMerge,
  resolveCruise,
} from '../simulation/stateMachine';
import { DEFAULT_PARAMS, paramsForModel } from '../data/params';
import { kmhToMps } from '../simulation/physics';
import type { Mode } from '../types';

const p = DEFAULT_PARAMS;

describe('transition table', () => {
  it('rejects illegal transitions', () => {
    const illegal: [Mode, Mode][] = [
      ['PARKED', 'MAGLEV_ACCEL'],
      ['ROAD_DRIVE', 'MAGLEV_CRUISE'],
      ['ROAD_DRIVE', 'GUIDEWAY_ENTRY'],
      ['PORT_APPROACH', 'MAGLEV_ACCEL'],
      ['GUIDEWAY_ENTRY', 'MAGLEV_CRUISE'],
      ['GUIDEWAY_ENTRY', 'MERGE'],
      ['MAGLEV_CRUISE', 'GUIDEWAY_EXIT'],
      ['MAGLEV_CRUISE', 'ROAD_DRIVE'],
      ['GUIDEWAY_EXIT', 'MAGLEV_ACCEL'],
      ['MAINTENANCE', 'ROAD_READY'],
      // air
      ['ROAD_DRIVE', 'VERTICAL_CLIMB'],
      ['AIR_CLEARANCE', 'VERTICAL_CLIMB'],
      ['ROTORS_OUT', 'AIR_CRUISE'],
      ['AIR_CRUISE', 'LANDING'],
      ['AIR_CRUISE', 'ROAD_DRIVE'],
      ['LANDING', 'ROAD_READY'],
      ['MAGLEV_CRUISE', 'AIR_CLEARANCE'],
      ['PARACHUTE', 'ROAD_READY'],
    ];
    for (const [a, b] of illegal) {
      expect(isAllowed(a, b), `${a}->${b}`).toBe(false);
      expect(() => assertTransition(a, b)).toThrow(IllegalTransitionError);
    }
  });

  it('allows the nominal road - own maglev - speed-up lane - MERGE - full-speed lane - EXIT - road sequence', () => {
    const seq: Mode[] = [
      'PARKED',
      'ROAD_READY',
      'ROAD_DRIVE',
      'PORT_APPROACH',
      'GUIDEWAY_ENTRY',
      'MAGLEV_ACCEL',
      'MERGE',
      'MAGLEV_CRUISE',
      'EXIT',
      'MAGLEV_BRAKE',
      'GUIDEWAY_EXIT',
      'ROAD_READY',
      'ROAD_DRIVE',
      'PARKED',
    ];
    for (let i = 1; i < seq.length; i++) expect(isAllowed(seq[i - 1], seq[i]), `${seq[i - 1]}->${seq[i]}`).toBe(true);
  });

  it('allows the nominal air sequence', () => {
    const seq: Mode[] = ['ROAD_READY', 'AIR_CLEARANCE', 'ROTORS_OUT', 'VERTICAL_CLIMB', 'TRANSITION', 'AIR_CRUISE', 'APPROACH', 'LANDING', 'ROTORS_STOWED', 'ROAD_READY'];
    for (let i = 1; i < seq.length; i++) expect(isAllowed(seq[i - 1], seq[i]), `${seq[i - 1]}->${seq[i]}`).toBe(true);
    expect(isAllowed('ROAD_DRIVE', 'AIR_CLEARANCE')).toBe(true);
    expect(isAllowed('AIR_CLEARANCE', 'ROAD_READY')).toBe(true); // refusal keeps the pod on the road
  });

  it('ABORT and SAFE_STOP are reachable from every guideway state', () => {
    for (const m of ['PORT_APPROACH', 'GUIDEWAY_ENTRY', 'MAGLEV_ACCEL', 'MERGE', 'MAGLEV_CRUISE', 'EXIT', 'MAGLEV_BRAKE', 'GUIDEWAY_EXIT'] as Mode[]) {
      expect(TRANSITIONS[m]).toContain('SAFE_STOP');
      expect(TRANSITIONS[m]).toContain('ABORT');
    }
  });

  it('every airborne state can reach the ballistic parachute and an abort', () => {
    for (const m of AIRBORNE_STATES.filter((x) => x !== 'PARACHUTE')) {
      expect(TRANSITIONS[m], m).toContain('PARACHUTE');
      expect(TRANSITIONS[m], m).toContain('ABORT');
    }
    expect(TRANSITIONS.PARACHUTE).toEqual(['SAFE_STOP']);
  });
});

describe('guards (built-in maglev highway)', () => {
  it('the linear motor only takes a centred pod on a reserved segment', () => {
    expect(guardAccelerate(false, true).ok).toBe(false);
    expect(guardAccelerate(true, false).ok).toBe(false);
    expect(guardAccelerate(true, true).ok).toBe(true);
  });

  it('wheels retract only at full Halbach lift and extend only below 1.5 × lift-off speed', () => {
    expect(guardWheelsUp(0.6).ok).toBe(false);
    expect(guardWheelsUp(1).ok).toBe(true);
    expect(guardWheelsDown(kmhToMps(550), p).ok).toBe(false);
    expect(guardWheelsDown(kmhToMps(80), p).ok).toBe(false);
    expect(guardWheelsDown(kmhToMps(70), p).ok).toBe(true);
  });

  it('never enters an unreserved segment', () => {
    expect(guardApproach(false, true).ok).toBe(false);
    expect(guardApproach(true, false).ok).toBe(false);
    expect(guardApproach(true, true).ok).toBe(true);
    expect(guardAccelerate(true, false).ok).toBe(false);
  });

  it('refuses a gate speed above the transition speed', () => {
    const r = guardGate(kmhToMps(60), p);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/transition limit/);
    expect(guardGate(kmhToMps(20), p).ok).toBe(true);
  });

  it('a pod off-centre in the guide channel is refused', () => {
    expect(guardAlign(45, 0, p).ok).toBe(false);
    expect(guardAlign(5, 0, p).ok).toBe(true);
  });

  it('no solo cap any more (J35): a solo pod may run 550 km/h; the optional limit still works when set', () => {
    expect(resolveCruise(550, 1, p, false).cruiseKmh).toBe(550);
    expect(resolveCruise(550, 1, p, false).messages).toEqual([]);
    const d = resolveCruise(550, 1, { ...p, soloMaxKmh: 400 }, false);
    expect(d.cruiseKmh).toBe(400);
    expect(d.messages.join(' ')).toMatch(/Solo/);
  });

  it('no sleds and no coupling: MERGE and EXIT lanes replace them', () => {
    for (const gone of ['COUPLE', 'DRIVE_ONTO_SLED', 'SLED_LOCK', 'LEVITATION_ENGAGE', 'SLED_SETTLE', 'DRIVE_OFF_SLED']) expect(Object.keys(TRANSITIONS)).not.toContain(gone);
    expect(isAllowed('MAGLEV_ACCEL', 'MERGE')).toBe(true);
    expect(isAllowed('MAGLEV_CRUISE', 'EXIT')).toBe(true);
    expect(isAllowed('EXIT', 'MAGLEV_BRAKE')).toBe(true);
    expect(isAllowed('MAGLEV_ACCEL', 'MAGLEV_CRUISE')).toBe(false); // never straight into the full-speed lane
    expect(isAllowed('MAGLEV_CRUISE', 'GUIDEWAY_EXIT')).toBe(false); // never leave from the full-speed lane
  });

  it('merge is held unless the slot gap is at least the safe gap and the speeds match', () => {
    expect(guardMerge(6, 5.06, 0).ok).toBe(true);
    expect(guardMerge(4, 5.06, 0).ok).toBe(false);
    expect(guardMerge(6, 5.06, 2).ok).toBe(false);
  });

  it('a coupled train may cruise at 550 km/h; requests above 600 are limited', () => {
    expect(resolveCruise(550, 12, p, false).cruiseKmh).toBe(550);
    expect(resolveCruise(800, 12, p, false).cruiseKmh).toBe(600);
  });

  it('800 km/h is only reachable in the research scenario and is flagged unvalidated', () => {
    const d = resolveCruise(800, 12, p, true);
    expect(d.cruiseKmh).toBe(800);
    expect(d.messages.join(' ')).toMatch(/UNVALIDATED/);
  });
});

describe('guards (air mode)', () => {
  const base = { modelName: 'X-75 Five Air', siteClearCircleM: 30, socKWh: 240, packKWh: 240, neededKWh: 45 };

  it('a take-off request from moving traffic, a trunk or the guideway is refused', () => {
    expect(guardTakeoffRequest('traffic', kmhToMps(40)).ok).toBe(false);
    expect(guardTakeoffRequest('traffic', 0).reason).toMatch(/moving traffic/);
    expect(guardTakeoffRequest('street', kmhToMps(30)).reason).toMatch(/moving traffic/);
    expect(guardTakeoffRequest('trunk', 0).ok).toBe(false);
    expect(guardTakeoffRequest('guideway', 0).ok).toBe(false);
    expect(guardTakeoffRequest('lay-by', 0).ok).toBe(true);
    expect(guardTakeoffRequest('doorstep', 0).ok).toBe(true);
  });

  it('the Lounge (no rotors) is refused', () => {
    const r = guardAirClearance({ ...base, modelName: 'X-75 Lounge' }, paramsForModel(p, 'lounge'));
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/Lounge has no rotors/);
  });

  it('checks weight, clear circle, weather and the battery reserve', () => {
    const five = paramsForModel(p, 'five');
    expect(guardAirClearance(base, five).ok).toBe(true);
    expect(guardAirClearance(base, { ...five, massKg: 1750 }).reason).toMatch(/maximum take-off mass/);
    expect(guardAirClearance(base, { ...five, massKg: 1850, maxTakeoffKg: 1900 }).ok).toBe(true); // 93 kW inside the 100 kW rating
    expect(guardAirClearance(base, { ...five, massKg: 1950, maxTakeoffKg: 2000 }).reason).toMatch(/One-rotor-out margin/);
    expect(guardAirClearance(base, five).reason).toMatch(/82 of 100 kW with one rotor out/);
    expect(guardAirClearance({ ...base, siteClearCircleM: 26 }, five).reason).toMatch(/Clear circle/);
    expect(guardAirClearance({ ...base, siteClearCircleM: 24 }, paramsForModel(p, 'duo')).ok).toBe(true);
    expect(guardAirClearance(base, { ...five, windSteadyMps: 16 }).reason).toMatch(/Steady wind/);
    expect(guardAirClearance(base, { ...five, windGustMps: 21 }).reason).toMatch(/Gusts/);
    expect(guardAirClearance(base, { ...five, icing: 1 }).reason).toMatch(/Icing/);
    expect(guardAirClearance({ ...base, neededKWh: 200 }, five).reason).toMatch(/reserve/);
    expect(guardAirClearance({ ...base, neededKWh: 192 }, five).ok).toBe(true); // exactly down to the 20 % reserve
  });
});
