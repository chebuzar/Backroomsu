import {
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardNodeMaterial,
  Quaternion,
  Vector3,
  type PerspectiveCamera,
  type Scene,
} from 'three/webgpu';
import { Sky } from './sky';
import { THEMES } from './themes';
import { Robot } from './robot';
import type { Library } from './library';
import type { Skin } from '../shop/skins';
import { damp, rng } from '../core/math';

/** The animated 3D backdrop behind the menus: Pip standing on a tiny planet. */
export class MenuScene {
  readonly root = new Group();
  private readonly sky: Sky;
  private readonly robot: Robot;
  private readonly planet: Mesh;
  private readonly crystals: InstancedMesh;
  private readonly geo = new IcosahedronGeometry(3, 1);
  private readonly mat: MeshStandardNodeMaterial;
  private time = 0;
  private view: 'menu' | 'shop' | 'map' = 'menu';
  private camAngle = 0;
  private camDist = 9;
  private camHeight = 2.2;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly p = new Vector3();

  constructor(lib: Library, skin: Skin) {
    const theme = THEMES.moon;
    this.sky = new Sky(theme, 7);
    this.root.add(this.sky.group);
    this.root.add(new HemisphereLight(theme.hemiSky, theme.hemiGround, 1.6));
    const sun = new DirectionalLight(theme.sun, 2.6);
    sun.position.set(6, 10, 8);
    this.root.add(sun);

    // Jitter the icosphere vertices for a craggy low-poly planetoid.
    const pos = this.geo.getAttribute('position');
    const r = rng(3);
    const v = new Vector3();
    const cache = new Map<string, number>();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
      let k = cache.get(key);
      if (k === undefined) {
        k = 0.9 + r() * 0.18;
        cache.set(key, k);
      }
      v.multiplyScalar(k);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    this.geo.computeVertexNormals();
    this.mat = new MeshStandardNodeMaterial({
      color: '#8c90b8',
      flatShading: true,
      roughness: 0.9,
      emissive: new Color('#1a1440'),
      emissiveIntensity: 0.4,
    });
    this.planet = new Mesh(this.geo, this.mat);
    this.planet.position.y = -3;
    this.root.add(this.planet);

    this.robot = new Robot(skin);
    this.robot.root.position.set(0, -0.02, 0);
    this.root.add(this.robot.root);

    this.crystals = new InstancedMesh(lib.g.crystal, lib.m.crystal, 10);
    this.root.add(this.crystals);
  }

  attach(scene: Scene): void {
    scene.add(this.root);
  }

  setSkin(skin: Skin): void {
    this.robot.applySkin(skin);
  }

  setView(v: 'menu' | 'shop' | 'map'): void {
    this.view = v;
  }

  update(dt: number, camera: PerspectiveCamera): void {
    this.time += dt;
    const t = this.time;
    this.planet.rotation.y = t * 0.08;
    this.robot.update(dt, {
      speed: 0,
      grounded: true,
      vy: 0,
      dashing: false,
      // Face the camera in the shop (to show off the skin), look around elsewhere.
      facing:
        this.view === 'shop'
          ? 0.5 + Math.sin(this.camAngle) * 0.35 + Math.sin(t * 0.6) * 0.35
          : Math.sin(t * 0.4) * 0.5 + 0.6,
      land: 0,
      hurtBlink: false,
    });
    for (let i = 0; i < 10; i++) {
      const a = t * 0.5 + (i / 10) * Math.PI * 2;
      this.p.set(Math.cos(a) * 4.2, 0.8 + Math.sin(a * 2 + i) * 0.6, Math.sin(a) * 4.2 - 1);
      this.q.setFromAxisAngle(new Vector3(0, 1, 0), t * 2 + i);
      this.s.set(0.6, 0.8, 0.6);
      this.m.compose(this.p, this.q, this.s);
      this.crystals.setMatrixAt(i, this.m);
    }
    this.crystals.instanceMatrix.needsUpdate = true;
    this.crystals.visible = this.view !== 'shop';

    const targetDist = this.view === 'shop' ? 4.2 : this.view === 'map' ? 13 : 8;
    const targetHeight = this.view === 'shop' ? 1.2 : this.view === 'map' ? 5 : 1.8;
    this.camDist = damp(this.camDist, targetDist, 3, dt);
    this.camHeight = damp(this.camHeight, targetHeight, 3, dt);
    this.camAngle += dt * (this.view === 'shop' ? 0.05 : 0.1);
    const a = 0.5 + Math.sin(this.camAngle) * 0.35;
    camera.position.set(Math.sin(a) * this.camDist, this.camHeight, Math.cos(a) * this.camDist);
    // Keep the hero right of centre: the menu text / shop grid sit on the left.
    const side = this.view === 'menu' ? 3.4 : this.view === 'shop' ? 2.6 : 0;
    const look = new Vector3(-Math.cos(a) * side, this.view === 'map' ? 0.8 : 1.2, Math.sin(a) * side);
    camera.lookAt(look);
    this.sky.update(dt, camera.position.x, camera.position.y, camera.position.z);
  }

  dispose(): void {
    this.robot.dispose();
    this.sky.dispose();
    this.geo.dispose();
    this.mat.dispose();
    this.crystals.dispose();
    this.root.removeFromParent();
  }
}
