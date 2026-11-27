// Pure, framework-agnostic physics helpers. SI units only (m, s, kg, N, W, J).
import type { Params } from '../types';

export const G = 9.80665; // m/s², SI standard gravity
export const J_PER_KWH = 3.6e6;

export const kmhToMps = (kmh: number) => kmh / 3.6;
export const mpsToKmh = (mps: number) => mps * 3.6;
export const kmhToMph = (kmh: number) => kmh / 1.609344;

/** F_drag = 0.5 · rho · CdA · v² (N) */
export function dragForce(rho: number, cdA: number, v: number): number {
  return 0.5 * rho * cdA * v * v;
}

/** P_drag = F_drag · v (W) */
export function dragPower(rho: number, cdA: number, v: number): number {
  return dragForce(rho, cdA, v) * v;
}

/** F_roll = Crr · m · g · cos(theta) (N) */
export function rollingForce(crr: number, massKg: number, gradePercent = 0): number {
  return crr * massKg * G * Math.cos(Math.atan(gradePercent / 100));
}

/** F_grade = m · g · sin(theta) (N) */
export function gradeForce(massKg: number, gradePercent = 0): number {
  return massKg * G * Math.sin(Math.atan(gradePercent / 100));
}

/**
 * Per-pod drag area in a COUPLED train (superseded spec assumption, kept as a reference):
 * train CdA = lead CdA + increment · (n − 1); per pod = train CdA / n.
 */
export function trainCdAPerPod(leadCdA: number, pods: number, incrementPerTrailing: number): number {
  const n = Math.max(1, Math.floor(pods));
  return (leadCdA + incrementPerTrailing * (n - 1)) / n;
}

/** Distance to reach speed v from rest at constant a: s = v² / (2a). */
export function constantAccelDistance(v: number, a: number): number {
  return (v * v) / (2 * a);
}

export function constantAccelTime(v: number, a: number): number {
  return v / a;
}

/** Battery energy per km on the road at steady speed (kWh/km), including aux load. */
export function roadEnergyPerKm(p: Params, vMps: number, gradePercent = 0): number {
  const f = dragForce(p.airDensityKgM3, p.cdA_m2, vMps) + rollingForce(p.roadCrr, p.massKg, gradePercent) + gradeForce(p.massKg, gradePercent);
  const tractionJ = (Math.max(0, f) * 1000) / p.roadDrivetrainEff;
  const auxJ = vMps > 0 ? p.auxPowerKW * 1000 * (1000 / vMps) : 0;
  return (tractionJ + auxJ) / J_PER_KWH;
}

export function usableBatteryKWh(p: Params): number {
  return p.batteryNominalKWh * p.batteryUsableFraction;
}

/** Steady-speed road range on the usable battery (km). */
export function roadRangeKm(p: Params, vMps: number, gradePercent = 0): number {
  return usableBatteryKWh(p) / roadEnergyPerKm(p, vMps, gradePercent);
}

// ---------------------------------------------------------------- guideway: the pod's own built-in maglev

/** Moving mass on the guideway: the pod itself (its Halbach skids are inside the take-off mass budget). */
export function guidewayMassKg(p: Params): number {
  return p.massKg;
}

/** Share of the weight carried by the passive Halbach skids: none below half the lift-off speed, all of it at lift-off. */
export function halbachLiftFraction(p: Params, vMps: number): number {
  const vL = kmhToMps(p.liftoffKmh);
  return Math.min(1, Math.max(0, (vMps - 0.5 * vL) / (0.5 * vL)));
}

/**
 * Magnetic drag of the passive Halbach (Inductrack-type) skids [S]: lift / drag grows in proportion to speed, so the drag
 * at full lift is m·g / (L/D_550 · v / v_550): about 83 N for a 1,700 kg pod at 550 km/h with L/D 200.
 */
