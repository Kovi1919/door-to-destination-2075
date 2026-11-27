// Explicit transition table and pure guard functions for the three-mode pod.
// Road, high-speed (the pod's own built-in maglev on a multi-lane highway: no sleds, no trains) and air (v3 roof rotors).
// ABORT and SAFE_STOP are reachable from every guideway state; every flight state can end in a landing,
// an abort or the ballistic parachute.
import type { Mode, Params, TakeoffSite } from '../types';
import { hoverMotorKW, kmhToMps, worstMotorOneOutKW } from './physics';

export const TRANSITIONS: Record<Mode, Mode[]> = {
  PARKED: ['ROAD_READY'],
  ROAD_READY: ['ROAD_DRIVE', 'AIR_CLEARANCE', 'PARKED'],
  ROAD_DRIVE: ['PORT_APPROACH', 'AIR_CLEARANCE', 'PARKED', 'SAFE_STOP'],
  // high-speed mode
  PORT_APPROACH: ['GUIDEWAY_ENTRY', 'ROAD_DRIVE', 'ABORT', 'SAFE_STOP'],
  // into the guide channel on wheels; the track's linear motor takes over; Halbach lift-off at about 50 km/h
  GUIDEWAY_ENTRY: ['MAGLEV_ACCEL', 'ABORT', 'SAFE_STOP'],
  // speed-up lane -> MERGE into the full-speed lane -> cruise (2 s headway; virtual platoon only as the later upgrade) -> EXIT lane -> brake
  MAGLEV_ACCEL: ['MERGE', 'MAGLEV_BRAKE', 'ABORT', 'SAFE_STOP'],
  MERGE: ['MAGLEV_CRUISE', 'MAGLEV_BRAKE', 'ABORT', 'SAFE_STOP'],
  MAGLEV_CRUISE: ['EXIT', 'MAGLEV_BRAKE', 'ABORT', 'SAFE_STOP'],
  EXIT: ['MAGLEV_BRAKE', 'ABORT', 'SAFE_STOP'],
  MAGLEV_BRAKE: ['GUIDEWAY_EXIT', 'ABORT', 'SAFE_STOP'],
  // wheels down below lift-off, roll off the exit lane on the pod's own motors
  GUIDEWAY_EXIT: ['ROAD_READY', 'SAFE_STOP', 'ABORT'],
  // air mode
  AIR_CLEARANCE: ['ROTORS_OUT', 'ROAD_READY'],
  ROTORS_OUT: ['VERTICAL_CLIMB', 'ROTORS_STOWED'],
  VERTICAL_CLIMB: ['TRANSITION', 'LANDING', 'PARACHUTE', 'ABORT'],
  TRANSITION: ['AIR_CRUISE', 'APPROACH', 'PARACHUTE', 'ABORT'],
  AIR_CRUISE: ['APPROACH', 'PARACHUTE', 'ABORT'],
  APPROACH: ['LANDING', 'PARACHUTE', 'ABORT'],
  LANDING: ['ROTORS_STOWED', 'PARACHUTE', 'ABORT'],
  ROTORS_STOWED: ['ROAD_READY'],
  PARACHUTE: ['SAFE_STOP'],
  // emergencies
  ABORT: ['ROAD_READY', 'SAFE_STOP', 'MAINTENANCE'],
  SAFE_STOP: ['ROAD_READY', 'MAINTENANCE'],
  MAINTENANCE: [],
};

export const GUIDEWAY_STATES: Mode[] = ['GUIDEWAY_ENTRY', 'MAGLEV_ACCEL', 'MERGE', 'MAGLEV_CRUISE', 'EXIT', 'MAGLEV_BRAKE', 'GUIDEWAY_EXIT'];
export const MAGLEV_MOTION_STATES: Mode[] = ['MAGLEV_ACCEL', 'MERGE', 'MAGLEV_CRUISE', 'EXIT', 'MAGLEV_BRAKE'];
export const AIR_STATES: Mode[] = ['AIR_CLEARANCE', 'ROTORS_OUT', 'VERTICAL_CLIMB', 'TRANSITION', 'AIR_CRUISE', 'APPROACH', 'LANDING', 'ROTORS_STOWED', 'PARACHUTE'];
export const AIRBORNE_STATES: Mode[] = ['VERTICAL_CLIMB', 'TRANSITION', 'AIR_CRUISE', 'APPROACH', 'LANDING', 'PARACHUTE'];

