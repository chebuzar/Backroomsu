import {
  AdditiveBlending,
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  OctahedronGeometry,
  RingGeometry,
  SphereGeometry,
  TetrahedronGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Material,
} from 'three/webgpu';
import { float, length, mix, sin, time, uv, vec3, smoothstep, color as tslColor } from 'three/tsl';

/** Glowing (bloom-feeding) basic material. */
export function glowMaterial(hex: string, intensity = 2.2, transparent = false): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ color: new Color(hex).multiplyScalar(intensity) });
  if (transparent) {
    m.transparent = true;
    m.depthWrite = false;
    m.blending = AdditiveBlending;
  }
  return m;
}

/**
 * Shared geometries and materials for every dynamic prop and enemy. Created once and
 * reused by all levels (level-specific resources are disposed by LevelView).
 */
export class Library {
  private readonly geos: BufferGeometry[] = [];
  private readonly mats: Material[] = [];

  readonly g = {
    crystal: this.geo(new OctahedronGeometry(0.28, 0)),
    core: this.geo(new IcosahedronGeometry(0.34, 0)),
    coreRing: this.geo(new TorusGeometry(0.55, 0.035, 4, 24)),
    pole: this.geo(new CylinderGeometry(0.07, 0.1, 2.2, 6)),
    poleBase: this.geo(new CylinderGeometry(0.45, 0.6, 0.25, 8)),
    beacon: this.geo(new OctahedronGeometry(0.22, 0)),
    beam: this.geo(new CylinderGeometry(0.12, 0.12, 1, 8, 1, true)),
    portalRing: this.geo(new TorusGeometry(1.35, 0.14, 6, 32)),
    portalDisc: this.geo(new CircleGeometry(1.3, 32)),
    portalBase: this.geo(new CylinderGeometry(1.7, 2.0, 0.3, 10)),
    droneBody: this.geo(new OctahedronGeometry(0.45, 0)),
    droneRing: this.geo(new TorusGeometry(0.62, 0.05, 4, 16)),
    eye: this.geo(new SphereGeometry(0.13, 8, 6)),
    turretBase: this.geo(new CylinderGeometry(0.55, 0.7, 0.5, 8)),
    turretHead: this.geo(new DodecahedronGeometry(0.45, 0)),
    barrel: this.geo(new CylinderGeometry(0.09, 0.12, 0.7, 6)),
    hopper: this.geo(new IcosahedronGeometry(0.55, 1)),
    pupil: this.geo(new SphereGeometry(0.07, 6, 4)),
    eyeWhite: this.geo(new SphereGeometry(0.14, 8, 6)),
    spikerCore: this.geo(new DodecahedronGeometry(0.45, 0)),
    spike: this.geo(new ConeGeometry(0.12, 0.42, 4)),
    laser: this.geo(new CylinderGeometry(0.06, 0.06, 1, 6, 1, true)),
    laserPost: this.geo(new BoxGeometry(0.3, 0.3, 0.3)),
    hazardSpike: this.geo(new ConeGeometry(0.16, 0.5, 4)),
    plate: this.geo(new BoxGeometry(1, 0.1, 1)),
    bolt: this.geo(new IcosahedronGeometry(0.22, 0)),
    shard: this.geo(new TetrahedronGeometry(0.3, 0)),
    shockwave: this.geo(new TorusGeometry(1, 0.12, 4, 48)),
    marker: this.geo(new RingGeometry(0.8, 1.3, 24)),
    rock: this.geo(new DodecahedronGeometry(0.6, 0)),
    shadow: this.geo(new CircleGeometry(0.42, 16)),
    unitBox: this.geo(new BoxGeometry(1, 1, 1)),
    // decor
    decoRock: this.geo(new DodecahedronGeometry(0.7, 0)),
    antennaMast: this.geo(new CylinderGeometry(0.05, 0.08, 3, 5)),
    dish: this.geo(new SphereGeometry(0.8, 10, 4, 0, Math.PI * 2, 0, Math.PI * 0.35)),
    crystalSpike: this.geo(new ConeGeometry(0.25, 1.4, 5)),
    pipe: this.geo(new CylinderGeometry(0.25, 0.25, 4, 8)),
    tank: this.geo(new CylinderGeometry(0.8, 0.8, 2.2, 10)),
    lampPost: this.geo(new CylinderGeometry(0.06, 0.06, 2.4, 5)),
    lampHead: this.geo(new IcosahedronGeometry(0.18, 0)),
  };

