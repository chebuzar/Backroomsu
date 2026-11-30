import type { LevelDef } from '../sim/levelTypes';

export interface LevelMeta {
  id: string;
  world: number;
  index: number;
  boss: boolean;
  par: number;
  load: () => Promise<LevelDef>;
}

// Each world is a separate chunk, so levels are downloaded only when needed.
const w1 = () => import('./world1');
const w2 = () => import('./world2');
const w3 = () => import('./world3');

export const LEVELS: LevelMeta[] = [
  { id: 'w1l1', world: 1, index: 0, boss: false, par: 95, load: () => w1().then((m) => m.w1l1()) },
  { id: 'w1l2', world: 1, index: 1, boss: false, par: 110, load: () => w1().then((m) => m.w1l2()) },
  { id: 'w1l3', world: 1, index: 2, boss: false, par: 135, load: () => w1().then((m) => m.w1l3()) },
  { id: 'w1l4', world: 1, index: 3, boss: true, par: 150, load: () => w1().then((m) => m.w1l4()) },
  { id: 'w2l1', world: 2, index: 0, boss: false, par: 120, load: () => w2().then((m) => m.w2l1()) },
  { id: 'w2l2', world: 2, index: 1, boss: false, par: 130, load: () => w2().then((m) => m.w2l2()) },
  { id: 'w2l3', world: 2, index: 2, boss: false, par: 175, load: () => w2().then((m) => m.w2l3()) },
  { id: 'w2l4', world: 2, index: 3, boss: true, par: 170, load: () => w2().then((m) => m.w2l4()) },
  { id: 'w3l1', world: 3, index: 0, boss: false, par: 155, load: () => w3().then((m) => m.w3l1()) },
  { id: 'w3l2', world: 3, index: 1, boss: false, par: 175, load: () => w3().then((m) => m.w3l2()) },
  { id: 'w3l3', world: 3, index: 2, boss: false, par: 200, load: () => w3().then((m) => m.w3l3()) },
  { id: 'w3l4', world: 3, index: 3, boss: true, par: 190, load: () => w3().then((m) => m.w3l4()) },
];

export const levelIndex = (id: string): number => LEVELS.findIndex((l) => l.id === id);

/** A level is unlocked when it is the first one or the previous level was completed. */
export function isUnlocked(id: string, completed: (id: string) => boolean): boolean {
  const i = levelIndex(id);
  if (i <= 0) return i === 0;
  return completed(LEVELS[i - 1]!.id);
}
