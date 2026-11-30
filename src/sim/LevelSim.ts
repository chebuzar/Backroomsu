import type { Vec3 } from '../core/vec3';
import { add, copyInto, dist, distPointSegment, distSegmentSegment, distXZ, sub } from '../core/vec3';
import { rng } from '../core/math';
import { FEET_OFFSET, PLAYER, RESPAWN_DELAY, SIM_DT } from './constants';
import { PlayerMotor, type MotorEvent, type MotorInput } from './motor';
import { PhysicsWorld, initPhysics } from './physics';
import { pathPosition } from './paths';
import { Boss, type BossHost } from './boss';
import type { EnemyDef, LevelDef } from './levelTypes';
import type {
  CrumbleState,
  EnemyState,
  HazardState,
  LaserState,
  Meteor,
  MoverState,
  PlayerState,
  Projectile,
  Shockwave,
  SimEvent,
  SimEventType,
} from './simTypes';

export { FEET_OFFSET };

const CRUMBLE_SHAKE = 0.55;
const CRUMBLE_RESPAWN = 2.6;
const CHECKPOINT_RADIUS = 1.7;
const PICKUP_RADIUS = 1.0;
const GOAL_RADIUS = 1.5;

/**
 * The complete, render-independent simulation of one level. Advance it with `step()`
 * at a fixed rate (SIM_DT) and read its public state to draw the scene.
 */
export class LevelSim {
  readonly physics: PhysicsWorld;
  readonly motor = new PlayerMotor();
  readonly player: PlayerState;
  readonly movers: MoverState[] = [];
  readonly crumbles: CrumbleState[] = [];
  readonly enemies: EnemyState[] = [];
  readonly projectiles: Projectile[] = [];
  readonly lasers: LaserState[] = [];
  readonly hazards: HazardState[] = [];
  readonly shockwaves: Shockwave[] = [];
  readonly meteors: Meteor[] = [];
  readonly crystals: boolean[];
  readonly cores: boolean[];
  readonly checkpoints: boolean[];
  readonly boss: Boss | null = null;
  time = 0;
  /** Seconds of play counted for the level timer (stops on finish). */
  playTime = 0;
  finished = false;
  goalOpen: boolean;
  activeHint: string | null = null;
  events: SimEvent[] = [];
  private groundHandle: number | null = null;
  private readonly random: () => number;
  private readonly motorEvents: MotorEvent[] = [];
  private readonly hintsSeen = new Set<number>();
  private disposed = false;
  /** Count of steps the player has been grounded (used to ignore tiny hops for landing FX). */
  groundedSteps = 0;

  static async create(def: LevelDef): Promise<LevelSim> {
    await initPhysics();
    return new LevelSim(def);
  }

  /** Use `LevelSim.create` unless physics has already been initialised. */
  constructor(readonly def: LevelDef) {
    this.random = rng(def.id.split('').reduce((s, c) => s * 31 + c.charCodeAt(0), 7));
    this.physics = new PhysicsWorld(def.spawn, SIM_DT);
    this.motor.gravityScale = def.gravityScale;
    this.motor.reset(def.spawnYaw);
    this.player = {
      pos: { ...def.spawn },
      prev: { ...def.spawn },
      hp: PLAYER.maxHp,
      invuln: 0,
      dead: false,
      deadTimer: 0,
      checkpoint: -1,
      shadowY: null,
      airTime: 0,
      landImpact: 0,
    };

    for (const s of def.solids) {
      this.physics.addStaticBox(s.pos, s.size, s.rotY ?? 0, { kind: s.kind, conveyor: s.conveyor });
    }
    def.movers.forEach((m, i) => {
      const p = pathPosition(m.path, m.speed, 0, m.mode, m.wait, m.phase);
      const collider = this.physics.addMovingBox(p, m.size, { kind: 'mover', index: i });
      this.movers.push({ def: m, pos: p, prev: { ...p }, delta: { x: 0, y: 0, z: 0 }, collider });
    });
    def.crumbles.forEach((c, i) => {
      const collider = this.physics.addStaticBox(c.pos, c.size, 0, { kind: 'crumble', index: i });
      this.crumbles.push({ def: c, state: 'idle', timer: 0, collider });
    });
    for (const e of def.enemies) this.enemies.push(this.makeEnemy(e, false));
    for (const l of def.lasers) {
      const a = l.type === 'gate' ? l.a : l.pivot;
      const b = l.type === 'gate' ? l.b : l.pivot;
      this.lasers.push({ def: l, a: { ...a }, b: { ...b }, active: l.type === 'sweep', warn: 0 });
    }
    for (const h of def.hazards) this.hazards.push({ def: h, active: h.kind === 'spikes', warn: 0 });

    this.crystals = def.crystals.map(() => false);
    this.cores = def.cores.map(() => false);
    this.checkpoints = def.checkpoints.map(() => false);
    this.goalOpen = !def.boss;
    if (def.boss) this.boss = new Boss(def.boss, this.bossHost());

    this.updateLasersAndHazards();
    this.physics.step();
  }

