import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import { bakeNoiseLutData } from './noiseLut';
import {
  computeEclipseFactor,
  computeOrbitToSurfaceArrival,
  createJetpackState,
  recomputeTerrainPatchNormals,
  stepJetpack,
} from './step4Mechanics';
import { bakePlanetTerrainBuffers } from './terrainBakeCore';

describe('step4Mechanics pure orbital-surface realism and physics', () => {
  it('maps intact, bombed, cryo-frozen, and post-supernova worlds into deterministic SurfaceArrivalState', () => {
    const pristine = computeOrbitToSurfaceArrival({
      planetId: 'earth',
      hp: 1000,
      maxHp: 1000,
      scorchLevel: 0,
      frostLevel: 0,
      cloudBurn: 0,
      isSplitting: false,
      starIsRemnant: false,
      eclipseFactor: 0,
    });
    assert.equal(pristine.craters.length, 0);
    assert.equal(pristine.frozenOcean, false);
    assert.equal(pristine.snowfallIntensity, 0);
    assert.equal(pristine.ashHaze, 0);
    assert.equal(pristine.biodomePreDamage, 0);
    assert.equal(pristine.starIsRemnant, false);

    const bombedA = computeOrbitToSurfaceArrival({
      planetId: 'earth',
      hp: 350,
      maxHp: 1000,
      scorchLevel: 0.7,
      frostLevel: 0,
      cloudBurn: 0.6,
      isSplitting: true,
      starIsRemnant: false,
      eclipseFactor: 0.3,
    });
    const bombedB = computeOrbitToSurfaceArrival({
      planetId: 'earth',
      hp: 350,
      maxHp: 1000,
      scorchLevel: 0.7,
      frostLevel: 0,
      cloudBurn: 0.6,
      isSplitting: true,
      starIsRemnant: false,
      eclipseFactor: 0.3,
    });
    assert.ok(bombedA.craters.length >= 3 && bombedA.craters.length <= 5);
    assert.deepEqual(bombedA.craters, bombedB.craters);
    for (const c of bombedA.craters) {
      const distFromSpawn = Math.hypot(c.x, c.z);
      assert.ok(distFromSpawn >= 22 && distFromSpawn <= 92);
      assert.ok(c.radius >= 5 && c.depth >= 1.2);
    }
    assert.ok(bombedA.ashHaze > 0.5);
    assert.ok(bombedA.biodomePreDamage > 0.5);

    const cryoRemnant = computeOrbitToSurfaceArrival({
      planetId: 'earth',
      hp: 950,
      maxHp: 1000,
      scorchLevel: 0,
      frostLevel: 0.8,
      cloudBurn: 0,
      isSplitting: false,
      starIsRemnant: true,
      eclipseFactor: 0,
    });
    assert.equal(cryoRemnant.frozenOcean, true);
    assert.ok(cryoRemnant.snowfallIntensity > 0.5);
    assert.equal(cryoRemnant.starIsRemnant, true);
  });

  it('computes analytical solar eclipse umbra, penumbra, and zero occlusion when misaligned or behind', () => {
    const fullUmbra = computeEclipseFactor(
      800, 0, 0,
      0, 0, 0,
      700, 0, 0,
      14
    );
    assert.ok(fullUmbra > 0.95);

    const penumbra = computeEclipseFactor(
      800, 0, 0,
      0, 0, 0,
      700, 16, 0,
      14
    );
    assert.ok(penumbra > 0.05 && penumbra < 0.95);

    const clearMiss = computeEclipseFactor(
      800, 0, 0,
      0, 0, 0,
      700, 45, 0,
      14
    );
    assert.equal(clearMiss, 0);

    const behindPlanet = computeEclipseFactor(
      800, 0, 0,
      0, 0, 0,
      900, 0, 0,
      14
    );
    assert.equal(behindPlanet, 0);
  });

  it('simulates jetpack fuel burn, gravity-beating thrust, empty lockout, and ground recharge', () => {
    const jp = createJetpackState();
    assert.equal(jp.fuel, 1);
    assert.equal(jp.active, false);

    const thrust1 = stepJetpack(jp, true, false, 0.1, 9.8);
    assert.equal(jp.active, true);
    assert.ok(thrust1.accelY > 9.8);
    assert.ok(jp.fuel < 1 && jp.fuel > 0.9);

    for (let i = 0; i < 35; i++) {
      stepJetpack(jp, true, false, 0.1, 9.8);
    }
    assert.equal(jp.fuel, 0);
    assert.equal(jp.lockedOut, true);
    assert.equal(jp.active, false);

    const blocked = stepJetpack(jp, true, false, 0.1, 9.8);
    assert.equal(blocked.accelY, 0);

    for (let i = 0; i < 10; i++) {
      stepJetpack(jp, false, true, 0.1, 9.8);
    }
    assert.equal(jp.lockedOut, false);
    assert.ok(jp.fuel >= 0.4);
  });

  it('recomputes dirty-patch heightfield normals matching smooth surface tilt without touching outside vertices', () => {
    const segs = 16;
    const span = 32;
    const geo = new THREE.PlaneGeometry(span, span, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position.array as Float32Array;
    const side = segs + 1;

    for (let r = 5; r <= 11; r++) {
      for (let c = 5; c <= 11; c++) {
        const d = Math.hypot(c - 8, r - 8);
        if (d < 3) {
          const idx = r * side + c;
          pos[idx * 3 + 1] = -(3 - d) * 1.1;
        }
      }
    }

    const expectedGeo = geo.clone();
    expectedGeo.computeVertexNormals();
    const expectedNorm = expectedGeo.attributes.normal.array as Float32Array;

    const norm = geo.attributes.normal.array as Float32Array;
    const beforeOutsideY = norm[(0 * side + 0) * 3 + 1];

    recomputeTerrainPatchNormals(pos, norm, segs, span, 5, 11, 5, 11);

    assert.equal(norm[(0 * side + 0) * 3 + 1], beforeOutsideY);

    for (let r = 6; r <= 10; r++) {
      for (let c = 6; c <= 10; c++) {
        const idx = (r * side + c) * 3;
        const dot =
          norm[idx] * expectedNorm[idx] +
          norm[idx + 1] * expectedNorm[idx + 1] +
          norm[idx + 2] * expectedNorm[idx + 2];
        assert.ok(dot > 0.96, `Normal mismatch at (${c},${r}): dot=${dot}`);
      }
    }

    const slopeIdx = (8 * side + 10) * 3;
    assert.ok(norm[slopeIdx] < -0.15);
    assert.ok(norm[slopeIdx + 1] > 0.5);
  });

  it('bakes valid periodic RGBA procedural noise LUT and worker-compatible terrain buffers', () => {
    const lut = bakeNoiseLutData(32);
    assert.equal(lut.length, 32 * 32 * 4);
    let minR = 255;
    let maxR = 0;
    let minG = 255;
    let maxG = 0;
    for (let i = 0; i < lut.length; i += 4) {
      if (lut[i] < minR) minR = lut[i];
      if (lut[i] > maxR) maxR = lut[i];
      if (lut[i + 1] < minG) minG = lut[i + 1];
      if (lut[i + 1] > maxG) maxG = lut[i + 1];
    }
    assert.ok(minR < 40 && maxR > 120);
    assert.ok(maxG - minG > 60);

    const baked = bakePlanetTerrainBuffers({
      planetId: 'mars',
      surfaceStyle: 'mars',
      palette: ['#c1440e', '#7a2508', '#e58e58'],
      size: 32,
    });
    assert.equal(baked.albedo.length, 32 * 32 * 4);
    assert.equal(baked.normal.length, 32 * 32 * 4);
    assert.equal(baked.roughness.length, 32 * 32 * 4);
    assert.equal(baked.albedo[3], 255);
    assert.ok(baked.normal[2] > 100);
  });
});
