import * as THREE from 'three';
import assetManifest from '../data/assetManifest.json';
import type { BeltConfig, MoonData, PlanetData, StarData, StarSystemData } from '../data/systems';
import { sharedGlbAssetManager } from './glbAssetManager';
import { buildOrbitCurvePoints } from './kepler';
import {
  generateDickPlanetTextures,
  generateEclipticDialTexture,
  generatePlanetTextures,
  generateRadialGlowTexture,
  generateRingTexture,
  generateVaginaMoonTextures,
} from './proceduralTextures';
import {
  createAtmosphereMaterial,
  createHabitableZoneMaterial,
  createMilkyWayMaterial,
  createPlanetaryRingMaterial,
  createQuasarDiskMaterial,
  createQuasarJetMaterial,
  createStarCoronaShellMaterial,
  createStarfieldMaterial,
  createStarSurfaceMaterial,
  enhanceCloudLayerMaterial,
  enhancePlanetSurfaceMaterial,
  type PlanetAtmosphereHandle,
  type PlanetaryRingHandle,
  type PlanetCloudShaderUniforms,
  type PlanetSurfaceShaderUniforms,
} from './shaders';
import { DebrisPlumeSystem } from './debrisPlume';
import {
  createDamageMaskBuffer,
  createPlanetCrustBuffer,
  type DamageMaskBuffer,
  type PlanetCrustBuffer,
} from './planetDamage';
import {
  createBeltDestructionState,
  createRingDamageMask,
  type BeltDestructionState,
  type RingDamageMask,
} from './spaceDestruction';
import {
  VAGINA_MOON_CLEARANCE_PROFILE,
  VaginaOrbitSimulator,
  type VaginaMoonPose,
} from './vaginaOrbit';

export interface VaginaMoonParts {
  leftOuter: THREE.Object3D;
  rightOuter: THREE.Object3D;
  leftInner: THREE.Object3D;
  rightInner: THREE.Object3D;
  rim: THREE.Object3D;
  hood: THREE.Object3D;
  pearl: THREE.Object3D;
  baseRadius: number;
}

export interface BuiltMoon {
  data: MoonData;
  orbitPivot: THREE.Group;
  mesh: THREE.Object3D;
  material?: THREE.MeshStandardMaterial;
  vaginaParts?: VaginaMoonParts;
  orbitSim?: VaginaOrbitSimulator;
  trailPositions?: Float32Array;
  trailPointCount?: number;
  orbitLine?: THREE.Line;
  lastTrailSimDay?: number;
}

export interface PlanetCrustHandle {
  buffer: PlanetCrustBuffer;
  damageMask: DamageMaskBuffer;
  damageTexture: THREE.DataTexture;
  geometry: THREE.BufferGeometry;
  frostGeometry: THREE.BufferGeometry;
  frostShellMesh: THREE.Mesh;
  moltenMantleMesh: THREE.Mesh;
  moltenCoreMesh: THREE.Mesh;
  frostDirty: boolean;
  lastNormalUpdateMs: number;
}

export interface BuiltPlanet {
  data: PlanetData;
  rootGroup: THREE.Group;
  tiltGroup: THREE.Group;
  surfaceMesh: THREE.Object3D;
  crustDamage?: PlanetCrustHandle;
  cloudMesh?: THREE.Mesh;
  surfaceUniforms?: PlanetSurfaceShaderUniforms;
  cloudUniforms?: PlanetCloudShaderUniforms[];
  atmoHandle?: PlanetAtmosphereHandle;
  ringHandle?: PlanetaryRingHandle;
  ringMesh?: THREE.Mesh;
  ringDamageMask?: RingDamageMask;
  ringDamageTexture?: THREE.DataTexture;
  ringInnerRadius?: number;
  ringOuterRadius?: number;
  maxTerrainScale: number;
  focusRingMesh: THREE.Mesh;
  axisGroup: THREE.Group;
  orbitLine: THREE.Line;
  orbitMaterial: THREE.LineBasicMaterial;
  proxyMesh: THREE.Mesh;
  moons: BuiltMoon[];
  debrisPlume?: DebrisPlumeSystem;
}

export interface BuiltQuasarHandle {
  group: THREE.Group;
  update: (elapsedSec: number) => void;
}

export function buildRelativisticQuasarAssembly(
  coreRadius: number,
  jetLength: number,
  disposables: { dispose: () => void }[]
): BuiltQuasarHandle {
  const group = new THREE.Group();

  const coreGeo = new THREE.SphereGeometry(coreRadius, 24, 18);
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xf0f9ff,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  group.add(coreMesh);

  const einsteinGeo = new THREE.RingGeometry(coreRadius * 1.28, coreRadius * 2.1, 48);
  const einsteinMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const einsteinRing = new THREE.Mesh(einsteinGeo, einsteinMat);
  group.add(einsteinRing);

  const diskGeo = new THREE.RingGeometry(1.15, 6.8, 64, 4);
  const diskMat = createQuasarDiskMaterial();
  const mainDisk = new THREE.Mesh(diskGeo, diskMat);
  mainDisk.scale.setScalar(coreRadius);
  mainDisk.rotation.x = Math.PI * 0.5;
  group.add(mainDisk);

  const lensedDisk = new THREE.Mesh(diskGeo, diskMat);
  lensedDisk.scale.set(coreRadius * 0.72, coreRadius * 0.72, coreRadius * 0.72);
  lensedDisk.rotation.x = 0.14;
  group.add(lensedDisk);

  const jetOuterGeo = new THREE.CylinderGeometry(
    coreRadius * 0.92,
    coreRadius * 0.14,
    jetLength,
    24,
    1,
    true
  );
  jetOuterGeo.translate(0, jetLength * 0.5, 0);
  const jetInnerGeo = new THREE.CylinderGeometry(
    coreRadius * 0.24,
    coreRadius * 0.05,
    jetLength * 1.15,
    16,
    1,
    true
  );
  jetInnerGeo.translate(0, jetLength * 0.575, 0);
  const jetMat = createQuasarJetMaterial();

  const northOuter = new THREE.Mesh(jetOuterGeo, jetMat);
  const northInner = new THREE.Mesh(jetInnerGeo, jetMat);
  const southOuter = new THREE.Mesh(jetOuterGeo, jetMat);
  southOuter.rotation.x = Math.PI;
  const southInner = new THREE.Mesh(jetInnerGeo, jetMat);
  southInner.rotation.x = Math.PI;
  group.add(northOuter, northInner, southOuter, southInner);

  disposables.push(
    coreGeo,
    coreMat,
    einsteinGeo,
    einsteinMat,
    diskGeo,
    diskMat,
    jetOuterGeo,
    jetInnerGeo,
    jetMat
  );

  return {
    group,
    update: (elapsedSec: number) => {
      diskMat.uniforms.uTime.value = elapsedSec;
      jetMat.uniforms.uTime.value = elapsedSec;
      mainDisk.rotation.z = elapsedSec * 1.8;
      einsteinRing.rotation.z = -elapsedSec * 1.2;
      const pulse = 1 + Math.sin(elapsedSec * 11) * 0.06;
      coreMesh.scale.setScalar(pulse);
    },
  };
}

export interface BuiltStar {
  data: StarData;
  rootGroup: THREE.Group;
  surfaceMesh: THREE.Mesh;
  coronaMesh: THREE.Mesh;
  glowSprite: THREE.Sprite;
  glowMat: THREE.SpriteMaterial;
  baseGlowScale: number;
  pulsarJetGroup: THREE.Group;
  quasarUpdate: (elapsedSec: number) => void;
  surfaceMat: THREE.ShaderMaterial;
  coronaMat: THREE.ShaderMaterial;
  gimbalGroup: THREE.Group;
  gimbalMaterials: { mat: THREE.Material; baseOpacity: number }[];
  proxyMesh: THREE.Mesh;
}

export interface BuiltBelt {
  mesh: THREE.InstancedMesh;
  state: BeltDestructionState;
  initMatrices: THREE.Matrix4[];
}

export interface BuiltSystem {
  systemGroup: THREE.Group;
  star: BuiltStar;
  planets: BuiltPlanet[];
  orbitsGroup: THREE.Group;
  habitableZoneMesh: THREE.Mesh;
  eclipticGroup: THREE.Group;
  eclipticMaterials: { mat: THREE.Material; baseOpacity: number }[];
  beltMesh?: THREE.InstancedMesh;
  beltData?: BuiltBelt;
  beltAngularSpeed: number;
  raycastProxies: THREE.Object3D[];
  disposables: { dispose: () => void }[];
}

let cachedMagmaTexture: THREE.CanvasTexture | null = null;

