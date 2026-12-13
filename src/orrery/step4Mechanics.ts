export interface OrbitSurfaceSnapshot {
  planetId: string;
  hp: number;
  maxHp: number;
  scorchLevel: number;
  frostLevel: number;
  cloudBurn: number;
  isSplitting: boolean;
  starIsRemnant: boolean;
  eclipseFactor: number;
}

export interface PrecarvedCraterSpec {
  x: number;
  z: number;
  radius: number;
  depth: number;
  scorch: number;
}

export interface SurfaceArrivalState {
  planetId: string;
  damageRatio: number;
  scorchLevel: number;
  frostLevel: number;
  cloudBurn: number;
  isSplitting: boolean;
  starIsRemnant: boolean;
  eclipseFactor: number;
  frozenOcean: boolean;
  snowfallIntensity: number;
  ashHaze: number;
  biodomePreDamage: number;
  craters: PrecarvedCraterSpec[];
}

export interface JetpackState {
  fuel: number;
  active: boolean;
  lockedOut: boolean;
  thrustRatio: number;
}

export interface JetpackStepResult {
  accelY: number;
  justDepleted: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function nextRand(seed: { v: number }): number {
  let x = seed.v | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  seed.v = x >>> 0;
  return (seed.v & 0xfffffff) / 0x10000000;
}

export function computeOrbitToSurfaceArrival(
  input: OrbitSurfaceSnapshot
): SurfaceArrivalState {
  const maxHp = Math.max(1, input.maxHp);
  const damageRatio = clamp(1 - clamp(input.hp, 0, maxHp) / maxHp, 0, 1);
  const scorchLevel = clamp(input.scorchLevel, 0, 1);
  const frostLevel = clamp(input.frostLevel, 0, 1);
  const cloudBurn = clamp(input.cloudBurn, 0, 1);
  const eclipseFactor = clamp(input.eclipseFactor, 0, 1);

  const severity = clamp(
    damageRatio * 0.8 + scorchLevel * 0.4 + (input.isSplitting ? 0.35 : 0),
    0,
    1
  );

  const craters: PrecarvedCraterSpec[] = [];
  if (damageRatio >= 0.08 || scorchLevel >= 0.12 || input.isSplitting) {
    const count = clamp(
      Math.round(1 + severity * 4 + (input.isSplitting ? 1 : 0)),
      2,
      5
    );
    const rng = { v: hashSeed(input.planetId) || 1337 };
    for (let i = 0; i < count; i++) {
      const baseAngle = (i / count) * Math.PI * 2 + (nextRand(rng) - 0.5) * 0.72;
      const dist = 26 + nextRand(rng) * 60;
      const radius = 6.5 + severity * 7.5 + nextRand(rng) * 3.8;
      const depth = 1.45 + severity * 2.4 + nextRand(rng) * 0.9;
      const scorch = clamp(0.55 + scorchLevel * 0.4 + severity * 0.25, 0.45, 1);
      craters.push({
        x: Math.cos(baseAngle) * dist,
        z: Math.sin(baseAngle) * dist,
        radius,
        depth,
        scorch,
      });
    }
  }

  const frozenOcean = frostLevel >= 0.25;
  const snowfallIntensity = frozenOcean
    ? clamp((frostLevel - 0.15) * 1.15, 0.2, 1)
    : 0;
  const ashHaze = clamp(
    damageRatio * 0.75 + scorchLevel * 0.45 + (input.isSplitting ? 0.35 : 0),
    0,
    1
  );
  const biodomePreDamage = clamp(
    damageRatio * 0.85 + (input.isSplitting ? 0.25 : 0),
    0,
    0.95
  );

  return {
    planetId: input.planetId,
    damageRatio,
    scorchLevel,
    frostLevel,
    cloudBurn,
    isSplitting: input.isSplitting,
    starIsRemnant: input.starIsRemnant,
    eclipseFactor,
    frozenOcean,
    snowfallIntensity,
    ashHaze,
    biodomePreDamage,
    craters,
  };
}

export function computeEclipseFactor(
  pointX: number,
  pointY: number,
  pointZ: number,
  sunX: number,
  sunY: number,
  sunZ: number,
  moonX: number,
  moonY: number,
  moonZ: number,
  moonRadius: number
): number {
  if (moonRadius <= 0.01) return 0;
  const lx = sunX - pointX;
  const ly = sunY - pointY;
  const lz = sunZ - pointZ;
  const distSun = Math.hypot(lx, ly, lz);
  if (distSun <= 0.001) return 0;
  const invDist = 1 / distSun;
  const dx = lx * invDist;
  const dy = ly * invDist;
  const dz = lz * invDist;

  const mx = moonX - pointX;
  const my = moonY - pointY;
  const mz = moonZ - pointZ;
  const t = mx * dx + my * dy + mz * dz;
  if (t <= 0 || t >= distSun) return 0;

  const px = mx - dx * t;
  const py = my - dy * t;
  const pz = mz - dz * t;
  const perpDist = Math.hypot(px, py, pz);

  const umbraR = moonRadius * 0.84;
  const penumbraR = Math.min(moonRadius * 1.92, moonRadius * 1.45 + t * 0.014);
  return 1 - smoothstep(umbraR, penumbraR, perpDist);
}

export function createJetpackState(): JetpackState {
  return {
    fuel: 1,
    active: false,
    lockedOut: false,
    thrustRatio: 0,
  };
}

export function stepJetpack(
  state: JetpackState,
  held: boolean,
  grounded: boolean,
  dt: number,
  gravity: number
): JetpackStepResult {
  const safeDt = clamp(dt, 0, 0.1);
  if (grounded) {
    state.active = false;
    state.thrustRatio = 0;
    state.fuel = clamp(state.fuel + safeDt * 0.44, 0, 1);
    if (state.fuel >= 0.22) {
      state.lockedOut = false;
    }
    return { accelY: 0, justDepleted: false };
  }

  if (held && !state.lockedOut && state.fuel > 0.001) {
    state.active = true;
    state.fuel = clamp(state.fuel - safeDt * 0.34, 0, 1);
    if (state.fuel <= 0.001) {
      state.fuel = 0;
      state.active = false;
      state.lockedOut = true;
      state.thrustRatio = 0;
      return { accelY: 0, justDepleted: true };
    }
    state.thrustRatio = 1;
    const effectiveGravity = Math.max(1.2, gravity);
    return {
      accelY: effectiveGravity * 1.92 + 11.2,
      justDepleted: false,
    };
  }

  state.active = false;
  state.thrustRatio = 0;
  if (!held) {
    state.fuel = clamp(state.fuel + safeDt * 0.08, 0, 1);
    if (state.fuel >= 0.25) {
      state.lockedOut = false;
    }
  }
  return { accelY: 0, justDepleted: false };
}

export function recomputeTerrainPatchNormals(
  positions: Float32Array,
  normals: Float32Array,
  segments: number,
  span: number,
  minCol: number,
  maxCol: number,
  minRow: number,
  maxRow: number
): void {
  const side = segments + 1;
  const cellSize = span / Math.max(1, segments);
  const c0 = Math.max(0, minCol - 1);
  const c1 = Math.min(segments, maxCol + 1);
  const r0 = Math.max(0, minRow - 1);
  const r1 = Math.min(segments, maxRow + 1);

  for (let row = r0; row <= r1; row++) {
    const rPrev = row > 0 ? row - 1 : 0;
    const rNext = row < segments ? row + 1 : segments;
    const dz = (rNext - rPrev) * cellSize;
    const rowOff = row * side;
    const prevRowOff = rPrev * side;
    const nextRowOff = rNext * side;

    for (let col = c0; col <= c1; col++) {
      const cPrev = col > 0 ? col - 1 : 0;
      const cNext = col < segments ? col + 1 : segments;
      const dx = (cNext - cPrev) * cellSize;

      const hL = positions[(rowOff + cPrev) * 3 + 1];
      const hR = positions[(rowOff + cNext) * 3 + 1];
      const hU = positions[(prevRowOff + col) * 3 + 1];
      const hD = positions[(nextRowOff + col) * 3 + 1];

      const nx = -(hR - hL) * dz;
      const ny = dx * dz;
      const nz = -(hD - hU) * dx;
      const invLen = 1 / Math.max(1e-6, Math.hypot(nx, ny, nz));

      const out = (rowOff + col) * 3;
      normals[out] = nx * invLen;
      normals[out + 1] = ny * invLen;
      normals[out + 2] = nz * invLen;
    }
  }
}
