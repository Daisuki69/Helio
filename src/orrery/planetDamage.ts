/**
 * Pure real-time 3D planetary crust deformation engine ("Solar Smash" cratering,
 * molten trench carving, railgun through-bores, and glacial cryo-freezing).
 *
 * Decoupled from Three.js so geometry mutations can be unit-tested via node:test.
 */

export interface PlanetCrustBuffer {
  radius: number;
  vertexCount: number;
  unitNormals: Float32Array;
  restRadii: Float32Array;
  craterDepth: Float32Array; // positive = inward depression (0..0.46), negative = slight outward rim/ice (-0.032..0)
  scorch: Float32Array; // 0 = pristine, 0..0.45 = charred obsidian rim, 0.45..1 = glowing molten lava
  frost: Float32Array; // 0 = unfrozen, 0..1 = crystalline glacial ice sheet
  scarHits: number;
}

export interface CrustDeformResult {
  affectedCount: number;
  maxDepth: number;
  coreExposed: boolean;
  frostChanged: boolean;
}

const MAX_CRATER_DEPTH = 0.46;
const MIN_OUTWARD_BUMP = -0.032;
const MANTLE_EXPOSE_DEPTH = 0.058;

export function createPlanetCrustBuffer(
  radius: number,
  initialPositions: ArrayLike<number>
): PlanetCrustBuffer {
  const vertexCount = Math.floor(initialPositions.length / 3);
  const unitNormals = new Float32Array(vertexCount * 3);
  const restRadii = new Float32Array(vertexCount);
  const craterDepth = new Float32Array(vertexCount);
  const scorch = new Float32Array(vertexCount);
  const frost = new Float32Array(vertexCount);

  for (let i = 0; i < vertexCount; i++) {
    const i3 = i * 3;
    const x = initialPositions[i3];
    const y = initialPositions[i3 + 1];
    const z = initialPositions[i3 + 2];
    const len = Math.hypot(x, y, z) || radius || 1;
    restRadii[i] = len;
    unitNormals[i3] = x / len;
    unitNormals[i3 + 1] = y / len;
    unitNormals[i3 + 2] = z / len;
  }

  return {
    radius,
    vertexCount,
    unitNormals,
    restRadii,
    craterDepth,
    scorch,
    frost,
    scarHits: 0,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function computeLatitudeBounds(iy: number, angularLimitRad: number): {
  clampedAlpha: number;
  cosLim: number;
  minY: number;
  maxY: number;
} {
  const clampedAlpha = Math.min(Math.PI, Math.max(0, angularLimitRad));
  const cosLim = Math.cos(clampedAlpha);
  const phi0 = Math.acos(clamp(iy, -1, 1));
  const minY = Math.cos(Math.min(Math.PI, phi0 + clampedAlpha)) - 1e-4;
  const maxY = Math.cos(Math.max(0, phi0 - clampedAlpha)) + 1e-4;
  return { clampedAlpha, cosLim, minY, maxY };
}

function writeVertexState(
  buf: PlanetCrustBuffer,
  index: number,
  outPositions: Float32Array,
  outColors: Float32Array,
  outFrostPositions?: Float32Array
): void {
  const i3 = index * 3;
  const nx = buf.unitNormals[i3];
  const ny = buf.unitNormals[i3 + 1];
  const nz = buf.unitNormals[i3 + 2];

  // Radial displacement relative to natural 3D terrain elevation (restRadii)
  const iceLift = buf.frost[index] * 0.016;
  const baseR = buf.restRadii[index];
  const r = baseR * (1 - buf.craterDepth[index]) + buf.radius * iceLift;
  outPositions[i3] = nx * r;
  outPositions[i3 + 1] = ny * r;
  outPositions[i3 + 2] = nz * r;

  // Dynamic 3D glacial ice sheet: smoothly emerges through raised terrain, tucked under craters when melted
  const f = buf.frost[index];
  if (outFrostPositions) {
    const restScale = baseR / Math.max(1e-5, buf.radius);
    const hiddenR = Math.max(0.5, restScale - Math.max(0, buf.craterDepth[index]) - 0.025);
    const topR = Math.max(1.018, restScale + 0.014);
    const frostR = buf.radius * (hiddenR + Math.pow(f, 0.72) * (topR - hiddenR));
    outFrostPositions[i3] = nx * frostR;
    outFrostPositions[i3 + 1] = ny * frostR;
    outFrostPositions[i3 + 2] = nz * frostR;
  }

  // Vertex color modulation (multiplies procedural PBR albedo texture)
  const s = buf.scorch[index];
  let cr = 1;
  let cg = 1;
  let cb = 1;

  if (s > 0.001) {
    // Crisp dark charred obsidian & ember crust around crater rims & trenches
    const charT = clamp(s * 1.15, 0, 1);
    cr = 1 + (0.26 - 1) * charT;
    cg = 1 + (0.14 - 1) * charT;
    cb = 1 + (0.11 - 1) * charT;
  }

  if (f > 0.001) {
    const iceR = 0.72 + f * 0.14;
    const iceG = 0.92 + f * 0.06;
    const iceB = 1.0;
    const mix = clamp(f * 0.9, 0, 0.92);
    cr = cr + (iceR - cr) * mix;
    cg = cg + (iceG - cg) * mix;
    cb = cb + (iceB - cb) * mix;
  }

  outColors[i3] = cr;
  outColors[i3 + 1] = cg;
  outColors[i3 + 2] = cb;
}

/**
 * Carves a physical 3D impact crater or molten trench at a local-space surface direction.
 * Features a smooth depressed bowl, raised outer ejecta rim, charred border, exposed magma mantle,
 * and automatic melting of any pre-existing Cryo frost in the blast zone.
 */
export function applySurfaceCrater(
  buf: PlanetCrustBuffer,
  dirX: number,
  dirY: number,
  dirZ: number,
  angularRadiusRad: number,
  depthStrength: number,
  scorchStrength: number,
  outPositions: Float32Array,
  outColors: Float32Array,
  outFrostPositions?: Float32Array
): CrustDeformResult {
  const len = Math.hypot(dirX, dirY, dirZ);
  if (len < 1e-6) {
    return { affectedCount: 0, maxDepth: 0, coreExposed: false, frostChanged: false };
  }
  const ix = dirX / len;
  const iy = dirY / len;
  const iz = dirZ / len;

  const rimOuter = angularRadiusRad * 1.24;
  const { cosLim: cosOuter, minY, maxY } = computeLatitudeBounds(iy, rimOuter);
  let affectedCount = 0;
  let maxDepth = 0;
  let frostChanged = false;

  for (let i = 0; i < buf.vertexCount; i++) {
    const i3 = i * 3;
    const ny = buf.unitNormals[i3 + 1];
    if (ny < minY || ny > maxY) continue;

    const dot =
      buf.unitNormals[i3] * ix +
      ny * iy +
      buf.unitNormals[i3 + 2] * iz;

    if (dot < cosOuter) continue;

    const angle = Math.acos(clamp(dot, -1, 1));
    if (angle > rimOuter) continue;

    affectedCount++;
    const u = angle / Math.max(1e-4, angularRadiusRad);

    if (u <= 1.0) {
      // Smooth crater bowl profile (deepest at center, zero at u = 1)
      const bowl = 0.5 * (1 + Math.cos(u * Math.PI));
      const addDepth = bowl * depthStrength;
      const nextDepth = clamp(buf.craterDepth[i] + addDepth, MIN_OUTWARD_BUMP, MAX_CRATER_DEPTH);
      buf.craterDepth[i] = nextDepth;
      if (nextDepth > maxDepth) maxDepth = nextDepth;

      // Scorch strongest inside bowl; melts any glacial frost cleanly
      const addScorch = (0.4 + bowl * 0.85) * scorchStrength;
      buf.scorch[i] = clamp(Math.max(buf.scorch[i], addScorch) + bowl * scorchStrength * 0.25, 0, 1);
      if (buf.frost[i] > 0) {
        buf.frost[i] = Math.max(0, buf.frost[i] - (0.65 + bowl * 0.9));
        frostChanged = true;
      }
    } else {
      // Raised ejecta rim collar (u in 1.0 .. 1.24)
      const rimT = (u - 1.0) / 0.24;
      const rimProfile = Math.sin(rimT * Math.PI);
      const lift = rimProfile * Math.min(0.028, depthStrength * 0.14);
      if (buf.craterDepth[i] < 0.04) {
        buf.craterDepth[i] = clamp(buf.craterDepth[i] - lift, MIN_OUTWARD_BUMP, MAX_CRATER_DEPTH);
      }
      buf.scorch[i] = clamp(
        Math.max(buf.scorch[i], rimProfile * scorchStrength * 0.48),
        0,
        1
      );
      if (buf.frost[i] > 0) {
        buf.frost[i] = Math.max(0, buf.frost[i] - rimProfile * 0.45);
        frostChanged = true;
      }
    }

    writeVertexState(buf, i, outPositions, outColors, outFrostPositions);
  }

  if (affectedCount > 0) {
    buf.scarHits++;
  }

  return {
    affectedCount,
    maxDepth,
    coreExposed: maxDepth >= MANTLE_EXPOSE_DEPTH,
    frostChanged,
  };
}

/**
 * Punches a hypervelocity through-and-through bore (Railgun):
 * carves a clean entry shaft on the impact face AND blows a wider molten exit crater
 * straight out the opposite side of the planet!
 */
export function applyThroughBore(
  buf: PlanetCrustBuffer,
  entryDirX: number,
  entryDirY: number,
  entryDirZ: number,
  exitDirX: number,
  exitDirY: number,
  exitDirZ: number,
  angularRadiusRad: number,
  depthStrength: number,
  outPositions: Float32Array,
  outColors: Float32Array,
  outFrostPositions?: Float32Array
): CrustDeformResult {
  const entry = applySurfaceCrater(
    buf,
    entryDirX,
    entryDirY,
    entryDirZ,
    angularRadiusRad,
    depthStrength,
    0.95,
    outPositions,
    outColors,
    outFrostPositions
  );
  const exit = applySurfaceCrater(
    buf,
    exitDirX,
    exitDirY,
    exitDirZ,
    angularRadiusRad * 1.28,
    Math.min(MAX_CRATER_DEPTH, depthStrength * 1.18),
    1.0,
    outPositions,
    outColors,
    outFrostPositions
  );

  return {
    affectedCount: entry.affectedCount + exit.affectedCount,
    maxDepth: Math.max(entry.maxDepth, exit.maxDepth),
    coreExposed: entry.coreExposed || exit.coreExposed,
    frostChanged: entry.frostChanged || exit.frostChanged,
  };
}

/**
 * Flash-freezes a region of the planet's surface into glistening glacial ice (Cryo Ray).
 * Zero structural destruction: cools glowing lava scars and raises 3D glacial ice sheets.
 */
export function applySurfaceFreeze(
  buf: PlanetCrustBuffer,
  dirX: number,
  dirY: number,
  dirZ: number,
  angularRadiusRad: number,
  freezeStrength: number,
  outPositions: Float32Array,
  outColors: Float32Array,
  outFrostPositions?: Float32Array
): { affectedCount: number; maxFrost: number; frostChanged: boolean } {
  const len = Math.hypot(dirX, dirY, dirZ);
  if (len < 1e-6) {
    return { affectedCount: 0, maxFrost: 0, frostChanged: false };
  }
  const ix = dirX / len;
  const iy = dirY / len;
  const iz = dirZ / len;

  const { cosLim, minY, maxY } = computeLatitudeBounds(iy, angularRadiusRad);
  let affectedCount = 0;
  let maxFrost = 0;

  for (let i = 0; i < buf.vertexCount; i++) {
    const i3 = i * 3;
    const ny = buf.unitNormals[i3 + 1];
    if (ny < minY || ny > maxY) continue;

    const dot =
      buf.unitNormals[i3] * ix +
      ny * iy +
      buf.unitNormals[i3 + 2] * iz;

    if (dot < cosLim) continue;

    const angle = Math.acos(clamp(dot, -1, 1));
    if (angle > angularRadiusRad) continue;

    affectedCount++;
    const u = angle / Math.max(1e-4, angularRadiusRad);
    const falloff = 0.5 * (1 + Math.cos(u * Math.PI));

    if (buf.scorch[i] > 0) {
      buf.scorch[i] = Math.max(0, buf.scorch[i] - falloff * freezeStrength * 1.25);
    }
    const nextFrost = clamp(buf.frost[i] + falloff * freezeStrength, 0, 1);
    buf.frost[i] = nextFrost;
    if (nextFrost > maxFrost) maxFrost = nextFrost;

    writeVertexState(buf, i, outPositions, outColors, outFrostPositions);
  }

  if (affectedCount > 0) {
    buf.scarHits++;
  }

  return { affectedCount, maxFrost, frostChanged: affectedCount > 0 };
}

/**
 * Restores a scarred, cratered, or frozen planet back to pristine spherical geometry & colors.
 */
export function resetPlanetCrust(
  buf: PlanetCrustBuffer,
  outPositions: Float32Array,
  outColors: Float32Array,
  outFrostPositions?: Float32Array
): void {
  buf.craterDepth.fill(0);
  buf.scorch.fill(0);
  buf.frost.fill(0);
  buf.scarHits = 0;

  for (let i = 0; i < buf.vertexCount; i++) {
    const i3 = i * 3;
    const nx = buf.unitNormals[i3];
    const ny = buf.unitNormals[i3 + 1];
    const nz = buf.unitNormals[i3 + 2];
    const baseR = buf.restRadii[i];

    outPositions[i3] = nx * baseR;
    outPositions[i3 + 1] = ny * baseR;
    outPositions[i3 + 2] = nz * baseR;

    outColors[i3] = 1;
    outColors[i3 + 1] = 1;
    outColors[i3 + 2] = 1;

    if (outFrostPositions) {
      outFrostPositions[i3] = nx * baseR * 0.975;
      outFrostPositions[i3 + 1] = ny * baseR * 0.975;
      outFrostPositions[i3 + 2] = nz * baseR * 0.975;
    }
  }
}

/**
 * Dynamic equirectangular surface damage mask storing (R=scorch, G=thermalHeat, B=frost, A=craterRim)
 * for high-resolution fragment shading and real-time blackbody cooling over ~8 seconds.
 * Oriented with v=0 at South Pole (flipY=false) to match Three.js DataTexture + SphereGeometry UVs.
 */
export interface DamageMaskBuffer {
  width: number;
  height: number;
  unitNormals: Float32Array;
  scorch: Float32Array;
  thermalHeat: Float32Array;
  frost: Float32Array;
  rimMask: Float32Array;
  rgba: Uint8Array;
  activeHeatIndices: Uint32Array;
  inActiveHeat: Uint8Array;
  activeHeatCount: number;
  hasActiveHeat: boolean;
  dirty: boolean;
}

export function createDamageMaskBuffer(width = 256, height = 128): DamageMaskBuffer {
  const count = width * height;
  const unitNormals = new Float32Array(count * 3);

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const theta = (1 - v) * Math.PI;
    const ny = Math.cos(theta);
    const sinT = Math.sin(theta);
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const phi = u * Math.PI * 2;
      const i3 = (y * width + x) * 3;
      unitNormals[i3] = -Math.cos(phi) * sinT;
      unitNormals[i3 + 1] = ny;
      unitNormals[i3 + 2] = Math.sin(phi) * sinT;
    }
  }

  return {
    width,
    height,
    unitNormals,
    scorch: new Float32Array(count),
    thermalHeat: new Float32Array(count),
    frost: new Float32Array(count),
    rimMask: new Float32Array(count),
    rgba: new Uint8Array(count * 4),
    activeHeatIndices: new Uint32Array(count),
    inActiveHeat: new Uint8Array(count),
    activeHeatCount: 0,
    hasActiveHeat: false,
    dirty: false,
  };
}

