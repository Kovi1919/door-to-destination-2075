import { describe, it, expect } from 'vitest';
import {
  G,
  dragForce,
  dragPower,
  kmhToMps,
  roadRangeKm,
  roadEnergyPerKm,
  trainCdAPerPod,
  trainDragPower,
  waysideEnergyPerPodKm,
  constantAccelDistance,
  constantAccelTime,
  draftRatio,
  platoonCdAPerPod,
  platoonGap,
  safeGapM,
  headwaySpacingM,
  halbachDragN,
  halbachLiftFraction,
} from '../simulation/physics';
import { DEFAULT_PARAMS, paramsForModel, validateParams } from '../data/params';

const RHO = 1.225;
const CDA = 0.45;

describe('drag model (brief golden tests)', () => {
  it('drag at 0 m/s is zero', () => {
    expect(dragForce(RHO, CDA, 0)).toBe(0);
    expect(dragPower(RHO, CDA, 0)).toBe(0);
  });

  it('doubling speed gives 4x drag force and 8x drag power', () => {
    const v = 37.3;
    expect(dragForce(RHO, CDA, 2 * v) / dragForce(RHO, CDA, v)).toBeCloseTo(4, 10);
    expect(dragPower(RHO, CDA, 2 * v) / dragPower(RHO, CDA, v)).toBeCloseTo(8, 10);
  });

  it('drag power at 83.333 m/s lies within 159-161 kW', () => {
    const kw = dragPower(RHO, CDA, 83.333) / 1000;
    expect(kw).toBeGreaterThanOrEqual(159);
    expect(kw).toBeLessThanOrEqual(161);
  });

  it('drag power at 166.667 m/s lies within 1.27-1.29 MW', () => {
    const mw = dragPower(RHO, CDA, 166.667) / 1e6;
    expect(mw).toBeGreaterThanOrEqual(1.27);
    expect(mw).toBeLessThanOrEqual(1.29);
  });
});

describe('constant acceleration (v² = 2as)', () => {
  it('0-600 km/h at 0.15 g takes about 113 s and 9.4 km (closed form)', () => {
    const v = kmhToMps(600);
    const a = 0.15 * G;
    expect(constantAccelTime(v, a)).toBeCloseTo(113.3, 0);
    expect(constantAccelDistance(v, a) / 1000).toBeCloseTo(9.44, 1);
  });

  it('fixed-step trapezoid integration matches v² = 2as', () => {
    const a = 0.15 * G;
    const vT = kmhToMps(600);
    const dt = 0.02;
    let v = 0;
    let s = 0;
    while (v < vT) {
      const v1 = Math.min(vT, v + a * dt);
      s += 0.5 * (v + v1) * dt;
      v = v1;
    }
    // final partial step is integrated over a full dt, so allow 0.1 % numerical tolerance
    expect(Math.abs(s - (vT * vT) / (2 * a)) / s).toBeLessThan(1e-3);
    expect(s / 1000).toBeGreaterThan(9.3);
    expect(s / 1000).toBeLessThan(9.5);
  });

  it('800 km/h research phase is roughly 16.8 km', () => {
    expect(constantAccelDistance(kmhToMps(800), 0.15 * G) / 1000).toBeCloseTo(16.8, 1);
  });
});

