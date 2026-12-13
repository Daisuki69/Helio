import * as THREE from 'three';
import type { BuiltPlanet } from './builders';
import {
  createOrbitalFxPools,
  MAX_ORBITAL_EJECTA_COUNT,
  type PooledEjectaBurst,
  type PooledOrbitalBeam,
  type PooledOrbitalBlackHole,
  type PooledOrbitalProjectile,
  type PooledOrbitalShockwave,
} from './fxPool';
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

function createIrregularCrustShardGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Deterministic spatial perturbation so shared vertices move together cleanly
    const n1 = Math.sin(v.x * 3.7 + v.y * 5.1 + v.z * 2.9);
    const n2 = Math.cos(v.x * 6.3 - v.z * 4.4);
    const radial = 0.72 + 0.34 * n1 + 0.16 * n2;
    // Slightly flatten along Y like fractured tectonic crust plates
    v.multiplyScalar(radial);
    v.y *= 0.62;
    pos.setXYZ(i, v.x, v.y, v.z);
    // Underside (-Y) glows warmer incandescent magma compared to cooler crust top (+Y)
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
  private beams: PooledOrbitalBeam[] = [];
  private projectiles: PooledOrbitalProjectile[] = [];
  private ejectaBursts: PooledEjectaBurst[] = [];
  private blackHoles: PooledOrbitalBlackHole[] = [];
  private shockwaves: PooledOrbitalShockwave[] = [];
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
  private shockSphereGeo = new THREE.SphereGeometry(1, 32, 24);
  private flashSphereGeo = new THREE.SphereGeometry(1, 16, 12);
  private shardGeo = createIrregularCrustShardGeometry();
  private dustSpriteTex = createSoftDustSpriteTexture();
  private fallbackCoreGlowGeo = new THREE.SphereGeometry(1.018, 20, 16);

  private pools: ReturnType<typeof createOrbitalFxPools>;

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
    _dir.copy(direction).normalize();
    _right.crossVectors(_dir, _up);
    if (_right.lengthSq() < 0.0001) _right.set(1, 0, 0);
    _right.normalize();
    _orthoUp.crossVectors(_right, _dir).normalize();

    // 1. Solar Laser & Cryo Freeze Ray: precision continuous beams landing pixel-accurately under cursor!
    if (weaponId === 'solar-lance' || weaponId === 'cryo-ray') {
      const isCryo = weaponId === 'cryo-ray';
      const rayStart = cursorRayOrigin ?? origin;
      const rayVec = cursorRayDir ?? _dir;
      const hit = this.raycastIntactPlanet(rayStart, rayVec, 7200, planets, isPlanetIntact, 0.3);

      const beam = this.pools.beams.acquire();
      beam.coreMat.color.setHex(isCryo ? 0xecfeff : 0xfff7cc);
      beam.coreMat.opacity = 0.96;
      beam.sheathMat.color.setHex(isCryo ? 0x38bdf8 : 0xf97316);
      beam.sheathMat.opacity = isCryo ? 0.68 : 0.65;
      beam.origin.copy(origin);
      if (hit) {
        beam.endPoint.copy(hit.point);
      } else {
        _endFallback.copy(rayStart).addScaledVector(rayVec, 6400);
        beam.endPoint.copy(_endFallback);
      }
      beam.duration = 0.19;
      this.alignBeam(beam);
      this.scene.add(beam.mesh);
      this.beams.push(beam);

      if (hit) {
        _impulseVec.copy(_dir).multiplyScalar(0.28);
        onHitPlanet(
          hit.planet,
          weaponId,
          damage,
          accentHex,
          isCryo ? _zeroVec : _impulseVec,
          hit.point,
          _dir
        );
      }
      return;
    }

    // 2. Plasma Gatling: twin alternating rapid-fire plasma autocannon
    if (weaponId === 'plasma-gatling') {
      this.gatlingSide *= -1;
      const spreadX = (Math.random() - 0.5) * 0.028;
      const spreadY = (Math.random() - 0.5) * 0.028;
      _boltDir
        .copy(_dir)
        .addScaledVector(_right, spreadX)
        .addScaledVector(_orthoUp, spreadY)
        .normalize();

      const pr = this.pools.projectiles['plasma-gatling'].acquire();
      pr.pos.copy(origin).addScaledVector(_right, this.gatlingSide * 0.95);
      pr.vel.copy(_boltDir).multiplyScalar(1550);
      pr.mesh.position.copy(pr.pos);
      pr.mesh.quaternion.setFromUnitVectors(_up, _boltDir);
      pr.maxAge = 2.6;
      pr.hitRadius = 7.5;
      pr.damage = damage;
      pr.impulseStrength = 28;
      pr.splashRadius = 0;
      pr.accentHex = accentHex;
      this.scene.add(pr.mesh);
      this.projectiles.push(pr);
      return;
    }

    // 3. Railgun: piercing hypervelocity lance that punches straight through multiple planets
    if (weaponId === 'railgun') {
      const pr = this.pools.projectiles.railgun.acquire();
      pr.pos.copy(origin);
      pr.vel.copy(_dir).multiplyScalar(2200);
      pr.mesh.position.copy(origin);
      pr.mesh.quaternion.setFromUnitVectors(_up, _dir);
      pr.maxAge = 2.4;
      pr.hitRadius = 10.0;
      pr.damage = damage;
      pr.impulseStrength = 68;
      pr.splashRadius = 0;
      pr.accentHex = accentHex;
      pr.piercing = true;
      this.scene.add(pr.mesh);
      this.projectiles.push(pr);
      return;
    }

    // 4. Meteor Strike: volley of 5 blazing volcanic asteroids that smash deep craters
    if (weaponId === 'meteor-barrage') {
      for (let k = 0; k < 5; k++) {
        const angle = (k / 5) * Math.PI * 2 + Math.random() * 0.4;
        const spread = k === 0 ? 0.006 : 0.036 + Math.random() * 0.03;
        _subDir
          .copy(_dir)
          .addScaledVector(_right, Math.cos(angle) * spread)
          .addScaledVector(_orthoUp, Math.sin(angle) * spread)
          .normalize();

        const pr = this.pools.projectiles['meteor-barrage'].acquire();
        if (pr.innerMesh) {
          pr.innerMesh.scale.setScalar(0.7 + Math.random() * 0.45);
        }
        pr.pos.copy(origin).addScaledVector(_right, (Math.random() - 0.5) * 0.8);
        pr.vel.copy(_subDir).multiplyScalar(860 + Math.random() * 180);
        pr.mesh.position.copy(pr.pos);
        pr.maxAge = 3.2;
        pr.hitRadius = 6.5;
        pr.damage = damage;
        pr.impulseStrength = 22;
        pr.splashRadius = 0;
        pr.accentHex = accentHex;
        this.scene.add(pr.mesh);
        this.projectiles.push(pr);
      }
      return;
    }

    // 5. Homing Swarm: 4 curving smart emerald micro-missiles that bend toward nearest intact planet
    if (weaponId === 'homing-swarm') {
      for (let k = 0; k < 4; k++) {
        const side = k % 2 === 0 ? -1 : 1;
        const vert = k < 2 ? 0.24 : -0.18;
        _subDir
          .copy(_dir)
          .addScaledVector(_right, side * (0.28 + Math.random() * 0.14))
          .addScaledVector(_orthoUp, vert + (Math.random() - 0.5) * 0.1)
          .normalize();

        const pr = this.pools.projectiles['homing-swarm'].acquire();
        pr.pos.copy(origin).addScaledVector(_right, side * 1.5);
        pr.vel.copy(_subDir).multiplyScalar(760);
        pr.mesh.position.copy(pr.pos);
        pr.mesh.quaternion.setFromUnitVectors(_up, _subDir);
        pr.maxAge = 3.6;
        pr.hitRadius = 6.5;
        pr.damage = damage;
        pr.impulseStrength = 20;
        pr.splashRadius = 0;
        pr.accentHex = accentHex;
        pr.homingSpeed = 980;
        this.scene.add(pr.mesh);
        this.projectiles.push(pr);
      }
      return;
    }

    // 6. Antimatter Nova: crimson warhead with twin gyro rings and massive multi-planet blast
    if (weaponId === 'nova-bomb') {
      const pr = this.pools.projectiles['nova-bomb'].acquire();
      pr.pos.copy(origin);
      pr.vel.copy(_dir).multiplyScalar(920);
      pr.mesh.position.copy(origin);
      pr.maxAge = 2.0;
      pr.hitRadius = 11.0;
      pr.damage = damage;
      pr.impulseStrength = 80;
      pr.splashRadius = 420.0;
      pr.accentHex = accentHex;
      this.scene.add(pr.mesh);
      this.projectiles.push(pr);
      return;
    }

    // 7. Black Hole: spawns persistent gravitational singularity pulling planets & devouring debris
    const hit = this.raycastIntactPlanet(origin, _dir, 4400, planets, isPlanetIntact, 20.0);

    // Cap simultaneous black holes to 3 for crisp visuals & software WebGL budget
    if (this.blackHoles.length >= 3) {
      const oldest = this.blackHoles.shift()!;
      this.pools.blackHoles.release(oldest);
    }

    const bh = this.pools.blackHoles.acquire();
    if (hit) {
      bh.pos.copy(hit.point).addScaledVector(_dir, -38.0);
      bh.vel.set(0, 0, 0);
    } else {
      bh.pos.copy(origin).addScaledVector(_dir, 580);
      bh.vel.copy(_dir).multiplyScalar(120);
    }
    bh.mesh.position.copy(bh.pos);
    bh.mesh.scale.setScalar(1.2);
    bh.duration = 4.8;
    bh.eventHorizon = 52;
    bh.pullRange = 760;
    bh.pullStrength = 420;
    bh.dps = damage;
    this.scene.add(bh.mesh);
    this.blackHoles.push(bh);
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
      // Clean up any legacy fallback halo if present
      const existing = this.crackHalos.get(target.data.id);
      if (existing) {
        existing.mesh.parent?.remove(existing.mesh);
        existing.mat.dispose();
        this.crackHalos.delete(target.data.id);
      }
      return;
    }

    // Non-spherical custom sculpted body fallback (soft non-wireframe incandescent fissure aura)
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

    const count = 96;
    const baseRadius = Math.max(0.45, target.data.radiusVisual);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.12,
      vertexColors: true,
      emissive: new THREE.Color(0xff5a1f),
      emissiveIntensity: 1.85,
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
    const darkRock = new THREE.Color(0x282220);

    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const sinPhi = Math.sqrt(Math.max(0, 1 - u * u));
      const dx = sinPhi * Math.cos(theta);
      const dy = u * 0.72;
      const dz = sinPhi * Math.sin(theta);

      const startR = baseRadius * (0.14 + Math.random() * 0.68);
      pos[i * 3] = dx * startR;
      pos[i * 3 + 1] = dy * startR;
      pos[i * 3 + 2] = dz * startR;

      const speed = baseRadius * (1.35 + Math.random() * 3.15);
      const swirl = (Math.random() - 0.5) * 1.25;
      vel[i * 3] = dx * speed - dz * swirl;
      vel[i * 3 + 1] = dy * speed * 0.72;
      vel[i * 3 + 2] = dz * speed + dx * swirl;

      rot[i * 3] = Math.random() * Math.PI * 2;
      rot[i * 3 + 1] = Math.random() * Math.PI * 2;
      rot[i * 3 + 2] = Math.random() * Math.PI * 2;

      spin[i * 3] = (Math.random() - 0.5) * 4.8;
      spin[i * 3 + 1] = (Math.random() - 0.5) * 4.8;
      spin[i * 3 + 2] = (Math.random() - 0.5) * 4.8;

      // Multi-scale irregular tectonic chunks: a few huge continent slabs + medium boulders + fine fragments
      const sizeRoll = Math.random();
      const s =
        sizeRoll > 0.88
          ? baseRadius * (0.24 + Math.random() * 0.14)
          : sizeRoll > 0.45
            ? baseRadius * (0.10 + Math.random() * 0.11)
            : baseRadius * (0.045 + Math.random() * 0.055);
      scales[i * 3] = s * (0.72 + Math.random() * 0.65);
      scales[i * 3 + 1] = s * (0.58 + Math.random() * 0.55);
      scales[i * 3 + 2] = s * (0.72 + Math.random() * 0.65);

      if (i % 4 === 0) {
        _color.copy(magmaCol);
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

    // Expanding incandescent dust & silicate vapor cloud halo
    const dustCount = 160;
    const dustPos = new Float32Array(dustCount * 3);
    const dustVel = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const sp = Math.sqrt(Math.max(0, 1 - u * u));
      const dx = sp * Math.cos(th);
      const dy = u * 0.8;
      const dz = sp * Math.sin(th);
      const sr = baseRadius * (0.2 + Math.random() * 0.85);
      dustPos[i * 3] = dx * sr;
      dustPos[i * 3 + 1] = dy * sr;
      dustPos[i * 3 + 2] = dz * sr;
      const dSpd = baseRadius * (0.75 + Math.random() * 1.9);
      dustVel[i * 3] = dx * dSpd;
      dustVel[i * 3 + 1] = dy * dSpd;
      dustVel[i * 3 + 2] = dz * dSpd;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      map: this.dustSpriteTex,
      color: new THREE.Color(target.data.swatchColor).lerp(new THREE.Color(0xff9a52), 0.45),
      size: baseRadius * 0.88,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    dustPoints.frustumCulled = false;
    target.rootGroup.add(dustPoints);

    const vaporMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(target.data.atmosphereColor ?? '#fb923c'),
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const vaporShell = new THREE.Mesh(this.flashSphereGeo, vaporMat);
    vaporShell.scale.setScalar(baseRadius * 1.08);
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
    for (let i = 0; i < this.beams.length; i++) {
      this.pools.beams.release(this.beams[i]);
    }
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
        this.pools.beams.release(b);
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
        _dir.copy(pr.vel).normalize();
        for (let j = 0; j < planets.length; j++) {
          const pl = planets[j];
          if (!isPlanetIntact(pl.data.id)) continue;
          _toPlanet.subVectors(pl.rootGroup.position, pr.pos);
          const dist = _toPlanet.length();
          if (dist < 0.5 || dist > 450) continue;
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
          _curDir.lerp(_toPlanet, Math.min(1, dt * 6.8)).normalize();
          pr.vel.copy(_curDir).multiplyScalar(pr.homingSpeed);
          pr.mesh.quaternion.setFromUnitVectors(_up, _curDir);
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
        if (pr.piercing && pr.hitIds.has(pl.data.id)) continue;
        const r =
          pl.data.radiusVisual * (pl.data.shapeVariant === 'phallic' ? 1.45 : 1.03) + pr.hitRadius;
        if (pr.pos.distanceToSquared(pl.rootGroup.position) <= r * r) {
          hitPlanet = pl;
          break;
        }
      }

      const expired = pr.age >= pr.maxAge;
      if (hitPlanet || (expired && pr.weaponId === 'nova-bomb')) {
        _velDir.copy(pr.vel).normalize();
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
              if (_impactPos.lengthSq() < 0.01) _impactPos.copy(_velDir);
              else _impactPos.normalize();
              _impulseVec.copy(_impactPos).multiplyScalar(pr.impulseStrength * falloff);
              onHitPlanet(
                pl,
                pr.weaponId,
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
            hitPlanet.data.radiusVisual * 0.48,
            pr.accentHex,
            0.82,
            hitPlanet.rootGroup.position,
            hitPlanet.data.radiusVisual
          );
          _impulseVec.copy(_velDir).multiplyScalar(pr.impulseStrength);
          onHitPlanet(
            hitPlanet,
            pr.weaponId,
            pr.damage,
            pr.accentHex,
            _impulseVec,
            pr.pos,
            _velDir
          );
          if (pr.piercing) {
            pr.hitIds.add(hitPlanet.data.id);
            continue;
          }
        }

        this.pools.projectiles[pr.weaponId].release(pr);
        this.projectiles.splice(i, 1);
      } else if (expired) {
        this.pools.projectiles[pr.weaponId].release(pr);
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
        this.pools.ejectaBursts.release(ej);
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
          _impulseVec.set(pull.ax * 0.05, pull.ay * 0.05, pull.az * 0.05);
          onHitPlanet(
            pl,
            'black-hole',
            bh.dps * dt * 3.8,
            '#A855F7',
            _impulseVec,
            bh.pos,
            _dir
          );
        } else if (pull.dist < bh.pullRange * 0.45) {
          onHitPlanet(
            pl,
            'black-hole',
            bh.dps * dt * 0.85,
            '#A855F7',
            _zeroVec,
            bh.pos,
            _dir
          );
        }
      }

      if (bh.age >= bh.duration) {
        this.spawnShockwaveAt(bh.pos, 10.0, '#A855F7', 1.4);
        this.spawnShockwaveAt(bh.pos, 6.0, '#F5F3FF', 1.85);
        this.pools.blackHoles.release(bh);
        this.blackHoles.splice(i, 1);
      }
    }

    // 4. Update expanding shockwaves & flashes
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

    // 5. Update shattered debris fields (orbit + swirl + cooling incandescent glow + vapor halo)
    for (const field of this.debrisByPlanet.values()) {
      field.age += dt;
      // Blackbody cooling of incandescent debris undersides over ~6-8 seconds
      const heat = Math.exp(-field.age * 0.45);
      field.material.emissiveIntensity = Math.max(0.05, 1.85 * heat);
      field.material.emissive.setRGB(
        1.0 * Math.max(0.25, heat),
        0.38 * heat * heat,
        0.08 * heat * heat * heat
      );

      // Expanding vapor shell & drifting dust cloud halo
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

  private alignBeam(shot: PooledOrbitalBeam): void {
    _dir.subVectors(shot.endPoint, shot.origin);
    const len = Math.max(0.1, _dir.length());
    _mid.addVectors(shot.origin, shot.endPoint).multiplyScalar(0.5);
    shot.mesh.position.copy(_mid);
    _dir.divideScalar(len);
    shot.mesh.quaternion.setFromUnitVectors(_up, _dir);
    shot.mesh.scale.set(1, len, 1);
  }

  public dispose(): void {
    this.clearAll();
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
