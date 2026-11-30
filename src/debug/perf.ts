/**
 * Frame-time recorder used by the performance tests (and the dev overlay).
 * Keeps fixed-size ring buffers so recording itself never allocates per frame.
 */
export class PerfRecorder {
  private readonly size: number;
  private readonly frame: Float32Array;
  private readonly cpu: Float32Array;
  private readonly heroStep: Float32Array;
  private n = 0;

  constructor(size = 7200) {
    this.size = size;
    this.frame = new Float32Array(size);
    this.cpu = new Float32Array(size);
    this.heroStep = new Float32Array(size);
  }

  push(frameMs: number, cpuMs: number, heroStep: number): void {
    const i = this.n % this.size;
    this.frame[i] = frameMs;
    this.cpu[i] = cpuMs;
    this.heroStep[i] = heroStep;
    this.n++;
  }

  reset(): void {
    this.n = 0;
  }

  get count(): number {
    return Math.min(this.n, this.size);
  }

  private values(buf: Float32Array): number[] {
    return Array.from(buf.subarray(0, this.count));
  }

  static stats(v: number[]): { avg: number; p50: number; p99: number; max: number; low1: number } {
    if (!v.length) return { avg: 0, p50: 0, p99: 0, max: 0, low1: 0 };
    const s = [...v].sort((a, b) => a - b);
    const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]!;
    const worst = s.slice(Math.floor(s.length * 0.99));
    return {
      avg: v.reduce((a, b) => a + b, 0) / v.length,
      p50: q(0.5),
      p99: q(0.99),
      max: s[s.length - 1]!,
      // "1 % low": average of the slowest 1 % of frames.
      low1: worst.reduce((a, b) => a + b, 0) / Math.max(1, worst.length),
    };
  }

  report(): Record<string, unknown> {
    const frame = this.values(this.frame);
    const cpu = this.values(this.cpu);
    // Smoothness: on-screen hero speed (displacement / frame time) should be constant while
    // running straight; fixed-step judder makes it jump between 0.5x and 1.5x.
    const steps = this.values(this.heroStep)
      .map((s, i) => s / Math.max(1, frame[i]!))
      .filter((v) => v > 0.002);
    const mean = steps.reduce((a, b) => a + b, 0) / Math.max(1, steps.length);
    const sd = Math.sqrt(steps.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, steps.length));
    return {
      frames: frame.length,
      frameMs: PerfRecorder.stats(frame),
      cpuMs: PerfRecorder.stats(cpu),
      longFrames33: frame.filter((f) => f > 33.4).length,
      cpuOver16: cpu.filter((c) => c > 16.7).length,
      heroStepJitter: mean > 0 ? sd / mean : 0,
    };
  }
}
