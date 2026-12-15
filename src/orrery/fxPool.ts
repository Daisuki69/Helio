import * as THREE from 'three';
import { createSharedOrbitalModelKit } from './orbitalWeaponModels';
import { createBlackHoleLensingMaterial } from './shaders';

/**
 * Reusable zero-allocation object pool for Three.js FX objects & pre-compiled materials.
 * Pre-warms slots at initialization and recycles them on expiry instead of allocating
 * and disposing geometries/materials/meshes per shot.
 */
export class FxPool<T> {
  private readonly free: T[] = [];
  private readonly all: T[] = [];
  private readonly factory: () => T;
  private readonly onAcquire?: (item: T) => void;
  private readonly onRelease?: (item: T) => void;
  private readonly onDispose?: (item: T) => void;

  constructor(
    factory: () => T,
    prewarmCount: number,
    opts?: {
      onAcquire?: (item: T) => void;
      onRelease?: (item: T) => void;
      onDispose?: (item: T) => void;
    }
  ) {
    this.factory = factory;
    this.onAcquire = opts?.onAcquire;
    this.onRelease = opts?.onRelease;
    this.onDispose = opts?.onDispose;

    for (let i = 0; i < prewarmCount; i++) {
      const item = this.factory();
      this.all.push(item);
      this.onRelease?.(item);
      this.free.push(item);
    }
  }

  public acquire(): T {
    const item = this.free.length > 0 ? this.free.pop()! : this.createTracked();
    this.onAcquire?.(item);
    return item;
  }

  public release(item: T): void {
    this.onRelease?.(item);
    this.free.push(item);
  }

  public get totalCount(): number {
    return this.all.length;
  }

  public get freeCount(): number {
    return this.free.length;
  }

  public disposeAll(): void {
    for (let i = 0; i < this.all.length; i++) {
      this.onDispose?.(this.all[i]);
    }
    this.all.length = 0;
    this.free.length = 0;
  }

  private createTracked(): T {
    const item = this.factory();
    this.all.push(item);
    return item;
  }
}

export const MAX_ORBITAL_EJECTA_COUNT = 28;

export interface PooledOrbitalBeam {
  kind: 'beam';
  mesh: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  sheathMat: THREE.MeshBasicMaterial;
  origin: THREE.Vector3;
  endPoint: THREE.Vector3;
  elapsed: number;
  duration: number;
}

export type OrbitalProjectileWeaponId =
  | 'railgun'
  | 'meteor-barrage'
  | 'moon-throw'
  | 'mirv-carrier'
  | 'mirv-nukes'
  | 'nova-bomb';

export interface PooledOrbitalProjectile {
  kind: 'projectile';
  weaponId: OrbitalProjectileWeaponId;
  mesh: THREE.Group;
  innerMesh?: THREE.Mesh;
  trailMesh?: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  hitRadius: number;
  damage: number;
  impulseStrength: number;
  splashRadius: number;
  accentHex: string;
  piercing: boolean;
  hitIds: Set<string>;
  homingSpeed: number;
  gravityCurved: boolean;
  mirvSplitTimer: number;
  railgunCharge: number;
  teleportedCooldown: number;
}

export interface PooledEjectaBurst {
  instanced: THREE.InstancedMesh;
  material: THREE.MeshBasicMaterial;
  count: number;
  pos: Float32Array;
  vel: Float32Array;
  scales: Float32Array;
  age: number;
  duration: number;
}

export interface PooledOrbitalShockwave {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  flashMesh: THREE.Mesh;
  flashMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  elapsed: number;
  duration: number;
  startRadius: number;
  maxRadius: number;
  isSphericalSurface: boolean;
}

export const TIDAL_STREAM_COUNT = 36;

export interface PooledOrbitalBlackHole {
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  outerRingMesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  lensingMesh: THREE.Mesh;
  lensingMat: THREE.ShaderMaterial;
  tidalPoints: THREE.Points;
  tidalMat: THREE.PointsMaterial;
  tidalPos: Float32Array;
  tidalPhase: Float32Array;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  duration: number;
  eventHorizon: number;
  pullRange: number;
  pullStrength: number;
  dps: number;
  isWhiteHole: boolean;
}

export interface PooledBurrowBeacon {
  mesh: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  ringMesh: THREE.Mesh;
  planetId: string;
  localDir: THREE.Vector3;
  elapsed: number;
  duration: number;
  nextPulseIdx: number;
  damage: number;
  accentHex: string;
}

export interface PooledSuperlaser {
  group: THREE.Group;
  tributaries: THREE.Mesh[];
  coreMesh: THREE.Mesh;
  lensMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  tribMat: THREE.MeshBasicMaterial;
  origin: THREE.Vector3;
  focalPoint: THREE.Vector3;
  endPoint: THREE.Vector3;
  targetPlanetId: string | null;
  elapsed: number;
  duration: number;
  damageApplied: boolean;
  damage: number;
  accentHex: string;
}

export interface PooledMushroomDome {
  group: THREE.Group;
  capMesh: THREE.Mesh;
  stemMesh: THREE.Mesh;
  capMat: THREE.MeshBasicMaterial;
  stemMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  baseScale: number;
  elapsed: number;
  duration: number;
}

export interface PooledThermalCone {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  elapsed: number;
  duration: number;
}

export interface PooledSurfaceBolt {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  impulse: number;
  splashRadius: number;
}

export interface PooledSurfaceRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
  maxOpacity: number;
}

export interface PooledSurfaceBeam {
  mesh: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  sheathMat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
}

export interface PooledSurfaceVortexOrb {
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  duration: number;
  radius: number;
  impulse: number;
}

