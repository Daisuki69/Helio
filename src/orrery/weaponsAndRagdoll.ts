import type { SurfaceCylinderCollider } from './collisions';
export {
  getOrbitalWeapon,
  getOrbitalWeaponsByCategory,
  ORBITAL_WEAPON_CATEGORIES,
  ORBITAL_WEAPONS,
  type OrbitalWeaponCategoryId,
  type OrbitalWeaponCategorySpec,
  type OrbitalWeaponId,
  type OrbitalWeaponSpec,
} from './orbitalWeaponCatalog';

export type SurfaceWeaponCategoryId = 'guns' | 'heavy' | 'physics' | 'chaos' | 'special';

export interface SurfaceWeaponCategorySpec {
  id: SurfaceWeaponCategoryId;
  label: string;
  accentHex: string;
}

export const SURFACE_WEAPON_CATEGORIES: readonly SurfaceWeaponCategorySpec[] = [
  { id: 'guns', label: 'Guns', accentHex: '#EF4444' },
  { id: 'heavy', label: 'Heavy', accentHex: '#38BDF8' },
  { id: 'physics', label: 'Physics', accentHex: '#A855F7' },
  { id: 'chaos', label: 'Chaos', accentHex: '#F97316' },
  { id: 'special', label: 'Special', accentHex: '#10B981' },
] as const;

export type SurfaceWeaponId =
  | 'none'
  | 'pulse-blaster'
  | 'scatter-shot'
  | 'flamethrower'
  | 'sticky-c4'
  | 'sniper-rifle'
  | 'rotary-minigun'
  | 'grenade-launcher'
  | 'orbital-strike'
  | 'force-shove'
  | 'bounce-cannon'
  | 'grapple-hook'
  | 'vortex-gun'
  | 'cryo-beam'
  | 'arc-taser'
  | 'anti-grav'
  | 'mini-nuke'
  | 'hand-cannon'
  | 'lightning-rail'
  | 'photon-ray'
  | 'sawed-off';

export interface SurfaceWeaponSpec {
  id: SurfaceWeaponId;
  category: SurfaceWeaponCategoryId;
  name: string;
  shortLabel: string;
  cooldownSec: number;
  impulse: number;
  radius: number;
  continuous: boolean;
  accentHex: string;
  description: string;
}

