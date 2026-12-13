import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createAlienCreatureState,
  createColonyRoverState,
  createSecurityDroneState,
  getBiomeEcosystemProfile,
  pickColonistShelterTarget,
  stepAlienCreature,
  stepColonyRover,
  stepSecurityDrone,
} from './surfaceEcosystem';

describe('surfaceEcosystem biome alien life, security drones, rovers, and dome shelter AI', () => {
  it('assigns distinct extraterrestrial life and settlement styles across biomes', () => {
    const earth = getBiomeEcosystemProfile('earth');
    const mars = getBiomeEcosystemProfile('mars');
    const venus = getBiomeEcosystemProfile('venus');
    const ice = getBiomeEcosystemProfile('ice');
    const lava = getBiomeEcosystemProfile('lava');
    const jupiter = getBiomeEcosystemProfile('jupiter');

    assert.notEqual(mars.speciesId, venus.speciesId);
    assert.notEqual(ice.speciesId, lava.speciesId);
    assert.equal(venus.flying, true);
    assert.equal(jupiter.flying, true);
    assert.ok(earth.droneCount >= 2 && earth.roverCount >= 1);
  });

  it('drives hostile alien charging, drone patrol-to-attack-to-crash, rover steering, and dome shelter', () => {
    const crawler = createAlienCreatureState(0, 12, 0, 'martian-crawler', true, false, 90, 5.2);
    const stepC = stepAlienCreature(crawler, 0.25, 0, 0, true, 0, 0, true, 180);
    assert.ok(crawler.x < 12, 'hostile provoked creature should close distance to player');
    assert.equal(typeof stepC.attackedPlayer, 'boolean');

    const drone = createSecurityDroneState(0, 20, 6, 0, 80);
    const calm = stepSecurityDrone(drone, 0.1, 0, 2, 0, true, 0);
    assert.equal(calm.firedBolt, false);

    let fired = false;
    for (let i = 0; i < 20; i++) {
      const combat = stepSecurityDrone(drone, 0.15, 0, 2, 0, true, 8);
      if (combat.firedBolt) fired = true;
    }
    assert.equal(fired, true);

    drone.hp = 0;
    drone.crashing = true;
    let crashed = false;
    for (let i = 0; i < 30; i++) {
      const cr = stepSecurityDrone(drone, 0.1, 0, 2, 0, true, 8, 0);
      if (cr.crashedNow) crashed = true;
    }
    assert.equal(crashed, true);

    const rover = createColonyRoverState(0, 30, 0);
    const xBefore = rover.x;
    const zBefore = rover.z;
    stepColonyRover(rover, 0.5, 180);
    assert.ok(Math.hypot(rover.x - xBefore, rover.z - zBefore) > 0.5);

    const shelter = pickColonistShelterTarget(5, 5, [
      { x: 40, z: 0, destroyed: false },
      { x: 8, z: 9, destroyed: false },
      { x: 6, z: 6, destroyed: true },
    ]);
    assert.deepEqual(shelter, { x: 8, z: 9 });
  });
});
