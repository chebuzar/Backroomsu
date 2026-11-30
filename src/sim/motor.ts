import { PLAYER, jumpVelocity } from './constants';
import { approach, dampAngle } from '../core/math';
import type { Vec3 } from '../core/vec3';

/** Player intent for one simulation step, already converted to world space. */
export interface MotorInput {
  /** Desired horizontal direction in world space (length 0..1). */
  moveX: number;
  moveZ: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  dashPressed: boolean;
}

export interface GroundInfo {
  grounded: boolean;
  ice: boolean;
}

export type MotorEvent = 'jump' | 'doubleJump' | 'dash' | 'land' | 'dashEnd';

export const emptyInput = (): MotorInput => ({
  moveX: 0,
  moveZ: 0,
  jumpPressed: false,
  jumpHeld: false,
  dashPressed: false,
});

/**
 * Pure platformer movement model: acceleration, coyote time, jump buffering,
 * variable jump height, double jump and dash. It only produces a velocity; the
 * physics layer resolves collisions and reports back via `afterMove`.
 */
export class PlayerMotor {
  readonly vel: Vec3 = { x: 0, y: 0, z: 0 };
  facing = 0;
  gravityScale = 1;

  grounded = false;
  coyote = 0;
  buffer = 0;
  airJumps = 1;
  dashAvailable = true;
  dashTimer = 0;
  dashCooldown = 0;
  /** True while rising from a jump and the button may still cut it short. */
  jumpCuttable = false;
  stun = 0;
  private wasGrounded = false;
  /** Consecutive steps in which horizontal movement was blocked (a wall, not a seam). */
  blockedSteps = 0;
  private wallMemory = 0;

  get gravity(): number {
    return PLAYER.gravity * this.gravityScale;
  }

  get dashing(): boolean {
    return this.dashTimer > 0;
  }

  reset(facing = 0): void {
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.facing = facing;
    this.grounded = this.wasGrounded = false;
    this.coyote = this.buffer = 0;
    this.airJumps = 1;
    this.dashAvailable = true;
    this.dashTimer = this.dashCooldown = 0;
    this.jumpCuttable = false;
    this.stun = 0;
    this.blockedSteps = 0;
    this.wallMemory = 0;
  }

  step(dt: number, rawInput: MotorInput, ground: GroundInfo, out: MotorEvent[] = []): MotorEvent[] {
    const input = this.stun > 0 ? { ...rawInput, moveX: 0, moveZ: 0, dashPressed: false } : rawInput;
    if (this.stun > 0) this.stun -= dt;
    this.grounded = ground.grounded;
    if (this.grounded && !this.wasGrounded && this.vel.y <= 0.01) out.push('land');

    if (this.grounded) {
      this.coyote = PLAYER.coyoteTime;
      this.airJumps = 1;
      if (!this.dashing) this.dashAvailable = true;
      if (this.vel.y < 0) this.vel.y = -1; // keep pressed onto the ground / slopes
      this.jumpCuttable = false;
    } else {
      this.coyote -= dt;
    }

    this.dashCooldown -= dt;
    this.buffer = input.jumpPressed ? PLAYER.jumpBuffer : this.buffer - dt;

    // --- Jumping -------------------------------------------------------------
    const g = this.gravity;
    if (this.buffer > 0 && (this.grounded || this.coyote > 0)) {
      this.vel.y = jumpVelocity(PLAYER.jumpHeight, g);
      this.buffer = 0;
      this.coyote = 0;
      this.grounded = false;
      this.jumpCuttable = true;
      this.dashTimer = 0;
      out.push('jump');
    } else if (input.jumpPressed && !this.grounded && this.coyote <= 0 && this.airJumps > 0) {
      this.vel.y = jumpVelocity(PLAYER.doubleJumpHeight, g);
      this.airJumps -= 1;
      this.buffer = 0;
      this.jumpCuttable = true;
      this.dashTimer = 0;
      out.push('doubleJump');
    }

    if (this.jumpCuttable && !input.jumpHeld && this.vel.y > 0) {
      this.vel.y *= PLAYER.jumpCut;
      this.jumpCuttable = false;
    }
    if (this.vel.y <= 0) this.jumpCuttable = false;

    // --- Dash ------------------------------------------------------------------
    const inLen = Math.hypot(input.moveX, input.moveZ);
    if (input.dashPressed && this.dashAvailable && this.dashCooldown <= 0) {
      let dx = Math.sin(this.facing);
      let dz = Math.cos(this.facing);
      if (inLen > 0.15) {
        dx = input.moveX / inLen;
        dz = input.moveZ / inLen;
      }
      this.vel.x = dx * PLAYER.dashSpeed;
      this.vel.z = dz * PLAYER.dashSpeed;
      this.vel.y = 0;
      this.dashTimer = PLAYER.dashTime;
      this.dashCooldown = PLAYER.dashCooldown;
      this.dashAvailable = false;
      this.facing = Math.atan2(dx, dz);
      out.push('dash');
    }

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      if (this.dashTimer <= 0) {
        // Leave the dash with a little extra momentum, capped above run speed.
        const sp = Math.hypot(this.vel.x, this.vel.z);
        const cap = PLAYER.runSpeed * 1.15;
        if (sp > cap) {
          this.vel.x *= cap / sp;
          this.vel.z *= cap / sp;
        }
        out.push('dashEnd');
      }
    } else {
      // --- Horizontal movement -------------------------------------------------
      const target = Math.min(1, inLen) * PLAYER.runSpeed;
      const tx = inLen > 1e-4 ? (input.moveX / inLen) * target : 0;
      const tz = inLen > 1e-4 ? (input.moveZ / inLen) * target : 0;
      let accel: number;
      if (this.grounded) {
        if (ground.ice) accel = inLen > 0.05 ? PLAYER.iceAccel : PLAYER.iceDecel;
        else accel = inLen > 0.05 ? PLAYER.groundAccel : PLAYER.groundDecel;
      } else {
        accel = inLen > 0.05 ? PLAYER.airAccel : PLAYER.airDecel;
      }
      // Move the velocity vector towards the target with a bounded step (keeps direction changes crisp).
      const dvx = tx - this.vel.x;
      const dvz = tz - this.vel.z;
      const dl = Math.hypot(dvx, dvz);
      const maxStep = accel * dt;
      if (dl <= maxStep || dl < 1e-6) {
        this.vel.x = tx;
        this.vel.z = tz;
      } else {
        this.vel.x += (dvx / dl) * maxStep;
        this.vel.z += (dvz / dl) * maxStep;
      }

      // --- Gravity -------------------------------------------------------------
      if (!this.grounded || this.vel.y > 0) {
        const mult = this.vel.y < 0 ? PLAYER.fallMultiplier : 1;
        this.vel.y = approach(this.vel.y, -PLAYER.maxFall, g * mult * dt);
      }
    }

