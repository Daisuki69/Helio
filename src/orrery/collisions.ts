import * as THREE from 'three';

/**
 * Upright cylindrical solid collider for planet-surface structures, props, and colonists.
 */
export interface SurfaceCylinderCollider {
  x: number;
  z: number;
  radius: number;
  baseY: number;
  topY: number;
  /** Whether the player can jump onto and stand on top of this obstacle */
  standable?: boolean;
}

/**
 * 3D spherical solid collider for orbital bodies (host star, planets, compound lobes, moons).
 */
export interface OrbitalSphereCollider {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface SurfaceCollisionResult {
  collided: boolean;
  /** Highest solid surface directly under the player's footprint, or -Infinity if none */
  supportY: number;
}

const MAX_SURFACE_STEP = 0.35;
const MAX_ORBITAL_STEP = 0.55;
const STEP_UP_TOLERANCE = 0.38;

/**
 * Resolves a player's horizontal position + velocity against a list of upright cylindrical
 * obstacles with sub-stepping (prevents tunneling), multi-pass corner resolution,
 * tangential wall sliding, and optional stand-on-top vertical support.
 *
 * Mutates `pos` and `vel` in place (zero allocations).
 */
export function resolveSurfaceMovement(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  dx: number,
  dz: number,
  feetY: number,
  playerRadius: number,
  playerHeight: number,
  colliders: readonly SurfaceCylinderCollider[],
  outResult: SurfaceCollisionResult,
  dynamicColliders?: readonly SurfaceCylinderCollider[]
): void {
  outResult.collided = false;
  outResult.supportY = -Infinity;

  const moveDist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(moveDist / MAX_SURFACE_STEP));
  const stepX = dx / steps;
  const stepZ = dz / steps;

  for (let s = 0; s < steps; s++) {
    pos.x += stepX;
    pos.z += stepZ;

    // 3 solver passes handle overlapping/corner colliders cleanly without jitter
    for (let iter = 0; iter < 3; iter++) {
      let anyHit = false;
      anyHit =
        resolveCylinderListPass(
          pos,
          vel,
          feetY,
          playerRadius,
          playerHeight,
          colliders,
          outResult
        ) || anyHit;

      if (dynamicColliders && dynamicColliders.length > 0) {
        anyHit =
          resolveCylinderListPass(
            pos,
            vel,
            feetY,
            playerRadius,
            playerHeight,
            dynamicColliders,
            outResult
          ) || anyHit;
      }

      if (!anyHit) break;
    }
  }
}

function resolveCylinderListPass(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  feetY: number,
  playerRadius: number,
  playerHeight: number,
  list: readonly SurfaceCylinderCollider[],
  outResult: SurfaceCollisionResult
): boolean {
  let hitAny = false;
  const headY = feetY + playerHeight;

  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.radius <= 0) continue;
    const minDist = playerRadius + c.radius;
    const ox = pos.x - c.x;
    const oz = pos.z - c.z;
    const distSq = ox * ox + oz * oz;

    if (distSq >= minDist * minDist) continue;

    // Completely below the obstacle (e.g. overhanging ceiling)
    if (headY <= c.baseY + 0.05) continue;

    // Player is above or stepping onto top of a standable obstacle
    if (c.standable && feetY >= c.topY - STEP_UP_TOLERANCE) {
      if (c.topY > outResult.supportY) {
        outResult.supportY = c.topY;
      }
      continue;
    }

    // Player jumped completely over a non-standable obstacle
    if (feetY >= c.topY) {
      if (c.standable && c.topY > outResult.supportY) {
        outResult.supportY = c.topY;
      }
      continue;
    }

    // Solid horizontal collision: push cleanly outward along radial normal
    let nx: number;
    let nz: number;
    let dist: number;
    if (distSq > 1e-8) {
      dist = Math.sqrt(distSq);
      nx = ox / dist;
      nz = oz / dist;
    } else {
      nx = 0;
      nz = 1;
      dist = 0;
    }

    const penetration = minDist - dist;
    pos.x += nx * penetration;
    pos.z += nz * penetration;

    // Remove only inward velocity component so player slides smoothly along curved walls
    const vDotN = vel.x * nx + vel.z * nz;
    if (vDotN < 0) {
      vel.x -= vDotN * nx;
      vel.z -= vDotN * nz;
    }

    outResult.collided = true;
    hitAny = true;
  }

  return hitAny;
}

