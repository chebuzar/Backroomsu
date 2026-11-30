import type { LevelDef, SolidDef } from './levelTypes';
import { LevelSim } from './LevelSim';
import { emptyInput } from './motor';
import { FEET_OFFSET, PLAYER, SIM_DT } from './constants';

export interface SeamResult {
  level: string;
  from: number;
  to: number;
  lane: number;
  minSpeedRatio: number;
}

const top = (s: SolidDef) => s.pos.y + s.size.y / 2;

/**
 * Finds every seam between two axis-aligned static solids whose top faces are coplanar and
 * touch, then runs the hero across it (several lanes, both directions) and records the
 * lowest speed reached. Used to catch "ghost collision" stalls (BUGS.md #1).
 */
export function checkSeams(def: LevelDef, lanes = 3): SeamResult[] {
  const out: SeamResult[] = [];
  const solids = def.solids;
  const pairs: {
    a: number;
    b: number;
    axis: 'x' | 'z';
    dir: 1 | -1;
    lo: number;
    hi: number;
    edge: number;
  }[] = [];
  solids.forEach((a, i) =>
    solids.forEach((b, j) => {
      if (i === j || a.rotY || b.rotY || Math.abs(top(a) - top(b)) > 1e-3) return;
      for (const axis of ['x', 'z'] as const) {
        const o = axis === 'x' ? 'z' : 'x';
        const aMax = a.pos[axis] + a.size[axis] / 2;
        const bMin = b.pos[axis] - b.size[axis] / 2;
        if (Math.abs(aMax - bMin) > 0.05) continue;
        const lo = Math.max(a.pos[o] - a.size[o] / 2, b.pos[o] - b.size[o] / 2) + 0.6;
        const hi = Math.min(a.pos[o] + a.size[o] / 2, b.pos[o] + b.size[o] / 2) - 0.6;
        if (hi <= lo) continue;
        pairs.push({ a: i, b: j, axis, dir: 1, lo, hi, edge: aMax });
      }
    }),
  );
  if (!pairs.length) return out;
  const sim = new LevelSim(def);
  for (const p of pairs) {
    const o = p.axis === 'x' ? 'z' : 'x';
    for (let l = 0; l < lanes; l++) {
      const lane = p.lo + ((p.hi - p.lo) * (l + 0.5)) / lanes;
      for (const dir of [1, -1] as const) {
        // Start 2.2 m before the seam on the "from" side, running towards it.
        const start = { x: 0, y: top(solids[p.a]!) + FEET_OFFSET + 0.01, z: 0 };
        start[p.axis] = p.edge - dir * 2.2;
        start[o] = lane;
        sim.physics.setPlayerPos(start);
        sim.player.pos = { ...start };
        sim.player.prev = { ...start };
        sim.motor.reset();
        sim.motor.vel[p.axis] = dir * PLAYER.runSpeed;
        sim.motor.grounded = true;
        let min = Infinity;
        let prev = start[p.axis];
        for (let i = 0; i < 70; i++) {
          const inp = { ...emptyInput(), [p.axis === 'x' ? 'moveX' : 'moveZ']: dir };
          sim.step(inp);
          sim.drainEvents();
          const cur = sim.player.pos[p.axis];
          if (i > 4 && sim.motor.grounded)
            min = Math.min(min, ((cur - prev) * dir) / SIM_DT / PLAYER.runSpeed);
          prev = cur;
          if (sim.player.dead) break;
        }
        out.push({ level: def.id, from: p.a, to: p.b, lane, minSpeedRatio: min });
      }
    }
  }
  sim.dispose();
  return out;
}