describe('adopted spec figures', () => {
  it('12-pod train CdA model: lead 0.45 + 0.12 per trailing pod, divided by pods', () => {
    expect(trainCdAPerPod(0.45, 12, 0.12)).toBeCloseTo((0.45 + 11 * 0.12) / 12, 12);
    expect(trainCdAPerPod(0.45, 1, 0.12)).toBe(0.45);
  });

  it('coupled 12-train reference (superseded design): about 3.87 MW drag and 0.69 kWh per pod-km at the wayside (drag only)', () => {
    const v = kmhToMps(550);
    expect(trainDragPower(DEFAULT_PARAMS, v, 12) / 1e6).toBeCloseTo(3.87, 1);
    const e = waysideEnergyPerPodKm(DEFAULT_PARAMS, v, 12, { includeLosses: false, formation: 'coupled' });
    expect(e).toBeGreaterThan(0.68);
    expect(e).toBeLessThan(0.7);
  });

  it('default placeholder guideway losses add a little on top, never reduce it', () => {
    const v = kmhToMps(550);
    const dragOnly = waysideEnergyPerPodKm(DEFAULT_PARAMS, v, 12, { includeLosses: false, formation: 'coupled' });
    const withLoss = waysideEnergyPerPodKm(DEFAULT_PARAMS, v, 12, { formation: 'coupled' });
    expect(withLoss).toBeGreaterThan(dragOnly);
    expect(withLoss).toBeLessThan(0.75);
  });

  it('solo sled at 400 km/h costs about 1.11 kWh per pod-km (drag only)', () => {
    const e = waysideEnergyPerPodKm(DEFAULT_PARAMS, kmhToMps(400), 1, { includeLosses: false });
    expect(e).toBeCloseTo(1.11, 1);
  });

  it('physics unchanged: the 2026 road-only spec Five (2,800 kg, 108 kWh usable) still gives about 550 km at 130 km/h', () => {
    // v1 golden test, run on the superseded spec numbers so the road physics stays comparable across versions
    const p = { ...DEFAULT_PARAMS, massKg: 2800, cdA_m2: 0.45, batteryNominalKWh: 120, batteryUsableFraction: 0.9 };
    expect(p.batteryNominalKWh * p.batteryUsableFraction).toBeCloseTo(108, 6);
    expect(roadEnergyPerKm(p, kmhToMps(130))).toBeCloseTo(0.196, 2);
    const range = roadRangeKm(p, kmhToMps(130));
    expect(range).toBeGreaterThan(540);
    expect(range).toBeLessThan(560);
  });

  it('three-mode Five Air (1,700 kg) by road at 130 km/h uses about 0.16 kWh/km, far below its 0.68-0.91 kWh/km in the air', () => {
    const p = paramsForModel(DEFAULT_PARAMS, 'five');
    const e = roadEnergyPerKm(p, kmhToMps(130));
    expect(e).toBeGreaterThan(0.14);
    expect(e).toBeLessThan(0.21);
  });

  it('default parameters validate; out-of-range values are flagged', () => {
    expect(validateParams(DEFAULT_PARAMS)).toEqual([]);
    expect(validateParams({ ...DEFAULT_PARAMS, cdA_m2: -1 }).length).toBe(1);
    expect(validateParams({ ...DEFAULT_PARAMS, massKg: NaN }).length).toBe(1);
  });
});

