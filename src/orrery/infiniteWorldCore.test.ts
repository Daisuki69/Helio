import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildChunkMeshBuffers,
  CHUNK_SIZE,
  chunkKey,
  createChunkDamageRegistry,
  generateDeterministicChunkProps,
  isInsideEarthCityExclusion,
  MACRO_CITY_SPACING,
  markStreamedPropDestroyed,
  recordCraterInRegistry,
  sampleCraterOffsetFromRegistry,
  sampleInfiniteTerrainHeight,
  worldToChunkCoord,
} from './infiniteWorldCore';

describe('infiniteWorldCore deterministic multi-biome terrain, seamless chunks, and crater registry', () => {
  it('evaluates continuous heights past old 285m boundaries without a circular rim wall and flattens repeating Earth macro cities', () => {
    const styles = [
      'earth-metro',
      'dune-desert',
      'glacial-peaks',
      'coral-archipelago',
      'crater-canyons',
      'acid-caldera',
      'pandora-valleys',
    ] as const;

    for (const st of styles) {
      const hNear = sampleInfiniteTerrainHeight(260, 0, st, 1.2);
      const hFar = sampleInfiniteTerrainHeight(1650, -920, st, 1.2);
      assert.ok(Number.isFinite(hNear) && Number.isFinite(hFar));
      assert.ok(Math.abs(hFar) < 120, `terrain style ${st} exploded at far coords: ${hFar}`);
    }

    const originCityY = sampleInfiniteTerrainHeight(24, -18, 'earth-metro', 0.8);
    assert.equal(originCityY, 0, 'origin Earth downtown must stay flat');
    const secondCityY = sampleInfiniteTerrainHeight(MACRO_CITY_SPACING + 12, -16, 'earth-metro', 0.8);
    assert.equal(secondCityY, 0, 'repeating macro city hub must flatten cleanly');
  });

  it('produces identical heights and normals along shared chunk edges with downward skirts', () => {
    const baseReq = {
      requestId: 1,
      segments: 16,
      terrainStyle: 'pandora-valleys' as const,
      seedOffset: 2.3,
      palette: ['#c29b82', '#6e453b', '#e3b9a8'] as [string, string, string],
      hasHumanColony: false,
      inhabitantGlowHex: 0xf472b6,
      frostBlend: 0,
      maxDepth: 4.2,
      craters: [],
    };
    const left = buildChunkMeshBuffers({ ...baseReq, cx: 0, cz: 0 });
    const right = buildChunkMeshBuffers({ ...baseReq, requestId: 2, cx: 1, cz: 0 });
    const side = 17;

    for (let row = 0; row < side; row++) {
      const lIdx = (row * side + (side - 1)) * 3;
      const rIdx = (row * side + 0) * 3;
      assert.ok(Math.abs(left.positions[lIdx] - right.positions[rIdx]) < 1e-5);
      assert.ok(Math.abs(left.positions[lIdx + 1] - right.positions[rIdx + 1]) < 1e-5);
      assert.ok(Math.abs(left.positions[lIdx + 2] - right.positions[rIdx + 2]) < 1e-5);
      assert.ok(Math.abs(left.normals[lIdx + 1] - right.normals[rIdx + 1]) < 1e-4);
    }

    assert.ok(left.positions.length / 3 > side * side, 'chunk must include edge skirt vertices');
    assert.equal(worldToChunkCoord(-1), -1);
    assert.equal(worldToChunkCoord(CHUNK_SIZE), 1);
  });

  it('persists craters across chunk borders and excludes destroyed streamed props deterministically', () => {
    const reg = createChunkDamageRegistry(4.2);
    const affected = recordCraterInRegistry(reg, CHUNK_SIZE - 2, 14, 10, 2.6, 0.9);
    assert.ok(affected.includes(chunkKey(0, 0)));
    assert.ok(affected.includes(chunkKey(1, 0)));

    const centerOff = sampleCraterOffsetFromRegistry(reg, CHUNK_SIZE - 2, 14);
    assert.ok(centerOff < -2.2, `expected crater depression at impact, got ${centerOff}`);

    const propsA = generateDeterministicChunkProps(3, 2, 'mars', 'dune-desert', 1.4, reg);
    assert.ok(propsA.length > 0);
    markStreamedPropDestroyed(reg, chunkKey(3, 2), propsA[0].id);
    const propsB = generateDeterministicChunkProps(3, 2, 'mars', 'dune-desert', 1.4, reg);
    assert.equal(propsB.length, propsA.length - 1);
    assert.equal(propsB.some((p) => p.id === propsA[0].id), false);

    const cratered = buildChunkMeshBuffers({
      requestId: 9,
      cx: 0,
      cz: 0,
      segments: 16,
      terrainStyle: 'earth-metro',
      seedOffset: 0.4,
      palette: ['#4f7a44', '#315435', '#8798a8'],
      hasHumanColony: true,
      inhabitantGlowHex: 0x38bdf8,
      frostBlend: 0,
      maxDepth: 4.2,
      craters: [{ x: 48, z: 48, radius: 14, depth: 2.8, scorch: 0.95 }],
    });
    const maxCraterMask = cratered.cratersMask.reduce((a, b) => (b > a ? b : a), 0);
    assert.ok(maxCraterMask > 0.7, `expected crater mask > 0.7, got ${maxCraterMask}`);

    for (let cz = -2; cz <= 2; cz++) {
      for (let cx = -2; cx <= 2; cx++) {
        const earthProps = generateDeterministicChunkProps(cx, cz, 'earth', 'earth-metro', 0.4, reg);
        for (const p of earthProps) {
          assert.equal(
            isInsideEarthCityExclusion(p.x, p.z),
            false,
            `streamed prop spawned inside Earth city at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`
          );
        }
      }
    }
  });
});