export const SURFACE_WEAPONS: readonly SurfaceWeaponSpec[] = [
  {
    id: 'pulse-blaster',
    category: 'guns',
    name: 'Kinetic Rifle',
    shortLabel: 'Rifle',
    cooldownSec: 0.11,
    impulse: 15.0,
    radius: 165.0,
    continuous: true,
    accentHex: '#38BDF8',
    description: 'Ballistic rifle affected by gravity & planetary wind',
  },
  {
    id: 'scatter-shot',
    category: 'guns',
    name: 'Breacher Shotgun',
    shortLabel: 'Breacher',
    cooldownSec: 0.44,
    impulse: 21.0,
    radius: 56.0,
    continuous: true,
    accentHex: '#FBBF24',
    description: 'Heavy buckshot spread that shatters domes & gibs',
  },
  {
    id: 'flamethrower',
    category: 'guns',
    name: 'Incendiary Flamer',
    shortLabel: 'Flamer',
    cooldownSec: 0.065,
    impulse: 6.5,
    radius: 15.0,
    continuous: true,
    accentHex: '#F97316',
    description: 'Ignites colonists, aliens & sets colony ablaze',
  },
  {
    id: 'sticky-c4',
    category: 'guns',
    name: 'Sticky C4',
    shortLabel: 'C4',
    cooldownSec: 0.34,
    impulse: 26.0,
    radius: 14.0,
    continuous: false,
    accentHex: '#EF4444',
    description: 'Stick to domes or NPCs; RMB / G to detonate',
  },
  {
    id: 'sniper-rifle',
    category: 'heavy',
    name: 'Rail Sniper',
    shortLabel: 'Sniper',
    cooldownSec: 0.85,
    impulse: 28.0,
    radius: 320.0,
    continuous: false,
    accentHex: '#38BDF8',
    description: 'Right-Click ADS scope; high-vel piercing ballistic slug',
  },
  {
    id: 'rotary-minigun',
    category: 'heavy',
    name: 'Vulcan Minigun',
    shortLabel: 'Minigun',
    cooldownSec: 0.055,
    impulse: 11.0,
    radius: 155.0,
    continuous: true,
    accentHex: '#F59E0B',
    description: 'High-ROF tracer storm shredding swarms & drones',
  },
  {
    id: 'grenade-launcher',
    category: 'heavy',
    name: '40mm Frag Mortar',
    shortLabel: 'Grenade',
    cooldownSec: 0.62,
    impulse: 25.0,
    radius: 13.0,
    continuous: false,
    accentHex: '#10B981',
    description: 'Bouncing gravity-arced frag grenades (watch blast!)',
  },
  {
    id: 'orbital-strike',
    category: 'heavy',
    name: 'Orbital Targeter',
    shortLabel: 'Orbital',
    cooldownSec: 2.2,
    impulse: 38.0,
    radius: 26.0,
    continuous: false,
    accentHex: '#EC4899',
    description: 'Laser-locks ground for a devastating sky beam strike',
  },
  {
    id: 'force-shove',
    category: 'physics',
    name: 'Seismic Repulsor',
    shortLabel: 'Repulsor',
    cooldownSec: 0.32,
    impulse: 22.0,
    radius: 24.0,
    continuous: false,
    accentHex: '#F43F5E',
    description: 'Tap = directional shove; Hold = 360° slam',
  },
  {
    id: 'bounce-cannon',
    category: 'physics',
    name: 'Ricochet Saw',
    shortLabel: 'Saw Disc',
    cooldownSec: 0.28,
    impulse: 20.5,
    radius: 3.6,
    continuous: true,
    accentHex: '#F59E0B',
    description: 'Wall-bouncing energy blade that dismembers',
  },
  {
    id: 'grapple-hook',
    category: 'physics',
    name: 'Grapple Launcher',
    shortLabel: 'Grapple',
    cooldownSec: 0.52,
    impulse: 24.0,
    radius: 36.0,
    continuous: false,
    accentHex: '#2DD4BF',
    description: 'Slingshot to domes or yank colonists',
  },
  {
    id: 'vortex-gun',
    category: 'physics',
    name: 'Vortex Orb',
    shortLabel: 'Vortex',
    cooldownSec: 0.82,
    impulse: 21.0,
    radius: 15.0,
    continuous: true,
    accentHex: '#A855F7',
    description: 'Gravity well implodes & gibs targets',
  },
  {
    id: 'cryo-beam',
    category: 'chaos',
    name: 'Cryo Ray',
    shortLabel: 'Cryo',
    cooldownSec: 0.11,
    impulse: 8.5,
    radius: 24.0,
    continuous: true,
    accentHex: '#67E8F9',
    description: 'Freezes solid; shoot frozen for brittle shatter',
  },
  {
    id: 'arc-taser',
    category: 'chaos',
    name: 'Chain Lightning',
    shortLabel: 'Tesla',
    cooldownSec: 0.24,
    impulse: 15.5,
    radius: 24.0,
    continuous: true,
    accentHex: '#60A5FA',
    description: '4-hop lethal arc (supercharged on Cryo)',
  },
  {
    id: 'anti-grav',
    category: 'chaos',
    name: 'Zero-G Field',
    shortLabel: 'Zero-G',
    cooldownSec: 0.78,
    impulse: 10.0,
    radius: 14.0,
    continuous: true,
    accentHex: '#34D399',
    description: 'Floats targets weightlessly for mid-air kills',
  },
  {
    id: 'mini-nuke',
    category: 'chaos',
    name: 'Pocket Nuke',
    shortLabel: 'Nuke',
    cooldownSec: 1.05,
    impulse: 32.0,
    radius: 22.0,
    continuous: false,
    accentHex: '#FACC15',
    description: 'Carves deep walkable craters & levels domes',
  },
  {
    id: 'hand-cannon',
    category: 'special',
    name: 'Magnum Revolver',
    shortLabel: 'Revolver',
    cooldownSec: 0.36,
    impulse: 24.0,
    radius: 210.0,
    continuous: false,
    accentHex: '#F59E0B',
    description: 'Heavy-caliber hand cannon with massive impact & headshot pop',
  },
  {
    id: 'lightning-rail',
    category: 'special',
    name: 'Storm Rail-Arc',
    shortLabel: 'StormArc',
    cooldownSec: 0.42,
    impulse: 19.0,
    radius: 190.0,
    continuous: true,
    accentHex: '#38BDF8',
    description: 'High-voltage rail arc that chains through 5 targets & shatters glass',
  },
  {
    id: 'photon-ray',
    category: 'special',
    name: 'Photon Raygun',
    shortLabel: 'Raygun',
    cooldownSec: 0.08,
    impulse: 11.0,
    radius: 240.0,
    continuous: true,
    accentHex: '#10B981',
    description: 'Superheated continuous photon pulses that scorch craters & hit sky bodies',
  },
  {
    id: 'sawed-off',
    category: 'special',
    name: 'Sawed-Off Scatter',
    shortLabel: 'SawedOff',
    cooldownSec: 0.56,
    impulse: 29.0,
    radius: 42.0,
    continuous: false,
    accentHex: '#FB7185',
    description: '14-pellet brutal close-quarters cannon that blasts crowds flying',
  },
] as const;

