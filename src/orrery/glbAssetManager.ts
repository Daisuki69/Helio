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
}

export interface ClonedRiggedGlb {
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  animations: THREE.AnimationClip[];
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
        box.getSize(size);
        const template: LoadedGlbTemplate = {
          url,
          scene,
          animations: gltf.animations ?? [],
          boundsMinY: Number.isFinite(box.min.y) ? box.min.y : 0,
          boundsHeight: Number.isFinite(size.y) ? size.y : 1,
          boundsSize: size,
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

  public async cloneRigged(url: string, targetHeight: number): Promise<ClonedRiggedGlb | null> {
    const tpl = await this.loadTemplate(url);
    if (!tpl) return null;
    const root = new THREE.Group();
    const model = SkeletonUtils.clone(tpl.scene);
    const norm = normalizeModelTransform(tpl.boundsMinY, tpl.boundsHeight, targetHeight);
    model.scale.setScalar(norm.scale);
    model.position.y = norm.offsetY;
    root.add(model);
    const mixer = tpl.animations.length > 0 ? new THREE.AnimationMixer(model) : null;
    return {
      root,
      model,
      mixer,
      animations: tpl.animations,
    };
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