function createSharedMagmaTexture(): THREE.CanvasTexture {
  if (cachedMagmaTexture) return cachedMagmaTexture;
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ff4b0a';
    ctx.fillRect(0, 0, w, h);
    let seed = 918273;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    // Blazing volcanic convection cells
    for (let i = 0; i < 90; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 8 + rand() * 24;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      if (i % 3 === 0) {
        g.addColorStop(0, 'rgba(255, 246, 150, 0.95)');
        g.addColorStop(0.55, 'rgba(255, 118, 22, 0.65)');
        g.addColorStop(1, 'rgba(255, 64, 0, 0)');
      } else {
        g.addColorStop(0, 'rgba(92, 16, 4, 0.72)');
        g.addColorStop(0.65, 'rgba(180, 34, 6, 0.35)');
        g.addColorStop(1, 'rgba(255, 72, 10, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Incandescent lava fissure veins
    ctx.strokeStyle = 'rgba(255, 238, 130, 0.85)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 36; i++) {
      let px = rand() * w;
      let py = rand() * h;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let s = 0; s < 5; s++) {
        px += (rand() - 0.5) * 34;
        py += (rand() - 0.5) * 24;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  cachedMagmaTexture = tex;
  return tex;
}

/**
 * Remaps RingGeometry UVs so u = 0 at innerRadius and u = 1 at outerRadius.
 */
function createRadialRingGeometry(
  innerRadius: number,
  outerRadius: number,
  thetaSegments = 128
): THREE.RingGeometry {
  const geom = new THREE.RingGeometry(innerRadius, outerRadius, thetaSegments, 1);
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  const v3 = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v3.fromBufferAttribute(pos, i);
    const radius = v3.length();
    const u = (radius - innerRadius) / Math.max(0.0001, outerRadius - innerRadius);
    const angle = (Math.atan2(v3.y, v3.x) + Math.PI) / (Math.PI * 2);
    uv.setXY(i, u, angle);
  }
  uv.needsUpdate = true;
  return geom;
}

/**
 * Builds a composite host star assembly (photosphere, chromosphere, corona halo,
 * precision brass/titanium equatorial calibration gimbal, and raycast proxy).
 */
function buildStarAssembly(
  star: StarData,
  disposables: { dispose: () => void }[]
): BuiltStar {
  const rootGroup = new THREE.Group();
  rootGroup.name = `star-${star.id}`;

  const sphereGeo = new THREE.SphereGeometry(star.radiusVisual, 96, 64);
  const surfaceMat = createStarSurfaceMaterial(
    star.coreColor,
    star.surfaceColor,
    star.coronaColor,
    star.radiusVisual
  );
  const surfaceMesh = new THREE.Mesh(sphereGeo, surfaceMat);
  rootGroup.add(surfaceMesh);
  disposables.push(sphereGeo, surfaceMat);

  const promGeo = new THREE.TorusGeometry(star.radiusVisual * 0.16, star.radiusVisual * 0.014, 10, 28, Math.PI);
  const promMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(star.coronaColor),
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let pIdx = 0; pIdx < 6; pIdx++) {
    const lat = (pIdx % 2 === 0 ? 1 : -1) * (0.22 + (pIdx * 0.14));
    const lon = pIdx * 1.08 + 0.3;
    const arch = new THREE.Mesh(promGeo, promMat);
    const nx = Math.cos(lat) * Math.cos(lon);
    const ny = Math.sin(lat);
    const nz = Math.cos(lat) * Math.sin(lon);
    arch.position.set(
      nx * star.radiusVisual * 0.96,
      ny * star.radiusVisual * 0.96,
      nz * star.radiusVisual * 0.96
    );
    arch.lookAt(nx * star.radiusVisual * 2, ny * star.radiusVisual * 2, nz * star.radiusVisual * 2);
    arch.rotateX(Math.PI * 0.5);
    arch.rotateZ(pIdx * 0.9);
    const archScale = 0.8 + (pIdx % 3) * 0.32;
    arch.scale.set(archScale, archScale * 0.85, archScale);
    surfaceMesh.add(arch);
  }
  disposables.push(promGeo, promMat);

  const coronaGeo = new THREE.SphereGeometry(star.radiusVisual * 1.09, 64, 48);
  const coronaMat = createStarCoronaShellMaterial(star.coronaColor);
  const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
  coronaMesh.renderOrder = 2;
  rootGroup.add(coronaMesh);
  disposables.push(coronaGeo, coronaMat);

  // 3. Soft Volumetric Radial Halo Sprite
  const glowTex = generateRadialGlowTexture(star.coreColor, star.coronaColor);
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.72,
  });
  const glowSprite = new THREE.Sprite(glowMat);
  const glowScale = star.radiusVisual * 4.4;
  glowSprite.scale.set(glowScale, glowScale, 1);
  glowSprite.renderOrder = 1;
  rootGroup.add(glowSprite);
  disposables.push(glowTex, glowMat);

  // 4. Precision Orrery Brass & Brushed-Titanium Equatorial Gimbal Cradle (fades smoothly during close planet exploration)
  const gimbalGroup = new THREE.Group();
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xc99c52,
    metalness: 0.92,
    roughness: 0.22,
    clearcoat: 0.3,
    transparent: true,
    opacity: 0.9,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x3b4454,
    metalness: 0.85,
    roughness: 0.48,
    transparent: true,
    opacity: 0.9,
  });
  disposables.push(brassMat, titaniumMat);

  const ringRadius = star.radiusVisual * 1.48;
  const mainGimbalGeo = new THREE.TorusGeometry(ringRadius, 0.28, 12, 72);
  mainGimbalGeo.rotateX(Math.PI / 2);
  const mainGimbal = new THREE.Mesh(mainGimbalGeo, brassMat);
  gimbalGroup.add(mainGimbal);
  disposables.push(mainGimbalGeo);

  const outerBevelGeo = new THREE.TorusGeometry(ringRadius + 0.7, 0.13, 10, 72);
  outerBevelGeo.rotateX(Math.PI / 2);
  const outerBevel = new THREE.Mesh(outerBevelGeo, titaniumMat);
  gimbalGroup.add(outerBevel);
  disposables.push(outerBevelGeo);

  // 4 Cardinal Vernier Mount Lugs bridging the two rings
  const lugGeo = new THREE.BoxGeometry(1.2, 0.35, 0.6);
  disposables.push(lugGeo);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const lug = new THREE.Mesh(lugGeo, titaniumMat);
    const rMid = ringRadius + 0.35;
    lug.position.set(Math.cos(angle) * rMid, 0, Math.sin(angle) * rMid);
    lug.rotation.y = -angle;
    gimbalGroup.add(lug);
  }
  rootGroup.add(gimbalGroup);

  // 5. Dedicated Raycast Proxy Sphere (Layer 1)
  const proxyGeo = new THREE.SphereGeometry(star.radiusVisual * 1.35, 16, 16);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const proxyMesh = new THREE.Mesh(proxyGeo, proxyMat);
  proxyMesh.layers.set(1);
  proxyMesh.userData = { bodyId: star.id, bodyKind: 'star' };
  rootGroup.add(proxyMesh);
  disposables.push(proxyGeo, proxyMat);

  const quasar = buildRelativisticQuasarAssembly(
    star.radiusVisual * 0.34,
    star.radiusVisual * 7.8,
    disposables
  );
  const pulsarJetGroup = quasar.group;
  pulsarJetGroup.rotation.z = 0.28;
  pulsarJetGroup.visible = false;
  rootGroup.add(pulsarJetGroup);

  return {
    data: star,
    rootGroup,
    surfaceMesh,
    coronaMesh,
    glowSprite,
    glowMat,
    baseGlowScale: glowScale,
    pulsarJetGroup,
    quasarUpdate: quasar.update,
    surfaceMat,
    coronaMat,
    gimbalGroup,
    gimbalMaterials: [
      { mat: brassMat, baseOpacity: 0.9 },
      { mat: titaniumMat, baseOpacity: 0.9 },
    ],
    proxyMesh,
  };
}

/**
 * Builds a composite planetary assembly (primary textured surface, optional cloud deck,
 * Rayleigh atmosphere shell, annular ring system, axial spindle & focus reticle,
 * natural satellites with orbits, and raycast proxy).
 */
