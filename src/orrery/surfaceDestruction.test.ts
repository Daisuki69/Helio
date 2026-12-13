import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyStructureBlastDamage,
  applySurfaceTerrainCrater,
  createSurfaceTerrainGrid,
  resetSurfaceTerrainGrid,
  sampleTerrainOffset,
  type DestructibleStructure,
} from './surfaceDestruction';

function makeFlatGrid(segments = 24, span = 120, maxDepth = 4.2) {
  const side = segments + 1;
  const count = side * side;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let row = 0; row < side; row++) {
    const z = -span * 0.5 + (row / segments) * span;
    for (let col = 0; col < side; col++) {
      const x = -span * 0.5 + (col / segments) * span;
      const i = row * side + col;
      positions[i * 3] = x;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = z;
      colors[i * 3] = 0.6;
      colors[i * 3 + 1] = 0.55;
      colors[i * 3 + 2] = 0.45;
    }
  }
  return {
    positions,
    colors,
    grid: createSurfaceTerrainGrid(segments, span, maxDepth, positions, colors),
  };
}

describe('surface 3D terrain cratering and destructible structures', () => {
  it('carves walkable craters with blast rims, chars vertex colors, clamps stacked depth, and resets cleanly', () => {
    const { positions, colors, grid } = makeFlatGrid(24, 120, 2.2);
    const res1 = applySurfaceTerrainCrater(grid, 0, 0, 14, 1.9, 0.9, positions, colors);
    assert.ok(res1.affectedCount > 10);

    const centerOffset = sampleTerrainOffset(grid, 0, 0);
    assert.ok(centerOffset < -1.2, `expected recessed crater at center, got ${centerOffset}`);

    const centerIdx = 12 * 25 + 12;
    assert.ok(colors[centerIdx * 3 + 2] < 0.4, 'crater floor should darken/char vertex colors');

    for (let k = 0; k < 5; k++) {
      applySurfaceTerrainCrater(grid, 0, 0, 14, 2.5, 1.0, positions, colors);
    }
    const clamped = sampleTerrainOffset(grid, 0, 0);
    assert.ok(clamped >= -2.201, `fluid world depth must clamp at -2.2, got ${clamped}`);

    assert.doesNotThrow(() => {
      applySurfaceTerrainCrater(grid, 60, -60, 15, 2.0, 0.8, positions, colors);
      applySurfaceTerrainCrater(grid, -60, 60, 15, 2.0, 0.8, positions, colors);
    });

    resetSurfaceTerrainGrid(grid, positions, colors);
    assert.equal(sampleTerrainOffset(grid, 0, 0), 0);
    assert.ok(Math.abs(colors[centerIdx * 3] - 0.6) < 1e-4);
  });

  it('breaks biodome glass at 50% HP, collapses structures at 0% HP, and never double-destroys', () => {
    const structures: DestructibleStructure[] = [
      {
        id: 'dome-0',
        kind: 'biodome',
        x: 10,
        y: 0,
        z: 0,
        radius: 4.6,
        hp: 140,
        maxHp: 140,
        glassBroken: false,
        destroyed: false,
        instanceIndex: 0,
        colliderIndices: [0, 1],
      },
      {
        id: 'tree-0',
        kind: 'tree',
        x: 12,
        y: 0,
        z: 0,
        radius: 0.5,
        hp: 45,
        maxHp: 45,
        glassBroken: false,
        destroyed: false,
        instanceIndex: 0,
        colliderIndices: [2],
      },
    ];

    const ev1 = applyStructureBlastDamage(structures, 10, 0, 12, 85);
    const domeEv1 = ev1.find((e) => e.structure.id === 'dome-0');
    const treeEv1 = ev1.find((e) => e.structure.id === 'tree-0');
    assert.ok(domeEv1);
    assert.equal(domeEv1.brokeGlass, true);
    assert.equal(domeEv1.destroyedNow, false);
    assert.ok(treeEv1);
    assert.equal(treeEv1.destroyedNow, true);

    const ev2 = applyStructureBlastDamage(structures, 10, 0, 12, 120);
    assert.equal(ev2.length, 1);
    assert.equal(ev2[0].structure.id, 'dome-0');
    assert.equal(ev2[0].destroyedNow, true);

    const ev3 = applyStructureBlastDamage(structures, 10, 0, 12, 120);
    assert.equal(ev3.length, 0);
  });
});