export function getSurfaceWeapon(id: SurfaceWeaponId): SurfaceWeaponSpec | null {
  if (id === 'none') return null;
  return SURFACE_WEAPONS.find((w) => w.id === id) ?? null;
}

export function getSurfaceWeaponsByCategory(
  category: SurfaceWeaponCategoryId
): SurfaceWeaponSpec[] {
  return SURFACE_WEAPONS.filter((w) => w.category === category);
}

// ---------------------------------------------------------------------------
// 2. Planetary Integrity, Destruction & Orbital Black-Hole Gravity Math
// ---------------------------------------------------------------------------

export const PLANET_DEFAULT_MAX_HP = 360;

export interface PlanetIntegrityState {
  hp: number;
  maxHp: number;
  destroyed: boolean;
  hitFlash: number;
  crackLevel: number; // 0..1 visual crust damage before shatter
  scarCount: number; // total surface craters, burns, bores, or cryo freezes
}

export function createPlanetIntegrity(maxHp = PLANET_DEFAULT_MAX_HP): PlanetIntegrityState {
  return {
    hp: maxHp,
    maxHp,
    destroyed: false,
    hitFlash: 0,
    crackLevel: 0,
    scarCount: 0,
  };
}

export function recordPlanetScar(state: PlanetIntegrityState): PlanetIntegrityState {
  if (state.destroyed) return state;
  return {
    ...state,
    scarCount: state.scarCount + 1,
  };
}

export function applyPlanetDamage(
  state: PlanetIntegrityState,
  damage: number
): { state: PlanetIntegrityState; didDestroy: boolean; newlyDamaged: boolean } {
  if (state.destroyed || damage <= 0) {
    return { state, didDestroy: false, newlyDamaged: false };
  }
  const nextHp = Math.max(0, Math.round((state.hp - damage) * 10) / 10);
  const didDestroy = nextHp <= 0;
  const crackLevel = didDestroy ? 1 : Math.min(1, Math.max(0, 1 - nextHp / state.maxHp));
  return {
    state: {
      hp: nextHp,
      maxHp: state.maxHp,
      destroyed: didDestroy,
      hitFlash: 1,
      crackLevel,
      scarCount: state.scarCount + 1,
    },
    didDestroy,
    newlyDamaged: true,
  };
}

export interface GravityPullResult {
  ax: number;
  ay: number;
  az: number;
  dist: number;
  insideEventHorizon: boolean;
}

/**
 * Pure 3D gravitational pull vector toward a Black Hole / Singularity well.
 * Used for both orbital planets & shattered debris clouds.
 */
export function computeBlackHolePull(
  bodyX: number,
  bodyY: number,
  bodyZ: number,
  holeX: number,
  holeY: number,
  holeZ: number,
  strength: number,
  eventHorizonRadius: number,
  maxRange: number
): GravityPullResult {
  const dx = holeX - bodyX;
  const dy = holeY - bodyY;
  const dz = holeZ - bodyZ;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > maxRange || dist < 1e-5) {
    return { ax: 0, ay: 0, az: 0, dist, insideEventHorizon: dist <= eventHorizonRadius };
  }
  const inv = 1 / dist;
  const falloff = 1 - dist / maxRange;
  const accel = Math.min(strength * 2.2, (strength * falloff) / Math.max(1.2, dist * 0.25));
  return {
    ax: dx * inv * accel,
    ay: dy * inv * accel,
    az: dz * inv * accel,
    dist,
    insideEventHorizon: dist <= eventHorizonRadius,
  };
}

// ---------------------------------------------------------------------------
// 3. NPC Bump / Stumble, Cryo-Freeze, Vortex & Articulated Ragdoll Physics
// ---------------------------------------------------------------------------

export type NpcMotionState = 'walk' | 'bumped' | 'ragdoll' | 'recovering';

export interface LimbJointState {
  pitch: number;
  roll: number;
  velPitch: number;
  velRoll: number;
}

export interface NpcPhysicsState {
  mode: NpcMotionState;
  // Center-of-mass / foot position (x, y, z) & linear velocity
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  // Whole-body orientation & angular velocity during bump or ragdoll
  bodyPitch: number;
  bodyRoll: number;
  bodyYaw: number;
  angVelPitch: number;
  angVelRoll: number;
  angVelYaw: number;
  // Bump reaction timer & knockback intensity
  bumpTimer: number;
  bumpTiltPitch: number;
  bumpTiltRoll: number;
  // Cryo freeze timer (seconds remaining while encased in low-friction ice)
  frozenTimer: number;
  // Ragdoll timers
  ragdollTime: number;
  settledTime: number;
  recoverProgress: number;
  // Articulated spring-damped limbs
  head: LimbJointState;
  leftArm: LimbJointState;
  rightArm: LimbJointState;
  leftLeg: LimbJointState;
  rightLeg: LimbJointState;
}

