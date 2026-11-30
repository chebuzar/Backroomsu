import { LevelBuilder } from './builder';
import type { LevelDef } from '../sim/levelTypes';

/** World 3 — Alien Factory. Conveyors, crushers, lasers, electric floors and the Overseer. */

const MET = { kind: 'metal' } as const;

export function w3l1(): LevelDef {
  const b = new LevelBuilder('w3l1', 3, 0, 'factory', { par: 155 });
  b.start(9, 9, 'metal')
    .decor('tank', -3.2, 0, -3.2)
    .decor('lamp', 3.4, 0, -3.4)
    .decor('pipe', 3, 0, 3, 1, Math.PI / 2);
  b.line(3, [0, 1, 1.5], [0, 1, 3.5]);

  // Conveyor belts: one helps, one fights you.
  b.n(1, 0, 4, 16, 0, { conveyor: [0, 3.2] })
    .hint('conveyor', 3, 0, -5)
    .line(5, [0, 1, -6], [0, 1, 6]);
  b.n(1.5, 0, 7, 7, 0, MET).c().decor('lamp', 3, 0, 3).decor('lamp', -3, 0, 3);
  b.n(1, 0, 4, 16, 0, { conveyor: [0, -3.2] }).line(5, [0, 1, -6], [0, 1, 6]);

  // Electric floor strip.
  b.n(1.5, 0, 9, 10, 0, MET)
    .electric(0, 0.5, 9, 3, 3.2, 1.5, 0)
    .hint('electric', 3, 0, -3.5)
    .checkpoint(0, 3.6);
  b.push().nx(1, 3, 1.5, 2.2, 2.2, 0, MET).turret(0, 0, 2.8, 15).pop();

  // Crusher corridor.
  b.n(1.5, 0, 5, 20, 0, MET).line(6, [0, 1, -8], [0, 1, 8]);
  b.crusher(0, -5.5, 3.6, 3.4, 4.6, 5, 1.3, 0)
    .crusher(0, 0, 3.6, 3.4, 4.6, 5, 1.3, 0.35)
    .crusher(0, 5.5, 3.6, 3.4, 4.6, 5, 1.3, 0.7);
  b.decor('pipe', -3, 0, -6, 1).decor('pipe', 3, 0, 4, 1);
  b.n(1.5, 0, 8, 8, 0, MET).checkpoint(0, 0).hopper(2.5, 2.5);
  // Core 1: on a press head, reachable from a side ledge.
  b.push().nx(-1, 2.5, 1.2, 3, 3, 0, MET).p(0, 3.2, 0, 1.6, 1.6, { kind: 'metal', h: 3.2 }).core().pop();

  // Sideways belt across a gap: it pushes you towards the edge.
  b.nx(1, 1.5, 0, 14, 4, 0, { conveyor: [0, 2.2] }).line(5, [-5, 1, -0.8], [5, 1, -0.8]);
  b.nx(1, 1.5, 0, 7, 7, 0, MET).drone([-2.5, 1.5, -2.5], [2.5, 1.5, -2.5], 2.2).c(2, 1, 2);

  // Moving platforms over the smelting pit.
  b.mn(1.5, 7, 0, 3.6, 3.6, 2.5, 0.8).c(0, 1, -3.5);
  b.n(1.5, 0, 4, 4, 0, MET).c();
  b.mn(1.5, 7, 1, 3.6, 3.6, 2.5, 0.8).c(0, 1, -3.5);
  b.n(1.5, 0, 9, 9, 0, MET).checkpoint(0, -2.5).turret(-3, 3, 2.6, 14).line(3, [-2, 1, 2.5], [2, 1, 2.5]);
  // Core 2: behind the turret, across a small gap.
  b.push().nx(-1, 2.8, 1, 3, 3, 3, MET).core().pop();

  // Stair of presses.
  b.n(2.2, 1, 4, 4, 0, MET).c().n(2.2, 1, 4, 4, 0, MET).c();
  b.n(2.2, 0, 4, 14, 0, { conveyor: [0, 4] }).line(4, [0, 1, -5], [0, 1, 5]);
  // Core 3: under the end of the belt on a ledge, climb back via a lift.
  b.push().nx(1, 2.2, -3.5, 3.4, 3.4, 4, MET).core().lift(1.2, 3.5, 3, 3, 2, 1).pop();

  // Smelter walkway: alternating electric strips and a hopper pit.
  b.n(2, 0, 8, 12, 0, MET)
    .electric(0, -3, 8, 2.5, 3, 1.4, 0)
    .electric(0, 3, 8, 2.5, 3, 1.4, 0.5)
    .line(4, [0, 1, -5], [0, 1, 5]);
  b.n(1.5, 0, 9, 9, 0, MET).checkpoint(0, -3).hopper(-2.5, 1).hopper(2.5, 2.5);
  b.push().nx(1, 3, 1, 2.2, 2.2, 0, MET).turret(0, 0, 2.6, 15).pop();
  b.mnx(-1, 1.5, 8, 0.5, 3.4, 3.4, 2.4, 0.8).c(4, 1, 0);
  b.nx(-1, 1.5, 0, 6, 6, 0, MET).c();
  b.n(2.5, 0, 12, 11, 0, MET)
    .goal(0, 2)
    .ring(10, 3.8, 1)
    .decor('tank', -4.5, 0, 4)
    .decor('tank', 4.5, 0, 4)
    .decor('lamp', -4.8, 0, -4.2);
  return b.build();
}

