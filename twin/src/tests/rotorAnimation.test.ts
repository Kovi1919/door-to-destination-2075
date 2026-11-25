import { describe, it, expect } from 'vitest';
import { DEMO_PERIOD_S, demoPose, rotorStageLabel, rotorStages } from '../scene/rotorAnimation';
import { DEFAULT_PARAMS } from '../data/params';

describe('roof rotor deploy / stow stages (ROOF_ROTOR_DESIGN.md §3.2-3.3)', () => {
  const at = (s: number) => rotorStages(s / 9); // seconds into the 9 s deploy

  it('takes 9 s to deploy and 10 s to stow', () => {
    expect(DEFAULT_PARAMS.rotorDeployTimeS).toBe(9);
    expect(DEFAULT_PARAMS.rotorStowTimeS).toBe(10);
  });

  it('stowed: doors shut, arms in the troughs, blades folded; deployed: doors shut again, arms up, blades out', () => {
    expect(rotorStages(0)).toEqual({ doors: 0, arms: 0, locks: 0, blades: 0 });
    expect(rotorStages(1)).toEqual({ doors: 0, arms: 1, locks: 1, blades: 1 });
  });

  it('follows the design timeline: doors 0-1.5 s, arms 1.5-6.5 s, locks 6.5-7 s, doors close 7-8.5 s, blades 7-9 s', () => {
    expect(at(1.5).doors).toBeCloseTo(1, 6);
    expect(at(1.5).arms).toBeCloseTo(0, 6);
    expect(at(4).doors).toBe(1); // doors stay open while the arms swing
    expect(at(4).arms).toBeGreaterThan(0.3);
    expect(at(4).arms).toBeLessThan(0.7);
    expect(at(6.5).arms).toBeCloseTo(1, 6);
    expect(at(7).locks).toBeCloseTo(1, 6);
    expect(at(7).blades).toBeCloseTo(0, 6); // blades stay clipped until the arms are locked
    expect(at(8.5).doors).toBeCloseTo(0, 6); // doors flush again: the roof is smooth in flight
    expect(at(8).blades).toBeGreaterThan(0.3);
  });

  it('the arms never move while a door is shut, and the blades never unfold before the arms are locked', () => {
    for (let s = 0; s <= 9; s += 0.05) {
      const st = at(s);
      if (st.arms > 0.001 && st.arms < 0.999) expect(st.doors, `t=${s}`).toBe(1);
      if (st.blades > 0.001) expect(st.locks, `t=${s}`).toBeGreaterThan(0.999);
    }
  });

  it('labels name each step, deploy and stow', () => {
    expect(rotorStageLabel(0)).toMatch(/Stowed in the roof rails/);
    expect(rotorStageLabel(0.5 / 9)).toMatch(/Rail doors opening/);
    expect(rotorStageLabel(4 / 9)).toMatch(/Arms rising into the X/);
    expect(rotorStageLabel(6.8 / 9)).toMatch(/Down-locks/);
    expect(rotorStageLabel(7.8 / 9)).toMatch(/blades unfolding/);
    expect(rotorStageLabel(8.8 / 9)).toMatch(/spinning up/);
    expect(rotorStageLabel(1)).toMatch(/Deployed/);
    expect(rotorStageLabel(8.5 / 9, false)).toMatch(/blades folding/);
    expect(rotorStageLabel(4 / 9, false)).toMatch(/Arms swinging down/);
  });

  it('the demo loop deploys, hovers, tilts for cruise, levels and stows, never folding while spinning', () => {
    expect(demoPose(0).deploy).toBe(0);
    expect(demoPose(5.5).deploy).toBeCloseTo(0.5, 6);
    expect(demoPose(11).deploy).toBe(1);
    expect(demoPose(11).spinning).toBe(true);
    expect(demoPose(14).tilt).toBe(1);
    expect(demoPose(16.5).tilt).toBe(0);
    expect(demoPose(21).deploy).toBeCloseTo(0.5, 6);
    expect(demoPose(DEMO_PERIOD_S + 11).deploy).toBe(1);
    for (let t = 0; t < DEMO_PERIOD_S; t += 0.1) {
      const p = demoPose(t);
      if (p.tilt > 0 || p.spinning) expect(p.deploy).toBe(1);
    }
  });
});
