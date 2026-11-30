import { LevelBuilder } from './builder';
import type { LevelDef } from '../sim/levelTypes';

/** World 1 — Moon Base. Teaches running, jumping, double jump, dash and stomping. */

export function w1l1(): LevelDef {
  const b = new LevelBuilder('w1l1', 1, 0, 'moon', { par: 95 });
  b.start(9, 9)
    .hint('move', 4)
    .decor('antenna', -3.4, 0, -3.4)
    .decor('dish', 3.2, 0, -3.2)
    .decor('rock', 3.4, 0, 2.4, 0.9);
  b.line(3, [0, 1, 1.5], [0, 1, 3.5]);

  // Long corridor: learn the camera.
  b.n(0, 0, 6, 16).hint('camera', 3, 0, -4).line(5, [0, 1, -3], [0, 1, 5]);
  b.decor('rock', 2.4, 0, -1, 0.7)
    .decor('crystalCluster', -2.3, 0, 2.5, 0.8)
    .decor('lamp', 2.6, 0, 6.5)
    .decor('lamp', -2.6, 0, 6.5);
  b.hint('jump', 2.6, 0, 6.5);

  // First gaps.
  b.n(2.2, 0, 5, 5).c(0, 2.2, -3.6);
  b.n(2.4, 1.2, 5, 5).line(2, [-1.2, 1, 0], [1.2, 1, 0]);
  b.n(2.6, 0, 6, 6).decor('rock', -2.2, 0, 2.2, 0.8).hint('doubleJump', 2.8, 0, 1.5);

  // A ledge that needs the double jump.
  b.n(1.5, 3.2, 8, 8).checkpoint(0, -1).hint('checkpoint', 2.5, 0, -1).decor('antenna', 3.2, 0, 3.2);
  b.line(3, [-2, 1, 2.5], [2, 1, 2.5]);

  // Side branch with the first energy core.
  b.push()
    .nx(1, 2.4, -1, 3.5, 3.5)
    .c()
    .nx(1, 2.4, 0.6, 3, 3)
    .hint('core', 2.5)
    .core()
    .decor('crystalCluster', 1, 0, 1, 0.6)
    .pop();

  // Ring of crystals and the dash.
  b.n(2.5, 0, 6, 8).ring(6, 1.8).hint('crystal', 3, 0, -2).hint('dash', 2.8, 0, 3);
  b.n(6.5, 0, 7, 7).line(3, [0, 2, -8.5], [0, 2, -5]);

  // Enemy plaza.
  b.n(2.5, 0.5, 13, 12).hint('stomp', 4, 0, -4).hopper(-3, 0.5).hopper(3, 2.5);
  b.ring(8, 4.6, 1)
    .decor('rock', -5, 0, 4.5, 1.1)
    .decor('rock', 5.2, 0, -4.4, 0.9)
    .decor('lamp', -5.8, 0, -5)
    .decor('lamp', 5.8, 0, -5);
  b.checkpoint(0, 4.5);

  // Moving platform.
  b.hint('moving', 3, 0, 5.5);
  b.mn(1.2, 8, 0, 4, 4, 2.6, 1.1).line(2, [0, 1, -4], [0, 1, -8]);
  b.n(1.2, 0, 7, 7).c();

  // Core 2: on a tall pillar, reached from a crate with the double jump.
  b.push();
  b.p(4.2, 1.3, 1.5, 1.8, 1.8, { kind: 'rock', h: 1.3 }).c();
  b.p(1.8, 3.2, 0, 1.8, 1.8, { kind: 'rock', h: 4.5 }).core();
  b.pop();

  // Staircase.
  b.n(2, 1, 4, 4).c().n(2, 1, 4, 4).c().n(2, 1, 4, 4).c();

  // Core 3: drop down to a hidden ledge, climb back up.
  b.push().nx(-1, 2.2, -3.6, 4, 4).core().decor('crystalCluster', -1.2, 0, 1.2, 0.7);
  b.n(1.8, 1.8, 3, 3).c().n(1.8, 1.8, 3, 3).pop();

  // Finale.
  b.n(3, 0, 12, 11).hint('portal', 4, 0, -2).goal(0, 2).ring(10, 3.6, 1);
  b.decor('antenna', -4.5, 0, 4).decor('antenna', 4.5, 0, 4).decor('dish', -4.8, 0, -3.5, 1.2);
  return b.build();
}