function buildPlanetAssembly(
  planet: PlanetData,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  disposables: { dispose: () => void }[],
  progressiveUpgrades?: (() => void)[]
): BuiltPlanet {
  const rootGroup = new THREE.Group();
  rootGroup.name = `planet-${planet.id}`;

  // Axial tilt group
  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.z = THREE.MathUtils.degToRad(planet.axialTiltDeg);
  rootGroup.add(tiltGroup);

  let surfaceMesh: THREE.Object3D;
  let crustDamage: PlanetCrustHandle | undefined;
  let debrisPlume: DebrisPlumeSystem | undefined;
  let cloudMap: THREE.CanvasTexture | undefined;
  let texSlot:
    | {
        albedo: THREE.CanvasTexture;
        normal: THREE.CanvasTexture;
        roughness: THREE.CanvasTexture;
        emissive?: THREE.CanvasTexture;
        cityLights?: THREE.CanvasTexture;
        cloud?: THREE.CanvasTexture;
      }
    | undefined;
  let ringTex: THREE.CanvasTexture | undefined;
  let ringHandle: PlanetaryRingHandle | undefined;
  let surfaceUniforms: PlanetSurfaceShaderUniforms | undefined;
  const cloudUniforms: PlanetCloudShaderUniforms[] = [];
  let atmoHandle: PlanetAtmosphereHandle | undefined;
  let maxTerrainScale = 1.004;

  if (planet.rings) {
    ringTex = generateRingTexture(
      planet.rings,
      planet.id,
      maxAnisotropy,
      isSoftwareGl ? 256 : 1024
    );
    disposables.push(ringTex);
  }

  if (planet.shapeVariant === 'phallic') {
    const r = planet.radiusVisual;
    const sculptedGroup = new THREE.Group();

    const dickTex = generateDickPlanetTextures(maxAnisotropy);
    disposables.push(
      dickTex.shaftAlbedo,
      dickTex.shaftBump,
      dickTex.shaftRoughness,
      dickTex.crownAlbedo,
      dickTex.crownBump,
      dickTex.crownRoughness
    );

    const shaftPbrMat = new THREE.MeshPhysicalMaterial({
      map: dickTex.shaftAlbedo,
      bumpMap: dickTex.shaftBump,
      bumpScale: 0.056,
      roughnessMap: dickTex.shaftRoughness,
      roughness: 0.72,
      metalness: 0.03,
      sheen: 0.28,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color('#f0c2b6'),
      clearcoat: 0.08,
      clearcoatRoughness: 0.58,
    });
    const crownPbrMat = new THREE.MeshPhysicalMaterial({
      map: dickTex.crownAlbedo,
      bumpMap: dickTex.crownBump,
      bumpScale: 0.032,
      roughnessMap: dickTex.crownRoughness,
      roughness: 0.42,
      metalness: 0.02,
      sheen: 0.24,
      sheenRoughness: 0.42,
      sheenColor: new THREE.Color('#f7c7c0'),
      clearcoat: 0.44,
      clearcoatRoughness: 0.24,
    });
    const fissureMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#4d1f24'),
      roughness: 0.36,
      metalness: 0.04,
      clearcoat: 0.52,
      clearcoatRoughness: 0.22,
    });
    disposables.push(shaftPbrMat, crownPbrMat, fissureMat);

    // 1 & 2. Twin sculpted basal lobes with natural asymmetric tilt
    const lobeGeo = new THREE.SphereGeometry(r * 0.56, 28, 24);
    const leftLobe = new THREE.Mesh(lobeGeo, shaftPbrMat);
    leftLobe.position.set(-r * 0.46, -r * 0.84, 0);
    leftLobe.scale.set(1.0, 0.94, 0.96);
    leftLobe.rotation.set(0.08, 0.4, 0.12);
    leftLobe.castShadow = !isSoftwareGl;
    leftLobe.receiveShadow = !isSoftwareGl;

    const rightLobe = new THREE.Mesh(lobeGeo, shaftPbrMat);
    rightLobe.position.set(r * 0.46, -r * 0.84, 0);
    rightLobe.scale.set(1.0, 0.94, 0.96);
    rightLobe.rotation.set(-0.06, 2.6, -0.12);
    rightLobe.castShadow = !isSoftwareGl;
    rightLobe.receiveShadow = !isSoftwareGl;

    // 3. Smooth contoured organic shaft (52-segment LatheGeometry)
    const shaftProfile = [
      new THREE.Vector2(0.0, -r * 0.92),
      new THREE.Vector2(r * 0.36, -r * 0.82),
      new THREE.Vector2(r * 0.43, -r * 0.52),
      new THREE.Vector2(r * 0.455, -r * 0.15),
      new THREE.Vector2(r * 0.46, r * 0.14),
      new THREE.Vector2(r * 0.445, r * 0.44),
      new THREE.Vector2(r * 0.415, r * 0.64),
      new THREE.Vector2(r * 0.355, r * 0.76),
    ];
    const shaftGeo = new THREE.LatheGeometry(shaftProfile, 36);
    const shaftMesh = new THREE.Mesh(shaftGeo, shaftPbrMat);
    shaftMesh.castShadow = !isSoftwareGl;
    shaftMesh.receiveShadow = !isSoftwareGl;

    // 4. Sculpted flared corona ridge ring
    const collarGeo = new THREE.TorusGeometry(r * 0.44, r * 0.082, 16, 36);
    collarGeo.rotateX(Math.PI / 2);
    const collarMesh = new THREE.Mesh(collarGeo, crownPbrMat);
    collarMesh.position.y = r * 0.725;
    collarMesh.scale.set(1.0, 0.92, 1.04);
    collarMesh.castShadow = !isSoftwareGl;
    collarMesh.receiveShadow = !isSoftwareGl;

    // 5. Rounded satin-sheen dome crown cap (52-segment LatheGeometry)
    const capProfile = [
      new THREE.Vector2(r * 0.41, r * 0.70),
      new THREE.Vector2(r * 0.505, r * 0.80),
      new THREE.Vector2(r * 0.495, r * 0.94),
      new THREE.Vector2(r * 0.45, r * 1.10),
      new THREE.Vector2(r * 0.36, r * 1.24),
      new THREE.Vector2(r * 0.23, r * 1.35),
      new THREE.Vector2(r * 0.09, r * 1.415),
      new THREE.Vector2(0.0, r * 1.43),
    ];
    const capGeo = new THREE.LatheGeometry(capProfile, 36);
    const capMesh = new THREE.Mesh(capGeo, crownPbrMat);
    capMesh.castShadow = !isSoftwareGl;
    capMesh.receiveShadow = !isSoftwareGl;

    // 6. Subtle recessed summit slit detail
    const grooveGeo = new THREE.CapsuleGeometry(r * 0.028, r * 0.14, 6, 10);
    grooveGeo.rotateX(Math.PI / 2);
    const grooveMesh = new THREE.Mesh(grooveGeo, fissureMat);
    grooveMesh.position.set(0, r * 1.415, 0);
    grooveMesh.scale.set(0.85, 0.65, 1.0);

    sculptedGroup.add(leftLobe, rightLobe, shaftMesh, collarMesh, capMesh, grooveMesh);
    disposables.push(lobeGeo, shaftGeo, collarGeo, capGeo, grooveGeo);

    // 7. Splashing white debris plume system
    debrisPlume = new DebrisPlumeSystem(r, 120);
    tiltGroup.add(debrisPlume.mesh);
    disposables.push(debrisPlume);

    surfaceMesh = sculptedGroup;
    tiltGroup.add(surfaceMesh);
  } else {
    // 1. Procedural Surface Textures & PBR Material (start at fast 0.35x, upgrade progressively)
    const targetScale = isSoftwareGl ? 0.55 : 1.0;
    const initialScale = Math.min(0.35, targetScale);
    const textures = generatePlanetTextures(
      planet.id,
      planet.surfaceStyle,
      planet.palette,
      Boolean(planet.hasClouds),
      maxAnisotropy,
      initialScale
    );
    texSlot = {
      albedo: textures.albedoMap,
      normal: textures.normalMap,
      roughness: textures.roughnessMap,
      emissive: textures.emissiveMap,
      cityLights: textures.cityLightsMap,
      cloud: textures.cloudMap,
    };
    const slot = texSlot;
    disposables.push({
      dispose: () => {
        slot.albedo.dispose();
        slot.normal.dispose();
        slot.roughness.dispose();
        slot.emissive?.dispose();
        slot.cityLights?.dispose();
        slot.cloud?.dispose();
      },
    });
    if (textures.cloudMap) {
      cloudMap = textures.cloudMap;
    }

    const damageMask = createDamageMaskBuffer(
      isSoftwareGl ? 192 : 256,
      isSoftwareGl ? 96 : 128
    );
    const damageTexture = new THREE.DataTexture(
      damageMask.rgba,
      damageMask.width,
      damageMask.height,
      THREE.RGBAFormat
    );
    damageTexture.magFilter = THREE.LinearFilter;
    damageTexture.minFilter = THREE.LinearFilter;
    damageTexture.wrapS = THREE.RepeatWrapping;
    damageTexture.wrapT = THREE.ClampToEdgeWrapping;
    damageTexture.flipY = false;
    damageTexture.needsUpdate = true;
    disposables.push(damageTexture);

    const isGasGiant =
      planet.surfaceStyle === 'jupiter' ||
      planet.surfaceStyle === 'saturn' ||
      planet.surfaceStyle === 'uranus' ||
      planet.surfaceStyle === 'neptune' ||
      planet.surfaceStyle === 'subneptune';
    const isWaterWorld =
      planet.surfaceStyle === 'earth' ||
      planet.surfaceStyle === 'ocean' ||
      planet.surfaceStyle === 'temperate';

    const surfaceMat = new THREE.MeshStandardMaterial({
      map: textures.albedoMap,
      normalMap: textures.normalMap,
      normalScale: new THREE.Vector2(isGasGiant ? 0.24 : 0.96, isGasGiant ? 0.24 : 0.96),
      roughnessMap: textures.roughnessMap,
      roughness: 0.9,
      metalness: 0.06,
      vertexColors: true,
      ...(textures.emissiveMap
        ? {
            emissive: new THREE.Color('#ff6a2b'),
            emissiveMap: textures.emissiveMap,
            emissiveIntensity: 1.55,
          }
        : {}),
    });

    surfaceUniforms = enhancePlanetSurfaceMaterial(surfaceMat, {
      planetRadius: planet.radiusVisual,
      atmoHex: planet.atmosphereColor,
      atmoIntensity: planet.atmosphereIntensity,
      isWaterWorld,
      isGasGiant,
      cloudMap: cloudMap ?? null,
      cityLightsMap: textures.cityLightsMap ?? null,
      ringTex: ringTex ?? null,
      ringInner: planet.rings ? planet.radiusVisual * planet.rings.innerFactor : 0,
      ringOuter: planet.rings ? planet.radiusVisual * planet.rings.outerFactor : 0,
      ringOpacity: planet.rings ? planet.rings.opacity : 0,
      damageMap: damageTexture,
    });

    const wSegs = isGasGiant || planet.surfaceStyle === 'venus' ? 56 : 84;
    const hSegs = isGasGiant || planet.surfaceStyle === 'venus' ? 40 : 60;
    const surfaceGeo = new THREE.SphereGeometry(planet.radiusVisual, wSegs, hSegs);
    const posAttr = surfaceGeo.attributes.position as THREE.BufferAttribute;
    const uvAttr = surfaceGeo.attributes.uv as THREE.BufferAttribute;
    posAttr.setUsage(THREE.DynamicDrawUsage);

    // Sculpt real 3D mountain ridges, continental relief, and crater bowls from heightmap
    if (!isGasGiant && planet.surfaceStyle !== 'venus') {
      const eW = textures.elevationWidth;
      const eH = textures.elevationHeight;
      const eData = textures.elevationData;
      const posArr = posAttr.array as Float32Array;
      for (let i = 0; i < posAttr.count; i++) {
        const u = ((uvAttr.getX(i) % 1) + 1) % 1;
        const v = 1 - Math.max(0, Math.min(1, uvAttr.getY(i)));
        const sx = Math.min(eW - 1, Math.floor(u * (eW - 1)));
        const sy = Math.min(eH - 1, Math.floor(v * (eH - 1)));
        const h = eData[sy * eW + sx];

        let scaleMult = 1.0;
        if (isWaterWorld) {
          scaleMult = h > 0.5 ? 1.0 + Math.pow((h - 0.5) * 2.0, 1.15) * 0.0042 : 1.0;
        } else {
          scaleMult = 1.0 + (h - 0.45) * 0.0075;
        }
        if (scaleMult > maxTerrainScale) {
          maxTerrainScale = scaleMult;
        }
        const i3 = i * 3;
        posArr[i3] *= scaleMult;
        posArr[i3 + 1] *= scaleMult;
        posArr[i3 + 2] *= scaleMult;
      }
      posAttr.needsUpdate = true;
      surfaceGeo.computeVertexNormals();
      surfaceGeo.computeBoundingSphere();
    }

    // Initialize pure white vertex colors so undamaged PBR albedo texture is untouched
    const colorArray = new Float32Array(posAttr.count * 3).fill(1);
    const colorAttr = new THREE.BufferAttribute(colorArray, 3);
    colorAttr.setUsage(THREE.DynamicDrawUsage);
    surfaceGeo.setAttribute('color', colorAttr);

    const crustBuffer = createPlanetCrustBuffer(
      planet.radiusVisual,
      posAttr.array as Float32Array
    );

    const sphereMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
    sphereMesh.castShadow = false;
    sphereMesh.receiveShadow = false;
    surfaceMesh = sphereMesh;
    tiltGroup.add(surfaceMesh);
    disposables.push(surfaceGeo, surfaceMat);

    const magmaTex = createSharedMagmaTexture();
    const mantleGeo = new THREE.SphereGeometry(planet.radiusVisual * 0.942, 28, 20);
    const mantleMat = new THREE.MeshBasicMaterial({ map: magmaTex, color: 0xffd6b0 });
    const moltenMantleMesh = new THREE.Mesh(mantleGeo, mantleMat);
    moltenMantleMesh.visible = false;
    sphereMesh.add(moltenMantleMesh);

    const coreGeo = new THREE.SphereGeometry(planet.radiusVisual * 0.68, 18, 14);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff0a6 });
    const moltenCoreMesh = new THREE.Mesh(coreGeo, coreMat);
    moltenCoreMesh.visible = false;
    sphereMesh.add(moltenCoreMesh);

    const frostGeo = new THREE.SphereGeometry(planet.radiusVisual * 0.975, 72, 50);
    const frostPosAttr = frostGeo.attributes.position as THREE.BufferAttribute;
    frostPosAttr.setUsage(THREE.DynamicDrawUsage);
    const frostMat = new THREE.MeshStandardMaterial({
      color: 0xdff8ff,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 0.08,
      roughness: 0.28,
      metalness: 0.12,
    });
    const frostShellMesh = new THREE.Mesh(frostGeo, frostMat);
    frostShellMesh.visible = false;
    sphereMesh.add(frostShellMesh);

    disposables.push(mantleGeo, mantleMat, coreGeo, coreMat, frostGeo, frostMat);

    crustDamage = {
      buffer: crustBuffer,
      damageMask,
      damageTexture,
      geometry: surfaceGeo,
      frostGeometry: frostGeo,
      frostShellMesh,
      moltenMantleMesh,
      moltenCoreMesh,
      frostDirty: false,
      lastNormalUpdateMs: 0,
    };
  }

  // 2. Single Surface-Hugging Cumulus Cloud Stratum (zero night-side emissive brightness)
  let cloudMesh: THREE.Mesh | undefined;
  if (planet.hasClouds && cloudMap) {
    const cloudGeo = new THREE.SphereGeometry(planet.radiusVisual * 1.0062, 76, 54);
    const cloudMat = new THREE.MeshStandardMaterial({
      map: cloudMap,
      transparent: true,
      opacity: Math.min(0.62, planet.cloudOpacity ?? 0.54),
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.FrontSide,
      depthWrite: false,
    });
    cloudUniforms.push(
      enhanceCloudLayerMaterial(
        cloudMat,
        planet.radiusVisual,
        'lower',
        surfaceUniforms
      )
    );
    cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    cloudMesh.renderOrder = 2;

    tiltGroup.add(cloudMesh);
    disposables.push(cloudGeo, cloudMat);
  }

  // 3. Physical Rayleigh + Mie Atmospheric Sky-Dome & Curved Horizon Scattering (1.085R BackSide)
  if (planet.atmosphereColor) {
    const atmoRadius = planet.radiusVisual * 1.085;
    const atmoGeo = new THREE.SphereGeometry(atmoRadius, 48, 34);
    atmoHandle = createAtmosphereMaterial(
      planet.atmosphereColor,
      planet.atmosphereIntensity ?? 0.72,
      planet.radiusVisual,
      atmoRadius
    );
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoHandle.material);
    atmoMesh.renderOrder = 3;
    tiltGroup.add(atmoMesh);
    disposables.push(atmoGeo, atmoHandle.material);
  }

  // Schedule non-blocking upgrade from 0.35x startup textures to full target resolution
  if (
    progressiveUpgrades &&
    texSlot &&
    surfaceMesh instanceof THREE.Mesh &&
    surfaceMesh.material instanceof THREE.MeshStandardMaterial
  ) {
    const targetScale = isSoftwareGl ? 0.55 : 1.0;
    const initialScale = Math.min(0.35, targetScale);
    if (targetScale > initialScale) {
      const targetSurfaceMat = surfaceMesh.material;
      const targetSurfaceUniforms = surfaceUniforms;
      const targetCloudMesh = cloudMesh;
      const slot = texSlot;
      progressiveUpgrades.push(() => {
        const full = generatePlanetTextures(
          planet.id,
          planet.surfaceStyle,
          planet.palette,
          Boolean(planet.hasClouds),
          maxAnisotropy,
          targetScale
        );

        const oldAlbedo = slot.albedo;
        const oldNormal = slot.normal;
        const oldRoughness = slot.roughness;
        const oldEmissive = slot.emissive;
        const oldCityLights = slot.cityLights;
        const oldCloud = slot.cloud;

        slot.albedo = full.albedoMap;
        slot.normal = full.normalMap;
        slot.roughness = full.roughnessMap;
        slot.emissive = full.emissiveMap;
        slot.cityLights = full.cityLightsMap;
        slot.cloud = full.cloudMap;

        targetSurfaceMat.map = full.albedoMap;
        targetSurfaceMat.normalMap = full.normalMap;
        targetSurfaceMat.roughnessMap = full.roughnessMap;
        if (full.emissiveMap) {
          targetSurfaceMat.emissiveMap = full.emissiveMap;
        }
        full.albedoMap.needsUpdate = true;
        full.normalMap.needsUpdate = true;
        full.roughnessMap.needsUpdate = true;
        if (full.emissiveMap) full.emissiveMap.needsUpdate = true;

        if (targetSurfaceUniforms) {
          if (full.cloudMap) {
            full.cloudMap.needsUpdate = true;
            targetSurfaceUniforms.uCloudMap.value = full.cloudMap;
          }
          if (full.cityLightsMap) {
            full.cityLightsMap.needsUpdate = true;
            targetSurfaceUniforms.uCityLightsMap.value = full.cityLightsMap;
          }
        }
        if (targetCloudMesh && full.cloudMap) {
          const cloudMat = targetCloudMesh.material as THREE.MeshStandardMaterial;
          cloudMat.map = full.cloudMap;
        }

        oldAlbedo.dispose();
        oldNormal.dispose();
        oldRoughness.dispose();
        oldEmissive?.dispose();
        oldCityLights?.dispose();
        oldCloud?.dispose();
      });
    }
  }

  let ringMesh: THREE.Mesh | undefined;
  let ringDamageMask: RingDamageMask | undefined;
  let ringDamageTexture: THREE.DataTexture | undefined;
  let ringInnerRadius: number | undefined;
  let ringOuterRadius: number | undefined;
  if (planet.rings && ringTex) {
    const ringInner = planet.radiusVisual * planet.rings.innerFactor;
    const ringOuter = planet.radiusVisual * planet.rings.outerFactor;
    ringInnerRadius = ringInner;
    ringOuterRadius = ringOuter;
    const ringGeo = createRadialRingGeometry(ringInner, ringOuter, 128);
    ringGeo.rotateX(-Math.PI / 2);
    ringDamageMask = createRingDamageMask(32, 128);
    ringDamageTexture = new THREE.DataTexture(
      ringDamageMask.data,
      ringDamageMask.radialRes,
      ringDamageMask.angularRes,
      THREE.RGBAFormat
    );
    ringDamageTexture.wrapS = THREE.ClampToEdgeWrapping;
    ringDamageTexture.wrapT = THREE.RepeatWrapping;
    ringDamageTexture.magFilter = THREE.LinearFilter;
    ringDamageTexture.minFilter = THREE.LinearFilter;
    ringDamageTexture.needsUpdate = true;
    ringHandle = createPlanetaryRingMaterial(
      ringTex,
      planet.rings.opacity,
      planet.radiusVisual,
      ringDamageTexture
    );
    ringMesh = new THREE.Mesh(ringGeo, ringHandle.material);
    ringMesh.renderOrder = 4;
    tiltGroup.add(ringMesh);
    disposables.push(ringGeo, ringHandle.material, ringDamageTexture);
  }

  // 5. Axial Spin Pole Spindle & Focus Reticle Ring (instrument accent shown when focused)
  const axisGroup = new THREE.Group();
  const isElongated = planet.shapeVariant === 'phallic';
  const poleLen = planet.radiusVisual * (isElongated ? 3.85 : 2.8);
  const poleGeo = new THREE.CylinderGeometry(0.16, 0.16, poleLen, 8);
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.7,
    roughness: 0.25,
    transparent: true,
    opacity: 0.65,
  });
  const poleMesh = new THREE.Mesh(poleGeo, poleMat);
  axisGroup.add(poleMesh);

  // North/South Pole Cap Finials
  const capGeo = new THREE.ConeGeometry(0.6, 1.65, 8);
  const northCap = new THREE.Mesh(capGeo, poleMat);
  northCap.position.y = poleLen * 0.5 + 0.76;
  const southCap = new THREE.Mesh(capGeo, poleMat);
  southCap.rotation.x = Math.PI;
  southCap.position.y = -poleLen * 0.5 - 0.76;
  axisGroup.add(northCap, southCap);
  axisGroup.visible = false;
  tiltGroup.add(axisGroup);
  disposables.push(poleGeo, capGeo, poleMat);

  // Precision Selection Ring (horizontally aligned around planet when hovered/focused)
  const selRadius = planet.rings
    ? planet.radiusVisual * (planet.rings.outerFactor + 0.28)
    : planet.radiusVisual * (isElongated ? 2.15 : 1.65);
  const selGeo = new THREE.RingGeometry(selRadius, selRadius + 1.1, 72);
  selGeo.rotateX(-Math.PI / 2);
  const selMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const focusRingMesh = new THREE.Mesh(selGeo, selMat);
  rootGroup.add(focusRingMesh);
  disposables.push(selGeo, selMat);

  // 6. Natural Satellites (Moons)
  const moons: BuiltMoon[] = [];
  if (planet.moons && planet.moons.length > 0) {
    planet.moons.forEach((mData) => {
      const orbitPivot = new THREE.Group();
      const isVaginaMoon = mData.shapeVariant === 'vagina';
      if (!isVaginaMoon) {
        orbitPivot.rotation.z = THREE.MathUtils.degToRad(mData.inclinationDeg);
      }

      // Moon orbital track
      let mOrbitGeo: THREE.BufferGeometry;
      let orbitSim: VaginaOrbitSimulator | undefined;
      let trailPositions: Float32Array | undefined;
      let trailPointCount: number | undefined;

      if (isVaginaMoon) {
        orbitSim = new VaginaOrbitSimulator(planet.radiusVisual / 0.96);
        trailPointCount = 140;
        trailPositions = new Float32Array(trailPointCount * 3);
        orbitSim.fillDynamicTrail(0, trailPositions, trailPointCount);
        mOrbitGeo = new THREE.BufferGeometry();
        const posAttr = new THREE.BufferAttribute(trailPositions, 3);
        posAttr.setUsage(THREE.DynamicDrawUsage);
        mOrbitGeo.setAttribute('position', posAttr);
        mOrbitGeo.computeBoundingSphere();
      } else {
        const pts: THREE.Vector3[] = [];
        const segs = 64;
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          pts.push(
            new THREE.Vector3(
              Math.cos(a) * mData.orbitRadiusVisual,
              0,
              Math.sin(a) * mData.orbitRadiusVisual
            )
          );
        }
        mOrbitGeo = new THREE.BufferGeometry().setFromPoints(pts);
      }
      const mOrbitMat = new THREE.LineBasicMaterial({
        color: isVaginaMoon ? 0xe58ca0 : 0x94a3b8,
        transparent: true,
        opacity: isVaginaMoon ? 0.38 : 0.25,
      });
      const mOrbitLine = new THREE.Line(mOrbitGeo, mOrbitMat);
      if (isVaginaMoon) {
        mOrbitLine.frustumCulled = false;
      }
      orbitPivot.add(mOrbitLine);
      disposables.push(mOrbitGeo, mOrbitMat);

      let mMesh: THREE.Object3D;
      let mMaterial: THREE.MeshStandardMaterial | undefined;
      let vaginaParts: VaginaMoonParts | undefined;
      if (isVaginaMoon && orbitSim) {
        const builtMoon = buildVaginaMoonAssembly(
          mData.radiusVisual,
          maxAnisotropy,
          isSoftwareGl,
          true,
          disposables
        );
        const initPose: VaginaMoonPose = {
          position: new THREE.Vector3(),
          quaternion: new THREE.Quaternion(),
          stretchAmount: 0,
          thrustPulse: 0,
          engulfmentFactor: 0,
          isClimaxWindow: false,
        };
        orbitSim.evaluateAt(0, initPose);
        builtMoon.group.position.copy(initPose.position);
        builtMoon.group.quaternion.copy(initPose.quaternion);

        mMesh = builtMoon.group;
        vaginaParts = builtMoon.parts;
      } else {
        const mTextures = generatePlanetTextures(
          mData.id,
          'rocky',
          [mData.color, mData.secondaryColor, '#e2e0db'],
          false,
          maxAnisotropy,
          isSoftwareGl ? 0.28 : 0.38
        );
        disposables.push(mTextures.albedoMap, mTextures.normalMap, mTextures.roughnessMap);
        const mGeo = new THREE.SphereGeometry(mData.radiusVisual, 20, 16);
        const mMat = new THREE.MeshStandardMaterial({
          map: mTextures.albedoMap,
          normalMap: mTextures.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: mTextures.roughnessMap,
          roughness: 0.9,
          metalness: 0.05,
        });
        mMaterial = mMat;
        mMesh = new THREE.Mesh(mGeo, mMat);
        mMesh.position.set(
          Math.cos(mData.initialAngleRad) * mData.orbitRadiusVisual,
          0,
          Math.sin(mData.initialAngleRad) * mData.orbitRadiusVisual
        );
        disposables.push(mGeo, mMat);
      }

      orbitPivot.add(mMesh);
      if (isVaginaMoon) {
        tiltGroup.add(orbitPivot);
      } else {
        rootGroup.add(orbitPivot);
      }

      moons.push({
        data: mData,
        orbitPivot,
        mesh: mMesh,
        material: mMaterial,
        vaginaParts,
        orbitSim,
        trailPositions,
        trailPointCount,
        orbitLine: mOrbitLine,
      });
    });
  }

  // 7. Generous Invisible Raycast Proxy Sphere (Layer 1)
  const hitRadius = Math.max(
    isElongated ? 1.85 : 1.25,
    planet.radiusVisual * (isElongated ? 2.15 : 1.85)
  );
  const proxyGeo = new THREE.SphereGeometry(hitRadius, 14, 14);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const proxyMesh = new THREE.Mesh(proxyGeo, proxyMat);
  proxyMesh.layers.set(1);
  proxyMesh.userData = { bodyId: planet.id, bodyKind: 'planet' };
  rootGroup.add(proxyMesh);
  disposables.push(proxyGeo, proxyMat);

  // 8. 3D Keplerian Orbit Line
  const orbitPoints = buildOrbitCurvePoints(planet, 128);
  const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPoints);
  const orbitMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color(planet.swatchColor),
    transparent: true,
    opacity: 0.34,
  });
  const orbitLine = new THREE.Line(orbitGeo, orbitMaterial);
  disposables.push(orbitGeo, orbitMaterial);

  return {
    data: planet,
    rootGroup,
    tiltGroup,
    surfaceMesh,
    crustDamage,
    cloudMesh,
    surfaceUniforms,
    cloudUniforms: cloudUniforms.length > 0 ? cloudUniforms : undefined,
    atmoHandle,
    ringHandle,
    ringMesh,
    ringDamageMask,
    ringDamageTexture,
    ringInnerRadius,
    ringOuterRadius,
    maxTerrainScale,
    focusRingMesh,
    axisGroup,
    orbitLine,
    orbitMaterial,
    proxyMesh,
    moons,
    debrisPlume,
  };
}

