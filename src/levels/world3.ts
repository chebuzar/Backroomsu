import { LevelBuilder } from './builder';
import type { LevelDef } from '../sim/levelTypes';

const temp = (id: string, index: number, par: number, gravity: number, boss = false): LevelDef => {
  const b = new LevelBuilder(id, 3, index, 'factory', { par, gravity });
  b.start(8, 8).n(2.5, 0, 5, 5).core().n(2.5, 0, 5, 5).core().n(2.5, 0, 5, 5).core();
  if (boss) b.arena('overseer', 16, 13).goal(0, 0);
  else b.n(2.5, 0, 10, 10).goal(0, 2);
  return b.build();
};
export const w3l1 = () => temp('w3l1', 0, 130, 1);
export const w3l2 = () => temp('w3l2', 1, 150, 1);
export const w3l3 = () => temp('w3l3', 2, 175, 1);
export const w3l4 = () => temp('w3l4', 3, 190, 1, true);
