import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ORBITAL_WEAPONS, SURFACE_WEAPONS } from './weaponsAndRagdoll';
import {
  createViewmodelKinematicsState,
  equipViewmodelWeapon,
  getViewmodelProfile,
  stepViewmodelKinematics,
  triggerViewmodelFire,
  type AnyActiveWeaponId,
} from './weaponViewmodelLogic';

describe('first-person weapon viewmodel kinematics', () => {
  it('defines a unique archetype & recoil profile for all 16 orbital and 20 surface weapons', () => {
    const allIds: AnyActiveWeaponId[] = [
      ...ORBITAL_WEAPONS.map((w) => w.id),
      ...SURFACE_WEAPONS.map((w) => w.id as AnyActiveWeaponId),
    ];
    assert.equal(allIds.length, 36);
    const archetypes = new Set<string>();
    for (const id of allIds) {
      const profile = getViewmodelProfile(id);
      assert.ok(profile, `missing profile for ${id}`);
      assert.match(profile.accentHex, /^#[0-9A-Fa-f]{6}$/);
      archetypes.add(profile.archetype);
    }
    assert.equal(archetypes.size, 36, 'every weapon should have a distinct 3D silhouette archetype');
  });

  it('hides cleanly when unarmed and smoothly raises into view when equipping a weapon', () => {
    const state = createViewmodelKinematicsState();
    const hiddenPose = stepViewmodelKinematics(state, {
      dt: 0.016,
      moveSpeed: 0,
      isGrounded: true,
      yawDelta: 0,
      pitchDelta: 0,
      cursorNdcX: 0,
      cursorNdcY: 0,
    });
    assert.equal(hiddenPose.visible, false);

    equipViewmodelWeapon(state, 'scatter-shot');
    const firstFrame = stepViewmodelKinematics(state, {
      dt: 0.016,
      moveSpeed: 0,
      isGrounded: true,
      yawDelta: 0,
      pitchDelta: 0,
      cursorNdcX: 0,
      cursorNdcY: 0,
    });
    assert.equal(firstFrame.visible, true);

    let settled = firstFrame;
    for (let i = 0; i < 40; i++) {
      settled = stepViewmodelKinematics(state, {
        dt: 0.016,
        moveSpeed: 0,
        isGrounded: true,
        yawDelta: 0,
        pitchDelta: 0,
        cursorNdcX: 0,
        cursorNdcY: 0,
      });
    }
    assert.ok(settled.posY > firstFrame.posY, 'weapon should raise upward from stowed pose');
    assert.ok(state.equipProgress > 0.99);
  });

  it('applies recoil kickback, muzzle flash, barrel spin, and smooth spring recovery on fire', () => {
    const state = createViewmodelKinematicsState();
    equipViewmodelWeapon(state, 'bounce-cannon');
    for (let i = 0; i < 30; i++) {
      stepViewmodelKinematics(state, {
        dt: 0.016,
        moveSpeed: 0,
        isGrounded: false,
        yawDelta: 0,
        pitchDelta: 0,
        cursorNdcX: 0,
        cursorNdcY: 0,
      });
    }
    const preFireZ = state.recoilZ;
    triggerViewmodelFire(state);
    assert.ok(state.recoilZ > preFireZ, 'firing should kick weapon backward');
    assert.equal(state.muzzleFlash, 1);
    assert.ok(state.spinSpeed > 15, 'gatling barrels should spin up rapidly when firing');

    const immediatePose = stepViewmodelKinematics(state, {
      dt: 0.016,
      moveSpeed: 0,
      isGrounded: false,
      yawDelta: 0,
      pitchDelta: 0,
      cursorNdcX: 0,
      cursorNdcY: 0,
    });
    assert.ok(immediatePose.muzzleFlashScale > 0.5);

    for (let i = 0; i < 35; i++) {
      stepViewmodelKinematics(state, {
        dt: 0.016,
        moveSpeed: 0,
        isGrounded: false,
        yawDelta: 0,
        pitchDelta: 0,
        cursorNdcX: 0,
        cursorNdcY: 0,
      });
    }
    assert.ok(state.recoilZ < 0.005, 'recoil should recover back to rest');
    assert.equal(state.muzzleFlash, 0, 'muzzle flash should extinguish cleanly');
  });

  it('tracks cursor aim offset smoothly and adds walk bob when moving', () => {
    const state = createViewmodelKinematicsState();
    equipViewmodelWeapon(state, 'pulse-blaster');
    let pose = stepViewmodelKinematics(state, {
      dt: 0.016,
      moveSpeed: 6,
      isGrounded: true,
      yawDelta: 0.02,
      pitchDelta: 0,
      cursorNdcX: 0.6,
      cursorNdcY: 0.4,
    });
    for (let i = 0; i < 25; i++) {
      pose = stepViewmodelKinematics(state, {
        dt: 0.016,
        moveSpeed: 6,
        isGrounded: true,
        yawDelta: 0,
        pitchDelta: 0,
        cursorNdcX: 0.6,
        cursorNdcY: 0.4,
      });
    }
    assert.ok(state.aimYawOffset < -0.05, 'gun should pivot right toward positive cursorNdcX');
    assert.ok(state.aimPitchOffset > 0.03, 'gun should pitch up toward positive cursorNdcY');
    assert.ok(state.bobAmount > 0.6, 'walk bob should engage during grounded movement');
    assert.ok(Number.isFinite(pose.posX) && Number.isFinite(pose.posY));
  });

  it('uses damped harmonic spring dynamics with physical kickback velocity on heavy fire', () => {
    const state = createViewmodelKinematicsState();
    equipViewmodelWeapon(state, 'scatter-shot');
    for (let i = 0; i < 30; i++) {
      stepViewmodelKinematics(state, {
        dt: 0.016,
        moveSpeed: 0,
        isGrounded: true,
        yawDelta: 0,
        pitchDelta: 0,
        cursorNdcX: 0,
        cursorNdcY: 0,
      });
    }

    triggerViewmodelFire(state);
    assert.ok(state.recoilZVel > 0.1, 'firing imparts physical kickback spring velocity');
    assert.ok(state.recoilPitchVel > 0.2, 'firing imparts upward muzzle climb velocity');

    // Immediately after 1 frame, velocity pushes displacement slightly deeper before spring pulls back
    const afterOne = state.recoilZ;
    stepViewmodelKinematics(state, {
      dt: 0.016,
      moveSpeed: 0,
      isGrounded: true,
      yawDelta: 0,
      pitchDelta: 0,
      cursorNdcX: 0,
      cursorNdcY: 0,
    });
    assert.ok(state.recoilZ > afterOne * 0.9, 'spring momentum carries kick smoothly');

    for (let i = 0; i < 45; i++) {
      stepViewmodelKinematics(state, {
        dt: 0.016,
        moveSpeed: 0,
        isGrounded: true,
        yawDelta: 0,
        pitchDelta: 0,
        cursorNdcX: 0,
        cursorNdcY: 0,
      });
    }
    assert.ok(Math.abs(state.recoilZ) < 0.002 && Math.abs(state.recoilZVel) < 0.02);
    assert.ok(Math.abs(state.recoilPitch) < 0.003);
  });
});
