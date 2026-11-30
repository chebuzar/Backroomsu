import type { LevelProgress } from '../save/save';
import { emptyProgress } from '../save/save';
import { REWARD } from '../shop/skins';

export interface RunResult {
  time: number;
  crystals: number;
  cores: boolean[];
  parTime: number;
}

export interface RunOutcome {
  progress: LevelProgress;
  /** Crystals added to the wallet for this run. */
  earned: number;
  /** Stars as shown on the victory screen (cumulative best). */
  stars: [boolean, boolean, boolean];
  newStars: number;
  newRecord: boolean;
  newCores: number;
}

export const starCount = (s: readonly boolean[]): number => s.filter(Boolean).length;

/**
 * Merges a finished run into the saved progress.
 * Star 1: finish. Star 2: all energy cores found (across runs). Star 3: finish under par time.
 * Crystals pay out only for improvements, so replaying cannot farm the shop.
 */
export function applyRun(prev: LevelProgress | undefined, run: RunResult): RunOutcome {
  const base = prev ?? emptyProgress(run.cores.length);
  const cores = run.cores.map((c, i) => c || (base.cores[i] ?? false));
  const newCores = run.cores.filter((c, i) => c && !(base.cores[i] ?? false)).length;
  const stars: [boolean, boolean, boolean] = [
    true,
    base.stars[1] || cores.every(Boolean),
    base.stars[2] || run.time <= run.parTime,
  ];
  const newStars = starCount(stars) - starCount(base.stars);
  const crystalGain = Math.max(0, run.crystals - base.bestCrystals);
  const earned = crystalGain * REWARD.perCrystal + newCores * REWARD.perCore + newStars * REWARD.perStar;
  const newRecord = base.bestTime === null || run.time < base.bestTime;
  return {
    progress: {
      completed: true,
      bestTime: newRecord ? run.time : base.bestTime,
      bestCrystals: Math.max(base.bestCrystals, run.crystals),
      cores,
      stars,
    },
    earned,
    stars,
    newStars,
    newRecord,
    newCores,
  };
}
