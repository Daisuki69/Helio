import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import { SurfaceChunkManager } from './surfaceChunkManager';

describe('SurfaceChunkManager infinite streaming, eviction, and persistent craters', () => {
  it('streams chunks infinitely as player travels far, evicts distant chunks, and preserves craters on return', () => {
    const mat = new THREE.MeshStandardMaterial();
    const mgr = new SurfaceChunkManager({
      planetId: 'mars',
      terrainStyle: 'dune-desert',
      seedOffset: 1.5,
      palette: ['#c96d46', '#7b3822', '#e49d72'],
      hasHumanColony: false,
      inhabitantGlowHex: 0xf59e0b,
      frostBlend: 0,
      maxDepth: 4.2,
      terrainMaterial: mat,
      receiveShadow: false,
      enableWorkers: false,
    });

    mgr.prewarmAround(0, 0, 1);
    for (let step = 0; step < 25; step++) {
      mgr.updateAround(0, 0, 4);
    }
    assert.equal(mgr.getLoadedChunkCount(), 49);

    const hBefore = mgr.sampleGroundHeightAt(18, 12);
    mgr.carveCrater(18, 12, 9, 2.8, 0.9);
    const hCratered = mgr.sampleGroundHeightAt(18, 12);
    assert.ok(hCratered < hBefore - 2.3);

    for (let dist = 100; dist <= 2000; dist += 100) {
      mgr.updateAround(dist, 0, 10);
    }
    for (let step = 0; step < 25; step++) {
      mgr.updateAround(2000, 0, 6);
    }
    assert.ok(mgr.getLoadedChunkCount() <= 64, 'far chunks must be evicted cleanly');
    assert.equal(mgr.getLoadedChunkKeys().includes('0:0'), false);
    assert.equal(mgr.getLoadedChunkKeys().includes('10:0'), false);

    mgr.updateAround(18, 12, 10);
    for (let step = 0; step < 25; step++) {
      mgr.updateAround(18, 12, 6);
    }
    assert.equal(mgr.getLoadedChunkKeys().includes('0:0'), true);
    const hReturned = mgr.sampleGroundHeightAt(18, 12);
    assert.ok(
      Math.abs(hReturned - hCratered) < 1e-4,
      'carved crater must persist cleanly after leaving and returning'
    );

    mgr.resetDamage();
    const hReset = mgr.sampleGroundHeightAt(18, 12);
    assert.ok(Math.abs(hReset - hBefore) < 1e-4);

    mgr.dispose();
    mat.dispose();
  });
});
