import { LevelBuilder } from './builder';
import type { LevelDef } from '../sim/levelTypes';

/** World 2 — Frozen Belt. Slippery ice, low gravity, bounce pads and the Frost Warden. */

const ICE = { kind: 'ice' } as const;
const ROCK = { kind: 'rock' } as const;

export function w2l1(): LevelDef {
  const b = new LevelBuilder('w2l1', 2, 0, 'ice', { par: 120 });
  b.start(9, 9)
    .decor('iceSpike', -3.4, 0, -3.4)
    .decor('iceSpike', 3.4, 0, 3.2, 0.8)
    .decor('antenna', 3.4, 0, -3.4);
  b.line(3, [0, 1, 1.5], [0, 1, 3.5]);

  // First ice field.
  b.n(2, 0, 7, 12, 0, ICE)
    .hint('ice', 3.5, 0, -3.5)
    .line(4, [-1.5, 1, -4], [1.5, 1, 4])
    .decor('iceSpike', -2.8, 0, 4.2, 0.7);
  // Narrow ice bridge turning right, with a rolling spike ball.
  b.nx(1, 0, 0, 13, 4, 4, ICE).line(5, [-5, 1, 0], [5, 1, 0]).spiker([-4.5, 0, 0], [4.5, 0, 0], 2.2);
  b.nx(1, 2.5, 0.8, 8, 8).hopper(1.5, 1.5).checkpoint(-1.5, -1.5).ring(5, 2.6, 1).decor('iceSpike', 3, 0, -3);

  // Slalom on small ice floes.
  b.n(2.5, 0, 4, 4, 0, ICE).c().n(2.5, 0.8, 4, 4, 2.2, ICE).c().n(2.5, 0.8, 4, 4, -2.2, ICE).c();

  // Ice rink with two spike balls; core 1 off to the side.
  b.n(2.5, 0, 11, 11, 0, ICE)
    .ring(8, 3.6, 1)
    .spiker([-4.5, 0, -2.2], [4.5, 0, -2.2], 3)
    .spiker([4.5, 0, 2.2], [-4.5, 0, 2.2], 3);
  b.push()
    .nx(-1, 3, 1.4, 3, 3)
    .c()
    .nx(-1, 3, 1.4, 3, 3, 0, ICE)
    .core()
    .decor('iceSpike', 0.9, 0, 0.9, 0.5)
    .pop();

  b.mn(1.5, 8, 0, 3.6, 3.6, 2.4, 1).line(2, [0, 1, -4], [0, 1, -8]);
  b.n(1.5, 0, 7, 7).checkpoint(0, 0).drone([-3, 1.5, 2.2], [3, 1.5, 2.2], 2.2);
  b.cn(1.8, 0.5, 2.8, 2.8).c().cn(1.8, 0.5, 2.8, 2.8).c().cn(1.8, 0.5, 2.8, 2.8).c();
  b.n(2, 0, 6, 6, 0, ICE).c();

  // Icy staircase down; core 2 hides below it.
  b.n(1.5, -1.5, 4, 6, 0, ICE).c().n(1.5, -1.5, 4, 6, 0, ICE).c().n(1.5, -1.5, 4, 6, 0, ICE).c();
  b.push().nx(1, 2.5, -3, 3.4, 3.4).core().n(1.8, 1.8, 3, 3).n(1.8, 1.8, 3, 3).c().pop();
  b.n(2.5, 0, 9, 9)
    .hopper(-2.5, 1)
    .hopper(2.5, -1)
    .line(3, [-3, 1, 3], [3, 1, 3])
    .decor('iceSpike', -3.6, 0, -3.6);
  b.push().nx(1, 3, 1, 2.2, 2.2, 0).turret(0, 0, 2.6, 15).pop();

  // Lift to the summit; core 3 on a frozen pillar.
  b.lift(1.2, 6.5, 3.6, 3.6, 2.2, 1.2).c(0, 1, 0);
  b.n(1.5, 0, 7, 7, 0, ICE).checkpoint(0, 0);
  b.push().p(-2.4, 3.2, 1.5, 1.8, 1.8, { kind: 'ice', h: 3.2 }).core().pop();
  b.n(2.5, 0.8, 4, 4, 0, ICE).c().n(2.5, 0.8, 4, 4, 0, ICE).c();
  b.n(3, 0, 12, 11, 0, ICE)
    .goal(0, 2)
    .ring(10, 3.8, 1)
    .decor('iceSpike', -4.6, 0, 4)
    .decor('iceSpike', 4.6, 0, 4, 1.2);
  return b.build();
}