export const MODE_LABEL: Record<Mode, string> = {
  PARKED: 'Parked',
  ROAD_READY: 'Road ready',
  ROAD_DRIVE: 'Road drive',
  PORT_APPROACH: 'Maglev highway on-ramp',
  GUIDEWAY_ENTRY: 'Enter the guide channel',
  MAGLEV_ACCEL: 'Speed-up lane: accelerate',
  MERGE: 'Merge into the full-speed lane',
  MAGLEV_CRUISE: 'Full-speed lane cruise',
  EXIT: 'Move to the exit lane',
  MAGLEV_BRAKE: 'Exit lane: brake, wheels down',
  GUIDEWAY_EXIT: 'Roll off the highway',
  AIR_CLEARANCE: 'Hive air clearance',
  ROTORS_OUT: 'Roof rotors out',
  VERTICAL_CLIMB: 'Vertical climb',
  TRANSITION: 'Transition to wing-borne flight',
  AIR_CRUISE: 'Air cruise',
  APPROACH: 'Air approach',
  LANDING: 'Vertical landing',
  ROTORS_STOWED: 'Roof rotors stowed',
  PARACHUTE: 'Whole-pod parachute descent',
  ABORT: 'Abort',
  SAFE_STOP: 'Safe stop',
  MAINTENANCE: 'Maintenance / recovery',
};

export function isAllowed(from: Mode, to: Mode): boolean {
  return TRANSITIONS[from].includes(to);
}

export class IllegalTransitionError extends Error {
  constructor(
    public from: Mode,
    public to: Mode,
  ) {
    super(`Illegal transition ${from} -> ${to}`);
  }
}

export function assertTransition(from: Mode, to: Mode): void {
  if (!isAllowed(from, to)) throw new IllegalTransitionError(from, to);
}

export interface GuardResult {
  ok: boolean;
  reason: string;
}

const ok = (reason: string): GuardResult => ({ ok: true, reason });
const refuse = (reason: string): GuardResult => ({ ok: false, reason });

// ---------------------------------------------------------------- high-speed mode (built-in maglev, multi-lane highway)

/** ROAD_DRIVE -> PORT_APPROACH: a highway slot must be reserved and the segment free. */
export function guardApproach(reserved: boolean, segmentFree: boolean): GuardResult {
  if (!reserved) return refuse('Guideway reservation cancelled: highway slot withdrawn, approach refused, pod remains in road mode.');
  if (!segmentFree) return refuse('Guideway segment not free: approach refused, pod remains in road mode.');
  return ok('Highway slot reserved and guideway segment clear: on-ramp approach authorised.');
}

/** PORT_APPROACH -> GUIDEWAY_ENTRY: speed at the entry gate must not exceed the entry limit. */
export function guardGate(speedMps: number, p: Params): GuardResult {
  const limit = kmhToMps(p.transitionMaxKmh);
  const kmh = speedMps * 3.6;
  if (speedMps > limit + 0.1)
    return refuse(`Approach at ${kmh.toFixed(1)} km/h exceeds the ${p.transitionMaxKmh} km/h transition limit: guideway entry refused, linear motor not engaged.`);
  return ok(`Gate speed ${kmh.toFixed(1)} km/h within ${p.transitionMaxKmh} km/h: guided entry into the speed-up lane on wheels.`);
}

/** GUIDEWAY_ENTRY -> MAGLEV_ACCEL: the pod is centred in the guide channel (its skids between the track's magnet strips). */
export function guardAlign(lateralErrorMm: number, speedMps: number, p: Params): GuardResult {
  if (speedMps > kmhToMps(p.transitionMaxKmh) + 1e-6) return refuse('Alignment refused: speed above the entry limit.');
  if (lateralErrorMm > p.alignToleranceMm) return refuse(`Lateral error ${lateralErrorMm.toFixed(1)} mm in the guide channel exceeds tolerance ${p.alignToleranceMm} mm.`);
  return ok(`Pod centred in the guide channel: lateral error ${lateralErrorMm.toFixed(1)} mm within ${p.alignToleranceMm} mm.`);
}

