import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applySurfaceCrater,
  applySurfaceFreeze,
  applyThroughBore,
  createDamageMaskBuffer,
  createPlanetCrustBuffer,
  paintDamageCrater,
  paintDamageFreeze,
  resetDamageMask,
  resetPlanetCrust,
  stepDamageThermalCooling,
} from './planetDamage';

function buildUnitSphereVertices(radius: number, latSteps = 18, lonSteps = 28): Float32Array {
  const verts: number[] = [];
  for (let i = 0; i <= latSteps; i++) {
    const phi = (i / latSteps) * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    for (let j = 0; j <= lonSteps; j++) {
      const theta = (j / lonSteps) * Math.PI * 2;
      verts.push(
        radius * sinP * Math.cos(theta),
        radius * cosP,
        radius * sinP * Math.sin(theta)
      );
    }
  }
  return new Float32Array(verts);
}

describe('Solar Smash planetary crust deformation engine', () => {
  it('carves a recessed crater bowl, chars/melts vertices, exposes molten mantle, and resets cleanly', () => {
    const radius = 2.0;
    const positions = buildUnitSphereVertices(radius);
    const colors = new Float32Array(positions.length).fill(1);
    const crust = createPlanetCrustBuffer(radius, positions);

    const res = applySurfaceCrater(crust, 1, 0, 0, 0.34, 0.24, 0.9, positions, colors);
    assert.ok(res.affectedCount > 5, 'crater should deform vertices inside angular radius');
    assert.ok(res.maxDepth >= 0.2, 'center of crater should recess inward');
    assert.equal(res.coreExposed, true, 'deep crater should expose molten mantle');
    assert.equal(crust.scarHits, 1);

    // Find vertex closest to +X and verify inward radius recession & orange/charred tint
    let bestIdx = 0;
    let bestDot = -2;
    for (let i = 0; i < crust.vertexCount; i++) {
      const dot = crust.unitNormals[i * 3];
      if (dot > bestDot) {
        bestDot = dot;
        bestIdx = i;
      }
    }
    const rAfter = Math.hypot(
      positions[bestIdx * 3],
      positions[bestIdx * 3 + 1],
      positions[bestIdx * 3 + 2]
    );
    assert.ok(rAfter < radius * 0.85, `crater center radius (${rAfter.toFixed(3)}) should recess deeply`);
    assert.ok(colors[bestIdx * 3 + 2] < 0.4, 'molten/scorched crater should have low blue channel');

    // Reset should restore exact radius and pure white vertex colors
    resetPlanetCrust(crust, positions, colors);
    assert.equal(crust.scarHits, 0);
    const rReset = Math.hypot(
      positions[bestIdx * 3],
      positions[bestIdx * 3 + 1],
      positions[bestIdx * 3 + 2]
    );
    assert.ok(Math.abs(rReset - radius) < 1e-5);
    assert.equal(colors[bestIdx * 3], 1);
    assert.equal(colors[bestIdx * 3 + 1], 1);
    assert.equal(colors[bestIdx * 3 + 2], 1);
  });

  it('punches both entry and opposite-side exit blow-out craters for Railgun through-bores', () => {
    const radius = 1.5;
    const positions = buildUnitSphereVertices(radius);
    const colors = new Float32Array(positions.length).fill(1);
    const crust = createPlanetCrustBuffer(radius, positions);

    const res = applyThroughBore(crust, 1, 0, 0, -1, 0, 0, 0.26, 0.28, positions, colors);
    assert.ok(res.affectedCount > 10);
    assert.equal(res.coreExposed, true);

    // Both +X and -X poles should be deeply recessed
    let minPosXRadius = radius;
    let minNegXRadius = radius;
    for (let i = 0; i < crust.vertexCount; i++) {
      const nx = crust.unitNormals[i * 3];
      const r = Math.hypot(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      if (nx > 0.96) minPosXRadius = Math.min(minPosXRadius, r);
      if (nx < -0.96) minNegXRadius = Math.min(minNegXRadius, r);
    }
    assert.ok(minPosXRadius < radius * 0.8, 'entry face should have bore cavity');
    assert.ok(minNegXRadius < radius * 0.78, 'exit face should have blow-out cavity');
  });

  it('freezes terrain with glacial blue-white coat, lifts 3D ice sheet, and melts cleanly under crater heat', () => {
    const radius = 1.8;
    const positions = buildUnitSphereVertices(radius);
    const frostPositions = buildUnitSphereVertices(radius * 0.975);
    const colors = new Float32Array(positions.length).fill(1);
    const crust = createPlanetCrustBuffer(radius, positions);

    // First burn a spot at +Z, then freeze over it
    applySurfaceCrater(crust, 0, 0, 1, 0.28, 0.14, 0.95, positions, colors, frostPositions);
    const frozen = applySurfaceFreeze(crust, 0, 0, 1, 0.42, 0.95, positions, colors, frostPositions);
    assert.ok(frozen.affectedCount > 8);
    assert.ok(frozen.maxFrost > 0.85);

    // Verify pristine frozen side at -Z lifts outward, raises 3D frost shell, & has icy cyan-blue tint
    applySurfaceFreeze(crust, 0, 0, -1, 0.36, 1.0, positions, colors, frostPositions);
    let frozenPoleIdx = 0;
    let minNz = 2;
    for (let i = 0; i < crust.vertexCount; i++) {
      const nz = crust.unitNormals[i * 3 + 2];
      if (nz < minNz) {
        minNz = nz;
        frozenPoleIdx = i;
      }
    }
    const rFrozen = Math.hypot(
      positions[frozenPoleIdx * 3],
      positions[frozenPoleIdx * 3 + 1],
      positions[frozenPoleIdx * 3 + 2]
    );
    const rFrostSheet = Math.hypot(
      frostPositions[frozenPoleIdx * 3],
      frostPositions[frozenPoleIdx * 3 + 1],
      frostPositions[frozenPoleIdx * 3 + 2]
    );
    assert.ok(rFrozen > radius, 'glacial frost should add subtle outward ice shelf thickness');
    assert.ok(rFrostSheet > radius * 1.01, '3D glacial ice sheet should rise cleanly outside crust');
    assert.ok(
      colors[frozenPoleIdx * 3 + 2] > colors[frozenPoleIdx * 3],
      'frozen surface should tint crisp cyan-blue/white'
    );

    // Heating the frozen pole with a crater should melt the 3D frost sheet back beneath the crater floor
    applySurfaceCrater(crust, 0, 0, -1, 0.3, 0.16, 0.95, positions, colors, frostPositions);
    const rMeltedCrust = Math.hypot(
      positions[frozenPoleIdx * 3],
      positions[frozenPoleIdx * 3 + 1],
      positions[frozenPoleIdx * 3 + 2]
    );
    const rMeltedFrost = Math.hypot(
      frostPositions[frozenPoleIdx * 3],
      frostPositions[frozenPoleIdx * 3 + 1],
      frostPositions[frozenPoleIdx * 3 + 2]
    );
    assert.ok(
      rMeltedFrost < rMeltedCrust,
      'crater heat should melt frost sheet cleanly beneath the carved crater floor'
    );
  });

  it('preserves raised 3D terrain elevation peaks across cratering and restoration', () => {
    const radius = 12.5;
    const positions = buildUnitSphereVertices(radius);
    // Elevate a mountain ridge near +X (vertices with nx > 0.85)
    let peakIdx = 0;
    let peakX = -Infinity;
    for (let i = 0; i < positions.length / 3; i++) {
      const i3 = i * 3;
      if (positions[i3] > peakX) {
        peakX = positions[i3];
        peakIdx = i;
      }
      if (positions[i3] / radius > 0.85) {
        positions[i3] *= 1.022;
        positions[i3 + 1] *= 1.022;
        positions[i3 + 2] *= 1.022;
      }
    }
    const peakRestR = Math.hypot(
      positions[peakIdx * 3],
      positions[peakIdx * 3 + 1],
      positions[peakIdx * 3 + 2]
    );
    assert.ok(peakRestR > radius * 1.02);

    const colors = new Float32Array(positions.length).fill(1);
    const crust = createPlanetCrustBuffer(radius, positions);

    // Carve crater on opposite (-X) side and verify mountain peak on +X stays elevated
    applySurfaceCrater(crust, -1, 0, 0, 0.35, 0.25, 0.9, positions, colors);
    const rPeakAfter = Math.hypot(
      positions[peakIdx * 3],
      positions[peakIdx * 3 + 1],
      positions[peakIdx * 3 + 2]
    );
    assert.ok(Math.abs(rPeakAfter - peakRestR) < 1e-4);

    // Carve crater directly on the mountain peak, then reset: must restore exact mountain peak elevation
    applySurfaceCrater(crust, 1, 0, 0, 0.3, 0.2, 0.9, positions, colors);
    resetPlanetCrust(crust, positions, colors);
    const rPeakRestored = Math.hypot(
      positions[peakIdx * 3],
      positions[peakIdx * 3 + 1],
      positions[peakIdx * 3 + 2]
    );
    assert.ok(Math.abs(rPeakRestored - peakRestR) < 1e-4);
  });

  it('paints high-res dynamic damage masks, cools incandescent heat over ~8s, freezes, and resets', () => {
    const mask = createDamageMaskBuffer(64, 32);
    const painted = paintDamageCrater(mask, 1, 0, 0, 0.35, 0.95, 1.0);
    assert.equal(painted, true);
    assert.equal(mask.hasActiveHeat, true);
    assert.ok(mask.activeHeatCount > 0 && mask.activeHeatCount < mask.width * mask.height);

    let maxHeat = 0;
    let maxScorch = 0;
    for (let i = 0; i < mask.width * mask.height; i++) {
      if (mask.thermalHeat[i] > maxHeat) maxHeat = mask.thermalHeat[i];
      if (mask.scorch[i] > maxScorch) maxScorch = mask.scorch[i];
    }
    assert.ok(maxHeat > 0.85, 'fresh crater should flash blazing thermal heat');
    assert.ok(maxScorch > 0.85, 'fresh crater should stamp obsidian scorch');

    // Step 2s -> should still glow orange/red, then by 10s cool completely while preserving scorch
    for (let s = 0; s < 20; s++) stepDamageThermalCooling(mask, 0.1);
    assert.equal(mask.hasActiveHeat, true);
    assert.ok(mask.activeHeatCount > 0);
    for (let s = 0; s < 100; s++) stepDamageThermalCooling(mask, 0.1);
    assert.equal(mask.hasActiveHeat, false, 'heat should finish cooling to obsidian within ~10s');
    assert.equal(mask.activeHeatCount, 0, 'cooled texels should be compacted out of activeHeatCount');

    let remainingScorch = 0;
    for (let i = 0; i < mask.width * mask.height; i++) {
      if (mask.scorch[i] > remainingScorch) remainingScorch = mask.scorch[i];
    }
    assert.ok(remainingScorch > 0.8, 'charred obsidian scorch should remain after cooling');

    paintDamageFreeze(mask, 1, 0, 0, 0.45, 0.95);
    let maxFrost = 0;
    for (let i = 0; i < mask.width * mask.height; i++) {
      if (mask.frost[i] > maxFrost) maxFrost = mask.frost[i];
    }
    assert.ok(maxFrost > 0.75);

    paintDamageCrater(mask, 0, 1, 0, 0.35, 0.9, 1.0);
    assert.ok(mask.activeHeatCount > 0);
    resetDamageMask(mask);
    assert.equal(mask.hasActiveHeat, false);
    assert.equal(mask.activeHeatCount, 0);
    assert.equal(mask.rgba[0], 0);
  });

  it('correctly includes polar vertices and mask texels under latitude culling', () => {
    const radius = 1.6;
    const positions = buildUnitSphereVertices(radius);
    const colors = new Float32Array(positions.length).fill(1);
    const crust = createPlanetCrustBuffer(radius, positions);

    const northRes = applySurfaceCrater(crust, 0, 1, 0, 0.3, 0.2, 0.8, positions, colors);
    assert.ok(northRes.affectedCount > 5);
    assert.ok(northRes.maxDepth > 0.15);

    const mask = createDamageMaskBuffer(64, 32);
    const paintedNorth = paintDamageCrater(mask, 0, 1, 0, 0.3, 0.9, 1.0);
    assert.equal(paintedNorth, true);
    const frozeSouth = paintDamageFreeze(mask, 0, -1, 0, 0.35, 0.9);
    assert.equal(frozeSouth, true);
    // Top row (y = height - 1) is near North Pole (+Y), bottom row (y = 0) near South Pole (-Y)
    const northRowHeat = mask.thermalHeat[(mask.height - 1) * mask.width];
    const southRowFrost = mask.frost[0];
    assert.ok(northRowHeat > 0.5, 'North Pole crater should hit top mask row');
    assert.ok(southRowFrost > 0.5, 'South Pole freeze should hit bottom mask row');
  });
});

