import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import {
  isSurfacePointClear,
  resolveAgent2DCollisions,
  resolveOrbitalMovement,
  resolveSurfaceMovement,
  type OrbitalSphereCollider,
  type SurfaceCollisionResult,
  type SurfaceCylinderCollider,
} from './collisions';

describe('surface cylindrical collision solver', () => {
  const dome: SurfaceCylinderCollider = {
    x: 0,
    z: 0,
    radius: 4.5,
    baseY: 0,
    topY: 5.0,
    standable: false,
  };

  it('prevents walking into a biodome and slides tangentially along the wall', () => {
    const pos = new THREE.Vector3(0, 1.72, 6.0);
    const vel = new THREE.Vector3(4, 0, -6);
    const out: SurfaceCollisionResult = { collided: false, supportY: -Infinity };

    resolveSurfaceMovement(pos, vel, 0.8, -2.5, 0, 0.55, 1.8, [dome], out);

    assert.equal(out.collided, true);
    const dist = Math.hypot(pos.x, pos.z);
    assert.ok(dist >= 4.5 + 0.55 - 1e-4, `Expected dist >= 5.05, got ${dist}`);
    // Inward radial velocity should be canceled while tangential X component survives
    const nx = pos.x / dist;
    const nz = pos.z / dist;
    const radialVel = vel.x * nx + vel.z * nz;
    assert.ok(radialVel >= -1e-5, `Expected non-negative radial velocity, got ${radialVel}`);
    assert.ok(vel.x > 0, 'Expected tangential slide velocity along X');
  });

  it('prevents tunneling through a thin pillar during large single-frame moves', () => {
    const pillar: SurfaceCylinderCollider = {
      x: 0,
      z: 0,
      radius: 0.45,
      baseY: 0,
      topY: 6.0,
    };
    const pos = new THREE.Vector3(0, 1.72, 2.0);
    const vel = new THREE.Vector3(0, 0, -25);
    const out: SurfaceCollisionResult = { collided: false, supportY: -Infinity };

    // Single huge step from z=+2 to z=-2 directly across the pillar at z=0
    resolveSurfaceMovement(pos, vel, 0, -4.0, 0, 0.5, 1.8, [pillar], out);

    assert.equal(out.collided, true);
    assert.ok(pos.z > 0.9, `Player tunneled past pillar to z=${pos.z}`);
  });

  it('supports standing on top of a standable plinth when jumping above it', () => {
    const plinth: SurfaceCylinderCollider = {
      x: 0,
      z: 0,
      radius: 2.2,
      baseY: 0,
      topY: 0.72,
      standable: true,
    };
    const pos = new THREE.Vector3(0, 2.6, 2.8);
    const vel = new THREE.Vector3(0, 0, -3);
    const out: SurfaceCollisionResult = { collided: false, supportY: -Infinity };

    // Feet at y = 0.85 > topY (0.72): should step onto plinth instead of blocking
    resolveSurfaceMovement(pos, vel, 0, -1.0, 0.85, 0.55, 1.8, [plinth], out);

    assert.equal(out.collided, false);
    assert.equal(out.supportY, 0.72);
    assert.ok(pos.z < 2.0);
  });

  it('resolves overlapping corner colliders cleanly without penetrating either', () => {
    const colliders: SurfaceCylinderCollider[] = [
      { x: -1.5, z: 0, radius: 1.5, baseY: 0, topY: 4 },
      { x: 1.5, z: 0, radius: 1.5, baseY: 0, topY: 4 },
    ];
    const pos = new THREE.Vector3(0, 1.72, 2.5);
    const vel = new THREE.Vector3(0, 0, -5);
    const out: SurfaceCollisionResult = { collided: false, supportY: -Infinity };

    resolveSurfaceMovement(pos, vel, 0, -2.2, 0, 0.55, 1.8, colliders, out);

    assert.equal(out.collided, true);
    for (const c of colliders) {
      const d = Math.hypot(pos.x - c.x, pos.z - c.z);
      assert.ok(d >= c.radius + 0.55 - 1e-3, `Penetrated collider at (${c.x},${c.z}): d=${d}`);
    }
  });

  it('pushes strolling colonists outside structures and validates clear spawn points', () => {
    const agentPos = new THREE.Vector2(1.0, 1.0);
    const hit = resolveAgent2DCollisions(agentPos, 0.45, [dome]);
    assert.equal(hit, true);
    assert.ok(Math.hypot(agentPos.x, agentPos.y) >= 4.5 + 0.45 - 1e-4);
    assert.equal(isSurfacePointClear(0, 0, 0.5, [dome]), false);
    assert.equal(isSurfacePointClear(0, 10, 0.5, [dome]), true);
  });

  it('completely ignores deactivated destroyed colliders with zero radius', () => {
    const destroyedDome: SurfaceCylinderCollider = {
      x: 0,
      z: 0,
      radius: 0,
      baseY: 0,
      topY: -999,
      standable: true,
    };
    const agentPos = new THREE.Vector2(0.05, 0.05);
    assert.equal(resolveAgent2DCollisions(agentPos, 0.42, [destroyedDome]), false);
    assert.equal(agentPos.x, 0.05);
    assert.equal(agentPos.y, 0.05);
    assert.equal(isSurfacePointClear(0, 0, 0.5, [destroyedDome]), true);

    const playerPos = new THREE.Vector3(0, 1.72, 0);
    const playerVel = new THREE.Vector3(0, 0, -4);
    const out: SurfaceCollisionResult = { collided: false, supportY: -Infinity };
    resolveSurfaceMovement(playerPos, playerVel, 0, -0.2, 0, 0.52, 1.8, [destroyedDome], out);
    assert.equal(out.collided, false);
    assert.equal(out.supportY, -Infinity);
  });
});

describe('orbital 3D sphere collision solver', () => {
  it('blocks flying into the host star and deflects velocity tangentially', () => {
    const star: OrbitalSphereCollider = { x: 0, y: 0, z: 0, radius: 3.8 };
    const camPos = new THREE.Vector3(0, 0, 6.0);
    const camVel = new THREE.Vector3(5, 0, -15);

    const collided = resolveOrbitalMovement(camPos, 0.5, 0, -4.0, 0.45, [star], camVel);

    assert.equal(collided, true);
    const dist = camPos.length();
    assert.ok(dist >= 3.8 + 0.45 - 1e-4, `Clipped into star: dist=${dist}`);
    const radialVel = camVel.dot(camPos.clone().normalize());
    assert.ok(radialVel >= -1e-5, `Expected outward/zero radial velocity, got ${radialVel}`);
    assert.ok(camVel.x > 0, 'Expected tangential velocity around star to remain');
  });

  it('prevents clipping into compound multi-sphere celestial bodies', () => {
    const compound: OrbitalSphereCollider[] = [
      { x: 10, y: 0, z: 0, radius: 1.0 },
      { x: 10, y: 1.6, z: 0, radius: 0.85 },
    ];
    const camPos = new THREE.Vector3(10, 1.6, 3.0);
    const camVel = new THREE.Vector3(0, 0, -10);

    const collided = resolveOrbitalMovement(camPos, 0, 0, -3.2, 0.45, compound, camVel);

    assert.equal(collided, true);
    const distToUpper = Math.hypot(camPos.x - 10, camPos.y - 1.6, camPos.z);
    assert.ok(distToUpper >= 0.85 + 0.45 - 1e-4, `Clipped into upper sphere: ${distToUpper}`);
  });
});