/** -> MAGLEV_ACCEL. Never accelerate on an unreserved segment, or with the pod off-centre in the guide channel. */
export function guardAccelerate(aligned: boolean, reserved: boolean): GuardResult {
  if (!reserved) return refuse('Segment not reserved: propulsion refused.');
  if (!aligned) return refuse('Pod not centred in the guide channel: the linear motor is not engaged.');
  return ok('Centred, segment reserved: the track’s linear motor engaged.');
}

/** Wheels may only retract once the passive Halbach skids carry the whole weight. */
export function guardWheelsUp(liftFraction: number): GuardResult {
  if (liftFraction < 0.999) return refuse(`Halbach lift ${(liftFraction * 100).toFixed(0)} % of the weight: wheels stay down.`);
  return ok('Full Halbach lift: wheels retracting into the fairings.');
}

/** Wheels may only extend below 1.5 × the lift-off speed (never at cruise speed). */
export function guardWheelsDown(speedMps: number, p: Params): GuardResult {
  const lim = 1.5 * kmhToMps(p.liftoffKmh);
  if (speedMps > lim + 1e-6) return refuse(`Speed ${(speedMps * 3.6).toFixed(0)} km/h above ${(lim * 3.6).toFixed(0)} km/h: wheels stay retracted.`);
  return ok('Below 1.5 × lift-off speed: wheels may extend.');
}

export interface CruiseDecision {
  cruiseKmh: number;
  messages: string[];
  research: boolean;
}

/**
 * Resolves the permitted cruise speed: guideway max, the optional solo-pod limit and the research envelope.
 * Since J35 the solo limit defaults to 600 km/h (no cap): a lone pod at 600 km/h is safe (block braking at the 2 s
 * baseline headway); it only costs more energy than a pod in the later-upgrade virtual platoon, which the energy figures show.
 */
export function resolveCruise(requestedKmh: number, platoonSize: number, p: Params, research: boolean): CruiseDecision {
  const messages: string[] = [];
  let cruise = requestedKmh;
  const max = research ? p.researchMaxKmh : p.maglevMaxKmh;
  if (cruise > max) {
    messages.push(`Requested ${requestedKmh} km/h exceeds the ${research ? 'research' : 'guideway'} maximum ${max} km/h: limited to ${max} km/h.`);
    cruise = max;
  }
  if (platoonSize <= 1 && cruise > p.soloMaxKmh) {
    messages.push(`Solo pod limited to ${p.soloMaxKmh} km/h by the solo-limit parameter (requested ${requestedKmh} km/h).`);
    cruise = p.soloMaxKmh;
  }
  if (research && cruise > p.maglevMaxKmh) {
    messages.push(`RESEARCH SCENARIO: ${cruise} km/h is outside the 500-600 km/h design envelope and UNVALIDATED (drag, noise, energy, geometry, stopping distance).`);
  }
  return { cruiseKmh: cruise, messages, research };
}

// ---------------------------------------------------------------- air mode

const FORBIDDEN_SITES: Partial<Record<TakeoffSite, string>> = {
  traffic: 'No take-off from moving traffic: the Hive sends the pod to the next lay-by pad or clear spot first',
  trunk: 'No take-off from a grid trunk',
  guideway: 'No take-off from the maglev guideway',
};

/** A take-off request: never from moving traffic, trunks or the guideway; the pod must be stopped. */
export function guardTakeoffRequest(site: TakeoffSite, speedMps: number): GuardResult {
  const forbidden = FORBIDDEN_SITES[site];
  if (forbidden) return refuse(`${forbidden}: air request refused.`);
  if (speedMps > 0.1) return refuse(`Pod moving at ${(speedMps * 3.6).toFixed(0)} km/h: no take-off from moving traffic. Air request refused.`);
  return ok(`Pod stopped at a ${site.replace('-', ' ')}: air request sent to the Hive.`);
}

export interface AirClearanceInput {
  modelName: string;
  siteClearCircleM: number;
  socKWh: number;
  packKWh: number;
  neededKWh: number;
}