  private makeEnemy(e: EnemyDef, summoned: boolean): EnemyState {
    const start = e.type === 'drone' || e.type === 'spiker' ? e.path[0]! : e.pos;
    return {
      def: e,
      type: e.type,
      pos: { ...start },
      prev: { ...start },
      vel: { x: 0, y: 0, z: 0 },
      home: { ...start },
      alive: true,
      timer: 0,
      charge: 0,
      yaw: 0,
      radius: e.type === 'turret' ? 0.75 : e.type === 'spiker' ? 0.7 : e.type === 'hopper' ? 0.6 : 0.6,
      stompable: e.type !== 'spiker',
      grounded: true,
      summoned,
      t: this.random() * 10,
    };
  }

  private bossHost(): BossHost {
    return {
      playerPos: () => this.player.pos,
      random: () => this.random(),
      spawnShockwave: (center) =>
        this.shockwaves.push({
          center,
          radius: 0.5,
          speed: 9,
          maxRadius: (this.def.boss?.radius ?? 12) + 4,
          alive: true,
        }),
      spawnProjectile: (pos, vel, kind) =>
        this.projectiles.push({ pos: { ...pos }, vel, life: 4, radius: 0.28, alive: true, kind }),
      spawnMeteor: (target, delay) =>
        this.meteors.push({ target, timer: -delay, fall: 0, alive: true, exploded: false }),
      spawnDrone: (pos, around) => {
        if (this.enemies.filter((e) => e.summoned && e.alive).length >= 4) return;
        const def: EnemyDef = {
          type: 'drone',
          path: [
            { x: around.x - 3, y: pos.y, z: around.z },
            { x: around.x + 3, y: pos.y, z: around.z },
          ],
          speed: 2.6,
        };
        const e = this.makeEnemy(def, true);
        e.pos = { ...pos };
        e.prev = { ...pos };
        this.enemies.push(e);
      },
      emit: (type, pos) => this.emit(type, pos),
    };
  }

  private emit(type: SimEventType, pos: Vec3, index?: number, key?: string): void {
    this.events.push({ type, pos: { ...pos }, index, key });
  }

  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  get respawnPoint(): Vec3 {
    const cp = this.player.checkpoint;
    if (cp >= 0) {
      const c = this.def.checkpoints[cp]!;
      return { x: c.x, y: c.y + FEET_OFFSET + 0.15, z: c.z };
    }
    return { ...this.def.spawn };
  }

