import * as THREE from 'three';
import type { BuiltPlanet } from './builders';
import {
  createOrbitalFxPools,
  MAX_ORBITAL_EJECTA_COUNT,
  TIDAL_STREAM_COUNT,
  type PooledBurrowBeacon,
  type PooledEjectaBurst,
  type PooledMushroomDome,
  type PooledOrbitalBeam,
  type PooledOrbitalBlackHole,
  type PooledOrbitalProjectile,
  type PooledOrbitalShockwave,
  type PooledSuperlaser,
  type PooledThermalCone,
} from './fxPool';
import { OrbitalAutonomousSystem } from './orbitalAutonomousFx';
import {
  computeRailgunCharge,
  stepGravityBody,
  type GravitySource,
} from './orbitalWeaponMechanics';
import { playWeaponSfx } from './sfx';
import type {
  SurfaceSkyLeviathanSnapshot,
  SurfaceSkyPortalSnapshot,
  SurfaceSkyProjectileSnapshot,
  SurfaceSkyShipSnapshot,
  SurfaceSkyStormSnapshot,
} from './surfaceOrbitalSync';
import { isGasGiantStyle } from './spaceDestruction';
import { computeBlackHolePull, type OrbitalWeaponId } from './weaponsAndRagdoll';

interface ShatteredDebrisField {
  planetId: string;
  parent: THREE.Object3D;
  instanced: THREE.InstancedMesh;
  material: THREE.MeshStandardMaterial;
  dustPoints: THREE.Points;
  dustMat: THREE.PointsMaterial;
  dustPos: Float32Array;
  dustVel: Float32Array;
  vaporShell: THREE.Mesh;
  vaporMat: THREE.MeshBasicMaterial;
  count: number;
  pos: Float32Array;
  vel: Float32Array;
  rot: Float32Array;
  spin: Float32Array;
  scales: Float32Array;
  age: number;
  baseRadius: number;
}

export interface SpaceRayHit {
  kind: 'moon' | 'ring' | 'star' | 'belt';
  dist: number;
  point: THREE.Vector3;
  targetId: string;
}

export interface SpaceEnvironmentHooks {
  raycastSpaceTargets: (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    beamRadius: number
  ) => SpaceRayHit | null;
  onRayHitSpace: (
    weaponId: OrbitalWeaponId,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    damage: number,
    accentHex: string
  ) => void;
  onProjectileStepSpace: (
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    hitRadius: number,
    weaponId: OrbitalWeaponId,
    damage: number,
    accentHex: string,
    piercing: boolean
  ) => boolean;
  onSpaceDetonation: (
    pos: THREE.Vector3,
    radius: number,
    damage: number,
    accentHex: string,
    weaponId: OrbitalWeaponId
  ) => void;
  onBlackHolePullSpace: (
    bhPos: THREE.Vector3,
    pullRange: number,
    eventHorizon: number,
    dps: number,
    dt: number
  ) => void;
}

export interface PlanetHitMeta {
  railgunCharge?: number;
  isTrench?: boolean;
  bypassShield?: boolean;
}

export interface PlanetHitCallback {
  (
    planet: BuiltPlanet,
    weaponId: OrbitalWeaponId,
    damage: number,
    accentHex: string,
    impulseVec: THREE.Vector3,
    impactPos: THREE.Vector3,
    impactDir: THREE.Vector3,
    meta?: PlanetHitMeta
  ): void;
}

const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _right = new THREE.Vector3();
const _orthoUp = new THREE.Vector3();
const _toPlanet = new THREE.Vector3();
const _impactPos = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _worldShard = new THREE.Vector3();
const _worldShardVel = new THREE.Vector3();
const _boltDir = new THREE.Vector3();
const _subDir = new THREE.Vector3();
const _rayPoint = new THREE.Vector3();
const _endFallback = new THREE.Vector3();
const _impulseVec = new THREE.Vector3();
const _zeroVec = new THREE.Vector3(0, 0, 0);
const _normal = new THREE.Vector3();
const _ejectDir = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _curDir = new THREE.Vector3();
const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
const _invMat = new THREE.Matrix4();
const _localPos = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _tribStart = new THREE.Vector3();
const _quat = new THREE.Quaternion();

function createIrregularCrustShardGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n1 = Math.sin(v.x * 3.7 + v.y * 5.1 + v.z * 2.9);
    const n2 = Math.cos(v.x * 6.3 - v.z * 4.4);
    const radial = 0.72 + 0.34 * n1 + 0.16 * n2;
    v.multiplyScalar(radial);
    v.y *= 0.62;
    pos.setXYZ(i, v.x, v.y, v.z);
    const underside = THREE.MathUtils.clamp(0.5 - v.y * 0.85, 0, 1);
    colors[i * 3] = 0.72 + underside * 0.28;
    colors[i * 3 + 1] = 0.56 + underside * 0.18;
    colors[i * 3 + 2] = 0.48 - underside * 0.22;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function createSoftDustSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(255, 224, 185, 0.92)');
  g.addColorStop(0.35, 'rgba(214, 168, 132, 0.52)');
  g.addColorStop(0.75, 'rgba(130, 108, 96, 0.18)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class OrbitalWeaponSystem {
  private scene: THREE.Scene;
  private beams: PooledOrbitalBeam[] = [];
  private projectiles: PooledOrbitalProjectile[] = [];
  private ejectaBursts: PooledEjectaBurst[] = [];
  private blackHoles: PooledOrbitalBlackHole[] = [];
  private shockwaves: PooledOrbitalShockwave[] = [];
  private burrowBeacons: PooledBurrowBeacon[] = [];
  private superlasers: PooledSuperlaser[] = [];
  private mushroomDomes: PooledMushroomDome[] = [];
  private thermalCones: PooledThermalCone[] = [];
  private debrisByPlanet = new Map<string, ShatteredDebrisField>();
  private crackHalos = new Map<string, { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }>();
  private gravitySources: GravitySource[] = [];
  private gatlingSide = 1;
  private fxElapsed = 0;

  private beamCoreGeo = new THREE.CylinderGeometry(0.18, 0.18, 1, 12, 1, true);
  private beamSheathGeo = new THREE.CylinderGeometry(0.52, 0.52, 1, 14, 1, true);
  private boltGeo = new THREE.CylinderGeometry(0.28, 0.4, 5.6, 8);
  private missileGeo = new THREE.ConeGeometry(0.75, 4.2, 7);
  private slugGeo = new THREE.CylinderGeometry(0.4, 0.72, 12.0, 8);
  private meteorGeo = new THREE.DodecahedronGeometry(1.1, 0);
  private warheadCoreGeo = new THREE.SphereGeometry(2.6, 14, 12);
  private warheadRingGeo = new THREE.TorusGeometry(4.0, 0.36, 8, 20);
  private vortexCoreGeo = new THREE.SphereGeometry(1, 20, 16);
  private vortexRingGeo = new THREE.TorusGeometry(1.9, 0.16, 10, 36);
  private vortexOuterGeo = new THREE.TorusGeometry(2.75, 0.08, 8, 36);
  private shockSphereGeo = new THREE.SphereGeometry(1, 32, 24);
  private flashSphereGeo = new THREE.SphereGeometry(1, 16, 12);
  private shardGeo = createIrregularCrustShardGeometry();
  private dustSpriteTex = createSoftDustSpriteTexture();
  private fallbackCoreGlowGeo = new THREE.SphereGeometry(1.018, 20, 16);

  private pools: ReturnType<typeof createOrbitalFxPools>;
  public readonly autonomous: OrbitalAutonomousSystem;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.pools = createOrbitalFxPools({
      beamCoreGeo: this.beamCoreGeo,
      beamSheathGeo: this.beamSheathGeo,
      boltGeo: this.boltGeo,
      missileGeo: this.missileGeo,
      slugGeo: this.slugGeo,
      meteorGeo: this.meteorGeo,
      warheadCoreGeo: this.warheadCoreGeo,
      warheadRingGeo: this.warheadRingGeo,
      vortexCoreGeo: this.vortexCoreGeo,
      vortexRingGeo: this.vortexRingGeo,
      vortexOuterGeo: this.vortexOuterGeo,
      shockSphereGeo: this.shockSphereGeo,
      flashSphereGeo: this.flashSphereGeo,
      shardGeo: this.shardGeo,
    });
    this.autonomous = new OrbitalAutonomousSystem(scene, this.pools.models);
  }

  public getActiveBlackHoleCount(): number {
    return this.blackHoles.length;
  }

  public spawnBlackHoleAt(
    pos: THREE.Vector3,
    dps: number,
    durationSec = 13.5,
    eventHorizon = 52
  ): void {
    if (this.blackHoles.length >= 4) {
      const oldest = this.blackHoles.shift()!;
      this.pools.blackHoles.release(oldest);
    }
    const bh = this.pools.blackHoles.acquire();
    bh.isWhiteHole = false;
    bh.pos.copy(pos);
    bh.vel.set(0, 0, 0);
    bh.mesh.position.copy(pos);
    bh.mesh.scale.setScalar(1.2);
    bh.duration = durationSec;
    bh.eventHorizon = eventHorizon;
    bh.pullRange = 780;
    bh.pullStrength = 420;
    bh.dps = dps;
    this.scene.add(bh.mesh);
    this.scene.add(bh.tidalPoints);
    this.blackHoles.push(bh);
  }

  public collectSurfaceOrbitalFx(
    planetId: string,
    px: number,
    py: number,
    pz: number,
    outLeviathans: SurfaceSkyLeviathanSnapshot[],
    outShips: SurfaceSkyShipSnapshot[],
    outPortals: SurfaceSkyPortalSnapshot[],
    outStorms: SurfaceSkyStormSnapshot[],
    outProjectiles: SurfaceSkyProjectileSnapshot[]
  ): { shieldRatio: number; shieldRipple: number; greyGooRatio: number } {
    outProjectiles.length = 0;
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      const rx = pr.pos.x - px;
      const ry = pr.pos.y - py;
      const rz = pr.pos.z - pz;
      if (rx * rx + ry * ry + rz * rz > 1850 * 1850) continue;
      if (pr.weaponId === 'moon-throw') {
        outProjectiles.push({
          kind: 'moon-throw',
          relX: rx,
          relY: ry,
          relZ: rz,
          radius: 14.5,
        });
      } else if (pr.weaponId === 'nova-bomb') {
        outProjectiles.push({
          kind: 'nova-bomb',
          relX: rx,
          relY: ry,
          relZ: rz,
          radius: 6.5,
        });
      } else if (pr.weaponId === 'meteor-barrage' || pr.weaponId === 'mirv-carrier') {
        outProjectiles.push({
          kind: 'meteor',
          relX: rx,
          relY: ry,
          relZ: rz,
          radius: 4.5,
        });
      }
    }
    for (let i = 0; i < this.burrowBeacons.length; i++) {
      const b = this.burrowBeacons[i];
      if (b.planetId !== planetId) continue;
      const rx = b.mesh.position.x - px;
      const ry = b.mesh.position.y - py;
      const rz = b.mesh.position.z - pz;
      outProjectiles.push({
        kind: 'nova-bomb',
        relX: rx,
        relY: ry,
        relZ: rz,
        radius: 8.5,
      });
    }
    return this.autonomous.collectSurfacePhenomena(
      planetId,
      px,
      py,
      pz,
      outLeviathans,
      outShips,
      outPortals,
      outStorms
    );
  }

  public forEachActiveBlackHole(
    cb: (pos: THREE.Vector3, worldRadius: number, intensity: number) => void
  ): void {
    for (let i = 0; i < this.blackHoles.length; i++) {
      const bh = this.blackHoles[i];
      if (bh.isWhiteHole) continue;
      const t = Math.min(1, bh.age / Math.max(0.01, bh.duration));
      const scaleEnv =
        t < 0.14 ? t / 0.14 : t > 0.85 ? Math.max(0.05, (1 - t) / 0.15) : 1.0;
      const radius = Math.max(8, bh.eventHorizon * 0.44 * scaleEnv);
      cb(bh.pos, radius, scaleEnv);
    }
  }

  public interceptProjectileNear(
    px: number,
    py: number,
    pz: number,
    maxRange: number,
    outPos: THREE.Vector3
  ): boolean {
    const maxSq = maxRange * maxRange;
    let bestIdx = -1;
    let bestDistSq = maxSq;
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      const dx = pr.pos.x - px;
      const dy = pr.pos.y - py;
      const dz = pr.pos.z - pz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) return false;
    const hit = this.projectiles[bestIdx];
    outPos.copy(hit.pos);
    this.spawnShockwaveAt(hit.pos, 18, '#38BDF8', 0.45);
    this.spawnImpactEjecta(hit.pos, _up, 12, '#7DD3FC', '#F97316', 10, 1.35);
    this.pools.projectiles[hit.weaponId].release(hit);
    this.projectiles.splice(bestIdx, 1);
    return true;
  }

  public spawnCustomBeam = (
    origin: THREE.Vector3,
    endPoint: THREE.Vector3,
    coreHex: number,
    sheathHex: number,
    duration = 0.18
  ): void => {
    const beam = this.pools.beams.acquire();
    beam.coreMat.color.setHex(coreHex);
    beam.coreMat.opacity = 0.96;
    beam.sheathMat.color.setHex(sheathHex);
    beam.sheathMat.opacity = 0.68;
    beam.origin.copy(origin);
    beam.endPoint.copy(endPoint);
    beam.duration = duration;
    this.alignBeam(beam);
    this.scene.add(beam.mesh);
    this.beams.push(beam);
  };

  public spawnMushroomDome(
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    baseScale: number
  ): void {
    if (this.mushroomDomes.length >= 6) {
      const oldest = this.mushroomDomes.shift()!;
      this.pools.mushroomDomes.release(oldest);
    }
    const md = this.pools.mushroomDomes.acquire();
    md.pos.copy(pos);
    md.normal.copy(normal).normalize();
    md.baseScale = Math.max(4, baseScale);
    md.duration = 1.45;
    md.group.position.copy(pos);
    md.group.quaternion.setFromUnitVectors(_up, md.normal);
    md.group.scale.setScalar(md.baseScale * 0.25);
    this.scene.add(md.group);
    this.mushroomDomes.push(md);
  }

  public fireFreeAim(
    weaponId: OrbitalWeaponId,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    damage: number,
    accentHex: string,
    planets: readonly BuiltPlanet[],
    isPlanetIntact: (id: string) => boolean,
    onHitPlanet: PlanetHitCallback,
    cursorRayOrigin?: THREE.Vector3,
    cursorRayDir?: THREE.Vector3,
    railgunCharge = 0,
    spaceHooks?: SpaceEnvironmentHooks,
    moonSpeedOverride?: number
  ): void {
    _dir.copy(direction).normalize();
    _right.crossVectors(_dir, _up);
    if (_right.lengthSq() < 0.0001) _right.set(1, 0, 0);
    _right.normalize();
    _orthoUp.crossVectors(_right, _dir).normalize();

    if (weaponId === 'solar-lance' || weaponId === 'cryo-ray' || weaponId === 'terra-shield') {
      const rayStart = cursorRayOrigin ?? origin;
      const rayVec = cursorRayDir ?? _dir;
      const hit = this.raycastIntactPlanet(rayStart, rayVec, 7200, planets, isPlanetIntact, 0.3);
      const maxSpaceDist = hit ? hit.dist : 7200;
      const spaceHit = spaceHooks?.raycastSpaceTargets(rayStart, rayVec, maxSpaceDist, 3.2) ?? null;
      const coreHex =
        weaponId === 'cryo-ray'
          ? 0xecfeff
          : weaponId === 'terra-shield'
            ? 0xccfbf1
            : 0xfff7cc;
      const sheathHex =
        weaponId === 'cryo-ray'
          ? 0x38bdf8
          : weaponId === 'terra-shield'
            ? 0x14b8a6
            : 0xf97316;
      const hitSpaceFirst = Boolean(spaceHit && (!hit || spaceHit.dist < hit.dist));
      const endPt = hitSpaceFirst
        ? spaceHit!.point
        : hit
          ? hit.point
          : _endFallback.copy(rayStart).addScaledVector(rayVec, 6400);
      this.spawnCustomBeam(origin, endPt, coreHex, sheathHex, 0.19);

      spaceHooks?.onRayHitSpace(
        weaponId,
        rayStart,
        rayVec,
        hitSpaceFirst ? spaceHit!.dist + 18 : hit ? hit.dist + 8 : 6400,
        damage,
        accentHex
      );

      if (hit && !hitSpaceFirst) {
        if (weaponId === 'terra-shield') {
          this.autonomous.applyOrRefreshShield(hit.planet);
        }
        _impulseVec.copy(_dir).multiplyScalar(0.28);
        onHitPlanet(
          hit.planet,
          weaponId,
          damage,
          accentHex,
          weaponId === 'solar-lance' ? _impulseVec : _zeroVec,
          hit.point,
          _dir,
          { isTrench: weaponId === 'solar-lance', bypassShield: weaponId === 'terra-shield' }
        );
      }
      return;
    }

    if (weaponId === 'solar-flare') {
      const rayStart = cursorRayOrigin ?? origin;
      const rayVec = cursorRayDir ?? _dir;
      const hit = this.raycastIntactPlanet(rayStart, rayVec, 7200, planets, isPlanetIntact, 4.0);
      const spaceHit = spaceHooks?.raycastSpaceTargets(rayStart, rayVec, hit ? hit.dist : 7200, 14) ?? null;
      const dist = spaceHit && (!hit || spaceHit.dist < hit.dist) ? spaceHit.dist : hit ? hit.dist : 780;
      const cone = this.pools.thermalCones.acquire();
      const coneLen = Math.min(2600, Math.max(90, dist));
      const coneRad = hit ? hit.planet.data.radiusVisual * 1.12 : 95;
      cone.mesh.position.copy(origin);
      cone.mesh.quaternion.setFromUnitVectors(_up, _dir);
      cone.mesh.scale.set(coneRad, coneLen, coneRad);
      cone.duration = 0.45;
      this.scene.add(cone.mesh);
      this.thermalCones.push(cone);

      spaceHooks?.onRayHitSpace('solar-flare', rayStart, rayVec, coneLen + 60, damage, accentHex);

      if (hit) {
        this.spawnShockwaveAt(
          hit.point,
          hit.planet.data.radiusVisual * 0.78,
          '#F97316',
          1.15,
          hit.planet.rootGroup.position,
          hit.planet.data.radiusVisual
        );
        onHitPlanet(hit.planet, 'solar-flare', damage, accentHex, _zeroVec, hit.point, _dir);
      }
      return;
    }

    if (weaponId === 'death-beam') {
      const rayStart = cursorRayOrigin ?? origin;
      const rayVec = cursorRayDir ?? _dir;
      const hit = this.raycastIntactPlanet(rayStart, rayVec, 7200, planets, isPlanetIntact, 2.0);
      const spaceHit = spaceHooks?.raycastSpaceTargets(rayStart, rayVec, hit ? hit.dist : 7200, 10) ?? null;
      const hitSpaceFirst = Boolean(spaceHit && (!hit || spaceHit.dist < hit.dist));
      const sl = this.pools.superlasers.acquire();
      sl.origin.copy(origin);
      const chosenDist = hitSpaceFirst ? spaceHit!.dist : hit ? hit.dist : 5800;
      const focalDist = Math.min(180, chosenDist * 0.28);
      sl.focalPoint.copy(origin).addScaledVector(_dir, focalDist);
      if (hit && !hitSpaceFirst) {
        sl.endPoint.copy(hit.point);
        sl.targetPlanetId = hit.planet.data.id;
      } else if (hitSpaceFirst) {
        sl.endPoint.copy(spaceHit!.point);
        sl.targetPlanetId = null;
      } else {
        sl.endPoint.copy(rayStart).addScaledVector(rayVec, 5800);
        sl.targetPlanetId = null;
      }
      sl.damage = damage;
      sl.accentHex = accentHex;
      sl.duration = 1.48;
      this.alignSuperlaser(sl, 0.05);
      this.scene.add(sl.group);
      this.superlasers.push(sl);
      return;
    }

    if (weaponId === 'wormhole-rift') {
      const hit = this.raycastIntactPlanet(origin, _dir, 4200, planets, isPlanetIntact, 14.0);
      const spawnPos = hit
        ? _worldPos.copy(hit.point).addScaledVector(_dir, -95)
        : _worldPos.copy(origin).addScaledVector(_dir, 520);
      this.autonomous.spawnWormholePortal(spawnPos, _dir);
      this.spawnShockwaveAt(spawnPos, 28, '#818CF8', 1.15);
      return;
    }

    if (
      weaponId === 'invasion-fleet' ||
      weaponId === 'space-worm' ||
      weaponId === 'lightning-storm' ||
      weaponId === 'grey-goo'
    ) {
      const rayStart = cursorRayOrigin ?? origin;
      const rayVec = cursorRayDir ?? _dir;
      const hit = this.raycastIntactPlanet(rayStart, rayVec, 7200, planets, isPlanetIntact, 26.0);
      const target = hit ? hit.planet : this.findNearestIntactPlanet(origin, _dir, planets, isPlanetIntact);
      if (!target) return;
      const hitPt = hit ? hit.point : _worldPos.copy(target.rootGroup.position).addScaledVector(_dir, -target.data.radiusVisual);

      if (weaponId === 'invasion-fleet') {
        this.autonomous.spawnInvasionArmada(target);
      } else if (weaponId === 'space-worm') {
        this.autonomous.spawnSpaceWorm(target, _dir);
      } else if (weaponId === 'lightning-storm') {
        this.autonomous.spawnLightningStorm(target, hitPt);
      } else if (weaponId === 'grey-goo') {
        this.autonomous.infectPlanetWithGreyGoo(target, hitPt);
        this.spawnShockwaveAt(
          hitPt,
          target.data.radiusVisual * 0.55,
          '#C084FC',
          0.95,
          target.rootGroup.position,
          target.data.radiusVisual
        );
      }
      return;
    }

    if (weaponId === 'railgun') {
      const chargeOut = computeRailgunCharge(railgunCharge * 0.65, 0.65);
      const pr = this.pools.projectiles.railgun.acquire();
      pr.pos.copy(origin);
      pr.vel.copy(_dir).multiplyScalar(chargeOut.speed);
      pr.mesh.position.copy(origin);
      pr.mesh.quaternion.setFromUnitVectors(_up, _dir);
      pr.mesh.scale.setScalar(1 + chargeOut.charge * 0.75);
      pr.maxAge = 2.4;
      pr.hitRadius = 10.0 + chargeOut.charge * 4.0;
      pr.damage = Math.round(damage * chargeOut.damageMult);
      pr.impulseStrength = 52 + chargeOut.charge * 56;
      pr.splashRadius = 0;
      pr.accentHex = accentHex;
      pr.piercing = true;
      pr.railgunCharge = chargeOut.charge;
      this.scene.add(pr.mesh);
      this.projectiles.push(pr);
      return;
    }

    if (weaponId === 'meteor-barrage') {
      for (let k = 0; k < 5; k++) {
        const angle = (k / 5) * Math.PI * 2 + Math.random() * 0.4;
        const spread = k === 0 ? 0.008 : 0.042 + Math.random() * 0.035;
        _subDir
          .copy(_dir)
          .addScaledVector(_right, Math.cos(angle) * spread)
          .addScaledVector(_orthoUp, Math.sin(angle) * spread)
          .normalize();

        const pr = this.pools.projectiles['meteor-barrage'].acquire();
        if (pr.innerMesh) {
          pr.innerMesh.scale.setScalar(0.75 + Math.random() * 0.48);
        }
        pr.pos.copy(origin).addScaledVector(_right, (Math.random() - 0.5) * 1.2);
        pr.vel.copy(_subDir).multiplyScalar(780 + Math.random() * 190);
        pr.mesh.position.copy(pr.pos);
        pr.mesh.quaternion.setFromUnitVectors(_up, _subDir);
        pr.maxAge = 4.2;
        pr.hitRadius = 6.5;
        pr.damage = damage;
        pr.impulseStrength = 22;
        pr.splashRadius = 0;
        pr.accentHex = accentHex;
        pr.gravityCurved = true;
        this.scene.add(pr.mesh);
        this.projectiles.push(pr);
      }
      return;
    }

    if (weaponId === 'moon-throw') {
      const pr = this.pools.projectiles['moon-throw'].acquire();
      pr.pos.copy(origin);
      const moonSpd = moonSpeedOverride ?? 340;
      pr.vel.copy(_dir).multiplyScalar(moonSpd);
      pr.mesh.position.copy(origin);
      pr.mesh.scale.setScalar(14.5);
      pr.mesh.quaternion.setFromUnitVectors(_up, _dir);
      pr.maxAge = moonSpeedOverride !== undefined ? 9.5 : 7.2;
      pr.hitRadius = 18.0;
      pr.damage = damage;
      pr.impulseStrength = 110;
      pr.splashRadius = 0;
      pr.accentHex = accentHex;
      pr.gravityCurved = moonSpeedOverride === undefined;
      this.scene.add(pr.mesh);
      this.projectiles.push(pr);
      return;
    }

    if (weaponId === 'mirv-nukes') {
      const pr = this.pools.projectiles['mirv-carrier'].acquire();
      pr.pos.copy(origin);
      pr.vel.copy(_dir).multiplyScalar(860);
      pr.mesh.position.copy(origin);
      pr.mesh.scale.setScalar(1.4);
      pr.mesh.quaternion.setFromUnitVectors(_up, _dir);
      pr.maxAge = 2.8;
      pr.hitRadius = 10.0;
      pr.damage = damage;
      pr.impulseStrength = 34;
      pr.splashRadius = 0;
      pr.accentHex = accentHex;
      pr.mirvSplitTimer = 0.34;
      this.scene.add(pr.mesh);
      this.projectiles.push(pr);
      return;
    }

    if (weaponId === 'nova-bomb') {
      const pr = this.pools.projectiles['nova-bomb'].acquire();
      pr.pos.copy(origin);
      pr.vel.copy(_dir).multiplyScalar(960);
      pr.mesh.position.copy(origin);
      pr.mesh.scale.setScalar(1.35);
      pr.mesh.quaternion.setFromUnitVectors(_up, _dir);
      pr.maxAge = 2.4;
      pr.hitRadius = 11.0;
      pr.damage = damage;
      pr.impulseStrength = 80;
      pr.splashRadius = 420.0;
      pr.accentHex = accentHex;
      this.scene.add(pr.mesh);
      this.projectiles.push(pr);
      return;
    }

    const hit = this.raycastIntactPlanet(origin, _dir, 4400, planets, isPlanetIntact, 20.0);
    const spaceHit = spaceHooks?.raycastSpaceTargets(origin, _dir, hit ? hit.dist : 4400, 20.0) ?? null;
    if (this.blackHoles.length >= 4) {
      const oldest = this.blackHoles.shift()!;
      this.pools.blackHoles.release(oldest);
    }

    const bh = this.pools.blackHoles.acquire();
    bh.isWhiteHole = false;
    if (spaceHit && (!hit || spaceHit.dist < hit.dist)) {
      bh.pos.copy(spaceHit.point).addScaledVector(_dir, -42.0);
      bh.vel.set(0, 0, 0);
    } else if (hit) {
      bh.pos.copy(hit.point).addScaledVector(_dir, -46.0);
      bh.vel.set(0, 0, 0);
    } else {
      bh.pos.copy(origin).addScaledVector(_dir, 580);
      bh.vel.copy(_dir).multiplyScalar(120);
    }
    bh.mesh.position.copy(bh.pos);
    bh.mesh.scale.setScalar(1.2);
    bh.duration = 5.2;
    bh.eventHorizon = 52;
    bh.pullRange = 780;
    bh.pullStrength = 420;
    bh.dps = damage;
    this.scene.add(bh.mesh);
    this.scene.add(bh.tidalPoints);
    this.blackHoles.push(bh);
  }

  private splitMirvCarrier(pr: PooledOrbitalProjectile): void {
    playWeaponSfx('mirv-split');
    this.spawnShockwaveAt(pr.pos, 22, '#FDE047', 0.95);
    _velDir.copy(pr.vel).normalize();
    _right.crossVectors(_velDir, _up);
    if (_right.lengthSq() < 0.001) _right.set(1, 0, 0);
    _right.normalize();
    _orthoUp.crossVectors(_right, _velDir).normalize();

    for (let k = 0; k < 5; k++) {
      const ang = (k / 5) * Math.PI * 2;
      _subDir
        .copy(_velDir)
        .addScaledVector(_right, Math.cos(ang) * 0.42)
        .addScaledVector(_orthoUp, Math.sin(ang) * 0.42)
        .normalize();
      const child = this.pools.projectiles['mirv-nukes'].acquire();
      child.pos.copy(pr.pos);
      child.vel.copy(_subDir).multiplyScalar(820);
      child.mesh.position.copy(child.pos);
      child.mesh.scale.setScalar(1.45);
      child.mesh.quaternion.setFromUnitVectors(_up, _subDir);
      child.maxAge = 3.6;
      child.hitRadius = 8.5;
      child.damage = pr.damage;
      child.impulseStrength = 36;
      child.splashRadius = 0;
      child.accentHex = pr.accentHex;
      child.homingSpeed = 980;
      this.scene.add(child.mesh);
      this.projectiles.push(child);
    }
  }

  private embedCoreBurrower(
    planet: BuiltPlanet,
    impactPos: THREE.Vector3,
    damage: number,
    accentHex: string
  ): void {
    if (this.burrowBeacons.length >= 3) {
      const oldest = this.burrowBeacons.shift()!;
      this.pools.burrowBeacons.release(oldest);
    }
    planet.surfaceMesh.updateMatrixWorld(true);
    _invMat.copy(planet.surfaceMesh.matrixWorld).invert();
    _localPos.copy(impactPos).applyMatrix4(_invMat).normalize();

    const beacon = this.pools.burrowBeacons.acquire();
    beacon.planetId = planet.data.id;
    beacon.localDir.copy(_localPos);
    beacon.duration = 2.2;
    beacon.damage = damage;
    beacon.accentHex = accentHex;
    beacon.mesh.position.copy(impactPos);
    beacon.mesh.scale.setScalar(Math.max(1.2, planet.data.radiusVisual * 0.055));
    this.scene.add(beacon.mesh);
    this.burrowBeacons.push(beacon);
    playWeaponSfx('nova-burrow-tick');
  }

  private alignSuperlaser(sl: PooledSuperlaser, t: number): void {
    _dir.subVectors(sl.endPoint, sl.origin);
    const totalLen = Math.max(1, _dir.length());
    _dir.divideScalar(totalLen);
    _right.crossVectors(_dir, _up);
    if (_right.lengthSq() < 0.001) _right.set(1, 0, 0);
    _right.normalize();
    _orthoUp.crossVectors(_right, _dir).normalize();

    const ringR = Math.min(34, Math.max(8, totalLen * 0.035));
    for (let i = 0; i < sl.tributaries.length; i++) {
      const ang = (i / sl.tributaries.length) * Math.PI * 2 + t * 2.5;
      _tribStart
        .copy(sl.origin)
        .addScaledVector(_right, Math.cos(ang) * ringR)
        .addScaledVector(_orthoUp, Math.sin(ang) * ringR);
      const m = sl.tributaries[i];
      _subDir.subVectors(sl.focalPoint, _tribStart);
      const len = Math.max(0.5, _subDir.length());
      _mid.addVectors(_tribStart, sl.focalPoint).multiplyScalar(0.5);
      m.position.copy(_mid);
      _subDir.divideScalar(len);
      m.quaternion.setFromUnitVectors(_up, _subDir);
      const thickness = 1.4 + t * 2.2;
      m.scale.set(thickness, len, thickness);
    }

    sl.lensMesh.position.copy(sl.focalPoint);
    sl.lensMesh.scale.setScalar(1.2 + Math.sin(t * Math.PI) * 3.2);

    const coreReady = t > 0.22;
    sl.coreMesh.visible = coreReady;
    if (coreReady) {
      const coreT = Math.min(1, (t - 0.22) / 0.2);
      _subDir.subVectors(sl.endPoint, sl.focalPoint);
      const cLen = Math.max(1, _subDir.length()) * coreT;
      _subDir.normalize();
      _mid.copy(sl.focalPoint).addScaledVector(_subDir, cLen * 0.5);
      sl.coreMesh.position.copy(_mid);
      sl.coreMesh.quaternion.setFromUnitVectors(_up, _subDir);
      const coreWidth = 2.8 + Math.sin(t * Math.PI) * 4.4;
      sl.coreMesh.scale.set(coreWidth, cLen, coreWidth);
    }
  }

  private findNearestIntactPlanet(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    planets: readonly BuiltPlanet[],
    isPlanetIntact: (id: string) => boolean
  ): BuiltPlanet | null {
    let best: BuiltPlanet | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < planets.length; i++) {
      const p = planets[i];
      if (!isPlanetIntact(p.data.id)) continue;
      _toPlanet.subVectors(p.rootGroup.position, origin);
      const dist = _toPlanet.length();
      if (dist < 1) continue;
      const align = _toPlanet.dot(dir) / dist;
      if (align < 0.2) continue;
      const score = dist * (1.5 - align);
      if (score < bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  }

  private raycastIntactPlanet(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    planets: readonly BuiltPlanet[],
    isPlanetIntact: (id: string) => boolean,
    hitPad: number
  ): { planet: BuiltPlanet; point: THREE.Vector3; dist: number } | null {
    let bestPlanet: BuiltPlanet | null = null;
    let bestDist = maxDist;

    for (let i = 0; i < planets.length; i++) {
      const p = planets[i];
      if (!isPlanetIntact(p.data.id)) continue;
      const center = p.rootGroup.position;
      const r =
        p.data.radiusVisual * (p.data.shapeVariant === 'phallic' ? 1.45 : 1.01) + hitPad;

      _toPlanet.subVectors(center, origin);
      const proj = _toPlanet.dot(dir);
      if (proj < 0 || proj > bestDist) continue;
      const perpSq = _toPlanet.lengthSq() - proj * proj;
      if (perpSq <= r * r) {
        const hitDist = Math.max(0.25, proj - Math.sqrt(Math.max(0, r * r - perpSq)));
        if (hitDist < bestDist) {
          bestDist = hitDist;
          bestPlanet = p;
        }
      }
    }

    if (!bestPlanet) return null;
    return {
      planet: bestPlanet,
      dist: bestDist,
      point: _rayPoint.copy(origin).addScaledVector(dir, bestDist),
    };
  }

  public spawnImpactEjecta(
    impactPos: THREE.Vector3,
    surfaceNormal: THREE.Vector3,
    planetRadius: number,
    primaryHex: string,
    secondaryHex: string,
    count = 16,
    speedScale = 1.0
  ): void {
    if (this.ejectaBursts.length >= 14) {
      const oldest = this.ejectaBursts.shift()!;
      this.pools.ejectaBursts.release(oldest);
    }

    const clampedCount = Math.min(MAX_ORBITAL_EJECTA_COUNT, Math.max(1, count));
    const ej = this.pools.ejectaBursts.acquire();
    ej.count = clampedCount;
    ej.instanced.count = clampedCount;
    ej.duration = 0.56;

    _normal.copy(surfaceNormal).normalize();
    _right.crossVectors(_normal, _up);
    if (_right.lengthSq() < 0.001) _right.set(1, 0, 0);
    _right.normalize();
    _orthoUp.crossVectors(_right, _normal).normalize();

    _c1.set(primaryHex);
    _c2.set(secondaryHex);

    for (let i = 0; i < clampedCount; i++) {
      const i3 = i * 3;
      const spreadAngle = Math.random() * Math.PI * 2;
      const cone = 0.18 + Math.random() * 0.72;
      _ejectDir
        .copy(_normal)
        .addScaledVector(_right, Math.cos(spreadAngle) * cone)
        .addScaledVector(_orthoUp, Math.sin(spreadAngle) * cone)
        .normalize();

      ej.pos[i3] = impactPos.x + _ejectDir.x * (planetRadius * 0.03);
      ej.pos[i3 + 1] = impactPos.y + _ejectDir.y * (planetRadius * 0.03);
      ej.pos[i3 + 2] = impactPos.z + _ejectDir.z * (planetRadius * 0.03);

      const spd = planetRadius * (1.05 + Math.random() * 1.65) * speedScale;
      ej.vel[i3] = _ejectDir.x * spd;
      ej.vel[i3 + 1] = _ejectDir.y * spd;
      ej.vel[i3 + 2] = _ejectDir.z * spd;

      const s = planetRadius * (0.013 + Math.random() * 0.02);
      ej.scales[i] = s;

      _color.copy(i % 2 === 0 ? _c1 : _c2);
      ej.instanced.setColorAt(i, _color);

      _dummy.position.set(ej.pos[i3], ej.pos[i3 + 1], ej.pos[i3 + 2]);
      _dummy.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      ej.instanced.setMatrixAt(i, _dummy.matrix);
    }

    ej.instanced.instanceMatrix.needsUpdate = true;
    if (ej.instanced.instanceColor) ej.instanced.instanceColor.needsUpdate = true;
    this.scene.add(ej.instanced);
    this.ejectaBursts.push(ej);
  }

  public spawnShockwaveAt(
    pos: THREE.Vector3,
    baseRadius: number,
    accentHex: string,
    scaleBoost = 1,
    planetCenter?: THREE.Vector3,
    planetRadius?: number
  ): void {
    const r = Math.max(1.6, baseRadius);
    const isSphericalSurface = Boolean(planetCenter && planetRadius && planetRadius > 0.1);
    const sw = isSphericalSurface
      ? this.pools.sphericalShockwaves.acquire()
      : this.pools.freeShockwaves.acquire();

    sw.mat.uniforms.uColor.value.set(accentHex);

    if (isSphericalSurface && planetCenter && planetRadius) {
      _dir.copy(pos).sub(planetCenter).normalize();
      sw.mat.uniforms.uImpactDir.value.copy(_dir);
      sw.mesh.position.copy(planetCenter);
      sw.mesh.scale.setScalar(planetRadius * 1.032);
    } else {
      sw.mesh.position.copy(pos);
      sw.mesh.scale.setScalar(r * 0.7);
    }

    sw.flashMesh.position.copy(pos);
    sw.flashMesh.scale.setScalar(r * 0.42);
    sw.pos.copy(pos);
    sw.duration = isSphericalSurface ? 0.56 : 0.42;
    sw.startRadius = r * 0.48;
    sw.maxRadius = r * (2.15 * scaleBoost);

    this.scene.add(sw.mesh, sw.flashMesh);
    this.shockwaves.push(sw);
  }

  public setPlanetCrackGlow(target: BuiltPlanet, crackLevel: number): void {
    const clamped = THREE.MathUtils.clamp(crackLevel, 0, 1);
    if (target.surfaceUniforms) {
      target.surfaceUniforms.uCrackLevel.value = clamped;
      const existing = this.crackHalos.get(target.data.id);
      if (existing) {
        existing.mesh.parent?.remove(existing.mesh);
        existing.mat.dispose();
        this.crackHalos.delete(target.data.id);
      }
      return;
    }

    const existing = this.crackHalos.get(target.data.id);
    if (clamped <= 0.01) {
      if (existing) {
        existing.mesh.parent?.remove(existing.mesh);
        existing.mat.dispose();
        this.crackHalos.delete(target.data.id);
      }
      return;
    }

    if (!existing) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.36 * clamped,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.fallbackCoreGlowGeo, mat);
      const r = target.data.radiusVisual;
      mesh.scale.set(
        r,
        target.data.shapeVariant === 'phallic' ? r * 1.45 : r,
        r
      );
      target.tiltGroup.add(mesh);
      this.crackHalos.set(target.data.id, { mesh, mat });
    } else {
      existing.mat.opacity = 0.16 + clamped * 0.34;
    }
  }

  public spawnShatteredDebris(target: BuiltPlanet): void {
    this.clearPlanetDebris(target.data.id);
    this.setPlanetCrackGlow(target, 0);

    const isGasGiant = isGasGiantStyle(target.data.surfaceStyle);
    const count = isGasGiant ? 48 : 96;
    const baseRadius = Math.max(0.45, target.data.radiusVisual);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: isGasGiant ? 0.35 : 0.78,
      metalness: isGasGiant ? 0.65 : 0.12,
      vertexColors: true,
      emissive: new THREE.Color(isGasGiant ? 0x38bdf8 : 0xff5a1f),
      emissiveIntensity: isGasGiant ? 2.4 : 1.85,
    });

    const instanced = new THREE.InstancedMesh(this.shardGeo, mat, count);
    instanced.frustumCulled = false;

    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const rot = new Float32Array(count * 3);
    const spin = new Float32Array(count * 3);
    const scales = new Float32Array(count * 3);

    const baseCol = new THREE.Color(target.data.swatchColor);
    const magmaCol = new THREE.Color(isGasGiant ? 0x67e8f9 : 0xff6b2b);
    const darkRock = new THREE.Color(isGasGiant ? target.data.palette[1] : 0x282220);

    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const sinPhi = Math.sqrt(Math.max(0, 1 - u * u));
      const dx = sinPhi * Math.cos(theta);
      const dy = u * 0.72;
      const dz = sinPhi * Math.sin(theta);

      const startR = baseRadius * (isGasGiant ? 0.08 + Math.random() * 0.38 : 0.14 + Math.random() * 0.68);
      pos[i * 3] = dx * startR;
      pos[i * 3 + 1] = dy * startR;
      pos[i * 3 + 2] = dz * startR;

      const speed = baseRadius * (isGasGiant ? 1.9 + Math.random() * 3.8 : 1.35 + Math.random() * 3.15);
      const swirl = (Math.random() - 0.5) * (isGasGiant ? 2.6 : 1.25);
      vel[i * 3] = dx * speed - dz * swirl;
      vel[i * 3 + 1] = dy * speed * 0.72;
      vel[i * 3 + 2] = dz * speed + dx * swirl;

      rot[i * 3] = Math.random() * Math.PI * 2;
      rot[i * 3 + 1] = Math.random() * Math.PI * 2;
      rot[i * 3 + 2] = Math.random() * Math.PI * 2;

      spin[i * 3] = (Math.random() - 0.5) * 4.8;
      spin[i * 3 + 1] = (Math.random() - 0.5) * 4.8;
      spin[i * 3 + 2] = (Math.random() - 0.5) * 4.8;

      const sizeRoll = Math.random();
      const sBase =
        sizeRoll > 0.88
          ? baseRadius * (0.24 + Math.random() * 0.14)
          : sizeRoll > 0.45
            ? baseRadius * (0.1 + Math.random() * 0.11)
            : baseRadius * (0.045 + Math.random() * 0.055);
      const s = isGasGiant ? sBase * 0.52 : sBase;
      scales[i * 3] = s * (0.72 + Math.random() * 0.65);
      scales[i * 3 + 1] = s * (0.58 + Math.random() * 0.55);
      scales[i * 3 + 2] = s * (0.72 + Math.random() * 0.65);

      if (i % 4 === 0 || isGasGiant) {
        _color.copy(magmaCol).lerp(baseCol, isGasGiant ? 0.35 : 0);
      } else if (i % 3 === 0) {
        _color.copy(darkRock).lerp(baseCol, 0.32);
      } else {
        _color.copy(baseCol).lerp(darkRock, 0.34);
      }
      instanced.setColorAt(i, _color);

      _dummy.position.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      _dummy.rotation.set(rot[i * 3], rot[i * 3 + 1], rot[i * 3 + 2]);
      _dummy.scale.set(scales[i * 3], scales[i * 3 + 1], scales[i * 3 + 2]);
      _dummy.updateMatrix();
      instanced.setMatrixAt(i, _dummy.matrix);
    }

    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    target.rootGroup.add(instanced);

    const dustCount = isGasGiant ? 260 : 160;
    const dustPos = new Float32Array(dustCount * 3);
    const dustVel = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const sp = Math.sqrt(Math.max(0, 1 - u * u));
      const dx = sp * Math.cos(th);
      const dy = u * (isGasGiant ? 0.45 : 0.8);
      const dz = sp * Math.sin(th);
      const sr = baseRadius * (0.2 + Math.random() * 0.85);
      dustPos[i * 3] = dx * sr;
      dustPos[i * 3 + 1] = dy * sr;
      dustPos[i * 3 + 2] = dz * sr;
      const dSpd = baseRadius * (isGasGiant ? 1.45 + Math.random() * 2.8 : 0.75 + Math.random() * 1.9);
      const dSwirl = isGasGiant ? baseRadius * (0.8 + Math.random() * 1.1) : 0;
      dustVel[i * 3] = dx * dSpd - dz * dSwirl;
      dustVel[i * 3 + 1] = dy * dSpd;
      dustVel[i * 3 + 2] = dz * dSpd + dx * dSwirl;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      map: this.dustSpriteTex,
      color: new THREE.Color(target.data.swatchColor).lerp(
        new THREE.Color(isGasGiant ? target.data.palette[2] : 0xff9a52),
        isGasGiant ? 0.35 : 0.45
      ),
      size: baseRadius * (isGasGiant ? 1.65 : 0.88),
      sizeAttenuation: true,
      transparent: true,
      opacity: isGasGiant ? 0.85 : 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    dustPoints.frustumCulled = false;
    target.rootGroup.add(dustPoints);

    const vaporMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(isGasGiant ? target.data.palette[0] : (target.data.atmosphereColor ?? '#fb923c')),
      transparent: true,
      opacity: isGasGiant ? 0.56 : 0.34,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const vaporShell = new THREE.Mesh(this.flashSphereGeo, vaporMat);
    vaporShell.scale.setScalar(baseRadius * (isGasGiant ? 1.24 : 1.08));
    target.rootGroup.add(vaporShell);

    this.debrisByPlanet.set(target.data.id, {
      planetId: target.data.id,
      parent: target.rootGroup,
      instanced,
      material: mat,
      dustPoints,
      dustMat,
      dustPos,
      dustVel,
      vaporShell,
      vaporMat,
      count,
      pos,
      vel,
      rot,
      spin,
      scales,
      age: 0,
      baseRadius,
    });
  }

  public clearPlanetDebris(planetId: string): void {
    this.autonomous.clearPlanet(planetId);
    for (let i = this.burrowBeacons.length - 1; i >= 0; i--) {
      if (this.burrowBeacons[i].planetId === planetId) {
        this.pools.burrowBeacons.release(this.burrowBeacons[i]);
        this.burrowBeacons.splice(i, 1);
      }
    }
    const field = this.debrisByPlanet.get(planetId);
    if (field) {
      field.parent.remove(field.instanced, field.dustPoints, field.vaporShell);
      field.material.dispose();
      field.instanced.dispose();
      field.dustPoints.geometry.dispose();
      field.dustMat.dispose();
      field.vaporMat.dispose();
      this.debrisByPlanet.delete(planetId);
    }
    const crack = this.crackHalos.get(planetId);
    if (crack) {
      crack.mesh.parent?.remove(crack.mesh);
      crack.mat.dispose();
      this.crackHalos.delete(planetId);
    }
  }

  public clearAll(): void {
    this.autonomous.clearAll();
    for (let i = 0; i < this.beams.length; i++) this.pools.beams.release(this.beams[i]);
    this.beams.length = 0;

    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      this.pools.projectiles[pr.weaponId].release(pr);
    }
    this.projectiles.length = 0;

    for (let i = 0; i < this.blackHoles.length; i++) {
      this.pools.blackHoles.release(this.blackHoles[i]);
    }
    this.blackHoles.length = 0;

    for (let i = 0; i < this.ejectaBursts.length; i++) {
      this.pools.ejectaBursts.release(this.ejectaBursts[i]);
    }
    this.ejectaBursts.length = 0;

    for (let i = 0; i < this.shockwaves.length; i++) {
      const sw = this.shockwaves[i];
      if (sw.isSphericalSurface) this.pools.sphericalShockwaves.release(sw);
      else this.pools.freeShockwaves.release(sw);
    }
    this.shockwaves.length = 0;

    for (let i = 0; i < this.burrowBeacons.length; i++) {
      this.pools.burrowBeacons.release(this.burrowBeacons[i]);
    }
    this.burrowBeacons.length = 0;

    for (let i = 0; i < this.superlasers.length; i++) {
      this.pools.superlasers.release(this.superlasers[i]);
    }
    this.superlasers.length = 0;

    for (let i = 0; i < this.mushroomDomes.length; i++) {
      this.pools.mushroomDomes.release(this.mushroomDomes[i]);
    }
    this.mushroomDomes.length = 0;

    for (let i = 0; i < this.thermalCones.length; i++) {
      this.pools.thermalCones.release(this.thermalCones[i]);
    }
    this.thermalCones.length = 0;

    for (const id of Array.from(this.debrisByPlanet.keys())) {
      this.clearPlanetDebris(id);
    }
    for (const [, crack] of this.crackHalos) {
      crack.mesh.parent?.remove(crack.mesh);
      crack.mat.dispose();
    }
    this.crackHalos.clear();
  }

  public update(
    deltaSec: number,
    planets: readonly BuiltPlanet[],
    isPlanetIntact: (id: string) => boolean,
    onHitPlanet: PlanetHitCallback,
    onBlackHoleAccelPlanet: (planet: BuiltPlanet, ax: number, ay: number, az: number) => void,
    spaceHooks?: SpaceEnvironmentHooks
  ): void {
    const dt = Math.min(deltaSec, 0.08);
    this.fxElapsed += dt;

    this.gravitySources.length = 0;
    for (let i = 0; i < planets.length; i++) {
      const pl = planets[i];
      if (!isPlanetIntact(pl.data.id)) continue;
      this.gravitySources.push({
        x: pl.rootGroup.position.x,
        y: pl.rootGroup.position.y,
        z: pl.rootGroup.position.z,
        mu: pl.data.radiusVisual * pl.data.radiusVisual * 520,
        minRadius: pl.data.radiusVisual * 1.15,
        maxRange: pl.data.radiusVisual * 14,
      });
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.elapsed += dt;
      const fade = Math.max(0, 1 - b.elapsed / b.duration);
      b.coreMat.opacity = fade * 0.96;
      b.sheathMat.opacity = fade * 0.62;
      if (b.elapsed >= b.duration) {
        this.pools.beams.release(b);
        this.beams.splice(i, 1);
      }
    }

    for (let i = this.thermalCones.length - 1; i >= 0; i--) {
      const tc = this.thermalCones[i];
      tc.elapsed += dt;
      const t = Math.min(1, tc.elapsed / tc.duration);
      tc.mat.opacity = (1 - t) * 0.26;
      if (t >= 1) {
        this.pools.thermalCones.release(tc);
        this.thermalCones.splice(i, 1);
      }
    }

    for (let i = this.superlasers.length - 1; i >= 0; i--) {
      const sl = this.superlasers[i];
      sl.elapsed += dt;
      const t = Math.min(1, sl.elapsed / sl.duration);
      const target = sl.targetPlanetId
        ? planets.find((p) => p.data.id === sl.targetPlanetId)
        : undefined;
      if (target && isPlanetIntact(target.data.id)) {
        _dir.subVectors(target.rootGroup.position, sl.focalPoint).normalize();
        sl.endPoint.copy(target.rootGroup.position).addScaledVector(_dir, -target.data.radiusVisual);
      }
      this.alignSuperlaser(sl, t);
      const fade = t < 0.72 ? 1 : Math.max(0, (1 - t) / 0.28);
      sl.coreMat.opacity = fade * 0.96;
      sl.tribMat.opacity = fade * 0.8;

      if (!sl.damageApplied && t >= 0.45) {
        sl.damageApplied = true;
        _dir.subVectors(sl.endPoint, sl.focalPoint).normalize();
        if (target && isPlanetIntact(target.data.id)) {
          this.spawnShockwaveAt(
            sl.endPoint,
            target.data.radiusVisual * 0.85,
            '#84CC16',
            1.35,
            target.rootGroup.position,
            target.data.radiusVisual
          );
          _impulseVec.copy(_dir).multiplyScalar(45);
          onHitPlanet(target, 'death-beam', sl.damage, sl.accentHex, _impulseVec, sl.endPoint, _dir);
          spaceHooks?.onSpaceDetonation(
            sl.endPoint,
            target.data.radiusVisual * 2.4,
            sl.damage * 0.55,
            sl.accentHex,
            'death-beam'
          );
        } else {
          this.spawnShockwaveAt(sl.endPoint, 95, '#84CC16', 1.35);
          spaceHooks?.onRayHitSpace(
            'death-beam',
            sl.focalPoint,
            _dir,
            sl.focalPoint.distanceTo(sl.endPoint) + 55,
            sl.damage,
            sl.accentHex
          );
          spaceHooks?.onSpaceDetonation(sl.endPoint, 210, sl.damage * 0.85, sl.accentHex, 'death-beam');
        }
      }
      if (t >= 1) {
        this.pools.superlasers.release(sl);
        this.superlasers.splice(i, 1);
      }
    }

    for (let i = this.burrowBeacons.length - 1; i >= 0; i--) {
      const b = this.burrowBeacons[i];
      b.elapsed += dt;
      const target = planets.find((p) => p.data.id === b.planetId);
      if (!target || !isPlanetIntact(b.planetId)) {
        this.pools.burrowBeacons.release(b);
        this.burrowBeacons.splice(i, 1);
        continue;
      }
      target.surfaceMesh.updateMatrixWorld(true);
      _worldPos
        .copy(b.localDir)
        .multiplyScalar(target.data.radiusVisual * 1.02)
        .applyMatrix4(target.surfaceMesh.matrixWorld);
      b.mesh.position.copy(_worldPos);
      _normal.subVectors(_worldPos, target.rootGroup.position).normalize();
      b.mesh.quaternion.setFromUnitVectors(_up, _normal);
      b.ringMesh.rotation.z += dt * 7;
      b.ringMesh.rotation.x += dt * 5;
      const pulse = 1 + Math.sin(b.elapsed * 22) * 0.22;
      b.mesh.scale.setScalar(Math.max(1.2, target.data.radiusVisual * 0.062) * pulse);

      const pulseThreshold = (b.nextPulseIdx + 1) * (b.duration / 4);
      if (b.nextPulseIdx < 3 && b.elapsed >= pulseThreshold) {
        b.nextPulseIdx++;
        playWeaponSfx('nova-burrow-tick');
        this.spawnShockwaveAt(
          _worldPos,
          target.data.radiusVisual * 0.55,
          '#F43F5E',
          0.95 + b.nextPulseIdx * 0.18,
          target.rootGroup.position,
          target.data.radiusVisual
        );
        if (target.surfaceUniforms) {
          target.surfaceUniforms.uCrackLevel.value = Math.min(
            1,
            Math.max(target.surfaceUniforms.uCrackLevel.value, 0.35 + b.nextPulseIdx * 0.22)
          );
        }
      }

      if (b.elapsed >= b.duration) {
        this.spawnShockwaveAt(_worldPos, target.data.radiusVisual * 1.45, '#F43F5E', 1.7);
        this.spawnShockwaveAt(_worldPos, target.data.radiusVisual * 1.05, '#FDE047', 2.0);
        _dir.subVectors(target.rootGroup.position, _worldPos).normalize();
        for (let j = 0; j < planets.length; j++) {
          const pl = planets[j];
          if (!isPlanetIntact(pl.data.id)) continue;
          const d = _worldPos.distanceTo(pl.rootGroup.position);
          const effR = 420 + pl.data.radiusVisual;
          if (d <= effR) {
            const falloff = pl === target ? 1 : Math.max(0.35, 1 - d / effR);
            _impactPos.copy(pl.rootGroup.position).sub(_worldPos);
            if (_impactPos.lengthSq() < 0.01) _impactPos.copy(_dir);
            else _impactPos.normalize();
            _impulseVec.copy(_impactPos).multiplyScalar(92 * falloff);
            onHitPlanet(
              pl,
              'nova-bomb',
              b.damage * falloff,
              b.accentHex,
              _impulseVec,
              _worldPos,
              _dir,
              { bypassShield: pl === target }
            );
          }
        }
        spaceHooks?.onSpaceDetonation(_worldPos, 460, b.damage, b.accentHex, 'nova-bomb');
        this.pools.burrowBeacons.release(b);
        this.burrowBeacons.splice(i, 1);
      }
    }

    for (let i = this.mushroomDomes.length - 1; i >= 0; i--) {
      const md = this.mushroomDomes[i];
      md.elapsed += dt;
      const t = Math.min(1, md.elapsed / md.duration);
      const rise = 1 - Math.pow(1 - t, 3);
      const scale = md.baseScale * (0.28 + rise * 1.15);
      md.group.scale.setScalar(scale);
      md.capMesh.position.y = 1.15 + rise * 0.35;
      const fade = t < 0.25 ? 1 : Math.max(0, (1 - t) / 0.75);
      md.capMat.opacity = fade * 0.92;
      md.stemMat.opacity = fade * 0.75;
      if (t >= 1) {
        this.pools.mushroomDomes.release(md);
        this.mushroomDomes.splice(i, 1);
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.age += dt;
      if (pr.teleportedCooldown > 0) pr.teleportedCooldown -= dt;

      if (pr.weaponId === 'mirv-carrier' && pr.mirvSplitTimer > 0) {
        pr.mirvSplitTimer -= dt;
        if (pr.mirvSplitTimer <= 0) {
          this.splitMirvCarrier(pr);
          this.pools.projectiles[pr.weaponId].release(pr);
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      if (pr.homingSpeed && pr.age > 0.08) {
        let bestTarget: BuiltPlanet | null = null;
        let bestScore = Infinity;
        _dir.copy(pr.vel).normalize();
        for (let j = 0; j < planets.length; j++) {
          const pl = planets[j];
          if (!isPlanetIntact(pl.data.id)) continue;
          _toPlanet.subVectors(pl.rootGroup.position, pr.pos);
          const dist = _toPlanet.length();
          if (dist < 0.5 || dist > 620) continue;
          const align = _toPlanet.dot(_dir) / dist;
          if (align < -0.15) continue;
          const score = dist * (1.45 - align);
          if (score < bestScore) {
            bestScore = score;
            bestTarget = pl;
          }
        }
        if (bestTarget) {
          _toPlanet.subVectors(bestTarget.rootGroup.position, pr.pos).normalize();
          _curDir.copy(pr.vel).normalize();
          _curDir.lerp(_toPlanet, Math.min(1, dt * 7.2)).normalize();
          pr.vel.copy(_curDir).multiplyScalar(pr.homingSpeed);
          pr.mesh.quaternion.setFromUnitVectors(_up, _curDir);
        }
      }

      if (pr.gravityCurved && this.gravitySources.length > 0) {
        stepGravityBody(pr.pos, pr.vel, dt, this.gravitySources);
        _velDir.copy(pr.vel).normalize();
        pr.mesh.quaternion.setFromUnitVectors(_up, _velDir);
      } else {
        pr.pos.addScaledVector(pr.vel, dt);
      }

      if (pr.teleportedCooldown <= 0 && this.autonomous.tryTeleportProjectile(pr.pos, pr.vel)) {
        pr.teleportedCooldown = 0.25;
        _velDir.copy(pr.vel).normalize();
        pr.mesh.quaternion.setFromUnitVectors(_up, _velDir);
      }

      pr.mesh.position.copy(pr.pos);

      if (pr.weaponId === 'nova-bomb') {
        pr.mesh.rotateY(dt * 9.5);
      } else if (pr.innerMesh && (pr.weaponId === 'meteor-barrage' || pr.weaponId === 'moon-throw')) {
        pr.innerMesh.rotation.x += dt * 3.8;
        pr.innerMesh.rotation.y += dt * 4.6;
      }

      let hitPlanet: BuiltPlanet | null = null;
      for (let j = 0; j < planets.length; j++) {
        const pl = planets[j];
        if (!isPlanetIntact(pl.data.id)) continue;
        if (pr.piercing && pr.hitIds.has(pl.data.id)) continue;
        const shieldPad = this.autonomous.hasActiveShield(pl.data.id) ? pl.data.radiusVisual * 0.14 : 0;
        const r =
          pl.data.radiusVisual * (pl.data.shapeVariant === 'phallic' ? 1.45 : 1.03) +
          pr.hitRadius +
          shieldPad;
        if (pr.pos.distanceToSquared(pl.rootGroup.position) <= r * r) {
          hitPlanet = pl;
          break;
        }
      }

      const hitWeaponTag: OrbitalWeaponId =
        pr.weaponId === 'mirv-carrier' ? 'mirv-nukes' : pr.weaponId;
      const hitSpaceSolid =
        !hitPlanet &&
        Boolean(
          spaceHooks?.onProjectileStepSpace(
            pr.pos,
            pr.vel,
            pr.hitRadius,
            hitWeaponTag,
            pr.damage,
            pr.accentHex,
            pr.piercing
          )
        );

      const expired = pr.age >= pr.maxAge;
      if (hitPlanet || hitSpaceSolid || (expired && pr.weaponId === 'nova-bomb')) {
        _velDir.copy(pr.vel).normalize();
        if (pr.weaponId === 'nova-bomb' && hitPlanet) {
          if (this.autonomous.hasActiveShield(hitPlanet.data.id)) {
            _impulseVec.copy(_velDir).multiplyScalar(pr.impulseStrength);
            onHitPlanet(
              hitPlanet,
              'nova-bomb',
              pr.damage * 0.65,
              pr.accentHex,
              _impulseVec,
              pr.pos,
              _velDir
            );
          } else {
            this.embedCoreBurrower(hitPlanet, pr.pos, pr.damage, pr.accentHex);
          }
        } else if (pr.splashRadius > 0) {
          this.spawnShockwaveAt(pr.pos, pr.splashRadius * 0.34, pr.accentHex, 1.45);
          spaceHooks?.onSpaceDetonation(pr.pos, pr.splashRadius, pr.damage, pr.accentHex, hitWeaponTag);
          for (let j = 0; j < planets.length; j++) {
            const pl = planets[j];
            if (!isPlanetIntact(pl.data.id)) continue;
            const d = pr.pos.distanceTo(pl.rootGroup.position);
            const effR = pr.splashRadius + pl.data.radiusVisual;
            if (d <= effR) {
              const falloff = pl === hitPlanet ? 1 : Math.max(0.35, 1 - d / effR);
              _impactPos.copy(pl.rootGroup.position).sub(pr.pos);
              if (_impactPos.lengthSq() < 0.01) _impactPos.copy(_velDir);
              else _impactPos.normalize();
              _impulseVec.copy(_impactPos).multiplyScalar(pr.impulseStrength * falloff);
              onHitPlanet(
                pl,
                hitWeaponTag,
                pr.damage * falloff,
                pr.accentHex,
                _impulseVec,
                pr.pos,
                _velDir
              );
            }
          }
        } else if (hitPlanet) {
          this.spawnShockwaveAt(
            pr.pos,
            hitPlanet.data.radiusVisual * (hitWeaponTag === 'moon-throw' ? 0.95 : 0.48),
            pr.accentHex,
            hitWeaponTag === 'moon-throw' ? 1.45 : 0.82,
            hitPlanet.rootGroup.position,
            hitPlanet.data.radiusVisual
          );
          if (hitWeaponTag === 'mirv-nukes') {
            _normal.subVectors(pr.pos, hitPlanet.rootGroup.position).normalize();
            this.spawnMushroomDome(pr.pos, _normal, hitPlanet.data.radiusVisual * 0.34);
            spaceHooks?.onSpaceDetonation(
              pr.pos,
              hitPlanet.data.radiusVisual * 1.4,
              pr.damage * 0.5,
              pr.accentHex,
              'mirv-nukes'
            );
          } else if (hitWeaponTag === 'moon-throw') {
            spaceHooks?.onSpaceDetonation(
              pr.pos,
              hitPlanet.data.radiusVisual * 2.1,
              pr.damage * 0.6,
              pr.accentHex,
              'moon-throw'
            );
          }
          _impulseVec.copy(_velDir).multiplyScalar(pr.impulseStrength);
          onHitPlanet(
            hitPlanet,
            hitWeaponTag,
            pr.damage,
            pr.accentHex,
            _impulseVec,
            pr.pos,
            _velDir,
            { railgunCharge: pr.railgunCharge }
          );
          if (pr.piercing) {
            pr.hitIds.add(hitPlanet.data.id);
            continue;
          }
        } else if (hitSpaceSolid) {
          this.spawnShockwaveAt(pr.pos, pr.hitRadius * 2.6, pr.accentHex, 0.95);
          spaceHooks?.onSpaceDetonation(pr.pos, pr.hitRadius * 5.2, pr.damage * 0.45, pr.accentHex, hitWeaponTag);
        }

        this.pools.projectiles[pr.weaponId].release(pr);
        this.projectiles.splice(i, 1);
      } else if (expired) {
        this.pools.projectiles[pr.weaponId].release(pr);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.ejectaBursts.length - 1; i >= 0; i--) {
      const ej = this.ejectaBursts[i];
      ej.age += dt;
      const t = Math.min(1, ej.age / ej.duration);
      ej.material.opacity = Math.max(0, (1 - t) * 0.95);

      const drag = Math.exp(-1.35 * dt);
      for (let k = 0; k < ej.count; k++) {
        const k3 = k * 3;
        ej.vel[k3] *= drag;
        ej.vel[k3 + 1] *= drag;
        ej.vel[k3 + 2] *= drag;
        ej.pos[k3] += ej.vel[k3] * dt;
        ej.pos[k3 + 1] += ej.vel[k3 + 1] * dt;
        ej.pos[k3 + 2] += ej.vel[k3 + 2] * dt;

        _dummy.position.set(ej.pos[k3], ej.pos[k3 + 1], ej.pos[k3 + 2]);
        _dummy.rotation.set(ej.age * 5 + k, ej.age * 4 + k, ej.age * 3);
        _dummy.scale.setScalar(ej.scales[k] * (1 - t * 0.65));
        _dummy.updateMatrix();
        ej.instanced.setMatrixAt(k, _dummy.matrix);
      }
      ej.instanced.instanceMatrix.needsUpdate = true;

      if (t >= 1) {
        this.pools.ejectaBursts.release(ej);
        this.ejectaBursts.splice(i, 1);
      }
    }

    for (let i = this.blackHoles.length - 1; i >= 0; i--) {
      const bh = this.blackHoles[i];
      bh.age += dt;
      bh.pos.addScaledVector(bh.vel, dt);
      bh.vel.multiplyScalar(Math.exp(-1.5 * dt));
      bh.mesh.position.copy(bh.pos);

      const t = Math.min(1, bh.age / bh.duration);
      const scaleEnv =
        t < 0.14 ? t / 0.14 : t > 0.85 ? Math.max(0.05, (1 - t) / 0.15) : 1.0;
      const pulse = 1 + Math.sin(bh.age * 9) * 0.08;
      bh.mesh.scale.setScalar(4.8 * scaleEnv * pulse);
      bh.ringMesh.rotation.z += dt * 7.5;
      bh.outerRingMesh.rotation.z -= dt * 4.8;
      bh.lensingMat.uniforms.uTime.value = this.fxElapsed;
      bh.lensingMat.uniforms.uIntensity.value = scaleEnv;

      spaceHooks?.onBlackHolePullSpace(bh.pos, bh.pullRange, bh.eventHorizon, bh.dps, dt);

      let closestPlanet: BuiltPlanet | null = null;
      let closestDist = bh.pullRange;

      for (let j = 0; j < planets.length; j++) {
        const pl = planets[j];
        if (!isPlanetIntact(pl.data.id)) continue;
        const pPos = pl.rootGroup.position;
        const pull = computeBlackHolePull(
          pPos.x,
          pPos.y,
          pPos.z,
          bh.pos.x,
          bh.pos.y,
          bh.pos.z,
          bh.pullStrength,
          bh.eventHorizon + pl.data.radiusVisual * 0.85,
          bh.pullRange
        );
        if (pull.dist < closestDist) {
          closestDist = pull.dist;
          closestPlanet = pl;
        }
        if (pull.ax !== 0 || pull.ay !== 0 || pull.az !== 0) {
          onBlackHoleAccelPlanet(pl, pull.ax, pull.ay, pull.az);
        }
        _dir.subVectors(pPos, bh.pos).normalize();
        const weaponTag: OrbitalWeaponId = 'black-hole';
        const colHex = '#A855F7';
        if (pull.insideEventHorizon) {
          _impulseVec.set(pull.ax * 0.08, pull.ay * 0.08, pull.az * 0.08);
          onHitPlanet(pl, weaponTag, bh.dps * dt * 3.8, colHex, _impulseVec, bh.pos, _dir);
        } else if (pull.dist < bh.pullRange * 0.45) {
          onHitPlanet(pl, weaponTag, bh.dps * dt * 0.85, colHex, _zeroVec, bh.pos, _dir);
        }
      }

      if (closestPlanet && closestDist < bh.pullRange * 0.85) {
        bh.tidalPoints.visible = true;
        const pPos = closestPlanet.rootGroup.position;
        _subDir.subVectors(bh.pos, pPos).normalize();
        _right.crossVectors(_subDir, _up);
        if (_right.lengthSq() < 0.001) _right.set(1, 0, 0);
        _right.normalize();
        _orthoUp.crossVectors(_right, _subDir).normalize();
        const attr = bh.tidalPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k < TIDAL_STREAM_COUNT; k++) {
          bh.tidalPhase[k] = (bh.tidalPhase[k] + dt * (0.45 + (k % 5) * 0.08)) % 1;
          const u = bh.tidalPhase[k];
          const spiralR = (1 - u) * closestPlanet.data.radiusVisual * 0.42 + u * 12;
          const ang = u * Math.PI * 5 + k * 0.7;
          const lx = pPos.x + (bh.pos.x - pPos.x) * u;
          const ly = pPos.y + (bh.pos.y - pPos.y) * u;
          const lz = pPos.z + (bh.pos.z - pPos.z) * u;
          bh.tidalPos[k * 3] =
            lx + (_right.x * Math.cos(ang) + _orthoUp.x * Math.sin(ang)) * spiralR;
          bh.tidalPos[k * 3 + 1] =
            ly + (_right.y * Math.cos(ang) + _orthoUp.y * Math.sin(ang)) * spiralR;
          bh.tidalPos[k * 3 + 2] =
            lz + (_right.z * Math.cos(ang) + _orthoUp.z * Math.sin(ang)) * spiralR;
        }
        attr.needsUpdate = true;
      } else {
        bh.tidalPoints.visible = false;
      }

      if (bh.age >= bh.duration) {
        this.spawnShockwaveAt(bh.pos, 12.0, '#A855F7', 1.5);
        this.spawnShockwaveAt(bh.pos, 7.0, '#F5F3FF', 1.9);
        spaceHooks?.onSpaceDetonation(bh.pos, 260, 140, '#A855F7', 'black-hole');
        this.pools.blackHoles.release(bh);
        this.blackHoles.splice(i, 1);
      }
    }

    this.autonomous.update(
      dt,
      planets,
      isPlanetIntact,
      (planet, weaponId, damage, accentHex, impactPos, impactDir) => {
        onHitPlanet(planet, weaponId, damage, accentHex, _zeroVec, impactPos, impactDir);
      },
      this.spawnCustomBeam
    );

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.elapsed += dt;
      const t = Math.min(1, sw.elapsed / sw.duration);
      const easeOut = 1 - Math.pow(1 - t, 3);
      if (sw.isSphericalSurface) {
        sw.mat.uniforms.uProgress.value = easeOut;
        sw.mat.uniforms.uOpacity.value = Math.max(0, (1 - t) * 0.94);
      } else {
        sw.mesh.position.copy(sw.pos);
        sw.mesh.scale.setScalar(sw.startRadius + (sw.maxRadius - sw.startRadius) * easeOut);
        sw.mat.uniforms.uOpacity.value = Math.max(0, (1 - t) * 0.88);
      }

      sw.flashMesh.position.copy(sw.pos);
      const flashT = Math.min(1, sw.elapsed / (sw.duration * 0.34));
      sw.flashMesh.scale.setScalar(sw.startRadius * (0.9 + flashT * 1.45));
      sw.flashMat.opacity = Math.max(0, (1 - flashT) * 0.72);

      if (t >= 1) {
        if (sw.isSphericalSurface) this.pools.sphericalShockwaves.release(sw);
        else this.pools.freeShockwaves.release(sw);
        this.shockwaves.splice(i, 1);
      }
    }

    for (const field of this.debrisByPlanet.values()) {
      field.age += dt;
      const heat = Math.exp(-field.age * 0.45);
      field.material.emissiveIntensity = Math.max(0.05, 1.85 * heat);
      field.material.emissive.setRGB(
        1.0 * Math.max(0.25, heat),
        0.38 * heat * heat,
        0.08 * heat * heat * heat
      );

      const dustDrag = Math.exp(-0.55 * dt);
      const dPos = field.dustPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < field.dustVel.length; i += 3) {
        field.dustVel[i] *= dustDrag;
        field.dustVel[i + 1] *= dustDrag;
        field.dustVel[i + 2] *= dustDrag;
        field.dustPos[i] += field.dustVel[i] * dt;
        field.dustPos[i + 1] += field.dustVel[i + 1] * dt;
        field.dustPos[i + 2] += field.dustVel[i + 2] * dt;
      }
      dPos.needsUpdate = true;
      field.dustMat.opacity = Math.max(0, 0.72 * Math.exp(-field.age * 0.28));
      const vaporGrow = 1.08 + field.age * 0.68;
      field.vaporShell.scale.setScalar(field.baseRadius * vaporGrow);
      field.vaporMat.opacity = Math.max(0, 0.34 * Math.exp(-field.age * 0.72));
      field.vaporShell.visible = field.vaporMat.opacity > 0.006;

      const drag = Math.exp(-0.92 * dt);
      const swirlOmega = 0.24 * dt;
      const cosS = Math.cos(swirlOmega);
      const sinS = Math.sin(swirlOmega);
      const parentPos = field.parent.position;

      for (let i = 0; i < field.count; i++) {
        const i3 = i * 3;
        field.vel[i3] *= drag;
        field.vel[i3 + 1] *= drag;
        field.vel[i3 + 2] *= drag;

        _worldShard.set(
          parentPos.x + field.pos[i3],
          parentPos.y + field.pos[i3 + 1],
          parentPos.z + field.pos[i3 + 2]
        );
        if (this.blackHoles.length > 0) {
          for (let b = 0; b < this.blackHoles.length; b++) {
            const bh = this.blackHoles[b];
            const sign = bh.isWhiteHole ? -1 : 1;
            const pull = computeBlackHolePull(
              _worldShard.x,
              _worldShard.y,
              _worldShard.z,
              bh.pos.x,
              bh.pos.y,
              bh.pos.z,
              bh.pullStrength * 1.6,
              bh.eventHorizon,
              bh.pullRange * 1.2
            );
            field.vel[i3] += pull.ax * sign * dt;
            field.vel[i3 + 1] += pull.ay * sign * dt;
            field.vel[i3 + 2] += pull.az * sign * dt;
          }
        }

        _worldShardVel.set(field.vel[i3], field.vel[i3 + 1], field.vel[i3 + 2]);
        if (this.autonomous.tryTeleportProjectile(_worldShard, _worldShardVel)) {
          field.pos[i3] = _worldShard.x - parentPos.x;
          field.pos[i3 + 1] = _worldShard.y - parentPos.y;
          field.pos[i3 + 2] = _worldShard.z - parentPos.z;
          field.vel[i3] = _worldShardVel.x;
          field.vel[i3 + 1] = _worldShardVel.y;
          field.vel[i3 + 2] = _worldShardVel.z;
        }

        let px = field.pos[i3] + field.vel[i3] * dt;
        const py = field.pos[i3 + 1] + field.vel[i3 + 1] * dt;
        let pz = field.pos[i3 + 2] + field.vel[i3 + 2] * dt;

        const rx = px * cosS - pz * sinS;
        const rz = px * sinS + pz * cosS;
        px = rx;
        pz = rz;

        field.pos[i3] = px;
        field.pos[i3 + 1] = py;
        field.pos[i3 + 2] = pz;

        field.rot[i3] += field.spin[i3] * dt;
        field.rot[i3 + 1] += field.spin[i3 + 1] * dt;
        field.rot[i3 + 2] += field.spin[i3 + 2] * dt;

        _dummy.position.set(px, py, pz);
        _dummy.rotation.set(field.rot[i3], field.rot[i3 + 1], field.rot[i3 + 2]);
        _dummy.scale.set(field.scales[i3], field.scales[i3 + 1], field.scales[i3 + 2]);
        _dummy.updateMatrix();
        field.instanced.setMatrixAt(i, _dummy.matrix);
      }
      field.instanced.instanceMatrix.needsUpdate = true;
    }
  }

  private alignBeam(shot: PooledOrbitalBeam): void {
    _dir.subVectors(shot.endPoint, shot.origin);
    const len = Math.max(0.1, _dir.length());
    _mid.addVectors(shot.origin, shot.endPoint).multiplyScalar(0.5);
    shot.mesh.position.copy(_mid);
    _dir.divideScalar(len);
    _quat.setFromUnitVectors(_up, _dir);
    shot.mesh.quaternion.copy(_quat);
    shot.mesh.scale.set(1, len, 1);
  }

  public dispose(): void {
    this.clearAll();
    this.autonomous.dispose();
    this.pools.dispose();
    this.beamCoreGeo.dispose();
    this.beamSheathGeo.dispose();
    this.boltGeo.dispose();
    this.slugGeo.dispose();
    this.meteorGeo.dispose();
    this.warheadCoreGeo.dispose();
    this.warheadRingGeo.dispose();
    this.vortexCoreGeo.dispose();
    this.vortexRingGeo.dispose();
    this.vortexOuterGeo.dispose();
    this.shockSphereGeo.dispose();
    this.flashSphereGeo.dispose();
    this.shardGeo.dispose();
    this.dustSpriteTex.dispose();
    this.fallbackCoreGlowGeo.dispose();
    this.missileGeo.dispose();
  }
}
