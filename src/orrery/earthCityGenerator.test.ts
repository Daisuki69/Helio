import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createEarthTrafficFleet,
  EARTH_CITY_ROAD_WIDTH,
  generateEarthCityLayout,
  isPointOnEarthRoad,
  stepEarthTrafficCar,
} from './earthCityGenerator';

describe('earthCityGenerator GTA-style metropolis layout and lane-following traffic', () => {
  it('generates 48 non-overlapping buildings cleanly inside blocks with clear roads and Central Park', () => {
    const layout = generateEarthCityLayout();
    assert.equal(layout.length, 48);

    const tiers = new Set(layout.map((b) => b.tier));
    assert.ok(tiers.has('skyscraper'));
    assert.ok(tiers.has('commercial'));
    assert.ok(tiers.has('suburban'));

    for (const b of layout) {
      assert.ok(
        Math.hypot(b.x, b.z) > 16,
        `building ${b.id} must not overlap Central Park plaza`
      );
      assert.equal(
        isPointOnEarthRoad(b.x, b.z, 0),
        false,
        `building ${b.id} center must not sit on an avenue`
      );
      const corners = [
        [b.x - b.halfW, b.z - b.halfD],
        [b.x + b.halfW, b.z - b.halfD],
        [b.x - b.halfW, b.z + b.halfD],
        [b.x + b.halfW, b.z + b.halfD],
      ];
      for (const [cx, cz] of corners) {
        assert.equal(
          isPointOnEarthRoad(cx, cz, 0),
          false,
          `building ${b.id} corner (${cx.toFixed(1)}, ${cz.toFixed(1)}) encroached on a road`
        );
      }
    }

    for (let i = 0; i < layout.length; i++) {
      for (let j = i + 1; j < layout.length; j++) {
        const a = layout[i];
        const b = layout[j];
        const overlapX = Math.abs(a.x - b.x) < a.halfW + b.halfW + 0.5;
        const overlapZ = Math.abs(a.z - b.z) < a.halfD + b.halfD + 0.5;
        assert.equal(
          overlapX && overlapZ,
          false,
          `buildings ${a.id} and ${b.id} overlap or lack alley clearance`
        );
      }
    }
  });

  it('keeps all street traffic cars strictly inside road lanes and clear of every building OBB', () => {
    const layout = generateEarthCityLayout();
    const fleet = createEarthTrafficFleet();
    assert.equal(fleet.length, 12);
    assert.ok(EARTH_CITY_ROAD_WIDTH >= 10);

    for (let step = 0; step < 60; step++) {
      for (const car of fleet) {
        stepEarthTrafficCar(car, 0.05);
        assert.equal(
          isPointOnEarthRoad(car.x, car.z, 0.2),
          true,
          `car ${car.id} left road lanes at (${car.x.toFixed(1)}, ${car.z.toFixed(1)})`
        );
        for (const b of layout) {
          const hitX = Math.abs(car.x - b.x) < b.halfW + 0.8;
          const hitZ = Math.abs(car.z - b.z) < b.halfD + 0.8;
          assert.equal(hitX && hitZ, false, `car ${car.id} collided with ${b.id}`);
        }
      }
    }
  });
});
