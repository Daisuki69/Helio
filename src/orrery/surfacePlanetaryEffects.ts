export const MAX_SURFACE_EFFECT_ZONES = 4;
export const MAX_SURFACE_BORE_HOLES = 6;

export type SurfaceEffectKind = 'cryo' | 'goo' | 'heat';
export type SurfaceBoreHoleKind = 'pit' | 'through-planet';

export interface SurfaceEffectZone {
  x: number;
  z: number;
  radius: number;
  maxRadius: number;
  spreadRate: number;
  intensity: number;
  decayRate: number;
  active: boolean;
}

export interface SurfaceBoreHole {
  id: number;
  x: number;
  z: number;
  radius: number;
  kind: SurfaceBoreHoleKind;
  depth: number;
  age: number;
}

export interface SurfacePlungingMoonState {
  id: number;
  targetX: number;
  targetZ: number;
  startX: number;
  startY: number;
  startZ: number;
  age: number;
  flightDuration: number;
  radius: number;
  impacted: boolean;
}

export interface SurfacePlanetaryEffectsState {
  cryoZones: SurfaceEffectZone[];
  gooZones: SurfaceEffectZone[];
  heatZones: SurfaceEffectZone[];
  cryoCursor: number;
  gooCursor: number;
  heatCursor: number;
  globalFrost: number;
  globalGoo: number;
  globalHeat: number;
  boreHoles: SurfaceBoreHole[];
  plungingMoons: SurfacePlungingMoonState[];
  nextEntityId: number;
}

export interface SurfaceEffectStepEvents {
  impactedMoons: SurfacePlungingMoonState[];
  shieldBlockedMoons: { moon: SurfacePlungingMoonState; x: number; y: number; z: number }[];
}

