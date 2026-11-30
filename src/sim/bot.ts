import type { LevelSim } from './LevelSim';
import { emptyInput, type MotorInput } from './motor';
import type { RouteNode } from './levelTypes';
import { FEET_OFFSET } from './constants';
import { distXZ } from '../core/vec3';

interface Rect {
  x: number;
  z: number;
  hw: number;
  hd: number;
  top: number;
}

/**
 * Autopilot that plays a level along the builder-recorded main route using only the
 * normal controls (move / jump / dash). Used by tests to prove every level can be
 * finished in the real physics, and by the e2e test for level 1.
 */
export class Autopilot {
  enabled = true;
  private i = 1;
  private holdJump = 0;
  private lastNode = -1;
  private stuckTime = 0;
  private jumpCooldown = 0;
  /** Diagnostic: furthest route node reached. */
  maxNode = 0;

  reset(): void {
    this.i = 1;
    this.holdJump = 0;
    this.lastNode = -1;
    this.stuckTime = 0;
    this.maxNode = 0;
    this.jumpCooldown = 0;
  }

  private rect(sim: LevelSim, n: RouteNode): Rect {
    if (n.kind === 'mover') {
      const m = sim.movers[n.index]!;
      return {
        x: m.pos.x,
        z: m.pos.z,
        hw: m.def.size.x / 2,
        hd: m.def.size.z / 2,
        top: m.pos.y + m.def.size.y / 2,
      };
    }
    return { x: n.top.x, z: n.top.z, hw: n.w / 2, hd: n.d / 2, top: n.top.y };
  }

  private inside(r: Rect, x: number, z: number, margin = 0): boolean {
    return Math.abs(x - r.x) <= r.hw - margin && Math.abs(z - r.z) <= r.hd - margin;
  }

  /** Horizontal distance from a point to a rectangle's edge (0 when inside). */
  private edgeDist(r: Rect, x: number, z: number): number {
    const dx = Math.max(0, Math.abs(x - r.x) - r.hw);
    const dz = Math.max(0, Math.abs(z - r.z) - r.hd);
    return Math.hypot(dx, dz);
  }

  /** Gap between two rectangles. */
  private rectGap(a: Rect, b: Rect): number {
    const dx = Math.max(0, Math.abs(a.x - b.x) - a.hw - b.hw);
    const dz = Math.max(0, Math.abs(a.z - b.z) - a.hd - b.hd);
    return Math.hypot(dx, dz);
  }

  private nodeIndexAt(sim: LevelSim, route: RouteNode[]): number {
    const p = sim.player.pos;
    const feet = p.y - FEET_OFFSET;
    let best = -1;
    for (let k = 0; k < route.length; k++) {
      const r = this.rect(sim, route[k]!);
      if (this.inside(r, p.x, p.z, -0.2) && Math.abs(feet - r.top) < 0.6) best = k;
    }
    return best;
  }