export interface PooledSurfaceAntiGravField {
  mesh: THREE.Group;
  domeMesh: THREE.Mesh;
  domeMat: THREE.MeshBasicMaterial;
  ringMesh: THREE.Mesh;
  pos: THREE.Vector3;
  age: number;
  duration: number;
  radius: number;
}

export interface PooledSurfaceSkyMeteor {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  radius: number;
  impulse: number;
}

export interface PooledSurfaceDisc {
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  bouncesLeft: number;
  radius: number;
  age: number;
  maxAge: number;
  impulse: number;
  splashRadius: number;
  hitCooldown: number;
}

export interface PooledSurfaceArcBolt {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  positions: Float32Array;
  age: number;
  duration: number;
}

export interface PooledSurfaceMiniNuke {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  blastRadius: number;
  impulse: number;
}

export const MAX_BLOOD_BURST_DROPLETS = 18;

export interface PooledSurfaceMushroom {
  group: THREE.Group;
  capMesh: THREE.Mesh;
  stemMesh: THREE.Mesh;
  capMat: THREE.MeshBasicMaterial;
  stemMat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  baseScale: number;
}

export interface PooledBloodBurst {
  instanced: THREE.InstancedMesh;
  material: THREE.MeshBasicMaterial;
  count: number;
  pos: Float32Array;
  vel: Float32Array;
  scales: Float32Array;
  age: number;
  duration: number;
}

export interface PooledBloodPool {
  x: number;
  y: number;
  z: number;
  rotY: number;
  age: number;
  targetScale: number;
  colorHex: number;
}

export interface PooledSurfaceDebris {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
  colorHex: number;
  age: number;
  maxAge: number;
  settled: boolean;
}

export interface PooledFlamePuff {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
  jetTint: boolean;
}

export interface PooledStickyC4 {
  group: THREE.Group;
  ledMat: THREE.MeshBasicMaterial;
  x: number;
  y: number;
  z: number;
  attachedNpcIdx: number;
  age: number;
}

export interface OrbitalPoolGeometries {
  beamCoreGeo: THREE.BufferGeometry;
  beamSheathGeo: THREE.BufferGeometry;
  boltGeo: THREE.BufferGeometry;
  missileGeo: THREE.BufferGeometry;
  slugGeo: THREE.BufferGeometry;
  meteorGeo: THREE.BufferGeometry;
  warheadCoreGeo: THREE.BufferGeometry;
  warheadRingGeo: THREE.BufferGeometry;
  vortexCoreGeo: THREE.BufferGeometry;
  vortexRingGeo: THREE.BufferGeometry;
  vortexOuterGeo: THREE.BufferGeometry;
  shockSphereGeo: THREE.BufferGeometry;
  flashSphereGeo: THREE.BufferGeometry;
  shardGeo: THREE.BufferGeometry;
}

export interface SurfacePoolGeometries {
  boltGeo: THREE.BufferGeometry;
  ringGeo: THREE.BufferGeometry;
  beamCoreGeo: THREE.BufferGeometry;
  beamSheathGeo: THREE.BufferGeometry;
  vortexCoreGeo: THREE.BufferGeometry;
  vortexRingGeo: THREE.BufferGeometry;
  antiGravDomeGeo: THREE.BufferGeometry;
  meteorRockGeo: THREE.BufferGeometry;
  meteorGlowGeo: THREE.BufferGeometry;
}

function hideObject(obj: THREE.Object3D): void {
  obj.visible = false;
  obj.parent?.remove(obj);
}

function disposeGroupMaterials(group: THREE.Object3D): void {
  group.parent?.remove(group);
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mat = obj.material;
      if (Array.isArray(mat)) {
        for (let i = 0; i < mat.length; i++) mat[i].dispose();
      } else {
        mat.dispose();
      }
    }
  });
}

