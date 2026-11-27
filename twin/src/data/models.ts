import type { PodModel, ModelId } from '../types';

// AERO X-75 three-mode family (PROJECT_BIBLE §3, global_system_plan §1). Air mode: v3 roof rotors (ROOF_ROTOR_DESIGN.md):
// two flush roof rails, four arms in an X, a coaxial pair of open rotors at each arm tip (8 rotors). The Duo is scaled to the
// 8 × 2.0 m (4 coaxial pairs, bible §3) on the same arm layout, span 4.46 m tip to tip. Range bands: L/D-free compound-multicopter cruise, planning to optimistic case [C].
// All figures are concept assumptions [S];
// CdA values are illustrative, not CFD-verified. The flying builds use the SSB-75 type X pack at 800 Wh/kg [S].
// Masses are the loaded (maximum take-off) mass, so every run is the worst case for lift.
export const MODELS: Record<ModelId, PodModel> = {
  duo: {
    id: 'duo',
    name: 'X-75 Duo Air',
    seats: '2 side by side',
    lengthM: 4.2,
    widthM: 1.9,
    heightM: 1.45,
    massKg: 1200,
    batteryNominalKWh: 160,
    batteryUsableKWh: 160,
    batteryType: 'SSB-75 type X, 800 Wh/kg [S], 200 kg',
    cdA_m2: 0.38,
    cassette: 'half',
    air: { maxTakeoffKg: 1200, rotorDiameterM: 2.0, liftSpanM: 4.46, profileHoverKW: 21.4, flightCdAAdd_m2: 0.13, motorRatingKW: 70, clearCircleM: 24, rangeBandKm: [110, 145] },
  },
  five: {
    id: 'five',
    name: 'X-75 Five Air',
    seats: '5 (2 + 3)',
    lengthM: 5.5,
    widthM: 2.05,
    heightM: 1.55,
    massKg: 1700,
    batteryNominalKWh: 240,
    batteryUsableKWh: 240,
    batteryType: 'SSB-75 type X, 800 Wh/kg [S], 300 kg',
    cdA_m2: 0.45,
    cassette: 'full',
    air: { maxTakeoffKg: 1700, rotorDiameterM: 2.3, liftSpanM: 5.28, profileHoverKW: 28.2, flightCdAAdd_m2: 0.19, motorRatingKW: 100, clearCircleM: 30, rangeBandKm: [125, 165] },
  },
  access: {
    id: 'access',
    name: 'X-75 Access Air',
    seats: '1 wheelchair + 2, side ramp',
    lengthM: 5.5,
    widthM: 2.05,
    heightM: 1.85,
    massKg: 1900,
    batteryNominalKWh: 240,
    batteryUsableKWh: 240,
    batteryType: 'SSB-75 type X, 800 Wh/kg [S], 300 kg',
    cdA_m2: 0.52,
    cassette: 'full',
    air: { maxTakeoffKg: 1900, rotorDiameterM: 2.3, liftSpanM: 5.28, profileHoverKW: 28.2, flightCdAAdd_m2: 0.19, motorRatingKW: 110, clearCircleM: 30, rangeBandKm: [110, 140] },
  },
  lounge: {
    id: 'lounge',
    name: 'X-75 Lounge (road + high-speed only)',
    seats: '8 (facing 4 + 4)',
    lengthM: 7.2,
    widthM: 2.1,
    heightM: 1.6,
    massKg: 3900,
    batteryNominalKWh: 160,
    batteryUsableKWh: 144,
    batteryType: 'SSB-75 type M, 415 Wh/kg',
    cdA_m2: 0.5,
    cassette: 'full',
  },
};

export const MODEL_IDS: ModelId[] = ['duo', 'five', 'access', 'lounge'];

/** Largest virtual platoon in the LATER-UPGRADE option (the baseline is 1: a 2 s headway). Pods are never coupled. */
export const MAX_PLATOON = 12;

export function maxPlatoonFor(_model: PodModel): number {
  return MAX_PLATOON;
}

export const canFly = (model: PodModel) => model.air !== undefined;