function trackActiveHeatTexel(mask: DamageMaskBuffer, i: number): void {
  if (mask.thermalHeat[i] > 0.002 && mask.inActiveHeat[i] === 0) {
    mask.inActiveHeat[i] = 1;
    mask.activeHeatIndices[mask.activeHeatCount++] = i;
  }
}

function syncMaskTexel(mask: DamageMaskBuffer, i: number): void {
  const i4 = i * 4;
  mask.rgba[i4] = Math.round(clamp(mask.scorch[i], 0, 1) * 255);
  mask.rgba[i4 + 1] = Math.round(clamp(mask.thermalHeat[i], 0, 1) * 255);
  mask.rgba[i4 + 2] = Math.round(clamp(mask.frost[i], 0, 1) * 255);
  mask.rgba[i4 + 3] = Math.round(clamp(mask.rimMask[i], 0, 1) * 255);
}

export function paintDamageCrater(
  mask: DamageMaskBuffer,
  dirX: number,
  dirY: number,
  dirZ: number,
  angularRadiusRad: number,
  scorchStrength: number,
  heatStrength = 1.0
): boolean {
  const len = Math.hypot(dirX, dirY, dirZ);
  if (len < 1e-6) return false;
  const ix = dirX / len;
  const iy = dirY / len;
  const iz = dirZ / len;

  const rimOuter = angularRadiusRad * 1.38;
  const { cosLim: cosOuter, minY, maxY } = computeLatitudeBounds(iy, rimOuter);
  let changed = false;

  for (let y = 0; y < mask.height; y++) {
    const rowBase = y * mask.width;
    const sampleY = mask.unitNormals[rowBase * 3 + 1];
    if (sampleY < minY || sampleY > maxY) continue;

    for (let x = 0; x < mask.width; x++) {
      const i = rowBase + x;
      const i3 = i * 3;
      const dot =
        mask.unitNormals[i3] * ix +
        mask.unitNormals[i3 + 1] * iy +
        mask.unitNormals[i3 + 2] * iz;
      if (dot < cosOuter) continue;

      const angle = Math.acos(clamp(dot, -1, 1));
      if (angle > rimOuter) continue;

      const u = angle / Math.max(1e-4, angularRadiusRad);
      if (u <= 0.96) {
        const bowl = 0.5 * (1 + Math.cos((u / 0.96) * Math.PI));
        const scorchAdd = (0.55 + bowl * 0.6) * scorchStrength;
        mask.scorch[i] = clamp(Math.max(mask.scorch[i], scorchAdd), 0, 1);
        const heatAdd = (0.38 + Math.pow(bowl, 0.72) * 0.68) * heatStrength;
        mask.thermalHeat[i] = clamp(Math.max(mask.thermalHeat[i], heatAdd), 0, 1);
        if (mask.frost[i] > 0) {
          mask.frost[i] = Math.max(0, mask.frost[i] - (0.65 + bowl * 0.9));
        }
      } else {
        const rimT = (u - 0.96) / 0.42;
        const rimBell = Math.sin(clamp(rimT, 0, 1) * Math.PI);
        mask.scorch[i] = clamp(Math.max(mask.scorch[i], rimBell * scorchStrength * 0.55), 0, 1);
        mask.rimMask[i] = clamp(Math.max(mask.rimMask[i], rimBell * 0.92), 0, 1);
        mask.thermalHeat[i] = clamp(
          Math.max(mask.thermalHeat[i], rimBell * heatStrength * 0.32),
          0,
          1
        );
        if (mask.frost[i] > 0) {
          mask.frost[i] = Math.max(0, mask.frost[i] - rimBell * 0.5);
        }
      }
      trackActiveHeatTexel(mask, i);
      syncMaskTexel(mask, i);
      changed = true;
    }
  }

  if (changed) {
    mask.hasActiveHeat = mask.activeHeatCount > 0;
    mask.dirty = true;
  }
  return changed;
}

