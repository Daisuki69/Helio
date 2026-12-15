import type { MoonData, PlanetData } from '../data/systems';

export interface SurfaceMoonLiveSnapshot {
  id: string;
  name: string;
  relX: number;
  relY: number;
  relZ: number;
  radiusVisual: number;
  orbitRadiusVisual: number;
  color: string;
  secondaryColor: string;
  destroyed: boolean;
  shapeVariant?: 'sphere' | 'vagina';
  stretchAmount: number;
  thrustPulse: number;
  engulfmentFactor?: number;
  localX?: number;
  localY?: number;
  localZ?: number;
  rimClearance?: number;
  quatX: number;
  quatY: number;
  quatZ: number;
  quatW: number;
}

export interface SurfaceSkyBlackHoleSnapshot {
  relX: number;
  relY: number;
  relZ: number;
  worldRadius: number;
  intensity: number;
}

export interface SurfaceSkyLeviathanSegmentSnapshot {
  relX: number;
  relY: number;
  relZ: number;
  radius: number;
}

export interface SurfaceSkyLeviathanSnapshot {
  segments: SurfaceSkyLeviathanSegmentSnapshot[];
}

export interface SurfaceSkyShipSnapshot {
  kind: 'dreadnought' | 'saucer';
  relX: number;
  relY: number;
  relZ: number;
  radius: number;
  yaw: number;
}

export interface SurfaceSkyPortalSnapshot {
  isEntry: boolean;
  relX: number;
  relY: number;
  relZ: number;
  nx: number;
  ny: number;
  nz: number;
  radius: number;
}

export interface SurfaceSkyStormSnapshot {
  relX: number;
  relY: number;
  relZ: number;
  radius: number;
  striking: boolean;
}

export interface SurfaceSkyProjectileSnapshot {
  kind: 'moon-throw' | 'nova-bomb' | 'meteor';
  relX: number;
  relY: number;
  relZ: number;
  radius: number;
}

export interface SurfaceOrbitalLiveSnapshot {
  simDays: number;
  planetX: number;
  planetY: number;
  planetZ: number;
  planetRadiusVisual: number;
  planetHpRatio: number;
  planetDestroyed: boolean;
  planetDestroyedCause: string;
  isSplitting: boolean;
  scorchLevel: number;
  frostLevel: number;
  shieldRatio: number;
  shieldRipple: number;
  greyGooRatio: number;
  starPhase: 'intact' | 'imploding' | 'supernova' | 'remnant';
  starWaveRadius: number;
  starMaxWaveRadius: number;
  recentImpactSeq: number;
  lastImpactColorHex: number;
  lastImpactStrength: number;
  moons: SurfaceMoonLiveSnapshot[];
  blackHoles: SurfaceSkyBlackHoleSnapshot[];
  leviathans: SurfaceSkyLeviathanSnapshot[];
  ships: SurfaceSkyShipSnapshot[];
  portals: SurfaceSkyPortalSnapshot[];
  storms: SurfaceSkyStormSnapshot[];
  projectiles: SurfaceSkyProjectileSnapshot[];
}

export type SurfaceDayPhaseLabel = 'Day' | 'Sunset' | 'Night' | 'Dawn' | 'Eclipse';

export interface SurfaceSolarCycleResult {
  sunDirX: number;
  sunDirY: number;
  sunDirZ: number;
  sunElevation: number;
  dayFactor: number;
  twilightFactor: number;
  nightGlowFactor: number;
  starVisibility: number;
  keyLightIntensity: number;
  hemiLightIntensity: number;
  skyBrightness: number;
  localHour: number;
  phaseLabel: SurfaceDayPhaseLabel;
  planetRotationRad: number;
}

export interface SurfaceMoonSkyPose {
  dirX: number;
  dirY: number;
  dirZ: number;
  skyRadius: number;
  apparentScale: number;
  aboveHorizon: boolean;
  eclipseFactor: number;
  sunLitPhase: number;
}

export interface SurfaceVaginaEngulfmentState {
  canopyOpacity: number;
  canopyDropProgress: number;
  eclipseDim: number;
  ambientGlowFactor: number;
  loomingScale: number;
  sunVisibilityFactor: number;
}