  next(sim: LevelSim): MotorInput {
    const out = emptyInput();
    const route = sim.def.route ?? [];
    if (sim.player.dead) {
      // Forget where we were: after respawning we must first land and re-localise.
      this.lastNode = -1;
      this.holdJump = 0;
      return out;
    }
    if (!route.length || sim.finished) return out;
    if (this.lastNode === -1 && !sim.motor.grounded) return out;
    const p = sim.player.pos;
    const feet = p.y - FEET_OFFSET;
    const m = sim.motor;
    this.jumpCooldown -= 1 / 120;

    // Where am I on the route?
    const here = m.grounded ? this.nodeIndexAt(sim, route) : -1;
    if (here >= 0) {
      if (here !== this.lastNode) this.stuckTime = 0;
      this.lastNode = here;
      // The next target is always the node after the one we stand on (also after respawning).
      this.i = here + 1;
      this.maxNode = Math.max(this.maxNode, here);
    }
    this.stuckTime += 1 / 120;
    const lastIdx = route.length - 1;
    const onLast = this.lastNode === lastIdx;

    // --- Boss fight -------------------------------------------------------------
    const boss = sim.boss;
    const arenaNode = route[this.lastNode];
    if (boss && arenaNode?.kind === 'arena' && boss.mode !== 'dead') {
      return this.fightBoss(sim, out);
    }

    // --- Final approach: walk into the portal ---------------------------------------
    if (onLast || this.i > lastIdx) {
      if (sim.goalOpen) return this.steer(sim, out, sim.def.goal.x, sim.def.goal.z, 1);
      return out;
    }

    const target = route[this.i]!;
    const tr = this.rect(sim, target);
    const cur = this.lastNode >= 0 ? this.rect(sim, route[this.lastNode]!) : null;
    const involvesMover = target.kind === 'mover' || route[this.lastNode]?.kind === 'mover';

    // Wait for moving platforms to come within reach before leaving the ground.
    if (m.grounded && cur && involvesMover) {
      const gap = this.rectGap(cur, tr);
      const rise = tr.top - feet;
      const ok = gap < 2.4 && rise < 1.6 && rise > -6;
      if (!ok) {
        // Stay near the centre of the current platform (movers carry us).
        if (this.inside(cur, p.x, p.z, 0.9)) return out;
        return this.steer(sim, out, cur.x, cur.z, 0.5);
      }
    }
    // Laser gates / electric floors: wait while the way ahead is dangerous.
    if (m.grounded && this.dangerAhead(sim, tr)) {
      if (cur && !this.inside(cur, p.x, p.z, 0.6)) return this.steer(sim, out, cur.x, cur.z, 0.4);
      return out;
    }

    // Aim at the nearest point of the target rectangle (pulled in from the edges).
    const ax = Math.min(tr.x + tr.hw - 0.6, Math.max(tr.x - tr.hw + 0.6, p.x));
    const az = Math.min(tr.z + tr.hd - 0.6, Math.max(tr.z - tr.hd + 0.6, p.z));
    const overTarget = this.inside(tr, p.x, p.z, 0.25);
    const aimX = overTarget ? tr.x : ax + (tr.x - ax) * 0.35;
    const aimZ = overTarget ? tr.z : az + (tr.z - az) * 0.35;
    this.steer(sim, out, aimX, aimZ, 1);

    const edge = this.edgeDist(tr, p.x, p.z);
    const rise = tr.top - feet;
    out.jumpHeld = this.holdJump > 0;
    if (this.holdJump > 0) this.holdJump -= 1 / 120;

    if (m.grounded) {
      // Is there ground right in front of us?
      const sp = Math.hypot(out.moveX, out.moveZ) || 1;
      const look = 0.75;
      const fx = p.x + (out.moveX / sp) * look;
      const fz = p.z + (out.moveZ / sp) * look;
      const below = sim.raycast({ x: fx, y: feet + 0.3, z: fz }, { x: 0, y: -1, z: 0 }, 1.3);
      const ledge =
        (below === null && !this.inside(tr, fx, fz, 0)) ||
        this.hazardAt(sim, fx, fz, feet) ||
        this.enemyAhead(sim, out) ||
        this.sweepIncoming(sim, feet);
      const needRise = rise > 0.3 && edge < 2.2;
      const standingStill = Math.hypot(m.vel.x, m.vel.z) < 0.5 && this.stuckTime > 1.2 && !overTarget;
      if ((ledge || needRise || standingStill) && this.jumpCooldown <= 0) {
        out.jumpPressed = true;
        out.jumpHeld = true;
        this.holdJump = 0.5;
        this.jumpCooldown = 0.3;
        if (standingStill) this.stuckTime = 0;
      }
    } else if (!overTarget && !(cur && this.inside(cur, p.x, p.z, 0) && feet > cur.top - 0.5 && edge > 2.5)) {
      // Airborne (and no longer above the platform we left): double jump / dash to reach the target.
      const fallingOrApex = m.vel.y < 1.5;
      const needHeight = rise > -0.3;
      if (fallingOrApex && m.airJumps > 0 && (needHeight || edge > 2.5)) {
        out.jumpPressed = true;
        out.jumpHeld = true;
        this.holdJump = 0.45;
      } else if (m.airJumps === 0 && m.dashAvailable && m.vel.y < -1 && edge > 1.6 && feet > tr.top - 1.5) {
        out.dashPressed = true;
      }
    }
    return out;
  }

  /** Floor hazard (spikes / live electric plate) at a point in front of us. */
  private hazardAt(sim: LevelSim, x: number, z: number, feet: number): boolean {
    for (const h of sim.hazards) {
      if (!(h.active || h.warn > 0.2)) continue;
      const hp = h.def.pos;
      if (Math.abs(hp.y - feet) > 1.5) continue;
      if (Math.abs(x - hp.x) < h.def.size.x / 2 + 0.4 && Math.abs(z - hp.z) < h.def.size.z / 2 + 0.4)
        return true;
    }
    return false;
  }

  /** A rotating beam is about to sweep through us: hop over it. */
  private sweepIncoming(sim: LevelSim, feet: number): boolean {
    const p = sim.player.pos;
    for (const l of sim.lasers) {
      if (l.def.type !== 'sweep') continue;
      const pv = l.def.pivot;
      if (Math.abs(pv.y - feet) > 1.5) continue;
      const r = Math.hypot(p.x - pv.x, p.z - pv.z);
      if (r > l.def.length + 0.6) continue;
      const phi = Math.atan2(p.z - pv.z, p.x - pv.x);
      const theta = Math.atan2(l.b.z - pv.z, l.b.x - pv.x);
      const d = Math.atan2(Math.sin(phi - theta), Math.cos(phi - theta)) * Math.sign(l.def.speed);
      const lead = Math.abs(l.def.speed) * 0.28 + 0.25 / Math.max(1, r);
      if (d > 0 && d < lead) return true;
    }
    return false;
  }

