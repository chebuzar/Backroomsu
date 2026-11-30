import { PlayerMotor, emptyInput } from './motor';
import { PLAYER, SIM_DT, FEET_OFFSET } from './constants';
import { pathPosition } from './paths';
import type { LevelDef } from './levelTypes';
import type { Vec3 } from '../core/vec3';

/**
 * Static reachability analysis used by the level tests: builds a graph of standable
 * surfaces connected by jumps the hero can physically make (computed by simulating
 * the real PlayerMotor) and checks that the goal, every energy core and every crystal
 * can be reached from the spawn point.
 */

interface Surface {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  top: number;
  bounce: boolean;
  label: string;
}

/** Max horizontal distance reachable while still at/above relative height dy. */
export class JumpEnvelope {
  private readonly table: { dy: number; dist: number }[] = [];

  constructor(gravityScale: number) {
    const heights: number[] = [];
    for (let dy = -40; dy <= 10; dy += 0.25) heights.push(dy);
    const best = new Map<number, number>();
    // Try several dash timings (including no dash) with jump + double jump at the apex.
    for (const dashAt of [-1, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95, 1.1, 1.3]) {
      const m = new PlayerMotor();
      m.gravityScale = gravityScale;
      m.vel.z = PLAYER.runSpeed;
      let x = 0;
      let y = 0;
      let t = 0;
      let doubled = false;
      const pts: [number, number][] = [];
      for (let i = 0; i < 120 * 6; i++) {
        const inp = { ...emptyInput(), moveZ: 1, jumpHeld: true };
        if (i === 0) inp.jumpPressed = true;
        if (!doubled && i > 0 && m.vel.y <= 0.5) {
          inp.jumpPressed = true;
          doubled = true;
        }
        if (dashAt > 0 && Math.abs(t - dashAt) < SIM_DT / 2) inp.dashPressed = true;
        m.step(SIM_DT, inp, { grounded: i === 0, ice: false });
        x += m.vel.z * SIM_DT;
        y += m.vel.y * SIM_DT;
        t += SIM_DT;
        pts.push([x, y]);
        if (y < -42) break;
      }
      for (const dy of heights) {
        let far = 0;
        for (const [px, py] of pts) if (py >= dy) far = Math.max(far, px);
        best.set(dy, Math.max(best.get(dy) ?? 0, far));
      }
    }
    for (const dy of heights) this.table.push({ dy, dist: best.get(dy) ?? 0 });
  }

  /** Horizontal reach (m) for a target `dy` metres above the take-off height (0 if impossible). */
  reach(dy: number): number {
    for (const e of this.table) if (e.dy >= dy) return e.dist;
    return 0;
  }

  get maxRise(): number {
    let r = -Infinity;
    for (const e of this.table) if (e.dist > 0) r = e.dy;
    return r;
  }
}

const rectGap = (a: Surface, b: Surface): number => {
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1);
  const dz = Math.max(0, a.z0 - b.z1, b.z0 - a.z1);
  return Math.hypot(dx, dz);
};

const pointGap = (s: Surface, p: Vec3): number => {
  const dx = Math.max(0, s.x0 - p.x, p.x - s.x1);
  const dz = Math.max(0, s.z0 - p.z, p.z - s.z1);
  return Math.hypot(dx, dz);
};