describe('multi-lane maglev highway: individual pods on their own maglev; virtual platoons as the later upgrade (J35)', () => {
  const p = paramsForModel(DEFAULT_PARAMS, 'five');
  const v = kmhToMps(550);

  it('a solo pod at 550 km/h costs about 2.10 kWh per pod-km at the wayside (drag only)', () => {
    expect(waysideEnergyPerPodKm(p, v, 1, { includeLosses: false })).toBeCloseTo(2.1, 1);
    expect(waysideEnergyPerPodKm(p, v, 1, { includeLosses: false })).toBeGreaterThan(2.09);
  });

  it('drafting: zero gap equals the coupled limit, the ratio rises with the gap toward solo drag', () => {
    expect(draftRatio(p, 0)).toBeCloseTo(0.12 / 0.45, 2);
    expect(draftRatio(p, 2.75)).toBeCloseTo(0.555, 2); // half a pod length: about 45 % less drag
    expect(draftRatio(p, 6)).toBeCloseTo(0.754, 2);
    expect(draftRatio(p, 60)).toBeGreaterThan(0.999);
    for (let g = 0; g < 50; g++) expect(draftRatio(p, g + 1)).toBeGreaterThan(draftRatio(p, g));
  });

  it('safe gap with the equal-braking rule is v·τ + margin: about 5.1 m at 550 km/h', () => {
    const sg = safeGapM(p, v);
    expect(sg.equalBraking).toBe(true);
    expect(sg.latencyM).toBeCloseTo(3.06, 2);
    expect(sg.gapM).toBeCloseTo(5.06, 2);
    expect(platoonGap(p, v)).toBe(6); // the set gap, which is above the safe gap
    // weaker followers: the gap grows with v² (hundreds of metres), so no close platoon
    const weak = safeGapM({ ...p, followerBrakeG: 0.25 }, v);
    expect(weak.equalBraking).toBe(false);
    expect(weak.gapM).toBeGreaterThan(300);
    // a slow brake command alone also opens the gap
    expect(safeGapM({ ...p, reactionTimeS: 0.2 }, v).gapM).toBeCloseTo(32.6, 1);
  });

  it('later upgrade only: a 12-pod virtual platoon at 6 m gaps costs about 1.63 kWh per pod-km (drag only): over 20 % below solo, 2.4 times the coupled train', () => {
    const plat = waysideEnergyPerPodKm(p, v, 12, { includeLosses: false });
    const solo = waysideEnergyPerPodKm(p, v, 1, { includeLosses: false });
    const coupled = waysideEnergyPerPodKm(p, v, 12, { includeLosses: false, formation: 'coupled' });
    expect(plat).toBeGreaterThan(1.6);
    expect(plat).toBeLessThan(1.66);
    expect(1 - plat / solo).toBeGreaterThan(0.2);
    expect(plat / coupled).toBeGreaterThan(2.2);
    expect(platoonCdAPerPod(p, 1, v)).toBe(p.cdA_m2);
    // tighter gaps help: 3 m gaps (needs τ ≤ 5 ms with a 1 m margin) would cost about 1.3
    const tight = waysideEnergyPerPodKm({ ...p, platoonGapM: 3, reactionTimeS: 0.005, gapMarginM: 1 }, v, 12, { includeLosses: false });
    expect(tight).toBeGreaterThan(1.2);
    expect(tight).toBeLessThan(1.4);
  });

  it('the platoon can never fly closer than the safe gap, whatever gap is set', () => {
    expect(platoonGap({ ...p, platoonGapM: 1 }, v)).toBeCloseTo(safeGapM(p, v).gapM, 6);
  });

  it('passive Halbach skids: no lift below half the lift-off speed, full lift at 50 km/h, about 83 N of drag at 550 km/h', () => {
    expect(halbachLiftFraction(p, kmhToMps(20))).toBe(0);
    expect(halbachLiftFraction(p, kmhToMps(37.5))).toBeCloseTo(0.5, 6);
    expect(halbachLiftFraction(p, kmhToMps(50))).toBe(1);
    expect(halbachDragN(p, v)).toBeCloseTo((1700 * 9.80665) / 200, 6);
    // drag falls as speed rises (lift / drag grows in proportion to speed)
    expect(halbachDragN(p, kmhToMps(275))).toBeCloseTo(2 * halbachDragN(p, v), 6);
    // the magnetic drag adds about 0.03 kWh per pod-km at 550 km/h
    const withMag = waysideEnergyPerPodKm({ ...p, guidewayLossN: 0, levitationKWPerT: 0 }, v, 1);
    const dragOnly = waysideEnergyPerPodKm(p, v, 1, { includeLosses: false });
    expect(withMag - dragOnly).toBeCloseTo(0.027, 3);
  });
});

describe('J105 (27 Nov 2026): maglev cruise 600 km/h, parity with the timing model', () => {
  const p = paramsForModel(DEFAULT_PARAMS, 'five');
  const v = kmhToMps(600);

  it('the default cruise is 600 km/h: solo about 2.54 kWh per pod-km (about 1,520 kW), 333 m at the 2 s headway', () => {
    expect(DEFAULT_PARAMS.maglevCruiseKmh).toBe(600);
    const solo = waysideEnergyPerPodKm(p, v, 1);
    expect(solo).toBeCloseTo(2.54, 1);
    expect(Math.abs(solo - 2.54)).toBeLessThan(0.02);
    expect(Math.abs(solo * 600 - 1520) / 1520).toBeLessThan(0.02); // kWh per km x km per h = kW
    expect(headwaySpacingM(p, v)).toBeCloseTo(333.3, 1);
  });

  it('later-upgrade platoon: about 1.97 kWh per pod-km at 6 m and 1.56 at 3 m; the equal-braking safe gap is about 5.3 m, so 6 m holds', () => {
    expect(Math.abs(waysideEnergyPerPodKm(p, v, 12) - 1.97)).toBeLessThan(0.02);
    expect(Math.abs(waysideEnergyPerPodKm({ ...p, platoonGapM: 3, reactionTimeS: 0.003, gapMarginM: 1 }, v, 12) - 1.56)).toBeLessThan(0.02); // 3 m needs a very fast brake command
    const sg = safeGapM(p, v);
    expect(sg.equalBraking).toBe(true);
    expect(sg.gapM).toBeCloseTo(5.33, 1);
    expect(platoonGap(p, v)).toBe(6);
  });
});