export interface SurfaceVaginaPure3DTransform {
  posX: number;
  posY: number;
  posZ: number;
  hasQuat: boolean;
  quatX: number;
  quatY: number;
  quatZ: number;
  quatW: number;
  engulfCover: number;
  eclipseDim: number;
  sunVisibilityFactor: number;
  canopyOpacity: number;
}

export const VAGINA_SKY_PLANET_SCALE = 260;
const VAGINA_TIP_APEX_Y = 1.43;

export function projectOrbitalToSurfaceSky(
  relX: number,
  relY: number,
  relZ: number,
  orbitalRadius: number,
  planetRadiusVisual: number,
  skyPlanetScale = VAGINA_SKY_PLANET_SCALE
): { x: number; y: number; z: number; scale: number; visible: boolean } {
  const safeR = Math.max(1, planetRadiusVisual);
  const nx = relX / safeR;
  const ny = relY / safeR - 1.0;
  const nz = relZ / safeR;
  const scale = Math.max(0.5, (orbitalRadius / safeR) * skyPlanetScale);
  return {
    x: nx * skyPlanetScale,
    y: ny * skyPlanetScale,
    z: nz * skyPlanetScale,
    scale,
    visible: ny > -1.35,
  };
}

export interface SurfaceCatastropheStatus {
  planetExplodedNow: boolean;
  deathCause: string;
  supernovaSkyGlow: number;
  incomingOrbitalImpact: boolean;
  impactColorHex: number;
  impactStrength: number;
  hasNearbyBlackHole: boolean;
}