export function w2l2(): LevelDef {
  const b = new LevelBuilder('w2l2', 2, 1, 'ice', { par: 130, gravity: 0.6 });
  b.start(9, 9, 'rock')
    .hint('lowgrav', 4)
    .decor('crystalCluster', -3.4, 0, 3.4)
    .decor('rock', 3.4, 0, -3.2, 1.2);
  b.line(3, [0, 1, 1.5], [0, 1, 3.5]);

  // Wide floaty jumps between asteroids.
  b.n(3.5, 0, 5, 5, 0, ROCK).c(0, 2.2, -4.3).c();
  b.n(4.5, 1.5, 4, 4, 2.2, ROCK).c();
  b.n(4.5, 1.5, 4, 4, -2.2, ROCK).c();
  b.n(5, -1, 7, 7, 0, ROCK)
    .checkpoint(0, -1)
    .drone([-3, 1.6, 2], [3, 1.6, 2], 2)
    .decor('crystalCluster', 2.6, 0, -2.6, 0.7);

  // Orbiting asteroid; core 1 floats at the centre of the orbit.
  b.move(0, 0, 3.5 + 0.4 + 1.8 + 6);
  b.loopMover(
    [
      [0, 0, -6],
      [6, 1, 0],
      [0, 2, 6],
      [-6, 1, 0],
    ],
    3.6,
    3.6,
    2.2,
  );
  b.push().p(0, 3.2, 0, 1.8, 1.8, ROCK).core().ring(5, 1.6, 1).pop();
  b.move(0, 2, 6).size(3.6, 3.6);
  b.n(2, -2, 6, 6, 0, ROCK).c();

  // Drones crossing a field of small rocks.
  b.n(4, 0.5, 3.5, 3.5, 2.5, ROCK)
    .c()
    .dronePath(
      [
        [-4, 1.6, 3],
        [4, 1.6, 3],
      ],
      2.5,
    );
  b.n(4, 0.5, 3.5, 3.5, -3, ROCK).c();
  b.n(4, 0.5, 3.5, 3.5, 2.5, ROCK).c();
  b.mnx(1, 2, 9, 0.5, 3.6, 3.6, 2.4, 0.6).c(-4.5, 1, 0);
  b.nx(1, 2, 0, 7, 7, 0, ROCK).checkpoint(0, 0).hopper(2, 2);

  // Crumbling asteroid chain.
  b.cn(2.5, 1, 2.8, 2.8).c().cn(2.5, 1, 2.8, 2.8).c().cn(2.5, 1, 2.8, 2.8).c();
  b.n(2.5, 0, 6, 6, 0, ROCK);
  // Core 2: high above, a full double jump.
  b.push().p(1.8, 4.1, 0, 1.8, 1.8, ROCK).core().pop();

  // The big gap: 9 m (double jump or dash in low gravity).
  b.n(9, 0, 6, 6, 0, ROCK).line(4, [0, 2.5, -11], [0, 2.5, -5]);
  // Core 3: far asteroid off to the side (needs a dash).
  b.push().nx(-1, 8, 0, 3, 3, 0, ROCK).core().pop();

  b.n(3, 0, 9, 9, 0, ROCK).hopper(-2.5, 0).hopper(2.5, 2).turret(3, -3, 2.8, 15).ring(6, 3, 1);
  b.n(4, 1.5, 4, 4, 0, ROCK).c().n(4, 1.5, 4, 4, 0, ROCK).c();
  b.n(3, 0, 12, 11, 0, ROCK)
    .goal(0, 2)
    .ring(10, 3.8, 1)
    .decor('crystalCluster', -4.5, 0, 4)
    .decor('crystalCluster', 4.5, 0, 4, 1.2);
  return b.build();
}

