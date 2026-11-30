import RAPIER from '@dimforge/rapier3d-compat';
import type { Vec3 } from '../core/vec3';
import { PLAYER } from './constants';
import type { SurfaceKind } from './levelTypes';

/** Normal nudge that stops the capsule snagging on seams between touching platforms. */
export const SEAM_NUDGE = 0.02;

/** Sharp-edged box collider (rounded boxes made the controller stall on flat ground). */
function roundedBox(size: Vec3): RAPIER.ColliderDesc {
  return RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2);
}

let initPromise: Promise<void> | null = null;

/** Loads the Rapier WASM module once. */
export function initPhysics(): Promise<void> {
  initPromise ??= RAPIER.init();
  return initPromise;
}

export interface SurfaceTag {
  kind: SurfaceKind | 'mover' | 'crumble';
  conveyor?: Vec3;
  /** Index into the owner array (movers / crumbles). */
  index?: number;
}

export interface MoveResult {
  moved: Vec3;
  grounded: boolean;
  /** Horizontal normal (pointing at the hero) of a wall we pushed against, if any. */
  wallNormal: Vec3 | null;
}

export interface RayHit {
  distance: number;
  handle: number;
}

/** Thin wrapper over a Rapier world tailored to a kinematic platformer. */
export class PhysicsWorld {
  readonly world: RAPIER.World;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly tags = new Map<number, SurfaceTag>();
  readonly playerCollider: RAPIER.Collider;
  private readonly playerShape: RAPIER.Capsule;
  private snapEnabled = true;
  private nudge = SEAM_NUDGE;
  private readonly collision = new RAPIER.CharacterCollision();
  private readonly identityRot = { x: 0, y: 0, z: 0, w: 1 };

  constructor(spawn: Vec3, dt: number) {
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.world.timestep = dt;

    // The hero and moving platforms are body-less colliders that we position directly.
    // (Rapier's character controller misbehaves against kinematic rigid bodies.)
    this.playerShape = new RAPIER.Capsule(PLAYER.halfHeight, PLAYER.radius);
    this.playerCollider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(PLAYER.halfHeight, PLAYER.radius).setTranslation(spawn.x, spawn.y, spawn.z),
    );

    this.controller = this.world.createCharacterController(0.02);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((40 * Math.PI) / 180);
    this.controller.enableAutostep(0.32, 0.15, false);
    // Nudge the capsule off contact normals so it never snags on the edge of a neighbouring
    // box at platform seams (P0 "hero randomly stops" bug, see BUGS.md #1).
    this.controller.setNormalNudgeFactor(SEAM_NUDGE);
    this.controller.enableSnapToGround(0.28);
    this.controller.setSlideEnabled(true);
    this.controller.setApplyImpulsesToDynamicBodies(false);
  }

  addStaticBox(center: Vec3, size: Vec3, rotY: number, tag: SurfaceTag): RAPIER.Collider {
    const desc = roundedBox(size).setTranslation(center.x, center.y, center.z);
    if (rotY) desc.setRotation({ x: 0, y: Math.sin(rotY / 2), z: 0, w: Math.cos(rotY / 2) });
    const c = this.world.createCollider(desc);
    this.tags.set(c.handle, tag);
    return c;
  }

  /** A moving box (platform / crusher); move it with `collider.setTranslation`. */
  addMovingBox(center: Vec3, size: Vec3, tag: SurfaceTag): RAPIER.Collider {
    const collider = this.world.createCollider(roundedBox(size).setTranslation(center.x, center.y, center.z));
    this.tags.set(collider.handle, tag);
    return collider;
  }

  tagOf(handle: number | null): SurfaceTag | undefined {
    return handle === null ? undefined : this.tags.get(handle);
  }

  get playerPos(): Vec3 {
    const t = this.playerCollider.translation();
    return { x: t.x, y: t.y, z: t.z };
  }

  /** Moves the player collider immediately. */
  setPlayerPos(p: Vec3): void {
    this.playerCollider.setTranslation({ x: p.x, y: p.y, z: p.z });
  }

  /** Collision-resolved movement of the player capsule. Does not apply it yet. */
  movePlayer(desired: Vec3, allowSnap: boolean, againstWall = false): MoveResult {
    // While genuinely pushing into a wall the nudge would make the hero vibrate; turn it off.
    const nudge = againstWall ? 0 : SEAM_NUDGE;
    if (nudge !== this.nudge) {
      this.controller.setNormalNudgeFactor(nudge);
      this.nudge = nudge;
    }
    if (allowSnap !== this.snapEnabled) {
      if (allowSnap) this.controller.enableSnapToGround(0.28);
      else this.controller.disableSnapToGround();
      this.snapEnabled = allowSnap;
    }
    this.controller.computeColliderMovement(
      this.playerCollider,
      desired,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
    );
    const m = this.controller.computedMovement();
    let wallNormal: Vec3 | null = null;
    const n = this.controller.numComputedCollisions();
    for (let i = 0; i < n; i++) {
      const c = this.controller.computedCollision(i, this.collision);
      if (!c) continue;
      const nn = c.normal1; // obstacle surface normal, pointing at the hero
      const h = Math.hypot(nn.x, nn.z);
      // Steep surface that opposes the intended movement.
      if (Math.abs(nn.y) < 0.35 && h > 0.5 && nn.x * desired.x + nn.z * desired.z < 0) {
        wallNormal = { x: nn.x / h, y: 0, z: nn.z / h };
        break;
      }
    }
    return { moved: { x: m.x, y: m.y, z: m.z }, grounded: this.controller.computedGrounded(), wallNormal };
  }

  step(): void {
    this.world.step();
  }

  /** Finds the collider directly below the player's feet (within `maxDist`). */
  groundBelow(maxDist = 0.25): number | null {
    const t = this.playerCollider.translation();
    const hit = this.world.castShape(
      t,
      this.identityRot,
      { x: 0, y: -1, z: 0 },
      this.playerShape,
      0.0,
      maxDist,
      true,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      this.playerCollider,
    );
    return hit ? hit.collider.handle : null;
  }

  raycast(origin: Vec3, dir: Vec3, maxDist: number, includePlayer = false): RayHit | null {
    const ray = new RAPIER.Ray(origin, dir);
    const hit = this.world.castRay(
      ray,
      maxDist,
      true,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      includePlayer ? undefined : this.playerCollider,
    );
    return hit ? { distance: hit.timeOfImpact, handle: hit.collider.handle } : null;
  }

  /** Sphere-cast used by the camera so it never clips into geometry. */
  sphereCast(origin: Vec3, dir: Vec3, radius: number, maxDist: number): number {
    const hit = this.world.castShape(
      origin,
      this.identityRot,
      dir,
      new RAPIER.Ball(radius),
      0,
      maxDist,
      true,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      this.playerCollider,
    );
    return hit ? hit.time_of_impact : maxDist;
  }

  removeCollider(c: RAPIER.Collider): void {
    this.tags.delete(c.handle);
    this.world.removeCollider(c, true);
  }

  setColliderEnabled(c: RAPIER.Collider, enabled: boolean): void {
    c.setEnabled(enabled);
  }

  dispose(): void {
    this.world.removeCharacterController(this.controller);
    this.world.free();
    this.tags.clear();
  }
}
