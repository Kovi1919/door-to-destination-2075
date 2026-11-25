// Fixed-timestep accumulator. Frame time from the renderer is accumulated in integer
// microseconds and consumed in whole simulation steps, so the frame rate cannot change
// the physical outcome (only how many steps happen per frame).
export interface Steppable {
  step(): void;
  readonly finished: boolean;
}

export class FixedStepAccumulator {
  private accUs = 0;
  readonly stepUs: number;
  stepsTaken = 0;

  constructor(private readonly sim: Steppable, stepSeconds: number, private readonly maxStepsPerFrame = 100000) {
    this.stepUs = Math.round(stepSeconds * 1e6);
  }

  /** Advance by a real (or scaled) frame duration in seconds; returns steps executed. */
  advance(frameSeconds: number): number {
    if (!(frameSeconds > 0)) return 0;
    this.accUs += Math.round(frameSeconds * 1e6);
    let n = 0;
    while (this.accUs >= this.stepUs && n < this.maxStepsPerFrame && !this.sim.finished) {
      this.sim.step();
      this.accUs -= this.stepUs;
      n++;
    }
    this.stepsTaken += n;
    return n;
  }
}
