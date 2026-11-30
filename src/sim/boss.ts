import type { Vec3 } from '../core/vec3';
import { distXZ } from '../core/vec3';
import { clamp, smoothstep, wrapAngle } from '../core/math';
import type { BossDef, BossType } from './levelTypes';

export type BossAction =
  | { a: 'move'; to: 'random' | 'center' | 'player'; dur: number }
  | { a: 'slam'; rings: number }
  | { a: 'volley'; n: number; spread: number }
  | { a: 'sweep'; dur: number; speed: number; beams: number }
  | { a: 'rain'; n: number }
  | { a: 'summon'; n: number }
  | { a: 'charge' }
  | { a: 'wait'; dur: number }
  | { a: 'vulnerable'; dur: number };

interface BossSpec {
  hp: number;
  /** HP values at which a new phase begins (descending). */
  phaseAt: number[];
  radius: number;
  height: number;
  hover: number;
  phases: BossAction[][];
}

/** Attack patterns. Every cycle ends with a vulnerable window, which is the only way to deal damage. */
export const BOSS_SPECS: Record<BossType, BossSpec> = {
  crawler: {
    hp: 4,
    phaseAt: [2],
    radius: 1.7,
    height: 2.3,
    hover: 0,
    phases: [
      [
        { a: 'move', to: 'random', dur: 1.4 },
        { a: 'slam', rings: 1 },
        { a: 'wait', dur: 0.6 },
        { a: 'volley', n: 3, spread: 0.35 },
        { a: 'move', to: 'player', dur: 1.2 },
        { a: 'slam', rings: 1 },
        { a: 'vulnerable', dur: 3.6 },
      ],
      [
        { a: 'move', to: 'random', dur: 1.1 },
        { a: 'slam', rings: 2 },
        { a: 'volley', n: 5, spread: 0.3 },
        { a: 'rain', n: 4 },
        { a: 'move', to: 'player', dur: 1.0 },
        { a: 'slam', rings: 3 },
        { a: 'vulnerable', dur: 3.0 },
      ],
    ],
  },
  frost: {
    hp: 6,
    phaseAt: [4, 2],
    radius: 1.5,
    height: 2.6,
    hover: 1.6,
    phases: [
      [
        { a: 'move', to: 'random', dur: 1.5 },
        { a: 'volley', n: 3, spread: 0.3 },
        { a: 'rain', n: 4 },
        { a: 'wait', dur: 0.8 },
        { a: 'charge' },
        { a: 'vulnerable', dur: 3.6 },
      ],
      [
        { a: 'move', to: 'center', dur: 1.2 },
        { a: 'sweep', dur: 4.5, speed: 1.3, beams: 1 },
        { a: 'rain', n: 5 },
        { a: 'charge' },
        { a: 'charge' },
        { a: 'vulnerable', dur: 3.2 },
      ],
      [
        { a: 'move', to: 'center', dur: 1.0 },
        { a: 'sweep', dur: 4.5, speed: 1.6, beams: 2 },
        { a: 'volley', n: 5, spread: 0.25 },
        { a: 'rain', n: 6 },
        { a: 'charge' },
        { a: 'vulnerable', dur: 3.0 },
      ],
    ],
  },
  overseer: {
    hp: 6,
    phaseAt: [4, 2],
    radius: 2.0,
    height: 3.0,
    hover: 0,
    phases: [
      [
        { a: 'sweep', dur: 5, speed: 1.2, beams: 1 },
        { a: 'volley', n: 4, spread: 0.3 },
        { a: 'summon', n: 2 },
        { a: 'wait', dur: 1.5 },
        { a: 'vulnerable', dur: 3.6 },
      ],
      [
        { a: 'sweep', dur: 5, speed: 1.5, beams: 2 },
        { a: 'rain', n: 6 },
        { a: 'slam', rings: 2 },
        { a: 'volley', n: 6, spread: 0.25 },
        { a: 'vulnerable', dur: 3.2 },
      ],
      [
        { a: 'summon', n: 2 },
        { a: 'sweep', dur: 5.5, speed: 1.8, beams: 3 },
        { a: 'slam', rings: 3 },
        { a: 'rain', n: 7 },
        { a: 'volley', n: 6, spread: 0.22 },
        { a: 'vulnerable', dur: 3.0 },
      ],
    ],
  },
};

