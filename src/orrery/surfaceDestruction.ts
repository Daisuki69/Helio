export interface SurfaceTerrainGrid {
  segments: number;
  span: number;
  maxDepth: number;
  baseHeights: Float32Array;
  craterOffsets: Float32Array;
  scorch: Float32Array;
  baseColors: Float32Array;
  dirty: boolean;
}

export interface DestructibleStructure {
  id: string;
  kind: 'biodome' | 'beacon' | 'tree' | 'boulder' | 'crystal';
  x: number;
  y: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
  glassBroken: boolean;
  destroyed: boolean;
  instanceIndex: number;
  colliderIndices: number[];
  boxColliderIndices?: number[];
}

export interface StructureDamageEvent {
  structure: DestructibleStructure;
  brokeGlass: boolean;
  destroyedNow: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createSurfaceTerrainGrid(
  segments: number,
  span: number,
  maxDepth: number,
  initialPositions: ArrayLike<number>,
  initialColors: ArrayLike<number>
): SurfaceTerrainGrid {
  const side = segments + 1;
  const count = side * side;
  const baseHeights = new Float32Array(count);
  const craterOffsets = new Float32Array(count);
  const scorch = new Float32Array(count);
  const baseColors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    baseHeights[i] = initialPositions[i * 3 + 1] ?? 0;
    baseColors[i * 3] = initialColors[i * 3] ?? 0.5;
    baseColors[i * 3 + 1] = initialColors[i * 3 + 1] ?? 0.5;
    baseColors[i * 3 + 2] = initialColors[i * 3 + 2] ?? 0.5;
  }

  return {
    segments,
    span,
    maxDepth: Math.max(0.2, maxDepth),
    baseHeights,
    craterOffsets,
    scorch,
    baseColors,
    dirty: false,
  };
}

export function sampleTerrainOffset(
  grid: SurfaceTerrainGrid,
  x: number,
  z: number
): number {
  const half = grid.span * 0.5;
  const u = clamp((x + half) / grid.span, 0, 1) * grid.segments;
  const v = clamp((z + half) / grid.span, 0, 1) * grid.segments;
  const side = grid.segments + 1;
  const c0 = Math.min(grid.segments - 1, Math.floor(u));
  const r0 = Math.min(grid.segments - 1, Math.floor(v));
  const fx = u - c0;
  const fz = v - r0;

  const h00 = grid.craterOffsets[r0 * side + c0];
  const h10 = grid.craterOffsets[r0 * side + c0 + 1];
  const h01 = grid.craterOffsets[(r0 + 1) * side + c0];
  const h11 = grid.craterOffsets[(r0 + 1) * side + c0 + 1];

  const top = h00 + (h10 - h00) * fx;
  const bot = h01 + (h11 - h01) * fx;
  return top + (bot - top) * fz;
}

