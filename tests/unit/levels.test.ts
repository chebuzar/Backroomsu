import { beforeAll, describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/levels/index';
import { LevelSim } from '../../src/sim/LevelSim';
import { initPhysics } from '../../src/sim/physics';
import { Autopilot } from '../../src/sim/bot';
import { analyseLevel } from '../../src/sim/reach';
import { emptyInput } from '../../src/sim/motor';
import { FEET_OFFSET } from '../../src/sim/constants';
import type { LevelDef } from '../../src/sim/levelTypes';

const defs = new Map<string, LevelDef>();

beforeAll(async () => {
  await initPhysics();
  for (const l of LEVELS) defs.set(l.id, await l.load());
});

describe('level registry', () => {
  it('has 3 worlds × 4 levels, the last of each world is a boss', () => {
    expect(LEVELS).toHaveLength(12);
    for (const w of [1, 2, 3]) {
      const lv = LEVELS.filter((l) => l.world === w);
      expect(lv).toHaveLength(4);
      expect(lv.map((l) => l.boss)).toEqual([false, false, false, true]);
    }
  });
});

describe.each(LEVELS.map((l) => [l.id, l] as const))('level %s', (id, meta) => {
  it('is well formed', () => {
    const d = defs.get(id)!;
    expect(d.id).toBe(id);
    expect(d.parTime).toBe(meta.par);
    expect(d.cores).toHaveLength(3);
    expect(d.checkpoints.length).toBeGreaterThanOrEqual(1);
    expect(d.crystals.length).toBeGreaterThanOrEqual(25);
    expect(d.goal.y).toBeGreaterThan(-100);
    expect(!!d.boss).toBe(meta.boss);
    // The kill plane is below every surface.
    for (const s of d.solids) expect(s.pos.y - s.size.y / 2).toBeGreaterThan(d.killY);
  });

  it('goal, every energy core and every crystal are reachable (jump analysis)', () => {
    const r = analyseLevel(defs.get(id)!);
    expect(r.goal).toBe(true);
    expect(r.unreachableCores).toEqual([]);
    expect(r.unreachableCrystals).toEqual([]);
  });

  it('can be finished by the autopilot in the real physics', () => {
    const sim = new LevelSim(defs.get(id)!);
    const bot = new Autopilot();
    let steps = 0;
    while (!sim.finished && steps < 120 * 60 * 4) {
      sim.step(bot.next(sim));
      sim.drainEvents();
      steps++;
    }
    expect(sim.finished, `stuck at route node ${bot.maxNode}/${sim.def.route!.length - 1}`).toBe(true);
    sim.dispose();
  });

  it('nothing falls through the floor: dropping onto every solid lands safely', () => {
    const d = defs.get(id)!;
    const sim = new LevelSim(d);
    const big = d.solids.filter((s) => s.size.x >= 1.5 && s.size.z >= 1.5 && !s.rotY);
    for (const s of big) {
      const top = s.pos.y + s.size.y / 2;
      sim.physics.setPlayerPos({ x: s.pos.x, y: top + 6, z: s.pos.z });
      sim.player.pos = { x: s.pos.x, y: top + 6, z: s.pos.z };
      sim.motor.reset();
      // Fall until the first touchdown (belts / platforms may move us afterwards).
      let i = 0;
      do sim.step(emptyInput());
      while (!sim.motor.grounded && !sim.player.dead && ++i < 240);
      const feet = sim.player.pos.y - FEET_OFFSET;
      // Either standing on this solid or on something above it (e.g. a pillar) — never below.
      expect(sim.player.dead, `fell through solid at ${JSON.stringify(s.pos)}`).toBe(false);
      expect(feet, `sank below solid at ${JSON.stringify(s.pos)} ${s.kind}`).toBeGreaterThan(top - 0.1);
      sim.player.hp = 3;
      sim.player.invuln = 5;
    }
    sim.dispose();
  });
});