/**
 * Builds the composite mechanical Orrery outer compass ring & ecliptic coordinate plane.
 */
function buildEclipticStage(
  system: StarSystemData,
  maxAnisotropy: number,
  disposables: { dispose: () => void }[]
): {
  eclipticGroup: THREE.Group;
  eclipticMaterials: { mat: THREE.Material; baseOpacity: number }[];
  habitableZoneMesh: THREE.Mesh;
} {
  const eclipticGroup = new THREE.Group();
  const outerR = system.eclipticOuterRadius;
  const eclipticMaterials: { mat: THREE.Material; baseOpacity: number }[] = [];

  // 1. Ecliptic Coordinate Dial Plane (offset below orbital plane to eliminate Z-fighting)
  const dialGeo = new THREE.CircleGeometry(outerR, 128);
  dialGeo.rotateX(-Math.PI / 2);
  const dialTex = generateEclipticDialTexture(maxAnisotropy);
  const dialMat = new THREE.MeshBasicMaterial({
    map: dialTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  eclipticMaterials.push({ mat: dialMat, baseOpacity: 0.72 });
  const dialMesh = new THREE.Mesh(dialGeo, dialMat);
  dialMesh.position.y = -0.3;
  eclipticGroup.add(dialMesh);
  disposables.push(dialGeo, dialTex, dialMat);

  // 2. Outer Mechanical Armillary Rim (Composite multi-material brushed titanium + brass accents)
  const rimTitaniumMat = new THREE.MeshStandardMaterial({
    color: 0x262f3f,
    metalness: 0.88,
    roughness: 0.36,
    transparent: true,
    opacity: 0.88,
  });
  const rimBrassMat = new THREE.MeshPhysicalMaterial({
    color: 0xc89a4d,
    metalness: 0.94,
    roughness: 0.2,
    clearcoat: 0.4,
    transparent: true,
    opacity: 0.88,
  });
  eclipticMaterials.push(
    { mat: rimTitaniumMat, baseOpacity: 0.88 },
    { mat: rimBrassMat, baseOpacity: 0.88 }
  );
  disposables.push(rimTitaniumMat, rimBrassMat);

  const outerTorusGeo = new THREE.TorusGeometry(outerR + 18.0, 5.6, 12, 128);
  outerTorusGeo.rotateX(Math.PI / 2);
  const outerTorus = new THREE.Mesh(outerTorusGeo, rimTitaniumMat);
  outerTorus.position.y = -1.2;
  eclipticGroup.add(outerTorus);
  disposables.push(outerTorusGeo);

  const innerTrimGeo = new THREE.TorusGeometry(outerR + 3.2, 1.5, 10, 128);
  innerTrimGeo.rotateX(Math.PI / 2);
  const innerTrim = new THREE.Mesh(innerTrimGeo, rimBrassMat);
  innerTrim.position.y = -0.4;
  eclipticGroup.add(innerTrim);
  disposables.push(innerTrimGeo);

  // 72 Instanced Brass Degree Indices around the Armillary Ring
  const tickGeo = new THREE.BoxGeometry(14.4, 3.0, 2.6);
  const tickCount = 72;
  const tickInst = new THREE.InstancedMesh(tickGeo, rimBrassMat, tickCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < tickCount; i++) {
    const angle = (i / tickCount) * Math.PI * 2;
    const isMajor = i % 6 === 0;
    const r = outerR + 18.0;
    dummy.position.set(Math.cos(angle) * r, 0.8, Math.sin(angle) * r);
    dummy.rotation.set(0, -angle, 0);
    dummy.scale.set(isMajor ? 1.85 : 0.9, isMajor ? 1.4 : 0.8, isMajor ? 1.4 : 0.85);
    dummy.updateMatrix();
    tickInst.setMatrixAt(i, dummy.matrix);
  }
  tickInst.instanceMatrix.needsUpdate = true;
  tickInst.computeBoundingSphere();
  eclipticGroup.add(tickInst);
  disposables.push(tickGeo);

  // 4 Cardinal Sighting Brackets on the Armillary Ring
  const bracketGeo = new THREE.BoxGeometry(36.0, 8.8, 13.6);
  disposables.push(bracketGeo);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const bracket = new THREE.Mesh(bracketGeo, rimTitaniumMat);
    bracket.position.set(
      Math.cos(angle) * (outerR + 26.4),
      -0.4,
      Math.sin(angle) * (outerR + 26.4)
    );
    bracket.rotation.y = -angle;
    eclipticGroup.add(bracket);
  }

  // 3. Habitable Zone Annular Shader Ring
  const [hzIn, hzOut] = system.habitableZoneVisual;
  const hzGeo = createRadialRingGeometry(hzIn, hzOut, 128);
  hzGeo.rotateX(-Math.PI / 2);
  const hzMat = createHabitableZoneMaterial();
  const habitableZoneMesh = new THREE.Mesh(hzGeo, hzMat);
  habitableZoneMesh.position.y = -0.4;
  habitableZoneMesh.renderOrder = 1;
  disposables.push(hzGeo, hzMat);

  return { eclipticGroup, eclipticMaterials, habitableZoneMesh };
}

function buildAsteroidBelt(
  belt: BeltConfig,
  disposables: { dispose: () => void }[]
): BuiltBelt {
  const geo = new THREE.DodecahedronGeometry(2.6, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.14,
    flatShading: true,
  });

  const instanceCount = Math.min(belt.count, 320);
  const mesh = new THREE.InstancedMesh(geo, mat, instanceCount);
  const dummy = new THREE.Object3D();
  const cA = new THREE.Color(belt.colorA);
  const cB = new THREE.Color(belt.colorB);
  const tmpColor = new THREE.Color();
  const localPositions = new Float32Array(instanceCount * 3);
  const radii = new Float32Array(instanceCount);
  const initMatrices: THREE.Matrix4[] = [];

  let s = 13379;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < instanceCount; i++) {
    const angle = rand() * Math.PI * 2;
    const radialT = (rand() + rand()) * 0.5;
    const r = belt.innerRadiusVisual + radialT * (belt.outerRadiusVisual - belt.innerRadiusVisual);
    const y = (rand() - 0.5) * 2 * belt.verticalSpread;
    const px = Math.cos(angle) * r;
    const pz = Math.sin(angle) * r;

    dummy.position.set(px, y, pz);
    dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    const sx = 0.55 + rand() * 1.35;
    const sy = 0.45 + rand() * 0.95;
    const sz = 0.55 + rand() * 1.25;
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    initMatrices.push(dummy.matrix.clone());

    localPositions[i * 3] = px;
    localPositions[i * 3 + 1] = y;
    localPositions[i * 3 + 2] = pz;
    radii[i] = Math.max(sx, sy, sz) * 3.4;

    tmpColor.copy(cA).lerp(cB, rand());
    mesh.setColorAt(i, tmpColor);
  }

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  disposables.push(mesh, geo, mat);

  return {
    mesh,
    state: createBeltDestructionState(
      belt.innerRadiusVisual,
      belt.outerRadiusVisual,
      localPositions,
      radii
    ),
    initMatrices,
  };
}

