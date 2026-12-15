import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applySurfaceMouseDown,
  applySurfaceMouseUp,
  computeSurfaceMoonSkyPose,
  computeSurfaceSimDaysPerSec,
  computeSurfaceSolarCycle,
  computeVaginaPure3DSkyTransform,
  computeVaginaSkyEngulfment,
  createSurfaceMouseButtonState,
  detectSurfaceOrbitalCatastrophe,
  formatLocalClock,
  projectOrbitalToSurfaceSky,
  VAGINA_SKY_PLANET_SCALE,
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

  it('runs surface time honestly 1:1 with the displayed rate and preserves rewind sign', () => {
    const slow = computeSurfaceSimDaysPerSec(1 / 24, 23.93);
    const twoDays = computeSurfaceSimDaysPerSec(2.0, 23.93);
    const fast = computeSurfaceSimDaysPerSec(15, 23.93);
    const rewind = computeSurfaceSimDaysPerSec(-2.0, 23.93);

    assert.equal(computeSurfaceSimDaysPerSec(0, 23.93), 0);
    assert.ok(Math.abs(slow - 1 / 24) < 1e-6);
    assert.equal(twoDays, 2.0);
    assert.equal(fast, 15);
    assert.equal(rewind, -2.0);

    const earth = {
      rotationPeriodHours: 23.93,
      axialTiltDeg: 23.44,
      surfaceStyle: 'earth' as const,
    };
    const t0 = computeSurfaceSolarCycle(0, 0, earth, 2.2, 'intact', 0);
    const t1 = computeSurfaceSolarCycle(2.0, 0, earth, 2.2, 'intact', 0);
    const fullCycles = (t1.planetRotationRad - t0.planetRotationRad) / (Math.PI * 2);
    assert.ok(Math.abs(fullCycles - 2.0 * (24 / 23.93)) < 0.01);
  });

  it('moves Earth Luna East-to-West across all hours of day/night, Mars Phobos West-to-East, and gas-giant moons accurately', () => {
    const earth = {
      rotationPeriodHours: 23.93,
      axialTiltDeg: 23.44,
      surfaceStyle: 'earth' as const,
    };
    const luna = {
      radiusVisual: 13,
      orbitRadiusVisual: 108,
      orbitalPeriodDays: 27.32,
      inclinationDeg: 5.14,
      initialAngleRad: 1.2,
    };
    const sawPhases = new Set<string>();
    for (let day = 0; day < 28; day += 1) {
      for (let h = 0; h < 24; h += 2) {
        const simD = day + h / 24;
        const sol = computeSurfaceSolarCycle(simD, 0, earth, 2.2, 'intact', 0);
        const pose = computeSurfaceMoonSkyPose(
          luna,
          simD,
          sol.planetRotationRad,
          sol.sunDirX,
          sol.sunDirY,
          sol.sunDirZ,
          null
        );
        if (pose.dirY > 0.65) {
          sawPhases.add(sol.phaseLabel);
        }
      }
    }
    assert.ok(sawPhases.has('Day'), 'Luna must appear high in Daytime during crescent/new phases');
    assert.ok(sawPhases.has('Night'), 'Luna must appear high at Night during full/gibbous phases');

    const midnightSol = computeSurfaceSolarCycle(0.41, 0, earth, 2.2, 'intact', 0);
    assert.equal(midnightSol.phaseLabel, 'Night');
    const fullMoonAtNight = computeSurfaceMoonSkyPose(
      luna,
      0.41,
      midnightSol.planetRotationRad,
      midnightSol.sunDirX,
      midnightSol.sunDirY,
      midnightSol.sunDirZ,
      { relX: 100, relY: 0, relZ: -40, destroyed: false },
      750,
      -300
    );
    assert.equal(fullMoonAtNight.aboveHorizon, true);
    assert.ok(
      fullMoonAtNight.dirY > 0.72,
      `full moon opposite Sun in heliocentric coords must shine high at night, got dirY=${fullMoonAtNight.dirY}`
    );

    const solA = computeSurfaceSolarCycle(0.2, 0, earth, 2.2, 'intact', 0);
    const solB = computeSurfaceSolarCycle(0.22, 0, earth, 2.2, 'intact', 0);
    const lA = computeSurfaceMoonSkyPose(luna, 0.2, solA.planetRotationRad, solA.sunDirX, solA.sunDirY, solA.sunDirZ, null);
    const lB = computeSurfaceMoonSkyPose(luna, 0.22, solB.planetRotationRad, solB.sunDirX, solB.sunDirY, solB.sunDirZ, null);
    const lunaCross = lA.dirX * lB.dirY - lA.dirY * lB.dirX;
    const sunCross = solA.sunDirX * solB.sunDirY - solA.sunDirY * solB.sunDirX;
    assert.ok(lunaCross * sunCross > 0, 'Luna must sweep across the sky in the same East-to-West sense as the Sun');

    const mars = {
      rotationPeriodHours: 24.62,
      axialTiltDeg: 25.19,
      surfaceStyle: 'mars' as const,
    };
    const phobos = {
      radiusVisual: 4.5,
      orbitRadiusVisual: 72,
      orbitalPeriodDays: 0.32,
      inclinationDeg: 1.09,
      initialAngleRad: 0.5,
    };
    const mSolA = computeSurfaceSolarCycle(0.1, 0, mars, 1.8, 'intact', 0);
    const mSolB = computeSurfaceSolarCycle(0.11, 0, mars, 1.8, 'intact', 0);
    const pA = computeSurfaceMoonSkyPose(phobos, 0.1, mSolA.planetRotationRad, mSolA.sunDirX, mSolA.sunDirY, mSolA.sunDirZ, null);
    const pB = computeSurfaceMoonSkyPose(phobos, 0.11, mSolB.planetRotationRad, mSolB.sunDirX, mSolB.sunDirY, mSolB.sunDirZ, null);
    const phobosCross = pA.dirX * pB.dirY - pA.dirY * pB.dirX;
    const marsSunCross = mSolA.sunDirX * mSolB.sunDirY - mSolA.sunDirY * mSolB.sunDirX;
    assert.ok(phobosCross * marsSunCross < 0, 'Phobos orbits faster than Mars rotates and must rise West-to-East');

    const jupiter = {
      rotationPeriodHours: 9.93,
      axialTiltDeg: 3.13,
      surfaceStyle: 'jupiter' as const,
    };
    const io = {
      radiusVisual: 8,
      orbitRadiusVisual: 118,
      orbitalPeriodDays: 1.77,
      inclinationDeg: 0.05,
      initialAngleRad: 0.6,
    };
    const jSolA = computeSurfaceSolarCycle(0.1, 0, jupiter, 1.4, 'intact', 0);
    const jSolB = computeSurfaceSolarCycle(0.11, 0, jupiter, 1.4, 'intact', 0);
    const iA = computeSurfaceMoonSkyPose(io, 0.1, jSolA.planetRotationRad, jSolA.sunDirX, jSolA.sunDirY, jSolA.sunDirZ, null);
    const iB = computeSurfaceMoonSkyPose(io, 0.11, jSolB.planetRotationRad, jSolB.sunDirX, jSolB.sunDirY, jSolB.sunDirZ, null);
    const ioCross = iA.dirX * iB.dirY - iA.dirY * iB.dirX;
    const jupSunCross = jSolA.sunDirX * jSolB.sunDirY - jSolA.sunDirY * jSolB.sunDirX;
    assert.ok(ioCross * jupSunCross > 0, 'Io must sweep East-to-West in Jupiter sky');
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

    const distantEngulf = computeVaginaSkyEngulfment(120, 180, 20, 0, 1.2);
    assert.equal(distantEngulf.canopyOpacity, 0);
    assert.equal(distantEngulf.canopyDropProgress, 0);
    assert.ok(distantEngulf.loomingScale < 1.5);

    const preRimApproach = computeVaginaSkyEngulfment(4, 140, 2, 0.35, 0.25);
    assert.equal(preRimApproach.canopyOpacity, 0);
    assert.equal(preRimApproach.eclipseDim, 0);
    assert.ok(preRimApproach.loomingScale >= 1.6);

    const fullEngulf = computeVaginaSkyEngulfment(0, 92, 0, 1.0, -0.58);
    assert.equal(fullEngulf.canopyOpacity, 0);
    assert.ok(fullEngulf.eclipseDim >= 0.95);
    assert.ok(fullEngulf.ambientGlowFactor >= 0.95);
    assert.ok(fullEngulf.sunVisibilityFactor <= 0.02);
    assert.equal(typeof m0.sunLitPhase, 'number');

    const tApogee = computeVaginaPure3DSkyTransform(
      { localX: 2.2, localY: 3.86, localZ: 0.4, rimClearance: 1.36, quatX: 0, quatY: 0, quatZ: 0, quatW: 1, destroyed: false },
      0,
      VAGINA_SKY_PLANET_SCALE
    );
    assert.equal(tApogee.canopyOpacity, 0);
    assert.equal(tApogee.engulfCover, 0);
    assert.equal(tApogee.eclipseDim, 0);
    assert.ok(Math.abs(tApogee.posY - (3.86 - 1.43) * VAGINA_SKY_PLANET_SCALE) < 1e-4);

    const tRimTouch = computeVaginaPure3DSkyTransform(
      { localX: 0, localY: 2.5, localZ: 0, rimClearance: 0.0, quatX: 0.707, quatY: 0, quatZ: 0, quatW: 0.707, destroyed: false },
      2,
      VAGINA_SKY_PLANET_SCALE
    );
    assert.equal(tRimTouch.canopyOpacity, 0);
    assert.equal(tRimTouch.hasQuat, true);
    assert.ok(Math.abs(tRimTouch.posY - 1.07 * VAGINA_SKY_PLANET_SCALE) < 1e-4);

    const tDeep = computeVaginaPure3DSkyTransform(
      { localX: 0, localY: 0.9, localZ: 0, rimClearance: -1.6, quatX: 0.707, quatY: 0, quatZ: 0, quatW: 0.707, destroyed: false },
      4,
      VAGINA_SKY_PLANET_SCALE
    );
    assert.equal(tDeep.canopyOpacity, 0);
    assert.ok(tDeep.engulfCover >= 0.99);
    assert.ok(tDeep.eclipseDim >= 0.99);
    assert.equal(tDeep.sunVisibilityFactor, 0);
    const rearCapWorldY = tDeep.posY + 1.53 * VAGINA_SKY_PLANET_SCALE;
    assert.ok(rearCapWorldY > 200, 'rear cap must remain well above camera at deepest insertion');

    const vMid = computeSurfaceMoonSkyPose(vagina, 3, 0.5, 0, 1, 0, {
      relX: 2,
      relY: 135,
      relZ: 0,
      localX: 0.02,
      localY: 2.7,
      localZ: 0,
      rimClearance: 0.2,
      destroyed: false,
      engulfmentFactor: 0.2,
    });
    assert.ok(vMid.dirY > 0.95, 'coaxial approach must align directly overhead at Dick Planet tip zenith');
    assert.equal(vMid.aboveHorizon, true);
  });

  it('detects lethal orbital planet destruction, supernova glow, and incoming impacts', () => {
    const snap: SurfaceOrbitalLiveSnapshot = {
      simDays: 10,
      planetX: 810,
      planetY: 0,
      planetZ: 0,
      planetRadiusVisual: 26,
      planetHpRatio: 0,
      planetDestroyed: true,
      planetDestroyedCause: 'Solar Supernova Vaporization',
      isSplitting: false,
      scorchLevel: 1,
      frostLevel: 0,
      shieldRatio: 0,
      shieldRipple: 0,
      greyGooRatio: 0,
      starPhase: 'supernova',
      starWaveRadius: 820,
      starMaxWaveRadius: 3400,
      recentImpactSeq: 3,
      lastImpactColorHex: 0xff6b2c,
      lastImpactStrength: 1,
      moons: [],
      blackHoles: [{ relX: 200, relY: 120, relZ: -100, worldRadius: 40, intensity: 1 }],
      leviathans: [],
      ships: [],
      portals: [],
      storms: [],
      projectiles: [],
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

    const proj = projectOrbitalToSurfaceSky(0, 41.6, 0, 5.2, 26, 260);
    assert.equal(proj.visible, true);
    assert.ok(Math.abs(proj.y - 156) < 0.1);
    assert.ok(Math.abs(proj.scale - 52) < 0.1);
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
