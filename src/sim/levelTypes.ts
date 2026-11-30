import type { Vec3 } from '../core/vec3';

export type SurfaceKind = 'ground' | 'metal' | 'ice' | 'conveyor' | 'bounce' | 'rock';

export interface SolidDef {
  pos: Vec3; // centre
  size: Vec3; // full extents
  kind: SurfaceKind;
  /** Rotation about the Y axis (radians). */
  rotY?: number;
  /** Belt velocity for conveyors (world space). */
  conveyor?: Vec3;
}

export interface MoverDef {
  size: Vec3;
  /** Waypoints of the platform centre. */
  path: Vec3[];
  speed: number;
  /** Pause at each waypoint (s). */
  wait?: number;
  /** 'pingpong' goes back and forth, 'loop' returns to the first point. */
  mode?: 'pingpong' | 'loop';
  /** Start offset along the cycle, 0..1. */
  phase?: number;
  kind?: 'platform' | 'crusher';
}

export interface CrumbleDef {
  pos: Vec3;
  size: Vec3;
}

export type EnemyDef =
  | { type: 'drone'; path: Vec3[]; speed: number }
  | { type: 'turret'; pos: Vec3; interval: number; range?: number }
  | { type: 'hopper'; pos: Vec3; range?: number }
  | { type: 'spiker'; path: Vec3[]; speed: number };

export type LaserDef =
  | { type: 'gate'; a: Vec3; b: Vec3; period: number; onTime: number; phase?: number }
  | { type: 'sweep'; pivot: Vec3; length: number; speed: number; phase?: number };

export interface HazardDef {
  pos: Vec3;
  size: Vec3;
  /** 'spikes' are always active; 'electric' toggles with period/onTime. */
  kind: 'spikes' | 'electric';
  period?: number;
  onTime?: number;
  phase?: number;
}

export interface HintDef {
  pos: Vec3;
  radius: number;
  key: string;
}

export type DecorKind =
  'rock' | 'antenna' | 'crystalCluster' | 'pipe' | 'lamp' | 'dish' | 'tank' | 'iceSpike';

export interface DecorDef {
  kind: DecorKind;
  pos: Vec3;
  scale?: number;
  rotY?: number;
}

export type BossType = 'crawler' | 'frost' | 'overseer';

export interface BossDef {
  type: BossType;
  center: Vec3;
  radius: number;
}

/** Main-path waypoint recorded by the level builder (used by the autopilot / level tests). */
export interface RouteNode {
  kind: 'solid' | 'mover' | 'crumble' | 'arena';
  /** Index into solids / movers / crumbles. */
  index: number;
  /** Top centre at build time (movers: first path point top). */
  top: Vec3;
  w: number;
  d: number;
}

export type ThemeId = 'moon' | 'ice' | 'factory';

export interface LevelDef {
  id: string;
  world: number; // 1..3
  index: number; // 0..3 inside the world
  theme: ThemeId;
  gravityScale: number;
  parTime: number;
  killY: number;
  spawn: Vec3;
  spawnYaw: number;
  solids: SolidDef[];
  movers: MoverDef[];
  crumbles: CrumbleDef[];
  crystals: Vec3[];
  cores: Vec3[];
  checkpoints: Vec3[];
  goal: Vec3;
  enemies: EnemyDef[];
  lasers: LaserDef[];
  hazards: HazardDef[];
  hints: HintDef[];
  decor: DecorDef[];
  boss?: BossDef;
  route?: RouteNode[];
}