function makeEmptyZone(): SurfaceEffectZone {
  return {
    x: 0,
    z: 0,
    radius: 0,
    maxRadius: 0,
    spreadRate: 0,
    intensity: 0,
    decayRate: 0,
    active: false,
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function createSurfacePlanetaryEffectsState(): SurfacePlanetaryEffectsState {
  return {
    cryoZones: Array.from({ length: MAX_SURFACE_EFFECT_ZONES }, makeEmptyZone),
    gooZones: Array.from({ length: MAX_SURFACE_EFFECT_ZONES }, makeEmptyZone),
    heatZones: Array.from({ length: MAX_SURFACE_EFFECT_ZONES }, makeEmptyZone),
    cryoCursor: 0,
    gooCursor: 0,
    heatCursor: 0,
    globalFrost: 0,
    globalGoo: 0,
    globalHeat: 0,
    boreHoles: [],
    plungingMoons: [],
    nextEntityId: 1,
  };
}

export function clearSurfacePlanetaryEffects(state: SurfacePlanetaryEffectsState): void {
  for (let i = 0; i < MAX_SURFACE_EFFECT_ZONES; i++) {
    state.cryoZones[i].active = false;
    state.cryoZones[i].radius = 0;
    state.cryoZones[i].intensity = 0;
    state.gooZones[i].active = false;
    state.gooZones[i].radius = 0;
    state.gooZones[i].intensity = 0;
    state.heatZones[i].active = false;
    state.heatZones[i].radius = 0;
    state.heatZones[i].intensity = 0;
  }
  state.cryoCursor = 0;
  state.gooCursor = 0;
  state.heatCursor = 0;
  state.globalFrost = 0;
  state.globalGoo = 0;
  state.globalHeat = 0;
  state.boreHoles.length = 0;
  state.plungingMoons.length = 0;
}

export function addSurfaceEffectZone(
  state: SurfacePlanetaryEffectsState,
  kind: SurfaceEffectKind,
  x: number,
  z: number,
  initRadius: number,
  maxRadius: number,
  spreadRate: number,
  decayRate = 0
): SurfaceEffectZone {
  const zones =
    kind === 'cryo' ? state.cryoZones : kind === 'goo' ? state.gooZones : state.heatZones;

  for (let i = 0; i < zones.length; i++) {
    const existing = zones[i];
    if (existing.active && Math.hypot(existing.x - x, existing.z - z) < Math.max(10, initRadius * 0.55)) {
      existing.radius = Math.max(existing.radius, initRadius);
      existing.maxRadius = Math.max(existing.maxRadius, maxRadius);
      existing.spreadRate = Math.max(existing.spreadRate, spreadRate);
      existing.intensity = 1;
      existing.decayRate = Math.min(existing.decayRate, decayRate);
      return existing;
    }
  }

  let slotIdx: number;
  if (kind === 'cryo') {
    slotIdx = state.cryoCursor % MAX_SURFACE_EFFECT_ZONES;
    state.cryoCursor++;
  } else if (kind === 'goo') {
    slotIdx = state.gooCursor % MAX_SURFACE_EFFECT_ZONES;
    state.gooCursor++;
  } else {
    slotIdx = state.heatCursor % MAX_SURFACE_EFFECT_ZONES;
    state.heatCursor++;
  }

  const slot = zones[slotIdx];
  slot.x = x;
  slot.z = z;
  slot.radius = Math.max(1, initRadius);
  slot.maxRadius = Math.max(slot.radius, maxRadius);
  slot.spreadRate = Math.max(0, spreadRate);
  slot.intensity = 1;
  slot.decayRate = Math.max(0, decayRate);
  slot.active = true;
  return slot;
}

export function addSurfaceBoreHole(
  state: SurfacePlanetaryEffectsState,
  x: number,
  z: number,
  radius: number,
  kind: SurfaceBoreHoleKind
): SurfaceBoreHole {
  const safeR = Math.max(5, Math.min(34, radius));
  for (let i = 0; i < state.boreHoles.length; i++) {
    const existing = state.boreHoles[i];
    if (Math.hypot(existing.x - x, existing.z - z) < Math.max(existing.radius, safeR) * 0.72) {
      existing.radius = Math.min(36, Math.max(existing.radius, safeR) + 1.5);
      if (kind === 'through-planet') {
        existing.kind = 'through-planet';
        existing.depth = 420;
      }
      return existing;
    }
  }
  if (state.boreHoles.length >= MAX_SURFACE_BORE_HOLES) {
    state.boreHoles.shift();
  }
  const hole: SurfaceBoreHole = {
    id: state.nextEntityId++,
    x,
    z,
    radius: safeR,
    kind,
    depth: kind === 'through-planet' ? 420 : 95,
    age: 0,
  };
  state.boreHoles.push(hole);
  return hole;
}

export function sampleBoreHoleAt(
  state: SurfacePlanetaryEffectsState,
  x: number,
  z: number
): SurfaceBoreHole | null {
  for (let i = 0; i < state.boreHoles.length; i++) {
    const h = state.boreHoles[i];
    const openR = h.radius * 0.9;
    const dx = x - h.x;
    const dz = z - h.z;
    if (dx * dx + dz * dz <= openR * openR) {
      return h;
    }
  }
  return null;
}

export function findSafeRespawnOutsideHoles(
  state: SurfacePlanetaryEffectsState,
  prefX: number,
  prefZ: number
): { x: number; z: number } {
  const isSafe = (x: number, z: number): boolean => {
    for (let i = 0; i < state.boreHoles.length; i++) {
      const h = state.boreHoles[i];
      if (Math.hypot(x - h.x, z - h.z) < h.radius + 6) return false;
    }
    return true;
  };
  if (isSafe(prefX, prefZ)) return { x: prefX, z: prefZ };
  for (let ring = 1; ring <= 8; ring++) {
    const dist = ring * 18;
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      const cx = prefX + Math.cos(ang) * dist;
      const cz = prefZ + Math.sin(ang) * dist;
      if (isSafe(cx, cz)) return { x: cx, z: cz };
    }
  }
  return { x: prefX + 64, z: prefZ + 64 };
}

export function packBoreHolesIntoVec4s(
  holes: readonly SurfaceBoreHole[],
  out: { x: number; y: number; z: number; w: number }[]
): void {
  for (let i = 0; i < out.length; i++) {
    const h = holes[i];
    if (h && h.radius > 0.5) {
      out[i].x = h.x;
      out[i].y = h.z;
      out[i].z = h.radius;
      out[i].w = h.kind === 'through-planet' ? 2 : 1;
    } else {
      out[i].x = 0;
      out[i].y = 0;
      out[i].z = 0;
      out[i].w = 0;
    }
  }
}

export function spawnSurfacePlungingMoon(
  state: SurfacePlanetaryEffectsState,
  targetX: number,
  targetZ: number,
  skyDirX: number,
  skyDirY: number,
  skyDirZ: number,
  flightDuration = 4.6
): SurfacePlungingMoonState {
  if (state.plungingMoons.length >= 3) {
    state.plungingMoons.shift();
  }
  const elevY = Math.max(0.45, Math.abs(skyDirY) + 0.35);
  const len = Math.max(1e-4, Math.hypot(skyDirX, elevY, skyDirZ));
  const dist = 580;
  const moon: SurfacePlungingMoonState = {
    id: state.nextEntityId++,
    targetX,
    targetZ,
    startX: targetX + (skyDirX / len) * dist * 0.55,
    startY: (elevY / len) * dist,
    startZ: targetZ + (skyDirZ / len) * dist * 0.55,
    age: 0,
    flightDuration: Math.max(1.5, flightDuration),
    radius: 52,
    impacted: false,
  };
  state.plungingMoons.push(moon);
  return moon;
}

export function samplePlungingMoonPose(moon: SurfacePlungingMoonState): {
  x: number;
  y: number;
  z: number;
  progress: number;
  rumble: number;
} {
  const t = clamp01(moon.age / moon.flightDuration);
  const eased = Math.pow(t, 1.65);
  const x = moon.startX + (moon.targetX - moon.startX) * eased;
  const y = moon.startY * (1 - eased) + moon.radius * 0.25 * (1 - t);
  const z = moon.startZ + (moon.targetZ - moon.startZ) * eased;
  const rumble = Math.pow(t, 2.4);
  return { x, y, z, progress: t, rumble };
}

export function stepSurfacePlanetaryEffects(
  state: SurfacePlanetaryEffectsState,
  dt: number,
  globalFrost: number,
  globalGoo: number,
  globalHeat: number,
  shieldActive = false,
  shieldInterceptY = 230
): SurfaceEffectStepEvents {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  state.globalFrost = clamp01(globalFrost);
  state.globalGoo = clamp01(globalGoo);
  state.globalHeat = clamp01(globalHeat);

  const stepGroup = (zones: SurfaceEffectZone[]) => {
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (!z.active) continue;
      if (z.radius < z.maxRadius && z.spreadRate > 0) {
        z.radius = Math.min(z.maxRadius, z.radius + z.spreadRate * safeDt);
      }
      if (z.decayRate > 0) {
        z.intensity = Math.max(0, z.intensity - z.decayRate * safeDt);
        if (z.intensity <= 0.005) {
          z.active = false;
          z.radius = 0;
          z.intensity = 0;
        }
      }
    }
  };
  stepGroup(state.cryoZones);
  stepGroup(state.gooZones);
  stepGroup(state.heatZones);

  for (let i = 0; i < state.boreHoles.length; i++) {
    state.boreHoles[i].age += safeDt;
  }

  const impactedMoons: SurfacePlungingMoonState[] = [];
  const shieldBlockedMoons: { moon: SurfacePlungingMoonState; x: number; y: number; z: number }[] = [];
  for (let i = state.plungingMoons.length - 1; i >= 0; i--) {
    const moon = state.plungingMoons[i];
    moon.age += safeDt;
    const pose = samplePlungingMoonPose(moon);
    if (shieldActive && !moon.impacted && pose.y <= shieldInterceptY) {
      moon.impacted = true;
      shieldBlockedMoons.push({ moon, x: pose.x, y: pose.y, z: pose.z });
      state.plungingMoons.splice(i, 1);
      continue;
    }
    if (!moon.impacted && moon.age >= moon.flightDuration) {
      moon.impacted = true;
      impactedMoons.push(moon);
      state.plungingMoons.splice(i, 1);
    }
  }

  return { impactedMoons, shieldBlockedMoons };
}

