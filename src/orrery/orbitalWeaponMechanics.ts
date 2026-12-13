import type { OrbitalWeaponId } from './orbitalWeaponCatalog';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface GravitySource {
  x: number;
  y: number;
  z: number;
  mu: number;
  minRadius: number;
  maxRange: number;
}

export interface RailgunChargeOutput {
  charge: number;
  damageMult: number;
  boreRadius: number;
  boreDepth: number;
  speed: number;
  wobbleImpulse: number;
}

export interface CryoShatterResult {
  triggered: boolean;
  depthMult: number;
  damageMult: number;
}

export interface GreyGooState {
  active: boolean;
  originX: number;
  originY: number;
  originZ: number;
  radiusRad: number;
  spreadSpeed: number;
  dps: number;
}

export interface WormholeTeleportResult {
  teleported: boolean;
  outX: number;
  outY: number;
  outZ: number;
  outVx: number;
  outVy: number;
  outVz: number;
}

export interface LeviathanPose {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  insidePlanet: boolean;
}

export interface PlanetaryShieldState {
  hp: number;
  maxHp: number;
  ripple: number;
  active: boolean;
}

export interface AxialWobbleState {
  pitch: number;
  roll: number;
  velPitch: number;
  velRoll: number;
}

const CRYO_SHATTER_KINETIC: ReadonlySet<OrbitalWeaponId> = new Set([
  'railgun',
  'meteor-barrage',
  'moon-throw',
  'mirv-nukes',
  'space-worm',
]);

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function computeTrenchSamplePoints(
  prevDir: Vec3Like,
  currDir: Vec3Like,
  maxStepRad = 0.055,
  maxSteps = 10
): Vec3Like[] {
  const pLen = Math.hypot(prevDir.x, prevDir.y, prevDir.z);
  const cLen = Math.hypot(currDir.x, currDir.y, currDir.z);
  if (cLen < 1e-6) return [];
  const cx = currDir.x / cLen;
  const cy = currDir.y / cLen;
  const cz = currDir.z / cLen;
  if (pLen < 1e-6) {
    return [{ x: cx, y: cy, z: cz }];
  }
  const px = prevDir.x / pLen;
  const py = prevDir.y / pLen;
  const pz = prevDir.z / pLen;

  const dot = clamp(px * cx + py * cy + pz * cz, -1, 1);
  const angle = Math.acos(dot);
  if (angle <= maxStepRad || angle > Math.PI * 0.65) {
    return [{ x: cx, y: cy, z: cz }];
  }

  const steps = Math.min(maxSteps, Math.max(2, Math.ceil(angle / maxStepRad)));
  const sinA = Math.sin(angle);
  const out: Vec3Like[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    let sx: number;
    let sy: number;
    let sz: number;
    if (sinA > 1e-4) {
      const w0 = Math.sin((1 - t) * angle) / sinA;
      const w1 = Math.sin(t * angle) / sinA;
      sx = px * w0 + cx * w1;
      sy = py * w0 + cy * w1;
      sz = pz * w0 + cz * w1;
    } else {
      sx = px + (cx - px) * t;
      sy = py + (cy - py) * t;
      sz = pz + (cz - pz) * t;
    }
    const len = Math.hypot(sx, sy, sz) || 1;
    out.push({ x: sx / len, y: sy / len, z: sz / len });
  }
  return out;
}

export function stepGravityBody(
  pos: Vec3Like,
  vel: Vec3Like,
  dt: number,
  sources: readonly GravitySource[]
): void {
  if (dt <= 0) return;
  let ax = 0;
  let ay = 0;
  let az = 0;
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i];
    const dx = s.x - pos.x;
    const dy = s.y - pos.y;
    const dz = s.z - pos.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq > s.maxRange * s.maxRange || distSq < 1e-4) continue;
    const dist = Math.sqrt(distSq);
    const softDist = Math.max(s.minRadius, dist);
    const accel = s.mu / (softDist * softDist);
    const inv = 1 / dist;
    ax += dx * inv * accel;
    ay += dy * inv * accel;
    az += dz * inv * accel;
  }
  vel.x += ax * dt;
  vel.y += ay * dt;
  vel.z += az * dt;
  pos.x += vel.x * dt;
  pos.y += vel.y * dt;
  pos.z += vel.z * dt;
}

