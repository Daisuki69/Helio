import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BASE_SPACE_FOV_DEG,
  computeDescentMetrics,
  computeLogZoomDistance,
  computeOrbitFocusPosition,
  computeSpaceFlightRamp,
  computeStarApproachMetrics,
  computeSunlitOrbitAzimuth,
  getPlanetEntryThreshold,
  MIN_DIVE_FOV_DEG,
  MIN_SUN_SKIM_FOV_DEG,
  stepCriticallyDampedSpring,
} from './orbitalCameraMath';

describe('orbital camera scale, logarithmic zoom, and telephoto cloud-dive math', () => {
  it('places landing threshold inside surface-hugging cumulus deck above 3D mountain peaks', () => {
    const earthR = 50.0;
    const threshold = getPlanetEntryThreshold(earthR, 'sphere');
    // Triggers cleanly inside hugging 1.0068R cumulus deck while safely clearing 1.0046R terrain collider
    assert.ok(threshold < earthR * 1.007, 'threshold should trigger inside hugging clouds');
    assert.ok(threshold > earthR * 1.0048, 'threshold must clear raised 3D terrain collider');
  });

  it('narrows telephoto FOV and keeps descent clear until grazing hugging cloud tops', () => {
    const r = 50.0;
    const far = computeDescentMetrics(r * 2.8, r, 'sphere');
    assert.equal(far.progress, 0);
    assert.equal(far.cloudVeilOpacity, 0);
    assert.equal(far.targetFovDeg, BASE_SPACE_FOV_DEG);

    const midApproach = computeDescentMetrics(r * 1.4, r, 'sphere');
    assert.ok(midApproach.progress > 0.65 && midApproach.progress < 0.8);
    assert.equal(midApproach.cloudVeilOpacity, 0, 'mid-descent must stay crystal clear');
    assert.ok(midApproach.targetFovDeg < 18, 'telephoto FOV should narrow aggressively to flatten curvature');

    const nearHorizon = computeDescentMetrics(r * 1.02, r, 'sphere');
    assert.equal(nearHorizon.cloudVeilOpacity, 0, 'low-orbit horizon stays completely unobstructed above 1.012R');

    const inCumulus = computeDescentMetrics(r * 1.006, r, 'sphere');
    assert.ok(inCumulus.progress > 0.99);
    assert.ok(inCumulus.cloudVeilOpacity > 0.85);
    assert.ok(Math.abs(inCumulus.targetFovDeg - MIN_DIVE_FOV_DEG) < 0.05);
  });

  it('scales mouse-wheel zoom logarithmically across 4x Solar System distances', () => {
    const minDist = 50.24;
    const maxDist = 8800;

    const farNext = computeLogZoomDistance(2400, minDist, maxDist, -100);
    const farStep = 2400 - farNext;

    const closeNext = computeLogZoomDistance(55, minDist, maxDist, -100);
    const closeStep = 55 - closeNext;

    assert.ok(farStep > 240, 'far scroll should cross deep space briskly');
    assert.ok(closeStep < 8, 'close scroll should glide gently over cloud tops');
    assert.equal(computeLogZoomDistance(50.3, minDist, maxDist, -200), minDist);
  });

  it('places orbit camera on exact spherical shell around moving planet center', () => {
    const p = computeOrbitFocusPosition(50, 10, -25, 0, 0, 40);
    assert.ok(Math.abs(p.x - 50) < 1e-6);
    assert.ok(Math.abs(p.y - 10) < 1e-6);
    assert.ok(Math.abs(p.z - 15) < 1e-6);

    const dist = Math.hypot(p.x - 50, p.y - 10, p.z - -25);
    assert.ok(Math.abs(dist - 40) < 1e-6);
  });

  it('points focus camera azimuth toward the sunlit face in every quadrant and handles star origin', () => {
    const quadrants: [number, number][] = [
      [500, 300],
      [-500, 300],
      [-500, -300],
      [500, -300],
    ];
    for (const [px, pz] of quadrants) {
      const az = computeSunlitOrbitAzimuth(px, pz, 0.16);
      const cam = computeOrbitFocusPosition(px, 0, pz, az, 0, 120);
      const toCamX = cam.x - px;
      const toCamZ = cam.z - pz;
      const toSunX = -px;
      const toSunZ = -pz;
      const dot =
        (toCamX * toSunX + toCamZ * toSunZ) /
        (Math.hypot(toCamX, toCamZ) * Math.hypot(toSunX, toSunZ));
      assert.ok(dot > 0.95, `expected sunlit face dot > 0.95 for (${px},${pz}), got ${dot}`);
    }
    const starAz = computeSunlitOrbitAzimuth(0, 0);
    assert.ok(Number.isFinite(starAz));
  });

  it('frames the host star at base FOV on focus and narrows telephoto FOV smoothly on close approach', () => {
    const starR = 176.0;
    const focused = computeStarApproachMetrics(starR * 6.4, starR);
    assert.equal(focused.progress, 0);
    assert.equal(focused.targetFovDeg, BASE_SPACE_FOV_DEG);

    const mid = computeStarApproachMetrics(starR * 2.1, starR);
    assert.ok(mid.progress > 0.45 && mid.progress < 0.75);
    assert.ok(mid.targetFovDeg < BASE_SPACE_FOV_DEG - 4);
    assert.ok(mid.targetFovDeg > MIN_SUN_SKIM_FOV_DEG);

    const close = computeStarApproachMetrics(starR * 1.028, starR);
    assert.equal(close.progress, 1);
    assert.ok(Math.abs(close.targetFovDeg - MIN_SUN_SKIM_FOV_DEG) < 0.05);
  });

  it('converges critically-damped lens FOV springs monotonically with zero overshoot', () => {
    let val = BASE_SPACE_FOV_DEG;
    let vel = 0;
    const target = MIN_DIVE_FOV_DEG;
    for (let i = 0; i < 120; i++) {
      const next = stepCriticallyDampedSpring(val, vel, target, 6.0, 1 / 60);
      assert.ok(next.value <= val + 1e-6);
      assert.ok(next.value >= target - 1e-4, `overshot target: ${next.value} < ${target}`);
      val = next.value;
      vel = next.velocity;
    }
    assert.ok(Math.abs(val - target) < 0.01);
  });

  it('accelerates space WASD flight smoothly with hold duration and caps safely at 10x', () => {
    assert.equal(computeSpaceFlightRamp(0), 1);
    assert.equal(computeSpaceFlightRamp(-1), 1);
    const t1 = computeSpaceFlightRamp(1.0);
    const t2 = computeSpaceFlightRamp(2.5);
    const t6 = computeSpaceFlightRamp(6.0);
    assert.ok(t1 > 1.4 && t1 < 1.8);
    assert.ok(t2 > 3.2 && t2 < 4.5);
    assert.equal(t6, 10);
  });
});
