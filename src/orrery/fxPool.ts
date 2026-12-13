import * as THREE from 'three';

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
  | 'plasma-gatling'
  | 'railgun'
  | 'meteor-barrage'
  | 'homing-swarm'
  | 'nova-bomb';

export interface PooledOrbitalProjectile {
  kind: 'projectile';
  weaponId: OrbitalProjectileWeaponId;
  mesh: THREE.Group;
  innerMesh?: THREE.Mesh;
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

export interface PooledOrbitalBlackHole {
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  outerRingMesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  duration: number;
  eventHorizon: number;
  pullRange: number;
  pullStrength: number;
  dps: number;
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
  // Shared stateless projectile materials (no per-instance fade animation)
  const plasmaBoltMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
  });
  const railSlugMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
  });
  const railHaloMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const meteorRockMat = new THREE.MeshStandardMaterial({
    color: 0x7c2d12,
    roughness: 0.78,
    emissive: 0xf97316,
    emissiveIntensity: 2.1,
  });
  const homingBodyMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
  });
  const homingTailMat = new THREE.MeshBasicMaterial({
    color: 0xa7f3d0,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
  });
  const novaCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfb7185,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
  });
  const novaRingMat = new THREE.MeshBasicMaterial({
    color: 0xfda4af,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bhCoreMat = new THREE.MeshBasicMaterial({ color: 0x05020a });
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
    buildMesh: () => { mesh: THREE.Group; innerMesh?: THREE.Mesh }
  ) =>
    new FxPool<PooledOrbitalProjectile>(
      () => {
        const { mesh, innerMesh } = buildMesh();
        return {
          kind: 'projectile',
          weaponId,
          mesh,
          innerMesh,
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
        };
      },
      prewarm,
      {
        onAcquire: (p) => {
          p.mesh.visible = true;
          p.mesh.rotation.set(0, 0, 0);
          p.mesh.quaternion.identity();
          p.age = 0;
          p.piercing = false;
          p.homingSpeed = 0;
          p.splashRadius = 0;
          p.hitIds.clear();
        },
        onRelease: (p) => hideObject(p.mesh),
        onDispose: (p) => p.mesh.parent?.remove(p.mesh),
      }
    );

  const projectiles: Record<OrbitalProjectileWeaponId, FxPool<PooledOrbitalProjectile>> = {
    'plasma-gatling': makeProjPool('plasma-gatling', 16, () => {
      const mesh = new THREE.Group();
      mesh.add(new THREE.Mesh(geos.boltGeo, plasmaBoltMat));
      return { mesh };
    }),
    railgun: makeProjPool('railgun', 4, () => {
      const mesh = new THREE.Group();
      const halo = new THREE.Mesh(geos.warheadCoreGeo, railHaloMat);
      halo.scale.setScalar(0.75);
      mesh.add(new THREE.Mesh(geos.slugGeo, railSlugMat), halo);
      return { mesh };
    }),
    'meteor-barrage': makeProjPool('meteor-barrage', 10, () => {
      const mesh = new THREE.Group();
      const rock = new THREE.Mesh(geos.meteorGeo, meteorRockMat);
      mesh.add(rock);
      return { mesh, innerMesh: rock };
    }),
    'homing-swarm': makeProjPool('homing-swarm', 12, () => {
      const mesh = new THREE.Group();
      const cone = new THREE.Mesh(geos.missileGeo, homingBodyMat);
      const tail = new THREE.Mesh(geos.warheadCoreGeo, homingTailMat);
      tail.scale.setScalar(0.36);
      tail.position.y = -1.05;
      mesh.add(cone, tail);
      return { mesh };
    }),
    'nova-bomb': makeProjPool('nova-bomb', 4, () => {
      const mesh = new THREE.Group();
      const ring1 = new THREE.Mesh(geos.warheadRingGeo, novaRingMat);
      const ring2 = new THREE.Mesh(geos.warheadRingGeo, novaRingMat);
      ring2.rotation.x = Math.PI * 0.5;
      mesh.add(new THREE.Mesh(geos.warheadCoreGeo, novaCoreMat), ring1, ring2);
      return { mesh };
    }),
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
      const ringMesh = new THREE.Mesh(geos.vortexRingGeo, bhRingMat);
      const outerRingMesh = new THREE.Mesh(geos.vortexOuterGeo, bhOuterRingMat);
      ringMesh.rotation.x = Math.PI * 0.36;
      outerRingMesh.rotation.x = -Math.PI * 0.28;
      mesh.add(coreMesh, ringMesh, outerRingMesh);
      return {
        mesh,
        ringMesh,
        outerRingMesh,
        coreMesh,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        duration: 4.8,
        eventHorizon: 52,
        pullRange: 760,
        pullStrength: 420,
        dps: 0,
      };
    },
    3,
    {
      onAcquire: (bh) => {
        bh.mesh.visible = true;
        bh.ringMesh.rotation.set(Math.PI * 0.36, 0, 0);
        bh.outerRingMesh.rotation.set(-Math.PI * 0.28, 0, 0);
        bh.age = 0;
      },
      onRelease: (bh) => hideObject(bh.mesh),
      onDispose: (bh) => bh.mesh.parent?.remove(bh.mesh),
    }
  );

  return {
    beams,
    projectiles,
    ejectaBursts,
    sphericalShockwaves,
    freeShockwaves,
    blackHoles,
    dispose: () => {
      beams.disposeAll();
      projectiles['plasma-gatling'].disposeAll();
      projectiles.railgun.disposeAll();
      projectiles['meteor-barrage'].disposeAll();
      projectiles['homing-swarm'].disposeAll();
      projectiles['nova-bomb'].disposeAll();
      ejectaBursts.disposeAll();
      sphericalShockwaves.disposeAll();
      freeShockwaves.disposeAll();
      blackHoles.disposeAll();

      plasmaBoltMat.dispose();
      railSlugMat.dispose();
      railHaloMat.dispose();
      meteorRockMat.dispose();
      homingBodyMat.dispose();
      homingTailMat.dispose();
      novaCoreMat.dispose();
      novaRingMat.dispose();
      bhCoreMat.dispose();
      bhRingMat.dispose();
      bhOuterRingMat.dispose();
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
    color: 0x451a03,
    roughness: 0.85,
    emissive: 0xf97316,
    emissiveIntensity: 2.1,
  });
  const meteorGlowMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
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

  return {
    bolts,
    rings,
    beams,
    vortexOrbs,
    antiGravFields,
    meteors,
    dispose: () => {
      bolts.disposeAll();
      rings.disposeAll();
      beams.disposeAll();
      vortexOrbs.disposeAll();
      antiGravFields.disposeAll();
      meteors.disposeAll();

      vortexCoreMat.dispose();
      vortexRingMat.dispose();
      antiGravRingMat.dispose();
      meteorRockMat.dispose();
      meteorGlowMat.dispose();
    },
  };
}
