import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeChainLightningTargets,
  computeGrapplePull,
  stepBallisticProjectile,
  stepRicochetDisc,
} from './surfaceWeaponMechanics';

describe('surface sandbox expanded weapon mechanics', () => {
  it('bounces ricochet discs off solid walls and ground while decrementing remaining bounces', () => {
    const disc = {
      x: 0,
      y: 1.5,
      z: 0,
      vx: 28,
      vy: -6,
      vz: 0,
      bouncesLeft: 4,
      radius: 0.46,
    };
    const wall = [{ x: 4, z: 0, radius: 1.2, baseY: -1, topY: 5, standable: false }];
    let wallBounced = false;
    let groundBounced = false;

    for (let i = 0; i < 40; i++) {
      const res = stepRicochetDisc(disc, 0.02, () => 0, wall, 50);
      if (res.bouncedWall) wallBounced = true;
      if (res.bouncedGround) groundBounced = true;
    }

    assert.equal(wallBounced, true);
    assert.equal(groundBounced, true);
    assert.ok(disc.vx < 0);
    assert.ok(disc.bouncesLeft < 4);
  });

  it('computes grapple slingshot velocities and stops cleanly upon arrival', () => {
    const pulling = computeGrapplePull(0, 1.7, 0, 20, 6, 0, 24, 2.5, 3.0);
    assert.equal(pulling.arrived, false);
    assert.ok(pulling.vx > 20);
    assert.ok(pulling.vy > 3);

    const arrived = computeGrapplePull(19, 5.5, 0, 20, 6, 0, 24, 2.5, 3.0);
    assert.equal(arrived.arrived, true);
    assert.equal(arrived.vx, 0);
  });

  it('chains lightning greedily up to 4 targets and extends hop reach from cryo-frozen targets', () => {
    const candidates = [
      { id: 0, x: 0, y: 1, z: 0, frozen: false },
      { id: 1, x: 5, y: 1, z: 0, frozen: true },
      { id: 2, x: 16.5, y: 1, z: 0, frozen: false },
      { id: 3, x: 22, y: 1, z: 0, frozen: false },
      { id: 4, x: 24, y: 1, z: 0, frozen: false },
    ];
    const chain = computeChainLightningTargets(candidates, 0, 4, 9.0, 3.5);
    assert.deepEqual(chain, [0, 1, 2, 3]);

    const unfrozenCandidates = candidates.map((c) => ({ ...c, frozen: false }));
    const shortChain = computeChainLightningTargets(unfrozenCandidates, 0, 4, 9.0, 3.5);
    assert.deepEqual(shortChain, [0, 1]);
  });

  it('arcs ballistic mini-nuke projectiles under gravity until ground impact', () => {
    const body = { x: 0, y: 2.0, z: 0, vx: 20, vy: 8, vz: 0 };
    let impacted = false;
    let peakY = 2.0;
    for (let i = 0; i < 120; i++) {
      const hit = stepBallisticProjectile(body, 0.03, 15, () => 0);
      if (body.y > peakY) peakY = body.y;
      if (hit) {
        impacted = true;
        break;
      }
    }
    assert.ok(peakY > 3.5);
    assert.equal(impacted, true);
    assert.ok(body.x > 12);
  });
});
