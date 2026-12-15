import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { PlanetData, StarSystemData } from '../data/systems';
import {
  buildBackgroundStarfield,
  buildStarSystem,
  type BuiltMoon,
  type BuiltPlanet,
  type BuiltSystem,
} from './builders';
import { resolveOrbitalMovement, type OrbitalSphereCollider } from './collisions';
import {
  createGravitationalLensingPass,
  type GravitationalLensingPassHandle,
} from './dualKawaseBloom';
import { evaluateKeplerOrbit, type LiveOrbitalState } from './kepler';
import { sharedGlbAssetManager } from './glbAssetManager';
import {
  createPlanetCivilization,
  formatPopulationCount,
  updatePlanetCivilization,
  type PlanetCivilizationState,
  type PlanetPopulationSnapshot,
} from './orbitalCivilization';
import {
  BASE_SPACE_FOV_DEG,
  computeDescentMetrics,
  computeLogZoomDistance,
  computeOrbitFocusPosition,
  computeSpaceFlightRamp,
  computeStarApproachMetrics,
  computeSunlitOrbitAzimuth,
  getPlanetEntryThreshold,
  stepCriticallyDampedSpring,
} from './orbitalCameraMath';
import {
  OrbitalWeaponSystem,
  type PlanetHitMeta,
  type SpaceEnvironmentHooks,
  type SpaceRayHit,
} from './orbitalWeaponsFx';
import {
  applyAxialWobbleImpulse,
  computeRailgunCharge,
  computeTrenchSamplePoints,
  createAxialWobbleState,
  evaluateCryoShatter,
  stepAxialWobble,
  type AxialWobbleState,
} from './orbitalWeaponMechanics';
import {
  applySurfaceCrater,
  applySurfaceFreeze,
  applyThroughBore,
  applyTrenchSlice,
  paintDamageCrater,
  paintDamageFreeze,
  paintThermalWave,
  repairSurfacePatch,
  resetDamageMask,
  resetPlanetCrust,
  sampleFrostAt,
  stepDamageThermalCooling,
} from './planetDamage';
import { playWeaponSfx } from './sfx';
import { scheduleAfterDraw, wrapAngleDelta } from './shared';
import {
  attachRenderer,
  beginRendererFrame,
  detachRenderer,
} from './sharedRenderer';
import {
  computeEclipseFactor,
  computeOrbitToSurfaceArrival,
  type SurfaceArrivalState,
} from './step4Mechanics';
import {
  applyMoonDamage,
  applyStarDamage,
  createMoonDestructionState,
  createPlanetSplitState,
  createStarDestructionState,
  damageBeltAlongRay,
  damageBeltInSphere,
  evaluatePlanetSplitTrigger,
  isGasGiantStyle,
  knockMoonRogue,
  paintRingImpact,
  recordPlanetSliceArc,
  resetBeltDestructionState,
  resetMoonDestructionState,
  resetPlanetSplitState,
  resetRingDamageMask,
  resetStarDestructionState,
  stepPlanetSplit,
  stepRingDamageCooling,
  stepRogueMoon,
  stepStarDestruction,
  type MoonDestructionState,
  type PlanetSplitState,
  type StarDestructionState,
} from './spaceDestruction';
import type {
  SurfaceMoonLiveSnapshot,
  SurfaceOrbitalLiveSnapshot,
  SurfaceSkyBlackHoleSnapshot,
} from './surfaceOrbitalSync';
import type { VaginaMoonPose } from './vaginaOrbit';
import {
  applyPlanetDamage,
  createPlanetIntegrity,
  getOrbitalWeapon,
  PLANET_DEFAULT_MAX_HP,
  recordPlanetScar,
  type OrbitalWeaponId,
  type PlanetIntegrityState,
} from './weaponsAndRagdoll';

export interface TelemetrySnapshot {
  simDays: number;
  focusedBodyId: string | null;
  livePlanets: Record<
    string,
    {
      trueAnomalyDeg: number;
      heliocentricDistanceAU: number;
      instantVelocityKmS: number;
      orbitalProgress: number;
    }
  >;
}

export interface LabelProjection {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface ProximityApproach {
  planet: PlanetData;
  distance: number;
  threshold: number;
  progress: number;
  cloudVeilOpacity: number;
}

export interface SurfaceCosmicStrikeResult {
  hit: boolean;
  targetKind: 'sun' | 'moon' | 'space' | 'planet';
  targetName: string;
  destroyed: boolean;
  triggeredSupernova: boolean;
  hpRatio: number;
}

export interface OrreryCallbacks {
  onSelectBody: (bodyId: string | null) => void;
  onHoverBody: (bodyId: string | null) => void;
  onTelemetryTick: (snapshot: TelemetrySnapshot) => void;
  onLabelsProject: (labels: LabelProjection[]) => void;
  onProximityChange?: (approach: ProximityApproach | null) => void;
  onEnterPlanetSurface?: (planet: PlanetData, arrival?: SurfaceArrivalState) => void;
  onPrewarmPlanet?: (planet: PlanetData) => void;
  onPlanetIntegrityChange?: (integrity: Record<string, PlanetIntegrityState>) => void;
  onPopulationChange?: (populations: Record<string, PlanetPopulationSnapshot>) => void;
  onWeaponChargeChange?: (charge: number) => void;
  onWebGLStatusChange?: (status: 'ready' | 'lost' | 'unsupported') => void;
}

export interface OrreryOptions {
  showOrbits: boolean;
  showHabitableZone: boolean;
  showEclipticGrid: boolean;
  showLabels: boolean;
  isPlaying: boolean;
  timeScaleDaysPerSec: number; // can be negative for reverse
}

// Pre-allocated module-level scratch math objects (zero GC in render loop)
const _scratchPos = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _radialDir = new THREE.Vector3();
const _lookDir = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _moveInput = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _liveEval: LiveOrbitalState = {
  trueAnomalyRad: 0,
  trueAnomalyDeg: 0,
  heliocentricDistanceAU: 1,
  instantVelocityKmS: 30,
  orbitalProgress: 0,
};
const _vaginaPose: VaginaMoonPose = {
  position: new THREE.Vector3(),
  quaternion: new THREE.Quaternion(),
  stretchAmount: 0,
  thrustPulse: 0,
  engulfmentFactor: 0,
  isClimaxWindow: false,
};

const _moonWorldPos = new THREE.Vector3();
const _shockCenters = [
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
];
const _bhViewPos = new THREE.Vector3();
const _bhNdc = new THREE.Vector3();
const _eclipseSamplePos = new THREE.Vector3();
const _satPos = new THREE.Vector3();
const _interceptPos = new THREE.Vector3();
const _civDummy = new THREE.Object3D();
const _civColor = new THREE.Color();
const _fireOrigin = new THREE.Vector3();
const _aimTargetPoint = new THREE.Vector3();
const _fireDir = new THREE.Vector3();
const _localImpact = new THREE.Vector3();
const _localEntryDir = new THREE.Vector3();
const _localExitDir = new THREE.Vector3();
const _worldNormal = new THREE.Vector3();
const _worldExitPos = new THREE.Vector3();
const _worldExitDir = new THREE.Vector3();
const _worldExitJetEnd = new THREE.Vector3();
const _invMatrix = new THREE.Matrix4();
const _normalMat = new THREE.Matrix3();
const _zeroScaleMat = new THREE.Matrix4().makeScale(0, 0, 0);
const _spaceHitPos = new THREE.Vector3();
const _spaceHitDir = new THREE.Vector3();
const _ringLocalOrigin = new THREE.Vector3();
const _ringLocalDir = new THREE.Vector3();
const _beltRockPos = new THREE.Vector3();
const _starBaseColor = new THREE.Color(0xfff1d6);
const _starNeutronColor = new THREE.Color(0x7dd3fc);
const _moonTintColor = new THREE.Color();
const MAX_PITCH = THREE.MathUtils.degToRad(88);
const CAMERA_COLLISION_RADIUS = 0.025;

export class OrreryEngine {
  private container: HTMLElement;
  private callbacks: OrreryCallbacks;
  private isSoftwareGl: boolean;

  private renderer!: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private lensingPass: GravitationalLensingPassHandle | null = null;
  private lastPrewarmPlanetId: string | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private starLight!: THREE.PointLight;
  private keyDirLight!: THREE.DirectionalLight;
  private raycaster = new THREE.Raycaster();

  private starfieldCleanup: (() => void) | null = null;
  private setStarGlare: ((glare: number) => void) | null = null;
  private lastDamageUploadMs = 0;
  private envTexture: THREE.Texture | null = null;

  private currentSystemData: StarSystemData;
  private builtSystem: BuiltSystem | null = null;

  private options: OrreryOptions;
  private simDays = 0;
  private shaderElapsed = 0;
  private lastFrameMs = 0;
  private lastTelemetryPushMs = 0;
  private lastHoverRaycastMs = 0;
  private frameId = 0;
  private disposed = false;

  // Free-roam 6DoF camera state + intuitive Orbit-around-planet state when focused
  private yaw = 0;
  private pitch = 0;
  private targetYaw = 0;
  private targetPitch = 0;
  private cameraVelocity = new THREE.Vector3();
  private wasdHoldSec = 0;
  private pressedKeys = new Set<string>();
  private padForward = 0;
  private padRight = 0;
  private padVertical = 0;

  // Surface transfer / pause & dynamic descent FOV state
  private pausedForSurface = false;
  private surfaceCooldownUntilMs = 0;
  private lastProximityEmitMs = 0;
  private hadProximity = false;
  private currentDescentProgress = 0;
  private currentFovDeg = BASE_SPACE_FOV_DEG;
  private targetFovDeg = BASE_SPACE_FOV_DEG;
  private fovVelocity = 0;
  private lastCamNear = 1.8;
  private lastCamFar = 28000;

  // Focus glide & spherical Orbit around focused planet (for standard PC wheel zoom-to-land!)
  private focusedBodyId: string | null = null;
  private hoveredBodyId: string | null = null;
  private isApproaching = false;
  private approachToOverview = false;
  private isOrbitingFocusedBody = false;
  private orbitAzimuth = 0.65;
  private orbitElevation = 0.24;
  private orbitDistance = 12;
  private trackFocusedBody = false;
  private prevTrackedPos = new THREE.Vector3();
  private hasPrevTrackedPos = false;

  // Pointer drag & multi-touch state
  private activePointers = new Map<number, { x: number; y: number }>();
  private dragMode: 'none' | 'look' | 'pan' = 'none';
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastPinchDist = 0;
  private lastTouchMidX = 0;
  private lastTouchMidY = 0;
  private touchHadMulti = false;

  // Reusable projection output & solid body collider arrays
  private labelProjections: LabelProjection[] = [];
  private orbitalColliders: OrbitalSphereCollider[] = [];

  private weaponFx!: OrbitalWeaponSystem;
  private planetIntegrity = new Map<string, PlanetIntegrityState>();
  private planetDisplacement = new Map<
    string,
    { offset: THREE.Vector3; vel: THREE.Vector3 }
  >();
  private planetIonCharge = new Map<string, number>();
  private planetCloudBurn = new Map<string, number>();
  private planetWobble = new Map<string, AxialWobbleState>();
  private planetSplit = new Map<string, PlanetSplitState>();
  private planetCivs = new Map<string, PlanetCivilizationState>();
  private planetLastImpactMeta = new Map<
    string,
    { seq: number; colorHex: number; strength: number; cause: string }
  >();
  private surfaceLiveSnapshot: SurfaceOrbitalLiveSnapshot = {
    simDays: 0,
    planetX: 0,
    planetY: 0,
    planetZ: 0,
    planetRadiusVisual: 26,
    planetHpRatio: 1,
    planetDestroyed: false,
    planetDestroyedCause: '',
    isSplitting: false,
    scorchLevel: 0,
    frostLevel: 0,
    shieldRatio: 0,
    shieldRipple: 0,
    greyGooRatio: 0,
    starPhase: 'intact',
    starWaveRadius: 0,
    starMaxWaveRadius: 3400,
    recentImpactSeq: 0,
    lastImpactColorHex: 0xff6b2c,
    lastImpactStrength: 0,
    moons: [],
    blackHoles: [],
    leviathans: [],
    ships: [],
    portals: [],
    storms: [],
    projectiles: [],
  };
  private lastPopEmitMs = 0;
  private defenseSatGeo: THREE.BufferGeometry | null = null;
  private defenseSatMat: THREE.MeshStandardMaterial | null = null;
  private defenseSatBatch: THREE.InstancedMesh | null = null;
  private shuttleGeo: THREE.BufferGeometry | null = null;
  private shuttleMat: THREE.MeshBasicMaterial | null = null;
  private shuttleBatch: THREE.InstancedMesh | null = null;
  private evacShuttles: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    age: number;
    maxAge: number;
  }[] = [];
  private moonStates = new Map<string, MoonDestructionState>();
  private moonRefs = new Map<string, { planet: BuiltPlanet; moon: BuiltMoon }>();
  private starState: StarDestructionState = createStarDestructionState(2400);
  private supernovaShellMesh: THREE.Mesh | null = null;
  private supernovaShellMat: THREE.MeshBasicMaterial | null = null;
  private supernovaShellGeo: THREE.SphereGeometry | null = null;
  private anyRingDamaged = false;
  private lastRingSfxMs = 0;
  private lastStarFlareSfxMs = 0;
  private lastTrenchPlanetId: string | null = null;
  private lastTrenchDir = new THREE.Vector3();
  private lastTrenchMs = 0;
  private armedWeaponId: OrbitalWeaponId | null = null;
  private isMouseFiring = false;
  private isButtonFiring = false;
  private railgunCharging = false;
  private railgunChargeSec = 0;
  private railgunUseCursor = true;
  private lastEmittedCharge = -1;
  private aimPointerNdc = new THREE.Vector2(0, 0);
  private lastWeaponFireMs = 0;
  private shotsFiredTotal = 0;
  private cameraTrauma = 0;

  constructor(
    container: HTMLElement,
    initialSystem: StarSystemData,
    initialOptions: OrreryOptions,
    callbacks: OrreryCallbacks
  ) {
    this.container = container;
    this.currentSystemData = initialSystem;
    this.options = { ...initialOptions };
    this.callbacks = callbacks;
    this.isSoftwareGl = false;

    this.initScene();
    this.loadSystem(initialSystem, true);
    this.bindEvents();

    this.lastFrameMs = performance.now();
    this.tick();
  }

  private initScene(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    const attached = attachRenderer(this.container, {
      mode: 'Orbital',
      shadows: false,
      exposure: 1.06,
      onContextLost: this.handleContextLost,
      onContextRestored: this.handleContextRestored,
    });
    if (!attached) {
      this.callbacks.onWebGLStatusChange?.('unsupported');
      return;
    }
    this.renderer = attached.renderer;
    this.envTexture = attached.envTexture;
    this.isSoftwareGl = attached.isSoftwareGl;
    const pixelRatio = this.renderer.getPixelRatio();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020408);
    this.scene.fog = new THREE.FogExp2(0x020408, 0.000016);

    // Subtle specular environment reflection via shared RoomEnvironment PMREM
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.36;

    // Adaptive depth tiers allow standard Early-Z hardware depth buffer with crisp close-up precision
    this.camera = new THREE.PerspectiveCamera(BASE_SPACE_FOV_DEG, width / height, 1.8, 28000);
    this.camera.position.set(...this.currentSystemData.overviewCameraPos);
    this.orientCameraToward(0, 0, 0, true);

    // Space Lighting Rig: High-contrast central Star PointLight + near-zero ambient floor for crisp dark sides
    this.starLight = new THREE.PointLight(0xfff1d6, 4.8, 0, 0);
    this.starLight.position.set(0, 0, 0);
    this.scene.add(this.starLight);

    this.keyDirLight = new THREE.DirectionalLight(0xffe9c7, 0.03);
    this.keyDirLight.position.set(1240, 1900, 1440);
    this.keyDirLight.castShadow = false;
    this.scene.add(this.keyDirLight);

    const hemiFill = new THREE.HemisphereLight(0x5276b8, 0x05070c, 0.04);
    this.scene.add(hemiFill);

    // Deep-space spectral starfield + Milky Way galactic band
    const sf = buildBackgroundStarfield(this.isSoftwareGl);
    this.scene.add(sf.group);
    this.setStarGlare = sf.setBrightGlare;
    this.starfieldCleanup = sf.dispose;