  readonly m = {
    crystal: this.mat(glowMaterial('#2fe8ff', 1.35)),
    crystalGhost: this.mat(glowMaterial('#4ff7ff', 0.6, true)),
    core: this.mat(glowMaterial('#ffb43a', 2.6)),
    coreGhost: this.mat(glowMaterial('#ffb43a', 0.5, true)),
    coreRing: this.mat(glowMaterial('#ffe08a', 1.8)),
    metal: this.mat(
      new MeshStandardNodeMaterial({ color: '#5c6375', roughness: 0.45, metalness: 0.6, flatShading: true }),
    ),
    darkMetal: this.mat(
      new MeshStandardNodeMaterial({ color: '#2a2d3a', roughness: 0.5, metalness: 0.5, flatShading: true }),
    ),
    white: this.mat(new MeshStandardNodeMaterial({ color: '#f2f4ff', roughness: 0.6, flatShading: true })),
    black: this.mat(new MeshBasicNodeMaterial({ color: '#05050a' })),
    red: this.mat(glowMaterial('#ff2a4a', 2.4)),
    redDim: this.mat(glowMaterial('#ff2a4a', 0.6)),
    green: this.mat(glowMaterial('#3dff8f', 2.4)),
    cyan: this.mat(glowMaterial('#3ff0ff', 2.2)),
    orange: this.mat(glowMaterial('#ff8a1f', 2.4)),
    magenta: this.mat(glowMaterial('#ff4fd8', 2.4)),
    hopper: this.mat(
      new MeshStandardNodeMaterial({
        color: '#7dff5a',
        roughness: 0.35,
        flatShading: true,
        emissive: new Color('#2a8a10'),
        emissiveIntensity: 0.6,
      }),
    ),
    spiker: this.mat(
      new MeshStandardNodeMaterial({
        color: '#ff3d7f',
        roughness: 0.4,
        flatShading: true,
        emissive: new Color('#7a0030'),
        emissiveIntensity: 0.8,
      }),
    ),
    spikeMetal: this.mat(
      new MeshStandardNodeMaterial({ color: '#c9cbe0', roughness: 0.3, metalness: 0.8, flatShading: true }),
    ),
    laser: this.mat(glowMaterial('#ff2a4a', 3, true)),
    laserWarn: this.mat(glowMaterial('#ff2a4a', 0.7, true)),
    beam: this.mat(glowMaterial('#3dff8f', 0.22, true)),
    electric: this.mat(glowMaterial('#8fd8ff', 2.6, true)),
    electricOff: this.mat(new MeshStandardNodeMaterial({ color: '#1f2a3a', roughness: 0.4, metalness: 0.6 })),
    bolt: this.mat(glowMaterial('#ff4fd8', 3)),
    shard: this.mat(glowMaterial('#9ff4ff', 2.6)),
    shockwave: this.mat(glowMaterial('#ffa53a', 2.4, true)),
    marker: this.mat(glowMaterial('#ff3a3a', 1.6, true)),
    rock: this.mat(new MeshStandardNodeMaterial({ color: '#6b5f7a', roughness: 0.9, flatShading: true })),
    shadow: this.mat(
      new MeshBasicNodeMaterial({ color: '#000000', transparent: true, opacity: 0.45, depthWrite: false }),
    ),
    portal: this.mat(this.portalMaterial()),
    portalRing: this.mat(glowMaterial('#b07bff', 2.6)),
    portalLocked: this.mat(glowMaterial('#5a5a7a', 0.8)),
    lamp: this.mat(glowMaterial('#fff2c4', 2.2)),
    pipe: this.mat(
      new MeshStandardNodeMaterial({ color: '#8a6a4a', roughness: 0.5, metalness: 0.7, flatShading: true }),
    ),
  };