export function w2l3(): LevelDef {
  const b = new LevelBuilder('w2l3', 2, 2, 'ice', { par: 175, gravity: 0.8 });
  b.start(9, 9)
    .decor('iceSpike', -3.4, 0, 3.4)
    .decor('antenna', 3.4, 0, -3.4)
    .line(3, [0, 1, 1.5], [0, 1, 3.5]);
  b.n(2.5, 0, 6, 6, 0, ICE).c();

  // Bounce pad up to the first spire.
  b.n(2, 0, 4, 4, 0, { kind: 'bounce' }).hint('bounce', 3);
  b.n(1.2, 6.2, 7, 7, 0, ICE)
    .checkpoint(0, 0)
    .line(3, [-2, 1, 2.6], [2, 1, 2.6])
    .decor('iceSpike', -2.8, 0, -2.8);
  b.push().nx(1, 2.5, 1.5, 3, 3, 0, ICE).nx(1, 2.5, 1.5, 2.6, 2.6, 0, ICE).core().pop();

  // Crumbling ice bridge to the second spire.
  b.cn(1.6, 0, 2.6, 2.6).c().cn(1.6, 0, 2.6, 2.6).c().cn(1.6, 0, 2.6, 2.6).c().cn(1.6, 0, 2.6, 2.6).c();
  b.n(1.6, 0, 9, 9, 0, ICE)
    .spiker([-3.5, 0, -2], [3.5, 0, -2], 2.6)
    .spiker([3.5, 0, 2], [-3.5, 0, 2], 2.6)
    .ring(6, 3.2, 1);

  // Bounce chain upward.
  b.n(2, 0, 4, 4, 0, { kind: 'bounce' });
  b.n(1.2, 6.2, 4, 4, 0, { kind: 'bounce' }).c(0, 4, 0);
  b.n(1.2, 6.2, 7, 7, 0, ICE).checkpoint(0, 0).turret(2.2, 2.2, 2.6, 15);
  // Core 2: ride the second bounce higher and double-jump onto a floating crystal.
  b.push().p(-4.5, 4.5, -6, 2, 2, ICE).core().pop();

  // Sideways mover between spires.
  b.mnx(1, 1.5, 8, 0, 3.6, 3.6, 2.4, 0.8).c(-4, 1, 0);
  b.nx(1, 1.5, 0, 7, 7, 0, ICE).hopper(0, 1.5).c(-2, 1, -2);
  b.lift(1.2, 7, 3.4, 3.4, 2.2, 1.2).c(0, 1, 0);
  b.n(1.5, 0, 8, 8, 0, ICE).checkpoint(0, 0).drone([-3, 1.5, 2.5], [3, 1.5, 2.5], 2.4);

  // Summit stairs of small floes.
  b.n(2.5, 1, 3.5, 3.5, 2, ICE).c().n(2.5, 1, 3.5, 3.5, -2, ICE).c().n(2.5, 1, 3.5, 3.5, 2, ICE).c();
  // Core 3 on a frozen needle next to the stairs.
  b.push().p(-4.5, 3.8, 0, 1.6, 1.6, { kind: 'ice', h: 12 }).core().pop();

  // Aurora ridge: crumbling floes, a spike-ball rink and one more bounce.
  b.n(2.5, 0, 7, 7, 0, ICE).checkpoint(0, 0).c(2, 1, 2);
  b.cn(1.8, 0.4, 2.6, 2.6).c().cn(1.8, 0.4, 2.6, 2.6).c().cn(1.8, 0.4, 2.6, 2.6).c();
  b.n(1.8, 0, 10, 10, 0, ICE).spiker([-4, 0, 0], [4, 0, 0], 3).ring(8, 3.6, 1).hopper(3, 3);
  b.n(2, 0, 4, 4, 0, { kind: 'bounce' });
  b.n(1.2, 6.2, 6, 6, 0, ICE).c().drone([-2.5, 1.5, 0], [2.5, 1.5, 0], 2.2);
  b.mn(1.5, 7, 0, 3.4, 3.4, 2.4, 0.8).c(0, 1, -3.5);
  b.n(1.5, 0, 12, 11, 0, ICE)
    .goal(0, 2)
    .ring(10, 3.8, 1)
    .decor('iceSpike', -4.5, 0, 4, 1.3)
    .decor('iceSpike', 4.5, 0, 4);
  return b.build();
}

export function w2l4(): LevelDef {
  const b = new LevelBuilder('w2l4', 2, 3, 'ice', { par: 170, gravity: 0.85 });
  b.start(8, 8).line(3, [0, 1, 1], [0, 1, 3.5]).decor('iceSpike', -3, 0, -3);
  b.n(2.5, 0, 5, 5, 0, ICE).c().n(2.8, 1, 5, 5, 0, ICE).c();
  b.push().nx(-1, 2.5, 1.5, 3, 3).nx(-1, 2.5, 1.5, 2.5, 2.5, 0, ICE).core().pop();
  b.n(2.8, -0.5, 7, 7).checkpoint(0, 0).hint('boss', 3).line(3, [-2, 1, 2.5], [2, 1, 2.5]);
  b.n(1.5, 0, 5, 5);
  b.arena('frost', 5 / 2 + 1.5 + 13, 13);
  b.goal(0, 0);
  b.wall(-7.5, 0, 3, 2, 2.6, 2, 'ice').wall(7.5, 0, -3, 2, 2.6, 2, 'ice').wall(0, 0, 8, 2, 2.6, 2, 'ice');
  b.core(-7.5, 4, 3).core(7.5, 4, -3).c(0, 3.6, 8);
  b.ring(16, 10.5, 1).ring(8, 5, 1).decor('iceSpike', -9, 0, -6, 1.4).decor('iceSpike', 9, 0, 6, 1.2);
  b.checkpoint(0, -11);
  return b.build();
}
