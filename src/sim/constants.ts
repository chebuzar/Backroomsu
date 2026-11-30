/** Gameplay tuning. All units are metres / seconds. */
export const SIM_DT = 1 / 120;

export const PLAYER = {
  radius: 0.34,
  /** Half of the cylindrical part of the capsule. Total height = 2*(halfHeight+radius). */
  halfHeight: 0.36,
  runSpeed: 7.6,
  groundAccel: 70,
  groundDecel: 60,
  iceAccel: 11,
  iceDecel: 4,
  airAccel: 34,
  airDecel: 14,
  gravity: 34,
  fallMultiplier: 1.4,
  maxFall: 32,
  jumpHeight: 2.35,
  doubleJumpHeight: 1.9,
  /** Velocity multiplier applied once when the jump button is released while rising. */
  jumpCut: 0.45,
  coyoteTime: 0.12,
  jumpBuffer: 0.13,
  dashSpeed: 19,
  dashTime: 0.17,
  dashCooldown: 0.42,
  stompBounce: 12.5,
  /** Height reached from a bounce pad. */
  bounceHeight: 7.5,
  hurtStun: 0.35,
  invulnTime: 1.3,
  maxHp: 3,
  turnRate: 14,
} as const;

export const jumpVelocity = (height: number, gravity: number): number => Math.sqrt(2 * gravity * height);

export const RESPAWN_DELAY = 0.45;

/** Distance from the capsule centre to the feet (includes the controller skin offset). */
export const FEET_OFFSET = PLAYER.halfHeight + PLAYER.radius + 0.02;
