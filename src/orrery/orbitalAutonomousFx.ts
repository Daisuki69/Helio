import * as THREE from 'three';
import type { BuiltPlanet } from './builders';
import type { OrbitalWeaponId } from './orbitalWeaponCatalog';
import {
  applyShieldHit,
  computeLeviathanPose,
  computeWormholeTeleport,
  createGreyGooState,
  createPlanetaryShieldState,
  stepGreyGooInfection,
  type GreyGooState,
  type PlanetaryShieldState,
} from './orbitalWeaponMechanics';
import {
  createPlanetaryShieldMaterial,
  createWormholePortalMaterial,
} from './shaders';
import type { createSharedOrbitalModelKit } from './orbitalWeaponModels';
import { playWeaponSfx } from './sfx';
import type {
  SurfaceSkyLeviathanSnapshot,
  SurfaceSkyPortalSnapshot,
  SurfaceSkyShipSnapshot,
  SurfaceSkyStormSnapshot,
} from './surfaceOrbitalSync';

export interface AutonomousHitCallback {
  (
    planet: BuiltPlanet,
    weaponId: OrbitalWeaponId,
    damage: number,
    accentHex: string,
    impactPos: THREE.Vector3,
    impactDir: THREE.Vector3
  ): void;
}

export interface AutonomousBeamCallback {
  (origin: THREE.Vector3, endPoint: THREE.Vector3, coreHex: number, sheathHex: number): void;
}

interface ActiveDreadnought {
  group: THREE.Group;
  planetId: string;
  angle: number;
  inclination: number;
  orbitRadius: number;
  age: number;
  duration: number;
  fireCooldown: number;
}

interface ActiveUfoArmada {
  saucers: THREE.Group[];
  planetId: string;
  baseAngles: number[];
  inclinations: number[];
  speeds: number[];
  age: number;
  duration: number;
  fireCooldown: number;
}

interface ActiveLeviathan {
  segments: THREE.Group[];
  planetId: string;
  axis: THREE.Vector3;
  perp: THREE.Vector3;
  phase: number;
  wasInside: boolean;
  age: number;
  duration: number;
}

interface ActiveLightningStorm {
  cloudGroup: THREE.Group;
  boltLine: THREE.Line;
  boltPositions: Float32Array;
  planetId: string;
  localDir: THREE.Vector3;
  age: number;
  duration: number;
  strikeCooldown: number;
  boltVisibleTimer: number;
}

interface ActiveShieldVisual {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  state: PlanetaryShieldState;
  parent: THREE.Object3D;
}

interface ActiveWormholePortal {
  mesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  radius: number;
  pulse: number;
}

const _up = new THREE.Vector3(0, 1, 0);
const _fwdZ = new THREE.Vector3(0, 0, 1);
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _tmpC = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _invMat = new THREE.Matrix4();

export class OrbitalAutonomousSystem {
  private scene: THREE.Scene;
  private models: ReturnType<typeof createSharedOrbitalModelKit>;
  private dreadnoughts: ActiveDreadnought[] = [];
  private armadas: ActiveUfoArmada[] = [];
  private leviathans: ActiveLeviathan[] = [];
  private storms: ActiveLightningStorm[] = [];
  private shields = new Map<string, ActiveShieldVisual>();
  private greyGoos = new Map<string, GreyGooState>();
  private entryPortal: ActiveWormholePortal | null = null;
  private exitPortal: ActiveWormholePortal | null = null;
  private nextPortalSlot: 'entry' | 'exit' = 'entry';
  private elapsed = 0;

