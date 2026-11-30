export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  level: QualityLevel;
  /** Upper bound of the device pixel ratio used for rendering. */
  maxPixelRatio: number;
  bloom: boolean;
  shadows: boolean;
  /** Particle spawn multiplier. */
  particles: number;
  /** Ambient dust motes. */
  dust: number;
}

export const PRESETS: Record<QualityLevel, QualityPreset> = {
  low: { level: 'low', maxPixelRatio: 1, bloom: false, shadows: false, particles: 0.5, dust: 40 },
  medium: { level: 'medium', maxPixelRatio: 1.5, bloom: true, shadows: false, particles: 0.8, dust: 90 },
  high: { level: 'high', maxPixelRatio: 2, bloom: true, shadows: true, particles: 1, dust: 160 },
};

const ORDER: QualityLevel[] = ['low', 'medium', 'high'];

/** Initial guess for "auto": phones/tablets start at medium, desktops at high. */
export function initialAutoLevel(info: { coarsePointer: boolean; cores: number }): QualityLevel {
  if (info.coarsePointer) return 'medium';
  return info.cores >= 4 ? 'high' : 'medium';
}

/**
 * Adaptive quality: watches frame times and lowers the render resolution, then the
 * preset, when the game cannot hold its target frame rate. It recovers slowly when
 * there is headroom again. Pure logic so it can be unit tested.
 */
export class AutoQuality {
  level: QualityLevel;
  /** Multiplier applied to the preset's pixel ratio (0.5..1). */
  resolutionScale = 1;
  private samples: number[] = [];
  private sampleTime = 0;
  private goodTime = 0;
  private cooldown = 0;
  enabled = true;
  private ceiling = ORDER.length - 1;

  constructor(
    initial: QualityLevel,
    private readonly maxLevel: QualityLevel = 'high',
    private readonly targetFps = 55,
  ) {
    this.level = initial;
  }

  /** Feed one frame. Returns true when the level or resolution changed. */
  frame(dt: number): boolean {
    if (!this.enabled || !(dt > 0) || dt > 0.5) return false;
    this.samples.push(dt);
    this.sampleTime += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.sampleTime < 2) return false;

    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    const fps = 1 / avg;
    this.samples = [];
    this.sampleTime = 0;
    if (this.cooldown > 0) return false;

    if (fps < this.targetFps - 8) {
      this.goodTime = 0;
      this.cooldown = 2;
      if (this.resolutionScale > 0.75) {
        this.resolutionScale = Math.max(0.75, this.resolutionScale - 0.125);
        return true;
      }
      const i = ORDER.indexOf(this.level);
      if (i > 0) {
        this.level = ORDER[i - 1]!;
        // Never climb back to a level that already proved too slow (avoids oscillating).
        this.ceiling = i - 1;
        this.resolutionScale = 1;
        return true;
      }
      if (this.resolutionScale > 0.5) {
        this.resolutionScale = Math.max(0.5, this.resolutionScale - 0.125);
        return true;
      }
      return false;
    }
    if (fps > this.targetFps + 3) {
      this.goodTime += 2;
      if (this.goodTime >= 12) {
        this.goodTime = 0;
        if (this.resolutionScale < 1) {
          this.resolutionScale = Math.min(1, this.resolutionScale + 0.125);
          this.cooldown = 4;
          return true;
        }
        const i = ORDER.indexOf(this.level);
        if (i < Math.min(ORDER.indexOf(this.maxLevel), this.ceiling)) {
          this.level = ORDER[i + 1]!;
          this.cooldown = 6;
          return true;
        }
      }
    } else this.goodTime = 0;
    return false;
  }

  reset(): void {
    this.samples = [];
    this.sampleTime = 0;
    this.cooldown = 1;
  }
}
