/**
 * Fixed-timestep accumulator. The simulation always advances in identical `step`
 * increments, so gameplay is the same on 60 Hz, 120 Hz or throttled displays.
 */
export class FixedStepper {
  private acc = 0;

  constructor(
    readonly step: number,
    /** Upper bound of steps per frame, prevents a "spiral of death" after a long hitch. */
    readonly maxSteps = 8,
  ) {}

  /** Adds real elapsed time and returns how many fixed steps should run now. */
  advance(realDt: number): number {
    if (!(realDt > 0)) return 0;
    // Clamp huge gaps (tab switch, debugger) so we never try to catch up seconds of time.
    this.acc += Math.min(realDt, this.step * this.maxSteps);
    let n = Math.floor(this.acc / this.step + 1e-9);
    if (n > this.maxSteps) n = this.maxSteps;
    this.acc -= n * this.step;
    if (this.acc < 0) this.acc = 0;
    return n;
  }

  /** Fraction of a step left in the accumulator (0..1), usable for interpolation. */
  get alpha(): number {
    return this.acc / this.step;
  }

  reset(): void {
    this.acc = 0;
  }
}
