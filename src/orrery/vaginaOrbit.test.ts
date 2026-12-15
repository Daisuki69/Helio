import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import {
  VAGINA_MOON_CLEARANCE_PROFILE,
  VaginaOrbitSimulator,
  type VaginaMoonPose,
} from './vaginaOrbit';

describe('VaginaOrbitSimulator coaxial non-clipping docking and engulfment', () => {
  it('stays strictly coaxial during descent, deep engulfment, and withdrawal without shaft clipping', () => {
    const sim = new VaginaOrbitSimulator(1);
    const pose: VaginaMoonPose = {
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      stretchAmount: 0,
      thrustPulse: 0,
      engulfmentFactor: 0,
      isClimaxWindow: false,
    };

    let maxEngulfment = 0;
    let minEngulfment = 1;
    let sawClimax = false;
    let maxOverlapRadial = 0;
    let minY = Infinity;

    for (let i = 0; i <= 240; i++) {
      const day = (i / 240) * 10.6;
      sim.evaluateAt(day, pose);
      const radial = Math.hypot(pose.position.x, pose.position.z);
      if (pose.position.y < minY) minY = pose.position.y;
      if (pose.position.y < 2.54) {
        if (radial > maxOverlapRadial) maxOverlapRadial = radial;
        assert.ok(
          radial <= 0.08,
          `lateral offset ${radial.toFixed(3)} exceeded 0.08 while overlapping tip at y=${pose.position.y.toFixed(3)} (day=${day.toFixed(2)})`
        );
      }
      if (typeof pose.rimClearance === 'number' && pose.rimClearance < -0.08) {
        assert.ok(
          pose.engulfmentFactor >= 0.95,
          `expected full engulfment when rimClearance=${pose.rimClearance.toFixed(3)} < -0.08, got ${pose.engulfmentFactor.toFixed(3)}`
        );
      }
      if (typeof pose.rimClearance === 'number' && pose.rimClearance > 0.15) {
        assert.ok(
          pose.engulfmentFactor <= 0.2,
          `expected low engulfment before rim reaches tip (rimClearance=${pose.rimClearance.toFixed(3)}), got ${pose.engulfmentFactor.toFixed(3)}`
        );
      }
      if (pose.engulfmentFactor > maxEngulfment) maxEngulfment = pose.engulfmentFactor;
      if (pose.engulfmentFactor < minEngulfment) minEngulfment = pose.engulfmentFactor;
      if (pose.isClimaxWindow) sawClimax = true;
    }

    assert.ok(maxEngulfment >= 0.85, `expected deep engulfment >= 0.85, got ${maxEngulfment}`);
    assert.ok(minEngulfment <= 0.01, `expected clean separation at apoapsis, got ${minEngulfment}`);
    assert.equal(sawClimax, true, 'expected climax window during upward withdrawal');
    assert.ok(maxOverlapRadial <= 0.08);

    const dickRadius = 50.0;
    const dickCollarOuterR = dickRadius * 0.522;
    const dickTipApexY = dickRadius * 1.43;
    const vaginaR = 33.0;
    const orbitScale = 52.08;
    const minWorldCenterY = minY * orbitScale;
    const innerOpeningRadius = vaginaR * VAGINA_MOON_CLEARANCE_PROFILE.openingInnerRadiusRatio;
    const cavityBackWorldY =
      minWorldCenterY + vaginaR * VAGINA_MOON_CLEARANCE_PROFILE.cavityDepthRatio;

    assert.ok(
      innerOpeningRadius > dickCollarOuterR + 1.5,
      `Vagina Moon opening inner radius ${innerOpeningRadius.toFixed(2)} must clear Dick Planet collar ${dickCollarOuterR.toFixed(2)}`
    );
    assert.ok(
      cavityBackWorldY > dickTipApexY + 4.0,
      `Vagina Moon cavity depth ceiling ${cavityBackWorldY.toFixed(2)} must clear Dick Planet tip apex ${dickTipApexY.toFixed(2)}`
    );
  });
});