export function sampleSurfaceZoneIntensity(
  zones: readonly SurfaceEffectZone[],
  globalLevel: number,
  x: number,
  z: number
): number {
  let peak = clamp01(globalLevel);
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    if (!zone.active || zone.radius <= 0.1 || zone.intensity <= 0) continue;
    const d = Math.hypot(x - zone.x, z - zone.z);
    if (d >= zone.radius) continue;
    const edge = 1 - d / zone.radius;
    const val = clamp01(edge * 2.4) * zone.intensity;
    if (val > peak) peak = val;
  }
  return peak;
}

export function isWaterFrozenAt(
  state: SurfacePlanetaryEffectsState,
  x: number,
  z: number
): boolean {
  return sampleSurfaceZoneIntensity(state.cryoZones, state.globalFrost, x, z) >= 0.32;
}

export function packEffectZonesIntoVec4s(
  zones: readonly SurfaceEffectZone[],
  out: { x: number; y: number; z: number; w: number }[]
): void {
  for (let i = 0; i < out.length; i++) {
    const zone = zones[i];
    if (zone && zone.active && zone.radius > 0.1 && zone.intensity > 0.005) {
      out[i].x = zone.x;
      out[i].y = zone.z;
      out[i].z = zone.radius;
      out[i].w = zone.intensity;
    } else {
      out[i].x = 0;
      out[i].y = 0;
      out[i].z = 0;
      out[i].w = 0;
    }
  }
}
