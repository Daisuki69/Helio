import type { SurfaceCylinderCollider } from './collisions';

export interface RicochetDiscState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  bouncesLeft: number;
  radius: number;
}

export interface RicochetStepResult {
  bouncedGround: boolean;
  bouncedWall: boolean;
  expired: boolean;
}

export interface GrapplePullResult {
  vx: number;
  vy: number;
  vz: number;
  arrived: boolean;
}

export interface ChainTargetCandidate {
  id: number;
  x: number;
  y: number;
  z: number;
  frozen: boolean;
}

export interface BallisticBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export function stepRicochetDisc(
  disc: RicochetDiscState,
  dt: number,
  groundHeightAt: (x: number, z: number) => number,
  colliders: readonly SurfaceCylinderCollider[],
  maxWorldRadius: number
): RicochetStepResult {
  let bouncedGround = false;
  let bouncedWall = false;

  disc.x += disc.vx * dt;
  disc.y += disc.vy * dt;
  disc.z += disc.vz * dt;
  disc.vy -= 4.2 * dt;

  const gy = groundHeightAt(disc.x, disc.z) + disc.radius * 0.55;
  if (disc.y <= gy) {
    disc.y = gy;
    if (disc.vy < 0) {
      disc.vy = Math.max(2.6, Math.abs(disc.vy) * 0.84);
      disc.vx *= 1.05;
      disc.vz *= 1.05;
      disc.bouncesLeft--;
      bouncedGround = true;
    }
  }

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (disc.y < c.baseY - 0.1 || disc.y > c.topY + 0.25) continue;
    const dx = disc.x - c.x;
    const dz = disc.z - c.z;
    const minDist = c.radius + disc.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq) || 1;
      const nx = dx / dist;
      const nz = dz / dist;
      disc.x = c.x + nx * minDist;
      disc.z = c.z + nz * minDist;
      const vn = disc.vx * nx + disc.vz * nz;
      if (vn < 0) {
        disc.vx = (disc.vx - 2 * vn * nx) * 1.06;
        disc.vz = (disc.vz - 2 * vn * nz) * 1.06;
        disc.bouncesLeft--;
        bouncedWall = true;
      }
      break;
    }
  }

  const worldDist = Math.hypot(disc.x, disc.z);
  if (worldDist > maxWorldRadius) {
    const nx = -disc.x / worldDist;
    const nz = -disc.z / worldDist;
    disc.x = -nx * maxWorldRadius;
    disc.z = -nz * maxWorldRadius;
    const vn = disc.vx * nx + disc.vz * nz;
    if (vn < 0) {
      disc.vx -= 2 * vn * nx;
      disc.vz -= 2 * vn * nz;
      disc.bouncesLeft--;
      bouncedWall = true;
    }
  }

  const speed = Math.hypot(disc.vx, disc.vy, disc.vz);
  if (speed > 62) {
    const k = 62 / speed;
    disc.vx *= k;
    disc.vy *= k;
    disc.vz *= k;
  }

  return {
    bouncedGround,
    bouncedWall,
    expired: disc.bouncesLeft < 0,
  };
}

export function computeGrapplePull(
  originX: number,
  originY: number,
  originZ: number,
  anchorX: number,
  anchorY: number,
  anchorZ: number,
  pullSpeed = 24,
  stopDist = 2.6,
  upwardArc = 3.2
): GrapplePullResult {
  const dx = anchorX - originX;
  const dy = anchorY - originY;
  const dz = anchorZ - originZ;
  const dist = Math.hypot(dx, dy, dz);
  if (dist <= stopDist || dist < 1e-4) {
    return { vx: 0, vy: 0, vz: 0, arrived: true };
  }
  const inv = 1 / dist;
  return {
    vx: dx * inv * pullSpeed,
    vy: dy * inv * pullSpeed + upwardArc,
    vz: dz * inv * pullSpeed,
    arrived: false,
  };
}

export function computeChainLightningTargets(
  candidates: readonly ChainTargetCandidate[],
  firstTargetId: number,
  maxHops = 4,
  baseRange = 9.0,
  frozenBonusRange = 3.5
): number[] {
  const byId = new Map<number, ChainTargetCandidate>();
  for (let i = 0; i < candidates.length; i++) {
    byId.set(candidates[i].id, candidates[i]);
  }
  const first = byId.get(firstTargetId);
  if (!first) return [];

  const chain: number[] = [first.id];
  const visited = new Set<number>([first.id]);
  let current = first;

  while (chain.length < maxHops) {
    const range = current.frozen ? baseRange + frozenBonusRange : baseRange;
    const rangeSq = range * range;
    let best: ChainTargetCandidate | null = null;
    let bestDistSq = rangeSq;

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (visited.has(c.id)) continue;
      const dx = c.x - current.x;
      const dy = c.y - current.y;
      const dz = c.z - current.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = c;
      }
    }

    if (!best) break;
    visited.add(best.id);
    chain.push(best.id);
    current = best;
  }

  return chain;
}

export function stepBallisticProjectile(
  body: BallisticBody,
  dt: number,
  gravityAccel: number,
  groundHeightAt: (x: number, z: number) => number
): boolean {
  body.vy -= gravityAccel * dt;
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  body.z += body.vz * dt;
  const gy = groundHeightAt(body.x, body.z);
  if (body.y <= gy + 0.18) {
    body.y = gy + 0.18;
    return true;
  }
  return false;
}
