import { beforeAll, describe, expect, it } from 'vitest';
import { LevelSim } from '../../src/sim/LevelSim';
import { initPhysics } from '../../src/sim/physics';
import { LevelBuilder } from '../../src/levels/builder';
import { emptyInput, type MotorInput } from '../../src/sim/motor';
import { FEET_OFFSET } from '../../src/sim/constants';

beforeAll(async () => {
  await initPhysics();
});

const run = (
  sim: LevelSim,
  steps: number,
  inp: Partial<MotorInput> | ((i: number) => Partial<MotorInput>) = {},
) => {
  const events: string[] = [];
  for (let i = 0; i < steps; i++) {
    const o = typeof inp === 'function' ? inp(i) : inp;
    sim.step({ ...emptyInput(), ...o });
    for (const e of sim.drainEvents()) events.push(e.type);
  }
  return events;
};

function testLevel() {
  const b = new LevelBuilder('test', 1, 0, 'moon', { par: 60 });
  b.start(6, 6).c(0, 1, 2).checkpoint(0, 0);
  b.p(0, 0, 8, 4, 6).c(0, 1, 0); // gap of 3 m
  b.p(0, 0, 9, 4, 6).goal(0, 1);
  return b.build();
}

describe('LevelSim', () => {
  it('player settles on the floor and is grounded', () => {
    const sim = new LevelSim(testLevel());
    run(sim, 60);
    expect(sim.motor.grounded).toBe(true);
    expect(sim.player.pos.y - FEET_OFFSET).toBeGreaterThan(-0.05);
    expect(sim.player.pos.y - FEET_OFFSET).toBeLessThan(0.1);
    sim.dispose();
  });

  it('never falls through the floor when dropped from height', () => {
    const def = testLevel();
    def.spawn = { x: 0, y: 30, z: 0 };
    const sim = new LevelSim(def);
    run(sim, 400);
    expect(sim.player.dead).toBe(false);
    expect(sim.player.pos.y - FEET_OFFSET).toBeGreaterThan(-0.05);
    sim.dispose();
  });

  it('collects a crystal by walking into it', () => {
    const sim = new LevelSim(testLevel());
    const ev = run(sim, 60, { moveZ: 1 });
    expect(ev).toContain('crystal');
    expect(sim.crystalCount).toBeGreaterThanOrEqual(1);
    sim.dispose();
  });

  it('falling into a pit kills and respawns quickly at the checkpoint', () => {
    const sim = new LevelSim(testLevel());
    run(sim, 30);
    const ev = run(sim, 600, { moveX: 1 });
    expect(ev).toContain('death');
    expect(ev).toContain('respawn');
    expect(sim.player.dead).toBe(false);
    sim.dispose();
  });

  it('respawn happens in under one second', () => {
    const sim = new LevelSim(testLevel());
    run(sim, 10);
    sim.kill();
    let n = 0;
    while (sim.player.dead && n < 1000) {
      sim.step(emptyInput());
      n++;
    }
    expect(n / 120).toBeLessThan(1);
  });

  it('can jump the gap and reach the goal', () => {
    const sim = new LevelSim(testLevel());
    run(sim, 30);
    // Run forward and jump near the edge of the first platform.
    const events: string[] = [];
    for (let i = 0; i < 1200 && !sim.finished; i++) {
      const z = sim.player.pos.z;
      const nearEdge = (z > 2.2 && z < 3) || (z > 10.2 && z < 11);
      const press = sim.motor.grounded && nearEdge;
      sim.step({ ...emptyInput(), moveZ: 1, jumpPressed: press, jumpHeld: true });
      for (const e of sim.drainEvents()) events.push(e.type);
    }
    expect(events, events.join(',')).not.toContain('death');
    expect(sim.finished).toBe(true);
    sim.dispose();
  });

  it('stomping an enemy kills it and bounces the hero', () => {
    const b = new LevelBuilder('st', 1, 0, 'moon', { par: 60 });
    b.start(10, 10).hopper(0, 0, 0.1);
    const def = b.build();
    def.spawn = { x: 0, y: 6, z: 0 };
    const sim = new LevelSim(def);
    const ev = run(sim, 120);
    expect(ev).toContain('stomp');
    expect(ev).not.toContain('hurt');
    expect(sim.enemies[0]!.alive).toBe(false);
    sim.dispose();
  });

  it('touching an enemy from the side hurts and grants invulnerability', () => {
    const b = new LevelBuilder('hu', 1, 0, 'moon', { par: 60 });
    b.start(14, 14).spiker([0, 0, 4], [0.1, 0, 4], 0.01);
    const sim = new LevelSim(b.build());
    run(sim, 30);
    const ev = run(sim, 100, { moveZ: 1 });
    expect(ev).toContain('hurt');
    expect(sim.player.hp).toBeLessThan(3);
    sim.dispose();
  });

  it('moving platforms carry the player', () => {
    const b = new LevelBuilder('mv', 1, 0, 'moon', { par: 60 });
    b.start(4, 4);
    b.mover([0, 0, 4], [0, 0, 14], 3, 3, 2, 1);
    const sim = new LevelSim(b.build());
    // Walk onto the platform while it waits at its start.
    run(sim, 75, { moveZ: 1 });
    run(sim, 40);
    const z0 = sim.player.pos.z;
    run(sim, 300);
    expect(sim.player.dead).toBe(false);
    expect(sim.player.pos.z).toBeGreaterThan(z0 + 4);
    sim.dispose();
  });

  it('crumbling platforms fall after standing on them', () => {
    const b = new LevelBuilder('cr', 1, 0, 'moon', { par: 60 });
    b.start(4, 4);
    b.crumble(0, 0, 3, 3, 3);
    const sim = new LevelSim(b.build());
    const ev = run(sim, 60, { moveZ: 1 });
    run(sim, 10);
    expect(ev).toContain('crumble');
    run(sim, 120);
    expect(sim.crumbles[0]!.state).not.toBe('idle');
    sim.dispose();
  });

  it('boss can be damaged only when exposed, and its defeat opens the portal', () => {
    const b = new LevelBuilder('boss', 1, 3, 'moon', { par: 60 });
    b.start(4, 4);
    b.arena('crawler', 16, 13);
    b.goal(0, 0);
    const sim = new LevelSim(b.build());
    expect(sim.goalOpen).toBe(false);
    const boss = sim.boss!;
    boss.start();
    boss.hit();
    expect(boss.hp).toBe(boss.maxHp);
    for (let i = 0; i < boss.maxHp; i++) {
      boss.exposed = true;
      boss.mode = 'fight';
      boss.hit();
    }
    expect(boss.mode).toBe('dead');
    run(sim, 200);
    expect(sim.goalOpen).toBe(true);
    sim.dispose();
  });
});