    if (inLen > 0.1 && !this.dashing) {
      this.facing = dampAngle(this.facing, Math.atan2(input.moveX, input.moveZ), PLAYER.turnRate, dt);
    }

    this.wasGrounded = this.grounded;
    return out;
  }

  /** Called by the physics layer after collision resolution. */
  afterMove(desired: Vec3, moved: Vec3, grounded: boolean, wallNormal: Vec3 | null = null): void {
    // Walls: remove only the velocity component pushing into the wall (slide along it), and
    // only after two consecutive steps of wall contact — a one-step contact such as a seam
    // between two platforms must never cost the hero momentum (BUGS.md #1).
    // Wall contact is remembered for a few steps, so contact that flickers on and off (the
    // controller keeps a tiny gap) still counts as "pressed against a wall".
    if (wallNormal) {
      this.blockedSteps++;
      this.wallMemory = 8;
    } else if (--this.wallMemory <= 0) {
      this.blockedSteps = 0;
      this.wallMemory = 0;
    }
    if (wallNormal && !this.dashing && this.blockedSteps >= 2) {
      const into = this.vel.x * wallNormal.x + this.vel.z * wallNormal.z;
      if (into < 0) {
        this.vel.x -= wallNormal.x * into;
        this.vel.z -= wallNormal.z * into;
      }
    }
    // Bumped the head on a ceiling: stop rising.
    if (desired.y > 1e-4 && moved.y < desired.y * 0.5 && !grounded) {
      this.vel.y = Math.min(this.vel.y, 0);
      this.jumpCuttable = false;
    }
    this.grounded = grounded;
  }

  /** Bounce off an enemy / bounce pad. Refreshes the double jump and dash. */
  bounce(vy: number): void {
    this.vel.y = vy;
    this.airJumps = 1;
    this.dashAvailable = true;
    this.dashTimer = 0;
    this.grounded = false;
    this.wasGrounded = false;
    this.coyote = 0;
    this.jumpCuttable = false;
  }

  knockback(dirX: number, dirZ: number, strength = 8): void {
    const l = Math.hypot(dirX, dirZ) || 1;
    this.vel.x = (dirX / l) * strength;
    this.vel.z = (dirZ / l) * strength;
    this.vel.y = 8;
    this.dashTimer = 0;
    this.stun = PLAYER.hurtStun;
    this.grounded = false;
    this.wasGrounded = false;
  }
}