/**
 * AIR_CLEARANCE -> ROTORS_OUT: the Hive checks rotors, weight, the clear circle, the weather and the battery reserve.
 * The first failed check is returned; the pod then stays on the road.
 */
export function guardAirClearance(x: AirClearanceInput, p: Params): GuardResult {
  if (p.rotorDiameterM <= 0 || p.maxTakeoffKg <= 0) return refuse(`${x.modelName} has no rotors: air mode unavailable (road and high-speed only).`);
  if (p.massKg > p.maxTakeoffKg + 1e-9) return refuse(`Weight ${p.massKg.toFixed(0)} kg above the ${p.maxTakeoffKg.toFixed(0)} kg maximum take-off mass: flight refused.`);
  const worst = worstMotorOneOutKW(p);
  if (worst > p.motorRatingKW + 1e-9)
    return refuse(`One-rotor-out margin: the worst motor would need ${worst.toFixed(0)} kW against its ${p.motorRatingKW} kW rating at ${p.massKg.toFixed(0)} kg. Flight refused.`);
  if (x.siteClearCircleM + 1e-9 < p.clearCircleRequiredM)
    return refuse(`Clear circle ${x.siteClearCircleM.toFixed(0)} m is smaller than the required ${p.clearCircleRequiredM.toFixed(0)} m: flight refused.`);
  if (p.icing >= 0.5) return refuse('Icing conditions: air mode closed.');
  if (p.windSteadyMps > p.windLimitMps) return refuse(`Steady wind ${p.windSteadyMps} m/s above the ${p.windLimitMps} m/s limit: air mode closed.`);
  if (p.windGustMps > p.gustLimitMps) return refuse(`Gusts ${p.windGustMps} m/s above the ${p.gustLimitMps} m/s limit: air mode closed.`);
  const reserveKWh = p.airReserveFraction * x.packKWh;
  if (x.socKWh - x.neededKWh < reserveKWh - 1e-9)
    return refuse(
      `Battery reserve: the flight needs ${x.neededKWh.toFixed(1)} kWh and would leave ${(x.socKWh - x.neededKWh).toFixed(1)} kWh, below the ${(p.airReserveFraction * 100).toFixed(0)} % reserve (${reserveKWh.toFixed(1)} kWh). Flight refused.`,
    );
  return ok(
    `Hive clearance granted: rotors, ${p.massKg.toFixed(0)} kg ≤ ${p.maxTakeoffKg.toFixed(0)} kg (hover ${hoverMotorKW(p).toFixed(0)} kW a motor, ${worst.toFixed(0)} of ${p.motorRatingKW} kW with one rotor out), clear circle ${x.siteClearCircleM.toFixed(0)} m, wind ${p.windSteadyMps}/${p.windGustMps} m/s, ` +
      `${x.neededKWh.toFixed(1)} kWh planned with ${(x.socKWh - x.neededKWh).toFixed(1)} kWh left (reserve ${reserveKWh.toFixed(1)} kWh). Landing spot and fallback spot reserved.`,
  );
}

/**
 * MAGLEV_ACCEL -> MERGE: the Hive holds a slot in the full-speed lane (2 s headway at the baseline; a platoon slot only in the later upgrade); the pod may only move across when the
 * gaps to the pods ahead of and behind the slot are at least the safe gap and the speeds match.
 */
export function guardMerge(slotGapM: number, safeGapM: number, speedErrorMps: number): GuardResult {
  if (Math.abs(speedErrorMps) > 0.5) return refuse(`Speed differs from the full-speed lane by ${(Math.abs(speedErrorMps) * 3.6).toFixed(1)} km/h: merge held in the speed-up lane.`);
  if (slotGapM + 1e-9 < safeGapM) return refuse(`Slot gap ${slotGapM.toFixed(1)} m is below the safe gap ${safeGapM.toFixed(1)} m: merge held in the speed-up lane.`);
  return ok(`Slot gap ${slotGapM.toFixed(1)} m ≥ safe gap ${safeGapM.toFixed(1)} m, speeds matched: merging into the full-speed lane.`);
}
