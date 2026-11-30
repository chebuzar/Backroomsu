import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Material,
} from 'three/webgpu';
import { clamp, damp, dampAngle } from '../core/math';
import type { Skin } from '../shop/skins';

export interface RobotPose {
  /** Horizontal speed (m/s). */
  speed: number;
  grounded: boolean;
  vy: number;
  dashing: boolean;
  facing: number;
  /** 0..1 landing squash impulse. */
  land: number;
  hurtBlink: boolean;
}

/**
 * Procedural low-poly astronaut robot (~1.4 m). The feet are at the group origin.
 * Built from a handful of shared primitives so the whole hero costs ~14 draw calls.
 */
export class Robot {
  readonly root = new Group();
  /** Rotates to the facing direction; squash/stretch applied here. */
  private readonly body = new Group();
  private readonly torso = new Group();
  private readonly head = new Group();
  private readonly armL = new Group();
  private readonly armR = new Group();
  private readonly legL = new Group();
  private readonly legR = new Group();
  private readonly helmetExtra = new Group();
  private readonly thrusters: Mesh[] = [];
  private readonly geos: BufferGeometry[] = [];
  private readonly helmetGeos: BufferGeometry[] = [];
  private readonly mats: Material[] = [];
  private bodyMat!: MeshStandardNodeMaterial;
  private accentMat!: MeshStandardNodeMaterial;
  private visorMat!: MeshStandardNodeMaterial;
  private glowMat!: MeshBasicNodeMaterial;
  private skin: Skin;
  private phase = 0;
  private squash = 1;
  private lean = 0;
  private yaw = 0;
  private thrust = 0;
  private time = 0;

  constructor(skin: Skin) {
    this.skin = skin;
    this.createMaterials();
    this.build();
    this.applySkin(skin);
    this.root.add(this.body);
  }

