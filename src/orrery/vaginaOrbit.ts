import * as THREE from 'three';

export interface VaginaMoonPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  /** 0..1 elastic parting/flare of the opening folds while Dick Planet's tip is inserted */
  stretchAmount: number;
  /** 0..1 rhythmic shaft tension pulse during deep tidal pass-through */
  thrustPulse: number;
  /** True right as the moon's entry rim slides clear of the tip on slingshot exit */
  isClimaxWindow: boolean;
}

type OrbitMode = 'orbit' | 'capture_in' | 'rebound_out';

interface PhysicsState {
  simDay: number;
  s: number;
  y: number;
  vs: number;
  vy: number;
  omega: number;
  omegaVel: number;
  mode: OrbitMode;
  orbitTime: number;
  deepDwell: number;
  prevRimY: number;
}

const SUBSTEP_DAYS = 0.015;
const CHECKPOINT_INTERVAL_DAYS = 2.0;

// Gravitational & tidal parameters tuned for a ~12-day natural 2-body period
const GRAV_CENTER_Y = 0.2;
const MU_OUTER = 4.95;
const SOFTENING_SQ = 0.25 * 0.25;
const MU_TIP = 6.8;

const RIM_LOCAL_OFFSET = 0.82; // Moon's +Z entry rim extends ~0.82 below center when aimed down
const TIP_APEX_Y = 1.373; // Dick Planet's crown tip apex

// Scratch math objects for zero-GC evaluation
const _targetDir = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _lookMat = new THREE.Matrix4();
const _frontHint = new THREE.Vector3();

