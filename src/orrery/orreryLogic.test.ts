import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import { STAR_SYSTEMS } from '../data/systems';
import {
  buildOrbitCurvePoints,
  evaluateKeplerOrbit,
  formatSimDate,
  solveEccentricAnomaly,
} from './kepler';
import {
  formatTimeScale,
  hashString,
  hexToRgb,
  mixRgb,
  mulberry32,
  sliderToSpeed,
  speedToSlider,
  wrapAngleDelta,
} from './shared';
import { VaginaOrbitSimulator, type VaginaMoonPose } from './vaginaOrbit';

describe('shared math and formatting helpers', () => {
  it('produces deterministic hashes and PRNG streams', () => {
    const h1 = hashString('earth');
    const h2 = hashString('earth');
    assert.equal(h1, h2);
    assert.notEqual(h1, hashString('mars'));

    const r1 = mulberry32(h1);
    const r2 = mulberry32(h2);
    for (let i = 0; i < 8; i++) {
      const v1 = r1();
      const v2 = r2();
      assert.equal(v1, v2);
      assert.ok(v1 >= 0 && v1 < 1);
    }
  });

  it('converts and mixes hex colors accurately', () => {
    assert.deepEqual(hexToRgb('#ff8000'), [255, 128, 0]);
    assert.deepEqual(mixRgb([0, 100, 200], [100, 200, 0], 0.5), [50, 150, 100]);
  });

  it('wraps angle deltas cleanly to [-PI, PI]', () => {
    assert.ok(Math.abs(wrapAngleDelta(Math.PI * 2)) < 1e-9);
    assert.ok(Math.abs(wrapAngleDelta(Math.PI * 1.5) - -Math.PI * 0.5) < 1e-9);
    assert.ok(Math.abs(wrapAngleDelta(-Math.PI * 1.5) - Math.PI * 0.5) < 1e-9);
  });

  it('round-trips logarithmic time-scale slider mapping and formats rates', () => {
    for (const speed of [1 / 1440, 15 / 1440, 0.05, 0.5, 1, 12, 60, 365]) {
      const slider = speedToSlider(speed);
      const back = sliderToSpeed(slider);
      assert.ok(Math.abs(back - speed) / speed < 1e-6);
    }
    assert.equal(formatTimeScale(365.25), '1.0 yr/s');
    assert.equal(formatTimeScale(-12), '-12 d/s');
    assert.equal(formatTimeScale(0.5), '12.0 hr/s');
    assert.equal(formatTimeScale(15 / 1440), '15 min/s');
  });
});

describe('Kepler orbital solver', () => {
  const solar = STAR_SYSTEMS[0];
  const earth = solar.planets.find((p) => p.id === 'earth')!;

  it('solves Kepler equation M = E - e*sin(E) to high precision', () => {
    for (const e of [0, 0.0167, 0.2056, 0.5]) {
      for (const M of [0, 0.7, Math.PI, 4.9]) {
        const E = solveEccentricAnomaly(M, e);
        const residual = Math.abs(E - e * Math.sin(E) - M);
        assert.ok(residual < 1e-6, `residual ${residual} too large for e=${e}, M=${M}`);
      }
    }
  });

  it('evaluates periodic planet state and finite orbit curve points', () => {
    const p0 = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const state = {
      trueAnomalyRad: 0,
      trueAnomalyDeg: 0,
      heliocentricDistanceAU: 0,
      instantVelocityKmS: 0,
      orbitalProgress: 0,
    };
    evaluateKeplerOrbit(earth, 0, p0, state);
    evaluateKeplerOrbit(earth, earth.orbitalPeriodDays, p1);
    assert.ok(p0.distanceTo(p1) < 1e-4);
    assert.ok(state.heliocentricDistanceAU > 0.97 && state.heliocentricDistanceAU < 1.03);
    assert.ok(state.instantVelocityKmS > 28 && state.instantVelocityKmS < 32);

    const curve = buildOrbitCurvePoints(earth, 64);
    assert.equal(curve.length, 65);
    assert.ok(curve[0].distanceTo(curve[64]) < 1e-4);
  });

  it('formats simulation epoch dates consistently', () => {
    assert.equal(formatSimDate(0), '2026 Jan 01');
    assert.equal(formatSimDate(365), '2027 Jan 01');
  });
});

describe('VaginaOrbitSimulator 2-body precessing orbit', () => {
  it('stays deterministic across forward/backward time scrubbing and fills finite trails', () => {
    const sim = new VaginaOrbitSimulator();
    const poseA: VaginaMoonPose = {
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      stretchAmount: 0,
      thrustPulse: 0,
      engulfmentFactor: 0,
      isClimaxWindow: false,
    };
    const poseB: VaginaMoonPose = {
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      stretchAmount: 0,
      thrustPulse: 0,
      engulfmentFactor: 0,
      isClimaxWindow: false,
    };

    sim.evaluateAt(1.25, poseA);
    assert.ok(Number.isFinite(poseA.position.x) && Number.isFinite(poseA.position.y));
    assert.ok(poseA.stretchAmount >= 0 && poseA.stretchAmount <= 1);

    // Scrub forward then back to the same simDay and confirm deterministic state
    sim.evaluateAt(2.8, poseB);
    sim.evaluateAt(1.25, poseB);
    assert.ok(poseA.position.distanceTo(poseB.position) < 1e-3);

    const trail = new Float32Array(60 * 3);
    sim.fillDynamicTrail(1.25, trail, 60);
    for (let i = 0; i < trail.length; i++) {
      assert.ok(Number.isFinite(trail[i]), `non-finite trail coord at index ${i}`);
    }
  });
});