export function halbachDragN(p: Params, vMps: number, liftFraction = halbachLiftFraction(p, vMps)): number {
  if (vMps <= 0 || liftFraction <= 0) return 0;
  const ld = Math.max(1, (p.halbachLD550 * vMps) / kmhToMps(550));
  return (liftFraction * p.massKg * G) / ld;
}

// ---------------------------------------------------------------- multi-lane highway: individual pods, virtual platoons
//
// Bible §3 (J35, corrected): every pod runs on its OWN built-in maglev; there are no sleds and nothing is coupled.
// BASELINE (bible §14, 26 Nov 2026): a 2 s headway in the full-speed lane (headwaySpacingM below), solo drag.
// LATER UPGRADE ONLY, if trials prove it [S]: the shared traffic model could run pods a few metres apart as a VIRTUAL
// PLATOON so that followers draft. Two physics questions decide it:
//   1. How much drag does a follower save at a given gap?  -> draftRatio()
//   2. How small may the gap be without a collision if the pod ahead brakes as hard as any pod can? -> safeGapM()

/**
 * Drag ratio of a follower pod (its drag / solo drag) at a gap behind the pod ahead [S]:
 * r = 1 − (1 − r0) · exp(−(gap / podLength) / x0).
 * r0 is the coupled limit from the spec (0.12 / 0.45 = 0.267); x0 = 1.0 pod length is fitted so that half a length gives
 * about 45 % less drag, the order measured for close road platoons. The leader is given no benefit (conservative).
 */
export function draftRatio(p: Params, gapM: number): number {
  const x = Math.max(0, gapM) / Math.max(0.1, p.podLengthM);
  return 1 - (1 - p.draftCoupledRatio) * Math.exp(-x / p.draftDecayLengths);
}

export interface SafeGap {
  /** Minimum safe gap, m. */
  gapM: number;
  /** Distance eaten by the brake-command latency, v · τ, m. */
  latencyM: number;
  /** Extra distance when followers brake weaker than the worst leader, v²/2 · (1/a_f − 1/a_l), m. */
  brakingMismatchM: number;
  equalBraking: boolean;
}

/**
 * Safe gap for an uncoupled follower. Worst case: the pod ahead brakes at the largest deceleration any pod can make
 * (emergencyBrakeG, 0.3 g: a glide-pad settle with eddy brakes), the follower starts braking τ later at followerBrakeG.
 * If the follower can brake at least as hard (the EQUAL-BRAKING RULE), the gap only has to cover v · τ plus a margin;
 * otherwise it grows with v² and the platoon must open out.
 */
export function safeGapM(p: Params, vMps: number): SafeGap {
  const aL = p.emergencyBrakeG * G;
  const aF = p.followerBrakeG * G;
  const latencyM = vMps * p.reactionTimeS;
  const equalBraking = aF >= aL - 1e-9;
  const brakingMismatchM = equalBraking ? 0 : ((vMps * vMps) / 2) * (1 / aF - 1 / aL);
  return { gapM: latencyM + brakingMismatchM + p.gapMarginM, latencyM, brakingMismatchM, equalBraking };
}

/**
 * BASELINE spacing in the full-speed lane (bible 14, 26 Nov 2026): one headway at the cruise speed.
 * 2 s at 600 km/h (J105) = about 333 m, with block braking; one lane then carries 3,600 / 2 = 1,800 pods an hour [C].
 * At this spacing there is no drafting, so every pod pays the solo drag (2.54 kWh per pod-km, about 1,520 kW).
 */
export function headwaySpacingM(p: Params, vMps: number): number {
  return vMps * p.headwayS;
}

/** Baseline pods an hour per full-speed lane at the set headway. */
export function laneCapacityPerH(p: Params): number {
  return 3600 / p.headwayS;
}

/** Gap actually flown in a close-gap platoon (LATER UPGRADE ONLY, if trials prove it): the set gap, never below the safe gap. */
export function platoonGap(p: Params, vMps: number): number {
  return Math.max(p.platoonGapM, safeGapM(p, vMps).gapM);
}

