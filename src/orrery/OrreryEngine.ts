import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { PlanetData, StarSystemData } from '../data/systems';
import { buildBackgroundStarfield, buildStarSystem, type BuiltPlanet, type BuiltSystem } from './builders';
import { resolveOrbitalMovement, type OrbitalSphereCollider } from './collisions';
import { evaluateKeplerOrbit, type LiveOrbitalState } from './kepler';
import {
  BASE_SPACE_FOV_DEG,
  computeDescentMetrics,
  computeLogZoomDistance,
  computeOrbitFocusPosition,
  getPlanetEntryThreshold,
} from './orbitalCameraMath';
import { OrbitalWeaponSystem } from './orbitalWeaponsFx';
import {
  applySurfaceCrater,
  applySurfaceFreeze,
  applyThroughBore,
  paintDamageCrater,
  paintDamageFreeze,
  resetDamageMask,
  resetPlanetCrust,
  stepDamageThermalCooling,
} from './planetDamage';
import { playWeaponSfx } from './sfx';
import { scheduleAfterDraw, wrapAngleDelta } from './shared';
import {
  attachRenderer,
  beginRendererFrame,
  detachRenderer,
} from './sharedRenderer';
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

export interface OrreryCallbacks {
  onSelectBody: (bodyId: string | null) => void;
  onHoverBody: (bodyId: string | null) => void;
  onTelemetryTick: (snapshot: TelemetrySnapshot) => void;
  onLabelsProject: (labels: LabelProjection[]) => void;
  onProximityChange?: (approach: ProximityApproach | null) => void;
  onEnterPlanetSurface?: (planet: PlanetData) => void;
  onPlanetIntegrityChange?: (integrity: Record<string, PlanetIntegrityState>) => void;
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
  isClimaxWindow: false,
};

const _moonWorldPos = new THREE.Vector3();
const _fireOrigin = new THREE.Vector3();
const _aimTargetPoint = new THREE.Vector3();
const _fireDir = new THREE.Vector3();
const _localImpact = new THREE.Vector3();
const _localEntryDir = new THREE.Vector3();
const _localExitDir = new THREE.Vector3();
const _worldNormal = new THREE.Vector3();
const _worldExitPos = new THREE.Vector3();
const _worldExitDir = new THREE.Vector3();
const _invMatrix = new THREE.Matrix4();
const _normalMat = new THREE.Matrix3();
const MAX_PITCH = THREE.MathUtils.degToRad(88);
const CAMERA_COLLISION_RADIUS = 0.025;

export class OrreryEngine {
  private container: HTMLElement;
  private callbacks: OrreryCallbacks;
  private isSoftwareGl: boolean;

  private renderer!: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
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
  private depthTier: 'far' | 'mid' | 'near' = 'far';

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

  // Orbital Solar Smash weapons, planetary integrity & camera shake
  private weaponFx!: OrbitalWeaponSystem;
  private planetIntegrity = new Map<string, PlanetIntegrityState>();
  private planetDisplacement = new Map<
    string,
    { offset: THREE.Vector3; vel: THREE.Vector3 }
  >();
  private armedWeaponId: OrbitalWeaponId | null = null;
  private isMouseFiring = false;
  private isButtonFiring = false;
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

