import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeSniperScopeCompensation,
  createBallisticRound,
  getPlanetBallisticEnv,
  intersectSegmentSphere,
  stepBallisticRound,
} from './ballistics';

describe('ballistics environment-affected trajectory and swept collision', () => {
  it('curves bullets with planetary gravity, air drag, and wind while staying flat in vacuum', () => {
    const mercEnv = getPlanetBallisticEnv('mercury', 'mercury', 0.38, 0);
    const venusEnv = getPlanetBallisticEnv('venus', 'venus', 0.9, 0);
    const jupEnv = getPlanetBallisticEnv('jupiter', 'jupiter', 2.4, 0);

    assert.equal(mercEnv.windSpeed, 0);
    assert.ok(venusEnv.windSpeed > 10);
    assert.ok(jupEnv.gravityAccel > mercEnv.gravityAccel * 4);

    const vacuumShot = createBallisticRound(0, 2, 0, 0, 0, -1, 200, 90, 18, false, false);
    const windyShot = createBallisticRound(0, 2, 0, 0, 0, -1, 200, 90, 18, false, false);

    for (let i = 0; i < 40; i++) {
      stepBallisticRound(vacuumShot, mercEnv, 0.02);
      stepBallisticRound(windyShot, venusEnv, 0.02);
    }

    assert.ok(vacuumShot.y < 2, 'gravity should drop bullet even on Mercury');
    assert.ok(windyShot.y < vacuumShot.y, 'higher gravity on Venus drops bullet faster');
    assert.ok(Math.abs(windyShot.x) > 0.25, 'strong Venus crosswind must deflect trajectory');
    assert.ok(Math.abs(vacuumShot.x) < 1e-4, 'vacuum Mercury has zero wind drift');

    const comp = computeSniperScopeCompensation(120, 240, venusEnv);
    assert.ok(comp.dropMeters > 0.5);
    assert.ok(comp.driftMeters > 0.2);
  });

  it('detects swept segment-sphere hits without tunneling at high muzzle velocity', () => {
    const hitT = intersectSegmentSphere(0, 1, 0, 0, 1, -20, 0, 1, -10, 0.5);
    assert.ok(hitT > 0.45 && hitT < 0.5);

    const missT = intersectSegmentSphere(0, 1, 0, 0, 1, -20, 4, 1, -10, 0.5);
    assert.equal(missT, -1);
  });
});