/** True when the safe gap is small enough to run as a platoon at all. */
export function platoonFeasible(p: Params, vMps: number): boolean {
  return platoonGap(p, vMps) <= p.platoonMaxGapM;
}

/** Average drag area per pod in a virtual platoon of n uncoupled pods (leader at solo drag, n − 1 followers drafting). */
export function platoonCdAPerPod(p: Params, n: number, vMps: number): number {
  const k = Math.max(1, Math.floor(n));
  if (k === 1 || !platoonFeasible(p, vMps)) return p.cdA_m2;
  const r = draftRatio(p, platoonGap(p, vMps));
  return (p.cdA_m2 * (1 + (k - 1) * r)) / k;
}

export type Formation = 'platoon' | 'coupled';

export interface WaysideOptions {
  /** Include the guideway loss force and levitation power (default true). */
  includeLosses?: boolean;
  /** 'platoon' (default, current design: uncoupled pods) or 'coupled' (superseded train, reference only). */
  formation?: Formation;
}

/** Wayside (grid-side) energy per pod-km at steady guideway cruise (kWh per pod-km). */
export function waysideEnergyPerPodKm(p: Params, vMps: number, pods: number, opts: WaysideOptions = {}): number {
  const includeLosses = opts.includeLosses ?? true;
  const cdA = opts.formation === 'coupled' ? trainCdAPerPod(p.cdA_m2, pods, p.trailingCdAIncrement_m2) : platoonCdAPerPod(p, pods, vMps);
  const f = dragForce(p.airDensityKgM3, cdA, vMps) + (includeLosses ? p.guidewayLossN + halbachDragN(p, vMps, 1) : 0);
  const propulsionJ = (f * 1000) / p.waysideMotorEff;
  const levJ = includeLosses && vMps > 0 ? p.levitationKWPerT * (guidewayMassKg(p) / 1000) * 1000 * (1000 / vMps) : 0;
  return (propulsionJ + levJ) / J_PER_KWH;
}

/** Wayside power for a whole COUPLED train at steady cruise, drag only through the motor (W). Superseded reference. */
export function trainDragPower(p: Params, vMps: number, trainPods: number): number {
  const n = Math.max(1, Math.floor(trainPods));
  return dragPower(p.airDensityKgM3, trainCdAPerPod(p.cdA_m2, n, p.trailingCdAIncrement_m2) * n, vMps);
}

// ---------------------------------------------------------------- air mode (v3 roof rotors, ROOF_ROTOR_DESIGN.md)
// Four arms rise from two flush roof rails into an X; each arm tip carries a coaxial pair of open rotors (8 rotors).
// Hover: momentum theory on 4 discs (one per coaxial pair) with roof download and a coaxial correction.
// Cruise (compound multicopter, rotors tilted about 11°, no wings): induced + parasite + profile power.

/** Disc area, one disc per coaxial pair (m²). Five Air: 4 × π × 1.15² = 16.6 m². */
export function discAreaM2(p: Params): number {
  return p.rotorCount * Math.PI * (p.rotorDiameterM / 2) ** 2;
}

/** Thrust needed in hover including the download on the roof (N). */
export function hoverThrustN(p: Params, massKg = p.massKg): number {
  return massKg * G * (1 + p.downloadFraction);
}

/** Hover induced velocity from momentum theory, v_h = sqrt(T / (2 ρ A)) (m/s). */
export function inducedVelocity(p: Params, massKg = p.massKg): number {
  const A = discAreaM2(p);
  if (A <= 0) return Infinity;
  return Math.sqrt(hoverThrustN(p, massKg) / (2 * p.airDensityKgM3 * A));
}

/** Hover SHAFT power, P = T^1.5 / sqrt(2 ρ A) × coaxial factor / FM (W). Five Air ≈ 450 kW (design §2.2). */
export function hoverPowerW(p: Params, massKg = p.massKg): number {
  const A = discAreaM2(p);
  if (A <= 0) return Infinity;
  const T = hoverThrustN(p, massKg);
  return ((T ** 1.5 / Math.sqrt(2 * p.airDensityKgM3 * A)) * p.coaxialFactor) / p.figureOfMerit;
}

