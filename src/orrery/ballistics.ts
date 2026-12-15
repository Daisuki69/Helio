import type { SurfaceStyle } from '../data/systems';

export interface PlanetBallisticEnv {
  gravityAccel: number;
  airDrag: number;
  windX: number;
  windZ: number;
  windSpeed: number;
  windDeg: number;
}

export interface BallisticRound {
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  impulse: number;
  penetrationLeft: number;
  age: number;
  maxAge: number;
  isEnemy: boolean;
  isGrenade: boolean;
  bouncesLeft: number;
  radius: number;
  colorHex: number;
  allowDismember: boolean;
  headshotMult: number;
  sourceWeapon: string;
  hitTargetKeys: string[];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function hashQuick(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getPlanetBallisticEnv(
  planetId: string,
  surfaceStyle: SurfaceStyle,
  surfaceGravityG: number,
  elapsedSec = 0
): PlanetBallisticEnv {
  const gravityAccel = 9.81 * clamp(surfaceGravityG, 0.16, 2.6);
  let airDrag = 0.055;
  let baseWind = 3.2;

  if (surfaceStyle === 'mercury' || surfaceStyle === 'rocky') {
    airDrag = 0.002;
    baseWind = 0;
  } else if (surfaceStyle === 'mars') {
    airDrag = 0.028;
    baseWind = 8.4;
  } else if (surfaceStyle === 'ice') {
    airDrag = 0.032;
    baseWind = 6.5;
  } else if (surfaceStyle === 'lava') {
    airDrag = 0.065;
    baseWind = 5.2;
  } else if (surfaceStyle === 'venus') {
    airDrag = 0.18;
    baseWind = 15.5;
  } else if (
    surfaceStyle === 'jupiter' ||
    surfaceStyle === 'saturn' ||
    surfaceStyle === 'uranus' ||
    surfaceStyle === 'neptune' ||
    surfaceStyle === 'subneptune'
  ) {
    airDrag = 0.14;
    baseWind = 19.0;
  } else if (surfaceStyle === 'ocean') {
    airDrag = 0.06;
    baseWind = 5.8;
  }

  if (baseWind <= 0) {
    return {
      gravityAccel,
      airDrag,
      windX: 0,
      windZ: 0,
      windSpeed: 0,
      windDeg: 0,
    };
  }

  const seed = hashQuick(planetId);
  const baseAngle = ((seed % 360) * Math.PI) / 180;
  const gust = 1 + Math.sin(elapsedSec * 0.42 + (seed % 17)) * 0.22;
  const angle = baseAngle + Math.sin(elapsedSec * 0.19) * 0.24;
  const windSpeed = baseWind * gust;
  const windX = Math.cos(angle) * windSpeed;
  const windZ = Math.sin(angle) * windSpeed;
  const windDeg = ((angle * 180) / Math.PI + 360) % 360;

  return { gravityAccel, airDrag, windX, windZ, windSpeed, windDeg };
}

export function createBallisticRound(
  x: number,
  y: number,
  z: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  muzzleSpeed: number,
  damage: number,
  impulse: number,
  isEnemy: boolean,
  isGrenade: boolean,
  opts?: {
    penetrationLeft?: number;
    maxAge?: number;
    bouncesLeft?: number;
    radius?: number;
    colorHex?: number;
    allowDismember?: boolean;
    headshotMult?: number;
    sourceWeapon?: string;
  }
): BallisticRound {
  const len = Math.max(1e-5, Math.hypot(dirX, dirY, dirZ));
  const inv = 1 / len;
  return {
    x,
    y,
    z,
    prevX: x,
    prevY: y,
    prevZ: z,
    vx: dirX * inv * muzzleSpeed,
    vy: dirY * inv * muzzleSpeed,
    vz: dirZ * inv * muzzleSpeed,
    damage,
    impulse,
    penetrationLeft: opts?.penetrationLeft ?? 0,
    age: 0,
    maxAge: opts?.maxAge ?? (isGrenade ? 2.6 : 2.8),
    isEnemy,
    isGrenade,
    bouncesLeft: opts?.bouncesLeft ?? (isGrenade ? 2 : 0),
    radius: opts?.radius ?? (isGrenade ? 0.22 : 0.14),
    colorHex: opts?.colorHex ?? (isEnemy ? 0xef4444 : 0xfbbf24),
    allowDismember: opts?.allowDismember ?? true,
    headshotMult: opts?.headshotMult ?? 2.6,
    sourceWeapon: opts?.sourceWeapon ?? (isEnemy ? 'enemy-fire' : isGrenade ? 'grenade-launcher' : 'pulse-blaster'),
    hitTargetKeys: [],
  };
}

export function stepBallisticRound(
  round: BallisticRound,
  env: PlanetBallisticEnv,
  dt: number
): boolean {
  const safeDt = clamp(dt, 0, 0.05);
  round.prevX = round.x;
  round.prevY = round.y;
  round.prevZ = round.z;

  const dragK = round.isGrenade ? env.airDrag * 0.45 : env.airDrag;
  round.vx += (env.windX - round.vx) * dragK * safeDt;
  round.vz += (env.windZ - round.vz) * dragK * safeDt;
  round.vy += (-env.gravityAccel - round.vy * dragK) * safeDt;

  round.x += round.vx * safeDt;
  round.y += round.vy * safeDt;
  round.z += round.vz * safeDt;
  round.age += safeDt;

  return round.age >= round.maxAge;
}

export function intersectSegmentSphere(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const fx = ax - cx;
  const fy = ay - cy;
  const fz = az - cz;

  const a = dx * dx + dy * dy + dz * dz;
  if (a < 1e-8) {
    return fx * fx + fy * fy + fz * fz <= radius * radius ? 0 : -1;
  }
  const b = 2 * (fx * dx + fy * dy + fz * dz);
  const c = fx * fx + fy * fy + fz * fz - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;

  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  const t2 = (-b + sqrtD) / (2 * a);
  if (t2 >= 0 && t2 <= 1) return t2;
  return -1;
}

export function intersectSegmentCylinder(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  baseY: number,
  topY: number,
  cz: number,
  radius: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const fx = ax - cx;
  const fz = az - cz;
  const rSq = radius * radius;
  const a = dx * dx + dz * dz;
  if (a < 1e-8) {
    if (fx * fx + fz * fz > rSq) return -1;
    const minY = Math.min(ay, by);
    const maxY = Math.max(ay, by);
    return maxY >= baseY && minY <= topY ? 0 : -1;
  }
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - rSq;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) / (2 * a);
  if (t1 >= 0 && t1 <= 1) {
    const hy = ay + dy * t1;
    if (hy >= baseY && hy <= topY) return t1;
  }
  const t2 = (-b + sqrtD) / (2 * a);
  if (t2 >= 0 && t2 <= 1) {
    const hy = ay + dy * t2;
    if (hy >= baseY && hy <= topY) return t2;
  }
  return -1;
}

export function intersectSegmentObb(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  rotY: number,
  baseY: number,
  topY: number,
  pad = 0
): number {
  if (halfW <= 0 || halfD <= 0) return -1;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);

