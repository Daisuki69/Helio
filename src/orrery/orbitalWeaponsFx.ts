import * as THREE from 'three';
import type { BuiltPlanet } from './builders';
import { computeBlackHolePull, type OrbitalWeaponId } from './weaponsAndRagdoll';

interface ActiveBeam {
  kind: 'beam';
  mesh: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  sheathMat: THREE.MeshBasicMaterial;
  origin: THREE.Vector3;
  endPoint: THREE.Vector3;
  elapsed: number;
  duration: number;
}

interface ActiveFreeProjectile {
  kind: 'projectile';
  weaponId: 'plasma-gatling' | 'railgun' | 'meteor-barrage' | 'homing-swarm' | 'nova-bomb';
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  hitRadius: number;
  damage: number;
  impulseStrength: number;
  splashRadius: number;
  accentHex: string;
  piercing?: boolean;
  hitIds?: Set<string>;
  homingSpeed?: number;
}

interface ImpactEjectaBurst {
  instanced: THREE.InstancedMesh;
  material: THREE.MeshBasicMaterial;
  count: number;
  pos: Float32Array;
  vel: Float32Array;
  scales: Float32Array;
  age: number;
  duration: number;
}

interface ActiveBlackHole {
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

interface ShockwaveFx {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  flashMesh: THREE.Mesh;
  flashMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  elapsed: number;
  duration: number;
  startRadius: number;
  maxRadius: number;
}

interface ShatteredDebrisField {
  planetId: string;
  parent: THREE.Object3D;
  instanced: THREE.InstancedMesh;
  material: THREE.MeshStandardMaterial;
  count: number;
  pos: Float32Array;
  vel: Float32Array;
  rot: Float32Array;
  spin: Float32Array;
  scales: Float32Array;
  age: number;
  baseRadius: number;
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

export interface PlanetHitCallback {
  (
    planet: BuiltPlanet,
    weaponId: OrbitalWeaponId,
    damage: number,
    accentHex: string,
    impulseVec: THREE.Vector3,
    impactPos: THREE.Vector3,
    impactDir: THREE.Vector3
  ): void;
}

export class OrbitalWeaponSystem {
  private scene: THREE.Scene;
  private beams: ActiveBeam[] = [];
  private projectiles: ActiveFreeProjectile[] = [];
  private ejectaBursts: ImpactEjectaBurst[] = [];
  private blackHoles: ActiveBlackHole[] = [];
  private shockwaves: ShockwaveFx[] = [];
  private debrisByPlanet = new Map<string, ShatteredDebrisField>();
  private crackHalos = new Map<string, { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }>();
  private gatlingSide = 1;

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
  private shockRingGeo = new THREE.RingGeometry(0.8, 1.0, 36);
  private flashSphereGeo = new THREE.SphereGeometry(1, 16, 12);
  private shardGeo = new THREE.DodecahedronGeometry(1, 0);
  private crackShellGeo = new THREE.IcosahedronGeometry(1.06, 1);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public getActiveBlackHoleCount(): number {
    return this.blackHoles.length;
  }