function createLimb(): LimbJointState {
  return { pitch: 0, roll: 0, velPitch: 0, velRoll: 0 };
}

export function createNpcPhysicsState(x: number, y: number, z: number, yaw: number): NpcPhysicsState {
  return {
    mode: 'walk',
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    bodyYaw: yaw,
    angVelPitch: 0,
    angVelRoll: 0,
    angVelYaw: 0,
    bumpTimer: 0,
    bumpTiltPitch: 0,
    bumpTiltRoll: 0,
    frozenTimer: 0,
    ragdollTime: 0,
    settledTime: 0,
    recoverProgress: 0,
    head: createLimb(),
    leftArm: createLimb(),
    rightArm: createLimb(),
    leftLeg: createLimb(),
    rightLeg: createLimb(),
  };
}

export interface BumpResult {
  triggered: boolean;
  escalatedToRagdoll: boolean;
  pushVx: number;
  pushVz: number;
  intensity: number;
}

/**
 * Evaluates a physical collision bump against an NPC from a moving source (player or another NPC).
 * Gentle/walking bumps trigger a realistic stumble/pushback reaction; high-speed sprint tackles
 * escalate straight into full articulated ragdoll tumble.
 */
export function computeNpcBumpImpulse(
  npcX: number,
  npcZ: number,
  sourceX: number,
  sourceZ: number,
  sourceVx: number,
  sourceVz: number,
  minSpeedForBump = 0.65,
  ragdollSpeedThreshold = 9.4
): BumpResult {
  let nx = npcX - sourceX;
  let nz = npcZ - sourceZ;
  const dist = Math.hypot(nx, nz);
  if (dist > 1e-5) {
    nx /= dist;
    nz /= dist;
  } else {
    const sLen = Math.hypot(sourceVx, sourceVz);
    if (sLen > 1e-5) {
      nx = sourceVx / sLen;
      nz = sourceVz / sLen;
    } else {
      nx = 0;
      nz = 1;
    }
  }

  const approachSpeed = Math.max(0, sourceVx * nx + sourceVz * nz);
  const totalSpeed = Math.hypot(sourceVx, sourceVz);
  const effectiveSpeed = Math.max(approachSpeed, totalSpeed * 0.65);

  if (effectiveSpeed < minSpeedForBump) {
    return { triggered: false, escalatedToRagdoll: false, pushVx: 0, pushVz: 0, intensity: 0 };
  }

  const escalatedToRagdoll = effectiveSpeed >= ragdollSpeedThreshold;
  const strength = escalatedToRagdoll
    ? Math.min(14, effectiveSpeed * 0.92)
    : Math.min(6.4, 2.2 + effectiveSpeed * 0.62);

  return {
    triggered: true,
    escalatedToRagdoll,
    pushVx: nx * strength + sourceVx * 0.22,
    pushVz: nz * strength + sourceVz * 0.22,
    intensity: Math.min(1, effectiveSpeed / ragdollSpeedThreshold),
  };
}

/**
 * Applies a soft physical bump/stumble reaction to an upright NPC.
 * If the NPC is Cryo-frozen, they glide rapidly like an ice puck!
 */
export function applyNpcBump(
  state: NpcPhysicsState,
  pushVx: number,
  pushVz: number,
  intensity: number
): void {
  const iceBoost = state.frozenTimer > 0 ? 1.85 : 1.0;

  if (state.mode === 'ragdoll') {
    state.vx += pushVx * 0.65 * iceBoost;
    state.vz += pushVz * 0.65 * iceBoost;
    state.vy = Math.max(state.vy, 1.4);
    state.settledTime = 0;
    return;
  }

  state.mode = 'bumped';
  state.vx = pushVx * iceBoost;
  state.vz = pushVz * iceBoost;
  state.bumpTimer = state.frozenTimer > 0 ? Math.max(state.bumpTimer, 1.4) : 0.58 + intensity * 0.42;

  if (state.frozenTimer > 0) {
    // Frozen NPCs stay rigid while skidding across the ground!
    state.bumpTiltPitch = 0;
    state.bumpTiltRoll = 0;
    return;
  }

  const cosY = Math.cos(state.bodyYaw);
  const sinY = Math.sin(state.bodyYaw);
  const localForward = pushVx * sinY + pushVz * cosY;
  const localRight = pushVx * cosY - pushVz * sinY;
  const mag = Math.max(0.5, Math.hypot(localForward, localRight));
  const tiltAmt = 0.26 + intensity * 0.26;
  state.bumpTiltPitch = (localForward / mag) * tiltAmt;
  state.bumpTiltRoll = -(localRight / mag) * tiltAmt;

  state.leftArm.velPitch = -5.5 - intensity * 4.5;
  state.rightArm.velPitch = -5.5 - intensity * 4.5;
  state.leftArm.velRoll = 3.6 + intensity * 2.5;
  state.rightArm.velRoll = -(3.6 + intensity * 2.5);
  state.head.velPitch = -4.2 * Math.sign(localForward || 1);
}