    if (!this.isSoftwareGl) {
      const rt = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(width * pixelRatio)),
        Math.max(1, Math.floor(height * pixelRatio)),
        { type: THREE.HalfFloatType, samples: 0 }
      );
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.34,
        0.38,
        0.88
      );
      this.composer.addPass(this.bloomPass);
      this.lensingPass = createGravitationalLensingPass(width / Math.max(1, height));
      this.composer.addPass(this.lensingPass.pass);
      this.composer.addPass(new OutputPass());
    }

    // Dedicated raycast layer
    this.raycaster.layers.set(1);

    this.weaponFx = new OrbitalWeaponSystem(this.scene);
    this.supernovaShellGeo = new THREE.SphereGeometry(1, 32, 24);
    this.supernovaShellMat = new THREE.MeshBasicMaterial({
      color: 0xffe4a0,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.supernovaShellMesh = new THREE.Mesh(this.supernovaShellGeo, this.supernovaShellMat);
    this.supernovaShellMesh.visible = false;
    this.supernovaShellMesh.frustumCulled = false;
    this.scene.add(this.supernovaShellMesh);

    this.defenseSatGeo = new THREE.OctahedronGeometry(2.4, 0);
    this.defenseSatMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      metalness: 0.78,
      roughness: 0.28,
    });
    this.defenseSatBatch = new THREE.InstancedMesh(this.defenseSatGeo, this.defenseSatMat, 64);
    this.defenseSatBatch.count = 0;
    this.defenseSatBatch.frustumCulled = false;
    this.scene.add(this.defenseSatBatch);
    if (typeof window !== 'undefined') {
      void sharedGlbAssetManager
        .extractInstancedParts('/models/space/orbital_satellite.glb', 4.8, 1)
        .then((parts) => {
          if (!parts || parts.geometries.length === 0 || !this.defenseSatBatch || this.disposed) {
            return;
          }
          const oldGeo = this.defenseSatGeo;
          this.defenseSatGeo = parts.geometries[0];
          this.defenseSatBatch.geometry = this.defenseSatGeo;
          oldGeo?.dispose();
        });
    }

    this.shuttleGeo = new THREE.ConeGeometry(1.1, 3.6, 5);
    this.shuttleGeo.rotateX(Math.PI * 0.5);
    this.shuttleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shuttleBatch = new THREE.InstancedMesh(this.shuttleGeo, this.shuttleMat, 96);
    this.shuttleBatch.count = 0;
    this.shuttleBatch.frustumCulled = false;
    const initCivCol = new THREE.Color(0xffffff);
    for (let i = 0; i < 96; i++) this.shuttleBatch.setColorAt(i, initCivCol);
    if (this.shuttleBatch.instanceColor) this.shuttleBatch.instanceColor.needsUpdate = true;
    this.scene.add(this.shuttleBatch);
    this.container.dataset.orbitalFpsGun = 'none';
    this.container.dataset.scarsTotal = '0';

    this.callbacks.onWebGLStatusChange?.('ready');
  }

  private orientCameraToward(tx: number, ty: number, tz: number, instant: boolean): void {
    _lookDir
      .set(tx - this.camera.position.x, ty - this.camera.position.y, tz - this.camera.position.z)
      .normalize();
    const desiredPitch = THREE.MathUtils.clamp(
      Math.asin(THREE.MathUtils.clamp(_lookDir.y, -0.999, 0.999)),
      -MAX_PITCH,
      MAX_PITCH
    );
    const desiredYaw = Math.atan2(-_lookDir.x, -_lookDir.z);
    this.targetYaw = desiredYaw;
    this.targetPitch = desiredPitch;
    if (instant) {
      this.yaw = desiredYaw;
      this.pitch = desiredPitch;
      _euler.set(this.pitch, this.yaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(_euler);
    }
  }

  private cancelAutoApproach(stopTracking = false): void {
    this.isApproaching = false;
    this.approachToOverview = false;
    if (stopTracking) {
      this.isOrbitingFocusedBody = false;
      this.trackFocusedBody = false;
      this.hasPrevTrackedPos = false;
    }
  }

  public loadSystem(system: StarSystemData, instantCamera = false): void {
    if (!this.scene || !this.renderer) return;

    // Cleanly dispose previous star system
    if (this.builtSystem) {
      this.scene.remove(this.builtSystem.systemGroup);
      for (const item of this.builtSystem.disposables) {
        item.dispose();
      }
      this.builtSystem = null;
    }

    this.currentSystemData = system;
    this.simDays = 0;
    this.focusedBodyId = null;
    this.hoveredBodyId = null;
    this.cameraVelocity.set(0, 0, 0);

    const maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.builtSystem = buildStarSystem(system, maxAnisotropy, this.isSoftwareGl, {
      shouldDeferUpgrade: () => this.pausedForSurface || this.disposed,
    });
    this.scene.add(this.builtSystem.systemGroup);

    _starBaseColor.set(system.star.lightColor);
    this.starLight.color.copy(_starBaseColor);
    this.starLight.intensity = 4.8;
    this.keyDirLight.color.copy(_starBaseColor);

    this.weaponFx?.clearAll();
    this.planetIntegrity.clear();
    this.planetDisplacement.clear();
    this.planetIonCharge.clear();
    this.planetCloudBurn.clear();
    this.planetWobble.clear();
    this.planetSplit.clear();
    this.planetLastImpactMeta.clear();
    this.planetCivs.clear();
    this.evacShuttles.length = 0;
    this.moonStates.clear();
    this.moonRefs.clear();
    this.starState = createStarDestructionState(2400);
    this.anyRingDamaged = false;
    if (this.supernovaShellMesh) this.supernovaShellMesh.visible = false;
    this.lastTrenchPlanetId = null;
    this.railgunCharging = false;
    this.railgunChargeSec = 0;
    this.emitRailgunCharge(0);
    this.isMouseFiring = false;
    this.isButtonFiring = false;
    for (const built of this.builtSystem.planets) {
      const p = built.data;
      this.planetIntegrity.set(p.id, createPlanetIntegrity(PLANET_DEFAULT_MAX_HP));
      this.planetDisplacement.set(p.id, {
        offset: new THREE.Vector3(),
        vel: new THREE.Vector3(),
      });
      this.planetIonCharge.set(p.id, 0);
      this.planetCloudBurn.set(p.id, 0);
      this.planetWobble.set(p.id, createAxialWobbleState());
      this.planetSplit.set(p.id, createPlanetSplitState());
      this.planetCivs.set(p.id, createPlanetCivilization(p.id, p.surfaceStyle));
      for (const m of built.moons) {
        const mKey = `${p.id}:${m.data.id}`;
        this.moonStates.set(mKey, createMoonDestructionState(mKey, p.id, m.data.radiusVisual));
        this.moonRefs.set(mKey, { planet: built, moon: m });
      }
    }
    this.emitIntegritySnapshot();
    this.emitPopulationSnapshot(true);

    // Apply current visibility options
    this.applyVisibilityOptions();

    // Pre-allocate solid orbital colliders & position all planets at t = 0
    this.rebuildOrbitalColliders();
    this.updateOrbits(0);
    this.updateOrbitalColliders();

    // Prepare label projection array
    this.labelProjections = [
      { id: system.star.id, x: 0, y: 0, visible: false },
      ...system.planets.map((p) => ({ id: p.id, x: 0, y: 0, visible: false })),
    ];

    if (instantCamera) {
      this.camera.position.set(...system.overviewCameraPos);
      this.orientCameraToward(0, 0, 0, true);
      this.cancelAutoApproach();
    } else {
      this.resetToOverview();
    }

    // Pre-warm shaders on hardware GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.pushTelemetrySnapshot(true);
  }

  public updateOptions(partial: Partial<OrreryOptions>): void {
    this.options = { ...this.options, ...partial };
    this.applyVisibilityOptions();
  }

  public getCurrentSimDays(): number {
    return this.simDays;
  }

  private getOrbitalWeaponCauseLabel(weaponId: OrbitalWeaponId): string {
    if (weaponId === 'solar-flare') return 'Solar Supernova Shockwave';
    if (weaponId === 'black-hole') return 'Black Hole Spaghettification';
    if (weaponId === 'nova-bomb') return 'Nova Core Detonation';
    if (weaponId === 'space-worm') return 'Space Leviathan Devastation';
    if (weaponId === 'meteor-barrage' || weaponId === 'moon-throw') return 'Orbital Impact Cataclysm';
    if (weaponId === 'railgun') return 'Hypervelocity Railgun Shatter';
    if (weaponId === 'death-beam' || weaponId === 'solar-lance') return 'Orbital Beam Incineration';
    if (weaponId === 'mirv-nukes') return 'Thermonuclear MIRV Obliteration';
    if (weaponId === 'grey-goo') return 'Grey-Goo Nanobot Consumption';
    if (weaponId === 'invasion-fleet') return 'Alien Armada Orbital Strike';
    return 'Orbital Bombardment Shatter';
  }

  public strikeCosmicTargetFromSurface(
    planetId: string,
    targetKind: 'sun' | 'moon' | 'space' | 'planet',
    moonId: string | null,
    weaponId: OrbitalWeaponId,
    damage: number,
    accentHex: string,
    dirX = 0,
    dirY = 1,
    dirZ = 0
  ): SurfaceCosmicStrikeResult {
    if (!this.builtSystem) {
      return {
        hit: false,
        targetKind,
        targetName: '',
        destroyed: false,
        triggeredSupernova: false,
        hpRatio: 1,
      };
    }

    const built = this.builtSystem.planets.find((p) => p.data.id === planetId) ?? null;

    if (targetKind === 'sun') {
      const star = this.builtSystem.star;
      const starPos = star.rootGroup.position;
      const impactDir = _spaceHitDir.set(dirX, dirY, dirZ);
      if (impactDir.lengthSq() < 1e-4) impactDir.set(0, 1, 0);
      impactDir.normalize();
      if (weaponId === 'black-hole') {
        const towardPlanet = built
          ? _worldExitDir.subVectors(built.rootGroup.position, starPos).normalize()
          : impactDir;
        const bhPos = _spaceHitPos
          .copy(starPos)
          .addScaledVector(towardPlanet, star.data.radiusVisual * 1.42);
        this.weaponFx.spawnBlackHoleAt(bhPos, Math.max(175, damage * 1.6), 11.5, 68);
        return {
          hit: true,
          targetKind: 'sun',
          targetName: `${star.data.name.split(' (')[0]} SINGULARITY`,
          destroyed: this.starState.phase !== 'intact',
          triggeredSupernova: false,
          hpRatio: Math.max(0, this.starState.hp / Math.max(1, this.starState.maxHp)),
        };
      }
      _spaceHitPos.copy(starPos).addScaledVector(impactDir, -star.data.radiusVisual);
      const prevPhase = this.starState.phase;
      this.handleStarHit(damage, weaponId, _spaceHitPos, accentHex);
      const triggeredSupernova = prevPhase === 'intact' && this.starState.phase !== 'intact';
      return {
        hit: true,
        targetKind: 'sun',
        targetName: star.data.name.split(' (')[0],
        destroyed: this.starState.phase !== 'intact',
        triggeredSupernova,
        hpRatio: Math.max(0, this.starState.hp / Math.max(1, this.starState.maxHp)),
      };
    }

    if (targetKind === 'moon' && moonId) {
      const mKey = `${planetId}:${moonId}`;
      const mState = this.moonStates.get(mKey);
      const mRef = this.moonRefs.get(mKey);
      if (!mState || !mRef || mState.destroyed) {
        return {
          hit: false,
          targetKind: 'moon',
          targetName: moonId,
          destroyed: true,
          triggeredSupernova: false,
          hpRatio: 0,
        };
      }
      this.getMoonWorldPos(mKey, mRef.planet, mRef.moon, _moonWorldPos);
      _spaceHitDir.set(dirX, dirY, dirZ).normalize();
      if (weaponId === 'black-hole') {
        const bhPos = _spaceHitPos
          .copy(_moonWorldPos)
          .addScaledVector(_spaceHitDir, -Math.max(18, mRef.moon.data.radiusVisual * 1.6));
        this.weaponFx.spawnBlackHoleAt(bhPos, Math.max(150, damage), 8.5, 48);
      } else {
        this.damageMoon(mKey, damage, weaponId, accentHex, _moonWorldPos, _spaceHitDir, 0);
      }
      return {
        hit: true,
        targetKind: 'moon',
        targetName: mRef.moon.data.name,
        destroyed: mState.destroyed,
        triggeredSupernova: false,
        hpRatio: Math.max(0, mState.hp / Math.max(1, mState.maxHp)),
      };
    }

    if (built) {
      if (!this.isPlanetIntact(planetId)) {
        return {
          hit: false,
          targetKind: 'planet',
          targetName: built.data.name,
          destroyed: true,
          triggeredSupernova: false,
          hpRatio: 0,
        };
      }

      const pPos = built.rootGroup.position;
      const pR = built.data.radiusVisual;
      const hemiDir = _spaceHitDir
        .set(dirX * 0.72, Math.max(0.58, Math.abs(dirY)), dirZ * 0.72)
        .normalize();

      if (weaponId === 'black-hole') {
        const bhPos = _spaceHitPos.copy(pPos).addScaledVector(hemiDir, pR * 1.62);
        this.weaponFx.spawnBlackHoleAt(
          bhPos,
          Math.max(115, damage * 0.9),
          13.5,
          Math.max(34, pR * 0.56)
        );
        const integ = this.planetIntegrity.get(planetId);
        const maxHp = Math.max(1, integ?.maxHp ?? PLANET_DEFAULT_MAX_HP);
        return {
          hit: true,
          targetKind: 'space',
          targetName: 'Low-Orbit Singularity',
          destroyed: Boolean(integ?.destroyed),
          triggeredSupernova: false,
          hpRatio: Math.max(0, (integ?.hp ?? maxHp) / maxHp),
        };
      }

      if (weaponId === 'wormhole-rift') {
        const portalPos = _spaceHitPos.copy(pPos).addScaledVector(hemiDir, pR * 1.56);
        const inward = _worldExitDir.copy(hemiDir).negate();
        this.weaponFx.fireFreeAim(
          'wormhole-rift',
          portalPos,
          inward,
          0,
          accentHex,
          this.builtSystem.planets,
          this.isPlanetIntact,
          this.handlePlanetHit,
          portalPos,
          inward,
          0,
          this.spaceHooks
        );
        return {
          hit: true,
          targetKind: 'space',
          targetName: 'Quantum Portal',
          destroyed: false,
          triggeredSupernova: false,
          hpRatio: 1,
        };
      }

      const launchDist =
        weaponId === 'moon-throw'
          ? pR * 11.5
          : weaponId === 'nova-bomb' || weaponId === 'mirv-nukes' || weaponId === 'meteor-barrage'
            ? pR * 2.5
            : pR * 1.95;
      const fireOrigin = _spaceHitPos.copy(pPos).addScaledVector(hemiDir, launchDist);
      const fireDir = _worldExitDir.copy(hemiDir).negate();
      const moonSpeed = weaponId === 'moon-throw' ? Math.max(48, (pR * 10.4) / 4.6) : undefined;

      this.weaponFx.fireFreeAim(
        weaponId,
        fireOrigin,
        fireDir,
        damage,
        accentHex,
        this.builtSystem.planets,
        this.isPlanetIntact,
        this.handlePlanetHit,
        fireOrigin,
        fireDir,
        weaponId === 'railgun' ? 1.0 : 0,
        this.spaceHooks,
        moonSpeed
      );

      const integ = this.planetIntegrity.get(planetId);
      const maxHp = Math.max(1, integ?.maxHp ?? PLANET_DEFAULT_MAX_HP);
      return {
        hit: true,
        targetKind: 'planet',
        targetName:
          weaponId === 'terra-shield'
            ? `${built.data.name} Shield`
            : weaponId === 'space-worm'
              ? 'Space Leviathan'
              : weaponId === 'grey-goo'
                ? 'Nano-Swarm'
                : weaponId === 'invasion-fleet'
                  ? 'Invasion Armada'
                  : built.data.name,
        destroyed: Boolean(integ?.destroyed),
        triggeredSupernova: false,
        hpRatio: Math.max(0, (integ?.hp ?? maxHp) / maxHp),
      };
    }

    return {
      hit: false,
      targetKind,
      targetName: 'Deep Space',
      destroyed: false,
      triggeredSupernova: false,
      hpRatio: 1,
    };
  }

  public damagePlanetShieldFromSurface(
    planetId: string,
    damage: number,
    dirX: number,
    dirY: number,
    dirZ: number
  ): { active: boolean; hpRatio: number; broke: boolean } {
    if (!this.builtSystem) return { active: false, hpRatio: 0, broke: false };
    const built = this.builtSystem.planets.find((p) => p.data.id === planetId);
    if (!built || !this.weaponFx.autonomous.hasActiveShield(planetId)) {
      return { active: false, hpRatio: 0, broke: false };
    }
    const len = Math.max(1e-4, Math.hypot(dirX, dirY, dirZ));
    const r = built.data.radiusVisual * 1.15;
    _spaceHitPos
      .copy(built.rootGroup.position)
      .addScaledVector(_worldExitDir.set(dirX / len, dirY / len, dirZ / len), r);
    const res = this.weaponFx.autonomous.interceptWithShield(
      built,
      Math.max(1, damage),
      _spaceHitPos
    );
    if (res.broke) {
      this.weaponFx.spawnShockwaveAt(
        built.rootGroup.position,
        built.data.radiusVisual * 1.4,
        '#2DD4BF',
        1.2
      );
      playWeaponSfx('cryo-shatter');
    } else {
      playWeaponSfx('shield-block');
    }
    const hpRatio = this.weaponFx.autonomous.getShieldHealthRatio(planetId);
    return { active: !res.broke && hpRatio > 0, hpRatio, broke: res.broke };
  }

  public stepHeadlessForSurface(
    deltaSec: number,
    planetId: string,
    surfaceSimDaysDelta: number
  ): SurfaceOrbitalLiveSnapshot | null {
    if (this.disposed || !this.builtSystem) return null;
    const dt = Math.min(0.05, Math.max(0.001, deltaSec));

    this.updateOrbits(dt, this.options.isPlaying ? surfaceSimDaysDelta : 0);
    this.weaponFx.update(
      dt,
      this.builtSystem.planets,
      this.isPlanetIntact,
      this.handlePlanetHit,
      this.handleBlackHoleAccelPlanet,
      this.spaceHooks
    );
    this.updateOrbitalColliders();

    const built = this.builtSystem.planets.find((p) => p.data.id === planetId);
    if (!built) return null;

    const integrity = this.planetIntegrity.get(planetId);
    const maxHp = Math.max(1, integrity?.maxHp ?? PLANET_DEFAULT_MAX_HP);
    const hp = integrity?.hp ?? maxHp;
    const destroyed = Boolean(integrity?.destroyed);
    const meta = this.planetLastImpactMeta.get(planetId);

    let scorchAvg = 0;
    let frostAvg = 0;
    const mask = built.crustDamage?.damageMask;
    if (mask && mask.scorch.length > 0 && !destroyed) {
      let samples = 0;
      for (let i = 0; i < mask.scorch.length; i += 48) {
        scorchAvg += mask.scorch[i];
        frostAvg += mask.frost[i];
        samples++;
      }
      if (samples > 0) {
        scorchAvg = Math.min(1, (scorchAvg / samples) * 3.4);
        frostAvg = Math.min(1, (frostAvg / samples) * 2.8);
      }
    }

    const moonsOut: SurfaceMoonLiveSnapshot[] = this.surfaceLiveSnapshot.moons;
    moonsOut.length = 0;
    for (let i = 0; i < built.moons.length; i++) {
      const m = built.moons[i];
      const mKey = `${planetId}:${m.data.id}`;
      const mState = this.moonStates.get(mKey);
      const mDestroyed = Boolean(mState?.destroyed);
      this.getMoonWorldPos(mKey, built, m, _moonWorldPos);
      let stretchAmount = 0;
      let thrustPulse = 0;
      let engulfmentFactor = 0;
      let localX: number | undefined;
      let localY: number | undefined;
      let localZ: number | undefined;
      let rimClearance: number | undefined;
      let quatX = m.mesh.quaternion.x;
      let quatY = m.mesh.quaternion.y;
      let quatZ = m.mesh.quaternion.z;
      let quatW = m.mesh.quaternion.w;
      if (m.data.shapeVariant === 'vagina' && m.orbitSim && !mDestroyed) {
        m.orbitSim.evaluateAt(this.simDays, _vaginaPose);
        stretchAmount = _vaginaPose.stretchAmount;
        thrustPulse = _vaginaPose.thrustPulse;
        engulfmentFactor = _vaginaPose.engulfmentFactor;
        localX = _vaginaPose.localX;
        localY = _vaginaPose.localY;
        localZ = _vaginaPose.localZ;
        rimClearance = _vaginaPose.rimClearance;
        quatX = _vaginaPose.quaternion.x;
        quatY = _vaginaPose.quaternion.y;
        quatZ = _vaginaPose.quaternion.z;
        quatW = _vaginaPose.quaternion.w;
      }
      moonsOut.push({
        id: m.data.id,
        name: m.data.name,
        relX: _moonWorldPos.x - built.rootGroup.position.x,
        relY: _moonWorldPos.y - built.rootGroup.position.y,
        relZ: _moonWorldPos.z - built.rootGroup.position.z,
        radiusVisual: m.data.radiusVisual,
        orbitRadiusVisual: m.data.orbitRadiusVisual,
        color: m.data.color,
        secondaryColor: m.data.secondaryColor,
        destroyed: mDestroyed,
        shapeVariant: m.data.shapeVariant,
        stretchAmount,
        thrustPulse,
        engulfmentFactor,
        localX,
        localY,
        localZ,
        rimClearance,
        quatX,
        quatY,
        quatZ,
        quatW,
      });
    }

    const bhOut: SurfaceSkyBlackHoleSnapshot[] = this.surfaceLiveSnapshot.blackHoles;
    bhOut.length = 0;
    const px = built.rootGroup.position.x;
    const py = built.rootGroup.position.y;
    const pz = built.rootGroup.position.z;
    this.weaponFx.forEachActiveBlackHole((pos, worldRadius, intensity) => {
      const rx = pos.x - px;
      const ry = pos.y - py;
      const rz = pos.z - pz;
      if (rx * rx + ry * ry + rz * rz <= 1850 * 1850) {
        bhOut.push({ relX: rx, relY: ry, relZ: rz, worldRadius, intensity });
      }
    });

    const snap = this.surfaceLiveSnapshot;
    const autoStats = this.weaponFx.collectSurfaceOrbitalFx(
      planetId,
      px,
      py,
      pz,
      snap.leviathans,
      snap.ships,
      snap.portals,
      snap.storms,
      snap.projectiles
    );
    snap.simDays = this.simDays;
    snap.planetX = px;
    snap.planetY = py;
    snap.planetZ = pz;
    snap.planetRadiusVisual = built.data.radiusVisual;
    snap.planetHpRatio = Math.max(0, Math.min(1, hp / maxHp));
    snap.planetDestroyed = destroyed;
    snap.planetDestroyedCause =
      meta?.cause ||
      (this.starState.phase === 'supernova'
        ? 'Solar Supernova Shockwave'
        : 'Planetary Shatter From Orbit');
    snap.isSplitting = this.planetSplit.get(planetId)?.stage === 'splitting';
    snap.scorchLevel = scorchAvg;
    snap.frostLevel = frostAvg;
    snap.shieldRatio = autoStats.shieldRatio;
    snap.shieldRipple = autoStats.shieldRipple;
    snap.greyGooRatio = autoStats.greyGooRatio;
    snap.starPhase = this.starState.phase;
    snap.starWaveRadius = this.starState.waveRadius;
    snap.starMaxWaveRadius = this.starState.maxWaveRadius;
    snap.recentImpactSeq = meta?.seq ?? 0;
    snap.lastImpactColorHex = meta?.colorHex ?? 0xff6b2c;
    snap.lastImpactStrength = meta?.strength ?? 0;
    return snap;
  }

  public setMovePadInput(forward: number, right: number, vertical = 0): void {
    this.padForward = THREE.MathUtils.clamp(forward, -1, 1);
    this.padRight = THREE.MathUtils.clamp(right, -1, 1);
    this.padVertical = THREE.MathUtils.clamp(vertical, -1, 1);
    if (
      Math.abs(this.padForward) > 0.02 ||
      Math.abs(this.padRight) > 0.02 ||
      Math.abs(this.padVertical) > 0.02
    ) {
      this.cancelAutoApproach(true);
    }
  }

  public setPausedForSurface(paused: boolean, returnedPlanetId?: string): void {
    if (paused === this.pausedForSurface) return;
    this.pausedForSurface = paused;

    if (paused) {
      cancelAnimationFrame(this.frameId);
      window.clearTimeout(this.frameId);
      this.pressedKeys.clear();
      this.activePointers.clear();
      this.padForward = 0;
      this.padRight = 0;
      this.padVertical = 0;
      this.cameraVelocity.set(0, 0, 0);
      this.dragMode = 'none';
      if (this.hadProximity) {
        this.hadProximity = false;
        this.callbacks.onProximityChange?.(null);
      }
      return;
    }

    // Returning from planet surface back into orbit above cloud deck: re-attach shared renderer
    attachRenderer(this.container, {
      mode: 'Orbital',
      shadows: false,
      exposure: 1.06,
      onContextLost: this.handleContextLost,
      onContextRestored: this.handleContextRestored,
    });
    if (this.renderer?.domElement) {
      this.renderer.domElement.style.cursor = this.armedWeaponId ? 'crosshair' : 'grab';
    }
    this.handleResize();

    this.surfaceCooldownUntilMs = performance.now() + 2800;
    this.hadProximity = false;
    this.currentDescentProgress = 0;
    this.currentFovDeg = BASE_SPACE_FOV_DEG;
    this.targetFovDeg = BASE_SPACE_FOV_DEG;
    this.fovVelocity = 0;
    this.camera.fov = BASE_SPACE_FOV_DEG;
    this.camera.updateProjectionMatrix();
    this.syncVisibilityWithDescent();
    this.callbacks.onProximityChange?.(null);

    if (returnedPlanetId && this.builtSystem) {
      const targetPlanet = this.builtSystem.planets.find(
        (p) => p.data.id === returnedPlanetId
      );
      if (targetPlanet) {
        _desiredTarget.copy(targetPlanet.rootGroup.position);
        const safeDist = Math.max(
          this.getIdealFocusDistance(returnedPlanetId),
          this.getEntryThreshold(targetPlanet.data) * 2.6
        );
        this.focusedBodyId = returnedPlanetId;
        this.isOrbitingFocusedBody = true;
        this.trackFocusedBody = true;
        this.hasPrevTrackedPos = false;
        this.orbitDistance = safeDist;
        this.orbitAzimuth = computeSunlitOrbitAzimuth(_desiredTarget.x, _desiredTarget.z);
        this.orbitElevation = 0.24;
        const pos = computeOrbitFocusPosition(
          _desiredTarget.x,
          _desiredTarget.y,
          _desiredTarget.z,
          this.orbitAzimuth,
          this.orbitElevation,
          this.orbitDistance
        );
        this.camera.position.set(pos.x, pos.y, pos.z);
        this.orientCameraToward(_desiredTarget.x, _desiredTarget.y, _desiredTarget.z, true);
        this.cancelAutoApproach();
      }
    }

    this.updateOrbits(0);
    this.updateOrbitalColliders();
    this.updateBlackHoleLensingUniforms();
    beginRendererFrame();
    if (this.composer) {
      this.composer.render();
    } else if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
    this.projectLabels();

    this.lastFrameMs = performance.now();
    this.tick();
  }

  private syncVisibilityWithDescent(): void {
    if (!this.builtSystem) return;
    this.builtSystem.orbitsGroup.visible =
      this.options.showOrbits && this.currentDescentProgress < 0.32;
    this.builtSystem.habitableZoneMesh.visible =
      this.options.showHabitableZone && this.currentDescentProgress < 0.22;
    this.builtSystem.eclipticGroup.visible =
      this.options.showEclipticGrid && this.currentDescentProgress < 0.36;
    this.builtSystem.star.gimbalGroup.visible =
      this.options.showEclipticGrid && this.starState.phase === 'intact';
  }

  private applyVisibilityOptions(): void {
    this.syncVisibilityWithDescent();
  }

  public focusBody(bodyId: string | null): void {
    if (!this.builtSystem) return;

    if (!bodyId) {
      this.resetToOverview();
      return;
    }

    this.focusedBodyId = bodyId;
    this.approachToOverview = false;
    this.isApproaching = true;
    this.isOrbitingFocusedBody = true;
    this.container.dataset.focusedBody = bodyId;
    this.container.dataset.approaching = 'true';
    this.trackFocusedBody = true;
    this.hasPrevTrackedPos = false;
    this.cameraVelocity.set(0, 0, 0);

    if (this.getBodyWorldPosition(bodyId, _desiredTarget)) {
      this.orbitAzimuth = computeSunlitOrbitAzimuth(_desiredTarget.x, _desiredTarget.z);
    } else {
      this.orbitAzimuth = 0.65;
    }
    this.orbitElevation = 0.16;
    this.orbitDistance = this.getIdealFocusDistance(bodyId);

    for (const p of this.builtSystem.planets) {
      const isTarget = p.data.id === bodyId;
      p.axisGroup.visible = isTarget && this.isPlanetIntact(p.data.id);
      p.orbitMaterial.opacity = isTarget ? 0.85 : 0.28;
      (p.focusRingMesh.material as THREE.MeshBasicMaterial).opacity = isTarget ? 0.55 : 0.0;
      if (isTarget) {
        this.triggerPlanetPrewarm(p.data);
      }
    }

    this.pushTelemetrySnapshot(true);
  }

  public resetToOverview(): void {
    this.focusedBodyId = null;
    this.isApproaching = true;
    this.approachToOverview = true;
    this.isOrbitingFocusedBody = false;
    this.targetFovDeg = BASE_SPACE_FOV_DEG;
    this.container.dataset.focusedBody = '';
    this.container.dataset.approaching = 'true';
    this.trackFocusedBody = false;
    this.hasPrevTrackedPos = false;
    this.cameraVelocity.set(0, 0, 0);

    if (this.builtSystem) {
      for (const p of this.builtSystem.planets) {
        p.axisGroup.visible = false;
        p.orbitMaterial.opacity = 0.34;
        (p.focusRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.0;
      }
    }
    this.pushTelemetrySnapshot(true);
  }

  public resetEpoch(): void {
    this.simDays = 0;
    if (this.builtSystem) {
      for (const built of this.builtSystem.planets) {
        built.debrisPlume?.reset();
        for (const m of built.moons) {
          m.orbitSim?.reset();
          m.lastTrailSimDay = undefined;
        }
      }
    }
    this.updateOrbits(0);
    this.pushTelemetrySnapshot(true);
  }

  private emitRailgunCharge(progress: number): void {
    const clamped = THREE.MathUtils.clamp(progress, 0, 1);
    if (
      Math.abs(clamped - this.lastEmittedCharge) >= 0.015 ||
      (clamped === 0 && this.lastEmittedCharge !== 0) ||
      (clamped === 1 && this.lastEmittedCharge !== 1)
    ) {
      this.lastEmittedCharge = clamped;
      this.callbacks.onWeaponChargeChange?.(clamped);
    }
  }

  private beginRailgunCharge(useCursor: boolean): void {
    if (this.railgunCharging) return;
    const spec = getOrbitalWeapon('railgun');
    if (performance.now() - this.lastWeaponFireMs < spec.cooldownSec * 1000) {
      return;
    }
    this.railgunCharging = true;
    this.railgunChargeSec = 0;
    this.railgunUseCursor = useCursor;
    playWeaponSfx('railgun-charge');
    this.emitRailgunCharge(0.02);
  }

  private releaseRailgunCharge(): void {
    if (!this.railgunCharging) return;
    const progress = THREE.MathUtils.clamp(this.railgunChargeSec / 0.65, 0, 1);
    this.railgunCharging = false;
    this.railgunChargeSec = 0;
    this.emitRailgunCharge(0);
    this.tryFireArmedWeapon(this.railgunUseCursor, progress);
  }

  public setArmedOrbitalWeapon(weaponId: OrbitalWeaponId | null): void {
    this.armedWeaponId = weaponId;
    this.lastTrenchPlanetId = null;
    this.railgunCharging = false;
    this.railgunChargeSec = 0;
    this.emitRailgunCharge(0);
    if (!weaponId) {
      this.isMouseFiring = false;
      this.isButtonFiring = false;
    }
    if (this.renderer?.domElement) {
      this.renderer.domElement.style.cursor = weaponId ? 'crosshair' : 'grab';
    }
  }

  public setOrbitalFireHeld(held: boolean): void {
    this.isButtonFiring = held;
    if (!held) {
      this.lastTrenchPlanetId = null;
      if (this.railgunCharging && !this.railgunUseCursor) {
        this.releaseRailgunCharge();
      }
      return;
    }
    if (this.armedWeaponId === 'railgun') {
      this.beginRailgunCharge(false);
    } else if (this.armedWeaponId) {
      this.tryFireArmedWeapon(false);
    }
  }

  private setPlanetShellVisible(planet: BuiltPlanet, visible: boolean): void {
    planet.surfaceMesh.visible = visible;
    if (planet.cloudMesh) planet.cloudMesh.visible = visible;
    const keepPivots = new Set<THREE.Object3D>();
    for (let i = 0; i < planet.moons.length; i++) {
      keepPivots.add(planet.moons[i].orbitPivot);
    }
    for (let i = 0; i < planet.tiltGroup.children.length; i++) {
      const child = planet.tiltGroup.children[i];
      if (child === planet.ringMesh || keepPivots.has(child)) continue;
      child.visible = visible;
    }
    if (!visible) {
      planet.axisGroup.visible = false;
      planet.focusRingMesh.visible = false;
    }
  }

  private triggerPlanetSplitVisuals(target: BuiltPlanet, split: PlanetSplitState): void {
    if (target.surfaceUniforms) {
      target.surfaceUniforms.uSplitPlane.value.set(split.axisX, split.axisY, split.axisZ).normalize();
      target.surfaceUniforms.uSplitGap.value = Math.max(0.04, split.gap);
    }
    if (target.crustDamage) {
      target.crustDamage.moltenMantleMesh.visible = true;
      target.crustDamage.moltenCoreMesh.visible = true;
    }
    this.weaponFx.spawnShockwaveAt(
      target.rootGroup.position,
      target.data.radiusVisual * 1.45,
      '#FF6B2B',
      1.35
    );
    this.weaponFx.spawnImpactEjecta(
      target.rootGroup.position,
      _worldNormal.set(split.axisX, split.axisY, split.axisZ).normalize(),
      target.data.radiusVisual,
      '#FEF08A',
      '#F97316',
      28,
      1.85
    );
    playWeaponSfx('planet-split');
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.58);
    this.propagateSpaceShockwave(
      target.rootGroup.position,
      target.data.radiusVisual * 2.5,
      90,
      '#FF6B2B',
      'solar-lance',
      target.data.id,
      1
    );
  }

  private getMoonWorldPos(
    mKey: string,
    planet: BuiltPlanet,
    moon: BuiltMoon,
    out: THREE.Vector3
  ): THREE.Vector3 {
    const st = this.moonStates.get(mKey);
    if (st?.rogue) {
      out.set(st.worldX, st.worldY, st.worldZ);
      return out;
    }
    moon.mesh.getWorldPosition(out);
    if (out.lengthSq() < 1e-4 && planet.rootGroup.position.lengthSq() > 1) {
      out.copy(planet.rootGroup.position);
    }
    return out;
  }

  private updateMoonMaterialVisuals(moon: BuiltMoon, state: MoonDestructionState): void {
    if (!moon.material) return;
    if (state.frost > 0.05) {
      _moonTintColor.setRGB(
        1 - state.frost * 0.22,
        1 - state.frost * 0.04,
        1
      );
      moon.material.color.copy(_moonTintColor);
      moon.material.emissive.setHex(0x38bdf8);
      moon.material.emissiveIntensity = state.frost * 0.35;
    } else if (state.scorch > 0.05) {
      const char = 1 - state.scorch * 0.65;
      moon.material.color.setRGB(char, char * 0.85, char * 0.78);
      moon.material.emissive.setHex(0xff5a1f);
      moon.material.emissiveIntensity = state.scorch * 0.85;
    } else {
      moon.material.color.setHex(0xffffff);
      moon.material.emissive.setHex(0x000000);
      moon.material.emissiveIntensity = 0;
    }
  }

  private damageMoon(
    mKey: string,
    damage: number,
    weaponId: OrbitalWeaponId,
    accentHex: string,
    impactPos?: THREE.Vector3,
    knockbackDir?: THREE.Vector3,
    depth = 0
  ): boolean {
    const state = this.moonStates.get(mKey);
    const ref = this.moonRefs.get(mKey);
    if (!state || !ref || state.destroyed) return false;

    const isCryo = weaponId === 'cryo-ray';
    const isRepair = weaponId === 'terra-shield';
    const res = applyMoonDamage(state, damage, isCryo, isRepair);
    if (!res.applied) return false;

    this.getMoonWorldPos(mKey, ref.planet, ref.moon, _moonWorldPos);
    const hitPt = impactPos ?? _moonWorldPos;
    const hitNorm = knockbackDir ?? _spaceHitDir.set(0, 1, 0);

    if (res.destroyedNow) {
      ref.moon.mesh.visible = false;
      if (ref.moon.orbitLine) ref.moon.orbitLine.visible = false;
      this.weaponFx.spawnShockwaveAt(
        _moonWorldPos,
        Math.max(4, ref.moon.data.radiusVisual * 1.9),
        accentHex,
        1.15
      );
      this.weaponFx.spawnImpactEjecta(
        _moonWorldPos,
        hitNorm,
        Math.max(4, ref.moon.data.radiusVisual * 1.4),
        ref.moon.data.color,
        '#FF6B2B',
        26,
        1.85
      );
      playWeaponSfx('moon-shatter');
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.34);
      this.rebuildOrbitalColliders();
      this.updateOrbitalColliders();
      if (depth < 2) {
        this.propagateSpaceShockwave(
          _moonWorldPos,
          Math.max(36, ref.moon.data.radiusVisual * 4.2),
          Math.max(40, ref.moon.data.radiusVisual * 8),
          accentHex,
          weaponId,
          mKey,
          depth + 1
        );
      }
    } else {
      this.updateMoonMaterialVisuals(ref.moon, state);
      this.weaponFx.spawnImpactEjecta(
        hitPt,
        hitNorm,
        Math.max(3, ref.moon.data.radiusVisual),
        isCryo ? '#ECFEFF' : isRepair ? '#99F6E4' : accentHex,
        isCryo ? '#38BDF8' : '#F97316',
        10,
        1.0
      );
      if (!isCryo && !isRepair && damage >= 10) {
        this.weaponFx.spawnShockwaveAt(hitPt, Math.max(3, ref.moon.data.radiusVisual * 0.9), accentHex, 0.55);
        playWeaponSfx('planet-hit');
      }
    }

    this.emitIntegritySnapshot();
    return true;
  }

  private knockMoonLoose(mKey: string, blastCenter: THREE.Vector3, impulseSpeed: number): void {
    const state = this.moonStates.get(mKey);
    const ref = this.moonRefs.get(mKey);
    if (!state || !ref || state.destroyed || !this.builtSystem) return;
    this.getMoonWorldPos(mKey, ref.planet, ref.moon, _moonWorldPos);
    _spaceHitDir.subVectors(_moonWorldPos, blastCenter);
    if (_spaceHitDir.lengthSq() < 1e-4) _spaceHitDir.set(1, 0.25, 0);
    _spaceHitDir.normalize();
    if (!state.rogue) {
      this.builtSystem.systemGroup.add(ref.moon.mesh);
      ref.moon.mesh.position.copy(_moonWorldPos);
      if (ref.moon.orbitLine) ref.moon.orbitLine.visible = false;
      knockMoonRogue(
        state,
        _moonWorldPos.x,
        _moonWorldPos.y,
        _moonWorldPos.z,
        _spaceHitDir.x * impulseSpeed,
        _spaceHitDir.y * impulseSpeed * 0.55 + 8,
        _spaceHitDir.z * impulseSpeed
      );
    } else {
      state.velX += _spaceHitDir.x * impulseSpeed * 0.6;
      state.velY += _spaceHitDir.y * impulseSpeed * 0.4;
      state.velZ += _spaceHitDir.z * impulseSpeed * 0.6;
    }
  }

  private blastPlanetRingAtWorldPoint(
    planet: BuiltPlanet,
    worldPt: THREE.Vector3,
    splashRadius: number,
    accentHex: string,
    playSfx = true
  ): boolean {
    if (
      !planet.ringMesh ||
      !planet.ringDamageMask ||
      !planet.ringDamageTexture ||
      planet.ringInnerRadius === undefined ||
      planet.ringOuterRadius === undefined ||
      planet.ringDamageMask.dispersal >= 0.9
    ) {
      return false;
    }
    planet.tiltGroup.updateMatrixWorld(true);
    _invMatrix.copy(planet.tiltGroup.matrixWorld).invert();
    _ringLocalOrigin.copy(worldPt).applyMatrix4(_invMatrix);
    if (Math.abs(_ringLocalOrigin.y) > splashRadius + planet.data.radiusVisual * 0.22) {
      return false;
    }
    const res = paintRingImpact(
      planet.ringDamageMask,
      _ringLocalOrigin.x,
      _ringLocalOrigin.z,
      planet.ringInnerRadius,
      planet.ringOuterRadius,
      splashRadius,
      1.0
    );
    if (res.affected === 0) return false;
    planet.ringDamageTexture.needsUpdate = true;
    planet.ringDamageMask.dirty = false;
    this.anyRingDamaged = true;
    this.weaponFx.spawnImpactEjecta(
      worldPt,
      _spaceHitDir.set(0, 1, 0),
      Math.max(5, splashRadius * 0.4),
      '#E0F2FE',
      accentHex,
      12,
      1.25
    );
    if (playSfx) {
      const now = performance.now();
      if (now - this.lastRingSfxMs >= 130) {
        this.lastRingSfxMs = now;
        playWeaponSfx('ring-shatter');
      }
    }
    this.emitIntegritySnapshot();
    return true;
  }

  private shatterBeltIndices(indices: number[], accentHex: string): void {
    const beltData = this.builtSystem?.beltData;
    if (!beltData || indices.length === 0) return;
    const rotY = beltData.mesh.rotation.y;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    let bursts = 0;

    for (let i = 0; i < indices.length; i++) {
      const idx = indices[i];
      beltData.mesh.setMatrixAt(idx, _zeroScaleMat);
      if (bursts < 4) {
        bursts++;
        const i3 = idx * 3;
        const lx = beltData.state.localPos[i3];
        const ly = beltData.state.localPos[i3 + 1];
        const lz = beltData.state.localPos[i3 + 2];
        _beltRockPos.set(lx * cosR + lz * sinR, ly, -lx * sinR + lz * cosR);
        this.weaponFx.spawnImpactEjecta(
          _beltRockPos,
          _spaceHitDir.set(0, 1, 0),
          10,
          '#CBD5E1',
          accentHex,
          8,
          1.45
        );
      }
    }
    beltData.mesh.instanceMatrix.needsUpdate = true;
    const now = performance.now();
    if (now - this.lastRingSfxMs >= 140) {
      this.lastRingSfxMs = now;
      playWeaponSfx('moon-shatter');
    }
    this.emitIntegritySnapshot();
  }

  private handleStarHit(
    damage: number,
    weaponId: OrbitalWeaponId,
    impactPos: THREE.Vector3,
    accentHex: string
  ): void {
    if (!this.builtSystem) return;
    const star = this.builtSystem.star;
    const res = applyStarDamage(
      this.starState,
      damage,
      weaponId === 'cryo-ray',
      weaponId === 'terra-shield'
    );
    star.surfaceMat.uniforms.uInstability.value = this.starState.instability;
    star.coronaMat.uniforms.uInstability.value = this.starState.instability;

    if (res.flareIntensity > 0) {
      _spaceHitDir.copy(impactPos).normalize();
      if (_spaceHitDir.lengthSq() < 1e-4) _spaceHitDir.set(0, 1, 0);
      this.weaponFx.spawnShockwaveAt(
        impactPos,
        star.data.radiusVisual * (0.28 + res.flareIntensity * 0.35),
        weaponId === 'cryo-ray' ? '#67E8F9' : '#FDE047',
        0.85
      );
      this.weaponFx.spawnImpactEjecta(
        impactPos,
        _spaceHitDir,
        star.data.radiusVisual * 0.4,
        '#FEF08A',
        accentHex,
        16,
        1.65
      );
      const now = performance.now();
      if (now - this.lastStarFlareSfxMs >= 180) {
        this.lastStarFlareSfxMs = now;
        playWeaponSfx('star-flare');
      }
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.16 * res.flareIntensity);
    }

    if (res.triggeredSupernova) {
      playWeaponSfx('star-supernova');
      this.cameraTrauma = 1.0;
      this.weaponFx.spawnShockwaveAt(
        star.rootGroup.position,
        star.data.radiusVisual * 1.8,
        '#FEF08A',
        2.2
      );
    }

    this.emitIntegritySnapshot();
  }

  private propagateSpaceShockwave(
    center: THREE.Vector3,
    radius: number,
    baseDamage: number,
    accentHex: string,
    weaponId: OrbitalWeaponId,
    sourceId?: string,
    depth = 0
  ): void {
    if (!this.builtSystem || radius <= 0 || depth > 2) return;
    const shockCenter = _shockCenters[Math.min(2, Math.max(0, depth))].copy(center);

    for (let i = 0; i < this.builtSystem.planets.length; i++) {
      const pl = this.builtSystem.planets[i];
      if (pl.data.id !== sourceId && this.isPlanetIntact(pl.data.id)) {
        const d = shockCenter.distanceTo(pl.rootGroup.position);
        const effR = radius + pl.data.radiusVisual;
        if (d <= effR) {
          const falloff = Math.max(0.2, 1 - d / effR);
          _spaceHitDir.subVectors(pl.rootGroup.position, shockCenter);
          if (_spaceHitDir.lengthSq() < 1e-4) _spaceHitDir.set(1, 0, 0);
          _spaceHitDir.normalize();
          _spaceHitPos
            .copy(pl.rootGroup.position)
            .addScaledVector(_spaceHitDir, -pl.data.radiusVisual);
          const impulse = _worldExitDir.copy(_spaceHitDir).multiplyScalar(68 * falloff);
          this.handlePlanetHit(
            pl,
            weaponId,
            Math.round(baseDamage * falloff),
            accentHex,
            impulse,
            _spaceHitPos,
            _spaceHitDir,
            { bypassShield: false }
          );
        }
      }

      if (pl.ringMesh && pl.ringOuterRadius) {
        const dRing = shockCenter.distanceTo(pl.rootGroup.position);
        if (dRing <= radius + pl.ringOuterRadius) {
          if (pl.data.id === sourceId) {
            const pPos = pl.rootGroup.position;
            for (let k = 0; k < 4; k++) {
              const ang = (k / 4) * Math.PI * 2 + 0.4;
              const rr = (pl.ringInnerRadius! + pl.ringOuterRadius) * 0.5;
              _spaceHitPos.set(
                pPos.x + Math.cos(ang) * rr,
                pPos.y,
                pPos.z + Math.sin(ang) * rr
              );
              this.blastPlanetRingAtWorldPoint(pl, _spaceHitPos, pl.ringOuterRadius * 0.42, accentHex, k === 0);
            }
          } else {
            this.blastPlanetRingAtWorldPoint(pl, shockCenter, radius * 0.72, accentHex, true);
          }
        }
      }

      const parentDestroyed = !this.isPlanetIntact(pl.data.id);
      for (let mIdx = 0; mIdx < pl.moons.length; mIdx++) {
        const m = pl.moons[mIdx];
        const mKey = `${pl.data.id}:${m.data.id}`;
        if (mKey === sourceId) continue;
        const mState = this.moonStates.get(mKey);
        if (!mState || mState.destroyed) continue;
        this.getMoonWorldPos(mKey, pl, m, _moonWorldPos);
        const dist = shockCenter.distanceTo(_moonWorldPos);
        const reach = radius + m.data.radiusVisual;
        if (dist <= reach) {
          const falloff = Math.max(0.25, 1 - dist / reach);
          _spaceHitDir.subVectors(_moonWorldPos, shockCenter).normalize();
          this.damageMoon(
            mKey,
            Math.round(baseDamage * falloff * 1.15),
            weaponId,
            accentHex,
            _moonWorldPos,
            _spaceHitDir,
            depth + 1
          );
          if (!mState.destroyed && (parentDestroyed || baseDamage >= 110)) {
            this.knockMoonLoose(mKey, shockCenter, 42 + falloff * 95);
          }
        } else if (pl.data.id === sourceId && parentDestroyed) {
          this.knockMoonLoose(mKey, shockCenter, 54);
        }
      }
    }

    if (this.builtSystem.beltData) {
      const beltHits = damageBeltInSphere(
        this.builtSystem.beltData.state,
        this.builtSystem.beltData.mesh.rotation.y,
        shockCenter.x,
        shockCenter.y,
        shockCenter.z,
        radius
      );
      if (beltHits.length > 0) {
        this.shatterBeltIndices(beltHits, accentHex);
      }
    }

    if (sourceId !== this.builtSystem.star.data.id && this.starState.phase === 'intact') {
      const starR = this.builtSystem.star.data.radiusVisual;
      const dStar = shockCenter.length();
      if (dStar <= radius + starR) {
        const falloff = Math.max(0.25, 1 - dStar / (radius + starR));
        _spaceHitPos.copy(shockCenter).normalize().multiplyScalar(starR);
        this.handleStarHit(Math.round(baseDamage * falloff), weaponId, _spaceHitPos, accentHex);
      }
    }
  }

  private raycastSpaceTargets = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    beamRadius: number
  ): SpaceRayHit | null => {
    if (!this.builtSystem) return null;
    let best: SpaceRayHit | null = null;
    let bestDist = maxDist;

    if (this.starState.phase === 'intact' || this.starState.phase === 'remnant') {
      const starR =
        this.builtSystem.star.data.radiusVisual *
        (this.starState.phase === 'remnant' ? 0.24 : 1.02) +
        beamRadius * 0.5;
      _scratchPos.set(-origin.x, -origin.y, -origin.z);
      const proj = _scratchPos.dot(dir);
      if (proj > 0 && proj < bestDist + starR) {
        const perpSq = _scratchPos.lengthSq() - proj * proj;
        if (perpSq <= starR * starR) {
          const hitDist = Math.max(1, proj - Math.sqrt(Math.max(0, starR * starR - perpSq)));
          if (hitDist < bestDist) {
            bestDist = hitDist;
            best = {
              kind: 'star',
              dist: hitDist,
              point: origin.clone().addScaledVector(dir, hitDist),
              targetId: this.builtSystem.star.data.id,
            };
          }
        }
      }
    }

    for (let i = 0; i < this.builtSystem.planets.length; i++) {
      const pl = this.builtSystem.planets[i];
      for (let mIdx = 0; mIdx < pl.moons.length; mIdx++) {
        const m = pl.moons[mIdx];
        const mKey = `${pl.data.id}:${m.data.id}`;
        const mState = this.moonStates.get(mKey);
        if (!mState || mState.destroyed) continue;
        this.getMoonWorldPos(mKey, pl, m, _moonWorldPos);
        const r = m.data.radiusVisual * (m.data.shapeVariant === 'vagina' ? 1.25 : 1.15) + beamRadius;
        _scratchPos.subVectors(_moonWorldPos, origin);
        const proj = _scratchPos.dot(dir);
        if (proj < 0 || proj > bestDist + r) continue;
        const perpSq = _scratchPos.lengthSq() - proj * proj;
        if (perpSq <= r * r) {
          const hitDist = Math.max(0.5, proj - Math.sqrt(Math.max(0, r * r - perpSq)));
          if (hitDist < bestDist) {
            bestDist = hitDist;
            best = {
              kind: 'moon',
              dist: hitDist,
              point: origin.clone().addScaledVector(dir, hitDist),
              targetId: mKey,
            };
          }
        }
      }

      if (
        pl.ringMesh &&
        pl.ringDamageMask &&
        pl.ringInnerRadius &&
        pl.ringOuterRadius &&
        pl.ringDamageMask.dispersal < 0.85
      ) {
        pl.tiltGroup.updateMatrixWorld(true);
        _invMatrix.copy(pl.tiltGroup.matrixWorld).invert();
        _ringLocalOrigin.copy(origin).applyMatrix4(_invMatrix);
        _ringLocalDir.copy(dir).transformDirection(_invMatrix).normalize();
        if (Math.abs(_ringLocalDir.y) > 1e-4) {
          const tPlane = -_ringLocalOrigin.y / _ringLocalDir.y;
          if (tPlane > 1 && tPlane < bestDist) {
            const lx = _ringLocalOrigin.x + _ringLocalDir.x * tPlane;
            const lz = _ringLocalOrigin.z + _ringLocalDir.z * tPlane;
            const lr = Math.hypot(lx, lz);
            if (lr >= pl.ringInnerRadius && lr <= pl.ringOuterRadius) {
              const u = (lr - pl.ringInnerRadius) / Math.max(1e-4, pl.ringOuterRadius - pl.ringInnerRadius);
              const v = (Math.atan2(-lz, lx) + Math.PI) / (Math.PI * 2);
              const col = Math.min(
                pl.ringDamageMask.radialRes - 1,
                Math.max(0, Math.floor(u * pl.ringDamageMask.radialRes))
              );
              const row = Math.min(
                pl.ringDamageMask.angularRes - 1,
                Math.max(0, Math.floor(v * pl.ringDamageMask.angularRes))
              );
              const carvedVal = pl.ringDamageMask.data[(row * pl.ringDamageMask.radialRes + col) * 4];
              if (carvedVal < 190) {
                bestDist = tPlane;
                best = {
                  kind: 'ring',
                  dist: tPlane,
                  point: origin.clone().addScaledVector(dir, tPlane),
                  targetId: pl.data.id,
                };
              }
            }
          }
        }
      }
    }

    return best;
  };

  private readonly spaceHooks: SpaceEnvironmentHooks = {
    raycastSpaceTargets: this.raycastSpaceTargets,
    onRayHitSpace: (weaponId, origin, dir, maxDist, damage, accentHex) => {
      if (!this.builtSystem) return;
      const beamRad = weaponId === 'death-beam' ? 18 : weaponId === 'solar-flare' ? 28 : 5.5;

      if (this.starState.phase === 'intact') {
        const starR = this.builtSystem.star.data.radiusVisual * 1.03 + beamRad * 0.5;
        _scratchPos.set(-origin.x, -origin.y, -origin.z);
        const proj = _scratchPos.dot(dir);
        if (proj > 0 && proj <= maxDist + starR) {
          const perpSq = _scratchPos.lengthSq() - proj * proj;
          if (perpSq <= starR * starR) {
            const hitDist = Math.max(1, proj - Math.sqrt(Math.max(0, starR * starR - perpSq)));
            if (hitDist <= maxDist) {
              _spaceHitPos.copy(origin).addScaledVector(dir, hitDist);
              this.handleStarHit(damage, weaponId, _spaceHitPos, accentHex);
            }
          }
        }
      }

      for (let i = 0; i < this.builtSystem.planets.length; i++) {
        const pl = this.builtSystem.planets[i];
        for (let mIdx = 0; mIdx < pl.moons.length; mIdx++) {
          const m = pl.moons[mIdx];
          const mKey = `${pl.data.id}:${m.data.id}`;
          const mState = this.moonStates.get(mKey);
          if (!mState || mState.destroyed) continue;
          this.getMoonWorldPos(mKey, pl, m, _moonWorldPos);
          const r = m.data.radiusVisual * 1.2 + beamRad;
          _scratchPos.subVectors(_moonWorldPos, origin);
          const proj = _scratchPos.dot(dir);
          if (proj < 0 || proj > maxDist + r) continue;
          const perpSq = _scratchPos.lengthSq() - proj * proj;
          if (perpSq <= r * r) {
            _spaceHitPos.copy(origin).addScaledVector(dir, Math.max(0, proj - r * 0.5));
            this.damageMoon(mKey, damage, weaponId, accentHex, _spaceHitPos, dir, 0);
          }
        }

        if (pl.ringMesh && pl.ringInnerRadius && pl.ringOuterRadius) {
          pl.tiltGroup.updateMatrixWorld(true);
          _invMatrix.copy(pl.tiltGroup.matrixWorld).invert();
          _ringLocalOrigin.copy(origin).applyMatrix4(_invMatrix);
          _ringLocalDir.copy(dir).transformDirection(_invMatrix).normalize();
          if (Math.abs(_ringLocalDir.y) > 1e-4) {
            const tPlane = -_ringLocalOrigin.y / _ringLocalDir.y;
            if (tPlane > 1 && tPlane <= maxDist) {
              const lx = _ringLocalOrigin.x + _ringLocalDir.x * tPlane;
              const lz = _ringLocalOrigin.z + _ringLocalDir.z * tPlane;
              const lr = Math.hypot(lx, lz);
              if (lr >= pl.ringInnerRadius - 12 && lr <= pl.ringOuterRadius + 12) {
                _spaceHitPos.copy(origin).addScaledVector(dir, tPlane);
                const splash =
                  weaponId === 'death-beam'
                    ? pl.data.radiusVisual * 0.65
                    : weaponId === 'solar-flare'
                      ? pl.data.radiusVisual * 0.85
                      : pl.data.radiusVisual * 0.28;
                this.blastPlanetRingAtWorldPoint(pl, _spaceHitPos, splash, accentHex, true);
              }
            }
          }
        }
      }

      if (this.builtSystem.beltData) {
        const beltHits = damageBeltAlongRay(
          this.builtSystem.beltData.state,
          this.builtSystem.beltData.mesh.rotation.y,
          origin.x,
          origin.y,
          origin.z,
          dir.x,
          dir.y,
          dir.z,
          maxDist,
          beamRad + 8
        );
        if (beltHits.length > 0) {
          this.shatterBeltIndices(beltHits, accentHex);
        }
      }
    },
    onProjectileStepSpace: (pos, vel, hitRadius, weaponId, damage, accentHex, piercing) => {
      if (!this.builtSystem) return false;
      _spaceHitDir.copy(vel).normalize();

      if (this.starState.phase === 'intact') {
        const starR = this.builtSystem.star.data.radiusVisual + hitRadius;
        if (pos.lengthSq() <= starR * starR) {
          this.handleStarHit(damage, weaponId, pos, accentHex);
          return !piercing;
        }
      }

      for (let i = 0; i < this.builtSystem.planets.length; i++) {
        const pl = this.builtSystem.planets[i];
        if (pl.ringMesh && pl.ringOuterRadius) {
          const dCenter = pos.distanceTo(pl.rootGroup.position);
          if (dCenter <= pl.ringOuterRadius + hitRadius * 1.5 && dCenter >= (pl.ringInnerRadius ?? 0) - hitRadius) {
            this.blastPlanetRingAtWorldPoint(
              pl,
              pos,
              Math.max(hitRadius * 2.2, pl.data.radiusVisual * 0.34),
              accentHex,
              true
            );
          }
        }

        for (let mIdx = 0; mIdx < pl.moons.length; mIdx++) {
          const m = pl.moons[mIdx];
          const mKey = `${pl.data.id}:${m.data.id}`;
          const mState = this.moonStates.get(mKey);
          if (!mState || mState.destroyed) continue;
          this.getMoonWorldPos(mKey, pl, m, _moonWorldPos);
          const r = m.data.radiusVisual * 1.2 + hitRadius;
          if (pos.distanceToSquared(_moonWorldPos) <= r * r) {
            this.damageMoon(mKey, damage, weaponId, accentHex, pos, _spaceHitDir, 0);
            if (!mState.destroyed && damage >= 75) {
              this.knockMoonLoose(mKey, pos, 62);
            }
            return !piercing;
          }
        }
      }

      if (this.builtSystem.beltData) {
        const beltHits = damageBeltInSphere(
          this.builtSystem.beltData.state,
          this.builtSystem.beltData.mesh.rotation.y,
          pos.x,
          pos.y,
          pos.z,
          hitRadius + 10
        );
        if (beltHits.length > 0) {
          this.shatterBeltIndices(beltHits, accentHex);
        }
      }

      return false;
    },
    onSpaceDetonation: (pos, radius, damage, accentHex, weaponId) => {
      this.propagateSpaceShockwave(pos, radius, damage, accentHex, weaponId, undefined, 0);
    },
    onBlackHolePullSpace: (bhPos, pullRange, eventHorizon, dps, dt) => {
      if (!this.builtSystem) return;
      for (let i = 0; i < this.builtSystem.planets.length; i++) {
        const pl = this.builtSystem.planets[i];
        if (pl.ringMesh && pl.ringOuterRadius) {
          const dRing = bhPos.distanceTo(pl.rootGroup.position);
          if (dRing <= pullRange * 0.72 + pl.ringOuterRadius && Math.random() < dt * 7.5) {
            this.blastPlanetRingAtWorldPoint(
              pl,
              bhPos,
              Math.max(24, pl.data.radiusVisual * 0.42),
              '#A855F7',
              false
            );
          }
        }
        for (let mIdx = 0; mIdx < pl.moons.length; mIdx++) {
          const m = pl.moons[mIdx];
          const mKey = `${pl.data.id}:${m.data.id}`;
          const mState = this.moonStates.get(mKey);
          if (!mState || mState.destroyed) continue;
          this.getMoonWorldPos(mKey, pl, m, _moonWorldPos);
          const dist = _moonWorldPos.distanceTo(bhPos);
          if (dist <= pullRange * 0.65) {
            if (!mState.rogue && dist <= pullRange * 0.48) {
              this.knockMoonLoose(mKey, bhPos, -48);
            }
            if (mState.rogue) {
              _spaceHitDir.subVectors(bhPos, _moonWorldPos).normalize();
              const pullAccel = 180 * (1 - dist / (pullRange * 0.75));
              mState.velX += _spaceHitDir.x * pullAccel * dt;
              mState.velY += _spaceHitDir.y * pullAccel * dt;
              mState.velZ += _spaceHitDir.z * pullAccel * dt;
            }
            if (dist <= eventHorizon + m.data.radiusVisual * 2.4) {
              this.damageMoon(mKey, dps * dt * 4.5, 'black-hole', '#A855F7', _moonWorldPos, _spaceHitDir, 0);
            }
          }
        }
      }

      if (this.builtSystem.beltData) {
        const beltHits = damageBeltInSphere(
          this.builtSystem.beltData.state,
          this.builtSystem.beltData.mesh.rotation.y,
          bhPos.x,
          bhPos.y,
          bhPos.z,
          eventHorizon * 2.4
        );
        if (beltHits.length > 0) {
          this.shatterBeltIndices(beltHits, '#A855F7');
        }
      }

      if (this.starState.phase === 'intact') {
        const starR = this.builtSystem.star.data.radiusVisual;
        const dStar = bhPos.length();
        if (dStar <= pullRange * 0.5 + starR) {
          _spaceHitPos.copy(bhPos).normalize().multiplyScalar(starR);
          this.handleStarHit(dps * dt * 1.8, 'black-hole', _spaceHitPos, '#A855F7');
        }
      }
    },
  };

  private isPlanetIntact = (planetId: string): boolean => {
    const st = this.planetIntegrity.get(planetId);
    return Boolean(st && !st.destroyed);
  };

  private handlePlanetHit = (
    target: BuiltPlanet,
    weaponId: OrbitalWeaponId,
    damage: number,
    accentHex: string,
    impulseVec: THREE.Vector3,
    impactPos: THREE.Vector3,
    impactDir: THREE.Vector3,
    meta?: PlanetHitMeta
  ): void => {
    if (this.disposed || !this.builtSystem) return;
    const latest = this.planetIntegrity.get(target.data.id);
    if (!latest || latest.destroyed) return;

    let effectiveDamage = damage;
    if (
      !meta?.bypassShield &&
      weaponId !== 'cryo-ray' &&
      weaponId !== 'terra-shield' &&
      effectiveDamage > 0
    ) {
      const shieldRes = this.weaponFx.autonomous.interceptWithShield(
        target,
        effectiveDamage,
        impactPos
      );
      if (shieldRes.absorbed) {
        this.weaponFx.spawnShockwaveAt(
          impactPos,
          target.data.radiusVisual * 0.34,
          shieldRes.broke ? '#F97316' : '#2DD4BF',
          shieldRes.broke ? 1.15 : 0.56,
          target.rootGroup.position,
          target.data.radiusVisual
        );
        playWeaponSfx(shieldRes.broke ? 'planet-hit' : 'shield-block');
        if (!shieldRes.broke || shieldRes.overflowDamage <= 0) {
          return;
        }
        effectiveDamage = shieldRes.overflowDamage;
      }
    }

    const disp = this.planetDisplacement.get(target.data.id);
    if (disp && impulseVec.lengthSq() > 0.0001) {
      disp.vel.add(impulseVec);
      if (disp.vel.lengthSq() > 2025) disp.vel.setLength(45);
    }

    _worldNormal.subVectors(impactPos, target.rootGroup.position);
    if (_worldNormal.lengthSq() < 1e-5) {
      _worldNormal.copy(impactDir).negate();
    }
    _worldNormal.normalize();

    const crust = target.crustDamage;
    const wobble = this.planetWobble.get(target.data.id);
    const isGasGiant = isGasGiantStyle(target.data.surfaceStyle);
    const splitState = this.planetSplit.get(target.data.id);

    if (weaponId === 'terra-shield') {
      if (crust) {
        target.surfaceMesh.updateMatrixWorld(true);
        _invMatrix.copy(target.surfaceMesh.matrixWorld).invert();
        _localImpact.copy(impactPos).applyMatrix4(_invMatrix);
        if (_localImpact.lengthSq() < 1e-6) _localImpact.copy(_worldNormal);
        _localEntryDir.copy(_localImpact).normalize();

        const posAttr = crust.geometry.attributes.position as THREE.BufferAttribute;
        const colAttr = crust.geometry.attributes.color as THREE.BufferAttribute;
        const frostPosAttr = crust.frostGeometry.attributes.position as THREE.BufferAttribute;
        const res = repairSurfacePatch(
          crust.buffer,
          crust.damageMask,
          _localEntryDir.x,
          _localEntryDir.y,
          _localEntryDir.z,
          0.46,
          0.52,
          posAttr.array as Float32Array,
          colAttr.array as Float32Array,
          frostPosAttr.array as Float32Array
        );
        if (crust.damageMask.dirty) {
          crust.damageTexture.needsUpdate = true;
          crust.damageMask.dirty = false;
        }
        if (res.affectedCount > 0) {
          posAttr.needsUpdate = true;
          colAttr.needsUpdate = true;
          frostPosAttr.needsUpdate = true;
          if (res.frostChanged) crust.frostDirty = true;
          const now = performance.now();
          if (now - crust.lastNormalUpdateMs >= 65) {
            crust.geometry.computeVertexNormals();
            if (crust.frostShellMesh.visible && crust.frostDirty) {
              crust.frostGeometry.computeVertexNormals();
              crust.frostDirty = false;
            }
            crust.lastNormalUpdateMs = now;
          }
        }
      }
      const nextHp = Math.min(latest.maxHp, latest.hp + 10);
      const nextCrack = Math.max(0, 1 - nextHp / Math.max(1, latest.maxHp));
      this.planetIntegrity.set(target.data.id, {
        ...latest,
        hp: nextHp,
        crackLevel: nextCrack,
      });
      if (target.surfaceUniforms) {
        target.surfaceUniforms.uCrackLevel.value = nextCrack > 0.14 ? (nextCrack - 0.14) / 0.86 : 0;
      }
      this.planetIonCharge.set(
        target.data.id,
        Math.max(0, (this.planetIonCharge.get(target.data.id) ?? 0) - 0.35)
      );
      this.planetCloudBurn.set(
        target.data.id,
        Math.max(0, (this.planetCloudBurn.get(target.data.id) ?? 0) - 0.25)
      );
      this.weaponFx.spawnImpactEjecta(
        impactPos,
        _worldNormal,
        target.data.radiusVisual,
        '#99F6E4',
        '#14B8A6',
        6,
        0.55
      );
      this.emitIntegritySnapshot();
      return;
    }

    if (crust) {
      target.surfaceMesh.updateMatrixWorld(true);
      _invMatrix.copy(target.surfaceMesh.matrixWorld).invert();
      _localImpact.copy(impactPos).applyMatrix4(_invMatrix);
      if (_localImpact.lengthSq() < 1e-6) {
        _localImpact.copy(_worldNormal);
      }
      _localEntryDir.copy(_localImpact).normalize();

      const posAttr = crust.geometry.attributes.position as THREE.BufferAttribute;
      const colAttr = crust.geometry.attributes.color as THREE.BufferAttribute;
      const frostPosAttr = crust.frostGeometry.attributes.position as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;
      const colArr = colAttr.array as Float32Array;
      const frostPosArr = frostPosAttr.array as Float32Array;

      let didDeform = false;
      let coreExposed = false;
      let maxDepth = 0;

      let shatterDepthMult = 1;
      if (
        weaponId !== 'cryo-ray' &&
        weaponId !== 'solar-flare' &&
        weaponId !== 'grey-goo'
      ) {
        const frostVal = sampleFrostAt(
          crust.buffer,
          _localEntryDir.x,
          _localEntryDir.y,
          _localEntryDir.z
        );
        const shatter = evaluateCryoShatter(frostVal, weaponId);
        if (shatter.triggered) {
          shatterDepthMult = shatter.depthMult;
          effectiveDamage = Math.round(effectiveDamage * shatter.damageMult);
          this.weaponFx.spawnShockwaveAt(
            impactPos,
            target.data.radiusVisual * 0.56,
            '#67E8F9',
            0.95,
            target.rootGroup.position,
            target.data.radiusVisual
          );
          this.weaponFx.spawnImpactEjecta(
            impactPos,
            _worldNormal,
            target.data.radiusVisual,
            '#ECFEFF',
            '#38BDF8',
            20,
            1.75
          );
          playWeaponSfx('cryo-shatter');
        }
      }

      if (weaponId === 'cryo-ray') {
        const res = applySurfaceFreeze(
          crust.buffer,
          _localEntryDir.x,
          _localEntryDir.y,
          _localEntryDir.z,
          0.34,
          0.72,
          posArr,
          colArr,
          frostPosArr
        );
        paintDamageFreeze(
          crust.damageMask,
          _localEntryDir.x,
          _localEntryDir.y,
          _localEntryDir.z,
          0.36,
          0.78
        );
        didDeform = res.affectedCount > 0;
        if (res.frostChanged) {
          crust.frostDirty = true;
        }
        if (didDeform) {
          crust.frostShellMesh.visible = true;
        }
        this.weaponFx.spawnImpactEjecta(
          impactPos,
          _worldNormal,
          target.data.radiusVisual,
          '#ECFEFF',
          '#38BDF8',
          8,
          0.65
        );
      } else if (weaponId === 'solar-flare') {
        paintThermalWave(
          crust.damageMask,
          _localEntryDir.x,
          _localEntryDir.y,
          _localEntryDir.z,
          0.95,
          0.94
        );
        this.planetCloudBurn.set(
          target.data.id,
          Math.min(1, (this.planetCloudBurn.get(target.data.id) ?? 0) + 0.24)
        );
        this.weaponFx.spawnImpactEjecta(
          impactPos,
          _worldNormal,
          target.data.radiusVisual,
          '#FEF08A',
          '#F97316',
          14,
          1.1
        );
      } else if (weaponId === 'solar-lance') {
        const now = performance.now();
        const isContinuous =
          meta?.isTrench &&
          this.lastTrenchPlanetId === target.data.id &&
          now - this.lastTrenchMs < 280;
        if (isContinuous && !isGasGiant && splitState) {
          if (
            recordPlanetSliceArc(
              splitState,
              this.lastTrenchDir.x,
              this.lastTrenchDir.y,
              this.lastTrenchDir.z,
              _localEntryDir.x,
              _localEntryDir.y,
              _localEntryDir.z
            )
          ) {
            this.triggerPlanetSplitVisuals(target, splitState);
          }
        }
        if (isGasGiant) {
          paintThermalWave(
            crust.damageMask,
            _localEntryDir.x,
            _localEntryDir.y,
            _localEntryDir.z,
            0.34,
            0.95
          );
          this.planetCloudBurn.set(
            target.data.id,
            Math.min(1, (this.planetCloudBurn.get(target.data.id) ?? 0) + 0.08)
          );
        } else if (isContinuous) {
          const samples = computeTrenchSamplePoints(
            this.lastTrenchDir,
            _localEntryDir,
            0.048,
            8
          );
          const res = applyTrenchSlice(
            crust.buffer,
            crust.damageMask,
            samples,
            0.145,
            Math.min(0.32, 0.115 * shatterDepthMult),
            0.98,
            posArr,
            colArr,
            frostPosArr
          );
          didDeform = res.affectedCount > 0;
          if (res.frostChanged) crust.frostDirty = true;
          coreExposed = res.coreExposed;
          maxDepth = res.maxDepth;
        } else {
          const res = applySurfaceCrater(
            crust.buffer,
            _localEntryDir.x,
            _localEntryDir.y,
            _localEntryDir.z,
            0.145,
            Math.min(0.32, 0.115 * shatterDepthMult),
            0.98,
            posArr,
            colArr,
            frostPosArr
          );
          paintDamageCrater(
            crust.damageMask,
            _localEntryDir.x,
            _localEntryDir.y,
            _localEntryDir.z,
            0.145,
            0.98,
            1.0
          );
          didDeform = res.affectedCount > 0;
          if (res.frostChanged) crust.frostDirty = true;
          coreExposed = res.coreExposed;
          maxDepth = res.maxDepth;
        }
        this.lastTrenchPlanetId = target.data.id;
        this.lastTrenchDir.copy(_localEntryDir);
        this.lastTrenchMs = now;
        this.weaponFx.spawnImpactEjecta(
          impactPos,
          _worldNormal,
          target.data.radiusVisual,
          '#FEF08A',
          '#F97316',
          9,
          0.9
        );
      } else if (weaponId === 'railgun') {
        const chargeInfo = computeRailgunCharge((meta?.railgunCharge ?? 0) * 0.65, 0.65);
        _normalMat.getNormalMatrix(_invMatrix);
        _localExitDir.copy(impactDir).applyMatrix3(_normalMat).normalize();
        _localExitDir.addScaledVector(_localEntryDir, -0.55).normalize();

        const boreDepth = Math.min(0.62, chargeInfo.boreDepth * shatterDepthMult);
        const res = applyThroughBore(
          crust.buffer,
          _localEntryDir.x,
          _localEntryDir.y,
          _localEntryDir.z,
          _localExitDir.x,
          _localExitDir.y,
          _localExitDir.z,
          chargeInfo.boreRadius,
          boreDepth,
          posArr,
          colArr,
          frostPosArr
        );
        paintDamageCrater(
          crust.damageMask,
          _localEntryDir.x,
          _localEntryDir.y,
          _localEntryDir.z,
          chargeInfo.boreRadius,
          0.95,
          1.0
        );
        paintDamageCrater(
          crust.damageMask,
          _localExitDir.x,
          _localExitDir.y,
          _localExitDir.z,
          chargeInfo.boreRadius * 1.25,
          1.0,
          1.0
        );
        didDeform = res.affectedCount > 0;
        if (res.frostChanged) crust.frostDirty = true;
        coreExposed = res.coreExposed;
        maxDepth = res.maxDepth;

        if (wobble) {
          applyAxialWobbleImpulse(
            wobble,
            (impactDir.y - 0.2) * chargeInfo.wobbleImpulse,
            (impactDir.x + 0.25) * chargeInfo.wobbleImpulse
          );
        }

        this.weaponFx.spawnImpactEjecta(
          impactPos,
          _worldNormal,
          target.data.radiusVisual,
          '#FF7A2F',
          '#38BDF8',
          14,
          1.25
        );
        _worldExitPos
          .copy(_localExitDir)
          .multiplyScalar(target.data.radiusVisual)
          .applyMatrix4(target.surfaceMesh.matrixWorld);
        _worldExitDir.subVectors(_worldExitPos, target.rootGroup.position).normalize();
        _worldExitJetEnd
          .copy(_worldExitPos)
          .addScaledVector(
            _worldExitDir,
            target.data.radiusVisual * (1.25 + chargeInfo.charge * 1.45)
          );
        this.weaponFx.spawnCustomBeam(
          _worldExitPos,
          _worldExitJetEnd,
          0xfef08a,
          0xf97316,
          0.34
        );
        this.weaponFx.spawnShockwaveAt(
          _worldExitPos,
          target.data.radiusVisual * (0.44 + chargeInfo.charge * 0.26),
          '#FF7A2F',
          0.96,
          target.rootGroup.position,
          target.data.radiusVisual
        );
        this.weaponFx.spawnImpactEjecta(
          _worldExitPos,
          _worldExitDir,
          target.data.radiusVisual,
          '#FDE047',
          '#F97316',
          24,
          1.75
        );
      } else if (weaponId === 'grey-goo') {
        if (Math.random() < 0.16) {
          paintDamageCrater(
            crust.damageMask,
            _localEntryDir.x,
            _localEntryDir.y,
            _localEntryDir.z,
            0.22,
            0.42,
            0.25
          );
        }
        if (Math.random() < 0.25) {
          this.weaponFx.spawnImpactEjecta(
            impactPos,
            _worldNormal,
            target.data.radiusVisual,
            '#E9D5FF',
            '#A855F7',
            6,
            0.65
          );
        }
      } else {
        let angRadius = 0.2;
        let depth = 0.11;
        let scorch = 0.9;
        let ejectaCount = 12;
        let ejectaSpeed = 1.0;
        let ejectaPrimary = '#FF6B2B';
        let ejectaSecondary = '#FDE047';

        if (weaponId === 'meteor-barrage') {
          angRadius = 0.31;
          depth = 0.22;
          scorch = 0.94;
          ejectaCount = 18;
          ejectaSpeed = 1.35;
        } else if (weaponId === 'moon-throw') {
          angRadius = 0.56;
          depth = 0.36;
          scorch = 1.0;
          ejectaCount = 26;
          ejectaSpeed = 1.95;
          if (wobble) {
            applyAxialWobbleImpulse(wobble, 1.35, -1.15);
          }
        } else if (weaponId === 'death-beam') {
          angRadius = 0.46;
          depth = 0.44;
          scorch = 1.0;
          ejectaCount = 26;
          ejectaSpeed = 1.9;
          ejectaPrimary = '#A3E635';
          ejectaSecondary = '#FEF08A';
          if (wobble) {
            applyAxialWobbleImpulse(wobble, -0.9, 1.05);
          }
        } else if (weaponId === 'invasion-fleet') {
          angRadius = 0.17;
          depth = 0.11;
          scorch = 0.85;
          ejectaCount = 10;
          ejectaSpeed = 1.05;
          ejectaPrimary = accentHex === '#4ADE80' ? '#4ADE80' : '#93C5FD';
          ejectaSecondary = accentHex === '#4ADE80' ? '#BBF7D0' : '#3B82F6';
        } else if (weaponId === 'mirv-nukes') {
          angRadius = 0.36;
          depth = 0.18;
          scorch = 1.0;
          ejectaCount = 20;
          ejectaSpeed = 1.55;
          ejectaPrimary = '#FEF08A';
          ejectaSecondary = '#F97316';
          this.planetCloudBurn.set(
            target.data.id,
            Math.min(1, (this.planetCloudBurn.get(target.data.id) ?? 0) + 0.14)
          );
        } else if (weaponId === 'nova-bomb') {
          angRadius = 0.64;
          depth = 0.42;
          scorch = 1.0;
          ejectaCount = 26;
          ejectaSpeed = 1.9;
          if (wobble) {
            applyAxialWobbleImpulse(wobble, 1.2, 1.1);
          }
        } else if (weaponId === 'space-worm') {
          angRadius = 0.26;
          depth = 0.28;
          scorch = 0.92;
          ejectaCount = 18;
          ejectaSpeed = 1.4;
          ejectaPrimary = '#F472B6';
          ejectaSecondary = '#F97316';
          if (wobble) {
            applyAxialWobbleImpulse(wobble, 0.48, -0.42);
          }
        } else if (weaponId === 'lightning-storm') {
          angRadius = 0.16;
          depth = 0.045;
          scorch = 0.72;
          ejectaCount = 8;
          ejectaSpeed = 1.1;
          ejectaPrimary = '#E0F2FE';
          ejectaSecondary = '#38BDF8';
          this.planetIonCharge.set(
            target.data.id,
            Math.min(1, (this.planetIonCharge.get(target.data.id) ?? 0) + 0.32)
          );
        } else if (weaponId === 'black-hole') {
          angRadius = 0.3;
          depth = 0.095;
          scorch = 0.72;
          ejectaCount = 10;
          ejectaSpeed = 0.75;
        }

        const finalDepth = Math.min(0.62, depth * shatterDepthMult);
        if (isGasGiant) {
          paintThermalWave(
            crust.damageMask,
            _localEntryDir.x,
            _localEntryDir.y,
            _localEntryDir.z,
            angRadius * 1.45,
            scorch
          );
          this.planetCloudBurn.set(
            target.data.id,
            Math.min(1, (this.planetCloudBurn.get(target.data.id) ?? 0) + 0.12)
          );
        } else {
          const res = applySurfaceCrater(
            crust.buffer,
            _localEntryDir.x,
            _localEntryDir.y,
            _localEntryDir.z,
            angRadius,
            finalDepth,
            scorch,
            posArr,
            colArr,
            frostPosArr
          );
          paintDamageCrater(
            crust.damageMask,
            _localEntryDir.x,
            _localEntryDir.y,
            _localEntryDir.z,
            angRadius,
            scorch,
            weaponId === 'black-hole' ? 0.45 : 1.0
          );
          didDeform = res.affectedCount > 0;
          if (res.frostChanged) crust.frostDirty = true;
          coreExposed = res.coreExposed;
          maxDepth = res.maxDepth;
        }

        if (weaponId !== 'black-hole' || Math.random() < 0.32) {
          this.weaponFx.spawnImpactEjecta(
            impactPos,
            _worldNormal,
            target.data.radiusVisual,
            ejectaPrimary,
            ejectaSecondary,
            ejectaCount,
            ejectaSpeed
          );
        }
      }

      if (crust.damageMask.dirty) {
        crust.damageTexture.needsUpdate = true;
        crust.damageMask.dirty = false;
      }

      if (didDeform) {
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        frostPosAttr.needsUpdate = true;
        if (coreExposed) {
          crust.moltenMantleMesh.visible = true;
        }
        if (maxDepth > 0.3) {
          crust.moltenCoreMesh.visible = true;
        }
        const now = performance.now();
        if (now - crust.lastNormalUpdateMs >= 65) {
          crust.geometry.computeVertexNormals();
          if (crust.frostShellMesh.visible && crust.frostDirty) {
            crust.frostGeometry.computeVertexNormals();
            crust.frostDirty = false;
          }
          crust.lastNormalUpdateMs = now;
        }
      }
    } else if (weaponId === 'cryo-ray') {
      this.weaponFx.spawnImpactEjecta(
        impactPos,
        _worldNormal,
        target.data.radiusVisual,
        '#ECFEFF',
        '#38BDF8',
        10,
        0.75
      );
    }

    if (weaponId === 'cryo-ray' || effectiveDamage <= 0) {
      this.planetIntegrity.set(target.data.id, recordPlanetScar(latest));
      this.emitIntegritySnapshot();
      return;
    }

    const result = applyPlanetDamage(latest, effectiveDamage);
    this.planetIntegrity.set(target.data.id, result.state);

    const prevMeta = this.planetLastImpactMeta.get(target.data.id);
    const parsedHex = parseInt(accentHex.replace('#', ''), 16);
    this.planetLastImpactMeta.set(target.data.id, {
      seq: (prevMeta?.seq ?? 0) + 1,
      colorHex: Number.isFinite(parsedHex) ? parsedHex : 0xff6b2c,
      strength: Math.min(1, Math.max(0.2, effectiveDamage / 180)),
      cause: this.getOrbitalWeaponCauseLabel(weaponId),
    });

    if (result.didDestroy) {
      if (splitState) splitState.stage = 'shattered';
      this.setPlanetShellVisible(target, false);
      target.orbitMaterial.opacity = 0.14;
      this.weaponFx.spawnShockwaveAt(
        target.rootGroup.position,
        target.data.radiusVisual * (isGasGiant ? 1.85 : 1.15),
        isGasGiant ? target.data.swatchColor : accentHex,
        isGasGiant ? 1.85 : 1.55
      );
      this.weaponFx.spawnShatteredDebris(target);
      playWeaponSfx('planet-shatter');
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.85);
      this.propagateSpaceShockwave(
        target.rootGroup.position,
        target.data.radiusVisual * (isGasGiant ? 4.4 : 3.6),
        isGasGiant ? 260 : 210,
        accentHex,
        weaponId,
        target.data.id,
        0
      );
      this.rebuildOrbitalColliders();
      this.updateOrbitalColliders();
    } else if (result.newlyDamaged) {
      if (splitState) {
        const newlySplit = evaluatePlanetSplitTrigger(
          splitState,
          result.state.hp,
          result.state.maxHp,
          isGasGiant,
          _localEntryDir.x,
          _localEntryDir.y,
          _localEntryDir.z
        );
        if (isGasGiant && target.surfaceUniforms) {
          target.surfaceUniforms.uGasStrip.value = splitState.gasStripped;
        } else if (newlySplit) {
          this.triggerPlanetSplitVisuals(target, splitState);
        }
      }
      if (effectiveDamage >= 10) {
        this.weaponFx.spawnShockwaveAt(
          impactPos,
          target.data.radiusVisual * 0.38,
          accentHex,
          0.72,
          target.rootGroup.position,
          target.data.radiusVisual
        );
        playWeaponSfx('planet-hit');
      }
      if (result.state.crackLevel > 0.14) {
        this.weaponFx.setPlanetCrackGlow(
          target,
          (result.state.crackLevel - 0.14) / 0.86
        );
      }
      this.cameraTrauma = Math.min(
        1,
        this.cameraTrauma + Math.min(0.28, effectiveDamage * 0.0022)
      );
    }

    this.emitIntegritySnapshot();
  };

  private handleBlackHoleAccelPlanet = (
    planet: BuiltPlanet,
    ax: number,
    ay: number,
    az: number
  ): void => {
    const disp = this.planetDisplacement.get(planet.data.id);
    if (!disp) return;
    disp.vel.x += ax * 0.14;
    disp.vel.y += ay * 0.14;
    disp.vel.z += az * 0.14;
  };

  private tryFireArmedWeapon(useCursorNdc: boolean, railgunCharge = 0): boolean {
    if (!this.builtSystem || !this.armedWeaponId) return false;
    const spec = getOrbitalWeapon(this.armedWeaponId);
    const now = performance.now();
    if (now - this.lastWeaponFireMs < spec.cooldownSec * 1000) {
      return false;
    }
    this.lastWeaponFireMs = now;

    if (useCursorNdc) {
      this.raycaster.setFromCamera(this.aimPointerNdc, this.camera);
    } else {
      _pointerNdc.set(0, 0);
      this.raycaster.setFromCamera(_pointerNdc, this.camera);
    }

    const rayOrigin = this.raycaster.ray.origin;
    const rayDir = this.raycaster.ray.direction;

    let bestHitDist = 7200;
    for (const p of this.builtSystem.planets) {
      if (!this.isPlanetIntact(p.data.id)) continue;
      const r = p.data.radiusVisual * (p.data.shapeVariant === 'phallic' ? 1.45 : 1.01);
      _scratchPos.subVectors(p.rootGroup.position, rayOrigin);
      const proj = _scratchPos.dot(rayDir);
      if (proj < 0 || proj > bestHitDist) continue;
      const perpSq = _scratchPos.lengthSq() - proj * proj;
      if (perpSq <= r * r) {
        const hitDist = Math.max(0.25, proj - Math.sqrt(Math.max(0, r * r - perpSq)));
        if (hitDist < bestHitDist) {
          bestHitDist = hitDist;
        }
      }
    }
    const spaceAimHit = this.raycastSpaceTargets(rayOrigin, rayDir, bestHitDist, 4.0);
    if (spaceAimHit && spaceAimHit.dist < bestHitDist) {
      bestHitDist = spaceAimHit.dist;
    }
    _aimTargetPoint.copy(rayOrigin).addScaledVector(rayDir, bestHitDist);

    this.camera.getWorldDirection(_camForward).normalize();
    _camRight.crossVectors(_camForward, _worldUp);
    if (_camRight.lengthSq() < 1e-4) _camRight.set(1, 0, 0);
    _camRight.normalize();
    _camUp.crossVectors(_camRight, _camForward).normalize();

    const sideSign =
      this.armedWeaponId === 'cryo-ray' || this.armedWeaponId === 'terra-shield' ? -1 : 1;
    const offsetScale = Math.min(4.8, Math.max(0.24, bestHitDist * 0.025));
    _fireOrigin
      .copy(this.camera.position)
      .addScaledVector(_camForward, Math.min(4.8, bestHitDist * 0.08))
      .addScaledVector(_camRight, sideSign * offsetScale)
      .addScaledVector(_camUp, -offsetScale * 0.65);

    _fireDir.subVectors(_aimTargetPoint, _fireOrigin);
    if (_fireDir.lengthSq() < 1e-5) {
      _fireDir.copy(rayDir);
    } else {
      _fireDir.normalize();
    }

    playWeaponSfx(this.armedWeaponId);
    this.cameraTrauma = Math.min(
      1,
      this.cameraTrauma +
        (spec.damage === 0
          ? 0.02
          : spec.cooldownSec < 0.2
            ? 0.05
            : 0.16 + railgunCharge * 0.14)
    );
    this.shotsFiredTotal++;
    this.container.dataset.shotsFired = String(this.shotsFiredTotal);

    this.weaponFx.fireFreeAim(
      this.armedWeaponId,
      _fireOrigin,
      _fireDir,
      spec.damage,
      spec.accentHex,
      this.builtSystem.planets,
      this.isPlanetIntact,
      this.handlePlanetHit,
      rayOrigin,
      rayDir,
      railgunCharge,
      this.spaceHooks
    );
    return true;
  }

  private resetPlanetVisualCrust(planet: BuiltPlanet): void {
    this.planetIonCharge.set(planet.data.id, 0);
    this.planetCloudBurn.set(planet.data.id, 0);
    this.planetWobble.set(planet.data.id, createAxialWobbleState());
    const split = this.planetSplit.get(planet.data.id);
    if (split) resetPlanetSplitState(split);
    planet.tiltGroup.rotation.set(0, 0, THREE.MathUtils.degToRad(planet.data.axialTiltDeg));
    if (planet.surfaceUniforms) {
      planet.surfaceUniforms.uCrackLevel.value = 0;
      planet.surfaceUniforms.uIonCharge.value = 0;
      planet.surfaceUniforms.uCloudBurn.value = 0;
      planet.surfaceUniforms.uInfectionRadius.value = 0;
      planet.surfaceUniforms.uSplitGap.value = 0;
      planet.surfaceUniforms.uGasStrip.value = 0;
    }
    if (planet.ringDamageMask && planet.ringDamageTexture && planet.ringHandle) {
      resetRingDamageMask(planet.ringDamageMask);
      planet.ringDamageTexture.needsUpdate = true;
      planet.ringDamageMask.dirty = false;
      planet.ringHandle.uniforms.uRingDispersal.value = 0;
      if (planet.ringMesh) planet.ringMesh.visible = true;
    }
    if (planet.cloudUniforms) {
      for (const cu of planet.cloudUniforms) {
        cu.uCloudBurn.value = 0;
      }
    }
    if (planet.atmoHandle) {
      planet.atmoHandle.uniforms.uIonCharge.value = 0;
    }
    const crust = planet.crustDamage;
    if (!crust) return;
    const posAttr = crust.geometry.attributes.position as THREE.BufferAttribute;
    const colAttr = crust.geometry.attributes.color as THREE.BufferAttribute;
    const frostPosAttr = crust.frostGeometry.attributes.position as THREE.BufferAttribute;
    resetPlanetCrust(
      crust.buffer,
      posAttr.array as Float32Array,
      colAttr.array as Float32Array,
      frostPosAttr.array as Float32Array
    );
    resetDamageMask(crust.damageMask);
    crust.damageTexture.needsUpdate = true;
    crust.damageMask.dirty = false;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    frostPosAttr.needsUpdate = true;
    crust.geometry.computeVertexNormals();
    crust.frostGeometry.computeVertexNormals();
    crust.frostDirty = false;
    crust.frostShellMesh.visible = false;
    crust.moltenMantleMesh.visible = false;
    crust.moltenCoreMesh.visible = false;
  }

  private restorePlanetMoons(planet: BuiltPlanet): void {
    for (const m of planet.moons) {
      const mKey = `${planet.data.id}:${m.data.id}`;
      const mState = this.moonStates.get(mKey);
      if (mState) {
        resetMoonDestructionState(mState);
        this.updateMoonMaterialVisuals(m, mState);
      }
      if (m.mesh.parent !== m.orbitPivot) {
        m.orbitPivot.add(m.mesh);
      }
      m.mesh.visible = true;
      m.mesh.rotation.set(0, 0, 0);
      m.orbitPivot.visible = true;
      if (m.orbitLine) m.orbitLine.visible = this.options.showOrbits;
    }
  }

  public restorePlanet(planetId: string): void {
    if (!this.builtSystem) return;
    const target = this.builtSystem.planets.find((p) => p.data.id === planetId);
    if (!target) return;

    this.weaponFx.clearPlanetDebris(planetId);
    this.resetPlanetVisualCrust(target);
    target.tiltGroup.visible = true;
    this.setPlanetShellVisible(target, true);
    target.focusRingMesh.visible = true;
    target.orbitMaterial.opacity = this.focusedBodyId === planetId ? 0.78 : 0.34;
    this.restorePlanetMoons(target);

    const disp = this.planetDisplacement.get(planetId);
    if (disp) {
      disp.offset.set(0, 0, 0);
      disp.vel.set(0, 0, 0);
    }

    this.planetIntegrity.set(planetId, createPlanetIntegrity(PLANET_DEFAULT_MAX_HP));
    this.planetLastImpactMeta.delete(planetId);
    this.planetCivs.set(planetId, createPlanetCivilization(planetId, target.data.surfaceStyle));
    playWeaponSfx('planet-restore');
    this.rebuildOrbitalColliders();
    this.updateOrbitalColliders();
    this.emitIntegritySnapshot();
    this.emitPopulationSnapshot(true);
  }

  public restoreAllPlanets(): void {
    if (!this.builtSystem) return;
    this.weaponFx.clearAll();
    this.planetLastImpactMeta.clear();
    this.anyRingDamaged = false;

    const star = this.builtSystem.star;
    resetStarDestructionState(this.starState);
    star.surfaceMat.uniforms.uInstability.value = 0;
    star.surfaceMat.uniforms.uRemnant.value = 0;
    star.coronaMat.uniforms.uInstability.value = 0;
    star.coronaMat.uniforms.uRemnant.value = 0;
    star.surfaceMesh.scale.setScalar(1);
    star.coronaMesh.scale.setScalar(1);
    star.glowSprite.scale.set(star.baseGlowScale, star.baseGlowScale, 1);
    star.glowMat.color.setHex(0xffffff);
    star.glowMat.opacity = 0.72;
    star.pulsarJetGroup.visible = false;
    star.gimbalGroup.visible = this.options.showEclipticGrid;
    this.starLight.color.copy(_starBaseColor);
    this.starLight.intensity = 4.8;
    this.keyDirLight.color.copy(_starBaseColor);
    if (this.supernovaShellMesh) {
      this.supernovaShellMesh.visible = false;
    }

    if (this.builtSystem.beltData) {
      const bd = this.builtSystem.beltData;
      resetBeltDestructionState(bd.state);
      for (let i = 0; i < bd.initMatrices.length; i++) {
        bd.mesh.setMatrixAt(i, bd.initMatrices[i]);
      }
      bd.mesh.instanceMatrix.needsUpdate = true;
    }

    for (const p of this.builtSystem.planets) {
      this.resetPlanetVisualCrust(p);
      p.tiltGroup.visible = true;
      this.setPlanetShellVisible(p, true);
      p.focusRingMesh.visible = true;
      p.orbitMaterial.opacity = this.focusedBodyId === p.data.id ? 0.78 : 0.34;
      this.restorePlanetMoons(p);
      const disp = this.planetDisplacement.get(p.data.id);
      if (disp) {
        disp.offset.set(0, 0, 0);
        disp.vel.set(0, 0, 0);
      }
      this.planetIntegrity.set(p.data.id, createPlanetIntegrity(PLANET_DEFAULT_MAX_HP));
      this.planetCivs.set(p.data.id, createPlanetCivilization(p.data.id, p.data.surfaceStyle));
    }
    this.evacShuttles.length = 0;
    playWeaponSfx('planet-restore');
    this.rebuildOrbitalColliders();
    this.updateOrbitalColliders();
    this.emitIntegritySnapshot();
    this.emitPopulationSnapshot(true);
  }

  private emitIntegritySnapshot(): void {
    const out: Record<string, PlanetIntegrityState> = {};
    let destroyedCount = 0;
    let scarsTotal = 0;
    for (const [id, st] of this.planetIntegrity.entries()) {
      out[id] = { ...st };
      if (st.destroyed) destroyedCount++;
      scarsTotal += st.scarCount;
    }
    if (this.builtSystem) {
      let spaceScars = this.anyRingDamaged ? 1 : 0;
      let spaceDestroyed = false;
      for (const mState of this.moonStates.values()) {
        if (mState.destroyed) {
          spaceDestroyed = true;
          destroyedCount++;
        } else if (mState.scorch > 0.01 || mState.frost > 0.01 || mState.rogue) {
          spaceScars++;
        }
      }
      if (this.builtSystem.beltData && this.builtSystem.beltData.state.destroyedCount > 0) {
        spaceScars += this.builtSystem.beltData.state.destroyedCount;
      }
      if (this.starState.phase !== 'intact' || this.starState.instability > 0.01) {
        const starGone = this.starState.phase !== 'intact';
        if (starGone) destroyedCount++;
        out[this.builtSystem.star.data.id] = {
          hp: this.starState.hp,
          maxHp: this.starState.maxHp,
          destroyed: starGone,
          crackLevel: this.starState.instability,
          scarCount: Math.max(1, Math.round(this.starState.instability * 10)),
          hitFlash: 0,
        };
      }
      if (spaceDestroyed || spaceScars > 0) {
        out.__space = {
          hp: spaceDestroyed ? 0 : 100,
          maxHp: 100,
          destroyed: spaceDestroyed,
          crackLevel: 0,
          scarCount: spaceScars,
          hitFlash: 0,
        };
      }
    }
    this.container.dataset.destroyedCount = String(destroyedCount);
    this.container.dataset.scarsTotal = String(scarsTotal);
    this.container.dataset.shotsFired = String(this.shotsFiredTotal);
    this.callbacks.onPlanetIntegrityChange?.(out);
  }

  private getBodyWorldPosition(bodyId: string, out: THREE.Vector3): boolean {
    if (!this.builtSystem) return false;
    if (this.builtSystem.star.data.id === bodyId) {
      out.set(0, 0, 0);
      return true;
    }
    const found = this.builtSystem.planets.find((p) => p.data.id === bodyId);
    if (found) {
      out.copy(found.rootGroup.position);
      return true;
    }
    return false;
  }

  private getEffectiveStarRadius(): number {
    if (!this.builtSystem) return 176;
    const baseR = this.builtSystem.star.data.radiusVisual;
    return this.starState.phase === 'remnant' ? baseR * 0.28 : baseR;
  }

  private getBodyRadius(bodyId: string): number {
    if (!this.builtSystem) return 2.5;
    if (this.builtSystem.star.data.id === bodyId) {
      return this.getEffectiveStarRadius();
    }
    const found = this.builtSystem.planets.find((p) => p.data.id === bodyId);
    return found ? found.data.radiusVisual : 2.5;
  }

  private getIdealFocusDistance(bodyId: string): number {
    if (!this.builtSystem) return 110;
    if (this.builtSystem.star.data.id === bodyId) {
      return this.getEffectiveStarRadius() * 6.4;
    }
    const found = this.builtSystem.planets.find((p) => p.data.id === bodyId);
    if (!found) return 75;
    const r = found.data.radiusVisual;
    const ringBoost = found.data.rings ? found.data.rings.outerFactor * 0.72 : 1.0;
    const shapeBoost = found.data.shapeVariant === 'phallic' ? 1.38 : 1.0;
    return Math.max(r * 4.8, r * 5.2 * ringBoost * shapeBoost);
  }

  private getEntryThreshold(planet: PlanetData): number {
    return getPlanetEntryThreshold(planet.radiusVisual, planet.shapeVariant);
  }

  private getNearestSurfaceClearance(): number {
    if (!this.builtSystem) return 40;
    let minClearance = Math.max(
      0.15,
      this.camera.position.length() - this.getEffectiveStarRadius()
    );
    for (const p of this.builtSystem.planets) {
      if (this.planetIntegrity.get(p.data.id)?.destroyed) continue;
      const dist = this.camera.position.distanceTo(p.rootGroup.position) - p.data.radiusVisual;
      if (dist < minClearance) {
        minClearance = Math.max(0.06, dist);
      }
    }
    return minClearance;
  }

  private updateOrbits(deltaSec: number, overrideSimDaysDelta?: number): void {
    if (!this.builtSystem) return;

    const canTrack =
      this.trackFocusedBody &&
      !this.isApproaching &&
      this.focusedBodyId !== null &&
      this.getBodyWorldPosition(this.focusedBodyId, this.prevTrackedPos);
    if (canTrack) {
      this.hasPrevTrackedPos = true;
    }

    if (overrideSimDaysDelta !== undefined) {
      this.simDays += overrideSimDaysDelta;
    } else if (this.options.isPlaying && deltaSec > 0) {
      this.simDays += this.options.timeScaleDaysPerSec * deltaSec;
    }

    this.shaderElapsed += Math.min(deltaSec, 0.1);
    if (this.builtSystem.star.surfaceMat.uniforms.uStarRadius) {
      this.builtSystem.star.surfaceMat.uniforms.uStarRadius.value = this.getEffectiveStarRadius();
    }
    this.builtSystem.star.surfaceMat.uniforms.uTime.value = this.shaderElapsed;
    this.builtSystem.star.coronaMat.uniforms.uTime.value = this.shaderElapsed;

    if (this.options.isPlaying) {
      this.builtSystem.star.gimbalGroup.rotation.y += deltaSec * 0.04;
      if (this.builtSystem.beltMesh) {
        const dir = Math.sign(this.options.timeScaleDaysPerSec) || 1;
        this.builtSystem.beltMesh.rotation.y +=
          deltaSec * this.builtSystem.beltAngularSpeed * dir;
      }
    }

    const physDt = Math.min(deltaSec, 0.06);
    const nowMs = performance.now();
    const canUploadThermal = nowMs - this.lastDamageUploadMs >= 40;
    let uploadedAnyThermal = false;
    let nearestDaylitGlare = 0;
    let maxCloseApproach = 0;

    if (this.starState.phase !== 'intact') {
      const star = this.builtSystem.star;
      const sStep = stepStarDestruction(this.starState, physDt);
      if (this.starState.phase === 'imploding') {
        const implT = Math.min(1, this.starState.phaseElapsed / 0.48);
        const sScale = 1 - implT * 0.74;
        star.surfaceMesh.scale.setScalar(sScale);
        star.coronaMesh.scale.setScalar(sScale * 1.15);
        this.starLight.intensity = 4.8 + implT * 9.5;
      }
      if (sStep.enteredSupernova) {
        star.gimbalGroup.visible = false;
        this.starLight.intensity = 18.0;
        if (this.supernovaShellMesh && this.supernovaShellMat) {
          this.supernovaShellMesh.visible = true;
          this.supernovaShellMesh.scale.setScalar(sStep.currWaveR);
          this.supernovaShellMat.opacity = 0.62;
        }
        this.cameraTrauma = 1.0;
      }
      if (this.starState.phase === 'supernova' && sStep.currWaveR > sStep.prevWaveR) {
        const waveFrac = sStep.currWaveR / Math.max(1, this.starState.maxWaveRadius);
        if (this.supernovaShellMesh && this.supernovaShellMat) {
          this.supernovaShellMesh.visible = true;
          this.supernovaShellMesh.scale.setScalar(sStep.currWaveR);
          this.supernovaShellMat.opacity = Math.max(0, (1 - waveFrac) * 0.56);
        }
        this.starLight.intensity = Math.max(2.6, 16.0 * (1 - waveFrac * 0.82));
        this.starLight.color.copy(_starBaseColor).lerp(_starNeutronColor, waveFrac);
        this.keyDirLight.color.copy(this.starLight.color);

        for (let i = 0; i < this.builtSystem.planets.length; i++) {
          const pl = this.builtSystem.planets[i];
          const pDist = pl.rootGroup.position.length();
          if (pDist > sStep.prevWaveR && pDist <= sStep.currWaveR) {
            const waveDmg = Math.round(Math.max(220, 1150 * (1 - pDist / 3800)));
            _spaceHitDir.copy(pl.rootGroup.position).normalize();
            _spaceHitPos
              .copy(pl.rootGroup.position)
              .addScaledVector(_spaceHitDir, -pl.data.radiusVisual);
            if (this.isPlanetIntact(pl.data.id)) {
              this.planetCloudBurn.set(pl.data.id, 1);
              const impulse = _worldExitDir.copy(_spaceHitDir).multiplyScalar(85);
              this.handlePlanetHit(
                pl,
                'solar-flare',
                waveDmg,
                '#FEF08A',
                impulse,
                _spaceHitPos,
                _spaceHitDir
              );
            }
            if (pl.ringMesh && pl.ringOuterRadius) {
              this.blastPlanetRingAtWorldPoint(pl, _spaceHitPos, pl.ringOuterRadius * 0.72, '#FEF08A', true);
            }
          }
          for (let mIdx = 0; mIdx < pl.moons.length; mIdx++) {
            const m = pl.moons[mIdx];
            const mKey = `${pl.data.id}:${m.data.id}`;
            const mState = this.moonStates.get(mKey);
            if (!mState || mState.destroyed) continue;
            this.getMoonWorldPos(mKey, pl, m, _moonWorldPos);
            const mDist = _moonWorldPos.length();
            if (mDist > sStep.prevWaveR && mDist <= sStep.currWaveR) {
              const mDmg = Math.round(Math.max(95, 580 * (1 - mDist / 3800)));
              _spaceHitDir.copy(_moonWorldPos).normalize();
              this.damageMoon(mKey, mDmg, 'solar-flare', '#FEF08A', _moonWorldPos, _spaceHitDir, 1);
              if (!mState.destroyed) {
                this.knockMoonLoose(mKey, star.rootGroup.position, 88);
              }
            }
          }
        }

        if (this.builtSystem.beltData) {
          const bd = this.builtSystem.beltData;
          if (sStep.currWaveR >= bd.state.innerRadius && sStep.prevWaveR <= bd.state.outerRadius) {
            const swept: number[] = [];
            for (let i = 0; i < bd.state.count; i++) {
              if (bd.state.alive[i] === 0) continue;
              const i3 = i * 3;
              const rd = Math.hypot(bd.state.localPos[i3], bd.state.localPos[i3 + 2]);
              if (rd > sStep.prevWaveR && rd <= sStep.currWaveR) {
                bd.state.alive[i] = 0;
                bd.state.destroyedCount++;
                swept.push(i);
              }
            }
            if (swept.length > 0) {
              this.shatterBeltIndices(swept, '#FEF08A');
            }
          }
        }
      }
      if (sStep.enteredRemnant) {
        if (this.supernovaShellMesh) this.supernovaShellMesh.visible = false;
        star.surfaceMat.uniforms.uInstability.value = 0;
        star.surfaceMat.uniforms.uRemnant.value = 1;
        star.coronaMat.uniforms.uInstability.value = 0;
        star.coronaMat.uniforms.uRemnant.value = 1;
        star.surfaceMesh.scale.setScalar(0.22);
        star.coronaMesh.scale.setScalar(0.28);
        star.glowSprite.scale.set(star.baseGlowScale * 0.48, star.baseGlowScale * 0.48, 1);
        star.glowMat.color.copy(_starNeutronColor);
        star.pulsarJetGroup.visible = true;
        this.starLight.color.copy(_starNeutronColor);
        this.starLight.intensity = 2.6;
        this.keyDirLight.color.copy(_starNeutronColor);
        this.rebuildOrbitalColliders();
        this.updateOrbitalColliders();
        this.emitIntegritySnapshot();
      }
      if (this.starState.phase === 'remnant') {
        star.quasarUpdate(nowMs * 0.001);
        star.pulsarJetGroup.rotation.y += physDt * 1.4;
      }
    }

    for (const built of this.builtSystem.planets) {
      evaluateKeplerOrbit(built.data, this.simDays, _scratchPos);
      // Integrate physical weapon recoil & Black Hole gravitational displacement with gentle orbital spring recovery
      const disp = this.planetDisplacement.get(built.data.id);
      if (disp) {
        if (disp.offset.lengthSq() > 1e-6 || disp.vel.lengthSq() > 1e-6) {
          const restoreK = this.weaponFx.getActiveBlackHoleCount() > 0 ? 0.55 : 2.1;
          disp.vel.x += -disp.offset.x * restoreK * physDt;
          disp.vel.y += -disp.offset.y * restoreK * physDt;
          disp.vel.z += -disp.offset.z * restoreK * physDt;
          const damp = Math.exp(-1.65 * physDt);
          disp.vel.multiplyScalar(damp);
          disp.offset.addScaledVector(disp.vel, physDt);
          if (disp.offset.lengthSq() > 6400) disp.offset.setLength(80);
        }
        _scratchPos.add(disp.offset);
      }
      built.rootGroup.position.copy(_scratchPos);

      const spinSign = built.data.rotationPeriodHours >= 0 ? 1 : -1;
      const baseSpin = (24 / Math.max(6, Math.abs(built.data.rotationPeriodHours))) * 0.45;
      const playFactor = this.options.isPlaying ? 1 : 0.12;
      built.surfaceMesh.rotation.y += deltaSec * baseSpin * spinSign * playFactor;
      if (built.cloudMesh) {
        built.cloudMesh.rotation.y += deltaSec * baseSpin * 1.18 * spinSign * playFactor;
      }

      const camDistToPlanet = this.camera.position.distanceTo(built.rootGroup.position);
      const warnR = built.data.radiusVisual * 2.65;
      const entryR = built.data.radiusVisual * 1.0055;
      const approachNorm = THREE.MathUtils.clamp(
        (warnR - camDistToPlanet) / Math.max(0.01, warnR - entryR),
        0,
        1
      );
      const closeDistFade = THREE.MathUtils.clamp(
        (built.data.radiusVisual * 16.0 - camDistToPlanet) /
          Math.max(0.01, built.data.radiusVisual * 13.0),
        0,
        1
      );
      if (closeDistFade > maxCloseApproach) maxCloseApproach = closeDistFade;

      if (camDistToPlanet < built.data.radiusVisual * 8.5) {
        _worldNormal.subVectors(this.camera.position, built.rootGroup.position).normalize();
        _radialDir.copy(built.rootGroup.position).normalize(); // direction from star to planet
        // Camera sees bright dayside when vector planet->cam opposes star->planet
        const sunFacing = THREE.MathUtils.clamp(-_worldNormal.dot(_radialDir) * 0.5 + 0.5, 0, 1);
        const proxGlare = THREE.MathUtils.clamp(
          (built.data.radiusVisual * 8.5 - camDistToPlanet) /
            Math.max(0.01, built.data.radiusVisual * 6.5),
          0,
          1
        );
        nearestDaylitGlare = Math.max(nearestDaylitGlare, proxGlare * sunFacing * 0.85);
      }

      const ionRaw = this.planetIonCharge.get(built.data.id) ?? 0;
      const ionVal = ionRaw > 0.001 ? Math.max(0, ionRaw - physDt * 0.11) : 0;
      if (ionVal !== ionRaw) this.planetIonCharge.set(built.data.id, ionVal);
      const cloudBurnVal = this.planetCloudBurn.get(built.data.id) ?? 0;
      const wobbleState = this.planetWobble.get(built.data.id);
      if (wobbleState && stepAxialWobble(wobbleState, physDt)) {
        built.tiltGroup.rotation.x = wobbleState.pitch;
        built.tiltGroup.rotation.z =
          THREE.MathUtils.degToRad(built.data.axialTiltDeg) + wobbleState.roll;
      }

      if (built.surfaceUniforms) {
        built.surfaceUniforms.uTime.value = this.shaderElapsed;
        built.surfaceUniforms.uPlanetCenter.value.copy(built.rootGroup.position);
        built.surfaceUniforms.uIonCharge.value = ionVal;
        built.surfaceUniforms.uCloudBurn.value = cloudBurnVal;
        if (built.cloudMesh) {
          built.surfaceUniforms.uCloudRotDelta.value =
            built.cloudMesh.rotation.y - built.surfaceMesh.rotation.y;
        }
        if (built.data.rings) {
          _worldNormal.set(0, 1, 0).applyQuaternion(built.tiltGroup.quaternion).normalize();
          built.surfaceUniforms.uRingNormal.value.copy(_worldNormal);
        }
      }
      const splitState = this.planetSplit.get(built.data.id);
      if (splitState && stepPlanetSplit(splitState, physDt) && built.surfaceUniforms) {
        built.surfaceUniforms.uSplitGap.value = splitState.gap;
      }
      if (built.ringHandle && built.ringDamageMask && built.ringDamageTexture) {
        built.ringHandle.uniforms.uPlanetCenter.value.copy(built.rootGroup.position);
        const parentGone = !this.isPlanetIntact(built.data.id);
        if (parentGone && built.ringDamageMask.dispersal < 1) {
          built.ringDamageMask.dispersal = Math.min(1, built.ringDamageMask.dispersal + physDt * 0.42);
          built.ringHandle.uniforms.uRingDispersal.value = built.ringDamageMask.dispersal;
          if (built.ringDamageMask.dispersal >= 0.99 && built.ringMesh) {
            built.ringMesh.visible = false;
          }
        }
        if (canUploadThermal && stepRingDamageCooling(built.ringDamageMask, physDt)) {
          built.ringDamageTexture.needsUpdate = true;
          built.ringDamageMask.dirty = false;
          uploadedAnyThermal = true;
        }
      } else if (built.ringHandle) {
        built.ringHandle.uniforms.uPlanetCenter.value.copy(built.rootGroup.position);
      }
      if (built.crustDamage) {
        stepDamageThermalCooling(built.crustDamage.damageMask, physDt);
        if (built.crustDamage.damageMask.dirty && canUploadThermal) {
          built.crustDamage.damageTexture.needsUpdate = true;
          built.crustDamage.damageMask.dirty = false;
          uploadedAnyThermal = true;
        }
      }

      if (built.cloudUniforms) {
        for (const cu of built.cloudUniforms) {
          cu.uTime.value = this.shaderElapsed;
          cu.uPlanetCenter.value.copy(built.rootGroup.position);
          cu.uApproach.value = approachNorm;
          cu.uCloudBurn.value = cloudBurnVal;
        }
      }
      if (built.atmoHandle) {
        built.atmoHandle.uniforms.uPlanetCenter.value.copy(built.rootGroup.position);
        built.atmoHandle.uniforms.uApproach.value = approachNorm;
        built.atmoHandle.uniforms.uIonCharge.value = ionVal;
      }
      let dockingPulse = 0;
      let isClimaxWindow = false;
      for (const m of built.moons) {
        const mKey = `${built.data.id}:${m.data.id}`;
        const mState = this.moonStates.get(mKey);
        if (mState?.destroyed) continue;
        if (mState?.rogue) {
          stepRogueMoon(mState, physDt);
          m.mesh.position.set(mState.worldX, mState.worldY, mState.worldZ);
          m.mesh.rotation.x += mState.spinX * physDt;
          m.mesh.rotation.y += mState.spinY * physDt;
          m.mesh.rotation.z += mState.spinZ * physDt;
          continue;
        }
        if (m.data.shapeVariant === 'vagina' && m.orbitSim) {
          m.orbitSim.evaluateAt(this.simDays, _vaginaPose);
          m.mesh.position.copy(_vaginaPose.position);
          m.mesh.quaternion.copy(_vaginaPose.quaternion);
          dockingPulse = _vaginaPose.thrustPulse;
          isClimaxWindow = _vaginaPose.isClimaxWindow;

          const baseTiltZ = THREE.MathUtils.degToRad(built.data.axialTiltDeg);
          const wobblePitch = wobbleState ? wobbleState.pitch : 0;
          const wobbleRoll = wobbleState ? wobbleState.roll : 0;
          built.tiltGroup.rotation.x = wobblePitch + (_vaginaPose.planetTiltX ?? 0);
          built.tiltGroup.rotation.z = baseTiltZ + wobbleRoll + (_vaginaPose.planetTiltZ ?? 0);
          if (_vaginaPose.planetSpinBoost && _vaginaPose.planetSpinBoost > 1) {
            built.surfaceMesh.rotation.y += deltaSec * 0.45 * (_vaginaPose.planetSpinBoost - 1);
          }

          if (m.mesh.userData?.glbActive && m.mesh.userData?.glbRoot) {
            const s = _vaginaPose.stretchAmount;
            const glbRoot = m.mesh.userData.glbRoot as THREE.Object3D;
            glbRoot.scale.set(1 + s * 0.14, 1 + s * 0.14, 1 + s * 0.05);
          } else if (m.vaginaParts) {
            const r = m.vaginaParts.baseRadius;
            const s = _vaginaPose.stretchAmount;
            const outerX = r * (0.68 + s * 0.26);
            const innerX = r * (0.52 + s * 0.24);
            m.vaginaParts.leftOuter.position.x = -outerX;
            m.vaginaParts.rightOuter.position.x = outerX;
            m.vaginaParts.leftInner.position.x = -innerX;
            m.vaginaParts.rightInner.position.x = innerX;
            m.vaginaParts.rim.scale.set(1 + s * 0.14, 1 + s * 0.14, 1);
            m.vaginaParts.hood.position.y = r * (0.92 + s * 0.12);
            m.vaginaParts.pearl.position.y = r * (0.8 + s * 0.12);
          }

          if (
            m.orbitLine &&
            m.trailPositions &&
            m.trailPointCount &&
            Math.abs((m.lastTrailSimDay ?? -10) - this.simDays) > 0.14
          ) {
            m.orbitSim.fillDynamicTrail(this.simDays, m.trailPositions, m.trailPointCount);
            const posAttr = m.orbitLine.geometry.getAttribute('position') as THREE.BufferAttribute;
            posAttr.needsUpdate = true;
            m.lastTrailSimDay = this.simDays;
          }
        } else {
          const moonOmega = (Math.PI * 2) / Math.max(0.15, m.data.orbitalPeriodDays);
          const angle = m.data.initialAngleRad + moonOmega * this.simDays;
          m.mesh.position.set(
            Math.cos(angle) * m.data.orbitRadiusVisual,
            0,
            Math.sin(angle) * m.data.orbitRadiusVisual
          );
          m.mesh.rotation.y = -angle;
        }
      }

      if (built.surfaceUniforms) {
        let eclipseSlot = 0;
        const posArr = built.surfaceUniforms.uMoonShadowPos.value;
        const radArr = built.surfaceUniforms.uMoonShadowRad.value;
        for (let mIdx = 0; mIdx < built.moons.length && eclipseSlot < 4; mIdx++) {
          const m = built.moons[mIdx];
          const mKey = `${built.data.id}:${m.data.id}`;
          const mState = this.moonStates.get(mKey);
          if (mState?.destroyed) continue;
          this.getMoonWorldPos(mKey, built, m, _moonWorldPos);
          posArr[eclipseSlot].copy(_moonWorldPos);
          radArr[eclipseSlot] = m.data.radiusVisual;
          eclipseSlot += 1;
        }
        built.surfaceUniforms.uMoonCount.value = eclipseSlot;
      }

      if (built.debrisPlume) {
        built.debrisPlume.update(
          deltaSec,
          this.simDays,
          this.options.isPlaying,
          built.surfaceMesh,
          dockingPulse,
          isClimaxWindow
        );
      }

      const isFocused = this.focusedBodyId === built.data.id;
      const isHovered = this.hoveredBodyId === built.data.id;
      const ringMat = built.focusRingMesh.material as THREE.MeshBasicMaterial;
      const hideDuringDive = isFocused && approachNorm > 0.05;
      if (isFocused) {
        built.axisGroup.visible = !hideDuringDive;
      }
      const targetOpacity = hideDuringDive ? 0.0 : isFocused ? 0.58 : isHovered ? 0.36 : 0.0;
      ringMat.opacity += (targetOpacity - ringMat.opacity) * Math.min(1, deltaSec * 12);
    }

    if (uploadedAnyThermal) {
      this.lastDamageUploadMs = nowMs;
    }

    this.updateOrbitalCivilizations(physDt);
    this.setStarGlare?.(nearestDaylitGlare);

    const effStarR = this.getEffectiveStarRadius();
    const camStarDist = this.camera.position.length();
    const starCloseFade = THREE.MathUtils.clamp(
      (effStarR * 4.2 - camStarDist) / Math.max(0.01, effStarR * 2.6),
      0,
      1
    );
    if (starCloseFade > maxCloseApproach) maxCloseApproach = starCloseFade;

    const instrumentFade = 1.0 - maxCloseApproach * 0.92;
    for (const item of this.builtSystem.star.gimbalMaterials) {
      if ('opacity' in item.mat) {
        (item.mat as { opacity: number; transparent: boolean }).transparent = true;
        (item.mat as { opacity: number }).opacity = item.baseOpacity * instrumentFade;
      }
    }
    for (const item of this.builtSystem.eclipticMaterials) {
      if ('opacity' in item.mat) {
        (item.mat as { opacity: number; transparent: boolean }).transparent = true;
        (item.mat as { opacity: number }).opacity = item.baseOpacity * instrumentFade;
      }
    }

    // Co-orbit smoothly with focused planet so it stays framed while spinning
    if (
      this.trackFocusedBody &&
      !this.isApproaching &&
      this.hasPrevTrackedPos &&
      this.focusedBodyId &&
      this.getBodyWorldPosition(this.focusedBodyId, _scratchPos)
    ) {
      this.camera.position.add(_scratchPos).sub(this.prevTrackedPos);
      this.prevTrackedPos.copy(_scratchPos);
    }
  }

  private rebuildOrbitalColliders(): void {
    this.orbitalColliders.length = 0;
    if (!this.builtSystem) return;

    const starScale = this.starState.phase === 'remnant' ? 0.25 : 1.022;
    this.orbitalColliders.push({
      x: 0,
      y: 0,
      z: 0,
      radius: this.builtSystem.star.data.radiusVisual * starScale,
    });

    for (const built of this.builtSystem.planets) {
      const planetIntact = !this.planetIntegrity.get(built.data.id)?.destroyed;
      if (planetIntact) {
        const r = built.data.radiusVisual;
        if (built.data.shapeVariant === 'phallic') {
          this.orbitalColliders.push(
            { x: 0, y: 0, z: 0, radius: r * 1.04 },
            { x: 0, y: 0, z: 0, radius: r * 0.76 },
            { x: 0, y: 0, z: 0, radius: r * 0.76 },
            { x: 0, y: 0, z: 0, radius: r * 0.84 }
          );
        } else {
          const solidScale = Math.max(1.001, built.maxTerrainScale + 0.0004);
          this.orbitalColliders.push({ x: 0, y: 0, z: 0, radius: r * solidScale });
        }
      }

      for (const m of built.moons) {
        const mKey = `${built.data.id}:${m.data.id}`;
        const mState = this.moonStates.get(mKey);
        if (mState?.destroyed) continue;
        if (!planetIntact && !mState?.rogue) continue;
        const mult = m.data.shapeVariant === 'vagina' ? 1.24 : 1.08;
        this.orbitalColliders.push({ x: 0, y: 0, z: 0, radius: m.data.radiusVisual * mult });
      }
    }
  }

  private updateOrbitalColliders(): void {
    if (!this.builtSystem || this.orbitalColliders.length === 0) return;

    let idx = 1;
    for (const built of this.builtSystem.planets) {
      const planetIntact = !this.planetIntegrity.get(built.data.id)?.destroyed;
      if (planetIntact) {
        const pPos = built.rootGroup.position;
        const r = built.data.radiusVisual;

        if (built.data.shapeVariant === 'phallic') {
          const tilt = THREE.MathUtils.degToRad(built.data.axialTiltDeg);
          const ax = -Math.sin(tilt);
          const ay = Math.cos(tilt);
          const offsets = [-0.68 * r, 0.1 * r, 0.92 * r, 1.56 * r];
          for (let k = 0; k < 4; k++) {
            const c = this.orbitalColliders[idx++];
            if (!c) break;
            c.x = pPos.x + ax * offsets[k];
            c.y = pPos.y + ay * offsets[k];
            c.z = pPos.z;
          }
        } else {
          const c = this.orbitalColliders[idx++];
          if (c) {
            c.x = pPos.x;
            c.y = pPos.y;
            c.z = pPos.z;
          }
        }
      }

      for (const m of built.moons) {
        const mKey = `${built.data.id}:${m.data.id}`;
        const mState = this.moonStates.get(mKey);
        if (mState?.destroyed) continue;
        if (!planetIntact && !mState?.rogue) continue;
        const c = this.orbitalColliders[idx++];
        if (!c) break;
        this.getMoonWorldPos(mKey, built, m, _moonWorldPos);
        c.x = _moonWorldPos.x;
        c.y = _moonWorldPos.y;
        c.z = _moonWorldPos.z;
      }
    }
  }

  private updateCamera(deltaSec: number): void {
    const dt = Math.min(deltaSec, 0.08);
    const glideAlpha = 1 - Math.exp(-9.5 * dt);
    const lookAlpha = this.isSoftwareGl ? 1 : 1 - Math.exp(-16 * dt);

    // 1. Optional one-shot smooth glide to a clicked planet or overview
    if (this.isApproaching) {
      if (
        !this.approachToOverview &&
        this.focusedBodyId &&
        this.getBodyWorldPosition(this.focusedBodyId, _desiredTarget)
      ) {
        const pos = computeOrbitFocusPosition(
          _desiredTarget.x,
          _desiredTarget.y,
          _desiredTarget.z,
          this.orbitAzimuth,
          this.orbitElevation,
          this.orbitDistance
        );
        _desiredCamPos.set(pos.x, pos.y, pos.z);

        this.camera.position.lerp(_desiredCamPos, glideAlpha);
        this.orientCameraToward(_desiredTarget.x, _desiredTarget.y, _desiredTarget.z, false);

        if (this.camera.position.distanceTo(_desiredCamPos) < Math.max(0.12, this.orbitDistance * 0.008)) {
          this.isApproaching = false;
        }
      } else if (this.approachToOverview) {
        _desiredCamPos.set(...this.currentSystemData.overviewCameraPos);
        this.camera.position.lerp(_desiredCamPos, glideAlpha);
        this.orientCameraToward(0, 0, 0, false);

        if (this.camera.position.distanceTo(_desiredCamPos) < 0.45) {
          this.cancelAutoApproach();
        }
      } else {
        this.cancelAutoApproach();
      }
    }
    this.container.dataset.approaching = this.isApproaching ? 'true' : 'false';

    // 2. Orbit-Around-Focused-Planet mode vs Free-Roam 6DoF mode
    const keyForward =
      (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp') ? 1 : 0) -
      (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown') ? 1 : 0);
    const keyRight =
      (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight') ? 1 : 0) -
      (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft') ? 1 : 0);
    const keyVertical =
      (this.pressedKeys.has('KeyE') ? 1 : 0) - (this.pressedKeys.has('KeyQ') ? 1 : 0);

    const forward = THREE.MathUtils.clamp(keyForward + this.padForward, -1, 1);
    const right = THREE.MathUtils.clamp(keyRight + this.padRight, -1, 1);
    const vertical = THREE.MathUtils.clamp(keyVertical + this.padVertical, -1, 1);

    if (
      this.isOrbitingFocusedBody &&
      !this.isApproaching &&
      this.focusedBodyId &&
      this.getBodyWorldPosition(this.focusedBodyId, _desiredTarget)
    ) {
      // Strafe / vertical keys detach cleanly from orbit lock into free 6DoF flight
      if (Math.abs(right) > 0.02 || Math.abs(vertical) > 0.02) {
        this.isOrbitingFocusedBody = false;
        this.trackFocusedBody = false;
      } else {
        const bodyRadius = this.getBodyRadius(this.focusedBodyId);
        const minDist =
          this.focusedBodyId === this.builtSystem?.star.data.id
            ? bodyRadius * 1.028
            : bodyRadius * 1.002;
        if (Math.abs(forward) > 0.02) {
          const boost =
            this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight') ? 2.2 : 1.0;
          const zoomStep = this.orbitDistance * 1.25 * boost * forward * dt;
          this.orbitDistance = THREE.MathUtils.clamp(this.orbitDistance - zoomStep, minDist, 8800);
        }

        const targetPos = computeOrbitFocusPosition(
          _desiredTarget.x,
          _desiredTarget.y,
          _desiredTarget.z,
          this.orbitAzimuth,
          this.orbitElevation,
          this.orbitDistance
        );
        _desiredCamPos.set(targetPos.x, targetPos.y, targetPos.z);
        this.camera.position.lerp(_desiredCamPos, Math.min(1, 1 - Math.exp(-14 * dt)));
        this.orientCameraToward(_desiredTarget.x, _desiredTarget.y, _desiredTarget.z, false);
      }
    }

    // Apply orientation (plus decaying weapon impact camera shake)
    this.yaw += wrapAngleDelta(this.targetYaw - this.yaw) * lookAlpha;
    this.pitch += (this.targetPitch - this.pitch) * lookAlpha;
    let shakeYaw = 0;
    let shakePitch = 0;
    let shakeRoll = 0;
    if (this.cameraTrauma > 0.001) {
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.45);
      const shake = this.cameraTrauma * this.cameraTrauma * 0.036;
      const t = this.shaderElapsed * 52;
      shakeYaw = Math.sin(t * 1.3) * shake;
      shakePitch = Math.cos(t * 1.7) * shake;
      shakeRoll = Math.sin(t * 2.1) * shake * 1.3;
    }
    _euler.set(this.pitch + shakePitch, this.yaw + shakeYaw, shakeRoll, 'YXZ');
    this.camera.quaternion.setFromEuler(_euler);

    if (!this.isOrbitingFocusedBody) {
      _moveInput.set(0, 0, 0);
      if (Math.abs(forward) > 0.02 || Math.abs(right) > 0.02 || Math.abs(vertical) > 0.02) {
        this.cancelAutoApproach(true);
        this.wasdHoldSec = Math.min(8.0, this.wasdHoldSec + dt);
        this.camera.getWorldDirection(_camForward).normalize();
        _camRight.crossVectors(_camForward, _worldUp).normalize();

        _moveInput
          .addScaledVector(_camForward, forward)
          .addScaledVector(_camRight, right)
          .addScaledVector(_worldUp, vertical);

        if (_moveInput.lengthSq() > 0) {
          if (_moveInput.lengthSq() > 1) _moveInput.normalize();
          const boost =
            this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight') ? 2.6 : 1.0;
          const ramp = computeSpaceFlightRamp(this.wasdHoldSec);
          const clearance = this.getNearestSurfaceClearance();
          const baseSpeed = THREE.MathUtils.clamp(clearance * 0.95, 0.5, 960);
          const flySpeed = Math.min(9600, baseSpeed * boost * ramp);
          const accel = 1 - Math.exp(-9.5 * dt);
          this.cameraVelocity.lerp(_moveInput.multiplyScalar(flySpeed), accel);
        }
      } else {
        this.wasdHoldSec = Math.max(0, this.wasdHoldSec - dt * 3.8);
        const drag = Math.exp(-7.5 * dt);
        this.cameraVelocity.multiplyScalar(drag);
        if (this.cameraVelocity.lengthSq() < 0.0004) {
          this.cameraVelocity.set(0, 0, 0);
        }
      }

      const stepX = this.cameraVelocity.x * dt;
      const stepY = this.cameraVelocity.y * dt;
      const stepZ = this.cameraVelocity.z * dt;
      resolveOrbitalMovement(
        this.camera.position,
        stepX,
        stepY,
        stepZ,
        CAMERA_COLLISION_RADIUS,
        this.orbitalColliders,
        this.cameraVelocity
      );
    }

    const clearance = this.getNearestSurfaceClearance();
    const desiredNear = THREE.MathUtils.clamp(clearance * 0.065, 0.06, 1.8);
    const desiredFar = THREE.MathUtils.clamp(14000 + clearance * 320, 14000, 28000);
    const nearAlpha = 1 - Math.exp(-6.5 * dt);
    const nextNear = THREE.MathUtils.lerp(this.lastCamNear, desiredNear, nearAlpha);
    const nextFar = THREE.MathUtils.lerp(this.lastCamFar, desiredFar, nearAlpha);
    let projDirty = false;
    if (
      Math.abs(nextNear - this.lastCamNear) / Math.max(0.05, this.lastCamNear) > 0.015 ||
      Math.abs(nextFar - this.lastCamFar) > 160
    ) {
      this.lastCamNear = nextNear;
      this.lastCamFar = nextFar;
      this.camera.near = nextNear;
      this.camera.far = nextFar;
      projDirty = true;
    }

    const fovSpring = stepCriticallyDampedSpring(
      this.currentFovDeg,
      this.fovVelocity,
      this.targetFovDeg,
      5.4,
      dt
    );
    if (
      Math.abs(fovSpring.value - this.currentFovDeg) > 1e-4 ||
      Math.abs(this.targetFovDeg - this.currentFovDeg) > 1e-3
    ) {
      this.currentFovDeg = fovSpring.value;
      this.fovVelocity = fovSpring.velocity;
      this.camera.fov = this.currentFovDeg;
      projDirty = true;
    }
    if (projDirty) {
      this.camera.updateProjectionMatrix();
    }

    // Soft outer boundary so user never accidentally flies beyond the starfield skybox
    const maxRoamDist = 14400;
    if (this.camera.position.lengthSq() > maxRoamDist * maxRoamDist) {
      this.camera.position.setLength(maxRoamDist);
    }
  }

  private projectLabels(): void {
    if (!this.options.showLabels || !this.builtSystem) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    // During atmospheric descent, hide all floating labels so clouds & terrain stay unobstructed
    if (this.currentDescentProgress > 0.12) {
      for (const lbl of this.labelProjections) {
        lbl.visible = false;
      }
      this.callbacks.onLabelsProject(this.labelProjections);
      return;
    }

    // When closely focused on one planet, hide distant background planet labels so they never float across its face
    let isCloseFocused = false;
    if (this.focusedBodyId && this.getBodyWorldPosition(this.focusedBodyId, _scratchPos)) {
      const r = this.getBodyRadius(this.focusedBodyId);
      isCloseFocused = this.camera.position.distanceTo(_scratchPos) < r * 6.2;
    }

    // Star label (index 0)
    const starLabel = this.labelProjections[0];
    if (starLabel) {
      if (isCloseFocused && this.focusedBodyId !== this.builtSystem.star.data.id) {
        starLabel.visible = false;
      } else {
        _projVec.set(0, this.builtSystem.star.data.radiusVisual * 1.38, 0);
        _projVec.project(this.camera);
        const inFront = _projVec.z >= -1 && _projVec.z <= 1;
        starLabel.x = (_projVec.x * 0.5 + 0.5) * width;
        starLabel.y = (-_projVec.y * 0.5 + 0.5) * height;
        starLabel.visible =
          inFront &&
          starLabel.x > -60 &&
          starLabel.x < width + 60 &&
          starLabel.y > 40 &&
          starLabel.y < height - 40;
      }
    }

    // Planet labels
    for (let i = 0; i < this.builtSystem.planets.length; i++) {
      const p = this.builtSystem.planets[i];
      const lbl = this.labelProjections[i + 1];
      if (!lbl) continue;
      if (isCloseFocused && p.data.id !== this.focusedBodyId) {
        lbl.visible = false;
        continue;
      }
      _projVec.copy(p.rootGroup.position);
      const yFactor = p.data.shapeVariant === 'phallic' ? 1.95 : 1.48;
      _projVec.y += p.data.radiusVisual * yFactor + 0.35;
      _projVec.project(this.camera);
      const inFront = _projVec.z >= -1 && _projVec.z <= 1;
      lbl.x = (_projVec.x * 0.5 + 0.5) * width;
      lbl.y = (-_projVec.y * 0.5 + 0.5) * height;
      lbl.visible =
        inFront &&
        lbl.x > -60 &&
        lbl.x < width + 60 &&
        lbl.y > 40 &&
        lbl.y < height - 40;
    }

    this.callbacks.onLabelsProject(this.labelProjections);
  }

  private pushTelemetrySnapshot(force = false): void {
    if (!this.builtSystem) return;
    if (!force && !this.options.isPlaying) return;
    const now = performance.now();
    if (!force && now - this.lastTelemetryPushMs < 220) return;
    this.lastTelemetryPushMs = now;

    const livePlanets: TelemetrySnapshot['livePlanets'] = {};
    for (const p of this.builtSystem.planets) {
      evaluateKeplerOrbit(p.data, this.simDays, _scratchPos, _liveEval);
      livePlanets[p.data.id] = {
        trueAnomalyDeg: _liveEval.trueAnomalyDeg,
        heliocentricDistanceAU: _liveEval.heliocentricDistanceAU,
        instantVelocityKmS: _liveEval.instantVelocityKmS,
        orbitalProgress: _liveEval.orbitalProgress,
      };
    }

    this.container.dataset.camDistStar = this.camera.position.length().toFixed(2);
    this.callbacks.onTelemetryTick({
      simDays: this.simDays,
      focusedBodyId: this.focusedBodyId,
      livePlanets,
    });
  }

  private afterDraw(cb: () => void): void {
    scheduleAfterDraw(
      this.renderer.getContext() as WebGL2RenderingContext | null,
      () => this.disposed,
      (id) => {
        this.frameId = id;
      },
      cb
    );
  }

  private checkPlanetProximity(): void {
    if (this.pausedForSurface || !this.builtSystem) return;
    const now = performance.now();
    if (now < this.surfaceCooldownUntilMs) return;

    let closestBuilt: BuiltPlanet | null = null;
    let closestPlanet: PlanetData | null = null;
    let closestDist = Infinity;
    let closestThreshold = 2.5;

    for (const p of this.builtSystem.planets) {
      if (this.planetIntegrity.get(p.data.id)?.destroyed) continue;
      const d = this.camera.position.distanceTo(p.rootGroup.position);
      const threshold = this.getEntryThreshold(p.data);
      const normalized = d / threshold;
      if (normalized < closestDist / closestThreshold) {
        closestBuilt = p;
        closestPlanet = p.data;
        closestDist = d;
        closestThreshold = threshold;
      }
    }

    const starMetrics = computeStarApproachMetrics(
      this.camera.position.length(),
      this.getEffectiveStarRadius()
    );

    if (!closestPlanet || !closestBuilt) {
      this.targetFovDeg = starMetrics.targetFovDeg;
      if (starMetrics.progress > 0) {
        this.currentDescentProgress = starMetrics.progress;
        this.syncVisibilityWithDescent();
      } else if (this.currentDescentProgress > 0) {
        this.currentDescentProgress = 0;
        this.syncVisibilityWithDescent();
      }
      return;
    }

    const metrics = computeDescentMetrics(
      closestDist,
      closestPlanet.radiusVisual,
      closestPlanet.shapeVariant
    );
    const starDominates = starMetrics.progress > metrics.progress && starMetrics.progress > 0;
    this.targetFovDeg = starDominates ? starMetrics.targetFovDeg : metrics.targetFovDeg;

    if (metrics.progress > 0.05) {
      this.triggerPlanetPrewarm(closestPlanet);
    }

    if (closestDist <= metrics.entryThreshold && !this.isApproaching) {
      this.hadProximity = false;
      this.currentDescentProgress = 0;
      this.targetFovDeg = BASE_SPACE_FOV_DEG;
      this.syncVisibilityWithDescent();
      this.callbacks.onProximityChange?.(null);
      const arrival = this.buildSurfaceArrivalState(closestBuilt);
      this.callbacks.onEnterPlanetSurface?.(closestPlanet, arrival);
      return;
    }

    if (closestDist <= metrics.warnRadius) {
      this.currentDescentProgress = Math.max(metrics.progress, starMetrics.progress);
      this.syncVisibilityWithDescent();
      if (metrics.cloudVeilOpacity > 0.005) {
        if (now - this.lastProximityEmitMs >= 50 || !this.hadProximity) {
          this.lastProximityEmitMs = now;
          this.hadProximity = true;
          this.callbacks.onProximityChange?.({
            planet: closestPlanet,
            distance: closestDist,
            threshold: metrics.entryThreshold,
            progress: metrics.progress,
            cloudVeilOpacity: metrics.cloudVeilOpacity,
          });
        }
      } else if (this.hadProximity) {
        this.hadProximity = false;
        this.callbacks.onProximityChange?.(null);
      }
    } else if (starMetrics.progress > 0) {
      if (this.hadProximity) {
        this.hadProximity = false;
        this.callbacks.onProximityChange?.(null);
      }
      this.currentDescentProgress = starMetrics.progress;
      this.syncVisibilityWithDescent();
    } else if (this.hadProximity || this.currentDescentProgress > 0) {
      this.hadProximity = false;
      this.currentDescentProgress = 0;
      this.targetFovDeg = BASE_SPACE_FOV_DEG;
      this.syncVisibilityWithDescent();
      this.callbacks.onProximityChange?.(null);
    }
  }

  private emitPopulationSnapshot(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastPopEmitMs < 240) return;
    this.lastPopEmitMs = now;
    const out: Record<string, PlanetPopulationSnapshot> = {};
    for (const [id, civ] of this.planetCivs.entries()) {
      out[id] = {
        planetId: id,
        baselinePop: civ.baselinePop,
        alivePop: civ.alivePop,
        formatted: formatPopulationCount(civ.alivePop),
        status: civ.status,
        defenseSatsAlive: civ.defenseSatsAlive,
        defenseSatsMax: civ.defenseSatsMax,
      };
    }
    this.callbacks.onPopulationChange?.(out);
  }

  private updateOrbitalCivilizations(dt: number): void {
    if (!this.builtSystem || !this.defenseSatBatch || !this.shuttleBatch) return;
    let satSlot = 0;
    let shuttleSlot = 0;

    for (let i = 0; i < this.builtSystem.planets.length; i++) {
      const built = this.builtSystem.planets[i];
      const id = built.data.id;
      const civ = this.planetCivs.get(id);
      if (!civ) continue;
      const integrity = this.planetIntegrity.get(id);
      const hp = integrity?.hp ?? PLANET_DEFAULT_MAX_HP;
      const maxHp = integrity?.maxHp ?? PLANET_DEFAULT_MAX_HP;
      const destroyed = Boolean(integrity?.destroyed);
      const isSplitting = this.planetSplit.get(id)?.stage === 'splitting';

      let scorchEst = 0;
      let frostEst = 0;
      const mask = built.crustDamage?.damageMask;
      if (mask && mask.scorch.length > 0 && !destroyed) {
        let sSum = 0;
        let fSum = 0;
        let cnt = 0;
        for (let k = 0; k < mask.scorch.length; k += 64) {
          sSum += mask.scorch[k];
          fSum += mask.frost[k];
          cnt++;
        }
        if (cnt > 0) {
          scorchEst = Math.min(1, (sSum / cnt) * 3.0);
          frostEst = Math.min(1, (fSum / cnt) * 2.4);
        }
      }

      const prevStatus = civ.status;
      updatePlanetCivilization(civ, hp, maxHp, scorchEst, frostEst, isSplitting, destroyed);
      const targetSats = destroyed
        ? 0
        : Math.max(0, Math.round(civ.defenseSatsMax * (hp / Math.max(1, maxHp))));
      civ.defenseSatsAlive = Math.min(civ.defenseSatsAlive, targetSats);

      if (civ.status === 'evacuating' && prevStatus !== 'evacuating') {
        const pPos = built.rootGroup.position;
        for (let eIdx = 0; eIdx < 6 && this.evacShuttles.length < 48; eIdx++) {
          const ang = (eIdx / 6) * Math.PI * 2 + this.shaderElapsed;
          const elev = ((eIdx % 3) - 1) * 0.45;
          const dx = Math.cos(ang) * Math.cos(elev);
          const dy = Math.sin(elev);
          const dz = Math.sin(ang) * Math.cos(elev);
          const rStart = built.data.radiusVisual * 1.15;
          this.evacShuttles.push({
            x: pPos.x + dx * rStart,
            y: pPos.y + dy * rStart,
            z: pPos.z + dz * rStart,
            vx: dx * 165,
            vy: dy * 165,
            vz: dz * 165,
            age: 0,
            maxAge: 7.5,
          });
        }
      }

      if (destroyed) continue;
      const pPos = built.rootGroup.position;
      const r = built.data.radiusVisual;

      if (civ.defenseCooldownSec > 0) {
        civ.defenseCooldownSec = Math.max(0, civ.defenseCooldownSec - dt);
      }

      let interceptedThisFrame = false;
      for (let s = 0; s < civ.defenseSatsAlive && satSlot < 64; s++) {
        const orbitR = r * 1.38 + (s % 2) * r * 0.14;
        const speed = 0.55 + (s % 3) * 0.14;
        const ang =
          this.shaderElapsed * speed + (s / Math.max(1, civ.defenseSatsMax)) * Math.PI * 2;
        const incl = (s % 2 === 0 ? 1 : -1) * 0.32;
        _satPos.set(
          pPos.x + Math.cos(ang) * orbitR,
          pPos.y + Math.sin(ang) * orbitR * Math.sin(incl),
          pPos.z + Math.sin(ang) * orbitR * Math.cos(incl)
        );
        _civDummy.position.copy(_satPos);
        _civDummy.rotation.set(this.shaderElapsed * 1.1, -ang, 0);
        const satScale = Math.max(0.75, r * 0.032);
        _civDummy.scale.setScalar(satScale);
        _civDummy.updateMatrix();
        this.defenseSatBatch.setMatrixAt(satSlot, _civDummy.matrix);
        satSlot += 1;

        if (!interceptedThisFrame && civ.defenseCooldownSec <= 0) {
          if (
            this.weaponFx.interceptProjectileNear(
              pPos.x,
              pPos.y,
              pPos.z,
              Math.max(130, r * 4.2),
              _interceptPos
            )
          ) {
            this.weaponFx.spawnCustomBeam(_satPos, _interceptPos, 0xe0f2fe, 0x38bdf8, 0.24);
            civ.defenseCooldownSec = Math.max(0.42, 1.35 - civ.defenseSatsAlive * 0.14);
            interceptedThisFrame = true;
          }
        }
      }

      if (built.data.id === 'earth' && civ.alivePop > 500_000) {
        const trafficCount = 4;
        for (let t = 0; t < trafficCount && shuttleSlot < 96; t++) {
          const orbitR = r * (1.22 + t * 0.12);
          const ang = -this.shaderElapsed * (0.42 + t * 0.08) + t * 1.7;
          _civDummy.position.set(
            pPos.x + Math.cos(ang) * orbitR,
            pPos.y + Math.sin(ang * 2) * r * 0.18,
            pPos.z + Math.sin(ang) * orbitR
          );
          _civDummy.rotation.set(0, -ang + Math.PI * 0.5, 0);
          _civDummy.scale.setScalar(Math.max(0.45, r * 0.016));
          _civDummy.updateMatrix();
          this.shuttleBatch.setMatrixAt(shuttleSlot, _civDummy.matrix);
          _civColor.setHex(0x7dd3fc);
          this.shuttleBatch.setColorAt(shuttleSlot, _civColor);
          shuttleSlot += 1;
        }
      }
    }

    for (let i = this.evacShuttles.length - 1; i >= 0; i--) {
      const sh = this.evacShuttles[i];
      sh.age += dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.z += sh.vz * dt;
      if (sh.age >= sh.maxAge) {
        this.evacShuttles.splice(i, 1);
        continue;
      }
      if (shuttleSlot < 96) {
        _civDummy.position.set(sh.x, sh.y, sh.z);
        _civDummy.lookAt(sh.x + sh.vx, sh.y + sh.vy, sh.z + sh.vz);
        _civDummy.scale.setScalar(1.35);
        _civDummy.updateMatrix();
        this.shuttleBatch.setMatrixAt(shuttleSlot, _civDummy.matrix);
        _civColor.setHex(0xfbbf24);
        this.shuttleBatch.setColorAt(shuttleSlot, _civColor);
        shuttleSlot += 1;
      }
    }

    this.defenseSatBatch.count = satSlot;
    if (satSlot > 0) this.defenseSatBatch.instanceMatrix.needsUpdate = true;

    this.shuttleBatch.count = shuttleSlot;
    if (shuttleSlot > 0) {
      this.shuttleBatch.instanceMatrix.needsUpdate = true;
      if (this.shuttleBatch.instanceColor) this.shuttleBatch.instanceColor.needsUpdate = true;
    }

    this.emitPopulationSnapshot(false);
  }

  private triggerPlanetPrewarm(planet: PlanetData): void {
    if (this.lastPrewarmPlanetId === planet.id) return;
    this.lastPrewarmPlanetId = planet.id;
    this.callbacks.onPrewarmPlanet?.(planet);
  }

  private buildSurfaceArrivalState(built: BuiltPlanet): SurfaceArrivalState {
    const id = built.data.id;
    const integrity = this.planetIntegrity.get(id);
    let scorchAvg = 0;
    let frostAvg = 0;
    const mask = built.crustDamage?.damageMask;
    if (mask && mask.scorch.length > 0) {
      const stride = 16;
      let samples = 0;
      for (let i = 0; i < mask.scorch.length; i += stride) {
        scorchAvg += mask.scorch[i];
        frostAvg += mask.frost[i];
        samples += 1;
      }
      if (samples > 0) {
        scorchAvg = Math.min(1, (scorchAvg / samples) * 3.4);
        frostAvg = Math.min(1, (frostAvg / samples) * 2.8);
      }
    }

    let maxEclipse = 0;
    if (built.moons.length > 0) {
      _eclipseSamplePos
        .subVectors(this.camera.position, built.rootGroup.position)
        .normalize()
        .multiplyScalar(built.data.radiusVisual)
        .add(built.rootGroup.position);
      for (let i = 0; i < built.moons.length; i++) {
        const m = built.moons[i];
        const mKey = `${id}:${m.data.id}`;
        const mState = this.moonStates.get(mKey);
        if (mState?.destroyed) continue;
        this.getMoonWorldPos(mKey, built, m, _moonWorldPos);
        const occ = computeEclipseFactor(
          _eclipseSamplePos.x,
          _eclipseSamplePos.y,
          _eclipseSamplePos.z,
          0,
          0,
          0,
          _moonWorldPos.x,
          _moonWorldPos.y,
          _moonWorldPos.z,
          m.data.radiusVisual
        );
        if (occ > maxEclipse) maxEclipse = occ;
      }
    }

    return computeOrbitToSurfaceArrival({
      planetId: id,
      hp: integrity?.hp ?? 1000,
      maxHp: integrity?.maxHp ?? 1000,
      scorchLevel: scorchAvg,
      frostLevel: frostAvg,
      cloudBurn: this.planetCloudBurn.get(id) ?? 0,
      isSplitting: this.planetSplit.get(id)?.stage === 'splitting',
      starIsRemnant: this.starState.phase === 'remnant',
      eclipseFactor: maxEclipse,
    });
  }

  private updateBlackHoleLensingUniforms(): void {
    if (!this.lensingPass) return;
    let slot = 0;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    this.weaponFx.forEachActiveBlackHole((pos, worldRadius, intensity) => {
      if (slot >= 4) return;
      _bhViewPos.copy(pos).applyMatrix4(this.camera.matrixWorldInverse);
      const depth = -_bhViewPos.z;
      if (depth <= 1.0) return;
      _bhNdc.copy(pos).project(this.camera);
      const uvX = _bhNdc.x * 0.5 + 0.5;
      const uvY = _bhNdc.y * 0.5 + 0.5;
      if (uvX < -0.35 || uvX > 1.35 || uvY < -0.35 || uvY > 1.35) return;
      const radiusUv = THREE.MathUtils.clamp(
        (worldRadius / Math.max(0.1, depth * tanHalfFov)) * 0.5,
        0.002,
        0.22
      );
      this.lensingPass!.setBlackHoleSlot(slot, uvX, uvY, radiusUv, intensity);
      slot += 1;
    });
    this.lensingPass.setBlackHoles(slot);
  }

  private tick = (): void => {
    if (this.disposed || this.pausedForSurface || !this.renderer) return;

    const now = performance.now();
    const deltaSec = Math.min(0.12, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;

    this.updateOrbits(deltaSec);
    if (this.armedWeaponId === 'railgun') {
      if (this.isMouseFiring || this.isButtonFiring) {
        if (!this.railgunCharging) {
          this.beginRailgunCharge(this.isMouseFiring);
        } else {
          this.railgunChargeSec += deltaSec;
          const progress = THREE.MathUtils.clamp(this.railgunChargeSec / 0.65, 0, 1);
          this.emitRailgunCharge(progress);
          if (progress >= 1) {
            this.releaseRailgunCharge();
          }
        }
      }
    } else if (this.armedWeaponId) {
      if (this.isMouseFiring) {
        this.tryFireArmedWeapon(true);
      } else if (this.isButtonFiring) {
        this.tryFireArmedWeapon(false);
      }
    }
    if (this.builtSystem) {
      this.weaponFx.update(
        deltaSec,
        this.builtSystem.planets,
        this.isPlanetIntact,
        this.handlePlanetHit,
        this.handleBlackHoleAccelPlanet,
        this.spaceHooks
      );
    }
    this.updateOrbitalColliders();
    this.updateCamera(deltaSec);
    this.checkPlanetProximity();
    if (this.pausedForSurface) return;

    this.updateBlackHoleLensingUniforms();
    beginRendererFrame();
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.projectLabels();
    this.pushTelemetrySnapshot(false);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private bindEvents(): void {
    if (!this.renderer) return;
    const dom = this.renderer.domElement;

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);

    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointercancel', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    dom.addEventListener('contextmenu', this.handleContextMenu);
  }

  private handleResize = (): void => {
    if (!this.renderer || !this.camera || this.pausedForSurface || this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const pixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(pixelRatio);
    if (this.composer) {
      this.composer.setPixelRatio(pixelRatio);
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width, height);
    }
    if (this.lensingPass) {
      this.lensingPass.setAspect(width / Math.max(1, height));
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.pausedForSurface || this.disposed) return;
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    this.pressedKeys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (this.pausedForSurface || this.disposed) return;
    this.pressedKeys.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.pressedKeys.clear();
    this.padForward = 0;
    this.padRight = 0;
    this.padVertical = 0;
    this.isMouseFiring = false;
    this.isButtonFiring = false;
    this.railgunCharging = false;
    this.railgunChargeSec = 0;
    this.lastTrenchPlanetId = null;
    this.emitRailgunCharge(0);
    this.activePointers.clear();
    this.dragMode = 'none';
    this.touchHadMulti = false;
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.pausedForSurface || this.disposed) return;
    e.preventDefault();
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.pausedForSurface || this.disposed) return;
    e.preventDefault();
    this.isApproaching = false;
    this.approachToOverview = false;

    if (this.isOrbitingFocusedBody && this.focusedBodyId) {
      const bodyRadius = this.getBodyRadius(this.focusedBodyId);
      const minDist =
        this.focusedBodyId === this.builtSystem?.star.data.id
          ? bodyRadius * 1.028
          : bodyRadius * 1.002;
      this.orbitDistance = computeLogZoomDistance(
        this.orbitDistance,
        minDist,
        8800,
        e.deltaY
      );
      return;
    }

    // Free-roam logarithmic proximity-scaled thrust toward look direction
    const dir = -Math.sign(e.deltaY);
    const clearance = this.getNearestSurfaceClearance();
    const scaleFactor = THREE.MathUtils.clamp(clearance / 128, 0.035, 3.2);
    const step = Math.min(Math.abs(e.deltaY), 180) * 1.15 * scaleFactor * dir;
    this.camera.getWorldDirection(_camForward).normalize();
    this.cameraVelocity.addScaledVector(_camForward, step * 2.35);
  };

  private updatePointerNdc(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickBody(e: PointerEvent): string | null {
    if (!this.builtSystem) return null;
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(_pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.builtSystem.raycastProxies, false);
    if (hits.length > 0) {
      return (hits[0].object.userData?.bodyId as string) ?? null;
    }
    return null;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.pausedForSurface || this.disposed) return;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 1) {
      this.touchHadMulti = false;
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      if (this.armedWeaponId && e.pointerType === 'mouse' && e.button === 0) {
        this.updatePointerNdc(e);
        this.aimPointerNdc.copy(_pointerNdc);
        this.isMouseFiring = true;
        this.dragMode = 'none';
        if (this.armedWeaponId === 'railgun') {
          this.beginRailgunCharge(true);
        } else {
          this.tryFireArmedWeapon(true);
        }
        return;
      }

      // When armed on PC, Right-click looks freely; Shift+Right or Middle-click pans.
      // When unarmed or on touch, 1-finger drag / Left-click looks freely.
      if (this.armedWeaponId && e.pointerType === 'mouse') {
        this.dragMode = e.button === 1 || e.shiftKey ? 'pan' : 'look';
      } else {
        this.dragMode = e.button === 2 || e.button === 1 || e.shiftKey ? 'pan' : 'look';
      }
    } else if (this.activePointers.size === 2) {
      this.isMouseFiring = false;
      this.touchHadMulti = true;
      this.dragMode = 'pan';
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.lastTouchMidX = (pts[0].x + pts[1].x) * 0.5;
      this.lastTouchMidY = (pts[0].y + pts[1].y) * 0.5;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.pausedForSurface || this.disposed) return;
    if (this.armedWeaponId && e.pointerType === 'mouse') {
      this.updatePointerNdc(e);
      this.aimPointerNdc.copy(_pointerNdc);
    }
    if (this.isMouseFiring && e.pointerType === 'mouse') {
      return;
    }

    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activePointers.size === 2) {
        // Mobile-first 2-finger movement: drag up/down moves forward/back, left/right strafes, pinch zooms!
        this.cancelAutoApproach();
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;

        const pinchDelta = dist - this.lastPinchDist;
        const panDx = midX - this.lastTouchMidX;
        const panDy = midY - this.lastTouchMidY;

        this.lastPinchDist = dist;
        this.lastTouchMidX = midX;
        this.lastTouchMidY = midY;

        this.camera.getWorldDirection(_camForward).normalize();
        _camRight.crossVectors(_camForward, _worldUp).normalize();

        // Drag 2 fingers up (-panDy) or pinch out (+pinchDelta) to fly forward; left/right to strafe
        const clearance = this.getNearestSurfaceClearance();
        const touchScale = THREE.MathUtils.clamp(clearance / 24, 0.06, 4.0);
        const fwdAmt = (-panDy * 0.11 + pinchDelta * 0.16) * touchScale;
        const rightAmt = panDx * 0.095 * touchScale;
        resolveOrbitalMovement(
          this.camera.position,
          _camForward.x * fwdAmt + _camRight.x * rightAmt,
          _camForward.y * fwdAmt + _camRight.y * rightAmt,
          _camForward.z * fwdAmt + _camRight.z * rightAmt,
          CAMERA_COLLISION_RADIUS,
          this.orbitalColliders,
          this.cameraVelocity
        );
        return;
      }

      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      if (Math.abs(dx) > 0 || Math.abs(dy) > 0) {
        this.cancelAutoApproach();
      }

      if (this.dragMode === 'look') {
        const sensitivity = e.pointerType === 'touch' ? 0.0052 : 0.0036;
        if (this.isOrbitingFocusedBody && this.focusedBodyId) {
          this.orbitAzimuth -= dx * sensitivity;
          this.orbitElevation = THREE.MathUtils.clamp(
            this.orbitElevation + dy * sensitivity,
            -1.42,
            1.42
          );
        } else {
          // Standard non-inverted PC FPS look: drag right turns right (-yaw), drag up tilts up (+pitch)
          this.targetYaw -= dx * sensitivity;
          this.targetPitch = THREE.MathUtils.clamp(
            this.targetPitch - dy * sensitivity,
            -MAX_PITCH,
            MAX_PITCH
          );
        }
      } else if (this.dragMode === 'pan') {
        this.isOrbitingFocusedBody = false;
        this.trackFocusedBody = false;
        const clearance = this.getNearestSurfaceClearance();
        const panSpeed = THREE.MathUtils.clamp(clearance * 0.0042, 0.006, 0.48);
        this.camera.getWorldDirection(_camForward).normalize();
        _camRight.crossVectors(_camForward, _worldUp).normalize();
        _camUp.crossVectors(_camRight, _camForward).normalize();

        resolveOrbitalMovement(
          this.camera.position,
          _camRight.x * (-dx * panSpeed) + _camUp.x * (dy * panSpeed),
          _camRight.y * (-dx * panSpeed) + _camUp.y * (dy * panSpeed),
          _camRight.z * (-dx * panSpeed) + _camUp.z * (dy * panSpeed),
          CAMERA_COLLISION_RADIUS,
          this.orbitalColliders,
          this.cameraVelocity
        );
      }
      return;
    }

    // Hover raycasting when not dragging
    const now = performance.now();
    if (now - this.lastHoverRaycastMs < 48) return;
    this.lastHoverRaycastMs = now;

    const hitId = this.pickBody(e);
    if (hitId !== this.hoveredBodyId) {
      this.hoveredBodyId = hitId;
      this.renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      this.callbacks.onHoverBody(hitId);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.pausedForSurface || this.disposed) return;
    const wasMouseFiring = this.isMouseFiring && e.pointerType === 'mouse';
    if (wasMouseFiring) {
      this.isMouseFiring = false;
      this.lastTrenchPlanetId = null;
      if (this.railgunCharging && this.railgunUseCursor) {
        this.releaseRailgunCharge();
      }
    }

    const wasSingle = this.activePointers.size === 1 && !this.touchHadMulti;
    this.activePointers.delete(e.pointerId);
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if capture was already released
    }

    if (this.activePointers.size === 1) {
      const rem = Array.from(this.activePointers.values())[0];
      this.lastPointerX = rem.x;
      this.lastPointerY = rem.y;
      this.dragMode = 'look';
    } else if (this.activePointers.size === 0) {
      const wasTap =
        !wasMouseFiring &&
        !this.armedWeaponId &&
        (e.pointerType === 'touch' || e.button === 0) &&
        this.dragMode === 'look';
      this.dragMode = 'none';

      if (wasSingle && wasTap) {
        const dx = e.clientX - this.pointerDownX;
        const dy = e.clientY - this.pointerDownY;
        const tapDistSq = e.pointerType === 'touch' ? 144 : 36;
        if (dx * dx + dy * dy < tapDistSq) {
          const hitId = this.pickBody(e);
          if (hitId) {
            this.focusBody(hitId);
            this.callbacks.onSelectBody(hitId);
          }
        }
      }
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.callbacks.onWebGLStatusChange?.('lost');
  };

  private handleContextRestored = (): void => {
    this.callbacks.onWebGLStatusChange?.('ready');
    this.lastFrameMs = performance.now();
    this.tick();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);

    if (this.renderer) {
      const dom = this.renderer.domElement;
      dom.removeEventListener('pointerdown', this.handlePointerDown);
      dom.removeEventListener('pointermove', this.handlePointerMove);
      dom.removeEventListener('pointerup', this.handlePointerUp);
      dom.removeEventListener('pointercancel', this.handlePointerUp);
      dom.removeEventListener('wheel', this.handleWheel);
      dom.removeEventListener('contextmenu', this.handleContextMenu);
    }

    this.weaponFx?.dispose();
    if (this.supernovaShellMesh) {
      this.scene?.remove(this.supernovaShellMesh);
      this.supernovaShellMesh = null;
    }
    this.supernovaShellGeo?.dispose();
    this.supernovaShellMat?.dispose();
    this.supernovaShellGeo = null;
    this.supernovaShellMat = null;
    if (this.defenseSatBatch) {
      this.scene?.remove(this.defenseSatBatch);
      this.defenseSatBatch.dispose();
      this.defenseSatBatch = null;
    }
    this.defenseSatGeo?.dispose();
    this.defenseSatMat?.dispose();
    this.defenseSatGeo = null;
    this.defenseSatMat = null;
    if (this.shuttleBatch) {
      this.scene?.remove(this.shuttleBatch);
      this.shuttleBatch.dispose();
      this.shuttleBatch = null;
    }
    this.shuttleGeo?.dispose();
    this.shuttleMat?.dispose();
    this.shuttleGeo = null;
    this.shuttleMat = null;
    if (this.builtSystem) {
      for (const item of this.builtSystem.disposables) {
        item.dispose();
      }
    }
    this.composer?.dispose();
    this.starfieldCleanup?.();
    detachRenderer(this.container);
  }
}
