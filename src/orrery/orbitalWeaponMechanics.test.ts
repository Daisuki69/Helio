import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyAxialWobbleImpulse,
  applyShieldHit,
  computeLeviathanPose,
  computeRailgunCharge,
  computeTrenchSamplePoints,
  computeWormholeTeleport,
  createAxialWobbleState,
  createGreyGooState,
  createPlanetaryShieldState,
  evaluateCryoShatter,
  stepAxialWobble,
  stepGravityBody,
  stepGreyGooInfection,
} from './orbitalWeaponMechanics';
import {
  applySurfaceCrater,
  applySurfaceFreeze,
  applyTrenchSlice,
  createDamageMaskBuffer,
  createPlanetCrustBuffer,
  paintDamageCrater,
  paintThermalWave,
  repairSurfacePatch,
  sampleFrostAt,
} from './planetDamage';

function buildUnitSpherePositions(rings = 16, segs = 24, radius = 10): Float32Array {
  const arr: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const theta = (r / rings) * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let s = 0; s < segs; s++) {
      const phi = (s / segs) * Math.PI * 2;
      arr.push(Math.cos(phi) * sinT * radius, cosT * radius, Math.sin(phi) * sinT * radius);
    }
  }
  return new Float32Array(arr);
}

describe('orbital weapon pure mechanics', () => {
  it('interpolates great-circle trench samples across continuous solar cutter sweeps', () => {
    const samples = computeTrenchSamplePoints(
      { x: 1, y: 0, z: 0 },
      { x: Math.cos(0.45), y: 0, z: Math.sin(0.45) },
      0.06,
      10
    );
    assert.ok(samples.length >= 6);
    for (const p of samples) {
      const len = Math.hypot(p.x, p.y, p.z);
      assert.ok(Math.abs(len - 1) < 1e-4);
    }
    const last = samples[samples.length - 1];
    assert.ok(Math.abs(last.x - Math.cos(0.45)) < 1e-3);
    assert.ok(Math.abs(last.z - Math.sin(0.45)) < 1e-3);
  });

  it('deflects kinetic trajectories around planetary gravity wells', () => {
    const pos = { x: 0, y: 40, z: -100 };
    const vel = { x: 0, y: 0, z: 120 };
    const sources = [{ x: 0, y: 0, z: 0, mu: 120000, minRadius: 12, maxRange: 250 }];
    for (let i = 0; i < 30; i++) {
      stepGravityBody(pos, vel, 0.04, sources);
    }
    assert.ok(vel.y < -5);
    assert.ok(pos.y < 38);
  });

  it('scales railgun bore, damage, speed, and wobble monotonically with charge hold time', () => {
    const tap = computeRailgunCharge(0, 0.65);
    const mid = computeRailgunCharge(0.325, 0.65);
    const full = computeRailgunCharge(0.8, 0.65);
    assert.equal(tap.charge, 0);
    assert.equal(full.charge, 1);
    assert.ok(full.damageMult > mid.damageMult && mid.damageMult > tap.damageMult);
    assert.ok(full.boreRadius > tap.boreRadius);
    assert.ok(full.boreDepth > tap.boreDepth);
    assert.ok(full.speed > tap.speed);
    assert.ok(full.wobbleImpulse > tap.wobbleImpulse);
  });

  it('triggers cryo-shatter multiplier only for kinetic strikes on heavily frosted zones', () => {
    const hitFrozen = evaluateCryoShatter(0.75, 'meteor-barrage');
    assert.equal(hitFrozen.triggered, true);
    assert.equal(hitFrozen.damageMult, 2.5);
    assert.ok(hitFrozen.depthMult >= 2);

    const hitUnfrozen = evaluateCryoShatter(0.2, 'meteor-barrage');
    assert.equal(hitUnfrozen.triggered, false);
    assert.equal(hitUnfrozen.damageMult, 1);

    const hitEnergy = evaluateCryoShatter(0.9, 'solar-lance');
    assert.equal(hitEnergy.triggered, false);
  });

  it('expands grey-goo nanobot infection across the hemisphere up to full planetary consumption', () => {
    const goo = createGreyGooState(0, 1, 0, 0.35, 30);
    const startR = goo.radiusRad;
    let totalDmg = 0;
    let finished = false;
    for (let i = 0; i < 200; i++) {
      const step = stepGreyGooInfection(goo, 0.1);
      totalDmg += step.damage;
      if (step.completed) {
        finished = true;
        break;
      }
    }
    assert.ok(goo.radiusRad > startR);
    assert.equal(finished, true);
    assert.ok(totalDmg > 100);
  });

  it('teleports projectiles entering a wormhole portal cleanly out the linked exit normal', () => {
    const miss = computeWormholeTeleport(
      200, 0, 0, 0, 0, 100,
      0, 0, 0, 40,
      500, 100, 0, 1, 0, 0
    );
    assert.equal(miss.teleported, false);

    const hit = computeWormholeTeleport(
      12, 5, 0, 0, 0, 300,
      0, 0, 0, 40,
      500, 100, 0, 0, 1, 0
    );
    assert.equal(hit.teleported, true);
    assert.equal(hit.outX, 500);
    assert.ok(hit.outY > 140);
    assert.ok(Math.abs(hit.outVy - 300) < 1e-3);
  });

  it('computes figure-8 leviathan trajectories that pierce in and out of the planet core', () => {
    let sawInside = false;
    let sawOutside = false;
    for (let i = 0; i < 64; i++) {
      const p = computeLeviathanPose((i / 64) * Math.PI * 2, 20, 1, 0, 0, 0, 1, 0);
      if (p.insidePlanet) sawInside = true;
      else sawOutside = true;
      const tLen = Math.hypot(p.tx, p.ty, p.tz);
      assert.ok(Math.abs(tLen - 1) < 1e-3);
    }
    assert.equal(sawInside, true);
    assert.equal(sawOutside, true);
  });

  it('absorbs impacts on active planetary shields and emits overflow when shattered', () => {
    const shield = createPlanetaryShieldState(100);
    const hit1 = applyShieldHit(shield, 60);
    assert.equal(hit1.absorbed, true);
    assert.equal(hit1.broke, false);
    assert.equal(hit1.overflowDamage, 0);
    assert.equal(shield.hp, 40);

    const hit2 = applyShieldHit(shield, 75);
    assert.equal(hit2.absorbed, true);
    assert.equal(hit2.broke, true);
    assert.equal(hit2.overflowDamage, 35);
    assert.equal(shield.active, false);
  });

  it('applies damped spring axial wobble impulses and settles cleanly back to rest', () => {
    const wobble = createAxialWobbleState();
    applyAxialWobbleImpulse(wobble, 1.4, -1.1);
    stepAxialWobble(wobble, 0.04);
    assert.ok(Math.abs(wobble.pitch) > 0.01);
    assert.ok(Math.abs(wobble.roll) > 0.01);

    for (let i = 0; i < 240; i++) {
      stepAxialWobble(wobble, 0.04);
    }
    assert.ok(Math.abs(wobble.pitch) < 0.005);
    assert.ok(Math.abs(wobble.roll) < 0.005);
  });
});

