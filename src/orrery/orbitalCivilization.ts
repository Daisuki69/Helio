import type { SurfaceStyle } from '../data/systems';

export type CivilizationStatus = 'thriving' | 'alert' | 'evacuating' | 'extinct';

export interface PlanetCivilizationState {
  planetId: string;
  baselinePop: number;
  alivePop: number;
  status: CivilizationStatus;
  defenseSatsMax: number;
  defenseSatsAlive: number;
  defenseCooldownSec: number;
  evacLaunched: boolean;
}

export interface PlanetPopulationSnapshot {
  planetId: string;
  baselinePop: number;
  alivePop: number;
  formatted: string;
  status: CivilizationStatus;
  defenseSatsAlive: number;
  defenseSatsMax: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function getBaselinePopulation(
  planetId: string,
  surfaceStyle: SurfaceStyle
): number {
  const id = planetId.toLowerCase();
  if (id === 'earth') return 8_120_000_000;
  if (id === 'mars') return 18_400_000;
  if (id === 'venus') return 4_600_000;
  if (id === 'jupiter') return 1_900_000;
  if (id === 'saturn') return 3_200_000;
  if (id === 'mercury') return 420_000;
  if (id === 'uranus') return 680_000;
  if (id === 'neptune') return 540_000;
  if (id.includes('dick') || id.includes('phallic')) return 69_420_000;
  if (surfaceStyle === 'earth' || surfaceStyle === 'temperate') return 4_200_000_000;
  if (surfaceStyle === 'ocean') return 920_000_000;
  return 350_000;
}

export function formatPopulationCount(n: number): string {
  const v = Math.max(0, Math.round(n));
  if (v === 0) return '0';
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 1_000_000) {
    const m = v / 1_000_000;
    return m >= 100 ? `${Math.round(m)}M` : `${m.toFixed(1)}M`;
  }
  if (v >= 1_000) return `${Math.round(v / 1_000)}K`;
  return String(v);
}

export function computeLivePopulation(
  baseline: number,
  hp: number,
  maxHp: number,
  scorch: number,
  frost: number,
  isSplitting: boolean,
  destroyed: boolean
): number {
  if (destroyed || baseline <= 0) return 0;
  const hpFrac = clamp(hp / Math.max(1, maxHp), 0, 1);
  const envHazard = clamp(scorch * 0.65 + frost * 0.45 + (isSplitting ? 0.55 : 0), 0, 1);
  const survival = Math.pow(hpFrac, 1.35) * Math.max(0.02, 1 - envHazard * 0.85);
  return Math.max(0, Math.round(baseline * survival));
}

export function createPlanetCivilization(
  planetId: string,
  surfaceStyle: SurfaceStyle
): PlanetCivilizationState {
  const baselinePop = getBaselinePopulation(planetId, surfaceStyle);
  const defenseSatsMax =
    baselinePop >= 1_000_000_000
      ? 6
      : baselinePop >= 10_000_000
        ? 4
        : baselinePop >= 1_000_000
          ? 3
          : 2;
  return {
    planetId,
    baselinePop,
    alivePop: baselinePop,
    status: 'thriving',
    defenseSatsMax,
    defenseSatsAlive: defenseSatsMax,
    defenseCooldownSec: 0,
    evacLaunched: false,
  };
}

export function updatePlanetCivilization(
  civ: PlanetCivilizationState,
  hp: number,
  maxHp: number,
  scorch: number,
  frost: number,
  isSplitting: boolean,
  destroyed: boolean
): void {
  civ.alivePop = computeLivePopulation(
    civ.baselinePop,
    hp,
    maxHp,
    scorch,
    frost,
    isSplitting,
    destroyed
  );
  const hpFrac = clamp(hp / Math.max(1, maxHp), 0, 1);
  if (destroyed || civ.alivePop <= 0) {
    civ.status = 'extinct';
    civ.defenseSatsAlive = 0;
  } else if (hpFrac <= 0.45 || isSplitting) {
    civ.status = 'evacuating';
    civ.evacLaunched = true;
  } else if (hpFrac < 0.94 || scorch > 0.08 || frost > 0.1) {
    civ.status = 'alert';
  } else {
    civ.status = 'thriving';
  }
}

export function findDefenseInterceptTarget(
  px: number,
  py: number,
  pz: number,
  planetRadius: number,
  threats: readonly { x: number; y: number; z: number }[]
): number {
  const maxR = Math.max(120, planetRadius * 4.4);
  const maxRSq = maxR * maxR;
  let bestIdx = -1;
  let bestDistSq = maxRSq;

  for (let i = 0; i < threats.length; i++) {
    const t = threats[i];
    const dx = t.x - px;
    const dy = t.y - py;
    const dz = t.z - pz;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }

  return bestIdx;
}
