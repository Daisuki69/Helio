import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface LoadedGlbTemplate {
  url: string;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  boundsMinY: number;
  boundsHeight: number;
  boundsSize: THREE.Vector3;
  boundsCenter: THREE.Vector3;
}

export type CharacterAnimState = 'idle' | 'walk' | 'run' | 'death';

export interface ClonedRiggedGlb {
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  animations: THREE.AnimationClip[];
  actions: Partial<Record<CharacterAnimState, THREE.AnimationAction>>;
  activeState: CharacterAnimState | null;
  play: (state: CharacterAnimState, loopOnce?: boolean) => void;
}

export interface ExtractedInstancedParts {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}

export interface GlbAssetManagerOptions {
  dracoDecoderPath?: string;
  customLoad?: (url: string) => Promise<GLTF>;
}

export function normalizeModelTransform(
  boxMinY: number,
  boxSizeY: number,
  targetHeight: number
): { scale: number; offsetY: number } {
  const safeTarget = Math.max(0.01, targetHeight);
  if (!Number.isFinite(boxSizeY) || boxSizeY <= 1e-4) {
    return { scale: 1, offsetY: Number.isFinite(boxMinY) ? -boxMinY : 0 };
  }
  const scale = safeTarget / boxSizeY;
  return {
    scale,
    offsetY: -boxMinY * scale,
  };
}

export function findCharacterHeadBone(boneNames: readonly string[]): string | null {
  for (let i = 0; i < boneNames.length; i++) {
    const name = boneNames[i];
    if (/^head$/i.test(name)) return name;
  }
  for (let i = 0; i < boneNames.length; i++) {
    const name = boneNames[i];
    if (/(?:^|[:_\-.]|mixamorig|def)head(?:$|[^a-z])/i.test(name) && !/end|top|tip/i.test(name)) {
      return name;
    }
  }
  return null;
}

export function selectCharacterAnimationClips(
  animations: readonly THREE.AnimationClip[]
): Partial<Record<CharacterAnimState, THREE.AnimationClip>> {
  const out: Partial<Record<CharacterAnimState, THREE.AnimationClip>> = {};
  const matchFirst = (patterns: RegExp[]): THREE.AnimationClip | undefined => {
    for (let p = 0; p < patterns.length; p++) {
      const rx = patterns[p];
      for (let i = 0; i < animations.length; i++) {
        if (rx.test(animations[i].name)) return animations[i];
      }
    }
    return undefined;
  };
  out.idle = matchFirst([/\bidle\b/i, /idle/i, /stand/i, /fly/i]);
  out.walk = matchFirst([/\bwalk\b/i, /walk/i, /flying/i, /fly/i, /hop/i, /gallop/i]);
  out.run = matchFirst([/\brun\b/i, /run(?!ningjump)/i, /gallop/i, /charge/i, /fast/i, /walk/i]);
  out.death = matchFirst([/\bdeath\b/i, /death/i, /die/i, /hit/i]);
  if (!out.idle && animations.length > 0) out.idle = animations[0];
  if (!out.walk && out.idle) out.walk = out.idle;
  if (!out.run && out.walk) out.run = out.walk;
  return out;
}

export function collapseCharacterHeadBone(root: THREE.Object3D): boolean {
  const bones: THREE.Bone[] = [];
  const names: string[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      bones.push(obj as THREE.Bone);
      names.push(obj.name);
    }
  });
  const targetName = findCharacterHeadBone(names);
  if (!targetName) return false;
  const bone = bones.find((b) => b.name === targetName);
  if (!bone) return false;
  bone.scale.setScalar(0.001);
  bone.updateMatrix();
  return true;
}

