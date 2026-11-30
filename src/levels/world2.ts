import { LevelBuilder } from './builder';
import type { LevelDef } from '../sim/levelTypes';

const temp = (id: string, index: number, par: number, gravity: number, boss = false): LevelDef => {
  const b = new LevelBuilder(id, 2, index, 'ice', { par, gravity });
  b.start(8, 8).n(2.5, 0, 5, 5).core().n(2.5, 0, 5, 5).core().n(2.5, 0, 5, 5).core();
  if (boss) b.arena('frost', 16, 13).goal(0, 0);
  else b.n(2.5, 0, 10, 10).goal(0, 2);
  return b.build();
};
export const w2l1 = () => temp('w2l1', 0, 120, 1);
export const w2l2 = () => temp('w2l2', 1, 130, 0.6);
export const w2l3 = () => temp('w2l3', 2, 150, 0.8);
export const w2l4 = () => temp('w2l4', 3, 170, 0.85, true);
