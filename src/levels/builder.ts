import type { Vec3 } from '../core/vec3';
import type {
  BossType,
  RouteNode,
  DecorKind,
  EnemyDef,
  LevelDef,
  MoverDef,
  SolidDef,
  SurfaceKind,
  ThemeId,
} from '../sim/levelTypes';
import { FEET_OFFSET } from '../sim/constants';

type V = [number, number, number];

export interface PlatOpts {
  kind?: SurfaceKind;
  /** Thickness of the slab (default 1). */
  h?: number;
  conveyor?: [number, number];
  rotY?: number;
}

/**
 * Authoring helper. Levels are described with a "cursor": every platform is placed
 * relative to the previous one, so gaps and heights read like a design document.
 * Platforms are specified by the centre of their TOP surface.
 */
export class LevelBuilder {
  readonly def: LevelDef;
  /** Top-centre of the current platform. */
  cur: Vec3 = { x: 0, y: 0, z: 0 };
  /** Size of the current platform (x,z). */
  curSize: [number, number] = [4, 4];

  constructor(
    id: string,
    world: number,
    index: number,
    theme: ThemeId,
    opts: { gravity?: number; par: number },
  ) {
    this.def = {
      id,
      world,
      index,
      theme,
      gravityScale: opts.gravity ?? 1,
      parTime: opts.par,
      killY: -25,
      spawn: { x: 0, y: FEET_OFFSET + 0.1, z: 0 },
      spawnYaw: 0,
      solids: [],
      movers: [],
      crumbles: [],
      crystals: [],
      cores: [],
      checkpoints: [],
      goal: { x: 0, y: -1000, z: 0 },
      enemies: [],
      lasers: [],
      hazards: [],
      hints: [],
      decor: [],
      route: [],
    };
  }

  private record(node: RouteNode): void {
    if (this.stack.length === 0 || this.forceRoute) this.def.route!.push(node);
  }

  /** When true, nodes are recorded on the main route even inside push()/pop(). */
  forceRoute = false;

  /** Sets the size used by gap helpers (e.g. after moving the cursor onto a mover's end point). */
  size(w: number, d: number): this {
    this.curSize = [w, d];
    return this;
  }

  private rel(d: V): Vec3 {
    return { x: this.cur.x + d[0], y: this.cur.y + d[1], z: this.cur.z + d[2] };
  }

  /** Spawn platform at the origin. */
  start(w = 8, d = 8, kind: SurfaceKind = 'ground'): this {
    this.pa([0, 0, 0], w, d, { kind, h: 3 });
    this.def.spawn = { x: 0, y: FEET_OFFSET + 0.1, z: 0 };
    return this;
  }

  /** Absolute platform (top centre). Moves the cursor. */
  pa(top: V, w: number, d: number, o: PlatOpts = {}): this {
    const h = o.h ?? 1;
    const solid: SolidDef = {
      pos: { x: top[0], y: top[1] - h / 2, z: top[2] },
      size: { x: w, y: h, z: d },
      kind: o.kind ?? 'ground',
    };
    if (o.rotY) solid.rotY = o.rotY;
    if (o.conveyor) solid.conveyor = { x: o.conveyor[0], y: 0, z: o.conveyor[1] };
    if (o.conveyor) solid.kind = 'conveyor';
    this.def.solids.push(solid);
    this.record({
      kind: 'solid',
      index: this.def.solids.length - 1,
      top: { x: top[0], y: top[1], z: top[2] },
      w,
      d,
    });
    this.cur = { x: top[0], y: top[1], z: top[2] };
    this.curSize = [w, d];
    return this;
  }

  /** Platform relative to the cursor. */
  p(dx: number, dy: number, dz: number, w = 3, d = 3, o: PlatOpts = {}): this {
    return this.pa([this.cur.x + dx, this.cur.y + dy, this.cur.z + dz], w, d, o);
  }

  /** Next platform along +z with an edge-to-edge `gap` (dx shifts sideways). */
  n(gap: number, dy: number, w = 3, d = 3, dx = 0, o: PlatOpts = {}): this {
    return this.p(dx, dy, this.curSize[1] / 2 + gap + d / 2, w, d, o);
  }

  /** Next platform along ±x with an edge-to-edge `gap` (dz shifts forward). */
  nx(dir: 1 | -1, gap: number, dy: number, w = 3, d = 3, dz = 0, o: PlatOpts = {}): this {
    return this.p(dir * (this.curSize[0] / 2 + gap + w / 2), dy, dz, w, d, o);
  }

  /** Crumbling platform along +z with an edge-to-edge gap. */
  cn(gap: number, dy: number, w = 2.6, d = 2.6, dx = 0): this {
    return this.crumble(dx, dy, this.curSize[1] / 2 + gap + d / 2, w, d);
  }

  /** Moving platform that starts `gap` after the current edge and travels `travel` m along +z. */
  mn(gap: number, travel: number, dy: number, w = 3, d = 3, speed = 2.5, wait = 0.9, dx = 0): this {
    const z0 = this.curSize[1] / 2 + gap + d / 2;
    return this.mover([dx, dy, z0], [dx, dy, z0 + travel], w, d, speed, wait);
  }