export function bakeSkinnedOrStaticScene(scene: THREE.Object3D): THREE.Group {
  scene.updateMatrixWorld(true);
  const out = new THREE.Group();
  const v = new THREE.Vector3();
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const isSkinned = Boolean((obj as THREE.SkinnedMesh).isSkinnedMesh);
    const srcGeo = mesh.geometry;
    const posAttr = srcGeo.getAttribute('position');
    if (!posAttr) return;
    const bakedGeo = new THREE.BufferGeometry();
    const outPos = new Float32Array(posAttr.count * 3);
    if (isSkinned) {
      const skinned = obj as THREE.SkinnedMesh;
      skinned.skeleton?.update();
      skinned.updateMatrixWorld(true);
      for (let i = 0; i < posAttr.count; i++) {
        v.fromBufferAttribute(posAttr, i);
        if (typeof skinned.applyBoneTransform === 'function') {
          skinned.applyBoneTransform(i, v);
        }
        v.applyMatrix4(skinned.matrixWorld);
        outPos[i * 3] = v.x;
        outPos[i * 3 + 1] = v.y;
        outPos[i * 3 + 2] = v.z;
      }
    } else {
      mesh.updateMatrixWorld(true);
      for (let i = 0; i < posAttr.count; i++) {
        v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
        outPos[i * 3] = v.x;
        outPos[i * 3 + 1] = v.y;
        outPos[i * 3 + 2] = v.z;
      }
    }
    bakedGeo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    const uvAttr = srcGeo.getAttribute('uv');
    if (uvAttr) bakedGeo.setAttribute('uv', uvAttr.clone());
    const colAttr = srcGeo.getAttribute('color');
    if (colAttr) bakedGeo.setAttribute('color', colAttr.clone());
    if (srcGeo.index) bakedGeo.setIndex(srcGeo.index.clone());
    bakedGeo.computeVertexNormals();
    bakedGeo.computeBoundingBox();
    bakedGeo.computeBoundingSphere();
    const srcMat = mesh.material;
    const mat = Array.isArray(srcMat) ? srcMat.map((m) => m.clone()) : srcMat.clone();
    const staticMesh = new THREE.Mesh(bakedGeo, mat);
    out.add(staticMesh);
  });
  return out;
}

export class GlbAssetManager {
  private loader: GLTFLoader | null = null;
  private dracoLoader: DRACOLoader | null = null;
  private readonly dracoPath: string;
  private readonly customLoad?: (url: string) => Promise<GLTF>;
  private readonly cache = new Map<string, LoadedGlbTemplate | null>();
  private readonly inflight = new Map<string, Promise<LoadedGlbTemplate | null>>();
  private disposed = false;

  constructor(options: GlbAssetManagerOptions = {}) {
    this.dracoPath = options.dracoDecoderPath ?? '/draco/';
    this.customLoad = options.customLoad;
  }

  private ensureLoader(): GLTFLoader {
    if (this.loader) return this.loader;
    const loader = new GLTFLoader();
    if (typeof Worker !== 'undefined') {
      const draco = new DRACOLoader();
      draco.setDecoderPath(this.dracoPath);
      loader.setDRACOLoader(draco);
      this.dracoLoader = draco;
    }
    loader.setMeshoptDecoder(MeshoptDecoder);
    this.loader = loader;
    return loader;
  }

  public async loadTemplate(url: string): Promise<LoadedGlbTemplate | null> {
    if (this.cache.has(url)) {
      return this.cache.get(url) ?? null;
    }
    const existing = this.inflight.get(url);
    if (existing) return existing;

    const promise = (async (): Promise<LoadedGlbTemplate | null> => {
      try {
        const gltf = this.customLoad
          ? await this.customLoad(url)
          : await this.ensureLoader().loadAsync(url);
        const scene = gltf.scene;
        scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(scene);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const template: LoadedGlbTemplate = {
          url,
          scene,
          animations: gltf.animations ?? [],
          boundsMinY: Number.isFinite(box.min.y) ? box.min.y : 0,
          boundsHeight: Number.isFinite(size.y) ? size.y : 1,
          boundsSize: size,
          boundsCenter: center,
        };
        if (this.disposed) {
          this.disposeObjectResources(scene);
          return null;
        }
        this.cache.set(url, template);
        return template;
      } catch {
        if (!this.disposed) {
          this.cache.set(url, null);
        }
        return null;
      } finally {
        this.inflight.delete(url);
      }
    })();

    this.inflight.set(url, promise);
    return promise;
  }

