import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BASE_SPACE_FOV_DEG,
  computeDescentMetrics,
  computeLogZoomDistance,
  computeOrbitFocusPosition,
  getPlanetEntryThreshold,
  MIN_DIVE_FOV_DEG,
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
});