/**
 * Freezes an NPC in solid Cryo ice with low-friction skidding impulse.
 */
export function applyNpcFreeze(
  state: NpcPhysicsState,
  pushVx: number,
  pushVz: number,
  durationSec = 4.2
): void {
  state.frozenTimer = Math.max(state.frozenTimer, durationSec);
  if (state.mode === 'walk' || state.mode === 'recovering') {
    state.mode = 'bumped';
    state.bumpTimer = Math.max(state.bumpTimer, 0.9);
  }
  state.vx += pushVx;
  state.vz += pushVz;
  state.angVelPitch *= 0.2;
  state.angVelRoll *= 0.2;
}

/**
 * Pulls an NPC toward a hovering Surface Vortex Orb with swirling orbital spin.
 */
export function applyVortexPullToNpc(
  state: NpcPhysicsState,
  orbX: number,
  orbY: number,
  orbZ: number,
  radius: number,
  pullStrength: number,
  dt: number
): boolean {
  const dx = orbX - state.x;
  const dy = orbY - (state.y + 0.85);
  const dz = orbZ - state.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > radius || dist < 1e-4) return false;

  if (state.mode !== 'ragdoll') {
    triggerNpcRagdoll(state, dx * 0.6, 4.2, dz * 0.6, (Math.abs(state.x) * 0.37) % 1);
  }

  const inv = 1 / dist;
  const factor = 1 - (dist / radius) * 0.55;
  const radialAccel = pullStrength * factor;
  // Swirling tangential spin around vertical axis
  const swirlAccel = pullStrength * 0.68 * factor;
  const tangX = -dz * inv;
  const tangZ = dx * inv;

  state.vx += (dx * inv * radialAccel + tangX * swirlAccel) * dt;
  state.vy += (dy * inv * radialAccel + 10.5 * factor) * dt;
  state.vz += (dz * inv * radialAccel + tangZ * swirlAccel) * dt;
  state.angVelYaw = clamp(state.angVelYaw + 8.0 * dt, -10, 10);
  state.settledTime = 0;
  state.ragdollTime = Math.min(state.ragdollTime, 1.5);
  return true;
}

/**
 * Floats an NPC weightlessly inside a Zero-G emerald anti-gravity bubble.
 */
export function applyAntiGravToNpc(
  state: NpcPhysicsState,
  fieldX: number,
  fieldY: number,
  fieldZ: number,
  radius: number,
  gravityAccel: number,
  dt: number
): boolean {
  const dx = state.x - fieldX;
  const dy = state.y - fieldY;
  const dz = state.z - fieldZ;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > radius) return false;

  if (state.mode !== 'ragdoll') {
    triggerNpcRagdoll(state, dx * 0.18, 3.2, dz * 0.18, (Math.abs(state.z) * 0.41) % 1);
  }
  const targetFloatY = fieldY + 3.2;
  const liftError = targetFloatY - state.y;
  // Cancel planetary gravity and add gentle floaty buoyancy
  state.vy += (gravityAccel + clamp(liftError * 2.2, -3.5, 6.2)) * dt;
  state.vy *= Math.exp(-1.6 * dt);
  state.vx *= Math.exp(-0.85 * dt);
  state.vz *= Math.exp(-0.85 * dt);
  state.angVelPitch = clamp(state.angVelPitch * 0.96 + 0.55 * dt, -2.2, 2.2);
  state.angVelRoll = clamp(state.angVelRoll * 0.96 + 0.4 * dt, -2.0, 2.0);
  state.settledTime = 0;
  state.ragdollTime = Math.min(state.ragdollTime, 1.2);
  return true;
}

/**
 * Domino physics: when a fast-moving ragdoll or sliding ice-block NPC slams into an upright NPC,
 * transfer momentum and knock the bystander into ragdoll flight too!
 */
export function applyRagdollDominoCollision(
  striker: NpcPhysicsState,
  victim: NpcPhysicsState,
  contactDist = 1.05
): boolean {
  if (striker.mode !== 'ragdoll' && !(striker.mode === 'bumped' && striker.frozenTimer > 0)) {
    return false;
  }
  if (victim.mode === 'ragdoll') return false;

  const speed = Math.hypot(striker.vx, striker.vz);
  if (speed < 4.2) return false;

  const dx = victim.x - striker.x;
  const dz = victim.z - striker.z;
  const dy = Math.abs(victim.y - striker.y);
  if (dy > 1.7) return false;
  const distSq = dx * dx + dz * dz;
  if (distSq > contactDist * contactDist) return false;

  const dist = Math.max(0.05, Math.sqrt(distSq));
  const nx = dx / dist;
  const nz = dz / dist;

  triggerNpcRagdoll(
    victim,
    striker.vx * 0.72 + nx * 4.5,
    3.8 + Math.min(4.5, speed * 0.28),
    striker.vz * 0.72 + nz * 4.5,
    (Math.abs(victim.x + victim.z) * 0.31) % 1
  );
  striker.vx *= 0.65;
  striker.vz *= 0.65;
  return true;
}