export function computeRailgunCharge(
  heldSec: number,
  maxChargeSec = 0.65
): RailgunChargeOutput {
  const charge = clamp(heldSec / Math.max(0.05, maxChargeSec), 0, 1);
  const curved = charge * charge * (3 - 2 * charge);
  return {
    charge,
    damageMult: 0.85 + curved * 1.65,
    boreRadius: 0.2 + curved * 0.14,
    boreDepth: 0.24 + curved * 0.18,
    speed: 1950 + curved * 1150,
    wobbleImpulse: 0.35 + curved * 1.15,
  };
}

export function evaluateCryoShatter(
  frostAmount: number,
  weaponId: OrbitalWeaponId
): CryoShatterResult {
  if (frostAmount >= 0.45 && CRYO_SHATTER_KINETIC.has(weaponId)) {
    return {
      triggered: true,
      depthMult: 2.2,
      damageMult: 2.5,
    };
  }
  return {
    triggered: false,
    depthMult: 1,
    damageMult: 1,
  };
}

export function createGreyGooState(
  originX: number,
  originY: number,
  originZ: number,
  spreadSpeed = 0.24,
  dps = 26
): GreyGooState {
  const len = Math.hypot(originX, originY, originZ) || 1;
  return {
    active: true,
    originX: originX / len,
    originY: originY / len,
    originZ: originZ / len,
    radiusRad: 0.14,
    spreadSpeed,
    dps,
  };
}

export function stepGreyGooInfection(
  state: GreyGooState,
  dt: number
): { damage: number; completed: boolean } {
  if (!state.active || dt <= 0) {
    return { damage: 0, completed: false };
  }
  const accel = 1 + (state.radiusRad / Math.PI) * 0.75;
  state.radiusRad = Math.min(Math.PI, state.radiusRad + state.spreadSpeed * accel * dt);
  const coverage = state.radiusRad / Math.PI;
  const damage = state.dps * (0.45 + coverage * 1.15) * dt;
  const completed = state.radiusRad >= Math.PI - 0.01;
  return { damage, completed };
}

export function computeWormholeTeleport(
  px: number,
  py: number,
  pz: number,
  vx: number,
  vy: number,
  vz: number,
  entryX: number,
  entryY: number,
  entryZ: number,
  portalRadius: number,
  exitX: number,
  exitY: number,
  exitZ: number,
  exitDirX: number,
  exitDirY: number,
  exitDirZ: number
): WormholeTeleportResult {
  const dx = px - entryX;
  const dy = py - entryY;
  const dz = pz - entryZ;
  if (dx * dx + dy * dy + dz * dz > portalRadius * portalRadius) {
    return {
      teleported: false,
      outX: px,
      outY: py,
      outZ: pz,
      outVx: vx,
      outVy: vy,
      outVz: vz,
    };
  }
  const speed = Math.max(10, Math.hypot(vx, vy, vz));
  const eLen = Math.hypot(exitDirX, exitDirY, exitDirZ) || 1;
  const nx = exitDirX / eLen;
  const ny = exitDirY / eLen;
  const nz = exitDirZ / eLen;
  const exitOffset = portalRadius * 1.35;
  return {
    teleported: true,
    outX: exitX + nx * exitOffset,
    outY: exitY + ny * exitOffset,
    outZ: exitZ + nz * exitOffset,
    outVx: nx * speed,
    outVy: ny * speed,
    outVz: nz * speed,
  };
}