  public async cloneStatic(url: string, targetHeight: number): Promise<THREE.Group | null> {
    const tpl = await this.loadTemplate(url);
    if (!tpl) return null;
    const root = new THREE.Group();
    const cloned = tpl.scene.clone(true);
    const norm = normalizeModelTransform(tpl.boundsMinY, tpl.boundsHeight, targetHeight);
    cloned.scale.setScalar(norm.scale);
    cloned.position.y = norm.offsetY;
    root.add(cloned);
    return root;
  }

  public async cloneCentered(
    url: string,
    targetMaxDim: number,
    rotEuler?: THREE.Euler
  ): Promise<THREE.Group | null> {
    const tpl = await this.loadTemplate(url);
    if (!tpl) return null;
    const root = new THREE.Group();
    const pivot = new THREE.Group();
    const cloned = tpl.scene.clone(true);
    const maxDim = Math.max(1e-4, tpl.boundsSize.x, tpl.boundsSize.y, tpl.boundsSize.z);
    const scale = Math.max(0.01, targetMaxDim) / maxDim;
    cloned.scale.setScalar(scale);
    cloned.position.set(
      -tpl.boundsCenter.x * scale,
      -tpl.boundsCenter.y * scale,
      -tpl.boundsCenter.z * scale
    );
    pivot.add(cloned);
    if (rotEuler) {
      pivot.rotation.copy(rotEuler);
    }
    root.add(pivot);
    return root;
  }

  public async cloneStaticWithFootprint(
    url: string,
    targetHeight: number,
    targetWidth?: number,
    targetDepth?: number
  ): Promise<THREE.Group | null> {
    const tpl = await this.loadTemplate(url);
    if (!tpl) return null;
    const root = new THREE.Group();
    const cloned = tpl.scene.clone(true);
    const norm = normalizeModelTransform(tpl.boundsMinY, tpl.boundsHeight, targetHeight);
    const sx =
      targetWidth && tpl.boundsSize.x > 1e-4 ? targetWidth / tpl.boundsSize.x : norm.scale;
    const sz =
      targetDepth && tpl.boundsSize.z > 1e-4 ? targetDepth / tpl.boundsSize.z : norm.scale;
    cloned.scale.set(sx, norm.scale, sz);
    cloned.position.set(
      -tpl.boundsCenter.x * sx,
      norm.offsetY,
      -tpl.boundsCenter.z * sz
    );
    root.add(cloned);
    return root;
  }