export function paintDamageFreeze(
  mask: DamageMaskBuffer,
  dirX: number,
  dirY: number,
  dirZ: number,
  angularRadiusRad: number,
  freezeStrength: number
): boolean {
  const len = Math.hypot(dirX, dirY, dirZ);
  if (len < 1e-6) return false;
  const ix = dirX / len;
  const iy = dirY / len;
  const iz = dirZ / len;

  const { cosLim, minY, maxY } = computeLatitudeBounds(iy, angularRadiusRad);
  let changed = false;

  for (let y = 0; y < mask.height; y++) {
    const rowBase = y * mask.width;
    const sampleY = mask.unitNormals[rowBase * 3 + 1];
    if (sampleY < minY || sampleY > maxY) continue;

    for (let x = 0; x < mask.width; x++) {
      const i = rowBase + x;
      const i3 = i * 3;
      const dot =
        mask.unitNormals[i3] * ix +
        mask.unitNormals[i3 + 1] * iy +
        mask.unitNormals[i3 + 2] * iz;
      if (dot < cosLim) continue;

      const angle = Math.acos(clamp(dot, -1, 1));
      if (angle > angularRadiusRad) continue;

      const u = angle / Math.max(1e-4, angularRadiusRad);
      const falloff = 0.5 * (1 + Math.cos(u * Math.PI));
      mask.scorch[i] = Math.max(0, mask.scorch[i] - falloff * freezeStrength * 1.15);
      mask.thermalHeat[i] = Math.max(0, mask.thermalHeat[i] - falloff * freezeStrength * 1.4);
      mask.frost[i] = clamp(mask.frost[i] + falloff * freezeStrength, 0, 1);
      syncMaskTexel(mask, i);
      changed = true;
    }
  }

  if (changed) mask.dirty = true;
  return changed;
}

