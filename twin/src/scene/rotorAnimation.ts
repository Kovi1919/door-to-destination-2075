// Staged deploy / stow of the v3 roof rotors (ROOF_ROTOR_DESIGN.md §3.2-3.3). Pure functions, unit-tested.
//
// One deploy value f (0 = stowed in the roof rails, 1 = deployed and locked) drives the stages. The simulator ramps f up in
// about 9 s (ROTORS_OUT) and down in about 10 s (ROTORS_STOWED), so stowing plays the same stages in reverse:
//   deploy (9 s)                                   stow (10 s, the same in reverse)
//   0.0-1.5 s  rail doors open 110° inward         blades fold back along the arms (rotors braked and indexed)
//   1.5-6.5 s  arms swing 45° out and 35° up       rail doors open
//   6.5-7.0 s  down-locks engage                   arms swing down into the troughs
//   7.0-8.5 s  doors close flush (root shoe seals) up-locks engage
//   7.0-9.0 s  blades swing out, rotors spin up    doors close and latch

export interface RotorStages {
  /** Rail doors open 0..1 (they open, then close again once the arms are up). */
  doors: number;
  /** Arms raised 0..1 (0 = in the trough, 1 = 45° out and 35° up). */
  arms: number;
  /** Down-locks engaged 0..1. */
  locks: number;
  /** Blades unfolded 0..1 (0 = folded flat along the arm like a closed fan). */
  blades: number;
}

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const seg = (f: number, a: number, b: number) => smooth((f - a) / (b - a));

const T = 9; // deploy time the fractions refer to
export const STAGE_TIMES_S = { doorsOpen: [0, 1.5], arms: [1.5, 6.5], locks: [6.5, 7], doorsClose: [7, 8.5], blades: [7, 9] } as const;
const fr = (t: number) => t / T;

export function rotorStages(f: number): RotorStages {
  const open = seg(f, fr(0), fr(1.5));
  const close = seg(f, fr(7), fr(8.5));
  return {
    doors: f < fr(7) ? open : 1 - close,
    arms: seg(f, fr(1.5), fr(6.5)),
    locks: seg(f, fr(6.5), fr(7)),
    blades: seg(f, fr(7), fr(9)),
  };
}

/** Human-readable stage for the HUD. `opening` tells whether f is rising (deploy) or falling (stow). */
export function rotorStageLabel(f: number, opening = true): string {
  if (f <= 0.001) return 'Stowed in the roof rails';
  if (f >= 0.999) return 'Deployed and locked';
  if (opening) {
    if (f < fr(1.5)) return '1/5 Rail doors opening';
    if (f < fr(6.5)) return '2/5 Arms rising into the X (45° out, 35° up)';
    if (f < fr(7)) return '3/5 Down-locks engaging';
    if (f < fr(8.5)) return '4/5 Doors closing flush, blades unfolding';
    return '5/5 Blades locked, rotors spinning up';
  }
  if (f > fr(7.5)) return '1/4 Rotors braked; blades folding back along the arms';
  if (f > fr(6.5)) return '2/4 Rail doors opening';
  if (f > fr(1.5)) return '3/4 Arms swinging down into the troughs';
  return '4/4 Doors closing and latching';
}

/** Looping showroom cycle for the "Rotor demo" control (visual only, does not touch the simulation). */
export const DEMO_PERIOD_S = 26;
export interface DemoPose {
  deploy: number;
  tilt: number;
  spinning: boolean;
  opening: boolean;
}
export function demoPose(tSeconds: number): DemoPose {
  const t = ((tSeconds % DEMO_PERIOD_S) + DEMO_PERIOD_S) % DEMO_PERIOD_S;
  const lin = (a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  if (t < 1) return { deploy: 0, tilt: 0, spinning: false, opening: true }; // stowed pause
  if (t < 10) return { deploy: lin(1, 10), tilt: 0, spinning: false, opening: true }; // deploy, 9 s
  if (t < 12) return { deploy: 1, tilt: 0, spinning: true, opening: true }; // hover
  if (t < 13.5) return { deploy: 1, tilt: smooth(lin(12, 13.5)), spinning: true, opening: true }; // tilt for cruise
  if (t < 15) return { deploy: 1, tilt: 1, spinning: true, opening: true };
  if (t < 16) return { deploy: 1, tilt: 1 - smooth(lin(15, 16)), spinning: true, opening: false }; // level again
  return { deploy: 1 - lin(16, 26), tilt: 0, spinning: false, opening: false }; // stow, 10 s
}