export function w1l2(): LevelDef {
  const b = new LevelBuilder('w1l2', 1, 1, 'moon', { par: 110 });
  b.start(8, 8).line(3, [0, 1, 1], [0, 1, 3.5]).decor('antenna', -3, 0, -3).decor('rock', 3, 0, -2.5);

  b.n(2.5, 0, 5, 7).c(0, 1, -1).c(0, 1, 1.5).drone([-3.2, 1.5, 0], [3.2, 1.5, 0], 2.2);
  b.n(3, 0.8, 6, 6).hint('crumble', 3);
  b.cn(1.5, 0, 2.8, 2.8).c().cn(1.8, 0, 2.8, 2.8).c().cn(1.8, 0.6, 2.8, 2.8).c();
  b.n(1.8, 0, 8, 8).checkpoint(0, 0).line(3, [-2.5, 1, 2.5], [2.5, 1, 2.5]).decor('lamp', 3.4, 0, -3.4);

  // The crater: drop into the basin, use the bounce pad to get out.
  b.n(2, -3.5, 17, 17).hint('bounce', 3.5, 0, -3);
  b.hopper(-4.5, -3).hopper(4.5, -1.5).ring(10, 6, 1);
  b.turret(-6.5, 6.5, 2.8, 16);
  b.decor('rock', 6.5, 0, 6, 1.3)
    .decor('rock', -7, 0, -6.5, 1)
    .decor('crystalCluster', 6.8, 0, -6.8)
    .decor('crystalCluster', -3, 0, 7.5, 0.7);
  b.push().p(0, 0.25, 4, 3.2, 3.2, { kind: 'bounce', h: 0.6 }).core(0, 9.2, 0).pop();
  // Exit ledge high above the basin.
  b.p(0, 6.5, 11.5, 7, 6).checkpoint(0, 0.5).line(3, [-2, 1, 1.5], [2, 1, 1.5]);

  // Drone bridge.
  b.n(1.5, 0, 3, 15).line(6, [0, 1, -6.5], [0, 1, 6.5]);
  b.drone([-3.5, 1.4, -3], [3.5, 1.4, -3], 2.4).drone([3.5, 1.4, 3.5], [-3.5, 1.4, 3.5], 2.4);

  // Zig-zag with a turret guarding it.
  b.n(2.5, 1, 4.5, 4.5).c();
  b.p(5, 0.6, 5, 4, 4).c().turret(0, 0, 2.6, 13);
  b.p(-5, 0.6, 5, 4, 4).c();
  b.push().nx(-1, 2.5, 1.2, 3, 3).nx(-1, 3, 1.5, 2.5, 2.5).core().pop();
  b.p(5, 0.6, 5, 4, 4).c();

  // Moving platforms over a pit with drones.
  b.mn(1.2, 7, 0, 3.5, 3.5, 2.8, 0.8).c(0, 1, -3.5);
  b.n(1.2, 0, 6, 6).drone([0, 1.4, -2], [0, 1.4, 2], 1.5).checkpoint(-1.5, 0);
  b.mnx(1, 1.5, 7, 0.5, 3.5, 3.5, 2.6, 0.8).c(-3.5, 1, 0);
  b.nx(1, 1.5, 0, 6, 6).c();

  // Core 3: crumble steps up to a floating rock.
  b.push();
  b.crumble(0, 1.6, -4.6, 2.4, 2.4)
    .crumble(0, 1.6, -3.4, 2.4, 2.4)
    .p(0, 1.6, -3.4, 2.4, 2.4, { kind: 'rock' })
    .core();
  b.pop();

  b.n(2.5, 0, 5, 5).c().n(2.8, 1.2, 5, 5).c();
  b.n(3, 0, 12, 11).goal(0, 2).ring(10, 3.8, 1).decor('antenna', -4.5, 0, 4).decor('dish', 4.5, 0, -3.8, 1.1);
  return b.build();
}