  /** An enemy close in front: jump over it (or onto it). */
  private enemyAhead(sim: LevelSim, out: MotorInput): boolean {
    const p = sim.player.pos;
    const feet = p.y - FEET_OFFSET;
    const ml = Math.hypot(out.moveX, out.moveZ);
    if (ml < 0.1) return false;
    for (const e of sim.enemies) {
      if (!e.alive || e.type === 'turret') continue;
      const dx = e.pos.x - p.x;
      const dz = e.pos.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 2.6 || d < 0.01) continue;
      if (Math.abs(e.pos.y - feet) > 2.2) continue;
      if ((dx * out.moveX + dz * out.moveZ) / (d * ml) > 0.35) return true;
    }
    return false;
  }

  private steer(sim: LevelSim, out: MotorInput, x: number, z: number, speed: number): MotorInput {
    const p = sim.player.pos;
    const dx = x - p.x;
    const dz = z - p.z;
    const l = Math.hypot(dx, dz);
    if (l > 0.15) {
      const k = Math.min(1, l / 0.8) * speed;
      out.moveX = (dx / l) * k;
      out.moveZ = (dz / l) * k;
    }
    return out;
  }

  private dangerAhead(sim: LevelSim, tr: Rect): boolean {
    const p = sim.player.pos;
    for (const l of sim.lasers) {
      if (l.def.type !== 'gate') continue;
      if (!(l.active || l.warn > 0)) continue;
      const mx = (l.a.x + l.b.x) / 2;
      const mz = (l.a.z + l.b.z) / 2;
      // Gate lies between us and the target and is close.
      const dHere = Math.hypot(mx - p.x, mz - p.z);
      const dTarget = Math.hypot(mx - tr.x, mz - tr.z);
      const dTotal = Math.hypot(tr.x - p.x, tr.z - p.z);
      if (dHere < 3.2 && dHere + dTarget < dTotal + 3) return true;
    }
    // Crushers: do not walk under one that is low or coming down.
    const feet = p.y - FEET_OFFSET;
    for (const m of sim.movers) {
      if (m.def.kind !== 'crusher') continue;
      const hx = m.def.size.x / 2;
      const hz = m.def.size.z / 2;
      const under = Math.abs(p.x - m.pos.x) < hx + 0.3 && Math.abs(p.z - m.pos.z) < hz + 0.3;
      if (under) continue;
      const near = Math.abs(p.x - m.pos.x) < hx + 1.6 && Math.abs(p.z - m.pos.z) < hz + 1.6;
      const bottom = m.pos.y - m.def.size.y / 2 - feet;
      const towards = Math.hypot(m.pos.x - tr.x, m.pos.z - tr.z) < Math.hypot(p.x - tr.x, p.z - tr.z);
      if (near && towards && (bottom < 2.2 || m.delta.y < 0)) return true;
    }
    return false;
  }

  private fightBoss(sim: LevelSim, out: MotorInput): MotorInput {
    const b = sim.boss!;
    const p = sim.player.pos;
    const m = sim.motor;
    const feet = p.y - FEET_OFFSET;
    const d = distXZ(p, b.pos);
    out.jumpHeld = this.holdJump > 0;
    if (this.holdJump > 0) this.holdJump -= 1 / 120;
    if (b.mode === 'intro') {
      return this.steer(sim, out, b.def.center.x, b.def.center.z, 1);
    }
    if (b.exposed) {
      this.steer(sim, out, b.pos.x, b.pos.z, 1);
      if (m.grounded && d < b.radius + 2.6 && this.jumpCooldown <= 0) {
        out.jumpPressed = out.jumpHeld = true;
        this.holdJump = 0.6;
        this.jumpCooldown = 0.4;
      } else if (!m.grounded && m.vel.y < 0.5 && m.airJumps > 0 && feet < b.pos.y + b.height + 0.2) {
        out.jumpPressed = out.jumpHeld = true;
        this.holdJump = 0.4;
      }
      return out;
    }
    // Keep a safe distance and circle around the boss.
    const c = b.def.center;
    const ang = Math.atan2(p.z - b.pos.z, p.x - b.pos.x) + 0.5;
    const r = Math.min(b.def.radius - 2.5, 7);
    let tx = b.pos.x + Math.cos(ang) * r;
    let tz = b.pos.z + Math.sin(ang) * r;
    const dc = Math.hypot(tx - c.x, tz - c.z);
    if (dc > b.def.radius - 2) {
      tx = c.x + ((tx - c.x) / dc) * (b.def.radius - 2);
      tz = c.z + ((tz - c.z) / dc) * (b.def.radius - 2);
    }
    this.steer(sim, out, tx, tz, 1);
    // Hop over shockwaves and sweeping beams.
    let danger = false;
    for (const s of sim.shockwaves)
      if (Math.abs(distXZ(p, s.center) - s.radius) < 1.3 && s.radius < distXZ(p, s.center)) danger = true;
    if (b.beamsLive) {
      const pa = Math.atan2(p.z - b.pos.z, p.x - b.pos.x);
      for (const a of b.beams) {
        const diff = Math.atan2(Math.sin(pa - a), Math.cos(pa - a));
        if (diff < 0 && diff > -0.45) danger = true;
      }
    }
    if (danger && m.grounded && this.jumpCooldown <= 0) {
      out.jumpPressed = out.jumpHeld = true;
      this.holdJump = 0.5;
      this.jumpCooldown = 0.3;
    }
    return out;
  }
}