/**
 * Cools molten impact heat over ~7-9 seconds from blazing white-yellow through orange and cherry red
 * down to charred obsidian scorch. Iterates only active glowing texels tracked in activeHeatIndices.
 */
export function stepDamageThermalCooling(mask: DamageMaskBuffer, deltaSec: number): boolean {
  if (!mask.hasActiveHeat || deltaSec <= 0) return false;
  const dt = Math.min(deltaSec, 0.25);
  let changed = false;
  let k = 0;

  while (k < mask.activeHeatCount) {
    const i = mask.activeHeatIndices[k];
    const h = mask.thermalHeat[i];
    if (h <= 0.002) {
      if (h > 0) {
        mask.thermalHeat[i] = 0;
        mask.rgba[i * 4 + 1] = 0;
        changed = true;
      }
      mask.inActiveHeat[i] = 0;
      mask.activeHeatIndices[k] = mask.activeHeatIndices[--mask.activeHeatCount];
      continue;
    }

    const next = Math.max(0, h - dt * (0.095 + 0.145 * h));
    const finalHeat = next < 0.004 ? 0 : next;
    mask.thermalHeat[i] = finalHeat;
    mask.rgba[i * 4 + 1] = Math.round(finalHeat * 255);
    changed = true;

    if (finalHeat <= 0) {
      mask.inActiveHeat[i] = 0;
      mask.activeHeatIndices[k] = mask.activeHeatIndices[--mask.activeHeatCount];
      continue;
    }
    k++;
  }

  mask.hasActiveHeat = mask.activeHeatCount > 0;
  if (changed) mask.dirty = true;
  return changed;
}