  const oax = ax - cx;
  const oaz = az - cz;
  const obx = bx - cx;
  const obz = bz - cz;

  const lax = oax * cosR - oaz * sinR;
  const laz = oax * sinR + oaz * cosR;
  const lbx = obx * cosR - obz * sinR;
  const lbz = obx * sinR + obz * cosR;

  const dx = lbx - lax;
  const dy = by - ay;
  const dz = lbz - laz;

  const hw = halfW + pad;
  const hd = halfD + pad;
  const minY = baseY - pad;
  const maxY = topY + pad;

  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (lax < -hw || lax > hw) return -1;
  } else {
    let t1 = (-hw - lax) / dx;
    let t2 = (hw - lax) / dx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return -1;
  }

  if (Math.abs(dy) < 1e-8) {
    if (ay < minY || ay > maxY) return -1;
  } else {
    let t1 = (minY - ay) / dy;
    let t2 = (maxY - ay) / dy;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return -1;
  }

  if (Math.abs(dz) < 1e-8) {
    if (laz < -hd || laz > hd) return -1;
  } else {
    let t1 = (-hd - laz) / dz;
    let t2 = (hd - laz) / dz;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return -1;
  }

  return tMin >= 0 && tMin <= 1 ? tMin : -1;
}

export function computeSniperScopeCompensation(
  distMeters: number,
  muzzleSpeed: number,
  env: PlanetBallisticEnv
): { flightSec: number; dropMeters: number; driftMeters: number } {
  const safeDist = Math.max(0, distMeters);
  const flightSec = safeDist / Math.max(10, muzzleSpeed);
  const dropMeters = 0.5 * env.gravityAccel * flightSec * flightSec;
  const driftMeters = 0.5 * env.windSpeed * env.airDrag * flightSec * flightSec * 4.5;
  return { flightSec, dropMeters, driftMeters };
}
