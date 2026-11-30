import { describe, expect, it } from 'vitest';
import { FixedStepper } from '../../src/core/fixedLoop';
import { angleDelta, approach, clamp, formatTime, rng, wrapAngle } from '../../src/core/math';
import { distSegmentSegment, distPointSegment } from '../../src/core/vec3';
import { pathPosition } from '../../src/sim/paths';

describe('FixedStepper', () => {
  it('runs the same number of steps regardless of the display refresh rate', () => {
    const run = (hz: number) => {
      const s = new FixedStepper(1 / 120);
      let steps = 0;
      for (let i = 0; i < hz * 2; i++) steps += s.advance(1 / hz);
      return steps;
    };
    expect(Math.abs(run(60) - 240)).toBeLessThanOrEqual(1);
    expect(Math.abs(run(120) - 240)).toBeLessThanOrEqual(1);
    expect(Math.abs(run(144) - 240)).toBeLessThanOrEqual(1);
  });

  it('clamps long hitches to maxSteps', () => {
    const s = new FixedStepper(1 / 120, 8);
    expect(s.advance(5)).toBe(8);
    expect(s.advance(0)).toBe(0);
    expect(s.advance(Number.NaN)).toBe(0);
  });
});

describe('math helpers', () => {
  it('clamp / approach', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(approach(0, 10, 3)).toBe(3);
    expect(approach(10, 0, 30)).toBe(0);
  });
  it('wraps angles', () => {
    expect(Math.abs(wrapAngle(Math.PI * 3))).toBeCloseTo(Math.PI);
    expect(wrapAngle(Math.PI * 2.5)).toBeCloseTo(Math.PI / 2);
    expect(angleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2);
  });
  it('rng is deterministic', () => {
    const a = rng(42);
    const b = rng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it('formats time', () => {
    expect(formatTime(75.5)).toBe('1:15.50');
  });
  it('segment distances', () => {
    const o = { x: 0, y: 0, z: 0 };
    expect(distPointSegment({ x: 0, y: 1, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })).toBeCloseTo(
      1,
    );
    expect(
      distSegmentSegment(o, { x: 0, y: 2, z: 0 }, { x: -1, y: 1, z: 1 }, { x: 1, y: 1, z: 1 }),
    ).toBeCloseTo(1);
  });
});

describe('pathPosition', () => {
  const path = [
    { x: 0, y: 0, z: 0 },
    { x: 10, y: 0, z: 0 },
  ];
  it('starts at the first point and reaches the end', () => {
    expect(pathPosition(path, 5, 0).x).toBeCloseTo(0);
    expect(pathPosition(path, 5, 2).x).toBeCloseTo(10);
    expect(pathPosition(path, 5, 4).x).toBeCloseTo(0);
  });
  it('honours waits', () => {
    expect(pathPosition(path, 5, 0.5, 'pingpong', 1).x).toBeCloseTo(0);
    expect(pathPosition(path, 5, 3.0, 'pingpong', 1).x).toBeCloseTo(10);
  });
});