function smoothstep01(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

function cloneState(st: PhysicsState): PhysicsState {
  return { ...st };
}

function createInitialState(): PhysicsState {
  return {
    simDay: 0,
    s: 2.75,
    y: GRAV_CENTER_Y,
    vs: 0.0,
    vy: -1.34,
    omega: 0.35,
    omegaVel: 0.032,
    mode: 'orbit',
    orbitTime: 2.8,
    deepDwell: 0,
    prevRimY: 2.0,
  };
}

/**
 * Computes continuous 2-body gravitational + quadrupole tidal acceleration in (s, y).
 */
function computeAccel(
  s: number,
  y: number,
  vs: number,
  vy: number,
  mode: OrbitMode,
  orbitTime: number
): { as: number; ay: number; dOmegaAccel: number } {
  const dy = y - GRAV_CENTER_Y;
  const rSq = s * s + dy * dy + SOFTENING_SQ;
  const r = Math.sqrt(rSq);
  const invR3 = 1 / (rSq * r);

  // Base 2-body gravitational attraction
  let as = -MU_OUTER * s * invR3;
  let ay = -MU_OUTER * dy * invR3;

  // Oblate J2 perturbation + subtle nodal precession torque near Dick Planet
  const r5 = rSq * rSq * r;
  const j2Factor = 0.42 / Math.max(0.45, r5);
  as += as * j2Factor;
  ay += ay * j2Factor;

  let dOmegaAccel = 0;

  if (mode === 'orbit') {
    // Gentle polar funnel alignment as the moon arcs back over the upper sector
    if (orbitTime > 7.4 && y > 1.35 && Math.abs(s) < 2.2) {
      const funnelW =
        smoothstep01((orbitTime - 7.4) / 1.2) *
        smoothstep01((y - 1.35) / 0.85) *
        (1 - smoothstep01(Math.abs(s) / 2.2));
      as += (-7.5 * s - 3.8 * vs) * funnelW;
      if (Math.abs(s) < 0.78) {
        ay -= 2.2 * funnelW * (1 - Math.abs(s) / 0.78);
      }
    }
    // Gentle apoapsis boundary trim so orbits stay within ~3.15 radius
    if (r > 3.15) {
      const radialVel = (s * vs + dy * vy) / r;
      if (radialVel > 0) {
        const trim = (r - 3.15) * 0.6;
        as -= (s / r) * trim;
        ay -= (dy / r) * trim;
      }
    }
  } else if (mode === 'capture_in') {
    // Coaxial shaft alignment
    as = -26.0 * s - 9.5 * vs;

    // Smooth tip gravity + viscous tidal sleeve drag + deep elastic compression
    const dTip = Math.max(0.32, y - 0.12);
    ay = -MU_TIP / (dTip * dTip + 0.42);

    const sleeveDepth = THREE.MathUtils.clamp((2.25 - y) / 1.48, 0, 1);
    if (sleeveDepth > 0) {
      const dragW = smoothstep01(sleeveDepth);
      if (vy < 0) {
        ay += -4.2 * dragW * vy;
      }
      // Smooth elastic compression halts downward infall cleanly around y ≈ 0.78 - 0.84
      const deepCompression = Math.max(0, 1.21 - y);
      if (deepCompression > 0) {
        ay += 27.5 * Math.pow(deepCompression, 1.22);
      }
    }
  } else {
    // 'rebound_out': Smooth slingshot ejection curving gracefully back into a ~12-day orbit
    const exitBlend = smoothstep01((y - 1.65) / 0.85);
    as = -18.0 * s * (1 - exitBlend) - 5.5 * vs * (1 - exitBlend);

    // Tangential orbital slingshot & nodal azimuth torque as moon clears the tip
    if (y > 1.72) {
      const kickW = smoothstep01((y - 1.72) / 0.48);
      as += 3.8 * kickW;
      dOmegaAccel = 1.65 * kickW;
    }

    const dTip = Math.max(0.35, y - 0.12);
    ay = -MU_TIP / (dTip * dTip + 0.45);
    const ejectSpan = THREE.MathUtils.clamp((2.08 - y) / 1.3, 0, 1);
    ay += 13.4 * smoothstep01(ejectSpan);
    if (y > 2.12 && vy > 0) {
      ay -= 2.8 * vy * smoothstep01((y - 2.12) / 0.5);
    }
  }

  return { as, ay, dOmegaAccel };
}

function advanceSubstep(st: PhysicsState, dt: number): void {
  const prevRimY = st.y - RIM_LOCAL_OFFSET;

  // Velocity-Verlet Step 1
  const f1 = computeAccel(st.s, st.y, st.vs, st.vy, st.mode, st.orbitTime);
  const halfDt = 0.5 * dt;

  const sMid = st.s + st.vs * dt + f1.as * halfDt * dt;
  const yMid = st.y + st.vy * dt + f1.ay * halfDt * dt;
  const vsPred = st.vs + f1.as * dt;
  const vyPred = st.vy + f1.ay * dt;

  const f2 = computeAccel(sMid, yMid, vsPred, vyPred, st.mode, st.orbitTime + dt);

  st.s = sMid;
  st.y = yMid;
  st.vs = st.vs + (f1.as + f2.as) * halfDt;
  st.vy = st.vy + (f1.ay + f2.ay) * halfDt;

  // Oblate nodal precession rate (advances azimuth smoothly around Dick Planet's +Y axis)
  const omegaDrag = -1.2 * (st.omegaVel - 0.032);
  st.omegaVel += ((f1.dOmegaAccel + f2.dOmegaAccel) * 0.5 + omegaDrag) * dt;
  st.omega += st.omegaVel * dt;

  st.simDay += dt;
  st.prevRimY = prevRimY;

  // Mode transitions (continuous in position and velocity)
  if (st.mode === 'orbit') {
    st.orbitTime += dt;
    if (st.orbitTime > 7.8 && st.y > 1.75 && Math.abs(st.s) < 0.58) {
      st.mode = 'capture_in';
      st.deepDwell = 0;
    }
  } else if (st.mode === 'capture_in') {
    if (st.y < 1.05) {
      st.deepDwell += dt;
    }
    if (st.vy >= -0.08 && st.deepDwell >= 0.45 && st.y < 1.35) {
      st.mode = 'rebound_out';
    }
  } else if (st.mode === 'rebound_out') {
    if (st.y > 2.52 || (st.y > 2.28 && st.vy <= 0.15)) {
      const dy = st.y - GRAV_CENTER_Y;
      const r = Math.hypot(st.s, dy);
      const targetSpeed = Math.sqrt((MU_OUTER * 0.96) / Math.max(2.3, r));
      const tx = dy / Math.max(0.01, r);
      const ty = -st.s / Math.max(0.01, r);
      st.vs = THREE.MathUtils.lerp(st.vs, tx * targetSpeed, 0.85);
      st.vy = THREE.MathUtils.lerp(st.vy, ty * targetSpeed, 0.85);
      st.mode = 'orbit';
      st.orbitTime = 0;
      st.deepDwell = 0;
    }
  }
}

function stateToPose(st: PhysicsState, out: VaginaMoonPose): void {
  const cosO = Math.cos(st.omega);
  const sinO = Math.sin(st.omega);

  const px = st.s * cosO;
  const pz = st.s * sinO;
  const py = st.y;
  out.position.set(px, py, pz);

  // Smooth tidal orientation:
  // In free orbit, entry (+Z) gently pitches toward Dick Planet's tip/velocity arc;
  // near/above the tip during capture and rebound, tidal torque aligns opening straight down (-Y).
  const tipProx =
    st.mode === 'orbit'
      ? smoothstep01((st.y - 1.25) / 1.35) * (1 - smoothstep01(Math.abs(st.s) / 2.3))
      : 1.0;

  if (tipProx > 0.96) {
    _targetDir.set(0, -1, 0);
  } else {
    _targetPos.set(0, 0.75, 0).sub(out.position).normalize();
    _targetDir.set(0, -1, 0);
    _targetPos.lerp(_targetDir, tipProx).normalize();
    _targetDir.copy(_targetPos);
  }

  _frontHint.set(-sinO, 0, cosO);
  if (Math.abs(_targetDir.dot(_frontHint)) > 0.95) {
    _frontHint.set(0, 0, 1);
  }
  _targetPos.copy(out.position).sub(_targetDir);
  _lookMat.lookAt(out.position, _targetPos, _frontHint);
  out.quaternion.setFromRotationMatrix(_lookMat);

  const rimY = st.y - RIM_LOCAL_OFFSET;
  const isOverTip = Math.abs(st.s) < 0.35 && st.y > 0.35;
  const insertionDepth = isOverTip ? THREE.MathUtils.clamp((1.42 - rimY) / 0.72, 0, 1) : 0;
  out.stretchAmount = smoothstep01(insertionDepth);

  // Synchronized tension pulse grows smoothly near deepest insertion
  const depthNorm = isOverTip ? THREE.MathUtils.clamp((1.48 - st.y) / 0.72, 0, 1) : 0;
  out.thrustPulse = smoothstep01(depthNorm);

  // Trigger summit emergence splash cleanly right as the rim clears Dick Planet's tip on exit
  out.isClimaxWindow =
    st.mode === 'rebound_out' &&
    st.vy > 0 &&
    rimY >= TIP_APEX_Y - 0.14 &&
    rimY <= TIP_APEX_Y + 0.18;
}

/**
 * Deterministic 2-body gravitational + tidal pass-through simulator with checkpoint caching.
 * Supports smooth forward playback, high time-scales, reverse playback, and epoch resets.
 */
export class VaginaOrbitSimulator {
  private current: PhysicsState;
  private checkpoints: PhysicsState[] = [];
  private readonly worldScale: number;

  constructor(worldScale = 1) {
    this.worldScale = worldScale;
    this.current = createInitialState();
    this.checkpoints.push(cloneState(this.current));
  }

  public reset(): void {
    this.current = createInitialState();
    this.checkpoints = [cloneState(this.current)];
  }

  private stepToDay(targetDay: number): PhysicsState {
    const clampedDay = Math.max(0, targetDay);

    // If scrubbing backward, restore from the nearest earlier checkpoint
    if (clampedDay < this.current.simDay) {
      let best = this.checkpoints[0];
      for (let i = this.checkpoints.length - 1; i >= 0; i--) {
        if (this.checkpoints[i].simDay <= clampedDay) {
          best = this.checkpoints[i];
          break;
        }
      }
      this.current = cloneState(best);
    }

    // Advance in fixed substeps, recording checkpoints periodically
    let safety = 0;
    while (this.current.simDay + SUBSTEP_DAYS <= clampedDay && safety < 25000) {
      advanceSubstep(this.current, SUBSTEP_DAYS);
      safety++;
      const lastCp = this.checkpoints[this.checkpoints.length - 1];
      if (this.current.simDay - lastCp.simDay >= CHECKPOINT_INTERVAL_DAYS) {
        this.checkpoints.push(cloneState(this.current));
        if (this.checkpoints.length > 400) {
          // Keep evenly spaced older checkpoints so memory stays tiny
          this.checkpoints.splice(1, 1);
        }
      }
    }

    // Fractional remainder step on a temporary copy so checkpoints remain exact multiples
    const rem = clampedDay - this.current.simDay;
    if (rem > 1e-5) {
      const temp = cloneState(this.current);
      advanceSubstep(temp, rem);
      return temp;
    }
    return this.current;
  }

  public evaluateAt(simDays: number, out: VaginaMoonPose): void {
    const st = this.stepToDay(simDays);
    stateToPose(st, out);
    out.position.multiplyScalar(this.worldScale);
  }

  /**
   * Fills a pre-allocated Float32Array (length = totalPoints * 3) with a live trailing + upcoming
   * gravitational rosette curve centered on the current simulation time.
   */
  public fillDynamicTrail(simDays: number, positions: Float32Array, totalPoints: number): void {
    const pastWindow = 8.5;
    const futureWindow = 13.5;
    const startDay = Math.max(0, simDays - pastWindow);
    const endDay = startDay + pastWindow + futureWindow;
    const span = Math.max(0.5, endDay - startDay);

    // Evaluate backwards/forwards cleanly from earliest checkpoint before startDay
    let probe = cloneState(this.checkpoints[0]);
    for (let i = this.checkpoints.length - 1; i >= 0; i--) {
      if (this.checkpoints[i].simDay <= startDay) {
        probe = cloneState(this.checkpoints[i]);
        break;
      }
    }

    while (probe.simDay + SUBSTEP_DAYS <= startDay) {
      advanceSubstep(probe, SUBSTEP_DAYS);
    }
    const startRem = startDay - probe.simDay;
    if (startRem > 1e-5) advanceSubstep(probe, startRem);

    const stepDays = span / Math.max(1, totalPoints - 1);
    for (let i = 0; i < totalPoints; i++) {
      const cosO = Math.cos(probe.omega);
      const sinO = Math.sin(probe.omega);
      positions[i * 3] = probe.s * cosO * this.worldScale;
      positions[i * 3 + 1] = probe.y * this.worldScale;
      positions[i * 3 + 2] = probe.s * sinO * this.worldScale;

      if (i < totalPoints - 1) {
        let rem = stepDays;
        while (rem > SUBSTEP_DAYS) {
          advanceSubstep(probe, SUBSTEP_DAYS);
          rem -= SUBSTEP_DAYS;
        }
        if (rem > 1e-5) advanceSubstep(probe, rem);
      }
    }
  }
}