  // ---------------------------------------------------------------------------
  step(input: MotorInput): void {
    if (this.disposed) return;
    const dt = SIM_DT;
    this.time += dt;
    if (!this.finished) this.playTime += dt;

    // Remember where everything was, so rendering can interpolate between steps.
    copyInto(this.player.prev, this.player.pos);
    for (const m of this.movers) copyInto(m.prev, m.pos);
    for (const e of this.enemies) copyInto(e.prev, e.pos);

    // 1. Moving platforms go to their new pose; whoever stands on one rides along.
    for (const m of this.movers) {
      const np = pathPosition(m.def.path, m.def.speed, this.time, m.def.mode, m.def.wait, m.def.phase);
      m.delta = sub(np, m.pos);
      m.pos = np;
      m.collider.setTranslation(np);
    }
    this.updateCrumbles(dt);
    this.updateLasersAndHazards();

    // 2. Player.
    if (this.player.dead) {
      this.player.deadTimer += dt;
      if (this.player.deadTimer >= RESPAWN_DELAY) this.respawn();
    } else if (!this.finished) {
      this.carryAndPush();
      if (!this.player.dead) this.stepPlayer(dt, input);
    }

    // 3. Update the broad phase, then find the ground under the hero.
    this.physics.step();
    if (!this.player.dead) this.probeGround();

    // 4. Actors and hazards.
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateBoss(dt);
    if (!this.player.dead && !this.finished) this.checkPickupsAndDamage();
  }

  private stepPlayer(dt: number, input: MotorInput): void {
    const p = this.player;
    const tag = this.physics.tagOf(this.groundHandle);
    const onGround = this.motor.grounded && this.groundHandle !== null;

    // Bounce pads launch you as soon as you touch them.
    if (onGround && tag?.kind === 'bounce' && this.motor.vel.y <= 0.5) {
      this.motor.bounce(Math.sqrt(2 * this.motor.gravity * PLAYER.bounceHeight));
      this.emit('bounce', p.pos);
    }

    this.motorEvents.length = 0;
    this.motor.step(dt, input, { grounded: this.motor.grounded, ice: tag?.kind === 'ice' }, this.motorEvents);
    for (const e of this.motorEvents) {
      if (e === 'land') {
        if (p.airTime > 0.25) this.emit('land', { x: p.pos.x, y: p.pos.y - FEET_OFFSET, z: p.pos.z });
        p.landImpact = Math.min(1, p.airTime * 1.5);
      } else if (e !== 'dashEnd') this.emit(e, p.pos);
    }

    const v = this.motor.vel;
    const desired = { x: v.x * dt, y: v.y * dt, z: v.z * dt };
    // Conveyor belts are resolved through the controller so they cannot push you through walls.
    if (this.motor.grounded && tag?.kind === 'conveyor' && tag.conveyor) {
      desired.x += tag.conveyor.x * dt;
      desired.z += tag.conveyor.z * dt;
    }
    const res = this.physics.movePlayer(desired, this.motor.vel.y <= 0, this.motor.blockedSteps >= 2);
    this.motor.afterMove(desired, res.moved, res.grounded, res.wallNormal);

    p.pos = add(p.pos, res.moved);
    this.physics.setPlayerPos(p.pos);

    if (res.grounded) {
      p.airTime = 0;
      this.groundedSteps++;
    } else {
      p.airTime += dt;
      this.groundedSteps = 0;
    }
    p.landImpact = Math.max(0, p.landImpact - dt * 4);
    if (p.invuln > 0) p.invuln -= dt;

    if (p.pos.y < this.def.killY) this.kill();
  }

  /** True when the hero's capsule (approximated by its AABB) overlaps an axis-aligned box. */
  private overlapsBox(center: Vec3, size: Vec3, shrink = 0.02): boolean {
    const p = this.player.pos;
    return (
      Math.abs(p.x - center.x) < size.x / 2 + PLAYER.radius - shrink &&
      Math.abs(p.z - center.z) < size.z / 2 + PLAYER.radius - shrink &&
      Math.abs(p.y - center.y) < size.y / 2 + FEET_OFFSET - shrink
    );
  }

