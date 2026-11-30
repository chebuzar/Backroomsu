import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardNodeMaterial,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Material,
} from 'three/webgpu';
import type { Boss } from '../sim/boss';
import { glowMaterial } from './library';

/** Procedural boss models with simple procedural animation driven by the boss state. */
export class BossModel {
  readonly root = new Group();
  private readonly body = new Group();
  private readonly geos: BufferGeometry[] = [];
  private readonly mats: Material[] = [];
  private weak!: Mesh;
  private weakMat!: Material & { color: Color };
  private eyeMat!: Material & { color: Color };
  private legs: Group[] = [];
  private orbiters: Mesh[] = [];
  private spinner: Group | null = null;
  private readonly beams: Mesh[] = [];
  private beamGeo: BufferGeometry;
  private beamMat: Material;
  private beamWarnMat: Material;
  private time = 0;
  private flash = 0;

  constructor(private readonly boss: Boss) {
    this.root.add(this.body);
    const type = boss.def.type;
    if (type === 'crawler') this.buildCrawler();
    else if (type === 'frost') this.buildFrost();
    else this.buildOverseer();
    this.beamGeo = this.geo(new BoxGeometry(1, 0.16, 0.16));
    this.beamMat = this.mat(glowMaterial(type === 'frost' ? '#8ff3ff' : '#ff2a4a', 3, true));
    this.beamWarnMat = this.mat(glowMaterial(type === 'frost' ? '#8ff3ff' : '#ff2a4a', 0.5, true));
    for (let i = 0; i < 3; i++) {
      const b = new Mesh(this.beamGeo, this.beamMat);
      b.visible = false;
      this.root.add(b);
      this.beams.push(b);
    }
  }

  private geo<T extends BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  private mat<T extends Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  private mesh(g: BufferGeometry, m: Material, parent: Group, x = 0, y = 0, z = 0): Mesh {
    const mesh = new Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private std(
    color: string,
    opts: { metal?: number; emissive?: string; ei?: number; rough?: number } = {},
  ): MeshStandardNodeMaterial {
    return this.mat(
      new MeshStandardNodeMaterial({
        color,
        metalness: opts.metal ?? 0.5,
        roughness: opts.rough ?? 0.45,
        flatShading: true,
        emissive: new Color(opts.emissive ?? '#000000'),
        emissiveIntensity: opts.ei ?? 0,
      }),
    );
  }

  private buildCrawler(): void {
    const hull = this.std('#3a3f52');
    const trim = this.mat(glowMaterial('#ff8a1f', 2.2));
    this.eyeMat = this.mat(glowMaterial('#ff2a4a', 2.8));
    this.weakMat = this.mat(glowMaterial('#ffb43a', 1.2));
    this.mesh(this.geo(new BoxGeometry(2.8, 0.9, 2.4)), hull, this.body, 0, 1.2, 0);
    this.mesh(this.geo(new BoxGeometry(2.9, 0.12, 2.5)), trim, this.body, 0, 0.8, 0);
    const head = this.mesh(this.geo(new BoxGeometry(1.4, 0.7, 0.9)), hull, this.body, 0, 1.25, 1.4);
    head.rotation.x = 0.15;
    this.mesh(this.geo(new SphereGeometry(0.28, 10, 8)), this.eyeMat, this.body, 0, 1.3, 1.88);
    this.weak = this.mesh(
      this.geo(new SphereGeometry(0.7, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)),
      this.weakMat,
      this.body,
      0,
      1.62,
      -0.2,
    );
    const legGeo = this.geo(new CylinderGeometry(0.12, 0.18, 1.6, 6));
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? 1 : -1;
      const z = ((i % 3) - 1) * 0.9;
      const leg = new Group();
      leg.position.set(side * 1.3, 1.1, z);
      this.body.add(leg);
      const m = this.mesh(legGeo, hull, leg, side * 0.5, -0.5, 0);
      m.rotation.z = side * 0.9;
      this.legs.push(leg);
    }
  }

  private buildFrost(): void {
    const ice = this.std('#bfefff', { metal: 0.1, rough: 0.15, emissive: '#3fb3ff', ei: 0.35 });
    this.eyeMat = this.mat(glowMaterial('#8ff3ff', 2.8));
    this.weakMat = this.mat(glowMaterial('#5ad8ff', 1.2));
    const main = this.mesh(this.geo(new OctahedronGeometry(1.25, 0)), ice, this.body, 0, 1.4, 0);
    main.scale.set(1, 1.3, 1);
    this.mesh(this.geo(new SphereGeometry(0.22, 8, 6)), this.eyeMat, this.body, -0.35, 1.8, 0.85);
    this.mesh(this.geo(new SphereGeometry(0.22, 8, 6)), this.eyeMat, this.body, 0.35, 1.8, 0.85);
    this.weak = this.mesh(this.geo(new IcosahedronGeometry(0.55, 0)), this.weakMat, this.body, 0, 2.75, 0);
    const shardGeo = this.geo(new OctahedronGeometry(0.4, 0));
    for (let i = 0; i < 6; i++) {
      const s = this.mesh(shardGeo, ice, this.body);
      s.scale.set(0.6, 1.4, 0.6);
      this.orbiters.push(s);
    }
  }