/**
 * Resolves a 2D agent (such as a strolling colonist) against static surface colliders.
 * Returns true if a collision occurred and `pos` was pushed out.
 */
export function resolveAgent2DCollisions(
  pos: THREE.Vector2,
  agentRadius: number,
  colliders: readonly SurfaceCylinderCollider[]
): boolean {
  let hit = false;
  for (let iter = 0; iter < 2; iter++) {
    let passHit = false;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.radius <= 0) continue;
      const minDist = agentRadius + c.radius;
      const ox = pos.x - c.x;
      const oz = pos.y - c.z;
      const distSq = ox * ox + oz * oz;
      if (distSq >= minDist * minDist) continue;

      let nx: number;
      let nz: number;
      let dist: number;
      if (distSq > 1e-8) {
        dist = Math.sqrt(distSq);
        nx = ox / dist;
        nz = oz / dist;
      } else {
        nx = 1;
        nz = 0;
        dist = 0;
      }
      const push = minDist - dist;
      pos.x += nx * push;
      pos.y += nz * push;
      hit = true;
      passHit = true;
    }
    if (!passHit) break;
  }
  return hit;
}

/**
 * Checks whether a 2D point `(x, z)` is clear of all static surface colliders with a margin.
 */
export function isSurfacePointClear(
  x: number,
  z: number,
  clearanceRadius: number,
  colliders: readonly SurfaceCylinderCollider[]
): boolean {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.radius <= 0) continue;
    const minDist = clearanceRadius + c.radius;
    const ox = x - c.x;
    const oz = z - c.z;
    if (ox * ox + oz * oz < minDist * minDist) return false;
  }
  return true;
}

/**
 * Resolves 3D orbital camera movement against spherical celestial colliders (star, planets,
 * compound planet lobes, moons) with sub-stepping and tangential velocity deflection so the
 * camera can skim right beside bodies without ever clipping inside a mesh.
 *
 * Mutates `pos` and optional `vel` in place (zero allocations).
 */
export function resolveOrbitalMovement(
  pos: THREE.Vector3,
  dx: number,
  dy: number,
  dz: number,
  cameraRadius: number,
  colliders: readonly OrbitalSphereCollider[],
  vel?: THREE.Vector3
): boolean {
  let collided = false;
  const moveDist = Math.hypot(dx, dy, dz);
  const steps = Math.max(1, Math.ceil(moveDist / MAX_ORBITAL_STEP));
  const stepX = dx / steps;
  const stepY = dy / steps;
  const stepZ = dz / steps;

  for (let s = 0; s < steps; s++) {
    pos.x += stepX;
    pos.y += stepY;
    pos.z += stepZ;

    for (let iter = 0; iter < 3; iter++) {
      let passHit = false;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        const minDist = cameraRadius + c.radius;
        const ox = pos.x - c.x;
        const oy = pos.y - c.y;
        const oz = pos.z - c.z;
        const distSq = ox * ox + oy * oy + oz * oz;

        if (distSq >= minDist * minDist) continue;

        let nx: number;
        let ny: number;
        let nz: number;
        let dist: number;
        if (distSq > 1e-8) {
          dist = Math.sqrt(distSq);
          nx = ox / dist;
          ny = oy / dist;
          nz = oz / dist;
        } else {
          nx = 0;
          ny = 1;
          nz = 0;
          dist = 0;
        }

        const push = minDist - dist;
        pos.x += nx * push;
        pos.y += ny * push;
        pos.z += nz * push;

        if (vel) {
          const vDotN = vel.x * nx + vel.y * ny + vel.z * nz;
          if (vDotN < 0) {
            vel.x -= vDotN * nx;
            vel.y -= vDotN * ny;
            vel.z -= vDotN * nz;
          }
        }

        collided = true;
        passHit = true;
      }
      if (!passHit) break;
    }
  }

  return collided;
}
