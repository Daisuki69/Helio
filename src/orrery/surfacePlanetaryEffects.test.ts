import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addSurfaceBoreHole,
  addSurfaceEffectZone,
  clearSurfacePlanetaryEffects,
  createSurfacePlanetaryEffectsState,
  findSafeRespawnOutsideHoles,
  isWaterFrozenAt,
  packBoreHolesIntoVec4s,
  packEffectZonesIntoVec4s,
  sampleBoreHoleAt,
  samplePlungingMoonPose,
  sampleSurfaceZoneIntensity,
  spawnSurfacePlungingMoon,
  stepSurfacePlanetaryEffects,
} from './surfacePlanetaryEffects';

describe('surfacePlanetaryEffects cryo, nano-swarm, heat, bore holes, and shield-intercepted plunging moon', () => {
  it('expands cryo zones from aim point and freezes water solidly within frozen radius', () => {
    const st = createSurfacePlanetaryEffectsState();
    assert.equal(isWaterFrozenAt(st, 30, -40), false);

    addSurfaceEffectZone(st, 'cryo', 30, -40, 18, 90, 14, 0);
    assert.equal(isWaterFrozenAt(st, 30, -40), true);
    assert.equal(isWaterFrozenAt(st, 30, -72), false);

    for (let i = 0; i < 40; i++) {
      stepSurfacePlanetaryEffects(st, 0.05, 0, 0, 0);
    }
    assert.equal(isWaterFrozenAt(st, 30, -72), true);
  });

  it('spreads nano-swarm and heat zones outward and packs GPU uniforms cleanly', () => {
    const st = createSurfacePlanetaryEffectsState();
    addSurfaceEffectZone(st, 'goo', -15, 22, 16, 120, 12, 0);
    addSurfaceEffectZone(st, 'heat', 40, 10, 20, 75, 10, 0.08);

    assert.ok(sampleSurfaceZoneIntensity(st.gooZones, 0, -15, 22) > 0.9);
    assert.ok(sampleSurfaceZoneIntensity(st.heatZones, 0, 40, 10) > 0.9);

    const packed = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, w: 0 }));
    packEffectZonesIntoVec4s(st.gooZones, packed);
    assert.equal(packed[0].x, -15);
    assert.equal(packed[0].y, 22);
    assert.equal(packed[0].z, 16);
    assert.equal(packed[0].w, 1);
    assert.equal(packed[1].z, 0);

    clearSurfacePlanetaryEffects(st);
    assert.equal(sampleSurfaceZoneIntensity(st.gooZones, 0, -15, 22), 0);
  });

  it('carves deep pit and through-planet bore holes, packs hole uniforms, and finds safe respawn outside holes', () => {
    const st = createSurfacePlanetaryEffectsState();
    const shaft = addSurfaceBoreHole(st, 0, 18, 22, 'through-planet');
    assert.equal(shaft.kind, 'through-planet');
    assert.equal(shaft.depth, 420);
    assert.equal(sampleBoreHoleAt(st, 2, 18)?.id, shaft.id);
    assert.equal(sampleBoreHoleAt(st, 60, 18), null);

    const packedHoles = Array.from({ length: 6 }, () => ({ x: 0, y: 0, z: 0, w: 0 }));
    packBoreHolesIntoVec4s(st.boreHoles, packedHoles);
    assert.equal(packedHoles[0].x, 0);
    assert.equal(packedHoles[0].y, 18);
    assert.equal(packedHoles[0].z, 22);
    assert.equal(packedHoles[0].w, 2);

    const safe = findSafeRespawnOutsideHoles(st, 0, 18);
    assert.equal(sampleBoreHoleAt(st, safe.x, safe.z), null);
  });

  it('plunges rogue moon onto exact ground spot when unshielded and intercepts on shield dome when shielded', () => {
    const st = createSurfacePlanetaryEffectsState();
    const moon = spawnSurfacePlungingMoon(st, 66, -22, 0.25, 0.7, 0.3, 4.6);
    const startPose = samplePlungingMoonPose(moon);
    assert.ok(startPose.y > 300, `expected high sky start, got ${startPose.y}`);

    let impacted = false;
    for (let i = 1; i <= 110; i++) {
      const ev = stepSurfacePlanetaryEffects(st, 0.05, 0, 0, 0, false, 230);
      if (ev.impactedMoons.length > 0) {
        impacted = true;
        assert.equal(ev.impactedMoons[0].targetX, 66);
        assert.equal(ev.impactedMoons[0].targetZ, -22);
        break;
      }
    }
    assert.equal(impacted, true);

    spawnSurfacePlungingMoon(st, 10, 10, 0.25, 0.7, 0.3, 4.6);
    let blockedAtY = 0;
    for (let i = 1; i <= 110; i++) {
      const ev = stepSurfacePlanetaryEffects(st, 0.05, 0, 0, 0, true, 230);
      if (ev.shieldBlockedMoons.length > 0) {
        blockedAtY = ev.shieldBlockedMoons[0].y;
        assert.equal(ev.impactedMoons.length, 0);
        break;
      }
    }
    assert.ok(blockedAtY > 150 && blockedAtY <= 235, `expected overhead shield intercept, got ${blockedAtY}`);
  });
});
