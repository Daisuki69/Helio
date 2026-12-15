import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import {
  collapseCharacterHeadBone,
  findCharacterHeadBone,
  GlbAssetManager,
  normalizeModelTransform,
} from './glbAssetManager';

describe('glbAssetManager normalization, bone collapse, and error-resilient caching', () => {
  it('computes exact meter-scale factor and ground-pivot offset with safe zero clamping', () => {
    const res = normalizeModelTransform(-0.5, 2.5, 5.0);
    assert.equal(res.scale, 2.0);
    assert.equal(res.offsetY, 1.0);

    const flat = normalizeModelTransform(1.2, 0, 3.0);
    assert.equal(flat.scale, 1.0);
    assert.equal(flat.offsetY, -1.2);
  });

  it('finds standard CC0 character head bones case-insensitively and collapses head bone cleanly', () => {
    assert.equal(findCharacterHeadBone(['Hips', 'Spine', 'mixamorigHead', 'LeftArm']), 'mixamorigHead');
    assert.equal(findCharacterHeadBone(['Root', 'DEF-head', 'Jaw']), 'DEF-head');
    assert.equal(findCharacterHeadBone(['Pelvis', 'Torso', 'WheelFL']), null);

    const root = new THREE.Group();
    const hips = new THREE.Bone();
    hips.name = 'Hips';
    const head = new THREE.Bone();
    head.name = 'Head';
    hips.add(head);
    root.add(hips);

    const collapsed = collapseCharacterHeadBone(root);
    assert.equal(collapsed, true);
    assert.ok(head.scale.x <= 0.002 && head.scale.y <= 0.002 && head.scale.z <= 0.002);

    const prop = new THREE.Group();
    assert.equal(collapseCharacterHeadBone(prop), false);
  });

  it('resolves failed GLB loads cleanly to null and caches failed URLs without throwing', async () => {
    let calls = 0;
    const manager = new GlbAssetManager({
      customLoad: async () => {
        calls += 1;
        throw new Error('404 Not Found');
      },
    });
    const first = await manager.loadTemplate('/models/missing.glb');
    const second = await manager.loadTemplate('/models/missing.glb');
    assert.equal(first, null);
    assert.equal(second, null);
    assert.equal(calls, 1);
    manager.dispose();
  });
});