  private geo<T extends BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  private createMaterials(): void {
    this.bodyMat = new MeshStandardNodeMaterial({ roughness: 0.45, metalness: 0.1, flatShading: true });
    this.accentMat = new MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0.3, flatShading: true });
    this.visorMat = new MeshStandardNodeMaterial({ roughness: 0.15, metalness: 0.6, flatShading: true });
    this.glowMat = new MeshBasicNodeMaterial();
    this.mats.push(this.bodyMat, this.accentMat, this.visorMat, this.glowMat);
  }

  private mesh(g: BufferGeometry, m: Material, parent: Group, x = 0, y = 0, z = 0): Mesh {
    const mesh = new Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private build(): void {
    const b = this.body;
    b.add(this.torso);
    this.torso.position.y = 0.62;

    // Torso + belt.
    this.mesh(this.geo(new CylinderGeometry(0.25, 0.29, 0.42, 8)), this.bodyMat, this.torso, 0, 0.05, 0);
    this.mesh(this.geo(new CylinderGeometry(0.3, 0.3, 0.08, 8)), this.accentMat, this.torso, 0, -0.17, 0);
    // Chest light.
    this.mesh(this.geo(new BoxGeometry(0.16, 0.1, 0.05)), this.glowMat, this.torso, 0, 0.08, 0.27);
    // Backpack with thrusters.
    this.mesh(this.geo(new BoxGeometry(0.36, 0.34, 0.18)), this.accentMat, this.torso, 0, 0.06, -0.3);
    const nozzle = this.geo(new CylinderGeometry(0.06, 0.08, 0.1, 6));
    const flame = this.geo(new ConeGeometry(0.07, 0.35, 6));
    for (const x of [-0.1, 0.1]) {
      this.mesh(nozzle, this.bodyMat, this.torso, x, -0.15, -0.32);
      const f = this.mesh(flame, this.glowMat, this.torso, x, -0.32, -0.32);
      f.rotation.x = Math.PI;
      f.castShadow = false;
      this.thrusters.push(f);
    }

    // Head: low-poly helmet with a glossy visor and a glowing rim.
    this.torso.add(this.head);
    this.head.position.y = 0.48;
    this.mesh(this.geo(new IcosahedronGeometry(0.34, 1)), this.bodyMat, this.head, 0, 0.0, 0);
    const visor = this.mesh(
      this.geo(
        new SphereGeometry(0.3, 10, 6, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.28, Math.PI * 0.42),
      ),
      this.visorMat,
      this.head,
      0,
      0.0,
      0.05,
    );
    visor.scale.set(1, 1, 1.02);
    const rim = this.mesh(
      this.geo(new TorusGeometry(0.24, 0.02, 4, 14, Math.PI)),
      this.glowMat,
      this.head,
      0,
      -0.06,
      0.17,
    );
    rim.rotation.set(Math.PI * 0.05, 0, Math.PI);
    rim.castShadow = false;
    this.head.add(this.helmetExtra);

    // Arms.
    const armGeo = this.geo(new CapsuleGeometry(0.075, 0.24, 2, 6));
    const handGeo = this.geo(new IcosahedronGeometry(0.09, 0));
    for (const [arm, x] of [
      [this.armL, 0.34],
      [this.armR, -0.34],
    ] as const) {
      this.torso.add(arm);
      arm.position.set(x, 0.18, 0);
      this.mesh(armGeo, this.bodyMat, arm, 0, -0.17, 0);
      this.mesh(handGeo, this.accentMat, arm, 0, -0.36, 0);
    }

    // Legs with chunky boots.
    const legGeo = this.geo(new CapsuleGeometry(0.085, 0.2, 2, 6));
    const bootGeo = this.geo(new BoxGeometry(0.17, 0.12, 0.26));
    for (const [leg, x] of [
      [this.legL, 0.13],
      [this.legR, -0.13],
    ] as const) {
      b.add(leg);
      leg.position.set(x, 0.42, 0);
      this.mesh(legGeo, this.bodyMat, leg, 0, -0.15, 0);
      this.mesh(bootGeo, this.accentMat, leg, 0, -0.36, 0.03);
    }
  }

  /** Rebuilds the helmet decoration and recolours materials. */
  applySkin(skin: Skin): void {
    this.skin = skin;
    this.bodyMat.color.set(skin.body);
    this.bodyMat.metalness = skin.metalness ?? 0.1;
    this.bodyMat.roughness = skin.metalness ? 0.25 : 0.45;
    this.bodyMat.transparent = !!skin.ghost;
    this.bodyMat.opacity = skin.ghost ? 0.55 : 1;
    // Metallic skins get a faint self-glow: there is no environment map to reflect.
    this.bodyMat.emissive.set(skin.ghost ? skin.glow : skin.metalness ? skin.body : '#000000');
    this.bodyMat.emissiveIntensity = skin.ghost ? 0.35 : skin.metalness ? 0.22 : 0;
    this.bodyMat.needsUpdate = true;
    this.accentMat.color.set(skin.accent);
    this.accentMat.emissive.set(skin.id === 'lava' ? skin.accent : '#000000');
    this.accentMat.emissiveIntensity = skin.id === 'lava' ? 0.8 : 0;
    this.visorMat.color.set(skin.visor);
    this.visorMat.emissive.set(skin.glow);
    this.visorMat.emissiveIntensity = 0.12;
    this.glowMat.color.set(skin.glow).multiplyScalar(2.2);

    for (const c of [...this.helmetExtra.children]) this.helmetExtra.remove(c);
    for (const g of this.helmetGeos) g.dispose();
    this.helmetGeos.length = 0;
    const add = (g: BufferGeometry, m: Material, x: number, y: number, z: number, rx = 0, rz = 0) => {
      this.helmetGeos.push(g);
      const mesh = this.mesh(g, m, this.helmetExtra, x, y, z);
      mesh.rotation.set(rx, 0, rz);
      return mesh;
    };
    switch (skin.helmet) {
      case 'antenna':
        add(new CylinderGeometry(0.015, 0.015, 0.22, 4), this.accentMat, 0.12, 0.38, -0.05, 0, -0.2);
        add(new IcosahedronGeometry(0.05, 0), this.glowMat, 0.145, 0.5, -0.05);
        break;
      case 'horns':
        add(new ConeGeometry(0.06, 0.22, 5), this.accentMat, 0.2, 0.3, 0, 0, -0.6);
        add(new ConeGeometry(0.06, 0.22, 5), this.accentMat, -0.2, 0.3, 0, 0, 0.6);
        break;
      case 'crown':
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          add(new ConeGeometry(0.045, 0.14, 4), this.glowMat, Math.sin(a) * 0.16, 0.36, Math.cos(a) * 0.16);
        }
        break;
      case 'ears':
        add(new CylinderGeometry(0.1, 0.1, 0.06, 8), this.accentMat, 0.33, 0.02, 0, 0, Math.PI / 2);
        add(new CylinderGeometry(0.1, 0.1, 0.06, 8), this.accentMat, -0.33, 0.02, 0, 0, Math.PI / 2);
        add(new ConeGeometry(0.07, 0.2, 4), this.accentMat, 0.18, 0.34, 0, 0, -0.35);
        add(new ConeGeometry(0.07, 0.2, 4), this.accentMat, -0.18, 0.34, 0, 0, 0.35);
        break;
      case 'fin':
        add(new BoxGeometry(0.04, 0.16, 0.42), this.glowMat, 0, 0.36, -0.04);
        break;
      case 'halo': {
        const h = add(new TorusGeometry(0.2, 0.025, 4, 16), this.glowMat, 0, 0.48, 0, Math.PI / 2);
        h.castShadow = false;
        break;
      }
    }
  }

  get trailColor(): string {
    return this.rainbowColor() ?? this.skin.trail;
  }

  private rainbowColor(): string | null {
    if (!this.skin.rainbow) return null;
    return `#${new Color().setHSL((this.time * 0.25) % 1, 1, 0.6).getHexString()}`;
  }

  update(dt: number, pose: RobotPose): void {
    this.time += dt;
    const rainbow = this.rainbowColor();
    if (rainbow) {
      this.glowMat.color.set(rainbow).multiplyScalar(2.2);
      this.visorMat.emissive.set(rainbow);
    }

    this.yaw = dampAngle(this.yaw, pose.facing, 18, dt);
    this.body.rotation.y = this.yaw;
    const run = clamp(pose.speed / 7.6, 0, 1.2);

    // Walk cycle phase advances with ground speed.
    if (pose.grounded) this.phase += dt * (4 + pose.speed * 1.6);
    const swing = pose.grounded ? Math.sin(this.phase) * 0.9 * run : 0;
    const bob = pose.grounded ? Math.abs(Math.sin(this.phase)) * 0.05 * run : 0;

    let legX = swing;
    let armX = -swing * 0.8;
    let armZ = 0.12;
    let targetLean = run * 0.18;
    if (!pose.grounded) {
      // Airborne pose: tuck legs when rising, spread arms when falling.
      const rising = pose.vy > 0;
      legX = rising ? -0.5 : 0.25;
      armX = rising ? -2.4 : -0.6;
      armZ = rising ? 0.3 : 0.9;
      targetLean = rising ? -0.05 : 0.1;
    }
    if (pose.dashing) {
      targetLean = 0.75;
      armX = 1.1;
      armZ = 0.35;
      legX = 0.6;
    }
    this.lean = damp(this.lean, targetLean, 12, dt);

    this.legL.rotation.x = damp(this.legL.rotation.x, legX, 16, dt);
    this.legR.rotation.x = damp(this.legR.rotation.x, pose.grounded ? -swing : legX * 0.6, 16, dt);
    this.armL.rotation.x = damp(this.armL.rotation.x, armX, 14, dt);
    this.armR.rotation.x = damp(this.armR.rotation.x, pose.grounded ? -armX : armX, 14, dt);
    this.armL.rotation.z = damp(this.armL.rotation.z, armZ, 14, dt);
    this.armR.rotation.z = damp(this.armR.rotation.z, -armZ, 14, dt);
    this.torso.rotation.x = this.lean;
    this.head.rotation.x =
      -this.lean * 0.5 + (pose.grounded && run < 0.1 ? Math.sin(this.time * 2) * 0.04 : 0);

    // Squash & stretch.
    let targetSquash = 1;
    if (!pose.grounded) targetSquash = 1 + clamp(pose.vy * 0.012, -0.08, 0.12);
    if (pose.land > 0) targetSquash = 1 - pose.land * 0.28;
    this.squash = damp(this.squash, targetSquash, 22, dt);
    const sxz = 1 / Math.sqrt(this.squash);
    this.body.scale.set(sxz, this.squash, sxz);
    this.body.position.y = bob;

    // Thruster flames while airborne / dashing.
    const thrustTarget = pose.dashing ? 1.6 : !pose.grounded && pose.vy > 2 ? 1 : 0.0;
    this.thrust = damp(this.thrust, thrustTarget, 14, dt);
    for (const f of this.thrusters) {
      const flicker = 0.85 + Math.sin(this.time * 60 + f.position.x * 50) * 0.15;
      f.scale.set(1, Math.max(0.001, this.thrust * flicker), 1);
      f.visible = this.thrust > 0.05;
    }

    this.root.visible = !pose.hurtBlink;
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const g of this.helmetGeos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.root.removeFromParent();
  }
}