export function createOrbitalFxPools(geos: OrbitalPoolGeometries) {
  const models = createSharedOrbitalModelKit();
  const meteorTrailMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bhCoreMat = new THREE.MeshBasicMaterial({ color: 0x05020a });
  const whCoreMat = new THREE.MeshBasicMaterial({ color: 0xfffef0 });
  const bhRingMat = new THREE.MeshBasicMaterial({
    color: 0xc084fc,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bhOuterRingMat = new THREE.MeshBasicMaterial({
    color: 0x7e22ce,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const whRingMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const trailConeGeo = new THREE.ConeGeometry(0.95, 7.5, 8, 1, true);
  trailConeGeo.translate(0, -4.2, 0);
  const mushroomCapGeo = new THREE.SphereGeometry(1, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const mushroomStemGeo = new THREE.CylinderGeometry(0.22, 0.42, 1.35, 12, 1, true);
  mushroomStemGeo.translate(0, 0.68, 0);
  const thermalConeGeo = new THREE.ConeGeometry(1, 1, 18, 1, true);
  thermalConeGeo.translate(0, -0.5, 0);
  thermalConeGeo.rotateX(Math.PI);

  const beams = new FxPool<PooledOrbitalBeam>(
    () => {
      const mesh = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xfff7cc,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sheathMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      mesh.add(
        new THREE.Mesh(geos.beamCoreGeo, coreMat),
        new THREE.Mesh(geos.beamSheathGeo, sheathMat)
      );
      return {
        kind: 'beam',
        mesh,
        coreMat,
        sheathMat,
        origin: new THREE.Vector3(),
        endPoint: new THREE.Vector3(),
        elapsed: 0,
        duration: 0.19,
      };
    },
    4,
    {
      onAcquire: (b) => {
        b.mesh.visible = true;
        b.elapsed = 0;
      },
      onRelease: (b) => hideObject(b.mesh),
      onDispose: (b) => {
        b.mesh.parent?.remove(b.mesh);
        b.coreMat.dispose();
        b.sheathMat.dispose();
      },
    }
  );

  const makeProjPool = (
    weaponId: OrbitalProjectileWeaponId,
    prewarm: number,
    buildMesh: () => { mesh: THREE.Group; innerMesh?: THREE.Mesh; trailMesh?: THREE.Mesh }
  ) =>
    new FxPool<PooledOrbitalProjectile>(
      () => {
        const { mesh, innerMesh, trailMesh } = buildMesh();
        return {
          kind: 'projectile',
          weaponId,
          mesh,
          innerMesh,
          trailMesh,
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          age: 0,
          maxAge: 2.5,
          hitRadius: 7.5,
          damage: 0,
          impulseStrength: 0,
          splashRadius: 0,
          accentHex: '#ffffff',
          piercing: false,
          hitIds: new Set<string>(),
          homingSpeed: 0,
          gravityCurved: false,
          mirvSplitTimer: 0,
          railgunCharge: 0,
          teleportedCooldown: 0,
        };
      },
      prewarm,
      {
        onAcquire: (p) => {
          p.mesh.visible = true;
          p.mesh.rotation.set(0, 0, 0);
          p.mesh.quaternion.identity();
          p.mesh.scale.setScalar(1);
          p.age = 0;
          p.piercing = false;
          p.homingSpeed = 0;
          p.splashRadius = 0;
          p.gravityCurved = false;
          p.mirvSplitTimer = 0;
          p.railgunCharge = 0;
          p.teleportedCooldown = 0;
          p.hitIds.clear();
          if (p.trailMesh) p.trailMesh.visible = true;
        },
        onRelease: (p) => hideObject(p.mesh),
        onDispose: (p) => p.mesh.parent?.remove(p.mesh),
      }
    );

  const projectiles: Record<OrbitalProjectileWeaponId, FxPool<PooledOrbitalProjectile>> = {
    railgun: makeProjPool('railgun', 4, () => models.buildRailgunSabot()),
    'meteor-barrage': makeProjPool('meteor-barrage', 14, () => {
      const mesh = new THREE.Group();
      const rock = new THREE.Mesh(models.volcanicAsteroidGeo, models.matAsteroidVertex);
      const trail = new THREE.Mesh(trailConeGeo, meteorTrailMat);
      trail.scale.setScalar(0.95);
      mesh.add(rock, trail);
      return { mesh, innerMesh: rock, trailMesh: trail };
    }),
    'moon-throw': makeProjPool('moon-throw', 3, () => {
      const mesh = new THREE.Group();
      const moon = new THREE.Mesh(models.crateredMoonGeo, models.matMoonVertex);
      const trail = new THREE.Mesh(trailConeGeo, meteorTrailMat);
      trail.scale.set(1.5, 2.3, 1.5);
      mesh.add(moon, trail);
      return { mesh, innerMesh: moon, trailMesh: trail };
    }),
    'mirv-carrier': makeProjPool('mirv-carrier', 4, () => models.buildMirvCarrier()),
    'mirv-nukes': makeProjPool('mirv-nukes', 16, () => models.buildNukeWarhead()),
    'nova-bomb': makeProjPool('nova-bomb', 4, () => models.buildCoreBurrower()),
  };

  const _initColor = new THREE.Color(0xffffff);
  const ejectaBursts = new FxPool<PooledEjectaBurst>(
    () => {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
      });
      const instanced = new THREE.InstancedMesh(
        geos.shardGeo,
        material,
        MAX_ORBITAL_EJECTA_COUNT
      );
      instanced.frustumCulled = false;
      for (let i = 0; i < MAX_ORBITAL_EJECTA_COUNT; i++) {
        instanced.setColorAt(i, _initColor);
      }
      if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
      return {
        instanced,
        material,
        count: 0,
        pos: new Float32Array(MAX_ORBITAL_EJECTA_COUNT * 3),
        vel: new Float32Array(MAX_ORBITAL_EJECTA_COUNT * 3),
        scales: new Float32Array(MAX_ORBITAL_EJECTA_COUNT),
        age: 0,
        duration: 0.56,
      };
    },
    14,
    {
      onAcquire: (ej) => {
        ej.instanced.visible = true;
        ej.material.opacity = 0.95;
        ej.age = 0;
      },
      onRelease: (ej) => hideObject(ej.instanced),
      onDispose: (ej) => {
        ej.instanced.parent?.remove(ej.instanced);
        ej.material.dispose();
        ej.instanced.dispose();
      },
    }
  );

  const makeShockwavePool = (isSphericalSurface: boolean, prewarm: number) =>
    new FxPool<PooledOrbitalShockwave>(
      () => {
        const mat = isSphericalSurface
          ? new THREE.ShaderMaterial({
              uniforms: {
                uImpactDir: { value: new THREE.Vector3(0, 1, 0) },
                uColor: { value: new THREE.Color(0xffffff) },
                uProgress: { value: 0 },
                uOpacity: { value: 0.94 },
              },
              vertexShader: `
                varying vec3 vObjNormal;
                void main() {
                  vObjNormal = normalize(position);
                  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
              `,
              fragmentShader: `
                uniform vec3 uImpactDir;
                uniform vec3 uColor;
                uniform float uProgress;
                uniform float uOpacity;
                varying vec3 vObjNormal;
                void main() {
                  float ang = acos(clamp(dot(normalize(vObjNormal), normalize(uImpactDir)), -1.0, 1.0));
                  float waveCenter = mix(0.05, 1.85, uProgress);
                  float waveWidth = mix(0.11, 0.24, uProgress);
                  float d = abs(ang - waveCenter);
                  float ring = exp(-(d * d) / max(0.0004, waveWidth * waveWidth * 0.24));
                  float trailing = smoothstep(waveCenter + 0.04, waveCenter - 0.35, ang) * smoothstep(0.0, waveCenter, ang) * 0.28;
                  float alpha = (ring + trailing) * uOpacity;
                  if (alpha < 0.01) discard;
                  vec3 col = mix(uColor, vec3(1.0, 0.95, 0.85), ring * 0.55);
                  gl_FragColor = vec4(col, alpha);
                }
              `,
              transparent: true,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            })
          : new THREE.ShaderMaterial({
              uniforms: {
                uColor: { value: new THREE.Color(0xffffff) },
                uOpacity: { value: 0.88 },
              },
              vertexShader: `
                varying vec3 vNormalView;
                varying vec3 vViewPos;
                void main() {
                  vec4 mv = modelViewMatrix * vec4(position, 1.0);
                  vViewPos = -mv.xyz;
                  vNormalView = normalize(normalMatrix * normal);
                  gl_Position = projectionMatrix * mv;
                }
              `,
              fragmentShader: `
                uniform vec3 uColor;
                uniform float uOpacity;
                varying vec3 vNormalView;
                varying vec3 vViewPos;
                void main() {
                  float fres = 1.0 - abs(dot(normalize(vNormalView), normalize(vViewPos)));
                  float rim = pow(clamp(fres, 0.0, 1.0), 2.2);
                  vec3 col = mix(uColor, vec3(1.0, 0.96, 0.9), rim * 0.45);
                  gl_FragColor = vec4(col, rim * uOpacity);
                }
              `,
              transparent: true,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            });

        const mesh = new THREE.Mesh(geos.shockSphereGeo, mat);
        const flashMat = new THREE.MeshBasicMaterial({
          color: 0xfff7ed,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const flashMesh = new THREE.Mesh(geos.flashSphereGeo, flashMat);
        return {
          mesh,
          mat,
          flashMesh,
          flashMat,
          pos: new THREE.Vector3(),
          elapsed: 0,
          duration: isSphericalSurface ? 0.56 : 0.42,
          startRadius: 1,
          maxRadius: 2,
          isSphericalSurface,
        };
      },
      prewarm,
      {
        onAcquire: (sw) => {
          sw.mesh.visible = true;
          sw.flashMesh.visible = true;
          sw.elapsed = 0;
          sw.flashMat.opacity = 0.72;
          if (sw.isSphericalSurface) {
            sw.mat.uniforms.uProgress.value = 0;
            sw.mat.uniforms.uOpacity.value = 0.94;
          } else {
            sw.mat.uniforms.uOpacity.value = 0.88;
          }
        },
        onRelease: (sw) => {
          hideObject(sw.mesh);
          hideObject(sw.flashMesh);
        },
        onDispose: (sw) => {
          sw.mesh.parent?.remove(sw.mesh);
          sw.flashMesh.parent?.remove(sw.flashMesh);
          sw.mat.dispose();
          sw.flashMat.dispose();
        },
      }
    );

  const sphericalShockwaves = makeShockwavePool(true, 6);
  const freeShockwaves = makeShockwavePool(false, 4);

  const blackHoles = new FxPool<PooledOrbitalBlackHole>(
    () => {
      const mesh = new THREE.Group();
      const coreMesh = new THREE.Mesh(geos.vortexCoreGeo, bhCoreMat);
      const lensingMat = createBlackHoleLensingMaterial(false);
      const lensingMesh = new THREE.Mesh(geos.shockSphereGeo, lensingMat);
      lensingMesh.scale.setScalar(2.45);
      const ringMesh = new THREE.Mesh(geos.vortexRingGeo, bhRingMat);
      const outerRingMesh = new THREE.Mesh(geos.vortexOuterGeo, bhOuterRingMat);
      ringMesh.rotation.x = Math.PI * 0.36;
      outerRingMesh.rotation.x = -Math.PI * 0.28;
      mesh.add(coreMesh, lensingMesh, ringMesh, outerRingMesh);

      const tidalPos = new Float32Array(TIDAL_STREAM_COUNT * 3);
      const tidalPhase = new Float32Array(TIDAL_STREAM_COUNT);
      for (let i = 0; i < TIDAL_STREAM_COUNT; i++) {
        tidalPhase[i] = i / TIDAL_STREAM_COUNT;
      }
      const tidalGeo = new THREE.BufferGeometry();
      tidalGeo.setAttribute('position', new THREE.BufferAttribute(tidalPos, 3));
      const tidalMat = new THREE.PointsMaterial({
        color: 0xfb923c,
        size: 3.6,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const tidalPoints = new THREE.Points(tidalGeo, tidalMat);
      tidalPoints.frustumCulled = false;

      return {
        mesh,
        ringMesh,
        outerRingMesh,
        coreMesh,
        lensingMesh,
        lensingMat,
        tidalPoints,
        tidalMat,
        tidalPos,
        tidalPhase,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        duration: 4.8,
        eventHorizon: 52,
        pullRange: 760,
        pullStrength: 420,
        dps: 0,
        isWhiteHole: false,
      };
    },
    4,
    {
      onAcquire: (bh) => {
        bh.mesh.visible = true;
        bh.tidalPoints.visible = false;
        bh.ringMesh.rotation.set(Math.PI * 0.36, 0, 0);
        bh.outerRingMesh.rotation.set(-Math.PI * 0.28, 0, 0);
        bh.age = 0;
        bh.isWhiteHole = false;
        bh.coreMesh.material = bhCoreMat;
        bh.ringMesh.material = bhRingMat;
        bh.outerRingMesh.material = bhOuterRingMat;
        bh.lensingMat.uniforms.uIsWhite.value = 0;
        bh.lensingMat.uniforms.uIntensity.value = 1;
      },
      onRelease: (bh) => {
        hideObject(bh.mesh);
        hideObject(bh.tidalPoints);
      },
      onDispose: (bh) => {
        bh.mesh.parent?.remove(bh.mesh);
        bh.tidalPoints.parent?.remove(bh.tidalPoints);
        bh.lensingMat.dispose();
        bh.tidalPoints.geometry.dispose();
        bh.tidalMat.dispose();
      },
    }
  );

  const burrowBeacons = new FxPool<PooledBurrowBeacon>(
    () => {
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const { mesh, ringMesh } = models.buildBurrowBeaconRig(coreMat);
      return {
        mesh,
        coreMat,
        ringMesh,
        planetId: '',
        localDir: new THREE.Vector3(0, 1, 0),
        elapsed: 0,
        duration: 2.2,
        nextPulseIdx: 0,
        damage: 210,
        accentHex: '#F43F5E',
      };
    },
    3,
    {
      onAcquire: (b) => {
        b.mesh.visible = true;
        b.elapsed = 0;
        b.nextPulseIdx = 0;
      },
      onRelease: (b) => hideObject(b.mesh),
      onDispose: (b) => {
        b.mesh.parent?.remove(b.mesh);
        b.coreMat.dispose();
      },
    }
  );

  const superlasers = new FxPool<PooledSuperlaser>(
    () => {
      const group = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xecfccb,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const tribMat = new THREE.MeshBasicMaterial({
        color: 0x84cc16,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const tributaries: THREE.Mesh[] = [];
      for (let i = 0; i < 5; i++) {
        const m = new THREE.Mesh(geos.beamCoreGeo, tribMat);
        group.add(m);
        tributaries.push(m);
      }
      const coreMesh = new THREE.Mesh(geos.beamSheathGeo, coreMat);
      const lensMesh = new THREE.Mesh(geos.warheadCoreGeo, tribMat);
      group.add(coreMesh, lensMesh);
      return {
        group,
        tributaries,
        coreMesh,
        lensMesh,
        coreMat,
        tribMat,
        origin: new THREE.Vector3(),
        focalPoint: new THREE.Vector3(),
        endPoint: new THREE.Vector3(),
        targetPlanetId: null,
        elapsed: 0,
        duration: 1.55,
        damageApplied: false,
        damage: 95,
        accentHex: '#84CC16',
      };
    },
    2,
    {
      onAcquire: (sl) => {
        sl.group.visible = true;
        sl.elapsed = 0;
        sl.damageApplied = false;
        sl.targetPlanetId = null;
      },
      onRelease: (sl) => hideObject(sl.group),
      onDispose: (sl) => {
        sl.group.parent?.remove(sl.group);
        sl.coreMat.dispose();
        sl.tribMat.dispose();
      },
    }
  );

  const mushroomDomes = new FxPool<PooledMushroomDome>(
    () => {
      const group = new THREE.Group();
      const capMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const stemMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const capMesh = new THREE.Mesh(mushroomCapGeo, capMat);
      const stemMesh = new THREE.Mesh(mushroomStemGeo, stemMat);
      group.add(stemMesh, capMesh);
      return {
        group,
        capMesh,
        stemMesh,
        capMat,
        stemMat,
        pos: new THREE.Vector3(),
        normal: new THREE.Vector3(0, 1, 0),
        baseScale: 8,
        elapsed: 0,
        duration: 1.45,
      };
    },
    6,
    {
      onAcquire: (m) => {
        m.group.visible = true;
        m.elapsed = 0;
      },
      onRelease: (m) => hideObject(m.group),
      onDispose: (m) => {
        m.group.parent?.remove(m.group);
        m.capMat.dispose();
        m.stemMat.dispose();
      },
    }
  );

  const thermalCones = new FxPool<PooledThermalCone>(
    () => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(thermalConeGeo, mat);
      return { mesh, mat, elapsed: 0, duration: 0.48 };
    },
    3,
    {
      onAcquire: (tc) => {
        tc.mesh.visible = true;
        tc.elapsed = 0;
        tc.mat.opacity = 0.24;
      },
      onRelease: (tc) => hideObject(tc.mesh),
      onDispose: (tc) => {
        tc.mesh.parent?.remove(tc.mesh);
        tc.mat.dispose();
      },
    }
  );

  return {
    models,
    beams,
    projectiles,
    ejectaBursts,
    sphericalShockwaves,
    freeShockwaves,
    blackHoles,
    burrowBeacons,
    superlasers,
    mushroomDomes,
    thermalCones,
    materials: {
      bhCoreMat,
      whCoreMat,
      bhRingMat,
      bhOuterRingMat,
      whRingMat,
    },
    dispose: () => {
      beams.disposeAll();
      projectiles.railgun.disposeAll();
      projectiles['meteor-barrage'].disposeAll();
      projectiles['moon-throw'].disposeAll();
      projectiles['mirv-carrier'].disposeAll();
      projectiles['mirv-nukes'].disposeAll();
      projectiles['nova-bomb'].disposeAll();
      ejectaBursts.disposeAll();
      sphericalShockwaves.disposeAll();
      freeShockwaves.disposeAll();
      blackHoles.disposeAll();
      burrowBeacons.disposeAll();
      superlasers.disposeAll();
      mushroomDomes.disposeAll();
      thermalCones.disposeAll();

      trailConeGeo.dispose();
      mushroomCapGeo.dispose();
      mushroomStemGeo.dispose();
      thermalConeGeo.dispose();

      meteorTrailMat.dispose();
      bhCoreMat.dispose();
      whCoreMat.dispose();
      bhRingMat.dispose();
      bhOuterRingMat.dispose();
      whRingMat.dispose();
      models.dispose();
    },
  };
}

export function createSurfaceFxPools(geos: SurfacePoolGeometries) {
  const vortexCoreMat = new THREE.MeshBasicMaterial({ color: 0x1e063a });
  const vortexRingMat = new THREE.MeshBasicMaterial({
    color: 0xc084fc,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const antiGravRingMat = new THREE.MeshBasicMaterial({
    color: 0x6ee7b7,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const meteorRockMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    emissive: 0xf97316,
    emissiveIntensity: 1.85,
  });
  const meteorGlowMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const discCoreGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.08, 16);
  const discRingGeo = new THREE.TorusGeometry(0.48, 0.055, 8, 22);
  discRingGeo.rotateX(Math.PI * 0.5);
  const discCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
  });
  const discRingMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const miniBodyGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.62, 10);
  const miniNoseGeo = new THREE.ConeGeometry(0.14, 0.34, 10);
  const miniCollarGeo = new THREE.CylinderGeometry(0.165, 0.165, 0.1, 10);
  const miniFinGeo = new THREE.BoxGeometry(0.36, 0.18, 0.03);
  const miniPlumeGeo = new THREE.ConeGeometry(0.12, 0.52, 8, 1, true);
  miniPlumeGeo.rotateX(Math.PI);
  const miniBodyMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.8,
    roughness: 0.32,
  });
  const miniCollarMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.5,
  });
  const miniNoseMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    emissive: 0xbe123c,
    emissiveIntensity: 0.65,
  });
  const miniPlumeMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const surfCapGeo = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const surfStemGeo = new THREE.CylinderGeometry(0.24, 0.44, 1.4, 12, 1, true);
  surfStemGeo.translate(0, 0.7, 0);

  const dropletGeo = new THREE.IcosahedronGeometry(0.085, 0);
  const poolGeo = new THREE.CircleGeometry(0.85, 14);
  poolGeo.rotateX(-Math.PI * 0.5);
  const debrisGeo = new THREE.DodecahedronGeometry(0.24, 0);
  const flamePuffGeo = new THREE.IcosahedronGeometry(0.32, 1);
  const c4PackGeo = new THREE.BoxGeometry(0.28, 0.14, 0.22);
  const c4LedGeo = new THREE.SphereGeometry(0.045, 8, 6);
  const c4PackMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.45,
    roughness: 0.55,
  });

  const bolts = new FxPool<PooledSurfaceBolt>(
    () => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geos.boltGeo, mat);
      return {
        mesh,
        mat,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 1.5,
        impulse: 0,
        splashRadius: 0,
      };
    },
    18,
    {
      onAcquire: (b) => {
        b.mesh.visible = true;
        b.mat.opacity = 0.96;
        b.age = 0;
      },
      onRelease: (b) => hideObject(b.mesh),
      onDispose: (b) => {
        b.mesh.parent?.remove(b.mesh);
        b.mat.dispose();
      },
    }
  );

  const rings = new FxPool<PooledSurfaceRing>(
    () => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geos.ringGeo, mat);
      return {
        mesh,
        mat,
        age: 0,
        duration: 0.4,
        startScale: 0.3,
        endScale: 2,
        maxOpacity: 0.85,
      };
    },
    12,
    {
      onAcquire: (r) => {
        r.mesh.visible = true;
        r.age = 0;
      },
      onRelease: (r) => hideObject(r.mesh),
      onDispose: (r) => {
        r.mesh.parent?.remove(r.mesh);
        r.mat.dispose();
      },
    }
  );

  const beams = new FxPool<PooledSurfaceBeam>(
    () => {
      const mesh = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sheathMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      mesh.add(
        new THREE.Mesh(geos.beamCoreGeo, coreMat),
        new THREE.Mesh(geos.beamSheathGeo, sheathMat)
      );
      return {
        mesh,
        coreMat,
        sheathMat,
        age: 0,
        duration: 0.19,
      };
    },
    4,
    {
      onAcquire: (bm) => {
        bm.mesh.visible = true;
        bm.coreMat.opacity = 0.95;
        bm.sheathMat.opacity = 0.55;
        bm.age = 0;
      },
      onRelease: (bm) => hideObject(bm.mesh),
      onDispose: (bm) => {
        bm.mesh.parent?.remove(bm.mesh);
        bm.coreMat.dispose();
        bm.sheathMat.dispose();
      },
    }
  );

  const vortexOrbs = new FxPool<PooledSurfaceVortexOrb>(
    () => {
      const mesh = new THREE.Group();
      const core = new THREE.Mesh(geos.vortexCoreGeo, vortexCoreMat);
      const ringMesh = new THREE.Mesh(geos.vortexRingGeo, vortexRingMat);
      ringMesh.rotation.x = Math.PI * 0.35;
      mesh.add(core, ringMesh);
      return {
        mesh,
        ringMesh,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        duration: 2.6,
        radius: 1,
        impulse: 1,
      };
    },
    2,
    {
      onAcquire: (vo) => {
        vo.mesh.visible = true;
        vo.mesh.scale.setScalar(1);
        vo.ringMesh.rotation.set(Math.PI * 0.35, 0, 0);
        vo.age = 0;
      },
      onRelease: (vo) => hideObject(vo.mesh),
      onDispose: (vo) => vo.mesh.parent?.remove(vo.mesh),
    }
  );

  const antiGravFields = new FxPool<PooledSurfaceAntiGravField>(
    () => {
      const mesh = new THREE.Group();
      const domeMat = new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.2,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const domeMesh = new THREE.Mesh(geos.antiGravDomeGeo, domeMat);
      const ringMesh = new THREE.Mesh(geos.ringGeo, antiGravRingMat);
      ringMesh.position.y = 0.14;
      mesh.add(domeMesh, ringMesh);
      return {
        mesh,
        domeMesh,
        domeMat,
        ringMesh,
        pos: new THREE.Vector3(),
        age: 0,
        duration: 3.6,
        radius: 1,
      };
    },
    2,
    {
      onAcquire: (f) => {
        f.mesh.visible = true;
        f.mesh.rotation.set(0, 0, 0);
        f.domeMat.opacity = 0.2;
        f.ringMesh.position.y = 0.14;
        f.age = 0;
      },
      onRelease: (f) => hideObject(f.mesh),
      onDispose: (f) => {
        f.mesh.parent?.remove(f.mesh);
        f.domeMat.dispose();
      },
    }
  );

  const meteors = new FxPool<PooledSurfaceSkyMeteor>(
    () => {
      const mesh = new THREE.Group();
      const rock = new THREE.Mesh(geos.meteorRockGeo, meteorRockMat);
      const glow = new THREE.Mesh(geos.meteorGlowGeo, meteorGlowMat);
      mesh.add(rock, glow);
      return {
        mesh,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 1.2,
        radius: 1,
        impulse: 1,
      };
    },
    4,
    {
      onAcquire: (m) => {
        m.mesh.visible = true;
        m.mesh.rotation.set(0, 0, 0);
        m.age = 0;
      },
      onRelease: (m) => hideObject(m.mesh),
      onDispose: (m) => m.mesh.parent?.remove(m.mesh),
    }
  );

  const ricochetDiscs = new FxPool<PooledSurfaceDisc>(
    () => {
      const mesh = new THREE.Group();
      const core = new THREE.Mesh(discCoreGeo, discCoreMat);
      const ringMesh = new THREE.Mesh(discRingGeo, discRingMat);
      mesh.add(core, ringMesh);
      return {
        mesh,
        ringMesh,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        bouncesLeft: 4,
        radius: 0.46,
        age: 0,
        maxAge: 3.4,
        impulse: 20,
        splashRadius: 3.6,
        hitCooldown: 0,
      };
    },
    8,
    {
      onAcquire: (d) => {
        d.mesh.visible = true;
        d.age = 0;
        d.bouncesLeft = 4;
        d.hitCooldown = 0;
      },
      onRelease: (d) => hideObject(d.mesh),
      onDispose: (d) => d.mesh.parent?.remove(d.mesh),
    }
  );

  const arcBolts = new FxPool<PooledSurfaceArcBolt>(
    () => {
      const positions = new Float32Array(9 * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0x93c5fd,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      return { line, mat, positions, age: 0, duration: 0.22 };
    },
    8,
    {
      onAcquire: (a) => {
        a.line.visible = true;
        a.age = 0;
        a.mat.opacity = 0.96;
      },
      onRelease: (a) => hideObject(a.line),
      onDispose: (a) => {
        a.line.parent?.remove(a.line);
        a.line.geometry.dispose();
        a.mat.dispose();
      },
    }
  );

  const miniNukes = new FxPool<PooledSurfaceMiniNuke>(
    () => {
      const mesh = new THREE.Group();
      const body = new THREE.Mesh(miniBodyGeo, miniBodyMat);
      const collar = new THREE.Mesh(miniCollarGeo, miniCollarMat);
      collar.position.y = 0.22;
      const nose = new THREE.Mesh(miniNoseGeo, miniNoseMat);
      nose.position.y = 0.48;
      const finA = new THREE.Mesh(miniFinGeo, miniBodyMat);
      finA.position.y = -0.22;
      const finB = new THREE.Mesh(miniFinGeo, miniBodyMat);
      finB.position.y = -0.22;
      finB.rotation.y = Math.PI * 0.5;
      const plume = new THREE.Mesh(miniPlumeGeo, miniPlumeMat);
      plume.position.y = -0.58;
      mesh.add(body, collar, nose, finA, finB, plume);
      return {
        mesh,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 4.5,
        blastRadius: 22,
        impulse: 30,
      };
    },
    3,
    {
      onAcquire: (n) => {
        n.mesh.visible = true;
        n.age = 0;
      },
      onRelease: (n) => hideObject(n.mesh),
      onDispose: (n) => n.mesh.parent?.remove(n.mesh),
    }
  );

  const surfaceMushrooms = new FxPool<PooledSurfaceMushroom>(
    () => {
      const group = new THREE.Group();
      const capMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const stemMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const capMesh = new THREE.Mesh(surfCapGeo, capMat);
      const stemMesh = new THREE.Mesh(surfStemGeo, stemMat);
      group.add(stemMesh, capMesh);
      return { group, capMesh, stemMesh, capMat, stemMat, age: 0, duration: 1.65, baseScale: 5 };
    },
    3,
    {
      onAcquire: (m) => {
        m.group.visible = true;
        m.age = 0;
      },
      onRelease: (m) => hideObject(m.group),
      onDispose: (m) => {
        m.group.parent?.remove(m.group);
        m.capMat.dispose();
        m.stemMat.dispose();
      },
    }
  );

  const bloodBursts = new FxPool<PooledBloodBurst>(
    () => {
      const material = new THREE.MeshBasicMaterial({
        color: 0x991b1b,
        transparent: true,
        opacity: 0.96,
      });
      const instanced = new THREE.InstancedMesh(dropletGeo, material, MAX_BLOOD_BURST_DROPLETS);
      instanced.frustumCulled = false;
      return {
        instanced,
        material,
        count: MAX_BLOOD_BURST_DROPLETS,
        pos: new Float32Array(MAX_BLOOD_BURST_DROPLETS * 3),
        vel: new Float32Array(MAX_BLOOD_BURST_DROPLETS * 3),
        scales: new Float32Array(MAX_BLOOD_BURST_DROPLETS),
        age: 0,
        duration: 0.65,
      };
    },
    12,
    {
      onAcquire: (b) => {
        b.instanced.visible = true;
        b.material.opacity = 0.96;
        b.age = 0;
      },
      onRelease: (b) => hideObject(b.instanced),
      onDispose: (b) => {
        b.instanced.parent?.remove(b.instanced);
        b.material.dispose();
        b.instanced.dispose();
      },
    }
  );

  const bloodPoolMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.16,
    metalness: 0.12,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const bloodPoolBatch = new THREE.InstancedMesh(poolGeo, bloodPoolMat, 48);
  bloodPoolBatch.count = 0;
  bloodPoolBatch.frustumCulled = false;
  bloodPoolBatch.renderOrder = 2;
  const initPoolCol = new THREE.Color(0x5c070f);
  for (let i = 0; i < 48; i++) bloodPoolBatch.setColorAt(i, initPoolCol);
  if (bloodPoolBatch.instanceColor) bloodPoolBatch.instanceColor.needsUpdate = true;

  const debrisMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.56,
    metalness: 0.15,
  });
  const debrisBatch = new THREE.InstancedMesh(debrisGeo, debrisMat, 96);
  debrisBatch.count = 0;
  debrisBatch.frustumCulled = false;
  const initCol = new THREE.Color(0xffffff);
  for (let i = 0; i < 96; i++) debrisBatch.setColorAt(i, initCol);
  if (debrisBatch.instanceColor) debrisBatch.instanceColor.needsUpdate = true;

  const flamePuffMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flamePuffBatch = new THREE.InstancedMesh(flamePuffGeo, flamePuffMat, 28);
  flamePuffBatch.count = 0;
  flamePuffBatch.frustumCulled = false;
  for (let i = 0; i < 28; i++) flamePuffBatch.setColorAt(i, initCol);
  if (flamePuffBatch.instanceColor) flamePuffBatch.instanceColor.needsUpdate = true;

  const bloodPools = new FxPool<PooledBloodPool>(
    () => ({ x: 0, y: 0, z: 0, rotY: 0, age: 0, targetScale: 1.0, colorHex: 0x5c070f }),
    48,
    {
      onAcquire: (p) => {
        p.age = 0;
      },
    }
  );

  const debrisChunks = new FxPool<PooledSurfaceDebris>(
    () => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      sx: 1,
      sy: 1,
      sz: 1,
      colorHex: 0x7f1d1d,
      age: 0,
      maxAge: 14,
      settled: false,
    }),
    96,
    {
      onAcquire: (d) => {
        d.age = 0;
        d.settled = false;
        d.rotX = 0;
        d.rotY = 0;
        d.rotZ = 0;
      },
    }
  );

  const flamePuffs = new FxPool<PooledFlamePuff>(
    () => ({
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      duration: 0.42,
      startScale: 0.5,
      endScale: 2.2,
      jetTint: false,
    }),
    28,
    {
      onAcquire: (f) => {
        f.age = 0;
        f.jetTint = false;
      },
    }
  );

  const c4Charges = new FxPool<PooledStickyC4>(
    () => {
      const group = new THREE.Group();
      const pack = new THREE.Mesh(c4PackGeo, c4PackMat);
      const ledMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const led = new THREE.Mesh(c4LedGeo, ledMat);
      led.position.set(0, 0.08, 0);
      group.add(pack, led);
      return { group, ledMat, x: 0, y: 0, z: 0, attachedNpcIdx: -1, age: 0 };
    },
    8,
    {
      onAcquire: (c) => {
        c.group.visible = true;
        c.age = 0;
        c.attachedNpcIdx = -1;
      },
      onRelease: (c) => hideObject(c.group),
      onDispose: (c) => {
        c.group.parent?.remove(c.group);
        c.ledMat.dispose();
      },
    }
  );

  return {
    bolts,
    rings,
    beams,
    vortexOrbs,
    antiGravFields,
    meteors,
    ricochetDiscs,
    arcBolts,
    miniNukes,
    surfaceMushrooms,
    bloodBursts,
    bloodPools,
    debrisChunks,
    flamePuffs,
    bloodPoolBatch,
    debrisBatch,
    flamePuffBatch,
    c4Charges,
    dispose: () => {
      bolts.disposeAll();
      rings.disposeAll();
      beams.disposeAll();
      vortexOrbs.disposeAll();
      antiGravFields.disposeAll();
      meteors.disposeAll();
      ricochetDiscs.disposeAll();
      arcBolts.disposeAll();
      miniNukes.disposeAll();
      surfaceMushrooms.disposeAll();
      bloodBursts.disposeAll();
      bloodPools.disposeAll();
      debrisChunks.disposeAll();
      flamePuffs.disposeAll();
      c4Charges.disposeAll();

      bloodPoolBatch.parent?.remove(bloodPoolBatch);
      debrisBatch.parent?.remove(debrisBatch);
      flamePuffBatch.parent?.remove(flamePuffBatch);
      bloodPoolBatch.dispose();
      debrisBatch.dispose();
      flamePuffBatch.dispose();
      bloodPoolMat.dispose();
      debrisMat.dispose();
      flamePuffMat.dispose();

      vortexCoreMat.dispose();
      vortexRingMat.dispose();
      antiGravRingMat.dispose();
      meteorRockMat.dispose();
      meteorGlowMat.dispose();
      discCoreGeo.dispose();
      discRingGeo.dispose();
      discCoreMat.dispose();
      discRingMat.dispose();
      miniBodyGeo.dispose();
      miniNoseGeo.dispose();
      miniCollarGeo.dispose();
      miniFinGeo.dispose();
      miniPlumeGeo.dispose();
      miniBodyMat.dispose();
      miniCollarMat.dispose();
      miniNoseMat.dispose();
      miniPlumeMat.dispose();
      surfCapGeo.dispose();
      surfStemGeo.dispose();
      dropletGeo.dispose();
      poolGeo.dispose();
      debrisGeo.dispose();
      flamePuffGeo.dispose();
      c4PackGeo.dispose();
      c4LedGeo.dispose();
      c4PackMat.dispose();
    },
  };
}