/** Vertical climb shaft power, P = T (V_c/2 + sqrt((V_c/2)² + v_h²)) × coaxial / FM (W). Equals hover at V_c = 0. */
export function climbPowerW(p: Params, climbMps: number, massKg = p.massKg): number {
  const T = hoverThrustN(p, massKg);
  const vh = inducedVelocity(p, massKg);
  const h = climbMps / 2;
  return ((T * (h + Math.sqrt(h * h + vh * vh))) * p.coaxialFactor) / p.figureOfMerit;
}

/** Shaft power per motor in hover (8 motors), kW. Five Air ≈ 56 kW. */
export function hoverMotorKW(p: Params, massKg = p.massKg): number {
  return hoverPowerW(p, massKg) / 8 / 1000;
}

/** Worst motor with one rotor out (the arms are re-trimmed 72 % / 128 %), kW. Five Air ≈ 82 kW against its 100 kW rating (93 kW at 1,850 kg). */
export function worstMotorOneOutKW(p: Params, massKg = p.massKg): number {
  return hoverMotorKW(p, massKg) * p.worstMotorFactor;
}

export interface CruisePower {
  inducedW: number;
  parasiteW: number;
  profileW: number;
  shaftW: number;
}

/**
 * Cruise SHAFT power of the wingless compound multicopter at speed v (design §2.5) [C]:
 * induced  = k · W² / (2 ρ v · π b² / 4)  (b = deployed rotor span, k = interference and body-lift split, calibrated);
 * parasite = ½ ρ (CdA + arms and pods) v³;
 * profile  = P_profile,hover · (1 + 4.65 μ²), μ = v / tip speed.
 * Five Air at 250 km/h: about 119 + 131 + 61 = 311 kW shaft.
 */
export function cruisePowerParts(p: Params, vMps: number, massKg = p.massKg): CruisePower {
  const v = Math.max(vMps, 1);
  const W = massKg * G;
  const Aspan = (Math.PI * p.liftSpanM * p.liftSpanM) / 4;
  const inducedW = Aspan > 0 ? (p.cruiseInducedFactor * W * W) / (2 * p.airDensityKgM3 * v * Aspan) : Infinity;
  const parasiteW = 0.5 * p.airDensityKgM3 * (p.cdA_m2 + p.flightCdAAdd_m2) * v * v * v;
  const mu = v / p.tipSpeedMps;
  const profileW = p.rotorProfileHoverKW * 1000 * p.rotorProfileFactor * (1 + 4.65 * mu * mu);
  return { inducedW, parasiteW, profileW, shaftW: inducedW + parasiteW + profileW };
}

/** Cruise shaft power (W). */
export function cruisePowerW(p: Params, vMps: number, massKg = p.massKg): number {
  return cruisePowerParts(p, vMps, massKg).shaftW;
}

/**
 * J105 two-speed rule: a hop from 60 km up to the fast band's own battery range (about 105 km) flies at the fast
 * cruise (350 km/h, arm-fairing wings, slowed rotors); shorter and longer hops fly at 250 km/h (up to the air range,
 * under 130 km). Both limits come from the battery rule, not fixed numbers (producer, 27 Nov 2026).
 */
export function airHopCruiseKmh(p: Params, distanceKm: number): number {
  return distanceKm >= p.airFastMinKm && distanceKm <= airFastBandMaxKm(p) && p.airFastCruiseKmh > p.airCruiseKmh ? p.airFastCruiseKmh : p.airCruiseKmh;
}

/** Upper end of the fast band: the air range at the fast cruise, ((1 − reserve) × pack − hover budget) / fast kWh per km. Five Air: 104.7 km. */
export function airFastBandMaxKm(p: Params): number {
  if (discAreaM2(p) <= 0) return 0;
  return Math.max(0, ((1 - p.airReserveFraction) * usableBatteryKWh(p) - hoverBudgetKWh(p)) / airEnergyPerKm(p, p.airFastCruiseKmh));
}

