import {
  AdditiveBlending,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  OctahedronGeometry,
  Quaternion,
  Vector3,
} from 'three/webgpu';

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  drag: number;
  r: number;
  g: number;
  b: number;
  spin: number;
}

export interface BurstOptions {
  count: number;
  color: string;
  speed?: number;
  /** Upward bias added to every particle. */
  up?: number;
  life?: number;
  size?: number;
  gravity?: number;
  drag?: number;
  spread?: number;
}

/**
 * Pooled particle system: one InstancedMesh of tiny low-poly octahedra with additive
 * blending, so every spark, star and dust mote is a single draw call.
 */
export class Particles {
  readonly mesh: InstancedMesh;
  private readonly pool: Particle[] = [];
  private readonly alive: Particle[] = [];
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly p = new Vector3();
  private readonly c = new Color();
  private readonly axis = new Vector3(0.3, 1, 0.2).normalize();
  private time = 0;
  /** Quality multiplier for spawn counts (0..1). */
  density = 1;

  constructor(private readonly capacity = 700) {
    const geo = new OctahedronGeometry(0.5, 0);
    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.mesh = new InstancedMesh(geo, mat, capacity);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    for (let i = 0; i < capacity; i++) {
      this.pool.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 0.1,
        gravity: 0,
        drag: 0,
        r: 1,
        g: 1,
        b: 1,
        spin: 0,
      });
    }
  }

  private spawn(): Particle | null {
    const p = this.pool.pop();
    if (!p) return null;
    this.alive.push(p);
    return p;
  }

  burst(x: number, y: number, z: number, o: BurstOptions): void {
    const n = Math.max(1, Math.round(o.count * this.density));
    this.c.set(o.color);
    const speed = o.speed ?? 4;
    for (let i = 0; i < n; i++) {
      const p = this.spawn();
      if (!p) return;
      // Random direction on a sphere.
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const sp = speed * (0.4 + Math.random() * 0.6);
      const spread = o.spread ?? 0;
      p.x = x + (Math.random() - 0.5) * spread;
      p.y = y + (Math.random() - 0.5) * spread;
      p.z = z + (Math.random() - 0.5) * spread;
      p.vx = r * Math.cos(th) * sp;
      p.vy = u * sp + (o.up ?? 0);
      p.vz = r * Math.sin(th) * sp;
      p.maxLife = p.life = (o.life ?? 0.7) * (0.6 + Math.random() * 0.6);
      p.size = (o.size ?? 0.14) * (0.6 + Math.random() * 0.8);
      p.gravity = o.gravity ?? 6;
      p.drag = o.drag ?? 1.5;
      p.r = this.c.r;
      p.g = this.c.g;
      p.b = this.c.b;
      p.spin = (Math.random() - 0.5) * 12;
    }
  }

  /** Single trail particle (dash trail, thrusters). */
  emit(x: number, y: number, z: number, color: string, size = 0.12, life = 0.4, vy = 0): void {
    if (Math.random() > this.density) return;
    const p = this.spawn();
    if (!p) return;
    this.c.set(color);
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = (Math.random() - 0.5) * 0.6;
    p.vy = vy + (Math.random() - 0.5) * 0.6;
    p.vz = (Math.random() - 0.5) * 0.6;
    p.maxLife = p.life = life;
    p.size = size;
    p.gravity = 0;
    p.drag = 2;
    p.r = this.c.r;
    p.g = this.c.g;
    p.b = this.c.b;
    p.spin = (Math.random() - 0.5) * 8;
  }

  update(dt: number): void {
    this.time += dt;
    let n = 0;
    const colors = this.mesh.instanceColor!;
    for (let i = this.alive.length - 1; i >= 0; i--) {
      const p = this.alive[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.alive[i] = this.alive[this.alive.length - 1]!;
        this.alive.pop();
        this.pool.push(p);
        continue;
      }
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.vy = p.vy * drag - p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = p.life / p.maxLife;
      const size = p.size * (t < 0.3 ? t / 0.3 : 1);
      this.q.setFromAxisAngle(this.axis, this.time * p.spin);
      this.s.setScalar(Math.max(0.0001, size));
      this.p.set(p.x, p.y, p.z);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      // Brightness > 1 so particles feed the bloom pass.
      const glow = 2.2 * Math.min(1, t * 2);
      colors.setXYZ(n, p.r * glow, p.g * glow, p.b * glow);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    colors.needsUpdate = true;
  }

  clear(): void {
    while (this.alive.length) this.pool.push(this.alive.pop()!);
    this.mesh.count = 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
    this.mesh.dispose();
  }

  get activeCount(): number {
    return this.alive.length;
  }

  get maxCount(): number {
    return this.capacity;
  }
}
