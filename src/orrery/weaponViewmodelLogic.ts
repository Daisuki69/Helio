/**
 * Pure first-person weapon viewmodel kinematics & archetype configuration.
 * Decoupled from Three.js for deterministic unit testing via node:test.
 */

import type { OrbitalWeaponId, SurfaceWeaponId } from './weaponsAndRagdoll';

export type AnyActiveWeaponId = OrbitalWeaponId | Exclude<SurfaceWeaponId, 'none'>;

export type ViewmodelArchetype =
  | 'pulse-blaster'
  | 'scatter-shot'
  | 'gravity-wave'
  | 'force-shove'
  | 'vortex-gun'
  | 'cryo-beam'
  | 'anti-grav'
  | 'meteor-strike'
  | 'solar-lance'
  | 'plasma-gatling'
  | 'railgun'
  | 'meteor-barrage'
  | 'homing-swarm'
  | 'nova-bomb'
  | 'cryo-ray'
  | 'black-hole';

export interface ViewmodelRecoilProfile {
  archetype: ViewmodelArchetype;
  accentHex: string;
  kickZ: number; // backward push along +Z in viewmodel space
  kickPitch: number; // upward muzzle climb (radians)
  kickRoll: number; // subtle roll impulse (radians)
  flashDuration: number; // seconds
  spinBoost: number; // extra rad/s on rotating barrels/rings when firing
  idleSpin: number; // ambient rad/s for energy rings/cores
}

export interface ViewmodelKinematicsState {
  equippedId: AnyActiveWeaponId | null;
  equipProgress: number; // 0 = lowered, 1 = raised ready
  recoilZ: number;
  recoilPitch: number;
  recoilRoll: number;
  recoilZVel: number;
  recoilPitchVel: number;
  recoilRollVel: number;
  muzzleFlash: number; // 0..1
  spinAngle: number;
  spinSpeed: number;
  swayX: number;
  swayY: number;
  bobPhase: number;
  bobAmount: number;
  aimPitchOffset: number;
  aimYawOffset: number;
  elapsed: number;
}

export interface ViewmodelStepInput {
  dt: number;
  moveSpeed: number; // horizontal ground speed (surface) or drift speed (orbital)
  isGrounded: boolean;
  yawDelta: number; // radians turned since previous frame
  pitchDelta: number; // radians pitched since previous frame
  cursorNdcX: number; // -1..1 for subtle cursor aim tracking
  cursorNdcY: number; // -1..1
}

export interface ViewmodelPose {
  posX: number;
  posY: number;
  posZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  muzzleFlashScale: number;
  spinAngle: number;
  visible: boolean;
}

