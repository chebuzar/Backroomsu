import {
  BackSide,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  RingGeometry,
  SRGBColorSpace,
  SphereGeometry,
  type BufferGeometry,
  type Material,
} from 'three/webgpu';
import { rng } from '../core/math';
import type { Theme } from './themes';

/** Paints an equirectangular starfield + nebula into a canvas (done once per theme). */
function paintSky(theme: Theme, seed: number, w = 2048, h = 1024): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, theme.skyTop);
  grad.addColorStop(0.48, theme.skyHorizon);
  grad.addColorStop(0.56, theme.skyHorizon);
  grad.addColorStop(1, theme.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const rand = rng(seed);
  // Nebula clouds: many soft radial gradients with additive blending.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) {
    const col = new Color(theme.nebula[i % theme.nebula.length]!);
    const x = rand() * w;
    const y = h * (0.2 + rand() * 0.55);
    const r = 60 + rand() * 260;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.05 + rand() * 0.08;
    g.addColorStop(0, `rgba(${(col.r * 255) | 0},${(col.g * 255) | 0},${(col.b * 255) | 0},${a})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    // Wrap around horizontally so the seam is invisible.
    for (const dx of [-w, 0, w]) {
      ctx.beginPath();
      ctx.ellipse(x + dx, y, r * 1.6, r * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Stars.
  for (let i = 0; i < 2600; i++) {
    const x = rand() * w;
    // Keep density uniform on the sphere (fewer near the poles of the texture).
    const v = Math.acos(1 - 2 * rand()) / Math.PI;
    const y = v * h;
    const big = rand() > 0.985;
    const s = big ? 1.6 + rand() * 1.4 : 0.5 + rand() * 0.9;
    const b = 0.4 + rand() * 0.6;
    const tint = rand();
    const c = tint > 0.8 ? '200,220,255' : tint > 0.65 ? '255,225,200' : '255,255,255';
    ctx.fillStyle = `rgba(${c},${b})`;
    ctx.beginPath();
    ctx.arc(x, y, s, 0, Math.PI * 2);
    ctx.fill();
    if (big) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, s * 6);
      g.addColorStop(0, `rgba(${c},0.35)`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - s * 6, y - s * 6, s * 12, s * 12);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  return canvas;
}

/** Sky dome + distant planets. Everything here ignores fog. */
export class Sky {
  readonly group = new Group();
  private readonly geos: BufferGeometry[] = [];
  private readonly mats: Material[] = [];
  private readonly texture: CanvasTexture;
  private readonly planets: Mesh[] = [];

  constructor(theme: Theme, seed: number) {
    this.texture = new CanvasTexture(paintSky(theme, seed));
    this.texture.colorSpace = SRGBColorSpace;
    const domeGeo = new SphereGeometry(900, 48, 24);
    const domeMat = new MeshBasicNodeMaterial({
      map: this.texture,
      side: BackSide,
      fog: false,
      depthWrite: false,
    });
    const dome = new Mesh(domeGeo, domeMat);
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    this.group.add(dome);
    this.geos.push(domeGeo);
    this.mats.push(domeMat);

    for (const pl of theme.planet) {
      const g = new IcosahedronGeometry(pl.size, 2);
      const m = new MeshStandardNodeMaterial({
        color: pl.color,
        flatShading: true,
        roughness: 0.9,
        emissive: new Color(pl.color),
        emissiveIntensity: 0.25,
        fog: false,
      });
      const mesh = new Mesh(g, m);
      mesh.position.set(...pl.pos);
      this.group.add(mesh);
      this.planets.push(mesh);
      this.geos.push(g);
      this.mats.push(m);
      if (pl.ring) {
        const rg = new RingGeometry(pl.size * 1.35, pl.size * 2.1, 48, 1);
        const rm = new MeshBasicNodeMaterial({
          color: new Color(pl.ring).multiplyScalar(0.8),
          side: DoubleSide,
          transparent: true,
          opacity: 0.5,
          fog: false,
          depthWrite: false,
        });
        const ring = new Mesh(rg, rm);
        ring.rotation.set(Math.PI / 2.3, 0.3, 0.2);
        mesh.add(ring);
        this.geos.push(rg);
        this.mats.push(rm);
      }
    }
  }

  /** Keeps the sky centred on the camera so it never gets closer. */
  update(dt: number, camX: number, camY: number, camZ: number): void {
    this.group.position.set(camX, camY * 0.3, camZ);
    for (const p of this.planets) p.rotation.y += dt * 0.02;
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.texture.dispose();
    this.group.removeFromParent();
  }
}
