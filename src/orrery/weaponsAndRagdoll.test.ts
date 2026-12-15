import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyAntiGravToNpc,
  applyNpcBump,
  applyNpcFreeze,
  applyPlanetDamage,
  applyRagdollDominoCollision,
  applyVortexPullToNpc,
  computeBlackHolePull,
  computeNpcBumpImpulse,
  createNpcPhysicsState,
  createPlanetIntegrity,
  getOrbitalWeapon,
  getOrbitalWeaponsByCategory,
  getSurfaceWeapon,
  getSurfaceWeaponsByCategory,
  ORBITAL_WEAPON_CATEGORIES,
  ORBITAL_WEAPONS,
  stepNpcPhysics,
  SURFACE_WEAPON_CATEGORIES,
  SURFACE_WEAPONS,
  triggerNpcRagdoll,
} from './weaponsAndRagdoll';

describe('orbital weapons, planet destruction, and black hole physics', () => {
  it('exposes 16 deduplicated orbital weapons (4 categories x 4) and 20 categorized surface weapons (5 x 4)', () => {
    assert.equal(ORBITAL_WEAPON_CATEGORIES.length, 4);
    assert.equal(ORBITAL_WEAPONS.length, 16);
    assert.equal(SURFACE_WEAPON_CATEGORIES.length, 5);
    assert.equal(SURFACE_WEAPONS.length, 20);
    for (const cat of ORBITAL_WEAPON_CATEGORIES) {
      assert.equal(getOrbitalWeaponsByCategory(cat.id).length, 4);
    }
    for (const cat of SURFACE_WEAPON_CATEGORIES) {
      assert.equal(getSurfaceWeaponsByCategory(cat.id).length, 4);
    }
    assert.equal(getSurfaceWeapon('hand-cannon')?.category, 'special');
    assert.equal(getSurfaceWeapon('lightning-rail')?.category, 'special');
    assert.equal(getSurfaceWeapon('photon-ray')?.category, 'special');
    assert.equal(getSurfaceWeapon('sawed-off')?.category, 'special');
    assert.equal(getOrbitalWeapon('mirv-nukes').continuous, true);
    assert.equal(getOrbitalWeapon('invasion-fleet').category, 'warfare');
    assert.equal(getOrbitalWeapon('cryo-ray').continuous, true);
    assert.equal(getOrbitalWeapon('cryo-ray').damage, 0, 'Freeze ray must not destroy planets');
    assert.equal(getOrbitalWeapon('terra-shield').damage, 0, 'Terra-Shield must repair rather than damage');
    assert.equal(getOrbitalWeapon('wormhole-rift').damage, 0, 'Quantum Portal must be a utility weapon');
    assert.ok(
      getOrbitalWeapon('solar-lance').damage < 20,
      'Laser should carve trenches without instantly popping planets'
    );
    assert.ok(
      getOrbitalWeapon('nova-bomb').damage >= 180,
      'Nova should serve as a dedicated planet-shattering warhead'
    );
    assert.equal(getSurfaceWeapon('scatter-shot')?.continuous, true);
    assert.equal(getSurfaceWeapon('anti-grav')?.continuous, true);
  });

  it('allows sustained surface carving before shattering at 0 HP and tracks scars', () => {
    const start = createPlanetIntegrity();
    const laser = getOrbitalWeapon('solar-lance');
    const nova = getOrbitalWeapon('nova-bomb');

    // Several laser passes carve craters without destroying the planet
    let cur = start;
    for (let i = 0; i < 6; i++) {
      const hit = applyPlanetDamage(cur, laser.damage);
      assert.equal(hit.didDestroy, false);
      cur = hit.state;
    }
    assert.ok(cur.hp > start.maxHp * 0.8);
    assert.equal(cur.scarCount, 6);

    // Two planet-killer Nova warheads shatter the planet cleanly
    const nova1 = applyPlanetDamage(cur, nova.damage);
    assert.equal(nova1.didDestroy, false);
    const nova2 = applyPlanetDamage(nova1.state, nova.damage);
    assert.equal(nova2.didDestroy, true);
    assert.equal(nova2.state.destroyed, true);
    assert.equal(nova2.state.hp, 0);

    // Freeze ray deals 0 damage and never destroys
    const freezeHit = applyPlanetDamage(start, getOrbitalWeapon('cryo-ray').damage);
    assert.equal(freezeHit.didDestroy, false);
    assert.equal(freezeHit.newlyDamaged, false);
    assert.equal(freezeHit.state.hp, start.maxHp);
  });

  it('computes inward gravitational pull and event horizon detection for black holes', () => {
    const pull = computeBlackHolePull(10, 0, 0, 0, 0, 0, 18, 2.5, 24);
    assert.ok(pull.ax < -1, 'planet should accelerate toward black hole along -X');
    assert.equal(pull.insideEventHorizon, false);

    const swallowed = computeBlackHolePull(1.5, 0, 0, 0, 0, 0, 18, 2.5, 24);
    assert.equal(swallowed.insideEventHorizon, true);

    const outOfRange = computeBlackHolePull(40, 0, 0, 0, 0, 0, 18, 2.5, 24);
    assert.equal(outOfRange.ax, 0);
  });
});

