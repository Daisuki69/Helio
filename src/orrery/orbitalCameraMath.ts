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

export const BASE_SPACE_FOV_DEG = 30;
export const MIN_DIVE_FOV_DEG = 19;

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
  // Triggers cleanly after briefly entering the billowing cumulus deck (1.028R), well above 3D peaks
  return planetRadius * 1.024;
}

export function computeDescentMetrics(
  distanceFromCenter: number,
  planetRadius: number,
  shapeVariant?: 'sphere' | 'phallic' | 'vagina'
): DescentMetrics {
  const entryThreshold = getPlanetEntryThreshold(planetRadius, shapeVariant);
  const warnRadius = planetRadius * (shapeVariant === 'phallic' ? 3.2 : 2.85);
  const span = Math.max(0.01, warnRadius - entryThreshold);
  const progress = clamp((warnRadius - distanceFromCenter) / span, 0, 1);

  // Keep horizon, ocean glint, and 3D cloud fly-through crystal-clear until plunging into dense cumulus (1.042R -> 1.024R)
  const cloudStart = planetRadius * (shapeVariant === 'phallic' ? 1.48 : 1.042);
  const cloudT = clamp((cloudStart - distanceFromCenter) / Math.max(0.01, cloudStart - entryThreshold), 0, 1);
  const cloudVeilOpacity = Math.pow(cloudT, 1.15) * 0.95;

  // Telephoto FOV narrows smoothly (30 -> 19 deg) so planets loom vast and horizons flatten naturally
  const fovT = clamp((progress - 0.3) / 0.7, 0, 1);
  const smoothFovT = fovT * fovT * (3 - 2 * fovT);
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