  private stormPuffGeo = new THREE.IcosahedronGeometry(1, 1);
  private stormCloudMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55,
    roughness: 0.9,
    transparent: true,
    opacity: 0.84,
  });
  private lightningMat = new THREE.LineBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
  });

  private shieldGeo = new THREE.SphereGeometry(1, 32, 24);
  private portalDiscGeo = new THREE.CircleGeometry(1, 36);
  private portalRingGeo = new THREE.TorusGeometry(1.02, 0.08, 10, 36);
  private entryRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private exitRingMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  constructor(scene: THREE.Scene, models: ReturnType<typeof createSharedOrbitalModelKit>) {
    this.scene = scene;
    this.models = models;
  }

  public spawnInvasionArmada(target: BuiltPlanet): void {
    this.spawnDreadnought(target);
    this.spawnSaucerArmada(target);
  }

  private spawnDreadnought(target: BuiltPlanet): void {
    if (this.dreadnoughts.length >= 2) {
      const old = this.dreadnoughts.shift()!;
      this.scene.remove(old.group);
    }
    const group = this.models.buildDreadnoughtShip();
    const scale = Math.max(0.95, target.data.radiusVisual / 26);
    group.scale.setScalar(scale);
    this.scene.add(group);

    this.dreadnoughts.push({
      group,
      planetId: target.data.id,
      angle: Math.random() * Math.PI * 2,
      inclination: 0.42 + Math.random() * 0.34,
      orbitRadius: target.data.radiusVisual * 1.62,
      age: 0,
      duration: 14.5,
      fireCooldown: 0.28,
    });
  }

  private spawnSaucerArmada(target: BuiltPlanet): void {
    if (this.armadas.length >= 2) {
      const old = this.armadas.shift()!;
      for (const s of old.saucers) this.scene.remove(s);
    }
    const count = 4;
    const saucers: THREE.Group[] = [];
    const baseAngles: number[] = [];
    const inclinations: number[] = [];
    const speeds: number[] = [];
    const scale = Math.max(0.62, target.data.radiusVisual / 38);
    for (let i = 0; i < count; i++) {
      const g = this.models.buildUfoSaucer();
      g.scale.setScalar(scale);
      this.scene.add(g);
      saucers.push(g);
      baseAngles.push((i / count) * Math.PI * 2);
      inclinations.push(((i % 3) - 1) * 0.55 + (Math.random() - 0.5) * 0.25);
      speeds.push(1.55 + Math.random() * 0.85);
    }
    this.armadas.push({
      saucers,
      planetId: target.data.id,
      baseAngles,
      inclinations,
      speeds,
      age: 0,
      duration: 12.5,
      fireCooldown: 0.22,
    });
  }

  public spawnSpaceWorm(target: BuiltPlanet, impactDir: THREE.Vector3): void {
    if (this.leviathans.length >= 2) {
      const old = this.leviathans.shift()!;
      for (const seg of old.segments) this.scene.remove(seg);
    }
    const segCount = 14;
    const segments: THREE.Group[] = [];
    const baseR = Math.max(2.6, target.data.radiusVisual * 0.125);
    for (let i = 0; i < segCount; i++) {
      const t = i / (segCount - 1);
      const seg =
        i === 0
          ? this.models.buildLeviathanHead()
          : this.models.buildLeviathanSegment(i === segCount - 1);
      const rad = baseR * (i === 0 ? 1.24 : Math.max(0.36, 1.06 - t * 0.68));
      seg.scale.setScalar(rad);
      this.scene.add(seg);
      segments.push(seg);
    }
    const axis = impactDir.clone().normalize();
    const perp = new THREE.Vector3().crossVectors(axis, _up);
    if (perp.lengthSq() < 0.01) perp.set(1, 0, 0);
    perp.normalize();
    this.leviathans.push({
      segments,
      planetId: target.data.id,
      axis,
      perp,
      phase: -Math.PI * 0.5,
      wasInside: false,
      age: 0,
      duration: 12.0,
    });
  }

  public spawnLightningStorm(target: BuiltPlanet, worldHitPos: THREE.Vector3): void {
    if (this.storms.length >= 3) {
      const old = this.storms.shift()!;
      this.disposeStorm(old);
    }
    const cloudGroup = new THREE.Group();
    const r = target.data.radiusVisual;
    for (let i = 0; i < 5; i++) {
      const puff = new THREE.Mesh(this.stormPuffGeo, this.stormCloudMat);
      const ang = (i / 5) * Math.PI * 2;
      const rad = i === 0 ? r * 0.16 : r * 0.12;
      puff.scale.set(rad * 1.4, rad * 0.62, rad * 1.4);
      if (i > 0) {
        puff.position.set(Math.cos(ang) * r * 0.14, 0, Math.sin(ang) * r * 0.14);
      }
      cloudGroup.add(puff);
    }
    this.scene.add(cloudGroup);

    const boltPositions = new Float32Array(7 * 3);
    const boltGeo = new THREE.BufferGeometry();
    boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPositions, 3));
    const boltLine = new THREE.Line(boltGeo, this.lightningMat);
    boltLine.frustumCulled = false;
    boltLine.visible = false;
    this.scene.add(boltLine);

    const localDir = worldHitPos.clone().sub(target.rootGroup.position).normalize();
    this.storms.push({
      cloudGroup,
      boltLine,
      boltPositions,
      planetId: target.data.id,
      localDir,
      age: 0,
      duration: 10.0,
      strikeCooldown: 0.12,
      boltVisibleTimer: 0,
    });
  }

  public applyOrRefreshShield(target: BuiltPlanet): void {
    const existing = this.shields.get(target.data.id);
    if (existing) {
      existing.state.hp = existing.state.maxHp;
      existing.state.active = true;
      existing.state.ripple = 0.65;
      existing.mesh.visible = true;
      existing.mat.uniforms.uHealthRatio.value = 1;
      existing.mat.uniforms.uImpactRipple.value = 0.65;
      return;
    }
    const mat = createPlanetaryShieldMaterial();
    const mesh = new THREE.Mesh(this.shieldGeo, mat);
    const r = target.data.radiusVisual * (target.data.shapeVariant === 'phallic' ? 1.56 : 1.15);
    mesh.scale.setScalar(r);
    mesh.renderOrder = 5;
    target.rootGroup.add(mesh);
    this.shields.set(target.data.id, {
      mesh,
      mat,
      state: createPlanetaryShieldState(260),
      parent: target.rootGroup,
    });
  }

  public interceptWithShield(
    target: BuiltPlanet,
    damage: number,
    impactPos: THREE.Vector3
  ): { absorbed: boolean; broke: boolean; overflowDamage: number } {
    const shield = this.shields.get(target.data.id);
    if (!shield || !shield.state.active) {
      return { absorbed: false, broke: false, overflowDamage: damage };
    }
    _tmpA.subVectors(impactPos, target.rootGroup.position);
    if (_tmpA.lengthSq() < 1e-4) _tmpA.set(0, 1, 0);
    _tmpA.normalize();
    shield.mat.uniforms.uImpactDir.value.copy(_tmpA);

    const res = applyShieldHit(shield.state, damage);
    shield.mat.uniforms.uImpactRipple.value = 1;
    shield.mat.uniforms.uHealthRatio.value = shield.state.hp / Math.max(1, shield.state.maxHp);
    if (res.broke) {
      this.removeShield(target.data.id);
    }
    return res;
  }

  public hasActiveShield(planetId: string): boolean {
    return Boolean(this.shields.get(planetId)?.state.active);
  }

  public getShieldHealthRatio(planetId: string): number {
    const s = this.shields.get(planetId);
    if (!s || !s.state.active) return 0;
    return Math.max(0, s.state.hp / Math.max(1, s.state.maxHp));
  }

  public infectPlanetWithGreyGoo(target: BuiltPlanet, worldHitPos: THREE.Vector3): void {
    target.surfaceMesh.updateMatrixWorld(true);
    _invMat.copy(target.surfaceMesh.matrixWorld).invert();
    _tmpA.copy(worldHitPos).applyMatrix4(_invMat).normalize();
    const state = createGreyGooState(_tmpA.x, _tmpA.y, _tmpA.z, 0.24, 24);
    this.greyGoos.set(target.data.id, state);
    if (target.surfaceUniforms) {
      target.surfaceUniforms.uInfectionOrigin.value.set(state.originX, state.originY, state.originZ);
      target.surfaceUniforms.uInfectionRadius.value = state.radiusRad;
    }
  }

  public spawnWormholePortal(pos: THREE.Vector3, facingDir: THREE.Vector3): 'entry' | 'exit' {
    const slot = this.nextPortalSlot;
    this.nextPortalSlot = slot === 'entry' ? 'exit' : 'entry';
    const isEntry = slot === 'entry';

    const existing = isEntry ? this.entryPortal : this.exitPortal;
    if (existing) {
      this.disposePortal(existing);
    }

    const mat = createWormholePortalMaterial(
      isEntry ? '#38bdf8' : '#fb923c',
      isEntry ? '#818cf8' : '#fde047'
    );
    const radius = 56;
    const mesh = new THREE.Mesh(this.portalDiscGeo, mat);
    mesh.scale.setScalar(radius);
    const ringMesh = new THREE.Mesh(
      this.portalRingGeo,
      isEntry ? this.entryRingMat : this.exitRingMat
    );
    ringMesh.scale.setScalar(radius);

    const normal = facingDir.clone().normalize();
    _quat.setFromUnitVectors(_fwdZ, normal);
    mesh.position.copy(pos);
    mesh.quaternion.copy(_quat);
    ringMesh.position.copy(pos);
    ringMesh.quaternion.copy(_quat);

    this.scene.add(mesh, ringMesh);
    const portal: ActiveWormholePortal = {
      mesh,
      ringMesh,
      mat,
      pos: pos.clone(),
      normal,
      radius,
      pulse: 1,
    };
    if (isEntry) this.entryPortal = portal;
    else this.exitPortal = portal;
    return slot;
  }

  public tryTeleportProjectile(pos: THREE.Vector3, vel: THREE.Vector3): boolean {
    if (!this.entryPortal || !this.exitPortal) return false;
    const tryDir = (a: ActiveWormholePortal, b: ActiveWormholePortal): boolean => {
      const res = computeWormholeTeleport(
        pos.x,
        pos.y,
        pos.z,
        vel.x,
        vel.y,
        vel.z,
        a.pos.x,
        a.pos.y,
        a.pos.z,
        a.radius,
        b.pos.x,
        b.pos.y,
        b.pos.z,
        b.normal.x,
        b.normal.y,
        b.normal.z
      );
      if (!res.teleported) return false;
      pos.set(res.outX, res.outY, res.outZ);
      vel.set(res.outVx, res.outVy, res.outVz);
      a.pulse = 1;
      b.pulse = 1;
      playWeaponSfx('wormhole-warp');
      return true;
    };
    return tryDir(this.entryPortal, this.exitPortal) || tryDir(this.exitPortal, this.entryPortal);
  }

  public update(
    dt: number,
    planets: readonly BuiltPlanet[],
    isPlanetIntact: (id: string) => boolean,
    onHitPlanet: AutonomousHitCallback,
    onSpawnBeam: AutonomousBeamCallback
  ): void {
    this.elapsed += dt;
    const planetById = new Map<string, BuiltPlanet>();
    for (let i = 0; i < planets.length; i++) {
      planetById.set(planets[i].data.id, planets[i]);
    }

    for (let i = this.dreadnoughts.length - 1; i >= 0; i--) {
      const d = this.dreadnoughts[i];
      d.age += dt;
      const target = planetById.get(d.planetId);
      if (!target || !isPlanetIntact(d.planetId) || d.age >= d.duration) {
        this.scene.remove(d.group);
        this.dreadnoughts.splice(i, 1);
        continue;
      }
      d.angle += dt * 0.82;
      const center = target.rootGroup.position;
      const rx = Math.cos(d.angle) * d.orbitRadius * 0.78;
      const rz = Math.sin(d.angle) * d.orbitRadius * 0.78;
      const ry = d.orbitRadius * (0.58 + 0.34 * Math.sin(d.angle * 1.5)) * Math.sign(d.inclination || 1);
      d.group.position.set(center.x + rx, center.y + ry, center.z + rz);
      _tmpA.set(
        center.x - Math.sin(d.angle) * d.orbitRadius * 0.78,
        center.y + ry,
        center.z + Math.cos(d.angle) * d.orbitRadius * 0.78
      );
      d.group.lookAt(_tmpA);

      d.fireCooldown -= dt;
      if (d.fireCooldown <= 0) {
        d.fireCooldown = 0.42;
        _tmpB.subVectors(center, d.group.position).normalize();
        _tmpC.copy(center).addScaledVector(_tmpB, -target.data.radiusVisual);
        onSpawnBeam(d.group.position, _tmpC, 0xe0f2fe, 0x3b82f6);
        playWeaponSfx('armada-broadside');
        onHitPlanet(target, 'invasion-fleet', 12, '#60A5FA', _tmpC, _tmpB);
      }
    }

    for (let i = this.armadas.length - 1; i >= 0; i--) {
      const a = this.armadas[i];
      a.age += dt;
      const target = planetById.get(a.planetId);
      if (!target || !isPlanetIntact(a.planetId) || a.age >= a.duration) {
        for (const s of a.saucers) this.scene.remove(s);
        this.armadas.splice(i, 1);
        continue;
      }
      const center = target.rootGroup.position;
      const orbitR = target.data.radiusVisual * 1.38;
      for (let k = 0; k < a.saucers.length; k++) {
        const ang = a.baseAngles[k] + a.age * a.speeds[k];
        const inc = a.inclinations[k];
        const wob = Math.sin(a.age * 3.8 + k * 1.9) * target.data.radiusVisual * 0.12;
        const s = a.saucers[k];
        s.position.set(
          center.x + Math.cos(ang) * (orbitR * 0.8 + wob),
          center.y + orbitR * (0.52 + 0.32 * Math.sin(ang * 1.3 + k)),
          center.z + Math.sin(ang) * (orbitR * 0.8 + wob)
        );
        s.rotation.y += dt * 4.5;
      }
      a.fireCooldown -= dt;
      if (a.fireCooldown <= 0) {
        a.fireCooldown = 0.28;
        const shooter = a.saucers[Math.floor(Math.random() * a.saucers.length)];
        _tmpB.subVectors(center, shooter.position).normalize();
        _tmpC.copy(center).addScaledVector(_tmpB, -target.data.radiusVisual);
        onSpawnBeam(shooter.position, _tmpC, 0xdcfce7, 0x22c55e);
        playWeaponSfx('armada-strafe');
        onHitPlanet(target, 'invasion-fleet', 5, '#4ADE80', _tmpC, _tmpB);
      }
    }

    for (let i = this.leviathans.length - 1; i >= 0; i--) {
      const w = this.leviathans[i];
      w.age += dt;
      const target = planetById.get(w.planetId);
      if (!target || !isPlanetIntact(w.planetId) || w.age >= w.duration) {
        for (const seg of w.segments) this.scene.remove(seg);
        this.leviathans.splice(i, 1);
        continue;
      }
      w.phase += dt * 1.55;
      if (w.age > 2.4) {
        w.axis.applyAxisAngle(w.perp, dt * 0.14).normalize();
      }
      const center = target.rootGroup.position;
      const r = target.data.radiusVisual;
      const headPose = computeLeviathanPose(
        w.phase,
        r,
        w.axis.x,
        w.axis.y,
        w.axis.z,
        w.perp.x,
        w.perp.y,
        w.perp.z
      );
      for (let s = 0; s < w.segments.length; s++) {
        const segPose = computeLeviathanPose(
          w.phase - s * 0.11,
          r,
          w.axis.x,
          w.axis.y,
          w.axis.z,
          w.perp.x,
          w.perp.y,
          w.perp.z
        );
        const seg = w.segments[s];
        seg.position.set(center.x + segPose.x, center.y + segPose.y, center.z + segPose.z);
        _tmpA.set(segPose.tx, segPose.ty, segPose.tz);
        seg.quaternion.setFromUnitVectors(_fwdZ, _tmpA);
      }
      if (headPose.insidePlanet !== w.wasInside) {
        w.wasInside = headPose.insidePlanet;
        _tmpC.set(headPose.x, headPose.y, headPose.z).normalize().multiplyScalar(r).add(center);
        _tmpB.set(headPose.tx, headPose.ty, headPose.tz).normalize();
        playWeaponSfx('space-worm');
        onHitPlanet(target, 'space-worm', 22, '#EC4899', _tmpC, _tmpB);
      }
    }

    for (let i = this.storms.length - 1; i >= 0; i--) {
      const st = this.storms[i];
      st.age += dt;
      const target = planetById.get(st.planetId);
      if (!target || !isPlanetIntact(st.planetId) || st.age >= st.duration) {
        this.disposeStorm(st);
        this.storms.splice(i, 1);
        continue;
      }
      const center = target.rootGroup.position;
      const r = target.data.radiusVisual;
      st.localDir.applyAxisAngle(_up, dt * 0.28).normalize();
      _tmpA.copy(center).addScaledVector(st.localDir, r * 1.24);
      st.cloudGroup.position.copy(_tmpA);
      _quat.setFromUnitVectors(_up, st.localDir);
      st.cloudGroup.quaternion.copy(_quat);
      st.cloudGroup.rotateY(st.age * 1.4);

      if (st.boltVisibleTimer > 0) {
        st.boltVisibleTimer -= dt;
        if (st.boltVisibleTimer <= 0) st.boltLine.visible = false;
      }
      st.strikeCooldown -= dt;
      if (st.strikeCooldown <= 0) {
        st.strikeCooldown = 0.24;
        st.boltVisibleTimer = 0.11;
        _tmpB.copy(center).addScaledVector(st.localDir, r);
        for (let k = 0; k < 7; k++) {
          const frac = k / 6;
          const jitter = k === 0 || k === 6 ? 0 : r * 0.08;
          st.boltPositions[k * 3] =
            _tmpA.x + (_tmpB.x - _tmpA.x) * frac + (Math.random() - 0.5) * jitter;
          st.boltPositions[k * 3 + 1] =
            _tmpA.y + (_tmpB.y - _tmpA.y) * frac + (Math.random() - 0.5) * jitter;
          st.boltPositions[k * 3 + 2] =
            _tmpA.z + (_tmpB.z - _tmpA.z) * frac + (Math.random() - 0.5) * jitter;
        }
        (st.boltLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        st.boltLine.visible = true;
        _tmpC.copy(st.localDir).negate();
        playWeaponSfx('lightning-strike');
        onHitPlanet(target, 'lightning-storm', 7, '#38BDF8', _tmpB, _tmpC);
      }
    }

    for (const [planetId, shield] of this.shields.entries()) {
      if (!isPlanetIntact(planetId)) {
        this.removeShield(planetId);
        continue;
      }
      shield.mat.uniforms.uTime.value = this.elapsed;
      if (shield.state.ripple > 0) {
        shield.state.ripple = Math.max(0, shield.state.ripple - dt * 2.4);
        shield.mat.uniforms.uImpactRipple.value = shield.state.ripple;
      }
    }

    for (const [planetId, goo] of this.greyGoos.entries()) {
      const target = planetById.get(planetId);
      if (!target || !isPlanetIntact(planetId)) {
        this.greyGoos.delete(planetId);
        if (target?.surfaceUniforms) {
          target.surfaceUniforms.uInfectionRadius.value = 0;
        }
        continue;
      }
      const res = stepGreyGooInfection(goo, dt);
      if (target.surfaceUniforms) {
        target.surfaceUniforms.uInfectionRadius.value = goo.radiusRad;
      }
      if (res.damage > 0) {
        _tmpB
          .set(goo.originX, goo.originY, goo.originZ)
          .multiplyScalar(target.data.radiusVisual)
          .add(target.rootGroup.position);
        _tmpC.set(-goo.originX, -goo.originY, -goo.originZ);
        onHitPlanet(target, 'grey-goo', res.damage, '#C084FC', _tmpB, _tmpC);
      }
    }

    for (const portal of [this.entryPortal, this.exitPortal]) {
      if (!portal) continue;
      portal.mat.uniforms.uTime.value = this.elapsed;
      if (portal.pulse > 0) {
        portal.pulse = Math.max(0, portal.pulse - dt * 2.6);
        portal.mat.uniforms.uPulse.value = portal.pulse;
      }
      portal.ringMesh.rotateZ(dt * 1.8);
    }
  }

  public collectSurfacePhenomena(
    planetId: string,
    px: number,
    py: number,
    pz: number,
    outLeviathans: SurfaceSkyLeviathanSnapshot[],
    outShips: SurfaceSkyShipSnapshot[],
    outPortals: SurfaceSkyPortalSnapshot[],
    outStorms: SurfaceSkyStormSnapshot[]
  ): { shieldRatio: number; shieldRipple: number; greyGooRatio: number } {
    outLeviathans.length = 0;
    outShips.length = 0;
    outPortals.length = 0;
    outStorms.length = 0;

    for (let i = 0; i < this.leviathans.length; i++) {
      const w = this.leviathans[i];
      if (w.planetId !== planetId) continue;
      const segs = [];
      for (let s = 0; s < w.segments.length; s++) {
        const seg = w.segments[s];
        segs.push({
          relX: seg.position.x - px,
          relY: seg.position.y - py,
          relZ: seg.position.z - pz,
          radius: seg.scale.x,
        });
      }
      outLeviathans.push({ segments: segs });
    }

    for (let i = 0; i < this.dreadnoughts.length; i++) {
      const d = this.dreadnoughts[i];
      if (d.planetId !== planetId) continue;
      outShips.push({
        kind: 'dreadnought',
        relX: d.group.position.x - px,
        relY: d.group.position.y - py,
        relZ: d.group.position.z - pz,
        radius: d.group.scale.x * 8.5,
        yaw: d.angle,
      });
    }

    for (let i = 0; i < this.armadas.length; i++) {
      const a = this.armadas[i];
      if (a.planetId !== planetId) continue;
      for (let s = 0; s < a.saucers.length; s++) {
        const sc = a.saucers[s];
        outShips.push({
          kind: 'saucer',
          relX: sc.position.x - px,
          relY: sc.position.y - py,
          relZ: sc.position.z - pz,
          radius: sc.scale.x * 4.5,
          yaw: a.baseAngles[s] + a.age * a.speeds[s],
        });
      }
    }

    for (let i = 0; i < this.storms.length; i++) {
      const st = this.storms[i];
      if (st.planetId !== planetId) continue;
      outStorms.push({
        relX: st.cloudGroup.position.x - px,
        relY: st.cloudGroup.position.y - py,
        relZ: st.cloudGroup.position.z - pz,
        radius: 12,
        striking: st.boltVisibleTimer > 0,
      });
    }

    for (const portal of [this.entryPortal, this.exitPortal]) {
      if (!portal) continue;
      const rx = portal.pos.x - px;
      const ry = portal.pos.y - py;
      const rz = portal.pos.z - pz;
      if (rx * rx + ry * ry + rz * rz <= 1850 * 1850) {
        outPortals.push({
          isEntry: portal === this.entryPortal,
          relX: rx,
          relY: ry,
          relZ: rz,
          nx: portal.normal.x,
          ny: portal.normal.y,
          nz: portal.normal.z,
          radius: portal.radius,
        });
      }
    }

    const sh = this.shields.get(planetId);
    const shieldRatio =
      sh && sh.state.active ? Math.max(0, sh.state.hp / Math.max(1, sh.state.maxHp)) : 0;
    const shieldRipple = sh && sh.state.active ? sh.state.ripple : 0;
    const goo = this.greyGoos.get(planetId);
    const greyGooRatio = goo ? Math.min(1, goo.radiusRad / Math.PI) : 0;

    return { shieldRatio, shieldRipple, greyGooRatio };
  }

  public clearPlanet(planetId: string): void {
    this.removeShield(planetId);
    this.greyGoos.delete(planetId);
    for (let i = this.dreadnoughts.length - 1; i >= 0; i--) {
      if (this.dreadnoughts[i].planetId === planetId) {
        this.scene.remove(this.dreadnoughts[i].group);
        this.dreadnoughts.splice(i, 1);
      }
    }
    for (let i = this.armadas.length - 1; i >= 0; i--) {
      if (this.armadas[i].planetId === planetId) {
        for (const s of this.armadas[i].saucers) this.scene.remove(s);
        this.armadas.splice(i, 1);
      }
    }
    for (let i = this.leviathans.length - 1; i >= 0; i--) {
      if (this.leviathans[i].planetId === planetId) {
        for (const seg of this.leviathans[i].segments) this.scene.remove(seg);
        this.leviathans.splice(i, 1);
      }
    }
    for (let i = this.storms.length - 1; i >= 0; i--) {
      if (this.storms[i].planetId === planetId) {
        this.disposeStorm(this.storms[i]);
        this.storms.splice(i, 1);
      }
    }
  }

  public clearAll(): void {
    for (const d of this.dreadnoughts) this.scene.remove(d.group);
    this.dreadnoughts.length = 0;
    for (const a of this.armadas) {
      for (const s of a.saucers) this.scene.remove(s);
    }
    this.armadas.length = 0;
    for (const w of this.leviathans) {
      for (const seg of w.segments) this.scene.remove(seg);
    }
    this.leviathans.length = 0;
    for (const st of this.storms) this.disposeStorm(st);
    this.storms.length = 0;
    for (const id of Array.from(this.shields.keys())) this.removeShield(id);
    this.greyGoos.clear();
    if (this.entryPortal) {
      this.disposePortal(this.entryPortal);
      this.entryPortal = null;
    }
    if (this.exitPortal) {
      this.disposePortal(this.exitPortal);
      this.exitPortal = null;
    }
    this.nextPortalSlot = 'entry';
  }

  private removeShield(planetId: string): void {
    const sh = this.shields.get(planetId);
    if (!sh) return;
    sh.parent.remove(sh.mesh);
    sh.mat.dispose();
    this.shields.delete(planetId);
  }

  private disposeStorm(st: ActiveLightningStorm): void {
    this.scene.remove(st.cloudGroup, st.boltLine);
    st.boltLine.geometry.dispose();
  }

  private disposePortal(p: ActiveWormholePortal): void {
    this.scene.remove(p.mesh, p.ringMesh);
    p.mat.dispose();
  }

  public dispose(): void {
    this.clearAll();
    this.stormPuffGeo.dispose();
    this.stormCloudMat.dispose();
    this.lightningMat.dispose();
    this.shieldGeo.dispose();
    this.portalDiscGeo.dispose();
    this.portalRingGeo.dispose();
    this.entryRingMat.dispose();
    this.exitRingMat.dispose();
  }
}
