import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyMoonDamage,
  applyStarDamage,
  createBeltDestructionState,
  createMoonDestructionState,
  createPlanetSplitState,
  createRingDamageMask,
  createStarDestructionState,
  damageBeltAlongRay,
  damageBeltInSphere,
  evaluatePlanetSplitTrigger,
  isGasGiantStyle,
  knockMoonRogue,
  paintRingImpact,
  recordPlanetSliceArc,
  resetBeltDestructionState,
  resetMoonDestructionState,
  resetPlanetSplitState,
  resetRingDamageMask,
  resetStarDestructionState,
  stepPlanetSplit,
  stepRingDamageCooling,
  stepRogueMoon,
  stepStarDestruction,
} from './spaceDestruction';

describe('spaceDestruction pure multi-body orbital destruction engine', () => {
  it('triggers solid planet split at low HP or continuous trench sweep and strips gas giants instead', () => {
    assert.equal(isGasGiantStyle('jupiter'), true);
    assert.equal(isGasGiantStyle('earth'), false);

    const solid = createPlanetSplitState();
    assert.equal(evaluatePlanetSplitTrigger(solid, 400, 1000, false, 1, 0, 0), false);
    assert.equal(solid.stage, 'intact');

    assert.equal(evaluatePlanetSplitTrigger(solid, 300, 1000, false, 1, 0, 0), true);
    assert.equal(solid.stage, 'splitting');
    assert.ok(solid.targetGap > 0.2);

    stepPlanetSplit(solid, 0.5);
    assert.ok(solid.gap > 0.1);
    resetPlanetSplitState(solid);
    assert.equal(solid.stage, 'intact');
    assert.equal(solid.gap, 0);

    const sliced = createPlanetSplitState();
    let splitBySlice = false;
    for (let i = 0; i < 8; i++) {
      const a0 = i * 0.4;
      const a1 = (i + 1) * 0.4;
      if (
        recordPlanetSliceArc(
          sliced,
          Math.cos(a0),
          0,
          Math.sin(a0),
          Math.cos(a1),
          0,
          Math.sin(a1)
        )
      ) {
        splitBySlice = true;
      }
    }
    assert.equal(splitBySlice, true);
    assert.equal(sliced.stage, 'splitting');
    assert.ok(Math.abs(sliced.axisY) > 0.9);

    const giant = createPlanetSplitState();
    assert.equal(evaluatePlanetSplitTrigger(giant, 250, 1000, true, 1, 0, 0), false);
    assert.equal(giant.stage, 'intact');
    assert.ok(giant.gasStripped >= 0.74);
  });

  it('damages, shatters, knocks rogue, and cleanly restores moons', () => {
    const moon = createMoonDestructionState('moon', 'earth', 8);
    assert.equal(moon.destroyed, false);

    const hit1 = applyMoonDamage(moon, 40, false, false);
    assert.equal(hit1.applied, true);
    assert.equal(hit1.destroyedNow, false);
    assert.ok(moon.scorch > 0);

    const cryo = applyMoonDamage(moon, 0, true, false);
    assert.equal(cryo.applied, true);
    assert.ok(moon.frost > 0);

    knockMoonRogue(moon, 100, 0, 0, 20, 5, -10);
    assert.equal(moon.rogue, true);
    stepRogueMoon(moon, 0.5);
    assert.ok(moon.worldX > 109);

    const kill = applyMoonDamage(moon, 500, false, false);
    assert.equal(kill.destroyedNow, true);
    assert.equal(moon.destroyed, true);

    const secondKill = applyMoonDamage(moon, 500, false, false);
    assert.equal(secondKill.applied, false);

    resetMoonDestructionState(moon);
    assert.equal(moon.destroyed, false);
    assert.equal(moon.rogue, false);
    assert.equal(moon.hp, moon.maxHp);
    assert.equal(moon.scorch, 0);
    assert.equal(moon.frost, 0);
  });

  it('carves persistent radial-angular gaps in planetary rings, cools edge heat, and resets', () => {
    const mask = createRingDamageMask(32, 128);
    const res = paintRingImpact(mask, 75, 0, 50, 100, 18, 1.0);
    assert.ok(res.affected > 0);
    assert.equal(mask.dirty, true);

    let maxGap = 0;
    let maxHeatBefore = 0;
    for (let i = 0; i < mask.data.length; i += 4) {
      if (mask.data[i] > maxGap) maxGap = mask.data[i];
      if (mask.data[i + 1] > maxHeatBefore) maxHeatBefore = mask.data[i + 1];
    }
    assert.ok(maxGap > 180);
    assert.ok(maxHeatBefore > 180);

    const cooled = stepRingDamageCooling(mask, 1.5);
    assert.equal(cooled, true);
    let maxHeatAfter = 0;
    let maxGapAfter = 0;
    for (let i = 0; i < mask.data.length; i += 4) {
      if (mask.data[i] > maxGapAfter) maxGapAfter = mask.data[i];
      if (mask.data[i + 1] > maxHeatAfter) maxHeatAfter = mask.data[i + 1];
    }
    assert.ok(maxHeatAfter < maxHeatBefore);
    assert.equal(maxGapAfter, maxGap);

    resetRingDamageMask(mask);
    let sum = 0;
    for (let i = 0; i < mask.data.length; i++) sum += mask.data[i];
    assert.equal(sum, 0);
  });

  it('pre-culls asteroid belt outside annulus, shatters hit rocks by sphere and ray, and resets', () => {
    const positions = new Float32Array([
      1300, 0, 0,
      1310, 4, 5,
      -1350, 0, 0,
    ]);
    const radii = new Float32Array([4, 4, 4]);
    const belt = createBeltDestructionState(1216, 1436, positions, radii);

    const farMiss = damageBeltInSphere(belt, 0, 0, 0, 0, 100);
    assert.equal(farMiss.length, 0);

    const blastHits = damageBeltInSphere(belt, 0, 1304, 0, 0, 20);
    assert.deepEqual(blastHits, [0, 1]);
    assert.equal(belt.destroyedCount, 2);

    const rayHits = damageBeltAlongRay(belt, 0, -1200, 0, 0, -1, 0, 0, 300, 8);
    assert.deepEqual(rayHits, [2]);
    assert.equal(belt.destroyedCount, 3);

    resetBeltDestructionState(belt);
    assert.equal(belt.destroyedCount, 0);
    assert.equal(belt.alive[0], 1);
    assert.equal(belt.alive[2], 1);
  });

  it('drives host star instability through implosion, expanding supernova wave, remnant, and reset', () => {
    const star = createStarDestructionState(1000);
    const hit1 = applyStarDamage(star, 400, false, false);
    assert.equal(hit1.triggeredSupernova, false);
    assert.ok(star.instability > 0.35);

    const kill = applyStarDamage(star, 700, false, false);
    assert.equal(kill.triggeredSupernova, true);
    assert.equal(star.phase, 'imploding');

    const step1 = stepStarDestruction(star, 0.55);
    assert.equal(step1.enteredSupernova, true);
    assert.equal(star.phase, 'supernova');

    const step2 = stepStarDestruction(star, 1.0);
    assert.ok(step2.currWaveR > step2.prevWaveR);
    assert.ok(step2.currWaveR > 400);

    let enteredRemnant = false;
    for (let k = 0; k < 12; k++) {
      const s = stepStarDestruction(star, 0.6);
      if (s.enteredRemnant) enteredRemnant = true;
    }
    assert.equal(enteredRemnant, true);
    assert.equal(star.phase, 'remnant');

    resetStarDestructionState(star);
    assert.equal(star.phase, 'intact');
    assert.equal(star.hp, 1000);
    assert.equal(star.instability, 0);
    assert.equal(star.waveRadius, 0);
  });
});