  /** Moving platform along ±x starting `gap` after the current edge. */
  mnx(
    dir: 1 | -1,
    gap: number,
    travel: number,
    dy: number,
    w = 3,
    d = 3,
    speed = 2.5,
    wait = 0.9,
    dz = 0,
  ): this {
    const x0 = dir * (this.curSize[0] / 2 + gap + w / 2);
    return this.mover([x0, dy, dz], [x0 + dir * travel, dy, dz], w, d, speed, wait);
  }

  /** Elevator: rises `rise` metres starting `gap` after the current edge. */
  lift(gap: number, rise: number, w = 3, d = 3, speed = 2, wait = 1.2, dx = 0): this {
    const z0 = this.curSize[1] / 2 + gap + d / 2;
    return this.mover([dx, 0, z0], [dx, rise, z0], w, d, speed, wait);
  }

  /** A wall / obstacle box that does not move the cursor (bottom at cursor top + dy). */
  wall(
    dx: number,
    dy: number,
    dz: number,
    w: number,
    h: number,
    d: number,
    kind: SurfaceKind = 'rock',
  ): this {
    this.def.solids.push({
      pos: { x: this.cur.x + dx, y: this.cur.y + dy + h / 2, z: this.cur.z + dz },
      size: { x: w, y: h, z: d },
      kind,
    });
    return this;
  }

  private stack: { cur: Vec3; size: [number, number] }[] = [];

  /** Remembers the cursor (for side branches with hidden cores). */
  push(): this {
    this.stack.push({ cur: { ...this.cur }, size: [...this.curSize] });
    return this;
  }

  /** Returns to the last remembered cursor. */
  pop(): this {
    const s = this.stack.pop();
    if (s) {
      this.cur = s.cur;
      this.curSize = s.size;
    }
    return this;
  }

  /** Moves the cursor without adding geometry. */
  move(dx: number, dy: number, dz: number): this {
    this.cur = this.rel([dx, dy, dz]);
    return this;
  }

  /** Moving platform between cursor+from and cursor+to (top centres). Cursor ends at `to`. */
  mover(from: V, to: V, w = 3, d = 3, speed = 2.5, wait = 0.8, extra: Partial<MoverDef> = {}): this {
    const h = extra.size?.y ?? 0.6;
    const a = this.rel(from);
    const b = this.rel(to);
    a.y -= h / 2;
    b.y -= h / 2;
    this.def.movers.push({
      size: { x: w, y: h, z: d },
      path: [a, b],
      speed,
      wait,
      mode: 'pingpong',
      ...extra,
    });
    this.record({ kind: 'mover', index: this.def.movers.length - 1, top: this.rel(from), w, d });
    this.cur = this.rel(to);
    this.curSize = [w, d];
    return this;
  }

  /** Moving platform following a closed loop of points relative to the cursor. */
  loopMover(points: V[], w = 3, d = 3, speed = 2.5, phase = 0): this {
    const h = 0.6;
    const pts = points.map((pt) => {
      const v = this.rel(pt);
      v.y -= h / 2;
      return v;
    });
    this.def.movers.push({ size: { x: w, y: h, z: d }, path: pts, speed, wait: 0.3, mode: 'loop', phase });
    this.record({ kind: 'mover', index: this.def.movers.length - 1, top: this.rel(points[0]!), w, d });
    return this;
  }

  crusher(dx: number, dz: number, w: number, d: number, top: number, speed = 6, wait = 1.2, phase = 0): this {
    const h = 2;
    const up = { x: this.cur.x + dx, y: this.cur.y + top + h / 2, z: this.cur.z + dz };
    const down = { x: up.x, y: this.cur.y + h / 2 + 0.05, z: up.z };
    this.def.movers.push({
      size: { x: w, y: h, z: d },
      path: [up, down],
      speed,
      wait,
      mode: 'pingpong',
      phase,
      kind: 'crusher',
    });
    return this;
  }

  crumble(dx: number, dy: number, dz: number, w = 2.5, d = 2.5): this {
    const top = this.rel([dx, dy, dz]);
    this.def.crumbles.push({ pos: { x: top.x, y: top.y - 0.3, z: top.z }, size: { x: w, y: 0.6, z: d } });
    this.record({ kind: 'crumble', index: this.def.crumbles.length - 1, top: { ...top }, w, d });
    this.cur = top;
    this.curSize = [w, d];
    return this;
  }

  /** Crystal relative to the cursor's top (default 1 m above it). */
  c(dx = 0, dy = 1, dz = 0): this {
    this.def.crystals.push(this.rel([dx, dy, dz]));
    return this;
  }

