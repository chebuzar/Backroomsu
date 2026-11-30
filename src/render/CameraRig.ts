import type { PerspectiveCamera } from 'three/webgpu';
import type { Vec3 } from '../core/vec3';
import { angleDelta, clamp, damp, dampFactor } from '../core/math';

export interface CameraInput {
  /** Look delta in radians (already scaled by sensitivity / inversion). */
  yaw: number;
  pitch: number;
}

export interface CameraTarget {
  pos: Vec3;
  vel: Vec3;
  grounded: boolean;
  /** Larger framing for boss arenas. */
  wide: boolean;
  /** Optional point of interest (the boss) the camera keeps in front of the hero. */
  focus?: { x: number; z: number } | null;
}

/** Sphere-cast from origin along dir; returns the free distance. */
export type CastFn = (origin: Vec3, dir: Vec3, radius: number, maxDist: number) => number;

/**
 * Third-person orbit camera: follows the hero smoothly, auto-swings behind them when
 * running, can be rotated manually and never clips into level geometry.
 */
export class CameraRig {
  yaw = Math.PI;
  pitch = 0.34;
  private dist = 7.2;
  private target: Vec3 = { x: 0, y: 0, z: 0 };
  private manualTimer = 10;
  private currentDist = 7.2;
  private lookAhead = { x: 0, z: 0 };

  constructor(private readonly camera: PerspectiveCamera) {}

  /** Snap to a position instantly (level start / respawn). */
  snap(pos: Vec3, facing: number): void {
    this.yaw = facing + Math.PI;
    this.pitch = 0.34;
    this.target = { x: pos.x, y: pos.y + 1.1, z: pos.z };
    this.lookAhead = { x: 0, z: 0 };
    this.currentDist = this.dist;
    this.apply(null);
  }

  /** World-space forward/right (XZ) of the camera for camera-relative movement. */
  get basis(): { fx: number; fz: number; rx: number; rz: number } {
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    return { fx, fz, rx: -fz, rz: fx };
  }

  update(dt: number, t: CameraTarget, look: CameraInput, cast: CastFn | null): void {
    const manual = Math.abs(look.yaw) + Math.abs(look.pitch) > 1e-5;
    if (manual) this.manualTimer = 0;
    else this.manualTimer += dt;

    this.yaw += look.yaw;
    this.pitch = clamp(this.pitch + look.pitch, -0.35, 1.25);

    const speed = Math.hypot(t.vel.x, t.vel.z);
    if (t.focus && this.manualTimer > 0.8) {
      // Boss fights: keep the boss in view by placing the camera opposite to it.
      const dx = t.focus.x - t.pos.x;
      const dz = t.focus.z - t.pos.z;
      if (Math.hypot(dx, dz) > 1.5) {
        const want = Math.atan2(dx, dz) + Math.PI;
        this.yaw += angleDelta(this.yaw, want) * dampFactor(2.2, dt);
      }
    } else if (this.manualTimer > 1.0 && speed > 2.5) {
      // Auto-follow: gently swing behind the direction of travel after a short idle period.
      const travelYaw = Math.atan2(t.vel.x, t.vel.z) + Math.PI;
      const d = angleDelta(this.yaw, travelYaw);
      // Do not whip around when running towards the camera.
      if (Math.abs(d) < 2.3) this.yaw += d * dampFactor(1.1 * Math.min(1, speed / 7), dt);
    }
    if (this.manualTimer > 2.5) this.pitch = damp(this.pitch, t.wide ? 0.5 : 0.34, 1.5, dt);

    this.dist = damp(this.dist, t.wide ? 10.5 : 7.2, 2, dt);
    this.lookAhead.x = damp(this.lookAhead.x, t.vel.x * 0.12, 3, dt);
    this.lookAhead.z = damp(this.lookAhead.z, t.vel.z * 0.12, 3, dt);

    // Follow horizontally tightly; vertically loosely while airborne so jumps feel stable.
    this.target.x = damp(this.target.x, t.pos.x + this.lookAhead.x, 14, dt);
    this.target.z = damp(this.target.z, t.pos.z + this.lookAhead.z, 14, dt);
    const ty = t.pos.y + 1.1;
    const dy = ty - this.target.y;
    const vRate = t.grounded ? 8 : dy < -2.5 || dy > 2 ? 6 : 2;
    this.target.y = damp(this.target.y, ty, vRate, dt);

    this.apply(cast, dt);
  }

  private apply(cast: CastFn | null, dt = 0): void {
    const cp = Math.cos(this.pitch);
    const dir = { x: Math.sin(this.yaw) * cp, y: Math.sin(this.pitch), z: Math.cos(this.yaw) * cp };
    let want = this.dist;
    if (cast) {
      const free = cast(this.target, dir, 0.35, this.dist);
      want = Math.max(0.8, free - 0.15);
    }
    // Pull in instantly to avoid clipping, ease back out.
    this.currentDist = want < this.currentDist ? want : damp(this.currentDist, want, 3, dt || 1);
    const d = this.currentDist;
    this.camera.position.set(this.target.x + dir.x * d, this.target.y + dir.y * d, this.target.z + dir.z * d);
    this.camera.lookAt(this.target.x, this.target.y + 0.2, this.target.z);
  }
}