  private buildOverseer(): void {
    const hull = this.std('#2d2f3d', { metal: 0.7 });
    const trim = this.mat(glowMaterial('#ff2d6f', 2.4));
    this.eyeMat = this.mat(glowMaterial('#ff2a4a', 3));
    this.weakMat = this.mat(glowMaterial('#ff8a1f', 1.2));
    this.mesh(this.geo(new CylinderGeometry(2.0, 2.3, 1.0, 10)), hull, this.body, 0, 0.5, 0);
    this.mesh(this.geo(new CylinderGeometry(1.2, 1.6, 1.6, 10)), hull, this.body, 0, 1.8, 0);
    this.mesh(this.geo(new TorusGeometry(2.05, 0.08, 4, 30)), trim, this.body, 0, 1.0, 0).rotation.x =
      Math.PI / 2;
    this.spinner = new Group();
    this.spinner.position.y = 2.2;
    this.body.add(this.spinner);
    this.mesh(this.geo(new TorusGeometry(1.5, 0.15, 6, 24)), hull, this.spinner).rotation.x = Math.PI / 2;
    const em = this.geo(new BoxGeometry(0.4, 0.4, 0.6));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      this.mesh(em, trim, this.spinner, Math.cos(a) * 1.5, 0, Math.sin(a) * 1.5);
    }
    this.mesh(this.geo(new SphereGeometry(0.45, 12, 8)), this.eyeMat, this.body, 0, 2.0, 1.25);
    this.weak = this.mesh(
      this.geo(new SphereGeometry(0.85, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)),
      this.weakMat,
      this.body,
      0,
      2.6,
      0,
    );
  }

  onHit(): void {
    this.flash = 1;
  }

  update(dt: number): void {
    const b = this.boss;
    this.time += dt;
    this.root.position.set(b.pos.x, b.pos.y, b.pos.z);
    this.body.rotation.y = b.yaw;
    const crouch = b.crouch;
    const baseScaleY = 1 - 0.45 * crouch;
    this.body.scale.set(1 + crouch * 0.1, baseScaleY, 1 + crouch * 0.1);

    // Weak point pulses while exposed.
    const pulse = b.exposed ? 2.2 + Math.sin(this.time * 12) * 1.2 : 0.8;
    const base = b.def.type === 'frost' ? '#5ad8ff' : b.def.type === 'overseer' ? '#ff8a1f' : '#ffb43a';
    this.weakMat.color.set(base).multiplyScalar(pulse);
    this.weak.scale.setScalar(b.exposed ? 1.15 : 1);

    // Telegraph: the eye flares while charging an attack; flashes white when hit.
    this.flash = Math.max(0, this.flash - dt * 3);
    const eyeBase = b.def.type === 'frost' ? '#8ff3ff' : '#ff2a4a';
    this.eyeMat.color.set(eyeBase).multiplyScalar(2 + b.charge * 3);
    if (this.flash > 0 || b.mode === 'hurt') {
      const f = Math.sin(this.time * 40) > 0 ? 1 : 0;
      this.body.visible = b.mode !== 'hurt' || f > 0;
    } else this.body.visible = true;

    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i]!;
      leg.rotation.x = Math.sin(this.time * 8 + i * 1.7) * 0.25 * (b.mode === 'fight' ? 1 : 0.2);
    }
    this.orbiters.forEach((s, i) => {
      const a = this.time * (1.2 + b.phase * 0.5) + (i / this.orbiters.length) * Math.PI * 2;
      const r = 2.1 - crouch * 0.4;
      s.position.set(Math.cos(a) * r, 1.5 + Math.sin(a * 2) * 0.4, Math.sin(a) * r);
      s.rotation.y = a;
    });
    if (this.spinner) this.spinner.rotation.y += dt * (0.8 + b.phase * 0.6 + (b.beamsLive ? 1.5 : 0));
    if (b.mode === 'dead') {
      this.body.rotation.z = Math.min(0.6, b.modeTimer * 0.4);
    }

    // Sweep beams.
    for (let i = 0; i < this.beams.length; i++) {
      const mesh = this.beams[i]!;
      const ang = b.beams[i];
      if (ang === undefined || b.mode === 'dead') {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.material = b.beamsLive ? this.beamMat : this.beamWarnMat;
      const L = b.beamLength;
      mesh.scale.set(L, b.beamsLive ? 1 : 0.5, b.beamsLive ? 1 : 0.5);
      // Beam lives in boss-root space; root has no rotation.
      mesh.position.set((Math.cos(ang) * L) / 2, 0.55, (Math.sin(ang) * L) / 2);
      mesh.rotation.set(0, -ang, 0);
    }
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.root.removeFromParent();
  }
}