/**
 * Cruise shaft power on a hop whose cruise is cruiseKmh (W). Up to 250 km/h: the compound-multicopter model.
 * Above it (fast band): the 250 km/h power scaled so that the energy per km reaches airFastEnergyFactor x the
 * 250 km/h figure at the fast cruise speed [P, J105]; the wing configuration is not modelled from first principles.
 */
export function airCruiseShaftW(p: Params, vMps: number, cruiseKmh = p.airCruiseKmh, massKg = p.massKg): number {
  const v0 = kmhToMps(p.airCruiseKmh);
  if (cruiseKmh <= p.airCruiseKmh || vMps <= v0) return cruisePowerW(p, vMps, massKg);
  const vF = kmhToMps(cruiseKmh);
  const f = Math.min(1, (vMps - v0) / Math.max(1e-6, vF - v0));
  return cruisePowerW(p, v0, massKg) * (vMps / v0) * (1 + (p.airFastEnergyFactor - 1) * f);
}

/** Cruise energy per km from the battery (kWh/km). Five Air: about 1.35 at 250 km/h (1.1 optimistic); 1.68 at 350 km/h. */
export function airEnergyPerKm(p: Params, cruiseKmh = p.airCruiseKmh): number {
  const v = kmhToMps(cruiseKmh);
  return ((airCruiseShaftW(p, v, cruiseKmh) / p.airDriveEff / v) * 1000) / J_PER_KWH;
}

/** Planning hover budget: two minutes of hover per flight (take-off plus landing), from the battery, kWh. */
export function hoverBudgetKWh(p: Params): number {
  return ((hoverPowerW(p) / p.airDriveEff) * 120) / J_PER_KWH;
}

/** Planning energy for one flight of d km: hover budget + d × cruise energy per km at the hop's cruise speed (kWh). */
export function airHopEnergyKWh(p: Params, distanceKm: number): number {
  return hoverBudgetKWh(p) + distanceKm * airEnergyPerKm(p, airHopCruiseKmh(p, distanceKm));
}

/** Air range with the reserve, (1 − reserve) × pack − hover budget, divided by cruise energy per km (km). Five Air: 129.9 km (under 130). */
export function airRangeKm(p: Params): number {
  if (discAreaM2(p) <= 0) return 0;
  return Math.max(0, ((1 - p.airReserveFraction) * usableBatteryKWh(p) - hoverBudgetKWh(p)) / airEnergyPerKm(p));
}

/** Optimistic cruise case from the design (interference 1.2, CdA 0.55, profile 40 kW). */
export function optimisticAir(p: Params): Params {
  return { ...p, cruiseInducedFactor: (p.cruiseInducedFactor * 1.2) / 1.5, flightCdAAdd_m2: p.flightCdAAdd_m2 * (0.1 / 0.19), rotorProfileFactor: 40 / 61 };
}

/** Disc loading including download, T / A (N/m²). Five Air ≈ 1,074. */
export function discLoading(p: Params): number {
  return hoverThrustN(p) / discAreaM2(p);
}

/**
 * Block time of an air hop in the timing model (J105): overhead + d / cruise × 60 minutes. The overhead is
 * 2.41 min at 250 km/h and 2.52 min at 350 km/h (the 0.2 g transition to 350 takes v / 2a = 24.8 s).
 * 30 km: 9.61 min; 89 km at 350: 17.8 min.
 */
export function airHopTimingModelMin(distanceKm: number, p?: Params): number {
  const kmh = p ? airHopCruiseKmh(p, distanceKm) : distanceKm >= 60 && distanceKm <= 104.7 ? 350 : 250;
  return (kmh > 250 ? 2.52 : 2.41) + (distanceKm / kmh) * 60;
}

export function isFiniteAll(...xs: number[]): boolean {
  return xs.every((x) => Number.isFinite(x));
}