const PROFILES: Record<AnyActiveWeaponId, ViewmodelRecoilProfile> = {
  // Surface (8)
  'pulse-blaster': {
    archetype: 'pulse-blaster',
    accentHex: '#38BDF8',
    kickZ: 0.055,
    kickPitch: 0.09,
    kickRoll: -0.04,
    flashDuration: 0.075,
    spinBoost: 0,
    idleSpin: 0.8,
  },
  'scatter-shot': {
    archetype: 'scatter-shot',
    accentHex: '#FBBF24',
    kickZ: 0.135,
    kickPitch: 0.24,
    kickRoll: -0.1,
    flashDuration: 0.11,
    spinBoost: 0,
    idleSpin: 0.6,
  },
  'gravity-wave': {
    archetype: 'gravity-wave',
    accentHex: '#F59E0B',
    kickZ: 0.095,
    kickPitch: 0.15,
    kickRoll: 0.05,
    flashDuration: 0.12,
    spinBoost: 12,
    idleSpin: 2.2,
  },
  'force-shove': {
    archetype: 'force-shove',
    accentHex: '#FB7185',
    kickZ: -0.09, // forward thrust palm punch!
    kickPitch: 0.12,
    kickRoll: 0.08,
    flashDuration: 0.1,
    spinBoost: 8,
    idleSpin: 1.4,
  },
  'vortex-gun': {
    archetype: 'vortex-gun',
    accentHex: '#A855F7',
    kickZ: 0.085,
    kickPitch: 0.14,
    kickRoll: -0.06,
    flashDuration: 0.11,
    spinBoost: 15,
    idleSpin: 3.4,
  },
  'cryo-beam': {
    archetype: 'cryo-beam',
    accentHex: '#67E8F9',
    kickZ: 0.025,
    kickPitch: 0.03,
    kickRoll: -0.015,
    flashDuration: 0.09,
    spinBoost: 4,
    idleSpin: 1.5,
  },
  'anti-grav': {
    archetype: 'anti-grav',
    accentHex: '#34D399',
    kickZ: 0.055,
    kickPitch: 0.11,
    kickRoll: 0.04,
    flashDuration: 0.11,
    spinBoost: 11,
    idleSpin: 2.8,
  },
  'meteor-strike': {
    archetype: 'meteor-strike',
    accentHex: '#F97316',
    kickZ: 0.04,
    kickPitch: 0.07,
    kickRoll: -0.03,
    flashDuration: 0.1,
    spinBoost: 5,
    idleSpin: 1.2,
  },

  // Orbital (8)
  'solar-lance': {
    archetype: 'solar-lance',
    accentHex: '#F59E0B',
    kickZ: 0.03,
    kickPitch: 0.035,
    kickRoll: -0.015,
    flashDuration: 0.09,
    spinBoost: 4,
    idleSpin: 1.6,
  },
  'plasma-gatling': {
    archetype: 'plasma-gatling',
    accentHex: '#38BDF8',
    kickZ: 0.042,
    kickPitch: 0.05,
    kickRoll: -0.03,
    flashDuration: 0.065,
    spinBoost: 24,
    idleSpin: 0.6,
  },
  railgun: {
    archetype: 'railgun',
    accentHex: '#60A5FA',
    kickZ: 0.14,
    kickPitch: 0.21,
    kickRoll: -0.08,
    flashDuration: 0.12,
    spinBoost: 6,
    idleSpin: 1.0,
  },
  'meteor-barrage': {
    archetype: 'meteor-barrage',
    accentHex: '#F97316',
    kickZ: 0.11,
    kickPitch: 0.17,
    kickRoll: -0.07,
    flashDuration: 0.11,
    spinBoost: 10,
    idleSpin: 0.9,
  },
  'homing-swarm': {
    archetype: 'homing-swarm',
    accentHex: '#34D399',
    kickZ: 0.075,
    kickPitch: 0.11,
    kickRoll: -0.04,
    flashDuration: 0.1,
    spinBoost: 6,
    idleSpin: 1.4,
  },
  'nova-bomb': {
    archetype: 'nova-bomb',
    accentHex: '#F43F5E',
    kickZ: 0.145,
    kickPitch: 0.22,
    kickRoll: -0.09,
    flashDuration: 0.14,
    spinBoost: 14,
    idleSpin: 2.5,
  },
  'cryo-ray': {
    archetype: 'cryo-ray',
    accentHex: '#67E8F9',
    kickZ: 0.03,
    kickPitch: 0.03,
    kickRoll: -0.02,
    flashDuration: 0.1,
    spinBoost: 8,
    idleSpin: 1.8,
  },
  'black-hole': {
    archetype: 'black-hole',
    accentHex: '#A855F7',
    kickZ: 0.1,
    kickPitch: 0.15,
    kickRoll: -0.07,
    flashDuration: 0.13,
    spinBoost: 18,
    idleSpin: 4.0,
  },
};

export function getViewmodelProfile(id: AnyActiveWeaponId): ViewmodelRecoilProfile {
  return PROFILES[id];
}