export interface SurfaceMouseButtonState {
  leftDown: boolean;
  rightDown: boolean;
  middleDown: boolean;
  firing: boolean;
  lookActive: boolean;
  moveActive: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function computeEffectiveSurfaceDayDays(rotationPeriodHours: number): number {
  const rawDays = Math.abs(rotationPeriodHours) / 24;
  return clamp(rawDays, 0.25, 10.0);
}

export function computeSurfaceSimDaysPerSec(
  orbitalTimeScaleDaysPerSec: number,
  _rotationPeriodHours = 24,
  _isPhallicDockingWorld = false
): number {
  if (orbitalTimeScaleDaysPerSec === 0) return 0;
  const sign = orbitalTimeScaleDaysPerSec < 0 ? -1 : 1;
  const abs = clamp(Math.abs(orbitalTimeScaleDaysPerSec), 0, 365);
  return sign * abs;
}

export function computeSurfaceSolarCycle(
  simDays: number,
  baseSimDays: number,
  planet: Pick<PlanetData, 'rotationPeriodHours' | 'axialTiltDeg' | 'surfaceStyle'>,
  baseSunIntensity: number,
  starPhase: 'intact' | 'imploding' | 'supernova' | 'remnant',
  eclipseFactor: number
): SurfaceSolarCycleResult {
  const effDayDays = computeEffectiveSurfaceDayDays(planet.rotationPeriodHours);
  const rotSign = planet.rotationPeriodHours < 0 ? -1 : 1;
  const deltaDays = simDays - baseSimDays;
  const startAngle = 0.56;
  const planetRotationRad = startAngle + (deltaDays / effDayDays) * Math.PI * 2 * rotSign;

  const tiltRad = clamp((planet.axialTiltDeg % 180) * (Math.PI / 180), 0, Math.PI * 0.42);
  const decl = 0.24 + Math.sin(tiltRad) * 0.22;

  const azAngle = planetRotationRad;
  const sunDirX = Math.sin(azAngle) * Math.cos(decl);
  const sunDirY = Math.cos(azAngle) * Math.cos(decl) * 0.92 + 0.08;
  const sunDirZ = -Math.sin(decl) * 0.85 - Math.cos(azAngle) * 0.28;
  const invLen = 1 / Math.max(1e-5, Math.hypot(sunDirX, sunDirY, sunDirZ));
  const nx = sunDirX * invLen;
  const ny = sunDirY * invLen;
  const nz = sunDirZ * invLen;

  const rawDay = smoothstep(-0.14, 0.24, ny);
  const occ = clamp(eclipseFactor, 0, 1);
  const eclipseMul = 1 - occ * 0.78;
  const dayFactor = rawDay * eclipseMul;

  const twilightPeak = Math.exp(-Math.pow((ny - 0.03) / 0.16, 2));
  const twilightFactor = clamp(twilightPeak * (1 - occ * 0.4), 0, 1);
  const nightGlowFactor = clamp(1 - smoothstep(-0.08, 0.26, ny) * eclipseMul, 0, 1);

  const isAirless =
    planet.surfaceStyle === 'mercury' || planet.surfaceStyle === 'rocky';
  const starVisibility = isAirless
    ? clamp(0.65 + nightGlowFactor * 0.35, 0, 1)
    : clamp(nightGlowFactor * 0.96 + occ * 0.55, 0, 1);

  const starBoost =
    starPhase === 'supernova'
      ? 2.4
      : starPhase === 'imploding'
        ? 1.55
        : starPhase === 'remnant'
          ? 0.55
          : 1.0;

  const keyLightIntensity =
    Math.max(0.14, baseSunIntensity * (0.06 + 0.94 * dayFactor)) * starBoost;
  const hemiLightIntensity =
    (0.24 + 0.56 * dayFactor + twilightFactor * 0.12) * Math.min(1.4, starBoost);
  const skyBrightness = clamp(0.12 + 0.88 * dayFactor + twilightFactor * 0.14, 0.08, 1.25);

  const wrappedCycle = (((planetRotationRad / (Math.PI * 2)) % 1) + 1) % 1;
  const localHour = ((wrappedCycle * 24 + 12) % 24 + 24) % 24;

  let phaseLabel: SurfaceDayPhaseLabel = 'Day';
  if (occ >= 0.42 && ny > 0.02) {
    phaseLabel = 'Eclipse';
  } else if (ny < -0.08) {
    phaseLabel = 'Night';
  } else if (ny <= 0.16) {
    const rising = Math.sin(azAngle) * rotSign < 0;
    phaseLabel = rising ? 'Dawn' : 'Sunset';
  }

  return {
    sunDirX: nx,
    sunDirY: ny,
    sunDirZ: nz,
    sunElevation: ny,
    dayFactor,
    twilightFactor,
    nightGlowFactor,
    starVisibility,
    keyLightIntensity,
    hemiLightIntensity,
    skyBrightness,
    localHour,
    phaseLabel,
    planetRotationRad,
  };
}

export function formatLocalClock(localHour: number): string {
  const safe = ((localHour % 24) + 24) % 24;
  const h = Math.floor(safe);
  const m = Math.floor((safe - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function computeVaginaPure3DSkyTransform(
  liveSnapshot: Pick<
    SurfaceMoonLiveSnapshot,
    'localX' | 'localY' | 'localZ' | 'rimClearance' | 'quatX' | 'quatY' | 'quatZ' | 'quatW' | 'destroyed'
  > | null | undefined,
  simDays: number,
  skyScale = VAGINA_SKY_PLANET_SCALE
): SurfaceVaginaPure3DTransform {
  const lx = typeof liveSnapshot?.localX === 'number' ? liveSnapshot.localX : Math.sin(simDays * 0.6) * 2.1;
  const ly = typeof liveSnapshot?.localY === 'number' ? liveSnapshot.localY : 2.95;
  const lz = typeof liveSnapshot?.localZ === 'number' ? liveSnapshot.localZ : Math.cos(simDays * 0.6) * 2.1;
  const rimClearance = typeof liveSnapshot?.rimClearance === 'number' ? liveSnapshot.rimClearance : ly - 1.07 - VAGINA_TIP_APEX_Y;
  const hasQuat =
    typeof liveSnapshot?.quatX === 'number' &&
    typeof liveSnapshot?.quatY === 'number' &&
    typeof liveSnapshot?.quatZ === 'number' &&
    typeof liveSnapshot?.quatW === 'number' &&
    Math.hypot(liveSnapshot.quatX, liveSnapshot.quatY, liveSnapshot.quatZ, liveSnapshot.quatW) > 0.5;

  const engulfCover = 1 - smoothstep(-0.52, 0.04, rimClearance);
  const eclipseDim = rimClearance > 0.08 ? 0 : 1 - smoothstep(-0.48, 0.08, rimClearance);
  const sunVisibilityFactor = 1 - smoothstep(0.06, -0.06, rimClearance);

  return {
    posX: lx * skyScale,
    posY: (ly - VAGINA_TIP_APEX_Y) * skyScale,
    posZ: lz * skyScale,
    hasQuat,
    quatX: hasQuat ? liveSnapshot!.quatX! : 0,
    quatY: hasQuat ? liveSnapshot!.quatY! : 0,
    quatZ: hasQuat ? liveSnapshot!.quatZ! : 0,
    quatW: hasQuat ? liveSnapshot!.quatW! : 1,
    engulfCover,
    eclipseDim,
    sunVisibilityFactor,
    canopyOpacity: 0,
  };
}

export function computeVaginaSkyEngulfment(
  relX: number,
  relY: number,
  relZ: number,
  engulfmentFactor: number,
  rimClearance?: number
): SurfaceVaginaEngulfmentState {
  const e = clamp(engulfmentFactor, 0, 1);
  const dist = Math.max(40, Math.hypot(relX, relY, relZ));
  const baseLoom = clamp(185 / dist, 0.72, 1.48);

  if (typeof rimClearance === 'number') {
    const approach = 1 - smoothstep(0.0, 1.35, rimClearance);
    const loomingScale = clamp(baseLoom + Math.pow(approach, 1.7) * 4.4, 0.72, 5.8);
    const engulfCover = 1 - smoothstep(-0.52, 0.04, rimClearance);
    const eclipseDim = rimClearance > 0.08 ? 0 : 1 - smoothstep(-0.48, 0.08, rimClearance);
    const sunVisibilityFactor = 1 - smoothstep(0.06, -0.06, rimClearance);
    return {
      canopyOpacity: 0,
      canopyDropProgress: 0,
      eclipseDim,
      ambientGlowFactor: engulfCover,
      loomingScale,
      sunVisibilityFactor,
    };
  }

  if (e <= 0.005) {
    return {
      canopyOpacity: 0,
      canopyDropProgress: 0,
      eclipseDim: 0,
      ambientGlowFactor: 0,
      loomingScale: baseLoom,
      sunVisibilityFactor: 1,
    };
  }
  const loomingScale = clamp(baseLoom + smoothstep(0, 0.65, e) * 4.1, 0.72, 5.8);
  const engulfCover = smoothstep(0.35, 0.92, e);
  const eclipseDim = smoothstep(0.25, 0.92, e);
  const sunVisibilityFactor = 1 - smoothstep(0.45, 0.85, e);
  return {
    canopyOpacity: 0,
    canopyDropProgress: 0,
    eclipseDim,
    ambientGlowFactor: engulfCover,
    loomingScale,
    sunVisibilityFactor,
  };
}

export function computeSurfaceMoonSkyPose(
  moon: Pick<
    MoonData,
    'radiusVisual' | 'orbitRadiusVisual' | 'orbitalPeriodDays' | 'inclinationDeg' | 'initialAngleRad' | 'shapeVariant'
  >,
  simDays: number,
  planetRotationRad: number,
  sunDirX: number,
  sunDirY: number,
  sunDirZ: number,
  liveSnapshot?: Pick<
    SurfaceMoonLiveSnapshot,
    'relX' | 'relY' | 'relZ' | 'destroyed' | 'engulfmentFactor' | 'localX' | 'localY' | 'localZ' | 'rimClearance'
  > | null,
  planetX = 0,
  planetZ = 0
): SurfaceMoonSkyPose {
  if (liveSnapshot?.destroyed) {
    return {
      dirX: 0,
      dirY: -1,
      dirZ: 0,
      skyRadius: 540,
      apparentScale: 0,
      aboveHorizon: false,
      eclipseFactor: 0,
      sunLitPhase: 0,
    };
  }

  if (moon.shapeVariant === 'vagina') {
    const rx = liveSnapshot ? liveSnapshot.relX : Math.sin(simDays * 0.6) * 110;
    const ry = liveSnapshot ? liveSnapshot.relY : 145;
    const rz = liveSnapshot ? liveSnapshot.relZ : Math.cos(simDays * 0.6) * 110;
    const engulf = clamp(liveSnapshot?.engulfmentFactor ?? 0, 0, 1);
    const rimClearance = liveSnapshot?.rimClearance;
    const engulfState = computeVaginaSkyEngulfment(rx, ry, rz, engulf, rimClearance);

    let dx: number;
    let dy: number;
    let dz: number;
    if (
      typeof liveSnapshot?.localX === 'number' &&
      typeof liveSnapshot?.localY === 'number' &&
      typeof liveSnapshot?.localZ === 'number'
    ) {
      const tipRelX = liveSnapshot.localX;
      const tipRelY = Math.max(0.06, liveSnapshot.localY - 1.43);
      const tipRelZ = liveSnapshot.localZ;
      const sLen = Math.max(1e-5, Math.hypot(tipRelX, tipRelY, tipRelZ));
      dx = tipRelX / sLen;
      dy = tipRelY / sLen;
      dz = tipRelZ / sLen;
    } else {
      const orbLen = Math.max(1, Math.hypot(rx, ry, rz));
      const ux = rx / orbLen;
      const uy = clamp(ry / orbLen, 0.14, 1.0);
      const uz = rz / orbLen;
      const dirX = ux * (1 - engulf);
      const dirY = uy + (1 - uy) * engulf;
      const dirZ = uz * (1 - engulf) - 0.18 * (1 - engulf);
      const sLen = Math.max(1e-5, Math.hypot(dirX, dirY, dirZ));
      dx = dirX / sLen;
      dy = dirY / sLen;
      dz = dirZ / sLen;
    }

    const approach =
      typeof rimClearance === 'number' ? 1 - smoothstep(-0.02, 1.35, rimClearance) : engulf;
    const sunDot = dx * sunDirX + dy * sunDirY + dz * sunDirZ;
    const alignmentEclipse = sunDirY > 0.04 ? smoothstep(0.95, 0.996, sunDot) : 0;
    const eclipseFactor = Math.max(alignmentEclipse, engulfState.eclipseDim);
    return {
      dirX: dx,
      dirY: dy,
      dirZ: dz,
      skyRadius: clamp(540 - approach * 310, 220, 540),
      apparentScale: engulfState.loomingScale,
      aboveHorizon: dy > -0.1,
      eclipseFactor,
      sunLitPhase: -sunDot,
    };
  }

  let wx: number;
  let wy: number;
  let wz: number;
  if (liveSnapshot && Math.hypot(liveSnapshot.relX, liveSnapshot.relY, liveSnapshot.relZ) > 1) {
    wx = liveSnapshot.relX;
    wy = liveSnapshot.relY;
    wz = liveSnapshot.relZ;
  } else {
    const omega = (Math.PI * 2) / Math.max(0.15, moon.orbitalPeriodDays);
    const angle = moon.initialAngleRad + omega * simDays;
    const inc = (moon.inclinationDeg * Math.PI) / 180;
    wx = Math.cos(angle) * moon.orbitRadiusVisual;
    wz = Math.sin(angle) * moon.orbitRadiusVisual * Math.cos(inc);
    wy = Math.sin(angle) * moon.orbitRadiusVisual * Math.sin(inc);
  }

  const orbDist = Math.max(1, Math.hypot(wx, wy, wz));
  const ox = wx / orbDist;
  const oy = wy / orbDist;
  const oz = wz / orbDist;

  const moonOrbitAngle = Math.atan2(oz, ox);
  const hasHeliocentricPos = liveSnapshot && Math.hypot(planetX, planetZ) > 1;
  const sunWorldAngle = hasHeliocentricPos ? Math.atan2(-planetZ, -planetX) : 0;
  const elongation = moonOrbitAngle - sunWorldAngle;
  const skyAngle = planetRotationRad - elongation;
  const elevAngle = 0.22 + oy * 0.42;
  const dirX = Math.sin(skyAngle) * Math.cos(elevAngle);
  const dirY = Math.cos(skyAngle) * Math.cos(elevAngle) * 0.88 + 0.14;
  const dirZ = -Math.sin(elevAngle) - Math.cos(skyAngle) * 0.26;
  const invLen = 1 / Math.max(1e-5, Math.hypot(dirX, dirY, dirZ));
  const nx = dirX * invLen;
  const ny = dirY * invLen;
  const nz = dirZ * invLen;

  const angularSize = clamp((moon.radiusVisual / Math.max(35, moon.orbitRadiusVisual)) * 9.5, 0.55, 2.2);
  const sunDot = nx * sunDirX + ny * sunDirY + nz * sunDirZ;
  const eclipseThresh = clamp(0.996 - angularSize * 0.014, 0.96, 0.994);
  const eclipseFactor =
    ny > -0.05 && sunDirY > 0.02
      ? smoothstep(eclipseThresh, Math.min(0.9995, eclipseThresh + 0.012), sunDot)
      : 0;

  return {
    dirX: nx,
    dirY: ny,
    dirZ: nz,
    skyRadius: 515,
    apparentScale: angularSize,
    aboveHorizon: ny > -0.18,
    eclipseFactor,
    sunLitPhase: -sunDot,
  };
}

export function detectSurfaceOrbitalCatastrophe(
  prevDestroyed: boolean,
  prevImpactSeq: number,
  snapshot: SurfaceOrbitalLiveSnapshot
): SurfaceCatastropheStatus {
  const planetExplodedNow = !prevDestroyed && snapshot.planetDestroyed;
  const deathCause =
    snapshot.planetDestroyedCause ||
    (snapshot.starPhase === 'supernova'
      ? 'Solar Supernova Vaporization'
      : 'Planetary Shatter From Orbit');

  let supernovaSkyGlow = 0;
  if (snapshot.starPhase === 'imploding') {
    supernovaSkyGlow = 0.28;
  } else if (snapshot.starPhase === 'supernova') {
    const pDist = Math.max(100, Math.hypot(snapshot.planetX, snapshot.planetY, snapshot.planetZ));
    const approach = clamp(snapshot.starWaveRadius / pDist, 0, 1.3);
    supernovaSkyGlow = clamp(0.35 + approach * 0.65, 0, 1);
  }

  const incomingOrbitalImpact = snapshot.recentImpactSeq > prevImpactSeq;
  return {
    planetExplodedNow,
    deathCause,
    supernovaSkyGlow,
    incomingOrbitalImpact,
    impactColorHex: snapshot.lastImpactColorHex,
    impactStrength: snapshot.lastImpactStrength,
    hasNearbyBlackHole: snapshot.blackHoles.length > 0,
  };
}

export function createSurfaceMouseButtonState(): SurfaceMouseButtonState {
  return {
    leftDown: false,
    rightDown: false,
    middleDown: false,
    firing: false,
    lookActive: false,
    moveActive: false,
  };
}

export function applySurfaceMouseDown(
  state: SurfaceMouseButtonState,
  button: number,
  hasArmedWeapon: boolean,
  shiftKey: boolean
): SurfaceMouseButtonState {
  const next = { ...state };
  if (button === 0) {
    next.leftDown = true;
    if (hasArmedWeapon) {
      next.firing = true;
    } else if (!next.rightDown && !next.middleDown) {
      next.lookActive = !shiftKey;
      next.moveActive = shiftKey;
    }
  } else if (button === 2) {
    next.rightDown = true;
    if (hasArmedWeapon) {
      next.lookActive = true;
      next.moveActive = false;
    } else {
      next.lookActive = false;
      next.moveActive = true;
    }
  } else if (button === 1) {
    next.middleDown = true;
    next.moveActive = true;
  }
  return next;
}

export function applySurfaceMouseUp(
  state: SurfaceMouseButtonState,
  button: number,
  remainingButtonsMask: number,
  hasArmedWeapon: boolean
): SurfaceMouseButtonState {
  const next = { ...state };
  if (button === 0 || (remainingButtonsMask & 1) === 0) {
    next.leftDown = false;
    next.firing = false;
  }
  if (button === 2 || (remainingButtonsMask & 2) === 0) {
    next.rightDown = false;
  }
  if (button === 1 || (remainingButtonsMask & 4) === 0) {
    next.middleDown = false;
  }

  if (hasArmedWeapon) {
    next.lookActive = next.rightDown;
    next.moveActive = next.middleDown;
  } else {
    next.moveActive = next.rightDown || next.middleDown;
    next.lookActive = next.leftDown && !next.moveActive;
  }

  return next;
}