export function w3l2(): LevelDef {
  const b = new LevelBuilder('w3l2', 3, 1, 'factory', { par: 175 });
  b.start(9, 9, 'metal')
    .decor('lamp', -3.4, 0, -3.4)
    .decor('tank', 3.2, 0, -3.2)
    .line(3, [0, 1, 1.5], [0, 1, 3.5]);

  // First laser curtain.
  b.n(1.5, 0, 7, 12, 0, MET)
    .curtain(0, 0, 7, 'x', 3.2, 1.6, 0)
    .hint('laser', 3, 0, -4)
    .line(3, [0, 1, 2], [0, 1, 5]);

  // Rotating beam plaza.
  b.n(1.5, 0, 11, 11, 0, MET).sweep(0, 0.6, 0, 5.3, 1.3).ring(10, 4, 1.4).checkpoint(-4, -4);
  b.push().nx(1, 2.5, 1.5, 3, 3, 0, MET).nx(1, 2.5, 1.5, 2.6, 2.6, 0, MET).core().pop();

  // Two curtains with offset timing.
  b.n(1.5, 0, 6, 14, 0, MET)
    .curtain(0, -3, 6, 'x', 3, 1.4, 0)
    .curtain(0, 3, 6, 'x', 3, 1.4, 0.5)
    .line(5, [0, 1, -6], [0, 1, 6]);
  b.n(1.5, 0, 7, 7, 0, MET).checkpoint(0, 0).drone([-2.5, 1.5, 2.2], [2.5, 1.5, 2.2], 2.2);

  // Moving platforms past a spinning beam.
  b.mn(1.5, 8, 0, 3.6, 3.6, 2.6, 0.8).c(0, 1, -4);
  b.n(1.5, 0, 9, 9, 0, MET).sweep(0, 0.6, 0, 4.4, -1.5).spiker([-3.5, 0, 3.4], [3.5, 0, 3.4], 2.4);
  b.push().p(2.8, 3.6, -1, 1.4, 1.4, { kind: 'metal', h: 3.6 }).core().pop();

  // Electric checkerboard.
  b.n(1.5, 0, 8, 12, 0, MET);
  b.electric(-2, -3, 4, 3, 2.8, 1.3, 0)
    .electric(2, -3, 4, 3, 2.8, 1.3, 0.5)
    .electric(-2, 3, 4, 3, 2.8, 1.3, 0.5)
    .electric(2, 3, 4, 3, 2.8, 1.3, 0);
  b.line(4, [0, 1, -5], [0, 1, 5]);
  b.n(1.5, 0, 7, 7, 0, MET).checkpoint(0, 0).turret(2.5, 2.5, 2.6, 14);

  // Lift through a laser shaft.
  b.lift(1.2, 6, 3.4, 3.4, 2.2, 1.4).c(0, 1, 0);
  b.n(1.5, 0, 6, 12, 0, MET).curtain(0, 0, 6, 'x', 3.4, 1.6, 0.25).line(4, [0, 1, -5], [0, 1, 5]);
  // Core 3: floating platform beside the shaft (dash across).
  b.push().nx(-1, 6, 0.5, 2.6, 2.6, 0, MET).core().pop();

  // Beam plaza, a helping belt and a last curtain.
  b.n(1.5, 0, 10, 10, 0, MET).sweep(0, 0.6, 0, 4.8, 1.4).checkpoint(-3.6, -3.6).ring(8, 3.4, 1);
  b.n(1.5, 0, 4, 12, 0, { conveyor: [0, 3] }).line(4, [0, 1, -4.5], [0, 1, 4.5]);
  b.n(1.5, 0, 6, 10, 0, MET).curtain(0, 0, 6, 'x', 3, 1.4, 0.4).drone([-2.5, 1.5, 3.5], [2.5, 1.5, 3.5], 2.2);
  b.n(2.5, 1, 4, 4, 0, MET).c().n(2.5, 1, 4, 4, 0, MET).c();
  b.n(2.5, 0, 12, 11, 0, MET)
    .goal(0, 2)
    .ring(10, 3.8, 1)
    .decor('tank', -4.5, 0, 4)
    .decor('lamp', 4.6, 0, 4.2);
  return b.build();
}

