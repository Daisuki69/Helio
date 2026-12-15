import * as THREE from 'three';
import type { PlanetData, StarData } from '../data/systems';
import { buildRelativisticQuasarAssembly, buildVaginaMoonAssembly } from './builders';
import { createSurfaceInnerShieldMaterial } from './shaders';
import { generatePlanetTextures } from './proceduralTextures';
import {
  isSurfacePointClear,
  resolveAgent2DCollisions,
  resolveSurfaceMovement,
  type SurfaceBoxCollider,
  type SurfaceCollisionResult,
  type SurfaceCylinderCollider,
} from './collisions';
import { advanceFootstepCadence } from './audioTheory';
import {
  computeSniperScopeCompensation,
  createBallisticRound,
  getPlanetBallisticEnv,
  intersectSegmentCylinder,
  intersectSegmentObb,
  intersectSegmentSphere,
  type BallisticRound,
} from './ballistics';
import {
  CHUNK_SIZE,
  sampleInfiniteTerrainHeight,
} from './infiniteWorldCore';
import {
  buildEarthMetropolisStreetscape,
  createEarthTrafficFleet,
  generateEarthCityLayout,
  stepEarthTrafficCar,
  type EarthStreetPropRig,
  type EarthTrafficLoopSpec,
} from './earthCityGenerator';
import {
  collapseCharacterHeadBone,
  sharedGlbAssetManager,
  type ClonedRiggedGlb,
} from './glbAssetManager';
import {
  getAlienStructureAsset,
  getBiomeFloraAsset,
  getCharacterAssetForKind,
  getEarthBuildingAsset,
  getVehicleAsset,
  getWildlifeAssetForSpecies,
  restoreCharacterHeadBone,
  tintGlbObjectMaterials,
} from './surfaceGlbCatalog';
import {
  SurfaceChunkManager,
  type StreamedPropTemplate,
} from './surfaceChunkManager';
import { getSharedNoiseLutTexture } from './noiseLut';
import {
  stepCriticallyDampedSpring,
} from './orbitalCameraMath';
import {
  applyPlayerDamage,
  createPlayerSurvivalState,
  stepPlayerSurvival,
} from './playerSurvival';
import { playWeaponSfx } from './sfx';
import {
  hashString,
  hexToRgb,
  mulberry32,
  scheduleAfterDraw,
  wrapAngleDelta,
} from './shared';
import {
  attachRenderer,
  beginRendererFrame,
  detachRenderer,
} from './sharedRenderer';
import {
  createJetpackState,
  stepJetpack,
  type SurfaceArrivalState,
} from './step4Mechanics';
import {
  canStartNpcChat,
  computeSniperFovDeg,
  computeSniperSensitivityScale,
  createAlienCreatureState,
  createColonyRoverState,
  getAlienInhabitantMeta,
  getBiomeEcosystemProfile,
  getNpcChatterLines,
  pickColonistShelterTarget,
  stepAlienCreature,
  stepColonyRover,
  stepSniperZoomLevel,
  type AlienCreatureState,
  type BiomeEcosystemProfile,
  type ColonyRoverState,
  type WildlifeSpeciesSpec,
} from './surfaceEcosystem';
import {
  buildAlienCenterpiece,
  buildAlienCreatureMesh,
  buildAlienInhabitantRig,
  buildAlienSanctuarySite,
  buildColonyRoverMesh,
  buildEarthCityCenterpiece,
  buildPandoraFloatingIslands,
  buildSpeechBubbleMaterials,
  createEarthCitySharedAssets,
  getSettlementPalette,
  type AlienMeshRig,
  type AlienSiteRig,
  type ColonyRoverMeshRig,
  type NightGlowHandle,
} from './surfaceEcosystemMeshes';
import {
  SurfaceOrbitalPhenomenaRenderer,
} from './surfaceOrbitalPhenomena';
import {
  applySurfaceMouseDown,
  applySurfaceMouseUp,
  computeSurfaceMoonSkyPose,
  computeSurfaceSimDaysPerSec,
  computeSurfaceSolarCycle,
  computeVaginaPure3DSkyTransform,
  createSurfaceMouseButtonState,
  detectSurfaceOrbitalCatastrophe,
  formatLocalClock,
  VAGINA_SKY_PLANET_SCALE,
  type SurfaceDayPhaseLabel,
  type SurfaceMouseButtonState,
  type SurfaceOrbitalLiveSnapshot,
} from './surfaceOrbitalSync';
import { getOrBakeTerrainTextures } from './surfacePrewarm';
import { createSharedOrbitalModelKit } from './orbitalWeaponModels';
import {
  addSurfaceBoreHole,
  addSurfaceEffectZone,
  clearSurfacePlanetaryEffects,
  createSurfacePlanetaryEffectsState,
  findSafeRespawnOutsideHoles,
  isWaterFrozenAt,
  packBoreHolesIntoVec4s,
  packEffectZonesIntoVec4s,
  sampleBoreHoleAt,
  samplePlungingMoonPose,
  sampleSurfaceZoneIntensity,
  spawnSurfacePlungingMoon,
  stepSurfacePlanetaryEffects,
  type SurfaceBoreHole,
  type SurfacePlanetaryEffectsState,
} from './surfacePlanetaryEffects';
import {
  createColonistCombatState,
  evaluateSurfaceHit,
  stepColonistAlertAndStatus,
  triggerColonyPanic,
  type ColonistCombatState,
} from './surfaceCombat';
import {
  applyStructureBlastDamage,
  type DestructibleStructure,
} from './surfaceDestruction';
import {
  computeVehicleChaseCamera,
  createDrivingVehicleState,
  findNearestDrivableVehicle,
  stepVehicleDriving,
  type DrivableCandidate,
  type DrivingVehicleState,
} from './surfaceVehicleDriving';
import { SurfaceWeaponFx } from './surfaceWeaponsFx';
import {
  computeChainLightningTargets,
  computeGrapplePull,
  type ChainTargetCandidate,
} from './surfaceWeaponMechanics';
import { FirstPersonWeaponViewmodel } from './weaponViewmodel';
import {
  applyAntiGravToNpc,
  applyNpcBump,
  applyNpcFreeze,
  applyRagdollDominoCollision,
  applyVortexPullToNpc,
  computeNpcBumpImpulse,
  createNpcPhysicsState,
  getOrbitalWeapon,
  getOrbitalWeaponsByCategory,
  getSurfaceWeapon,
  getSurfaceWeaponsByCategory,
  ORBITAL_WEAPON_CATEGORIES,
  stepNpcPhysics,
  SURFACE_WEAPON_CATEGORIES,
  triggerNpcRagdoll,
  type NpcPhysicsState,
  type OrbitalWeaponCategoryId,
  type OrbitalWeaponId,
  type SurfaceWeaponCategoryId,
  type SurfaceWeaponId,
} from './weaponsAndRagdoll';

export interface SurfacePersonInfo {
  id: string;
  name: string;
  role: string;
  quote: string;
}

export interface SurfaceColonyStats {
  alive: number;
  total: number;
  intactStructures: number;
  totalStructures: number;
  plantedC4: number;
}

export interface SurfacePlayerHudState {
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  hitFlash: number;
  deathCause: string;
}

export interface SniperScopeHudState {
  active: boolean;
  zoomLevel: number;
  rangeMeters: number;
  gravityG: number;
  windSpeed: number;
  windDeg: number;
  dropMeters: number;
  driftMeters: number;
}

export interface SurfaceTimeHudState {
  localClock: string;
  phaseLabel: SurfaceDayPhaseLabel;
  dayFactor: number;
  planetDestroyed: boolean;
  planetDestroyedCause: string;
}

export interface SurfaceCosmicFeedback {
  label: string;
  hpRatio: number;
  destroyed: boolean;
  accentHex: string;
}

export interface SurfaceVehicleHudState {
  driving: boolean;
  vehicleLabel: string;
  speedKmh: number;
  boostFuel: number;
  nearbyLabel: string | null;
}

export interface SurfaceMinimapSnapshot {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  driving: boolean;
  isEarthCity: boolean;
  buildings: { x: number; z: number; r: number; intact: boolean }[];
  vehicles: { x: number; z: number; driving: boolean }[];
  npcs: { x: number; z: number; hostile: boolean }[];
  threats: { kind: 'black-hole' | 'leviathan' | 'armada' | 'moon'; x: number; z: number }[];
}

export interface SurfaceOrbitalLiveBridge {
  stepForSurface: (
    deltaSec: number,
    planetId: string,
    surfaceSimDaysDelta: number
  ) => SurfaceOrbitalLiveSnapshot | null;
  getSimDays: () => number;
  strikeCosmicTarget?: (
    planetId: string,
    targetKind: 'sun' | 'moon' | 'space' | 'planet',
    moonId: string | null,
    weaponId: OrbitalWeaponId,
    damage: number,
    accentHex: string,
    dirX?: number,
    dirY?: number,
    dirZ?: number
  ) => {
    hit: boolean;
    targetName: string;
    hpRatio: number;
    destroyed: boolean;
    starPhase?: string;
  };
  damagePlanetShield?: (
    planetId: string,
    damage: number,
    dirX: number,
    dirY: number,
    dirZ: number
  ) => { active: boolean; hpRatio: number; broke: boolean };
}

export interface SurfaceWorldCallbacks {
  onSelectPerson: (person: SurfacePersonInfo | null) => void;
  onWebGLStatusChange?: (status: 'ready' | 'lost' | 'unsupported') => void;
  onPointerLockChange?: (locked: boolean) => void;
  onWeaponSelect?: (weaponId: SurfaceWeaponId) => void;
  onCategorySelect?: (categoryId: SurfaceWeaponCategoryId) => void;
  onCosmicWeaponSelect?: (weaponId: OrbitalWeaponId | null) => void;
  onCosmicCategorySelect?: (categoryId: OrbitalWeaponCategoryId) => void;
  onArsenalModeToggle?: () => void;
  onCosmicStrikeFeedback?: (feedback: SurfaceCosmicFeedback) => void;
  onVehicleHudChange?: (state: SurfaceVehicleHudState) => void;
  onHitFeedback?: (kind: 'body' | 'headshot' | 'kill') => void;
  onColonyStatsChange?: (stats: SurfaceColonyStats) => void;
  onRepulsorChargeChange?: (charge: number) => void;
  onSurfaceReady?: () => void;
  onJetpackFuelChange?: (fuel: number, active: boolean) => void;
  onPlayerSurvivalChange?: (state: SurfacePlayerHudState) => void;
  onSniperScopeChange?: (scope: SniperScopeHudState) => void;
  onTimeHudChange?: (state: SurfaceTimeHudState) => void;
  onPlanetDestroyed?: (cause: string) => void;
}

interface AnimatedPerson {
  info: SurfacePersonInfo;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  shadow: THREE.Mesh;
  iceBlock: THREE.Mesh;
  torsoMat: THREE.MeshStandardMaterial;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  headGroup: THREE.Group;
  pos: THREE.Vector2;
  target: THREE.Vector2;
  speed: number;
  pauseTimer: number;
  walkPhase: number;
  waveTimer: number;
  facingYaw: number;
  bumpCooldown: number;
  burnPuffAccum: number;
  chatTimer: number;
  chatPartnerIdx: number;
  chatCooldown: number;
  chatBubble: THREE.Sprite;
  glbRig?: ClonedRiggedGlb | null;
  physics: NpcPhysicsState;
  combat: ColonistCombatState;
}

const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _moveDir = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _pointerNdc = new THREE.Vector2();
const _boltOrigin = new THREE.Vector3();
const _boltDir = new THREE.Vector3();
const _orthoUp = new THREE.Vector3();
const _pelletDir = new THREE.Vector3();
const _hitPos = new THREE.Vector3();
const _hitDir = new THREE.Vector3();
const _rayEnd = new THREE.Vector3();
const _jetExhaustOrigin = new THREE.Vector3();
const _jetExhaustDir = new THREE.Vector3(0, -1, 0);
const _zeroScaleMat = new THREE.Matrix4().makeScale(0, 0, 0);
const _tmpColorA = new THREE.Color();
const _tmpColorB = new THREE.Color();
const _tmpColorC = new THREE.Color();
const _tmpColorD = new THREE.Color();

const MAX_PITCH = THREE.MathUtils.degToRad(78);
const EYE_HEIGHT = 1.72;
const PLAYER_RADIUS = 0.52;
const PLAYER_HEIGHT = 1.8;
const COLONIST_RADIUS = 0.42;

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
  grad.addColorStop(0, 'rgba(0,0,0,0.58)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const plazaTextureCache = new Map<
  string,
  { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }
>();
const suitTextureCache = new Map<
  string,
  { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }
>();
const pantsTextureCache = new Map<string, THREE.CanvasTexture>();
const faceTextureCache = new Map<string, THREE.CanvasTexture>();
const visorTextureCache = new Map<number, THREE.CanvasTexture>();
const packTextureCache = new Map<number, THREE.CanvasTexture>();

function createPlazaTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const cacheKey = `${maxAnisotropy}`;
  const cached = plazaTextureCache.get(cacheKey);
  if (cached) return cached;
  const size = 256;
  const rand = mulberry32(4207);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  ctx.fillStyle = '#2e3746';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#b4b4b4';
  bCtx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  // Concentric stone paving rings & radial joints
  const rings = 7;
  for (let rIdx = rings; rIdx >= 1; rIdx--) {
    const outerR = (rIdx / rings) * (size * 0.49);
    const innerR = ((rIdx - 1) / rings) * (size * 0.49);
    const segs = Math.max(8, rIdx * 6);
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      const shade = 44 + Math.floor(rand() * 14);
      ctx.fillStyle = `rgb(${shade},${shade + 9},${shade + 22})`;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, a0, a1);
      ctx.arc(cx, cy, innerR, a1, a0, true);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#1b222c';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const bShade = 165 + Math.floor(rand() * 35);
      bCtx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
      bCtx.fill();
      bCtx.strokeStyle = '#505050';
      bCtx.lineWidth = 1.5;
      bCtx.stroke();
    }
  }

  // Subtle brass inlay ring & compass lines
  ctx.strokeStyle = 'rgba(212, 160, 74, 0.55)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.14, 0, Math.PI * 2);
  ctx.stroke();

  // Weathering stone speckles
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(rand() * size, rand() * size, 1.2, 1.2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.anisotropy = maxAnisotropy;

  const result = { map, bumpMap };
  plazaTextureCache.set(cacheKey, result);
  return result;
}

function createSuitTextures(
  baseHex: string,
  isEva: boolean,
  maxAnisotropy: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const cacheKey = `${baseHex}:${isEva}:${maxAnisotropy}`;
  const cached = suitTextureCache.get(cacheKey);
  if (cached) return cached;
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(0.5, 0.5);

  const bCanvas = document.createElement('canvas');
  bCanvas.width = 128;
  bCanvas.height = 128;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.scale(0.5, 0.5);

  const [br, bg, bb] = hexToRgb(baseHex);
  const darkCol = `rgb(${Math.max(0, br - 36)},${Math.max(0, bg - 36)},${Math.max(0, bb - 36)})`;
  const lightCol = `rgb(${Math.min(255, br + 24)},${Math.min(255, bg + 24)},${Math.min(255, bb + 24)})`;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, lightCol);
  grad.addColorStop(0.45, baseHex);
  grad.addColorStop(1, darkCol);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Fine woven fabric / quilted EVA texture lines
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  bCtx.strokeStyle = '#9e9e9e';
  bCtx.lineWidth = 1;
  for (let y = 16; y < h; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(w, y);
    bCtx.stroke();
  }

  // Front center zipper / EVA seam line (u = 0.5 -> x = 128 on CylinderGeometry)
  ctx.strokeStyle = isEva ? '#94a3b8' : 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(128, 12);
  ctx.lineTo(128, 210);
  ctx.stroke();

  // Shoulder yoke & collar trim
  ctx.fillStyle = isEva ? '#334155' : darkCol;
  ctx.fillRect(0, 0, w, 34);
  ctx.fillStyle = isEva ? '#f59e0b' : '#e2e8f0';
  ctx.fillRect(0, 32, w, 5);

  // Chest life-support telemetry panel or colony jacket pocket (front left chest ~ x=148)
  if (isEva) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(102, 58, 52, 42);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.strokeRect(102, 58, 52, 42);
    // Telemetry indicators
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(110, 68, 18, 8);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(134, 68, 10, 8);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(110, 82, 34, 6);
    bCtx.fillStyle = '#c8c8c8';
    bCtx.fillRect(102, 58, 52, 42);
  } else {
    // Pocket flaps & mission patch
    ctx.fillStyle = darkCol;
    ctx.fillRect(82, 68, 32, 34);
    ctx.fillRect(142, 68, 32, 34);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(158, 52, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Waist belt & metallic clasp
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 200, w, 26);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(114, 203, 28, 20);
  bCtx.fillStyle = '#d4d4d4';
  bCtx.fillRect(0, 200, w, 26);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.anisotropy = maxAnisotropy;
  const result = { map, bumpMap };
  suitTextureCache.set(cacheKey, result);
  return result;
}

function createPantsTexture(
  baseHex: string,
  isEva: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const cacheKey = `${baseHex}:${isEva}:${maxAnisotropy}`;
  const cached = pantsTextureCache.get(cacheKey);
  if (cached) return cached;
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical weave
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  for (let x = 0; x < w; x += 8) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Knee-pad reinforcement & cargo pocket band
  ctx.fillStyle = isEva ? '#94a3b8' : '#0f172a';
  ctx.fillRect(0, 48, w, 24);
  ctx.fillStyle = isEva ? '#f59e0b' : '#475569';
  ctx.fillRect(0, 96, w, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  pantsTextureCache.set(cacheKey, tex);
  return tex;
}

function createFaceTexture(
  skinHex: string,
  seedIdx: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const cacheKey = `${skinHex}:${seedIdx}:${maxAnisotropy}`;
  const cached = faceTextureCache.get(cacheKey);
  if (cached) return cached;
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(0.5, 0.5);

  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, w, h);

  // Soft facial shading around center u = 0.5 (x = 128)
  const cx = 128;
  const cy = 66;
  const blush = ctx.createRadialGradient(cx - 18, cy + 8, 2, cx - 18, cy + 8, 16);
  blush.addColorStop(0, 'rgba(220, 100, 100, 0.22)');
  blush.addColorStop(1, 'rgba(220, 100, 100, 0)');
  ctx.fillStyle = blush;
  ctx.fillRect(90, 50, 40, 40);

  const blushR = ctx.createRadialGradient(cx + 18, cy + 8, 2, cx + 18, cy + 8, 16);
  blushR.addColorStop(0, 'rgba(220, 100, 100, 0.22)');
  blushR.addColorStop(1, 'rgba(220, 100, 100, 0)');
  ctx.fillStyle = blushR;
  ctx.fillRect(126, 50, 40, 40);

  // Eyes (left & right around cx)
  const irisColors = ['#3b5f8a', '#4a6e3e', '#593b25', '#2c4257'];
  const irisCol = irisColors[seedIdx % irisColors.length];
  for (const offset of [-13, 13]) {
    const ex = cx + offset;
    const ey = cy - 6;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 6, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = irisCol;
    ctx.beginPath();
    ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(ex, ey, 1.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex + 1.2, ey - 1.2, 0.9, 0, Math.PI * 2);
    ctx.fill();

    // Eyebrow
    ctx.strokeStyle = '#2b1e16';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ex - 6, ey - 8);
    ctx.quadraticCurveTo(ex, ey - 10, ex + 6, ey - 8);
    ctx.stroke();
  }

  // Subtle nose bridge shadow
  ctx.strokeStyle = 'rgba(90, 45, 30, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 3);
  ctx.lineTo(cx + 2, cy + 6);
  ctx.lineTo(cx - 2, cy + 7);
  ctx.stroke();

  // Warm smile
  ctx.strokeStyle = '#7c3f38';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy + 12, 9, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  faceTextureCache.set(cacheKey, tex);
  return tex;
}

function createVisorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const cached = visorTextureCache.get(maxAnisotropy);
  if (cached) return cached;
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#fcd34d');
  grad.addColorStop(0.4, '#f59e0b');
  grad.addColorStop(0.75, '#b45309');
  grad.addColorStop(1, '#78350f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Specular visor glint & subtle HUD horizon line
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath();
  ctx.ellipse(42, 34, 28, 10, -0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(16, 66);
  ctx.lineTo(112, 66);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  visorTextureCache.set(maxAnisotropy, tex);
  return tex;
}

function createPackTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const cached = packTextureCache.get(maxAnisotropy);
  if (cached) return cached;
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, w, h);

  // Oxygen tank seams & metallic vent louver
  ctx.fillStyle = '#334155';
  ctx.fillRect(14, 14, 42, 100);
  ctx.fillRect(72, 14, 42, 100);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 42, 100);
  ctx.strokeRect(72, 14, 42, 100);

  // Vent slats
  ctx.fillStyle = '#1e293b';
  for (let y = 32; y < 96; y += 12) {
    ctx.fillRect(22, y, 26, 4);
    ctx.fillRect(80, y, 26, 4);
  }
  // Status LEDs
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(58, 20, 12, 6);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(58, 32, 12, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  packTextureCache.set(maxAnisotropy, tex);
  return tex;
}

function createSkyPalette(planet: PlanetData, star: StarData): {
  zenith: THREE.Color;
  horizon: THREE.Color;
  fog: THREE.Color;
  scatterTint: THREE.Color;
  atmosphereDensity: number;
  sunIntensity: number;
  needsEvaSuit: boolean;
} {
  const s = planet.surfaceStyle;
  if (s === 'earth') {
    return {
      zenith: new THREE.Color('#0c2b5c'),
      horizon: new THREE.Color('#95c8ee'),
      fog: new THREE.Color('#95c8ee'),
      scatterTint: new THREE.Color('#ffdcb0'),
      atmosphereDensity: 1.0,
      sunIntensity: 2.45,
      needsEvaSuit: false,
    };
  }
  if (s === 'temperate' || s === 'ocean') {
    const tint = new THREE.Color(planet.atmosphereColor ?? '#6ac0cf');
    const horizon = tint.clone().lerp(new THREE.Color(star.surfaceColor), 0.22);
    return {
      zenith: tint.clone().multiplyScalar(0.2),
      horizon,
      fog: horizon.clone(),
      scatterTint: new THREE.Color('#ffe2be'),
      atmosphereDensity: 0.92,
      sunIntensity: 2.15,
      needsEvaSuit: false,
    };
  }
  if (s === 'mars') {
    return {
      zenith: new THREE.Color('#3b1b13'),
      horizon: new THREE.Color('#cf7b50'),
      fog: new THREE.Color('#cf7b50'),
      scatterTint: new THREE.Color('#9cc4df'), // Cool blue Martian sunset aureole in dusty butterscotch sky
      atmosphereDensity: 0.52,
      sunIntensity: 2.05,
      needsEvaSuit: true,
    };
  }
  if (s === 'venus') {
    return {
      zenith: new THREE.Color('#5c3c14'),
      horizon: new THREE.Color('#dfaa52'),
      fog: new THREE.Color('#dfaa52'),
      scatterTint: new THREE.Color('#ffdf9e'),
      atmosphereDensity: 1.0,
      sunIntensity: 1.9,
      needsEvaSuit: true,
    };
  }
  if (s === 'lava') {
    return {
      zenith: new THREE.Color('#140708'),
      horizon: new THREE.Color('#7a2614'),
      fog: new THREE.Color('#7a2614'),
      scatterTint: new THREE.Color('#ff7b3b'),
      atmosphereDensity: 0.45,
      sunIntensity: 2.0,
      needsEvaSuit: true,
    };
  }
  if (s === 'ice') {
    return {
      zenith: new THREE.Color('#091528'),
      horizon: new THREE.Color('#6490b8'),
      fog: new THREE.Color('#6490b8'),
      scatterTint: new THREE.Color('#c8ecff'),
      atmosphereDensity: 0.65,
      sunIntensity: 1.9,
      needsEvaSuit: true,
    };
  }
  if (s === 'jupiter' || s === 'saturn' || s === 'uranus' || s === 'neptune' || s === 'subneptune') {
    const base = new THREE.Color(planet.swatchColor);
    const horizon = base.clone().multiplyScalar(0.84);
    return {
      zenith: base.clone().multiplyScalar(0.18),
      horizon,
      fog: horizon.clone(),
      scatterTint: new THREE.Color(star.lightColor).lerp(horizon, 0.35),
      atmosphereDensity: 0.95,
      sunIntensity: 1.95,
      needsEvaSuit: true,
    };
  }
  // Airless rocky bodies (Mercury, Dick Planet, rocky exoplanets)
  return {
    zenith: new THREE.Color('#020408'),
    horizon: new THREE.Color('#0c101b'),
    fog: new THREE.Color('#0c101b'),
    scatterTint: new THREE.Color('#ffd8aa'),
    atmosphereDensity: 0.0,
    sunIntensity: 2.35,
    needsEvaSuit: true,
  };
}

const NAMES = [
  'Dr. Elena Vance',
  'Marcus Chen',
  'Amina Al-Mansoor',
  'Soren Lindqvist',
  'Priya Nair',
  'Mateo Alvarez',
  'Kira Takahashi',
  'Julian Brooks',
  'Nadia Okafor',
  'Liam Gallagher',
  'Hana Novak',
  'Tariq Haddad',
  'Clara Moreau',
  'Devon Park',
  'Zoe Papadopoulos',
  'Owen Sterling',
  'Yuki Sato',
  'Freya Holm',
];

const ROLES = [
  'Exo-Geologist',
  'Colony Architect',
  'Orbital Cartographer',
  'Hydroponics Lead',
  'Atmospheric Physicist',
  'Field Surveyor',
  'Telemetry Engineer',
  'Astrobiologist',
  'Habitat Specialist',
  'Solar Array Tech',
];

function buildColonistQuote(planet: PlanetData, star: StarData, idx: number): string {
  const tempC = Math.round(planet.equilibriumTempK - 273.15);
  const g = planet.surfaceGravityG.toFixed(2);
  if (planet.surfaceStyle === 'earth' || planet.surfaceStyle === 'temperate') {
    const cityQuotes = [
      `Wait until sunset—every skyscraper window and streetlamp across downtown lights up the valley!`,
      `I love walking past Central Spire after work and watching the Moon climb over the alpine ridge.`,
      `Fast-forward the clock if you want to catch the night skyline and clear stars above the city!`,
      `Gravity is a crisp ${g}g today, and the cruisers on 5th Avenue are running right on schedule.`,
      `Have you seen the lakefront beyond the eastern blocks? Deer and falcons still roam the foothills.`,
      `Keep an eye on the orbital sky—we got a clear forecast from ${star.name.split(' (')[0]} all week.`,
      `Tower 3's skybridge has the best sunrise view in the whole metropolis.`,
      `If you ever spot an eclipse or anything crazy in orbit, you can see it right from the street!`,
      `No drones buzzing overhead anymore—just open skies, clean parks, and city lights.`,
      `Ambient temperature is ${tempC}°C downtown. Perfect weather to explore the avenues and hills.`,
    ];
    return cityQuotes[idx % cityQuotes.length];
  }
  const templates = [
    `Welcome to ${planet.name}! Surface gravity reads ${g}g under ${star.name.split(' (')[0]}'s light.`,
    `Ambient sensors read ${tempC}°C outside—our thermal regulators are holding steady.`,
    `We're mapping the local ridge strata. Each orbit takes ${planet.orbitalPeriodDays.toFixed(1)} Earth days here.`,
    `Look up—the sky horizon over ${planet.name} shifts dramatically from sunrise to midnight.`,
    `Our settlement monitors ${planet.atmosphereSummary.toLowerCase()} around the clock.`,
  ];
  return templates[idx % templates.length];
}

export class SurfaceWorldEngine {
  private container: HTMLElement;
  private planet: PlanetData;
  private star: StarData;
  private callbacks: SurfaceWorldCallbacks;
  private isSoftwareGl: boolean;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private skyScene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private skyCamera!: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private envTexture: THREE.Texture | null = null;
  private disposables: { dispose: () => void }[] = [];

  private people: AnimatedPerson[] = [];
  private personProxies: THREE.Object3D[] = [];
  private radarMeshes: THREE.Object3D[] = [];
  private staticColliders: SurfaceCylinderCollider[] = [];
  private staticBoxColliders: SurfaceBoxCollider[] = [];
  private personColliders: SurfaceCylinderCollider[] = [];
  private chunkManager: SurfaceChunkManager | null = null;
  private infiniteFluidMesh: THREE.Mesh | null = null;
  private lastLifeStreamMs = 0;
  private collisionResult: SurfaceCollisionResult = { collided: false, supportY: -Infinity };
  private currentSupportY = -Infinity;
  private lastDatasetPushMs = 0;
  private seedOffset = 0;
  private isGasGiant = false;

  private weaponFx!: SurfaceWeaponFx;
  private weaponViewmodel!: FirstPersonWeaponViewmodel;
  private prevVmYaw = 0;
  private prevVmPitch = -0.04;
  private activeCategory: SurfaceWeaponCategoryId = 'guns';
  private activeWeapon: SurfaceWeaponId = 'none';
  private arsenalMode: 'ground' | 'cosmic' = 'ground';
  private activeCosmicCategory: OrbitalWeaponCategoryId = 'energy';
  private activeCosmicWeapon: OrbitalWeaponId | null = null;
  private plazaRingMesh: THREE.Mesh | null = null;
  private nearbyColliderScratch: SurfaceCylinderCollider[] = [];
  private destructibles: DestructibleStructure[] = [];
  private initialColliderSnapshots: { radius: number; topY: number }[] = [];
  private initialBoxColliderSnapshots: { halfW: number; halfD: number; topY: number }[] = [];
  private domeInstMeshes: {
    shadows: THREE.InstancedMesh;
    plinths: THREE.InstancedMesh;
    cores: THREE.InstancedMesh;
    domes: THREE.InstancedMesh;
    ribs: THREE.InstancedMesh;
    airlocks: THREE.InstancedMesh;
    doors: THREE.InstancedMesh;
    masts: THREE.InstancedMesh;
  } | null = null;
  private domeInitMatrices = new Map<THREE.InstancedMesh, THREE.Matrix4[]>();
  private domeDishMounts: THREE.Group[] = [];
  private alienSiteRigs: AlienSiteRig[] = [];
  private alienSiteInitPos: { y: number; rotY: number }[] = [];
  private collapsingBuildings: {
    rig: AlienSiteRig;
    initY: number;
    initRotY: number;
    x: number;
    z: number;
    height: number;
    tiltDirX: number;
    tiltDirZ: number;
    age: number;
    duration: number;
    maxTilt: number;
    dustAccum: number;
  }[] = [];
  private rubbleMeshes: THREE.Mesh[] = [];
  private rubbleGeo: THREE.DodecahedronGeometry | null = null;
  private rubbleMat: THREE.MeshStandardMaterial | null = null;
  private streetProps: {
    kind: 'barrel' | 'hydrant';
    mesh: THREE.Group;
    x: number;
    y: number;
    z: number;
    detonated: boolean;
  }[] = [];
  private drivingVehicleIdx = -1;
  private drivingState: DrivingVehicleState | null = null;
  private driveLookYawOffset = 0;
  private lastVehicleHudPushMs = 0;
  private drivableCandidatesScratch: DrivableCandidate[] = [];
  private floatingIslands: THREE.Group[] = [];
  private speechBubbleMats: THREE.SpriteMaterial[] = [];
  private beaconGroup: THREE.Group | null = null;
  private propInstMeshes: THREE.InstancedMesh[] = [];
  private propInitMatrices: THREE.Matrix4[][] = [];
  private repulsorCharging = false;
  private repulsorChargeSec = 0;
  private repulsorChargeUseCursor = false;
  private lastReportedRepulsorCharge = 0;
  private lastFlameSfxMs = 0;
  private panicStatesScratch: ColonistCombatState[] = [];
  private panicPosScratch: { x: number; z: number }[] = [];
  private grappleAnchor = new THREE.Vector3();
  private grappleRemainingSec = 0;
  private grappleVisualTimer = 0;
  private grappleTargetNpcIdx = -1;
  private arcStartScratch = new THREE.Vector3();
  private arcEndScratch = new THREE.Vector3();
  private isMouseFiring = false;
  private isButtonFiring = false;
  private isKeyFiring = false;
  private aimPointerNdc = new THREE.Vector2(0, 0);
  private lastFireMs = 0;
  private shotsFiredTotal = 0;
  private cameraTrauma = 0;
  private elapsedTime = 0;
  private bumpsTotal = 0;
  private ragdollsTotal = 0;
  private playerSpeedVx = 0;
  private playerSpeedVz = 0;

  // Player first-person exploration state (1-finger look, 2-finger drag move!)
  private playerPos = new THREE.Vector3(0, EYE_HEIGHT, 16);
  private playerVel = new THREE.Vector3();
  private verticalVel = 0;
  private isGrounded = true;
  private yaw = 0;
  private pitch = -0.04;
  private targetYaw = 0;
  private targetPitch = -0.04;
  private walkBobPhase = 0;
  private footstepDist = 0;

  // GUI Thumb D-Pad continuous movement input (-1..1)
  private padForward = 0;
  private padRight = 0;

  // Optional Dick Planet monument summit plume
  private summitPlume: {
    mesh: THREE.InstancedMesh;
    origin: THREE.Vector3;
    velocities: Float32Array;
    positions: Float32Array;
    ages: Float32Array;
    lifetimes: Float32Array;
    count: number;
    dummy: THREE.Object3D;
  } | null = null;

  private skyUniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uScatterTint: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uAtmosphereDensity: { value: number };
    uTime: { value: number };
  } | null = null;
  private skyBaseZenith = new THREE.Color('#0c285e');
  private skyBaseHorizon = new THREE.Color('#70b4eb');
  private skyBaseFog = new THREE.Color('#5a98d4');
  private skyBaseScatter = new THREE.Color('#ffe0a8');
  private baseSunIntensity = 2.2;
  private keyLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private skyKeyLight: THREE.DirectionalLight | null = null;
  private skyHemiLight: THREE.HemisphereLight | null = null;
  private sunMesh: THREE.Mesh | null = null;
  private coronaSprite: THREE.Sprite | null = null;
  private skyStarUniforms: { uOpacity: { value: number } } | null = null;
  private skyAuroraUniforms: { uTime: { value: number }; uOpacity: { value: number } } | null = null;
  private skyMoonEntries: {
    id: string;
    moon: NonNullable<PlanetData['moons']>[number];
    obj: THREE.Object3D;
    baseScale: number;
    phaseUniforms?: {
      uSunDir: { value: THREE.Vector3 };
      uSkyColor: { value: THREE.Color };
      uDayFactor: { value: number };
    };
  }[] = [];
  private orbitalPhenomena: SurfaceOrbitalPhenomenaRenderer | null = null;
  private lastOrbitalSnap: SurfaceOrbitalLiveSnapshot | null = null;
  private lastOrbitalFrostLevel = 0;
  private lastOrbitalGreyGoo = 0;
  private lastOrbitalScorchLevel = 0;
  private lastOrbitalShieldRatio = 0;
  private lastOrbitalBlackHolePull = 0;
  private lastOrbitalStormStrikeMs = 0;
  private hasLiquidOcean = false;
  private earthLampProps: EarthStreetPropRig[] = [];
  private surfaceShieldDome: THREE.Mesh | null = null;
  private surfaceShieldMat: THREE.ShaderMaterial | null = null;
  private surfaceShieldRipple = 0;
  private abyssFallSec = 0;
  private surfaceEffects: SurfacePlanetaryEffectsState = createSurfacePlanetaryEffectsState();
  private surfaceEffectUniforms = {
    uSurfTime: { value: 0 },
    uSurfNoise: { value: getSharedNoiseLutTexture() },
    uCryo0: { value: new THREE.Vector4() },
    uCryo1: { value: new THREE.Vector4() },
    uCryo2: { value: new THREE.Vector4() },
    uCryo3: { value: new THREE.Vector4() },
    uCryoGlobal: { value: 0 },
    uGoo0: { value: new THREE.Vector4() },
    uGoo1: { value: new THREE.Vector4() },
    uGoo2: { value: new THREE.Vector4() },
    uGoo3: { value: new THREE.Vector4() },
    uGooGlobal: { value: 0 },
    uHeat0: { value: new THREE.Vector4() },
    uHeat1: { value: new THREE.Vector4() },
    uHeat2: { value: new THREE.Vector4() },
    uHeat3: { value: new THREE.Vector4() },
    uHeatGlobal: { value: 0 },
    uHole0: { value: new THREE.Vector4() },
    uHole1: { value: new THREE.Vector4() },
    uHole2: { value: new THREE.Vector4() },
    uHole3: { value: new THREE.Vector4() },
    uHole4: { value: new THREE.Vector4() },
    uHole5: { value: new THREE.Vector4() },
  };
  private surfaceModelKit: ReturnType<typeof createSharedOrbitalModelKit> | null = null;
  private boreHoleMeshes = new Map<number, THREE.Group>();
  private plungingMoonVisuals = new Map<number, { group: THREE.Group; moonMesh: THREE.Mesh; coneMesh: THREE.Mesh }>();
  private nanoSwarmMesh: THREE.InstancedMesh | null = null;
  private nanoSwarmDummy = new THREE.Object3D();
  private nanoCorrosionAccum = 0;
  private nightGlowHandles: NightGlowHandle[] = [];
  private fluidUniforms: { uTime: { value: number } } | null = null;
  private skyPulsarGroup: THREE.Group | null = null;
  private skyQuasarUpdate: ((elapsedSec: number) => void) | null = null;
  private orbitalBridge: SurfaceOrbitalLiveBridge | null = null;
  private timeOptions = { isPlaying: true, timeScaleDaysPerSec: 12 };
  private startSimDays = 0;
  private localSimDays = 0;
  private lastOrbitalImpactSeq = 0;
  private planetDestroyed = false;
  private planetDestroyedCause = '';
  private lastTimeHudPushMs = 0;
  private arrival: SurfaceArrivalState | null = null;
  private ecosystemProfile: BiomeEcosystemProfile;
  private alienEntities: {
    state: AlienCreatureState;
    rig: AlienMeshRig;
    glbRig?: ClonedRiggedGlb | null;
  }[] = [];
  private roverEntities: {
    state: ColonyRoverState;
    rig: ColonyRoverMeshRig;
    traffic?: EarthTrafficLoopSpec;
  }[] = [];
  private guardFireCooldowns: number[] = [];
  private colonyAlertSec = 0;
  private lastThreatX = 0;
  private lastThreatZ = 0;
  private playerSurvival = createPlayerSurvivalState(100);
  private lastSurvivalPushMs = 0;
  private sniperScoped = false;
  private sniperScopeOpenedOnDown = false;
  private sniperZoomLevel = 4;
  private currentCameraFov = 60;
  private cameraFovVel = 0;
  private lastScopePushMs = 0;
  private frozenOceanLevel = -Infinity;
  private landingDropSec = 0.65;
  private jetpackState = createJetpackState();
  private jetpackBtnHeld = false;
  private jetpackFlameAccum = 0;
  private jetpackSfxMs = 0;
  private lastReportedJetpackFuel = 1;
  private lastReportedJetpackActive = false;
  private airborneSec = 0;
  private atmoParticles: THREE.Points | null = null;
  private atmoPositions: Float32Array | null = null;
  private atmoVelocities: Float32Array | null = null;
  private atmoCount = 0;

  private pressedKeys = new Set<string>();
  private activePointers = new Map<number, { x: number; y: number }>();
  private mouseButtons: SurfaceMouseButtonState = createSurfaceMouseButtonState();
  private dragMode: 'none' | 'look' | 'move' = 'none';
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastTouchMidX = 0;
  private lastTouchMidY = 0;
  private lastPinchDist = 0;
  private touchHadMulti = false;

  private lastFrameMs = 0;
  private frameId = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    planet: PlanetData,
    star: StarData,
    callbacks: SurfaceWorldCallbacks,
    arrival?: SurfaceArrivalState | null,
    initialTimeOptions?: { isPlaying: boolean; timeScaleDaysPerSec: number },
    orbitalBridge?: SurfaceOrbitalLiveBridge | null
  ) {
    this.container = container;
    this.planet = planet;
    this.star = star;
    this.callbacks = callbacks;
    this.arrival = arrival ?? null;
    this.orbitalBridge = orbitalBridge ?? null;
    if (initialTimeOptions) {
      this.timeOptions = { ...initialTimeOptions };
    }
    this.startSimDays = this.orbitalBridge?.getSimDays() ?? 0;
    this.localSimDays = this.startSimDays;
    this.isSoftwareGl = false;
    this.seedOffset = (hashString(planet.id) % 1000) * 0.13;
    this.ecosystemProfile = getBiomeEcosystemProfile(
      planet.surfaceStyle,
      planet.shapeVariant
    );
    this.isGasGiant = this.ecosystemProfile.isSkyPlatformWorld;

    if (
      this.arrival?.frozenOcean &&
      (planet.surfaceStyle === 'earth' || planet.surfaceStyle === 'ocean' || planet.surfaceStyle === 'uranus')
    ) {
      this.frozenOceanLevel = -1.65;
    }

    this.initScene();
    this.buildWorld();
    this.bindEvents();

    void this.warmAndStart();
  }

  public setTimeOptions(isPlaying: boolean, timeScaleDaysPerSec: number): void {
    this.timeOptions.isPlaying = isPlaying;
    this.timeOptions.timeScaleDaysPerSec = timeScaleDaysPerSec;
  }

  private async warmAndStart(): Promise<void> {
    if (this.disposed || !this.renderer) return;
    if (!this.isSoftwareGl && typeof this.renderer.compileAsync === 'function') {
      try {
        await this.renderer.compileAsync(this.skyScene, this.skyCamera);
        await this.renderer.compileAsync(this.scene, this.camera);
      } catch {
        if (this.disposed) return;
        this.renderer.compile(this.skyScene, this.skyCamera);
        this.renderer.compile(this.scene, this.camera);
      }
    }
    if (this.disposed || !this.renderer) return;

    const startGround = this.groundHeightAt(0, 18);
    this.playerPos.set(0, startGround + EYE_HEIGHT + 7.2, 18);
    this.camera.position.copy(this.playerPos);
    this.landingDropSec = 0.65;

    beginRendererFrame();
    this.renderFrame();

    this.callbacks.onSurfaceReady?.();
    this.callbacks.onJetpackFuelChange?.(this.jetpackState.fuel, false);
    this.emitPlayerSurvival(true);
    this.lastFrameMs = performance.now();
    this.tick();
  }

  private getWalkMaxRadius(): number {
    return this.isGasGiant ? 108 : 285;
  }

  private baseGroundHeightAt(x: number, z: number): number {
    if (this.isGasGiant) {
      return 0;
    }
    return sampleInfiniteTerrainHeight(
      x,
      z,
      this.ecosystemProfile.terrainStyle,
      this.seedOffset
    );
  }

  private groundHeightAt(x: number, z: number): number {
    if (this.isGasGiant) {
      return 0;
    }
    if (sampleBoreHoleAt(this.surfaceEffects, x, z)) {
      return -460;
    }
    let h = this.chunkManager
      ? this.chunkManager.sampleGroundHeightAt(x, z)
      : this.baseGroundHeightAt(x, z);
    if (this.hasLiquidOcean && h < -1.61 && isWaterFrozenAt(this.surfaceEffects, x, z)) {
      h = -1.61;
    }
    return h < this.frozenOceanLevel ? this.frozenOceanLevel : h;
  }

  private initScene(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    const attached = attachRenderer(this.container, {
      mode: 'Surface',
      shadows: true,
      exposure: 1.08,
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
    this.renderer.domElement.style.cursor = 'grab';

    const sky = createSkyPalette(this.planet, this.star);
    const isRemnant = Boolean(this.arrival?.starIsRemnant);
    const ashHaze = this.arrival?.ashHaze ?? 0;
    const eclipseDim = 1 - (this.arrival?.eclipseFactor ?? 0) * 0.65;

    if (isRemnant) {
      sky.zenith.set('#030816');
      sky.horizon.set('#143456');
      sky.fog.set('#0e253f');
      sky.scatterTint.set('#60a5fa');
      sky.sunIntensity = Math.max(0.85, sky.sunIntensity * 0.62);
    } else if (ashHaze > 0.08) {
      const ashCol = new THREE.Color('#3b231a');
      sky.horizon.lerp(ashCol, ashHaze * 0.55);
      sky.fog.lerp(ashCol, ashHaze * 0.62);
      sky.scatterTint.lerp(new THREE.Color('#f97316'), ashHaze * 0.45);
    }

    this.scene = new THREE.Scene();
    this.scene.background = null;
    this.scene.fog = new THREE.FogExp2(sky.fog.getHex(), 0.00058 + ashHaze * 0.0014);

    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = isRemnant ? 0.34 : 0.52 * eclipseDim;

    this.skyScene = new THREE.Scene();
    this.skyScene.environment = this.envTexture;
    this.skyScene.environmentIntensity = isRemnant ? 0.34 : 0.52 * eclipseDim;

    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 3400);
    this.skyCamera = new THREE.PerspectiveCamera(60, width / height, 1.0, 3800);
    const startY = this.groundHeightAt(0, 18) + EYE_HEIGHT;
    this.playerPos.set(0, startY, 18);
    this.camera.position.copy(this.playerPos);
    this.yaw = 0;
    this.targetYaw = 0;
    this.pitch = -0.04;
    this.targetPitch = -0.04;

    this.skyBaseZenith.copy(sky.zenith);
    this.skyBaseHorizon.copy(sky.horizon);
    this.skyBaseFog.copy(sky.fog);
    this.skyBaseScatter.copy(sky.scatterTint);
    this.baseSunIntensity = sky.sunIntensity;

    const keyLight = new THREE.DirectionalLight(
      new THREE.Color(isRemnant ? '#7dd3fc' : this.star.lightColor),
      sky.sunIntensity * eclipseDim
    );
    keyLight.position.set(110, 96, -125).normalize().multiplyScalar(68);
    keyLight.castShadow = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      const d = 56;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 160;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    this.keyLight = keyLight;
    this.scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(
      sky.horizon.getHex(),
      new THREE.Color(this.planet.palette[1]).getHex(),
      0.72
    );
    this.hemiLight = hemiLight;
    this.scene.add(hemiLight);

    const skyKeyLight = new THREE.DirectionalLight(
      new THREE.Color(isRemnant ? '#7dd3fc' : this.star.lightColor),
      sky.sunIntensity * eclipseDim
    );
    skyKeyLight.position.set(110, 96, -125).normalize().multiplyScalar(220);
    this.skyKeyLight = skyKeyLight;
    this.skyScene.add(skyKeyLight);

    const skyHemiLight = new THREE.HemisphereLight(
      sky.horizon.getHex(),
      new THREE.Color(this.planet.palette[1]).getHex(),
      0.56
    );
    this.skyHemiLight = skyHemiLight;
    this.skyScene.add(skyHemiLight);

    this.raycaster.layers.set(1);
    this.weaponFx = new SurfaceWeaponFx(this.scene);
    this.weaponViewmodel = new FirstPersonWeaponViewmodel('surface', width / height, this.envTexture);
    this.container.dataset.weaponViewmodel = 'none';
    this.callbacks.onWebGLStatusChange?.('ready');
  }

  private buildWorld(): void {
    const rand = mulberry32(hashString(this.planet.id + ':world'));
    const sky = createSkyPalette(this.planet, this.star);
    const isRemnant = Boolean(this.arrival?.starIsRemnant);
    const ashHaze = this.arrival?.ashHaze ?? 0;
    if (isRemnant) {
      sky.zenith.set('#030816');
      sky.horizon.set('#143456');
      sky.fog.set('#0e253f');
      sky.scatterTint.set('#60a5fa');
    } else if (ashHaze > 0.08) {
      const ashCol = new THREE.Color('#3b231a');
      sky.horizon.lerp(ashCol, ashHaze * 0.55);
      sky.fog.lerp(ashCol, ashHaze * 0.62);
      sky.scatterTint.lerp(new THREE.Color('#f97316'), ashHaze * 0.45);
    }
    const maxAnisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    const shadowTex = createContactShadowTexture();
    this.disposables.push(shadowTex);

    this.buildSkyAndCelestials(sky);
    this.buildTerrainAndPlaza(maxAnisotropy);
    this.buildSettlementStructures(shadowTex);
    this.buildEnvironmentProps(rand);

    this.initialColliderSnapshots = this.staticColliders.map((c) => ({
      radius: c.radius,
      topY: c.topY,
    }));
    this.initialBoxColliderSnapshots = this.staticBoxColliders.map((b) => ({
      halfW: b.halfW,
      halfD: b.halfD,
      topY: b.topY,
    }));

    this.applyArrivalPersistence();

    this.buildPeople(rand, sky.needsEvaSuit, shadowTex, maxAnisotropy);
    this.guardFireCooldowns = this.people.map((_, idx) => 0.8 + (idx % 4) * 0.3);
    this.buildLivingEcosystem(rand);
    this.buildAtmosphereParticles(rand, sky);

    this.panicStatesScratch = this.people.map((p) => p.combat);
    this.panicPosScratch = this.people.map((p) => ({ x: p.pos.x, z: p.pos.y }));
    this.emitColonyStats();
  }

  private applyArrivalPersistence(): void {
    const arr = this.arrival;
    if (!arr) return;

    if (!this.isGasGiant && this.chunkManager && arr.craters.length > 0) {
      for (let i = 0; i < arr.craters.length; i++) {
        const c = arr.craters[i];
        this.chunkManager.carveCrater(c.x, c.z, c.radius, c.depth, c.scorch);
      }
    }

    if (arr.biodomePreDamage > 0.2 && this.domeInstMeshes) {
      const dm = this.domeInstMeshes;
      let touched = false;
      for (let i = 0; i < this.destructibles.length; i++) {
        const s = this.destructibles[i];
        if (s.kind !== 'biodome') continue;
        const thresh = ((i * 0.37) % 1) * 0.85;
        if (arr.biodomePreDamage < thresh + 0.15) continue;
        touched = true;
        if (arr.biodomePreDamage > thresh + 0.42) {
          s.hp = 0;
          s.glassBroken = true;
          s.destroyed = true;
          for (let k = 0; k < s.colliderIndices.length; k++) {
            const col = this.staticColliders[s.colliderIndices[k]];
            if (col) {
              col.radius = 0;
              col.topY = -999;
            }
          }
          const idx = s.instanceIndex;
          dm.shadows.setMatrixAt(idx, _zeroScaleMat);
          dm.plinths.setMatrixAt(idx, _zeroScaleMat);
          dm.cores.setMatrixAt(idx, _zeroScaleMat);
          dm.domes.setMatrixAt(idx, _zeroScaleMat);
          dm.airlocks.setMatrixAt(idx, _zeroScaleMat);
          dm.doors.setMatrixAt(idx, _zeroScaleMat);
          dm.masts.setMatrixAt(idx, _zeroScaleMat);
          for (let r = 0; r < 3; r++) dm.ribs.setMatrixAt(idx * 3 + r, _zeroScaleMat);
          if (this.domeDishMounts[idx]) this.domeDishMounts[idx].visible = false;
        } else {
          s.hp = s.maxHp * 0.4;
          s.glassBroken = true;
          dm.domes.setMatrixAt(s.instanceIndex, _zeroScaleMat);
        }
      }
      if (touched) {
        dm.shadows.instanceMatrix.needsUpdate = true;
        dm.plinths.instanceMatrix.needsUpdate = true;
        dm.cores.instanceMatrix.needsUpdate = true;
        dm.domes.instanceMatrix.needsUpdate = true;
        dm.airlocks.instanceMatrix.needsUpdate = true;
        dm.doors.instanceMatrix.needsUpdate = true;
        dm.masts.instanceMatrix.needsUpdate = true;
        dm.ribs.instanceMatrix.needsUpdate = true;
      }
    } else if (arr.biodomePreDamage > 0.2 && this.alienSiteRigs.length > 0) {
      for (let i = 0; i < this.destructibles.length; i++) {
        const s = this.destructibles[i];
        if (s.kind !== 'biodome') continue;
        const rig = this.alienSiteRigs[s.instanceIndex];
        if (!rig) continue;
        const thresh = ((i * 0.37) % 1) * 0.85;
        if (arr.biodomePreDamage < thresh + 0.15) continue;
        if (arr.biodomePreDamage > thresh + 0.42) {
          s.hp = 0;
          s.glassBroken = true;
          s.destroyed = true;
          for (let k = 0; k < s.colliderIndices.length; k++) {
            const col = this.staticColliders[s.colliderIndices[k]];
            if (col) {
              col.radius = 0;
              col.topY = -999;
            }
          }
          if (s.boxColliderIndices) {
            for (let k = 0; k < s.boxColliderIndices.length; k++) {
              const box = this.staticBoxColliders[s.boxColliderIndices[k]];
              if (box) {
                box.halfW = 0;
                box.halfD = 0;
                box.topY = -999;
              }
            }
          }
          rig.group.visible = false;
        } else {
          s.hp = s.maxHp * 0.4;
          s.glassBroken = true;
          if (rig.canopyMesh) rig.canopyMesh.visible = false;
        }
      }
    }
  }

  private buildSkyAndCelestials(sky: ReturnType<typeof createSkyPalette>): void {
    const sunPos = new THREE.Vector3(360, 310, -410).normalize().multiplyScalar(1800);
    const sunDir = sunPos.clone().normalize();

    const skyGeo = new THREE.SphereGeometry(2400, 32, 24);
    const skyUniforms = {
      uZenith: { value: sky.zenith },
      uHorizon: { value: sky.horizon },
      uScatterTint: { value: sky.scatterTint },
      uSunDir: { value: sunDir },
      uAtmosphereDensity: { value: sky.atmosphereDensity },
      uTime: { value: 0 },
    };
    this.skyUniforms = skyUniforms;

    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uScatterTint;
        uniform vec3 uSunDir;
        uniform float uAtmosphereDensity;
        uniform float uTime;
        varying vec3 vDir;

        float skyHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float skyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
            mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y, 0.0, 1.0);
          float mu = max(dot(dir, normalize(uSunDir)), 0.0);

          // Rayleigh vertical falloff + horizon atmospheric limb glow
          vec3 col = mix(uHorizon, uZenith, pow(h, 0.48));
          float horizonBand = exp(-h * 7.5) * uAtmosphereDensity;
          col += uScatterTint * horizonBand * 0.14;

          // Mie forward scattering solar aureole (tight glare + wide atmospheric haze)
          float mieWide = pow(mu, 10.0) * (0.14 + 0.24 * uAtmosphereDensity);
          float mieTight = pow(mu, 96.0) * (0.28 + 0.42 * uAtmosphereDensity);
          col += uScatterTint * (mieWide + mieTight);

          // Subtle high-altitude wispy cirrus streaks on atmospheric worlds
          if (uAtmosphereDensity > 0.35 && dir.y > 0.04) {
            vec2 uv = dir.xz / (dir.y + 0.26);
            uv += vec2(uTime * 0.0045, uTime * 0.002);
            float n1 = skyNoise(uv * 1.8);
            float n2 = skyNoise(uv * 3.9 + vec2(n1 * 0.65, -uTime * 0.0025));
            float cirrus = smoothstep(0.56, 0.86, n1 * 0.6 + n2 * 0.4);
            float altFade = smoothstep(0.04, 0.22, dir.y) * smoothstep(0.92, 0.35, dir.y);
            vec3 cloudTint = mix(uHorizon * 1.12, uScatterTint * 1.25, pow(mu, 4.0) * 0.65);
            col = mix(col, cloudTint, cirrus * altFade * 0.28 * uAtmosphereDensity);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.renderOrder = -10;
    this.skyScene.add(skyMesh);
    this.disposables.push(skyGeo, skyMat);

    const starCount = 540;
    const pos = new Float32Array(starCount * 3);
    const sizes = new Float32Array(starCount);
    const tints = new Float32Array(starCount * 3);
    const r = mulberry32(hashString(this.planet.id + ':skystars'));
    const palette = [
      new THREE.Color('#dbeafe'),
      new THREE.Color('#f8fafc'),
      new THREE.Color('#fef3c7'),
      new THREE.Color('#fed7aa'),
    ];
    for (let i = 0; i < starCount; i++) {
      const theta = r() * Math.PI * 2;
      const phi = Math.acos(0.05 + r() * 0.95);
      const rad = 2200;
      pos[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = rad * Math.cos(phi);
      pos[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
      sizes[i] = 1.6 + Math.pow(r(), 2.3) * 4.0;
      const c = palette[Math.floor(r() * palette.length)];
      tints[i * 3] = c.r;
      tints[i * 3 + 1] = c.g;
      tints[i * 3 + 2] = c.b;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    sGeo.setAttribute('aColor', new THREE.BufferAttribute(tints, 3));
    const baseOpacity =
      this.planet.surfaceStyle === 'rocky' ||
      this.planet.surfaceStyle === 'mercury' ||
      this.planet.shapeVariant === 'phallic'
        ? 0.92
        : 0.16;
    const sUniforms = {
      uOpacity: { value: baseOpacity },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
    };
    this.skyStarUniforms = sUniforms;
    const sMat = new THREE.ShaderMaterial({
      uniforms: sUniforms,
      vertexShader: `
        attribute float aSize;
        attribute vec3 aColor;
        uniform float uPixelRatio;
        varying vec3 vColor;
        void main() {
          vColor = aColor;
          gl_PointSize = clamp(aSize * uPixelRatio, 1.5, 8.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
          if (d > 1.0) discard;
          float a = exp(-d * d * 4.5) * uOpacity;
          gl_FragColor = vec4(vColor, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    const skyStars = new THREE.Points(sGeo, sMat);
    skyStars.renderOrder = -9;
    this.skyScene.add(skyStars);
    this.disposables.push(sGeo, sMat);

    if (this.ecosystemProfile.hasAurora) {
      const auroraGeo = new THREE.CylinderGeometry(420, 460, 140, 48, 1, true);
      const auroraUniforms = {
        uTime: { value: 0 },
        uOpacity: { value: 0.42 },
      };
      this.skyAuroraUniforms = auroraUniforms;
      const auroraMat = new THREE.ShaderMaterial({
        uniforms: auroraUniforms,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            float wave = sin(vUv.x * 24.0 + uTime * 0.45) * 0.5 + 0.5;
            float curtain = sin(vUv.x * 54.0 - uTime * 0.72 + wave * 2.2) * 0.5 + 0.5;
            float vert = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
            vec3 col = mix(vec3(0.1, 0.95, 0.62), vec3(0.58, 0.32, 0.98), vUv.y * 0.8 + wave * 0.2);
            gl_FragColor = vec4(col, vert * (0.35 + curtain * 0.65) * uOpacity);
          }
        `,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
      });
      const auroraMesh = new THREE.Mesh(auroraGeo, auroraMat);
      auroraMesh.position.y = 265;
      this.skyScene.add(auroraMesh);
      this.disposables.push(auroraGeo, auroraMat);
    }

    const isRemnant = Boolean(this.arrival?.starIsRemnant);
    const sunRadius = isRemnant
      ? 36.0
      : THREE.MathUtils.clamp(
          (86.0 * this.star.radiusSolar) / Math.max(0.2, Math.sqrt(this.planet.semiMajorAxisAU)),
          38.0,
          195
        );
    const sunGeo = new THREE.SphereGeometry(sunRadius, 24, 24);
    const sunMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(isRemnant ? '#e0f2fe' : this.star.coreColor),
      fog: false,
    });
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    sunMesh.position.copy(sunPos);
    this.sunMesh = sunMesh;
    this.skyScene.add(sunMesh);
    this.disposables.push(sunGeo, sunMat);

    const coronaColor = isRemnant ? '#38bdf8' : this.star.surfaceColor;
    const coronaTex = this.createRadialGlowTexture(coronaColor);
    const coronaMat = new THREE.SpriteMaterial({
      map: coronaTex,
      color: new THREE.Color(coronaColor),
      transparent: true,
      opacity: isRemnant ? 0.88 : 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const coronaSprite = new THREE.Sprite(coronaMat);
    coronaSprite.position.copy(sunPos);
    coronaSprite.scale.setScalar(sunRadius * (isRemnant ? 6.2 : 4.4));
    this.coronaSprite = coronaSprite;
    this.skyScene.add(coronaSprite);
    this.disposables.push(coronaTex, coronaMat);

    const quasar = buildRelativisticQuasarAssembly(26, 520, this.disposables);
    quasar.group.position.copy(sunPos);
    quasar.group.rotation.z = 0.42;
    quasar.group.visible = isRemnant;
    this.skyScene.add(quasar.group);
    this.skyPulsarGroup = quasar.group;
    this.skyQuasarUpdate = quasar.update;

    if (this.planet.rings) {
      const ringGeo = new THREE.RingGeometry(390, 560, 96);
      const ringMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(this.planet.rings.primaryColor),
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
      });
      const ringArch = new THREE.Mesh(ringGeo, ringMat);
      ringArch.position.set(0, -52, -105);
      ringArch.rotation.set(Math.PI * 0.36, 0.22, -0.18);
      this.skyScene.add(ringArch);
      this.disposables.push(ringGeo, ringMat);
    }

    if (this.planet.moons && this.planet.moons.length > 0) {
      const maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
      for (let mi = 0; mi < this.planet.moons.length; mi++) {
        const m = this.planet.moons[mi];
        if (m.shapeVariant === 'vagina') {
          const orbitalRadiusRatio = m.radiusVisual / Math.max(1, this.planet.radiusVisual);
          const skyMoonRadius = orbitalRadiusRatio * VAGINA_SKY_PLANET_SCALE;
          const { group: skyMoonGroup } = buildVaginaMoonAssembly(
            skyMoonRadius,
            maxAniso,
            this.isSoftwareGl,
            false,
            this.disposables,
            384
          );
          skyMoonGroup.position.set(0, 420, -280);
          skyMoonGroup.lookAt(0, 0, 0);
          this.skyScene.add(skyMoonGroup);
          this.skyMoonEntries.push({ id: m.id, moon: m, obj: skyMoonGroup, baseScale: 1.0 });
        } else {
          const mTextures = generatePlanetTextures(
            m.id,
            'rocky',
            [m.color, m.secondaryColor, '#e2e0db'],
            false,
            maxAniso,
            this.isSoftwareGl ? 0.28 : 0.42
          );
          const mRadius = THREE.MathUtils.clamp(m.radiusVisual * 2.25, 16, 36);
          const mGeo = new THREE.SphereGeometry(mRadius, 32, 24);
          const phaseUniforms = {
            uMap: { value: mTextures.albedoMap },
            uNormalMap: { value: mTextures.normalMap },
            uSunDir: { value: sunDir.clone() },
            uTint: { value: new THREE.Color(m.color) },
            uSkyColor: { value: sky.horizon.clone() },
            uDayFactor: { value: 1.0 },
          };
          const mMat = new THREE.ShaderMaterial({
            uniforms: phaseUniforms,
            vertexShader: `
              varying vec2 vUv;
              varying vec3 vWorldNormal;
              void main() {
                vUv = uv;
                vWorldNormal = normalize(mat3(modelMatrix) * normal);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: `
              uniform sampler2D uMap;
              uniform sampler2D uNormalMap;
              uniform vec3 uSunDir;
              uniform vec3 uTint;
              uniform vec3 uSkyColor;
              uniform float uDayFactor;
              varying vec2 vUv;
              varying vec3 vWorldNormal;
              void main() {
                vec3 albedo = texture2D(uMap, vUv).rgb * mix(vec3(1.0), uTint, 0.2);
                vec3 nTex = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
                vec3 N = normalize(vWorldNormal + vec3(nTex.x * 0.24, nTex.y * 0.24, 0.0));
                float ndl = dot(N, normalize(uSunDir));
                float lit = smoothstep(-0.06, 0.22, ndl);
                float direct = pow(max(0.0, ndl), 0.68) * lit;
                vec3 litCol = albedo * (0.08 + 1.48 * direct);
                vec3 darkSide = mix(albedo * 0.085, uSkyColor * 0.85, uDayFactor * 0.88);
                vec3 finalCol = mix(darkSide, litCol + uSkyColor * uDayFactor * 0.14, lit);
                gl_FragColor = vec4(finalCol, 1.0);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
              }
            `,
            fog: false,
          });
          const moonMesh = new THREE.Mesh(mGeo, mMat);
          moonMesh.position.set(-265 + mi * 120, 250, -335);
          this.skyScene.add(moonMesh);
          this.disposables.push(
            mGeo,
            mMat,
            mTextures.albedoMap,
            mTextures.normalMap,
            mTextures.roughnessMap
          );
          this.skyMoonEntries.push({
            id: m.id,
            moon: m,
            obj: moonMesh,
            baseScale: 1.0,
            phaseUniforms,
          });
        }
      }
    }

    this.orbitalPhenomena = new SurfaceOrbitalPhenomenaRenderer(this.skyScene, this.scene);
    const surfShieldGeo = new THREE.SphereGeometry(620, 36, 24);
    this.surfaceShieldMat = createSurfaceInnerShieldMaterial();
    this.surfaceShieldDome = new THREE.Mesh(surfShieldGeo, this.surfaceShieldMat);
    this.surfaceShieldDome.visible = false;
    this.surfaceShieldDome.renderOrder = 36;
    this.surfaceShieldDome.frustumCulled = false;
    this.scene.add(this.surfaceShieldDome);
    this.disposables.push(surfShieldGeo, this.surfaceShieldMat);
  }

  private buildTerrainAndPlaza(maxAnisotropy: number): void {
    if (this.isGasGiant) {
      const cloudSeaGeo = new THREE.PlaneGeometry(3400, 3400);
      cloudSeaGeo.rotateX(-Math.PI / 2);
      const cloudSeaMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(this.planet.palette[0]),
        roughness: 0.92,
        metalness: 0.0,
      });
      const cloudSea = new THREE.Mesh(cloudSeaGeo, cloudSeaMat);
      cloudSea.position.y = -8.5;
      this.scene.add(cloudSea);
      this.infiniteFluidMesh = cloudSea;
      this.disposables.push(cloudSeaGeo, cloudSeaMat);

      const deckMat = new THREE.MeshStandardMaterial({
        color: this.ecosystemProfile.inhabitantSkinHex,
        emissive: this.ecosystemProfile.inhabitantGlowHex,
        emissiveIntensity: 0.14,
        roughness: 0.68,
        metalness: 0.12,
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: this.ecosystemProfile.inhabitantGlowHex,
        emissive: this.ecosystemProfile.inhabitantGlowHex,
        emissiveIntensity: 0.72,
        roughness: 0.3,
        metalness: 0.25,
      });
      const deckGeo = new THREE.CylinderGeometry(58, 42, 3.2, 48);
      const deckMesh = new THREE.Mesh(deckGeo, deckMat);
      deckMesh.position.y = -1.6;
      deckMesh.receiveShadow = !this.isSoftwareGl;
      this.scene.add(deckMesh);

      const rimGeo = new THREE.TorusGeometry(58.2, 0.52, 14, 72);
      rimGeo.rotateX(Math.PI / 2);
      const rimMesh = new THREE.Mesh(rimGeo, trimMat);
      rimMesh.position.y = 0.06;
      this.scene.add(rimMesh);

      const bridgeGeo = new THREE.BoxGeometry(8.5, 1.1, 44);
      const padGeo = new THREE.CylinderGeometry(24, 15, 2.8, 28);
      for (let s = 0; s < 5; s++) {
        const ang = (s / 5) * Math.PI * 2 + 0.35;
        const bridge = new THREE.Mesh(bridgeGeo, deckMat);
        bridge.position.set(Math.sin(ang) * 72, -0.55, Math.cos(ang) * 72);
        bridge.rotation.y = ang;
        this.scene.add(bridge);
        const pad = new THREE.Mesh(padGeo, deckMat);
        pad.position.set(Math.sin(ang) * 94, -1.4, Math.cos(ang) * 94);
        this.scene.add(pad);
        const padRim = new THREE.Mesh(
          new THREE.TorusGeometry(24.1, 0.32, 10, 32),
          trimMat
        );
        padRim.rotation.x = Math.PI / 2;
        padRim.position.set(Math.sin(ang) * 94, 0.05, Math.cos(ang) * 94);
        this.scene.add(padRim);
        this.disposables.push(padRim.geometry);
      }

      this.disposables.push(deckMat, trimMat, deckGeo, rimGeo, bridgeGeo, padGeo);
    } else {
      const frostBlend = this.arrival ? Math.min(0.75, this.arrival.frostLevel * 0.85) : 0;
      const isFluidWorld =
        this.planet.surfaceStyle === 'earth' ||
        this.planet.surfaceStyle === 'ocean' ||
        this.planet.surfaceStyle === 'lava';

      const { map, normalMap, roughnessMap } = getOrBakeTerrainTextures(
        this.planet,
        maxAnisotropy
      );
      map.repeat.set(1, 1);
      normalMap.repeat.set(1, 1);
      roughnessMap.repeat.set(1, 1);
      const cliffColor = new THREE.Color(this.planet.palette[2]).lerp(
        new THREE.Color(this.planet.surfaceStyle === 'ice' ? '#7ea3c4' : '#5e5b56'),
        this.planet.surfaceStyle === 'earth' || this.planet.surfaceStyle === 'temperate' ? 0.58 : 0.35
      );
      const terrainMat = new THREE.MeshStandardMaterial({
        map,
        normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap,
        roughness: frostBlend > 0.25 ? 0.42 : 0.94,
        metalness: 0.05,
        vertexColors: true,
      });
      const isEarthCityTerrain = this.ecosystemProfile.hasHumanCity;
      const fxUniforms = this.surfaceEffectUniforms;
      const fxGlslDecl = `
        uniform float uSurfTime;
        uniform sampler2D uSurfNoise;
        uniform vec4 uCryo0;
        uniform vec4 uCryo1;
        uniform vec4 uCryo2;
        uniform vec4 uCryo3;
        uniform float uCryoGlobal;
        uniform vec4 uGoo0;
        uniform vec4 uGoo1;
        uniform vec4 uGoo2;
        uniform vec4 uGoo3;
        uniform float uGooGlobal;
        uniform vec4 uHeat0;
        uniform vec4 uHeat1;
        uniform vec4 uHeat2;
        uniform vec4 uHeat3;
        uniform float uHeatGlobal;
        uniform vec4 uHole0;
        uniform vec4 uHole1;
        uniform vec4 uHole2;
        uniform vec4 uHole3;
        uniform vec4 uHole4;
        uniform vec4 uHole5;
        float surfZoneEval(vec4 z, vec2 p, float nb) {
          if (z.z <= 0.1 || z.w <= 0.005) return 0.0;
          float r = z.z * (0.86 + nb * 0.28);
          float d = length(p - z.xy);
          return clamp((1.0 - d / max(0.1, r)) * 2.4, 0.0, 1.0) * z.w;
        }
        float surfMaxZone(vec4 z0, vec4 z1, vec4 z2, vec4 z3, float glob, vec2 p, float nb) {
          float m = glob;
          m = max(m, surfZoneEval(z0, p, nb));
          m = max(m, surfZoneEval(z1, p, nb));
          m = max(m, surfZoneEval(z2, p, nb));
          m = max(m, surfZoneEval(z3, p, nb));
          return clamp(m, 0.0, 1.0);
        }
        vec2 surfHoleCheck(vec4 h, vec2 p, float nb) {
          if (h.z <= 0.5) return vec2(0.0);
          float d = length(p - h.xy);
          float openR = h.z * (0.90 + (nb - 0.5) * 0.14);
          if (d < openR) return vec2(1.0, 1.0);
          float rim = 1.0 - smoothstep(openR, openR + h.z * 0.34, d);
          return vec2(0.0, rim);
        }
        vec2 surfEvalHoles(vec2 p, float nb) {
          vec2 acc = vec2(0.0);
          vec2 h;
          h = surfHoleCheck(uHole0, p, nb); acc = max(acc, h);
          h = surfHoleCheck(uHole1, p, nb); acc = max(acc, h);
          h = surfHoleCheck(uHole2, p, nb); acc = max(acc, h);
          h = surfHoleCheck(uHole3, p, nb); acc = max(acc, h);
          h = surfHoleCheck(uHole4, p, nb); acc = max(acc, h);
          h = surfHoleCheck(uHole5, p, nb); acc = max(acc, h);
          return acc;
        }
        vec3 surfGrassColor(vec2 p, vec4 nMacro, vec4 nFine) {
          float bladeA = texture2D(uSurfNoise, vec2(p.x * 0.85, p.y * 2.9)).g;
          float bladeB = texture2D(uSurfNoise, vec2(p.x * 2.7 + 0.37, p.y * 0.92)).b;
          float tuft = clamp(bladeA * 0.58 + bladeB * 0.42, 0.0, 1.0);
          float clover = smoothstep(0.58, 0.88, nMacro.b);
          vec3 deepBlade = vec3(0.022, 0.082, 0.024);
          vec3 midMeadow = vec3(0.048, 0.148, 0.036);
          vec3 sunlitTip = vec3(0.092, 0.205, 0.052);
          vec3 col = mix(deepBlade, midMeadow, smoothstep(0.22, 0.72, tuft));
          col = mix(col, sunlitTip, smoothstep(0.62, 0.95, tuft) * (0.55 + nFine.g * 0.45));
          return mix(col, vec3(0.068, 0.165, 0.044), clover * 0.35);
        }
      `;
      terrainMat.onBeforeCompile = (shader) => {
        shader.uniforms.uCliffColor = { value: cliffColor };
        shader.uniforms.uStrataScale = { value: this.planet.surfaceStyle === 'mars' ? 4.4 : 3.2 };
        shader.uniforms.uIsEarthCity = { value: isEarthCityTerrain ? 1.0 : 0.0 };
        shader.uniforms.uSurfTime = fxUniforms.uSurfTime;
        shader.uniforms.uSurfNoise = fxUniforms.uSurfNoise;
        shader.uniforms.uCryo0 = fxUniforms.uCryo0;
        shader.uniforms.uCryo1 = fxUniforms.uCryo1;
        shader.uniforms.uCryo2 = fxUniforms.uCryo2;
        shader.uniforms.uCryo3 = fxUniforms.uCryo3;
        shader.uniforms.uCryoGlobal = fxUniforms.uCryoGlobal;
        shader.uniforms.uGoo0 = fxUniforms.uGoo0;
        shader.uniforms.uGoo1 = fxUniforms.uGoo1;
        shader.uniforms.uGoo2 = fxUniforms.uGoo2;
        shader.uniforms.uGoo3 = fxUniforms.uGoo3;
        shader.uniforms.uGooGlobal = fxUniforms.uGooGlobal;
        shader.uniforms.uHeat0 = fxUniforms.uHeat0;
        shader.uniforms.uHeat1 = fxUniforms.uHeat1;
        shader.uniforms.uHeat2 = fxUniforms.uHeat2;
        shader.uniforms.uHeat3 = fxUniforms.uHeat3;
        shader.uniforms.uHeatGlobal = fxUniforms.uHeatGlobal;
        shader.uniforms.uHole0 = fxUniforms.uHole0;
        shader.uniforms.uHole1 = fxUniforms.uHole1;
        shader.uniforms.uHole2 = fxUniforms.uHole2;
        shader.uniforms.uHole3 = fxUniforms.uHole3;
        shader.uniforms.uHole4 = fxUniforms.uHole4;
        shader.uniforms.uHole5 = fxUniforms.uHole5;
        shader.vertexShader =
          'attribute float aCrater;\nvarying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNormal;\nvarying float vCraterMask;\n' +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            `#include <project_vertex>
            vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
            vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
            vCraterMask = aCrater;`
          );
        shader.fragmentShader =
          'uniform vec3 uCliffColor;\nuniform float uStrataScale;\nuniform float uIsEarthCity;\nvarying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNormal;\nvarying float vCraterMask;\n' +
          fxGlslDecl +
          shader.fragmentShader
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
              vec2 wp = vTerrainWorldPos.xz;
              vec4 surfN = texture2D(uSurfNoise, wp * 0.045);
              vec4 fineN = texture2D(uSurfNoise, wp * 0.24);
              vec2 holeEval = surfEvalHoles(wp, fineN.g);
              if (holeEval.x > 0.5) discard;
              float tSlope = clamp(1.0 - abs(normalize(vTerrainWorldNormal).y), 0.0, 1.0);
              float tHeight = smoothstep(3.0, 11.5, vTerrainWorldPos.y);
              float tStrataWave = sin(vTerrainWorldPos.y * uStrataScale + sin(vTerrainWorldPos.x * 0.24 + vTerrainWorldPos.z * 0.19) * 2.1) * 0.5 + 0.5;
              float tCliffMix = clamp(smoothstep(0.08, 0.34, tSlope) * 0.85 + tHeight * 0.52, 0.0, 1.0);
              vec3 tRockCol = mix(uCliffColor * 0.72, uCliffColor * 1.18, tStrataWave);
              diffuseColor.rgb = mix(diffuseColor.rgb, tRockCol, tCliffMix * 0.68);
              vec3 lushGrassCol = surfGrassColor(wp, surfN, fineN);
              float craterBreak = smoothstep(0.06, 0.38, vCraterMask + (fineN.r - 0.5) * 0.18);
              vec3 blastedSoilCol = vec3(0.032, 0.024, 0.019) * (0.65 + fineN.g * 0.65);
              if (uIsEarthCity > 0.5) {
                float outerGrassMask = smoothstep(-0.25, 0.55, vTerrainWorldPos.y)
                  * (1.0 - smoothstep(0.14, 0.34, tSlope))
                  * (1.0 - smoothstep(10.5, 19.0, vTerrainWorldPos.y))
                  * (1.0 - craterBreak);
                diffuseColor.rgb = mix(diffuseColor.rgb, lushGrassCol, outerGrassMask * 0.88);
                if (abs(wp.x) <= 116.5 && abs(wp.y) <= 116.5) {
                  float dxR = abs(mod(wp.x, 44.0) - 22.0);
                  float dzR = abs(mod(wp.y, 44.0) - 22.0);
                  float minR = min(dxR, dzR);
                  float inRoad = step(minR, 6.0);
                  float inPark = step(max(abs(wp.x), abs(wp.y)), 14.3);
                  float curbEdge = step(5.85, minR) * step(minR, 6.55);
                  vec3 asphaltCol = vec3(0.022, 0.026, 0.035) * (0.82 + fineN.g * 0.36);
                  float dashNS = step(dxR, 0.17) * step(8.2, dzR) * step(fract(wp.y * 0.11), 0.38);
                  float dashEW = step(dzR, 0.17) * step(8.2, dxR) * step(fract(wp.x * 0.11), 0.38);
                  float xwNS = step(6.3, dzR) * step(dzR, 8.0) * step(dxR, 4.6) * step(fract(wp.x * 0.65), 0.52);
                  float xwEW = step(6.3, dxR) * step(dxR, 8.0) * step(dzR, 4.6) * step(fract(wp.y * 0.65), 0.52);
                  asphaltCol = mix(asphaltCol, vec3(0.85, 0.56, 0.04), clamp(dashNS + dashEW, 0.0, 1.0));
                  asphaltCol = mix(asphaltCol, vec3(0.72, 0.78, 0.86), clamp(xwNS + xwEW, 0.0, 1.0));
                  float tileSeam = step(0.93, max(fract(wp.x * 0.34), fract(wp.y * 0.34)));
                  vec3 sidewalkCol = mix(vec3(0.145, 0.162, 0.190), vec3(0.102, 0.115, 0.138), tileSeam) * (0.88 + fineN.g * 0.24);
                  sidewalkCol = mix(sidewalkCol, vec3(0.065, 0.075, 0.092), curbEdge * 0.62);
                  float parkBorder = smoothstep(13.2, 14.3, max(abs(wp.x), abs(wp.y)));
                  vec3 parkGrass = mix(lushGrassCol, vec3(0.06, 0.045, 0.028), parkBorder * 0.65);
                  vec3 streetCol = mix(mix(sidewalkCol, parkGrass, inPark), asphaltCol, inRoad);
                  float edgeFade = 1.0 - smoothstep(115.2, 116.5, max(abs(wp.x), abs(wp.y)));
                  float rubbleRim = smoothstep(0.04, 0.20, vCraterMask) * (1.0 - craterBreak);
                  streetCol = mix(streetCol, vec3(0.12, 0.11, 0.10), rubbleRim * 0.75);
                  diffuseColor.rgb = mix(diffuseColor.rgb, mix(streetCol, blastedSoilCol, craterBreak), edgeFade);
                }
              }
              if (holeEval.y > 0.02) {
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.025, 0.02), holeEval.y * 0.92);
              }
              float sCryo = surfMaxZone(uCryo0, uCryo1, uCryo2, uCryo3, uCryoGlobal, wp, surfN.g);
              float sGoo = surfMaxZone(uGoo0, uGoo1, uGoo2, uGoo3, uGooGlobal, wp, surfN.b);
              float sHeat = surfMaxZone(uHeat0, uHeat1, uHeat2, uHeat3, uHeatGlobal, wp, surfN.r);
              if (sCryo > 0.01) {
                float iceCrack = smoothstep(0.16, 0.0, fineN.r);
                vec3 iceCol = mix(vec3(0.70, 0.89, 0.99), vec3(0.96, 0.99, 1.0), iceCrack * 0.78 + surfN.g * 0.22);
                diffuseColor.rgb = mix(diffuseColor.rgb, iceCol, sCryo * 0.92);
              }
              if (sGoo > 0.01) {
                vec2 gUv = wp * 0.12 + vec2(uSurfTime * 0.032, -uSurfTime * 0.025);
                vec4 gTex = texture2D(uSurfNoise, gUv);
                float hexCell = smoothstep(0.18, 0.02, gTex.r);
                vec3 gooBase = mix(vec3(0.08, 0.06, 0.14), vec3(0.34, 0.16, 0.56), hexCell * 0.85 + gTex.a * 0.25);
                diffuseColor.rgb = mix(diffuseColor.rgb, gooBase, sGoo * 0.94);
              }
              if (sHeat > 0.01) {
                vec3 charCol = mix(vec3(0.16, 0.05, 0.03), vec3(0.42, 0.10, 0.04), surfN.g);
                diffuseColor.rgb = mix(diffuseColor.rgb, charCol, sHeat * 0.86);
              }`
            )
            .replace(
              '#include <roughnessmap_fragment>',
              `#include <roughnessmap_fragment>
              float tSlopeRough = smoothstep(0.10, 0.36, clamp(1.0 - abs(normalize(vTerrainWorldNormal).y), 0.0, 1.0));
              roughnessFactor = mix(roughnessFactor, 0.96, tSlopeRough * 0.55);
              float rCryo = surfMaxZone(uCryo0, uCryo1, uCryo2, uCryo3, uCryoGlobal, vTerrainWorldPos.xz, 0.5);
              float rGoo = surfMaxZone(uGoo0, uGoo1, uGoo2, uGoo3, uGooGlobal, vTerrainWorldPos.xz, 0.5);
              roughnessFactor = mix(roughnessFactor, 0.14, rCryo * 0.88);
              roughnessFactor = mix(roughnessFactor, 0.28, rGoo * 0.72);`
            )
            .replace(
              '#include <emissivemap_fragment>',
              `#include <emissivemap_fragment>
              vec2 eWp = vTerrainWorldPos.xz;
              vec4 eN = texture2D(uSurfNoise, eWp * 0.045);
              vec2 eHole = surfEvalHoles(eWp, texture2D(uSurfNoise, eWp * 0.24).g);
              float eGoo = surfMaxZone(uGoo0, uGoo1, uGoo2, uGoo3, uGooGlobal, eWp, eN.b);
              float eHeat = surfMaxZone(uHeat0, uHeat1, uHeat2, uHeat3, uHeatGlobal, eWp, eN.r);
              if (eHole.y > 0.04) {
                float rimCrack = smoothstep(0.28, 0.0, texture2D(uSurfNoise, eWp * 0.18).r);
                totalEmissiveRadiance += vec3(1.85, 0.42, 0.06) * eHole.y * (0.28 + rimCrack * 1.15);
              }
              if (eGoo > 0.01) {
                vec2 gUv1 = eWp * 0.14 + vec2(uSurfTime * 0.045, -uSurfTime * 0.035);
                vec2 gUv2 = eWp * 0.22 - vec2(uSurfTime * 0.03, uSurfTime * 0.04);
                float gVein = smoothstep(0.16, 0.0, min(texture2D(uSurfNoise, gUv1).r, texture2D(uSurfNoise, gUv2).r));
                float frontRim = smoothstep(0.05, 0.45, eGoo) * (1.0 - smoothstep(0.55, 0.98, eGoo));
                float gPulse = 0.65 + 0.35 * sin(uSurfTime * 5.2 + eWp.x * 0.25 + eWp.y * 0.25);
                totalEmissiveRadiance += vec3(0.42, 0.08, 0.88) * (gVein * 0.72 * eGoo + frontRim * 0.95) * gPulse;
              }
              if (eHeat > 0.01) {
                vec2 hUv1 = eWp * 0.08 + vec2(uSurfTime * 0.015, -uSurfTime * 0.01);
                vec2 hUv2 = eWp * 0.15 - vec2(uSurfTime * 0.012, uSurfTime * 0.018);
                float hCrack = smoothstep(0.20, 0.0, min(texture2D(uSurfNoise, hUv1).r, texture2D(uSurfNoise, hUv2).r));
                float hGlow = (0.18 + hCrack * 1.05) * eHeat;
                totalEmissiveRadiance += mix(vec3(0.95, 0.10, 0.01), vec3(1.85, 0.52, 0.06), hCrack) * hGlow;
              }
              if (vCraterMask > 0.45) {
                float slag = smoothstep(0.45, 0.95, vCraterMask) * smoothstep(0.22, 0.0, texture2D(uSurfNoise, eWp * 0.16).r);
                totalEmissiveRadiance += vec3(1.6, 0.35, 0.05) * slag;
              }`
            );
      };
      terrainMat.customProgramCacheKey = () =>
        isEarthCityTerrain ? 'surface-terrain-earth-m4d-v1' : 'surface-terrain-biome-m4d-v1';

      const chunkMgr = new SurfaceChunkManager({
        planetId: this.planet.id,
        terrainStyle: this.ecosystemProfile.terrainStyle,
        seedOffset: this.seedOffset,
        palette: this.planet.palette,
        hasHumanColony: this.ecosystemProfile.hasHumanColony,
        inhabitantGlowHex: this.ecosystemProfile.inhabitantGlowHex,
        frostBlend,
        maxDepth: isFluidWorld ? 2.2 : 4.2,
        terrainMaterial: terrainMat,
        receiveShadow: !this.isSoftwareGl,
      });
      chunkMgr.prewarmAround(0, 18, 1);
      this.chunkManager = chunkMgr;
      this.scene.add(chunkMgr.group);
      this.disposables.push(terrainMat);

      if (
        this.planet.surfaceStyle === 'earth' ||
        this.planet.surfaceStyle === 'ocean' ||
        this.planet.surfaceStyle === 'uranus'
      ) {
        const waterGeo = new THREE.PlaneGeometry(3400, 3400);
        waterGeo.rotateX(-Math.PI / 2);
        const isFrozenOcean = Boolean(this.arrival?.frozenOcean);
        this.hasLiquidOcean = !isFrozenOcean;
        const isUranusSea = this.planet.surfaceStyle === 'uranus';
        const fluidUniforms = {
          uTime: { value: 0 },
          uNoiseLut: { value: getSharedNoiseLutTexture() },
        };
        this.fluidUniforms = fluidUniforms;
        const waterMat = new THREE.MeshStandardMaterial({
          color: isFrozenOcean ? 0xbae6fd : isUranusSea ? 0x0ea5b7 : 0x1a5f8c,
          emissive: isUranusSea ? 0x0e7490 : 0x000000,
          emissiveIntensity: isUranusSea ? 0.35 : 0,
          roughness: isFrozenOcean ? 0.12 : 0.18,
          metalness: isFrozenOcean ? 0.16 : 0.22,
          transparent: !isFrozenOcean,
          opacity: isFrozenOcean ? 1.0 : 0.86,
        });
        waterMat.onBeforeCompile = (shader) => {
          shader.uniforms.uTime = fluidUniforms.uTime;
          shader.uniforms.uNoiseLut = fluidUniforms.uNoiseLut;
          shader.uniforms.uSurfTime = fxUniforms.uSurfTime;
          shader.uniforms.uSurfNoise = fxUniforms.uSurfNoise;
          shader.uniforms.uCryo0 = fxUniforms.uCryo0;
          shader.uniforms.uCryo1 = fxUniforms.uCryo1;
          shader.uniforms.uCryo2 = fxUniforms.uCryo2;
          shader.uniforms.uCryo3 = fxUniforms.uCryo3;
          shader.uniforms.uCryoGlobal = fxUniforms.uCryoGlobal;
          shader.uniforms.uGoo0 = fxUniforms.uGoo0;
          shader.uniforms.uGoo1 = fxUniforms.uGoo1;
          shader.uniforms.uGoo2 = fxUniforms.uGoo2;
          shader.uniforms.uGoo3 = fxUniforms.uGoo3;
          shader.uniforms.uGooGlobal = fxUniforms.uGooGlobal;
          shader.uniforms.uHeat0 = fxUniforms.uHeat0;
          shader.uniforms.uHeat1 = fxUniforms.uHeat1;
          shader.uniforms.uHeat2 = fxUniforms.uHeat2;
          shader.uniforms.uHeat3 = fxUniforms.uHeat3;
          shader.uniforms.uHeatGlobal = fxUniforms.uHeatGlobal;
          shader.uniforms.uHole0 = fxUniforms.uHole0;
          shader.uniforms.uHole1 = fxUniforms.uHole1;
          shader.uniforms.uHole2 = fxUniforms.uHole2;
          shader.uniforms.uHole3 = fxUniforms.uHole3;
          shader.uniforms.uHole4 = fxUniforms.uHole4;
          shader.uniforms.uHole5 = fxUniforms.uHole5;
          shader.vertexShader =
            'varying vec3 vFluidWorldPos;\n' +
            shader.vertexShader.replace(
              '#include <project_vertex>',
              `#include <project_vertex>
              vFluidWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
            );
          shader.fragmentShader =
            'uniform float uTime;\nuniform sampler2D uNoiseLut;\nvarying vec3 vFluidWorldPos;\n' +
            fxGlslDecl +
            shader.fragmentShader
              .replace(
                '#include <color_fragment>',
                isFrozenOcean
                  ? `#include <color_fragment>
                    vec2 iUv = vFluidWorldPos.xz * 0.025;
                    vec4 iLut = texture2D(uNoiseLut, iUv);
                    float iCrack = smoothstep(0.08, 0.0, iLut.r);
                    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.98, 1.0), iCrack * 0.8 + iLut.g * 0.22);`
                  : `#include <color_fragment>
                    vec2 fwp = vFluidWorldPos.xz;
                    if (surfEvalHoles(fwp, texture2D(uNoiseLut, fwp * 0.24).g).x > 0.5) discard;
                    vec2 wUv1 = fwp * 0.032 + vec2(uTime * 0.022, uTime * 0.014);
                    vec2 wUv2 = fwp * 0.056 - vec2(uTime * 0.016, -uTime * 0.019);
                    float wRipple = (texture2D(uNoiseLut, wUv1).a + texture2D(uNoiseLut, wUv2).a) * 0.5;
                    diffuseColor.rgb *= (0.90 + wRipple * 0.22);
                    vec4 fN = texture2D(uNoiseLut, fwp * 0.035);
                    float wCryo = surfMaxZone(uCryo0, uCryo1, uCryo2, uCryo3, uCryoGlobal, fwp, fN.g);
                    float wGoo = surfMaxZone(uGoo0, uGoo1, uGoo2, uGoo3, uGooGlobal, fwp, fN.b);
                    float wHeat = surfMaxZone(uHeat0, uHeat1, uHeat2, uHeat3, uHeatGlobal, fwp, fN.r);
                    if (wCryo > 0.01) {
                      float wCrack = smoothstep(0.12, 0.0, texture2D(uNoiseLut, fwp * 0.055).r);
                      vec3 glacierCol = mix(vec3(0.68, 0.90, 1.0), vec3(0.96, 0.99, 1.0), wCrack * 0.82 + fN.g * 0.20);
                      diffuseColor.rgb = mix(diffuseColor.rgb, glacierCol, wCryo);
                      diffuseColor.a = mix(diffuseColor.a, 1.0, wCryo);
                    }
                    if (wGoo > 0.01) {
                      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.09, 0.28), wGoo * 0.92);
                      diffuseColor.a = mix(diffuseColor.a, 0.98, wGoo);
                    }
                    if (wHeat > 0.01) {
                      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.22, 0.12), wHeat * 0.65);
                    }`
              )
              .replace(
                '#include <roughnessmap_fragment>',
                isFrozenOcean
                  ? '#include <roughnessmap_fragment>'
                  : `#include <roughnessmap_fragment>
                    vec2 rUv1 = vFluidWorldPos.xz * 0.038 + vec2(uTime * 0.025, -uTime * 0.016);
                    float rWave = texture2D(uNoiseLut, rUv1).a;
                    roughnessFactor = clamp(roughnessFactor + (0.5 - rWave) * 0.14, 0.08, 0.34);
                    float rwCryo = surfMaxZone(uCryo0, uCryo1, uCryo2, uCryo3, uCryoGlobal, vFluidWorldPos.xz, 0.5);
                    roughnessFactor = mix(roughnessFactor, 0.10, rwCryo);`
              )
              .replace(
                '#include <emissivemap_fragment>',
                `#include <emissivemap_fragment>
                vec2 ewP = vFluidWorldPos.xz;
                float ewGoo = surfMaxZone(uGoo0, uGoo1, uGoo2, uGoo3, uGooGlobal, ewP, 0.5);
                float ewHeat = surfMaxZone(uHeat0, uHeat1, uHeat2, uHeat3, uHeatGlobal, ewP, 0.5);
                if (ewGoo > 0.01) {
                  float gv = smoothstep(0.16, 0.0, texture2D(uNoiseLut, ewP * 0.14 + vec2(uTime * 0.04, -uTime * 0.03)).r);
                  totalEmissiveRadiance += vec3(0.65, 0.18, 1.2) * (0.28 + gv * 0.95) * ewGoo;
                }
                if (ewHeat > 0.01) {
                  float hv = smoothstep(0.24, 0.0, texture2D(uNoiseLut, ewP * 0.1 + vec2(uTime * 0.05, uTime * 0.03)).r);
                  totalEmissiveRadiance += vec3(1.6, 0.42, 0.08) * (0.25 + hv * 0.95) * ewHeat;
                }`
              );
        };
        waterMat.customProgramCacheKey = () =>
          isFrozenOcean ? 'surface-frozen-ocean-v1' : 'surface-animated-water-m4c-v1';
        const water = new THREE.Mesh(waterGeo, waterMat);
        water.position.y = -1.65;
        water.receiveShadow = !this.isSoftwareGl;
        this.scene.add(water);
        this.infiniteFluidMesh = water;
        this.disposables.push(waterGeo, waterMat);
      } else if (this.planet.surfaceStyle === 'lava') {
        const lavaGeo = new THREE.PlaneGeometry(3400, 3400);
        lavaGeo.rotateX(-Math.PI / 2);
        const fluidUniforms = {
          uTime: { value: 0 },
          uNoiseLut: { value: getSharedNoiseLutTexture() },
        };
        this.fluidUniforms = fluidUniforms;
        const lavaMat = new THREE.MeshStandardMaterial({
          color: 0x3b130c,
          emissive: 0xff5a1f,
          emissiveIntensity: 1.75,
          roughness: 0.42,
        });
        lavaMat.onBeforeCompile = (shader) => {
          shader.uniforms.uTime = fluidUniforms.uTime;
          shader.uniforms.uNoiseLut = fluidUniforms.uNoiseLut;
          shader.vertexShader =
            'varying vec3 vFluidWorldPos;\n' +
            shader.vertexShader.replace(
              '#include <project_vertex>',
              `#include <project_vertex>
              vFluidWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
            );
          shader.fragmentShader =
            'uniform float uTime;\nuniform sampler2D uNoiseLut;\nvarying vec3 vFluidWorldPos;\n' +
            shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `#include <emissivemap_fragment>
              vec2 lUv1 = vFluidWorldPos.xz * 0.022 + vec2(uTime * 0.014, -uTime * 0.011);
              vec2 lUv2 = vFluidWorldPos.xz * 0.036 - vec2(uTime * 0.009, uTime * 0.016);
              float lCrack = min(texture2D(uNoiseLut, lUv1).r, texture2D(uNoiseLut, lUv2).r);
              float lFlow = texture2D(uNoiseLut, lUv1 * 1.4).a;
              float lVein = smoothstep(0.24, 0.02, lCrack);
              float lHeat = clamp(lVein * 0.85 + lFlow * 0.35, 0.0, 1.0);
              vec3 magmaCol = mix(vec3(0.45, 0.06, 0.01), vec3(2.4, 0.78, 0.12), lHeat);
              magmaCol = mix(magmaCol, vec3(3.4, 2.5, 0.9), smoothstep(0.75, 1.0, lHeat));
              totalEmissiveRadiance = magmaCol;`
            );
        };
        lavaMat.customProgramCacheKey = () => 'surface-animated-lava-v1';
        const lava = new THREE.Mesh(lavaGeo, lavaMat);
        lava.position.y = -1.35;
        this.scene.add(lava);
        this.infiniteFluidMesh = lava;
        this.disposables.push(lavaGeo, lavaMat);
      }
    }

    const basePlazaY = this.baseGroundHeightAt(0, 0) + 0.03;
    if (this.isGasGiant) {
      const plazaGeo = new THREE.CircleGeometry(12.5, 48);
      plazaGeo.rotateX(-Math.PI / 2);
      const plazaTex = createPlazaTextures(maxAnisotropy);
      const plazaMat = new THREE.MeshStandardMaterial({
        map: plazaTex.map,
        bumpMap: plazaTex.bumpMap,
        bumpScale: 0.16,
        roughness: 0.72,
        metalness: 0.18,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const plaza = new THREE.Mesh(plazaGeo, plazaMat);
      plaza.position.y = basePlazaY;
      plaza.receiveShadow = !this.isSoftwareGl;
      this.scene.add(plaza);
      this.disposables.push(plazaGeo, plazaMat);
    }

    const plazaRingGeo = new THREE.RingGeometry(12.1, 12.6, 48);
    plazaRingGeo.rotateX(-Math.PI / 2);
    const plazaRingMat = new THREE.MeshStandardMaterial({
      color: this.ecosystemProfile.hasHumanColony ? 0xd4a04a : this.ecosystemProfile.inhabitantGlowHex,
      emissive: this.ecosystemProfile.hasHumanColony ? 0x000000 : this.ecosystemProfile.inhabitantGlowHex,
      emissiveIntensity: this.ecosystemProfile.hasHumanColony ? 0 : 0.55,
      roughness: 0.28,
      metalness: this.ecosystemProfile.hasHumanColony ? 0.85 : 0.2,
    });
    const plazaRing = new THREE.Mesh(plazaRingGeo, plazaRingMat);
    plazaRing.position.y = basePlazaY + 0.02;
    this.scene.add(plazaRing);
    this.plazaRingMesh = plazaRing;
    this.disposables.push(plazaRingGeo, plazaRingMat);
  }

  private buildSettlementStructures(shadowTex: THREE.CanvasTexture): void {
    const prof = this.ecosystemProfile;
    if (prof.hasHumanCity) {
      const cityAssets = createEarthCitySharedAssets(this.disposables, this.nightGlowHandles);
      const streetBuilt = buildEarthMetropolisStreetscape(
        (x, z) => this.groundHeightAt(x, z),
        this.disposables,
        this.nightGlowHandles
      );
      this.earthLampProps = streetBuilt.streetProps;
      this.scene.add(streetBuilt.group);

      const cityPlans = generateEarthCityLayout();
      const placeholderGeo = new THREE.BoxGeometry(1, 1, 1);
      const placeholderMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.65,
        metalness: 0.28,
      });
      this.disposables.push(placeholderGeo, placeholderMat);

      for (let idx = 0; idx < cityPlans.length; idx++) {
        const plan = cityPlans[idx];
        const gy = this.groundHeightAt(plan.x, plan.z);
        const group = new THREE.Group();
        group.position.set(plan.x, gy, plan.z);
        group.rotation.y = plan.rotY;

        const fallbackMesh = new THREE.Mesh(placeholderGeo, placeholderMat);
        fallbackMesh.scale.set(plan.halfW * 2, plan.height, plan.halfD * 2);
        fallbackMesh.position.y = plan.height * 0.5;
        fallbackMesh.castShadow = !this.isSoftwareGl;
        fallbackMesh.receiveShadow = !this.isSoftwareGl;
        group.add(fallbackMesh);

        const asset = getEarthBuildingAsset(plan.assetKey);
        if (asset) {
          void sharedGlbAssetManager
            .cloneStaticWithFootprint(asset.url, plan.height, plan.halfW * 2, plan.halfD * 2)
            .then((glbBldg) => {
              if (!glbBldg || this.disposed) return;
              glbBldg.traverse((obj) => {
                const m = obj as THREE.Mesh;
                if (!m.isMesh) return;
                m.castShadow = !this.isSoftwareGl;
                m.receiveShadow = !this.isSoftwareGl;
              });
              fallbackMesh.visible = false;
              group.add(glbBldg);
            });
        }

        this.scene.add(group);
        const site: AlienSiteRig = {
          group,
          canopyMesh: null,
          spinParts: [],
          colliderRadius: Math.hypot(plan.halfW, plan.halfD),
          topY: plan.height,
          debrisColorHex: 0x475569,
          glowColorHex: plan.accentColorHex,
          boxHalfW: plan.halfW,
          boxHalfD: plan.halfD,
          roofTopY: plan.height,
        };
        this.alienSiteRigs.push(site);
        this.alienSiteInitPos.push({ y: site.group.position.y, rotY: site.group.rotation.y });

        const boxIdx = this.staticBoxColliders.length;
        this.staticBoxColliders.push({
          cx: plan.x,
          cz: plan.z,
          halfW: plan.halfW,
          halfD: plan.halfD,
          rotY: plan.rotY,
          baseY: gy,
          topY: gy + plan.height,
          standable: true,
        });
        this.destructibles.push({
          id: plan.id,
          kind: 'biodome',
          x: plan.x,
          y: gy,
          z: plan.z,
          radius: Math.max(plan.halfW, plan.halfD) + 1.1,
          hp: plan.hp,
          maxHp: plan.hp,
          glassBroken: false,
          destroyed: false,
          instanceIndex: idx,
          colliderIndices: [],
          boxColliderIndices: [boxIdx],
        });
      }

      const centerY = this.groundHeightAt(0, 0);
      const spire = buildEarthCityCenterpiece(cityAssets, this.isSoftwareGl, this.disposables);
      spire.group.position.set(0, centerY, 0);
      this.scene.add(spire.group);
      this.beaconGroup = spire.group;
      for (let s = 0; s < spire.spinParts.length; s++) {
        this.radarMeshes.push(spire.spinParts[s]);
      }
      const cColIdx = this.staticColliders.length;
      this.staticColliders.push({
        x: 0,
        z: 0,
        radius: spire.colliderRadius,
        baseY: centerY,
        topY: centerY + spire.topY,
        standable: false,
      });
      this.destructibles.push({
        id: 'beacon-0',
        kind: 'beacon',
        x: 0,
        y: centerY,
        z: 0,
        radius: spire.colliderRadius + 0.8,
        hp: 240,
        maxHp: 240,
        glassBroken: false,
        destroyed: false,
        instanceIndex: 0,
        colliderIndices: [cColIdx],
      });
      this.spawnEarthStreetProps();
      return;
    }

    const siteSpecs = this.isGasGiant
      ? [
          { x: -20, z: -14, scale: 1.18, rotY: 0.65 },
          { x: 21, z: -13, scale: 1.06, rotY: -0.75 },
          { x: -21, z: 16, scale: 0.96, rotY: 2.1 },
          { x: 20, z: 17, scale: 1.0, rotY: -2.2 },
          { x: Math.sin(0.35) * 94, z: Math.cos(0.35) * 94, scale: 1.16, rotY: 0.4 },
          { x: Math.sin(0.35 + (Math.PI * 2) / 5) * 94, z: Math.cos(0.35 + (Math.PI * 2) / 5) * 94, scale: 1.08, rotY: 1.4 },
          { x: Math.sin(0.35 + (Math.PI * 4) / 5) * 94, z: Math.cos(0.35 + (Math.PI * 4) / 5) * 94, scale: 1.12, rotY: 2.5 },
          { x: Math.sin(0.35 + (Math.PI * 6) / 5) * 94, z: Math.cos(0.35 + (Math.PI * 6) / 5) * 94, scale: 1.04, rotY: -2.1 },
          { x: Math.sin(0.35 + (Math.PI * 8) / 5) * 94, z: Math.cos(0.35 + (Math.PI * 8) / 5) * 94, scale: 1.1, rotY: -0.9 },
        ]
      : [
          { x: -18, z: -13, scale: 1.15, rotY: 0.65 },
          { x: 19, z: -12, scale: 1.04, rotY: -0.75 },
          { x: -19, z: 14, scale: 0.94, rotY: 2.1 },
          { x: 18, z: 15, scale: 0.98, rotY: -2.2 },
          { x: -66, z: -56, scale: 1.16, rotY: 0.85 },
          { x: 74, z: 54, scale: 1.06, rotY: -2.4 },
          { x: -108, z: 82, scale: 1.18, rotY: 1.75 },
          { x: 114, z: -88, scale: 1.1, rotY: -0.95 },
          { x: 22, z: -136, scale: 1.24, rotY: 0.15 },
          { x: -30, z: 142, scale: 1.16, rotY: 3.0 },
          { x: -152, z: -24, scale: 1.18, rotY: 1.2 },
          { x: 148, z: 26, scale: 1.14, rotY: -1.4 },
        ];

    if (prof.hasFloatingIslands) {
      const fRand = mulberry32(hashString(this.planet.id + ':islands'));
      this.floatingIslands = buildPandoraFloatingIslands(
        prof,
        fRand,
        this.getWalkMaxRadius(),
        this.disposables
      );
      for (let i = 0; i < this.floatingIslands.length; i++) {
        this.scene.add(this.floatingIslands[i]);
      }
    }

    for (let idx = 0; idx < siteSpecs.length; idx++) {
      const spec = siteSpecs[idx];
      const gy = this.groundHeightAt(spec.x, spec.z);
      const site = buildAlienSanctuarySite(
        prof.civilizationKind,
        spec.scale,
        shadowTex,
        this.isSoftwareGl,
        this.disposables,
        this.nightGlowHandles
      );
      site.group.position.set(spec.x, gy, spec.z);
      site.group.rotation.y = spec.rotY;
      const baseGlb = getAlienStructureAsset(prof.settlementTheme, idx);
      if (baseGlb) {
        const targetH = Math.max(8, site.topY * 0.92);
        const targetFoot = site.colliderRadius * 1.85;
        void sharedGlbAssetManager
          .cloneStaticWithFootprint(baseGlb.url, targetH, targetFoot, targetFoot)
          .then((glbSite) => {
            if (!glbSite || this.disposed) return;
            tintGlbObjectMaterials(
              glbSite,
              prof.inhabitantSkinHex,
              prof.inhabitantGlowHex,
              0.24,
              0.45,
              this.disposables,
              !this.isSoftwareGl
            );
            for (let c = 0; c < site.group.children.length; c++) {
              const ch = site.group.children[c];
              if (ch !== site.canopyMesh) ch.visible = false;
            }
            site.group.add(glbSite);
          });
      }
      this.scene.add(site.group);
      this.alienSiteRigs.push(site);
      for (let s = 0; s < site.spinParts.length; s++) {
        this.radarMeshes.push(site.spinParts[s]);
      }
      const colIdx = this.staticColliders.length;
      this.staticColliders.push({
        x: spec.x,
        z: spec.z,
        radius: site.colliderRadius,
        baseY: gy,
        topY: gy + site.topY,
        standable: false,
      });
      this.destructibles.push({
        id: `sanctuary-${idx}`,
        kind: 'biodome',
        x: spec.x,
        y: gy,
        z: spec.z,
        radius: site.colliderRadius + 0.6,
        hp: 165,
        maxHp: 165,
        glassBroken: false,
        destroyed: false,
        instanceIndex: idx,
        colliderIndices: [colIdx],
      });
    }

    const centerGroundY = this.groundHeightAt(0, 0);
    const center = buildAlienCenterpiece(
      prof.civilizationKind,
      this.isSoftwareGl,
      this.disposables,
      this.nightGlowHandles
    );
    center.group.position.set(0, centerGroundY, 0);
    this.scene.add(center.group);
    this.beaconGroup = center.group;
    for (let s = 0; s < center.spinParts.length; s++) {
      this.radarMeshes.push(center.spinParts[s]);
    }
    const cColIdx = this.staticColliders.length;
    this.staticColliders.push({
      x: 0,
      z: 0,
      radius: center.colliderRadius,
      baseY: centerGroundY,
      topY: centerGroundY + center.topY,
      standable: false,
    });
    this.destructibles.push({
      id: 'beacon-0',
      kind: 'beacon',
      x: 0,
      y: centerGroundY,
      z: 0,
      radius: center.colliderRadius + 0.6,
      hp: 175,
      maxHp: 175,
      glassBroken: false,
      destroyed: false,
      instanceIndex: 0,
      colliderIndices: [cColIdx],
    });
  }

  private buildEnvironmentProps(rand: () => number): void {
    const isLush =
      this.planet.surfaceStyle === 'earth' || this.planet.surfaceStyle === 'temperate';
    const isIce = this.planet.surfaceStyle === 'ice';

    // Special iconic landmark on Dick Planet's northern horizon!
    if (this.planet.shapeVariant === 'phallic') {
      const rockMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(this.planet.palette[0]),
        roughness: 0.9,
        metalness: 0.06,
      });
      const capMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(this.planet.palette[2]),
        roughness: 0.68,
        metalness: 0.14,
      });
      const monument = new THREE.Group();
      const mx = 0;
      const mz = -44;
      monument.position.set(mx, this.groundHeightAt(mx, mz), mz);

      const lobeGeo = new THREE.SphereGeometry(6.2, 24, 24);
      const shaftGeo = new THREE.CylinderGeometry(4.4, 5.2, 18, 24);
      const domeGeo = new THREE.SphereGeometry(5.1, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.55);

      const l1 = new THREE.Mesh(lobeGeo, rockMat);
      l1.position.set(-5.2, 4.6, 0);
      const l2 = new THREE.Mesh(lobeGeo, rockMat);
      l2.position.set(5.2, 4.6, 0);
      const sh = new THREE.Mesh(shaftGeo, rockMat);
      sh.position.set(0, 12.0, 0);
      const dm = new THREE.Mesh(domeGeo, capMat);
      dm.position.set(0, 20.4, 0);

      // Snowcap perched on top of the northern horizon monument
      const snowMat = new THREE.MeshStandardMaterial({
        color: 0xf1f7fd,
        roughness: 0.42,
        metalness: 0.04,
      });
      const snowGeo = new THREE.SphereGeometry(5.25, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.38);
      const snowCrown = new THREE.Mesh(snowGeo, snowMat);
      snowCrown.position.set(0, 20.6, 0);

      monument.add(l1, l2, sh, dm, snowCrown);
      this.scene.add(monument);
      this.disposables.push(rockMat, capMat, snowMat, lobeGeo, shaftGeo, domeGeo, snowGeo);

      const mBaseY = monument.position.y;
      this.staticColliders.push(
        { x: mx - 5.2, z: mz, radius: 6.1, baseY: mBaseY, topY: mBaseY + 11.2, standable: false },
        { x: mx + 5.2, z: mz, radius: 6.1, baseY: mBaseY, topY: mBaseY + 11.2, standable: false },
        { x: mx, z: mz, radius: 5.25, baseY: mBaseY, topY: mBaseY + 26.0, standable: false }
      );

      // Periodic cryovolcanic snow-mist fountain from the northern summit
      const plumeCount = 40;
      const plumeGeo = new THREE.IcosahedronGeometry(0.42, 0);
      const plumeMat = new THREE.MeshStandardMaterial({
        color: 0xf4f9ff,
        roughness: 0.35,
        metalness: 0.04,
        transparent: true,
        opacity: 0.88,
      });
      const plumeMesh = new THREE.InstancedMesh(plumeGeo, plumeMat, plumeCount);
      plumeMesh.frustumCulled = false;
      const origin = new THREE.Vector3(mx, monument.position.y + 25.4, mz);
      const velocities = new Float32Array(plumeCount * 3);
      const positions = new Float32Array(plumeCount * 3);
      const ages = new Float32Array(plumeCount);
      const lifetimes = new Float32Array(plumeCount);
      const d = new THREE.Object3D();
      for (let i = 0; i < plumeCount; i++) {
        const ang = rand() * Math.PI * 2;
        const spread = 1.4 + rand() * 3.8;
        velocities[i * 3] = Math.cos(ang) * spread;
        velocities[i * 3 + 1] = 8.5 + rand() * 7.5;
        velocities[i * 3 + 2] = Math.sin(ang) * spread;
        lifetimes[i] = 1.8 + rand() * 1.4;
        ages[i] = rand() * lifetimes[i];
        positions[i * 3] = origin.x;
        positions[i * 3 + 1] = origin.y;
        positions[i * 3 + 2] = origin.z;
        d.position.copy(origin);
        d.scale.setScalar(0.01);
        d.updateMatrix();
        plumeMesh.setMatrixAt(i, d.matrix);
      }
      plumeMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(plumeMesh);
      this.disposables.push(plumeGeo, plumeMat);
      this.summitPlume = {
        mesh: plumeMesh,
        origin,
        velocities,
        positions,
        ages,
        lifetimes,
        count: plumeCount,
        dummy: d,
      };
    }

    const flora = this.ecosystemProfile.floraStyle;
    const isTreeLike =
      flora === 'terran-trees' ||
      flora === 'pandora-trees' ||
      flora === 'abyssal-coral' ||
      flora === 'sulfur-fungi';
    const isCrystal =
      flora === 'crystal-spires' ||
      flora === 'glacial-spires' ||
      flora === 'forerunner-pylons' ||
      flora === 'bespin-spires' ||
      isIce;
    const count = this.isGasGiant ? 96 : 360;
    const dummy = new THREE.Object3D();
    const cA = new THREE.Color(
      flora === 'terran-trees'
        ? '#2f6e3e'
        : flora === 'pandora-trees'
          ? '#d946ef'
          : flora === 'abyssal-coral'
            ? '#06b6d4'
            : flora === 'sulfur-fungi'
              ? '#eab308'
              : flora === 'crystal-spires'
                ? '#a855f7'
                : flora === 'glacial-spires'
                  ? '#bae6fd'
                  : flora === 'forerunner-pylons'
                    ? '#475569'
                    : flora === 'bespin-spires'
                      ? '#f8fafc'
                      : flora === 'magma-vents'
                        ? '#ea580c'
                        : isIce
                          ? '#9ad0f5'
                          : this.planet.palette[0]
    );
    const cB = new THREE.Color(
      flora === 'terran-trees'
        ? '#588c46'
        : flora === 'pandora-trees'
          ? '#38bdf8'
          : flora === 'abyssal-coral'
            ? '#c084fc'
            : flora === 'sulfur-fungi'
              ? '#f97316'
              : flora === 'crystal-spires'
                ? '#fde047'
                : flora === 'glacial-spires'
                  ? '#38bdf8'
                  : flora === 'forerunner-pylons'
                    ? '#eab308'
                    : flora === 'bespin-spires'
                      ? '#f59e0b'
                      : flora === 'magma-vents'
                        ? '#292524'
                        : isIce
                          ? '#d9f0ff'
                          : this.planet.palette[1]
    );
    const tmpCol = new THREE.Color();

    const pickPropXY = (): { x: number; z: number } => {
      if (this.isGasGiant) {
        if (rand() < 0.65) {
          const ang = rand() * Math.PI * 2;
          const d = 22 + Math.sqrt(rand()) * 32;
          return { x: Math.cos(ang) * d, z: Math.sin(ang) * d };
        }
        const padIdx = Math.floor(rand() * 5);
        const padAng = (padIdx / 5) * Math.PI * 2 + 0.35;
        const localAng = rand() * Math.PI * 2;
        const localD = 7 + rand() * 14;
        return {
          x: Math.sin(padAng) * 94 + Math.cos(localAng) * localD,
          z: Math.cos(padAng) * 94 + Math.sin(localAng) * localD,
        };
      }
      if (this.ecosystemProfile.hasHumanCity) {
        if (rand() < 0.06) {
          const ang = rand() * Math.PI * 2;
          const r = 7.8 + rand() * 5.0;
          return { x: Math.cos(ang) * r, z: Math.sin(ang) * r };
        }
        for (let attempt = 0; attempt < 24; attempt++) {
          const angle = rand() * Math.PI * 2;
          const dist = 132 + Math.sqrt(rand()) * 172;
          const tx = Math.cos(angle) * dist;
          const tz = Math.sin(angle) * dist;
          if ((Math.abs(tx) > 125 || Math.abs(tz) > 125) && this.groundHeightAt(tx, tz) >= -1.35) {
            return { x: tx, z: tz };
          }
        }
        return { x: 148 + rand() * 80, z: (rand() - 0.5) * 140 };
      }
      const angle = rand() * Math.PI * 2;
      const dist = 21 + Math.sqrt(rand()) * 252;
      return { x: Math.cos(angle) * dist, z: Math.sin(angle) * dist };
    };

    let chunkPrimaryGeos: THREE.BufferGeometry[] = [];
    let chunkPrimaryMats: THREE.Material[] = [];
    let chunkPrimaryRadius = 0.55;

    if (isTreeLike) {
      const isAlienFlora = flora !== 'terran-trees';
      const trunkGeo = new THREE.CylinderGeometry(
        isAlienFlora ? 0.22 : 0.16,
        isAlienFlora ? 0.42 : 0.26,
        isAlienFlora ? 3.8 : 2.4,
        8
      );
      trunkGeo.translate(0, isAlienFlora ? 1.9 : 1.2, 0);
      const trunkMat = new THREE.MeshStandardMaterial({
        color:
          flora === 'terran-trees'
            ? 0x5c4028
            : flora === 'sulfur-fungi'
              ? 0x451a03
              : this.ecosystemProfile.inhabitantSkinHex,
        emissive: isAlienFlora ? this.ecosystemProfile.inhabitantGlowHex : 0x000000,
        emissiveIntensity: isAlienFlora ? 0.18 : 0,
        roughness: 0.86,
      });
      const canopyGeo =
        flora === 'terran-trees'
          ? new THREE.ConeGeometry(1.55, 3.6, 9)
          : flora === 'abyssal-coral'
            ? new THREE.ConeGeometry(2.4, 3.2, 7)
            : new THREE.SphereGeometry(2.35, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.56);
      if (flora === 'terran-trees') {
        canopyGeo.translate(0, 3.5, 0);
      } else if (flora === 'abyssal-coral') {
        canopyGeo.rotateX(Math.PI);
        canopyGeo.translate(0, 4.4, 0);
      } else {
        canopyGeo.scale(1, 0.58, 1);
        canopyGeo.translate(0, 3.7, 0);
      }
      const canopyMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: isAlienFlora ? this.ecosystemProfile.inhabitantGlowHex : 0x000000,
        emissiveIntensity: isAlienFlora ? 0.52 : 0,
        roughness: isAlienFlora ? 0.45 : 0.82,
      });

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
      const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, count);

      for (let i = 0; i < count; i++) {
        const { x, z } = pickPropXY();
        const y = this.groundHeightAt(x, z);
        const s = (isAlienFlora ? 0.95 : 0.85) + rand() * 0.95;

        dummy.position.set(x, y, z);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        const sy = s * (0.9 + rand() * 0.45);
        dummy.scale.set(s, sy, s);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        canopies.setMatrixAt(i, dummy.matrix);
        tmpCol.copy(cA).lerp(cB, rand());
        canopies.setColorAt(i, tmpCol);

        const colIdx = this.staticColliders.length;
        this.staticColliders.push({
          x,
          z,
          radius: 0.42 * s,
          baseY: y,
          topY: y + 5.8 * sy,
          standable: false,
        });
        this.destructibles.push({
          id: `tree-${i}`,
          kind: 'tree',
          x,
          y,
          z,
          radius: 1.55 * s,
          hp: 45,
          maxHp: 45,
          glassBroken: false,
          destroyed: false,
          instanceIndex: i,
          colliderIndices: [colIdx],
        });
      }

      const trunkMats: THREE.Matrix4[] = [];
      const canopyMats: THREE.Matrix4[] = [];
      for (let i = 0; i < count; i++) {
        const tm = new THREE.Matrix4();
        const cm = new THREE.Matrix4();
        trunks.getMatrixAt(i, tm);
        canopies.getMatrixAt(i, cm);
        trunkMats.push(tm);
        canopyMats.push(cm);
      }
      this.propInstMeshes = [trunks, canopies];
      this.propInitMatrices = [trunkMats, canopyMats];

      trunks.instanceMatrix.needsUpdate = true;
      canopies.instanceMatrix.needsUpdate = true;
      if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      canopies.computeBoundingSphere();
      this.scene.add(trunks, canopies);
      this.disposables.push(trunks, canopies, trunkGeo, trunkMat, canopyGeo, canopyMat);
      chunkPrimaryGeos = [trunkGeo, canopyGeo];
      chunkPrimaryMats = [trunkMat, canopyMat];
      chunkPrimaryRadius = 0.45;
    } else {
      const propGeo = isCrystal
        ? new THREE.ConeGeometry(0.92, 5.2, 6)
        : flora === 'magma-vents'
          ? new THREE.CylinderGeometry(0.45, 1.35, 3.6, 7)
          : new THREE.DodecahedronGeometry(1.25, 0);
      if (isCrystal) propGeo.translate(0, 2.6, 0);
      else if (flora === 'magma-vents') propGeo.translate(0, 1.8, 0);
      else propGeo.translate(0, 0.55, 0);

      const propMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: isCrystal || flora === 'magma-vents' ? this.ecosystemProfile.inhabitantGlowHex : 0x000000,
        emissiveIntensity: isCrystal ? 0.45 : flora === 'magma-vents' ? 0.38 : 0,
        roughness: isCrystal ? 0.24 : 0.88,
        metalness: isCrystal ? 0.22 : 0.08,
        flatShading: true,
      });
      const mesh = new THREE.InstancedMesh(propGeo, propMat, count);

      for (let i = 0; i < count; i++) {
        const { x, z } = pickPropXY();
        const y = this.groundHeightAt(x, z);
        const s = 0.72 + rand() * 1.85;
        const sy = s * (0.75 + rand() * 0.95);

        dummy.position.set(x, y, z);
        dummy.rotation.set((rand() - 0.5) * 0.32, rand() * Math.PI * 2, (rand() - 0.5) * 0.32);
        dummy.scale.set(s, sy, s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        tmpCol.copy(cA).lerp(cB, rand());
        mesh.setColorAt(i, tmpCol);

        const colIdx = this.staticColliders.length;
        this.staticColliders.push({
          x,
          z,
          radius: (isCrystal ? 0.86 : 1.0) * s,
          baseY: y,
          topY: y + (isCrystal ? 4.8 : 1.8) * sy,
          standable: !isCrystal,
        });
        this.destructibles.push({
          id: `${isCrystal ? 'crystal' : 'boulder'}-${i}`,
          kind: isCrystal ? 'crystal' : 'boulder',
          x,
          y,
          z,
          radius: (isCrystal ? 1.05 : 1.25) * s,
          hp: 50,
          maxHp: 50,
          glassBroken: false,
          destroyed: false,
          instanceIndex: i,
          colliderIndices: [colIdx],
        });
      }

      const rockMats: THREE.Matrix4[] = [];
      for (let i = 0; i < count; i++) {
        const rm = new THREE.Matrix4();
        mesh.getMatrixAt(i, rm);
        rockMats.push(rm);
      }
      this.propInstMeshes = [mesh];
      this.propInitMatrices = [rockMats];

      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.scene.add(mesh);
      this.disposables.push(mesh, propGeo, propMat);
      chunkPrimaryGeos = [propGeo];
      chunkPrimaryMats = [propMat];
      chunkPrimaryRadius = isCrystal ? 0.86 : 1.0;
    }

    const subCount = this.isGasGiant ? 48 : 220;
    const subGeo =
      flora === 'terran-trees' || flora === 'pandora-trees'
        ? new THREE.DodecahedronGeometry(0.72, 1)
        : flora === 'abyssal-coral' || flora === 'sulfur-fungi'
          ? new THREE.CylinderGeometry(0.32, 0.68, 1.15, 7)
          : new THREE.OctahedronGeometry(0.85, 0);
    subGeo.translate(0, 0.42, 0);
    const subGlowing =
      flora === 'pandora-trees' ||
      flora === 'abyssal-coral' ||
      flora === 'crystal-spires' ||
      flora === 'sulfur-fungi' ||
      flora === 'magma-vents';
    const subMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: subGlowing ? this.ecosystemProfile.inhabitantGlowHex : 0x000000,
      emissiveIntensity: subGlowing ? 0.38 : 0,
      roughness: 0.78,
      flatShading: true,
    });
    if (subGlowing) {
      this.nightGlowHandles.push({
        material: subMat,
        dayIntensity: 0.25,
        nightIntensity: 1.55,
      });
    }
    const subMesh = new THREE.InstancedMesh(subGeo, subMat, subCount);
    for (let i = 0; i < subCount; i++) {
      const { x, z } = pickPropXY();
      const y = this.groundHeightAt(x, z);
      const s = 0.55 + rand() * 1.4;
      dummy.position.set(x, y, z);
      dummy.rotation.set((rand() - 0.5) * 0.28, rand() * Math.PI * 2, (rand() - 0.5) * 0.28);
      dummy.scale.set(s, s * (0.65 + rand() * 0.9), s);
      dummy.updateMatrix();
      subMesh.setMatrixAt(i, dummy.matrix);
      tmpCol.copy(cB).lerp(cA, rand());
      subMesh.setColorAt(i, tmpCol);
    }
    subMesh.instanceMatrix.needsUpdate = true;
    if (subMesh.instanceColor) subMesh.instanceColor.needsUpdate = true;
    subMesh.computeBoundingSphere();
    this.scene.add(subMesh);
    this.disposables.push(subMesh, subGeo, subMat);

    if (this.chunkManager && chunkPrimaryGeos.length > 0) {
      const hasWater =
        this.planet.surfaceStyle === 'earth' ||
        this.planet.surfaceStyle === 'ocean' ||
        this.planet.surfaceStyle === 'uranus' ||
        this.planet.surfaceStyle === 'lava';
      const tpl: StreamedPropTemplate = {
        primaryGeos: chunkPrimaryGeos,
        primaryMats: chunkPrimaryMats,
        rockGeo: subGeo,
        rockMat: subMat,
        colliderRadiusPrimary: chunkPrimaryRadius,
        colliderRadiusRock: 0.72,
        waterCutoffY: hasWater ? -1.1 : -999,
      };
      this.chunkManager.setPropTemplate(tpl);
      const floraGlb = getBiomeFloraAsset(this.ecosystemProfile.floraStyle);
      if (floraGlb) {
        void sharedGlbAssetManager
          .extractInstancedParts(floraGlb.entry.url, floraGlb.targetHeight, 3)
          .then((parts) => {
            if (!parts || this.disposed || !this.chunkManager) return;
            const mats = parts.materials.map((m) => {
              const sm = m as THREE.MeshStandardMaterial;
              if (floraGlb.tintHex !== undefined && sm && typeof sm.clone === 'function') {
                const cloned = sm.clone();
                if (cloned.color) cloned.color.lerp(new THREE.Color(floraGlb.tintHex), 0.55);
                this.disposables.push(cloned);
                return cloned;
              }
              return m;
            });
            for (let g = 0; g < parts.geometries.length; g++) {
              this.disposables.push(parts.geometries[g]);
            }
            this.chunkManager.setPropTemplate({
              ...tpl,
              primaryGeos: parts.geometries,
              primaryMats: mats,
            });
          });
      }
    }
  }

  private attachRiggedCharacterGlb(
    person: AnimatedPerson,
    idx: number,
    kind: BiomeEcosystemProfile['inhabitantKind']
  ): void {
    const asset = getCharacterAssetForKind(kind, idx);
    if (!asset) return;
    void sharedGlbAssetManager.cloneRigged(asset.url, asset.targetHeight).then((rig) => {
      if (!rig || this.disposed) return;
      if (kind !== 'human') {
        tintGlbObjectMaterials(
          rig.model,
          this.ecosystemProfile.inhabitantSkinHex,
          this.ecosystemProfile.inhabitantGlowHex,
          0.26,
          0.56,
          this.disposables,
          !this.isSoftwareGl
        );
      } else {
        rig.model.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = !this.isSoftwareGl;
          m.receiveShadow = !this.isSoftwareGl;
        });
      }
      for (let c = 0; c < person.bodyPivot.children.length; c++) {
        person.bodyPivot.children[c].visible = false;
      }
      rig.root.position.y = -0.85;
      person.bodyPivot.add(rig.root);
      person.glbRig = rig;
      if (!person.combat.alive) {
        if (!person.headGroup.visible) {
          collapseCharacterHeadBone(rig.model);
        }
        rig.play('death', true);
      }
    });
  }

  private buildPeople(
    rand: () => number,
    needsEvaSuit: boolean,
    shadowTex: THREE.CanvasTexture,
    maxAnisotropy: number
  ): void {
    const prof = this.ecosystemProfile;
    this.speechBubbleMats = buildSpeechBubbleMaterials(
      getNpcChatterLines(prof.inhabitantKind),
      prof.inhabitantGlowHex,
      this.disposables
    );

    const proxyGeo = new THREE.CylinderGeometry(0.45, 0.45, 1.9, 8);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    const iceBlockGeo = new THREE.BoxGeometry(0.76, 1.82, 0.68);
    const iceBlockMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.45,
      roughness: 0.14,
      metalness: 0.1,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.disposables.push(proxyGeo, proxyMat, iceBlockGeo, iceBlockMat);

    const count = 24;
    const placeInhabitant = (idx: number): { px: number; pz: number; py: number; spawnPos: THREE.Vector2 } => {
      let px = 0;
      let pz = 6;
      const inOuter = idx >= 12;
      for (let attempt = 0; attempt < 18; attempt++) {
        const angle = (idx / count) * Math.PI * 2 + rand() * 0.7;
        const radius = inOuter
          ? (this.isGasGiant ? 22 + rand() * 34 : 30 + rand() * 98)
          : 5.5 + rand() * 20.0;
        const cx = Math.cos(angle) * radius;
        const cz = Math.sin(angle) * radius;
        if (
          isSurfacePointClear(
            cx,
            cz,
            COLONIST_RADIUS + 0.25,
            this.staticColliders,
            this.staticBoxColliders
          )
        ) {
          px = cx;
          pz = cz;
          break;
        }
      }
      const spawnPos = new THREE.Vector2(px, pz);
      resolveAgent2DCollisions(
        spawnPos,
        COLONIST_RADIUS,
        this.staticColliders,
        this.staticBoxColliders
      );
      px = spawnPos.x;
      pz = spawnPos.y;
      const py = this.groundHeightAt(px, pz);
      return { px, pz, py, spawnPos };
    };

    if (!prof.hasHumanColony && prof.inhabitantKind !== 'human') {
      for (let i = 0; i < count; i++) {
        const rig = buildAlienInhabitantRig(
          prof,
          i,
          shadowTex,
          iceBlockGeo,
          iceBlockMat,
          proxyGeo,
          proxyMat,
          this.isSoftwareGl,
          this.disposables
        );
        const { px, pz, py, spawnPos } = placeInhabitant(i);
        rig.root.position.set(px, py, pz);
        this.personProxies.push(rig.proxy);

        const chatBubble = new THREE.Sprite(this.speechBubbleMats[i % this.speechBubbleMats.length]);
        chatBubble.position.set(0, 2.38, 0);
        chatBubble.scale.set(2.15, 0.54, 1);
        chatBubble.visible = false;
        rig.root.add(chatBubble);

        this.scene.add(rig.root);

        const meta = getAlienInhabitantMeta(prof.inhabitantKind, i, this.planet.name);
        const initYaw = rand() * Math.PI * 2;
        const target = this.pickClearStrollTarget(rand);
        const alienPerson: AnimatedPerson = {
          info: { id: `alien-kin-${i}`, name: meta.name, role: meta.role, quote: meta.quote },
          root: rig.root,
          bodyPivot: rig.bodyPivot,
          shadow: rig.shadow,
          iceBlock: rig.iceBlock,
          torsoMat: rig.torsoMat,
          leftLegPivot: rig.leftLegPivot,
          rightLegPivot: rig.rightLegPivot,
          leftArmPivot: rig.leftArmPivot,
          rightArmPivot: rig.rightArmPivot,
          headGroup: rig.headGroup,
          pos: spawnPos,
          target,
          speed: 1.25 + rand() * 0.72,
          pauseTimer: rand() * 2.6,
          walkPhase: rand() * Math.PI * 2,
          waveTimer: 0,
          facingYaw: initYaw,
          bumpCooldown: 0,
          burnPuffAccum: 0,
          chatTimer: 0,
          chatPartnerIdx: -1,
          chatCooldown: 0,
          chatBubble,
          physics: createNpcPhysicsState(px, py, pz, initYaw),
          combat: createColonistCombatState(100),
        };
        this.people.push(alienPerson);
        this.attachRiggedCharacterGlb(alienPerson, i, prof.inhabitantKind);

        this.personColliders.push({
          x: px,
          z: pz,
          radius: COLONIST_RADIUS,
          baseY: py,
          topY: py + 1.85,
          standable: false,
        });
      }
      return;
    }

    const suitColors = needsEvaSuit
      ? ['#eef2f7', '#e8edf5', '#f59e0b', '#38bdf8', '#d97706']
      : ['#2563eb', '#0d9488', '#d97706', '#e11d48', '#4f46e5', '#15803d', '#b45309'];
    const skinTones = ['#f2c9a8', '#d9a47e', '#b57b52', '#7a4b31', '#e8b994'];
    const pantsColor = needsEvaSuit ? '#cbd5e1' : '#1e293b';

    const torsoGeo = new THREE.CylinderGeometry(0.21, 0.18, 0.58, 16, 1, false, Math.PI, Math.PI * 2);
    const packGeo = new THREE.BoxGeometry(0.28, 0.38, 0.16);
    const headGeo = new THREE.SphereGeometry(0.16, 20, 16, -Math.PI * 0.5, Math.PI * 2);
    const helmetGeo = new THREE.SphereGeometry(0.21, 18, 14);
    const visorGeo = new THREE.SphereGeometry(
      0.195,
      16,
      14,
      -Math.PI * 0.35,
      Math.PI * 0.7,
      Math.PI * 0.28,
      Math.PI * 0.38
    );
    const limbGeo = new THREE.CylinderGeometry(0.062, 0.055, 0.52, 10);
    const gloveGeo = new THREE.SphereGeometry(0.058, 10, 8);
    const bootGeo = new THREE.BoxGeometry(0.12, 0.1, 0.22);
    const shadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
    shadowGeo.rotateX(-Math.PI / 2);
    this.disposables.push(
      torsoGeo,
      packGeo,
      headGeo,
      helmetGeo,
      visorGeo,
      limbGeo,
      gloveGeo,
      bootGeo,
      shadowGeo
    );

    const pantsTex = createPantsTexture(pantsColor, needsEvaSuit, maxAnisotropy);
    const visorTex = createVisorTexture(maxAnisotropy);
    const packTex = createPackTexture(maxAnisotropy);

    const pantsMat = new THREE.MeshStandardMaterial({
      map: pantsTex,
      roughness: 0.78,
      metalness: needsEvaSuit ? 0.08 : 0.02,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: 0x1e2430,
      roughness: 0.58,
      metalness: 0.24,
    });
    const visorMat = this.isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          map: visorTex,
          metalness: 0.85,
          roughness: 0.16,
        })
      : new THREE.MeshPhysicalMaterial({
          map: visorTex,
          metalness: 0.88,
          roughness: 0.12,
          clearcoat: 0.85,
        });
    const packMat = new THREE.MeshStandardMaterial({
      map: packTex,
      roughness: 0.48,
      metalness: 0.42,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    });
    this.disposables.push(pantsMat, bootMat, visorMat, packMat, shadowMat);

    const suitMaterials = suitColors.map((hex) => {
      const { map, bumpMap } = createSuitTextures(hex, needsEvaSuit, maxAnisotropy);
      const sleeveMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex),
        roughness: needsEvaSuit ? 0.56 : 0.76,
        metalness: needsEvaSuit ? 0.12 : 0.03,
      });
      const torsoMat = new THREE.MeshStandardMaterial({
        map,
        bumpMap,
        bumpScale: 0.03,
        roughness: needsEvaSuit ? 0.54 : 0.76,
        metalness: needsEvaSuit ? 0.14 : 0.04,
      });
      this.disposables.push(sleeveMat, torsoMat);
      return { torsoMat, sleeveMat };
    });

    const skinMaterials = skinTones.map((hex, idx) => {
      const faceTex = createFaceTexture(hex, idx, maxAnisotropy);
      const faceMat = new THREE.MeshStandardMaterial({
        map: faceTex,
        roughness: 0.68,
        metalness: 0.02,
      });
      const handMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(needsEvaSuit ? '#475569' : hex),
        roughness: 0.66,
      });
      this.disposables.push(faceMat, handMat);
      return { faceMat, handMat };
    });

    const hairGeo = new THREE.SphereGeometry(0.168, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54);
    const hairMaterials = [0x2b1f18, 0x593a24, 0x1a1c24].map(
      (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 })
    );
    this.disposables.push(hairGeo, ...hairMaterials);

    for (let i = 0; i < count; i++) {
      const root = new THREE.Group();
      const suitSet = suitMaterials[i % suitMaterials.length];
      const skinSet = skinMaterials[i % skinMaterials.length];

      const shadow = new THREE.Mesh(shadowGeo, shadowMat.clone());
      shadow.position.y = 0.03;
      this.disposables.push(shadow.material as THREE.Material);
      root.add(shadow);

      const BODY_CENTER_Y = 0.85;
      const bodyPivot = new THREE.Group();
      bodyPivot.position.y = BODY_CENTER_Y;
      root.add(bodyPivot);

      const iceBlock = new THREE.Mesh(iceBlockGeo, iceBlockMat);
      iceBlock.position.y = 0.08;
      iceBlock.visible = false;
      bodyPivot.add(iceBlock);

      const torsoMat = suitSet.torsoMat.clone();
      this.disposables.push(torsoMat);
      const torso = new THREE.Mesh(torsoGeo, torsoMat);
      torso.position.y = 0.96 - BODY_CENTER_Y;
      torso.castShadow = !this.isSoftwareGl;
      bodyPivot.add(torso);

      if (needsEvaSuit) {
        const pack = new THREE.Mesh(packGeo, packMat);
        pack.position.set(0, 0.98 - BODY_CENTER_Y, -0.19);
        bodyPivot.add(pack);
      }

      const headGroup = new THREE.Group();
      headGroup.position.set(0, 1.44 - BODY_CENTER_Y, 0);
      if (needsEvaSuit) {
        const helmet = new THREE.Mesh(helmetGeo, suitSet.sleeveMat);
        helmet.castShadow = !this.isSoftwareGl;
        const visor = new THREE.Mesh(visorGeo, visorMat);
        visor.rotation.y = Math.PI * 0.5;
        visor.position.z = 0.03;
        headGroup.add(helmet, visor);
      } else {
        const head = new THREE.Mesh(headGeo, skinSet.faceMat);
        head.castShadow = !this.isSoftwareGl;
        const hair = new THREE.Mesh(hairGeo, hairMaterials[i % hairMaterials.length]);
        hair.position.y = 0.025;
        headGroup.add(head, hair);
      }
      bodyPivot.add(headGroup);

      const leftArmPivot = new THREE.Group();
      leftArmPivot.position.set(-0.27, 1.18 - BODY_CENTER_Y, 0);
      const lArm = new THREE.Mesh(limbGeo, suitSet.sleeveMat);
      lArm.position.y = -0.24;
      const lHand = new THREE.Mesh(gloveGeo, skinSet.handMat);
      lHand.position.y = -0.52;
      leftArmPivot.add(lArm, lHand);
      bodyPivot.add(leftArmPivot);

      const rightArmPivot = new THREE.Group();
      rightArmPivot.position.set(0.27, 1.18 - BODY_CENTER_Y, 0);
      const rArm = new THREE.Mesh(limbGeo, suitSet.sleeveMat);
      rArm.position.y = -0.24;
      const rHand = new THREE.Mesh(gloveGeo, skinSet.handMat);
      rHand.position.y = -0.52;
      rightArmPivot.add(rArm, rHand);
      bodyPivot.add(rightArmPivot);

      const leftLegPivot = new THREE.Group();
      leftLegPivot.position.set(-0.1, 0.64 - BODY_CENTER_Y, 0);
      const lLeg = new THREE.Mesh(limbGeo, pantsMat);
      lLeg.position.y = -0.28;
      const lBoot = new THREE.Mesh(bootGeo, bootMat);
      lBoot.position.set(0, -0.58, 0.04);
      leftLegPivot.add(lLeg, lBoot);
      bodyPivot.add(leftLegPivot);

      const rightLegPivot = new THREE.Group();
      rightLegPivot.position.set(0.1, 0.64 - BODY_CENTER_Y, 0);
      const rLeg = new THREE.Mesh(limbGeo, pantsMat);
      rLeg.position.y = -0.28;
      const rBoot = new THREE.Mesh(bootGeo, bootMat);
      rBoot.position.set(0, -0.58, 0.04);
      rightLegPivot.add(rLeg, rBoot);
      bodyPivot.add(rightLegPivot);

      const { px, pz, py, spawnPos } = placeInhabitant(i);
      root.position.set(px, py, pz);

      const info: SurfacePersonInfo = {
        id: `person-${i}`,
        name: NAMES[i % NAMES.length],
        role: ROLES[i % ROLES.length],
        quote: buildColonistQuote(this.planet, this.star, i),
      };

      const proxy = new THREE.Mesh(proxyGeo, proxyMat);
      proxy.position.y = 0.95 - BODY_CENTER_Y;
      proxy.layers.set(1);
      proxy.userData = { personIndex: i };
      bodyPivot.add(proxy);
      this.personProxies.push(proxy);

      const chatBubble = new THREE.Sprite(this.speechBubbleMats[i % this.speechBubbleMats.length]);
      chatBubble.position.set(0, 2.18, 0);
      chatBubble.scale.set(2.05, 0.52, 1);
      chatBubble.visible = false;
      root.add(chatBubble);

      this.scene.add(root);

      const initYaw = rand() * Math.PI * 2;
      const target = this.pickClearStrollTarget(rand);
      const humanPerson: AnimatedPerson = {
        info,
        root,
        bodyPivot,
        shadow,
        iceBlock,
        torsoMat,
        leftLegPivot,
        rightLegPivot,
        leftArmPivot,
        rightArmPivot,
        headGroup,
        pos: spawnPos,
        target,
        speed: 1.15 + rand() * 0.65,
        pauseTimer: rand() * 3.0,
        walkPhase: rand() * Math.PI * 2,
        waveTimer: 0,
        facingYaw: initYaw,
        bumpCooldown: 0,
        burnPuffAccum: 0,
        chatTimer: 0,
        chatPartnerIdx: -1,
        chatCooldown: 0,
        chatBubble,
        physics: createNpcPhysicsState(px, py, pz, initYaw),
        combat: createColonistCombatState(100),
      };
      this.people.push(humanPerson);
      this.attachRiggedCharacterGlb(humanPerson, i, 'human');

      this.personColliders.push({
        x: px,
        z: pz,
        radius: COLONIST_RADIUS,
        baseY: py,
        topY: py + 1.75,
        standable: false,
      });
    }
  }

  private pickClearStrollTarget(
    rng: () => number = Math.random,
    anchorX = 0,
    anchorZ = 0
  ): THREE.Vector2 {
    const span = this.isGasGiant ? 46 : 72;
    for (let attempt = 0; attempt < 12; attempt++) {
      const a = rng() * Math.PI * 2;
      const r = 4.0 + Math.sqrt(rng()) * span;
      const tx = anchorX + Math.cos(a) * r;
      const tz = anchorZ + Math.sin(a) * r;
      if (
        isSurfacePointClear(
          tx,
          tz,
          COLONIST_RADIUS + 0.35,
          this.staticColliders,
          this.staticBoxColliders
        )
      ) {
        return new THREE.Vector2(tx, tz);
      }
    }
    return new THREE.Vector2(anchorX, anchorZ + 8.5);
  }

  private buildLivingEcosystem(rand: () => number): void {
    const prof = this.ecosystemProfile;
    const maxR = this.getWalkMaxRadius();

    const speciesList: WildlifeSpeciesSpec[] = [
      {
        speciesId: prof.speciesId,
        speciesName: prof.speciesName,
        ichorColorHex: prof.ichorColorHex,
        bodyColorHex: prof.bodyColorHex,
        accentColorHex: prof.accentColorHex,
        flying: prof.flying,
        hostile: prof.hostile,
        creatureCount: prof.creatureCount,
        maxHp: prof.maxHp,
        speed: prof.speed,
        scale: prof.scale,
      },
      prof.secondarySpecies,
    ];

    let creatureId = 0;
    for (let sIdx = 0; sIdx < speciesList.length; sIdx++) {
      const sp = speciesList[sIdx];
      for (let i = 0; i < sp.creatureCount; i++) {
        const ang = (i / Math.max(1, sp.creatureCount)) * Math.PI * 2 + rand() * 0.65;
        const minD =
          sp.speciesId === 'dune-sandworm'
            ? 84
            : prof.hasHumanCity && !sp.flying
              ? 92
              : this.isGasGiant
                ? 28
                : 34;
        const dist = minD + rand() * Math.max(24, maxR * 0.72 - minD);
        const cx = Math.cos(ang) * dist;
        const cz = Math.sin(ang) * dist;
        const st = createAlienCreatureState(
          creatureId++,
          cx,
          cz,
          sp.speciesId,
          sp.hostile,
          sp.flying,
          sp.maxHp,
          sp.speed,
          sp.ichorColorHex
        );
        const rig = buildAlienCreatureMesh(sp, this.disposables);
        const gy = sp.flying ? st.hoverAlt : this.groundHeightAt(cx, cz);
        st.y = gy;
        rig.root.position.set(cx, gy, cz);
        this.scene.add(rig.root);
        const alienItem: {
          state: AlienCreatureState;
          rig: AlienMeshRig;
          glbRig?: ClonedRiggedGlb | null;
        } = { state: st, rig };
        this.alienEntities.push(alienItem);

        const wildAsset = getWildlifeAssetForSpecies(sp.speciesId);
        if (wildAsset) {
          const targetH = wildAsset.targetHeight * Math.max(0.65, sp.scale);
          void sharedGlbAssetManager.cloneRigged(wildAsset.url, targetH).then((gRig) => {
            if (!gRig || this.disposed) return;
            if (sp.speciesId !== 'terran-stag') {
              tintGlbObjectMaterials(
                gRig.model,
                sp.bodyColorHex,
                sp.accentColorHex,
                0.24,
                0.52,
                this.disposables,
                !this.isSoftwareGl
              );
            }
            for (let c = 0; c < rig.root.children.length; c++) {
              rig.root.children[c].visible = false;
            }
            rig.root.add(gRig.root);
            gRig.play('walk');
            alienItem.glbRig = gRig;
          });
        }
      }
    }

    const pal = getSettlementPalette(prof.settlementTheme);
    if (prof.hasHumanCity) {
      const fleet = createEarthTrafficFleet();
      for (let i = 0; i < fleet.length; i++) {
        const car = fleet[i];
        const st: ColonyRoverState = {
          id: car.id,
          x: car.x,
          y: 0,
          z: car.z,
          vx: car.vx,
          vy: 0,
          vz: car.vz,
          yaw: car.yaw,
          orbitAngle: 0,
          orbitRadius: car.halfSpan,
          speed: car.speed,
          hp: car.hp,
          maxHp: car.maxHp,
          destroyed: false,
          wheelSpin: 0,
          flippedTimer: 0,
        };
        const rig = buildColonyRoverMesh(pal.accentHex, this.disposables);
        const gy = this.groundHeightAt(st.x, st.z);
        st.y = gy;
        rig.root.position.set(st.x, gy, st.z);
        rig.root.rotation.y = st.yaw;
        this.scene.add(rig.root);
        this.roverEntities.push({ state: st, rig, traffic: car });

        const vAsset = getVehicleAsset(car.assetKey);
        if (vAsset) {
          void sharedGlbAssetManager.cloneStatic(vAsset.url, vAsset.targetHeight).then((glbCar) => {
            if (!glbCar || this.disposed) return;
            glbCar.traverse((obj) => {
              const m = obj as THREE.Mesh;
              if (!m.isMesh) return;
              m.castShadow = !this.isSoftwareGl;
              m.receiveShadow = !this.isSoftwareGl;
            });
            for (let c = 0; c < rig.root.children.length; c++) {
              rig.root.children[c].visible = false;
            }
            rig.root.add(glbCar);
          });
        }
      }
    } else {
      const nasaAsset = getVehicleAsset('nasa_rover');
      for (let i = 0; i < prof.roverCount; i++) {
        const orbitR = 44 + i * 24;
        const st = createColonyRoverState(
          i,
          orbitR,
          (i / Math.max(1, prof.roverCount)) * Math.PI * 2 + 0.3,
          180
        );
        const rig = buildColonyRoverMesh(pal.accentHex, this.disposables);
        const gy = this.groundHeightAt(st.x, st.z);
        st.y = gy;
        rig.root.position.set(st.x, gy, st.z);
        this.scene.add(rig.root);
        this.roverEntities.push({ state: st, rig });

        if (nasaAsset) {
          void sharedGlbAssetManager
            .cloneStatic(nasaAsset.url, nasaAsset.targetHeight)
            .then((glbRover) => {
              if (!glbRover || this.disposed) return;
              glbRover.traverse((obj) => {
                const m = obj as THREE.Mesh;
                if (!m.isMesh) return;
                m.castShadow = !this.isSoftwareGl;
                m.receiveShadow = !this.isSoftwareGl;
              });
              for (let c = 0; c < rig.root.children.length; c++) {
                rig.root.children[c].visible = false;
              }
              rig.root.add(glbRover);
            });
        }
      }
    }
  }

  private damagePlayer(amount: number, sourceId: string, causeLabel: string): void {
    const res = applyPlayerDamage(this.playerSurvival, amount, sourceId, causeLabel);
    if (!res.applied) return;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + Math.min(0.85, 0.24 + amount / 90));
    if (res.diedNow) {
      this.setSniperScoped(false);
      this.isMouseFiring = false;
      this.isButtonFiring = false;
      this.isKeyFiring = false;
      playWeaponSfx('player-death');
    } else {
      playWeaponSfx('player-hurt');
    }
    this.emitPlayerSurvival(true);
  }

  private emitPlayerSurvival(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastSurvivalPushMs < 110) return;
    this.lastSurvivalPushMs = now;
    this.callbacks.onPlayerSurvivalChange?.({
      hp: this.playerSurvival.hp,
      maxHp: this.playerSurvival.maxHp,
      alive: this.playerSurvival.alive,
      respawnTimer: this.playerSurvival.respawnTimer,
      hitFlash: this.playerSurvival.hitFlash,
      deathCause: this.playerSurvival.deathCause,
    });
  }

  public setSniperScoped(scoped: boolean): void {
    const next = scoped && this.activeWeapon === 'sniper-rifle' && this.playerSurvival.alive;
    if (next === this.sniperScoped) return;
    this.sniperScoped = next;
    if (next) {
      this.sniperZoomLevel = Math.max(2, Math.min(24, this.sniperZoomLevel || 4));
    }
    this.weaponViewmodel?.setAdsHidden(next);
    this.emitSniperScopeHud(true);
  }

  public toggleSniperScope(): void {
    this.setSniperScoped(!this.sniperScoped);
  }

  public adjustSniperZoom(deltaSteps: number): void {
    if (this.activeWeapon !== 'sniper-rifle' || !this.playerSurvival.alive) return;
    if (!this.sniperScoped) {
      if (deltaSteps > 0) {
        this.sniperZoomLevel = 4;
        this.setSniperScoped(true);
      }
      return;
    }
    const nextZoom = stepSniperZoomLevel(this.sniperZoomLevel, deltaSteps);
    if (nextZoom !== this.sniperZoomLevel) {
      this.sniperZoomLevel = nextZoom;
      playWeaponSfx('ui-click');
      this.emitSniperScopeHud(true);
    }
  }

  private emitSniperScopeHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastScopePushMs < 110) return;
    this.lastScopePushMs = now;
    if (!this.sniperScoped) {
      this.callbacks.onSniperScopeChange?.({
        active: false,
        zoomLevel: this.sniperZoomLevel,
        rangeMeters: 0,
        gravityG: this.planet.surfaceGravityG,
        windSpeed: 0,
        windDeg: 0,
        dropMeters: 0,
        driftMeters: 0,
      });
      return;
    }
    this.camera.getWorldDirection(_camForward).normalize();
    const ray = this.castSurfaceShotRay(this.camera.position, _camForward, 420);
    const rangeMeters = Math.round(ray.dist);
    const env = getPlanetBallisticEnv(
      this.planet.id,
      this.planet.surfaceStyle,
      this.planet.surfaceGravityG,
      this.elapsedTime
    );
    const comp = computeSniperScopeCompensation(rangeMeters, 250, env);
    this.callbacks.onSniperScopeChange?.({
      active: true,
      zoomLevel: this.sniperZoomLevel,
      rangeMeters,
      gravityG: this.planet.surfaceGravityG,
      windSpeed: Number(env.windSpeed.toFixed(1)),
      windDeg: Math.round(env.windDeg),
      dropMeters: Number(comp.dropMeters.toFixed(2)),
      driftMeters: Number(comp.driftMeters.toFixed(2)),
    });
  }

  private updateLivingEcosystem(deltaSec: number): void {
    const dt = Math.min(deltaSec, 0.05);
    const maxR = this.isGasGiant
      ? this.getWalkMaxRadius()
      : Math.max(this.getWalkMaxRadius(), Math.hypot(this.playerPos.x, this.playerPos.z) + 260);
    if (this.colonyAlertSec > 0) {
      this.colonyAlertSec = Math.max(0, this.colonyAlertSec - dt);
    }

    for (let i = 0; i < this.floatingIslands.length; i++) {
      const isl = this.floatingIslands[i];
      isl.position.y += Math.sin(this.elapsedTime * 0.65 + i * 1.3) * 0.012;
      isl.rotation.y += dt * 0.025 * (i % 2 === 0 ? 1 : -1);
    }

    const prof = this.ecosystemProfile;
    for (let i = 0; i < this.alienEntities.length; i++) {
      const a = this.alienEntities[i];
      const st = a.state;
      if (!st.alive) continue;
      const res = stepAlienCreature(
        st,
        dt,
        this.playerPos.x,
        this.playerPos.z,
        this.playerSurvival.alive,
        this.lastThreatX,
        this.lastThreatZ,
        this.colonyAlertSec > 0,
        maxR
      );
      if (!st.flying) {
        const hop =
          st.speciesId === 'spore-hopper'
            ? Math.abs(Math.sin(st.animPhase * 1.1)) * 1.45
            : st.speciesId === 'dune-sandworm'
              ? Math.sin(st.animPhase * 0.7) * 0.85
              : 0;
        st.y = this.groundHeightAt(st.x, st.z) + hop;
      }
      a.rig.root.position.set(st.x, st.y, st.z);
      a.rig.root.rotation.y = st.heading;
      if (a.glbRig?.mixer) {
        a.glbRig.play(st.provoked ? 'run' : 'walk');
        a.glbRig.mixer.update(dt);
      }
      const swing = Math.sin(st.animPhase) * (st.flying ? 0.55 : 0.45);
      for (let k = 0; k < a.rig.leftLimbs.length; k++) {
        if (st.speciesId === 'solar-wisp') {
          a.rig.leftLimbs[k].rotation.y += dt * 3.5;
          if (a.rig.rightLimbs[k]) a.rig.rightLimbs[k].rotation.z += dt * 4.2;
        } else if (st.speciesId === 'sky-jelly') {
          a.rig.leftLimbs[k].rotation.x = swing * 0.45;
          if (a.rig.rightLimbs[k]) a.rig.rightLimbs[k].rotation.x = -swing * 0.45;
        } else if (st.flying) {
          a.rig.leftLimbs[k].rotation.z = swing;
          if (a.rig.rightLimbs[k]) a.rig.rightLimbs[k].rotation.z = -swing;
        } else {
          const sign = k % 2 === 0 ? 1 : -1;
          a.rig.leftLimbs[k].rotation.x = swing * sign;
          if (a.rig.rightLimbs[k]) a.rig.rightLimbs[k].rotation.x = -swing * sign;
        }
      }
      if (a.rig.tailSegments && a.rig.tailSegments.length > 0) {
        for (let s = 0; s < a.rig.tailSegments.length; s++) {
          const seg = a.rig.tailSegments[s];
          const wave = Math.sin(st.animPhase * 1.3 - s * 0.65);
          seg.position.x = wave * (st.speciesId === 'dune-sandworm' ? 0.48 : 0.36);
          if (st.speciesId === 'dune-sandworm') {
            seg.position.y = Math.max(0.25, 0.92 * (1 - s * 0.085) + Math.cos(st.animPhase - s * 0.7) * 0.32);
          }
        }
      }
      if (res.attackedPlayer) {
        playWeaponSfx('alien-screech');
        const label =
          st.speciesId === prof.secondarySpecies.speciesId
            ? prof.secondarySpecies.speciesName
            : prof.speciesName;
        this.damagePlayer(st.speciesId === 'dune-sandworm' ? 38 : 18, 'alien-bite', `Mauled by ${label}`);
      }
    }

    this.updateCollapsingBuildings(dt);

    for (let i = 0; i < this.roverEntities.length; i++) {
      if (i === this.drivingVehicleIdx) continue;
      const rv = this.roverEntities[i];
      const st = rv.state;
      if (st.destroyed) continue;
      if (rv.traffic) {
        rv.traffic.flippedTimer = st.flippedTimer;
        rv.traffic.vx = st.vx;
        rv.traffic.vz = st.vz;
        stepEarthTrafficCar(rv.traffic, dt);
        st.x = rv.traffic.x;
        st.z = rv.traffic.z;
        st.yaw = rv.traffic.yaw;
        st.vx = rv.traffic.vx;
        st.vz = rv.traffic.vz;
        st.wheelSpin = rv.traffic.wheelSpin;
        st.flippedTimer = rv.traffic.flippedTimer;
      } else {
        stepColonyRover(st, dt, maxR);
      }
      st.y = this.groundHeightAt(st.x, st.z);
      rv.rig.root.position.set(st.x, st.y, st.z);
      rv.rig.root.rotation.y = st.yaw;
      rv.rig.root.rotation.z = st.flippedTimer > 0 ? 0.55 : 0;
      for (let w = 0; w < rv.rig.wheels.length; w++) {
        rv.rig.wheels[w].rotation.x = st.wheelSpin;
      }
    }
  }

  private damageAlien(idx: number, damage: number, hitPos: THREE.Vector3): void {
    const a = this.alienEntities[idx];
    if (!a || !a.state.alive) return;
    a.state.hp -= damage;
    a.state.provoked = true;
    this.weaponFx.spawnBloodBurst(hitPos, _worldUp, 12, a.state.ichorColorHex);
    this.weaponFx.spawnDebrisBurst(hitPos, a.state.ichorColorHex, 8, 7.5, true);
    if (a.state.hp <= 0) {
      a.state.alive = false;
      a.rig.root.visible = false;
      this.weaponFx.spawnDebrisBurst(hitPos, a.state.ichorColorHex, 14, 10.5, true);
      this.weaponFx.spawnRing(hitPos.x, hitPos.y, hitPos.z, a.state.ichorColorHex, 0.3, 3.6, 0.35, 0.85);
      playWeaponSfx('alien-screech');
      this.callbacks.onHitFeedback?.('kill');
    } else {
      playWeaponSfx('flesh-hit');
      this.callbacks.onHitFeedback?.('body');
    }
  }

  private damageRover(idx: number, damage: number, hitPos: THREE.Vector3): void {
    const rv = this.roverEntities[idx];
    if (!rv || rv.state.destroyed) return;
    rv.state.hp -= damage;
    this.colonyAlertSec = Math.max(this.colonyAlertSec, 14);
    this.weaponFx.spawnRing(hitPos.x, hitPos.y, hitPos.z, 0xf59e0b, 0.3, 2.8, 0.26, 0.85);
    if (rv.state.hp <= 0) {
      rv.state.destroyed = true;
      rv.rig.root.visible = false;
      this.carveCraterAt(rv.state.x, rv.state.z, 7.5, 1.5, 0.85);
      this.weaponFx.spawnDebrisBurst(hitPos, 0x334155, 22, 13.5, false);
      this.handleExplosiveBlast(hitPos, 13, 24, 135, 'rover-blast', 'Exploding Colony Rover');
      playWeaponSfx('structure-collapse');
      this.callbacks.onHitFeedback?.('kill');
    } else {
      this.callbacks.onHitFeedback?.('body');
    }
  }

  private updatePeople(deltaSec: number): void {
    const dt = Math.min(deltaSec, 0.06);
    const gFactor = THREE.MathUtils.clamp(this.planet.surfaceGravityG, 0.32, 2.2);
    const gravity = 15.5 * (0.45 + gFactor * 0.55);
    const maxR = this.isGasGiant
      ? this.getWalkMaxRadius()
      : Math.max(this.getWalkMaxRadius(), Math.hypot(this.playerPos.x, this.playerPos.z) + 260);

    for (const dish of this.radarMeshes) {
      dish.rotation.y += dt * 0.45;
    }

    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (p.combat.gibbed) continue;
      const ph = p.physics;
      const status = stepColonistAlertAndStatus(p.combat, dt);

      if (p.combat.burnTimer > 0) {
        p.torsoMat.color.setHex(0x451a03);
        p.torsoMat.emissive.setHex(0xf97316);
        p.torsoMat.emissiveIntensity = 0.48;
        p.burnPuffAccum += dt;
        if (p.burnPuffAccum >= 0.16) {
          p.burnPuffAccum = 0;
          _hitPos.set(p.pos.x, p.root.position.y + 1.05, p.pos.y);
          _hitDir.set((Math.random() - 0.5) * 0.4, 1, (Math.random() - 0.5) * 0.4);
          this.weaponFx.spawnFlamePuff(_hitPos, _hitDir, 2.8, 0.24, 0.95);
        }
      } else if (p.torsoMat.emissiveIntensity > 0) {
        p.torsoMat.emissiveIntensity = 0;
        if (!p.combat.alive) {
          p.torsoMat.color.setHex(0x27272a);
        }
      }

      if (status.diedFromBurn) {
        p.torsoMat.color.setHex(0x27272a);
        p.torsoMat.emissiveIntensity = 0;
        ph.x = p.pos.x;
        ph.z = p.pos.y;
        ph.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
        ph.bodyYaw = p.facingYaw;
        triggerNpcRagdoll(
          ph,
          (Math.random() - 0.5) * 2.6,
          2.1,
          (Math.random() - 0.5) * 2.6,
          (i * 0.31) % 1
        );
        this.ragdollsTotal++;
        this.callbacks.onHitFeedback?.('kill');
        playWeaponSfx('flesh-hit');
        this.emitColonyStats();
        this.syncDataset();
      }

      p.iceBlock.visible = ph.frozenTimer > 0;
      if (p.bumpCooldown > 0) p.bumpCooldown = Math.max(0, p.bumpCooldown - dt);

      if (p.combat.alive && ph.mode !== 'ragdoll') {
        const pxDx = p.pos.x - this.playerPos.x;
        const pxDz = p.pos.y - this.playerPos.z;
        const bumpReach = COLONIST_RADIUS + PLAYER_RADIUS + 0.24;
        const pDistSq = pxDx * pxDx + pxDz * pxDz;
        if (pDistSq < bumpReach * bumpReach && p.bumpCooldown <= 0) {
          const bump = computeNpcBumpImpulse(
            p.pos.x,
            p.pos.y,
            this.playerPos.x,
            this.playerPos.z,
            this.playerSpeedVx,
            this.playerSpeedVz
          );
          if (bump.triggered) {
            p.waveTimer = 0;
            p.pauseTimer = 0.5;
            p.bumpCooldown = 0.38;
            ph.x = p.pos.x;
            ph.z = p.pos.y;
            ph.y = this.groundHeightAt(p.pos.x, p.pos.y);
            ph.bodyYaw = p.facingYaw;

            if (bump.escalatedToRagdoll) {
              triggerNpcRagdoll(
                ph,
                bump.pushVx * 1.15,
                4.8 + bump.intensity * 3.4,
                bump.pushVz * 1.15,
                (i * 0.37) % 1
              );
              this.ragdollsTotal++;
              this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.28);
              this.weaponFx.spawnRing(ph.x, ph.y + 0.85, ph.z, 0xfbbf24, 0.25, 1.85, 0.32, 0.85);
              playWeaponSfx('npc-ragdoll');
              this.syncDataset();
            } else {
              applyNpcBump(ph, bump.pushVx, bump.pushVz, bump.intensity);
              this.bumpsTotal++;
              this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.08 * bump.intensity);
              this.weaponFx.spawnRing(ph.x, ph.y + 0.85, ph.z, 0xe2e8f0, 0.2, 1.25, 0.26, 0.65);
              playWeaponSfx('npc-bump');
              this.syncDataset();
            }
          }
        }
      }

      if (ph.mode !== 'walk') {
        p.chatTimer = 0;
        p.chatPartnerIdx = -1;
        p.chatBubble.visible = false;
        const { bouncedGround, bouncedWall } = stepNpcPhysics(
          ph,
          dt,
          gravity,
          (x, z) => this.groundHeightAt(x, z),
          this.staticColliders,
          COLONIST_RADIUS,
          maxR,
          p.combat.alive
        );

        if (bouncedGround) {
          const gy = this.groundHeightAt(ph.x, ph.z);
          this.weaponFx.spawnRing(ph.x, gy + 0.05, ph.z, 0xd4d4d8, 0.22, 1.45, 0.28, 0.52);
          playWeaponSfx('npc-bump');
        }
        if (bouncedWall) {
          this.weaponFx.spawnRing(ph.x, ph.y + 0.7, ph.z, 0xf59e0b, 0.2, 1.3, 0.24, 0.65);
          playWeaponSfx('npc-bump');
        }

        if (ph.mode === 'ragdoll') {
          const flySpeed = Math.hypot(ph.vx, ph.vz);
          if (flySpeed > 3.6) {
            for (let j = 0; j < this.people.length; j++) {
              if (j === i) continue;
              const other = this.people[j];
              if (other.combat.gibbed || !other.combat.alive) continue;
              if (other.physics.mode === 'ragdoll' || other.bumpCooldown > 0) continue;
              const ox = other.pos.x - ph.x;
              const oz = other.pos.y - ph.z;
              const dSq = ox * ox + oz * oz;
              if (dSq < 0.92 * 0.92 && Math.abs(ph.y - other.root.position.y) < 1.55) {
                other.bumpCooldown = 0.45;
                other.physics.x = other.pos.x;
                other.physics.z = other.pos.y;
                other.physics.y = this.groundHeightAt(other.pos.x, other.pos.y);
                other.physics.bodyYaw = other.facingYaw;
                if (flySpeed > 7.5) {
                  triggerNpcRagdoll(other.physics, ph.vx * 0.72, 3.6, ph.vz * 0.72, (j * 0.29) % 1);
                  this.ragdollsTotal++;
                  playWeaponSfx('npc-ragdoll');
                } else {
                  applyNpcBump(other.physics, ph.vx * 0.78, ph.vz * 0.78, 0.8);
                  this.bumpsTotal++;
                  playWeaponSfx('npc-bump');
                }
                this.weaponFx.spawnRing(
                  other.physics.x,
                  other.physics.y + 0.8,
                  other.physics.z,
                  0xfbbf24,
                  0.2,
                  1.4,
                  0.26,
                  0.7
                );
              }
            }
          }
        }

        p.pos.set(ph.x, ph.z);
        const gy = this.groundHeightAt(ph.x, ph.z);
        p.root.position.set(ph.x, ph.y, ph.z);
        p.root.rotation.y = ph.bodyYaw;
        p.facingYaw = ph.bodyYaw;

        if (
          !p.combat.alive &&
          ph.mode === 'ragdoll' &&
          !p.combat.bloodPoolSpawned &&
          Math.hypot(ph.vx, ph.vy, ph.vz) < 1.2 &&
          Math.abs(ph.y - gy) < 0.35
        ) {
          const poolHex = this.ecosystemProfile.hasHumanColony
            ? 0x5c070f
            : this.ecosystemProfile.ichorColorHex;
          this.weaponFx.spawnBloodPool(ph.x, gy, ph.z, 1.18, poolHex);
          p.combat.bloodPoolSpawned = true;
        }

        const supineBlend =
          ph.mode === 'ragdoll'
            ? Math.min(1, Math.abs(Math.sin(ph.bodyPitch)) + Math.abs(Math.sin(ph.bodyRoll)) * 0.7)
            : ph.mode === 'recovering'
              ? 1 - ph.recoverProgress
              : 0;
        p.bodyPivot.position.y = THREE.MathUtils.lerp(0.85, 0.26, supineBlend);
        p.bodyPivot.rotation.set(ph.bodyPitch, 0, ph.bodyRoll, 'YXZ');
        if (p.glbRig?.mixer) {
          if (!p.combat.alive) {
            p.glbRig.play('death', true);
          }
          p.glbRig.mixer.update(dt);
        }

        p.leftArmPivot.rotation.set(ph.leftArm.pitch, 0, ph.leftArm.roll);
        p.rightArmPivot.rotation.set(ph.rightArm.pitch, 0, ph.rightArm.roll);
        p.leftLegPivot.rotation.set(ph.leftLeg.pitch, 0, ph.leftLeg.roll);
        p.rightLegPivot.rotation.set(ph.rightLeg.pitch, 0, ph.rightLeg.roll);
        p.headGroup.rotation.set(ph.head.pitch, 0, ph.head.roll);

        const altitude = Math.max(0, ph.y - gy);
        p.shadow.position.y = gy - ph.y + 0.03;
        const shadowScale = Math.max(0.45, 1 - altitude * 0.1);
        p.shadow.scale.setScalar(shadowScale);
        (p.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0.12,
          0.48 - altitude * 0.06
        );

        const pc = this.personColliders[i];
        if (pc) {
          pc.x = ph.x;
          pc.z = ph.z;
          pc.baseY = gy;
          if (!p.combat.alive) {
            pc.radius = 0;
            pc.topY = -999;
          } else {
            pc.radius = COLONIST_RADIUS;
            pc.topY = ph.mode === 'ragdoll' ? gy + 0.45 : gy + 1.75;
          }
        }

        if ((ph.mode as string) === 'walk') {
          p.bodyPivot.position.y = 0.85;
          p.bodyPivot.rotation.set(0, 0, 0);
          p.target.copy(this.pickClearStrollTarget());
          p.pauseTimer = 0.4;
        }
        continue;
      }

      p.bodyPivot.position.y = 0.85;
      p.bodyPivot.rotation.set(0, 0, 0);
      p.shadow.position.y = 0.03;
      p.shadow.scale.setScalar(1);
      (p.shadow.material as THREE.MeshBasicMaterial).opacity = 0.48;
      p.leftArmPivot.rotation.z *= 0.85;
      p.leftLegPivot.rotation.z *= 0.85;
      p.rightLegPivot.rotation.z *= 0.85;
      p.headGroup.rotation.x *= 0.85;
      p.headGroup.rotation.z *= 0.85;

      const isPanicking = p.combat.panicTimer > 0 || p.combat.burnTimer > 0;
      if (p.chatCooldown > 0) {
        p.chatCooldown = Math.max(0, p.chatCooldown - dt);
      }
      if (isPanicking) {
        p.waveTimer = 0;
        p.pauseTimer = 0;
        p.chatTimer = 0;
        p.chatPartnerIdx = -1;
        p.chatBubble.visible = false;
      }

      if (p.chatTimer > 0) {
        const partner = p.chatPartnerIdx >= 0 ? this.people[p.chatPartnerIdx] : null;
        if (
          !partner ||
          !partner.combat.alive ||
          partner.combat.gibbed ||
          partner.physics.mode !== 'walk' ||
          partner.combat.panicTimer > 0
        ) {
          p.chatTimer = 0;
          p.chatPartnerIdx = -1;
          p.chatBubble.visible = false;
        } else {
          p.chatTimer = Math.max(0, p.chatTimer - dt);
          const toPartnerYaw = Math.atan2(
            partner.pos.x - p.pos.x,
            partner.pos.y - p.pos.y
          );
          p.facingYaw += wrapAngleDelta(toPartnerYaw - p.facingYaw) * Math.min(1, dt * 8);
          p.root.rotation.y = p.facingYaw;
          p.leftLegPivot.rotation.x *= 0.85;
          p.rightLegPivot.rotation.x *= 0.85;
          const isSpeakingTurn = Math.floor(p.chatTimer * 1.15) % 2 === (i < p.chatPartnerIdx ? 0 : 1);
          if (isSpeakingTurn) {
            p.rightArmPivot.rotation.x = -0.85 + Math.sin(this.elapsedTime * 7.5 + i) * 0.35;
            p.leftArmPivot.rotation.x = -0.35 + Math.cos(this.elapsedTime * 6.2 + i) * 0.2;
            p.headGroup.rotation.y = Math.sin(this.elapsedTime * 4.2 + i) * 0.14;
            p.chatBubble.visible = true;
            p.chatBubble.position.y = (this.ecosystemProfile.hasHumanColony ? 2.18 : 2.38) + Math.sin(this.elapsedTime * 5 + i) * 0.05;
          } else {
            p.rightArmPivot.rotation.x *= 0.88;
            p.leftArmPivot.rotation.x *= 0.88;
            p.headGroup.rotation.x = Math.sin(this.elapsedTime * 5.2 + i) * 0.16;
            p.chatBubble.visible = false;
          }
          if (p.chatTimer <= 0) {
            p.chatPartnerIdx = -1;
            p.chatBubble.visible = false;
            p.chatCooldown = 12 + (i % 5) * 2;
            p.target.copy(this.pickClearStrollTarget());
          }
          if (p.glbRig?.mixer) {
            p.glbRig.play('idle');
            p.glbRig.mixer.update(dt);
          }
          continue;
        }
      } else if (p.chatBubble.visible) {
        p.chatBubble.visible = false;
      }

      if (p.waveTimer > 0) {
        p.waveTimer = Math.max(0, p.waveTimer - dt);
        const toPlayerYaw = Math.atan2(
          this.playerPos.x - p.pos.x,
          this.playerPos.z - p.pos.y
        );
        p.facingYaw += wrapAngleDelta(toPlayerYaw - p.facingYaw) * Math.min(1, dt * 8);
        p.root.rotation.y = p.facingYaw;

        p.leftLegPivot.rotation.x *= 0.85;
        p.rightLegPivot.rotation.x *= 0.85;
        p.leftArmPivot.rotation.x *= 0.85;
        p.rightArmPivot.rotation.x = -2.35;
        p.rightArmPivot.rotation.z = -0.35 + Math.sin(p.waveTimer * 12) * 0.35;
        if (p.glbRig?.mixer) {
          p.glbRig.play('idle');
          p.glbRig.mixer.update(dt);
        }
        continue;
      }

      p.rightArmPivot.rotation.z *= 0.85;

      if (!isPanicking && p.pauseTimer > 0) {
        p.pauseTimer -= dt;
        p.leftLegPivot.rotation.x *= 0.88;
        p.rightLegPivot.rotation.x *= 0.88;
        p.leftArmPivot.rotation.x *= 0.88;
        p.rightArmPivot.rotation.x *= 0.88;
        p.headGroup.rotation.y = Math.sin(p.pauseTimer * 1.1) * 0.25;
        if (p.glbRig?.mixer) {
          p.glbRig.play('idle');
          p.glbRig.mixer.update(dt);
        }
        continue;
      }

      let moveDirX = 0;
      let moveDirZ = 0;
      let moveSpeed = p.speed;
      if (isPanicking) {
        moveSpeed = p.speed * 2.6;
        const isGuard = i < 3;
        if (isGuard && this.playerSurvival.alive) {
          const gDist = Math.hypot(this.playerPos.x - p.pos.x, this.playerPos.z - p.pos.y);
          if (this.guardFireCooldowns[i] !== undefined) {
            this.guardFireCooldowns[i] -= dt;
            if (this.guardFireCooldowns[i] <= 0 && gDist < 48 && gDist > 3) {
              this.guardFireCooldowns[i] = 1.65 + (i % 3) * 0.3;
              _hitDir
                .set(
                  this.playerPos.x - p.pos.x + (Math.random() - 0.5) * 1.6,
                  this.playerPos.y - 0.3 - (p.root.position.y + 1.3),
                  this.playerPos.z - p.pos.y + (Math.random() - 0.5) * 1.6
                )
                .normalize();
              const boltHex = this.ecosystemProfile.hasHumanColony
                ? 0xf43f5e
                : this.ecosystemProfile.inhabitantGlowHex;
              this.weaponFx.spawnBallisticRound(
                createBallisticRound(
                  p.pos.x,
                  p.root.position.y + 1.3,
                  p.pos.y,
                  _hitDir.x,
                  _hitDir.y,
                  _hitDir.z,
                  76,
                  10,
                  5,
                  true,
                  false,
                  { colorHex: boltHex, radius: 0.18, sourceWeapon: 'enemy-fire' }
                )
              );
              playWeaponSfx('drone-fire');
            }
          }
        } else {
          const shelter = pickColonistShelterTarget(p.pos.x, p.pos.y, this.destructibles);
          if (shelter) {
            const sx = shelter.x - p.pos.x;
            const sz = shelter.z - p.pos.y;
            const sDist = Math.hypot(sx, sz);
            if (sDist > 4.6) {
              p.combat.panicDirX = sx / sDist;
              p.combat.panicDirZ = sz / sDist;
            }
          }
        }
        const rNow = Math.hypot(p.pos.x, p.pos.y);
        if (rNow > maxR - 5) {
          p.combat.panicDirX = -p.pos.x / Math.max(1, rNow);
          p.combat.panicDirZ = -p.pos.y / Math.max(1, rNow);
        }
        const wobble = p.combat.burnTimer > 0 ? Math.sin(this.elapsedTime * 9 + i) * 0.35 : 0;
        const cW = Math.cos(wobble);
        const sW = Math.sin(wobble);
        moveDirX = p.combat.panicDirX * cW - p.combat.panicDirZ * sW;
        moveDirZ = p.combat.panicDirX * sW + p.combat.panicDirZ * cW;
        const mLen = Math.hypot(moveDirX, moveDirZ) || 1;
        moveDirX /= mLen;
        moveDirZ /= mLen;
        p.pos.x += moveDirX * moveSpeed * dt;
        p.pos.y += moveDirZ * moveSpeed * dt;
      } else {
        const dx = p.target.x - p.pos.x;
        const dz = p.target.y - p.pos.y;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.7) {
          p.pauseTimer = 1.6 + Math.random() * 3.2;
          const usePlayerAnchor =
            !this.isGasGiant && Math.hypot(this.playerPos.x, this.playerPos.z) > 130;
          const next = this.pickClearStrollTarget(
            Math.random,
            usePlayerAnchor ? this.playerPos.x : 0,
            usePlayerAnchor ? this.playerPos.z : 0
          );
          p.target.copy(next);
          continue;
        }
        moveDirX = dx / dist;
        moveDirZ = dz / dist;
        const step = Math.min(dist, p.speed * dt);
        p.pos.x += moveDirX * step;
        p.pos.y += moveDirZ * step;
      }

      const hitStatic = resolveAgent2DCollisions(
        p.pos,
        COLONIST_RADIUS,
        this.staticColliders,
        this.staticBoxColliders
      );
      if (hitStatic) {
        if (isPanicking) {
          const rot = (i % 2 === 0 ? 1 : -1) * 1.15;
          const nx = p.combat.panicDirX * Math.cos(rot) - p.combat.panicDirZ * Math.sin(rot);
          const nz = p.combat.panicDirX * Math.sin(rot) + p.combat.panicDirZ * Math.cos(rot);
          p.combat.panicDirX = nx;
          p.combat.panicDirZ = nz;
        } else {
          const usePlayerAnchor =
            !this.isGasGiant && Math.hypot(this.playerPos.x, this.playerPos.z) > 130;
          const next = this.pickClearStrollTarget(
            Math.random,
            usePlayerAnchor ? this.playerPos.x : 0,
            usePlayerAnchor ? this.playerPos.z : 0
          );
          p.target.copy(next);
        }
      }

      const pxDx = p.pos.x - this.playerPos.x;
      const pxDz = p.pos.y - this.playerPos.z;
      const minPlayerSep = COLONIST_RADIUS + PLAYER_RADIUS;
      const pDistSq = pxDx * pxDx + pxDz * pxDz;
      if (pDistSq > 1e-6 && pDistSq < minPlayerSep * minPlayerSep) {
        const pDist = Math.sqrt(pDistSq);
        const push = minPlayerSep - pDist;
        p.pos.x += (pxDx / pDist) * push;
        p.pos.y += (pxDz / pDist) * push;
        resolveAgent2DCollisions(
          p.pos,
          COLONIST_RADIUS,
          this.staticColliders,
          this.staticBoxColliders
        );
      }

      for (let j = 0; j < i; j++) {
        const other = this.people[j];
        if (other.combat.gibbed || !other.combat.alive || other.physics.mode === 'ragdoll') continue;
        const ox = p.pos.x - other.pos.x;
        const oz = p.pos.y - other.pos.y;
        const minPair = COLONIST_RADIUS * 2.15;
        const chatReach = minPair * 1.45;
        const oDistSq = ox * ox + oz * oz;
        if (oDistSq > 1e-6 && oDistSq < chatReach * chatReach) {
          const oDist = Math.sqrt(oDistSq);
          if (oDist < minPair) {
            const halfPush = (minPair - oDist) * 0.52;
            const nx = ox / oDist;
            const nz = oz / oDist;
            p.pos.x += nx * halfPush;
            p.pos.y += nz * halfPush;
            other.pos.x -= nx * halfPush;
            other.pos.y -= nz * halfPush;
          }
          const otherPanicking = other.combat.panicTimer > 0 || other.combat.burnTimer > 0;
          if (
            canStartNpcChat(
              p.combat.alive,
              isPanicking,
              p.chatTimer,
              p.chatCooldown,
              other.combat.alive,
              otherPanicking,
              other.chatTimer,
              other.chatCooldown
            )
          ) {
            const duration = 3.4 + ((i + j) % 4) * 0.45;
            p.chatTimer = duration;
            p.chatPartnerIdx = j;
            other.chatTimer = duration;
            other.chatPartnerIdx = i;
            if (this.speechBubbleMats.length > 0) {
              const matIdxA = (i + Math.floor(this.elapsedTime)) % this.speechBubbleMats.length;
              const matIdxB = (matIdxA + 1) % this.speechBubbleMats.length;
              p.chatBubble.material = this.speechBubbleMats[matIdxA];
              other.chatBubble.material = this.speechBubbleMats[matIdxB];
            }
          }
        }
      }

      const gy = this.groundHeightAt(p.pos.x, p.pos.y);
      p.root.position.set(p.pos.x, gy, p.pos.y);
      ph.x = p.pos.x;
      ph.y = gy;
      ph.z = p.pos.y;
      ph.bodyYaw = p.facingYaw;

      const pc = this.personColliders[i];
      if (pc) {
        pc.x = p.pos.x;
        pc.z = p.pos.y;
        pc.baseY = gy;
        pc.radius = COLONIST_RADIUS;
        pc.topY = gy + 1.75;
      }

      const moveYaw = Math.atan2(moveDirX, moveDirZ);
      p.facingYaw += wrapAngleDelta(moveYaw - p.facingYaw) * Math.min(1, dt * (isPanicking ? 11 : 6));
      p.root.rotation.y = p.facingYaw;

      p.walkPhase += dt * moveSpeed * 4.4;
      const swing = Math.sin(p.walkPhase) * (isPanicking ? 0.9 : 0.55);
      p.leftLegPivot.rotation.x = swing;
      p.rightLegPivot.rotation.x = -swing;
      if (isPanicking) {
        p.leftArmPivot.rotation.x = -2.35 + Math.sin(p.walkPhase * 1.35) * 0.45;
        p.rightArmPivot.rotation.x = -2.35 - Math.sin(p.walkPhase * 1.35) * 0.45;
        p.leftArmPivot.rotation.z = 0.34;
        p.rightArmPivot.rotation.z = -0.34;
      } else {
        p.leftArmPivot.rotation.x = -swing * 0.75;
        p.rightArmPivot.rotation.x = swing * 0.75;
      }
      p.headGroup.rotation.y *= 0.9;
      if (p.glbRig?.mixer) {
        p.glbRig.play(isPanicking ? 'run' : 'walk');
        p.glbRig.mixer.update(dt);
      }
    }

    for (let i = 0; i < this.people.length; i++) {
      const striker = this.people[i];
      if (striker.combat.gibbed) continue;
      const sm = striker.physics.mode;
      if (sm !== 'ragdoll' && !(sm === 'bumped' && striker.physics.frozenTimer > 0)) continue;
      for (let j = 0; j < this.people.length; j++) {
        if (i === j) continue;
        const victim = this.people[j];
        if (victim.combat.gibbed || !victim.combat.alive || victim.physics.mode === 'ragdoll') continue;
        victim.physics.x = victim.pos.x;
        victim.physics.z = victim.pos.y;
        victim.physics.y = Math.max(victim.root.position.y, this.groundHeightAt(victim.pos.x, victim.pos.y));
        if (applyRagdollDominoCollision(striker.physics, victim.physics)) {
          this.ragdollsTotal++;
          playWeaponSfx('npc-ragdoll');
        }
      }
    }
  }

  private emitColonyStats(): void {
    let alive = 0;
    for (let i = 0; i < this.people.length; i++) {
      if (this.people[i].combat.alive) alive++;
    }
    let intactStructures = 0;
    let totalStructures = 0;
    for (let i = 0; i < this.destructibles.length; i++) {
      const s = this.destructibles[i];
      if (s.kind === 'biodome' || s.kind === 'beacon') {
        totalStructures++;
        if (!s.destroyed) intactStructures++;
      }
    }
    this.callbacks.onColonyStatsChange?.({
      alive,
      total: this.people.length,
      intactStructures,
      totalStructures,
      plantedC4: this.weaponFx ? this.weaponFx.getPlantedC4Count() : 0,
    });
  }

  private getNpcAttachPos = (npcIdx: number, out: THREE.Vector3): boolean => {
    const p = this.people[npcIdx];
    if (!p || p.combat.gibbed) return false;
    const attachOffsetY = p.physics.mode === 'ragdoll' ? 0.28 : 0.96;
    out.set(p.pos.x, p.root.position.y + attachOffsetY, p.pos.y);
    return true;
  };

  private triggerPanicAround(x: number, z: number, radius = 24): void {
    for (let i = 0; i < this.people.length; i++) {
      this.panicPosScratch[i].x = this.people[i].pos.x;
      this.panicPosScratch[i].z = this.people[i].pos.y;
    }
    triggerColonyPanic(this.panicStatesScratch, this.panicPosScratch, x, z, radius, 6.0);
  }

  private carveCraterAt(
    cx: number,
    cz: number,
    radius: number,
    depth: number,
    scorch: number
  ): void {
    if (this.isGasGiant) {
      this.weaponFx.spawnRing(cx, 0.08, cz, 0x1e293b, 0.4, radius * 0.55, 1.4, 0.72);
      _hitPos.set(cx, 0.35, cz);
      this.weaponFx.spawnDebrisBurst(_hitPos, 0x475569, 8, 9, false);
      return;
    }
    if (this.chunkManager) {
      this.chunkManager.carveCrater(cx, cz, radius, depth, scorch);
    }
    const lampBlastR = radius + 4.5;
    for (let i = 0; i < this.earthLampProps.length; i++) {
      const lp = this.earthLampProps[i];
      if (lp.fallen) continue;
      const dx = lp.x - cx;
      const dz = lp.z - cz;
      const d = Math.hypot(dx, dz);
      if (d <= lampBlastR) {
        lp.fallen = true;
        const inv = 1 / Math.max(0.1, d);
        lp.fallDirX = dx * inv;
        lp.fallDirZ = dz * inv;
        _hitPos.set(lp.x, lp.baseY + 2.4, lp.z);
        this.weaponFx.spawnDebrisBurst(_hitPos, 0xfbbf24, 6, 8, false);
      }
    }
    if (
      this.plazaRingMesh &&
      this.plazaRingMesh.visible &&
      Math.hypot(cx, cz) < 13.5 + radius * 0.55
    ) {
      this.plazaRingMesh.visible = false;
      _hitPos.set(cx, this.groundHeightAt(cx, cz) + 0.5, cz);
      this.weaponFx.spawnDebrisBurst(_hitPos, 0xd4a04a, 10, 9.5, false);
    }
  }

  private spawnEarthStreetProps(): void {
    const barrelGeo = new THREE.CylinderGeometry(0.42, 0.44, 1.18, 12);
    const bandGeo = new THREE.CylinderGeometry(0.445, 0.445, 0.22, 12);
    const hydrantGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.82, 10);
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.42,
      metalness: 0.45,
    });
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.2,
      roughness: 0.35,
    });
    const hydrantMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.36,
      metalness: 0.55,
    });
    this.disposables.push(barrelGeo, bandGeo, hydrantGeo, barrelMat, bandMat, hydrantMat);

    const spots: [number, number][] = [
      [-15, -15], [15, -15], [-15, 15], [15, 15],
      [-29, -15], [29, -15], [-29, 15], [29, 15],
      [-15, -29], [15, -29], [-15, 29], [15, 29],
      [-59, -15], [59, -15], [-59, 15], [59, 15],
      [-15, -59], [15, -59], [-15, 59], [15, 59],
    ];
    for (let i = 0; i < spots.length; i++) {
      const [px, pz] = spots[i];
      const py = this.groundHeightAt(px, pz);
      const isBarrel = i % 3 !== 2;
      const g = new THREE.Group();
      if (isBarrel) {
        const body = new THREE.Mesh(barrelGeo, barrelMat);
        body.position.y = 0.59;
        const band = new THREE.Mesh(bandGeo, bandMat);
        band.position.y = 0.62;
        g.add(body, band);
      } else {
        const body = new THREE.Mesh(hydrantGeo, hydrantMat);
        body.position.y = 0.41;
        g.add(body);
      }
      g.position.set(px, py, pz);
      this.scene.add(g);
      this.streetProps.push({
        kind: isBarrel ? 'barrel' : 'hydrant',
        mesh: g,
        x: px,
        y: py,
        z: pz,
        detonated: false,
      });
    }
  }

  private triggerStreetPropsInRadius(cx: number, cz: number, radius: number): void {
    const rSq = (radius + 1.1) * (radius + 1.1);
    for (let i = 0; i < this.streetProps.length; i++) {
      const sp = this.streetProps[i];
      if (sp.detonated) continue;
      const dx = sp.x - cx;
      const dz = sp.z - cz;
      if (dx * dx + dz * dz > rSq) continue;
      sp.detonated = true;
      sp.mesh.visible = false;
      _hitPos.set(sp.x, sp.y + 0.6, sp.z);
      if (sp.kind === 'barrel') {
        this.weaponFx.spawnRing(sp.x, sp.y + 0.2, sp.z, 0xf97316, 0.5, 11, 0.44, 0.95);
        this.weaponFx.spawnDebrisBurst(_hitPos, 0xf97316, 18, 14, false);
        this.carveCraterAt(sp.x, sp.z, 4.5, 0.85, 0.9);
        this.handleExplosiveBlast(_hitPos, 11.5, 22, 110, 'fuel-barrel', 'Fuel Barrel Blast');
        playWeaponSfx('c4-detonate');
      } else {
        this.weaponFx.spawnRing(sp.x, sp.y + 0.25, sp.z, 0x38bdf8, 0.4, 7.5, 0.55, 0.9);
        this.weaponFx.spawnDebrisBurst(_hitPos, 0x7dd3fc, 22, 15, false);
        playWeaponSfx('cryo-freeze');
      }
    }
  }

  private spawnRubbleMound(x: number, y: number, z: number, radius: number): void {
    if (!this.rubbleGeo) {
      this.rubbleGeo = new THREE.DodecahedronGeometry(1, 1);
      this.rubbleMat = new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.94,
        metalness: 0.08,
      });
      this.disposables.push(this.rubbleGeo, this.rubbleMat);
    }
    const mound = new THREE.Mesh(this.rubbleGeo, this.rubbleMat!);
    mound.scale.set(radius * 0.95, Math.max(1.2, radius * 0.28), radius * 0.95);
    mound.position.set(x, y + 0.15, z);
    mound.rotation.y = (x * 0.37 + z * 0.71) % (Math.PI * 2);
    this.scene.add(mound);
    this.rubbleMeshes.push(mound);
  }

  private updateCollapsingBuildings(dt: number): void {
    for (let i = this.collapsingBuildings.length - 1; i >= 0; i--) {
      const cb = this.collapsingBuildings[i];
      cb.age += dt;
      const t = Math.min(1, cb.age / cb.duration);
      const ease = t * t;
      cb.rig.group.position.y = cb.initY - cb.height * 0.82 * ease;
      cb.rig.group.rotation.set(
        cb.tiltDirZ * cb.maxTilt * ease,
        cb.initRotY,
        -cb.tiltDirX * cb.maxTilt * ease
      );
      cb.dustAccum += dt;
      if (cb.dustAccum >= 0.24) {
        cb.dustAccum = 0;
        _hitPos.set(
          cb.x + (Math.random() - 0.5) * 4,
          cb.initY + 1.2,
          cb.z + (Math.random() - 0.5) * 4
        );
        this.weaponFx.spawnDebrisBurst(_hitPos, 0x94a3b8, 6, 8.5, false);
      }
      if (t >= 1) {
        cb.rig.group.visible = false;
        this.collapsingBuildings.splice(i, 1);
      }
    }
  }

  private damageStructuresAt(cx: number, cz: number, radius: number, damage: number): boolean {
    this.triggerStreetPropsInRadius(cx, cz, radius);
    const streamedDestroyed = this.chunkManager
      ? this.chunkManager.damageStreamedPropsAt(cx, cz, radius)
      : 0;
    if (streamedDestroyed > 0) {
      _hitPos.set(cx, this.groundHeightAt(cx, cz) + 1.1, cz);
      this.weaponFx.spawnDebrisBurst(
        _hitPos,
        new THREE.Color(this.planet.palette[1]).getHex(),
        Math.min(14, streamedDestroyed * 4),
        9.0,
        false
      );
    }
    const events = applyStructureBlastDamage(this.destructibles, cx, cz, radius, damage);
    if (events.length === 0) return streamedDestroyed > 0;

    let anyMajorChanged = false;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const s = ev.structure;
      _hitPos.set(s.x, s.y + 1.6, s.z);

      if (ev.brokeGlass) {
        if (this.domeInstMeshes) {
          this.domeInstMeshes.domes.setMatrixAt(s.instanceIndex, _zeroScaleMat);
          this.domeInstMeshes.domes.instanceMatrix.needsUpdate = true;
          this.weaponFx.spawnDebrisBurst(_hitPos, 0x7dd3fc, 14, 10.5, false);
          playWeaponSfx('glass-shatter');
        } else if (this.alienSiteRigs[s.instanceIndex]) {
          const rig = this.alienSiteRigs[s.instanceIndex];
          if (rig.canopyMesh) rig.canopyMesh.visible = false;
          this.weaponFx.spawnDebrisBurst(_hitPos, rig.glowColorHex, 14, 10.5, false);
          playWeaponSfx('glass-shatter');
        }
      }

      if (ev.destroyedNow) {
        for (let k = 0; k < s.colliderIndices.length; k++) {
          const col = this.staticColliders[s.colliderIndices[k]];
          if (col) {
            col.radius = 0;
            col.topY = -999;
          }
        }
        if (s.boxColliderIndices) {
          for (let k = 0; k < s.boxColliderIndices.length; k++) {
            const box = this.staticBoxColliders[s.boxColliderIndices[k]];
            if (box) {
              box.halfW = 0;
              box.halfD = 0;
              box.topY = -999;
            }
          }
        }
        if (s.kind === 'biodome' && this.domeInstMeshes) {
          anyMajorChanged = true;
          const idx = s.instanceIndex;
          const dm = this.domeInstMeshes;
          dm.shadows.setMatrixAt(idx, _zeroScaleMat);
          dm.plinths.setMatrixAt(idx, _zeroScaleMat);
          dm.cores.setMatrixAt(idx, _zeroScaleMat);
          dm.domes.setMatrixAt(idx, _zeroScaleMat);
          dm.airlocks.setMatrixAt(idx, _zeroScaleMat);
          dm.doors.setMatrixAt(idx, _zeroScaleMat);
          dm.masts.setMatrixAt(idx, _zeroScaleMat);
          for (let r = 0; r < 3; r++) {
            dm.ribs.setMatrixAt(idx * 3 + r, _zeroScaleMat);
          }
          dm.shadows.instanceMatrix.needsUpdate = true;
          dm.plinths.instanceMatrix.needsUpdate = true;
          dm.cores.instanceMatrix.needsUpdate = true;
          dm.domes.instanceMatrix.needsUpdate = true;
          dm.airlocks.instanceMatrix.needsUpdate = true;
          dm.doors.instanceMatrix.needsUpdate = true;
          dm.masts.instanceMatrix.needsUpdate = true;
          dm.ribs.instanceMatrix.needsUpdate = true;
          if (this.domeDishMounts[idx]) {
            this.domeDishMounts[idx].visible = false;
          }
          this.weaponFx.spawnDebrisBurst(_hitPos, 0xdce3ec, 14, 11.5, false);
          this.weaponFx.spawnDebrisBurst(_hitPos, 0x334155, 10, 9.5, false);
          playWeaponSfx('structure-collapse');
        } else if (s.kind === 'biodome' && this.alienSiteRigs[s.instanceIndex]) {
          anyMajorChanged = true;
          const rig = this.alienSiteRigs[s.instanceIndex];
          const initPos = this.alienSiteInitPos[s.instanceIndex] ?? {
            y: rig.group.position.y,
            rotY: rig.group.rotation.y,
          };
          const dx = s.x - cx;
          const dz = s.z - cz;
          const dLen = Math.hypot(dx, dz) || 1;
          this.collapsingBuildings.push({
            rig,
            initY: initPos.y,
            initRotY: initPos.rotY,
            x: s.x,
            z: s.z,
            height: Math.max(10, rig.roofTopY || s.radius * 2.4),
            tiltDirX: dx / dLen,
            tiltDirZ: dz / dLen,
            age: 0,
            duration: 2.2,
            maxTilt: 0.64 + ((s.instanceIndex * 0.13) % 0.28),
            dustAccum: 0,
          });
          this.spawnRubbleMound(s.x, s.y, s.z, s.radius);
          this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.28);
          this.weaponFx.spawnDebrisBurst(_hitPos, rig.debrisColorHex, 18, 12.5, false);
          this.weaponFx.spawnDebrisBurst(_hitPos, rig.glowColorHex, 12, 10.5, false);
          playWeaponSfx('structure-collapse');
        } else if (s.kind === 'beacon' && this.beaconGroup) {
          anyMajorChanged = true;
          this.beaconGroup.visible = false;
          this.weaponFx.spawnDebrisBurst(_hitPos, 0xd69e46, 12, 11.0, false);
          this.weaponFx.spawnDebrisBurst(_hitPos, 0xdce3ec, 8, 9.0, false);
          playWeaponSfx('structure-collapse');
        } else {
          for (let mIdx = 0; mIdx < this.propInstMeshes.length; mIdx++) {
            const pm = this.propInstMeshes[mIdx];
            pm.setMatrixAt(s.instanceIndex, _zeroScaleMat);
            pm.instanceMatrix.needsUpdate = true;
          }
          const colorHex =
            s.kind === 'tree'
              ? 0x5c4028
              : s.kind === 'crystal'
                ? 0x9ad0f5
                : new THREE.Color(this.planet.palette[1]).getHex();
          this.weaponFx.spawnDebrisBurst(_hitPos, colorHex, 7, 8.5, false);
          if (s.kind === 'tree') {
            this.weaponFx.spawnDebrisBurst(_hitPos, 0x3f7a44, 5, 7.5, false);
          }
          playWeaponSfx(s.kind === 'crystal' ? 'glass-shatter' : 'structure-collapse');
        }
      }
    }

    if (anyMajorChanged) {
      this.emitColonyStats();
    }
    return true;
  }

  private damageColonist(
    idx: number,
    baseDamage: number,
    hitPos: THREE.Vector3,
    dir: THREE.Vector3,
    isExplosive: boolean,
    allowDismember: boolean,
    impulse: number,
    upBoost = 4.6,
    spawnBlood = true
  ): boolean {
    const p = this.people[idx];
    if (!p || p.combat.gibbed) return false;

    const wasFrozen = p.physics.frozenTimer > 0;
    const outcome = evaluateSurfaceHit(
      p.combat,
      baseDamage,
      hitPos.y - p.root.position.y,
      isExplosive,
      wasFrozen,
      allowDismember
    );
    if (!outcome.applied) return false;

    this.callbacks.onHitFeedback?.(
      outcome.isHeadshot ? 'headshot' : outcome.killed ? 'kill' : 'body'
    );

    const ichorHex = this.ecosystemProfile.hasHumanColony
      ? 0x991b1b
      : this.ecosystemProfile.ichorColorHex;
    p.chatTimer = 0;
    p.chatPartnerIdx = -1;
    p.chatBubble.visible = false;

    if (spawnBlood || outcome.killed || outcome.cryoShattered) {
      this.weaponFx.spawnBloodBurst(
        hitPos,
        dir,
        outcome.isHeadshot || outcome.killed ? 18 : 10,
        outcome.cryoShattered ? 0x67e8f9 : ichorHex
      );
    }

    if (outcome.dismemberedPart === 'head') {
      p.headGroup.visible = false;
      if (p.glbRig) {
        collapseCharacterHeadBone(p.glbRig.model);
      }
      this.weaponFx.spawnDebrisBurst(hitPos, ichorHex, 3, 7.8, true);
      playWeaponSfx('headshot-pop');
    } else if (outcome.dismemberedPart === 'leftArm') {
      p.leftArmPivot.visible = false;
      this.weaponFx.spawnDebrisBurst(hitPos, ichorHex, 2, 6.8, true);
    } else if (outcome.dismemberedPart === 'rightArm') {
      p.rightArmPivot.visible = false;
      this.weaponFx.spawnDebrisBurst(hitPos, ichorHex, 2, 6.8, true);
    }

    if (outcome.gibbed) {
      p.root.visible = false;
      p.physics.frozenTimer = 0;
      p.iceBlock.visible = false;
      const pc = this.personColliders[idx];
      if (pc) {
        pc.radius = 0;
        pc.topY = -999;
      }
      this.weaponFx.spawnDebrisBurst(
        hitPos,
        outcome.cryoShattered ? 0x67e8f9 : ichorHex,
        8,
        9.6,
        true
      );
      if (outcome.cryoShattered) {
        this.weaponFx.spawnDebrisBurst(hitPos, ichorHex, 5, 8.2, true);
        playWeaponSfx('cryo-shatter');
      }
      const gy = this.groundHeightAt(p.pos.x, p.pos.y);
      const poolHex = this.ecosystemProfile.hasHumanColony
        ? 0x5c070f
        : this.ecosystemProfile.ichorColorHex;
      this.weaponFx.spawnBloodPool(p.pos.x, gy, p.pos.y, 1.35, poolHex);
      this.weaponFx.spawnBloodPool(p.pos.x + 0.55, gy, p.pos.y - 0.42, 0.85, poolHex);
      p.combat.bloodPoolSpawned = true;
      playWeaponSfx('gib-splat');
    } else if (outcome.killed) {
      p.physics.frozenTimer = 0;
      p.iceBlock.visible = false;
      p.physics.x = p.pos.x;
      p.physics.z = p.pos.y;
      p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
      p.physics.bodyYaw = p.facingYaw;
      const spd = Math.max(4.5, impulse);
      triggerNpcRagdoll(
        p.physics,
        dir.x * spd,
        Math.max(2.6, upBoost),
        dir.z * spd,
        (idx * 0.43) % 1
      );
      this.ragdollsTotal++;
      if (outcome.dismemberedPart !== 'head') {
        playWeaponSfx(outcome.isHeadshot ? 'headshot-pop' : 'flesh-hit');
      }
    } else {
      if (impulse >= 11) {
        p.physics.x = p.pos.x;
        p.physics.z = p.pos.y;
        p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
        p.physics.bodyYaw = p.facingYaw;
        triggerNpcRagdoll(
          p.physics,
          dir.x * impulse * 0.8,
          Math.max(3.2, upBoost * 0.75),
          dir.z * impulse * 0.8,
          (idx * 0.37) % 1
        );
        this.ragdollsTotal++;
      } else if (impulse > 0) {
        p.physics.x = p.pos.x;
        p.physics.z = p.pos.y;
        p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
        p.physics.bodyYaw = p.facingYaw;
        applyNpcBump(p.physics, dir.x * impulse * 0.45, dir.z * impulse * 0.45, 0.75);
        this.bumpsTotal++;
      }
      if (spawnBlood) {
        playWeaponSfx('flesh-hit');
      }
    }

    this.triggerPanicAround(hitPos.x, hitPos.z, 26);
    this.emitColonyStats();
    this.syncDataset();
    return true;
  }

  private castSurfaceShotRay(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxRange: number
  ): {
    kind: 'none' | 'head' | 'body' | 'structure' | 'ground';
    dist: number;
    npcIdx: number;
    hitX: number;
    hitY: number;
    hitZ: number;
  } {
    let bestKind: 'none' | 'head' | 'body' | 'structure' | 'ground' = 'none';
    let bestDist = maxRange;
    let bestNpcIdx = -1;
    let bestX = origin.x + dir.x * maxRange;
    let bestY = origin.y + dir.y * maxRange;
    let bestZ = origin.z + dir.z * maxRange;

    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (p.combat.gibbed || !p.combat.alive) continue;
      const baseY = p.root.position.y;

      const hx = p.pos.x;
      const hy = baseY + 1.48;
      const hz = p.pos.y;
      const ocx = origin.x - hx;
      const ocy = origin.y - hy;
      const ocz = origin.z - hz;
      const b = ocx * dir.x + ocy * dir.y + ocz * dir.z;
      const c = ocx * ocx + ocy * ocy + ocz * ocz - 0.30 * 0.30;
      const disc = b * b - c;
      if (disc >= 0) {
        const t = -b - Math.sqrt(disc);
        if (t > 0.25 && t < bestDist) {
          bestDist = t;
          bestKind = 'head';
          bestNpcIdx = i;
          bestX = origin.x + dir.x * t;
          bestY = Math.max(baseY + 1.38, origin.y + dir.y * t);
          bestZ = origin.z + dir.z * t;
          continue;
        }
      }

      const dHorizSq = dir.x * dir.x + dir.z * dir.z;
      if (dHorizSq > 1e-5) {
        const rx = origin.x - p.pos.x;
        const rz = origin.z - p.pos.y;
        const hb = rx * dir.x + rz * dir.z;
        const hc = rx * rx + rz * rz - 0.56 * 0.56;
        const hDisc = hb * hb - dHorizSq * hc;
        if (hDisc >= 0) {
          const t = (-hb - Math.sqrt(hDisc)) / dHorizSq;
          if (t > 0.25 && t < bestDist) {
            const hyTest = origin.y + dir.y * t;
            if (hyTest >= baseY - 0.05 && hyTest <= baseY + 1.35) {
              bestDist = t;
              bestKind = 'body';
              bestNpcIdx = i;
              bestX = origin.x + dir.x * t;
              bestY = Math.min(baseY + 1.28, hyTest);
              bestZ = origin.z + dir.z * t;
            }
          }
        }
      }
    }

    const dHorizSq = dir.x * dir.x + dir.z * dir.z;
    if (dHorizSq > 1e-5) {
      for (let i = 0; i < this.staticColliders.length; i++) {
        const col = this.staticColliders[i];
        if (col.radius <= 0.01) continue;
        const rx = origin.x - col.x;
        const rz = origin.z - col.z;
        const hb = rx * dir.x + rz * dir.z;
        const rPad = col.radius + 0.15;
        const hc = rx * rx + rz * rz - rPad * rPad;
        const hDisc = hb * hb - dHorizSq * hc;
        if (hDisc >= 0) {
          const t = (-hb - Math.sqrt(hDisc)) / dHorizSq;
          if (t > 0.3 && t < bestDist) {
            const hyTest = origin.y + dir.y * t;
            if (hyTest >= col.baseY - 0.1 && hyTest <= col.topY + 0.2) {
              bestDist = t;
              bestKind = 'structure';
              bestNpcIdx = -1;
              bestX = origin.x + dir.x * t;
              bestY = hyTest;
              bestZ = origin.z + dir.z * t;
            }
          }
        }
      }
      for (let i = 0; i < this.staticBoxColliders.length; i++) {
        const box = this.staticBoxColliders[i];
        if (box.halfW <= 0.01 || box.halfD <= 0.01) continue;
        const endX = origin.x + dir.x * bestDist;
        const endY = origin.y + dir.y * bestDist;
        const endZ = origin.z + dir.z * bestDist;
        const frac = intersectSegmentObb(
          origin.x,
          origin.y,
          origin.z,
          endX,
          endY,
          endZ,
          box.cx,
          box.cz,
          box.halfW,
          box.halfD,
          box.rotY,
          box.baseY,
          box.topY,
          0.12
        );
        if (frac >= 0) {
          const t = frac * bestDist;
          if (t > 0.3 && t < bestDist) {
            bestDist = t;
            bestKind = 'structure';
            bestNpcIdx = -1;
            bestX = origin.x + dir.x * t;
            bestY = origin.y + dir.y * t;
            bestZ = origin.z + dir.z * t;
          }
        }
      }
    }

    const stepSize = 1.6;
    let prevT = 0.4;
    for (let t = stepSize; t <= bestDist; t += stepSize) {
      const gx = origin.x + dir.x * t;
      const gy = origin.y + dir.y * t;
      const gz = origin.z + dir.z * t;
      const rawTerrY = this.groundHeightAt(gx, gz);
      const terrY = this.hasLiquidOcean && rawTerrY < -1.65 ? -1.65 : rawTerrY;
      if (gy <= terrY) {
        let lo = prevT;
        let hi = t;
        for (let k = 0; k < 4; k++) {
          const mid = (lo + hi) * 0.5;
          const mx = origin.x + dir.x * mid;
          const my = origin.y + dir.y * mid;
          const mz = origin.z + dir.z * mid;
          const rawMidY = this.groundHeightAt(mx, mz);
          const midTerrY = this.hasLiquidOcean && rawMidY < -1.65 ? -1.65 : rawMidY;
          if (my <= midTerrY) hi = mid;
          else lo = mid;
        }
        bestDist = hi;
        bestKind = 'ground';
        bestNpcIdx = -1;
        bestX = origin.x + dir.x * hi;
        bestZ = origin.z + dir.z * hi;
        const rawEndY = this.groundHeightAt(bestX, bestZ);
        bestY = (this.hasLiquidOcean && rawEndY < -1.65 ? -1.65 : rawEndY) + 0.06;
        break;
      }
      prevT = t;
    }

    return {
      kind: bestKind,
      dist: bestDist,
      npcIdx: bestNpcIdx,
      hitX: bestX,
      hitY: bestY,
      hitZ: bestZ,
    };
  }

  public detonateStickyC4(): number {
    const count = this.weaponFx.detonateAllC4(this.getNpcAttachPos, (pt) => {
      this.carveCraterAt(pt.x, pt.z, 10, 2.1, 0.92);
      this.damageStructuresAt(pt.x, pt.z, 14, 165);
      this.handleExplosiveBlast(pt, 14, 26, 145, 'sticky-c4', 'Own Sticky C4');
    });
    if (count > 0) {
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.68);
      playWeaponSfx('c4-detonate');
      this.emitColonyStats();
      this.syncDataset();
    }
    return count;
  }

  private releaseRepulsor(): void {
    if (!this.repulsorCharging) return;
    const chargedSec = this.repulsorChargeSec;
    const useCursor = this.repulsorChargeUseCursor;
    this.repulsorCharging = false;
    this.repulsorChargeSec = 0;
    if (this.lastReportedRepulsorCharge !== 0) {
      this.lastReportedRepulsorCharge = 0;
      this.callbacks.onRepulsorChargeChange?.(0);
    }
    if (this.activeWeapon !== 'force-shove') return;
    const spec = getSurfaceWeapon('force-shove');
    if (!spec) return;

    const now = performance.now();
    if (now - this.lastFireMs < spec.cooldownSec * 1000) return;
    this.lastFireMs = now;
    this.shotsFiredTotal++;
    this.weaponViewmodel?.triggerFire();

    if (chargedSec >= 0.35) {
      const feetY = this.playerPos.y - EYE_HEIGHT + 0.14;
      const slamRadius = 24;
      this.weaponFx.spawnRing(
        this.playerPos.x,
        feetY,
        this.playerPos.z,
        0xf43f5e,
        0.65,
        slamRadius,
        0.78,
        0.95
      );
      this.weaponFx.spawnRing(
        this.playerPos.x,
        feetY + 0.72,
        this.playerPos.z,
        0xfde68a,
        0.55,
        slamRadius * 0.86,
        0.66,
        0.82
      );
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.48);
      playWeaponSfx('seismic-slam');
      this.damageStructuresAt(this.playerPos.x, this.playerPos.z, 18, 85);
      for (let i = 0; i < this.alienEntities.length; i++) {
        const st = this.alienEntities[i].state;
        if (!st.alive) continue;
        const d = Math.hypot(st.x - this.playerPos.x, st.z - this.playerPos.z);
        if (d <= slamRadius) {
          _hitPos.set(st.x, st.y + 0.8, st.z);
          this.damageAlien(i, Math.round(62 * (1 - (d / slamRadius) * 0.42)), _hitPos);
        }
      }
      for (let i = 0; i < this.roverEntities.length; i++) {
        const st = this.roverEntities[i].state;
        if (st.destroyed) continue;
        const d = Math.hypot(st.x - this.playerPos.x, st.z - this.playerPos.z);
        if (d <= slamRadius) {
          st.flippedTimer = 2.6;
          _hitPos.set(st.x, st.y + 1, st.z);
          this.damageRover(i, Math.round(54 * (1 - (d / slamRadius) * 0.42)), _hitPos);
        }
      }

      for (let i = 0; i < this.people.length; i++) {
        const p = this.people[i];
        if (p.combat.gibbed) continue;
        const dx = p.pos.x - this.playerPos.x;
        const dz = p.pos.y - this.playerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= slamRadius) {
          const nx = dist > 0.01 ? dx / dist : Math.cos(i);
          const nz = dist > 0.01 ? dz / dist : Math.sin(i);
          const falloff = 1 - (dist / slamRadius) * 0.42;
          _hitPos.set(p.pos.x, p.root.position.y + 0.95, p.pos.y);
          _hitDir.set(nx, 0.45, nz).normalize();
          if (p.combat.alive) {
            this.damageColonist(
              i,
              Math.round(58 * falloff),
              _hitPos,
              _hitDir,
              false,
              false,
              25 * falloff,
              6.6 + falloff * 4.4
            );
          } else {
            p.physics.x = p.pos.x;
            p.physics.z = p.pos.y;
            p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
            triggerNpcRagdoll(p.physics, nx * 24 * falloff, 6.5, nz * 24 * falloff, (i * 0.43) % 1);
          }
        }
      }
      this.syncDataset();
      return;
    }

    if (useCursor) {
      this.raycaster.setFromCamera(this.aimPointerNdc, this.camera);
    } else {
      _pointerNdc.set(0, 0);
      this.raycaster.setFromCamera(_pointerNdc, this.camera);
    }
    _camForward.copy(this.raycaster.ray.direction);
    _camForward.y = 0;
    if (_camForward.lengthSq() < 0.0001) _camForward.set(0, 0, -1);
    _camForward.normalize();

    const waveX = this.playerPos.x + _camForward.x * 3.0;
    const waveZ = this.playerPos.z + _camForward.z * 3.0;
    this.weaponFx.spawnRing(
      waveX,
      this.playerPos.y - 0.55,
      waveZ,
      0xf43f5e,
      0.5,
      spec.radius * 0.72,
      0.52,
      0.92
    );
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.34);
    playWeaponSfx('force-shove');
    this.damageStructuresAt(waveX, waveZ, 7.5, 42);

    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (p.combat.gibbed) continue;
      const dx = p.pos.x - this.playerPos.x;
      const dz = p.pos.y - this.playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= spec.radius && dist > 0.01) {
        const dot = (dx / dist) * _camForward.x + (dz / dist) * _camForward.z;
        if (dot > 0.2 || dist < 2.6) {
          const falloff = 1 - (dist / spec.radius) * 0.35;
          _hitPos.set(p.pos.x, p.root.position.y + 0.95, p.pos.y);
          _hitDir.set(_camForward.x, 0.32, _camForward.z).normalize();
          if (p.combat.alive) {
            this.damageColonist(
              i,
              Math.round(34 * falloff),
              _hitPos,
              _hitDir,
              false,
              false,
              spec.impulse * falloff,
              5.4 + falloff * 3.6
            );
          } else {
            p.physics.x = p.pos.x;
            p.physics.z = p.pos.y;
            p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
            triggerNpcRagdoll(
              p.physics,
              _camForward.x * spec.impulse * falloff,
              5.4,
              _camForward.z * spec.impulse * falloff,
              (i * 0.61) % 1
            );
          }
        }
      }
    }
    this.syncDataset();
  }

  private hasAnyWeaponEquipped(): boolean {
    return this.activeWeapon !== 'none' || this.activeCosmicWeapon !== null;
  }

  public setArsenalMode(mode: 'ground' | 'cosmic'): void {
    this.arsenalMode = mode;
  }

  public setSurfaceCategory(categoryId: SurfaceWeaponCategoryId): void {
    this.activeCategory = categoryId;
  }

  public setCosmicCategory(categoryId: OrbitalWeaponCategoryId): void {
    this.activeCosmicCategory = categoryId;
  }

  public setCosmicWeapon(weaponId: OrbitalWeaponId | null): void {
    this.activeCosmicWeapon = weaponId;
    if (weaponId !== null) {
      this.arsenalMode = 'cosmic';
      this.activeWeapon = 'none';
      this.setSniperScoped(false);
      if (this.repulsorCharging) {
        this.repulsorCharging = false;
        this.repulsorChargeSec = 0;
        if (this.lastReportedRepulsorCharge !== 0) {
          this.lastReportedRepulsorCharge = 0;
          this.callbacks.onRepulsorChargeChange?.(0);
        }
      }
      this.activeCosmicCategory = getOrbitalWeapon(weaponId).category;
      this.weaponViewmodel?.setWeapon(weaponId);
      this.container.dataset.weaponViewmodel = weaponId;
      this.container.dataset.viewmodelReady = 'false';
      if (this.renderer?.domElement) {
        this.renderer.domElement.style.cursor = 'crosshair';
      }
      return;
    }
    if (this.activeWeapon === 'none') {
      this.weaponViewmodel?.setWeapon(null);
      this.container.dataset.weaponViewmodel = 'none';
      this.container.dataset.viewmodelReady = 'false';
      this.isMouseFiring = false;
      this.isButtonFiring = false;
      this.isKeyFiring = false;
      if (this.renderer?.domElement) {
        this.renderer.domElement.style.cursor = 'grab';
      }
    }
  }

  public setSurfaceWeapon(weaponId: SurfaceWeaponId): void {
    this.activeWeapon = weaponId;
    if (weaponId !== 'none') {
      this.arsenalMode = 'ground';
      this.activeCosmicWeapon = null;
    }
    if (weaponId !== 'sniper-rifle') {
      this.setSniperScoped(false);
    }
    if (this.repulsorCharging) {
      this.repulsorCharging = false;
      this.repulsorChargeSec = 0;
      if (this.lastReportedRepulsorCharge !== 0) {
        this.lastReportedRepulsorCharge = 0;
        this.callbacks.onRepulsorChargeChange?.(0);
      }
    }
    if (weaponId !== 'none') {
      const spec = getSurfaceWeapon(weaponId);
      if (spec) this.activeCategory = spec.category;
    }
    if (weaponId !== 'none' || this.activeCosmicWeapon === null) {
      this.weaponViewmodel?.setWeapon(weaponId === 'none' ? null : weaponId);
      this.container.dataset.weaponViewmodel = weaponId;
      this.container.dataset.viewmodelReady = 'false';
    }
    if (!this.hasAnyWeaponEquipped()) {
      this.isMouseFiring = false;
      this.isButtonFiring = false;
      this.isKeyFiring = false;
      this.grappleRemainingSec = 0;
      this.grappleVisualTimer = 0;
      this.grappleTargetNpcIdx = -1;
      this.weaponFx?.setGrappleTether(false);
    }
    if (this.renderer?.domElement) {
      this.renderer.domElement.style.cursor = this.hasAnyWeaponEquipped() ? 'crosshair' : 'grab';
    }
  }

  public setFireHeld(held: boolean): void {
    this.isButtonFiring = held;
    if (this.activeWeapon === 'force-shove') {
      if (held && !this.repulsorCharging) {
        this.repulsorCharging = true;
        this.repulsorChargeSec = 0;
        this.repulsorChargeUseCursor = false;
      } else if (!held && this.repulsorCharging) {
        this.releaseRepulsor();
      }
      return;
    }
    if (held && this.hasAnyWeaponEquipped()) {
      this.fireActiveWeapon(false);
    }
  }

  public resetColonists(): void {
    this.chunkManager?.resetDamage();

    if (this.plazaRingMesh) {
      this.plazaRingMesh.visible = true;
    }

    this.domeInitMatrices.forEach((mats, inst) => {
      for (let k = 0; k < mats.length; k++) {
        inst.setMatrixAt(k, mats[k]);
      }
      inst.instanceMatrix.needsUpdate = true;
    });
    for (let i = 0; i < this.domeDishMounts.length; i++) {
      this.domeDishMounts[i].visible = true;
    }
    this.collapsingBuildings.length = 0;
    for (let i = 0; i < this.rubbleMeshes.length; i++) {
      this.scene.remove(this.rubbleMeshes[i]);
    }
    this.rubbleMeshes.length = 0;
    for (let i = 0; i < this.streetProps.length; i++) {
      this.streetProps[i].detonated = false;
      this.streetProps[i].mesh.visible = true;
    }
    for (let i = 0; i < this.earthLampProps.length; i++) {
      const lp = this.earthLampProps[i];
      lp.fallen = false;
      lp.fallProgress = 0;
      lp.group.position.set(lp.x, lp.baseY, lp.z);
      lp.group.rotation.x = 0;
      lp.group.rotation.z = 0;
      lp.group.visible = true;
    }
    clearSurfacePlanetaryEffects(this.surfaceEffects);
    this.abyssFallSec = 0;
    for (const grp of this.boreHoleMeshes.values()) {
      this.scene.remove(grp);
    }
    this.boreHoleMeshes.clear();
    for (const v of this.plungingMoonVisuals.values()) {
      this.scene.remove(v.group);
    }
    this.plungingMoonVisuals.clear();
    if (this.nanoSwarmMesh) {
      this.nanoSwarmMesh.visible = false;
    }
    if (this.drivingVehicleIdx >= 0) {
      this.exitDrivingVehicle();
    }
    for (let i = 0; i < this.alienSiteRigs.length; i++) {
      const rig = this.alienSiteRigs[i];
      const initPos = this.alienSiteInitPos[i];
      rig.group.visible = true;
      if (initPos) {
        rig.group.position.y = initPos.y;
        rig.group.rotation.set(0, initPos.rotY, 0);
      }
      if (rig.canopyMesh) rig.canopyMesh.visible = true;
    }
    if (this.beaconGroup) {
      this.beaconGroup.visible = true;
    }
    for (let mIdx = 0; mIdx < this.propInstMeshes.length; mIdx++) {
      const pm = this.propInstMeshes[mIdx];
      const mats = this.propInitMatrices[mIdx];
      if (!mats) continue;
      for (let k = 0; k < mats.length; k++) {
        pm.setMatrixAt(k, mats[k]);
      }
      pm.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < this.staticColliders.length; i++) {
      const snap = this.initialColliderSnapshots[i];
      if (snap) {
        this.staticColliders[i].radius = snap.radius;
        this.staticColliders[i].topY = snap.topY;
      }
    }
    for (let i = 0; i < this.staticBoxColliders.length; i++) {
      const snap = this.initialBoxColliderSnapshots[i];
      if (snap) {
        this.staticBoxColliders[i].halfW = snap.halfW;
        this.staticBoxColliders[i].halfD = snap.halfD;
        this.staticBoxColliders[i].topY = snap.topY;
      }
    }
    for (let i = 0; i < this.destructibles.length; i++) {
      const s = this.destructibles[i];
      s.hp = s.maxHp;
      s.glassBroken = false;
      s.destroyed = false;
    }

    this.weaponFx.clearAllDynamicFx();
    this.grappleRemainingSec = 0;
    this.grappleVisualTimer = 0;
    this.grappleTargetNpcIdx = -1;
    if (this.repulsorCharging) {
      this.repulsorCharging = false;
      this.repulsorChargeSec = 0;
      if (this.lastReportedRepulsorCharge !== 0) {
        this.lastReportedRepulsorCharge = 0;
        this.callbacks.onRepulsorChargeChange?.(0);
      }
    }

    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      p.combat = createColonistCombatState(100);
      this.panicStatesScratch[i] = p.combat;
      p.burnPuffAccum = 0;
      p.chatTimer = 0;
      p.chatPartnerIdx = -1;
      p.chatCooldown = 0;
      p.chatBubble.visible = false;
      p.root.visible = true;
      p.headGroup.visible = true;
      p.leftArmPivot.visible = true;
      p.rightArmPivot.visible = true;
      if (this.ecosystemProfile.hasHumanColony) {
        p.torsoMat.color.setHex(0xffffff);
        p.torsoMat.emissiveIntensity = 0;
      } else {
        p.torsoMat.color.setHex(this.ecosystemProfile.inhabitantSkinHex);
        p.torsoMat.emissiveIntensity = 0.22;
      }
      p.physics.frozenTimer = 0;
      p.iceBlock.visible = false;
      resolveAgent2DCollisions(
        p.pos,
        COLONIST_RADIUS,
        this.staticColliders,
        this.staticBoxColliders
      );
      const gy = this.groundHeightAt(p.pos.x, p.pos.y);
      p.physics = createNpcPhysicsState(p.pos.x, gy, p.pos.y, p.facingYaw);
      p.root.position.set(p.pos.x, gy, p.pos.y);
      p.bodyPivot.position.y = 0.85;
      p.bodyPivot.rotation.set(0, 0, 0);
      p.leftArmPivot.rotation.set(0, 0, 0);
      p.rightArmPivot.rotation.set(0, 0, 0);
      p.leftLegPivot.rotation.set(0, 0, 0);
      p.rightLegPivot.rotation.set(0, 0, 0);
      p.headGroup.rotation.set(0, 0, 0);
      if (p.glbRig) {
        restoreCharacterHeadBone(p.glbRig.model);
        p.glbRig.play('idle');
      }
      const pc = this.personColliders[i];
      if (pc) {
        pc.x = p.pos.x;
        pc.z = p.pos.y;
        pc.radius = COLONIST_RADIUS;
        pc.baseY = gy;
        pc.topY = gy + 1.75;
      }
    }
    for (let i = 0; i < this.alienEntities.length; i++) {
      const a = this.alienEntities[i];
      a.state.hp = a.state.maxHp;
      a.state.alive = true;
      a.state.provoked = false;
      a.state.attackCooldown = 0;
      a.rig.root.visible = true;
    }
    for (let i = 0; i < this.roverEntities.length; i++) {
      const rv = this.roverEntities[i];
      rv.state.hp = rv.state.maxHp;
      rv.state.destroyed = false;
      rv.state.flippedTimer = 0;
      if (rv.traffic) {
        rv.traffic.hp = rv.traffic.maxHp;
        rv.traffic.destroyed = false;
        rv.traffic.flippedTimer = 0;
      }
      rv.rig.root.visible = true;
    }
    this.colonyAlertSec = 0;
    this.setSniperScoped(false);
    this.playerSurvival = createPlayerSurvivalState(100);
    this.emitPlayerSurvival(true);
    this.emitColonyStats();
    this.syncDataset();
  }

  private castSkyTargetHit(dir: THREE.Vector3): {
    kind: 'sun' | 'moon';
    moonId: string | null;
    name: string;
    dirX: number;
    dirY: number;
    dirZ: number;
  } | null {
    let bestDot = -1;
    let bestHit: {
      kind: 'sun' | 'moon';
      moonId: string | null;
      name: string;
      dirX: number;
      dirY: number;
      dirZ: number;
    } | null = null;

    if (this.sunMesh && this.sunMesh.visible) {
      const sLen = this.sunMesh.position.length();
      if (sLen > 1) {
        const sx = this.sunMesh.position.x / sLen;
        const sy = this.sunMesh.position.y / sLen;
        const sz = this.sunMesh.position.z / sLen;
        const dot = dir.x * sx + dir.y * sy + dir.z * sz;
        if (dot >= 0.988) {
          bestDot = dot;
          bestHit = {
            kind: 'sun',
            moonId: null,
            name: this.star.name,
            dirX: sx,
            dirY: sy,
            dirZ: sz,
          };
        }
      }
    }

    for (let i = 0; i < this.skyMoonEntries.length; i++) {
      const entry = this.skyMoonEntries[i];
      if (!entry.obj.visible) continue;
      const mLen = entry.obj.position.length();
      if (mLen < 1) continue;
      const mx = entry.obj.position.x / mLen;
      const my = entry.obj.position.y / mLen;
      const mz = entry.obj.position.z / mLen;
      const dot = dir.x * mx + dir.y * my + dir.z * mz;
      const radiusEst =
        entry.moon.shapeVariant === 'vagina'
          ? entry.baseScale * 36
          : Math.max(42, entry.obj.scale.x * 2.1);
      const coneAng = THREE.MathUtils.clamp(
        Math.atan2(radiusEst, Math.max(30, mLen)),
        0.095,
        entry.moon.shapeVariant === 'vagina' ? 0.52 : 0.24
      );
      if (dot >= Math.cos(coneAng) && dot > bestDot) {
        bestDot = dot;
        bestHit = {
          kind: 'moon',
          moonId: entry.id,
          name: entry.moon.name,
          dirX: mx,
          dirY: my,
          dirZ: mz,
        };
      }
    }

    return bestHit;
  }

  private dispatchCosmicSkyHit(
    skyHit: {
      kind: 'sun' | 'moon';
      moonId: string | null;
      name: string;
      dirX: number;
      dirY: number;
      dirZ: number;
    },
    weaponId: OrbitalWeaponId,
    damage: number,
    accentHex: string,
    muzzleOrigin: THREE.Vector3,
    beamWidth = 2.2
  ): boolean {
    const accentNum = parseInt(accentHex.replace('#', ''), 16) || 0xf59e0b;
    _rayEnd.set(
      muzzleOrigin.x + skyHit.dirX * 260,
      muzzleOrigin.y + skyHit.dirY * 260,
      muzzleOrigin.z + skyHit.dirZ * 260
    );
    this.weaponFx.spawnColoredBeam(muzzleOrigin, _rayEnd, accentNum, 0xffffff, beamWidth, 0.34);
    const fxX = muzzleOrigin.x + skyHit.dirX * 92;
    const fxY = muzzleOrigin.y + skyHit.dirY * 92;
    const fxZ = muzzleOrigin.z + skyHit.dirZ * 92;

    const res = this.orbitalBridge?.strikeCosmicTarget?.(
      this.planet.id,
      skyHit.kind,
      skyHit.moonId,
      weaponId,
      damage,
      accentHex,
      skyHit.dirX,
      skyHit.dirY,
      skyHit.dirZ
    );

    if (res && res.hit) {
      let label: string;
      if (skyHit.kind === 'sun') {
        if (res.destroyed) {
          label = `${res.targetName.toUpperCase()} SUPERNOVA TRIGGERED!`;
          this.cameraTrauma = 1;
          playWeaponSfx('star-supernova');
        } else if (weaponId === 'black-hole') {
          label = `${res.targetName.toUpperCase()} DEPLOYED`;
          playWeaponSfx('black-hole');
        } else {
          label = `${res.targetName.toUpperCase()} · ${Math.max(1, Math.round(res.hpRatio * 100))}%`;
          playWeaponSfx('star-flare');
        }
      } else if (res.destroyed) {
        label = `${res.targetName.toUpperCase()} SHATTERED!`;
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.65);
        playWeaponSfx('moon-shatter');
        _hitPos.set(fxX, fxY, fxZ);
        this.weaponFx.spawnDebrisBurst(_hitPos, accentNum, 28, 22, false);
      } else {
        label = `${res.targetName.toUpperCase()} · ${Math.max(1, Math.round(res.hpRatio * 100))}%`;
        playWeaponSfx('planet-hit');
      }
      this.callbacks.onCosmicStrikeFeedback?.({
        label,
        hpRatio: res.hpRatio,
        destroyed: res.destroyed,
        accentHex,
      });
      this.callbacks.onHitFeedback?.(res.destroyed ? 'kill' : 'body');
      return true;
    }

    this.callbacks.onCosmicStrikeFeedback?.({
      label: `${skyHit.name.toUpperCase()} STRUCK`,
      hpRatio: 1,
      destroyed: false,
      accentHex,
    });
    return true;
  }

  private tryInterceptShotWithShield(
    muzzleOrigin: THREE.Vector3,
    dir: THREE.Vector3,
    damage: number,
    accentNum: number,
    accentHex: string,
    beamWidth: number,
    forceIntercept = false
  ): boolean {
    if (this.lastOrbitalShieldRatio <= 0.01) return false;
    if (!forceIntercept && dir.y <= 0.04) return false;
    const shieldRadius = 620;
    const hitDist = Math.max(120, shieldRadius * 0.92);
    _rayEnd.copy(muzzleOrigin).addScaledVector(dir, hitDist);
    this.weaponFx.spawnColoredBeam(muzzleOrigin, _rayEnd, accentNum, 0x99f6e4, beamWidth, 0.34);
    this.weaponFx.spawnRing(_rayEnd.x, _rayEnd.y, _rayEnd.z, 0x2dd4bf, 4, 48, 0.55, 0.95);
    this.weaponFx.spawnDebrisBurst(_rayEnd, 0x5eead4, 14, 28, false);
    if (this.surfaceShieldMat) {
      this.surfaceShieldMat.uniforms.uImpactDir.value.set(dir.x, dir.y, dir.z).normalize();
    }
    this.surfaceShieldRipple = 1.0;
    const res = this.orbitalBridge?.damagePlanetShield?.(
      this.planet.id,
      Math.max(8, damage),
      dir.x,
      Math.max(0.15, dir.y),
      dir.z
    );
    const nextRatio = res ? res.hpRatio : Math.max(0, this.lastOrbitalShieldRatio - 0.12);
    this.lastOrbitalShieldRatio = res && res.broke ? 0 : nextRatio;
    this.callbacks.onCosmicStrikeFeedback?.({
      label: res?.broke ? 'SHIELD BROKEN' : `SHIELD ${Math.max(1, Math.round(nextRatio * 100))}%`,
      hpRatio: nextRatio,
      destroyed: Boolean(res?.broke),
      accentHex: res?.broke ? '#F43F5E' : '#14B8A6',
    });
    this.callbacks.onHitFeedback?.(res?.broke ? 'kill' : 'body');
    this.cameraTrauma = Math.min(1, this.cameraTrauma + (res?.broke ? 0.65 : 0.24));
    playWeaponSfx(res?.broke ? 'cryo-shatter' : 'shield-block');
    return true;
  }

  private fireActiveCosmicWeapon(useCursorNdc: boolean): boolean {
    if (!this.activeCosmicWeapon || !this.playerSurvival.alive) return false;
    const spec = getOrbitalWeapon(this.activeCosmicWeapon);
    const now = performance.now();
    if (now - this.lastFireMs < spec.cooldownSec * 1000) return false;
    this.lastFireMs = now;

    if (useCursorNdc && !this.sniperScoped) {
      this.raycaster.setFromCamera(this.aimPointerNdc, this.camera);
    } else {
      _pointerNdc.set(0, 0);
      this.raycaster.setFromCamera(_pointerNdc, this.camera);
    }
    _boltDir.copy(this.raycaster.ray.direction).normalize();
    _camRight.crossVectors(_boltDir, _worldUp);
    if (_camRight.lengthSq() < 0.0001) _camRight.set(1, 0, 0);
    _camRight.normalize();
    _orthoUp.crossVectors(_camRight, _boltDir).normalize();

    this.shotsFiredTotal++;
    this.colonyAlertSec = Math.max(this.colonyAlertSec, 18);
    this.lastThreatX = this.playerPos.x;
    this.lastThreatZ = this.playerPos.z;
    this.weaponViewmodel?.triggerFire();
    this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.2, _boltOrigin);

    const accentNum = parseInt(spec.accentHex.replace('#', ''), 16) || 0xf59e0b;

    if (spec.id === 'terra-shield') {
      const shieldRes = this.orbitalBridge?.strikeCosmicTarget?.(
        this.planet.id,
        'planet',
        null,
        'terra-shield',
        0,
        spec.accentHex,
        _boltDir.x,
        Math.max(0.4, Math.abs(_boltDir.y)),
        _boltDir.z
      );
      if (shieldRes?.hit && !shieldRes.destroyed) {
        this.playerSurvival.hp = this.playerSurvival.maxHp;
        this.emitPlayerSurvival(true);
        this.weaponFx.spawnRing(
          this.playerPos.x,
          this.playerPos.y,
          this.playerPos.z,
          0x14b8a6,
          1.2,
          36,
          0.72,
          0.95
        );
        this.callbacks.onCosmicStrikeFeedback?.({
          label: `${this.planet.name.toUpperCase()} SHIELD ACTIVE · ${Math.max(1, Math.round(shieldRes.hpRatio * 100))}%`,
          hpRatio: shieldRes.hpRatio,
          destroyed: false,
          accentHex: spec.accentHex,
        });
      }
      playWeaponSfx('terra-shield');
      this.syncDataset();
      return true;
    }

    const skyHit = this.castSkyTargetHit(_boltDir);
    const width =
      spec.id === 'death-beam' || spec.id === 'solar-flare'
        ? 4.2
        : spec.id === 'railgun' || spec.id === 'nova-bomb'
          ? 3.2
          : 2.2;
    const skyDamage =
      spec.damage > 0
        ? Math.max(24, spec.damage * (spec.continuous ? 1.85 : 1.4))
        : 22;

    if (
      this.lastOrbitalShieldRatio > 0.01 &&
      spec.id !== 'moon-throw' &&
      (skyHit !== null || _boltDir.y > 0.05)
    ) {
      this.tryInterceptShotWithShield(_boltOrigin, _boltDir, skyDamage, accentNum, spec.accentHex, width, true);
      this.syncDataset();
      return true;
    }

    if (skyHit) {
      this.dispatchCosmicSkyHit(skyHit, spec.id, skyDamage, spec.accentHex, _boltOrigin, width);
      playWeaponSfx(spec.id);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + (spec.continuous ? 0.16 : 0.36));
      this.syncDataset();
      return true;
    }

    const orbitalTargetKind =
      spec.id === 'black-hole' || spec.id === 'wormhole-rift' ? 'space' : 'planet';
    const orbitalRes = this.orbitalBridge?.strikeCosmicTarget?.(
      this.planet.id,
      orbitalTargetKind,
      null,
      spec.id,
      spec.damage,
      spec.accentHex,
      _boltDir.x,
      _boltDir.y,
      _boltDir.z
    );

    if (
      spec.id === 'black-hole' ||
      spec.id === 'wormhole-rift' ||
      spec.id === 'invasion-fleet'
    ) {
      _rayEnd.copy(_boltOrigin).addScaledVector(_boltDir, 220);
      this.weaponFx.spawnColoredBeam(_boltOrigin, _rayEnd, accentNum, 0xffffff, 2.6, 0.36);
      playWeaponSfx(spec.id);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.38);
      const deployLabel =
        spec.id === 'black-hole'
          ? 'SINGULARITY'
          : spec.id === 'wormhole-rift'
            ? 'PORTAL OPEN'
            : 'ARMADA';
      this.callbacks.onCosmicStrikeFeedback?.({
        label: deployLabel,
        hpRatio: orbitalRes?.hpRatio ?? 1,
        destroyed: Boolean(orbitalRes?.destroyed),
        accentHex: spec.accentHex,
      });
      this.triggerPanicAround(this.playerPos.x, this.playerPos.z, 55);
      this.syncDataset();
      return true;
    }

    const groundHit = this.castSurfaceShotRay(this.camera.position, _boltDir, 320);
    let gx = groundHit.hitX;
    let gz = groundHit.hitZ;
    if (groundHit.kind === 'none') {
      gx = this.playerPos.x + _boltDir.x * 68;
      gz = this.playerPos.z + _boltDir.z * 68;
    }
    if (this.isGasGiant) {
      const maxR = this.getWalkMaxRadius() - 2;
      const rDist = Math.hypot(gx, gz);
      if (rDist > maxR) {
        gx = (gx / rDist) * maxR;
        gz = (gz / rDist) * maxR;
      }
    }
    const gy = groundHit.kind === 'none' ? this.groundHeightAt(gx, gz) : groundHit.hitY;
    _hitPos.set(gx, gy, gz);

    if (spec.id === 'space-worm') {
      this.weaponFx.spawnColoredBeam(_boltOrigin, _hitPos, accentNum, 0xfdf2f8, 2.8, 0.34);
      this.orbitalPhenomena?.setLeviathanGroundAnchor(gx, gz);
      this.carveCraterAt(gx, gz, 22, 4.2, 1.0);
      addSurfaceBoreHole(this.surfaceEffects, gx, gz, 20, 'through-planet');
      addSurfaceEffectZone(this.surfaceEffects, 'heat', gx, gz, 24, 42, 6, 0.02);
      this.damageStructuresAt(gx, gz, 30, 320);
      this.handleExplosiveBlast(_hitPos, 28, 36, 160, 'space-worm', 'Space Leviathan');
      this.weaponFx.spawnRing(gx, gy + 0.3, gz, 0xf472b6, 1.4, 34, 0.68, 0.95);
      this.callbacks.onCosmicStrikeFeedback?.({
        label: 'LEVIATHAN',
        hpRatio: orbitalRes?.hpRatio ?? 1,
        destroyed: Boolean(orbitalRes?.destroyed),
        accentHex: spec.accentHex,
      });
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.54);
    } else if (spec.id === 'grey-goo') {
      this.weaponFx.spawnColoredBeam(_boltOrigin, _hitPos, 0xa855f7, 0xf5d0fe, 2.6, 0.32);
      addSurfaceEffectZone(this.surfaceEffects, 'goo', gx, gz, 20, 680, 18, 0);
      this.weaponFx.spawnRing(gx, gy + 0.25, gz, 0xa855f7, 1.0, 24, 0.55, 0.92);
      this.callbacks.onCosmicStrikeFeedback?.({
        label: 'NANO-SWARM',
        hpRatio: orbitalRes?.hpRatio ?? 1,
        destroyed: Boolean(orbitalRes?.destroyed),
        accentHex: spec.accentHex,
      });
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.24);
    } else if (spec.id === 'moon-throw') {
      this.weaponFx.spawnColoredBeam(_boltOrigin, _hitPos, 0xf59e0b, 0xfef3c7, 2.2, 0.3);
      spawnSurfacePlungingMoon(
        this.surfaceEffects,
        gx,
        gz,
        _boltDir.x * 0.52 + 0.14,
        0.78,
        _boltDir.z * 0.52 + 0.12,
        4.6
      );
      this.weaponFx.spawnRing(gx, gy + 0.25, gz, 0xf59e0b, 1.0, 34, 1.1, 0.92);
      this.callbacks.onCosmicStrikeFeedback?.({
        label: 'MOON INBOUND',
        hpRatio: orbitalRes?.hpRatio ?? 1,
        destroyed: Boolean(orbitalRes?.destroyed),
        accentHex: spec.accentHex,
      });
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.34);
    } else if (
      spec.id === 'solar-lance' ||
      spec.id === 'death-beam' ||
      spec.id === 'railgun' ||
      spec.id === 'solar-flare'
    ) {
      const beamW = spec.id === 'death-beam' || spec.id === 'solar-flare' ? 3.8 : 2.1;
      this.weaponFx.spawnColoredBeam(_boltOrigin, _hitPos, accentNum, 0xffffff, beamW, 0.28);
      const blastR = spec.id === 'death-beam' ? 24 : spec.id === 'solar-flare' ? 22 : 12;
      const craterR = spec.id === 'death-beam' ? 16 : spec.id === 'solar-flare' ? 14 : 7.5;
      this.carveCraterAt(gx, gz, craterR, craterR * 0.22, 1.0);
      if (spec.id === 'death-beam') {
        addSurfaceBoreHole(this.surfaceEffects, gx, gz, 18, 'through-planet');
      } else if (spec.id === 'railgun') {
        addSurfaceBoreHole(this.surfaceEffects, gx, gz, 9.5, 'pit');
      }
      if (spec.id === 'solar-flare' || spec.id === 'solar-lance' || spec.id === 'death-beam') {
        const initHeatR = spec.id === 'solar-flare' ? 28 : spec.id === 'death-beam' ? 24 : 16;
        const maxHeatR = spec.id === 'solar-flare' ? 240 : spec.id === 'death-beam' ? 140 : 64;
        addSurfaceEffectZone(this.surfaceEffects, 'heat', gx, gz, initHeatR, maxHeatR, 14, 0.012);
      }
      this.damageStructuresAt(gx, gz, blastR, spec.id === 'death-beam' ? 320 : 180);
      this.handleExplosiveBlast(
        _hitPos,
        blastR,
        36,
        spec.id === 'death-beam' ? 240 : 145,
        spec.id,
        spec.name
      );
      this.weaponFx.spawnRing(gx, gy + 0.3, gz, accentNum, 1.0, blastR * 1.15, 0.45, 0.95);
      if (orbitalRes && orbitalRes.hit && !orbitalRes.destroyed) {
        this.callbacks.onCosmicStrikeFeedback?.({
          label: `${Math.max(1, Math.round(orbitalRes.hpRatio * 100))}%`,
          hpRatio: orbitalRes.hpRatio,
          destroyed: false,
          accentHex: spec.accentHex,
        });
      }
      this.cameraTrauma = Math.min(1, this.cameraTrauma + (spec.continuous ? 0.18 : 0.46));
    } else if (spec.id === 'meteor-barrage' || spec.id === 'mirv-nukes') {
      if (this.lastOrbitalShieldRatio > 0.01) {
        this.tryInterceptShotWithShield(
          _boltOrigin,
          _hitPos.set(_boltDir.x * 0.35, 0.88, _boltDir.z * 0.35).normalize(),
          spec.id === 'mirv-nukes' ? 62 : 44,
          accentNum,
          spec.accentHex,
          3.4,
          true
        );
      } else {
        const count = spec.id === 'mirv-nukes' ? 3 : 2;
        for (let k = 0; k < count; k++) {
          const tx = gx + (k === 0 ? 0 : (Math.random() - 0.5) * 28);
          const tz = gz + (k === 0 ? 0 : (Math.random() - 0.5) * 28);
          const ty = this.groundHeightAt(tx, tz);
          this.weaponFx.spawnSkyMeteor(new THREE.Vector3(tx, ty, tz), 16, 28);
        }
      }
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.34);
    } else if (spec.id === 'nova-bomb') {
      this.weaponFx.spawnMiniNuke(_boltOrigin, _boltDir, 44, 30);
      addSurfaceBoreHole(this.surfaceEffects, gx, gz, 22, 'through-planet');
      this.callbacks.onCosmicStrikeFeedback?.({
        label: 'CORE NOVA',
        hpRatio: orbitalRes?.hpRatio ?? 1,
        destroyed: Boolean(orbitalRes?.destroyed),
        accentHex: spec.accentHex,
      });
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.52);
    } else if (spec.id === 'cryo-ray') {
      this.weaponFx.spawnColoredBeam(_boltOrigin, _hitPos, 0x67e8f9, 0xf0f9ff, 2.2, 0.24);
      addSurfaceEffectZone(this.surfaceEffects, 'cryo', gx, gz, 24, 175, 16, 0);
      this.weaponFx.spawnRing(gx, gy + 0.2, gz, 0x67e8f9, 0.8, 22, 0.48, 0.9);
      for (let i = 0; i < this.people.length; i++) {
        const p = this.people[i];
        if (p.combat.gibbed || !p.combat.alive) continue;
        if (Math.hypot(p.pos.x - gx, p.pos.y - gz) <= 20) {
          p.combat.burnTimer = 0;
          p.physics.x = p.pos.x;
          p.physics.z = p.pos.y;
          p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
          applyNpcFreeze(p.physics, _boltDir.x * 12, _boltDir.z * 12, 7.5);
          p.iceBlock.visible = true;
        }
      }
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.12);
    } else if (spec.id === 'lightning-storm') {
      for (let b = 0; b < 4; b++) {
        const ox = gx + (b === 0 ? 0 : (Math.random() - 0.5) * 20);
        const oz = gz + (b === 0 ? 0 : (Math.random() - 0.5) * 20);
        const oy = this.groundHeightAt(ox, oz);
        this.arcStartScratch.set(ox + (Math.random() - 0.5) * 6, oy + 48, oz + (Math.random() - 0.5) * 6);
        this.arcEndScratch.set(ox, oy + 0.2, oz);
        this.weaponFx.spawnLightningArc(this.arcStartScratch, this.arcEndScratch, 0x93c5fd);
        this.weaponFx.spawnRing(ox, oy + 0.2, oz, 0x60a5fa, 0.5, 9, 0.35, 0.9);
        this.damageStructuresAt(ox, oz, 10, 110);
      }
      this.handleExplosiveBlast(_hitPos, 18, 28, 130, 'lightning-storm', 'Ion Storm');
      this.callbacks.onCosmicStrikeFeedback?.({
        label: 'ION STORM',
        hpRatio: orbitalRes?.hpRatio ?? 1,
        destroyed: Boolean(orbitalRes?.destroyed),
        accentHex: spec.accentHex,
      });
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.38);
    }

    this.triggerPanicAround(gx, gz, 38);
    playWeaponSfx(spec.id);
    this.syncDataset();
    return true;
  }

  public fireActiveWeapon(useCursorNdc = false): boolean {
    if (this.activeCosmicWeapon !== null) {
      return this.fireActiveCosmicWeapon(useCursorNdc);
    }
    if (this.activeWeapon === 'none' || !this.playerSurvival.alive) return false;
    const spec = getSurfaceWeapon(this.activeWeapon);
    if (!spec) return false;

    const now = performance.now();
    if (now - this.lastFireMs < spec.cooldownSec * 1000) return false;
    this.lastFireMs = now;

    if (useCursorNdc && !this.sniperScoped) {
      this.raycaster.setFromCamera(this.aimPointerNdc, this.camera);
    } else {
      _pointerNdc.set(0, 0);
      this.raycaster.setFromCamera(_pointerNdc, this.camera);
    }
    _boltDir.copy(this.raycaster.ray.direction).normalize();
    _camRight.crossVectors(_boltDir, _worldUp);
    if (_camRight.lengthSq() < 0.0001) _camRight.set(1, 0, 0);
    _camRight.normalize();
    _orthoUp.crossVectors(_camRight, _boltDir).normalize();

    this.shotsFiredTotal++;
    this.colonyAlertSec = Math.max(this.colonyAlertSec, 14);
    this.lastThreatX = this.playerPos.x;
    this.lastThreatZ = this.playerPos.z;
    this.weaponViewmodel?.triggerFire();

    if (this.lastOrbitalShieldRatio > 0.01 && _boltDir.y > 0.06) {
      const quickHit = this.castSurfaceShotRay(this.camera.position, _boltDir, 180);
      if (quickHit.kind === 'none') {
        this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.05, _boltOrigin);
        const gAccent = parseInt(spec.accentHex.replace('#', ''), 16) || 0x38bdf8;
        this.tryInterceptShotWithShield(
          _boltOrigin,
          _boltDir,
          Math.max(10, spec.impulse * 0.65),
          gAccent,
          spec.accentHex,
          1.4,
          true
        );
        this.syncDataset();
        return true;
      }
    }

    if (this.activeWeapon === 'pulse-blaster') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.05, _boltOrigin);
      const aimRay = this.castSurfaceShotRay(this.camera.position, _boltDir, 120);
      const convDist = Math.max(4, Math.min(aimRay.dist, 120));
      _rayEnd.copy(this.camera.position).addScaledVector(_boltDir, convDist);
      _pelletDir.subVectors(_rayEnd, _boltOrigin).normalize();
      this.weaponFx.spawnBallisticRound(
        createBallisticRound(
          _boltOrigin.x,
          _boltOrigin.y,
          _boltOrigin.z,
          _pelletDir.x,
          _pelletDir.y,
          _pelletDir.z,
          175,
          44,
          spec.impulse,
          false,
          false,
          { colorHex: 0x38bdf8, radius: 0.16, headshotMult: 2.6, sourceWeapon: 'pulse-blaster' }
        )
      );
      this.triggerPanicAround(this.playerPos.x, this.playerPos.z, 22);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.12);
      playWeaponSfx('pulse-blaster');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'scatter-shot') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.05, _boltOrigin);
      const aimRay = this.castSurfaceShotRay(this.camera.position, _boltDir, 60);
      const convDist = Math.max(3.5, Math.min(aimRay.dist, 42));
      _rayEnd.copy(this.camera.position).addScaledVector(_boltDir, convDist);
      _hitDir.subVectors(_rayEnd, _boltOrigin).normalize();

      for (let k = 0; k < 8; k++) {
        const angle = (k / 8) * Math.PI * 2 + Math.random() * 0.35;
        const spread = k === 0 ? 0.01 : 0.048 + Math.random() * 0.052;
        _pelletDir
          .copy(_hitDir)
          .addScaledVector(_camRight, Math.cos(angle) * spread)
          .addScaledVector(_orthoUp, Math.sin(angle) * spread * 0.72)
          .normalize();
        this.weaponFx.spawnBallisticRound(
          createBallisticRound(
            _boltOrigin.x,
            _boltOrigin.y,
            _boltOrigin.z,
            _pelletDir.x,
            _pelletDir.y,
            _pelletDir.z,
            132 + Math.random() * 14,
            28,
            spec.impulse * 0.45,
            false,
            false,
            { colorHex: 0xfbbf24, radius: 0.14, maxAge: 1.4, headshotMult: 2.3, sourceWeapon: 'scatter-shot' }
          )
        );
      }
      this.triggerPanicAround(this.playerPos.x, this.playerPos.z, 26);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.34);
      playWeaponSfx('scatter-shot');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'sniper-rifle') {
      if (this.sniperScoped) {
        _boltOrigin
          .copy(this.camera.position)
          .addScaledVector(_boltDir, 0.75)
          .addScaledVector(_worldUp, -0.06);
        _pelletDir.copy(_boltDir);
      } else {
        this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.25, _boltOrigin);
        const aimRay = this.castSurfaceShotRay(this.camera.position, _boltDir, 380);
        const convDist = Math.max(5, Math.min(aimRay.dist, 340));
        _rayEnd.copy(this.camera.position).addScaledVector(_boltDir, convDist);
        _pelletDir.subVectors(_rayEnd, _boltOrigin).normalize();
      }
      const sniperSky = this.castSkyTargetHit(_boltDir);
      if (sniperSky) {
        this.dispatchCosmicSkyHit(sniperSky, 'railgun', 18, '#67E8F9', _boltOrigin, 1.4);
      }
      this.weaponFx.spawnBallisticRound(
        createBallisticRound(
          _boltOrigin.x,
          _boltOrigin.y,
          _boltOrigin.z,
          _pelletDir.x,
          _pelletDir.y,
          _pelletDir.z,
          250,
          98,
          spec.impulse,
          false,
          false,
          {
            penetrationLeft: 1,
            maxAge: 3.5,
            radius: 0.08,
            colorHex: 0x67e8f9,
            headshotMult: 3.2,
            sourceWeapon: 'sniper-rifle',
          }
        )
      );
      this.triggerPanicAround(this.playerPos.x, this.playerPos.z, 34);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.3);
      this.targetPitch = Math.min(MAX_PITCH, this.targetPitch + (this.sniperScoped ? 0.018 : 0.03));
      playWeaponSfx('sniper-shot');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'rotary-minigun') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.2, _boltOrigin);
      const aimRay = this.castSurfaceShotRay(this.camera.position, _boltDir, 100);
      const convDist = Math.max(4, Math.min(aimRay.dist, 90));
      _rayEnd.copy(this.camera.position).addScaledVector(_boltDir, convDist);
      _pelletDir
        .subVectors(_rayEnd, _boltOrigin)
        .normalize()
        .addScaledVector(_camRight, (Math.random() - 0.5) * 0.036)
        .addScaledVector(_orthoUp, (Math.random() - 0.5) * 0.036)
        .normalize();
      this.weaponFx.spawnBallisticRound(
        createBallisticRound(
          _boltOrigin.x,
          _boltOrigin.y,
          _boltOrigin.z,
          _pelletDir.x,
          _pelletDir.y,
          _pelletDir.z,
          152,
          24,
          spec.impulse,
          false,
          false,
          { colorHex: 0xf59e0b, radius: 0.14, maxAge: 2.2, headshotMult: 2.2, sourceWeapon: 'rotary-minigun' }
        )
      );
      this.triggerPanicAround(this.playerPos.x, this.playerPos.z, 26);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.07);
      playWeaponSfx('minigun-shot');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'grenade-launcher') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.15, _boltOrigin);
      _pelletDir.copy(_boltDir);
      _pelletDir.y += 0.12;
      _pelletDir.normalize();
      this.weaponFx.spawnBallisticRound(
        createBallisticRound(
          _boltOrigin.x,
          _boltOrigin.y,
          _boltOrigin.z,
          _pelletDir.x,
          _pelletDir.y,
          _pelletDir.z,
          34,
          135,
          spec.impulse,
          false,
          true,
          { bouncesLeft: 2, colorHex: 0x10b981, radius: 0.24, maxAge: 2.6, sourceWeapon: 'grenade-launcher' }
        )
      );
      this.triggerPanicAround(this.playerPos.x, this.playerPos.z, 24);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.22);
      playWeaponSfx('grenade-launch');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'orbital-strike') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.15, _boltOrigin);
      const orbitalSky = this.castSkyTargetHit(_boltDir);
      if (orbitalSky) {
        this.dispatchCosmicSkyHit(orbitalSky, 'death-beam', 65, '#EC4899', _boltOrigin, 3.0);
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.34);
        playWeaponSfx('orbital-designate');
        this.syncDataset();
        return true;
      }
      const hit = this.castSurfaceShotRay(this.camera.position, _boltDir, 220);
      let sx = hit.hitX;
      let sz = hit.hitZ;
      if (hit.kind === 'none') {
        sx = this.playerPos.x + _boltDir.x * 48;
        sz = this.playerPos.z + _boltDir.z * 48;
      }
      if (this.isGasGiant) {
        const maxR = this.getWalkMaxRadius() - 2;
        const rDist = Math.hypot(sx, sz);
        if (rDist > maxR) {
          sx = (sx / rDist) * maxR;
          sz = (sz / rDist) * maxR;
        }
      }
      const sy = this.groundHeightAt(sx, sz) + 0.05;
      this.weaponFx.spawnOrbitalStrikeBeacon(sx, sy, sz);
      this.triggerPanicAround(sx, sz, 32);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.16);
      playWeaponSfx('orbital-designate');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'flamethrower') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.0, _boltOrigin);
      this.weaponFx.spawnFlamePuff(_boltOrigin, _boltDir, 16, 0.42, 2.2);
      this.weaponFx.spawnFlamePuff(_boltOrigin, _boltDir, 12.5, 0.34, 1.75);
      if (now - this.lastFlameSfxMs >= 165) {
        this.lastFlameSfxMs = now;
        playWeaponSfx('flamethrower');
      }

      const coneDist = spec.radius;
      for (let i = 0; i < this.people.length; i++) {
        const p = this.people[i];
        if (p.combat.gibbed || !p.combat.alive) continue;
        const dx = p.pos.x - this.playerPos.x;
        const dy = p.root.position.y + 0.95 - this.camera.position.y;
        const dz = p.pos.y - this.playerPos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > coneDist || dist < 0.4) continue;
        const dot = (dx * _boltDir.x + dy * _boltDir.y + dz * _boltDir.z) / dist;
        if (dot >= 0.74) {
          p.combat.burnTimer = Math.max(p.combat.burnTimer, 5.5);
          p.physics.frozenTimer = 0;
          p.iceBlock.visible = false;
          _hitPos.set(p.pos.x, p.root.position.y + 0.95, p.pos.y);
          this.damageColonist(i, 9, _hitPos, _boltDir, false, false, 0, 0, false);
        }
      }
      const flameFrontX = this.playerPos.x + _boltDir.x * 7.5;
      const flameFrontZ = this.playerPos.z + _boltDir.z * 7.5;
      for (let i = 0; i < this.alienEntities.length; i++) {
        const st = this.alienEntities[i].state;
        if (!st.alive) continue;
        const d = Math.hypot(st.x - flameFrontX, st.z - flameFrontZ);
        if (d < 7.5) {
          _hitPos.set(st.x, st.y + 0.8, st.z);
          this.damageAlien(i, 12, _hitPos);
        }
      }
      this.damageStructuresAt(flameFrontX, flameFrontZ, 5.2, 16);
      this.triggerPanicAround(flameFrontX, flameFrontZ, 20);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.05);
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'sticky-c4') {
      const hit = this.castSurfaceShotRay(this.camera.position, _boltDir, spec.radius);
      let attachIdx = -1;
      if ((hit.kind === 'head' || hit.kind === 'body') && hit.npcIdx >= 0) {
        attachIdx = hit.npcIdx;
        const target = this.people[attachIdx];
        _hitPos.set(target.pos.x, target.root.position.y + 0.96, target.pos.y);
        target.combat.panicTimer = Math.max(target.combat.panicTimer, 6.0);
        const dx = target.pos.x - this.playerPos.x;
        const dz = target.pos.y - this.playerPos.z;
        const d = Math.hypot(dx, dz) || 1;
        target.combat.panicDirX = dx / d;
        target.combat.panicDirZ = dz / d;
      } else if (hit.kind === 'structure' || hit.kind === 'ground') {
        _hitPos.set(hit.hitX, hit.hitY, hit.hitZ);
      } else {
        const fx = this.playerPos.x + _boltDir.x * 12;
        const fz = this.playerPos.z + _boltDir.z * 12;
        _hitPos.set(fx, this.groundHeightAt(fx, fz) + 0.14, fz);
      }
      this.weaponFx.plantStickyC4(_hitPos, attachIdx);
      this.weaponFx.spawnRing(_hitPos.x, _hitPos.y + 0.1, _hitPos.z, 0xef4444, 0.2, 1.3, 0.28, 0.85);
      playWeaponSfx('c4-plant');
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.09);
      this.emitColonyStats();
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'bounce-cannon') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.05, _boltOrigin);
      this.weaponFx.spawnRicochetDisc(_boltOrigin, _boltDir, spec.impulse, spec.radius);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.16);
      playWeaponSfx('bounce-cannon');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'grapple-hook') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.05, _boltOrigin);
      let bestNpcDist = spec.radius;
      let hitNpcIdx = -1;
      for (let i = 0; i < this.people.length; i++) {
        const p = this.people[i];
        if (p.combat.gibbed) continue;
        const px = p.pos.x - _boltOrigin.x;
        const py = p.root.position.y + 0.95 - _boltOrigin.y;
        const pz = p.pos.y - _boltOrigin.z;
        const proj = px * _boltDir.x + py * _boltDir.y + pz * _boltDir.z;
        if (proj < 1.2 || proj > bestNpcDist) continue;
        const perpSq = px * px + py * py + pz * pz - proj * proj;
        if (perpSq < 1.65 * 1.65) {
          bestNpcDist = proj;
          hitNpcIdx = i;
        }
      }

      if (hitNpcIdx >= 0) {
        const target = this.people[hitNpcIdx];
        target.physics.x = target.pos.x;
        target.physics.z = target.pos.y;
        target.physics.y = Math.max(
          target.root.position.y,
          this.groundHeightAt(target.pos.x, target.pos.y)
        );
        target.physics.bodyYaw = target.facingYaw;
        const pull = computeGrapplePull(
          target.physics.x,
          target.physics.y,
          target.physics.z,
          this.playerPos.x,
          this.playerPos.y + 0.8,
          this.playerPos.z,
          spec.impulse,
          1.8,
          5.6
        );
        triggerNpcRagdoll(
          target.physics,
          pull.vx,
          Math.max(4.5, pull.vy),
          pull.vz,
          (hitNpcIdx * 0.37) % 1
        );
        this.ragdollsTotal++;
        this.grappleTargetNpcIdx = hitNpcIdx;
        this.grappleVisualTimer = 0.32;
        this.grappleRemainingSec = 0;
        this.weaponFx.spawnRing(
          target.physics.x,
          target.physics.y + 0.9,
          target.physics.z,
          0x2dd4bf,
          0.25,
          2.0,
          0.3,
          0.88
        );
        playWeaponSfx('grapple-hook');
        playWeaponSfx('grapple-reel');
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.14);
        this.syncDataset();
        return true;
      }

      let bestDist = spec.radius;
      let hitWallY = 0;
      let hitStructure = false;
      for (let i = 0; i < this.staticColliders.length; i++) {
        const c = this.staticColliders[i];
        if (c.radius <= 0.01) continue;
        const rx = c.x - this.camera.position.x;
        const rz = c.z - this.camera.position.z;
        const dHorizSq = _boltDir.x * _boltDir.x + _boltDir.z * _boltDir.z;
        if (dHorizSq < 1e-4) continue;
        const tProj = (rx * _boltDir.x + rz * _boltDir.z) / dHorizSq;
        if (tProj < 2.2 || tProj > bestDist) continue;
        const hitX = this.camera.position.x + _boltDir.x * tProj;
        const hitY = this.camera.position.y + _boltDir.y * tProj;
        const hitZ = this.camera.position.z + _boltDir.z * tProj;
        if (hitY < c.baseY || hitY > c.topY + 0.5) continue;
        const perpSq = (hitX - c.x) * (hitX - c.x) + (hitZ - c.z) * (hitZ - c.z);
        if (perpSq <= (c.radius + 0.65) * (c.radius + 0.65)) {
          bestDist = Math.max(2.2, tProj - c.radius * 0.6);
          hitWallY = hitY;
          hitStructure = true;
        }
      }

      for (let i = 0; i < this.staticBoxColliders.length; i++) {
        const box = this.staticBoxColliders[i];
        if (box.halfW <= 0.01 || box.halfD <= 0.01) continue;
        const endX = this.camera.position.x + _boltDir.x * bestDist;
        const endY = this.camera.position.y + _boltDir.y * bestDist;
        const endZ = this.camera.position.z + _boltDir.z * bestDist;
        const frac = intersectSegmentObb(
          this.camera.position.x,
          this.camera.position.y,
          this.camera.position.z,
          endX,
          endY,
          endZ,
          box.cx,
          box.cz,
          box.halfW,
          box.halfD,
          box.rotY,
          box.baseY,
          box.topY + 0.5,
          0.35
        );
        if (frac >= 0) {
          const hitDist = frac * bestDist;
          if (hitDist >= 2.2 && hitDist < bestDist) {
            bestDist = hitDist;
            hitWallY = this.camera.position.y + _boltDir.y * hitDist;
            hitStructure = true;
          }
        }
      }

      let ax = this.camera.position.x + _boltDir.x * bestDist;
      let az = this.camera.position.z + _boltDir.z * bestDist;
      let ay = hitStructure ? hitWallY : this.groundHeightAt(ax, az) + 0.6;
      if (!hitStructure && _boltDir.y < -0.04) {
        const planeY = this.groundHeightAt(this.playerPos.x, this.playerPos.z);
        const tGround = THREE.MathUtils.clamp(
          (planeY - this.camera.position.y) / _boltDir.y,
          3.2,
          spec.radius
        );
        ax = this.camera.position.x + _boltDir.x * tGround;
        az = this.camera.position.z + _boltDir.z * tGround;
        ay = this.groundHeightAt(ax, az) + 0.4;
      }
      if (this.isGasGiant) {
        const maxR = this.getWalkMaxRadius() - 2;
        const rDist = Math.hypot(ax, az);
        if (rDist > maxR) {
          ax = (ax / rDist) * maxR;
          az = (az / rDist) * maxR;
          ay = this.groundHeightAt(ax, az) + 0.6;
        }
      }

      this.grappleAnchor.set(ax, ay, az);
      this.grappleRemainingSec = 0.72;
      this.grappleVisualTimer = 0.72;
      this.grappleTargetNpcIdx = -1;
      this.isGrounded = false;
      this.weaponFx.spawnRing(ax, ay, az, 0x2dd4bf, 0.3, 2.2, 0.35, 0.92);
      playWeaponSfx('grapple-hook');
      playWeaponSfx('grapple-reel');
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.12);
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'arc-taser') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.1, _boltOrigin);
      let bestDist = spec.radius;
      let hitIdx = -1;
      for (let i = 0; i < this.people.length; i++) {
        const p = this.people[i];
        if (p.combat.gibbed || !p.combat.alive) continue;
        const px = p.pos.x - _boltOrigin.x;
        const py = p.root.position.y + 0.95 - _boltOrigin.y;
        const pz = p.pos.y - _boltOrigin.z;
        const proj = px * _boltDir.x + py * _boltDir.y + pz * _boltDir.z;
        if (proj < 0.6 || proj > bestDist) continue;
        const perpSq = px * px + py * py + pz * pz - proj * proj;
        if (perpSq < 2.1 * 2.1) {
          bestDist = proj;
          hitIdx = i;
        }
      }

      playWeaponSfx('arc-taser');
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.14);

      if (hitIdx >= 0) {
        const candidates: ChainTargetCandidate[] = [];
        for (let i = 0; i < this.people.length; i++) {
          const p = this.people[i];
          if (p.combat.gibbed || !p.combat.alive) continue;
          candidates.push({
            id: i,
            x: p.pos.x,
            y: p.root.position.y + 0.95,
            z: p.pos.y,
            frozen: p.physics.frozenTimer > 0,
          });
        }
        const chain = computeChainLightningTargets(candidates, hitIdx, 4, 9.5, 4.0);
        this.arcStartScratch.copy(_boltOrigin);
        for (let k = 0; k < chain.length; k++) {
          const idx = chain[k];
          const target = this.people[idx];
          const wasFrozen = target.physics.frozenTimer > 0;
          this.arcEndScratch.set(target.pos.x, target.root.position.y + 1.0, target.pos.y);
          this.weaponFx.spawnLightningArc(
            this.arcStartScratch,
            this.arcEndScratch,
            wasFrozen ? 0x67e8f9 : 0x93c5fd
          );
          this.arcStartScratch.copy(this.arcEndScratch);

          const joltAng = k * 1.9 + this.elapsedTime * 7;
          _hitDir
            .set(
              _boltDir.x * 0.55 + Math.cos(joltAng) * 0.45,
              0.42,
              _boltDir.z * 0.55 + Math.sin(joltAng) * 0.45
            )
            .normalize();
          this.damageColonist(
            idx,
            52,
            this.arcEndScratch,
            _hitDir,
            false,
            true,
            spec.impulse * (wasFrozen ? 1.5 : 1.0),
            (wasFrozen ? 9.2 : 6.0) + k * 0.5
          );
          this.weaponFx.spawnRing(
            target.pos.x,
            target.root.position.y + 0.9,
            target.pos.y,
            wasFrozen ? 0x67e8f9 : 0x60a5fa,
            0.25,
            wasFrozen ? 2.8 : 1.9,
            0.28,
            0.9
          );
        }
      } else {
        this.arcEndScratch.copy(_boltOrigin).addScaledVector(_boltDir, 15);
        const gy = this.groundHeightAt(this.arcEndScratch.x, this.arcEndScratch.z);
        if (this.arcEndScratch.y < gy + 0.15) this.arcEndScratch.y = gy + 0.15;
        this.weaponFx.spawnLightningArc(_boltOrigin, this.arcEndScratch, 0x93c5fd);
        this.weaponFx.spawnRing(
          this.arcEndScratch.x,
          this.arcEndScratch.y,
          this.arcEndScratch.z,
          0x60a5fa,
          0.25,
          1.7,
          0.26,
          0.8
        );
      }
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'mini-nuke') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.15, _boltOrigin);
      this.weaponFx.spawnMiniNuke(_boltOrigin, _boltDir, spec.impulse, spec.radius);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.36);
      playWeaponSfx('mini-nuke');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'anti-grav') {
      const planeY = this.groundHeightAt(this.playerPos.x, this.playerPos.z);
      let targetX = this.playerPos.x + _boltDir.x * 11;
      let targetZ = this.playerPos.z + _boltDir.z * 11;
      if (_boltDir.y < -0.05) {
        const tGround = THREE.MathUtils.clamp(
          (planeY - this.camera.position.y) / _boltDir.y,
          3.5,
          24
        );
        targetX = this.camera.position.x + _boltDir.x * tGround;
        targetZ = this.camera.position.z + _boltDir.z * tGround;
      }
      const targetY = this.groundHeightAt(targetX, targetZ);
      this.weaponFx.spawnAntiGravField(new THREE.Vector3(targetX, targetY, targetZ), spec.radius);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.18);
      playWeaponSfx('anti-grav');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'vortex-gun') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 2.4, _boltOrigin);
      this.weaponFx.spawnVortexOrb(_boltOrigin, _boltDir, spec.radius, spec.impulse);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.24);
      playWeaponSfx('vortex-gun');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'cryo-beam') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.15, _boltOrigin);

      let bestDist = spec.radius;
      let hitTarget: AnimatedPerson | null = null;
      for (let i = 0; i < this.people.length; i++) {
        const p = this.people[i];
        if (p.combat.gibbed || !p.combat.alive) continue;
        const px = p.pos.x - _boltOrigin.x;
        const py = p.root.position.y + 0.95 - _boltOrigin.y;
        const pz = p.pos.y - _boltOrigin.z;
        const proj = px * _boltDir.x + py * _boltDir.y + pz * _boltDir.z;
        if (proj < 0.5 || proj > bestDist) continue;
        const perpSq = px * px + py * py + pz * pz - proj * proj;
        if (perpSq < 1.75 * 1.75) {
          bestDist = proj;
          hitTarget = p;
        }
      }

      _rayEnd.copy(_boltOrigin).addScaledVector(_boltDir, bestDist);
      this.weaponFx.spawnCryoBeam(_boltOrigin, _rayEnd);
      playWeaponSfx('cryo-beam');

      if (hitTarget) {
        hitTarget.combat.burnTimer = 0;
        hitTarget.torsoMat.emissiveIntensity = 0;
        hitTarget.physics.x = hitTarget.pos.x;
        hitTarget.physics.z = hitTarget.pos.y;
        hitTarget.physics.y = Math.max(
          hitTarget.root.position.y,
          this.groundHeightAt(hitTarget.pos.x, hitTarget.pos.y)
        );
        hitTarget.physics.bodyYaw = hitTarget.facingYaw;
        applyNpcFreeze(
          hitTarget.physics,
          _boltDir.x * spec.impulse,
          _boltDir.z * spec.impulse,
          5.0
        );
        hitTarget.iceBlock.visible = true;
        this.bumpsTotal++;
        playWeaponSfx('cryo-freeze');
        this.weaponFx.spawnRing(
          hitTarget.physics.x,
          hitTarget.physics.y + 0.85,
          hitTarget.physics.z,
          0x67e8f9,
          0.25,
          1.7,
          0.26,
          0.8
        );
      }
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.06);
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'hand-cannon') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.12, _boltOrigin);
      const skyHit = this.castSkyTargetHit(_boltDir);
      if (skyHit) {
        this.dispatchCosmicSkyHit(skyHit, 'railgun', 14, '#F59E0B', _boltOrigin, 1.3);
      }
      const aimRay = this.castSurfaceShotRay(this.camera.position, _boltDir, 220);
      const convDist = Math.max(4, Math.min(aimRay.dist, 210));
      _rayEnd.copy(this.camera.position).addScaledVector(_boltDir, convDist);
      _pelletDir.subVectors(_rayEnd, _boltOrigin).normalize();
      this.weaponFx.spawnBallisticRound(
        createBallisticRound(
          _boltOrigin.x,
          _boltOrigin.y,
          _boltOrigin.z,
          _pelletDir.x,
          _pelletDir.y,
          _pelletDir.z,
          225,
          135,
          spec.impulse,
          false,
          false,
          {
            penetrationLeft: 1,
            maxAge: 2.8,
            radius: 0.22,
            colorHex: 0xf59e0b,
            headshotMult: 3.4,
            sourceWeapon: 'hand-cannon',
          }
        )
      );
      this.triggerPanicAround(this.playerPos.x, this.playerPos.z, 30);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.34);
      this.targetPitch = Math.min(MAX_PITCH, this.targetPitch + 0.044);
      playWeaponSfx('revolver-shot');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'lightning-rail') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.2, _boltOrigin);
      const skyHit = this.castSkyTargetHit(_boltDir);
      if (skyHit) {
        this.dispatchCosmicSkyHit(skyHit, 'lightning-storm', 28, '#38BDF8', _boltOrigin, 2.0);
        playWeaponSfx('arc-taser');
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.22);
        this.syncDataset();
        return true;
      }
      const hit = this.castSurfaceShotRay(this.camera.position, _boltDir, spec.radius);
      const endDist = hit.kind === 'none' ? 85 : hit.dist;
      _rayEnd.copy(this.camera.position).addScaledVector(_boltDir, endDist);
      this.weaponFx.spawnColoredBeam(_boltOrigin, _rayEnd, 0x38bdf8, 0xe0f2fe, 1.65, 0.22);
      this.weaponFx.spawnLightningArc(_boltOrigin, _rayEnd, 0x7dd3fc);
      this.weaponFx.spawnRing(_rayEnd.x, _rayEnd.y, _rayEnd.z, 0x38bdf8, 0.4, 5.2, 0.32, 0.9);
      this.damageStructuresAt(_rayEnd.x, _rayEnd.z, 7.5, 95);

      let seedNpc = hit.npcIdx;
      if (seedNpc < 0) {
        let bestD = 9.5;
        for (let i = 0; i < this.people.length; i++) {
          const p = this.people[i];
          if (p.combat.gibbed || !p.combat.alive) continue;
          const d = Math.hypot(p.pos.x - _rayEnd.x, p.pos.y - _rayEnd.z);
          if (d < bestD) {
            bestD = d;
            seedNpc = i;
          }
        }
      }
      if (seedNpc >= 0) {
        const candidates: ChainTargetCandidate[] = [];
        for (let i = 0; i < this.people.length; i++) {
          const p = this.people[i];
          if (p.combat.gibbed || !p.combat.alive) continue;
          candidates.push({
            id: i,
            x: p.pos.x,
            y: p.root.position.y + 0.95,
            z: p.pos.y,
            frozen: p.physics.frozenTimer > 0,
          });
        }
        const chain = computeChainLightningTargets(candidates, seedNpc, 5, 13.5, 5.0);
        this.arcStartScratch.copy(_rayEnd);
        for (let k = 0; k < chain.length; k++) {
          const idx = chain[k];
          const target = this.people[idx];
          this.arcEndScratch.set(target.pos.x, target.root.position.y + 1.0, target.pos.y);
          this.weaponFx.spawnLightningArc(this.arcStartScratch, this.arcEndScratch, 0x38bdf8);
          this.arcStartScratch.copy(this.arcEndScratch);
          this.damageColonist(
            idx,
            78,
            this.arcEndScratch,
            _boltDir,
            false,
            true,
            spec.impulse,
            7.4
          );
        }
      }
      this.triggerPanicAround(_rayEnd.x, _rayEnd.z, 26);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.24);
      playWeaponSfx('arc-taser');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'photon-ray') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.12, _boltOrigin);
      const skyHit = this.castSkyTargetHit(_boltDir);
      if (skyHit) {
        this.dispatchCosmicSkyHit(skyHit, 'solar-lance', 14, '#10B981', _boltOrigin, 1.7);
        playWeaponSfx('photon-ray');
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.08);
        this.syncDataset();
        return true;
      }
      const hit = this.castSurfaceShotRay(this.camera.position, _boltDir, spec.radius);
      const endDist = hit.kind === 'none' ? 110 : hit.dist;
      _rayEnd.copy(this.camera.position).addScaledVector(_boltDir, endDist);
      this.weaponFx.spawnColoredBeam(_boltOrigin, _rayEnd, 0x10b981, 0xd1fae5, 1.4, 0.14);
      if ((hit.kind === 'head' || hit.kind === 'body') && hit.npcIdx >= 0) {
        this.damageColonist(
          hit.npcIdx,
          hit.kind === 'head' ? 88 : 42,
          _rayEnd,
          _boltDir,
          false,
          true,
          spec.impulse,
          5.2
        );
      } else if (hit.kind === 'ground' || hit.kind === 'structure') {
        this.carveCraterAt(_rayEnd.x, _rayEnd.z, 2.3, 0.36, 0.9);
        this.damageStructuresAt(_rayEnd.x, _rayEnd.z, 4.2, 42);
        this.weaponFx.spawnRing(_rayEnd.x, _rayEnd.y + 0.12, _rayEnd.z, 0x10b981, 0.25, 2.6, 0.22, 0.85);
      }
      for (let i = 0; i < this.alienEntities.length; i++) {
        const st = this.alienEntities[i].state;
        if (!st.alive) continue;
        if (Math.hypot(st.x - _rayEnd.x, st.z - _rayEnd.z) < 3.6) {
          this.damageAlien(i, 32, _rayEnd);
        }
      }
      for (let i = 0; i < this.roverEntities.length; i++) {
        const rv = this.roverEntities[i].state;
        if (rv.destroyed) continue;
        if (Math.hypot(rv.x - _rayEnd.x, rv.z - _rayEnd.z) < 4.0) {
          this.damageRover(i, 28, _rayEnd);
        }
      }
      this.triggerPanicAround(_rayEnd.x, _rayEnd.z, 20);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.08);
      playWeaponSfx('photon-ray');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'sawed-off') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.0, _boltOrigin);
      const aimRay = this.castSurfaceShotRay(this.camera.position, _boltDir, 46);
      const convDist = Math.max(3.0, Math.min(aimRay.dist, 34));
      _rayEnd.copy(this.camera.position).addScaledVector(_boltDir, convDist);
      _hitDir.subVectors(_rayEnd, _boltOrigin).normalize();

      for (let k = 0; k < 14; k++) {
        const angle = (k / 14) * Math.PI * 2 + Math.random() * 0.45;
        const spread = k === 0 ? 0.015 : 0.072 + Math.random() * 0.075;
        _pelletDir
          .copy(_hitDir)
          .addScaledVector(_camRight, Math.cos(angle) * spread)
          .addScaledVector(_orthoUp, Math.sin(angle) * spread * 0.78)
          .normalize();
        this.weaponFx.spawnBallisticRound(
          createBallisticRound(
            _boltOrigin.x,
            _boltOrigin.y,
            _boltOrigin.z,
            _pelletDir.x,
            _pelletDir.y,
            _pelletDir.z,
            122 + Math.random() * 20,
            32,
            spec.impulse * 0.52,
            false,
            false,
            {
              colorHex: 0xfb7185,
              radius: 0.16,
              maxAge: 1.15,
              headshotMult: 2.5,
              sourceWeapon: 'sawed-off',
            }
          )
        );
      }
      this.triggerPanicAround(this.playerPos.x, this.playerPos.z, 30);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.44);
      this.targetPitch = Math.min(MAX_PITCH, this.targetPitch + 0.052);
      playWeaponSfx('scatter-shot');
      this.syncDataset();
      return true;
    }

    return false;
  }

  private handleVortexPull = (orbPos: THREE.Vector3, radius: number, dt: number): void => {
    let anyNewlyPulled = false;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (p.combat.gibbed) continue;
      const wasWalking = p.physics.mode === 'walk' || p.physics.mode === 'bumped';
      if (wasWalking) {
        p.physics.x = p.pos.x;
        p.physics.z = p.pos.y;
        p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
        p.physics.bodyYaw = p.facingYaw;
      }
      const pulled = applyVortexPullToNpc(
        p.physics,
        orbPos.x,
        orbPos.y,
        orbPos.z,
        radius,
        29,
        dt
      );
      if (pulled && wasWalking) {
        this.ragdollsTotal++;
        anyNewlyPulled = true;
      }
    }
    if (anyNewlyPulled) {
      playWeaponSfx('npc-ragdoll');
      this.syncDataset();
    }
  };

  private checkBallisticRoundHit = (round: BallisticRound): boolean => {
    const spd = Math.max(1e-4, Math.hypot(round.vx, round.vy, round.vz));
    _hitDir.set(round.vx / spd, round.vy / spd, round.vz / spd);

    let bestT = 2;
    let bestKind: 'none' | 'player' | 'person-head' | 'person-body' | 'alien' | 'rover' | 'wall' = 'none';
    let bestIdx = -1;

    for (let i = 0; i < this.staticColliders.length; i++) {
      const c = this.staticColliders[i];
      if (c.radius <= 0.01) continue;
      const tWall = intersectSegmentCylinder(
        round.prevX,
        round.prevY,
        round.prevZ,
        round.x,
        round.y,
        round.z,
        c.x,
        c.baseY - 0.1,
        c.topY + 0.1,
        c.z,
        c.radius + round.radius
      );
      if (tWall >= 0 && tWall < bestT) {
        bestT = tWall;
        bestKind = 'wall';
        bestIdx = i;
      }
    }

    for (let i = 0; i < this.staticBoxColliders.length; i++) {
      const b = this.staticBoxColliders[i];
      if (b.halfW <= 0.01 || b.halfD <= 0.01) continue;
      const tWall = intersectSegmentObb(
        round.prevX,
        round.prevY,
        round.prevZ,
        round.x,
        round.y,
        round.z,
        b.cx,
        b.cz,
        b.halfW,
        b.halfD,
        b.rotY,
        b.baseY - 0.1,
        b.topY + 0.1,
        round.radius
      );
      if (tWall >= 0 && tWall < bestT) {
        bestT = tWall;
        bestKind = 'wall';
        bestIdx = i;
      }
    }

    if (this.chunkManager) {
      this.nearbyColliderScratch.length = 0;
      const midX = (round.prevX + round.x) * 0.5;
      const midZ = (round.prevZ + round.z) * 0.5;
      const segRad = Math.hypot(round.x - round.prevX, round.z - round.prevZ) * 0.5 + 4;
      this.chunkManager.collectChunkCollidersNear(
        midX,
        midZ,
        segRad,
        this.nearbyColliderScratch
      );
      for (let i = 0; i < this.nearbyColliderScratch.length; i++) {
        const c = this.nearbyColliderScratch[i];
        const tWall = intersectSegmentCylinder(
          round.prevX,
          round.prevY,
          round.prevZ,
          round.x,
          round.y,
          round.z,
          c.x,
          c.baseY - 0.1,
          c.topY + 0.1,
          c.z,
          c.radius + round.radius
        );
        if (tWall >= 0 && tWall < bestT) {
          bestT = tWall;
          bestKind = 'wall';
          bestIdx = i;
        }
      }
    }

    if (round.isEnemy) {
      if (this.playerSurvival.alive) {
        const tPlayer = intersectSegmentSphere(
          round.prevX,
          round.prevY,
          round.prevZ,
          round.x,
          round.y,
          round.z,
          this.playerPos.x,
          this.playerPos.y - 0.55,
          this.playerPos.z,
          0.68 + round.radius
        );
        if (tPlayer >= 0 && tPlayer < bestT) {
          bestT = tPlayer;
          bestKind = 'player';
          bestIdx = 0;
        }
      }
    } else {
      for (let i = 0; i < this.people.length; i++) {
        const p = this.people[i];
        if (p.combat.gibbed || !p.combat.alive) continue;
        const key = `p:${i}`;
        if (round.hitTargetKeys.includes(key)) continue;
        const py = p.root.position.y;
        const tHead = intersectSegmentSphere(
          round.prevX,
          round.prevY,
          round.prevZ,
          round.x,
          round.y,
          round.z,
          p.pos.x,
          py + 1.5,
          p.pos.y,
          0.24 + round.radius
        );
        if (tHead >= 0 && tHead < bestT) {
          bestT = tHead;
          bestKind = 'person-head';
          bestIdx = i;
        }
        const tBody = intersectSegmentSphere(
          round.prevX,
          round.prevY,
          round.prevZ,
          round.x,
          round.y,
          round.z,
          p.pos.x,
          py + 0.88,
          p.pos.y,
          0.38 + round.radius
        );
        if (tBody >= 0 && tBody < bestT) {
          bestT = tBody;
          bestKind = 'person-body';
          bestIdx = i;
        }
      }

      for (let i = 0; i < this.alienEntities.length; i++) {
        const st = this.alienEntities[i].state;
        if (!st.alive) continue;
        const key = `a:${i}`;
        if (round.hitTargetKeys.includes(key)) continue;
        const tAlien = intersectSegmentSphere(
          round.prevX,
          round.prevY,
          round.prevZ,
          round.x,
          round.y,
          round.z,
          st.x,
          st.y + 0.85,
          st.z,
          1.0 + round.radius
        );
        if (tAlien >= 0 && tAlien < bestT) {
          bestT = tAlien;
          bestKind = 'alien';
          bestIdx = i;
        }
      }

      for (let i = 0; i < this.roverEntities.length; i++) {
        const st = this.roverEntities[i].state;
        if (st.destroyed) continue;
        const key = `r:${i}`;
        if (round.hitTargetKeys.includes(key)) continue;
        const tRover = intersectSegmentSphere(
          round.prevX,
          round.prevY,
          round.prevZ,
          round.x,
          round.y,
          round.z,
          st.x,
          st.y + 1.1,
          st.z,
          1.85 + round.radius
        );
        if (tRover >= 0 && tRover < bestT) {
          bestT = tRover;
          bestKind = 'rover';
          bestIdx = i;
        }
      }
    }

    if (bestKind === 'none') return false;

    const hx = round.prevX + (round.x - round.prevX) * bestT;
    const hy = round.prevY + (round.y - round.prevY) * bestT;
    const hz = round.prevZ + (round.z - round.prevZ) * bestT;
    round.x = hx;
    round.y = hy;
    round.z = hz;

    if (bestKind === 'wall') {
      if (!round.isEnemy) {
        this.damageStructuresAt(hx, hz, 2.4, Math.round(round.damage * 0.72));
      }
      _hitPos.set(hx, hy, hz);
      this.weaponFx.spawnDebrisBurst(_hitPos, 0x94a3b8, 4, 5.2, false);
      this.weaponFx.spawnRing(hx, hy, hz, round.colorHex, 0.2, 1.35, 0.24, 0.82);
      round.penetrationLeft = 0;
      return true;
    }

    if (bestKind === 'player') {
      this.damagePlayer(
        round.damage,
        round.sourceWeapon,
        round.sourceWeapon === 'drone-fire'
          ? 'Colony Security Drone'
          : this.ecosystemProfile.hasHumanColony
            ? 'Colony Security Guard'
            : `${this.ecosystemProfile.inhabitantSpeciesName} Guardian`
      );
      round.penetrationLeft = 0;
      return true;
    }

    if (bestKind === 'person-head' && bestIdx >= 0) {
      const p = this.people[bestIdx];
      round.hitTargetKeys.push(`p:${bestIdx}`);
      _hitPos.set(p.pos.x, p.root.position.y + 1.5, p.pos.y);
      this.damageColonist(
        bestIdx,
        Math.round(round.damage * (round.headshotMult / 2.5)),
        _hitPos,
        _hitDir,
        false,
        round.allowDismember,
        round.impulse,
        4.8
      );
      return true;
    }

    if (bestKind === 'person-body' && bestIdx >= 0) {
      const p = this.people[bestIdx];
      round.hitTargetKeys.push(`p:${bestIdx}`);
      _hitPos.set(hx, p.root.position.y + 0.88, hz);
      this.damageColonist(
        bestIdx,
        round.damage,
        _hitPos,
        _hitDir,
        false,
        round.allowDismember,
        round.impulse,
        4.2
      );
      return true;
    }

    if (bestKind === 'alien' && bestIdx >= 0) {
      round.hitTargetKeys.push(`a:${bestIdx}`);
      _hitPos.set(hx, hy, hz);
      this.damageAlien(bestIdx, round.damage, _hitPos);
      return true;
    }

    if (bestKind === 'rover' && bestIdx >= 0) {
      round.hitTargetKeys.push(`r:${bestIdx}`);
      _hitPos.set(hx, hy, hz);
      this.damageRover(bestIdx, round.damage, _hitPos);
      round.penetrationLeft = 0;
      return true;
    }

    return false;
  };

  private handleGrenadeDetonate = (x: number, y: number, z: number): void => {
    _hitPos.set(x, y, z);
    this.weaponFx.spawnRing(x, y + 0.12, z, 0x10b981, 0.4, 9.2, 0.52, 0.94);
    this.weaponFx.spawnRing(x, y + 0.65, z, 0xfef08a, 0.35, 6.8, 0.42, 0.88);
    this.weaponFx.spawnDebrisBurst(_hitPos, 0x475569, 14, 11.5, false);
    this.carveCraterAt(x, z, 6.8, 1.45, 0.82);
    this.damageStructuresAt(x, z, 9.5, 130);
    this.handleExplosiveBlast(_hitPos, 10.5, 22, 135, 'grenade-launcher', 'Own 40mm Frag Grenade');
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.52);
    playWeaponSfx('c4-detonate');
  };

  private handleOrbitalStrikeImpact = (x: number, y: number, z: number): void => {
    _hitPos.set(x, y, z);
    this.weaponFx.spawnSurfaceMushroom(_hitPos, 6.4);
    this.weaponFx.spawnRing(x, y + 0.2, z, 0xec4899, 1.0, 26, 0.9, 0.98);
    this.weaponFx.spawnRing(x, y + 1.2, z, 0xfef08a, 0.8, 20, 0.72, 0.92);
    this.carveCraterAt(x, z, 19, 3.8, 1.0);
    this.damageStructuresAt(x, z, 26, 280);
    this.handleExplosiveBlast(_hitPos, 24, 38, 220, 'orbital-strike', 'Own Orbital Beam Strike');
    this.cameraTrauma = 1.0;
    playWeaponSfx('orbital-impact');
  };

  private handleExplosiveBlast(
    center: THREE.Vector3,
    radius: number,
    impulse: number,
    baseDamage: number,
    sourceId = 'explosion',
    causeLabel = 'Explosion'
  ): void {
    this.colonyAlertSec = Math.max(this.colonyAlertSec, 16);
    this.lastThreatX = center.x;
    this.lastThreatZ = center.z;
    let hitAny = false;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (p.combat.gibbed) continue;
      const dx = p.pos.x - center.x;
      const dz = p.pos.y - center.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= radius) {
        const falloff = 1 - (dist / radius) * 0.45;
        const nx = dist > 0.05 ? dx / dist : Math.cos(i);
        const nz = dist > 0.05 ? dz / dist : Math.sin(i);
        _hitPos.set(p.pos.x, p.root.position.y + 0.95, p.pos.y);
        _hitDir.set(nx, 0.52, nz).normalize();
        if (p.combat.alive) {
          this.damageColonist(
            i,
            Math.round(baseDamage * falloff),
            _hitPos,
            _hitDir,
            true,
            true,
            impulse * falloff,
            7.4 + falloff * 5.0
          );
        } else {
          p.physics.x = p.pos.x;
          p.physics.z = p.pos.y;
          p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
          triggerNpcRagdoll(
            p.physics,
            nx * impulse * falloff,
            7.2 + falloff * 5.2,
            nz * impulse * falloff,
            (i * 0.47) % 1
          );
        }
        hitAny = true;
      }
    }

    for (let i = 0; i < this.alienEntities.length; i++) {
      const st = this.alienEntities[i].state;
      if (!st.alive) continue;
      const d = Math.hypot(st.x - center.x, st.z - center.z);
      if (d <= radius) {
        const falloff = 1 - (d / radius) * 0.45;
        _hitPos.set(st.x, st.y + 0.8, st.z);
        this.damageAlien(i, Math.round(baseDamage * falloff), _hitPos);
      }
    }
    for (let i = 0; i < this.roverEntities.length; i++) {
      const st = this.roverEntities[i].state;
      if (st.destroyed) continue;
      const d = Math.hypot(st.x - center.x, st.z - center.z);
      if (d <= radius + 1.8) {
        const falloff = 1 - (d / (radius + 1.8)) * 0.45;
        _hitPos.set(st.x, st.y + 1.0, st.z);
        this.damageRover(i, Math.round(baseDamage * falloff), _hitPos);
      }
    }

    if (this.playerSurvival.alive) {
      const pDx = this.playerPos.x - center.x;
      const pDy = this.playerPos.y - EYE_HEIGHT * 0.5 - center.y;
      const pDz = this.playerPos.z - center.z;
      const pDist = Math.hypot(pDx, pDy, pDz);
      const selfReach = radius * 0.96;
      if (pDist < selfReach) {
        const pFalloff = Math.max(0.18, 1 - (pDist / selfReach) * 0.78);
        const selfDmg = Math.round(baseDamage * 0.82 * pFalloff);
        this.damagePlayer(selfDmg, sourceId, causeLabel);
        const hDist = Math.hypot(pDx, pDz) || 1;
        const knock = Math.min(20, impulse * 0.55 * pFalloff);
        this.playerVel.x += (pDx / hDist) * knock;
        this.playerVel.z += (pDz / hDist) * knock;
        this.verticalVel = Math.max(this.verticalVel, 4.5 + pFalloff * 6.5);
        this.isGrounded = false;
      }
    }

    this.triggerPanicAround(center.x, center.z, radius + 18);
    if (hitAny) {
      this.syncDataset();
    }
  }

  private handleVortexDetonate = (
    center: THREE.Vector3,
    radius: number,
    impulse: number
  ): void => {
    this.carveCraterAt(center.x, center.z, 7.5, 1.35, 0.72);
    this.damageStructuresAt(center.x, center.z, radius * 0.85, 95);
    this.handleExplosiveBlast(center, radius, impulse, 130, 'vortex-gun', 'Own Vortex Collapse');
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.58);
    playWeaponSfx('vortex-detonate');
  };

  private handleRadialExplosion = (
    center: THREE.Vector3,
    radius: number,
    impulse: number
  ): void => {
    this.handleExplosiveBlast(center, radius, impulse, 120, 'meteor', 'Own Sky Meteor');
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.55);
    playWeaponSfx('meteor-impact');
  };

  private handleAntiGravLift = (center: THREE.Vector3, radius: number, dt: number): void => {
    const gFactor = THREE.MathUtils.clamp(this.planet.surfaceGravityG, 0.32, 2.2);
    const gravityAccel = 15.5 * (0.45 + gFactor * 0.55);
    let liftedNew = false;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (p.combat.gibbed) continue;
      const wasRagdoll = p.physics.mode === 'ragdoll';
      if (!wasRagdoll) {
        p.physics.x = p.pos.x;
        p.physics.z = p.pos.y;
        p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
        p.physics.bodyYaw = p.facingYaw;
      }
      const lifted = applyAntiGravToNpc(
        p.physics,
        center.x,
        center.y,
        center.z,
        radius,
        gravityAccel,
        dt
      );
      if (lifted && !wasRagdoll) {
        this.ragdollsTotal++;
        liftedNew = true;
      }
    }
    if (liftedNew) {
      this.syncDataset();
    }
  };

  private checkSurfaceBoltHit = (
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    impulse: number,
    splashRadius: number
  ): boolean => {
    let directHit = false;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (p.combat.gibbed) continue;
      const dx = pos.x - p.pos.x;
      const dz = pos.z - p.pos.y;
      const py = p.root.position.y;
      if (dx * dx + dz * dz < 0.78 * 0.78 && pos.y >= py - 0.1 && pos.y <= py + 1.9) {
        directHit = true;
        break;
      }
    }

    let hitWall = false;
    if (!directHit) {
      for (let i = 0; i < this.staticColliders.length; i++) {
        const c = this.staticColliders[i];
        if (c.radius <= 0.01) continue;
        if (pos.y < c.baseY || pos.y > c.topY) continue;
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        if (dx * dx + dz * dz <= c.radius * c.radius) {
          hitWall = true;
          break;
        }
      }
      if (!hitWall) {
        for (let i = 0; i < this.staticBoxColliders.length; i++) {
          const b = this.staticBoxColliders[i];
          if (b.halfW <= 0.01 || b.halfD <= 0.01) continue;
          if (pos.y < b.baseY || pos.y > b.topY) continue;
          const cosR = Math.cos(b.rotY);
          const sinR = Math.sin(b.rotY);
          const dx = pos.x - b.cx;
          const dz = pos.z - b.cz;
          const lx = dx * cosR - dz * sinR;
          const lz = dx * sinR + dz * cosR;
          if (Math.abs(lx) <= b.halfW + 0.25 && Math.abs(lz) <= b.halfD + 0.25) {
            hitWall = true;
            break;
          }
        }
      }
    }

    if (!directHit && !hitWall) return false;
    if (impulse <= 0) return true;

    const vLen = Math.max(0.01, Math.hypot(vel.x, vel.z));
    const vxDir = vel.x / vLen;
    const vzDir = vel.z / vLen;
    let launchedAny = false;

    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (p.combat.gibbed) continue;
      const dx = p.pos.x - pos.x;
      const dz = p.pos.y - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= splashRadius) {
        const falloff = 1 - (dist / splashRadius) * 0.45;
        const nx = dist > 0.05 ? dx / dist : vxDir;
        const nz = dist > 0.05 ? dz / dist : vzDir;
        p.physics.x = p.pos.x;
        p.physics.z = p.pos.y;
        p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
        p.physics.bodyYaw = p.facingYaw;
        triggerNpcRagdoll(
          p.physics,
          (nx * 0.6 + vxDir * 0.55) * impulse * falloff,
          5.6 + falloff * 3.8,
          (nz * 0.6 + vzDir * 0.55) * impulse * falloff,
          (i * 0.53) % 1
        );
        this.ragdollsTotal++;
        launchedAny = true;
      }
    }
    if (launchedAny) {
      playWeaponSfx('npc-ragdoll');
      this.syncDataset();
    }
    return true;
  };

  private handleDiscBounce = (): void => {
    playWeaponSfx('disc-ricochet');
  };

  private handleMiniNukeDetonate = (
    center: THREE.Vector3,
    radius: number,
    impulse: number
  ): void => {
    this.carveCraterAt(center.x, center.z, 17, 3.4, 1.0);
    this.damageStructuresAt(center.x, center.z, radius, 240);
    this.handleExplosiveBlast(center, radius, impulse, 190, 'mini-nuke', 'Own Pocket Nuke');
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.85);
    playWeaponSfx('mini-nuke-detonate');
  };

  private checkSurfaceDiscNpcHit = (
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    impulse: number,
    splashRadius: number
  ): boolean => {
    if (this.playerSurvival.alive) {
      const pDx = this.playerPos.x - pos.x;
      const pDy = this.playerPos.y - 0.6 - pos.y;
      const pDz = this.playerPos.z - pos.z;
      const pDistSq = pDx * pDx + pDy * pDy + pDz * pDz;
      if (pDistSq < 1.15 * 1.15 && pDx * vel.x + pDz * vel.z > 0.25) {
        this.damagePlayer(36, 'bounce-cannon', 'Rebounding Ricochet Saw');
        return true;
      }
    }
    let hitAny = false;
    const vLen = Math.max(0.01, Math.hypot(vel.x, vel.z));
    const vxDir = vel.x / vLen;
    const vzDir = vel.z / vLen;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (p.combat.gibbed) continue;
      const dx = p.pos.x - pos.x;
      const dz = p.pos.y - pos.z;
      const py = p.root.position.y;
      if (dx * dx + dz * dz < 1.18 * 1.18 && pos.y >= py - 0.25 && pos.y <= py + 2.0) {
        hitAny = true;
        break;
      }
    }
    if (!hitAny) return false;
    this.damageStructuresAt(pos.x, pos.z, 2.5, 24);
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (p.combat.gibbed) continue;
      const dx = p.pos.x - pos.x;
      const dz = p.pos.y - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= splashRadius) {
        const falloff = 1 - (dist / splashRadius) * 0.4;
        const nx = dist > 0.05 ? dx / dist : vxDir;
        const nz = dist > 0.05 ? dz / dist : vzDir;
        _hitPos.set(p.pos.x, pos.y, p.pos.y);
        _hitDir.set(nx * 0.55 + vxDir * 0.65, 0.36, nz * 0.55 + vzDir * 0.65).normalize();
        if (p.combat.alive) {
          this.damageColonist(
            i,
            Math.round(64 * falloff),
            _hitPos,
            _hitDir,
            false,
            true,
            impulse * falloff,
            6.2 + falloff * 3.4
          );
        } else {
          p.physics.x = p.pos.x;
          p.physics.z = p.pos.y;
          p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
          triggerNpcRagdoll(
            p.physics,
            _hitDir.x * impulse * falloff,
            6.2,
            _hitDir.z * impulse * falloff,
            (i * 0.57) % 1
          );
        }
      }
    }
    this.syncDataset();
    return true;
  };

  public setMovePadInput(forward: number, right: number): void {
    this.padForward = THREE.MathUtils.clamp(forward, -1, 1);
    this.padRight = THREE.MathUtils.clamp(right, -1, 1);
  }

  public setJetpackHeld(held: boolean): void {
    this.jetpackBtnHeld = held;
    if (held && this.isGrounded && !this.jetpackState.lockedOut && this.jetpackState.fuel > 0.05) {
      this.verticalVel = 5.4;
      this.isGrounded = false;
      this.airborneSec = 0.2;
      playWeaponSfx('jetpack-thrust');
    }
  }

  public triggerJump(): void {
    if (!this.isGrounded) return;
    const gFactor = THREE.MathUtils.clamp(this.planet.surfaceGravityG, 0.32, 2.2);
    this.verticalVel = 6.8 + (1.0 - Math.min(1.0, gFactor)) * 2.4;
    this.isGrounded = false;
    this.airborneSec = 0;
    playWeaponSfx('jump');
  }

  private getVehicleDisplayLabel(idx: number): string {
    const rv = this.roverEntities[idx];
    if (!rv) return 'Vehicle';
    if (rv.traffic) {
      switch (rv.traffic.assetKey) {
        case 'sedan_sports':
          return 'Sports Car';
        case 'truck':
          return 'Utility Truck';
        case 'ambulance':
          return 'Ambulance';
        default:
          return 'City Sedan';
      }
    }
    return 'Planetary Rover';
  }

  private exitDrivingVehicle(): void {
    if (this.drivingVehicleIdx < 0) return;
    const rv = this.roverEntities[this.drivingVehicleIdx];
    if (rv && this.drivingState) {
      const sideX = Math.cos(this.drivingState.yaw) * 2.8;
      const sideZ = -Math.sin(this.drivingState.yaw) * 2.8;
      const ex = this.drivingState.x + sideX;
      const ez = this.drivingState.z + sideZ;
      const ey = this.groundHeightAt(ex, ez);
      this.playerPos.set(ex, ey + EYE_HEIGHT, ez);
      this.yaw = this.drivingState.yaw + Math.PI;
      this.targetYaw = this.yaw;
      this.pitch = -0.05;
      this.targetPitch = -0.05;
      rv.rig.root.rotation.order = 'XYZ';
      rv.rig.root.rotation.set(0, this.drivingState.yaw, 0);
    }
    this.drivingVehicleIdx = -1;
    this.drivingState = null;
    this.driveLookYawOffset = 0;
    this.callbacks.onVehicleHudChange?.({
      driving: false,
      vehicleLabel: '',
      speedKmh: 0,
      boostFuel: 1,
      nearbyLabel: null,
    });
  }

  public toggleDriveVehicle(): boolean {
    if (!this.playerSurvival.alive || this.planetDestroyed) return false;
    if (this.drivingVehicleIdx >= 0) {
      this.exitDrivingVehicle();
      playWeaponSfx('ui-weapon-holster');
      return false;
    }
    this.drivableCandidatesScratch.length = 0;
    for (let i = 0; i < this.roverEntities.length; i++) {
      const rv = this.roverEntities[i];
      this.drivableCandidatesScratch.push({
        index: i,
        x: rv.state.x,
        z: rv.state.z,
        destroyed: rv.state.destroyed,
        label: this.getVehicleDisplayLabel(i),
      });
    }
    const found = findNearestDrivableVehicle(
      this.playerPos.x,
      this.playerPos.z,
      this.drivableCandidatesScratch,
      6.5
    );
    if (!found) return false;
    const rv = this.roverEntities[found.index];
    this.setSniperScoped(false);
    this.drivingVehicleIdx = found.index;
    this.drivingState = createDrivingVehicleState(
      rv.state.x,
      rv.state.y,
      rv.state.z,
      rv.state.yaw
    );
    this.driveLookYawOffset = 0;
    this.playerVel.set(0, 0, 0);
    this.verticalVel = 0;
    this.isGrounded = true;
    playWeaponSfx('ui-weapon-equip');
    this.callbacks.onVehicleHudChange?.({
      driving: true,
      vehicleLabel: found.label,
      speedKmh: 0,
      boostFuel: 1,
      nearbyLabel: null,
    });
    return true;
  }

  public fillMinimapSnapshot(out: SurfaceMinimapSnapshot): boolean {
    if (this.disposed) return false;
    out.playerX = this.playerPos.x;
    out.playerZ = this.playerPos.z;
    out.playerYaw =
      this.drivingVehicleIdx >= 0 && this.drivingState
        ? this.drivingState.yaw + Math.PI
        : this.yaw;
    out.driving = this.drivingVehicleIdx >= 0;
    out.isEarthCity = this.ecosystemProfile.hasHumanCity;

    out.buildings.length = 0;
    for (let i = 0; i < this.destructibles.length; i++) {
      const d = this.destructibles[i];
      if (d.kind !== 'biodome' && d.kind !== 'beacon') continue;
      out.buildings.push({ x: d.x, z: d.z, r: d.radius, intact: !d.destroyed });
    }

    out.vehicles.length = 0;
    for (let i = 0; i < this.roverEntities.length; i++) {
      const rv = this.roverEntities[i];
      if (rv.state.destroyed) continue;
      out.vehicles.push({
        x: rv.state.x,
        z: rv.state.z,
        driving: i === this.drivingVehicleIdx,
      });
    }

    out.npcs.length = 0;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (!p.combat.alive || p.combat.gibbed) continue;
      out.npcs.push({ x: p.pos.x, z: p.pos.y, hostile: false });
    }
    for (let i = 0; i < this.alienEntities.length; i++) {
      const a = this.alienEntities[i].state;
      if (!a.alive) continue;
      out.npcs.push({ x: a.x, z: a.z, hostile: true });
    }

    out.threats.length = 0;
    const snap = this.lastOrbitalSnap;
    if (snap) {
      const pR = Math.max(1, snap.planetRadiusVisual || 26);
      const mapScale = 120 / pR;
      for (let i = 0; i < snap.blackHoles.length; i++) {
        const bh = snap.blackHoles[i];
        out.threats.push({
          kind: 'black-hole',
          x: this.playerPos.x + bh.relX * mapScale,
          z: this.playerPos.z + bh.relZ * mapScale,
        });
      }
      for (let i = 0; i < snap.leviathans.length; i++) {
        const head = snap.leviathans[i].segments[0];
        if (!head) continue;
        out.threats.push({
          kind: 'leviathan',
          x: this.playerPos.x + head.relX * mapScale,
          z: this.playerPos.z + head.relZ * mapScale,
        });
      }
      for (let i = 0; i < snap.ships.length; i++) {
        const sh = snap.ships[i];
        if (sh.kind !== 'dreadnought') continue;
        out.threats.push({
          kind: 'armada',
          x: this.playerPos.x + sh.relX * mapScale,
          z: this.playerPos.z + sh.relZ * mapScale,
        });
      }
      for (let i = 0; i < snap.projectiles.length; i++) {
        const pr = snap.projectiles[i];
        if (pr.kind !== 'moon-throw') continue;
        out.threats.push({
          kind: 'moon',
          x: this.playerPos.x + pr.relX * mapScale,
          z: this.playerPos.z + pr.relZ * mapScale,
        });
      }
    }
    return true;
  }

  private updatePlayer(deltaSec: number): void {
    const dt = Math.min(deltaSec, 0.05);
    this.elapsedTime += dt;

    if (!this.planetDestroyed) {
      const survStep = stepPlayerSurvival(this.playerSurvival, dt);
      if (survStep.justRespawned) {
        const safe = findSafeRespawnOutsideHoles(this.surfaceEffects, 0, 18);
        const startY = this.groundHeightAt(safe.x, safe.z) + EYE_HEIGHT;
        this.playerPos.set(safe.x, startY, safe.z);
        this.playerVel.set(0, 0, 0);
        this.verticalVel = 0;
        this.abyssFallSec = 0;
        this.isGrounded = true;
        this.pitch = -0.04;
        this.targetPitch = -0.04;
        this.emitPlayerSurvival(true);
      } else if (!this.playerSurvival.alive || this.playerSurvival.hitFlash > 0.001) {
        this.emitPlayerSurvival(false);
      }
    } else {
      this.playerSurvival.hitFlash = Math.max(0.22, this.playerSurvival.hitFlash - dt * 0.35);
      this.emitPlayerSurvival(false);
    }

    const targetFov = this.sniperScoped ? computeSniperFovDeg(this.sniperZoomLevel) : 60;
    const fovSpring = stepCriticallyDampedSpring(
      this.currentCameraFov,
      this.cameraFovVel,
      targetFov,
      12.5,
      dt
    );
    if (
      Math.abs(fovSpring.value - this.currentCameraFov) > 1e-3 ||
      Math.abs(targetFov - this.currentCameraFov) > 1e-3
    ) {
      this.currentCameraFov = fovSpring.value;
      this.cameraFovVel = fovSpring.velocity;
      this.camera.fov = this.currentCameraFov;
      this.camera.updateProjectionMatrix();
    }
    if (this.sniperScoped) {
      this.emitSniperScopeHud(false);
    }

    if (!this.playerSurvival.alive) {
      const gY = this.groundHeightAt(this.playerPos.x, this.playerPos.z);
      this.playerPos.y += (gY + 0.36 - this.playerPos.y) * Math.min(1, dt * 8);
      this.playerVel.set(0, 0, 0);
      this.camera.position.copy(this.playerPos);
      _euler.set(0.28, this.yaw, 0.42, 'YXZ');
      this.camera.quaternion.setFromEuler(_euler);
      return;
    }

    const lookAlpha = this.isSoftwareGl ? 1 : 1 - Math.exp(-16 * dt);

    const arrowYaw =
      (this.pressedKeys.has('ArrowLeft') ? 1 : 0) - (this.pressedKeys.has('ArrowRight') ? 1 : 0);
    const arrowPitch =
      (this.pressedKeys.has('ArrowUp') ? 1 : 0) - (this.pressedKeys.has('ArrowDown') ? 1 : 0);
    if (arrowYaw !== 0 || arrowPitch !== 0) {
      const scopeSens = this.sniperScoped
        ? computeSniperSensitivityScale(this.currentCameraFov)
        : 1;
      if (arrowYaw !== 0) {
        this.targetYaw += arrowYaw * 1.95 * scopeSens * dt;
      }
      if (arrowPitch !== 0) {
        this.targetPitch = THREE.MathUtils.clamp(
          this.targetPitch + arrowPitch * 1.45 * scopeSens * dt,
          -MAX_PITCH,
          MAX_PITCH
        );
      }
    }

    this.yaw += wrapAngleDelta(this.targetYaw - this.yaw) * lookAlpha;
    this.pitch += (this.targetPitch - this.pitch) * lookAlpha;
    let shakeYaw = 0;
    let shakePitch = 0;
    let shakeRoll = 0;
    if (this.cameraTrauma > 0.001) {
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.9);
      const shake = this.cameraTrauma * this.cameraTrauma * 0.035;
      const t = this.elapsedTime * 54;
      shakeYaw = Math.sin(t * 1.4) * shake;
      shakePitch = Math.cos(t * 1.8) * shake;
      shakeRoll = Math.sin(t * 2.2) * shake * 1.25;
    }
    _euler.set(this.pitch + shakePitch, this.yaw + shakeYaw, shakeRoll, 'YXZ');
    this.camera.quaternion.setFromEuler(_euler);

    const keyForward =
      (this.pressedKeys.has('KeyW') ? 1 : 0) - (this.pressedKeys.has('KeyS') ? 1 : 0);
    const keyRight =
      (this.pressedKeys.has('KeyD') ? 1 : 0) - (this.pressedKeys.has('KeyA') ? 1 : 0);

    const forward = THREE.MathUtils.clamp(keyForward + this.padForward, -1, 1);
    const right = THREE.MathUtils.clamp(keyRight + this.padRight, -1, 1);

    if (this.drivingVehicleIdx >= 0 && this.drivingState) {
      const rv = this.roverEntities[this.drivingVehicleIdx];
      if (!rv || rv.state.destroyed) {
        this.exitDrivingVehicle();
      } else {
        const maxR = this.isGasGiant
          ? this.getWalkMaxRadius()
          : Math.max(this.getWalkMaxRadius(), Math.hypot(this.drivingState.x, this.drivingState.z) + 520);
        const stepRes = stepVehicleDriving(
          this.drivingState,
          {
            throttle: forward,
            steer: right,
            handbrake: this.pressedKeys.has('Space'),
            boost: this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight'),
          },
          dt,
          (x, z) => this.groundHeightAt(x, z),
          this.staticColliders,
          this.staticBoxColliders,
          maxR
        );
        const ds = this.drivingState;
        rv.state.x = ds.x;
        rv.state.y = ds.y;
        rv.state.z = ds.z;
        rv.state.yaw = ds.yaw;
        rv.state.wheelSpin = ds.wheelSpin;
        if (rv.traffic) {
          rv.traffic.x = ds.x;
          rv.traffic.y = ds.y;
          rv.traffic.z = ds.z;
          rv.traffic.yaw = ds.yaw;
          rv.traffic.wheelSpin = ds.wheelSpin;
        }
        rv.rig.root.position.set(ds.x, ds.y, ds.z);
        rv.rig.root.rotation.order = 'YXZ';
        rv.rig.root.rotation.set(-ds.pitch, ds.yaw, ds.roll);
        for (let w = 0; w < rv.rig.wheels.length; w++) {
          rv.rig.wheels[w].rotation.x = ds.wheelSpin;
        }
        this.playerPos.set(ds.x, ds.y + EYE_HEIGHT, ds.z);
        this.playerSpeedVx = Math.sin(ds.yaw) * ds.speed;
        this.playerSpeedVz = Math.cos(ds.yaw) * ds.speed;

        if (stepRes.impactSpeed > 14) {
          this.cameraTrauma = Math.min(1, this.cameraTrauma + Math.min(0.45, stepRes.impactSpeed * 0.015));
          playWeaponSfx('land-impact');
        }
        if (Math.abs(ds.speed) > 6.5) {
          this.triggerStreetPropsInRadius(ds.x, ds.z, 2.3);
          const hitDir = _hitDir.set(Math.sin(ds.yaw), 0.35, Math.cos(ds.yaw)).normalize();
          for (let i = 0; i < this.people.length; i++) {
            const p = this.people[i];
            if (!p.combat.alive || p.combat.gibbed) continue;
            if (Math.hypot(p.pos.x - ds.x, p.pos.y - ds.z) < 2.4) {
              _hitPos.set(p.pos.x, p.root.position.y + 0.9, p.pos.y);
              this.damageColonist(
                i,
                Math.min(140, Math.abs(ds.speed) * 4.2),
                _hitPos,
                hitDir,
                false,
                false,
                Math.abs(ds.speed) * 1.15,
                6.4
              );
            }
          }
        }

        const camPose = computeVehicleChaseCamera(
          ds,
          this.driveLookYawOffset,
          this.pitch,
          (x, z) => this.groundHeightAt(x, z)
        );
        const camAlpha = 1 - Math.exp(-11 * dt);
        this.camera.position.x += (camPose.camX - this.camera.position.x) * camAlpha;
        this.camera.position.y += (camPose.camY - this.camera.position.y) * camAlpha;
        this.camera.position.z += (camPose.camZ - this.camera.position.z) * camAlpha;
        this.camera.lookAt(camPose.lookX, camPose.lookY, camPose.lookZ);

        const nowMs = performance.now();
        if (nowMs - this.lastVehicleHudPushMs >= 65) {
          this.lastVehicleHudPushMs = nowMs;
          this.callbacks.onVehicleHudChange?.({
            driving: true,
            vehicleLabel: this.getVehicleDisplayLabel(this.drivingVehicleIdx),
            speedKmh: stepRes.speedKmh,
            boostFuel: ds.boostFuel,
            nearbyLabel: null,
          });
        }
        return;
      }
    } else {
      const nowMs = performance.now();
      if (nowMs - this.lastVehicleHudPushMs >= 140) {
        this.lastVehicleHudPushMs = nowMs;
        this.drivableCandidatesScratch.length = 0;
        for (let i = 0; i < this.roverEntities.length; i++) {
          const rv = this.roverEntities[i];
          this.drivableCandidatesScratch.push({
            index: i,
            x: rv.state.x,
            z: rv.state.z,
            destroyed: rv.state.destroyed,
            label: this.getVehicleDisplayLabel(i),
          });
        }
        const near = findNearestDrivableVehicle(
          this.playerPos.x,
          this.playerPos.z,
          this.drivableCandidatesScratch,
          6.5
        );
        this.callbacks.onVehicleHudChange?.({
          driving: false,
          vehicleLabel: '',
          speedKmh: 0,
          boostFuel: 1,
          nearbyLabel: near ? near.label : null,
        });
      }
    }

    if (this.grappleRemainingSec > 0) {
      this.grappleRemainingSec = Math.max(0, this.grappleRemainingSec - dt);
      const pull = computeGrapplePull(
        this.playerPos.x,
        this.playerPos.y,
        this.playerPos.z,
        this.grappleAnchor.x,
        this.grappleAnchor.y + 1.4,
        this.grappleAnchor.z,
        25,
        2.8,
        2.8
      );
      if (pull.arrived || this.grappleRemainingSec <= 0) {
        this.grappleRemainingSec = 0;
        this.grappleVisualTimer = 0;
      } else {
        this.playerVel.set(pull.vx, 0, pull.vz);
        this.verticalVel = pull.vy;
        this.isGrounded = false;
      }
    } else if (Math.abs(forward) > 0.02 || Math.abs(right) > 0.02) {
      this.camera.getWorldDirection(_camForward);
      _camForward.y = 0;
      if (_camForward.lengthSq() < 0.0001) _camForward.set(0, 0, -1);
      _camForward.normalize();
      _camRight.crossVectors(_camForward, _worldUp).normalize();

      _moveDir
        .set(0, 0, 0)
        .addScaledVector(_camForward, forward)
        .addScaledVector(_camRight, right);
      if (_moveDir.lengthSq() > 1) _moveDir.normalize();

      const sprint =
        this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight') ? 2.0 : 1.0;
      const walkSpeed = 7.4 * sprint;
      this.playerVel.lerp(_moveDir.multiplyScalar(walkSpeed), 1 - Math.exp(-10 * dt));
    } else {
      this.playerVel.multiplyScalar(Math.exp(-9 * dt));
      if (this.playerVel.lengthSq() < 0.001) this.playerVel.set(0, 0, 0);
    }

    const prevX = this.playerPos.x;
    const prevZ = this.playerPos.z;
    // Capture approach velocity BEFORE solid-collider clamping so head-on bumps & sprint tackles register cleanly
    this.playerSpeedVx = this.playerVel.x;
    this.playerSpeedVz = this.playerVel.z;
    this.movePlayerHorizontal(this.playerVel.x * dt, this.playerVel.z * dt);

    const movedDist = Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ);
    const isSprinting =
      this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight');
    if (this.isGrounded && movedDist > 0.001) {
      this.walkBobPhase += Math.min(0.6, movedDist * 1.45);
    }
    const step = advanceFootstepCadence(
      this.footstepDist,
      movedDist,
      this.isGrounded,
      isSprinting
    );
    this.footstepDist = step.nextDistance;
    if (step.triggered) {
      playWeaponSfx('footstep');
    }

    const groundY = Math.max(
      this.groundHeightAt(this.playerPos.x, this.playerPos.z),
      this.currentSupportY
    );
    const bob = this.isGrounded
      ? Math.sin(this.walkBobPhase) * 0.045 * Math.min(1, this.playerVel.length() / 4)
      : 0;
    const floorEyeY = groundY + EYE_HEIGHT + bob;

    if (this.landingDropSec > 0) {
      this.landingDropSec = Math.max(0, this.landingDropSec - dt);
      const t = 1 - this.landingDropSec / 0.65;
      const easeOut = 1 - Math.pow(1 - t, 3);
      this.playerPos.y = floorEyeY + (1 - easeOut) * 7.2;
      this.verticalVel = 0;
      this.isGrounded = this.landingDropSec <= 0;
      if (this.landingDropSec <= 0) {
        playWeaponSfx('land-impact');
      }
    } else {
      if (this.isGrounded && this.playerPos.y - floorEyeY > 0.35) {
        this.isGrounded = false;
        this.airborneSec = 0.16;
      }

      const gFactor = THREE.MathUtils.clamp(this.planet.surfaceGravityG, 0.32, 2.2);
      const gravity = 15.5 * (0.45 + gFactor * 0.55);
      if (!this.isGrounded) {
        this.airborneSec += dt;
      } else {
        this.airborneSec = 0;
      }

      const spaceHeld = this.pressedKeys.has('Space');
      const jetWant =
        this.jetpackBtnHeld || (spaceHeld && !this.isGrounded && this.airborneSec >= 0.14);
      const jpStep = stepJetpack(this.jetpackState, jetWant, this.isGrounded, dt, gravity);

      if (!this.isGrounded) {
        if (jpStep.accelY > 0) {
          this.verticalVel = Math.min(15.5, this.verticalVel + (jpStep.accelY - gravity) * dt);
          this.jetpackFlameAccum += dt;
          if (this.jetpackFlameAccum >= 0.05) {
            this.jetpackFlameAccum = 0;
            _jetExhaustOrigin.set(
              this.playerPos.x,
              this.playerPos.y - EYE_HEIGHT + 0.35,
              this.playerPos.z
            );
            this.weaponFx.spawnFlamePuff(_jetExhaustOrigin, _jetExhaustDir, 7.5, 0.24, 0.82, true);
          }
          const nowJet = performance.now();
          if (nowJet - this.jetpackSfxMs >= 145) {
            this.jetpackSfxMs = nowJet;
            playWeaponSfx('jetpack-thrust');
          }
        } else {
          this.verticalVel -= gravity * dt;
        }
        this.playerPos.y += this.verticalVel * dt;
        const maxCeilingY = Math.max(0, floorEyeY) + 46;
        if (this.playerPos.y > maxCeilingY) {
          this.playerPos.y = maxCeilingY;
          if (this.verticalVel > 0) this.verticalVel = 0;
        }
        const activeHole = sampleBoreHoleAt(this.surfaceEffects, this.playerPos.x, this.playerPos.z);
        if (activeHole && this.playerPos.y < -4.5) {
          this.abyssFallSec += dt;
          this.cameraTrauma = Math.max(this.cameraTrauma, Math.min(0.75, this.abyssFallSec * 0.3));
          if (this.abyssFallSec >= 2.5 || this.playerPos.y < -95) {
            this.abyssFallSec = 0;
            this.damagePlayer(
              999,
              'abyss-fall',
              activeHole.kind === 'through-planet'
                ? 'Fell into planetary core'
                : 'Fell into abyssal pit'
            );
          }
        } else {
          this.abyssFallSec = 0;
        }
        if (this.playerPos.y <= floorEyeY) {
          if (this.verticalVel < -2.2) {
            playWeaponSfx('land-impact');
          }
          this.playerPos.y = floorEyeY;
          this.verticalVel = 0;
          this.isGrounded = true;
          this.airborneSec = 0;
        }
      } else {
        this.playerPos.y += (floorEyeY - this.playerPos.y) * Math.min(1, dt * 14);
      }

      if (
        Math.abs(this.jetpackState.fuel - this.lastReportedJetpackFuel) >= 0.015 ||
        this.jetpackState.active !== this.lastReportedJetpackActive
      ) {
        this.lastReportedJetpackFuel = this.jetpackState.fuel;
        this.lastReportedJetpackActive = this.jetpackState.active;
        this.callbacks.onJetpackFuelChange?.(
          this.jetpackState.fuel,
          this.jetpackState.active
        );
      }
    }

    this.camera.position.copy(this.playerPos);

    if (this.grappleRemainingSec > 0) {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 0.9, _boltOrigin);
      this.weaponFx.setGrappleTether(true, _boltOrigin, this.grappleAnchor);
    } else if (this.grappleVisualTimer > 0 && this.grappleTargetNpcIdx >= 0) {
      this.grappleVisualTimer = Math.max(0, this.grappleVisualTimer - dt);
      const npc = this.people[this.grappleTargetNpcIdx];
      if (npc && this.grappleVisualTimer > 0) {
        this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 0.9, _boltOrigin);
        this.arcEndScratch.set(npc.pos.x, npc.root.position.y + 0.95, npc.pos.y);
        this.weaponFx.setGrappleTether(true, _boltOrigin, this.arcEndScratch);
      } else {
        this.grappleTargetNpcIdx = -1;
        this.weaponFx.setGrappleTether(false);
      }
    } else {
      this.weaponFx.setGrappleTether(false);
    }

    const nowMs = performance.now();
    if (nowMs - this.lastDatasetPushMs >= 150) {
      this.lastDatasetPushMs = nowMs;
      this.syncDataset();
    }
  }

  private syncDataset(): void {
    let activeRagdolls = 0;
    let activeBumps = 0;
    for (let i = 0; i < this.people.length; i++) {
      const m = this.people[i].physics.mode;
      if (m === 'ragdoll') activeRagdolls++;
      else if (m === 'bumped') activeBumps++;
    }
    this.container.dataset.playerPos = `${this.playerPos.x.toFixed(2)},${this.playerPos.y.toFixed(2)},${this.playerPos.z.toFixed(2)}`;
    this.container.dataset.ragdollCount = String(activeRagdolls);
    this.container.dataset.bumpCount = String(activeBumps);
    this.container.dataset.ragdollsTotal = String(this.ragdollsTotal);
    this.container.dataset.bumpsTotal = String(this.bumpsTotal);
    this.container.dataset.shotsFired = String(this.shotsFiredTotal);
  }

  private movePlayerHorizontal(dx: number, dz: number): void {
    const feetY = this.playerPos.y - EYE_HEIGHT;
    let cyls: readonly SurfaceCylinderCollider[] = this.staticColliders;
    if (this.chunkManager) {
      this.nearbyColliderScratch.length = 0;
      for (let i = 0; i < this.staticColliders.length; i++) {
        this.nearbyColliderScratch.push(this.staticColliders[i]);
      }
      this.chunkManager.collectChunkCollidersNear(
        this.playerPos.x + dx,
        this.playerPos.z + dz,
        24,
        this.nearbyColliderScratch
      );
      cyls = this.nearbyColliderScratch;
    }
    resolveSurfaceMovement(
      this.playerPos,
      this.playerVel,
      dx,
      dz,
      feetY,
      PLAYER_RADIUS,
      PLAYER_HEIGHT,
      cyls,
      this.collisionResult,
      this.personColliders,
      this.staticBoxColliders
    );
    this.currentSupportY = this.collisionResult.supportY;
    this.clampPlayerBounds();
  }

  private updateSummitPlume(deltaSec: number): void {
    const sp = this.summitPlume;
    if (!sp) return;
    const dt = Math.min(deltaSec, 0.05);
    for (let i = 0; i < sp.count; i++) {
      sp.ages[i] += dt;
      if (sp.ages[i] >= sp.lifetimes[i]) {
        sp.ages[i] = 0;
        sp.positions[i * 3] = sp.origin.x;
        sp.positions[i * 3 + 1] = sp.origin.y;
        sp.positions[i * 3 + 2] = sp.origin.z;
      }
      const t = sp.ages[i];
      const life = sp.lifetimes[i];
      const frac = t / life;
      const vx = sp.velocities[i * 3];
      const vy = sp.velocities[i * 3 + 1];
      const vz = sp.velocities[i * 3 + 2];

      const px = sp.origin.x + vx * t;
      const py = sp.origin.y + vy * t - 4.2 * t * t;
      const pz = sp.origin.z + vz * t;

      const scale = Math.sin(Math.min(1, frac) * Math.PI) * 1.15;
      sp.dummy.position.set(px, py, pz);
      sp.dummy.scale.setScalar(Math.max(0.01, scale));
      sp.dummy.rotation.set(t * 1.8, t * 2.2, 0);
      sp.dummy.updateMatrix();
      sp.mesh.setMatrixAt(i, sp.dummy.matrix);
    }
    sp.mesh.instanceMatrix.needsUpdate = true;
  }

  private clampPlayerBounds(): void {
    if (!this.isGasGiant) return;
    const maxR = this.getWalkMaxRadius();
    const dist = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (dist > maxR) {
      const k = maxR / dist;
      this.playerPos.x *= k;
      this.playerPos.z *= k;
    }
  }

  private updateStreamingLifeBubble(nowMs: number): void {
    if (this.isGasGiant || nowMs - this.lastLifeStreamMs < 650) return;
    this.lastLifeStreamMs = nowMs;

    const px = this.playerPos.x;
    const pz = this.playerPos.z;
    if (Math.hypot(px, pz) < 115) return;

    this.camera.getWorldDirection(_camForward);
    const fwdLen = Math.hypot(_camForward.x, _camForward.z);
    const fx = fwdLen > 1e-3 ? _camForward.x / fwdLen : 0;
    const fz = fwdLen > 1e-3 ? _camForward.z / fwdLen : -1;
    const baseAngle = Math.atan2(fz, fx);

    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      if (!p.combat.alive || p.combat.gibbed || p.physics.mode === 'ragdoll') continue;
      if (Math.hypot(p.pos.x - px, p.pos.y - pz) <= 185) continue;
      const spread = ((i % 7) - 3) * 0.36 + (Math.random() - 0.5) * 0.3;
      const dist = 68 + Math.random() * 67;
      const nx = px + Math.cos(baseAngle + spread) * dist;
      const nz = pz + Math.sin(baseAngle + spread) * dist;
      if (
        !isSurfacePointClear(
          nx,
          nz,
          COLONIST_RADIUS + 0.3,
          this.staticColliders,
          this.staticBoxColliders
        )
      ) {
        continue;
      }
      const ny = this.groundHeightAt(nx, nz);
      p.pos.set(nx, nz);
      p.target.copy(this.pickClearStrollTarget(Math.random, px, pz));
      p.physics.x = nx;
      p.physics.y = ny;
      p.physics.z = nz;
      p.root.position.set(nx, ny, nz);
      const pc = this.personColliders[i];
      if (pc) {
        pc.x = nx;
        pc.z = nz;
        pc.baseY = ny;
        pc.topY = ny + 1.75;
      }
    }

    for (let i = 0; i < this.alienEntities.length; i++) {
      const a = this.alienEntities[i];
      const st = a.state;
      if (!st.alive) continue;
      if (Math.hypot(st.x - px, st.z - pz) <= 195) continue;
      const spread = ((i % 5) - 2) * 0.48 + (Math.random() - 0.5) * 0.35;
      const dist = 74 + Math.random() * 68;
      st.x = px + Math.cos(baseAngle + spread) * dist;
      st.z = pz + Math.sin(baseAngle + spread) * dist;
      st.targetX = st.x + (Math.random() - 0.5) * 40;
      st.targetZ = st.z + (Math.random() - 0.5) * 40;
      if (!st.flying) {
        st.y = this.groundHeightAt(st.x, st.z);
      }
      a.rig.root.position.set(st.x, st.y, st.z);
    }
  }

  private createRadialGlowTexture(colorHex: string): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const [r, g, b] = hexToRgb(colorHex);
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.24, `rgba(${r},${g},${b},0.65)`);
    grad.addColorStop(0.58, `rgba(${r},${g},${b},0.16)`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildAtmosphereParticles(
    rand: () => number,
    sky: ReturnType<typeof createSkyPalette>
  ): void {
    const s = this.planet.surfaceStyle;
    const count = this.isSoftwareGl ? 85 : 210;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);

    const isLava = s === 'lava';
    const isIce =
      Boolean(this.arrival?.frozenOcean) ||
      s === 'ice' ||
      s === 'uranus' ||
      s === 'neptune' ||
      s === 'subneptune';
    const isArid = s === 'mars' || s === 'venus';
    const isAirless = sky.atmosphereDensity < 0.1;

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rand() - 0.5) * 34;
      positions[i * 3 + 1] = rand() * 11;
      positions[i * 3 + 2] = (rand() - 0.5) * 34;
      if (isLava) {
        velocities[i * 3] = (rand() - 0.5) * 0.6;
        velocities[i * 3 + 1] = 0.75 + rand() * 1.1;
        velocities[i * 3 + 2] = (rand() - 0.5) * 0.6;
      } else if (isIce) {
        velocities[i * 3] = 0.5 + rand() * 0.7;
        velocities[i * 3 + 1] = -(0.45 + rand() * 0.65);
        velocities[i * 3 + 2] = (rand() - 0.5) * 0.4;
      } else if (isArid) {
        velocities[i * 3] = 1.6 + rand() * 1.8;
        velocities[i * 3 + 1] = (rand() - 0.48) * 0.25;
        velocities[i * 3 + 2] = (rand() - 0.5) * 0.8;
      } else {
        velocities[i * 3] = 0.35 + rand() * 0.45;
        velocities[i * 3 + 1] = (rand() - 0.45) * 0.22;
        velocities[i * 3 + 2] = (rand() - 0.5) * 0.35;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const particleHex = isLava
      ? '#ff8438'
      : isIce
        ? '#e0f4ff'
        : isArid
          ? '#eab07c'
          : isAirless
            ? '#cbd5e1'
            : '#fff5dc';
    const spriteTex = this.createRadialGlowTexture(particleHex);
    const mat = new THREE.PointsMaterial({
      map: spriteTex,
      color: new THREE.Color(particleHex),
      size: isLava ? 0.26 : isIce ? 0.24 : 0.22,
      transparent: true,
      opacity: isAirless ? 0.2 : isLava ? 0.82 : 0.52,
      depthWrite: false,
      blending: isLava ? THREE.AdditiveBlending : THREE.NormalBlending,
      sizeAttenuation: true,
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.disposables.push(geo, spriteTex, mat);
    this.atmoParticles = pts;
    this.atmoPositions = positions;
    this.atmoVelocities = velocities;
    this.atmoCount = count;
  }

  private updateAtmosphereParticles(dt: number): void {
    if (!this.atmoParticles || !this.atmoPositions || !this.atmoVelocities) return;
    const pos = this.atmoPositions;
    const vel = this.atmoVelocities;
    const cx = this.playerPos.x;
    const cy = this.playerPos.y - EYE_HEIGHT;
    const cz = this.playerPos.z;
    const halfSpan = 17;
    const span = halfSpan * 2;
    const t = this.elapsedTime;
    const isCryoBlizzard = this.lastOrbitalFrostLevel > 0.25;
    const fallMult = isCryoBlizzard ? 2.6 : this.planet.surfaceStyle === 'earth' ? 1.55 : 1.0;
    const ptsMat = this.atmoParticles.material as THREE.PointsMaterial;
    if (isCryoBlizzard) {
      ptsMat.color.setHex(0xe0f2fe);
      ptsMat.opacity = Math.min(0.85, 0.45 + this.lastOrbitalFrostLevel * 0.4);
    }

    for (let i = 0; i < this.atmoCount; i++) {
      const idx = i * 3;
      const sway = Math.sin(t * 1.4 + i * 0.7) * (isCryoBlizzard ? 0.65 : 0.16);
      let px = pos[idx] + (vel[idx] + sway) * dt;
      let py = pos[idx + 1] + (isCryoBlizzard ? -Math.abs(vel[idx + 1]) * fallMult - 1.8 : vel[idx + 1] * fallMult) * dt;
      let pz = pos[idx + 2] + (vel[idx + 2] + sway * 0.5) * dt;

      if (px - cx > halfSpan) px -= span;
      else if (px - cx < -halfSpan) px += span;
      if (pz - cz > halfSpan) pz -= span;
      else if (pz - cz < -halfSpan) pz += span;
      if (py - cy > 11) py -= 11;
      else if (py - cy < -0.5) py += 11;

      pos[idx] = px;
      pos[idx + 1] = py;
      pos[idx + 2] = pz;
    }
    const attr = this.atmoParticles.geometry.attributes.position as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  private updateOrbitalAndDayNightSync(deltaSec: number): void {
    const dt = Math.min(deltaSec, 0.05);
    const simDaysDelta = this.timeOptions.isPlaying
      ? computeSurfaceSimDaysPerSec(
          this.timeOptions.timeScaleDaysPerSec,
          this.planet.rotationPeriodHours,
          this.planet.shapeVariant === 'phallic'
        ) * dt
      : 0;

    let snap: SurfaceOrbitalLiveSnapshot | null = null;
    if (this.orbitalBridge) {
      snap = this.orbitalBridge.stepForSurface(dt, this.planet.id, simDaysDelta);
      if (snap) {
        this.localSimDays = snap.simDays;
      }
    } else {
      this.localSimDays += simDaysDelta;
    }

    const starPhase =
      snap?.starPhase ?? (this.arrival?.starIsRemnant ? 'remnant' : 'intact');

    const preSolar = computeSurfaceSolarCycle(
      this.localSimDays,
      this.startSimDays,
      this.planet,
      this.baseSunIntensity,
      starPhase,
      0
    );

    let maxEclipse = 0;
    let vaginaEngulfGlow = 0;
    let sunVisibilityMul = 1;
    for (let i = 0; i < this.skyMoonEntries.length; i++) {
      const entry = this.skyMoonEntries[i];
      const liveM = snap?.moons.find((m) => m.id === entry.id) ?? null;
      if (entry.moon.shapeVariant === 'vagina') {
        const t3d = computeVaginaPure3DSkyTransform(
          liveM,
          this.localSimDays,
          VAGINA_SKY_PLANET_SCALE
        );
        vaginaEngulfGlow = Math.max(vaginaEngulfGlow, t3d.engulfCover);
        sunVisibilityMul = Math.min(sunVisibilityMul, t3d.sunVisibilityFactor);
        if (t3d.eclipseDim > maxEclipse) maxEclipse = t3d.eclipseDim;
        entry.obj.visible = !liveM?.destroyed;
        if (entry.obj.visible) {
          entry.obj.position.set(t3d.posX, t3d.posY, t3d.posZ);
          entry.obj.scale.setScalar(entry.baseScale);
          if (t3d.hasQuat) {
            entry.obj.quaternion.set(t3d.quatX, t3d.quatY, t3d.quatZ, t3d.quatW);
          } else {
            entry.obj.lookAt(0, 0, 0);
          }
        }
        if (t3d.engulfCover > 0.15) {
          this.cameraTrauma = Math.max(this.cameraTrauma, t3d.engulfCover * 0.1);
        }
      } else {
        const pose = computeSurfaceMoonSkyPose(
          entry.moon,
          this.localSimDays,
          preSolar.planetRotationRad,
          preSolar.sunDirX,
          preSolar.sunDirY,
          preSolar.sunDirZ,
          liveM,
          snap?.planetX ?? 0,
          snap?.planetZ ?? 0
        );
        entry.obj.visible = pose.aboveHorizon && pose.apparentScale > 0.05;
        if (entry.obj.visible) {
          entry.obj.position.set(
            pose.dirX * pose.skyRadius,
            pose.dirY * pose.skyRadius,
            pose.dirZ * pose.skyRadius
          );
          entry.obj.scale.setScalar(entry.baseScale * pose.apparentScale);
          entry.obj.lookAt(0, 0, 0);
          if (entry.phaseUniforms) {
            entry.phaseUniforms.uSunDir.value.set(
              preSolar.sunDirX,
              preSolar.sunDirY,
              preSolar.sunDirZ
            );
            entry.phaseUniforms.uDayFactor.value = preSolar.dayFactor;
            if (this.skyUniforms) {
              entry.phaseUniforms.uSkyColor.value.copy(this.skyUniforms.uHorizon.value);
            }
          }
        }
        if (pose.eclipseFactor > maxEclipse) maxEclipse = pose.eclipseFactor;
      }
    }

    const solar = computeSurfaceSolarCycle(
      this.localSimDays,
      this.startSimDays,
      this.planet,
      this.baseSunIntensity,
      starPhase,
      maxEclipse
    );

    const sunDist = 1800;
    const sx = solar.sunDirX * sunDist;
    const sy = solar.sunDirY * sunDist;
    const sz = solar.sunDirZ * sunDist;

    this.lastOrbitalSnap = snap;
    const isStarRemnant = starPhase === 'remnant';

    if (this.sunMesh) {
      this.sunMesh.position.set(sx, sy, sz);
      this.sunMesh.visible = !isStarRemnant && solar.sunDirY > -0.14 && sunVisibilityMul > 0.18;
    }
    if (this.coronaSprite) {
      this.coronaSprite.position.set(sx, sy, sz);
      this.coronaSprite.visible = solar.sunDirY > -0.18 && sunVisibilityMul > 0.06;
      const baseCoronaOp = isStarRemnant ? 0.88 : 0.72;
      const cm = this.coronaSprite.material as THREE.SpriteMaterial;
      cm.opacity = baseCoronaOp * sunVisibilityMul;
      if (isStarRemnant) cm.color.setHex(0x38bdf8);
    }
    if (this.skyPulsarGroup) {
      this.skyPulsarGroup.position.set(sx, sy, sz);
      this.skyPulsarGroup.visible = isStarRemnant && solar.sunDirY > -0.18 && sunVisibilityMul > 0.18;
      if (this.skyPulsarGroup.visible) {
        this.skyQuasarUpdate?.(this.elapsedTime);
      }
    }

    let supernovaGlow = 0;
    const phen = this.orbitalPhenomena?.sync(snap, dt);
    this.lastOrbitalFrostLevel = phen?.frostLevel ?? 0;
    this.lastOrbitalGreyGoo = phen?.greyGooRatio ?? 0;
    this.lastOrbitalScorchLevel = Math.min(1, (snap?.scorchLevel ?? 0) * 1.15);
    this.lastOrbitalShieldRatio = phen?.shieldRatio ?? 0;
    this.lastOrbitalBlackHolePull = phen?.blackHolePull ?? 0;

    if (this.surfaceShieldRipple > 0) {
      this.surfaceShieldRipple = Math.max(0, this.surfaceShieldRipple - dt * 1.9);
    }
    if (this.surfaceShieldDome && this.surfaceShieldMat) {
      const shieldVisible = this.lastOrbitalShieldRatio > 0.01;
      this.surfaceShieldDome.visible = shieldVisible;
      if (shieldVisible) {
        this.surfaceShieldDome.position.set(this.playerPos.x, -60, this.playerPos.z);
        this.surfaceShieldMat.uniforms.uTime.value = this.elapsedTime;
        this.surfaceShieldMat.uniforms.uHealthRatio.value = this.lastOrbitalShieldRatio;
        this.surfaceShieldMat.uniforms.uImpactRipple.value = Math.max(
          snap?.shieldRipple ?? 0,
          this.surfaceShieldRipple
        );
      }
    }

    if (phen) {
      for (let i = 0; i < phen.leviathanBreaches.length; i++) {
        const b = phen.leviathanBreaches[i];
        this.carveCraterAt(b.x, b.z, 24, 4.2, 1.0);
        addSurfaceBoreHole(this.surfaceEffects, b.x, b.z, 22, 'through-planet');
        addSurfaceEffectZone(this.surfaceEffects, 'heat', b.x, b.z, 26, 46, 8, 0.018);
        this.damageStructuresAt(b.x, b.z, 34, 340);
        _hitPos.set(b.x, 1.0, b.z);
        this.handleExplosiveBlast(_hitPos, 32, 38, 165, 'space-worm', 'Space Leviathan');
        this.weaponFx.spawnRing(b.x, 0.6, b.z, 0xf472b6, 2.0, 38, 0.78, 0.95);
        this.weaponFx.spawnDebrisBurst(_hitPos, 0xf97316, 22, 28, false);
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.62);
      }
      if (phen.blackHolePull > 0.06) {
        this.cameraTrauma = Math.max(this.cameraTrauma, Math.min(0.45, phen.blackHolePull * 0.42));
        for (let i = 0; i < this.people.length; i++) {
          const p = this.people[i];
          if (p.combat.gibbed || !p.combat.alive) continue;
          if (phen.blackHolePull > 0.35 && p.physics.mode === 'walk') {
            p.physics.x = p.pos.x;
            p.physics.z = p.pos.y;
            p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
            triggerNpcRagdoll(
              p.physics,
              phen.blackHoleDirX * 8,
              6 + phen.blackHolePull * 14,
              phen.blackHoleDirZ * 8,
              (i * 0.29) % 1
            );
          } else if (p.physics.mode === 'ragdoll') {
            p.physics.vy += phen.blackHolePull * 24 * dt;
            p.physics.vx += phen.blackHoleDirX * phen.blackHolePull * 12 * dt;
            p.physics.vz += phen.blackHoleDirZ * phen.blackHolePull * 12 * dt;
          }
        }
      }
      if (phen.leviathanTremor > 0.1) {
        this.cameraTrauma = Math.max(this.cameraTrauma, phen.leviathanTremor * 0.45);
        this.triggerPanicAround(this.playerPos.x, this.playerPos.z, 60);
      }
      if (phen.frostLevel > 0.45) {
        for (let i = 0; i < this.people.length; i++) {
          const p = this.people[i];
          if (p.combat.gibbed || !p.combat.alive || p.physics.frozenTimer > 1) continue;
          if (Math.random() < dt * 0.35) {
            p.physics.x = p.pos.x;
            p.physics.z = p.pos.y;
            p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
            applyNpcFreeze(p.physics, 0, 0, 8.0);
            p.iceBlock.visible = true;
          }
        }
      }
      if (phen.stormStriking && performance.now() - this.lastOrbitalStormStrikeMs > 380) {
        this.lastOrbitalStormStrikeMs = performance.now();
        const sa = Math.random() * Math.PI * 2;
        const sd = 14 + Math.random() * 44;
        const lx = this.playerPos.x + Math.cos(sa) * sd;
        const lz = this.playerPos.z + Math.sin(sa) * sd;
        const ly = this.groundHeightAt(lx, lz);
        this.arcStartScratch.set(lx + (Math.random() - 0.5) * 8, ly + 62, lz + (Math.random() - 0.5) * 8);
        this.arcEndScratch.set(lx, ly + 0.2, lz);
        this.weaponFx.spawnLightningArc(this.arcStartScratch, this.arcEndScratch, 0x93c5fd);
        this.weaponFx.spawnRing(lx, ly + 0.2, lz, 0x38bdf8, 0.6, 10, 0.36, 0.9);
        this.damageStructuresAt(lx, lz, 9, 85);
      }
    }

    if (snap) {
      const cat = detectSurfaceOrbitalCatastrophe(
        this.planetDestroyed,
        this.lastOrbitalImpactSeq,
        snap
      );
      supernovaGlow = cat.supernovaSkyGlow;

      if (cat.incomingOrbitalImpact) {
        this.lastOrbitalImpactSeq = snap.recentImpactSeq;
        const maxR = this.getWalkMaxRadius();
        const impAng = this.elapsedTime * 3.7 + snap.recentImpactSeq * 1.9;
        const impDist = 26 + (snap.recentImpactSeq % 5) * Math.min(28, maxR * 0.2);
        const ix = Math.cos(impAng) * impDist;
        const iz = Math.sin(impAng) * impDist;
        const iy = this.groundHeightAt(ix, iz);
        _hitPos.set(ix, iy, iz);
        this.weaponFx.spawnRing(ix, iy + 0.25, iz, cat.impactColorHex, 1.2, 22, 0.82, 0.96);
        this.weaponFx.spawnSurfaceMushroom(_hitPos, 3.8 + cat.impactStrength * 3.5);
        this.carveCraterAt(ix, iz, 10 + cat.impactStrength * 8, 2.2, 0.95);
        this.damageStructuresAt(ix, iz, 18, Math.round(95 * cat.impactStrength));
        this.handleExplosiveBlast(_hitPos, 18, 28, Math.round(95 * cat.impactStrength), 'orbital-rain', 'Orbital Bombardment');
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.55 + cat.impactStrength * 0.35);
        playWeaponSfx('orbital-impact');
      }

      if (cat.planetExplodedNow) {
        this.planetDestroyed = true;
        this.planetDestroyedCause = cat.deathCause;
        this.cameraTrauma = 1.0;
        playWeaponSfx('planet-shatter');
        for (let b = 0; b < 5; b++) {
          const ba = (b / 5) * Math.PI * 2;
          const bx = this.playerPos.x + Math.cos(ba) * (10 + b * 7);
          const bz = this.playerPos.z + Math.sin(ba) * (10 + b * 7);
          const by = this.groundHeightAt(bx, bz);
          _hitPos.set(bx, by, bz);
          this.weaponFx.spawnSurfaceMushroom(_hitPos, 8.5);
          this.weaponFx.spawnRing(bx, by + 0.4, bz, 0xff5a1f, 2.0, 36, 1.2, 1.0);
          this.carveCraterAt(bx, bz, 22, 4.2, 1.0);
        }
        this.damagePlayer(9999, 'planet-exploded', cat.deathCause);
        this.callbacks.onPlanetDestroyed?.(cat.deathCause);
      }
    }

    const engulfCover = THREE.MathUtils.clamp(vaginaEngulfGlow, 0, 1);

    if (this.skyUniforms) {
      this.skyUniforms.uSunDir.value.set(solar.sunDirX, solar.sunDirY, solar.sunDirZ);
      const nightZ = _tmpColorA.setHex(0x030714);
      const nightH = _tmpColorB.setHex(0x0b1630);
      const sunsetH = _tmpColorC.setHex(0xe86b2c);
      const fireCol = _tmpColorD.setHex(0xffb86c);
      const atmoTwilight = solar.twilightFactor * this.skyUniforms.uAtmosphereDensity.value;

      this.skyUniforms.uZenith.value
        .copy(nightZ)
        .lerp(this.skyBaseZenith, solar.dayFactor);
      this.skyUniforms.uHorizon.value
        .copy(nightH)
        .lerp(this.skyBaseHorizon, solar.dayFactor)
        .lerp(sunsetH, atmoTwilight * 0.68);
      this.skyUniforms.uScatterTint.value
        .copy(this.skyBaseScatter)
        .lerp(sunsetH, atmoTwilight * 0.65);

      const catFlare = this.planetDestroyed ? 0.92 : supernovaGlow;
      if (catFlare > 0.02) {
        this.skyUniforms.uZenith.value.lerp(fireCol, catFlare * 0.78);
        this.skyUniforms.uHorizon.value.lerp(fireCol, catFlare * 0.9);
      }

      if (engulfCover > 0.01) {
        const engulfDark = _tmpColorD.setHex(0x050204);
        this.skyUniforms.uZenith.value.lerp(engulfDark, engulfCover * 0.96);
        this.skyUniforms.uHorizon.value.lerp(engulfDark, engulfCover * 0.96);
      }

      if (this.lastOrbitalFrostLevel > 0.05) {
        const cryoCol = _tmpColorD.setHex(0xbae6fd);
        this.skyUniforms.uHorizon.value.lerp(cryoCol, this.lastOrbitalFrostLevel * 0.55);
      }
      if (this.lastOrbitalGreyGoo > 0.05) {
        const gooCol = _tmpColorD.setHex(0x581c87);
        this.skyUniforms.uZenith.value.lerp(gooCol, this.lastOrbitalGreyGoo * 0.65);
        this.skyUniforms.uHorizon.value.lerp(gooCol, this.lastOrbitalGreyGoo * 0.55);
      }

      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color
          .copy(nightH)
          .lerp(this.skyBaseFog, solar.dayFactor)
          .lerp(sunsetH, atmoTwilight * 0.55);
        if (this.lastOrbitalFrostLevel > 0.05) {
          this.scene.fog.color.lerp(_tmpColorD.setHex(0xcbeeff), this.lastOrbitalFrostLevel * 0.6);
        }
        if (this.lastOrbitalGreyGoo > 0.05) {
          this.scene.fog.color.lerp(_tmpColorD.setHex(0x4c1d95), this.lastOrbitalGreyGoo * 0.55);
        }
        if (this.lastOrbitalShieldRatio > 0.01) {
          const shHex = this.lastOrbitalShieldRatio > 0.45 ? 0x0d4f58 : 0x6b2814;
          this.scene.fog.color.lerp(_tmpColorD.setHex(shHex), 0.72);
        }
        if (engulfCover > 0.01) {
          this.scene.fog.color.lerp(_tmpColorD.setHex(0x060204), engulfCover * 0.96);
        }
        if (catFlare > 0.02) {
          this.scene.fog.color.lerp(fireCol, catFlare * 0.72);
        }
      }
    }

    const engulfSunMul = Math.max(0, 1 - engulfCover * 1.18);
    if (this.keyLight) {
      this.keyLight.position.set(
        solar.sunDirX * 78,
        Math.max(8, solar.sunDirY * 78),
        solar.sunDirZ * 78
      );
      this.keyLight.intensity =
        solar.keyLightIntensity * engulfSunMul + (this.planetDestroyed ? 3.5 : 0);
      this.keyLight.color
        .set(starPhase === 'remnant' ? '#7dd3fc' : this.star.lightColor)
        .lerp(
          _tmpColorC.setHex(0xff8c42),
          solar.twilightFactor * (this.skyUniforms?.uAtmosphereDensity.value ?? 1) * 0.65
        );
    }
    if (this.hemiLight) {
      this.hemiLight.intensity = THREE.MathUtils.lerp(
        solar.hemiLightIntensity,
        0.035,
        engulfCover
      );
      this.hemiLight.color
        .setHex(0x1b2c4e)
        .lerp(this.skyBaseHorizon, solar.dayFactor)
        .lerp(_tmpColorD.setHex(0x1c070d), engulfCover * 0.92);
    }
    const baseEnv = 0.16 + solar.dayFactor * 0.42;
    this.scene.environmentIntensity = THREE.MathUtils.lerp(baseEnv, 0.015, engulfCover);

    if (this.skyKeyLight) {
      this.skyKeyLight.position.set(
        solar.sunDirX * 220,
        solar.sunDirY * 220,
        solar.sunDirZ * 220
      );
      this.skyKeyLight.intensity = THREE.MathUtils.lerp(
        Math.max(0.45, solar.keyLightIntensity),
        0.34,
        engulfCover
      );
      this.skyKeyLight.color
        .set(starPhase === 'remnant' ? '#7dd3fc' : this.star.lightColor)
        .lerp(
          _tmpColorC.setHex(0xff8c42),
          solar.twilightFactor * (this.skyUniforms?.uAtmosphereDensity.value ?? 1) * 0.55
        );
    }
    if (this.skyHemiLight) {
      this.skyHemiLight.intensity = THREE.MathUtils.lerp(0.62, 0.28, engulfCover);
    }
    this.skyScene.environmentIntensity = THREE.MathUtils.lerp(baseEnv, 0.14, engulfCover);

    if (this.skyStarUniforms) {
      this.skyStarUniforms.uOpacity.value =
        solar.starVisibility * Math.max(0, 1 - engulfCover * 2.2);
    }
    if (this.skyAuroraUniforms) {
      this.skyAuroraUniforms.uTime.value = this.elapsedTime;
      this.skyAuroraUniforms.uOpacity.value =
        (0.18 + solar.nightGlowFactor * 0.65) * Math.max(0, 1 - engulfCover * 1.4);
    }
    const glowFactor = Math.max(solar.nightGlowFactor, engulfCover);
    for (let i = 0; i < this.nightGlowHandles.length; i++) {
      const h = this.nightGlowHandles[i];
      h.material.emissiveIntensity =
        h.dayIntensity + (h.nightIntensity - h.dayIntensity) * glowFactor;
    }

    const nowMs = performance.now();
    if (nowMs - this.lastTimeHudPushMs >= 160 || this.planetDestroyed) {
      this.lastTimeHudPushMs = nowMs;
      this.callbacks.onTimeHudChange?.({
        localClock: formatLocalClock(solar.localHour),
        phaseLabel: solar.phaseLabel,
        dayFactor: solar.dayFactor,
        planetDestroyed: this.planetDestroyed,
        planetDestroyedCause: this.planetDestroyedCause,
      });
    }
  }

  private tick = (): void => {
    if (this.disposed || !this.renderer) return;
    const now = performance.now();
    const deltaSec = Math.min(0.1, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;

    this.updatePlayer(deltaSec);
    if (this.chunkManager) {
      this.chunkManager.updateAround(this.playerPos.x, this.playerPos.z, 3);
    }
    if (this.infiniteFluidMesh) {
      this.infiniteFluidMesh.position.x =
        Math.floor(this.playerPos.x / CHUNK_SIZE) * CHUNK_SIZE;
      this.infiniteFluidMesh.position.z =
        Math.floor(this.playerPos.z / CHUNK_SIZE) * CHUNK_SIZE;
    }
    this.updateStreamingLifeBubble(now);
    this.updateOrbitalAndDayNightSync(deltaSec);
    if (this.skyUniforms) {
      this.skyUniforms.uTime.value = this.elapsedTime;
    }
    if (this.fluidUniforms) {
      this.fluidUniforms.uTime.value = this.elapsedTime;
    }
    this.updateSurfacePlanetaryEffectsVisuals(Math.min(deltaSec, 0.05));
    if (this.skyPulsarGroup) {
      this.skyPulsarGroup.rotation.y += deltaSec * 2.8;
    }
    this.updateAtmosphereParticles(Math.min(deltaSec, 0.05));

    if (this.repulsorCharging) {
      this.repulsorChargeSec += Math.min(deltaSec, 0.05);
      const frac = Math.min(1, this.repulsorChargeSec / 0.35);
      if (
        Math.abs(frac - this.lastReportedRepulsorCharge) >= 0.02 ||
        (frac === 1 && this.lastReportedRepulsorCharge < 1)
      ) {
        this.lastReportedRepulsorCharge = frac;
        this.callbacks.onRepulsorChargeChange?.(frac);
      }
      if (this.repulsorChargeSec >= 0.7) {
        this.releaseRepulsor();
      }
    }

    if (
      this.hasAnyWeaponEquipped() &&
      this.activeWeapon !== 'force-shove' &&
      this.activeWeapon !== 'sticky-c4'
    ) {
      const pointerLocked =
        typeof document !== 'undefined' &&
        document.pointerLockElement === this.renderer?.domElement;
      if (this.isMouseFiring) {
        this.fireActiveWeapon(!pointerLocked && !this.sniperScoped);
      } else if (this.isButtonFiring || this.isKeyFiring) {
        this.fireActiveWeapon(false);
      }
    }
    this.updatePeople(deltaSec);
    this.updateLivingEcosystem(deltaSec);
    const gFactor = THREE.MathUtils.clamp(this.planet.surfaceGravityG, 0.32, 2.2);
    const gravityAccel = 15.5 * (0.45 + gFactor * 0.55);
    const maxR = this.isGasGiant
      ? this.getWalkMaxRadius()
      : Math.max(this.getWalkMaxRadius(), Math.hypot(this.playerPos.x, this.playerPos.z) + 540);
    const ballisticEnv = getPlanetBallisticEnv(
      this.planet.id,
      this.planet.surfaceStyle,
      this.planet.surfaceGravityG,
      this.elapsedTime
    );
    this.weaponFx.update(
      Math.min(deltaSec, 0.05),
      (x, z) => this.groundHeightAt(x, z),
      this.checkSurfaceBoltHit,
      this.handleVortexPull,
      this.handleVortexDetonate,
      this.handleRadialExplosion,
      this.handleAntiGravLift,
      this.staticColliders,
      maxR,
      gravityAccel,
      this.handleDiscBounce,
      this.handleMiniNukeDetonate,
      this.checkSurfaceDiscNpcHit,
      this.getNpcAttachPos
    );
    this.weaponFx.updateBallistics(
      Math.min(deltaSec, 0.05),
      ballisticEnv,
      (x, z) => this.groundHeightAt(x, z),
      maxR,
      this.checkBallisticRoundHit,
      this.handleGrenadeDetonate,
      this.handleOrbitalStrikeImpact
    );
    this.updateSummitPlume(deltaSec);
    const vmYawDelta = wrapAngleDelta(this.yaw - this.prevVmYaw);
    const vmPitchDelta = this.pitch - this.prevVmPitch;
    this.prevVmYaw = this.yaw;
    this.prevVmPitch = this.pitch;
    this.weaponViewmodel.update(
      deltaSec,
      Math.hypot(this.playerSpeedVx, this.playerSpeedVz),
      this.isGrounded,
      vmYawDelta,
      vmPitchDelta,
      this.aimPointerNdc.x,
      this.aimPointerNdc.y
    );

    beginRendererFrame();
    this.renderFrame();
    if (this.hasAnyWeaponEquipped()) {
      this.container.dataset.viewmodelReady = 'true';
    }

    if (this.isSoftwareGl) {
      scheduleAfterDraw(
        this.renderer.getContext() as WebGL2RenderingContext,
        () => this.disposed,
        (id) => {
          this.frameId = id;
        },
        this.tick,
        120
      );
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public togglePointerLock(): void {
    if (!this.renderer) return;
    const dom = this.renderer.domElement;
    if (document.pointerLockElement === dom) {
      document.exitPointerLock?.();
    } else {
      try {
        const res = dom.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore if pointer lock unavailable in current browser context
      }
    }
  }

  private bindEvents(): void {
    if (!this.renderer) return;
    const dom = this.renderer.domElement;

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);

    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointercancel', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    dom.addEventListener('contextmenu', this.handleContextMenu);
  }

  private handlePointerLockChange = (): void => {
    const locked =
      typeof document !== 'undefined' &&
      document.pointerLockElement === this.renderer?.domElement;
    if (locked) {
      this.aimPointerNdc.set(0, 0);
    }
    this.callbacks.onPointerLockChange?.(locked);
  };

  private renderFrame(): void {
    this.skyCamera.quaternion.copy(this.camera.quaternion);
    if (this.skyCamera.fov !== this.camera.fov || this.skyCamera.aspect !== this.camera.aspect) {
      this.skyCamera.fov = this.camera.fov;
      this.skyCamera.aspect = this.camera.aspect;
      this.skyCamera.updateProjectionMatrix();
    }
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = false;
    this.renderer.clear(true, true, true);
    this.renderer.render(this.skyScene, this.skyCamera);
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);
    this.renderer.autoClear = prevAutoClear;
    if (this.drivingVehicleIdx < 0) {
      this.weaponViewmodel.render(this.renderer);
    }
  }

  private handleResize = (): void => {
    if (!this.renderer || !this.camera) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.skyCamera.aspect = w / h;
    this.skyCamera.updateProjectionMatrix();
    this.weaponViewmodel?.setAspect(w / h);
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) {
        this.triggerJump();
      }
    } else if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    } else if (
      e.key === '=' ||
      e.key === '+' ||
      e.code === 'Equal' ||
      e.code === 'NumpadAdd'
    ) {
      if (this.activeWeapon === 'sniper-rifle') {
        e.preventDefault();
        this.adjustSniperZoom(1);
        return;
      }
    } else if (
      e.key === '-' ||
      e.key === '_' ||
      e.code === 'Minus' ||
      e.code === 'NumpadSubtract'
    ) {
      if (this.activeWeapon === 'sniper-rifle') {
        e.preventDefault();
        this.adjustSniperZoom(-1);
        return;
      }
    } else if (e.code === 'Tab') {
      e.preventDefault();
      this.togglePointerLock();
      return;
    } else if (e.key === 'e' || e.key === 'E') {
      if (!e.repeat) {
        this.toggleDriveVehicle();
      }
      return;
    } else if (e.key === 'h' || e.key === 'H') {
      if (!e.repeat && this.drivingVehicleIdx >= 0) {
        playWeaponSfx('colonist-greet');
      }
      return;
    } else if (e.key === 'r' || e.key === 'R') {
      playWeaponSfx('planet-restore');
      this.resetColonists();
      return;
    } else if (e.key === 'x' || e.key === 'X') {
      playWeaponSfx('ui-click');
      this.callbacks.onArsenalModeToggle?.();
      return;
    } else if (e.key === 'c' || e.key === 'C') {
      if (this.arsenalMode === 'cosmic') {
        const curIdx = ORBITAL_WEAPON_CATEGORIES.findIndex(
          (c) => c.id === this.activeCosmicCategory
        );
        const nextCat =
          ORBITAL_WEAPON_CATEGORIES[(curIdx + 1) % ORBITAL_WEAPON_CATEGORIES.length];
        if (nextCat) {
          this.activeCosmicCategory = nextCat.id;
          playWeaponSfx('ui-click');
          this.callbacks.onCosmicCategorySelect?.(nextCat.id);
        }
      } else {
        const curIdx = SURFACE_WEAPON_CATEGORIES.findIndex((c) => c.id === this.activeCategory);
        const nextCat =
          SURFACE_WEAPON_CATEGORIES[(curIdx + 1) % SURFACE_WEAPON_CATEGORIES.length];
        if (nextCat) {
          this.activeCategory = nextCat.id;
          playWeaponSfx('ui-click');
          this.callbacks.onCategorySelect?.(nextCat.id);
        }
      }
      return;
    } else if (e.key >= '1' && e.key <= '4') {
      const idx = Number(e.key) - 1;
      if (this.arsenalMode === 'cosmic') {
        const w = getOrbitalWeaponsByCategory(this.activeCosmicCategory)[idx];
        if (w) {
          this.callbacks.onCosmicWeaponSelect?.(w.id);
        }
      } else {
        const w = getSurfaceWeaponsByCategory(this.activeCategory)[idx];
        if (w) {
          this.callbacks.onWeaponSelect?.(w.id);
        }
      }
      return;
    } else if (e.key === '0' || e.key === '`') {
      this.callbacks.onWeaponSelect?.('none');
      this.callbacks.onCosmicWeaponSelect?.(null);
      return;
    } else if (e.key === 'g' || e.key === 'G') {
      if (this.weaponFx.getPlantedC4Count() > 0) {
        e.preventDefault();
        this.detonateStickyC4();
      }
      return;
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      if (!e.repeat && this.activeWeapon === 'force-shove') {
        this.repulsorCharging = true;
        this.repulsorChargeSec = 0;
        this.repulsorChargeUseCursor = false;
      } else if (!e.repeat || (this.activeWeapon !== 'force-shove' && this.activeWeapon !== 'sticky-c4')) {
        this.isKeyFiring = true;
        this.fireActiveWeapon(false);
      }
    }
    this.pressedKeys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'KeyF') {
      this.isKeyFiring = false;
      if (this.repulsorCharging) {
        this.releaseRepulsor();
      }
    }
    this.pressedKeys.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.pressedKeys.clear();
    this.jetpackBtnHeld = false;
    this.padForward = 0;
    this.padRight = 0;
    this.isMouseFiring = false;
    this.isButtonFiring = false;
    this.isKeyFiring = false;
    if (this.repulsorCharging) {
      this.repulsorCharging = false;
      this.repulsorChargeSec = 0;
      if (this.lastReportedRepulsorCharge !== 0) {
        this.lastReportedRepulsorCharge = 0;
        this.callbacks.onRepulsorChargeChange?.(0);
      }
    }
    this.activePointers.clear();
    this.mouseButtons = createSurfaceMouseButtonState();
    this.dragMode = 'none';
    this.setSniperScoped(false);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const dir = -Math.sign(e.deltaY);
    if (this.activeWeapon === 'sniper-rifle') {
      if (dir !== 0) {
        this.adjustSniperZoom(dir);
      }
      return;
    }
    this.camera.getWorldDirection(_camForward);
    _camForward.y = 0;
    if (_camForward.lengthSq() < 0.0001) _camForward.set(0, 0, -1);
    _camForward.normalize();
    this.playerVel.addScaledVector(_camForward, dir * 4.5);
  };

  private updateAimNdc(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.aimPointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.aimPointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    const isPointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (isPointerLocked) {
      if (e.button === 0 && this.hasAnyWeaponEquipped()) {
        this.aimPointerNdc.set(0, 0);
        if (this.activeWeapon === 'force-shove') {
          this.repulsorCharging = true;
          this.repulsorChargeSec = 0;
          this.repulsorChargeUseCursor = false;
        } else {
          this.isMouseFiring = true;
          this.fireActiveWeapon(false);
        }
      } else if (e.button === 2) {
        if (this.activeWeapon === 'sniper-rifle') {
          this.toggleSniperScope();
        } else if (this.activeWeapon === 'sticky-c4' && this.weaponFx.getPlantedC4Count() > 0) {
          this.detonateStickyC4();
        } else {
          document.exitPointerLock?.();
        }
      }
      return;
    }

    if (e.pointerType === 'mouse') {
      if (
        this.activeWeapon === 'sticky-c4' &&
        e.button === 2 &&
        this.weaponFx.getPlantedC4Count() > 0
      ) {
        this.detonateStickyC4();
        return;
      }

      const wasIdle =
        !this.mouseButtons.leftDown &&
        !this.mouseButtons.rightDown &&
        !this.mouseButtons.middleDown;
      if (wasIdle) {
        try {
          try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
      }
        } catch {
          void 0;
        }
        this.pointerDownX = e.clientX;
        this.pointerDownY = e.clientY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activeWeapon === 'sniper-rifle' && e.button === 2) {
        if (!this.sniperScoped) {
          this.setSniperScoped(true);
          this.sniperScopeOpenedOnDown = true;
        } else {
          this.sniperScopeOpenedOnDown = false;
        }
      }

      const hasWeapon = this.hasAnyWeaponEquipped();
      this.mouseButtons = applySurfaceMouseDown(this.mouseButtons, e.button, hasWeapon, e.shiftKey);
      this.dragMode = this.mouseButtons.lookActive
        ? 'look'
        : this.mouseButtons.moveActive
          ? 'move'
          : 'none';

      if (hasWeapon && e.button === 0) {
        if (this.sniperScoped) {
          this.aimPointerNdc.set(0, 0);
        } else {
          this.updateAimNdc(e);
        }
        if (this.activeWeapon === 'force-shove') {
          this.repulsorCharging = true;
          this.repulsorChargeSec = 0;
          this.repulsorChargeUseCursor = !this.sniperScoped;
        } else {
          this.isMouseFiring = true;
          this.fireActiveWeapon(!this.sniperScoped);
        }
      }
      return;
    }

    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 1) {
      this.touchHadMulti = false;
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.dragMode = 'look';
    } else if (this.activePointers.size === 2) {
      this.isMouseFiring = false;
      this.touchHadMulti = true;
      this.dragMode = 'move';
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.lastTouchMidX = (pts[0].x + pts[1].x) * 0.5;
      this.lastTouchMidY = (pts[0].y + pts[1].y) * 0.5;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const scopeSens = this.sniperScoped
      ? computeSniperSensitivityScale(this.currentCameraFov)
      : 1;
    const isPointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (isPointerLocked) {
      const sens = 0.0024 * scopeSens;
      this.aimPointerNdc.set(0, 0);
      this.targetYaw -= e.movementX * sens;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - e.movementY * sens,
        -MAX_PITCH,
        MAX_PITCH
      );
      return;
    }

    if (this.hasAnyWeaponEquipped() && e.pointerType === 'mouse') {
      if (this.sniperScoped) {
        this.aimPointerNdc.set(0, 0);
      } else {
        this.updateAimNdc(e);
      }
    }

    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;

      const pinchDelta = dist - this.lastPinchDist;
      const dragDx = midX - this.lastTouchMidX;
      const dragDy = midY - this.lastTouchMidY;

      this.lastPinchDist = dist;
      this.lastTouchMidX = midX;
      this.lastTouchMidY = midY;

      this.camera.getWorldDirection(_camForward);
      _camForward.y = 0;
      if (_camForward.lengthSq() < 0.0001) _camForward.set(0, 0, -1);
      _camForward.normalize();
      _camRight.crossVectors(_camForward, _worldUp).normalize();

      const forwardMove = -dragDy * 0.058 + pinchDelta * 0.04;
      const strafeMove = dragDx * 0.052;
      const moveX = _camForward.x * forwardMove + _camRight.x * strafeMove;
      const moveZ = _camForward.z * forwardMove + _camRight.z * strafeMove;
      const prevX = this.playerPos.x;
      const prevZ = this.playerPos.z;
      this.movePlayerHorizontal(moveX, moveZ);
      this.walkBobPhase += Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ) * 1.4;
      return;
    }

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.dragMode === 'look') {
      const sens = (e.pointerType === 'touch' ? 0.0052 : 0.0038) * scopeSens;
      this.targetYaw -= dx * sens;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - dy * sens,
        -MAX_PITCH,
        MAX_PITCH
      );
    } else if (this.dragMode === 'move') {
      this.camera.getWorldDirection(_camForward);
      _camForward.y = 0;
      if (_camForward.lengthSq() < 0.0001) _camForward.set(0, 0, -1);
      _camForward.normalize();
      _camRight.crossVectors(_camForward, _worldUp).normalize();

      const moveX = _camForward.x * (-dy * 0.045) + _camRight.x * (-dx * 0.045);
      const moveZ = _camForward.z * (-dy * 0.045) + _camRight.z * (-dx * 0.045);
      this.movePlayerHorizontal(moveX, moveZ);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (document.pointerLockElement === this.renderer.domElement) {
      if (e.pointerType === 'mouse' && (e.button === 0 || e.type === 'pointercancel')) {
        this.isMouseFiring = false;
        if (this.repulsorCharging) {
          this.releaseRepulsor();
        }
      }
      return;
    }

    if (e.pointerType === 'mouse') {
      const prevDragMode = this.dragMode;
      const wasMouseFiring = this.isMouseFiring;
      const hasWeapon = this.hasAnyWeaponEquipped();
      const remainingMask = e.type === 'pointercancel' ? 0 : e.buttons;
      this.mouseButtons = applySurfaceMouseUp(this.mouseButtons, e.button, remainingMask, hasWeapon);
      this.isMouseFiring = this.mouseButtons.firing;

      if (this.repulsorCharging && (e.button === 0 || e.type === 'pointercancel')) {
        this.releaseRepulsor();
      }

      if (
        this.activeWeapon === 'sniper-rifle' &&
        e.button === 2 &&
        this.sniperScoped &&
        !this.sniperScopeOpenedOnDown
      ) {
        const dx = e.clientX - this.pointerDownX;
        const dy = e.clientY - this.pointerDownY;
        if (dx * dx + dy * dy < 100) {
          this.setSniperScoped(false);
        }
      }

      this.dragMode = this.mouseButtons.lookActive
        ? 'look'
        : this.mouseButtons.moveActive
          ? 'move'
          : 'none';

      if (remainingMask === 0) {
        this.activePointers.delete(e.pointerId);
        try {
          this.renderer.domElement.releasePointerCapture(e.pointerId);
        } catch {
          void 0;
        }
        const wasTap =
          !wasMouseFiring &&
          !this.hasAnyWeaponEquipped() &&
          e.button === 0 &&
          prevDragMode === 'look';
        if (wasTap) {
          const dx = e.clientX - this.pointerDownX;
          const dy = e.clientY - this.pointerDownY;
          if (dx * dx + dy * dy < 120) {
            this.tryTapPerson(e);
          }
        }
      }
      return;
    }

    const wasSingle = this.activePointers.size === 1 && !this.touchHadMulti;
    this.activePointers.delete(e.pointerId);
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      void 0;
    }

    if (this.activePointers.size === 1) {
      const rem = Array.from(this.activePointers.values())[0];
      this.lastPointerX = rem.x;
      this.lastPointerY = rem.y;
      this.dragMode = 'look';
    } else if (this.activePointers.size === 0) {
      const wasTap = !this.hasAnyWeaponEquipped() && this.dragMode === 'look';
      this.dragMode = 'none';
      if (wasSingle && wasTap) {
        const dx = e.clientX - this.pointerDownX;
        const dy = e.clientY - this.pointerDownY;
        if (dx * dx + dy * dy < 120) {
          this.tryTapPerson(e);
        }
      }
    }
  };

  private tryTapPerson(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(_pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.personProxies, false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData?.personIndex as number | undefined;
      if (idx !== undefined && this.people[idx]) {
        const person = this.people[idx];
        if (!person.combat.alive || person.combat.gibbed) {
          this.callbacks.onSelectPerson(null);
          return;
        }
        person.waveTimer = 4.5;
        playWeaponSfx('colonist-greet');
        this.callbacks.onSelectPerson(person.info);
        return;
      }
    }
    this.callbacks.onSelectPerson(null);
  }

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

  private ensureSurfaceModelKit(): ReturnType<typeof createSharedOrbitalModelKit> {
    if (!this.surfaceModelKit) {
      this.surfaceModelKit = createSharedOrbitalModelKit();
    }
    return this.surfaceModelKit;
  }

  private buildBoreHoleShaftMesh(hole: SurfaceBoreHole): THREE.Group {
    const grp = new THREE.Group();
    grp.position.set(hole.x, 0.2, hole.z);

    const wallGeo = new THREE.CylinderGeometry(hole.radius * 0.96, hole.radius * 0.88, hole.depth, 28, 8, true);
    wallGeo.translate(0, -hole.depth * 0.5, 0);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x160f0d,
      emissive: hole.kind === 'through-planet' ? 0xd9380b : 0x7c1d0c,
      emissiveIntensity: hole.kind === 'through-planet' ? 0.68 : 0.36,
      roughness: 0.94,
      metalness: 0.08,
      side: THREE.BackSide,
    });
    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    grp.add(wallMesh);

    const rimGeo = new THREE.TorusGeometry(hole.radius * 0.95, Math.max(0.7, hole.radius * 0.065), 8, 28);
    rimGeo.rotateX(Math.PI * 0.5);
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x261a16,
      emissive: 0xf97316,
      emissiveIntensity: 0.72,
      roughness: 0.88,
    });
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.position.y = -0.15;
    grp.add(rimMesh);

    const bottomGeo = new THREE.CircleGeometry(hole.radius * 0.9, 24);
    bottomGeo.rotateX(-Math.PI * 0.5);
    const bottomMat = new THREE.MeshBasicMaterial({
      color: hole.kind === 'through-planet' ? 0xff7b29 : 0x090606,
      side: THREE.DoubleSide,
    });
    const bottomMesh = new THREE.Mesh(bottomGeo, bottomMat);
    bottomMesh.position.y = -hole.depth + 2;
    grp.add(bottomMesh);

    if (hole.kind === 'through-planet') {
      const coreGlowGeo = new THREE.RingGeometry(hole.radius * 0.35, hole.radius * 0.88, 28);
      coreGlowGeo.rotateX(-Math.PI * 0.5);
      const coreGlowMat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const coreGlow = new THREE.Mesh(coreGlowGeo, coreGlowMat);
      coreGlow.position.y = -hole.depth * 0.45;
      grp.add(coreGlow);
      this.disposables.push(coreGlowGeo, coreGlowMat);
    }

    this.disposables.push(wallGeo, wallMat, rimGeo, rimMat, bottomGeo, bottomMat);
    return grp;
  }

  private updateSurfacePlanetaryEffectsVisuals(dt: number): void {
    const events = stepSurfacePlanetaryEffects(
      this.surfaceEffects,
      dt,
      this.lastOrbitalFrostLevel,
      this.lastOrbitalGreyGoo,
      this.lastOrbitalScorchLevel,
      this.lastOrbitalShieldRatio > 0.01,
      230
    );

    const u = this.surfaceEffectUniforms;
    u.uSurfTime.value = this.elapsedTime;
    u.uCryoGlobal.value = this.surfaceEffects.globalFrost;
    u.uGooGlobal.value = this.surfaceEffects.globalGoo;
    u.uHeatGlobal.value = this.surfaceEffects.globalHeat;
    packEffectZonesIntoVec4s(this.surfaceEffects.cryoZones, [
      u.uCryo0.value,
      u.uCryo1.value,
      u.uCryo2.value,
      u.uCryo3.value,
    ]);
    packEffectZonesIntoVec4s(this.surfaceEffects.gooZones, [
      u.uGoo0.value,
      u.uGoo1.value,
      u.uGoo2.value,
      u.uGoo3.value,
    ]);
    packEffectZonesIntoVec4s(this.surfaceEffects.heatZones, [
      u.uHeat0.value,
      u.uHeat1.value,
      u.uHeat2.value,
      u.uHeat3.value,
    ]);
    packBoreHolesIntoVec4s(this.surfaceEffects.boreHoles, [
      u.uHole0.value,
      u.uHole1.value,
      u.uHole2.value,
      u.uHole3.value,
      u.uHole4.value,
      u.uHole5.value,
    ]);

    const activeHoleIds = new Set<number>();
    for (let i = 0; i < this.surfaceEffects.boreHoles.length; i++) {
      const hole = this.surfaceEffects.boreHoles[i];
      activeHoleIds.add(hole.id);
      if (!this.boreHoleMeshes.has(hole.id)) {
        const shaft = this.buildBoreHoleShaftMesh(hole);
        this.scene.add(shaft);
        this.boreHoleMeshes.set(hole.id, shaft);
      }
    }
    for (const [id, grp] of this.boreHoleMeshes.entries()) {
      if (!activeHoleIds.has(id)) {
        this.scene.remove(grp);
        this.boreHoleMeshes.delete(id);
      }
    }

    if (this.surfaceEffects.boreHoles.length > 0) {
      if (this.drivingVehicleIdx >= 0 && this.drivingState) {
        const carHole = sampleBoreHoleAt(this.surfaceEffects, this.drivingState.x, this.drivingState.z);
        if (carHole) {
          this.abyssFallSec += dt;
          if (this.abyssFallSec >= 2.2) {
            this.exitDrivingVehicle();
            this.abyssFallSec = 0;
            this.damagePlayer(999, 'abyss-fall', 'Drove into planetary abyss');
          }
        }
      }
      for (let i = 0; i < this.people.length; i++) {
        const p = this.people[i];
        if (!p.combat.alive || p.combat.gibbed) continue;
        if (sampleBoreHoleAt(this.surfaceEffects, p.pos.x, p.pos.y)) {
          p.root.position.y -= 28 * dt;
          if (p.root.position.y < -36) {
            _hitPos.set(p.pos.x, p.root.position.y, p.pos.y);
            _hitDir.set(0, -1, 0);
            this.damageColonist(i, 999, _hitPos, _hitDir, false, false, 0, 0);
          }
        }
      }
    }

    for (let i = 0; i < this.earthLampProps.length; i++) {
      const lp = this.earthLampProps[i];
      if (!lp.fallen || lp.fallProgress >= 1) continue;
      lp.fallProgress = Math.min(1, lp.fallProgress + dt * 1.9);
      const tilt = lp.fallProgress * lp.fallProgress * (Math.PI * 0.48);
      lp.group.rotation.x = lp.fallDirZ * tilt;
      lp.group.rotation.z = -lp.fallDirX * tilt;
      lp.group.position.y = this.groundHeightAt(lp.x, lp.z);
    }

    let activeGooCount = 0;
    for (let i = 0; i < this.surfaceEffects.gooZones.length; i++) {
      if (this.surfaceEffects.gooZones[i].active) activeGooCount++;
    }
    const hasGoo = activeGooCount > 0 || this.surfaceEffects.globalGoo > 0.05;
    if (hasGoo) {
      if (!this.nanoSwarmMesh) {
        const nanoGeo = new THREE.OctahedronGeometry(0.28, 0);
        const nanoMat = new THREE.MeshStandardMaterial({
          color: 0x3b0764,
          emissive: 0xc026d3,
          emissiveIntensity: 1.45,
          roughness: 0.25,
          metalness: 0.88,
        });
        const swarm = new THREE.InstancedMesh(nanoGeo, nanoMat, 160);
        swarm.frustumCulled = false;
        this.scene.add(swarm);
        this.nanoSwarmMesh = swarm;
        this.disposables.push(nanoGeo, nanoMat, swarm);
      }
      this.nanoSwarmMesh.visible = true;
      const d = this.nanoSwarmDummy;
      const activeZones = this.surfaceEffects.gooZones.filter((z) => z.active);
      for (let i = 0; i < 160; i++) {
        const zone = activeZones.length > 0 ? activeZones[i % activeZones.length] : null;
        const seed = i * 1.61803;
        const ang = seed * 6.283 + this.elapsedTime * (0.45 + (i % 7) * 0.08);
        const rad = zone
          ? zone.radius * (0.72 + ((i * 0.37) % 0.32))
          : 6 + ((i * 1.9) % 48);
        const px = (zone ? zone.x : this.playerPos.x) + Math.cos(ang) * rad;
        const pz = (zone ? zone.z : this.playerPos.z) + Math.sin(ang) * rad;
        const gy = Math.max(-2, this.groundHeightAt(px, pz));
        const lift = 0.35 + ((this.elapsedTime * 3.8 + i * 0.43) % 7.5);
        d.position.set(px, gy + lift, pz);
        d.rotation.set(this.elapsedTime * 3 + i, this.elapsedTime * 2.1, i);
        const sc = 0.65 + 0.65 * Math.sin(this.elapsedTime * 6 + i);
        d.scale.setScalar(sc);
        d.updateMatrix();
        this.nanoSwarmMesh.setMatrixAt(i, d.matrix);
      }
      this.nanoSwarmMesh.instanceMatrix.needsUpdate = true;

      this.nanoCorrosionAccum += dt;
      if (this.nanoCorrosionAccum >= 0.28) {
        this.nanoCorrosionAccum = 0;
        for (let i = 0; i < this.destructibles.length; i++) {
          const s = this.destructibles[i];
          if (s.destroyed) continue;
          const gInt = sampleSurfaceZoneIntensity(
            this.surfaceEffects.gooZones,
            this.surfaceEffects.globalGoo,
            s.x,
            s.z
          );
          if (gInt > 0.35) {
            this.damageStructuresAt(s.x, s.z, 2.5, 42 * gInt);
            _hitPos.set(s.x, s.y + 3.5, s.z);
            this.weaponFx.spawnDebrisBurst(_hitPos, 0xa855f7, 5, 7, false);
          }
        }
        for (let i = 0; i < this.earthLampProps.length; i++) {
          const lp = this.earthLampProps[i];
          if (lp.fallen) continue;
          const gInt = sampleSurfaceZoneIntensity(
            this.surfaceEffects.gooZones,
            this.surfaceEffects.globalGoo,
            lp.x,
            lp.z
          );
          if (gInt > 0.48) {
            lp.fallen = true;
            lp.fallDirX = Math.cos(i);
            lp.fallDirZ = Math.sin(i);
          }
        }
      }
    } else if (this.nanoSwarmMesh) {
      this.nanoSwarmMesh.visible = false;
    }

    const activeMoonIds = new Set<number>();
    for (let i = 0; i < this.surfaceEffects.plungingMoons.length; i++) {
      const moon = this.surfaceEffects.plungingMoons[i];
      activeMoonIds.add(moon.id);
      let vis = this.plungingMoonVisuals.get(moon.id);
      if (!vis) {
        const kit = this.ensureSurfaceModelKit();
        const grp = new THREE.Group();
        const moonMesh = new THREE.Mesh(kit.crateredMoonGeo, kit.matMoonVertex);
        moonMesh.scale.setScalar(moon.radius);
        const coneGeo = new THREE.ConeGeometry(moon.radius * 1.48, moon.radius * 4.2, 20, 1, true);
        const coneMat = new THREE.MeshBasicMaterial({
          color: 0xff6b2b,
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const coneMesh = new THREE.Mesh(coneGeo, coneMat);
        coneMesh.position.y = moon.radius * 1.85;
        grp.add(moonMesh, coneMesh);
        this.scene.add(grp);
        this.disposables.push(coneGeo, coneMat);
        vis = { group: grp, moonMesh, coneMesh };
        this.plungingMoonVisuals.set(moon.id, vis);
      }
      const pose = samplePlungingMoonPose(moon);
      vis.group.position.set(pose.x, pose.y, pose.z);
      vis.moonMesh.rotation.y += dt * 1.25;
      vis.moonMesh.rotation.x += dt * 0.72;
      _hitPos.set(moon.targetX, 0, moon.targetZ);
      vis.group.lookAt(_hitPos);
      vis.group.rotateX(-Math.PI * 0.5);
      vis.coneMesh.scale.setScalar(0.85 + pose.progress * 0.45);
      if (pose.rumble > 0.08) {
        this.cameraTrauma = Math.max(this.cameraTrauma, pose.rumble * 0.55);
      }
    }
    for (const [id, vis] of this.plungingMoonVisuals.entries()) {
      if (!activeMoonIds.has(id)) {
        this.scene.remove(vis.group);
        this.plungingMoonVisuals.delete(id);
      }
    }

    for (let i = 0; i < events.shieldBlockedMoons.length; i++) {
      const bm = events.shieldBlockedMoons[i];
      _hitPos.set(bm.x, bm.y, bm.z);
      const dx = bm.x - this.playerPos.x;
      const dy = Math.max(20, bm.y + 60);
      const dz = bm.z - this.playerPos.z;
      const len = Math.max(1, Math.hypot(dx, dy, dz));
      if (this.surfaceShieldMat) {
        this.surfaceShieldMat.uniforms.uImpactDir.value.set(dx / len, dy / len, dz / len);
      }
      this.surfaceShieldRipple = 1.0;
      this.weaponFx.spawnRing(bm.x, bm.y, bm.z, 0x2dd4bf, 12, 165, 1.35, 0.98);
      this.weaponFx.spawnRing(bm.x, bm.y - 4, bm.z, 0xf59e0b, 8, 120, 1.15, 0.94);
      this.weaponFx.spawnDebrisBurst(_hitPos, 0xf97316, 36, 62, false);
      const res = this.orbitalBridge?.damagePlanetShield?.(
        this.planet.id,
        145,
        dx / len,
        dy / len,
        dz / len
      );
      const nextRatio = res ? res.hpRatio : Math.max(0, this.lastOrbitalShieldRatio - 0.55);
      this.lastOrbitalShieldRatio = res && res.broke ? 0 : nextRatio;
      this.cameraTrauma = 0.82;
      playWeaponSfx(res?.broke ? 'cryo-shatter' : 'shield-block');
      this.callbacks.onCosmicStrikeFeedback?.({
        label: res?.broke ? 'SHIELD BROKEN' : `SHIELD ${Math.max(1, Math.round(nextRatio * 100))}%`,
        hpRatio: nextRatio,
        destroyed: Boolean(res?.broke),
        accentHex: res?.broke ? '#F43F5E' : '#14B8A6',
      });
    }

    for (let i = 0; i < events.impactedMoons.length; i++) {
      const m = events.impactedMoons[i];
      const gy = Math.max(-2, this.groundHeightAt(m.targetX, m.targetZ));
      this.carveCraterAt(m.targetX, m.targetZ, 30, 4.2, 1.0);
      addSurfaceBoreHole(this.surfaceEffects, m.targetX, m.targetZ, 24, 'pit');
      addSurfaceEffectZone(this.surfaceEffects, 'heat', m.targetX, m.targetZ, 38, 130, 24, 0.01);
      this.damageStructuresAt(m.targetX, m.targetZ, 72, 480);
      _hitPos.set(m.targetX, gy + 1.5, m.targetZ);
      this.handleExplosiveBlast(_hitPos, 68, 52, 260, 'moon-throw', 'Rogue Moon Impact');
      this.weaponFx.spawnRing(m.targetX, gy + 0.8, m.targetZ, 0xfef08a, 4.0, 96, 1.4, 0.98);
      this.weaponFx.spawnRing(m.targetX, gy + 1.2, m.targetZ, 0xf97316, 2.5, 140, 1.8, 0.92);
      this.weaponFx.spawnDebrisBurst(_hitPos, 0xf97316, 28, 36, false);
      this.cameraTrauma = 1.0;
      playWeaponSfx('mini-nuke');
      this.callbacks.onCosmicStrikeFeedback?.({
        label: 'MOON IMPACT',
        hpRatio: Math.max(0, (this.lastOrbitalSnap?.planetHpRatio ?? 0.5)),
        destroyed: this.planetDestroyed,
        accentHex: '#F59E0B',
      });
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    if (
      typeof document !== 'undefined' &&
      document.pointerLockElement === this.renderer?.domElement
    ) {
      document.exitPointerLock?.();
    }

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);

    if (this.renderer) {
      const dom = this.renderer.domElement;
      dom.removeEventListener('pointerdown', this.handlePointerDown);
      dom.removeEventListener('pointermove', this.handlePointerMove);
      dom.removeEventListener('pointerup', this.handlePointerUp);
      dom.removeEventListener('pointercancel', this.handlePointerUp);
      dom.removeEventListener('wheel', this.handleWheel);
      dom.removeEventListener('contextmenu', this.handleContextMenu);
    }

    this.chunkManager?.dispose();
    this.chunkManager = null;
    this.orbitalPhenomena?.dispose();
    this.orbitalPhenomena = null;
    this.surfaceModelKit?.dispose();
    this.surfaceModelKit = null;
    this.weaponFx?.dispose();
    this.weaponViewmodel?.dispose();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
    detachRenderer(this.container);
  }
}
