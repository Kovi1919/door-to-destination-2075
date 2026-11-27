// Deterministic fixed-step simulation engine (pure TypeScript, no DOM, no Math.random).
// Rendering never touches this state: the UI plays back the recorded telemetry.
//
// Three modes:
//  - road: battery-electric, wheels in fairings;
//  - high-speed: the pod's OWN built-in maglev (passive Halbach skids under the floor) on a multi-lane maglev highway:
//    enter on wheels, the track's linear motor drives the pod, lift-off at about 50 km/h, wheels retract, speed-up lane,
//    MERGE into the full-speed lane (2 s headway baseline; virtual platoon only as the later upgrade), EXIT lane, wheels down, roll off. No sleds, no trains.
//  - air (v3 roof rotors): rail doors open, four arms rise from the roof into an X, the blades of 8 coaxial rotors
//    unfold; vertical climb to the lift-column height, transition, 250 km/h cruise (350 km/h for hops of 60 to about 105 km, J105) with the rotor pods tilted about 11°
//    (the rotors keep lifting: no wings), approach, vertical landing, rotors stowed back into the roof rails.
import type {
  AirLeg,
  EnergyTotals,
  EventType,
  FaultConfig,
  FaultKey,
  FaultSpec,
  Leg,
  LegSummary,
  Mode,
  Params,
  SimConfig,
  SimEvent,
  SimResult,
  Surface,
  TelemetryRecord,
} from '../types';
import { PARAM_SET_VERSION } from '../data/params';
import { MODELS } from '../data/models';
import {
  G,
  J_PER_KWH,
  airCruiseShaftW,
  airHopCruiseKmh,
  airHopEnergyKWh,
  climbPowerW,
  dragForce,
  gradeForce,
  guidewayMassKg,
  halbachDragN,
  halbachLiftFraction,
  hoverPowerW,
  hoverMotorKW,
  worstMotorOneOutKW,
  kmhToMps,
  rollingForce,
  platoonCdAPerPod,
  platoonFeasible,
  platoonGap,
  headwaySpacingM,
  safeGapM,
  usableBatteryKWh,
} from './physics';
import {
  AIRBORNE_STATES,
  AIR_STATES,
  MAGLEV_MOTION_STATES,
  assertTransition,
  guardAccelerate,
  guardAirClearance,
  guardAlign,
  guardApproach,
  guardGate,
  guardWheelsDown,
  guardWheelsUp,
  guardMerge,
  guardTakeoffRequest,
  resolveCruise,
} from './stateMachine';