  /**
   * Free-aim firing along any 3D ray (origin, direction) — no pre-defined target needed!
   */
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
    cursorRayDir?: THREE.Vector3
  ): void {
    const dir = direction.clone().normalize();
    _right.crossVectors(dir, _up);
    if (_right.lengthSq() < 0.0001) _right.set(1, 0, 0);
    _right.normalize();
    _orthoUp.crossVectors(_right, dir).normalize();

    // 1. Solar Laser & Cryo Freeze Ray: precision continuous beams landing pixel-accurately under cursor!
    if (weaponId === 'solar-lance' || weaponId === 'cryo-ray') {
      const isCryo = weaponId === 'cryo-ray';
      const rayStart = cursorRayOrigin ?? origin;
      const rayVec = cursorRayDir ?? dir;
      const hit = this.raycastIntactPlanet(rayStart, rayVec, 7200, planets, isPlanetIntact, 0.3);
      const endPoint = hit ? hit.point : rayStart.clone().addScaledVector(rayVec, 6400);

      const group = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({
        color: isCryo ? 0xecfeff : 0xfff7cc,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sheathMat = new THREE.MeshBasicMaterial({
        color: isCryo ? 0x38bdf8 : 0xf97316,
        transparent: true,
        opacity: isCryo ? 0.68 : 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      group.add(new THREE.Mesh(this.beamCoreGeo, coreMat), new THREE.Mesh(this.beamSheathGeo, sheathMat));
      this.scene.add(group);

      const beam: ActiveBeam = {
        kind: 'beam',
        mesh: group,
        coreMat,
        sheathMat,
        origin: origin.clone(),
        endPoint,
        elapsed: 0,
        duration: 0.19,
      };
      this.alignBeam(beam);
      this.beams.push(beam);

      if (hit) {
        onHitPlanet(
          hit.planet,
          weaponId,
          damage,
          accentHex,
          isCryo ? new THREE.Vector3() : dir.clone().multiplyScalar(0.28),
          hit.point,
          dir
        );
      }
      return;
    }

    // 2. Plasma Gatling: twin alternating rapid-fire plasma autocannon
    if (weaponId === 'plasma-gatling') {
      this.gatlingSide *= -1;
      const spreadX = (Math.random() - 0.5) * 0.028;
      const spreadY = (Math.random() - 0.5) * 0.028;
      const boltDir = dir
        .clone()
        .addScaledVector(_right, spreadX)
        .addScaledVector(_orthoUp, spreadY)
        .normalize();

      const spawnPos = origin.clone().addScaledVector(_right, this.gatlingSide * 0.95);
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
      });
      group.add(new THREE.Mesh(this.boltGeo, mat));
      group.position.copy(spawnPos);
      group.quaternion.setFromUnitVectors(_up, boltDir);
      this.scene.add(group);

      this.projectiles.push({
        kind: 'projectile',
        weaponId,
        mesh: group,
        pos: spawnPos,
        vel: boltDir.multiplyScalar(1550),
        age: 0,
        maxAge: 2.6,
        hitRadius: 7.5,
        damage,
        impulseStrength: 28,
        splashRadius: 0,
        accentHex,
      });
      return;
    }

    // 3. Railgun: piercing hypervelocity lance that punches straight through multiple planets
    if (weaponId === 'railgun') {
      const group = new THREE.Group();
      const slugMat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
      });
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(this.warheadCoreGeo, haloMat);
      halo.scale.setScalar(0.75);
      group.add(new THREE.Mesh(this.slugGeo, slugMat), halo);
      group.position.copy(origin);
      group.quaternion.setFromUnitVectors(_up, dir);
      this.scene.add(group);

      this.projectiles.push({
        kind: 'projectile',
        weaponId,
        mesh: group,
        pos: origin.clone(),
        vel: dir.clone().multiplyScalar(2200),
        age: 0,
        maxAge: 2.4,
        hitRadius: 10.0,
        damage,
        impulseStrength: 68,
        splashRadius: 0,
        accentHex,
        piercing: true,
        hitIds: new Set<string>(),
      });
      return;
    }

    // 4. Meteor Strike: volley of 5 blazing volcanic asteroids that smash deep craters
    if (weaponId === 'meteor-barrage') {
      for (let k = 0; k < 5; k++) {
        const angle = (k / 5) * Math.PI * 2 + Math.random() * 0.4;
        const spread = k === 0 ? 0.006 : 0.036 + Math.random() * 0.03;
        const mDir = dir
          .clone()
          .addScaledVector(_right, Math.cos(angle) * spread)
          .addScaledVector(_orthoUp, Math.sin(angle) * spread)
          .normalize();

        const group = new THREE.Group();
        const rockMat = new THREE.MeshStandardMaterial({
          color: 0x7c2d12,
          roughness: 0.78,
          emissive: 0xf97316,
          emissiveIntensity: 2.1,
        });
        const rock = new THREE.Mesh(this.meteorGeo, rockMat);
        rock.scale.setScalar(0.7 + Math.random() * 0.45);
        group.add(rock);
        group.position.copy(origin).addScaledVector(_right, (Math.random() - 0.5) * 0.8);
        this.scene.add(group);

        this.projectiles.push({
          kind: 'projectile',
          weaponId,
          mesh: group,
          pos: group.position.clone(),
          vel: mDir.multiplyScalar(860 + Math.random() * 180),
          age: 0,
          maxAge: 3.2,
          hitRadius: 6.5,
          damage,
          impulseStrength: 22,
          splashRadius: 0,
          accentHex,
        });
      }
      return;
    }

    // 5. Homing Swarm: 4 curving smart emerald micro-missiles that bend toward nearest intact planet
    if (weaponId === 'homing-swarm') {
      for (let k = 0; k < 4; k++) {
        const side = k % 2 === 0 ? -1 : 1;
        const vert = k < 2 ? 0.24 : -0.18;
        const launchDir = dir
          .clone()
          .addScaledVector(_right, side * (0.28 + Math.random() * 0.14))
          .addScaledVector(_orthoUp, vert + (Math.random() - 0.5) * 0.1)
          .normalize();

        const group = new THREE.Group();
        const bodyMat = new THREE.MeshBasicMaterial({
          color: 0x34d399,
          transparent: true,
          opacity: 0.96,
          blending: THREE.AdditiveBlending,
        });
        const tailMat = new THREE.MeshBasicMaterial({
          color: 0xa7f3d0,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
        });
        const cone = new THREE.Mesh(this.missileGeo, bodyMat);
        const tail = new THREE.Mesh(this.warheadCoreGeo, tailMat);
        tail.scale.setScalar(0.36);
        tail.position.y = -1.05;
        group.add(cone, tail);
        const spawnPos = origin.clone().addScaledVector(_right, side * 1.5);
        group.position.copy(spawnPos);
        group.quaternion.setFromUnitVectors(_up, launchDir);
        this.scene.add(group);

        this.projectiles.push({
          kind: 'projectile',
          weaponId,
          mesh: group,
          pos: spawnPos,
          vel: launchDir.multiplyScalar(760),
          age: 0,
          maxAge: 3.6,
          hitRadius: 6.5,
          damage,
          impulseStrength: 20,
          splashRadius: 0,
          accentHex,
          homingSpeed: 980,
        });
      }
      return;
    }

    // 6. Antimatter Nova: crimson warhead with twin gyro rings and massive multi-planet blast
    if (weaponId === 'nova-bomb') {
      const group = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xfb7185,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xfda4af,
        transparent: true,
        opacity: 0.86,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring1 = new THREE.Mesh(this.warheadRingGeo, ringMat);
      const ring2 = new THREE.Mesh(this.warheadRingGeo, ringMat);
      ring2.rotation.x = Math.PI * 0.5;
      group.add(new THREE.Mesh(this.warheadCoreGeo, coreMat), ring1, ring2);
      group.position.copy(origin);
      this.scene.add(group);

      this.projectiles.push({
        kind: 'projectile',
        weaponId,
        mesh: group,
        pos: origin.clone(),
        vel: dir.clone().multiplyScalar(920),
        age: 0,
        maxAge: 2.0,
        hitRadius: 11.0,
        damage,
        impulseStrength: 80,
        splashRadius: 420.0,
        accentHex,
      });
      return;
    }

    // 7. Black Hole: spawns persistent gravitational singularity pulling planets & devouring debris
    const hit = this.raycastIntactPlanet(origin, dir, 4400, planets, isPlanetIntact, 20.0);
    const spawnPos = hit
      ? hit.point.clone().addScaledVector(dir, -38.0)
      : origin.clone().addScaledVector(dir, 580);

    // Cap simultaneous black holes to 3 for crisp visuals & software WebGL budget
    if (this.blackHoles.length >= 3) {
      const oldest = this.blackHoles.shift()!;
      this.disposeGroup(oldest.mesh);
    }

    const group = new THREE.Group();
    const coreMesh = new THREE.Mesh(
      this.vortexCoreGeo,
      new THREE.MeshBasicMaterial({ color: 0x05020a })
    );
    const ringMesh = new THREE.Mesh(
      this.vortexRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const outerRingMesh = new THREE.Mesh(
      this.vortexOuterGeo,
      new THREE.MeshBasicMaterial({
        color: 0x7e22ce,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ringMesh.rotation.x = Math.PI * 0.36;
    outerRingMesh.rotation.x = -Math.PI * 0.28;
    group.add(coreMesh, ringMesh, outerRingMesh);
    group.position.copy(spawnPos);
    group.scale.setScalar(1.2);
    this.scene.add(group);

    this.blackHoles.push({
      mesh: group,
      ringMesh,
      outerRingMesh,
      coreMesh,
      pos: spawnPos,
      vel: hit ? new THREE.Vector3() : dir.clone().multiplyScalar(120),
      age: 0,
      duration: 4.8,
      eventHorizon: 52,
      pullRange: 760,
      pullStrength: 420,
      dps: damage,
    });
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
      point: origin.clone().addScaledVector(dir, bestDist),
    };
  }

  /**
   * Spawns a localized fountain of glowing rock, magma, or ice chunks ejecting straight
   * out of a 3D planetary crater impact site (Solar Smash impact plumes!).
   */
  public spawnImpactEjecta(
    impactPos: THREE.Vector3,
    surfaceNormal: THREE.Vector3,
    planetRadius: number,
    primaryHex: string,
    secondaryHex: string,
    count = 16,
    speedScale = 1.0
  ): void {
    // Cap concurrent ejecta plumes for crisp performance
    if (this.ejectaBursts.length >= 14) {
      const oldest = this.ejectaBursts.shift()!;
      this.scene.remove(oldest.instanced);
      oldest.material.dispose();
      oldest.instanced.dispose();
    }

    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
    });
    const instanced = new THREE.InstancedMesh(this.shardGeo, material, count);
    instanced.frustumCulled = false;

    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const scales = new Float32Array(count);

    const n = surfaceNormal.clone().normalize();
    _right.crossVectors(n, _up);
    if (_right.lengthSq() < 0.001) _right.set(1, 0, 0);
    _right.normalize();
    _orthoUp.crossVectors(_right, n).normalize();

    const c1 = new THREE.Color(primaryHex);
    const c2 = new THREE.Color(secondaryHex);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const spreadAngle = Math.random() * Math.PI * 2;
      const cone = 0.18 + Math.random() * 0.72;
      const ejectDir = n
        .clone()
        .addScaledVector(_right, Math.cos(spreadAngle) * cone)
        .addScaledVector(_orthoUp, Math.sin(spreadAngle) * cone)
        .normalize();

      pos[i3] = impactPos.x + ejectDir.x * (planetRadius * 0.03);
      pos[i3 + 1] = impactPos.y + ejectDir.y * (planetRadius * 0.03);
      pos[i3 + 2] = impactPos.z + ejectDir.z * (planetRadius * 0.03);

      const spd = planetRadius * (1.05 + Math.random() * 1.65) * speedScale;
      vel[i3] = ejectDir.x * spd;
      vel[i3 + 1] = ejectDir.y * spd;
      vel[i3 + 2] = ejectDir.z * spd;

      const s = planetRadius * (0.013 + Math.random() * 0.02);
      scales[i] = s;

      _color.copy(i % 2 === 0 ? c1 : c2);
      instanced.setColorAt(i, _color);

      _dummy.position.set(pos[i3], pos[i3 + 1], pos[i3 + 2]);
      _dummy.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      instanced.setMatrixAt(i, _dummy.matrix);
    }

    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    this.scene.add(instanced);

    this.ejectaBursts.push({
      instanced,
      material,
      count,
      pos,
      vel,
      scales,
      age: 0,
      duration: 0.56,
    });
  }