export function resetDamageMask(mask: DamageMaskBuffer): void {
  mask.scorch.fill(0);
  mask.thermalHeat.fill(0);
  mask.frost.fill(0);
  mask.rimMask.fill(0);
  mask.rgba.fill(0);
  mask.activeHeatCount = 0;
  mask.inActiveHeat.fill(0);
  mask.hasActiveHeat = false;
  mask.dirty = true;
}

export function sampleFrostAt(
  buf: PlanetCrustBuffer,
  dirX: number,
  dirY: number,
  dirZ: number
): number {
  const len = Math.hypot(dirX, dirY, dirZ);
  if (len < 1e-6) return 0;
  const ix = dirX / len;
  const iy = dirY / len;
  const iz = dirZ / len;
  const { cosLim, minY, maxY } = computeLatitudeBounds(iy, 0.22);
  let bestFrost = 0;
  for (let i = 0; i < buf.vertexCount; i++) {
    const f = buf.frost[i];
    if (f <= bestFrost) continue;
    const i3 = i * 3;
    const ny = buf.unitNormals[i3 + 1];
    if (ny < minY || ny > maxY) continue;
    const dot =
      buf.unitNormals[i3] * ix +
      ny * iy +
      buf.unitNormals[i3 + 2] * iz;
    if (dot >= cosLim) {
      bestFrost = f;
    }
  }
  return bestFrost;
}

