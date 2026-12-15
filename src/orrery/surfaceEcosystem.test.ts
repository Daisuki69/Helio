import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canStartNpcChat,
  computeSniperFovDeg,
  computeSniperSensitivityScale,
  createAlienCreatureState,
  createColonyRoverState,
  getAlienInhabitantMeta,
  getBiomeEcosystemProfile,
  getNpcChatterLines,
  pickColonistShelterTarget,
  stepAlienCreature,
  stepColonyRover,
  stepSniperZoomLevel,
} from './surfaceEcosystem';

describe('surfaceEcosystem distinct movie-inspired worlds, zero drones, dual wildlife, and dialogues', () => {
  it('eliminates security drones globally and gives every planet a unique native civilization and dual wildlife', () => {
    const earth = getBiomeEcosystemProfile('earth');
    const mars = getBiomeEcosystemProfile('mars');
    const venus = getBiomeEcosystemProfile('venus');
    const mercury = getBiomeEcosystemProfile('mercury');
    const dick = getBiomeEcosystemProfile('rocky', 'phallic');
    const jupiter = getBiomeEcosystemProfile('jupiter');
    const saturn = getBiomeEcosystemProfile('saturn');
    const uranus = getBiomeEcosystemProfile('uranus');
    const neptune = getBiomeEcosystemProfile('neptune');
    const lava = getBiomeEcosystemProfile('lava');

    const all = [earth, mars, venus, mercury, dick, jupiter, saturn, uranus, neptune, lava];

    assert.equal(earth.hasHumanCity, true);
    assert.equal(earth.hasHumanColony, true);
    assert.ok(earth.roverCount >= 4);

    for (const prof of all) {
      assert.equal(prof.droneCount, 0, `${prof.civilizationKind} must have zero security drones`);
      assert.ok(prof.secondarySpecies.creatureCount >= 10);
      assert.notEqual(prof.speciesId, prof.secondarySpecies.speciesId);
      assert.ok(getNpcChatterLines(prof.inhabitantKind).length >= 12);
    }

    for (const alien of [mars, venus, mercury, dick, jupiter, saturn, uranus, neptune, lava]) {
      assert.equal(alien.hasHumanColony, false);
      assert.equal(alien.hasHumanCity, false);
      assert.notEqual(alien.inhabitantKind, 'human');
    }

    const civs = new Set(all.map((p) => p.civilizationKind));
    const speciesKinds = new Set(all.map((p) => p.inhabitantKind));
    const terrains = new Set(all.map((p) => p.terrainStyle));
    assert.equal(civs.size, 10);
    assert.equal(speciesKinds.size, 10);
    assert.equal(terrains.size, 10);

    assert.equal(mars.speciesId, 'dune-sandworm');
    assert.equal(dick.civilizationKind, 'pandora-grove');
    assert.equal(jupiter.civilizationKind, 'bespin-skycity');
    assert.equal(saturn.civilizationKind, 'forerunner-ringworld');
    assert.equal(uranus.isSkyPlatformWorld, false);
    assert.equal(neptune.isSkyPlatformWorld, false);
    assert.equal(neptune.hasAurora, true);

    assert.ok(getAlienInhabitantMeta('arrakian-nomad', 0, 'Mars').quote.includes('Sandworms'));
    assert.ok(getAlienInhabitantMeta('kronos-warden', 0, 'Saturn').quote.includes('Saturn'));
    assert.ok(getAlienInhabitantMeta('cryo-kin', 1, 'Neptune').quote.includes('Aurora'));
  });

  it('drives hostile alien charging, rover cruising, and dome shelter lookup', () => {
    const worm = createAlienCreatureState(0, 14, 0, 'dune-sandworm', true, false, 320, 8.6, 0xd97706);
    const stepW = stepAlienCreature(worm, 0.25, 0, 0, true, 0, 0, true, 280);
    assert.ok(worm.x < 14, 'hostile sandworm should close distance to player');
    assert.equal(typeof stepW.attackedPlayer, 'boolean');

    const rover = createColonyRoverState(0, 30, 0);
    const xBefore = rover.x;
    const zBefore = rover.z;
    for (let i = 0; i < 10; i++) {
      stepColonyRover(rover, 0.05, 280);
    }
    assert.ok(Math.hypot(rover.x - xBefore, rover.z - zBefore) > 0.5);

    const shelter = pickColonistShelterTarget(5, 5, [
      { x: 40, z: 0, destroyed: false },
      { x: 8, z: 9, destroyed: false },
      { x: 6, z: 6, destroyed: true },
    ]);
    assert.deepEqual(shelter, { x: 8, z: 9 });
  });

  it('governs NPC bump-to-talk social triggers and Sniper scroll zoom optics', () => {
    assert.equal(canStartNpcChat(true, false, 0, 0, true, false, 0, 0), true);
    assert.equal(canStartNpcChat(true, true, 0, 0, true, false, 0, 0), false);
    assert.equal(canStartNpcChat(true, false, 0, 3, true, false, 0, 0), false);
    assert.equal(canStartNpcChat(false, false, 0, 0, true, false, 0, 0), false);

    const z1 = stepSniperZoomLevel(4, 1);
    const z2 = stepSniperZoomLevel(z1, 1);
    assert.ok(z1 > 4 && z2 > z1);
    assert.equal(stepSniperZoomLevel(24, 1), 24);
    assert.equal(stepSniperZoomLevel(2, -1), 2);
    assert.ok(computeSniperFovDeg(24) < computeSniperFovDeg(4));
    assert.ok(
      computeSniperSensitivityScale(computeSniperFovDeg(24)) <
        computeSniperSensitivityScale(computeSniperFovDeg(4))
    );
  });
});