export function applySurfaceTerrainCrater(
  grid: SurfaceTerrainGrid,
  cx: number,
  cz: number,
  radius: number,
  depth: number,
  scorchStrength: number,
  outPositions: Float32Array,
  outColors: Float32Array
): { affectedCount: number; maxCraterDepth: number } {
  const half = grid.span * 0.5;
  const side = grid.segments + 1;
  const cellSize = grid.span / grid.segments;
  const outerR = radius * 1.42;

  const minCol = Math.max(0, Math.floor((cx - outerR + half) / cellSize));
  const maxCol = Math.min(grid.segments, Math.ceil((cx + outerR + half) / cellSize));
  const minRow = Math.max(0, Math.floor((cz - outerR + half) / cellSize));
  const maxRow = Math.min(grid.segments, Math.ceil((cz + outerR + half) / cellSize));

  let affectedCount = 0;
  let maxCraterDepth = 0;

  for (let row = minRow; row <= maxRow; row++) {
    const vz = -half + row * cellSize;
    const dz = vz - cz;
    for (let col = minCol; col <= maxCol; col++) {
      const vx = -half + col * cellSize;
      const dx = vx - cx;
      const dist = Math.hypot(dx, dz);
      if (dist > outerR) continue;

      const idx = row * side + col;
      const u = dist / Math.max(0.5, radius);

      if (u < 1.0) {
        const bowl = 0.5 * (1 + Math.cos(u * Math.PI));
        const nextOff = clamp(
          grid.craterOffsets[idx] - depth * bowl,
          -grid.maxDepth,
          0.95
        );
        grid.craterOffsets[idx] = nextOff;
        const sAdd = (0.45 + bowl * 0.65) * scorchStrength;
        grid.scorch[idx] = clamp(Math.max(grid.scorch[idx], sAdd), 0, 1);
        if (-nextOff > maxCraterDepth) maxCraterDepth = -nextOff;
      } else {
        const rimT = (u - 1.0) / 0.42;
        const rimLift = Math.sin(clamp(rimT, 0, 1) * Math.PI) * depth * 0.24;
        grid.craterOffsets[idx] = clamp(
          grid.craterOffsets[idx] + rimLift,
          -grid.maxDepth,
          0.95
        );
        grid.scorch[idx] = clamp(
          Math.max(grid.scorch[idx], Math.sin(clamp(rimT, 0, 1) * Math.PI) * scorchStrength * 0.52),
          0,
          1
        );
      }

      outPositions[idx * 3 + 1] = grid.baseHeights[idx] + grid.craterOffsets[idx];
      const sc = grid.scorch[idx];
      const ember = Math.max(0, (sc - 0.72) / 0.28);
      const bR = grid.baseColors[idx * 3];
      const bG = grid.baseColors[idx * 3 + 1];
      const bB = grid.baseColors[idx * 3 + 2];
      outColors[idx * 3] = clamp(bR * (1 - sc * 0.78) + 0.08 * sc + ember * 0.65, 0, 1);
      outColors[idx * 3 + 1] = clamp(bG * (1 - sc * 0.84) + 0.05 * sc + ember * 0.22, 0, 1);
      outColors[idx * 3 + 2] = clamp(bB * (1 - sc * 0.88) + 0.04 * sc, 0, 1);
      affectedCount++;
    }
  }

  if (affectedCount > 0) {
    grid.dirty = true;
  }
  return { affectedCount, maxCraterDepth };
}

export function resetSurfaceTerrainGrid(
  grid: SurfaceTerrainGrid,
  outPositions: Float32Array,
  outColors: Float32Array
): void {
  const count = grid.baseHeights.length;
  grid.craterOffsets.fill(0);
  grid.scorch.fill(0);
  for (let i = 0; i < count; i++) {
    outPositions[i * 3 + 1] = grid.baseHeights[i];
    outColors[i * 3] = grid.baseColors[i * 3];
    outColors[i * 3 + 1] = grid.baseColors[i * 3 + 1];
    outColors[i * 3 + 2] = grid.baseColors[i * 3 + 2];
  }
  grid.dirty = true;
}

export function applyStructureBlastDamage(
  structures: readonly DestructibleStructure[],
  cx: number,
  cz: number,
  radius: number,
  baseDamage: number
): StructureDamageEvent[] {
  if (baseDamage <= 0 || radius <= 0) return [];
  const events: StructureDamageEvent[] = [];

  for (let i = 0; i < structures.length; i++) {
    const s = structures[i];
    if (s.destroyed) continue;
    const dist = Math.hypot(s.x - cx, s.z - cz);
    const effDist = Math.max(0, dist - s.radius);
    if (effDist > radius) continue;

    const falloff = 1 - (effDist / radius) * 0.55;
    const dmg = Math.round(baseDamage * falloff);
    if (dmg <= 0) continue;

    s.hp = Math.max(0, s.hp - dmg);
    let brokeGlass = false;
    let destroyedNow = false;

    if (s.kind === 'biodome' && !s.glassBroken && s.hp <= s.maxHp * 0.5) {
      s.glassBroken = true;
      brokeGlass = true;
    }
    if (s.hp <= 0) {
      s.destroyed = true;
      destroyedNow = true;
    }

    if (brokeGlass || destroyedNow) {
      events.push({ structure: s, brokeGlass, destroyedNow });
    }
  }

  return events;
}