  /** Rides the platform the hero stands on and shoves them out of platforms that run into them. */
  private carryAndPush(): void {
    const p = this.player;
    const tag = this.physics.tagOf(this.groundHandle);
    if (this.motor.grounded && tag?.kind === 'mover' && tag.index !== undefined) {
      const d = this.movers[tag.index]!.delta;
      p.pos = add(p.pos, d);
    }
    for (const m of this.movers) {
      if (m.collider.handle === this.groundHandle) continue;
      if (Math.abs(m.delta.x) + Math.abs(m.delta.y) + Math.abs(m.delta.z) < 1e-7) continue;
      if (!this.overlapsBox(m.pos, m.def.size)) continue;
      if (m.def.kind === 'crusher' && m.delta.y < 0 && p.pos.y < m.pos.y) {
        this.kill();
        return;
      }
      // Push out along the platform's motion.
      p.pos = add(p.pos, { x: m.delta.x * 1.2, y: Math.max(0, m.delta.y), z: m.delta.z * 1.2 });
    }
    this.physics.setPlayerPos(p.pos);
  }

  /** After the physics step: identify the ground collider and the landing-shadow height. */
  private probeGround(): void {
    const p = this.player;
    this.groundHandle = this.motor.grounded ? this.physics.groundBelow(0.3) : null;
    // Ground height under the hero for the landing shadow.
    const hit = this.physics.raycast(
      { x: p.pos.x, y: p.pos.y - FEET_OFFSET + 0.3, z: p.pos.z },
      { x: 0, y: -1, z: 0 },
      40,
    );
    p.shadowY = hit ? p.pos.y - FEET_OFFSET + 0.3 - hit.distance : null;
  }

  private updateCrumbles(dt: number): void {
    this.crumbles.forEach((c, i) => {
      if (c.state === 'idle') {
        const tag = this.physics.tagOf(this.groundHandle);
        if (this.motor.grounded && tag?.kind === 'crumble' && tag.index === i) {
          c.state = 'shaking';
          c.timer = 0;
          this.emit('crumble', c.def.pos, i);
        }
      } else if (c.state === 'shaking') {
        c.timer += dt;
        if (c.timer >= CRUMBLE_SHAKE) {
          c.state = 'fallen';
          c.timer = 0;
          c.collider.setEnabled(false);
          if (this.physics.tagOf(this.groundHandle)?.index === i) this.groundHandle = null;
        }
      } else {
        c.timer += dt;
        if (c.timer >= CRUMBLE_RESPAWN) {
          c.collider.setEnabled(true);
          if (this.overlapsBox(c.def.pos, c.def.size, -0.05)) {
            c.collider.setEnabled(false);
          } else {
            c.state = 'idle';
            c.timer = 0;
          }
        }
      }
    });
  }

  private cycleActive(period: number, onTime: number, phase: number): { active: boolean; warn: number } {
    const t = (((this.time + phase * period) % period) + period) % period;
    const active = t < onTime;
    const toOn = period - t;
    const warn = active ? 1 : toOn < 0.7 ? 1 - toOn / 0.7 : 0;
    return { active, warn };
  }