/** Services the boss needs from the level simulation. */
export interface BossHost {
  playerPos(): Vec3;
  random(): number;
  spawnShockwave(center: Vec3): void;
  spawnProjectile(pos: Vec3, vel: Vec3, kind: 'bolt' | 'shard'): void;
  spawnMeteor(target: Vec3, delay: number): void;
  spawnDrone(pos: Vec3, around: Vec3): void;
  emit(type: 'slam' | 'shoot' | 'bossPhase' | 'bossDefeated' | 'bossHit', pos: Vec3): void;
}

export type BossMode = 'intro' | 'fight' | 'hurt' | 'dead';

export class Boss {
  readonly spec: BossSpec;
  readonly pos: Vec3;
  hp: number;
  phase = 0;
  mode: BossMode = 'intro';
  modeTimer = 0;
  actionIndex = 0;
  actionTime = 0;
  exposed = false;
  /** 0..1 telegraph value used by the renderer for glows. */
  charge = 0;
  yaw = Math.PI;
  /** Current sweep beam angles (empty when no beam) and whether they can hurt yet. */
  beams: number[] = [];
  beamsLive = false;
  beamLength: number;
  private from: Vec3;
  private to: Vec3;
  private fired = 0;
  private chargeTarget: Vec3 = { x: 0, y: 0, z: 0 };
  /** Floor height of the arena. */
  readonly floorY: number;
  /** Visual crouch (0 = standing, 1 = fully lowered). */
  crouch = 0;

  constructor(
    readonly def: BossDef,
    private readonly host: BossHost,
  ) {
    this.spec = BOSS_SPECS[def.type];
    this.hp = this.spec.hp;
    this.floorY = def.center.y;
    this.pos = { x: def.center.x, y: def.center.y + this.spec.hover, z: def.center.z };
    this.from = { ...this.pos };
    this.to = { ...this.pos };
    this.beamLength = def.radius + 3;
  }

  get radius(): number {
    return this.spec.radius;
  }

  /** Current collision height (the boss crouches when exposed, so it can be stomped). */
  get height(): number {
    return this.spec.height * (1 - 0.45 * this.crouch);
  }

  get maxHp(): number {
    return this.spec.hp;
  }

  get active(): boolean {
    return this.mode === 'fight' || this.mode === 'hurt';
  }

  private get pattern(): BossAction[] {
    return this.spec.phases[Math.min(this.phase, this.spec.phases.length - 1)]!;
  }

  private get action(): BossAction {
    return this.pattern[this.actionIndex % this.pattern.length]!;
  }

  /** Starts the fight (called when the player enters the arena). */
  start(): void {
    if (this.mode === 'intro') {
      this.mode = 'fight';
      this.beginAction();
    }
  }

  private beginAction(): void {
    this.actionTime = 0;
    this.fired = 0;
    this.charge = 0;
    this.exposed = false;
    this.beams = [];
    this.beamsLive = false;
    const act = this.action;
    this.from = { ...this.pos };
    if (act.a === 'move') {
      const c = this.def.center;
      let target: Vec3;
      if (act.to === 'center') target = { ...c };
      else if (act.to === 'player') {
        const p = this.host.playerPos();
        target = { x: p.x, y: c.y, z: p.z };
      } else {
        const ang = this.host.random() * Math.PI * 2;
        const r = this.def.radius * (0.25 + this.host.random() * 0.45);
        target = { x: c.x + Math.cos(ang) * r, y: c.y, z: c.z + Math.sin(ang) * r };
      }
      this.to = this.clampToArena(target);
      this.to.y = this.floorY + this.spec.hover;
    }
    if (act.a === 'sweep') {
      const p = this.host.playerPos();
      const base = Math.atan2(p.z - this.pos.z, p.x - this.pos.x) + Math.PI * 0.6;
      this.beams = Array.from({ length: act.beams }, (_, i) => base + (i * Math.PI * 2) / act.beams);
    }
  }