export function applyTrenchSlice(
  buf: PlanetCrustBuffer,
  mask: DamageMaskBuffer,
  samples: readonly { x: number; y: number; z: number }[],
  angularRadiusRad: number,
  depthStrength: number,
  scorchStrength: number,
  outPositions: Float32Array,
  outColors: Float32Array,
  outFrostPositions?: Float32Array
): CrustDeformResult {
  let affectedCount = 0;
  let maxDepth = 0;
  let coreExposed = false;
  let frostChanged = false;
  for (let s = 0; s < samples.length; s++) {
    const p = samples[s];
    const res = applySurfaceCrater(
      buf,
      p.x,
      p.y,
      p.z,
      angularRadiusRad,
      depthStrength,
      scorchStrength,
      outPositions,
      outColors,
      outFrostPositions
    );
    paintDamageCrater(mask, p.x, p.y, p.z, angularRadiusRad, scorchStrength, 1.0);
    affectedCount += res.affectedCount;
    if (res.maxDepth > maxDepth) maxDepth = res.maxDepth;
    if (res.coreExposed) coreExposed = true;
    if (res.frostChanged) frostChanged = true;
  }
  return { affectedCount, maxDepth, coreExposed, frostChanged };
}

export function paintThermalWave(
  mask: DamageMaskBuffer,
  dirX: number,
  dirY: number,
  dirZ: number,
  angularRadiusRad: number,
  heatStrength = 0.85
): boolean {
  const len = Math.hypot(dirX, dirY, dirZ);
  if (len < 1e-6) return false;
  const ix = dirX / len;
  const iy = dirY / len;
  const iz = dirZ / len;
  const { cosLim, minY, maxY } = computeLatitudeBounds(iy, angularRadiusRad);
  let changed = false;

  for (let y = 0; y < mask.height; y++) {
    const rowBase = y * mask.width;
    const sampleY = mask.unitNormals[rowBase * 3 + 1];
    if (sampleY < minY || sampleY > maxY) continue;

    for (let x = 0; x < mask.width; x++) {
      const i = rowBase + x;
      const i3 = i * 3;
      const dot =
        mask.unitNormals[i3] * ix +
        mask.unitNormals[i3 + 1] * iy +
        mask.unitNormals[i3 + 2] * iz;
      if (dot < cosLim) continue;

      const angle = Math.acos(clamp(dot, -1, 1));
      if (angle > angularRadiusRad) continue;
      const u = angle / Math.max(1e-4, angularRadiusRad);
      const falloff = 0.5 * (1 + Math.cos(u * Math.PI));
      const addHeat = falloff * heatStrength;
      mask.thermalHeat[i] = clamp(Math.max(mask.thermalHeat[i], addHeat), 0, 1);
      mask.scorch[i] = clamp(Math.max(mask.scorch[i], falloff * 0.42), 0, 1);
      if (mask.frost[i] > 0) {
        mask.frost[i] = Math.max(0, mask.frost[i] - falloff * 1.35);
      }
      trackActiveHeatTexel(mask, i);
      syncMaskTexel(mask, i);
      changed = true;
    }
  }

  if (changed) {
    mask.hasActiveHeat = mask.activeHeatCount > 0;
    mask.dirty = true;
  }
  return changed;
}