  /** Line of `n` crystals between two cursor-relative points. */
  line(n: number, from: V, to: V): this {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      this.def.crystals.push(
        this.rel([
          from[0] + (to[0] - from[0]) * t,
          from[1] + (to[1] - from[1]) * t,
          from[2] + (to[2] - from[2]) * t,
        ]),
      );
    }
    return this;
  }

  /** Ring of crystals around the cursor. */
  ring(n: number, r: number, dy = 1): this {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.def.crystals.push(this.rel([Math.cos(a) * r, dy, Math.sin(a) * r]));
    }
    return this;
  }

  core(dx = 0, dy = 1.1, dz = 0): this {
    this.def.cores.push(this.rel([dx, dy, dz]));
    return this;
  }

  checkpoint(dx = 0, dz = 0): this {
    this.def.checkpoints.push(this.rel([dx, 0, dz]));
    return this;
  }

  goal(dx = 0, dz = 0): this {
    this.def.goal = this.rel([dx, 0, dz]);
    return this;
  }

  drone(from: V, to: V, speed = 2.5): this {
    this.def.enemies.push({ type: 'drone', path: [this.rel(from), this.rel(to)], speed });
    return this;
  }

  dronePath(points: V[], speed = 2.5): this {
    this.def.enemies.push({ type: 'drone', path: points.map((pt) => this.rel(pt)), speed });
    return this;
  }

  spiker(from: V, to: V, speed = 3): this {
    const a = this.rel(from);
    const b = this.rel(to);
    a.y += 0.7;
    b.y += 0.7;
    this.def.enemies.push({ type: 'spiker', path: [a, b], speed });
    return this;
  }

  turret(dx = 0, dz = 0, interval = 2.4, range = 15): this {
    const e: EnemyDef = { type: 'turret', pos: this.rel([dx, 0, dz]), interval, range };
    this.def.enemies.push(e);
    return this;
  }

  hopper(dx = 0, dz = 0, range = 7): this {
    this.def.enemies.push({ type: 'hopper', pos: this.rel([dx, 0.6, dz]), range });
    return this;
  }

  /** Laser gate between two cursor-relative points. */
  gate(a: V, b: V, period = 3, onTime = 1.5, phase = 0): this {
    this.def.lasers.push({ type: 'gate', a: this.rel(a), b: this.rel(b), period, onTime, phase });
    return this;
  }

  /** A blinking wall of horizontal laser beams across the path (too tall to jump over). */
  curtain(
    dx: number,
    dz: number,
    width: number,
    axis: 'x' | 'z',
    period = 3,
    onTime = 1.5,
    phase = 0,
    height = 4.6,
  ): this {
    for (let y = 0.45; y <= height; y += 0.95) {
      if (axis === 'x') this.gate([dx - width / 2, y, dz], [dx + width / 2, y, dz], period, onTime, phase);
      else this.gate([dx, y, dz - width / 2], [dx, y, dz + width / 2], period, onTime, phase);
    }
    return this;
  }

  /** Rotating laser beam at `dy` above the cursor top. */
  sweep(dx: number, dy: number, dz: number, length: number, speed = 1.2, phase = 0): this {
    this.def.lasers.push({ type: 'sweep', pivot: this.rel([dx, dy, dz]), length, speed, phase });
    return this;
  }

  spikes(dx: number, dz: number, w: number, d: number): this {
    this.def.hazards.push({ kind: 'spikes', pos: this.rel([dx, 0.25, dz]), size: { x: w, y: 0.5, z: d } });
    return this;
  }

  electric(dx: number, dz: number, w: number, d: number, period = 3, onTime = 1.4, phase = 0): this {
    this.def.hazards.push({
      kind: 'electric',
      pos: this.rel([dx, 0.15, dz]),
      size: { x: w, y: 0.3, z: d },
      period,
      onTime,
      phase,
    });
    return this;
  }

  hint(key: string, radius = 3, dx = 0, dz = 0): this {
    this.def.hints.push({ key, radius, pos: this.rel([dx, 1, dz]) });
    return this;
  }

  decor(kind: DecorKind, dx: number, dy: number, dz: number, scale = 1, rotY = 0): this {
    this.def.decor.push({ kind, pos: this.rel([dx, dy, dz]), scale, rotY });
    return this;
  }

  /** Boss arena: a large octagonal floor centred `dz` ahead of the cursor. */
  arena(type: BossType, dz: number, radius = 13, kind: SurfaceKind = 'ground'): this {
    const c = this.rel([0, 0, dz]);
    // Octagon made of 4 overlapping rotated boxes.
    const side = radius * 2 * Math.tan(Math.PI / 8) * 1.0;
    for (let i = 0; i < 4; i++) {
      this.def.solids.push({
        pos: { x: c.x, y: c.y - 1.5, z: c.z },
        size: { x: radius * 2, y: 3, z: side + radius * 0.6 },
        kind,
        rotY: (i * Math.PI) / 4,
      });
    }
    this.def.boss = { type, center: c, radius };
    this.record({ kind: 'arena', index: -1, top: { ...c }, w: radius * 2, d: radius * 2 });
    this.cur = c;
    this.curSize = [radius * 2, radius * 2];
    return this;
  }

  build(): LevelDef {
    const d = this.def;
    // Kill plane sits well below the lowest solid.
    const minY = Math.min(
      ...d.solids.map((s) => s.pos.y - s.size.y / 2),
      ...d.movers.flatMap((m) => m.path.map((p) => p.y)),
      ...d.crumbles.map((c) => c.pos.y),
    );
    d.killY = minY - 14;
    return d;
  }
}