  private clampToArena(p: Vec3): Vec3 {
    const c = this.def.center;
    const maxR = this.def.radius - this.spec.radius - 1;
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d > maxR && d > 0) return { x: c.x + (dx / d) * maxR, y: p.y, z: c.z + (dz / d) * maxR };
    return { ...p };
  }

  private actionDuration(act: BossAction): number {
    switch (act.a) {
      case 'move':
        return act.dur;
      case 'slam':
        return 0.6 + act.rings * 0.45 + 0.4;
      case 'volley':
        return 1.0;
      case 'sweep':
        return 0.9 + act.dur;
      case 'rain':
        return 1.2;
      case 'summon':
        return 1.0;
      case 'charge':
        return 1.6;
      case 'wait':
        return act.dur;
      case 'vulnerable':
        return act.dur;
    }
  }

  update(dt: number): void {
    const hoverY = this.floorY + this.spec.hover;
    if (this.mode === 'intro') {
      this.pos.y = hoverY + Math.sin(this.modeTimer * 2) * 0.1;
      this.modeTimer += dt;
      return;
    }
    if (this.mode === 'dead') {
      this.modeTimer += dt;
      this.crouch = Math.min(1, this.crouch + dt);
      this.pos.y = Math.max(this.floorY - 3, this.pos.y - dt * 1.2 * Math.max(0, this.modeTimer - 1));
      this.beams = [];
      return;
    }
    if (this.mode === 'hurt') {
      this.modeTimer += dt;
      this.exposed = false;
      this.crouch = Math.max(0, this.crouch - dt * 2);
      this.pos.y = this.floorY + this.spec.hover * smoothstep(0, 1, this.modeTimer);
      if (this.modeTimer >= 1.3) {
        this.mode = 'fight';
        this.actionIndex = 0;
        this.beginAction();
      }
      return;
    }

    const act = this.action;
    this.actionTime += dt;
    const t = this.actionTime;
    const player = this.host.playerPos();
    const faceTarget = Math.atan2(player.x - this.pos.x, player.z - this.pos.z);
    this.yaw += wrapAngle(faceTarget - this.yaw) * Math.min(1, dt * 4);
    this.crouch = Math.max(0, this.crouch - dt * 3);

    switch (act.a) {
      case 'move': {
        const u = smoothstep(0, 1, clamp(t / act.dur, 0, 1));
        this.pos.x = this.from.x + (this.to.x - this.from.x) * u;
        this.pos.z = this.from.z + (this.to.z - this.from.z) * u;
        this.pos.y = hoverY + Math.sin(t * 6) * 0.08;
        break;
      }
      case 'slam': {
        if (t < 0.6) {
          this.charge = t / 0.6;
          this.pos.y = hoverY + smoothstep(0, 1, t / 0.6) * 1.6;
        } else {
          this.pos.y = Math.max(this.floorY, this.pos.y - dt * 30);
          const k = Math.floor((t - 0.6) / 0.45);
          while (this.fired <= k && this.fired < act.rings) {
            this.host.spawnShockwave({ x: this.pos.x, y: this.floorY, z: this.pos.z });
            this.host.emit('slam', { ...this.pos });
            this.fired++;
            this.pos.y = this.floorY + (this.fired < act.rings ? 0.8 : 0);
          }
          this.charge = 0;
        }
        break;
      }
      case 'volley': {
        this.charge = Math.min(1, t / 0.55);
        if (t >= 0.55 && this.fired === 0) {
          this.fired = 1;
          const origin = { x: this.pos.x, y: this.pos.y + this.height * 0.7, z: this.pos.z };
          const dx = player.x - origin.x;
          const dz = player.z - origin.z;
          const base = Math.atan2(dz, dx);
          const d = Math.hypot(dx, dz);
          const speed = 10;
          const flight = d / speed;
          const vy = clamp((player.y - origin.y) / Math.max(0.3, flight), -6, 6);
          for (let i = 0; i < act.n; i++) {
            const ang = base + (i - (act.n - 1) / 2) * act.spread;
            this.host.spawnProjectile(
              origin,
              { x: Math.cos(ang) * speed, y: vy, z: Math.sin(ang) * speed },
              this.def.type === 'frost' ? 'shard' : 'bolt',
            );
          }
          this.host.emit('shoot', origin);
          this.charge = 0;
        }
        break;
      }
      case 'sweep': {
        this.pos.y = hoverY;
        if (t < 0.9) {
          this.charge = t / 0.9;
          this.beamsLive = false;
        } else {
          this.beamsLive = t < 0.9 + act.dur;
          this.charge = 1;
          for (let i = 0; i < this.beams.length; i++) this.beams[i]! += act.speed * dt;
        }
        break;
      }
      case 'rain': {
        this.charge = Math.min(1, t / 0.4);
        if (this.fired === 0) {
          this.fired = 1;
          const c = this.def.center;
          for (let i = 0; i < act.n; i++) {
            // First meteor targets the player; the rest land around them.
            const ang = this.host.random() * Math.PI * 2;
            const r = i === 0 ? 0 : 1.8 + this.host.random() * 3.5;
            let x = player.x + Math.cos(ang) * r;
            let z = player.z + Math.sin(ang) * r;
            const dx = x - c.x;
            const dz = z - c.z;
            const dd = Math.hypot(dx, dz);
            const maxR = this.def.radius - 0.8;
            if (dd > maxR) {
              x = c.x + (dx / dd) * maxR;
              z = c.z + (dz / dd) * maxR;
            }
            this.host.spawnMeteor({ x, y: this.floorY, z }, i * 0.18);
          }
        }
        break;
      }
      case 'summon': {
        this.charge = Math.min(1, t / 0.4);
        if (t >= 0.4 && this.fired === 0) {
          this.fired = 1;
          for (let i = 0; i < act.n; i++) {
            const ang = (i / act.n) * Math.PI * 2 + this.host.random();
            const p = {
              x: this.pos.x + Math.cos(ang) * 2.5,
              y: this.floorY + 1.4,
              z: this.pos.z + Math.sin(ang) * 2.5,
            };
            this.host.spawnDrone(p, { ...player });
          }
        }
        break;
      }
      case 'charge': {
        if (t < 0.6) {
          this.charge = t / 0.6;
          this.chargeTarget = this.clampToArena({ x: player.x, y: hoverY, z: player.z });
          this.from = { ...this.pos };
        } else if (t < 1.3) {
          this.charge = 0;
          const u = smoothstep(0, 1, (t - 0.6) / 0.7);
          // Overshoot slightly past the target for a more readable "rush".
          this.pos.x = this.from.x + (this.chargeTarget.x - this.from.x) * u;
          this.pos.z = this.from.z + (this.chargeTarget.z - this.from.z) * u;
        }
        break;
      }
      case 'wait':
        this.pos.y = hoverY + Math.sin(t * 3) * 0.1;
        break;
      case 'vulnerable': {
        this.exposed = true;
        this.crouch = Math.min(1, t / 0.4);
        this.pos.y = Math.max(this.floorY, this.pos.y - dt * 6);
        break;
      }
    }

    if (t >= this.actionDuration(act)) {
      this.actionIndex++;
      this.beginAction();
    }
  }

  /** Called when the player stomps the exposed weak point. */
  hit(): void {
    if (!this.exposed || this.mode !== 'fight') return;
    this.hp -= 1;
    this.exposed = false;
    this.host.emit('bossHit', { ...this.pos });
    if (this.hp <= 0) {
      this.mode = 'dead';
      this.modeTimer = 0;
      this.beams = [];
      this.host.emit('bossDefeated', { ...this.pos });
      return;
    }
    const newPhase = this.spec.phaseAt.filter((h) => this.hp <= h).length;
    if (newPhase !== this.phase) {
      this.phase = newPhase;
      this.host.emit('bossPhase', { ...this.pos });
      this.host.spawnShockwave({ x: this.pos.x, y: this.floorY, z: this.pos.z });
    }
    this.mode = 'hurt';
    this.modeTimer = 0;
    this.beams = [];
    this.beamsLive = false;
  }

  /** Whether the player capsule (feet..head) overlaps the boss body. */
  overlaps(p: Vec3, feet: number, head: number, pr: number): boolean {
    if (this.mode === 'dead') return false;
    return distXZ(p, this.pos) < this.radius + pr && feet < this.pos.y + this.height && head > this.pos.y;
  }
}