describe('NPC bump, cryo freeze, vortex pull, zero-G, domino bowling, and ragdoll physics', () => {
  it('distinguishes gentle walk bump (stumble) from high-speed sprint tackle (ragdoll)', () => {
    const walkBump = computeNpcBumpImpulse(0, 5, 0, 6, 0, -4.5);
    assert.equal(walkBump.triggered, true);
    assert.equal(walkBump.escalatedToRagdoll, false);
    assert.ok(walkBump.pushVz < -2);

    const sprintTackle = computeNpcBumpImpulse(0, 5, 0, 6, 0, -13.5);
    assert.equal(sprintTackle.triggered, true);
    assert.equal(sprintTackle.escalatedToRagdoll, true);
    assert.ok(sprintTackle.pushVz < -8);
  });

  it('slides much farther with ultra-low friction when Cryo-frozen', () => {
    const normalNpc = createNpcPhysicsState(0, 0, 0, 0);
    const frozenNpc = createNpcPhysicsState(0, 0, 0, 0);
    applyNpcBump(normalNpc, 0, -5, 0.5);
    applyNpcFreeze(frozenNpc, 0, -5, 4.0);

    for (let i = 0; i < 40; i++) {
      stepNpcPhysics(normalNpc, 1 / 60, 15.5, () => 0, [], 0.42, 50);
      stepNpcPhysics(frozenNpc, 1 / 60, 15.5, () => 0, [], 0.42, 50);
    }

    assert.ok(
      Math.abs(frozenNpc.z) > Math.abs(normalNpc.z) * 2.2,
      `expected frozen NPC (${frozenNpc.z.toFixed(2)}) to slide far past normal NPC (${normalNpc.z.toFixed(2)})`
    );
    assert.ok(frozenNpc.frozenTimer > 3.0);
  });

  it('pulls nearby NPCs into swirling mid-air ragdoll orbit under Vortex Orb', () => {
    const npc = createNpcPhysicsState(4, 0, 0, 0);
    for (let i = 0; i < 20; i++) {
      const pulled = applyVortexPullToNpc(npc, 0, 3.2, 0, 14, 28, 1 / 60);
      assert.equal(pulled, true);
      stepNpcPhysics(npc, 1 / 60, 15.5, () => 0, [], 0.42, 50);
    }
    assert.equal(npc.mode, 'ragdoll');
    assert.ok(npc.y > 0.5, 'vortex should lift NPC into the air');
    assert.ok(Math.abs(npc.vz) > 0.3, 'vortex should impart tangential swirl velocity');
  });

  it('levitates NPCs weightlessly inside a Zero-G anti-gravity bubble', () => {
    const npc = createNpcPhysicsState(2, 0, 1, 0);
    for (let i = 0; i < 40; i++) {
      const lifted = applyAntiGravToNpc(npc, 0, 0, 0, 14, 15.5, 1 / 60);
      assert.equal(lifted, true);
      stepNpcPhysics(npc, 1 / 60, 15.5, () => 0, [], 0.42, 50);
    }
    assert.equal(npc.mode, 'ragdoll');
    assert.ok(npc.y > 1.2, `expected Zero-G field to levitate NPC high, got y=${npc.y.toFixed(2)}`);
  });

  it('bowls upright bystanders into ragdoll via domino collision from fast ragdolls', () => {
    const striker = createNpcPhysicsState(0, 0.2, 0, 0);
    const victim = createNpcPhysicsState(0.7, 0, 0, 0);
    triggerNpcRagdoll(striker, 12, 2.8, 0, 0.4);

    const bowled = applyRagdollDominoCollision(striker, victim);
    assert.equal(bowled, true);
    assert.equal(victim.mode, 'ragdoll');
    assert.ok(victim.vx > 6, 'victim should receive strong forward domino impulse');
  });

  it('launches ragdoll in parabolic arc, bounces off walls & ground, and stands back up', () => {
    const npc = createNpcPhysicsState(0, 0, 0, 0);
    const wall = [{ x: 4, z: 0, radius: 1.2, baseY: -1, topY: 6, standable: false }];
    triggerNpcRagdoll(npc, 12, 6.5, 0, 0.3);

    let peakY = 0;
    let wallBounced = false;
    let groundBounced = false;
    let sawRecover = false;

    for (let i = 0; i < 420; i++) {
      const res = stepNpcPhysics(npc, 1 / 60, 15.5, () => 0, wall, 0.42, 50);
      if (npc.y > peakY) peakY = npc.y;
      if (res.bouncedWall) wallBounced = true;
      if (res.bouncedGround) groundBounced = true;
      if ((npc.mode as string) === 'recovering') sawRecover = true;
      assert.ok(Math.hypot(npc.x - wall[0].x, npc.z - wall[0].z) >= wall[0].radius + 0.41);
    }

    assert.ok(peakY > 1.2, `expected peak height > 1.2, got ${peakY}`);
    assert.equal(wallBounced, true, 'ragdoll should bounce off solid obstacle');
    assert.equal(groundBounced, true, 'ragdoll should bounce off terrain');
    assert.equal(sawRecover, true, 'ragdoll should transition to recovering');
    assert.equal(npc.mode, 'walk', 'ragdoll should finish standing back up');
  });
});
