import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applySurfaceMouseDown,
  applySurfaceMouseUp,
  computeSurfaceMoonSkyPose,
  computeSurfaceSimDaysPerSec,
  computeSurfaceSolarCycle,
  computeVaginaSkyEngulfment,
  createSurfaceMouseButtonState,
  detectSurfaceOrbitalCatastrophe,
  formatLocalClock,
  type SurfaceOrbitalLiveSnapshot,
} from './surfaceOrbitalSync';

describe('surfaceOrbitalSync day/night cycle, moon orbits, catastrophes, and LMB+RMB input', () => {
  it('advances Earth smoothly through Day, Sunset, Night, Dawn and respects retrograde Venus', () => {
    const earth = {
      rotationPeriodHours: 23.93,
      axialTiltDeg: 23.44,
      surfaceStyle: 'earth' as const,
    };
    const venus = {
      rotationPeriodHours: -5832.5,
      axialTiltDeg: 177.36,
      surfaceStyle: 'venus' as const,
    };

    const noonish = computeSurfaceSolarCycle(0, 0, earth, 2.2, 'intact', 0);
    const night = computeSurfaceSolarCycle(0.45, 0, earth, 2.2, 'intact', 0);
    const eclipsed = computeSurfaceSolarCycle(0, 0, earth, 2.2, 'intact', 0.92);

    assert.ok(noonish.sunElevation > 0.4, 'initial landing should begin in daylight');
    assert.ok(noonish.dayFactor > 0.7);
    assert.ok(night.sunElevation < -0.2, 'half rotation later should be night');
    assert.ok(night.nightGlowFactor > 0.75, 'city windows and bioluminescence should glow at night');
    assert.ok(night.starVisibility > noonish.starVisibility, 'stars must emerge at night');
    assert.equal(night.phaseLabel, 'Night');
    assert.equal(eclipsed.phaseLabel, 'Eclipse');
    assert.ok(eclipsed.keyLightIntensity < noonish.keyLightIntensity * 0.45);
    assert.match(formatLocalClock(noonish.localHour), /^\d{2}:\d{2}$/);

    const v0 = computeSurfaceSolarCycle(0, 0, venus, 1.8, 'intact', 0);
    const v1 = computeSurfaceSolarCycle(0.3, 0, venus, 1.8, 'intact', 0);
    assert.ok(v1.planetRotationRad < v0.planetRotationRad, 'retrograde planet must spin opposite');
  });

  it('scales surface time smoothly without strobing and preserves rewind sign', () => {
    const slow = computeSurfaceSimDaysPerSec(0.1, 24);
    const normal = computeSurfaceSimDaysPerSec(12, 24);
    const fast = computeSurfaceSimDaysPerSec(365, 24);
    const rewind = computeSurfaceSimDaysPerSec(-60, 24);

    assert.equal(computeSurfaceSimDaysPerSec(0, 24), 0);
    assert.ok(slow > 0 && slow < normal && normal < fast);
    assert.ok(fast < 0.5, 'surface day speed must stay below epileptic strobe rates');
    assert.ok(rewind < 0, 'rewind speed must preserve negative direction');
  });

  it('projects regular moons and Vagina Moon dynamically across the surface sky', () => {
    const luna = {
      radiusVisual: 13,
      orbitRadiusVisual: 108,
      orbitalPeriodDays: 27.32,
      inclinationDeg: 5.14,
      initialAngleRad: 1.2,
    };
    const m0 = computeSurfaceMoonSkyPose(luna, 0, 0.56, 0.3, 0.8, -0.4, null);
    const m1 = computeSurfaceMoonSkyPose(luna, 3.0, 2.4, 0.3, 0.8, -0.4, null);
    assert.ok(
      Math.hypot(m1.dirX - m0.dirX, m1.dirY - m0.dirY, m1.dirZ - m0.dirZ) > 0.25,
      'moon must visibly move across the sky as planet rotates and moon orbits'
    );

    const vagina = {
      radiusVisual: 33,
      orbitRadiusVisual: 150,
      orbitalPeriodDays: 12,
      inclinationDeg: 0,
      initialAngleRad: 0,
      shapeVariant: 'vagina' as const,
    };
    const vFar = computeSurfaceMoonSkyPose(vagina, 0, 0.5, 0, 1, 0, {
      relX: 120,
      relY: 180,
      relZ: 20,
      destroyed: false,
    });
    const vClose = computeSurfaceMoonSkyPose(vagina, 5, 0.5, 0, 1, 0, {
      relX: 5,
      relY: 65,
      relZ: 0,
      destroyed: false,
    });
    assert.ok(vClose.apparentScale > vFar.apparentScale, 'Vagina Moon should loom larger on approach');
    assert.equal(vClose.aboveHorizon, true);

    const distantEngulf = computeVaginaSkyEngulfment(120, 180, 20, 0);
    assert.equal(distantEngulf.canopyOpacity, 0);
    assert.equal(distantEngulf.canopyDropProgress, 0);
    assert.ok(distantEngulf.loomingScale < 1.5);

    const approachEngulf = computeVaginaSkyEngulfment(6, 95, 4, 0.35);
    assert.ok(approachEngulf.loomingScale >= 3.0);
    assert.ok(approachEngulf.eclipseDim >= 0.45);
    assert.ok(approachEngulf.canopyOpacity <= 0.45);

    const fullEngulf = computeVaginaSkyEngulfment(0, 48, 0, 1.0);
    assert.ok(fullEngulf.canopyOpacity >= 0.96);
    assert.ok(fullEngulf.canopyDropProgress >= 0.95);
    assert.ok(fullEngulf.eclipseDim >= 0.85);
    assert.ok(fullEngulf.ambientGlowFactor >= 0.8);
    assert.ok(fullEngulf.sunVisibilityFactor <= 0.05);
    assert.equal(typeof m0.sunLitPhase, 'number');

    const vMid = computeSurfaceMoonSkyPose(vagina, 3, 0.5, 0, 1, 0, {
      relX: 2,
      relY: 65,
      relZ: 0,
      destroyed: false,
      engulfmentFactor: 0.65,
    });
    assert.ok(
      vMid.skyRadius - vMid.apparentScale * 38 > 95,
      'looming sky moon must stay cleanly above terrain peak altitudes before canopy takes over'
    );
  });

  it('detects lethal orbital planet destruction, supernova glow, and incoming impacts', () => {
    const snap: SurfaceOrbitalLiveSnapshot = {
      simDays: 10,
      planetX: 810,
      planetY: 0,
      planetZ: 0,
      planetHpRatio: 0,
      planetDestroyed: true,
      planetDestroyedCause: 'Solar Supernova Vaporization',
      isSplitting: false,
      scorchLevel: 1,
      frostLevel: 0,
      starPhase: 'supernova',
      starWaveRadius: 820,
      starMaxWaveRadius: 3400,
      recentImpactSeq: 3,
      lastImpactColorHex: 0xff6b2c,
      lastImpactStrength: 1,
      moons: [],
      blackHoles: [{ relX: 200, relY: 120, relZ: -100, worldRadius: 40, intensity: 1 }],
    };

    const res = detectSurfaceOrbitalCatastrophe(false, 2, snap);
    assert.equal(res.planetExplodedNow, true);
    assert.equal(res.incomingOrbitalImpact, true);
    assert.equal(res.hasNearbyBlackHole, true);
    assert.ok(res.supernovaSkyGlow > 0.85);
    assert.equal(res.deathCause, 'Solar Supernova Vaporization');

    const alreadyDead = detectSurfaceOrbitalCatastrophe(true, 3, snap);
    assert.equal(alreadyDead.planetExplodedNow, false);
    assert.equal(alreadyDead.incomingOrbitalImpact, false);
  });

  it('allows simultaneous Left-Click firing while Right-Click look is held and vice versa', () => {
    let st = createSurfaceMouseButtonState();
    st = applySurfaceMouseDown(st, 2, true, false);
    assert.equal(st.rightDown, true);
    assert.equal(st.lookActive, true);
    assert.equal(st.firing, false);

    st = applySurfaceMouseDown(st, 0, true, false);
    assert.equal(st.leftDown, true);
    assert.equal(st.rightDown, true);
    assert.equal(st.firing, true);
    assert.equal(st.lookActive, true, 'pressing LMB must not kill RMB camera look');

    st = applySurfaceMouseUp(st, 0, 2, true);
    assert.equal(st.firing, false);
    assert.equal(st.lookActive, true, 'releasing LMB while holding RMB must keep look active');

    st = applySurfaceMouseDown(st, 0, true, false);
    st = applySurfaceMouseUp(st, 2, 1, true);
    assert.equal(st.lookActive, false);
    assert.equal(st.firing, true, 'releasing RMB while holding LMB must keep firing active');

    st = applySurfaceMouseUp(st, 0, 0, true);
    assert.equal(st.firing, false);
    assert.equal(st.lookActive, false);
  });
});