/**
 * Builds an entire star system hierarchy ready to mount into the Three.js scene.
 */
export function buildStarSystem(
  system: StarSystemData,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  opts?: { shouldDeferUpgrade?: () => boolean }
): BuiltSystem {
  const systemGroup = new THREE.Group();
  systemGroup.name = `system-${system.id}`;
  const disposables: { dispose: () => void }[] = [];
  const raycastProxies: THREE.Object3D[] = [];
  const progressiveUpgrades: (() => void)[] = [];

  // Host star
  const star = buildStarAssembly(system.star, disposables);
  systemGroup.add(star.rootGroup);
  raycastProxies.push(star.proxyMesh);

  // Orbits container
  const orbitsGroup = new THREE.Group();
  systemGroup.add(orbitsGroup);

  // Planets
  const planets: BuiltPlanet[] = [];
  for (const pData of system.planets) {
    const built = buildPlanetAssembly(
      pData,
      maxAnisotropy,
      isSoftwareGl,
      disposables,
      progressiveUpgrades
    );
    systemGroup.add(built.rootGroup);
    orbitsGroup.add(built.orbitLine);
    raycastProxies.push(built.proxyMesh);
    planets.push(built);
  }

  // Schedule non-blocking progressive texture upgrades (1 planet per idle frame)
  if (progressiveUpgrades.length > 0 && typeof window !== 'undefined') {
    let cancelled = false;
    let idleHandle: number | null = null;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    const rIC = (
      window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      }
    ).requestIdleCallback;
    const cIC = (
      window as Window & {
        cancelIdleCallback?: (id: number) => void;
      }
    ).cancelIdleCallback;

    const scheduleNext = () => {
      if (cancelled || progressiveUpgrades.length === 0) return;
      const runNext = () => {
        idleHandle = null;
        timeoutHandle = null;
        if (cancelled || progressiveUpgrades.length === 0) return;
        if (opts?.shouldDeferUpgrade?.()) {
          timeoutHandle = setTimeout(scheduleNext, 200);
          return;
        }
        const task = progressiveUpgrades.shift();
        if (task) task();
        scheduleNext();
      };
      if (typeof rIC === 'function') {
        idleHandle = rIC(runNext, { timeout: 250 });
      } else {
        timeoutHandle = setTimeout(runNext, 16);
      }
    };

    disposables.push({
      dispose: () => {
        cancelled = true;
        progressiveUpgrades.length = 0;
        if (idleHandle !== null && typeof cIC === 'function') {
          cIC(idleHandle);
          idleHandle = null;
        }
        if (timeoutHandle !== null) {
          clearTimeout(timeoutHandle);
          timeoutHandle = null;
        }
      },
    });
    scheduleNext();
  }

  // Ecliptic plane, Armillary ring & Habitable Zone
  const { eclipticGroup, eclipticMaterials, habitableZoneMesh } = buildEclipticStage(
    system,
    maxAnisotropy,
    disposables
  );
  systemGroup.add(eclipticGroup);
  systemGroup.add(habitableZoneMesh);

  let beltMesh: THREE.InstancedMesh | undefined;
  let beltData: BuiltBelt | undefined;
  let beltAngularSpeed = 0;
  if (system.belt) {
    beltData = buildAsteroidBelt(system.belt, disposables);
    beltMesh = beltData.mesh;
    beltAngularSpeed = system.belt.angularSpeed;
    systemGroup.add(beltMesh);
  }

  return {
    systemGroup,
    star,
    planets,
    orbitsGroup,
    habitableZoneMesh,
    eclipticGroup,
    eclipticMaterials,
    beltMesh,
    beltData,
    beltAngularSpeed,
    raycastProxies,
    disposables,
  };
}