export function w3l3(): LevelDef {
  const b = new LevelBuilder('w3l3', 3, 2, 'factory', { par: 200 });
  b.start(9, 9, 'metal')
    .decor('tank', -3.2, 0, -3.2)
    .decor('pipe', 3, 0, -3, 1)
    .line(3, [0, 1, 1.5], [0, 1, 3.5]);

  // Belt into a crusher gate.
  b.n(1, 0, 4, 14, 0, { conveyor: [0, 3] }).line(4, [0, 1, -5], [0, 1, 5]);
  b.n(1.5, 0, 6, 12, 0, MET)
    .crusher(0, -2.5, 4.6, 3.2, 4.6, 5.5, 1.2, 0)
    .crusher(0, 3, 4.6, 3.2, 4.6, 5.5, 1.2, 0.5);
  b.n(1.5, 0, 8, 8, 0, MET).checkpoint(0, 0).hopper(2.5, 2.5).hopper(-2.5, -2.5);

  // Bounce pad up to a gantry, guarded by drones.
  b.n(2, 0, 4, 4, 0, { kind: 'bounce' });
  b.n(1.2, 6.2, 6, 10, 0, MET)
    .drone([-2, 1.5, -2], [2, 1.5, -2], 2.4)
    .curtain(0, 2.5, 6, 'x', 3, 1.5, 0.3)
    .line(3, [0, 1, -4], [0, 1, -1]);
  b.push().nx(1, 3, 2, 2.6, 2.6, 0, MET).nx(1, 3, 1.5, 2.4, 2.4, 0, MET).core().pop();

  // Crumbling catwalk over the forge.
  b.cn(1.6, 0, 2.6, 2.6).c().cn(1.6, 0, 2.6, 2.6).c().cn(1.6, 0, 2.6, 2.6).c();
  b.n(1.6, 0, 10, 10, 0, MET).sweep(0, 0.6, 0, 4.8, 1.6).checkpoint(-3.8, -3.8).ring(8, 3, 1);

  // Mover through two curtains.
  b.mn(1.5, 9, 0, 3.4, 3.4, 2.4, 0.8).c(0, 1, -2).c(0, 1, -5).drone([-3.5, 1.4, -4.5], [3.5, 1.4, -4.5], 1.8);
  b.n(1.5, 0, 6, 6, 0, MET).turret(2, 2, 2.4, 14).c();

  // Electric belts.
  b.n(1, 0, 5, 14, 0, { conveyor: [0, -2.5] })
    .electric(0, 0, 5, 2.5, 3.2, 1.4, 0)
    .line(4, [0, 1, -5], [0, 1, 5]);
  b.n(1.5, 0, 8, 8, 0, MET).checkpoint(0, 0).spiker([-3, 0, 2.5], [3, 0, 2.5], 2.6);
  // Core 2: high on a chimney.
  b.push().p(-3, 3.8, -2.6, 1.6, 1.6, { kind: 'metal', h: 3.8 }).core().pop();

  // Final crusher run with a lift.
  b.n(1.5, 0, 5, 16, 0, MET)
    .crusher(0, -4, 3.8, 3.2, 4.4, 6, 1.1, 0.2)
    .crusher(0, 3, 3.8, 3.2, 4.4, 6, 1.1, 0.7)
    .line(4, [0, 1, -7], [0, 1, 7]);
  b.lift(1.2, 5.5, 3.4, 3.4, 2.2, 1.2).c(0, 1, 0);
  b.n(1.5, 0, 6, 6, 0, MET).drone([-2, 1.5, 0], [2, 1.5, 0], 2);
  // Core 3: across a wide gap (double jump + dash).
  b.push().nx(1, 7.5, 0, 2.6, 2.6, 0, MET).core().pop();

  // Forge heart: bounce up past a laser curtain, then crumbling grates.
  b.n(2, 0, 8, 8, 0, MET).checkpoint(0, 0).hopper(2.5, 2.5);
  b.n(2, 0, 4, 4, 0, { kind: 'bounce' });
  b.n(1.2, 6.2, 6, 12, 0, MET)
    .curtain(0, 1, 6, 'x', 3.2, 1.5, 0)
    .line(3, [0, 1, -5], [0, 1, -2])
    .spiker([-2.2, 0, 4], [2.2, 0, 4], 2.2);
  b.cn(1.6, 0, 2.6, 2.6).c().cn(1.6, -1, 2.6, 2.6).c();
  b.n(2.5, 1, 4, 4, 0, MET).c().n(2.5, 1, 4, 4, 0, MET).c();
  b.n(2.5, 0, 12, 11, 0, MET)
    .goal(0, 2)
    .ring(10, 3.8, 1)
    .decor('tank', -4.5, 0, 4)
    .decor('tank', 4.5, 0, 4)
    .decor('lamp', 0, 0, -4.8);
  return b.build();
}

