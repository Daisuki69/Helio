/**
 * Pure camera orbit, logarithmic zoom, and telephoto cloud-dive descent math.
 * Decoupled from Three.js for deterministic verification via node:test.
 */

export interface DescentMetrics {
  entryThreshold: number;
  warnRadius: number;
  altitudeAboveSurface: number;
  progress: number; // 0 (outer horizon buildup) -> 1 (brief billowing cloud fly-through into landing)
  cloudVeilOpacity: number; // 0 -> 0.96 thickening swirling cloud mist inside cloud deck
  targetFovDeg: number; // 30 deg telephoto space lens -> 19 deg flattened horizon plunge
}

export const BASE_SPACE_FOV_DEG = 28;
export const MIN_DIVE_FOV_DEG = 16;
export const MIN_SUN_SKIM_FOV_DEG = 10.5;

export interface SpringStepResult {
  value: number;
  velocity: number;
}

export function stepCriticallyDampedSpring(
  current: number,
  velocity: number,
  target: number,
  omega: number,
  dt: number
): SpringStepResult {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const safeOmega = Math.max(0.1, omega);
  const delta = current - target;
  const exp = Math.exp(-safeOmega * safeDt);
  const nextVal = target + (delta + (velocity + safeOmega * delta) * safeDt) * exp;
  const nextVel = (velocity - (velocity + safeOmega * delta) * safeOmega * safeDt) * exp;
  return { value: nextVal, velocity: nextVel };
}

function smootherstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function getPlanetEntryThreshold(
  planetRadius: number,
  shapeVariant?: 'sphere' | 'phallic' | 'vagina'
): number {
  if (shapeVariant === 'phallic') {
    return planetRadius * 1.38;
  }
  // Triggers inside the surface-hugging cumulus cloud deck (1.0068R), cleanly above 3D peaks
  return planetRadius * 1.0055;
}

export function computeDescentMetrics(
  distanceFromCenter: number,
  planetRadius: number,
  shapeVariant?: 'sphere' | 'phallic' | 'vagina'
): DescentMetrics {
  const entryThreshold = getPlanetEntryThreshold(planetRadius, shapeVariant);
  const warnRadius = planetRadius * (shapeVariant === 'phallic' ? 3.2 : 2.65);
  const span = Math.max(0.01, warnRadius - entryThreshold);
  const progress = clamp((warnRadius - distanceFromCenter) / span, 0, 1);

  // Keep horizon, ocean glint, and 3D terrain crisp until flying directly into the hugging cloud deck (1.012R -> 1.0055R)
  const cloudStart = planetRadius * (shapeVariant === 'phallic' ? 1.48 : 1.012);
  const cloudT = clamp(
    (cloudStart - distanceFromCenter) / Math.max(0.005, cloudStart - entryThreshold),
    0,
    1
  );
  const cloudVeilOpacity = Math.pow(cloudT, 1.15) * 0.94;

  const fovT = clamp((progress - 0.04) / 0.72, 0, 1);
  const smoothFovT = smootherstep01(fovT);
  const targetFovDeg =
    BASE_SPACE_FOV_DEG - smoothFovT * (BASE_SPACE_FOV_DEG - MIN_DIVE_FOV_DEG);

  return {
    entryThreshold,
    warnRadius,
    altitudeAboveSurface: Math.max(0, distanceFromCenter - planetRadius),
    progress,
    cloudVeilOpacity,
    targetFovDeg,
  };
}

/**
 * Logarithmic mouse-wheel zoom: sweeping across deep space, ultra-fine precision skimming clouds.
 */
export function computeLogZoomDistance(
  currentDist: number,
  minDist: number,
  maxDist: number,
  wheelDeltaY: number
): number {
  const clampedWheel = clamp(wheelDeltaY, -220, 220);
  const scale = Math.exp(clampedWheel * 0.00145);
  return clamp(currentDist * scale, minDist, maxDist);
}

/**
 * Computes Cartesian world position on a sphere around a target body.
 */
export function computeOrbitFocusPosition(
  centerX: number,
  centerY: number,
  centerZ: number,
  azimuthRad: number,
  elevationRad: number,
  distance: number
): { x: number; y: number; z: number } {
  const el = clamp(elevationRad, -1.42, 1.42);
  const cosEl = Math.cos(el);
  return {
    x: centerX + distance * cosEl * Math.sin(azimuthRad),
    y: centerY + distance * Math.sin(el),
    z: centerZ + distance * cosEl * Math.cos(azimuthRad),
  };
}

export function computeSunlitOrbitAzimuth(
  planetX: number,
  planetZ: number,
  reliefOffsetRad = 0.16
): number {
  if (Math.hypot(planetX, planetZ) <= 0.01) {
    return 0.65;
  }
  return Math.atan2(-planetX, -planetZ) + reliefOffsetRad;
}

export interface StarApproachMetrics {
  warnRadius: number;
  minRadius: number;
  progress: number;
  targetFovDeg: number;
}

export function computeStarApproachMetrics(
  distanceFromCenter: number,
  starRadius: number
): StarApproachMetrics {
  const safeR = Math.max(0.1, starRadius);
  const warnRadius = safeR * 3.6;
  const minRadius = safeR * 1.028;
  const span = Math.max(0.01, warnRadius - minRadius);
  const progress = clamp((warnRadius - distanceFromCenter) / span, 0, 1);
  const fovT = clamp((progress - 0.04) / 0.84, 0, 1);
  const smoothFovT = smootherstep01(fovT);
  const targetFovDeg =
    BASE_SPACE_FOV_DEG - smoothFovT * (BASE_SPACE_FOV_DEG - MIN_SUN_SKIM_FOV_DEG);
  return { warnRadius, minRadius, progress, targetFovDeg };
}

export function computeSpaceFlightRamp(holdSeconds: number): number {
  if (!Number.isFinite(holdSeconds) || holdSeconds <= 0) return 1;
  return 1 + Math.min(1.0, Math.pow(holdSeconds, 3.0) * 0.005);
}
