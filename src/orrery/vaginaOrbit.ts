import * as THREE from 'three';

export interface VaginaMoonPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  stretchAmount: number;
  thrustPulse: number;
  engulfmentFactor: number;
  isClimaxWindow: boolean;
  localX?: number;
  localY?: number;
  localZ?: number;
  rimClearance?: number;
  planetTiltX?: number;
  planetTiltZ?: number;
  planetSpinBoost?: number;
}

export const VAGINA_MOON_CLEARANCE_PROFILE = {
  outerShellRadiusRatio: 1.42,
  openingInnerRadiusRatio: 0.9,
  cavityDepthRatio: 1.26,
  outerFoldOffsetRatio: 0.68,
  innerFoldOffsetRatio: 0.52,
} as const;

const ORBIT_PERIOD_DAYS = 10.6;
const ECCENTRICITY = 0.54;
const PRECESSION_RATE = 0.145;
const RIM_LOCAL_OFFSET = 1.07;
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

  const y = 2.38 - 1.48 * cosE;
  const funnelOpen = smoothstep01((y - 2.62) / 0.82);
  const s = 2.65 * sinE * funnelOpen;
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

    const radial = Math.abs(pt.s);
    const tipDist = Math.hypot(px, py - 1.05, pz);
    const coaxialBlend =
      smoothstep01((2.52 - py) / 0.42) * (1 - smoothstep01(radial / 0.55));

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
    const rimClearance = rimY - TIP_APEX_Y;
    const isOverTip = radial < 0.32 && rimClearance < 0.08;
    const insertionDepth = isOverTip ? clamp((0.04 - rimClearance) / 0.72, 0, 1) : 0;
    out.stretchAmount = smoothstep01(insertionDepth);

    const depthNorm = isOverTip ? clamp((-0.02 - rimClearance) / 0.85, 0, 1) : 0;
    out.thrustPulse = smoothstep01(depthNorm);

    out.localX = px;
    out.localY = py;
    out.localZ = pz;
    out.rimClearance = rimClearance;

    const aligned = 1 - smoothstep01(radial / 0.32);
    out.engulfmentFactor = smoothstep01((0.08 - rimClearance) / 0.18) * aligned;

    out.isClimaxWindow =
      pt.dyDtSign > 0 &&
      isOverTip &&
      rimClearance >= -0.24 &&
      rimClearance <= 0.16;

    const tidalStrength =
      (1 - smoothstep01((tipDist - 0.9) / 2.6)) * (1 - coaxialBlend * 0.95);
    const leanMag = clamp(pt.s / 2.6, -1, 1) * 0.16 * tidalStrength;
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