export function w1l3(): LevelDef {
  const b = new LevelBuilder('w1l3', 1, 2, 'moon', { par: 135 });
  b.start(8, 8).line(3, [0, 1, 1], [0, 1, 3.5]).decor('antenna', 3, 0, -3).decor('lamp', -3, 0, -3);

  // Tower 1: an elevator ride.
  b.n(2.5, 0, 5, 5).c();
  b.lift(1.2, 9, 3.5, 3.5, 2.4, 1.4).c(0, 1, 0);
  b.n(1.5, 0, 7, 7)
    .checkpoint(0, 0)
    .decor('antenna', -2.6, 0, 2.6, 1.2)
    .decor('dish', 2.6, 0, 2.4)
    .line(3, [-2, 1, -2.5], [2, 1, -2.5]);

  // Hidden core under tower 1 (fall-safe ledge reached by dropping off the side).
  b.push()
    .nx(1, 2.2, -4.5, 3.5, 3.5)
    .core()
    .decor('crystalCluster', 1, 0, -1, 0.6)
    .n(1.8, 1.9, 3, 3)
    .n(1.8, 1.9, 3, 3)
    .c()
    .pop();

  // Sky bridge of moving platforms to tower 2.
  b.mn(1.5, 6, 0, 3.2, 3.2, 2.5, 0.8).c(0, 1, -3);
  b.n(1.5, 0, 3, 3).c();
  b.mnx(-1, 1.5, 6, 0, 3.2, 3.2, 2.5, 0.8).c(3, 1, 0);
  b.nx(-1, 1.5, 0, 7, 7).turret(-2, 2, 2.4, 14).hopper(1.5, -1.5).ring(6, 2.4, 1);

  // Crumbling staircase down to the plaza.
  b.cn(2, -1.4, 2.6, 2.6).c().cn(2, -1.4, 2.6, 2.6).c().cn(2, -1.4, 2.6, 2.6).c();
  b.n(2, -1.2, 12, 12)
    .checkpoint(0, -4.5)
    .hopper(-3.5, 1)
    .hopper(3.5, 2)
    .drone([-4.5, 1.5, 4.5], [4.5, 1.5, 4.5], 2.5);
  b.ring(10, 4.8, 1)
    .decor('rock', -5, 0, -4.5)
    .decor('lamp', 5.4, 0, -5.2)
    .decor('crystalCluster', 5, 0, 4.8);

  // Pillar climb.
  b.p(3.5, 1.8, 7.5, 2.6, 2.6, { kind: 'rock', h: 4 }).c();
  b.p(-3.5, 1.8, 2.5, 2.6, 2.6, { kind: 'rock', h: 6 }).c();
  b.p(3.5, 1.8, 2.5, 2.6, 2.6, { kind: 'rock', h: 8 }).c();
  b.p(-3.5, 1.8, 2.5, 2.6, 2.6, { kind: 'rock', h: 10 }).c();
  // Core 2 at the very top, a double-jump above the last pillar.
  b.push().p(-2.6, 3.3, 0, 1.6, 1.6, { kind: 'rock', h: 13.3 }).core().pop();
  b.n(2, 0, 6, 6).decor('antenna', -2.2, 0, 2.2);
  b.push().nx(1, 3, 2.5, 2.2, 2.2, -1).turret(0, 0, 2.6, 16).pop();

  // Orbiting platform around a relay mast (core 3 sits on top of the mast).
  b.move(0, 0, 9);
  b.wall(0, -12, 0, 1.6, 14.5, 1.6, 'metal');
  b.loopMover(
    [
      [0, 0, -4.2],
      [4.2, 1.5, 0],
      [0, 3, 4.2],
      [-4.2, 1.5, 0],
    ],
    3,
    3,
    2.4,
  );
  b.push().p(0, 2.5, 0, 1.6, 1.6, { kind: 'metal', h: 0.4 }).core().pop();
  // Continue from the far point of the orbit.
  b.move(0, 3, 4.2).size(3, 3);
  b.n(1.3, -3, 6, 6).checkpoint(0, 0).line(3, [-2, 1, 0], [2, 1, 0]);
  b.n(2.5, 0, 3, 12)
    .drone([-3, 1.4, -2], [3, 1.4, -2], 2.6)
    .drone([3, 1.4, 3], [-3, 1.4, 3], 2.6)
    .line(4, [0, 1, -5], [0, 1, 5]);
  b.n(2.5, 1, 4, 4).c().n(2.5, 1, 4, 4).c();
  b.n(3, 0, 12, 11).goal(0, 2).ring(10, 3.8, 1).decor('antenna', -4.5, 0, 4).decor('antenna', 4.5, 0, 4);
  return b.build();
}

export function w1l4(): LevelDef {
  const b = new LevelBuilder('w1l4', 1, 3, 'moon', { par: 150 });
  b.start(8, 8).line(3, [0, 1, 1], [0, 1, 3.5]);
  b.n(2.5, 0, 5, 5).c().n(2.8, 1, 5, 5).c();
  b.push().nx(1, 2.5, 1.5, 3, 3).nx(1, 2.5, 1.2, 2.5, 2.5).core().pop();
  b.n(2.8, -0.5, 7, 7).checkpoint(0, 0).hint('boss', 3).line(3, [-2, 1, 2.5], [2, 1, 2.5]);
  b.n(1.5, 0, 5, 5);

  b.arena('crawler', 5 / 2 + 1.5 + 13, 13);
  b.goal(0, 0);
  // Cover pillars; two of them carry cores (double jump).
  b.wall(-7, 0, 2, 2.2, 2.6, 2.2).wall(7, 0, -2, 2.2, 2.6, 2.2).wall(0, 0, 7.5, 2.2, 2.6, 2.2);
  b.c(-7, 3.6, 2).core(7, 4, -2).core(0, 4, 7.5);
  b.ring(16, 10.5, 1).ring(8, 5, 1);
  b.checkpoint(0, -11);
  return b.build();
}