export function computeLeviathanPose(
  phaseRad: number,
  planetRadius: number,
  axisX: number,
  axisY: number,
  axisZ: number,
  perpX: number,
  perpY: number,
  perpZ: number
): LeviathanPose {
  const aLen = Math.hypot(axisX, axisY, axisZ) || 1;
  const ax = axisX / aLen;
  const ay = axisY / aLen;
  const az = axisZ / aLen;

  const pLen = Math.hypot(perpX, perpY, perpZ) || 1;
  const px = perpX / pLen;
  const py = perpY / pLen;
  const pz = perpZ / pLen;

  const bx = ay * pz - az * py;
  const by = az * px - ax * pz;
  const bz = ax * py - ay * px;

  const u = Math.sin(phaseRad) * planetRadius * 2.15;
  const v = Math.sin(phaseRad * 2) * planetRadius * 0.92;
  const w = Math.cos(phaseRad * 3) * planetRadius * 0.24;

  const du = Math.cos(phaseRad) * planetRadius * 2.15;
  const dv = Math.cos(phaseRad * 2) * 2 * planetRadius * 0.92;
  const dw = -Math.sin(phaseRad * 3) * 3 * planetRadius * 0.24;

  const x = ax * u + px * v + bx * w;
  const y = ay * u + py * v + by * w;
  const z = az * u + pz * v + bz * w;

  const txRaw = ax * du + px * dv + bx * dw;
  const tyRaw = ay * du + py * dv + by * dw;
  const tzRaw = az * du + pz * dv + bz * dw;
  const tLen = Math.hypot(txRaw, tyRaw, tzRaw) || 1;
  const r = Math.hypot(x, y, z);

  return {
    x,
    y,
    z,
    tx: txRaw / tLen,
    ty: tyRaw / tLen,
    tz: tzRaw / tLen,
    insidePlanet: r < planetRadius * 0.98,
  };
}

export function createPlanetaryShieldState(maxHp = 260): PlanetaryShieldState {
  return {
    hp: maxHp,
    maxHp,
    ripple: 0,
    active: true,
  };
}

export function applyShieldHit(
  shield: PlanetaryShieldState,
  damage: number
): { absorbed: boolean; broke: boolean; overflowDamage: number } {
  if (!shield.active || shield.hp <= 0 || damage <= 0) {
    return { absorbed: false, broke: false, overflowDamage: damage };
  }
  shield.ripple = 1;
  if (damage < shield.hp) {
    shield.hp = Math.round((shield.hp - damage) * 10) / 10;
    return { absorbed: true, broke: false, overflowDamage: 0 };
  }
  const overflow = Math.max(0, damage - shield.hp);
  shield.hp = 0;
  shield.active = false;
  return { absorbed: true, broke: true, overflowDamage: overflow };
}

export function createAxialWobbleState(): AxialWobbleState {
  return { pitch: 0, roll: 0, velPitch: 0, velRoll: 0 };
}

export function applyAxialWobbleImpulse(
  wobble: AxialWobbleState,
  pitchImpulse: number,
  rollImpulse: number
): void {
  wobble.velPitch = clamp(wobble.velPitch + pitchImpulse, -2.4, 2.4);
  wobble.velRoll = clamp(wobble.velRoll + rollImpulse, -2.4, 2.4);
}

export function stepAxialWobble(wobble: AxialWobbleState, dt: number): boolean {
  const stepDt = Math.min(0.05, Math.max(0, dt));
  if (
    stepDt <= 0 ||
    (Math.abs(wobble.pitch) < 1e-4 &&
      Math.abs(wobble.roll) < 1e-4 &&
      Math.abs(wobble.velPitch) < 1e-4 &&
      Math.abs(wobble.velRoll) < 1e-4)
  ) {
    wobble.pitch = 0;
    wobble.roll = 0;
    wobble.velPitch = 0;
    wobble.velRoll = 0;
    return false;
  }
  const stiffness = 18;
  const damping = 2.4;
  wobble.velPitch += (-stiffness * wobble.pitch - damping * wobble.velPitch) * stepDt;
  wobble.velRoll += (-stiffness * wobble.roll - damping * wobble.velRoll) * stepDt;
  wobble.pitch = clamp(wobble.pitch + wobble.velPitch * stepDt, -0.45, 0.45);
  wobble.roll = clamp(wobble.roll + wobble.velRoll * stepDt, -0.45, 0.45);
  return true;
}
