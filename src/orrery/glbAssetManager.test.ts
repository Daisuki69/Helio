import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import {
  bakeSkinnedOrStaticScene,
  collapseCharacterHeadBone,
  findCharacterHeadBone,
  GlbAssetManager,
  normalizeModelTransform,
  selectCharacterAnimationClips,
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

  it('centers and scales static GLB meshes around origin cleanly via cloneCentered', async () => {
    const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 2));
    boxMesh.position.set(3, 5, -2);
    const mockScene = new THREE.Group();
    mockScene.add(boxMesh);

    const manager = new GlbAssetManager({
      customLoad: async () =>
        ({
          scene: mockScene,
          scenes: [mockScene],
          animations: [],
          cameras: [],
          asset: {},
          parser: {},
          userData: {},
        }) as unknown as import('three/examples/jsm/loaders/GLTFLoader.js').GLTF,
    });

    const centered = await manager.cloneCentered('/models/test_sleeve.glb', 10);
    assert.ok(centered !== null);
    centered.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(centered);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bounds.getSize(size);
    bounds.getCenter(center);
    assert.ok(Math.abs(size.y - 10) < 1e-4);
    assert.ok(center.length() < 1e-4);

    const aligned = await manager.cloneWeaponAligned('/models/test_sleeve.glb', 0.8, 0);
    assert.ok(aligned !== null);
    aligned.updateMatrixWorld(true);
    const aSize = new THREE.Vector3();
    new THREE.Box3().setFromObject(aligned).getSize(aSize);
    assert.ok(aSize.z > aSize.y, 'tall gun meshes must auto-rotate along Z barrel axis');

    const inst = await manager.extractInstancedParts('/models/test_sleeve.glb', 6);
    assert.ok(inst !== null && inst.geometries.length === 1);
    const clips = selectCharacterAnimationClips([
      new THREE.AnimationClip('Man_Idle', 1, []),
      new THREE.AnimationClip('Man_Walk', 1, []),
      new THREE.AnimationClip('Man_Run', 1, []),
      new THREE.AnimationClip('Man_Death', 1, []),
    ]);
    assert.equal(clips.idle?.name, 'Man_Idle');
    assert.equal(clips.walk?.name, 'Man_Walk');
    assert.equal(clips.run?.name, 'Man_Run');
    assert.equal(clips.death?.name, 'Man_Death');

    const skinGeo = new THREE.BoxGeometry(2, 4, 12);
    const count = skinGeo.attributes.position.count;
    skinGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
    const weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) weights[i * 4] = 1;
    skinGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    const bone = new THREE.Bone();
    const skel = new THREE.Skeleton([bone]);
    const skinned = new THREE.SkinnedMesh(skinGeo, new THREE.MeshStandardMaterial());
    skinned.add(bone);
    skinned.bind(skel);
    const baked = bakeSkinnedOrStaticScene(skinned);
    const bakedBox = new THREE.Box3().setFromObject(baked);
    const bakedSize = new THREE.Vector3();
    bakedBox.getSize(bakedSize);
    assert.ok(Math.abs(bakedSize.z - 12) < 1e-3);
    assert.ok(baked.children.every((c) => !(c as THREE.SkinnedMesh).isSkinnedMesh));

    manager.dispose();
  });
});
