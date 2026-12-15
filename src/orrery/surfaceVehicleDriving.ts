import * as THREE from 'three';
import {
  resolveSurfaceMovement,
  type SurfaceBoxCollider,
  type SurfaceCylinderCollider,
} from './collisions';

export interface DrivingVehicleState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  steerAngle: number;
  driftFactor: number;
  boostFuel: number;
  wheelSpin: number;
  pitch: number;
  roll: number;
}

export interface DrivingInput {
  throttle: number;
  steer: number;
  handbrake: boolean;
  boost: boolean;
}

export interface DrivingStepResult {
  collided: boolean;
  impactSpeed: number;
  speedKmh: number;
}

export interface DrivableCandidate {
  index: number;
  x: number;
  z: number;
  destroyed: boolean;
  label: string;
}

export function createDrivingVehicleState(
  x: number,
  y: number,
  z: number,
  yaw: number
): DrivingVehicleState {
  return {
    x,
    y,
    z,
    yaw,
    speed: 0,
    steerAngle: 0,
    driftFactor: 0,
    boostFuel: 1,
    wheelSpin: 0,
    pitch: 0,
    roll: 0,
  };
}

export function findNearestDrivableVehicle(
  px: number,
  pz: number,
  candidates: readonly DrivableCandidate[],
  maxDist = 6.2
): { index: number; label: string; dist: number } | null {
  let bestDist = maxDist;
  let best: { index: number; label: string; dist: number } | null = null;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (c.destroyed) continue;
    const d = Math.hypot(c.x - px, c.z - pz);
    if (d <= bestDist) {
      bestDist = d;
      best = { index: c.index, label: c.label, dist: d };
    }
  }
  return best;
}

const _vehPosScratch = new THREE.Vector3();
const _vehVelScratch = new THREE.Vector3();
const _vehColRes = { collided: false, supportY: -Infinity };

