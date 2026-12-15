import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeLivePopulation,
  createPlanetCivilization,
  findDefenseInterceptTarget,
  formatPopulationCount,
  getBaselinePopulation,
  updatePlanetCivilization,
} from './orbitalCivilization';

describe('orbitalCivilization live population, defenses, and evacuation logic', () => {
  it('computes planet populations, formats readouts, and drops cleanly under orbital devastation', () => {
    const earthBase = getBaselinePopulation('earth', 'earth');
    assert.ok(earthBase > 7_000_000_000);
    assert.equal(formatPopulationCount(8_120_000_000), '8.12B');
    assert.equal(formatPopulationCount(18_400_000), '18.4M');
    assert.equal(formatPopulationCount(420_000), '420K');
    assert.equal(formatPopulationCount(0), '0');

    const intact = computeLivePopulation(earthBase, 1000, 1000, 0, 0, false, false);
    assert.equal(intact, earthBase);

    const bombed = computeLivePopulation(earthBase, 450, 1000, 0.5, 0.2, false, false);
    assert.ok(bombed > 0 && bombed < earthBase * 0.45);

    const extinct = computeLivePopulation(earthBase, 0, 1000, 1, 0, true, true);
    assert.equal(extinct, 0);

    const civ = createPlanetCivilization('earth', 'earth');
    assert.equal(civ.status, 'thriving');
    assert.ok(civ.defenseSatsAlive > 0);
    const marsCiv = createPlanetCivilization('mars', 'mars');
    assert.equal(marsCiv.defenseSatsMax, 0);
    assert.equal(marsCiv.defenseSatsAlive, 0);
    const dickCiv = createPlanetCivilization('dick-planet', 'temperate');
    assert.equal(dickCiv.defenseSatsMax, 0);
    updatePlanetCivilization(civ, 350, 1000, 0.4, 0, false, false);
    assert.equal(civ.status, 'evacuating');
    updatePlanetCivilization(civ, 0, 1000, 1, 0, true, true);
    assert.equal(civ.status, 'extinct');
    assert.equal(civ.alivePop, 0);
  });

  it('selects closest incoming orbital threat inside planetary defense envelope', () => {
    const idx = findDefenseInterceptTarget(
      100, 0, 0,
      50,
      [
        { x: 500, y: 0, z: 0 },
        { x: 195, y: 10, z: 0 },
        { x: 240, y: 0, z: 0 },
      ]
    );
    assert.equal(idx, 1);

    const none = findDefenseInterceptTarget(100, 0, 0, 50, [{ x: 900, y: 0, z: 0 }]);
    assert.equal(none, -1);
  });
});
