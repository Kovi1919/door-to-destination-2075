// Playback of a precomputed, deterministic simulation trace.
// The renderer only reads from here; it never writes physical state.
import type { Mode, SimResult, Surface, TelemetryRecord } from '../types';

export interface Sample {
  t: number;
  s: number;
  v: number;
  a: number;
  h: number;
  mode: Mode;
  surface: Surface;
  legIndex: number;
  liftFraction: number;
  wheelLoad: number;
  wheelRetract: number;
  onGuideway: boolean;
  platoonSize: number;
  laneOffset: number;
  platoonGapM: number;
  skidPadContact: boolean;
  rotorDeploy: number;
  rotorTilt: number;
  rotorsOnline: number;
  armsOnline: number;
  parachute: boolean;
  dragN: number;
  rec: TelemetryRecord;
}

export function findIndex(records: TelemetryRecord[], t: number): number {
  let lo = 0;
  let hi = records.length - 1;
  if (t <= records[0].timeS) return 0;
  if (t >= records[hi].timeS) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (records[mid].timeS <= t) lo = mid;
    else hi = mid;
  }
  return lo;
}

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

export function sampleAt(result: SimResult, t: number): Sample {
  const r = result.records;
  const i = findIndex(r, t);
  const a = r[i];
  const b = r[Math.min(i + 1, r.length - 1)];
  const span = b.timeS - a.timeS;
  const f = span > 0 ? Math.min(1, Math.max(0, (t - a.timeS) / span)) : 0;
  return {
    t,
    s: lerp(a.positionM, b.positionM, f),
    v: lerp(a.speedMps, b.speedMps, f),
    a: a.accelMps2,
    h: lerp(a.altitudeM, b.altitudeM, f),
    mode: a.mode,
    surface: a.surface,
    legIndex: a.legIndex,
    liftFraction: lerp(a.liftFraction, b.liftFraction, f),
    wheelLoad: lerp(a.wheelLoad, b.wheelLoad, f),
    wheelRetract: lerp(a.wheelRetract, b.wheelRetract, f),
    onGuideway: a.onGuideway,
    platoonSize: a.platoonSize,
    laneOffset: lerp(a.laneOffset, b.laneOffset, f),
    platoonGapM: a.platoonGapM,
    skidPadContact: a.skidPadContact,
    rotorDeploy: lerp(a.rotorDeploy, b.rotorDeploy, f),
    rotorTilt: lerp(a.rotorTilt, b.rotorTilt, f),
    rotorsOnline: a.rotorsOnline,
    armsOnline: a.armsOnline,
    parachute: a.parachute,
    dragN: lerp(a.dragN, b.dragN, f),
    rec: a,
  };
}

export interface SceneRef {
  kind: 'guideway' | 'air' | 'road';
  /** Pod position in "set" coordinates: entry gate at u = 0, entry bay 0..80, guideway beyond (guideway sets). */
  podU: number;
  /** Arrival sets are mirrored so the pod always moves toward +x on screen. */
  flip: boolean;
  roadOnly: boolean;
  /** Air sets: distance from the pod to the take-off and landing pads (m, along track). */
  padA?: number;
  padB?: number;
}

/** Maps route position to the local 3D set around the nearest active port or air leg. */
export function sceneRef(result: SimResult, sample: Sample, _alignDistM: number): SceneRef {
  // air legs first: the pod is flying or on a pad
  const leg = result.legs[sample.legIndex];
  if (leg && leg.kind === 'air' && (leg.fallbackAtS === undefined || sample.t < leg.fallbackAtS)) {
    return {
      kind: 'air',
      podU: sample.s - leg.startM,
      flip: false,
      roadOnly: false,
      padA: leg.startM - sample.s,
      // a diverted flight lands at the nearest pad, which the scene draws under the pod
      padB: leg.divertAtM !== undefined ? undefined : leg.endM - sample.s,
    };
  }
  let best: SceneRef | null = null;
  let bestDist = Infinity;
  for (const g of result.legs) {
    if (g.kind !== 'guideway') continue;
    if (g.fallbackAtS !== undefined && sample.t >= g.fallbackAtS) continue;
    const dDep = Math.abs(sample.s - g.startM);
    const dArr = Math.abs(sample.s - g.endM);
    if (dDep < bestDist) {
      bestDist = dDep;
      best = { kind: 'guideway', podU: sample.s - g.startM, flip: false, roadOnly: false };
    }
    if (dArr < bestDist) {
      bestDist = dArr;
      best = { kind: 'guideway', podU: g.endM - sample.s, flip: true, roadOnly: false };
    }
  }
  return best ?? { kind: 'road', podU: sample.s - 1e9, flip: false, roadOnly: true };
}

export class PlaybackClock {
  t = 0;
  playing = false;
  /** simulated seconds per real second */
  speed = 20;
}