  public spawnShockwaveAt(
    pos: THREE.Vector3,
    baseRadius: number,
    accentHex: string,
    scaleBoost = 1
  ): void {
    const r = Math.max(1.6, baseRadius);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(accentHex),
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.shockRingGeo, mat);
    mesh.position.copy(pos);
    mesh.rotation.x = -Math.PI * 0.44 + (Math.random() - 0.5) * 0.35;
    mesh.rotation.z = Math.random() * Math.PI;
    mesh.scale.setScalar(r * 0.7);
    this.scene.add(mesh);

    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xfff7ed,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flashMesh = new THREE.Mesh(this.flashSphereGeo, flashMat);
    flashMesh.position.copy(pos);
    flashMesh.scale.setScalar(r * 0.42);
    this.scene.add(flashMesh);

    this.shockwaves.push({
      mesh,
      mat,
      flashMesh,
      flashMat,
      pos: pos.clone(),
      elapsed: 0,
      duration: 0.36,
      startRadius: r * 0.48,
      maxRadius: r * (2.15 * scaleBoost),
    });
  }

  public setPlanetCrackGlow(target: BuiltPlanet, crackLevel: number): void {
    const existing = this.crackHalos.get(target.data.id);
    if (crackLevel <= 0.01) {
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
        wireframe: true,
        transparent: true,
        opacity: 0.42 * crackLevel,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.crackShellGeo, mat);
      const r = target.data.radiusVisual;
      mesh.scale.set(
        r,
        target.data.shapeVariant === 'phallic' ? r * 1.45 : r,
        r
      );
      target.tiltGroup.add(mesh);
      this.crackHalos.set(target.data.id, { mesh, mat });
    } else {
      existing.mat.opacity = 0.25 + crackLevel * 0.5;
    }
  }

  public spawnShatteredDebris(target: BuiltPlanet): void {
    this.clearPlanetDebris(target.data.id);
    this.setPlanetCrackGlow(target, 0);

    const count = 84;
    const baseRadius = Math.max(0.45, target.data.radiusVisual);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.14,
      emissive: new THREE.Color(0xf97316),
      emissiveIntensity: 1.55,
    });

    const instanced = new THREE.InstancedMesh(this.shardGeo, mat, count);
    instanced.frustumCulled = false;

    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const rot = new Float32Array(count * 3);
    const spin = new Float32Array(count * 3);
    const scales = new Float32Array(count * 3);

    const baseCol = new THREE.Color(target.data.swatchColor);
    const magmaCol = new THREE.Color(0xff6b2b);
    const darkRock = new THREE.Color(0x3a322d);

    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const sinPhi = Math.sqrt(Math.max(0, 1 - u * u));
      const dx = sinPhi * Math.cos(theta);
      const dy = u * 0.72;
      const dz = sinPhi * Math.sin(theta);

      const startR = baseRadius * (0.18 + Math.random() * 0.65);
      pos[i * 3] = dx * startR;
      pos[i * 3 + 1] = dy * startR;
      pos[i * 3 + 2] = dz * startR;

      const speed = baseRadius * (1.55 + Math.random() * 3.1);
      const swirl = (Math.random() - 0.5) * 1.1;
      vel[i * 3] = dx * speed - dz * swirl;
      vel[i * 3 + 1] = dy * speed * 0.75;
      vel[i * 3 + 2] = dz * speed + dx * swirl;

      rot[i * 3] = Math.random() * Math.PI * 2;
      rot[i * 3 + 1] = Math.random() * Math.PI * 2;
      rot[i * 3 + 2] = Math.random() * Math.PI * 2;

      spin[i * 3] = (Math.random() - 0.5) * 4.5;
      spin[i * 3 + 1] = (Math.random() - 0.5) * 4.5;
      spin[i * 3 + 2] = (Math.random() - 0.5) * 4.5;

      const s = baseRadius * (0.065 + Math.pow(Math.random(), 1.9) * 0.22);
      scales[i * 3] = s * (0.75 + Math.random() * 0.6);
      scales[i * 3 + 1] = s * (0.65 + Math.random() * 0.55);
      scales[i * 3 + 2] = s * (0.75 + Math.random() * 0.6);

      if (i % 4 === 0) {
        _color.copy(magmaCol);
      } else if (i % 3 === 0) {
        _color.copy(darkRock).lerp(baseCol, 0.35);
      } else {
        _color.copy(baseCol).lerp(darkRock, 0.28);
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
    this.debrisByPlanet.set(target.data.id, {
      planetId: target.data.id,
      parent: target.rootGroup,
      instanced,
      material: mat,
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
    const field = this.debrisByPlanet.get(planetId);
    if (field) {
      field.parent.remove(field.instanced);
      field.material.dispose();
      field.instanced.dispose();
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
    for (const b of this.beams) this.disposeGroup(b.mesh);
    this.beams.length = 0;

    for (const p of this.projectiles) this.disposeGroup(p.mesh);
    this.projectiles.length = 0;

    for (const bh of this.blackHoles) this.disposeGroup(bh.mesh);
    this.blackHoles.length = 0;

    for (const ej of this.ejectaBursts) {
      this.scene.remove(ej.instanced);
      ej.material.dispose();
      ej.instanced.dispose();
    }
    this.ejectaBursts.length = 0;

    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh, sw.flashMesh);
      sw.mat.dispose();
      sw.flashMat.dispose();
    }
    this.shockwaves.length = 0;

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
    onBlackHoleAccelPlanet: (planet: BuiltPlanet, ax: number, ay: number, az: number) => void
  ): void {
    const dt = Math.min(deltaSec, 0.08);

    // 1. Update sustained Solar Beam pulses
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.elapsed += dt;
      const fade = Math.max(0, 1 - b.elapsed / b.duration);
      b.coreMat.opacity = fade * 0.96;
      b.sheathMat.opacity = fade * 0.62;
      if (b.elapsed >= b.duration) {
        this.disposeGroup(b.mesh);
        this.beams.splice(i, 1);
      }
    }

    // 2. Update free-flying projectiles (homing missiles, piercing railguns, meteors, nova bombs)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.age += dt;

      // Smart homing guidance for Swarm Missiles
      if (pr.homingSpeed && pr.age > 0.08) {
        let bestTarget: BuiltPlanet | null = null;
        let bestScore = Infinity;
        const forward = _dir.copy(pr.vel).normalize();
        for (let j = 0; j < planets.length; j++) {
          const pl = planets[j];
          if (!isPlanetIntact(pl.data.id)) continue;
          _toPlanet.subVectors(pl.rootGroup.position, pr.pos);
          const dist = _toPlanet.length();
          if (dist < 0.5 || dist > 450) continue;
          const align = _toPlanet.dot(forward) / dist;
          if (align < -0.15) continue;
          const score = dist * (1.45 - align);
          if (score < bestScore) {
            bestScore = score;
            bestTarget = pl;
          }
        }
        if (bestTarget) {
          _toPlanet.subVectors(bestTarget.rootGroup.position, pr.pos).normalize();
          const curDir = pr.vel.clone().normalize();
          curDir.lerp(_toPlanet, Math.min(1, dt * 6.8)).normalize();
          pr.vel.copy(curDir).multiplyScalar(pr.homingSpeed);
          pr.mesh.quaternion.setFromUnitVectors(_up, curDir);
        }
      }

      pr.pos.addScaledVector(pr.vel, dt);
      pr.mesh.position.copy(pr.pos);

      if (pr.weaponId === 'meteor-barrage' || pr.weaponId === 'nova-bomb') {
        pr.mesh.rotation.x += dt * 5.2;
        pr.mesh.rotation.y += dt * 6.8;
      }

      let hitPlanet: BuiltPlanet | null = null;
      for (let j = 0; j < planets.length; j++) {
        const pl = planets[j];
        if (!isPlanetIntact(pl.data.id)) continue;
        if (pr.hitIds?.has(pl.data.id)) continue;
        const r =
          pl.data.radiusVisual * (pl.data.shapeVariant === 'phallic' ? 1.45 : 1.03) + pr.hitRadius;
        if (pr.pos.distanceToSquared(pl.rootGroup.position) <= r * r) {
          hitPlanet = pl;
          break;
        }
      }

      const expired = pr.age >= pr.maxAge;
      if (hitPlanet || (expired && pr.weaponId === 'nova-bomb')) {
        const velDir = pr.vel.clone().normalize();
        if (pr.splashRadius > 0) {
          this.spawnShockwaveAt(pr.pos, pr.splashRadius * 0.34, pr.accentHex, 1.45);
          if (pr.weaponId === 'nova-bomb') {
            this.spawnShockwaveAt(pr.pos, pr.splashRadius * 0.22, '#FDE047', 1.85);
          }
          for (let j = 0; j < planets.length; j++) {
            const pl = planets[j];
            if (!isPlanetIntact(pl.data.id)) continue;
            const d = pr.pos.distanceTo(pl.rootGroup.position);
            const effR = pr.splashRadius + pl.data.radiusVisual;
            if (d <= effR) {
              const falloff = pl === hitPlanet ? 1 : Math.max(0.35, 1 - d / effR);
              _impactPos.copy(pl.rootGroup.position).sub(pr.pos);
              if (_impactPos.lengthSq() < 0.01) _impactPos.copy(velDir);
              else _impactPos.normalize();
              onHitPlanet(
                pl,
                pr.weaponId,
                pr.damage * falloff,
                pr.accentHex,
                _impactPos.clone().multiplyScalar(pr.impulseStrength * falloff),
                pr.pos,
                velDir
              );
            }
          }
        } else if (hitPlanet) {
          this.spawnShockwaveAt(pr.pos, hitPlanet.data.radiusVisual * 0.48, pr.accentHex, 0.82);
          onHitPlanet(
            hitPlanet,
            pr.weaponId,
            pr.damage,
            pr.accentHex,
            velDir.clone().multiplyScalar(pr.impulseStrength),
            pr.pos,
            velDir
          );
          if (pr.piercing && pr.hitIds) {
            pr.hitIds.add(hitPlanet.data.id);
            continue;
          }
        }

        this.disposeGroup(pr.mesh);
        this.projectiles.splice(i, 1);
      } else if (expired) {
        this.disposeGroup(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // 2b. Update localized 3D crater ejecta bursts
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
        this.scene.remove(ej.instanced);
        ej.material.dispose();
        ej.instanced.dispose();
        this.ejectaBursts.splice(i, 1);
      }
    }

    // 3. Update active Black Holes (gravitational pull on planets + tidal destruction)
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

      // Apply real gravitational pull to every intact planet in range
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
        if (pull.ax !== 0 || pull.ay !== 0 || pull.az !== 0) {
          onBlackHoleAccelPlanet(pl, pull.ax, pull.ay, pull.az);
        }
        _dir.subVectors(pPos, bh.pos).normalize();
        if (pull.insideEventHorizon) {
          onHitPlanet(
            pl,
            'black-hole',
            bh.dps * dt * 3.8,
            '#A855F7',
            new THREE.Vector3(pull.ax * 0.05, pull.ay * 0.05, pull.az * 0.05),
            bh.pos,
            _dir
          );
        } else if (pull.dist < bh.pullRange * 0.45) {
          onHitPlanet(
            pl,
            'black-hole',
            bh.dps * dt * 0.85,
            '#A855F7',
            new THREE.Vector3(),
            bh.pos,
            _dir
          );
        }
      }

      if (bh.age >= bh.duration) {
        this.spawnShockwaveAt(bh.pos, 10.0, '#A855F7', 1.4);
        this.spawnShockwaveAt(bh.pos, 6.0, '#F5F3FF', 1.85);
        this.disposeGroup(bh.mesh);
        this.blackHoles.splice(i, 1);
      }
    }

    // 4. Update expanding shockwaves & flashes
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.elapsed += dt;
      const t = Math.min(1, sw.elapsed / sw.duration);
      const easeOut = 1 - Math.pow(1 - t, 3);
      sw.mesh.position.copy(sw.pos);
      sw.mesh.scale.setScalar(sw.startRadius + (sw.maxRadius - sw.startRadius) * easeOut);
      sw.mat.opacity = (1 - t) * 0.9;

      sw.flashMesh.position.copy(sw.pos);
      const flashT = Math.min(1, sw.elapsed / (sw.duration * 0.34));
      sw.flashMesh.scale.setScalar(sw.startRadius * (0.9 + flashT * 1.45));
      sw.flashMat.opacity = Math.max(0, (1 - flashT) * 0.72);

      if (t >= 1) {
        this.scene.remove(sw.mesh, sw.flashMesh);
        sw.mat.dispose();
        sw.flashMat.dispose();
        this.shockwaves.splice(i, 1);
      }
    }

    // 5. Update shattered debris fields (orbit + swirl + get sucked into active Black Holes!)
    for (const field of this.debrisByPlanet.values()) {
      field.age += dt;
      field.material.emissiveIntensity = Math.max(0.18, 1.55 * Math.exp(-field.age * 0.42));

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

        // Pull debris shards into any active Black Hole!
        if (this.blackHoles.length > 0) {
          _worldShard.set(
            parentPos.x + field.pos[i3],
            parentPos.y + field.pos[i3 + 1],
            parentPos.z + field.pos[i3 + 2]
          );
          for (let b = 0; b < this.blackHoles.length; b++) {
            const bh = this.blackHoles[b];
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
            field.vel[i3] += pull.ax * dt;
            field.vel[i3 + 1] += pull.ay * dt;
            field.vel[i3 + 2] += pull.az * dt;
          }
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

  private alignBeam(shot: ActiveBeam): void {
    _dir.subVectors(shot.endPoint, shot.origin);
    const len = Math.max(0.1, _dir.length());
    _mid.addVectors(shot.origin, shot.endPoint).multiplyScalar(0.5);
    shot.mesh.position.copy(_mid);
    _dir.divideScalar(len);
    shot.mesh.quaternion.setFromUnitVectors(_up, _dir);
    shot.mesh.scale.set(1, len, 1);
  }

  private disposeGroup(group: THREE.Group): void {
    this.scene.remove(group);
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => m.dispose());
        } else {
          mat.dispose();
        }
      }
    });
  }

  public dispose(): void {
    this.clearAll();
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
    this.shockRingGeo.dispose();
    this.flashSphereGeo.dispose();
    this.shardGeo.dispose();
    this.crackShellGeo.dispose();
    this.missileGeo.dispose();
  }
}
