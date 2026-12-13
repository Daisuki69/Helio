export interface PlanetSplitState {
  stage: 'intact' | 'splitting' | 'shattered';
  axisX: number;
  axisY: number;
  axisZ: number;
  sliceAccumRad: number;
  gap: number;
  targetGap: number;
  gasStripped: number;
}

export interface MoonDestructionState {
  id: string;
  parentPlanetId: string;
  hp: number;
  maxHp: number;
  scorch: number;
  frost: number;
  destroyed: boolean;
  rogue: boolean;
  worldX: number;
  worldY: number;
  worldZ: number;
  velX: number;
  velY: number;
  velZ: number;
  spinX: number;
  spinY: number;
  spinZ: number;
}

export interface RingDamageMask {
  radialRes: number;
  angularRes: number;
  data: Uint8Array;
  dirty: boolean;
  dispersal: number;
}

export interface BeltDestructionState {
  innerRadius: number;
  outerRadius: number;
  count: number;
  localPos: Float32Array;
  radii: Float32Array;
  alive: Uint8Array;
  destroyedCount: number;
}

export interface StarDestructionState {
  hp: number;
  maxHp: number;
  instability: number;
  phase: 'intact' | 'imploding' | 'supernova' | 'remnant';
  phaseElapsed: number;
  prevWaveRadius: number;
  waveRadius: number;
  maxWaveRadius: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function isGasGiantStyle(style: string): boolean {
  return (
    style === 'jupiter' ||
    style === 'saturn' ||
    style === 'uranus' ||
    style === 'neptune' ||
    style === 'subneptune'
  );
}

export function createPlanetSplitState(): PlanetSplitState {
  return {
    stage: 'intact',
    axisX: 0.34,
    axisY: 0.88,
    axisZ: 0.33,
    sliceAccumRad: 0,
    gap: 0,
    targetGap: 0,
    gasStripped: 0,
  };
}

export function recordPlanetSliceArc(
  state: PlanetSplitState,
  prevX: number,
  prevY: number,
  prevZ: number,
  nextX: number,
  nextY: number,
  nextZ: number
): boolean {
  if (state.stage !== 'intact') return false;
  const dot = clamp(prevX * nextX + prevY * nextY + prevZ * nextZ, -1, 1);
  const arc = Math.acos(dot);
  if (arc < 0.005 || arc > 1.2) return false;
  state.sliceAccumRad += arc;

  const cx = prevY * nextZ - prevZ * nextY;
  const cy = prevZ * nextX - prevX * nextZ;
  const cz = prevX * nextY - prevY * nextX;
  const cLen = Math.hypot(cx, cy, cz);
  if (cLen > 1e-4) {
    const nx = cx / cLen;
    const ny = cy / cLen;
    const nz = cz / cLen;
    const sign = nx * state.axisX + ny * state.axisY + nz * state.axisZ >= 0 ? 1 : -1;
    const bx = state.axisX * 0.4 + nx * sign * 0.6;
    const by = state.axisY * 0.4 + ny * sign * 0.6;
    const bz = state.axisZ * 0.4 + nz * sign * 0.6;
    const bLen = Math.hypot(bx, by, bz) || 1;
    state.axisX = bx / bLen;
    state.axisY = by / bLen;
    state.axisZ = bz / bLen;
  }

  if (state.sliceAccumRad >= 2.55) {
    state.stage = 'splitting';
    state.targetGap = Math.max(state.targetGap, 0.24);
    return true;
  }
  return false;
}

export function evaluatePlanetSplitTrigger(
  state: PlanetSplitState,
  hp: number,
  maxHp: number,
  isGasGiant: boolean,
  hitDirX: number,
  hitDirY: number,
  hitDirZ: number
): boolean {
  const safeMax = Math.max(1, maxHp);
  const ratio = clamp(hp / safeMax, 0, 1);
  if (isGasGiant) {
    state.gasStripped = clamp(1 - ratio, 0, 1);
    return false;
  }
  if (hp <= 0) {
    state.stage = 'shattered';
    return false;
  }
  if (state.stage === 'intact' && ratio <= 0.34) {
    state.stage = 'splitting';
    if (state.sliceAccumRad < 0.4) {
      let ax = -hitDirY * 0.65 + hitDirZ * 0.55;
      let ay = hitDirX * 0.55 + 0.65;
      let az = -hitDirX * 0.45 + hitDirY * 0.35;
      const len = Math.hypot(ax, ay, az);
      if (len > 1e-4) {
        ax /= len;
        ay /= len;
        az /= len;
        state.axisX = ax;
        state.axisY = ay;
        state.axisZ = az;
      }
    }
    const progress = clamp((0.34 - ratio) / 0.34, 0, 1);
    state.targetGap = Math.max(state.targetGap, 0.22 + progress * 0.2);
    return true;
  }
  if (state.stage === 'splitting') {
    const progress = clamp((0.34 - ratio) / 0.34, 0, 1);
    state.targetGap = Math.max(state.targetGap, 0.22 + progress * 0.22);
  }
  return false;
}

export function stepPlanetSplit(state: PlanetSplitState, dt: number): boolean {
  if (state.stage !== 'splitting' || dt <= 0) return false;
  const diff = state.targetGap - state.gap;
  if (Math.abs(diff) < 1e-4) return false;
  state.gap += diff * Math.min(1, dt * 2.8);
  return true;
}

export function resetPlanetSplitState(state: PlanetSplitState): void {
  state.stage = 'intact';
  state.axisX = 0.34;
  state.axisY = 0.88;
  state.axisZ = 0.33;
  state.sliceAccumRad = 0;
  state.gap = 0;
  state.targetGap = 0;
  state.gasStripped = 0;
}

export function createMoonDestructionState(
  id: string,
  parentPlanetId: string,
  radiusVisual: number
): MoonDestructionState {
  const maxHp = Math.round(clamp(radiusVisual * 14, 45, 220));
  return {
    id,
    parentPlanetId,
    hp: maxHp,
    maxHp,
    scorch: 0,
    frost: 0,
    destroyed: false,
    rogue: false,
    worldX: 0,
    worldY: 0,
    worldZ: 0,
    velX: 0,
    velY: 0,
    velZ: 0,
    spinX: 0,
    spinY: 0,
    spinZ: 0,
  };
}

export function applyMoonDamage(
  state: MoonDestructionState,
  damage: number,
  isCryo: boolean,
  isRepair: boolean
): { applied: boolean; destroyedNow: boolean } {
  if (state.destroyed) return { applied: false, destroyedNow: false };

  if (isRepair) {
    state.hp = Math.min(state.maxHp, state.hp + Math.max(12, damage));
    state.scorch = Math.max(0, state.scorch - 0.35);
    state.frost = Math.max(0, state.frost - 0.35);
    return { applied: true, destroyedNow: false };
  }

  if (isCryo) {
    state.frost = clamp(state.frost + 0.34, 0, 1);
    state.scorch = Math.max(0, state.scorch - 0.2);
    return { applied: true, destroyedNow: false };
  }

  if (damage <= 0) return { applied: false, destroyedNow: false };
  const mult = state.frost >= 0.45 ? 1.85 : 1.0;
  const eff = Math.round(damage * mult);
  state.hp = Math.max(0, state.hp - eff);
  state.scorch = clamp(1 - state.hp / Math.max(1, state.maxHp), 0, 1);
  state.frost = Math.max(0, state.frost - 0.45);
  if (state.hp <= 0) {
    state.destroyed = true;
    return { applied: true, destroyedNow: true };
  }
  return { applied: true, destroyedNow: false };
}

export function knockMoonRogue(
  state: MoonDestructionState,
  wx: number,
  wy: number,
  wz: number,
  vx: number,
  vy: number,
  vz: number
): void {
  if (state.destroyed) return;
  state.rogue = true;
  state.worldX = wx;
  state.worldY = wy;
  state.worldZ = wz;
  state.velX = vx;
  state.velY = vy;
  state.velZ = vz;
  state.spinX = 0.8 + Math.abs(vx) * 0.02;
  state.spinY = 1.1 + Math.abs(vz) * 0.02;
  state.spinZ = 0.6;
}

export function stepRogueMoon(state: MoonDestructionState, dt: number): void {
  if (!state.rogue || state.destroyed || dt <= 0) return;
  state.worldX += state.velX * dt;
  state.worldY += state.velY * dt;
  state.worldZ += state.velZ * dt;
  const damp = Math.exp(-0.08 * dt);
  state.velX *= damp;
  state.velY *= damp;
  state.velZ *= damp;
}

export function resetMoonDestructionState(state: MoonDestructionState): void {
  state.hp = state.maxHp;
  state.scorch = 0;
  state.frost = 0;
  state.destroyed = false;
  state.rogue = false;
  state.worldX = 0;
  state.worldY = 0;
  state.worldZ = 0;
  state.velX = 0;
  state.velY = 0;
  state.velZ = 0;
  state.spinX = 0;
  state.spinY = 0;
  state.spinZ = 0;
}

export function createRingDamageMask(radialRes = 32, angularRes = 128): RingDamageMask {
  return {
    radialRes,
    angularRes,
    data: new Uint8Array(radialRes * angularRes * 4),
    dirty: false,
    dispersal: 0,
  };
}

export function paintRingImpact(
  mask: RingDamageMask,
  localX: number,
  localZ: number,
  innerR: number,
  outerR: number,
  splashRadius: number,
  heat = 1.0
): { affected: number } {
  const hitR = Math.hypot(localX, localZ);
  if (hitR + splashRadius < innerR || hitR - splashRadius > outerR) {
    return { affected: 0 };
  }
  const radialSpan = Math.max(1e-4, outerR - innerR);
  const { radialRes, angularRes, data } = mask;
  const splashSq = splashRadius * splashRadius;
  let affected = 0;

  for (let row = 0; row < angularRes; row++) {
    const v = (row + 0.5) / angularRes;
    const angle = v * Math.PI * 2 - Math.PI;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    for (let col = 0; col < radialRes; col++) {
      const u = (col + 0.5) / radialRes;
      const r = innerR + u * radialSpan;
      const px = cosA * r;
      const pz = -sinA * r;
      const dx = px - localX;
      const dz = pz - localZ;
      const dSq = dx * dx + dz * dz;
      if (dSq > splashSq) continue;

      const dist = Math.sqrt(dSq);
      const t = 1 - dist / Math.max(0.01, splashRadius);
      const gapAdd = Math.round(clamp(t * 1.45, 0, 1) * 255);
      const heatAdd = Math.round(clamp(Math.sin(t * Math.PI) * 1.15 + t * 0.65, 0, 1) * heat * 255);
      const idx = (row * radialRes + col) * 4;
      if (gapAdd > data[idx]) data[idx] = gapAdd;
      if (heatAdd > data[idx + 1]) data[idx + 1] = heatAdd;
      data[idx + 3] = 255;
      affected++;
    }
  }

  if (affected > 0) {
    mask.dirty = true;
  }
  return { affected };
}

export function stepRingDamageCooling(mask: RingDamageMask, dt: number): boolean {
  if (dt <= 0) return false;
  const drop = Math.max(1, Math.round(dt * 54));
  const data = mask.data;
  let changed = false;
  for (let i = 1; i < data.length; i += 4) {
    const g = data[i];
    if (g > 0) {
      data[i] = g > drop ? g - drop : 0;
      changed = true;
    }
  }
  if (changed) {
    mask.dirty = true;
  }
  return changed;
}

export function resetRingDamageMask(mask: RingDamageMask): void {
  mask.data.fill(0);
  mask.dispersal = 0;
  mask.dirty = true;
}

export function createBeltDestructionState(
  innerRadius: number,
  outerRadius: number,
  localPositions: Float32Array,
  radii: Float32Array
): BeltDestructionState {
  const count = radii.length;
  const alive = new Uint8Array(count);
  alive.fill(1);
  return {
    innerRadius,
    outerRadius,
    count,
    localPos: localPositions,
    radii,
    alive,
    destroyedCount: 0,
  };
}

export function damageBeltInSphere(
  state: BeltDestructionState,
  beltRotationY: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number
): number[] {
  const horiz = Math.hypot(cx, cz);
  if (
    horiz + radius < state.innerRadius - 12 ||
    horiz - radius > state.outerRadius + 12 ||
    Math.abs(cy) > 105 + radius
  ) {
    return [];
  }

  const cosR = Math.cos(beltRotationY);
  const sinR = Math.sin(beltRotationY);
  const lx = cx * cosR - cz * sinR;
  const lz = cx * sinR + cz * cosR;
  const hits: number[] = [];

  for (let i = 0; i < state.count; i++) {
    if (state.alive[i] === 0) continue;
    const i3 = i * 3;
    const dx = state.localPos[i3] - lx;
    const dy = state.localPos[i3 + 1] - cy;
    const dz = state.localPos[i3 + 2] - lz;
    const rr = radius + state.radii[i];
    if (dx * dx + dy * dy + dz * dz <= rr * rr) {
      state.alive[i] = 0;
      state.destroyedCount++;
      hits.push(i);
    }
  }

  return hits;
}

export function damageBeltAlongRay(
  state: BeltDestructionState,
  beltRotationY: number,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  beamRadius: number
): number[] {
  const cosR = Math.cos(beltRotationY);
  const sinR = Math.sin(beltRotationY);
  const lox = ox * cosR - oz * sinR;
  const loz = ox * sinR + oz * cosR;
  const ldx = dx * cosR - dz * sinR;
  const ldz = dx * sinR + dz * cosR;
  const hits: number[] = [];

  for (let i = 0; i < state.count; i++) {
    if (state.alive[i] === 0) continue;
    const i3 = i * 3;
    const px = state.localPos[i3] - lox;
    const py = state.localPos[i3 + 1] - oy;
    const pz = state.localPos[i3 + 2] - loz;
    const proj = px * ldx + py * dy + pz * ldz;
    if (proj < 0 || proj > maxDist) continue;
    const perpSq = px * px + py * py + pz * pz - proj * proj;
    const rr = beamRadius + state.radii[i];
    if (perpSq <= rr * rr) {
      state.alive[i] = 0;
      state.destroyedCount++;
      hits.push(i);
    }
  }

  return hits;
}

export function resetBeltDestructionState(state: BeltDestructionState): void {
  state.alive.fill(1);
  state.destroyedCount = 0;
}

export function createStarDestructionState(maxHp = 2400): StarDestructionState {
  return {
    hp: maxHp,
    maxHp,
    instability: 0,
    phase: 'intact',
    phaseElapsed: 0,
    prevWaveRadius: 0,
    waveRadius: 0,
    maxWaveRadius: 3600,
  };
}

export function applyStarDamage(
  state: StarDestructionState,
  damage: number,
  isCryo: boolean,
  isRepair: boolean
): { triggeredSupernova: boolean; flareIntensity: number } {
  if (state.phase !== 'intact') {
    return { triggeredSupernova: false, flareIntensity: 0 };
  }
  if (isRepair) {
    state.hp = Math.min(state.maxHp, state.hp + Math.max(60, damage * 2));
    state.instability = clamp(1 - state.hp / Math.max(1, state.maxHp), 0, 1);
    return { triggeredSupernova: false, flareIntensity: 0.25 };
  }
  if (isCryo) {
    state.hp = Math.min(state.maxHp, state.hp + 25);
    state.instability = clamp(1 - state.hp / Math.max(1, state.maxHp), 0, 1);
    return { triggeredSupernova: false, flareIntensity: 0.3 };
  }
  if (damage <= 0) return { triggeredSupernova: false, flareIntensity: 0 };

  state.hp = Math.max(0, state.hp - damage);
  state.instability = clamp(1 - state.hp / Math.max(1, state.maxHp), 0, 1);
  if (state.hp <= 0) {
    state.phase = 'imploding';
    state.phaseElapsed = 0;
    state.prevWaveRadius = 0;
    state.waveRadius = 0;
    return { triggeredSupernova: true, flareIntensity: 1.0 };
  }
  return { triggeredSupernova: false, flareIntensity: clamp(damage / 220, 0.25, 0.95) };
}

export function stepStarDestruction(
  state: StarDestructionState,
  dt: number
): { enteredSupernova: boolean; enteredRemnant: boolean; prevWaveR: number; currWaveR: number } {
  if (dt <= 0 || state.phase === 'intact' || state.phase === 'remnant') {
    return { enteredSupernova: false, enteredRemnant: false, prevWaveR: 0, currWaveR: 0 };
  }

  state.phaseElapsed += dt;
  if (state.phase === 'imploding') {
    if (state.phaseElapsed >= 0.48) {
      state.phase = 'supernova';
      state.phaseElapsed = 0;
      state.prevWaveRadius = 0;
      state.waveRadius = 120;
      return { enteredSupernova: true, enteredRemnant: false, prevWaveR: 0, currWaveR: 120 };
    }
    return { enteredSupernova: false, enteredRemnant: false, prevWaveR: 0, currWaveR: 0 };
  }

  state.prevWaveRadius = state.waveRadius;
  const speed = 720;
  state.waveRadius = Math.min(state.maxWaveRadius, state.waveRadius + speed * dt);
  if (state.waveRadius >= state.maxWaveRadius) {
    state.phase = 'remnant';
    state.phaseElapsed = 0;
    return {
      enteredSupernova: false,
      enteredRemnant: true,
      prevWaveR: state.prevWaveRadius,
      currWaveR: state.waveRadius,
    };
  }
  return {
    enteredSupernova: false,
    enteredRemnant: false,
    prevWaveR: state.prevWaveRadius,
    currWaveR: state.waveRadius,
  };
}

export function resetStarDestructionState(state: StarDestructionState): void {
  state.hp = state.maxHp;
  state.instability = 0;
  state.phase = 'intact';
  state.phaseElapsed = 0;
  state.prevWaveRadius = 0;
  state.waveRadius = 0;
}