  public async cloneWeaponAligned(
    url: string,
    targetLength: number,
    yawOffsetRad = Math.PI
  ): Promise<THREE.Group | null> {
    const tpl = await this.loadTemplate(url);
    if (!tpl) return null;
    const root = new THREE.Group();
    const pivot = new THREE.Group();
    let hasSkinned = false;
    tpl.scene.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) hasSkinned = true;
    });
    const cloned = hasSkinned ? bakeSkinnedOrStaticScene(tpl.scene) : tpl.scene.clone(true);
    let sx = tpl.boundsSize.x;
    let sy = tpl.boundsSize.y;
    let sz = tpl.boundsSize.z;
    let cx = tpl.boundsCenter.x;
    let cy = tpl.boundsCenter.y;
    let cz = tpl.boundsCenter.z;
    if (hasSkinned) {
      cloned.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(cloned);
      const szVec = new THREE.Vector3();
      const ctVec = new THREE.Vector3();
      box.getSize(szVec);
      box.getCenter(ctVec);
      sx = szVec.x;
      sy = szVec.y;
      sz = szVec.z;
      cx = ctVec.x;
      cy = ctVec.y;
      cz = ctVec.z;
    }
    const maxDim = Math.max(1e-4, sx, sy, sz);
    const scale = Math.max(0.05, targetLength) / maxDim;
    cloned.scale.setScalar(scale);
    cloned.position.set(-cx * scale, -cy * scale, -cz * scale);
    pivot.add(cloned);
    if (sy > sz * 1.45 && sy >= sx) {
      pivot.rotation.x = -Math.PI * 0.5;
    } else if (sx > sz * 1.45 && sx >= sy) {
      pivot.rotation.y = Math.PI * 0.5;
    }
    const outer = new THREE.Group();
    outer.add(pivot);
    outer.rotation.y = yawOffsetRad;
    root.add(outer);
    return root;
  }

  public async extractInstancedParts(
    url: string,
    targetHeight: number,
    maxParts = 4
  ): Promise<ExtractedInstancedParts | null> {
    const tpl = await this.loadTemplate(url);
    if (!tpl) return null;
    const norm = normalizeModelTransform(tpl.boundsMinY, tpl.boundsHeight, targetHeight);
    tpl.scene.updateMatrixWorld(true);
    const normMat = new THREE.Matrix4().compose(
      new THREE.Vector3(-tpl.boundsCenter.x * norm.scale, norm.offsetY, -tpl.boundsCenter.z * norm.scale),
      new THREE.Quaternion(),
      new THREE.Vector3(norm.scale, norm.scale, norm.scale)
    );
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    tpl.scene.traverse((obj) => {
      if (geometries.length >= maxParts) return;
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const geo = mesh.geometry.clone();
      geo.applyMatrix4(mesh.matrixWorld);
      geo.applyMatrix4(normMat);
      geo.computeBoundingSphere();
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!mat) {
        geo.dispose();
        return;
      }
      geometries.push(geo);
      materials.push(mat);
    });
    if (geometries.length === 0) return null;
    return { geometries, materials };
  }

  public async cloneRigged(url: string, targetHeight: number): Promise<ClonedRiggedGlb | null> {
    const tpl = await this.loadTemplate(url);
    if (!tpl) return null;
    const root = new THREE.Group();
    const model = SkeletonUtils.clone(tpl.scene);
    const norm = normalizeModelTransform(tpl.boundsMinY, tpl.boundsHeight, targetHeight);
    model.scale.setScalar(norm.scale);
    model.position.set(
      -tpl.boundsCenter.x * norm.scale,
      norm.offsetY,
      -tpl.boundsCenter.z * norm.scale
    );
    root.add(model);
    const mixer = tpl.animations.length > 0 ? new THREE.AnimationMixer(model) : null;
    const actions: Partial<Record<CharacterAnimState, THREE.AnimationAction>> = {};
    if (mixer) {
      const clips = selectCharacterAnimationClips(tpl.animations);
      for (const state of ['idle', 'walk', 'run', 'death'] as const) {
        const clip = clips[state];
        if (clip) {
          actions[state] = mixer.clipAction(clip);
        }
      }
    }
    const handle: ClonedRiggedGlb = {
      root,
      model,
      mixer,
      animations: tpl.animations,
      actions,
      activeState: null,
      play(state: CharacterAnimState, loopOnce = false) {
        if (handle.activeState === state) return;
        const next = handle.actions[state];
        if (!next) return;
        const prev = handle.activeState ? handle.actions[handle.activeState] : undefined;
        next.reset();
        if (loopOnce) {
          next.setLoop(THREE.LoopOnce, 1);
          next.clampWhenFinished = true;
        } else {
          next.setLoop(THREE.LoopRepeat, Infinity);
          next.clampWhenFinished = false;
        }
        next.fadeIn(0.16);
        next.play();
        if (prev && prev !== next) {
          prev.fadeOut(0.16);
        }
        handle.activeState = state;
      },
    };
    if (handle.actions.idle) {
      handle.play('idle');
    }
    return handle;
  }

  private disposeObjectResources(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i] as unknown as Record<string, unknown>;
          for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'bumpMap']) {
            const tex = m[key] as THREE.Texture | undefined;
            if (tex && typeof tex.dispose === 'function') tex.dispose();
          }
          mats[i].dispose();
        }
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    for (const tpl of this.cache.values()) {
      if (!tpl) continue;
      this.disposeObjectResources(tpl.scene);
    }
    this.cache.clear();
    this.inflight.clear();
    this.dracoLoader?.dispose();
    this.dracoLoader = null;
    this.loader = null;
  }
}

export const sharedGlbAssetManager = new GlbAssetManager();
