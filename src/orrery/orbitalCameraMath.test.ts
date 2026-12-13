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
  it('places landing threshold inside billowing cumulus deck above 3D mountain peaks', () => {
    const earthR = 12.5;
    const threshold = getPlanetEntryThreshold(earthR, 'sphere');
    // Must sit inside 1.028R cumulus deck while safely above 1.020R terrain collider boundary
    assert.ok(threshold < earthR * 1.032, 'threshold should trigger inside billowing clouds');
    assert.ok(threshold > earthR * 1.021, 'threshold must clear raised 3D terrain collider');
  });

  it('narrows telephoto FOV and swells cloud mist during brief cloud fly-through', () => {
    const r = 12.5;
    const far = computeDescentMetrics(r * 3.4, r, 'sphere');
    assert.equal(far.progress, 0);
    assert.equal(far.cloudVeilOpacity, 0);
    assert.equal(far.targetFovDeg, BASE_SPACE_FOV_DEG);

    const midAtmo = computeDescentMetrics(r * 1.45, r, 'sphere');
    assert.ok(midAtmo.progress > 0.7 && midAtmo.progress < 0.85);
    assert.equal(midAtmo.cloudVeilOpacity, 0, 'mid-atmosphere approach must stay crystal clear');
    assert.ok(midAtmo.targetFovDeg < BASE_SPACE_FOV_DEG);
    assert.ok(midAtmo.targetFovDeg > MIN_DIVE_FOV_DEG);

    const nearHorizon = computeDescentMetrics(r * 1.08, r, 'sphere');
    assert.equal(nearHorizon.cloudVeilOpacity, 0, 'curved horizon & upper clouds stay unobstructed above 1.042R');

    const inCumulus = computeDescentMetrics(r * 1.026, r, 'sphere');
    assert.ok(inCumulus.progress > 0.99);
    assert.ok(inCumulus.cloudVeilOpacity > 0.82);
    assert.ok(Math.abs(inCumulus.targetFovDeg - MIN_DIVE_FOV_DEG) < 0.25);
  });

  it('scales mouse-wheel zoom logarithmically across 5x Solar System distances', () => {
    const minDist = 12.75;
    const maxDist = 2200;

    const farNext = computeLogZoomDistance(600, minDist, maxDist, -100);
    const farStep = 600 - farNext;

    const closeNext = computeLogZoomDistance(14.5, minDist, maxDist, -100);
    const closeStep = 14.5 - closeNext;

    assert.ok(farStep > 60, 'far scroll should cross deep space briskly');
    assert.ok(closeStep < 2.2, 'close scroll should glide gently over cloud tops');
    assert.equal(computeLogZoomDistance(12.8, minDist, maxDist, -200), minDist);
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