export function createViewmodelKinematicsState(): ViewmodelKinematicsState {
  return {
    equippedId: null,
    equipProgress: 0,
    recoilZ: 0,
    recoilPitch: 0,
    recoilRoll: 0,
    recoilZVel: 0,
    recoilPitchVel: 0,
    recoilRollVel: 0,
    muzzleFlash: 0,
    spinAngle: 0,
    spinSpeed: 0,
    swayX: 0,
    swayY: 0,
    bobPhase: 0,
    bobAmount: 0,
    aimPitchOffset: 0,
    aimYawOffset: 0,
    elapsed: 0,
  };
}

export function equipViewmodelWeapon(
  state: ViewmodelKinematicsState,
  nextId: AnyActiveWeaponId | null
): void {
  if (state.equippedId === nextId) return;
  state.equippedId = nextId;
  state.equipProgress = 0;
  state.recoilZ = 0;
  state.recoilPitch = 0;
  state.recoilRoll = 0;
  state.recoilZVel = 0;
  state.recoilPitchVel = 0;
  state.recoilRollVel = 0;
  state.muzzleFlash = 0;
  state.spinSpeed = nextId ? PROFILES[nextId].idleSpin : 0;
}

export function triggerViewmodelFire(state: ViewmodelKinematicsState): void {
  if (!state.equippedId) return;
  const p = PROFILES[state.equippedId];
  state.recoilZ = Math.max(-0.14, Math.min(0.19, state.recoilZ + p.kickZ * 0.72));
  state.recoilPitch = Math.min(0.32, state.recoilPitch + p.kickPitch * 0.72);
  state.recoilRoll = Math.max(-0.18, Math.min(0.18, state.recoilRoll + p.kickRoll * 0.72));
  // Physical spring velocity kick so heavy weapons punch back before recovering with slight overshoot damping
  state.recoilZVel = Math.max(-2.4, Math.min(2.8, state.recoilZVel + p.kickZ * 4.8));
  state.recoilPitchVel = Math.min(4.2, state.recoilPitchVel + p.kickPitch * 4.8);
  state.recoilRollVel = Math.max(-2.6, Math.min(2.6, state.recoilRollVel + p.kickRoll * 4.4));
  state.muzzleFlash = 1.0;
  state.spinSpeed = Math.min(34, state.spinSpeed + p.spinBoost);
}

function stepDampedSpring(
  value: number,
  vel: number,
  stiffness: number,
  damping: number,
  dt: number
): [number, number] {
  // Semi-implicit Euler sub-stepped twice for unconditional stability up to dt = 0.06s
  const subDt = dt * 0.5;
  let x = value;
  let v = vel;
  for (let s = 0; s < 2; s++) {
    const accel = -stiffness * x - damping * v;
    v += accel * subDt;
    x += v * subDt;
  }
  if (Math.abs(x) < 1e-5 && Math.abs(v) < 1e-4) {
    return [0, 0];
  }
  return [x, v];
}