  private geo<T extends BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  private mat<T extends Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  /** Animated swirling portal surface (TSL). */
  private portalMaterial(): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial({ transparent: true, side: DoubleSide, depthWrite: false });
    const d = length(uv().sub(0.5)).mul(2);
    const rings = sin(d.mul(18).sub(time.mul(5)))
      .mul(0.5)
      .add(0.5);
    const a = vec3(0.45, 0.2, 1.2);
    const b = vec3(0.1, 1.4, 1.6);
    const col = mix(a, b, rings).mul(float(1.6).sub(d));
    m.colorNode = col;
    m.opacityNode = smoothstep(1.0, 0.6, d).mul(0.9);
    return m;
  }

  /** Conveyor belt surface with stripes scrolling at `speed` m/s along +V. */
  conveyorMaterial(speed: number, lengthM: number, base: string, stripe: string): MeshStandardNodeMaterial {
    const m = new MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0.3 });
    const period = 0.8;
    const v = uv()
      .y.mul(lengthM / period)
      .sub(time.mul(speed / period));
    const s = smoothstep(0.45, 0.55, v.fract());
    m.colorNode = mix(tslColor(new Color(base)), tslColor(new Color(stripe)), s);
    m.emissiveNode = tslColor(new Color(stripe)).mul(s.mul(0.35));
    // Owned (and disposed) by the LevelView that requested it.
    return m;
  }

  // --- Factories ---------------------------------------------------------------
  mesh(g: BufferGeometry, m: Material, parent?: Group): Mesh {
    const mesh = new Mesh(g, m);
    mesh.castShadow = true;
    parent?.add(mesh);
    return mesh;
  }

  drone(): Group {
    const grp = new Group();
    const body = this.mesh(this.g.droneBody, this.m.darkMetal, grp);
    body.scale.set(1, 0.7, 1);
    const ring = this.mesh(this.g.droneRing, this.m.red, grp);
    ring.rotation.x = Math.PI / 2;
    ring.name = 'ring';
    const eye = this.mesh(this.g.eye, this.m.red, grp);
    eye.position.set(0, 0, 0.36);
    return grp;
  }

  turret(): Group {
    const grp = new Group();
    this.mesh(this.g.turretBase, this.m.metal, grp).position.y = 0.25;
    const head = new Group();
    head.name = 'head';
    head.position.y = 0.85;
    grp.add(head);
    this.mesh(this.g.turretHead, this.m.darkMetal, head);
    const barrel = this.mesh(this.g.barrel, this.m.metal, head);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 0.45;
    const eye = this.mesh(this.g.eye, this.m.magenta, head);
    eye.position.set(0, 0.12, 0.32);
    eye.name = 'eye';
    return grp;
  }

  hopper(): Group {
    const grp = new Group();
    const body = new Group();
    body.name = 'body';
    grp.add(body);
    const blob = this.mesh(this.g.hopper, this.m.hopper, body);
    blob.scale.set(1, 0.8, 1);
    for (const x of [-0.2, 0.2]) {
      const w = this.mesh(this.g.eyeWhite, this.m.white, body);
      w.position.set(x, 0.22, 0.42);
      const p = this.mesh(this.g.pupil, this.m.black, body);
      p.position.set(x, 0.22, 0.54);
    }
    const ant = this.mesh(this.g.beacon, this.m.green, body);
    ant.position.set(0, 0.62, 0);
    ant.scale.setScalar(0.5);
    return grp;
  }

  spiker(): Group {
    const grp = new Group();
    const spin = new Group();
    spin.name = 'spin';
    grp.add(spin);
    this.mesh(this.g.spikerCore, this.m.spiker, spin);
    const dirs = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
      [0.7, 0.7, 0],
      [-0.7, 0.7, 0],
      [0, 0.7, 0.7],
      [0, 0.7, -0.7],
    ];
    for (const d of dirs) {
      const s = this.mesh(this.g.spike, this.m.spikeMetal, spin);
      s.position.set(d[0]! * 0.48, d[1]! * 0.48, d[2]! * 0.48);
      s.lookAt(d[0]! * 2, d[1]! * 2, d[2]! * 2);
      s.rotateX(Math.PI / 2);
    }
    return grp;
  }

  checkpoint(): Group {
    const grp = new Group();
    this.mesh(this.g.poleBase, this.m.metal, grp).position.y = 0.12;
    this.mesh(this.g.pole, this.m.metal, grp).position.y = 1.2;
    const beacon = this.mesh(this.g.beacon, this.m.redDim, grp);
    beacon.position.y = 2.45;
    beacon.name = 'beacon';
    const beam = new Mesh(this.g.beam, this.m.beam);
    beam.scale.set(1, 5, 1);
    beam.position.y = 5.2;
    beam.visible = false;
    beam.name = 'beam';
    grp.add(beam);
    return grp;
  }

  portal(): Group {
    const grp = new Group();
    this.mesh(this.g.portalBase, this.m.metal, grp).position.y = 0.15;
    const ring = this.mesh(this.g.portalRing, this.m.portalRing, grp);
    ring.position.y = 1.75;
    ring.name = 'ring';
    const disc = new Mesh(this.g.portalDisc, this.m.portal);
    disc.position.y = 1.75;
    disc.name = 'disc';
    grp.add(disc);
    return grp;
  }

  core(ghost: boolean): Group {
    const grp = new Group();
    const c = this.mesh(this.g.core, ghost ? this.m.coreGhost : this.m.core, grp);
    c.name = 'core';
    for (let i = 0; i < 2; i++) {
      const r = this.mesh(this.g.coreRing, ghost ? this.m.coreGhost : this.m.coreRing, grp);
      r.name = `ring${i}`;
    }
    return grp;
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