export function w3l4(): LevelDef {
  const b = new LevelBuilder('w3l4', 3, 3, 'factory', { par: 190 });
  b.start(8, 8, 'metal').line(3, [0, 1, 1], [0, 1, 3.5]).decor('tank', -3, 0, -3);
  b.n(2.5, 0, 5, 5, 0, MET).c().n(2.8, 1, 5, 5, 0, MET).c();
  b.push().nx(1, 2.5, 1.5, 3, 3, 0, MET).nx(1, 2.5, 1.5, 2.5, 2.5, 0, MET).core().pop();
  b.n(2.8, -0.5, 7, 7, 0, MET).checkpoint(0, 0).hint('boss', 3).line(3, [-2, 1, 2.5], [2, 1, 2.5]);
  b.n(1.5, 0, 5, 5, 0, MET);
  b.arena('overseer', 5 / 2 + 1.5 + 13, 13, 'metal');
  b.goal(0, -6);
  b.wall(-8, 0, 2, 2, 2.6, 2, 'metal').wall(8, 0, 2, 2, 2.6, 2, 'metal').wall(0, 0, 9, 2, 2.6, 2, 'metal');
  b.core(-8, 4, 2).core(8, 4, 2).c(0, 3.6, 9);
  b.ring(16, 10.5, 1).ring(6, 3.5, 1).decor('tank', -10, 0, -5).decor('tank', 10, 0, -5);
  b.checkpoint(0, -11);
  return b.build();
}
