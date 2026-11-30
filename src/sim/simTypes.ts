import type { Vec3 } from '../core/vec3';
import type { EnemyDef, LaserDef, HazardDef, MoverDef, CrumbleDef } from './levelTypes';
import type RAPIER from '@dimforge/rapier3d-compat';

export type SimEventType =
  | 'jump'
  | 'doubleJump'
  | 'dash'
  | 'land'
  | 'bounce'
  | 'crystal'
  | 'core'
  | 'checkpoint'
  | 'hurt'
  | 'death'
  | 'respawn'
  | 'stomp'
  | 'enemyKilled'
  | 'shoot'
  | 'explode'
  | 'crumble'
  | 'slam'
  | 'bossHit'
  | 'bossPhase'
  | 'bossDefeated'
  | 'goalOpen'
  | 'finish'
  | 'hint';

export interface SimEvent {
  type: SimEventType;
  pos: Vec3;
  index?: number;
  key?: string;
}

export interface MoverState {
  def: MoverDef;
  pos: Vec3;
  /** Position at the start of the last step (for render interpolation). */
  prev: Vec3;
  delta: Vec3;
  collider: RAPIER.Collider;
}

export interface CrumbleState {
  def: CrumbleDef;
  state: 'idle' | 'shaking' | 'fallen';
  timer: number;
  collider: RAPIER.Collider;
}

export interface EnemyState {
  def: EnemyDef;
  type: EnemyDef['type'];
  pos: Vec3;
  prev: Vec3;
  vel: Vec3;
  home: Vec3;
  alive: boolean;
  /** Time since death (for death animation) or general-purpose timer. */
  timer: number;
  /** Turret: charge progress 0..1. Hopper: squash. */
  charge: number;
  yaw: number;
  radius: number;
  stompable: boolean;
  grounded: boolean;
  /** Summoned by a boss. */
  summoned: boolean;
  t: number;
}

export interface Projectile {
  pos: Vec3;
  vel: Vec3;
  life: number;
  radius: number;
  alive: boolean;
  /** 'bolt' (enemy turret / boss volley) or 'shard' (ice boss). */
  kind: 'bolt' | 'shard';
}

export interface LaserState {
  def: LaserDef;
  a: Vec3;
  b: Vec3;
  active: boolean;
  /** 0..1 warning glow before switching on. */
  warn: number;
}

export interface HazardState {
  def: HazardDef;
  active: boolean;
  warn: number;
}

export interface Shockwave {
  center: Vec3;
  radius: number;
  speed: number;
  maxRadius: number;
  alive: boolean;
}

export interface Meteor {
  target: Vec3;
  timer: number;
  fall: number;
  alive: boolean;
  exploded: boolean;
}

export interface PlayerState {
  pos: Vec3;
  /** Position at the start of the last step (for render interpolation). */
  prev: Vec3;
  hp: number;
  invuln: number;
  dead: boolean;
  deadTimer: number;
  checkpoint: number;
  /** Ground height below the player (for the blob shadow), or null over a pit. */
  shadowY: number | null;
  airTime: number;
  landImpact: number;
}