    // Subtle selective HDR bloom (hardware WebGL only; cleanly skipped on software WebGL)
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
      this.composer.addPass(new OutputPass());
    }

    // Dedicated raycast layer
    this.raycaster.layers.set(1);

    // Orbital Solar Smash VFX & shattered debris manager (no giant FPS hand gun in space!)
    this.weaponFx = new OrbitalWeaponSystem(this.scene);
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

    // Sync lighting to host star spectral color
    this.starLight.color.set(system.star.lightColor);
    this.keyDirLight.color.set(system.star.lightColor);

    // Reset weapons FX, displacement physics & planetary integrity for the newly loaded system
    this.weaponFx?.clearAll();
    this.planetIntegrity.clear();
    this.planetDisplacement.clear();
    this.isMouseFiring = false;
    this.isButtonFiring = false;
    for (const p of system.planets) {
      this.planetIntegrity.set(p.id, createPlanetIntegrity(PLANET_DEFAULT_MAX_HP));
      this.planetDisplacement.set(p.id, {
        offset: new THREE.Vector3(),
        vel: new THREE.Vector3(),
      });
    }
    this.emitIntegritySnapshot();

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
        this.orbitAzimuth = Math.atan2(_desiredTarget.x, _desiredTarget.z) + 0.85;
        this.orbitElevation = 0.28;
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

    // Synchronously update & render frame 1 so launching back to orbit shows zero black flash
    this.updateOrbits(0);
    this.updateOrbitalColliders();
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
    this.builtSystem.star.gimbalGroup.visible = this.options.showEclipticGrid;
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

    // Seed orbit spherical coordinates nicely on the sunlit flank of the focused planet
    if (this.getBodyWorldPosition(bodyId, _desiredTarget) && _desiredTarget.lengthSq() > 0.01) {
      this.orbitAzimuth = Math.atan2(_desiredTarget.x, _desiredTarget.z) + 0.85;
    } else {
      this.orbitAzimuth = 0.65;
    }
    this.orbitElevation = 0.16;
    this.orbitDistance = this.getIdealFocusDistance(bodyId);

    // Highlight selected planet orbit & axis indicator
    for (const p of this.builtSystem.planets) {
      const isTarget = p.data.id === bodyId;
      p.axisGroup.visible = isTarget;
      p.orbitMaterial.opacity = isTarget ? 0.85 : 0.28;
      (p.focusRingMesh.material as THREE.MeshBasicMaterial).opacity = isTarget ? 0.55 : 0.0;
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

  public setArmedOrbitalWeapon(weaponId: OrbitalWeaponId | null): void {
    this.armedWeaponId = weaponId;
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
    if (held && this.armedWeaponId) {
      this.tryFireArmedWeapon(false);
    }
  }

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
    impactDir: THREE.Vector3
  ): void => {
    if (this.disposed || !this.builtSystem) return;
    const latest = this.planetIntegrity.get(target.data.id);
    if (!latest || latest.destroyed) return;

    // Gentle kinetic orbital recoil jolt (zero jolt for Cryo Freeze Ray)
    const disp = this.planetDisplacement.get(target.data.id);
    if (disp && impulseVec.lengthSq() > 0.0001) {
      disp.vel.add(impulseVec);
      if (disp.vel.lengthSq() > 2025) disp.vel.setLength(45);
    }

    // Compute world surface normal at exact impact point for ejecta & crust carving
    _worldNormal.subVectors(impactPos, target.rootGroup.position);
    if (_worldNormal.lengthSq() < 1e-5) {
      _worldNormal.copy(impactDir).negate();
    }
    _worldNormal.normalize();

    // Real-time Solar Smash 3D planetary crust deformation (spherical planets)
    const crust = target.crustDamage;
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
      } else if (weaponId === 'railgun') {
        // Compute local-space through-bore exit direction along the railgun flight vector!
        _normalMat.getNormalMatrix(_invMatrix);
        _localExitDir.copy(impactDir).applyMatrix3(_normalMat).normalize();
        _localExitDir.addScaledVector(_localEntryDir, -0.55).normalize();

        const res = applyThroughBore(
          crust.buffer,
          _localEntryDir.x,
          _localEntryDir.y,
          _localEntryDir.z,
          _localExitDir.x,
          _localExitDir.y,
          _localExitDir.z,
          0.25,
          0.3,
          posArr,
          colArr,
          frostPosArr
        );
        paintDamageCrater(
          crust.damageMask,
          _localEntryDir.x,
          _localEntryDir.y,
          _localEntryDir.z,
          0.25,
          0.95,
          1.0
        );
        paintDamageCrater(
          crust.damageMask,
          _localExitDir.x,
          _localExitDir.y,
          _localExitDir.z,
          0.32,
          1.0,
          1.0
        );
        didDeform = res.affectedCount > 0;
        if (res.frostChanged) crust.frostDirty = true;
        coreExposed = res.coreExposed;
        maxDepth = res.maxDepth;

        // Blast ejecta plumes from BOTH the entry hole and the far-side exit blow-out!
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
        this.weaponFx.spawnShockwaveAt(
          _worldExitPos,
          target.data.radiusVisual * 0.44,
          '#FF7A2F',
          0.92,
          target.rootGroup.position,
          target.data.radiusVisual
        );
        this.weaponFx.spawnImpactEjecta(
          _worldExitPos,
          _worldExitDir,
          target.data.radiusVisual,
          '#FDE047',
          '#F97316',
          22,
          1.65
        );
      } else {
        // Differentiated crater size & depth per weapon
        let angRadius = 0.2;
        let depth = 0.11;
        let scorch = 0.9;
        let ejectaCount = 12;
        let ejectaSpeed = 1.0;

        if (weaponId === 'solar-lance') {
          angRadius = 0.18;
          depth = 0.115;
          scorch = 0.96;
          ejectaCount = 9;
          ejectaSpeed = 0.85;
        } else if (weaponId === 'plasma-gatling') {
          angRadius = 0.14;
          depth = 0.095;
          scorch = 0.88;
          ejectaCount = 8;
          ejectaSpeed = 0.95;
        } else if (weaponId === 'meteor-barrage') {
          angRadius = 0.31;
          depth = 0.22;
          scorch = 0.94;
          ejectaCount = 18;
          ejectaSpeed = 1.35;
        } else if (weaponId === 'homing-swarm') {
          angRadius = 0.22;
          depth = 0.15;
          scorch = 0.9;
          ejectaCount = 13;
          ejectaSpeed = 1.15;
        } else if (weaponId === 'nova-bomb') {
          angRadius = 0.62;
          depth = 0.38;
          scorch = 1.0;
          ejectaCount = 26;
          ejectaSpeed = 1.85;
        } else if (weaponId === 'black-hole') {
          angRadius = 0.3;
          depth = 0.095;
          scorch = 0.72;
          ejectaCount = 10;
          ejectaSpeed = 0.7;
        }

        const res = applySurfaceCrater(
          crust.buffer,
          _localEntryDir.x,
          _localEntryDir.y,
          _localEntryDir.z,
          angRadius,
          depth,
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

        if (weaponId !== 'black-hole' || Math.random() < 0.32) {
          this.weaponFx.spawnImpactEjecta(
            impactPos,
            _worldNormal,
            target.data.radiusVisual,
            '#FF6B2B',
            weaponId === 'plasma-gatling' ? '#22D3EE' : '#FDE047',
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
      // Non-spherical sculpted planets still receive icy ejecta mist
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

    // Freeze Ray never destroys planets — only records surface modification for Restore
    if (weaponId === 'cryo-ray' || damage <= 0) {
      this.planetIntegrity.set(target.data.id, recordPlanetScar(latest));
      this.emitIntegritySnapshot();
      return;
    }

    const result = applyPlanetDamage(latest, damage);
    this.planetIntegrity.set(target.data.id, result.state);

    if (result.didDestroy) {
      target.tiltGroup.visible = false;
      target.axisGroup.visible = false;
      target.focusRingMesh.visible = false;
      target.orbitMaterial.opacity = 0.14;
      for (const m of target.moons) {
        m.orbitPivot.visible = false;
        if (m.orbitLine) m.orbitLine.visible = false;
      }
      this.weaponFx.spawnShockwaveAt(
        target.rootGroup.position,
        target.data.radiusVisual,
        accentHex,
        1.55
      );
      this.weaponFx.spawnShatteredDebris(target);
      playWeaponSfx('planet-shatter');
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.85);
      this.rebuildOrbitalColliders();
      this.updateOrbitalColliders();
    } else if (result.newlyDamaged) {
      if (damage >= 10) {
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
      // Drive Voronoi tectonic lava fissure shader seamlessly as structural fracture grows
      if (result.state.crackLevel > 0.14) {
        this.weaponFx.setPlanetCrackGlow(
          target,
          (result.state.crackLevel - 0.14) / 0.86
        );
      }
      this.cameraTrauma = Math.min(1, this.cameraTrauma + Math.min(0.28, damage * 0.0022));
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

  private tryFireArmedWeapon(useCursorNdc: boolean): boolean {
    if (!this.builtSystem || !this.armedWeaponId) return false;
    const spec = getOrbitalWeapon(this.armedWeaponId);
    const now = performance.now();
    if (now - this.lastWeaponFireMs < spec.cooldownSec * 1000) {
      return false;
    }
    this.lastWeaponFireMs = now;

    // 1. Compute exact 3D aim ray through the mouse cursor (PC) or center crosshair (Mobile / F key)
    if (useCursorNdc) {
      this.raycaster.setFromCamera(this.aimPointerNdc, this.camera);
    } else {
      _pointerNdc.set(0, 0);
      this.raycaster.setFromCamera(_pointerNdc, this.camera);
    }

    const rayOrigin = this.raycaster.ray.origin;
    const rayDir = this.raycaster.ray.direction;

    // 2. Find exact surface intersection along cursor ray so orbital strikes hit pixel-accurately!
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
    _aimTargetPoint.copy(rayOrigin).addScaledVector(rayDir, bestHitDist);

    // 3. Spawn orbital strike cleanly from subtle off-camera deep-space emitter perspective (no giant FPS gun!)
    this.camera.getWorldDirection(_camForward).normalize();
    _camRight.crossVectors(_camForward, _worldUp);
    if (_camRight.lengthSq() < 1e-4) _camRight.set(1, 0, 0);
    _camRight.normalize();
    _camUp.crossVectors(_camRight, _camForward).normalize();

    const sideSign = this.armedWeaponId === 'cryo-ray' ? -1 : 1;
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
      this.cameraTrauma + (spec.damage === 0 ? 0.02 : spec.cooldownSec < 0.2 ? 0.05 : 0.16)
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
      rayDir
    );
    return true;
  }

  private resetPlanetVisualCrust(planet: BuiltPlanet): void {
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
    if (planet.surfaceUniforms) {
      planet.surfaceUniforms.uCrackLevel.value = 0;
    }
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

  public restorePlanet(planetId: string): void {
    if (!this.builtSystem) return;
    const target = this.builtSystem.planets.find((p) => p.data.id === planetId);
    if (!target) return;

    this.weaponFx.clearPlanetDebris(planetId);
    this.resetPlanetVisualCrust(target);
    target.tiltGroup.visible = true;
    target.focusRingMesh.visible = true;
    target.orbitMaterial.opacity = this.focusedBodyId === planetId ? 0.78 : 0.34;
    for (const m of target.moons) {
      m.orbitPivot.visible = true;
      if (m.orbitLine) m.orbitLine.visible = true;
    }

    const disp = this.planetDisplacement.get(planetId);
    if (disp) {
      disp.offset.set(0, 0, 0);
      disp.vel.set(0, 0, 0);
    }

    this.planetIntegrity.set(planetId, createPlanetIntegrity(PLANET_DEFAULT_MAX_HP));
    playWeaponSfx('planet-restore');
    this.rebuildOrbitalColliders();
    this.updateOrbitalColliders();
    this.emitIntegritySnapshot();
  }

  public restoreAllPlanets(): void {
    if (!this.builtSystem) return;
    this.weaponFx.clearAll();
    for (const p of this.builtSystem.planets) {
      this.resetPlanetVisualCrust(p);
      p.tiltGroup.visible = true;
      p.focusRingMesh.visible = true;
      p.orbitMaterial.opacity = this.focusedBodyId === p.data.id ? 0.78 : 0.34;
      for (const m of p.moons) {
        m.orbitPivot.visible = true;
        if (m.orbitLine) m.orbitLine.visible = true;
      }
      const disp = this.planetDisplacement.get(p.data.id);
      if (disp) {
        disp.offset.set(0, 0, 0);
        disp.vel.set(0, 0, 0);
      }
      this.planetIntegrity.set(p.data.id, createPlanetIntegrity(PLANET_DEFAULT_MAX_HP));
    }
    playWeaponSfx('planet-restore');
    this.rebuildOrbitalColliders();
    this.updateOrbitalColliders();
    this.emitIntegritySnapshot();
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

  private getBodyRadius(bodyId: string): number {
    if (!this.builtSystem) return 2.5;
    if (this.builtSystem.star.data.id === bodyId) {
      return this.builtSystem.star.data.radiusVisual;
    }
    const found = this.builtSystem.planets.find((p) => p.data.id === bodyId);
    return found ? found.data.radiusVisual : 2.5;
  }

  private getIdealFocusDistance(bodyId: string): number {
    if (!this.builtSystem) return 110;
    if (this.builtSystem.star.data.id === bodyId) {
      return this.builtSystem.star.data.radiusVisual * 4.8;
    }
    const found = this.builtSystem.planets.find((p) => p.data.id === bodyId);
    if (!found) return 75;
    const r = found.data.radiusVisual;
    const ringBoost = found.data.rings ? found.data.rings.outerFactor * 0.72 : 1.0;
    const shapeBoost = found.data.shapeVariant === 'phallic' ? 1.38 : 1.0;
    // Monumental telephoto planetary framing (~71% viewport height) with clean HUD clearance
    return Math.max(r * 4.8, r * 5.2 * ringBoost * shapeBoost);
  }

  private getEntryThreshold(planet: PlanetData): number {
    return getPlanetEntryThreshold(planet.radiusVisual, planet.shapeVariant);
  }

  private getNearestSurfaceClearance(): number {
    if (!this.builtSystem) return 40;
    let minClearance = Math.max(
      0.15,
      this.camera.position.length() - this.builtSystem.star.data.radiusVisual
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

  private updateOrbits(deltaSec: number): void {
    if (!this.builtSystem) return;

    // Record previous focused planet position for smooth co-orbit tracking
    const canTrack =
      this.trackFocusedBody &&
      !this.isApproaching &&
      this.focusedBodyId !== null &&
      this.getBodyWorldPosition(this.focusedBodyId, this.prevTrackedPos);
    if (canTrack) {
      this.hasPrevTrackedPos = true;
    }

    if (this.options.isPlaying && deltaSec > 0) {
      this.simDays += this.options.timeScaleDaysPerSec * deltaSec;
    }

    this.shaderElapsed += Math.min(deltaSec, 0.1);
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

      if (built.surfaceUniforms) {
        built.surfaceUniforms.uTime.value = this.shaderElapsed;
        built.surfaceUniforms.uPlanetCenter.value.copy(built.rootGroup.position);
        if (built.cloudMesh) {
          built.surfaceUniforms.uCloudRotDelta.value =
            built.cloudMesh.rotation.y - built.surfaceMesh.rotation.y;
        }
        if (built.data.rings) {
          _worldNormal.set(0, 1, 0).applyQuaternion(built.tiltGroup.quaternion).normalize();
          built.surfaceUniforms.uRingNormal.value.copy(_worldNormal);
        }
      }
      if (built.ringHandle) {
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
        }
      }
      if (built.atmoHandle) {
        built.atmoHandle.uniforms.uPlanetCenter.value.copy(built.rootGroup.position);
        built.atmoHandle.uniforms.uApproach.value = approachNorm;
      }
      let dockingPulse = 0;
      let isClimaxWindow = false;
      for (const m of built.moons) {
        if (m.data.shapeVariant === 'vagina' && m.orbitSim) {
          m.orbitSim.evaluateAt(this.simDays, _vaginaPose);
          m.mesh.position.copy(_vaginaPose.position);
          m.mesh.quaternion.copy(_vaginaPose.quaternion);
          dockingPulse = _vaginaPose.thrustPulse;
          isClimaxWindow = _vaginaPose.isClimaxWindow;

          if (m.vaginaParts) {
            const r = m.vaginaParts.baseRadius;
            const s = _vaginaPose.stretchAmount;
            const outerX = r * (0.44 + s * 0.25);
            const innerX = r * (0.3 + s * 0.24);
            m.vaginaParts.leftOuter.position.x = -outerX;
            m.vaginaParts.rightOuter.position.x = outerX;
            m.vaginaParts.leftInner.position.x = -innerX;
            m.vaginaParts.rightInner.position.x = innerX;
            m.vaginaParts.rim.scale.set(1 + s * 0.14, 1 + s * 0.14, 1);
            m.vaginaParts.hood.position.y = r * (0.72 + s * 0.12);
            m.vaginaParts.pearl.position.y = r * (0.62 + s * 0.12);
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
          const moonOmega = (Math.PI * 2) / Math.max(0.5, m.data.orbitalPeriodDays);
          const angle = m.data.initialAngleRad + moonOmega * this.simDays;
          m.mesh.position.set(
            Math.cos(angle) * m.data.orbitRadiusVisual,
            0,
            Math.sin(angle) * m.data.orbitRadiusVisual
          );
          m.mesh.rotation.y = -angle;
        }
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

    this.setStarGlare?.(nearestDaylitGlare);

    // Smoothly fade brass solar gimbal & ecliptic grid out when zooming closely toward any planet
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

    // 0: Host Star solid photosphere + corona buffer
    this.orbitalColliders.push({
      x: 0,
      y: 0,
      z: 0,
      radius: this.builtSystem.star.data.radiusVisual * 1.16,
    });

    for (const built of this.builtSystem.planets) {
      if (this.planetIntegrity.get(built.data.id)?.destroyed) continue;
      const r = built.data.radiusVisual;
      if (built.data.shapeVariant === 'phallic') {
        // 4 compound spheres along the tilted local Y axis (lobes, lower shaft, upper shaft, crown)
        this.orbitalColliders.push(
          { x: 0, y: 0, z: 0, radius: r * 1.04 },
          { x: 0, y: 0, z: 0, radius: r * 0.76 },
          { x: 0, y: 0, z: 0, radius: r * 0.76 },
          { x: 0, y: 0, z: 0, radius: r * 0.84 }
        );
      } else {
        // Solid planet collider clears raised 3D mountain peaks (maxTerrainScale + 0.0004) while allowing hugging cloud-deck fly-through at 1.0055R
        const solidScale = Math.max(1.001, built.maxTerrainScale + 0.0004);
        this.orbitalColliders.push({ x: 0, y: 0, z: 0, radius: r * solidScale });
      }

      for (const m of built.moons) {
        const mult = m.data.shapeVariant === 'vagina' ? 1.24 : 1.08;
        this.orbitalColliders.push({ x: 0, y: 0, z: 0, radius: m.data.radiusVisual * mult });
      }
    }
  }

  private updateOrbitalColliders(): void {
    if (!this.builtSystem || this.orbitalColliders.length === 0) return;

    let idx = 1; // index 0 is the stationary host star at origin
    for (const built of this.builtSystem.planets) {
      if (this.planetIntegrity.get(built.data.id)?.destroyed) continue;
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

      for (const m of built.moons) {
        const c = this.orbitalColliders[idx++];
        if (!c) break;
        m.mesh.getWorldPosition(_moonWorldPos);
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

        if (this.camera.position.distanceTo(_desiredCamPos) < Math.max(0.28, this.orbitDistance * 0.08)) {
          this.camera.position.copy(_desiredCamPos);
          this.orientCameraToward(_desiredTarget.x, _desiredTarget.y, _desiredTarget.z, true);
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
            ? bodyRadius * 1.25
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
        this.camera.position.lerp(_desiredCamPos, Math.min(1, 1 - Math.exp(-18 * dt)));
        // Smoothly pitch toward flattened atmospheric horizon (1.95R -> 1.30R) keeping sky in upper 30% & Earth wall-to-wall below
        const curDist = Math.max(bodyRadius * 1.001, _desiredTarget.distanceTo(this.camera.position));
        const canHorizonPitch =
          !this.armedWeaponId &&
          this.focusedBodyId !== this.builtSystem?.star.data.id &&
          curDist < bodyRadius * 1.95;
        if (canHorizonPitch) {
          const t = THREE.MathUtils.clamp(
            (bodyRadius * 1.95 - curDist) / Math.max(0.01, bodyRadius * 0.65),
            0,
            1
          );
          const horizonT = t * t * (3 - 2 * t);
          const cloudPlungeDip = THREE.MathUtils.clamp(
            (bodyRadius * 1.009 - curDist) / Math.max(0.004, bodyRadius * 0.0035),
            0,
            1
          );
          const halfFovDeg = this.currentFovDeg * 0.5;
          const limbAngle = Math.asin(Math.min(0.992, bodyRadius / curDist));
          const horizonLift =
            Math.max(0, limbAngle - THREE.MathUtils.degToRad(halfFovDeg * 0.42)) *
            horizonT *
            (1 - cloudPlungeDip * 0.48);

          _lookDir
            .set(
              _desiredTarget.x - this.camera.position.x,
              _desiredTarget.y - this.camera.position.y,
              _desiredTarget.z - this.camera.position.z
            )
            .normalize();
          _camRight.crossVectors(_lookDir, _worldUp);
          if (_camRight.lengthSq() > 1e-5) {
            _camRight.normalize();
            _lookDir.applyAxisAngle(_camRight, horizonLift).normalize();
            const desiredPitch = THREE.MathUtils.clamp(
              Math.asin(THREE.MathUtils.clamp(_lookDir.y, -0.999, 0.999)),
              -MAX_PITCH,
              MAX_PITCH
            );
            const desiredYaw = Math.atan2(-_lookDir.x, -_lookDir.z);
            this.targetYaw = desiredYaw;
            this.targetPitch = desiredPitch;
            this.yaw = desiredYaw;
            this.pitch = desiredPitch;
            _euler.set(this.pitch, this.yaw, 0, 'YXZ');
            this.camera.quaternion.setFromEuler(_euler);
          } else {
            this.orientCameraToward(_desiredTarget.x, _desiredTarget.y, _desiredTarget.z, true);
          }
        } else {
          this.orientCameraToward(_desiredTarget.x, _desiredTarget.y, _desiredTarget.z, true);
        }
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
      // 3. Free-roam keyboard + GUI Thumb D-Pad thruster movement
      _moveInput.set(0, 0, 0);
      if (Math.abs(forward) > 0.02 || Math.abs(right) > 0.02 || Math.abs(vertical) > 0.02) {
        this.cancelAutoApproach(true);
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
          const clearance = this.getNearestSurfaceClearance();
          const baseSpeed = THREE.MathUtils.clamp(clearance * 0.95, 0.5, 960);
          const flySpeed = baseSpeed * boost;
          const accel = 1 - Math.exp(-9.5 * dt);
          this.cameraVelocity.lerp(_moveInput.multiplyScalar(flySpeed), accel);
        }
      } else {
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

    // Dynamic telephoto dive FOV + adaptive depth-plane precision (keeps Early-Z enabled with zero clipping)
    const clearance = this.getNearestSurfaceClearance();
    const nextTier: 'far' | 'mid' | 'near' =
      clearance < 4.5 ? 'near' : clearance < 40 ? 'mid' : 'far';
    let projDirty = false;
    if (nextTier !== this.depthTier) {
      this.depthTier = nextTier;
      if (nextTier === 'near') {
        this.camera.near = 0.06;
        this.camera.far = 14000;
      } else if (nextTier === 'mid') {
        this.camera.near = 0.35;
        this.camera.far = 20000;
      } else {
        this.camera.near = 1.8;
        this.camera.far = 28000;
      }
      projDirty = true;
    }

    const fovDiff = this.targetFovDeg - this.currentFovDeg;
    if (Math.abs(fovDiff) > 0.02) {
      this.currentFovDeg += fovDiff * Math.min(1, dt * 8.5);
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

    let closestPlanet: PlanetData | null = null;
    let closestDist = Infinity;
    let closestThreshold = 2.5;

    for (const p of this.builtSystem.planets) {
      if (this.planetIntegrity.get(p.data.id)?.destroyed) continue;
      const d = this.camera.position.distanceTo(p.rootGroup.position);
      const threshold = this.getEntryThreshold(p.data);
      const normalized = d / threshold;
      if (normalized < closestDist / closestThreshold) {
        closestPlanet = p.data;
        closestDist = d;
        closestThreshold = threshold;
      }
    }

    if (!closestPlanet) return;

    const metrics = computeDescentMetrics(
      closestDist,
      closestPlanet.radiusVisual,
      closestPlanet.shapeVariant
    );
    this.targetFovDeg = metrics.targetFovDeg;

    // Trigger dedicated surface world transfer right as camera enters lower cloud deck
    if (closestDist <= metrics.entryThreshold && !this.isApproaching) {
      this.hadProximity = false;
      this.currentDescentProgress = 0;
      this.targetFovDeg = BASE_SPACE_FOV_DEG;
      this.syncVisibilityWithDescent();
      this.callbacks.onProximityChange?.(null);
      this.callbacks.onEnterPlanetSurface?.(closestPlanet);
      return;
    }

    if (closestDist <= metrics.warnRadius) {
      this.currentDescentProgress = metrics.progress;
      this.syncVisibilityWithDescent();
      // Only trigger React veil re-renders inside the final cloud plunge (>0.005 veil opacity)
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
    } else if (this.hadProximity || this.currentDescentProgress > 0) {
      this.hadProximity = false;
      this.currentDescentProgress = 0;
      this.targetFovDeg = BASE_SPACE_FOV_DEG;
      this.syncVisibilityWithDescent();
      this.callbacks.onProximityChange?.(null);
    }
  }

  private tick = (): void => {
    if (this.disposed || this.pausedForSurface || !this.renderer) return;

    const now = performance.now();
    const deltaSec = Math.min(0.12, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;

    this.updateOrbits(deltaSec);
    if (this.armedWeaponId) {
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
        this.handleBlackHoleAccelPlanet
      );
    }
    this.updateOrbitalColliders();
    this.updateCamera(deltaSec);
    this.checkPlanetProximity();
    if (this.pausedForSurface) return;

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
          ? bodyRadius * 1.25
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

      // PC armed weapon: Left-click immediately shoots & holds continuous fire along cursor ray!
      if (this.armedWeaponId && e.pointerType === 'mouse' && e.button === 0) {
        this.updatePointerNdc(e);
        this.aimPointerNdc.copy(_pointerNdc);
        this.isMouseFiring = true;
        this.dragMode = 'none';
        this.tryFireArmedWeapon(true);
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
