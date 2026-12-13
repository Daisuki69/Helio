import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyPlayerDamage,
  canWeaponDamageSelf,
  createPlayerSurvivalState,
  stepPlayerSurvival,
} from './playerSurvival';

describe('playerSurvival HP, self-damage exclusion, death, and respawn timer', () => {
  it('excludes self-originating weapons while allowing self-damage from close blasts and rebounds', () => {
    assert.equal(canWeaponDamageSelf('force-shove'), false);
    assert.equal(canWeaponDamageSelf('grapple-hook'), false);
    assert.equal(canWeaponDamageSelf('cryo-beam'), false);
    assert.equal(canWeaponDamageSelf('arc-taser'), false);
    assert.equal(canWeaponDamageSelf('flamethrower'), false);
    assert.equal(canWeaponDamageSelf('anti-grav'), false);

    assert.equal(canWeaponDamageSelf('mini-nuke'), true);
    assert.equal(canWeaponDamageSelf('sticky-c4'), true);
    assert.equal(canWeaponDamageSelf('grenade-launcher'), true);
    assert.equal(canWeaponDamageSelf('orbital-strike'), true);
    assert.equal(canWeaponDamageSelf('bounce-cannon'), true);
    assert.equal(canWeaponDamageSelf('enemy-fire'), true);
  });

  it('kills player on lethal self-blast or enemy attack and respawns cleanly after countdown', () => {
    const st = createPlayerSurvivalState();
    st.spawnProtectionSec = 0;

    const ignored = applyPlayerDamage(st, 80, 'force-shove', 'Repulsor');
    assert.equal(ignored.applied, false);
    assert.equal(st.hp, 100);

    const hurt = applyPlayerDamage(st, 35, 'enemy-fire', 'Security Drone');
    assert.equal(hurt.applied, true);
    assert.equal(hurt.diedNow, false);
    assert.equal(st.hp, 65);

    const fatal = applyPlayerDamage(st, 95, 'mini-nuke', 'Own Pocket Nuke');
    assert.equal(fatal.diedNow, true);
    assert.equal(st.alive, false);
    assert.equal(st.hp, 0);
    assert.ok(st.respawnTimer >= 2.5);
    assert.equal(st.deathCause, 'Own Pocket Nuke');

    let respawned = false;
    for (let i = 0; i < 35; i++) {
      const tick = stepPlayerSurvival(st, 0.1);
      if (tick.justRespawned) respawned = true;
    }
    assert.equal(respawned, true);
    assert.equal(st.alive, true);
    assert.equal(st.hp, 100);
    assert.ok(st.spawnProtectionSec > 1.0);
  });
});