function surfaces(def: LevelDef): Surface[] {
  const out: Surface[] = [];
  def.solids.forEach((s, i) => {
    // Axis-aligned bounds: exact for multiples of 90°, an inscribed square otherwise.
    const r = s.rotY ?? 0;
    let hx = s.size.x / 2;
    let hz = s.size.z / 2;
    if (Math.abs(Math.sin(2 * r)) < 1e-3) {
      if (Math.abs(Math.sin(r)) > 0.5) [hx, hz] = [hz, hx];
    } else {
      hx = hz = (Math.min(s.size.x, s.size.z) / 2) * 0.7;
    }
    out.push({
      x0: s.pos.x - hx,
      x1: s.pos.x + hx,
      z0: s.pos.z - hz,
      z1: s.pos.z + hz,
      top: s.pos.y + s.size.y / 2,
      bounce: s.kind === 'bounce',
      label: `solid${i}`,
    });
  });
  def.crumbles.forEach((c, i) =>
    out.push({
      x0: c.pos.x - c.size.x / 2,
      x1: c.pos.x + c.size.x / 2,
      z0: c.pos.z - c.size.z / 2,
      z1: c.pos.z + c.size.z / 2,
      top: c.pos.y + c.size.y / 2,
      bounce: false,
      label: `crumble${i}`,
    }),
  );
  // Moving platforms: sample their path over one cycle.
  def.movers.forEach((m, i) => {
    if (m.kind === 'crusher') {
      // The top of a crusher is standable at its highest point.
      const top = Math.max(...m.path.map((p) => p.y)) + m.size.y / 2;
      const p0 = m.path[0]!;
      out.push({
        x0: p0.x - m.size.x / 2,
        x1: p0.x + m.size.x / 2,
        z0: p0.z - m.size.z / 2,
        z1: p0.z + m.size.z / 2,
        top,
        bounce: false,
        label: `crusher${i}`,
      });
      return;
    }
    for (let t = 0; t < 60; t += 0.25) {
      const p = pathPosition(m.path, m.speed, t, m.mode, m.wait, m.phase);
      out.push({
        x0: p.x - m.size.x / 2,
        x1: p.x + m.size.x / 2,
        z0: p.z - m.size.z / 2,
        z1: p.z + m.size.z / 2,
        top: p.y + m.size.y / 2,
        bounce: false,
        label: `mover${i}@${t}`,
      });
    }
  });
  return out;
}

export interface ReachReport {
  goal: boolean;
  unreachableCores: number[];
  unreachableCrystals: number[];
}

export function analyseLevel(def: LevelDef, margin = 0.9): ReachReport {
  const env = new JumpEnvelope(def.gravityScale);
  const surf = surfaces(def);
  const spawnFeet = def.spawn.y - FEET_OFFSET;
  const startIdx = surf.findIndex((s) => pointGap(s, def.spawn) === 0 && Math.abs(s.top - spawnFeet) < 0.6);
  const seen = new Set<number>([startIdx]);
  const queue = [startIdx];
  const bounceRise = PLAYER.bounceHeight + PLAYER.doubleJumpHeight * 0.9;
  while (queue.length) {
    const a = surf[queue.shift()!]!;
    for (let j = 0; j < surf.length; j++) {
      if (seen.has(j)) continue;
      const b = surf[j]!;
      const dy = b.top - a.top;
      const gap = rectGap(a, b);
      let ok = gap <= env.reach(dy) * margin;
      if (!ok && a.bounce) ok = dy <= bounceRise && gap <= 4.5 + env.reach(dy - PLAYER.bounceHeight) * margin;
      if (ok) {
        seen.add(j);
        queue.push(j);
      }
    }
  }
  const reachable = [...seen].map((i) => surf[i]!);
  // A pickup counts as reachable if the hero's body (centre ~0.7 m above the feet,
  // pickup radius ~1.2 m) can get to it from a reachable surface.
  const canTouch = (p: Vec3): boolean =>
    reachable.some((s) => {
      const dy = p.y - (s.top + FEET_OFFSET) - 0.9;
      const gap = pointGap(s, p);
      if (gap <= env.reach(dy) * margin + 0.6) return true;
      return s.bounce && dy <= bounceRise && gap <= 3.5;
    });
  const goalOk = reachable.some((s) => pointGap(s, def.goal) <= 0.5 && Math.abs(s.top - def.goal.y) < 0.6);
  return {
    goal: goalOk,
    unreachableCores: def.cores.map((c, i) => (canTouch(c) ? -1 : i)).filter((i) => i >= 0),
    unreachableCrystals: def.crystals.map((c, i) => (canTouch(c) ? -1 : i)).filter((i) => i >= 0),
  };
}
