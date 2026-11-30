import { describe, expect, it } from 'vitest';
import { FixedStepper } from '../../src/core/fixedLoop';
import { rng } from '../../src/core/math';
import { SIM_DT } from '../../src/sim/constants';
import { initPhysics } from '../../src/sim/physics';
import { LEVELS } from '../../src/levels/index';
import { LevelSim } from '../../src/sim/LevelSim';
import { emptyInput } from '../../src/sim/motor';

/**
 * Regression tests for the P0 "hero randomly stops / micro-stutters while walking" bug
 * (BUGS.md #1 and #2).
 */

/** On-screen speed variation (stdev / mean) of an object moving at constant speed. */
function judder(hz: number, interpolate: boolean): number {
  const stepper = new FixedStepper(SIM_DT);
  const r = rng(hz);
  let simX = 0;
  let prevX = 0;
  let lastDrawn = 0;
  const speeds: number[] = [];
  for (let f = 0; f < hz * 4; f++) {
    // Real displays deliver frames with ±0.3 ms jitter.
    const dt = 1 / hz + (r() - 0.5) * 0.0006;
    const n = stepper.advance(dt);
    for (let i = 0; i < n; i++) {
      prevX = simX;
      simX += 7.6 * SIM_DT;
    }
    const drawn = interpolate ? prevX + (simX - prevX) * stepper.alpha : simX;
    if (f > 10) speeds.push((drawn - lastDrawn) / dt);
    lastDrawn = drawn;
  }
  const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
  return Math.sqrt(speeds.reduce((a, b) => a + (b - mean) ** 2, 0) / speeds.length) / mean;
}

describe('motion smoothness (fixed 120 Hz step + render interpolation)', () => {
  it.each([60, 90, 120, 144])('%i Hz display: interpolation removes judder', (hz) => {
    const without = judder(hz, false);
    const withInterp = judder(hz, true);
    // Interpolated motion is (almost) perfectly even …
    expect(withInterp).toBeLessThan(0.08);
    // … and never worse than the raw fixed-step motion.
    expect(withInterp).toBeLessThanOrEqual(without + 1e-9);
  });

  it('documents the judder that existed before (90 / 144 Hz)', () => {
    expect(judder(90, false)).toBeGreaterThan(0.3);
    expect(judder(144, false)).toBeGreaterThan(0.3);
  });
});

describe('no stops at platform seams (ghost collisions)', () => {
  it('the hero keeps full speed running across the first seams of level 1', async () => {
    await initPhysics();
    const sim = new LevelSim(await LEVELS[0]!.load());
    let minSpeed = Infinity;
    let prevZ = sim.player.pos.z;
    for (let i = 0; i < 120 * 2.6; i++) {
      sim.step({ ...emptyInput(), moveZ: 1 });
      const sp = (sim.player.pos.z - prevZ) / SIM_DT;
      prevZ = sim.player.pos.z;
      // After the 0.5 s acceleration phase the speed must never dip.
      if (i > 60 && sim.motor.grounded) minSpeed = Math.min(minSpeed, sp);
    }
    sim.dispose();
    expect(minSpeed).toBeGreaterThan(7.3);
  });

  it('walls still stop the hero (velocity is absorbed after real contact)', async () => {
    await initPhysics();
    const { LevelBuilder } = await import('../../src/levels/builder');
    const b = new LevelBuilder('wall', 1, 0, 'moon', { par: 60 });
    b.start(12, 12).wall(0, 0, 3, 8, 4, 1);
    const sim = new LevelSim(b.build());
    for (let i = 0; i < 240; i++) sim.step({ ...emptyInput(), moveZ: 1 });
    expect(sim.player.pos.z).toBeLessThan(2.6);
    expect(Math.abs(sim.motor.vel.z)).toBeLessThan(0.5);
    sim.dispose();
  });
});