/** Small deterministic PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Emergency = null | 'alignment' | 'portPowerLoss' | 'lossOfLift' | 'powerLoss' | 'battery' | 'invalid' | 'armLost' | 'armLostLow';
type LegKind = 'road' | 'guideway' | 'air' | 'fallback' | 'none';

const EMPTY: string[] = [];
const MAX_SIM_TIME_S = 6 * 3600;
const RECORD_EVERY = 10; // 0.2 s at 20 ms
const AIR_FAULT_DELAY_S = 20; // default air fault time after cruise start
const STRINGS = 8; // one battery string per rotor
const ENTRY_HANDSHAKE_S = 3; // linear-motor lock-on and slot confirmation at the entry line

export const FAULT_KEYS: FaultKey[] = ['reservationCancelled', 'misalignment', 'lossOfLift', 'guidewayPowerLoss', 'rotorOut', 'armLost', 'batteryString', 'hiveLinkLost'];

export function scenarioIdOf(cfg: SimConfig): string {
  const f = cfg.faults;
  const ft = (k: FaultKey, s: FaultSpec | undefined) => (s?.enabled ? `${k}@${s.atTimeS ?? 'default'}` : '');
  const faults = FAULT_KEYS.map((k) => ft(k, f[k])).filter(Boolean).join('+') || 'nofault';
  return `${cfg.route.id}|${cfg.modelId}|platoon${cfg.platoonSize}|${faults}|seed${cfg.params.seed}`;
}

const NO_FAULT: FaultSpec = { enabled: false };

export class Simulator {
  readonly p: Params;
  readonly cfg: SimConfig;
  readonly faults: FaultConfig;
  readonly legs: Leg[];
  readonly legStart: number[];
  readonly legEnd: number[];
  /** Virtual platoon size the Hive offers in the full-speed lane (1 = solo). */
  readonly platoon: number;
  private rng: () => number;

  // kinematic state
  t = 0;
  s = 0;
  v = 0;
  a = 0;
  h = 0; // altitude above ground, m
  vz = 0; // vertical speed, m/s
  mode: Mode = 'PARKED';
  modeT = 0;
  legIndex = 0;
  stepCount = 0;

  // built-in maglev state
  liftFraction = 0; // Halbach lift as a share of the weight
  wheelLoad = 1; // share of the weight on the wheels
  wheelRetract = 0; // 0 down, 1 retracted
  onGuideway = false;
  private liftoffLogged = false;
  private touchdownLogged = false;
  platoonNow = 1; // pods in the pod's platoon right now
  laneOffset = 0; // 0 speed-up / exit lane, 1 full-speed lane
  gapNow = 0;
  skidPadContact = false;
  guidewayPowered = true;

  // air state
  rotorDeploy = 0;
  rotorTilt = 0;
  parachute = false;
  rotorsOnline = 8;
  armsOnline = 4;
  airDivert: null | 'rotorOut' | 'batteryString' = null;
  approachTargetM: number | null = null;
  airPowerW = 0;
  stringsOnline = STRINGS;
  airTakeoffSoc: number | null = null;

  emergency: Emergency = null;
  phase = 0; // sub-phase inside a mode
  alignAttempts = 0;
  approachRequested = false;
  cruiseMps = 0;
  cruiseStartT: number | null = null;
  airCruiseStartT: number | null = null;
  research = false;
  valid = true;
  private misalignedPort = false;

  // energy (J) and battery
  socKWh: number;
  readonly usableKWh: number;
  e = { batteryDrawn: 0, batteryRegen: 0, batteryCharged: 0, trackCharge: 0, wayside: 0, recovered: 0, drivetrainLoss: 0, motorLoss: 0, brakeDissipated: 0, levitation: 0, aeroWork: 0, air: 0, kineticReleased: 0 };
  lastDragN = 0;
  lastTractionKW = 0;
  lastOnboardKW = 0;
  lastWaysideKW = 0;

  fallbackAt: (number | undefined)[];
  divertAt: (number | undefined)[];
  cruiseUsed: (number | undefined)[];
  faultFired: Record<FaultKey, boolean> = {
    reservationCancelled: false,
    misalignment: false,
    lossOfLift: false,
    guidewayPowerLoss: false,
    rotorOut: false,
    armLost: false,
    batteryString: false,
    hiveLinkLost: false,
  };

  events: SimEvent[] = [];
  records: TelemetryRecord[] = [];
  warnings = new Set<string>();
  finished = false;
  outcome = 'Running';
  private modeChanged = false;

  constructor(cfg: SimConfig) {
    this.cfg = cfg;
    this.p = { ...cfg.params, ...(cfg.route.paramOverrides ?? {}) };
    this.faults = { ...Object.fromEntries(FAULT_KEYS.map((k) => [k, NO_FAULT])), ...cfg.faults } as FaultConfig;
    this.legs = cfg.route.legs;
    this.platoon = Math.max(1, Math.floor(cfg.platoonSize));
    this.research = !!cfg.route.research;
    this.rng = mulberry32(this.p.seed);
    this.legStart = [];
    this.legEnd = [];
    let acc = 0;
    for (const l of this.legs) {
      this.legStart.push(acc);
      acc += l.lengthM;
      this.legEnd.push(acc);
    }
    this.fallbackAt = this.legs.map(() => undefined);
    this.divertAt = this.legs.map(() => undefined);
    this.cruiseUsed = this.legs.map(() => undefined);
    this.usableKWh = usableBatteryKWh(this.p);
    this.socKWh = this.usableKWh;
    if (this.research) this.warnings.add('RESEARCH SCENARIO: UNVALIDATED');
    this.record();
  }

  // ------------------------------------------------------------------ helpers
  private event(type: EventType, message: string, extra: Partial<SimEvent> = {}) {
    this.events.push({ timeS: round3(this.t), positionM: round3(this.s), type, mode: this.mode, message, ...extra });
  }

  private go(to: Mode, message: string, type: EventType = 'transition') {
    const from = this.mode;
    assertTransition(from, to);
    this.mode = to;
    this.modeT = 0;
    this.phase = 0;
    this.modeChanged = true;
    this.event(type, message, { from, to, mode: to });
  }

  private faultActive(k: FaultKey): boolean {
    const f = this.faults[k];
    if (!f.enabled || this.faultFired[k]) return false;
    return this.t + 1e-9 >= (f.atTimeS ?? 0);
  }

  private legKind(i: number): LegKind {
    const l = this.legs[i];
    if (!l) return 'none';
    if (l.kind === 'road') return 'road';
    return this.fallbackAt[i] !== undefined ? 'fallback' : l.kind;
  }

  private airLeg(): AirLeg | null {
    const l = this.legs[this.legIndex];
    return l && l.kind === 'air' ? l : null;
  }

  /** Cruise speed of the current air leg (J105 two-speed rule: 350 km/h for hops of 60 to about 105 km, else 250), km/h. */
  private hopKmh(): number {
    const l = this.airLeg();
    return l ? airHopCruiseKmh(this.p, l.lengthM / 1000) : this.p.airCruiseKmh;
  }

  private roadLimitMps(i: number): number {
    const l = this.legs[i];
    if (!l) return 0;
    const lim = l.kind === 'road' ? l.limitKmh : this.p.roadServiceKmh;
    return kmhToMps(Math.min(lim, this.p.restrictedRoadKmh));
  }

  private gradeOf(i: number): number {
    const l = this.legs[i];
    return l && l.kind === 'road' ? (l.gradePercent ?? 0) : 0;
  }

  private remInLeg(): number {
    return this.legEnd[this.legIndex] - this.s;
  }

  /** Remaining maglev distance: the pod slows to the exit speed one bay length before the guideway leg end. */
  private maglevRem(): number {
    return this.legEnd[this.legIndex] - this.p.alignDistM - this.s;
  }

  private movingMass(): number {
    return guidewayMassKg(this.p);
  }

  /** Passive lift follows speed; wheels retract only at full lift and extend again below 1.5 × lift-off speed. */
  private maglevWheels(dt: number, braking: boolean) {
    const p = this.p;
    if (this.skidPadContact) return;
    this.liftFraction = halbachLiftFraction(p, this.v);
    const wantDown = braking && guardWheelsDown(this.v, p).ok;
    if (wantDown) {
      this.wheelRetract = Math.max(0, this.wheelRetract - dt / p.wheelRetractTimeS);
      if (this.wheelRetract <= 0 && !this.touchdownLogged && this.liftFraction < 1) {
        this.touchdownLogged = true;
        this.event('info', `Wheels down and locked at ${(this.v * 3.6).toFixed(0)} km/h; the Halbach lift fades below ${p.liftoffKmh} km/h and the wheels take the weight.`);
      }
    } else if (guardWheelsUp(this.liftFraction).ok) {
      if (!this.liftoffLogged) {
        this.liftoffLogged = true;
        this.event('info', `Lift-off at ${(this.v * 3.6).toFixed(0)} km/h: the passive Halbach skids carry the pod (gap about ${p.nominalGapMm} mm); wheels retracting into the fairings.`);
      }
      this.wheelRetract = Math.min(1, this.wheelRetract + dt / p.wheelRetractTimeS);
    }
    // the wheels carry whatever the skids do not, but only when they are down
    this.wheelLoad = this.wheelRetract <= 1e-6 ? 1 - this.liftFraction : 0;
  }

  surface(): Surface {
    const i = Math.min(this.legIndex, this.legs.length - 1);
    const kind = this.legKind(i);
    if (kind === 'air') return 'air';
    if (kind === 'guideway') {
      const local = this.s - this.legStart[i];
      const rem = this.legEnd[i] - this.s;
      if (local <= this.p.alignDistM + 0.5 && this.v < 10) return 'port';
      if (rem <= this.p.alignDistM + 50 && this.emergency === null && this.v < 10 && this.mode !== 'MAGLEV_ACCEL') return 'port';
      return 'guideway';
    }
    return 'road';
  }

  /** Exact deceleration needed to reach vEnd at the end of `rem` metres. */
  private needDecel(vEnd: number, rem: number): number {
    if (this.v <= vEnd) return 0;
    return (this.v * this.v - vEnd * vEnd) / (2 * Math.max(rem, 0.01));
  }

  private roadAccel(limit: number, vEnd: number, rem: number): number {
    const p = this.p;
    const m = p.massKg;
    const decel = p.roadComfortDecelG * G;
    const fRes = dragForce(p.airDensityKgM3, p.cdA_m2, this.v) + rollingForce(p.roadCrr, m, this.gradeOf(this.legIndex)) + gradeForce(m, this.gradeOf(this.legIndex));
    const aPow = this.v > 0.5 ? ((p.roadMaxPowerKW * 1000) / this.v - fRes) / m : Infinity;
    const aMax = Math.min(p.roadMaxAccelG * G, aPow);
    if (this.socKWh <= 0) return -decel;
    const need = this.needDecel(vEnd, rem);
    if (need >= decel * 0.98) return -Math.min(need, decel * 2.5);
    const target = Math.min(limit, Math.sqrt(vEnd * vEnd + 2 * decel * Math.max(rem, 0)));
    return clamp((target - this.v) / 0.8, -decel, aMax);
  }

  private roadEndSpeed(): number {
    const i = this.legIndex;
    const l = this.legs[i];
    const nextKind = this.legKind(i + 1);
    if (nextKind === 'none') return 0;
    if (l.kind === 'road' && l.stopAtEnd) return 0;
    if (nextKind === 'guideway') return kmhToMps(this.p.approachSpeedKmh);
    if (nextKind === 'air') {
      const next = this.legs[i + 1] as AirLeg;
      // A mid-journey request from moving traffic keeps rolling (and is refused); otherwise the pod stops on the spot.
      if (next.takeoffFrom !== 'traffic') return 0;
    }
    return Math.min(this.roadLimitMps(i), this.roadLimitMps(i + 1));
  }

  // ------------------------------------------------------------------ faults
  private handleFaults() {
    const p = this.p;
    const inMotion = MAGLEV_MOTION_STATES.includes(this.mode);
    const portLev = this.mode === 'GUIDEWAY_ENTRY' && this.phase >= 1;
    const airborne = ['VERTICAL_CLIMB', 'TRANSITION', 'AIR_CRUISE', 'APPROACH'].includes(this.mode) && this.h > 0.5;
    const defaultTrig = this.cruiseStartT !== null ? this.cruiseStartT + p.cruiseFaultDelayS : Infinity;
    const defaultAirTrig = this.airCruiseStartT !== null ? this.airCruiseStartT + AIR_FAULT_DELAY_S : Infinity;
    const trig = (k: FaultKey, def: number) => {
      const f = this.faults[k];
      if (!f.enabled || this.faultFired[k]) return false;
      return this.t + 1e-9 >= (f.atTimeS ?? def);
    };

    // ---- guideway faults
    if (trig('lossOfLift', defaultTrig) && inMotion && this.emergency === null) {
      this.faultFired.lossOfLift = true;
      const kmh = this.v * 3.6;
      const a = p.emergencyBrakeG * G;
      const dist = (this.v * this.v) / (2 * a);
      this.event('fault', `FAULT: loss of lift at ${kmh.toFixed(0)} km/h (skid damage).`);
      this.emergency = 'lossOfLift';
      this.skidPadContact = true;
      this.liftFraction = 0;
      this.wheelLoad = 0;
      this.go(
        'ABORT',
        `Controlled settle: the pod settles onto the low-friction glide pads of its Halbach skids and brakes at ${p.emergencyBrakeG} g (predicted ${(dist / 1000).toFixed(2)} km, ${(this.v / a).toFixed(0)} s). The wheels stay retracted: no wheel touchdown at speed.` +
          (this.platoonNow > 1
            ? ` Platoon: the same brake command reaches the other ${this.platoonNow - 1} pods within ${(p.reactionTimeS * 1000).toFixed(0)} ms through the shared model and the track's linear motor; they brake at ${p.followerBrakeG} g (equal-braking rule), so the ${this.gapNow.toFixed(1)} m gaps shrink by at most ${(this.v * p.reactionTimeS).toFixed(1)} m.`
            : ''),
      );
      this.warnings.add('Loss of lift: pod settled on its skid glide pads');
    }

    if (trig('guidewayPowerLoss', defaultTrig) && (inMotion || portLev) && this.emergency === null) {
      this.faultFired.guidewayPowerLoss = true;
      this.guidewayPowered = false;
      this.event('fault', `FAULT: guideway power lost at ${(this.v * 3.6).toFixed(0)} km/h. Linear-motor propulsion and regenerative braking unavailable.`);
      this.warnings.add('Guideway power lost');
      if (inMotion) {
        this.emergency = 'powerLoss';
        const msg = `Emergency systems: the passive Halbach skids keep lifting with no power at all (fail-safe, no battery backup needed); eddy-current brakes ${p.eddyBrakeG} g (available); linear-motor reverse (unavailable). Wheels come down below ${(1.5 * p.liftoffKmh).toFixed(0)} km/h, then safe stop on the mainline.`;
        if (this.mode === 'MAGLEV_BRAKE') this.event('info', msg);
        else this.go('MAGLEV_BRAKE', msg, 'fault');
      } else {
        this.emergency = 'portPowerLoss';
        this.go('ABORT', 'Guideway power lost at the entry: the linear motor never takes the pod; it backs out of the entry bay on its wheels and continues by road.', 'fault');
      }
    }

    // ---- air faults
    if (trig('hiveLinkLost', defaultAirTrig) && airborne) {
      this.faultFired.hiveLinkLost = true;
      this.event('fault', 'FAULT: Hive link lost. The pod flies its filed plan to the reserved landing spot on its own sensors; other pods already know its tube and keep clear.');
      this.warnings.add('Hive link lost: flying the filed plan');
    }

    if (trig('rotorOut', defaultAirTrig) && airborne && this.emergency === null && this.airDivert === null) {
      this.faultFired.rotorOut = true;
      this.rotorsOnline = 7;
      this.event(
        'fault',
        `FAULT: one of the 8 rotors out (front-left arm, lower rotor) at ${this.h.toFixed(0)} m. Its partner cannot simply double its thrust: the flight computer drops that arm and the opposite arm to 72 % thrust, raises the other two to 128 % and cancels the yaw with speed differences. Hover power ${((hoverPowerW(p) * p.oneRotorOutFactor) / 1000).toFixed(0)} kW (+${((p.oneRotorOutFactor - 1) * 100).toFixed(1)} %); the worst motor runs at ${worstMotorOneOutKW(p).toFixed(0)} kW of its ${p.motorRatingKW} kW rating (normal ${hoverMotorKW(p).toFixed(0)} kW).`,
      );
      this.divert('rotorOut', 'Diverting to the nearest reserved pad and landing; the rest of the trip continues by road.');
      this.warnings.add('Rotor out: landed at the nearest pad');
    }

    if (trig('batteryString', defaultAirTrig) && airborne && this.emergency === null && this.airDivert === null) {
      this.faultFired.batteryString = true;
      this.stringsOnline = STRINGS - 1;
      this.rotorsOnline = 7;
      const c8 = hoverPowerW(p) / p.airDriveEff / 1000 / Math.max(1, p.batteryNominalKWh);
      const c7 = (c8 * p.oneRotorOutFactor * STRINGS) / this.stringsOnline;
      this.event(
        'fault',
        `FAULT: battery string 2 of ${STRINGS} isolated; it feeds rotor 2, which stops. The other seven rotors fly the one-rotor-out trim (worst motor ${worstMotorOneOutKW(p).toFixed(0)} kW); the remaining strings run at about ${c7.toFixed(1)} C instead of ${c8.toFixed(1)} C.`,
      );
      this.divert('batteryString', '"Land now": descending to the fallback spot the Hive holds within reach; the rest of the trip continues by road.');
      this.warnings.add('Battery string fault: landed at the fallback spot');
    }

    if (trig('armLost', defaultAirTrig) && airborne && this.emergency === null) {
      this.faultFired.armLost = true;
      this.event('fault', `FAULT: one whole arm lost (structure) at ${this.h.toFixed(0)} m and ${(this.v * 3.6).toFixed(0)} km/h. Three arms cannot be trimmed into a steady hover.`);
      this.rotorsOnline = 6;
      this.armsOnline = 3;
      if (this.h >= p.parachuteMinAltM) {
        this.emergency = 'armLost';
        this.parachute = true;
        this.go(
          'PARACHUTE',
          `Above the ${p.parachuteMinAltM} m minimum deployment height: the rocket fires from the tail deck, aft and up at about 40° between the rear rotor discs; all motors brake the rotors to a stop in 0.4 s while the rocket pulls the canopies out (lines taut about 1.0 s, canopies full about 3 s; several canopies, about ${Math.round((530 * p.massKg) / 1700)} m² [C]). Descent at about ${p.parachuteSinkMps} m/s with the arms out as crush structure.`,
          'fault',
        );
        this.warnings.add('Arm lost: whole-pod parachute');
      } else {
        this.emergency = 'armLostLow';
        this.go('ABORT', `Below ${p.parachuteMinAltM} m (parachute cannot open in time): descent on the remaining thrust; the body, seats and airbags absorb the landing. This low-height band is the weakest case.`, 'fault');
        this.warnings.add('Arm lost below parachute height');
      }
    }
  }

  /** Motor or battery-string fault: land at the nearest pad, then finish the leg by road. */
  private divert(kind: 'rotorOut' | 'batteryString', message: string) {
    const p = this.p;
    this.airDivert = kind;
    this.divertAt[this.legIndex] = this.s;
    if (this.mode === 'VERTICAL_CLIMB') {
      this.go('LANDING', message + ' Still in the lift column: landing back on the take-off spot.', 'fault');
      return;
    }
    const aDec = p.approachDecelG * G;
    this.approachTargetM = Math.min(this.legEnd[this.legIndex], this.s + (this.v * this.v) / (2 * aDec) + 50);
    if (this.mode !== 'APPROACH') this.go('APPROACH', message + ` Nearest pad ${((this.approachTargetM - this.s) / 1000).toFixed(2)} km ahead.`, 'fault');
    else this.event('info', message);
  }

  // ------------------------------------------------------------------ air request
  private requestAir() {
    const leg = this.airLeg()!;
    const i = this.legIndex;
    const g = guardTakeoffRequest(leg.takeoffFrom, this.v);
    if (!g.ok) {
      this.event('refusal', g.reason + ' Route continues on the road network (fallback).');
      this.fallbackAt[i] = this.t;
      this.warnings.add('Road fallback');
      if (this.mode === 'ROAD_READY') this.go('ROAD_DRIVE', 'Continuing by road.');
      return;
    }
    this.go('AIR_CLEARANCE', `${g.reason} Checking the spot, weight, battery, weather and a reserved landing and fallback spot.`);
  }

  // ------------------------------------------------------------------ control (decides acceleration, may change mode)
  private control(): number {
    const p = this.p;
    const dt = p.stepSeconds;
    this.airPowerW = 0;
    switch (this.mode) {
      case 'PARKED': {
        if (this.t === 0 && this.stepCount === 0) {
          if (this.socKWh / this.usableKWh < p.minSocToStart) {
            this.event('refusal', 'Battery below minimum state of charge: drive not enabled.');
            this.finish('Refused: battery not healthy');
            return 0;
          }
          this.go('ROAD_READY', 'Doors closed, battery and systems healthy.');
        }
        return 0;
      }
      case 'ROAD_READY': {
        if (this.modeT >= 1 - 1e-9) {
          const kind = this.legKind(this.legIndex);
          if (kind === 'none') {
            this.go('PARKED', 'Route complete.');
            this.finish(this.anyFallback() ? 'Arrived (with road fallback)' : 'Arrived');
            return 0;
          }
          if (kind === 'air') {
            this.requestAir();
            return 0;
          }
          const l = this.legs[this.legIndex];
          if (l.kind === 'road' && l.limitKmh > p.restrictedRoadKmh) {
            this.event('warning', `Leg limit ${l.limitKmh} km/h above restricted road maximum ${p.restrictedRoadKmh} km/h: capped.`);
          }
          this.go('ROAD_DRIVE', kind === 'fallback' ? `Drive enabled: "${l.label}" continues by road (fallback).` : 'Drive enabled; speed and road envelope valid.');
        }
        return 0;
      }
      case 'ROAD_DRIVE':
      case 'PORT_APPROACH': {
        const i = this.legIndex;
        const rem = this.remInLeg();
        if (this.mode === 'ROAD_DRIVE' && !this.approachRequested && this.legKind(i + 1) === 'guideway' && rem <= p.approachDistM) {
          this.approachRequested = true;
          const cancelled = this.faultActive('reservationCancelled');
          if (cancelled) this.faultFired.reservationCancelled = true;
          const g = guardApproach(!cancelled, true);
          if (!g.ok) {
            if (cancelled) this.event('fault', 'FAULT: guideway reservation cancelled before entry.');
            this.event('refusal', g.reason + ' Route continues on the road network (fallback).');
            this.fallbackAt[i + 1] = this.t;
            this.warnings.add('Road fallback');
          } else this.go('PORT_APPROACH', g.reason + ' Slowing to the drive-on speed.');
        }
        if (this.socKWh <= 0 && this.emergency === null) {
          this.emergency = 'battery';
          this.event('fault', 'Battery depleted: propulsion limited.');
          this.go('SAFE_STOP', 'Safe stop on the road shoulder (battery depleted). Emergency lighting and comms on reserve.', 'fault');
          return -p.roadComfortDecelG * G;
        }
        return this.roadAccel(this.roadLimitMps(i), this.roadEndSpeed(), rem);
      }
      // ---------------------------------------------------- high-speed mode
      case 'GUIDEWAY_ENTRY': {
        // roll into the speed-up lane's guide channel on wheels, stop at the entry line for the slot and the alignment check
        const local = this.s - this.legStart[this.legIndex];
        const rem = p.alignDistM - local;
        this.onGuideway = true;
        if (this.phase === 0) {
          if (rem <= 0.3 && this.v < 0.3) {
            this.v = 0;
            this.phase = 1;
            this.modeT = 0;
            return 0;
          }
          return this.roadAccel(kmhToMps(Math.min(p.transitionMaxKmh, p.approachSpeedKmh)), 0, rem);
        }
        // a short handshake at the entry line: the track's motor section locks on and the Hive confirms the merge slot
        if (this.phase === 1 && this.modeT < ENTRY_HANDSHAKE_S - 1e-9) return 0;
        if (this.phase === 1) {
          if (this.faultActive('misalignment')) {
            this.faultFired.misalignment = true;
            this.misalignedPort = true;
            this.event('fault', 'FAULT: lateral misalignment in the guide channel (skid gap sensors report a persistent offset).');
          }
          const errMm = this.misalignedPort ? 40 + this.rng() * 15 : 3 + this.rng() * 6;
          const g = guardAlign(errMm, this.v, p);
          if (g.ok) {
            this.beginAccel(g.reason);
          } else if (this.alignAttempts < p.alignRetries) {
            this.alignAttempts++;
            this.event('refusal', `${g.reason} Retry ${this.alignAttempts}/${p.alignRetries}: pod re-centres in the channel (${p.alignRetryTimeS} s). Linear motor not engaged.`);
            this.phase = 2;
            this.modeT = 0;
          } else {
            this.emergency = 'alignment';
            this.go('ABORT', `${g.reason} Retries exhausted: entry aborted, the linear motor never takes a misaligned pod.`, 'refusal');
          }
          return 0;
        }
        if (this.phase === 2 && this.modeT >= p.alignRetryTimeS - 1e-9) this.phase = 1;
        return 0;
      }
      case 'MAGLEV_ACCEL': {
        // speed-up lane: the track's linear motor accelerates the pod; Halbach lift-off on the way
        this.maglevWheels(dt, false);
        const rem = this.maglevRem();
        const brake = p.maglevComfortG * G;
        const laneRun = 2 * this.v * p.laneChangeTimeS; // distance the merge and the exit will take
        const vExit = kmhToMps(p.transitionMaxKmh);
        if (this.v > vExit && this.needDecel(vExit, rem - laneRun) >= brake * 0.999) {
          this.go('MAGLEV_BRAKE', `Braking point reached at ${(this.v * 3.6).toFixed(0)} km/h in the speed-up lane (triangular profile, no merge).`);
          return -this.needDecel(vExit, rem);
        }
        if (this.v >= this.cruiseMps - 1e-9) {
          this.v = this.cruiseMps;
          const join = this.platoon > 1 && platoonFeasible(p, this.v);
          const need = safeGapM(p, this.v).gapM;
          const headway = headwaySpacingM(p, this.v);
          const gap = join ? platoonGap(p, this.v) : Math.max(need, headway);
          const g = guardMerge(gap, need, 0);
          if (!g.ok) {
            this.event('refusal', g.reason);
            return 0;
          }
          if (this.platoon > 1 && !join) {
            this.event('warning', `Platoon refused: the safe gap ${need.toFixed(0)} m is above ${p.platoonMaxGapM} m (followers brake weaker than the worst leader). The pod runs solo at the ${p.headwayS} s baseline headway.`);
            this.warnings.add('Platoon refused: running solo');
          }
          this.gapNow = join ? gap : 0;
          this.go(
            'MERGE',
            `${(this.cruiseMps * 3.6).toFixed(0)} km/h reached in the speed-up lane. ${g.reason}` +
              (join
                ? ` Later-upgrade option: slot in a ${this.platoon}-pod close-gap platoon, gap ${gap.toFixed(1)} m (safe gap ${need.toFixed(1)} m) [S].`
                : ` Baseline: solo at the ${p.headwayS} s headway (${gap.toFixed(0)} m to the pod ahead, block braking).`),
          );
          return 0;
        }
        return Math.min(p.maglevComfortG * G, (this.cruiseMps - this.v) / dt);
      }
      case 'MERGE': {
        // one lane across at constant speed, into the platoon slot
        this.maglevWheels(dt, false);
        const f = Math.min(1, this.modeT / p.laneChangeTimeS);
        this.laneOffset = f * f * (3 - 2 * f);
        if (f >= 1) {
          this.laneOffset = 1;
          this.platoonNow = this.gapNow > 0 ? this.platoon : 1;
          this.cruiseStartT = this.t;
          this.go(
            'MAGLEV_CRUISE',
            this.platoonNow > 1
              ? `In the full-speed lane at ${(this.cruiseMps * 3.6).toFixed(0)} km/h, drafting in a ${this.platoonNow}-pod virtual platoon (uncoupled, ${this.gapNow.toFixed(1)} m gaps held by the shared traffic model).`
              : `In the full-speed lane at ${(this.cruiseMps * 3.6).toFixed(0)} km/h, solo at the ${p.headwayS} s headway (${headwaySpacingM(p, this.cruiseMps).toFixed(0)} m, block braking): the baseline.`,
          );
        }
        return 0;
      }
      case 'MAGLEV_CRUISE': {
        this.maglevWheels(dt, false);
        const rem = this.maglevRem();
        const brake = p.maglevComfortG * G;
        if (this.needDecel(kmhToMps(p.transitionMaxKmh), rem - this.v * p.laneChangeTimeS) >= brake * 0.999) {
          this.platoonNow = 1;
          this.go('EXIT', `Exit point: leaving the platoon and moving across to the exit lane, ${(rem / 1000).toFixed(2)} km before the destination port.`);
          return 0;
        }
        return 0;
      }
      case 'EXIT': {
        this.maglevWheels(dt, false);
        const f = Math.min(1, this.modeT / p.laneChangeTimeS);
        this.laneOffset = 1 - f * f * (3 - 2 * f);
        if (f >= 1) {
          this.laneOffset = 0;
          this.gapNow = 0;
          const rem = this.maglevRem();
          this.go('MAGLEV_BRAKE', `In the exit lane: braking at ${p.maglevComfortG} g to the off-ramp (${(rem / 1000).toFixed(2)} km).`);
          return -this.needDecel(kmhToMps(p.transitionMaxKmh), rem);
        }
        return 0;
      }
      case 'MAGLEV_BRAKE': {
        this.maglevWheels(dt, true);
        if (this.emergency === 'powerLoss') {
          // no thrust: eddy brakes and drag; the passive skids keep lifting until the wheels take over at low speed
          const aDrag = this.maglevResistance(this.v) / this.movingMass();
          if (this.v <= 1e-6) {
            this.v = 0;
            this.go('SAFE_STOP', 'Stopped on the wheels on the mainline. Following pods held; awaiting guideway power or recovery.');
            return 0;
          }
          return -Math.min(this.v / dt, Math.max(p.eddyBrakeG * G, aDrag));
        }
        const rem = this.maglevRem();
        const vExit = kmhToMps(p.transitionMaxKmh);
        if (rem <= 0.5 || (this.v <= vExit + 1e-6 && rem < 5)) {
          this.go('GUIDEWAY_EXIT', `Exit speed ${(this.v * 3.6).toFixed(0)} km/h, wheels carrying the pod: the linear motor releases it; it rolls off the exit lane on its own motors.`);
          return 0;
        }
        if (this.v <= vExit) return 0; // hold the exit speed on the linear motor
        return -Math.min(this.needDecel(vExit, rem), (this.v - vExit) / dt);
      }
      case 'GUIDEWAY_EXIT': {
        const rem = this.remInLeg();
        this.liftFraction = 0;
        this.wheelLoad = 1;
        this.wheelRetract = 0;
        if (rem <= 0.3 && this.v < 0.3) {
          this.v = 0;
          this.s = this.legEnd[this.legIndex];
          this.onGuideway = false;
          this.legIndex++;
          this.approachRequested = false;
          this.alignAttempts = 0;
          this.misalignedPort = false;
          this.liftoffLogged = false;
          this.touchdownLogged = false;
          this.go('ROAD_READY', 'Off the maglev highway at the off-ramp. Released to road.');
          return 0;
        }
        return this.roadAccel(kmhToMps(Math.min(p.transitionMaxKmh, p.approachSpeedKmh)), 0, rem);
      }
      // ---------------------------------------------------- air mode
      case 'AIR_CLEARANCE': {
        this.v = 0;
        if (this.modeT >= p.clearanceTimeS - 1e-9) {
          const leg = this.airLeg()!;
          const needed = airHopEnergyKWh(p, leg.lengthM / 1000);
          const g = guardAirClearance({ modelName: MODELS[this.cfg.modelId]?.name ?? this.cfg.modelId, siteClearCircleM: leg.clearCircleM, socKWh: this.socKWh, packKWh: this.usableKWh, neededKWh: needed }, p);
          if (g.ok) {
            this.airTakeoffSoc = this.socKWh;
            this.go('ROTORS_OUT', g.reason);
          } else {
            this.fallbackAt[this.legIndex] = this.t;
            this.warnings.add('Air refused: road fallback');
            this.go('ROAD_READY', g.reason + ' The pod stays on the road; the leg continues by road (fallback).', 'refusal');
          }
        }
        return 0;
      }
      case 'ROTORS_OUT': {
        this.v = 0;
        this.rotorDeploy = Math.min(1, this.modeT / p.rotorDeployTimeS);
        this.rotorTilt = 0;
        if (this.rotorDeploy >= 1) this.go('VERTICAL_CLIMB', `Rail doors closed again, four arms locked in the X, 8 rotors of ${p.rotorDiameterM.toFixed(1)} m (4 coaxial pairs) spinning above the roof, people clear of the circle. Lift-off.`);
        return 0;
      }
      case 'VERTICAL_CLIMB': {
        this.vz = p.climbRateMps;
        this.airPowerW = climbPowerW(p, this.vz);
        if (this.h >= p.liftColumnM - 1e-6) {
          this.h = p.liftColumnM;
          this.go('TRANSITION', `${p.liftColumnM} m reached: rotor pods tilt forward on their trunnions, transition to cruise.`);
        }
        return 0;
      }
      case 'TRANSITION':
      case 'AIR_CRUISE': {
        const vC = kmhToMps(this.hopKmh());
        const rem = this.remInLeg();
        const aDec = p.approachDecelG * G;
        this.vz = this.h < p.airCruiseAltM - 0.01 ? Math.min(p.climbRateMps, (p.airCruiseAltM - this.h) / dt) : 0;
        if (this.needDecel(0, rem - 30) >= aDec * 0.999 || rem <= 30) {
          this.go('APPROACH', `Top of descent: ${(rem / 1000).toFixed(2)} km to the landing spot (${this.airLeg()?.landingAt ?? 'pad'}). Slowing, rotor pods tilting back to level.`);
          return -this.needDecel(0, rem);
        }
        let a = 0;
        if (this.mode === 'TRANSITION') {
          a = Math.min(p.transitionAccelG * G, (vC - this.v) / dt);
          if (this.v + a * dt >= vC - 1e-9) {
            this.airCruiseStartT = this.t;
            this.go('AIR_CRUISE', `Cruise at ${this.hopKmh()} km/h${this.hopKmh() > p.airCruiseKmh ? ' (hop of 60 to about 105 km: arm-fairing wings out, rotors slowed)' : ''}, rotor pods tilted about ${p.cruiseTiltDeg}°: the rotors lift and push, the body carries about a fifth of the weight, body level for the passengers. Climbing to ${p.airCruiseAltM} m in the Hive-reserved tube.`);
          }
        }
        this.rotorTilt = Math.min(1, this.v / vC);
        this.airPowerW = this.airLiftPower(this.v, a);
        return a;
      }
      case 'APPROACH': {
        const target = this.approachTargetM ?? this.legEnd[this.legIndex];
        const rem = target - this.s;
        const vC = kmhToMps(this.hopKmh());
        const aDec = p.approachDecelG * G;
        const tStop = Math.max(1, this.v / aDec);
        this.vz = this.h > p.liftColumnM ? -Math.min(p.descentRateMps * 2, (this.h - p.liftColumnM) / tStop) : 0;
        if (rem <= 0.5 && this.v < 0.3) {
          this.v = 0;
          this.s = target;
          this.vz = 0;
          this.go('LANDING', `Hovering ${this.h.toFixed(0)} m over the ${this.airDivert ? 'nearest pad' : 'landing spot'}; vertical descent.`);
          return 0;
        }
        this.rotorTilt = Math.min(1, this.v / vC);
        // track the braking curve to the spot (also covers very short hops that never reach cruise)
        const vDes = rem > 0.5 ? Math.min(vC, Math.sqrt(2 * aDec * rem)) : 0;
        const a = rem > 0.5 ? clamp((vDes - this.v) / 0.8, -2.5 * aDec, p.transitionAccelG * G) : -this.v / dt;
        this.airPowerW = this.airLiftPower(this.v, a);
        return a;
      }
      case 'LANDING': {
        this.v = 0;
        this.rotorTilt = 0;
        this.vz = -Math.min(p.descentRateMps, Math.max(0.6, this.h * 0.25));
        this.airPowerW = hoverPowerW(p) * p.descentPowerFactor;
        if (this.h <= 1e-3) {
          this.h = 0;
          this.vz = 0;
          this.airPowerW = 0;
          const left = this.socKWh / this.usableKWh;
          if (!this.airDivert && left < p.airReserveFraction - 1e-6) this.warnings.add('Landed below the battery reserve');
          this.go('ROTORS_STOWED', `Touch-down, ${(left * 100).toFixed(0)} % battery left. Rotors braked and indexed; blades folding, arms swinging down into the roof rails.`);
        }
        return 0;
      }
      case 'ROTORS_STOWED': {
        this.v = 0;
        this.rotorDeploy = Math.max(0, 1 - this.modeT / p.rotorStowTimeS);
        if (this.rotorDeploy <= 0) {
          this.rotorDeploy = 0;
          this.approachTargetM = null;
          if (this.airDivert) {
            this.fallbackAt[this.legIndex] = this.t;
            this.warnings.add('Road fallback');
            this.airDivert = null;
            this.go('ROAD_READY', 'Rotors stowed at the diversion pad. The rest of the leg continues by road.');
          } else {
            this.legIndex++;
            this.go('ROAD_READY', 'Arms and blades stowed in the roof rails, doors latched flush: clean teardrop. Released to road.');
          }
        }
        return 0;
      }
      case 'PARACHUTE': {
        this.vz = -p.parachuteSinkMps;
        this.rotorTilt = Math.max(0, this.rotorTilt - dt / 3);
        // all motors brake the rotors to a stop in 0.4 s; then the pod hangs on the canopies
        if (this.modeT >= 0.4 - 1e-9) this.rotorsOnline = 0;
        this.airPowerW = this.rotorsOnline > 0 ? 0.2 * hoverPowerW(p) : 0;
        if (this.h <= 1e-3) {
          this.h = 0;
          this.vz = 0;
          this.v = 0;
          this.airPowerW = 0;
          this.go('SAFE_STOP', 'Down under the parachute. Doors unlock; the Hive has sent rescue and recovery.');
          return 0;
        }
        return -Math.min(this.v / dt, 0.6 * G);
      }
      case 'ABORT': {
        if (this.emergency === 'armLostLow') {
          this.vz = -Math.min(3, Math.max(0.8, this.h * 0.5));
          this.rotorTilt = Math.max(0, this.rotorTilt - dt / 3);
          this.airPowerW = 0.75 * hoverPowerW(p);
          if (this.h <= 1e-3) {
            this.h = 0;
            this.vz = 0;
            this.v = 0;
            this.airPowerW = 0;
            this.go('SAFE_STOP', 'Down on three arms. Doors unlock; recovery and inspection required.');
            return 0;
          }
          return -Math.min(this.v / dt, 0.3 * G);
        }
        if (this.emergency === 'lossOfLift') {
          const aDrag = this.maglevResistance(this.v) / this.movingMass();
          if (this.v <= 1e-6) {
            this.v = 0;
            this.go('SAFE_STOP', 'Stopped on the skid glide pads, wheels still retracted. Passengers held in the pod; recovery and inspection required.');
            return 0;
          }
          return -Math.max(p.emergencyBrakeG * G, aDrag);
        }
        // entry abort: the pod is still on its wheels in the entry bay; it backs out to the road
        const f = Math.min(1, this.modeT / p.abortTimeS);
        this.liftFraction = 0;
        this.wheelLoad = 1;
        this.wheelRetract = 0;
        this.platoonNow = 1;
        this.laneOffset = 0;
        if (f >= 1) {
          this.onGuideway = false;
          this.fallbackAt[this.legIndex] = this.t;
          this.warnings.add('Road fallback');
          this.emergency = null;
          this.guidewayPowered = true; // road power does not depend on the guideway
          this.go('ROAD_READY', 'Fault handled: the pod leaves the entry bay on its wheels and continues by road (fallback).');
        }
        return 0;
      }
      case 'SAFE_STOP': {
        if (this.v > 1e-6) return -Math.min(this.v / dt, p.roadComfortDecelG * G);
        if (this.modeT >= 5 - 1e-9) {
          const why =
            this.emergency === 'lossOfLift'
              ? 'loss of lift, pod settled on its skid glide pads'
              : this.emergency === 'powerLoss'
                ? 'guideway power loss'
                : this.emergency === 'battery'
                  ? 'battery depleted'
                  : this.emergency === 'armLost'
                    ? 'arm lost, whole-pod parachute'
                    : this.emergency === 'armLostLow'
                      ? 'arm lost below parachute height'
                      : this.emergency === 'invalid'
                        ? 'invalid numerical state'
                        : 'fault';
          this.go('MAINTENANCE', `Reset preconditions not met (${why}): recovery and inspection required. Simulation ends.`);
          this.finish(`Safe stop (${why}); recovery required`);
        }
        return 0;
      }
      case 'MAINTENANCE':
        return 0;
    }
  }

  /** Lift power between hover and wing-borne cruise: blended by speed, plus climb and acceleration terms (W). */
  private airLiftPower(v: number, a: number): number {
    const p = this.p;
    const vC = kmhToMps(this.hopKmh());
    const f = Math.min(1, v / vC);
    const m = p.massKg;
    const lift = hoverPowerW(p) * (1 - f) + airCruiseShaftW(p, Math.max(v, 1e-6), this.hopKmh()) * f;
    const climb = this.vz > 0 ? (m * G * this.vz) / p.propulsiveEff : 0;
    const accel = a > 0 ? (m * a * v) / p.propulsiveEff : 0;
    return lift + climb + accel;
  }

  private beginAccel(prefix: string) {
    const p = this.p;
    const g = guardAccelerate(true, true);
    if (!g.ok) {
      this.event('refusal', g.reason);
      return;
    }
    const leg = this.legs[this.legIndex];
    const requested = leg.kind === 'guideway' && leg.cruiseKmh !== undefined ? leg.cruiseKmh : p.maglevCruiseKmh;
    const dec = resolveCruise(requested, this.platoon, p, this.research);
    for (const m of dec.messages) this.event(m.startsWith('RESEARCH') ? 'warning' : 'refusal', m);
    if (dec.cruiseKmh < requested) this.warnings.add(this.platoon <= 1 && dec.cruiseKmh === p.soloMaxKmh ? `Solo pod limited to ${p.soloMaxKmh} km/h` : 'Speed limited');
    let cruise = kmhToMps(dec.cruiseKmh);
    const a = p.maglevComfortG * G;
    const avail = this.maglevRem();
    const vExit = kmhToMps(p.transitionMaxKmh);
    const needed = (cruise * cruise - vExit * vExit) / (2 * a) + (cruise * cruise) / (2 * a) + 2 * cruise * p.laneChangeTimeS; // accel + merge + exit + brake to exit speed
    if (needed > avail) {
      const peak = Math.sqrt(a * avail);
      this.valid = false;
      this.warnings.add('INVALID: segment too short for cruise');
      this.event(
        'invalid',
        `INVALID PROFILE: ${dec.cruiseKmh} km/h needs ${(needed / 1000).toFixed(1)} km of accel + merge + exit + brake at ${p.maglevComfortG} g but only ${(avail / 1000).toFixed(1)} km is available. Run continues with a triangular profile (peak ${(peak * 3.6).toFixed(0)} km/h) and is marked invalid.`,
      );
      cruise = peak;
    }
    this.cruiseMps = cruise;
    this.cruiseUsed[this.legIndex] = dec.cruiseKmh;
    this.go('MAGLEV_ACCEL', `${prefix} ${g.reason} Speed-up lane: the track's linear motor accelerating the pod at ${p.maglevComfortG} g to ${(cruise * 3.6).toFixed(0)} km/h.`);
  }

  private maglevResistance(v: number): number {
    const p = this.p;
    const roll = this.wheelLoad > 0 ? this.wheelLoad * p.roadCrr * p.massKg * G : 0;
    return dragForce(p.airDensityKgM3, this.cdANow(v), v) + (v > 0 ? p.guidewayLossN + halbachDragN(p, v, this.liftFraction) + roll : 0);
  }

  /** Drag area per pod now: solo in the speed-up and exit lanes, platoon average in the full-speed lane, blended while changing lanes. */
  private cdANow(v: number): number {
    const p = this.p;
    const solo = p.cdA_m2;
    if (this.gapNow <= 0 || this.platoon <= 1) return solo;
    const plat = platoonCdAPerPod(p, this.platoon, v);
    return solo + (plat - solo) * this.laneOffset;
  }

  private finish(outcome: string) {
    this.finished = true;
    this.outcome = outcome;
  }

  private anyFallback() {
    return this.fallbackAt.some((x) => x !== undefined);
  }

  // ------------------------------------------------------------------ step
  step(): void {
    if (this.finished) return;
    const p = this.p;
    const dt = p.stepSeconds;
    this.modeChanged = false;
    this.handleFaults();
    const mass = this.movingMass();
    let a = this.control();
    this.checkInvariants(a);
    if (this.finished) {
      this.record(true);
      return;
    }
    const v0 = this.v;
    let v1 = v0 + a * dt;
    if (v1 < 0) {
      v1 = 0;
      a = -v0 / dt;
    }
    const ds = 0.5 * (v0 + v1) * dt;
    this.s += ds;
    this.v = v1;
    this.a = a;
    if (AIR_STATES.includes(this.mode) || this.emergency === 'armLostLow') {
      this.h = Math.max(0, this.h + this.vz * dt);
      if (this.legKind(this.legIndex) === 'air' && this.s > this.legEnd[this.legIndex]) this.s = this.legEnd[this.legIndex];
    } else this.vz = 0;

    // leg end handling on road / fallback legs
    const kind = this.legKind(this.legIndex);
    if ((this.mode === 'ROAD_DRIVE' || this.mode === 'PORT_APPROACH' || this.mode === 'SAFE_STOP') && (kind === 'road' || kind === 'fallback')) {
      const endSpeed = this.roadEndSpeed();
      const rem = this.remInLeg();
      if (endSpeed === 0 && rem < 0.5 && this.v < 0.05 && this.mode !== 'SAFE_STOP') {
        this.s = this.legEnd[this.legIndex];
        this.v = 0;
      }
      if (this.s >= this.legEnd[this.legIndex] - 1e-6) this.crossLegEnd();
    }

    this.energy(v0, v1, a, dt, mass);
    this.t = round9(this.t + dt);
    this.modeT = round9(this.modeT + dt);
    this.stepCount++;

    if (!Number.isFinite(this.v) || !Number.isFinite(this.s) || !Number.isFinite(this.socKWh) || !Number.isFinite(this.t) || !Number.isFinite(this.h)) {
      this.emergency = 'invalid';
      this.valid = false;
      this.v = 0;
      this.event('invalid', 'Non-finite simulation state detected: run halted and marked invalid.');
      this.finish('Invalid numerical state');
    }
    if (this.t > MAX_SIM_TIME_S && !this.finished) {
      this.event('warning', 'Simulation time limit reached.');
      this.finish('Time limit');
    }
    this.record(this.modeChanged || this.finished);
  }

  invariantViolations: string[] = [];
  private checkInvariants(_a: number) {
    const p = this.p;
    const motion = MAGLEV_MOTION_STATES.includes(this.mode);
    const bad = (m: string) => {
      if (this.invariantViolations.length < 20) this.invariantViolations.push(`t=${this.t.toFixed(2)} ${m}`);
    };
    const vL = kmhToMps(p.liftoffKmh);
    if (motion && this.fallbackAt[this.legIndex] !== undefined) bad('maglev motion on an unreserved segment');
    if (this.onGuideway && !this.skidPadContact && this.v > 1.5 * vL + 0.5 && this.wheelRetract < 0.999) bad('wheels out above 1.5 × lift-off speed on the guideway');
    if (this.wheelLoad > 1e-6 && this.wheelRetract > 1e-6) bad('wheels loaded while not fully down');
    if (this.onGuideway && !this.skidPadContact && this.wheelRetract > 1e-6 && this.liftFraction < 0.999) bad('wheels retracted without full Halbach lift');
    if (this.h > 0.01 && this.rotorDeploy < 0.999 && this.emergency === null) bad('airborne without all four arms deployed');
    if (this.h > 0.01 && !AIRBORNE_STATES.includes(this.mode) && this.mode !== 'ABORT' && this.mode !== 'SAFE_STOP') bad(`airborne in ${this.mode}`);
    if ((this.mode === 'ROTORS_OUT' || this.mode === 'VERTICAL_CLIMB') && this.v > 0.1 && this.h < p.liftColumnM - 1) bad('lift-off while moving');
  }

  private crossLegEnd() {
    const i = this.legIndex;
    const nextKind = this.legKind(i + 1);
    if (this.mode === 'SAFE_STOP') {
      if (nextKind === 'none') {
        this.s = this.legEnd[i];
        this.v = 0;
      } else {
        this.legIndex = i + 1;
        if (nextKind === 'guideway' || nextKind === 'air') this.fallbackAt[i + 1] = this.t;
      }
      return;
    }
    if (nextKind === 'none') {
      this.s = this.legEnd[i];
      if (this.v < 0.05) {
        this.v = 0;
        this.go('PARKED', 'Arrived at destination door; parked.');
        this.finish(this.anyFallback() ? 'Arrived (with road fallback)' : 'Arrived');
      }
      return;
    }
    this.legIndex = i + 1;
    this.approachRequested = false;
    if (nextKind === 'guideway') {
      if (this.mode !== 'PORT_APPROACH') {
        // Should not happen: entering a guideway leg requires an approach.
        this.event('refusal', 'Guideway entry without approach authorisation refused: road fallback.');
        this.fallbackAt[i + 1] = this.t;
        return;
      }
      const g = guardGate(this.v, this.p);
      if (g.ok) this.go('GUIDEWAY_ENTRY', g.reason);
      else {
        this.fallbackAt[i + 1] = this.t;
        this.warnings.add('Road fallback');
        this.go('ROAD_DRIVE', g.reason + ' Pod remains in road mode; route continues on the road network (fallback).', 'refusal');
      }
    } else if (nextKind === 'air') {
      this.requestAir();
    } else if (nextKind === 'fallback' && this.mode === 'PORT_APPROACH') {
      this.go('ROAD_DRIVE', 'Continuing by road.');
    }
  }

  // ------------------------------------------------------------------ energy accounting
  private energy(v0: number, v1: number, a: number, dt: number, m: number) {
    const p = this.p;
    const vm = 0.5 * (v0 + v1);
    const ke0 = 0.5 * m * v0 * v0;
    const ke1 = 0.5 * m * v1 * v1;
    if (ke1 < ke0) this.e.kineticReleased += ke0 - ke1;

    let battDraw = this.mode === 'MAINTENANCE' ? 0 : p.auxPowerKW * 1000;
    let battRegen = 0;
    let charge = 0; // track induction charging into the battery
    let wayside = 0;
    let recovered = 0;
    let traction = 0;
    const levPower = p.levitationKWPerT * (guidewayMassKg(p) / 1000) * 1000 * this.liftFraction;
    const airMode = AIR_STATES.includes(this.mode) || this.emergency === 'armLostLow';
    // the track's linear motor drives the pod in every highway motion state, on wheels below lift-off and on the skids above
    const maglev = this.onGuideway && MAGLEV_MOTION_STATES.includes(this.mode) && !this.skidPadContact;

    if (airMode) {
      // roof rotors on the battery (shaft power / drive efficiency); descent and deceleration energy is not recovered
      const shaft = this.airPowerW * (this.rotorsOnline === 7 ? p.oneRotorOutFactor : 1);
      battDraw += shaft / p.airDriveEff;
      this.e.air += (shaft / p.airDriveEff) * dt;
      const vC = kmhToMps(this.hopKmh());
      const f = Math.min(1, vm / vC);
      this.lastDragN = this.h > 0 ? 0.5 * p.airDensityKgM3 * (p.cdA_m2 + p.flightCdAAdd_m2) * vm * vm * Math.min(1, f + 0.001) : 0;
      this.e.aeroWork += this.lastDragN * vm * dt;
      if (ke1 < ke0) this.e.brakeDissipated += ke0 - ke1;
      traction = shaft;
    } else if (this.skidPadContact) {
      const fRes = this.maglevResistance(vm);
      const pMech = (m * a + fRes) * vm; // negative: dissipated by the skid glide pads + eddy brakes
      this.lastDragN = dragForce(p.airDensityKgM3, this.cdANow(vm), vm);
      this.e.aeroWork += this.lastDragN * vm * dt;
      this.e.brakeDissipated += Math.max(0, -pMech) * dt;
      traction = pMech;
    } else if (maglev) {
      this.lastDragN = dragForce(p.airDensityKgM3, this.cdANow(vm), vm);
      const fRes = this.maglevResistance(vm);
      const pMech = (m * a + fRes) * vm;
      traction = pMech;
      this.e.aeroWork += this.lastDragN * vm * dt;
      if (this.guidewayPowered) {
        if (pMech >= 0) {
          wayside += pMech / p.waysideMotorEff;
          this.e.motorLoss += (pMech / p.waysideMotorEff - pMech) * dt;
        } else {
          recovered += -pMech * p.maglevRegenEff;
          this.e.brakeDissipated += -pMech * (1 - p.maglevRegenEff) * dt;
        }
        wayside += levPower;
        // on-the-move induction charging from the track (bible §10), only while levitating at speed
        if (this.liftFraction >= 0.999 && p.inductiveChargeKW > 0) {
          const room = ((this.usableKWh - this.socKWh) * J_PER_KWH) / dt;
          charge = Math.max(0, Math.min(p.inductiveChargeKW * 1000, room));
          this.e.trackCharge += (charge / p.inductiveEff) * dt;
        }
      } else {
        this.e.brakeDissipated += Math.max(0, -pMech) * dt;
        // passive Halbach lift needs no power
      }
      this.e.levitation += levPower * dt;
    } else {
      // wheels carry the pod on its own motors (road, the guideway entry and exit bays)
      const grade = this.surface() === 'road' ? this.gradeOf(this.legIndex) : 0;
      this.lastDragN = dragForce(p.airDensityKgM3, p.cdA_m2, vm);
      const fRes = this.lastDragN + rollingForce(p.roadCrr, m, grade) + gradeForce(m, grade);
      const pWheel = (m * a + fRes) * vm;
      traction = pWheel;
      this.e.aeroWork += this.lastDragN * vm * dt;
      if (pWheel >= 0) {
        battDraw += pWheel / p.roadDrivetrainEff;
        this.e.drivetrainLoss += (pWheel / p.roadDrivetrainEff - pWheel) * dt;
      } else {
        const full = this.socKWh >= this.usableKWh - 1e-9;
        const regenWheel = full ? 0 : Math.min(-pWheel, p.roadMaxPowerKW * 1000);
        battRegen += regenWheel * p.roadRegenEff;
        this.e.drivetrainLoss += regenWheel * (1 - p.roadRegenEff) * dt;
        this.e.brakeDissipated += (-pWheel - regenWheel) * dt;
      }
    }

    this.e.batteryDrawn += battDraw * dt;
    this.e.batteryRegen += battRegen * dt;
    this.e.batteryCharged += charge * dt;
    this.e.wayside += wayside * dt;
    this.e.recovered += recovered * dt;
    this.socKWh = Math.min(this.usableKWh, this.socKWh - ((battDraw - battRegen - charge) * dt) / J_PER_KWH);
    if (this.socKWh < 0) this.socKWh = 0;
    this.lastTractionKW = traction / 1000;
    this.lastOnboardKW = (battDraw - battRegen) / 1000;
    this.lastWaysideKW = (wayside - recovered) / 1000;
  }

  // ------------------------------------------------------------------ telemetry
  private record(force = false) {
    if (!force && this.stepCount % RECORD_EVERY !== 0) return;
    const w = this.warnings.size ? Array.from(this.warnings) : EMPTY;
    const last = this.records[this.records.length - 1];
    if (last && last.timeS === round3(this.t)) this.records.pop();
    const li = Math.min(this.legIndex, this.legs.length - 1);
    this.records.push({
      timeS: round3(this.t),
      mode: this.mode,
      legIndex: li,
      surface: this.surface(),
      positionM: round3(this.s),
      legPositionM: round3(this.s - this.legStart[li]),
      speedMps: round4(this.v),
      accelMps2: round4(this.a),
      altitudeM: round3(this.h),
      verticalSpeedMps: round3(this.vz),
      dragN: round3(this.lastDragN),
      tractionPowerKW: round3(this.lastTractionKW),
      onboardPowerKW: round3(this.lastOnboardKW),
      waysidePowerKW: round3(this.lastWaysideKW),
      batterySOC: round6(this.socKWh / this.usableKWh),
      batteryNetKWh: round6((this.e.batteryDrawn - this.e.batteryRegen) / J_PER_KWH),
      waysideGridKWh: round6(this.e.wayside / J_PER_KWH),
      recoveredKWh: round6((this.e.recovered + this.e.batteryRegen) / J_PER_KWH),
      dissipatedKWh: round6((this.e.drivetrainLoss + this.e.motorLoss + this.e.brakeDissipated) / J_PER_KWH),
      liftFraction: round4(this.liftFraction),
      gapMm: round3(this.liftFraction > 0 && !this.skidPadContact ? this.p.nominalGapMm * this.liftFraction : 0),
      wheelLoad: round4(this.wheelLoad),
      wheelRetract: round4(this.wheelRetract),
      onGuideway: this.onGuideway,
      trackChargeKWh: round6(this.e.batteryCharged / J_PER_KWH),
      platoonSize: this.platoonNow,
      laneOffset: round4(this.laneOffset),
      platoonGapM: round3(this.gapNow),
      skidPadContact: this.skidPadContact,
      rotorDeploy: round4(this.rotorDeploy),
      rotorTilt: round4(this.rotorTilt),
      rotorsOnline: this.rotorsOnline,
      armsOnline: this.armsOnline,
      parachute: this.parachute,
      warnings: w,
    });
  }

  energyTotals(): EnergyTotals {
    const k = (j: number) => j / J_PER_KWH;
    return {
      batteryDrawnKWh: k(this.e.batteryDrawn),
      batteryRegenKWh: k(this.e.batteryRegen),
      batteryNetKWh: k(this.e.batteryDrawn - this.e.batteryRegen),
      waysideGridKWh: k(this.e.wayside),
      waysideRecoveredKWh: k(this.e.recovered),
      drivetrainLossKWh: k(this.e.drivetrainLoss),
      motorLossKWh: k(this.e.motorLoss),
      brakeDissipatedKWh: k(this.e.brakeDissipated),
      levitationKWh: k(this.e.levitation),
      aeroWorkKWh: k(this.e.aeroWork),
      airKWh: k(this.e.air),
      trackChargeKWh: k(this.e.batteryCharged),
      kineticReleasedKWh: k(this.e.kineticReleased),
    };
  }

  result(): SimResult {
    const legs: LegSummary[] = this.legs.map((l, i) => ({
      index: i,
      kind: l.kind,
      label: l.label,
      startM: this.legStart[i],
      endM: this.legEnd[i],
      fallbackAtS: this.fallbackAt[i],
      divertAtM: this.divertAt[i],
      cruiseKmhUsed: this.cruiseUsed[i],
    }));
    return {
      scenarioId: scenarioIdOf(this.cfg),
      paramSetVersion: PARAM_SET_VERSION,
      modelId: this.cfg.modelId,
      platoonSize: this.platoon,
      headwayM: headwaySpacingM(this.p, kmhToMps(this.cruiseUsed.find((c) => c !== undefined) ?? this.p.maglevCruiseKmh)),
      seed: this.p.seed,
      stepSeconds: this.p.stepSeconds,
      records: this.records,
      events: this.events,
      legs,
      outcome: this.outcome,
      finalMode: this.mode,
      valid: this.valid,
      warnings: Array.from(this.warnings),
      totalTimeS: this.t,
      totalDistanceM: this.s,
      energy: this.energyTotals(),
      steps: this.stepCount,
      invariantViolations: this.invariantViolations,
    };
  }
}

export function runSimulation(cfg: SimConfig): SimResult {
  const sim = new Simulator(cfg);
  while (!sim.finished) sim.step();
  return sim.result();
}

function clamp(x: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, x));
}
const round3 = (x: number) => Math.round(x * 1e3) / 1e3;
const round4 = (x: number) => Math.round(x * 1e4) / 1e4;
const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
const round9 = (x: number) => Math.round(x * 1e9) / 1e9;