/**
 * Launches an NPC into full articulated 3D ragdoll physics.
 */
export function triggerNpcRagdoll(
  state: NpcPhysicsState,
  impulseVx: number,
  impulseVy: number,
  impulseVz: number,
  spinSeed = 0.5
): void {
  state.mode = 'ragdoll';
  state.frozenTimer = 0; // Heavy ragdoll blast shatters any cryo ice encasing!
  state.vx = impulseVx;
  state.vy = Math.max(2.6, impulseVy);
  state.vz = impulseVz;
  state.ragdollTime = 0;
  state.settledTime = 0;
  state.recoverProgress = 0;
  state.bumpTimer = 0;

  const horizSpeed = Math.hypot(impulseVx, impulseVz);
  const dirSign = spinSeed >= 0.5 ? 1 : -1;

  const cosY = Math.cos(state.bodyYaw);
  const sinY = Math.sin(state.bodyYaw);
  const localForward = impulseVx * sinY + impulseVz * cosY;
  const localRight = impulseVx * cosY - impulseVz * sinY;

  state.angVelPitch =
    (localForward >= 0 ? 1 : -1) * Math.min(11.5, 4.2 + horizSpeed * 0.58);
  state.angVelRoll =
    (localRight >= 0 ? -1 : 1) * Math.min(9.0, 2.2 + Math.abs(localRight) * 0.55) +
    dirSign * 1.4;
  state.angVelYaw = dirSign * (2.6 + (horizSpeed % 4.5));

  state.leftArm.velPitch = -9.5 - horizSpeed * 0.45;
  state.rightArm.velPitch = -8.2 - horizSpeed * 0.4;
  state.leftArm.velRoll = 6.2;
  state.rightArm.velRoll = -6.8;
  state.leftLeg.velPitch = 6.5;
  state.rightLeg.velPitch = -7.2;
  state.leftLeg.velRoll = 2.4;
  state.rightLeg.velRoll = -2.4;
  state.head.velPitch = -7.5;
  state.head.velRoll = dirSign * 4.2;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function stepLimb(
  limb: LimbJointState,
  dt: number,
  targetPitch: number,
  targetRoll: number,
  stiffness: number,
  damping: number,
  minPitch: number,
  maxPitch: number,
  minRoll: number,
  maxRoll: number
): void {
  const accP = (targetPitch - limb.pitch) * stiffness - limb.velPitch * damping;
  const accR = (targetRoll - limb.roll) * stiffness - limb.velRoll * damping;
  limb.velPitch += accP * dt;
  limb.velRoll += accR * dt;
  limb.pitch += limb.velPitch * dt;
  limb.roll += limb.velRoll * dt;

  if (limb.pitch < minPitch) {
    limb.pitch = minPitch;
    limb.velPitch *= -0.35;
  } else if (limb.pitch > maxPitch) {
    limb.pitch = maxPitch;
    limb.velPitch *= -0.35;
  }

  if (limb.roll < minRoll) {
    limb.roll = minRoll;
    limb.velRoll *= -0.35;
  } else if (limb.roll > maxRoll) {
    limb.roll = maxRoll;
    limb.velRoll *= -0.35;
  }
}

/**
 * Advances bump stumble, cryo ice-skidding, ragdoll flight/bounce/sprawl, or stand-up recovery by dt seconds.
 * Resolves solid wall/collider bounces so ragdolls never noclip into biodomes or monuments.
 */
export function stepNpcPhysics(
  state: NpcPhysicsState,
  dt: number,
  gravityAccel: number,
  groundHeightAt: (x: number, z: number) => number,
  staticColliders: readonly SurfaceCylinderCollider[],
  agentRadius: number,
  maxWorldRadius: number,
  allowRecovery = true
): { bouncedGround: boolean; bouncedWall: boolean } {
  let bouncedGround = false;
  let bouncedWall = false;

  if (state.frozenTimer > 0) {
    state.frozenTimer = Math.max(0, state.frozenTimer - dt);
  }
  const isFrozen = state.frozenTimer > 0;

  if (state.mode === 'bumped') {
    state.bumpTimer = Math.max(0, state.bumpTimer - dt);
    state.x += state.vx * dt;
    state.z += state.vz * dt;

    // Ultra-low ice friction when Cryo-frozen!
    const drag = Math.exp((isFrozen ? -0.75 : -5.8) * dt);
    state.vx *= drag;
    state.vz *= drag;

    // Elastic wall bounce when frozen like a curling stone
    bouncedWall = resolveNpcRagdollWalls(
      state,
      staticColliders,
      agentRadius,
      maxWorldRadius,
      isFrozen ? 0.78 : 0.35
    );
    state.y = groundHeightAt(state.x, state.z);

    if (!isFrozen) {
      const leanDecay = Math.exp(-5.4 * dt);
      state.bumpTiltPitch *= leanDecay;
      state.bumpTiltRoll *= leanDecay;
      state.bodyPitch = state.bumpTiltPitch;
      state.bodyRoll = state.bumpTiltRoll;

      stepLimb(state.leftArm, dt, -0.45 * state.bumpTimer, 0.32 * state.bumpTimer, 22, 6, -2.5, 1.4, -0.3, 1.6);
      stepLimb(state.rightArm, dt, -0.45 * state.bumpTimer, -0.32 * state.bumpTimer, 22, 6, -2.5, 1.4, -1.6, 0.3);
      stepLimb(state.leftLeg, dt, 0.2 * state.bumpTimer, 0, 24, 7, -1.2, 1.2, -0.5, 0.5);
      stepLimb(state.rightLeg, dt, -0.2 * state.bumpTimer, 0, 24, 7, -1.2, 1.2, -0.5, 0.5);
      stepLimb(state.head, dt, 0, 0, 26, 7, -0.7, 0.7, -0.6, 0.6);
    }

    if (!isFrozen && state.bumpTimer <= 0.001 && Math.hypot(state.vx, state.vz) < 0.25) {
      state.mode = 'walk';
      state.vx = 0;
      state.vz = 0;
      state.bodyPitch = 0;
      state.bodyRoll = 0;
    }
    return { bouncedGround, bouncedWall };
  }

  if (state.mode === 'ragdoll') {
    state.ragdollTime += dt;

    state.vy -= gravityAccel * dt;
    state.x += state.vx * dt;
    state.y += state.vy * dt;
    state.z += state.vz * dt;

    const airDrag = Math.exp(-0.26 * dt);
    state.vx *= airDrag;
    state.vz *= airDrag;

    bouncedWall = resolveNpcRagdollWalls(
      state,
      staticColliders,
      agentRadius,
      maxWorldRadius,
      isFrozen ? 0.8 : 0.55
    );

    state.bodyPitch += state.angVelPitch * dt;
    state.bodyRoll += state.angVelRoll * dt;
    state.bodyYaw += state.angVelYaw * dt;

    const groundY = groundHeightAt(state.x, state.z);
    const supineOffset = Math.min(
      0.24,
      Math.abs(Math.sin(state.bodyPitch)) * 0.22 + Math.abs(Math.sin(state.bodyRoll)) * 0.14
    );
    const floorY = groundY + supineOffset;

    if (state.y <= floorY) {
      state.y = floorY;
      if (state.vy < -1.45) {
        bouncedGround = true;
        const impact = Math.min(1, Math.abs(state.vy) / 10);
        state.vy = -state.vy * (isFrozen ? 0.48 : 0.36);
        state.vx *= isFrozen ? 0.92 : 0.74;
        state.vz *= isFrozen ? 0.92 : 0.74;
        state.angVelPitch *= 0.55;
        state.angVelRoll *= 0.55;
        state.angVelYaw *= 0.5;
        if (!isFrozen) {
          state.leftArm.velPitch += Math.sin(state.ragdollTime * 11) * 5.2 * impact;
          state.rightArm.velPitch += Math.cos(state.ragdollTime * 13) * 5.2 * impact;
          state.leftLeg.velPitch += Math.cos(state.ragdollTime * 9) * 4.4 * impact;
          state.rightLeg.velPitch -= Math.sin(state.ragdollTime * 10) * 4.4 * impact;
          state.head.velPitch += Math.sin(state.ragdollTime * 15) * 4.8 * impact;
        }
      } else {
        state.vy = 0;
        const groundFriction = Math.exp((isFrozen ? -0.9 : -7.5) * dt);
        state.vx *= groundFriction;
        state.vz *= groundFriction;
        state.angVelPitch *= Math.exp(-9.0 * dt);
        state.angVelRoll *= Math.exp(-9.0 * dt);
        state.angVelYaw *= Math.exp(-9.0 * dt);

        if (!isFrozen) {
          const flatPos = Math.PI * 0.5;
          const flatNeg = -Math.PI * 0.5;
          const targetFlat =
            Math.abs(state.bodyPitch - flatPos) <= Math.abs(state.bodyPitch - flatNeg)
              ? flatPos
              : flatNeg;
          const settleRate = 1 - Math.exp(-7.5 * dt);
          state.bodyPitch += (targetFlat - state.bodyPitch) * settleRate;
          state.bodyRoll += (0 - state.bodyRoll) * settleRate;
        }
      }
    }

    const inAir = state.y > floorY + 0.08;
    if (!isFrozen) {
      const armTargetP = inAir ? -1.45 : -0.55;
      const armTargetR = inAir ? 0.95 : 0.72;
      const legTargetP = inAir ? 0.35 : 0.14;
      const legTargetR = inAir ? 0.28 : 0.22;
      const stiffness = inAir ? 4.5 : 8.5;
      const damping = inAir ? 2.1 : 5.2;

      stepLimb(state.leftArm, dt, armTargetP, armTargetR, stiffness, damping, -2.7, 1.5, -0.35, 1.9);
      stepLimb(state.rightArm, dt, armTargetP, -armTargetR, stiffness, damping, -2.7, 1.5, -1.9, 0.35);
      stepLimb(state.leftLeg, dt, legTargetP, legTargetR, stiffness, damping, -1.6, 1.5, -0.35, 0.85);
      stepLimb(state.rightLeg, dt, -legTargetP * 0.6, -legTargetR, stiffness, damping, -1.6, 1.5, -0.85, 0.35);
      stepLimb(state.head, dt, 0.15, 0, stiffness * 1.4, damping * 1.1, -0.78, 0.78, -0.72, 0.72);
    }

    const speed = Math.hypot(state.vx, state.vy, state.vz);
    if (allowRecovery && !inAir && !isFrozen && speed < 0.28) {
      state.settledTime += dt;
      if (state.settledTime >= 2.2) {
        state.mode = 'recovering';
        state.recoverProgress = 0;
        state.vx = 0;
        state.vy = 0;
        state.vz = 0;
      }
    } else if (allowRecovery && !isFrozen && state.ragdollTime > 7.5) {
      state.mode = 'recovering';
      state.recoverProgress = 0;
    }

    return { bouncedGround, bouncedWall };
  }

  if (state.mode === 'recovering') {
    state.recoverProgress = clamp(state.recoverProgress + dt * 1.45, 0, 1);
    const k = 1 - Math.exp(-8.5 * dt);
    const groundY = groundHeightAt(state.x, state.z);
    state.y += (groundY - state.y) * k;
    state.bodyPitch += (0 - state.bodyPitch) * k;
    state.bodyRoll += (0 - state.bodyRoll) * k;

    stepLimb(state.leftArm, dt, 0, 0, 26, 8, -2.6, 1.5, -0.4, 1.8);
    stepLimb(state.rightArm, dt, 0, 0, 26, 8, -2.6, 1.5, -1.8, 0.4);
    stepLimb(state.leftLeg, dt, 0, 0, 26, 8, -1.5, 1.5, -0.5, 0.8);
    stepLimb(state.rightLeg, dt, 0, 0, 26, 8, -1.5, 1.5, -0.8, 0.5);
    stepLimb(state.head, dt, 0, 0, 28, 8, -0.75, 0.75, -0.7, 0.7);

    if (state.recoverProgress >= 1) {
      state.mode = 'walk';
      state.y = groundY;
      state.bodyPitch = 0;
      state.bodyRoll = 0;
      state.angVelPitch = 0;
      state.angVelRoll = 0;
      state.angVelYaw = 0;
    }
  }

  return { bouncedGround, bouncedWall };
}

function resolveNpcRagdollWalls(
  state: NpcPhysicsState,
  colliders: readonly SurfaceCylinderCollider[],
  agentRadius: number,
  maxWorldRadius: number,
  restitution: number
): boolean {
  let hit = false;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (state.y > c.topY + 0.15 || state.y + 1.4 < c.baseY) continue;
    const dx = state.x - c.x;
    const dz = state.z - c.z;
    const minDist = c.radius + agentRadius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      hit = true;
      let nx = 1;
      let nz = 0;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        nx = dx / dist;
        nz = dz / dist;
      }
      state.x = c.x + nx * minDist;
      state.z = c.z + nz * minDist;
      const vn = state.vx * nx + state.vz * nz;
      if (vn < 0) {
        state.vx -= (1 + restitution) * vn * nx;
        state.vz -= (1 + restitution) * vn * nz;
        state.angVelYaw += (nx * state.vz - nz * state.vx) * 0.4;
      }
    }
  }

  const worldDist = Math.hypot(state.x, state.z);
  if (worldDist > maxWorldRadius) {
    hit = true;
    const nx = -state.x / worldDist;
    const nz = -state.z / worldDist;
    state.x = -nx * maxWorldRadius;
    state.z = -nz * maxWorldRadius;
    const vn = state.vx * nx + state.vz * nz;
    if (vn < 0) {
      state.vx -= (1 + restitution) * vn * nx;
      state.vz -= (1 + restitution) * vn * nz;
    }
  }

  return hit;
}
