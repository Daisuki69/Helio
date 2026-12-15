import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createColonistCombatState,
  evaluateSurfaceHit,
  stepColonistAlertAndStatus,
  triggerColonyPanic,
} from './surfaceCombat';

describe('surface brutal combat, mortality, gore, and panic AI', () => {
  it('applies 2.6x headshot damage, pops head on lethal headshot, and ignores already-dead colonists', () => {
    const npc = createColonistCombatState(100);
    const bodyHit = evaluateSurfaceHit(npc, 25, 0.85, false, false, false);
    assert.equal(bodyHit.applied, true);
    assert.equal(bodyHit.isHeadshot, false);
    assert.equal(bodyHit.damage, 25);
    assert.equal(bodyHit.killed, false);
    assert.equal(npc.hp, 75);

    const headKill = evaluateSurfaceHit(npc, 35, 1.48, false, false, true);
    assert.equal(headKill.applied, true);
    assert.equal(headKill.isHeadshot, true);
    assert.equal(headKill.damage, 91);
    assert.equal(headKill.killed, true);
    assert.equal(headKill.dismemberedPart, 'head');
    assert.equal(npc.alive, false);
    assert.equal(npc.headLost, true);

    const corpseHit = evaluateSurfaceHit(npc, 50, 1.48, true, false, true);
    assert.equal(corpseHit.applied, false);
    assert.equal(corpseHit.killed, false);
    assert.equal(npc.alive, false);
  });

  it('keeps gun and sniper headshot corpses intact instead of vanishing them, reserving gibs for explosives and cryo', () => {
    const sniped = createColonistCombatState(100);
    const sniperHead = evaluateSurfaceHit(sniped, 125, 1.5, false, false, true);
    assert.equal(sniperHead.killed, true);
    assert.equal(sniperHead.isHeadshot, true);
    assert.equal(sniperHead.gibbed, false);
    assert.equal(sniped.gibbed, false);
    assert.equal(sniperHead.dismemberedPart, 'head');

    const blown = createColonistCombatState(100);
    const nukeHit = evaluateSurfaceHit(blown, 145, 0.9, true, false, true);
    assert.equal(nukeHit.killed, true);
    assert.equal(nukeHit.gibbed, true);
    assert.equal(blown.gibbed, true);
    assert.equal(blown.alive, false);

    const frozen = createColonistCombatState(100);
    const shatter = evaluateSurfaceHit(frozen, 38, 0.8, false, true, true);
    assert.equal(shatter.cryoShattered, true);
    assert.equal(shatter.killed, true);
    assert.equal(shatter.gibbed, true);
    assert.equal(frozen.gibbed, true);
  });

  it('triggers panic sprint away from nearby threats on living colonists and burns targets over time', () => {
    const aliveNear = createColonistCombatState(100);
    const deadNear = createColonistCombatState(100);
    deadNear.alive = false;
    deadNear.hp = 0;
    const aliveFar = createColonistCombatState(100);

    const alerted = triggerColonyPanic(
      [aliveNear, deadNear, aliveFar],
      [
        { x: 6, z: 0 },
        { x: 4, z: 0 },
        { x: 42, z: 0 },
      ],
      0,
      0,
      24,
      5.5
    );
    assert.equal(alerted, 1);
    assert.ok(aliveNear.panicTimer >= 5.0);
    assert.ok(aliveNear.panicDirX > 0.9);
    assert.equal(deadNear.panicTimer, 0);
    assert.equal(aliveFar.panicTimer, 0);

    aliveNear.burnTimer = 4.5;
    let diedFromBurn = false;
    for (let i = 0; i < 45; i++) {
      const res = stepColonistAlertAndStatus(aliveNear, 0.1);
      if (res.diedFromBurn) {
        diedFromBurn = true;
        break;
      }
    }
    assert.equal(diedFromBurn, true);
    assert.equal(aliveNear.alive, false);
  });
});