export function stepVehicleDriving(
  state: DrivingVehicleState,
  input: DrivingInput,
  dt: number,
  groundHeightAt: (x: number, z: number) => number,
  staticColliders: readonly SurfaceCylinderCollider[],
  staticBoxColliders: readonly SurfaceBoxCollider[],
  maxRadius: number
): DrivingStepResult {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const boosting = input.boost && input.throttle > 0.1 && state.boostFuel > 0.04;
  if (boosting) {
    state.boostFuel = Math.max(0, state.boostFuel - safeDt * 0.42);
  } else {
    state.boostFuel = Math.min(1, state.boostFuel + safeDt * 0.22);
  }

  const maxForward = boosting ? 42 : 28;
  const maxReverse = -12;
  const accel = boosting ? 36 : 22;

  if (input.handbrake) {
    const decel = 26 * safeDt;
    if (Math.abs(state.speed) <= decel) state.speed = 0;
    else state.speed -= Math.sign(state.speed) * decel;
  } else if (input.throttle > 0.05) {
    state.speed += input.throttle * accel * safeDt;
  } else if (input.throttle < -0.05) {
    const brakeRate = state.speed > 0.5 ? 32 : 16;
    state.speed += input.throttle * brakeRate * safeDt;
  } else {
    state.speed *= Math.exp(-2.1 * safeDt);
    if (Math.abs(state.speed) < 0.08) state.speed = 0;
  }

  state.speed = Math.max(maxReverse, Math.min(maxForward, state.speed));

  const targetSteer = input.steer * (input.handbrake ? 1.32 : 1.0);
  state.steerAngle += (targetSteer - state.steerAngle) * Math.min(1, safeDt * 10);

  const speedNorm = Math.min(1, Math.abs(state.speed) / 7.5);
  const turnSign = state.speed >= -0.05 ? 1 : -1;
  const highSpeedDamp = 1 / (1 + Math.abs(state.speed) * 0.022);
  const yawRate = state.steerAngle * 2.45 * speedNorm * highSpeedDamp * turnSign;
  state.yaw -= yawRate * safeDt;

  const targetDrift =
    input.handbrake && Math.abs(state.speed) > 6 && Math.abs(state.steerAngle) > 0.15
      ? Math.sign(state.steerAngle) * 0.35
      : 0;
  state.driftFactor += (targetDrift - state.driftFactor) * Math.min(1, safeDt * 7);

  const fwdX = Math.sin(state.yaw);
  const fwdZ = Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);

  const moveX = (fwdX + rightX * state.driftFactor) * state.speed * safeDt;
  const moveZ = (fwdZ + rightZ * state.driftFactor) * state.speed * safeDt;

  _vehPosScratch.set(state.x, state.y, state.z);
  _vehVelScratch.set(moveX / safeDt, 0, moveZ / safeDt);
  const prevSpeed = Math.abs(state.speed);

  resolveSurfaceMovement(
    _vehPosScratch,
    _vehVelScratch,
    moveX,
    moveZ,
    state.y,
    1.65,
    1.85,
    staticColliders,
    _vehColRes,
    undefined,
    staticBoxColliders
  );

  const rDist = Math.hypot(_vehPosScratch.x, _vehPosScratch.z);
  if (rDist > maxRadius && maxRadius > 1) {
    const s = maxRadius / rDist;
    _vehPosScratch.x *= s;
    _vehPosScratch.z *= s;
  }

  const actualDist = Math.hypot(_vehPosScratch.x - state.x, _vehPosScratch.z - state.z);
  const wantedDist = Math.hypot(moveX, moveZ);
  state.x = _vehPosScratch.x;
  state.z = _vehPosScratch.z;

  let impactSpeed = 0;
  if (_vehColRes.collided && wantedDist > 0.01 && actualDist < wantedDist * 0.65) {
    impactSpeed = prevSpeed;
    state.speed *= -0.22;
  }

  const gy = groundHeightAt(state.x, state.z);
  state.y = gy;
  state.wheelSpin += state.speed * safeDt * 2.4;

  const frontY = groundHeightAt(state.x + fwdX * 1.6, state.z + fwdZ * 1.6);
  const backY = groundHeightAt(state.x - fwdX * 1.6, state.z - fwdZ * 1.6);
  const leftY = groundHeightAt(state.x - rightX * 1.0, state.z - rightZ * 1.0);
  const rightY = groundHeightAt(state.x + rightX * 1.0, state.z + rightZ * 1.0);
  const targetPitch = Math.atan2(frontY - backY, 3.2);
  const targetRoll = Math.atan2(rightY - leftY, 2.0) - state.steerAngle * speedNorm * 0.07;
  state.pitch += (targetPitch - state.pitch) * Math.min(1, safeDt * 12);
  state.roll += (targetRoll - state.roll) * Math.min(1, safeDt * 12);

  return {
    collided: _vehColRes.collided,
    impactSpeed,
    speedKmh: Math.round(Math.abs(state.speed) * 3.6),
  };
}

export function computeVehicleChaseCamera(
  state: DrivingVehicleState,
  lookYawOffset: number,
  lookPitch: number,
  groundHeightAt: (x: number, z: number) => number
): { camX: number; camY: number; camZ: number; lookX: number; lookY: number; lookZ: number } {
  const orbitYaw = state.yaw + lookYawOffset;
  const dist = 7.8;
  const elev = Math.max(1.8, 3.1 - lookPitch * 3.2);
  const camX = state.x - Math.sin(orbitYaw) * dist;
  const camZ = state.z - Math.cos(orbitYaw) * dist;
  const groundAtCam = groundHeightAt(camX, camZ);
  const camY = Math.max(groundAtCam + 1.15, state.y + elev);
  return {
    camX,
    camY,
    camZ,
    lookX: state.x + Math.sin(state.yaw) * 4.5,
    lookY: state.y + 1.45,
    lookZ: state.z + Math.cos(state.yaw) * 4.5,
  };
}
