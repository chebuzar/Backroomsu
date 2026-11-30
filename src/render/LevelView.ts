import type { Object3D } from 'three/webgpu';
import {
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three/webgpu';
import type { LevelDef, SolidDef, ThemeId } from '../sim/levelTypes';
import type { LevelSim } from '../sim/LevelSim';
import type { SimEvent } from '../sim/simTypes';
import { FEET_OFFSET } from '../sim/constants';
import { THEMES, type Theme } from './themes';
import { MeshBuilder } from './meshBuilder';
import type { Library } from './library';
import { Sky } from './sky';
import { Robot } from './robot';
import { BossModel } from './bossModel';
import type { Particles } from './particles';
import type { Skin } from '../shop/skins';
import { rng } from '../core/math';

interface EnemyView {
  group: Group;
  part: Object3D | null;
}

const UP = new Vector3(0, 1, 0);

type P3 = { x: number; y: number; z: number };
/** out = a + (b - a) * t, without allocating. */
function lerpInto(out: P3, a: P3, b: P3, t: number): P3 {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  return out;
}

const CRUMBLE_COLORS: Record<ThemeId, { top: string; side: string; under: string }> = {
  moon: { top: '#c9a27a', side: '#8a6040', under: '#5a3a24' },
  ice: { top: '#bfe6ff', side: '#6a9cc4', under: '#3a5f86' },
  factory: { top: '#a86a3a', side: '#6a3a1f', under: '#3a1f10' },
};

/**
 * Builds every visual for a level from its definition and keeps it in sync with the
 * simulation each frame. Owns (and disposes) all level-specific GPU resources.
 */
export class LevelView {
  readonly root = new Group();
  readonly robot: Robot;
  readonly theme: Theme;
  private readonly sky: Sky;
  private readonly geos: BufferGeometry[] = [];
  private readonly mats: Material[] = [];
  private readonly sun: DirectionalLight;
  private readonly hemi: HemisphereLight;
  private readonly movers: Group[] = [];
  private readonly crumbles: Group[] = [];
  private readonly crystals: InstancedMesh;
  private readonly crystalSeen: boolean[];
  private readonly cores: Group[] = [];
  private readonly checkpoints: Group[] = [];
  private readonly portal: Group;
  private readonly enemies: EnemyView[] = [];
  private readonly projectiles: Mesh[] = [];
  private readonly shockwaves: Mesh[] = [];
  private readonly meteorMarkers: Mesh[] = [];
  private readonly meteorRocks: Mesh[] = [];
  private readonly lasers: { beam: Mesh; posts: Mesh[] }[] = [];
  private readonly electric: Mesh[] = [];
  private readonly bossModel: BossModel | null = null;
  private readonly shadow: Mesh;
  private readonly dust: InstancedMesh;
  private readonly dustPos: Float32Array;
  private time = 0;
  private readonly tmpM = new Matrix4();
  private readonly tmpQ = new Quaternion();
  private readonly tmpS = new Vector3();
  private readonly tmpP = new Vector3();
  private emitTimer = 0;
  private readonly heroPos = { x: 0, y: 0, z: 0 };
  private readonly tmpV = { x: 0, y: 0, z: 0 };

  constructor(
    readonly def: LevelDef,
    private readonly sim: LevelSim,
    private readonly lib: Library,
    skin: Skin,
    private readonly particles: Particles,
    savedCores: boolean[],
    opts: { shadows: boolean; dust: number },
  ) {
    const theme = (this.theme = THEMES[def.theme]);
    this.sky = new Sky(theme, def.world * 101 + def.index * 7);
    this.root.add(this.sky.group);

    // --- Lighting -----------------------------------------------------------
    this.hemi = new HemisphereLight(theme.hemiSky, theme.hemiGround, 1.5);
    this.root.add(this.hemi);
    this.sun = new DirectionalLight(theme.sun, theme.sunIntensity);
    this.sun.castShadow = opts.shadows;
    this.sun.shadow.mapSize.set(1536, 1536);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -22;
    sc.right = sc.top = 22;
    sc.near = 1;
    sc.far = 120;
    this.sun.shadow.bias = -0.0008;
    this.root.add(this.sun, this.sun.target);

    this.buildStatic(theme);
    this.buildConveyors(theme);
    def.movers.forEach((m) => this.movers.push(this.buildMover(m.size, m.kind === 'crusher', theme)));
    def.crumbles.forEach((c) => this.crumbles.push(this.buildMover(c.size, false, theme, true)));

    // --- Collectibles -------------------------------------------------------
    this.crystals = new InstancedMesh(lib.g.crystal, lib.m.crystal, Math.max(1, def.crystals.length));
    this.crystals.count = def.crystals.length;
    this.crystals.frustumCulled = false;
    this.root.add(this.crystals);
    this.crystalSeen = def.crystals.map(() => false);
    def.cores.forEach((c, i) => {
      const g = lib.core(savedCores[i] ?? false);
      g.position.set(c.x, c.y, c.z);
      this.root.add(g);
      this.cores.push(g);
    });
    def.checkpoints.forEach((c, i) => {
      const g = lib.checkpoint();
      g.position.set(c.x, c.y, c.z);
      g.rotation.y = sim.checkpointYaw(i);
      this.root.add(g);
      this.checkpoints.push(g);
    });
    this.portal = lib.portal();
    this.portal.position.set(def.goal.x, def.goal.y, def.goal.z);
    this.root.add(this.portal);

    // --- Enemies / hazards --------------------------------------------------
    for (const e of sim.enemies) this.enemies.push(this.makeEnemyView(e.type));
    this.buildLasers();
    this.buildHazards();
    if (sim.boss) {
      this.bossModel = new BossModel(sim.boss);
      this.root.add(this.bossModel.root);
    }

    // --- Hero ----------------------------------------------------------------
    this.robot = new Robot(skin);
    this.root.add(this.robot.root);
    this.shadow = new Mesh(lib.g.shadow, lib.m.shadow);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 2;
    this.root.add(this.shadow);

    // --- Ambient dust ---------------------------------------------------------
    const dustMat = this.mat(
      new MeshBasicNodeMaterial({
        color: new Color(theme.dust).multiplyScalar(1.4),
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
    );
    this.dust = new InstancedMesh(lib.g.crystal, dustMat, Math.max(1, opts.dust));
    this.dust.count = opts.dust;
    this.dust.frustumCulled = false;
    this.dustPos = new Float32Array(opts.dust * 3);
    const r = rng(9);
    for (let i = 0; i < opts.dust; i++) {
      this.dustPos[i * 3] = (r() - 0.5) * 50;
      this.dustPos[i * 3 + 1] = (r() - 0.5) * 30;
      this.dustPos[i * 3 + 2] = (r() - 0.5) * 50;
    }
    this.root.add(this.dust);
  }

  private geo<T extends BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  private mat<T extends Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  attach(scene: Scene): void {
    scene.add(this.root);
    scene.fog = new Fog(this.theme.fog, this.theme.fogNear, this.theme.fogFar);
  }

  // ---------------------------------------------------------------------------
  private solidColors(
    s: SolidDef,
    t: Theme,
  ): { top: string; side: string; under: string; trim: string | null; under2: number } {
    const big = Math.max(s.size.x, s.size.z);
    const under = this.def.theme === 'factory' ? 0 : Math.min(5, 0.8 + big * 0.35);
    switch (s.kind) {
      case 'ice':
        return { top: t.ice, side: '#79c6e8', under: '#3c7aa8', trim: '#bff8ff', under2: under };
      case 'metal':
        return { top: t.metal, side: t.metalSide, under: t.under, trim: t.neon, under2: 0 };
      case 'conveyor':
        return { top: '#333744', side: '#22242e', under: '#15161d', trim: '#ffcc33', under2: 0 };
      case 'bounce':
        return { top: t.accent, side: t.side, under: t.under, trim: t.accent, under2: under * 0.6 };
      case 'rock':
        return {
          top: t.rock,
          side: new Color(t.rock).multiplyScalar(0.7).getStyle(),
          under: t.under,
          trim: null,
          under2: 0,
        };
      default:
        return { top: t.top, side: t.side, under: t.under, trim: t.neon, under2: under };
    }
  }

  private buildStatic(theme: Theme): void {
    const lit = new MeshBuilder();
    const glow = new MeshBuilder();
    this.def.solids.forEach((s, i) => {
      const c = this.solidColors(s, theme);
      const top: [number, number, number] = [s.pos.x, s.pos.y + s.size.y / 2, s.pos.z];
      // Arena pieces overlap; only the first gets the hanging rock.
      const isArena = !!s.rotY && Math.max(s.size.x, s.size.z) > 18;
      const underDepth = isArena && i % 4 !== 0 ? 0 : c.under2 * (isArena ? 3 : 1);
      lit.slab(top, s.size.x, s.size.y, s.size.z, s.rotY ?? 0, c, {
        underDepth,
        seed: i * 7919 + 13,
        bevel: s.kind === 'rock' ? 0.25 : 0.18,
      });
      if (c.trim && !isArena) glow.trim(top, s.size.x, s.size.z, s.rotY ?? 0, c.trim);
      if (s.kind === 'bounce') {
        // Concentric glowing rings on bounce pads.
        glow.trim([top[0], top[1] + 0.24, top[2]], s.size.x * 0.6, s.size.z * 0.6, 0, c.trim!, 0.08);
      }
    });
    // Boss arena edge ring.
    if (this.def.boss) {
      const b = this.def.boss;
      const n = 32;
      const tmp = new Matrix4();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        tmp.compose(
          new Vector3(
            b.center.x + Math.cos(a) * (b.radius - 0.3),
            b.center.y + 0.04,
            b.center.z + Math.sin(a) * (b.radius - 0.3),
          ),
          new Quaternion().setFromAxisAngle(UP, -a),
          new Vector3(0.12, 0.08, (Math.PI * 2 * b.radius) / n),
        );
        glow.addGeometry(this.lib.g.unitBox, tmp, theme.neon);
      }
    }
    this.buildDecor(lit, glow, theme);

    const litGeo = this.geo(lit.build());
    const litMat = this.mat(
      new MeshStandardNodeMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 0.85,
        metalness: 0.05,
      }),
    );
    const litMesh = new Mesh(litGeo, litMat);
    litMesh.receiveShadow = true;
    litMesh.castShadow = true;
    this.root.add(litMesh);
    if (glow.vertexCount > 0) {
      const glowMat = this.mat(new MeshBasicNodeMaterial({ vertexColors: true }));
      glowMat.color.setScalar(2.4);
      this.root.add(new Mesh(this.geo(glow.build()), glowMat));
    }
  }

  private buildDecor(lit: MeshBuilder, glow: MeshBuilder, theme: Theme): void {
    const m = new Matrix4();
    const q = new Quaternion();
    const s = new Vector3();
    const p = new Vector3();
    const put = (
      b: MeshBuilder,
      g: BufferGeometry,
      x: number,
      y: number,
      z: number,
      sc: number,
      rot: number,
      col: string,
      sy = 1,
    ) => {
      q.setFromAxisAngle(UP, rot);
      s.set(sc, sc * sy, sc);
      p.set(x, y, z);
      m.compose(p, q, s);
      b.addGeometry(g, m, col);
    };
    const g = this.lib.g;
    for (const d of this.def.decor) {
      const sc = d.scale ?? 1;
      const r = d.rotY ?? 0;
      const { x, y, z } = d.pos;
      switch (d.kind) {
        case 'rock':
          put(lit, g.decoRock, x, y + 0.35 * sc, z, sc, r, theme.rock, 0.7);
          break;
        case 'crystalCluster':
          for (let i = 0; i < 4; i++) {
            const a = r + i * 1.7;
            put(
              glow,
              g.crystalSpike,
              x + Math.cos(a) * 0.3 * sc,
              y + 0.6 * sc,
              z + Math.sin(a) * 0.3 * sc,
              sc * (0.6 + (i % 2) * 0.4),
              a,
              i % 2 ? theme.accent : theme.neon,
            );
          }
          break;
        case 'iceSpike':
          put(lit, g.crystalSpike, x, y + 0.7 * sc, z, sc, r, '#cff6ff');
          put(lit, g.crystalSpike, x + 0.4 * sc, y + 0.45 * sc, z + 0.2 * sc, sc * 0.6, r + 1, '#9fdcff');
          break;
        case 'antenna':
          put(lit, g.antennaMast, x, y + 1.5 * sc, z, sc, r, theme.metal);
          put(glow, g.lampHead, x, y + 3.05 * sc, z, sc, r, '#ff3a5a');
          break;
        case 'dish':
          put(lit, g.antennaMast, x, y + 0.6 * sc, z, sc * 0.6, r, theme.metal, 0.6);
          q.setFromAxisAngle(new Vector3(1, 0, 0), -0.8).premultiply(
            new Quaternion().setFromAxisAngle(UP, r),
          );
          s.setScalar(sc);
          p.set(x, y + 1.5 * sc, z);
          m.compose(p, q, s);
          lit.addGeometry(g.dish, m, '#d6daf0');
          break;
        case 'lamp':
          put(lit, g.lampPost, x, y + 1.2 * sc, z, sc, r, theme.metalSide);
          put(glow, g.lampHead, x, y + 2.45 * sc, z, sc * 1.2, r, '#fff2c4');
          break;
        case 'pipe':
          q.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2).premultiply(
            new Quaternion().setFromAxisAngle(UP, r),
          );
          s.setScalar(sc);
          p.set(x, y + 0.3 * sc, z);
          m.compose(p, q, s);
          lit.addGeometry(g.pipe, m, '#7a6a5a');
          break;
        case 'tank':
          put(lit, g.tank, x, y + 1.1 * sc, z, sc, r, theme.metal);
          put(glow, g.unitBox, x, y + 1.1 * sc, z + 0.81 * sc, sc * 0.5, r, theme.neon, 0.15);
          break;
      }
    }
  }

  private buildConveyors(theme: Theme): void {
    for (const s of this.def.solids) {
      if (s.kind !== 'conveyor' || !s.conveyor) continue;
      const c = s.conveyor;
      const speed = Math.hypot(c.x, c.z);
      const alongX = Math.abs(c.x) > Math.abs(c.z);
      const lenAlong = alongX ? s.size.x : s.size.z;
      const perp = alongX ? s.size.z : s.size.x;
      const g = this.geo(new PlaneGeometry(perp - 0.3, lenAlong - 0.3));
      const mat = this.lib.conveyorMaterial(speed, lenAlong, '#2b2f3a', theme.neon);
      this.mats.push(mat);
      const mesh = new Mesh(g, mat);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = Math.atan2(c.x, c.z) + Math.PI;
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(s.pos.x, s.pos.y + s.size.y / 2 + 0.012, s.pos.z);
      mesh.receiveShadow = true;
      this.root.add(mesh);
    }
  }

  private buildMover(
    size: { x: number; y: number; z: number },
    crusher: boolean,
    theme: Theme,
    crumble = false,
  ): Group {
    const lit = new MeshBuilder();
    const glow = new MeshBuilder();
    const top: [number, number, number] = [0, size.y / 2, 0];
    const colors = crusher
      ? { top: '#2c2e38', side: '#e8b400', under: '#ff3a3a' }
      : crumble
        ? CRUMBLE_COLORS[this.def.theme]
        : { top: theme.metal, side: theme.metalSide, under: theme.under };
    lit.slab(top, size.x, size.y, size.z, 0, colors, { bevel: 0.12 });
    glow.trim(
      top,
      size.x,
      size.z,
      0,
      crusher ? '#ff3a3a' : crumble ? (this.def.theme === 'ice' ? '#bff8ff' : '#ffb070') : theme.accent,
      0.08,
    );
    if (crusher) {
      // Glowing danger stripe on the bottom face.
      glow.box([0, -size.y / 2 - 0.02, 0], size.x * 0.8, 0.04, size.z * 0.8, 0, '#ff2a2a');
    }
    const grp = new Group();
    const litMesh = new Mesh(
      this.geo(lit.build()),
      this.mat(
        new MeshStandardNodeMaterial({
          vertexColors: true,
          flatShading: true,
          roughness: 0.6,
          metalness: 0.3,
        }),
      ),
    );
    litMesh.castShadow = litMesh.receiveShadow = true;
    const glowMat = this.mat(new MeshBasicNodeMaterial({ vertexColors: true }));
    glowMat.color.setScalar(2.4);
    grp.add(litMesh, new Mesh(this.geo(glow.build()), glowMat));
    this.root.add(grp);
    return grp;
  }

  private makeEnemyView(type: string): EnemyView {
    const lib = this.lib;
    let group: Group;
    let part: Object3D | null;
    if (type === 'drone') {
      group = lib.drone();
      part = group.getObjectByName('ring') ?? null;
    } else if (type === 'turret') {
      group = lib.turret();
      part = group.getObjectByName('head') ?? null;
    } else if (type === 'hopper') {
      group = lib.hopper();
      part = group.getObjectByName('body') ?? null;
    } else {
      group = lib.spiker();
      part = group.getObjectByName('spin') ?? null;
    }
    this.root.add(group);
    return { group, part };
  }

  private buildLasers(): void {
    for (const l of this.sim.lasers) {
      const beam = new Mesh(this.lib.g.laser, this.lib.m.laser);
      this.root.add(beam);
      const posts: Mesh[] = [];
      const ends = l.def.type === 'gate' ? [l.def.a, l.def.b] : [l.def.pivot];
      for (const e of ends) {
        const post = this.lib.mesh(this.lib.g.laserPost, this.lib.m.darkMetal, this.root);
        post.position.set(e.x, e.y, e.z);
        posts.push(post);
      }
      this.lasers.push({ beam, posts });
    }
  }

  private buildHazards(): void {
    const spikes = this.def.hazards.filter((h) => h.kind === 'spikes');
    let total = 0;
    for (const h of spikes)
      total += Math.max(1, Math.round(h.size.x / 0.5)) * Math.max(1, Math.round(h.size.z / 0.5));
    if (total > 0) {
      const inst = new InstancedMesh(this.lib.g.hazardSpike, this.lib.m.spikeMetal, total);
      let k = 0;
      const m = new Matrix4();
      for (const h of spikes) {
        const nx = Math.max(1, Math.round(h.size.x / 0.5));
        const nz = Math.max(1, Math.round(h.size.z / 0.5));
        for (let i = 0; i < nx; i++)
          for (let j = 0; j < nz; j++) {
            m.makeTranslation(
              h.pos.x - h.size.x / 2 + (i + 0.5) * (h.size.x / nx),
              h.pos.y - h.size.y / 2 + 0.25,
              h.pos.z - h.size.z / 2 + (j + 0.5) * (h.size.z / nz),
            );
            inst.setMatrixAt(k++, m);
          }
      }
      inst.castShadow = true;
      this.root.add(inst);
    }
    for (const h of this.def.hazards) {
      if (h.kind !== 'electric') continue;
      const plate = new Mesh(this.lib.g.plate, this.lib.m.electricOff);
      plate.scale.set(h.size.x, 1, h.size.z);
      plate.position.set(h.pos.x, h.pos.y - h.size.y / 2 + 0.05, h.pos.z);
      this.root.add(plate);
      this.electric.push(plate);
    }
  }

  private poolMesh(pool: Mesh[], i: number, geo: BufferGeometry, mat: Material): Mesh {
    let m = pool[i];
    if (!m) {
      m = new Mesh(geo, mat);
      this.root.add(m);
      pool.push(m);
    }
    m.visible = true;
    return m;
  }

  // ---------------------------------------------------------------------------
  handleEvent(e: SimEvent): void {
    const p = this.particles;
    const { x, y, z } = e.pos;
    switch (e.type) {
      case 'crystal':
        p.burst(x, y, z, { count: 14, color: '#4ff7ff', speed: 4, up: 1, life: 0.5, gravity: 2 });
        break;
      case 'core':
        p.burst(x, y, z, { count: 40, color: '#ffb43a', speed: 7, up: 2, life: 1, size: 0.2, gravity: 3 });
        break;
      case 'checkpoint':
        p.burst(x, y + 2.4, z, { count: 30, color: '#3dff8f', speed: 5, up: 3, life: 0.9 });
        break;
      case 'jump':
        p.burst(x, y - FEET_OFFSET + 0.1, z, {
          count: 8,
          color: this.theme.dust,
          speed: 2,
          life: 0.35,
          gravity: 0,
          size: 0.1,
        });
        break;
      case 'doubleJump':
        p.burst(x, y - 0.5, z, {
          count: 14,
          color: this.robot.trailColor,
          speed: 3,
          life: 0.4,
          gravity: 0,
          size: 0.12,
        });
        break;
      case 'land':
        p.burst(x, y + 0.1, z, {
          count: 10,
          color: this.theme.dust,
          speed: 2.5,
          life: 0.4,
          gravity: 0,
          size: 0.11,
        });
        break;
      case 'bounce':
        p.burst(x, y - 0.6, z, { count: 24, color: this.theme.accent, speed: 6, up: 4, life: 0.6 });
        break;
      case 'stomp':
      case 'enemyKilled':
        p.burst(x, y, z, { count: 26, color: '#ff4fd8', speed: 6, up: 2, life: 0.6, size: 0.16 });
        break;
      case 'hurt':
        p.burst(x, y, z, { count: 18, color: '#ff3a3a', speed: 5, life: 0.5 });
        break;
      case 'death':
        p.burst(x, y, z, {
          count: 60,
          color: this.robot.trailColor,
          speed: 9,
          up: 1,
          life: 0.9,
          size: 0.18,
          gravity: 4,
        });
        break;
      case 'respawn':
        p.burst(x, y, z, { count: 30, color: '#ffffff', speed: 4, life: 0.6, gravity: -2 });
        break;
      case 'explode':
        p.burst(x, y, z, { count: 16, color: '#ff8a3a', speed: 5, life: 0.45 });
        break;
      case 'slam':
        p.burst(x, y + 0.2, z, { count: 30, color: '#ffa53a', speed: 8, life: 0.5, gravity: 2, spread: 1.5 });
        break;
      case 'crumble':
        p.burst(x, y, z, { count: 10, color: '#ffb070', speed: 2, life: 0.5 });
        break;
      case 'bossHit':
        p.burst(x, y + 2, z, { count: 50, color: '#ffffff', speed: 9, up: 3, life: 0.8, size: 0.2 });
        this.bossModel?.onHit();
        break;
      case 'bossDefeated':
        p.burst(x, y + 1.5, z, {
          count: 120,
          color: '#ffb43a',
          speed: 12,
          up: 4,
          life: 1.4,
          size: 0.24,
          gravity: 3,
        });
        break;
      case 'goalOpen':
        p.burst(x, y + 1.7, z, { count: 60, color: '#b07bff', speed: 6, life: 1.2 });
        break;
      case 'finish':
        p.burst(x, y + 1.7, z, { count: 80, color: '#b07bff', speed: 8, up: 2, life: 1.2, size: 0.2 });
        break;
      default:
        break;
    }
  }

  /**
   * @param alpha fraction of a simulation step since the last one (0..1). Positions are
   *   interpolated between the previous and current step so motion is smooth on any
   *   refresh rate (the simulation runs at a fixed 120 Hz).
   */
  update(dt: number, camPos: Vector3, alpha = 1): void {
    this.time += dt;
    const sim = this.sim;
    const t = this.time;
    const pl = sim.player;
    const motor = sim.motor;
    const hp = lerpInto(this.heroPos, pl.prev, pl.pos, alpha);

    this.sky.update(dt, camPos.x, camPos.y, camPos.z);

    // Hero.
    this.robot.root.position.set(hp.x, hp.y - FEET_OFFSET, hp.z);
    this.robot.update(dt, {
      speed: Math.hypot(motor.vel.x, motor.vel.z),
      grounded: motor.grounded,
      vy: motor.vel.y,
      dashing: motor.dashing,
      facing: motor.facing,
      land: pl.landImpact,
      hurtBlink: pl.dead || (pl.invuln > 0 && Math.sin(t * 40) > 0.3),
    });
    if (sim.finished) {
      // Shrink into the portal.
      const s = Math.max(0.001, this.robot.root.scale.x - dt * 1.6);
      this.robot.root.scale.setScalar(s);
      this.robot.root.rotation.y += dt * 10;
    } else {
      this.robot.root.scale.setScalar(1);
      this.robot.root.rotation.y = 0;
    }

    // Landing shadow (shows exactly where you will land).
    if (pl.shadowY !== null && !pl.dead) {
      const h = hp.y - FEET_OFFSET - pl.shadowY;
      const s = Math.max(0.35, 1 - h * 0.05);
      this.shadow.visible = true;
      this.shadow.position.set(hp.x, pl.shadowY + 0.03, hp.z);
      this.shadow.scale.setScalar(s);
    } else this.shadow.visible = false;

    // Trails.
    this.emitTimer -= dt;
    if (!pl.dead && this.emitTimer <= 0) {
      this.emitTimer = 1 / 60;
      if (motor.dashing) {
        for (let i = 0; i < 2; i++)
          this.particles.emit(
            hp.x,
            hp.y + (Math.random() - 0.5) * 0.6,
            hp.z,
            this.robot.trailColor,
            0.18,
            0.45,
          );
      } else if (!motor.grounded && motor.vel.y > 3) {
        this.particles.emit(
          hp.x - Math.sin(motor.facing) * 0.3,
          hp.y - 0.4,
          hp.z - Math.cos(motor.facing) * 0.3,
          this.robot.trailColor,
          0.09,
          0.3,
          -2,
        );
      } else if (motor.grounded && Math.hypot(motor.vel.x, motor.vel.z) > 5 && Math.random() < 0.25) {
        this.particles.emit(hp.x, hp.y - FEET_OFFSET + 0.05, hp.z, this.theme.dust, 0.08, 0.35, 0.6);
      }
    }

    // Sun follows the hero so the shadow frustum stays tight.
    this.sun.position.set(hp.x + 18, hp.y + 32, hp.z + 10);
    this.sun.target.position.set(hp.x, hp.y, hp.z);

    // Movers & crumbles.
    sim.movers.forEach((m, i) => {
      const p = lerpInto(this.tmpV, m.prev, m.pos, alpha);
      this.movers[i]!.position.set(p.x, p.y, p.z);
    });
    sim.crumbles.forEach((c, i) => {
      const g = this.crumbles[i]!;
      const p = c.def.pos;
      if (c.state === 'idle') {
        g.visible = true;
        g.position.set(p.x, p.y, p.z);
        g.scale.setScalar(1);
      } else if (c.state === 'shaking') {
        const k = 0.06 * (c.timer / 0.55 + 0.3);
        g.position.set(
          p.x + (Math.random() - 0.5) * k,
          p.y + (Math.random() - 0.5) * k,
          p.z + (Math.random() - 0.5) * k,
        );
      } else {
        const f = c.timer;
        g.position.set(p.x, p.y - f * f * 9, p.z);
        g.scale.setScalar(Math.max(0.001, 1 - f * 0.8));
        g.visible = f < 1.2;
      }
    });

    // Crystals: spin & bob.
    const n = this.def.crystals.length;
    for (let i = 0; i < n; i++) {
      const c = this.def.crystals[i]!;
      const got = sim.crystals[i]!;
      if (got && !this.crystalSeen[i]) this.crystalSeen[i] = true;
      this.tmpQ.setFromAxisAngle(UP, t * 2.2 + i * 0.4);
      this.tmpS.set(1, 1.35, 1).multiplyScalar(got ? 0.0001 : 1);
      this.tmpP.set(c.x, c.y + Math.sin(t * 2.5 + i * 0.7) * 0.12, c.z);
      this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
      this.crystals.setMatrixAt(i, this.tmpM);
    }
    this.crystals.instanceMatrix.needsUpdate = true;

    this.cores.forEach((g, i) => {
      g.visible = !sim.cores[i];
      const c = this.def.cores[i]!;
      g.position.y = c.y + Math.sin(t * 2 + i) * 0.15;
      const core = g.getObjectByName('core');
      if (core) core.rotation.set(t * 1.3, t * 1.7, 0);
      const r0 = g.getObjectByName('ring0');
      const r1 = g.getObjectByName('ring1');
      if (r0) r0.rotation.set(t * 1.5, t * 0.7, 0);
      if (r1) r1.rotation.set(-t * 0.9, 0, t * 1.4);
    });

    this.checkpoints.forEach((g, i) => {
      const active = sim.checkpoints[i]!;
      const beacon = g.getObjectByName('beacon') as Mesh | undefined;
      if (beacon) {
        beacon.material = active ? this.lib.m.green : this.lib.m.redDim;
        beacon.rotation.y = t * (active ? 3 : 1);
      }
      const beam = g.getObjectByName('beam');
      if (beam) beam.visible = active;
    });

    // Portal.
    const ring = this.portal.getObjectByName('ring') as Mesh | undefined;
    const disc = this.portal.getObjectByName('disc');
    if (ring) {
      ring.material = sim.goalOpen ? this.lib.m.portalRing : this.lib.m.portalLocked;
      ring.rotation.z = t * 0.6;
    }
    if (disc) {
      disc.visible = sim.goalOpen;
      disc.lookAt(camPos.x, disc.getWorldPosition(this.tmpP).y, camPos.z);
    }
    if (ring) ring.lookAt(camPos.x, ring.getWorldPosition(this.tmpP).y, camPos.z);

    // Enemies (summoned ones are appended at runtime).
    while (this.enemies.length < sim.enemies.length)
      this.enemies.push(this.makeEnemyView(sim.enemies[this.enemies.length]!.type));
    for (let i = 0; i < this.enemies.length; i++) {
      const v = this.enemies[i]!;
      const e = sim.enemies[i];
      if (!e) {
        v.group.visible = false;
        continue;
      }
      const ep = lerpInto(this.tmpV, e.prev, e.pos, alpha);
      v.group.position.set(ep.x, ep.y, ep.z);
      if (!e.alive) {
        const s = Math.max(0.001, 1 - e.timer * 4);
        v.group.scale.set(s * 1.3, s * 0.3, s * 1.3);
        v.group.visible = e.timer < 0.3;
        continue;
      }
      v.group.visible = true;
      v.group.scale.setScalar(1);
      if (e.type === 'drone') {
        v.group.rotation.y = e.yaw;
        if (v.part) v.part.rotation.z = t * 8;
      } else if (e.type === 'turret') {
        if (v.part) v.part.rotation.y = e.yaw;
        const s = 1 + e.charge * 0.25;
        if (v.part) v.part.scale.setScalar(s);
      } else if (e.type === 'hopper') {
        v.group.rotation.y = e.yaw;
        const sq = e.grounded ? 1 - e.charge * 0.3 + Math.sin(t * 5 + i) * 0.04 : 1.15;
        if (v.part) v.part.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
      } else {
        if (v.part) {
          v.part.rotation.x += Math.hypot(e.vel.x, e.vel.z) * dt * 1.5;
          v.part.rotation.y = Math.atan2(e.vel.x, e.vel.z);
        }
      }
    }
    // Re-sync removed summoned enemies: hide extra views.
    for (let i = sim.enemies.length; i < this.enemies.length; i++) this.enemies[i]!.group.visible = false;

    // Projectiles.
    let k = 0;
    for (const pr of sim.projectiles) {
      const m = this.poolMesh(
        this.projectiles,
        k++,
        pr.kind === 'shard' ? this.lib.g.shard : this.lib.g.bolt,
        pr.kind === 'shard' ? this.lib.m.shard : this.lib.m.bolt,
      );
      m.geometry = pr.kind === 'shard' ? this.lib.g.shard : this.lib.g.bolt;
      m.material = pr.kind === 'shard' ? this.lib.m.shard : this.lib.m.bolt;
      m.position.set(pr.pos.x, pr.pos.y, pr.pos.z);
      m.rotation.set(t * 7, t * 5, 0);
    }
    for (let i = k; i < this.projectiles.length; i++) this.projectiles[i]!.visible = false;

    k = 0;
    for (const s of sim.shockwaves) {
      const m = this.poolMesh(this.shockwaves, k++, this.lib.g.shockwave, this.lib.m.shockwave);
      m.position.set(s.center.x, s.center.y + 0.25, s.center.z);
      m.rotation.x = Math.PI / 2;
      m.scale.set(s.radius, s.radius, 2.5);
    }
    for (let i = k; i < this.shockwaves.length; i++) this.shockwaves[i]!.visible = false;

    k = 0;
    for (const mt of sim.meteors) {
      const marker = this.poolMesh(this.meteorMarkers, k, this.lib.g.marker, this.lib.m.marker);
      const rock = this.poolMesh(this.meteorRocks, k, this.lib.g.rock, this.lib.m.rock);
      k++;
      const tt = Math.max(0, mt.timer);
      marker.visible = mt.timer >= 0 && !mt.exploded;
      marker.position.set(mt.target.x, mt.target.y + 0.06, mt.target.z);
      marker.rotation.x = -Math.PI / 2;
      marker.scale.setScalar(1 + Math.sin(t * 16) * 0.08);
      const fall = Math.min(1, tt / 1.2);
      rock.visible = mt.timer >= 0 && !mt.exploded;
      rock.position.set(mt.target.x, mt.target.y + (1 - fall * fall) * 22 + 0.5, mt.target.z);
      rock.rotation.set(t * 3, t * 2, 0);
    }
    for (let i = k; i < this.meteorMarkers.length; i++) {
      this.meteorMarkers[i]!.visible = false;
      this.meteorRocks[i]!.visible = false;
    }

    // Lasers.
    sim.lasers.forEach((l, i) => {
      const view = this.lasers[i]!;
      const a = l.a;
      const b = l.b;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dy, dz);
      view.beam.visible = l.active || l.warn > 0.05;
      if (!view.beam.visible || len < 0.01) {
        view.beam.visible = false;
        return;
      }
      view.beam.material = l.active ? this.lib.m.laser : this.lib.m.laserWarn;
      const thick = l.active ? 1 + Math.sin(t * 50) * 0.15 : 0.5 + Math.sin(t * 30) * 0.3;
      view.beam.position.set(a.x + dx / 2, a.y + dy / 2, a.z + dz / 2);
      this.tmpP.set(dx / len, dy / len, dz / len);
      view.beam.quaternion.setFromUnitVectors(UP, this.tmpP);
      view.beam.scale.set(thick, len, thick);
    });

    sim.hazards
      .filter((h) => h.def.kind === 'electric')
      .forEach((h, i) => {
        const plate = this.electric[i];
        if (!plate) return;
        const flick = h.active ? Math.sin(t * 60) > -0.3 : h.warn > 0 && Math.sin(t * 30) > 0.5;
        plate.material = flick ? this.lib.m.electric : this.lib.m.electricOff;
      });

    this.bossModel?.update(dt);

    // Dust motes drift around the camera.
    const dn = this.dust.count;
    for (let i = 0; i < dn; i++) {
      let x = this.dustPos[i * 3]!;
      let y = this.dustPos[i * 3 + 1]!;
      let z = this.dustPos[i * 3 + 2]!;
      y += dt * 0.25;
      x += Math.sin(t * 0.3 + i) * dt * 0.2;
      // Wrap into a 50x30x50 box centred on the camera.
      const wx = ((((x - camPos.x + 25) % 50) + 50) % 50) - 25 + camPos.x;
      const wy = ((((y - camPos.y + 15) % 30) + 30) % 30) - 15 + camPos.y;
      const wz = ((((z - camPos.z + 25) % 50) + 50) % 50) - 25 + camPos.z;
      this.dustPos[i * 3] = x = wx;
      this.dustPos[i * 3 + 1] = y = wy;
      this.dustPos[i * 3 + 2] = z = wz;
      this.tmpP.set(x, y, z);
      this.tmpQ.setFromAxisAngle(UP, t + i);
      this.tmpS.setScalar(0.08 + (i % 5) * 0.02);
      this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
      this.dust.setMatrixAt(i, this.tmpM);
    }
    this.dust.instanceMatrix.needsUpdate = true;
  }

  /**
   * A group containing one mesh for every geometry/material combination that can appear
   * later in the level (projectiles, alternate laser/beacon/portal states, summoned
   * drones…). Compiling it during loading avoids shader/pipeline compilation hitches
   * mid-game. Remove it again after `compileAsync`.
   */
  buildPrewarm(): Group {
    const lib = this.lib;
    const g = new Group();
    const pairs: [BufferGeometry, Material][] = [
      [lib.g.bolt, lib.m.bolt],
      [lib.g.shard, lib.m.shard],
      [lib.g.shockwave, lib.m.shockwave],
      [lib.g.marker, lib.m.marker],
      [lib.g.rock, lib.m.rock],
      [lib.g.laser, lib.m.laser],
      [lib.g.laser, lib.m.laserWarn],
      [lib.g.plate, lib.m.electric],
      [lib.g.plate, lib.m.electricOff],
      [lib.g.beacon, lib.m.green],
      [lib.g.beacon, lib.m.redDim],
      [lib.g.portalRing, lib.m.portalRing],
      [lib.g.portalRing, lib.m.portalLocked],
      [lib.g.portalDisc, lib.m.portal],
      [lib.g.beam, lib.m.beam],
      [lib.g.core, lib.m.core],
      [lib.g.core, lib.m.coreGhost],
    ];
    for (const [geo, mat] of pairs) g.add(new Mesh(geo, mat));
    g.add(lib.drone(), lib.turret(), lib.hopper(), lib.spiker());
    // Keep it in front of the camera but tiny, so frustum culling cannot skip it.
    g.scale.setScalar(0.001);
    return g;
  }

  setSkin(skin: Skin): void {
    this.robot.applySkin(skin);
  }

  setShadows(on: boolean): void {
    this.sun.castShadow = on;
  }

  dispose(scene: Scene): void {
    this.robot.dispose();
    this.bossModel?.dispose();
    this.sky.dispose();
    this.sun.shadow.map?.dispose();
    this.sun.dispose();
    this.crystals.dispose();
    this.dust.dispose();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.root.traverse((o) => {
      if (o instanceof InstancedMesh && o !== this.crystals && o !== this.dust) o.dispose();
    });
    this.root.removeFromParent();
    if (scene.fog) scene.fog = null;
  }
}