  private updateLasersAndHazards(): void {
    for (const l of this.lasers) {
      if (l.def.type === 'gate') {
        const c = this.cycleActive(l.def.period, l.def.onTime, l.def.phase ?? 0);
        l.active = c.active;
        l.warn = c.warn;
      } else {
        const ang = this.time * l.def.speed + (l.def.phase ?? 0) * Math.PI * 2;
        l.a = { ...l.def.pivot };
        l.b = {
          x: l.def.pivot.x + Math.cos(ang) * l.def.length,
          y: l.def.pivot.y,
          z: l.def.pivot.z + Math.sin(ang) * l.def.length,
        };
        l.active = true;
        l.warn = 1;
      }
    }
    for (const h of this.hazards) {
      if (h.def.kind === 'electric') {
        const c = this.cycleActive(h.def.period ?? 3, h.def.onTime ?? 1.5, h.def.phase ?? 0);
        h.active = c.active;
        h.warn = c.warn;
      }
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player.pos;
    for (const e of this.enemies) {
      e.t += dt;
      if (!e.alive) {
        e.timer += dt;
        continue;
      }
      switch (e.def.type) {
        case 'drone':
        case 'spiker': {
          const prev = e.pos;
          const np = pathPosition(e.def.path, e.def.speed, e.t, 'pingpong', 0.4, 0);
          if (e.def.type === 'drone') np.y += Math.sin(e.t * 3) * 0.15;
          e.vel = { x: (np.x - prev.x) / dt, y: (np.y - prev.y) / dt, z: (np.z - prev.z) / dt };
          e.pos = np;
          if (Math.hypot(e.vel.x, e.vel.z) > 0.1) e.yaw = Math.atan2(e.vel.x, e.vel.z);
          break;
        }
        case 'turret': {
          const range = e.def.range ?? 15;
          const d = dist(p, e.pos);
          const head = { x: e.pos.x, y: e.pos.y + 0.9, z: e.pos.z };
          if (d < range && !this.player.dead) {
            e.yaw = Math.atan2(p.x - e.pos.x, p.z - e.pos.z);
            e.timer += dt;
            const interval = e.def.interval;
            e.charge = Math.max(0, (e.timer - (interval - 0.7)) / 0.7);
            if (e.timer >= interval) {
              e.timer = 0;
              e.charge = 0;
              const dir = sub({ x: p.x, y: p.y, z: p.z }, head);
              const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
              const speed = 8.5;
              // Only shoot when there is a clear line of sight.
              const los = this.physics.raycast(head, { x: dir.x / l, y: dir.y / l, z: dir.z / l }, l);
              if (!los || los.distance > l - 0.8) {
                this.projectiles.push({
                  pos: {
                    x: head.x + (dir.x / l) * 0.8,
                    y: head.y + (dir.y / l) * 0.8,
                    z: head.z + (dir.z / l) * 0.8,
                  },
                  vel: { x: (dir.x / l) * speed, y: (dir.y / l) * speed, z: (dir.z / l) * speed },
                  life: 3.5,
                  radius: 0.25,
                  alive: true,
                  kind: 'bolt',
                });
                this.emit('shoot', head);
              }
            }
          } else {
            e.charge = Math.max(0, e.charge - dt * 2);
            e.timer = Math.min(e.timer, e.def.interval * 0.5);
          }
          break;
        }
        case 'hopper': {
          const range = e.def.range ?? 8;
          e.vel.y -= 26 * dt;
          e.pos = add(e.pos, { x: e.vel.x * dt, y: e.vel.y * dt, z: e.vel.z * dt });
          // Ground check (hoppers live on flat ground).
          const hit = this.physics.raycast(
            { x: e.pos.x, y: e.pos.y + 0.6, z: e.pos.z },
            { x: 0, y: -1, z: 0 },
            1.2,
          );
          const groundY = hit ? e.pos.y + 0.6 - hit.distance : null;
          if (groundY !== null && e.vel.y <= 0 && e.pos.y <= groundY + 0.6) {
            e.pos.y = groundY + 0.6;
            if (!e.grounded) e.charge = 1; // squash on landing
            e.grounded = true;
            e.vel.x = e.vel.z = e.vel.y = 0;
          } else {
            e.grounded = false;
          }
          // Never wander far from home or off ledges.
          if (distXZ(e.pos, e.home) > 4 || e.pos.y < e.home.y - 3) {
            e.pos = { ...e.home };
            e.prev = { ...e.home };
            e.vel = { x: 0, y: 0, z: 0 };
          }
          e.charge = Math.max(0, e.charge - dt * 3);
          if (e.grounded) {
            e.timer += dt;
            const d = distXZ(p, e.pos);
            if (e.timer > 1.5 && d < range && !this.player.dead) {
              e.timer = 0;
              let dx = p.x - e.pos.x;
              let dz = p.z - e.pos.z;
              const l = Math.hypot(dx, dz) || 1;
              dx /= l;
              dz /= l;
              // Lean back towards home when far away from it.
              const hx = e.home.x - e.pos.x;
              const hz = e.home.z - e.pos.z;
              const hl = Math.hypot(hx, hz);
              if (hl > 2.5) {
                dx = hx / hl;
                dz = hz / hl;
              }
              const hs = Math.min(3.2, l * 0.9);
              e.vel = { x: dx * hs, y: 8.5, z: dz * hs };
              e.yaw = Math.atan2(dx, dz);
              e.grounded = false;
            }
          }
          break;
        }
      }
    }
    // Remove long-dead summoned drones to keep arrays small.
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]!;
      if (e.summoned && !e.alive && e.timer > 2) this.enemies.splice(i, 1);
    }
  }

  private updateProjectiles(dt: number): void {
    for (const pr of this.projectiles) {
      if (!pr.alive) continue;
      pr.life -= dt;
      const step = { x: pr.vel.x * dt, y: pr.vel.y * dt, z: pr.vel.z * dt };
      const l = Math.hypot(step.x, step.y, step.z);
      if (l > 0) {
        const hit = this.physics.raycast(
          pr.pos,
          { x: step.x / l, y: step.y / l, z: step.z / l },
          l + pr.radius,
        );
        if (hit) {
          pr.alive = false;
          this.emit('explode', pr.pos);
          continue;
        }
      }
      pr.pos = add(pr.pos, step);
      if (pr.life <= 0) pr.alive = false;
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--)
      if (!this.projectiles[i]!.alive) this.projectiles.splice(i, 1);

    for (const s of this.shockwaves) {
      s.radius += s.speed * dt;
      if (s.radius > s.maxRadius) s.alive = false;
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--)
      if (!this.shockwaves[i]!.alive) this.shockwaves.splice(i, 1);

    for (const m of this.meteors) {
      m.timer += dt;
      if (m.timer >= 1.2 && !m.exploded) {
        m.exploded = true;
        this.emit('explode', m.target);
        const p = this.player.pos;
        if (!this.player.dead && distXZ(p, m.target) < 1.4 && p.y - FEET_OFFSET < m.target.y + 1.6) {
          this.hurt(m.target);
        }
      }
      if (m.timer > 1.8) m.alive = false;
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) if (!this.meteors[i]!.alive) this.meteors.splice(i, 1);
  }

  private updateBoss(dt: number): void {
    const b = this.boss;
    if (!b) return;
    const p = this.player.pos;
    if (
      b.mode === 'intro' &&
      !this.player.dead &&
      distXZ(p, b.def.center) < b.def.radius - 1.5 &&
      Math.abs(p.y - b.def.center.y) < 4
    ) {
      b.start();
    }
    b.update(dt);
    if (b.mode === 'dead' && !this.goalOpen && b.modeTimer > 1.2) {
      this.goalOpen = true;
      this.emit('goalOpen', this.def.goal);
      // Clear remaining attacks so the victory lap is safe.
      this.projectiles.length = 0;
      this.shockwaves.length = 0;
      this.meteors.length = 0;
      for (const e of this.enemies) if (e.summoned && e.alive) this.killEnemy(e);
    }
  }

  private killEnemy(e: EnemyState): void {
    e.alive = false;
    e.timer = 0;
    this.emit('enemyKilled', e.pos);
  }

  private checkPickupsAndDamage(): void {
    const p = this.player;
    const pos = p.pos;
    const feet = pos.y - FEET_OFFSET;
    const head = pos.y + FEET_OFFSET;
    const center = { x: pos.x, y: pos.y, z: pos.z };

    this.def.crystals.forEach((c, i) => {
      if (!this.crystals[i] && dist(center, c) < PICKUP_RADIUS + 0.2) {
        this.crystals[i] = true;
        this.emit('crystal', c, i);
      }
    });
    this.def.cores.forEach((c, i) => {
      if (!this.cores[i] && dist(center, c) < PICKUP_RADIUS + 0.35) {
        this.cores[i] = true;
        this.emit('core', c, i);
      }
    });
    this.def.checkpoints.forEach((c, i) => {
      if (!this.checkpoints[i] && distXZ(pos, c) < CHECKPOINT_RADIUS && feet > c.y - 1 && feet < c.y + 3) {
        this.checkpoints[i] = true;
        if (i > p.checkpoint) p.checkpoint = i;
        p.hp = PLAYER.maxHp;
        this.emit('checkpoint', c, i);
      }
    });
    this.def.hints.forEach((h, i) => {
      const inside = dist(center, h.pos) < h.radius;
      if (inside && !this.hintsSeen.has(i)) {
        this.hintsSeen.add(i);
        this.activeHint = h.key;
        this.emit('hint', h.pos, i, h.key);
      } else if (!inside && this.activeHint === h.key && this.hintsSeen.has(i)) {
        this.activeHint = null;
      }
    });
    if (this.goalOpen && dist(center, { ...this.def.goal, y: this.def.goal.y + 1 }) < GOAL_RADIUS + 0.4) {
      this.finished = true;
      this.activeHint = null;
      this.emit('finish', this.def.goal);
      return;
    }

    // Enemies: stomp from above or get hurt.
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const r = e.radius;
      if (distXZ(pos, e.pos) > r + PLAYER.radius) continue;
      if (feet > e.pos.y + r || head < e.pos.y - r) continue;
      const falling = this.motor.vel.y < 0.5;
      if (e.stompable && falling && feet > e.pos.y - r * 0.1) {
        this.killEnemy(e);
        this.motor.bounce(PLAYER.stompBounce);
        this.emit('stomp', e.pos);
      } else {
        this.hurt(e.pos);
      }
    }

    for (const pr of this.projectiles) {
      if (!pr.alive) continue;
      const a = { x: pos.x, y: pos.y - PLAYER.halfHeight, z: pos.z };
      const b = { x: pos.x, y: pos.y + PLAYER.halfHeight, z: pos.z };
      if (distPointSegment(pr.pos, a, b) < pr.radius + PLAYER.radius) {
        pr.alive = false;
        this.emit('explode', pr.pos);
        this.hurt(pr.pos);
      }
    }

    const capA = { x: pos.x, y: pos.y - PLAYER.halfHeight, z: pos.z };
    const capB = { x: pos.x, y: pos.y + PLAYER.halfHeight, z: pos.z };
    for (const l of this.lasers) {
      if (!l.active) continue;
      if (distSegmentSegment(capA, capB, l.a, l.b) < PLAYER.radius + 0.06) {
        this.hurt(l.a);
      }
    }
    for (const h of this.hazards) {
      if (!h.active) continue;
      const hp = h.def.pos;
      const hs = h.def.size;
      if (
        Math.abs(pos.x - hp.x) < hs.x / 2 + PLAYER.radius * 0.8 &&
        Math.abs(pos.z - hp.z) < hs.z / 2 + PLAYER.radius * 0.8 &&
        feet < hp.y + hs.y / 2 + 0.05 &&
        head > hp.y - hs.y / 2
      ) {
        this.hurt({ x: hp.x, y: hp.y, z: hp.z });
      }
    }
    for (const s of this.shockwaves) {
      const d = distXZ(pos, s.center);
      if (Math.abs(d - s.radius) < 0.5 && feet < s.center.y + 0.55) this.hurt(s.center);
    }

    const b = this.boss;
    if (b && b.mode !== 'dead' && b.mode !== 'intro') {
      // Stomp the exposed weak point.
      if (
        b.exposed &&
        this.motor.vel.y <= 0.5 &&
        distXZ(pos, b.pos) < b.radius + 0.35 &&
        feet > b.pos.y + b.height * 0.45 &&
        feet < b.pos.y + b.height + 0.4
      ) {
        b.hit();
        this.motor.bounce(PLAYER.stompBounce * 1.15);
        // Push the hero away from the boss so they do not land on it again.
        const dx = pos.x - b.pos.x;
        const dz = pos.z - b.pos.z;
        const l = Math.hypot(dx, dz) || 1;
        this.motor.vel.x = (dx / l) * 6;
        this.motor.vel.z = (dz / l) * 6;
        p.invuln = Math.max(p.invuln, 0.6);
      } else if (b.overlaps(pos, feet, head, PLAYER.radius)) {
        if (b.exposed) {
          // Touching the side of a crouched boss only pushes you back.
          const dx = pos.x - b.pos.x;
          const dz = pos.z - b.pos.z;
          this.motor.knockback(dx, dz, 6);
          this.motor.stun = 0.15;
        } else this.hurt(b.pos);
      }
      // Sweeping beams.
      if (b.beamsLive) {
        const y = b.pos.y + 0.55;
        for (const ang of b.beams) {
          const a = { x: b.pos.x, y, z: b.pos.z };
          const e = {
            x: b.pos.x + Math.cos(ang) * b.beamLength,
            y,
            z: b.pos.z + Math.sin(ang) * b.beamLength,
          };
          if (distSegmentSegment(capA, capB, a, e) < PLAYER.radius + 0.08) this.hurt(a);
        }
      }
    }
  }

  /** Damages the hero (if not invulnerable) and knocks them away from `source`. */
  hurt(source: Vec3): void {
    const p = this.player;
    if (p.dead || this.finished || p.invuln > 0) return;
    p.hp -= 1;
    p.invuln = PLAYER.invulnTime;
    const dx = p.pos.x - source.x;
    const dz = p.pos.z - source.z;
    const l = Math.hypot(dx, dz);
    if (l > 0.01) this.motor.knockback(dx, dz, 7);
    else this.motor.knockback(-Math.sin(this.motor.facing), -Math.cos(this.motor.facing), 7);
    this.emit('hurt', p.pos);
    if (p.hp <= 0) this.kill();
  }

  kill(): void {
    const p = this.player;
    if (p.dead || this.finished) return;
    p.dead = true;
    p.deadTimer = 0;
    p.hp = 0;
    this.emit('death', p.pos);
  }

  private respawn(): void {
    const p = this.player;
    const rp = this.respawnPoint;
    const cpIdx = p.checkpoint;
    const yaw = cpIdx >= 0 ? this.checkpointYaw(cpIdx) : this.def.spawnYaw;
    p.dead = false;
    p.hp = PLAYER.maxHp;
    p.invuln = 1.0;
    p.pos = rp;
    p.prev = { ...rp };
    p.airTime = 0;
    this.motor.reset(yaw);
    this.physics.setPlayerPos(rp);
    this.groundHandle = null;
    this.projectiles.length = 0;
    this.emit('respawn', rp);
  }

  /** Respawn facing: towards the next checkpoint (or the goal). */
  checkpointYaw(i: number): number {
    const c = this.def.checkpoints[i]!;
    const next = this.def.checkpoints[i + 1] ?? this.def.goal;
    return Math.atan2(next.x - c.x, next.z - c.z);
  }

  /** Physics-backed ray cast for the camera / renderer. */
  raycast(origin: Vec3, dir: Vec3, maxDist: number): number | null {
    const hit = this.physics.raycast(origin, dir, maxDist);
    return hit ? hit.distance : null;
  }

  get crystalCount(): number {
    return this.crystals.filter(Boolean).length;
  }

  get coreCount(): number {
    return this.cores.filter(Boolean).length;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.physics.dispose();
  }
}