export function stepViewmodelKinematics(
  state: ViewmodelKinematicsState,
  input: ViewmodelStepInput
): ViewmodelPose {
  const dt = Math.min(0.06, Math.max(0.0001, input.dt));
  state.elapsed += dt;

  if (!state.equippedId) {
    state.equipProgress = Math.max(0, state.equipProgress - dt * 6);
    return {
      posX: 0.28,
      posY: -0.58,
      posZ: -0.52,
      rotX: -0.6,
      rotY: 0.08,
      rotZ: 0,
      muzzleFlashScale: 0,
      spinAngle: state.spinAngle,
      visible: false,
    };
  }

  const profile = PROFILES[state.equippedId];

  // Smooth raise from bottom-right when equipped
  const equipAlpha = 1 - Math.exp(-11.5 * dt);
  state.equipProgress += (1 - state.equipProgress) * equipAlpha;
  if (state.equipProgress > 0.999) state.equipProgress = 1;

  // Damped physical harmonic spring recoil recovery (k=220, c=27 -> natural crisp settle with micro-cushion)
  const [nextZ, nextZVel] = stepDampedSpring(state.recoilZ, state.recoilZVel, 220, 27, dt);
  const [nextPitch, nextPitchVel] = stepDampedSpring(
    state.recoilPitch,
    state.recoilPitchVel,
    210,
    26,
    dt
  );
  const [nextRoll, nextRollVel] = stepDampedSpring(
    state.recoilRoll,
    state.recoilRollVel,
    190,
    24,
    dt
  );
  state.recoilZ = Math.max(-0.16, Math.min(0.22, nextZ));
  state.recoilZVel = nextZVel;
  state.recoilPitch = Math.max(-0.04, Math.min(0.36, nextPitch));
  state.recoilPitchVel = nextPitchVel;
  state.recoilRoll = Math.max(-0.22, Math.min(0.22, nextRoll));
  state.recoilRollVel = nextRollVel;

  // Muzzle flash decay
  const flashDecay = dt / Math.max(0.04, profile.flashDuration);
  state.muzzleFlash = Math.max(0, state.muzzleFlash - flashDecay);

  // Rotating barrel / energy ring spin
  const spinLerp = 1 - Math.exp(-3.4 * dt);
  state.spinSpeed += (profile.idleSpin - state.spinSpeed) * spinLerp;
  state.spinAngle = (state.spinAngle + state.spinSpeed * dt) % (Math.PI * 2);

  // Camera-turn inertia sway
  const targetSwayX = Math.max(-0.045, Math.min(0.045, -input.yawDelta * 1.4));
  const targetSwayY = Math.max(-0.035, Math.min(0.035, -input.pitchDelta * 1.2));
  const swayAlpha = 1 - Math.exp(-9.0 * dt);
  state.swayX += (targetSwayX - state.swayX) * swayAlpha;
  state.swayY += (targetSwayY - state.swayY) * swayAlpha;

  // Subtle cursor aim tracking so the gun turns slightly toward where you aim on PC
  const targetAimYaw = Math.max(-0.22, Math.min(0.22, -input.cursorNdcX * 0.18));
  const targetAimPitch = Math.max(-0.16, Math.min(0.16, input.cursorNdcY * 0.14));
  const aimAlpha = 1 - Math.exp(-10.5 * dt);
  state.aimYawOffset += (targetAimYaw - state.aimYawOffset) * aimAlpha;
  state.aimPitchOffset += (targetAimPitch - state.aimPitchOffset) * aimAlpha;

  // Figure-8 walk bob (surface) / gentle idle breathing float (both)
  const speedNorm = Math.min(1, input.moveSpeed / 7.5);
  const targetBob = input.isGrounded ? speedNorm : speedNorm * 0.25;
  state.bobAmount += (targetBob - state.bobAmount) * (1 - Math.exp(-8 * dt));
  state.bobPhase += dt * (input.isGrounded && speedNorm > 0.05 ? 7.8 + speedNorm * 3.2 : 2.0);

  const bobX = Math.cos(state.bobPhase) * 0.014 * state.bobAmount;
  const bobY =
    Math.abs(Math.sin(state.bobPhase)) * 0.015 * state.bobAmount +
    Math.sin(state.elapsed * 2.1) * 0.004;

  // Eased equip drop offset
  const dropT = 1 - state.equipProgress;
  const dropCurve = dropT * dropT;

  const basePosX = 0.255;
  const basePosY = -0.205;
  const basePosZ = -0.67;

  return {
    posX: basePosX + state.swayX + bobX,
    posY: basePosY + state.swayY + bobY - dropCurve * 0.28,
    posZ: basePosZ + state.recoilZ + dropCurve * 0.12,
    rotX: 0.03 + state.recoilPitch + state.aimPitchOffset - dropCurve * 0.55,
    rotY: 0.12 + state.aimYawOffset - state.swayX * 1.4,
    rotZ: state.recoilRoll - state.swayX * 1.1,
    muzzleFlashScale: state.muzzleFlash,
    spinAngle: state.spinAngle,
    visible: true,
  };
}