/**
 * Creates a deep-space multi-spectral circular starfield background with realistic power-law
 * magnitudes, subtle Milky Way galactic band, and brightness dimming near sunlit worlds.
 */
export function buildBackgroundStarfield(isSoftwareGl = false): {
  group: THREE.Group;
  setBrightGlare: (glare: number) => void;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const count = isSoftwareGl ? 1500 : 3200;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  const spectralPalette = [
    new THREE.Color('#9ec4ff'), // O/B blue-white
    new THREE.Color('#dce9ff'), // A white-blue
    new THREE.Color('#fffaf0'), // F/G warm white
    new THREE.Color('#ffd59e'), // K amber
    new THREE.Color('#ffb088'), // M red-orange
  ];

  // Galactic frame basis matching createMilkyWayMaterial (gNorm = normalize(0.42, 0.56, -0.71))
  const gNorm = new THREE.Vector3(0.42, 0.56, -0.71).normalize();
  const gU = new THREE.Vector3(0, 1, 0).cross(gNorm).normalize();
  const gV = new THREE.Vector3().crossVectors(gNorm, gU).normalize();
  const starDir = new THREE.Vector3();

  let s = 84721;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const inBand = i < count * 0.36;
    if (inBand) {
      const lon = rand() * Math.PI * 2;
      // Gaussian-like concentration near galactic equator
      const lat = ((rand() + rand() + rand()) / 3 - 0.5) * 0.42;
      const cosB = Math.cos(lat);
      starDir
        .set(0, 0, 0)
        .addScaledVector(gU, cosB * Math.cos(lon))
        .addScaledVector(gV, cosB * Math.sin(lon))
        .addScaledVector(gNorm, Math.sin(lat))
        .normalize();
    } else {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      starDir.set(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta)
      );
    }

    const radius = 11500 + rand() * 7500;
    positions[i * 3] = starDir.x * radius;
    positions[i * 3 + 1] = starDir.y * radius;
    positions[i * 3 + 2] = starDir.z * radius;

    const col = spectralPalette[Math.floor(rand() * spectralPalette.length)];
    // Power-law brightness distribution: mostly faint pinpoint stars + sparse bright navigation stars
    const mag = Math.pow(rand(), 2.8);
    const brightness = 0.22 + mag * 0.92;
    colors[i * 3] = col.r * brightness;
    colors[i * 3 + 1] = col.g * brightness;
    colors[i * 3 + 2] = col.b * brightness;
    sizes[i] = 1.6 + mag * 4.4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const starShader = createStarfieldMaterial();
  const points = new THREE.Points(geo, starShader.material);
  points.frustumCulled = false;
  group.add(points);

  const mwGeo = new THREE.SphereGeometry(20500, 28, 20);
  const mwShader = createMilkyWayMaterial();
  const mwMesh = new THREE.Mesh(mwGeo, mwShader.material);
  mwMesh.frustumCulled = false;
  mwMesh.renderOrder = -2;
  group.add(mwMesh);

  return {
    group,
    setBrightGlare: (glare: number) => {
      const g = Math.max(0, Math.min(1, glare));
      starShader.uniforms.uBrightGlare.value = g;
      mwShader.uniforms.uBrightGlare.value = g;
    },
    dispose: () => {
      geo.dispose();
      starShader.material.dispose();
      mwGeo.dispose();
      mwShader.material.dispose();
    },
  };
}

