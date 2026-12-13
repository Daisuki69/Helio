import * as THREE from 'three';

export interface VaginaMoonPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  stretchAmount: number;
  thrustPulse: number;
  isClimaxWindow: boolean;
  planetTiltX?: number;
  planetTiltZ?: number;
  planetSpinBoost?: number;
}

const ORBIT_PERIOD_DAYS = 10.6;
const ECCENTRICITY = 0.54;
const PRECESSION_RATE = 0.145;
const RIM_LOCAL_OFFSET = 0.82;
const TIP_APEX_Y = 1.43;

const _targetDir = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _lookMat = new THREE.Matrix4();
const _frontHint = new THREE.Vector3();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep01(x: number): number {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

function solveKeplerEccentric(meanAnomaly: number, e: number): number {
  let E = meanAnomaly;
  for (let i = 0; i < 6; i++) {
    const f = E - e * Math.sin(E) - meanAnomaly;
    const fp = 1 - e * Math.cos(E);
    E -= f / Math.max(0.15, fp);
  }
  return E;
}

function evaluateLocalOrbitalPoint(
  simDays: number
): { s: number; y: number; omega: number; eccentric: number; dyDtSign: number } {
  const safeDays = Math.max(0, simDays);
  const phase = (safeDays / ORBIT_PERIOD_DAYS) * Math.PI * 2;
  const cycleCount = Math.floor(phase / (Math.PI * 2));
  const localM = phase - cycleCount * Math.PI * 2;
  const E = solveKeplerEccentric(localM, ECCENTRICITY);
  const cosE = Math.cos(E);
  const sinE = Math.sin(E);

  const halfDrop = 0.5 * (1 - cosE);
  const s = 2.75 * sinE * Math.pow(Math.max(0, halfDrop), 0.72);
  const y = 2.38 - 1.52 * cosE;
  const omega = 0.34 + safeDays * PRECESSION_RATE;
  const dyDtSign = sinE >= 0 ? 1 : -1;

  return { s, y, omega, eccentric: E, dyDtSign };
}

export class VaginaOrbitSimulator {
  private readonly worldScale: number;

  constructor(worldScale = 1) {
    this.worldScale = worldScale;
  }

  public reset(): void {}

  public evaluateAt(simDays: number, out: VaginaMoonPose): void {
    const pt = evaluateLocalOrbitalPoint(simDays);
    const cosO = Math.cos(pt.omega);
    const sinO = Math.sin(pt.omega);

    const px = pt.s * cosO;
    const py = pt.y;
    const pz = pt.s * sinO;
    out.position.set(px, py, pz);

    const tipDist = Math.hypot(px, py - 1.05, pz);
    const coaxialBlend = smoothstep01((2.25 - py) / 0.85) * (1 - smoothstep01(Math.abs(pt.s) / 0.85));

    _targetPos.set(0, 1.05, 0).sub(out.position);
    if (_targetPos.lengthSq() < 1e-5) {
      _targetPos.set(0, -1, 0);
    } else {
      _targetPos.normalize();
    }
    _targetDir.set(0, -1, 0);
    _targetPos.lerp(_targetDir, coaxialBlend).normalize();
    _targetDir.copy(_targetPos);

    _frontHint.set(-sinO, 0, cosO);
    if (Math.abs(_targetDir.dot(_frontHint)) > 0.95) {
      _frontHint.set(0, 0, 1);
    }
    _targetPos.copy(out.position).sub(_targetDir);
    _lookMat.lookAt(out.position, _targetPos, _frontHint);
    out.quaternion.setFromRotationMatrix(_lookMat);

    const rimY = py - RIM_LOCAL_OFFSET;
    const isOverTip = Math.abs(pt.s) < 0.45 && py < 2.25;
    const insertionDepth = isOverTip ? clamp((1.44 - rimY) / 0.72, 0, 1) : 0;
    out.stretchAmount = smoothstep01(insertionDepth);

    const depthNorm = isOverTip ? clamp((1.52 - py) / 0.68, 0, 1) : 0;
    out.thrustPulse = smoothstep01(depthNorm);

    out.isClimaxWindow =
      pt.dyDtSign > 0 &&
      isOverTip &&
      rimY >= TIP_APEX_Y - 0.22 &&
      rimY <= TIP_APEX_Y + 0.16;

    const tidalStrength = (1 - smoothstep01((tipDist - 0.9) / 2.6)) * (1 - coaxialBlend * 0.78);
    const leanMag = clamp(pt.s / 2.6, -1, 1) * 0.19 * tidalStrength;
    out.planetTiltZ = -leanMag * cosO;
    out.planetTiltX = leanMag * sinO;
    out.planetSpinBoost = 1 + out.thrustPulse * 1.4;

    out.position.multiplyScalar(this.worldScale);
  }

  public fillDynamicTrail(
    simDays: number,
    positions: Float32Array,
    totalPoints: number
  ): void {
    const pastWindow = ORBIT_PERIOD_DAYS * 0.55;
    const futureWindow = ORBIT_PERIOD_DAYS * 0.95;
    const startDay = Math.max(0, simDays - pastWindow);
    const span = pastWindow + futureWindow;
    const denom = Math.max(1, totalPoints - 1);

    for (let i = 0; i < totalPoints; i++) {
      const t = startDay + (i / denom) * span;
      const pt = evaluateLocalOrbitalPoint(t);
      const cosO = Math.cos(pt.omega);
      const sinO = Math.sin(pt.omega);
      positions[i * 3] = pt.s * cosO * this.worldScale;
      positions[i * 3 + 1] = pt.y * this.worldScale;
      positions[i * 3 + 2] = pt.s * sinO * this.worldScale;
    }
  }
}
