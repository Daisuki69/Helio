import * as THREE from 'three';
import type { PlanetData } from '../data/systems';

export interface LiveOrbitalState {
  trueAnomalyRad: number;
  trueAnomalyDeg: number;
  heliocentricDistanceAU: number;
  instantVelocityKmS: number;
  orbitalProgress: number; // 0..1
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
// Standard gravitational parameter of the Sun in AU^3 / day^2: 2.959122082855911e-4
// Using vis-viva scaling directly relative to meanVelocityKmS and semiMajorAxisAU:
// v(r) = v_mean * sqrt(2a/r - 1)  (exact for Keplerian ellipses where v_mean ≈ sqrt(GM/a))

/**
 * Solves Kepler's equation M = E - e * sin(E) via Newton-Raphson iteration.
 */
export function solveEccentricAnomaly(meanAnomaly: number, eccentricity: number): number {
  const M = ((meanAnomaly % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  let E = eccentricity < 0.8 ? M : Math.PI;
  for (let i = 0; i < 6; i++) {
    const f = E - eccentricity * Math.sin(E) - M;
    const fPrime = 1 - eccentricity * Math.cos(E);
    const delta = f / fPrime;
    E -= delta;
    if (Math.abs(delta) < 1e-7) break;
  }
  return E;
}

/**
 * Computes 3D visual position (written into `outPos` to guarantee zero GC allocations)
 * and optionally populates `outTelemetry` with real physical Keplerian values.
 */
export function evaluateKeplerOrbit(
  planet: PlanetData,
  simDays: number,
  outPos: THREE.Vector3,
  outTelemetry?: LiveOrbitalState
): void {
  const n = (Math.PI * 2) / planet.orbitalPeriodDays;
  const M = planet.initialMeanAnomalyRad + n * simDays;
  const e = planet.eccentricity;
  const E = solveEccentricAnomaly(M, e);

  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const sqrtOneMinusESq = Math.sqrt(Math.max(1e-6, 1 - e * e));

  // True anomaly nu
  const nu = Math.atan2(sqrtOneMinusESq * sinE, cosE - e);

  // Orbital plane coordinates (visual semi-major axis aVis)
  const aVis = planet.orbitRadiusVisual;
  const xOrb = aVis * (cosE - e);
  const zOrb = aVis * sqrtOneMinusESq * sinE;

  // Apply 3D orbital orientation: omega (arg of periapsis), i (inclination), Omega (ascending node)
  const omega = planet.argPeriapsisDeg * DEG2RAD;
  const inc = planet.inclinationDeg * DEG2RAD;
  const Omega = planet.longitudeAscendingNodeDeg * DEG2RAD;

  const cosO = Math.cos(Omega);
  const sinO = Math.sin(Omega);
  const cosw = Math.cos(omega);
  const sinw = Math.sin(omega);
  const cosi = Math.cos(inc);
  const sini = Math.sin(inc);

  // Rotate by omega in orbital plane (X-Z plane, Y up)
  const x1 = xOrb * cosw - zOrb * sinw;
  const z1 = xOrb * sinw + zOrb * cosw;

  // Tilt by inclination around X axis
  const x2 = x1;
  const y2 = z1 * sini;
  const z2 = z1 * cosi;

  // Rotate by Longitude of Ascending Node around Y axis
  outPos.set(x2 * cosO - z2 * sinO, y2, x2 * sinO + z2 * cosO);

  if (outTelemetry) {
    const rAU = planet.semiMajorAxisAU * (1 - e * cosE);
    const visVivaFactor = Math.sqrt(Math.max(0.01, (2 * planet.semiMajorAxisAU) / rAU - 1));
    const normNu = ((nu % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

    outTelemetry.trueAnomalyRad = normNu;
    outTelemetry.trueAnomalyDeg = normNu * RAD2DEG;
    outTelemetry.heliocentricDistanceAU = rAU;
    outTelemetry.instantVelocityKmS = planet.meanVelocityKmS * visVivaFactor;
    outTelemetry.orbitalProgress = normNu / (Math.PI * 2);
  }
}

/**
 * Generates vertices along the exact 3D Keplerian ellipse for an orbit line.
 */
export function buildOrbitCurvePoints(planet: PlanetData, segments = 192): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const e = planet.eccentricity;
  const aVis = planet.orbitRadiusVisual;
  const sqrtOneMinusESq = Math.sqrt(Math.max(1e-6, 1 - e * e));

  const omega = planet.argPeriapsisDeg * DEG2RAD;
  const inc = planet.inclinationDeg * DEG2RAD;
  const Omega = planet.longitudeAscendingNodeDeg * DEG2RAD;

  const cosO = Math.cos(Omega);
  const sinO = Math.sin(Omega);
  const cosw = Math.cos(omega);
  const sinw = Math.sin(omega);
  const cosi = Math.cos(inc);
  const sini = Math.sin(inc);

  for (let i = 0; i <= segments; i++) {
    const E = (i / segments) * Math.PI * 2;
    const xOrb = aVis * (Math.cos(E) - e);
    const zOrb = aVis * sqrtOneMinusESq * Math.sin(E);

    const x1 = xOrb * cosw - zOrb * sinw;
    const z1 = xOrb * sinw + zOrb * cosw;

    const y2 = z1 * sini;
    const z2 = z1 * cosi;

    pts.push(new THREE.Vector3(x1 * cosO - z2 * sinO, y2, x1 * sinO + z2 * cosO));
  }

  return pts;
}

/**
 * Formats J2000-based simulated epoch date from elapsed simulation days.
 */
export function formatSimDate(simDays: number): string {
  // Base epoch: 2026-01-01T00:00:00Z
  const baseMs = Date.UTC(2026, 0, 1);
  const currentMs = baseMs + simDays * 86400_000;
  const d = new Date(currentMs);
  if (Number.isNaN(d.getTime())) {
    const yrs = Math.floor(2026 + simDays / 365.25);
    return `Year ${yrs}`;
  }
  const year = d.getUTCFullYear();
  const month = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year} ${month} ${day}`;
}