export function repairSurfacePatch(
  buf: PlanetCrustBuffer,
  mask: DamageMaskBuffer,
  dirX: number,
  dirY: number,
  dirZ: number,
  angularRadiusRad: number,
  repairStrength: number,
  outPositions: Float32Array,
  outColors: Float32Array,
  outFrostPositions?: Float32Array
): { affectedCount: number; frostChanged: boolean } {
  const len = Math.hypot(dirX, dirY, dirZ);
  if (len < 1e-6) return { affectedCount: 0, frostChanged: false };
  const ix = dirX / len;
  const iy = dirY / len;
  const iz = dirZ / len;
  const { cosLim, minY, maxY } = computeLatitudeBounds(iy, angularRadiusRad);
  let affectedCount = 0;
  let frostChanged = false;

  for (let i = 0; i < buf.vertexCount; i++) {
    const i3 = i * 3;
    const ny = buf.unitNormals[i3 + 1];
    if (ny < minY || ny > maxY) continue;
    const dot =
      buf.unitNormals[i3] * ix +
      ny * iy +
      buf.unitNormals[i3 + 2] * iz;
    if (dot < cosLim) continue;
    const angle = Math.acos(clamp(dot, -1, 1));
    if (angle > angularRadiusRad) continue;
    const u = angle / Math.max(1e-4, angularRadiusRad);
    const falloff = 0.5 * (1 + Math.cos(u * Math.PI)) * repairStrength;
    if (
      Math.abs(buf.craterDepth[i]) > 1e-4 ||
      buf.scorch[i] > 1e-4 ||
      buf.frost[i] > 1e-4
    ) {
      buf.craterDepth[i] *= Math.max(0, 1 - falloff);
      buf.scorch[i] = Math.max(0, buf.scorch[i] - falloff * 1.1);
      if (buf.frost[i] > 0) {
        buf.frost[i] = Math.max(0, buf.frost[i] - falloff * 1.1);
        frostChanged = true;
      }
      writeVertexState(buf, i, outPositions, outColors, outFrostPositions);
      affectedCount++;
    }
  }

  let maskChanged = false;
  for (let y = 0; y < mask.height; y++) {
    const rowBase = y * mask.width;
    const sampleY = mask.unitNormals[rowBase * 3 + 1];
    if (sampleY < minY || sampleY > maxY) continue;
    for (let x = 0; x < mask.width; x++) {
      const i = rowBase + x;
      const i3 = i * 3;
      const dot =
        mask.unitNormals[i3] * ix +
        mask.unitNormals[i3 + 1] * iy +
        mask.unitNormals[i3 + 2] * iz;
      if (dot < cosLim) continue;
      const angle = Math.acos(clamp(dot, -1, 1));
      if (angle > angularRadiusRad) continue;
      const u = angle / Math.max(1e-4, angularRadiusRad);
      const falloff = 0.5 * (1 + Math.cos(u * Math.PI)) * repairStrength;
      mask.scorch[i] = Math.max(0, mask.scorch[i] - falloff * 1.2);
      mask.thermalHeat[i] = Math.max(0, mask.thermalHeat[i] - falloff * 1.5);
      mask.frost[i] = Math.max(0, mask.frost[i] - falloff * 1.2);
      mask.rimMask[i] = Math.max(0, mask.rimMask[i] - falloff * 1.2);
      syncMaskTexel(mask, i);
      maskChanged = true;
    }
  }
  if (maskChanged) mask.dirty = true;

  return { affectedCount, frostChanged };
}