export function buildVaginaMoonAssembly(
  r: number,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  fog: boolean,
  disposables: { dispose: () => void }[],
  texSize = 512
): { group: THREE.Group; parts: VaginaMoonParts } {
  const group = new THREE.Group();
  const vTex = generateVaginaMoonTextures(maxAnisotropy, texSize);
  disposables.push(
    vTex.outerAlbedo,
    vTex.outerBump,
    vTex.outerRoughness,
    vTex.foldAlbedo,
    vTex.foldBump,
    vTex.tunnelAlbedo,
    vTex.tunnelBump,
    vTex.tunnelRoughness
  );

  const bumpMult = fog ? 1 : 6;
  const outerShellMat = isSoftwareGl
    ? new THREE.MeshStandardMaterial({
        map: vTex.outerAlbedo,
        bumpMap: vTex.outerBump,
        bumpScale: 0.032 * bumpMult,
        roughnessMap: vTex.outerRoughness,
        roughness: 0.72,
        metalness: 0.02,
        fog,
      })
    : new THREE.MeshPhysicalMaterial({
        map: vTex.outerAlbedo,
        bumpMap: vTex.outerBump,
        bumpScale: 0.032 * bumpMult,
        roughnessMap: vTex.outerRoughness,
        roughness: 0.72,
        metalness: 0.02,
        sheen: 0.54,
        sheenRoughness: 0.58,
        sheenColor: new THREE.Color('#f7d8de'),
        clearcoat: 0.14,
        clearcoatRoughness: 0.5,
        fog,
      });
  const innerFoldMat = isSoftwareGl
    ? new THREE.MeshStandardMaterial({
        map: vTex.foldAlbedo,
        bumpMap: vTex.foldBump,
        bumpScale: 0.03 * bumpMult,
        roughness: 0.36,
        metalness: 0.02,
        fog,
      })
    : new THREE.MeshPhysicalMaterial({
        map: vTex.foldAlbedo,
        bumpMap: vTex.foldBump,
        bumpScale: 0.03 * bumpMult,
        roughness: 0.36,
        metalness: 0.02,
        sheen: 0.44,
        sheenRoughness: 0.38,
        sheenColor: new THREE.Color('#ffb8c7'),
        clearcoat: 0.54,
        clearcoatRoughness: 0.22,
        fog,
      });
  const cavityMat = isSoftwareGl
    ? new THREE.MeshStandardMaterial({
        map: vTex.tunnelAlbedo,
        bumpMap: vTex.tunnelBump,
        bumpScale: 0.085 * bumpMult,
        roughnessMap: vTex.tunnelRoughness,
        roughness: 0.26,
        metalness: 0.02,
        side: THREE.DoubleSide,
        fog,
      })
    : new THREE.MeshPhysicalMaterial({
        map: vTex.tunnelAlbedo,
        bumpMap: vTex.tunnelBump,
        bumpScale: 0.085 * bumpMult,
        roughnessMap: vTex.tunnelRoughness,
        roughness: 0.26,
        metalness: 0.02,
        clearcoat: 0.78,
        clearcoatRoughness: 0.16,
        side: THREE.DoubleSide,
        fog,
      });
  disposables.push(outerShellMat, innerFoldMat, cavityMat);

  const outerR = r * VAGINA_MOON_CLEARANCE_PROFILE.outerShellRadiusRatio;
  const openR = r * VAGINA_MOON_CLEARANCE_PROFILE.openingInnerRadiusRatio;
  const cavityDepth = r * VAGINA_MOON_CLEARANCE_PROFILE.cavityDepthRatio;
  const bodyGeo = new THREE.SphereGeometry(outerR, 48, 36);
  const posAttr = bodyGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    let vx = posAttr.getX(i);
    let vy = posAttr.getY(i);
    let vz = posAttr.getZ(i);

    const nx = vx / outerR;
    const ny = vy / outerR;
    const nz = vz / outerR;

    vx *= 1.02;
    vy *= 1.12;
    vz *= 1.16;

    const frontMask = THREE.MathUtils.smoothstep(nz, 0.08, 0.92);
    if (frontMask > 0) {
      const radRatio = Math.hypot(nx / 0.78, ny / 0.86);
      const insideOpening = 1 - THREE.MathUtils.smoothstep(radRatio, 0.72, 1.04);
      const targetCavityZ = -cavityDepth * (0.92 + 0.08 * (1 - Math.min(1, radRatio)));
      vz = THREE.MathUtils.lerp(vz, targetCavityZ, insideOpening * frontMask);

      const lipRidge =
        Math.exp(-Math.pow((radRatio - 0.98) / 0.22, 2)) *
        Math.exp(-Math.pow(ny / 0.95, 2));
      vz += lipRidge * r * 0.22 * frontMask;
      vx += Math.sign(nx) * lipRidge * r * 0.08 * frontMask;
    }

    const backMask = THREE.MathUtils.smoothstep(-nz, 0.05, 0.92);
    vz -= backMask * r * 0.24;
    const organicWave = Math.sin(nx * 4.8 + ny * 3.1) * 0.02 * r;
    vx += organicWave * (1 - frontMask);
    vy += Math.cos(ny * 4.2 - nz * 2.6) * 0.018 * r * (1 - frontMask);

    posAttr.setXYZ(i, vx, vy, vz);
  }
  bodyGeo.computeVertexNormals();
  const bodyMesh = new THREE.Mesh(bodyGeo, outerShellMat);
  bodyMesh.castShadow = fog && !isSoftwareGl;
  bodyMesh.receiveShadow = fog && !isSoftwareGl;

  const innerCanalProfile = [
    new THREE.Vector2(openR, r * 0.94),
    new THREE.Vector2(openR * 0.96, r * 0.42),
    new THREE.Vector2(openR * 0.92, -r * 0.35),
    new THREE.Vector2(openR * 0.84, -cavityDepth * 0.86),
    new THREE.Vector2(0.0, -cavityDepth),
  ];
  const innerLinerGeo = new THREE.LatheGeometry(innerCanalProfile, 34);
  innerLinerGeo.rotateX(Math.PI / 2);
  innerLinerGeo.scale(1.0, 1.08, 1.0);
  const innerLinerMesh = new THREE.Mesh(innerLinerGeo, cavityMat);

  const rimGeo = new THREE.TorusGeometry(openR * 1.02, r * 0.072, 14, 34);
  rimGeo.scale(1.0, 1.08, 0.72);
  const rim = new THREE.Mesh(rimGeo, innerFoldMat);
  rim.position.z = r * 0.9;

  const outerX = r * VAGINA_MOON_CLEARANCE_PROFILE.outerFoldOffsetRatio;
  const innerX = r * VAGINA_MOON_CLEARANCE_PROFILE.innerFoldOffsetRatio;

  const outerFoldGeo = new THREE.SphereGeometry(r * 0.48, 24, 18);
  const leftOuter = new THREE.Mesh(outerFoldGeo, outerShellMat);
  leftOuter.position.set(-outerX, 0, r * 0.94);
  leftOuter.scale.set(0.52, 1.72, 0.56);
  leftOuter.rotation.z = 0.06;

  const rightOuter = new THREE.Mesh(outerFoldGeo, outerShellMat);
  rightOuter.position.set(outerX, 0, r * 0.94);
  rightOuter.scale.set(0.52, 1.72, 0.56);
  rightOuter.rotation.z = -0.06;

  const innerFoldGeo = new THREE.SphereGeometry(r * 0.3, 20, 16);
  const leftInner = new THREE.Mesh(innerFoldGeo, innerFoldMat);
  leftInner.position.set(-innerX, -r * 0.02, r * 1.0);
  leftInner.scale.set(0.36, 1.56, 0.46);

  const rightInner = new THREE.Mesh(innerFoldGeo, innerFoldMat);
  rightInner.position.set(innerX, -r * 0.02, r * 1.0);
  rightInner.scale.set(0.36, 1.56, 0.46);

  const hoodGeo = new THREE.SphereGeometry(r * 0.25, 18, 14);
  const hood = new THREE.Mesh(hoodGeo, outerShellMat);
  hood.position.set(0, r * 0.92, r * 0.96);
  hood.scale.set(1.08, 0.72, 0.72);

  const pearlGeo = new THREE.SphereGeometry(r * 0.115, 16, 12);
  const pearl = new THREE.Mesh(pearlGeo, innerFoldMat);
  pearl.position.set(0, r * 0.8, r * 1.06);

  group.add(
    bodyMesh,
    innerLinerMesh,
    rim,
    leftOuter,
    rightOuter,
    leftInner,
    rightInner,
    hood,
    pearl
  );
  disposables.push(
    bodyGeo,
    innerLinerGeo,
    rimGeo,
    outerFoldGeo,
    innerFoldGeo,
    hoodGeo,
    pearlGeo
  );

  const vaginaCfg = assetManifest.vaginaMoon;
  if (vaginaCfg && vaginaCfg.ready && typeof vaginaCfg.url === 'string' && vaginaCfg.url.length > 0) {
    let assemblyDisposed = false;
    disposables.push({
      dispose: () => {
        assemblyDisposed = true;
      },
    });
    const rot = vaginaCfg.rotDeg ?? [0, 0, 0];
    const euler = new THREE.Euler(
      THREE.MathUtils.degToRad(rot[0] ?? 0),
      THREE.MathUtils.degToRad(rot[1] ?? 0),
      THREE.MathUtils.degToRad(rot[2] ?? 0)
    );
    const targetDim = r * (vaginaCfg.scaleMul ?? 2.48);
    void sharedGlbAssetManager.cloneCentered(vaginaCfg.url, targetDim, euler).then((glbGroup) => {
      if (!glbGroup || assemblyDisposed) return;
      glbGroup.position.z = r * (vaginaCfg.zOffsetRatio ?? 0);
      glbGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = fog && !isSoftwareGl;
        mesh.receiveShadow = fog && !isSoftwareGl;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (let i = 0; i < mats.length; i++) {
          const mat = mats[i] as THREE.MeshStandardMaterial;
          if (!mat) continue;
          mat.fog = fog;
          mat.side = THREE.DoubleSide;
          mat.needsUpdate = true;
        }
      });
      for (let i = 0; i < group.children.length; i++) {
        group.children[i].visible = false;
      }
      group.add(glbGroup);
      group.userData.glbActive = true;
      group.userData.glbRoot = glbGroup;
    });
  }

  return {
    group,
    parts: {
      leftOuter,
      rightOuter,
      leftInner,
      rightInner,
      rim,
      hood,
      pearl,
      baseRadius: r,
    },
  };
}
