import type { Vec3 } from '../core/vec3';
import { dist, lerp3 } from '../core/vec3';

interface Leg {
  a: Vec3;
  b: Vec3;
  dur: number;
}

// Leg tables are cached per path array so stepping movers allocates nothing per frame.
const cache = new WeakMap<Vec3[], { key: string; legs: Leg[]; cycle: number }>();

function legsFor(path: Vec3[], speed: number, mode: string, wait: number): { legs: Leg[]; cycle: number } {
  const key = `${speed}|${mode}|${wait}`;
  const hit = cache.get(path);
  if (hit && hit.key === key) return hit;
  // Build the list of legs for one full cycle.
  const pts = mode === 'loop' ? [...path, path[0]!] : [...path, ...path.slice(0, -1).reverse()];
  const legs: Leg[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    legs.push({ a, b, dur: dist(a, b) / speed });
  }
  const cycle = legs.reduce((s, l) => s + l.dur + wait, 0);
  const entry = { key, legs, cycle };
  cache.set(path, entry);
  return entry;
}

/** Position along a waypoint path at time `t` (seconds). Pure and deterministic. */
export function pathPosition(
  path: Vec3[],
  speed: number,
  t: number,
  mode: 'pingpong' | 'loop' = 'pingpong',
  wait = 0,
  phase = 0,
): Vec3 {
  if (path.length === 0) return { x: 0, y: 0, z: 0 };
  if (path.length === 1 || speed <= 0) return { ...path[0]! };

  const { legs, cycle } = legsFor(path, speed, mode, wait);
  if (cycle <= 0) return { ...path[0]! };
  let tt = (((t + phase * cycle) % cycle) + cycle) % cycle;
  for (const leg of legs) {
    if (tt < wait) return { ...leg.a };
    tt -= wait;
    if (tt <= leg.dur) {
      // Ease in/out so platforms do not jerk at the ends.
      const u = leg.dur > 0 ? tt / leg.dur : 1;
      const e = u * u * (3 - 2 * u);
      return lerp3(leg.a, leg.b, e);
    }
    tt -= leg.dur;
  }
  return { ...legs[legs.length - 1]!.b };
}