describe('planetDamage new orbital helpers', () => {
  it('samples frost, slices continuous trenches, paints craterless thermal waves, and repairs crust', () => {
    const pos = buildUnitSpherePositions();
    const buf = createPlanetCrustBuffer(10, pos);
    const mask = createDamageMaskBuffer(64, 32);
    const colors = new Float32Array(pos.length);
    const frostPos = new Float32Array(pos.length);

    applySurfaceFreeze(buf, 1, 0, 0, 0.45, 0.85, pos, colors, frostPos);
    const frostVal = sampleFrostAt(buf, 1, 0, 0);
    assert.ok(frostVal > 0.5);

    const samples = computeTrenchSamplePoints(
      { x: 0, y: 0, z: 1 },
      { x: 0.4, y: 0, z: 0.916 },
      0.08,
      6
    );
    const trench = applyTrenchSlice(buf, mask, samples, 0.2, 0.14, 0.95, pos, colors, frostPos);
    assert.ok(trench.affectedCount > 0);
    assert.ok(trench.maxDepth > 0.05);

    const prevDepthSum = buf.craterDepth.reduce((a, b) => a + b, 0);
    const heatPainted = paintThermalWave(mask, 0, 1, 0, 0.7, 0.9);
    assert.equal(heatPainted, true);
    assert.equal(mask.hasActiveHeat, true);
    const afterDepthSum = buf.craterDepth.reduce((a, b) => a + b, 0);
    assert.equal(afterDepthSum, prevDepthSum);

    applySurfaceCrater(buf, 0, -1, 0, 0.4, 0.25, 0.9, pos, colors, frostPos);
    paintDamageCrater(mask, 0, -1, 0, 0.4, 0.9, 1.0);
    const beforeRepairDepth = buf.craterDepth.reduce((a, b) => a + Math.max(0, b), 0);
    const repaired = repairSurfacePatch(buf, mask, 0, -1, 0, 0.55, 0.8, pos, colors, frostPos);
    const afterRepairDepth = buf.craterDepth.reduce((a, b) => a + Math.max(0, b), 0);
    assert.ok(repaired.affectedCount > 0);
    assert.ok(afterRepairDepth < beforeRepairDepth);
  });
});
