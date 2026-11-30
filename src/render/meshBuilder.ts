import { BufferAttribute, BufferGeometry, Color, Vector3, type Matrix4 } from 'three/webgpu';

type P = [number, number, number];

/**
 * Accumulates flat-shaded, vertex-coloured triangles. Whole level layers are merged
 * into one geometry so all static platforms render in a single draw call.
 */
export class MeshBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private readonly tmp = new Color();

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  tri(a: P, b: P, c: P, color: Color | string): void {
    const col = typeof color === 'string' ? this.tmp.set(color) : color;
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx, ny, nz);
      this.col.push(col.r, col.g, col.b);
    }
  }

  quad(a: P, b: P, c: P, d: P, color: Color | string): void {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  /**
   * Bevelled slab. `top` is the centre of the top face; corners are rotated by rotY.
   * Optionally adds an "under-rock" spike so platforms read as floating islands.
   */
  slab(
    top: P,
    w: number,
    h: number,
    d: number,
    rotY: number,
    colors: { top: string; side: string; under: string },
    opts: { bevel?: number; underDepth?: number; seed?: number } = {},
  ): void {
    const bevel = Math.min(opts.bevel ?? 0.18, w / 4, d / 4, h / 2);
    const cs = Math.cos(rotY);
    const sn = Math.sin(rotY);
    const tr = (x: number, y: number, z: number): P => [
      top[0] + x * cs + z * sn,
      top[1] + y,
      top[2] - x * sn + z * cs,
    ];
    const hw = w / 2;
    const hd = d / 2;
    const iw = hw - bevel;
    const id = hd - bevel;
    // Rings of corners: inner top, outer at bevel height, outer bottom.
    const t = [tr(-iw, 0, -id), tr(iw, 0, -id), tr(iw, 0, id), tr(-iw, 0, id)];
    const m = [tr(-hw, -bevel, -hd), tr(hw, -bevel, -hd), tr(hw, -bevel, hd), tr(-hw, -bevel, hd)];
    const b = [tr(-hw, -h, -hd), tr(hw, -h, -hd), tr(hw, -h, hd), tr(-hw, -h, hd)];
    // Subtle per-slab tint variation keeps large levels from looking flat.
    const seed = opts.seed ?? 0;
    const tint = 0.94 + (((seed * 9301 + 49297) % 233280) / 233280) * 0.1;
    const topCol = new Color(colors.top).multiplyScalar(tint);
    this.quad(t[0]!, t[3]!, t[2]!, t[1]!, topCol);
    const bevelCol = new Color(colors.top).lerp(new Color(colors.side), 0.35);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(t[i]!, t[j]!, m[j]!, m[i]!, bevelCol);
      this.quad(m[i]!, m[j]!, b[j]!, b[i]!, colors.side);
    }
    const ud = opts.underDepth ?? 0;
    if (ud > 0) {
      // Faceted "rock" hanging under the slab: an inverted irregular pyramid.
      let s = opts.seed ?? 1;
      const rnd = () => {
        s = (s * 16807) % 2147483647;
        return s / 2147483647;
      };
      const tip = tr((rnd() - 0.5) * w * 0.3, -h - ud, (rnd() - 0.5) * d * 0.3);
      const mid = [
        tr(-hw * 0.7, -h - ud * 0.4, -hd * 0.75),
        tr(hw * 0.75, -h - ud * 0.45, -hd * 0.7),
        tr(hw * 0.7, -h - ud * 0.4, hd * 0.75),
        tr(-hw * 0.75, -h - ud * 0.5, hd * 0.7),
      ];
      const underCol = new Color(colors.under);
      const lighter = underCol.clone().lerp(new Color(colors.side), 0.4);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        this.quad(b[i]!, b[j]!, mid[j]!, mid[i]!, i % 2 ? lighter : underCol);
        this.tri(mid[i]!, mid[j]!, tip, i % 2 ? underCol : lighter);
      }
    } else {
      this.quad(b[0]!, b[1]!, b[2]!, b[3]!, colors.under);
    }
  }

  /** Axis-aligned (optionally Y-rotated) plain box given by its centre. */
  box(center: P, w: number, h: number, d: number, rotY: number, color: string): void {
    this.slab(
      [center[0], center[1] + h / 2, center[2]],
      w,
      h,
      d,
      rotY,
      { top: color, side: color, under: color },
      { bevel: 0.001 },
    );
  }

  /** Neon edge strip around the top of a slab (for the glow layer). */
  trim(top: P, w: number, d: number, rotY: number, color: string, thickness = 0.07): void {
    const cs = Math.cos(rotY);
    const sn = Math.sin(rotY);
    const y = top[1] - 0.22;
    const hw = w / 2 + 0.005;
    const hd = d / 2 + 0.005;
    const edges: [number, number, number, number][] = [
      [-hw, -hd, hw, -hd],
      [hw, -hd, hw, hd],
      [hw, hd, -hw, hd],
      [-hw, hd, -hw, -hd],
    ];
    for (const [x0, z0, x1, z1] of edges) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const ang = Math.atan2(x1 - x0, z1 - z0);
      const wx = top[0] + cx * cs + cz * sn;
      const wz = top[2] - cx * sn + cz * cs;
      this.box([wx, y - thickness / 2, wz], thickness, thickness, len + thickness, ang + rotY, color);
    }
  }

  /** Bakes an arbitrary geometry (transformed by `matrix`) into this builder with a flat colour. */
  addGeometry(geo: BufferGeometry, matrix: Matrix4, color: string): void {
    const src = geo.index ? geo.toNonIndexed() : geo;
    const pos = src.getAttribute('position');
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    for (let i = 0; i + 2 < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i).applyMatrix4(matrix);
      b.fromBufferAttribute(pos, i + 1).applyMatrix4(matrix);
      c.fromBufferAttribute(pos, i + 2).applyMatrix4(matrix);
      this.tri([a.x, a.y, a.z], [b.x, b.y, b.z], [c.x, c.y, c.z], color);
    }
    if (src !== geo) src.dispose();
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
