import * as THREE from 'three';
import {
  stepBallisticRound,
  type BallisticRound,
  type PlanetBallisticEnv,
} from './ballistics';
import type { SurfaceCylinderCollider } from './collisions';
import {
  createSurfaceFxPools,
  MAX_BLOOD_BURST_DROPLETS,
  type PooledBloodBurst,
  type PooledBloodPool,
  type PooledFlamePuff,
  type PooledStickyC4,
  type PooledSurfaceAntiGravField,
  type PooledSurfaceArcBolt,
  type PooledSurfaceBeam,
  type PooledSurfaceBolt,
  type PooledSurfaceDebris,
  type PooledSurfaceDisc,
  type PooledSurfaceMiniNuke,
  type PooledSurfaceMushroom,
  type PooledSurfaceRing,
  type PooledSurfaceSkyMeteor,
  type PooledSurfaceVortexOrb,
} from './fxPool';
import { createVolcanicAsteroidGeometry } from './orbitalWeaponModels';
import { stepBallisticProjectile, stepRicochetDisc } from './surfaceWeaponMechanics';

const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _startPos = new THREE.Vector3();
const _discPos = new THREE.Vector3();
const _discVel = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _instColor = new THREE.Color();
const _bulletVelDir = new THREE.Vector3();
const _bulletQuat = new THREE.Quaternion();

function createSculptedBulletGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.42),
    new THREE.Vector2(0.055, -0.40),
    new THREE.Vector2(0.058, -0.14),
    new THREE.Vector2(0.050, -0.10),
    new THREE.Vector2(0.058, -0.06),
    new THREE.Vector2(0.058, 0.12),
    new THREE.Vector2(0.044, 0.28),
    new THREE.Vector2(0.022, 0.40),
    new THREE.Vector2(0.0, 0.48),
  ];
  return new THREE.LatheGeometry(pts, 10);
}

function createBulletTextures(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 64;
  const h = 128;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const ctx = albedoCanvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#ffe8b6');
  grad.addColorStop(0.28, '#d97706');
  grad.addColorStop(0.45, '#b45309');
  grad.addColorStop(0.50, '#1e293b');
  grad.addColorStop(0.55, '#eab308');
  grad.addColorStop(0.84, '#ca8a04');
  grad.addColorStop(1.0, '#fef08a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
  for (let x = 0; x < w; x += 6) {
    ctx.fillRect(x, 60, 2, 10);
  }
  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const eCtx = emCanvas.getContext('2d')!;
  const eGrad = eCtx.createLinearGradient(0, 0, 0, h);
  eGrad.addColorStop(0.0, '#444444');
  eGrad.addColorStop(0.65, '#111111');
  eGrad.addColorStop(0.85, '#cccccc');
  eGrad.addColorStop(1.0, '#ffffff');
  eCtx.fillStyle = eGrad;
  eCtx.fillRect(0, 0, w, h);
  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { map, emissiveMap };
}

interface ActiveOrbitalStrike {
  x: number;
  y: number;
  z: number;
  elapsed: number;
  delay: number;
  impacted: boolean;
  beaconMesh: THREE.Mesh;
  beaconMat: THREE.MeshBasicMaterial;
  beamMesh: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
}

export class SurfaceWeaponFx {
  private scene: THREE.Scene;
  private bolts: PooledSurfaceBolt[] = [];
  private rings: PooledSurfaceRing[] = [];
  private beams: PooledSurfaceBeam[] = [];
  private vortexOrbs: PooledSurfaceVortexOrb[] = [];
  private antiGravFields: PooledSurfaceAntiGravField[] = [];
  private meteors: PooledSurfaceSkyMeteor[] = [];
  private discs: PooledSurfaceDisc[] = [];
  private arcBolts: PooledSurfaceArcBolt[] = [];
  private miniNukes: PooledSurfaceMiniNuke[] = [];
  private mushrooms: PooledSurfaceMushroom[] = [];
  private bloodBursts: PooledBloodBurst[] = [];
  private bloodPools: PooledBloodPool[] = [];
  private debrisChunks: PooledSurfaceDebris[] = [];
  private flamePuffs: PooledFlamePuff[] = [];
  private c4Charges: PooledStickyC4[] = [];
  private ballisticRounds: BallisticRound[] = [];
  private orbitalStrikes: ActiveOrbitalStrike[] = [];

  private bulletGeo: THREE.LatheGeometry;
  private bulletTex: { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture };
  private bulletMat: THREE.MeshStandardMaterial;
  private bulletBatch: THREE.InstancedMesh;
  private strikeBeaconGeo = new THREE.CylinderGeometry(0.06, 0.06, 180, 8, 1, true);
  private strikeBeamGeo = new THREE.CylinderGeometry(2.4, 3.2, 220, 16, 1, true);

  private grapplePositions = new Float32Array(2 * 3);
  private grappleLine: THREE.Line;
  private grappleAnchorMesh: THREE.Mesh;
  private grappleMat: THREE.LineBasicMaterial;
  private grappleAnchorMat: THREE.MeshBasicMaterial;
  private grappleAnchorGeo = new THREE.TorusGeometry(0.32, 0.06, 8, 18);

  private boltGeo = new THREE.CylinderGeometry(0.045, 0.09, 0.95, 8);
  private ringGeo = new THREE.RingGeometry(0.76, 1.0, 32);
  private beamCoreGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 12, 1, true);
  private beamSheathGeo = new THREE.CylinderGeometry(0.095, 0.095, 1, 14, 1, true);
  private vortexCoreGeo = new THREE.SphereGeometry(0.36, 24, 18);
  private vortexRingGeo = new THREE.TorusGeometry(0.86, 0.055, 12, 36);
  private antiGravDomeGeo = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
  private meteorRockGeo = createVolcanicAsteroidGeometry();
  private meteorGlowGeo = new THREE.SphereGeometry(0.95, 12, 10);

  private pools: ReturnType<typeof createSurfaceFxPools>;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.ringGeo.rotateX(-Math.PI / 2);
    this.meteorRockGeo.scale(0.62, 0.62, 0.62);
    this.pools = createSurfaceFxPools({
      boltGeo: this.boltGeo,
      ringGeo: this.ringGeo,
      beamCoreGeo: this.beamCoreGeo,
      beamSheathGeo: this.beamSheathGeo,
      vortexCoreGeo: this.vortexCoreGeo,
      vortexRingGeo: this.vortexRingGeo,
      antiGravDomeGeo: this.antiGravDomeGeo,
      meteorRockGeo: this.meteorRockGeo,
      meteorGlowGeo: this.meteorGlowGeo,
    });
    this.scene.add(
      this.pools.bloodPoolBatch,
      this.pools.debrisBatch,
      this.pools.flamePuffBatch
    );

    this.bulletGeo = createSculptedBulletGeometry();
    this.bulletTex = createBulletTextures();
    this.bulletMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.bulletTex.map,
      emissiveMap: this.bulletTex.emissiveMap,
      emissive: 0xffffff,
      emissiveIntensity: 1.8,
      metalness: 0.72,
      roughness: 0.24,
    });
    this.bulletBatch = new THREE.InstancedMesh(this.bulletGeo, this.bulletMat, 160);
    this.bulletBatch.count = 0;
    this.bulletBatch.frustumCulled = false;
    const initBCol = new THREE.Color(0xffffff);
    for (let i = 0; i < 160; i++) this.bulletBatch.setColorAt(i, initBCol);
    if (this.bulletBatch.instanceColor) this.bulletBatch.instanceColor.needsUpdate = true;
    this.scene.add(this.bulletBatch);
    this.strikeBeaconGeo.translate(0, 90, 0);
    this.strikeBeamGeo.translate(0, 110, 0);

    const grappleGeo = new THREE.BufferGeometry();
    grappleGeo.setAttribute('position', new THREE.BufferAttribute(this.grapplePositions, 3));
    this.grappleMat = new THREE.LineBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
    });
    this.grappleLine = new THREE.Line(grappleGeo, this.grappleMat);
    this.grappleLine.frustumCulled = false;
    this.grappleLine.visible = false;
    this.grappleAnchorMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.grappleAnchorMesh = new THREE.Mesh(this.grappleAnchorGeo, this.grappleAnchorMat);
    this.grappleAnchorMesh.visible = false;
    this.scene.add(this.grappleLine, this.grappleAnchorMesh);
  }

  public spawnPulseBolt(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    impulse: number,
    splashRadius: number,
    colorHex = 0x38bdf8,
    speed = 48
  ): void {
    const b = this.pools.bolts.acquire();
    b.mat.color.setHex(colorHex);
    b.mat.opacity = 0.96;
    b.mesh.position.copy(origin);
    _dir.copy(direction).normalize();
    b.mesh.quaternion.setFromUnitVectors(_up, _dir);
    b.pos.copy(origin);
    b.vel.copy(_dir).multiplyScalar(speed);
    b.maxAge = 1.5;
    b.impulse = impulse;
    b.splashRadius = splashRadius;
    this.scene.add(b.mesh);
    this.bolts.push(b);
  }

  public spawnAntiGravField(center: THREE.Vector3, radius: number): void {
    if (this.antiGravFields.length >= 2) {
      const old = this.antiGravFields.shift()!;
      this.pools.antiGravFields.release(old);
    }

    const field = this.pools.antiGravFields.acquire();
    field.domeMesh.scale.setScalar(radius * 0.62);
    field.ringMesh.scale.setScalar(radius * 0.62);
    field.ringMesh.position.y = 0.14;
    field.mesh.position.copy(center);
    field.pos.copy(center);
    field.duration = 3.6;
    field.radius = radius;
    this.scene.add(field.mesh);
    this.antiGravFields.push(field);
  }

  public spawnColoredBeam(
    origin: THREE.Vector3,
    endPoint: THREE.Vector3,
    sheathHex: number,
    coreHex = 0xffffff,
    widthScale = 1,
    duration = 0.22
  ): void {
    const beam = this.pools.beams.acquire();
    beam.coreMat.color.setHex(coreHex);
    beam.sheathMat.color.setHex(sheathHex);
    _dir.subVectors(endPoint, origin);
    const len = Math.max(0.1, _dir.length());
    _mid.addVectors(origin, endPoint).multiplyScalar(0.5);
    beam.mesh.position.copy(_mid);
    _dir.divideScalar(len);
    beam.mesh.quaternion.setFromUnitVectors(_up, _dir);
    beam.mesh.scale.set(widthScale, len, widthScale);
    beam.duration = duration;
    this.scene.add(beam.mesh);
    this.beams.push(beam);
  }

  public spawnCryoBeam(origin: THREE.Vector3, endPoint: THREE.Vector3): void {
    this.spawnColoredBeam(origin, endPoint, 0x22d3ee, 0xe0f2fe, 1, 0.19);
  }

  public spawnVortexOrb(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    radius: number,
    impulse: number
  ): void {
    // Cap active vortex orbs at 2 for clarity and performance
    if (this.vortexOrbs.length >= 2) {
      const old = this.vortexOrbs.shift()!;
      this.pools.vortexOrbs.release(old);
    }

    const vo = this.pools.vortexOrbs.acquire();
    vo.mesh.position.copy(origin);
    _dir.copy(direction).normalize();
    vo.pos.copy(origin);
    vo.vel.copy(_dir).multiplyScalar(24);
    vo.duration = 2.6;
    vo.radius = radius;
    vo.impulse = impulse;
    this.scene.add(vo.mesh);
    this.vortexOrbs.push(vo);
  }

  public spawnSkyMeteor(targetPos: THREE.Vector3, radius: number, impulse: number): void {
    _startPos.set(
      targetPos.x + (Math.random() - 0.5) * 9,
      targetPos.y + 26,
      targetPos.z + (Math.random() - 0.5) * 9
    );

    const meteor = this.pools.meteors.acquire();
    meteor.mesh.position.copy(_startPos);
    meteor.pos.copy(_startPos);
    const travelTime = 0.44;
    meteor.vel.copy(targetPos).sub(_startPos).divideScalar(travelTime);
    meteor.maxAge = 1.2;
    meteor.radius = radius;
    meteor.impulse = impulse;
    this.scene.add(meteor.mesh);
    this.meteors.push(meteor);
  }

  public spawnRing(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    startScale: number,
    endScale: number,
    duration: number,
    maxOpacity = 0.85,
    tiltX = 0,
    tiltZ = 0
  ): void {
    const r = this.pools.rings.acquire();
    r.mat.color.setHex(colorHex);
    r.mat.opacity = maxOpacity;
    r.mesh.position.set(x, y, z);
    r.mesh.rotation.set(tiltX, 0, tiltZ);
    r.mesh.scale.setScalar(startScale);
    r.duration = duration;
    r.startScale = startScale;
    r.endScale = endScale;
    r.maxOpacity = maxOpacity;
    this.scene.add(r.mesh);
    this.rings.push(r);
  }

  public spawnRicochetDisc(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    impulse: number,
    splashRadius: number
  ): void {
    if (this.discs.length >= 8) {
      const old = this.discs.shift()!;
      this.pools.ricochetDiscs.release(old);
    }
    const d = this.pools.ricochetDiscs.acquire();
    _dir.copy(direction).normalize();
    d.x = origin.x;
    d.y = origin.y;
    d.z = origin.z;
    d.vx = _dir.x * 34;
    d.vy = _dir.y * 34 + 1.8;
    d.vz = _dir.z * 34;
    d.bouncesLeft = 4;
    d.radius = 0.46;
    d.impulse = impulse;
    d.splashRadius = splashRadius;
    d.mesh.position.set(d.x, d.y, d.z);
    this.scene.add(d.mesh);
    this.discs.push(d);
  }

  public spawnLightningArc(
    start: THREE.Vector3,
    end: THREE.Vector3,
    colorHex = 0x93c5fd
  ): void {
    if (this.arcBolts.length >= 12) {
      const old = this.arcBolts.shift()!;
      this.pools.arcBolts.release(old);
    }
    const bolt = this.pools.arcBolts.acquire();
    bolt.mat.color.setHex(colorHex);
    bolt.duration = 0.24;
    const dist = start.distanceTo(end);
    const jitterAmp = Math.min(0.85, Math.max(0.18, dist * 0.08));
    for (let k = 0; k < 9; k++) {
      const t = k / 8;
      const edge = k === 0 || k === 8 ? 0 : 1;
      bolt.positions[k * 3] = start.x + (end.x - start.x) * t + (Math.random() - 0.5) * jitterAmp * edge;
      bolt.positions[k * 3 + 1] =
        start.y + (end.y - start.y) * t + (Math.random() - 0.5) * jitterAmp * edge;
      bolt.positions[k * 3 + 2] =
        start.z + (end.z - start.z) * t + (Math.random() - 0.5) * jitterAmp * edge;
    }
    (bolt.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.scene.add(bolt.line);
    this.arcBolts.push(bolt);
  }

  public spawnMiniNuke(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    impulse: number,
    blastRadius: number
  ): void {
    if (this.miniNukes.length >= 3) {
      const old = this.miniNukes.shift()!;
      this.pools.miniNukes.release(old);
    }
    const n = this.pools.miniNukes.acquire();
    _dir.copy(direction).normalize();
    n.x = origin.x;
    n.y = origin.y;
    n.z = origin.z;
    n.vx = _dir.x * 26;
    n.vy = _dir.y * 26 + 5.8;
    n.vz = _dir.z * 26;
    n.blastRadius = blastRadius;
    n.impulse = impulse;
    n.mesh.position.set(n.x, n.y, n.z);
    _discVel.set(n.vx, n.vy, n.vz).normalize();
    n.mesh.quaternion.setFromUnitVectors(_up, _discVel);
    this.scene.add(n.mesh);
    this.miniNukes.push(n);
  }

  public spawnSurfaceMushroom(pos: THREE.Vector3, baseScale = 5.4): void {
    if (this.mushrooms.length >= 3) {
      const old = this.mushrooms.shift()!;
      this.pools.surfaceMushrooms.release(old);
    }
    const m = this.pools.surfaceMushrooms.acquire();
    m.baseScale = baseScale;
    m.duration = 1.75;
    m.group.position.copy(pos);
    m.group.scale.setScalar(0.4);
    this.scene.add(m.group);
    this.mushrooms.push(m);
  }

  public setGrappleTether(
    active: boolean,
    start?: THREE.Vector3,
    end?: THREE.Vector3
  ): void {
    if (!active || !start || !end) {
      this.grappleLine.visible = false;
      this.grappleAnchorMesh.visible = false;
      return;
    }
    this.grapplePositions[0] = start.x;
    this.grapplePositions[1] = start.y;
    this.grapplePositions[2] = start.z;
    this.grapplePositions[3] = end.x;
    this.grapplePositions[4] = end.y;
    this.grapplePositions[5] = end.z;
    (this.grappleLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.grappleLine.visible = true;
    this.grappleAnchorMesh.position.copy(end);
    this.grappleAnchorMesh.rotation.y += 0.12;
    this.grappleAnchorMesh.visible = true;
  }

  public spawnBloodBurst(
    pos: THREE.Vector3,
    dir: THREE.Vector3,
    count = MAX_BLOOD_BURST_DROPLETS,
    colorHex = 0x991b1b
  ): void {
    if (this.bloodBursts.length >= 12) {
      const old = this.bloodBursts.shift()!;
      this.pools.bloodBursts.release(old);
    }
    const b = this.pools.bloodBursts.acquire();
    const n = Math.min(MAX_BLOOD_BURST_DROPLETS, Math.max(4, count));
    b.count = n;
    b.instanced.count = n;
    b.material.color.setHex(colorHex);
    b.duration = 0.65;
    _dir.copy(dir);
    if (_dir.lengthSq() < 1e-4) _dir.set(0, 1, 0);
    _dir.normalize();
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      b.pos[i3] = pos.x + (Math.random() - 0.5) * 0.22;
      b.pos[i3 + 1] = pos.y + (Math.random() - 0.5) * 0.22;
      b.pos[i3 + 2] = pos.z + (Math.random() - 0.5) * 0.22;
      const spd = 2.8 + Math.random() * 6.4;
      b.vel[i3] = (_dir.x * 0.65 + (Math.random() - 0.5) * 1.1) * spd;
      b.vel[i3 + 1] = (Math.max(0.15, _dir.y * 0.5) + 0.35 + Math.random() * 0.65) * spd;
      b.vel[i3 + 2] = (_dir.z * 0.65 + (Math.random() - 0.5) * 1.1) * spd;
      b.scales[i] = 0.55 + Math.random() * 1.15;
    }
    this.scene.add(b.instanced);
    this.bloodBursts.push(b);
  }

  public spawnBloodPool(
    x: number,
    y: number,
    z: number,
    targetScale = 1.05,
    colorHex = 0x5c070f
  ): void {
    if (this.bloodPools.length >= 48) {
      const old = this.bloodPools.shift()!;
      this.pools.bloodPools.release(old);
    }
    const p = this.pools.bloodPools.acquire();
    p.x = x;
    p.y = y + 0.04;
    p.z = z;
    p.rotY = Math.random() * Math.PI * 2;
    p.targetScale = targetScale * (0.85 + Math.random() * 0.35);
    p.colorHex = colorHex;
    this.bloodPools.push(p);
  }

  public spawnDebrisBurst(
    pos: THREE.Vector3,
    colorHex: number,
    count: number,
    speed: number,
    isGib = false
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.debrisChunks.length >= 96) {
        const old = this.debrisChunks.shift()!;
        this.pools.debrisChunks.release(old);
      }
      const d = this.pools.debrisChunks.acquire();
      d.colorHex = colorHex;
      d.x = pos.x + (Math.random() - 0.5) * (isGib ? 0.45 : 1.4);
      d.y = pos.y + Math.random() * (isGib ? 0.75 : 1.8);
      d.z = pos.z + (Math.random() - 0.5) * (isGib ? 0.45 : 1.4);
      const ang = Math.random() * Math.PI * 2;
      const horiz = (0.35 + Math.random() * 0.85) * speed;
      d.vx = Math.cos(ang) * horiz;
      d.vy = (0.45 + Math.random() * 0.85) * speed;
      d.vz = Math.sin(ang) * horiz;
      d.rx = (Math.random() - 0.5) * 14;
      d.ry = (Math.random() - 0.5) * 14;
      d.rz = (Math.random() - 0.5) * 14;
      const base = isGib ? 0.55 + Math.random() * 0.65 : 0.85 + Math.random() * 1.45;
      d.sx = base * (0.7 + Math.random() * 0.6);
      d.sy = base * (0.5 + Math.random() * 0.7);
      d.sz = base * (0.7 + Math.random() * 0.6);
      d.maxAge = isGib ? 18 : 14;
      this.debrisChunks.push(d);
    }
  }

  public spawnFlamePuff(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    speed = 15,
    startScale = 0.45,
    endScale = 2.15,
    jetTint = false
  ): void {
    if (this.flamePuffs.length >= 28) {
      const old = this.flamePuffs.shift()!;
      this.pools.flamePuffs.release(old);
    }
    const f = this.pools.flamePuffs.acquire();
    f.pos.copy(origin);
    _dir.copy(direction).normalize();
    f.vel.set(
      (_dir.x + (Math.random() - 0.5) * 0.24) * speed,
      (_dir.y + (jetTint ? -0.1 : 0.08) + (Math.random() - 0.5) * 0.2) * speed,
      (_dir.z + (Math.random() - 0.5) * 0.24) * speed
    );
    f.duration = jetTint ? 0.26 + Math.random() * 0.08 : 0.46 + Math.random() * 0.16;
    f.startScale = startScale;
    f.endScale = endScale;
    f.jetTint = jetTint;
    this.flamePuffs.push(f);
  }

  public spawnBallisticRound(round: BallisticRound): void {
    if (this.ballisticRounds.length >= 160) {
      this.ballisticRounds.shift();
    }
    this.ballisticRounds.push(round);
  }

  public spawnOrbitalStrikeBeacon(x: number, y: number, z: number): void {
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0xec4899,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beaconMesh = new THREE.Mesh(this.strikeBeaconGeo, beaconMat);
    beaconMesh.position.set(x, y, z);
    this.scene.add(beaconMesh);

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xf9a8d4,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamMesh = new THREE.Mesh(this.strikeBeamGeo, beamMat);
    beamMesh.position.set(x, y, z);
    beamMesh.visible = false;
    this.scene.add(beamMesh);

    this.spawnRing(x, y + 0.08, z, 0xec4899, 0.8, 12.5, 1.75, 0.9);
    this.orbitalStrikes.push({
      x,
      y,
      z,
      elapsed: 0,
      delay: 1.75,
      impacted: false,
      beaconMesh,
      beaconMat,
      beamMesh,
      beamMat,
    });
  }

  public updateBallistics(
    dt: number,
    env: PlanetBallisticEnv,
    groundHeightAt: (x: number, z: number) => number,
    maxRadius: number,
    onCheckRoundHit: (round: BallisticRound) => boolean,
    onGrenadeDetonate: (x: number, y: number, z: number) => void,
    onOrbitalImpact: (x: number, y: number, z: number) => void
  ): void {
    for (let i = this.ballisticRounds.length - 1; i >= 0; i--) {
      const r = this.ballisticRounds[i];
      const expired = stepBallisticRound(r, env, dt);
      let remove = expired;

      if (!remove && Math.hypot(r.x, r.z) > maxRadius * 1.25) {
        remove = true;
      }

      if (!remove && onCheckRoundHit(r)) {
        if (r.isGrenade) {
          onGrenadeDetonate(r.x, r.y, r.z);
          remove = true;
        } else if (r.penetrationLeft > 0) {
          r.penetrationLeft -= 1;
          r.damage = Math.round(r.damage * 0.78);
        } else {
          remove = true;
        }
      }

      if (!remove) {
        const gy = groundHeightAt(r.x, r.z);
        if (r.y <= gy + r.radius) {
          r.y = gy + r.radius;
          if (r.isGrenade && r.bouncesLeft > 0) {
            r.bouncesLeft -= 1;
            r.vy = Math.abs(r.vy) * 0.48;
            r.vx *= 0.68;
            r.vz *= 0.68;
            this.spawnRing(r.x, gy + 0.06, r.z, 0x10b981, 0.25, 1.8, 0.22, 0.72);
          } else if (r.isGrenade) {
            onGrenadeDetonate(r.x, gy + 0.2, r.z);
            remove = true;
          } else {
            this.spawnRing(r.x, gy + 0.05, r.z, r.colorHex, 0.16, 1.15, 0.2, 0.68);
            remove = true;
          }
        }
      }

      if (remove) {
        if (r.isGrenade && expired) {
          onGrenadeDetonate(r.x, r.y, r.z);
        }
        this.ballisticRounds.splice(i, 1);
      }
    }

    for (let i = 0; i < this.ballisticRounds.length; i++) {
      const r = this.ballisticRounds[i];
      const speed = Math.hypot(r.vx, r.vy, r.vz);
      if (speed > 0.1) {
        _bulletVelDir.set(r.vx / speed, r.vy / speed, r.vz / speed);
      } else {
        _bulletVelDir.set(0, 1, 0);
      }
      _bulletQuat.setFromUnitVectors(_up, _bulletVelDir);
      _dummy.position.set(r.x, r.y, r.z);
      _dummy.quaternion.copy(_bulletQuat);
      if (r.isGrenade) {
        _dummy.scale.set(2.4, 1.35, 2.4);
      } else {
        const stretch = Math.min(4.8, Math.max(1.25, speed * 0.022));
        const girth = r.penetrationLeft > 0 ? 1.5 : 1.1;
        _dummy.scale.set(girth, stretch, girth);
      }
      _dummy.updateMatrix();
      this.bulletBatch.setMatrixAt(i, _dummy.matrix);
      _instColor.setHex(r.colorHex);
      this.bulletBatch.setColorAt(i, _instColor);
    }
    this.bulletBatch.count = this.ballisticRounds.length;
    if (this.ballisticRounds.length > 0) {
      this.bulletBatch.instanceMatrix.needsUpdate = true;
      if (this.bulletBatch.instanceColor) this.bulletBatch.instanceColor.needsUpdate = true;
    }

    for (let i = this.orbitalStrikes.length - 1; i >= 0; i--) {
      const st = this.orbitalStrikes[i];
      st.elapsed += dt;
      if (!st.impacted) {
        const pulse = 0.5 + 0.5 * Math.sin(st.elapsed * 22);
        st.beaconMat.opacity = 0.45 + pulse * 0.5;
        st.beaconMesh.scale.set(1 + pulse * 0.6, 1, 1 + pulse * 0.6);
        if (st.elapsed >= st.delay) {
          st.impacted = true;
          st.beaconMesh.visible = false;
          st.beamMesh.visible = true;
          st.beamMat.opacity = 0.96;
          onOrbitalImpact(st.x, st.y, st.z);
        }
      } else {
        const post = st.elapsed - st.delay;
        const t = Math.min(1, post / 0.85);
        st.beamMat.opacity = (1 - t) * 0.96;
        const s = 1 + t * 1.4;
        st.beamMesh.scale.set(s, 1, s);
        if (t >= 1) {
          this.scene.remove(st.beaconMesh, st.beamMesh);
          st.beaconMat.dispose();
          st.beamMat.dispose();
          this.orbitalStrikes.splice(i, 1);
        }
      }
    }
  }

  public plantStickyC4(
    pos: THREE.Vector3,
    attachedNpcIdx = -1
  ): number {
    if (this.c4Charges.length >= 8) {
      const old = this.c4Charges.shift()!;
      this.pools.c4Charges.release(old);
    }
    const c = this.pools.c4Charges.acquire();
    c.x = pos.x;
    c.y = pos.y;
    c.z = pos.z;
    c.attachedNpcIdx = attachedNpcIdx;
    c.group.position.set(c.x, c.y, c.z);
    this.scene.add(c.group);
    this.c4Charges.push(c);
    return this.c4Charges.length;
  }

  public getPlantedC4Count(): number {
    return this.c4Charges.length;
  }

  public detonateAllC4(
    getNpcPos: (npcIdx: number, out: THREE.Vector3) => boolean,
    onDetonate: (pos: THREE.Vector3) => void
  ): number {
    const count = this.c4Charges.length;
    if (count === 0) return 0;
    const blastPoints: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const c = this.c4Charges[i];
      const pt = new THREE.Vector3(c.x, c.y, c.z);
      if (c.attachedNpcIdx >= 0) {
        getNpcPos(c.attachedNpcIdx, pt);
      }
      blastPoints.push(pt);
      this.pools.c4Charges.release(c);
    }
    this.c4Charges.length = 0;
    for (let i = 0; i < blastPoints.length; i++) {
      const pt = blastPoints[i];
      this.spawnSurfaceMushroom(pt, 3.6);
      this.spawnRing(pt.x, pt.y + 0.16, pt.z, 0xef4444, 0.5, 14.5, 0.62, 0.96);
      this.spawnRing(pt.x, pt.y + 0.65, pt.z, 0xfef08a, 0.4, 11.2, 0.5, 0.88);
      onDetonate(pt);
    }
    return count;
  }

  public clearAllDynamicFx(): void {
    for (let i = 0; i < this.bolts.length; i++) this.pools.bolts.release(this.bolts[i]);
    this.bolts.length = 0;
    for (let i = 0; i < this.beams.length; i++) this.pools.beams.release(this.beams[i]);
    this.beams.length = 0;
    for (let i = 0; i < this.vortexOrbs.length; i++) this.pools.vortexOrbs.release(this.vortexOrbs[i]);
    this.vortexOrbs.length = 0;
    for (let i = 0; i < this.antiGravFields.length; i++) {
      this.pools.antiGravFields.release(this.antiGravFields[i]);
    }
    this.antiGravFields.length = 0;
    for (let i = 0; i < this.meteors.length; i++) this.pools.meteors.release(this.meteors[i]);
    this.meteors.length = 0;
    for (let i = 0; i < this.discs.length; i++) this.pools.ricochetDiscs.release(this.discs[i]);
    this.discs.length = 0;
    for (let i = 0; i < this.arcBolts.length; i++) this.pools.arcBolts.release(this.arcBolts[i]);
    this.arcBolts.length = 0;
    for (let i = 0; i < this.miniNukes.length; i++) this.pools.miniNukes.release(this.miniNukes[i]);
    this.miniNukes.length = 0;
    for (let i = 0; i < this.mushrooms.length; i++) {
      this.pools.surfaceMushrooms.release(this.mushrooms[i]);
    }
    this.mushrooms.length = 0;
    for (let i = 0; i < this.rings.length; i++) this.pools.rings.release(this.rings[i]);
    this.rings.length = 0;
    for (let i = 0; i < this.bloodBursts.length; i++) this.pools.bloodBursts.release(this.bloodBursts[i]);
    this.bloodBursts.length = 0;
    for (let i = 0; i < this.bloodPools.length; i++) this.pools.bloodPools.release(this.bloodPools[i]);
    this.bloodPools.length = 0;
    this.pools.bloodPoolBatch.count = 0;
    for (let i = 0; i < this.debrisChunks.length; i++) this.pools.debrisChunks.release(this.debrisChunks[i]);
    this.debrisChunks.length = 0;
    this.pools.debrisBatch.count = 0;
    for (let i = 0; i < this.flamePuffs.length; i++) this.pools.flamePuffs.release(this.flamePuffs[i]);
    this.flamePuffs.length = 0;
    this.pools.flamePuffBatch.count = 0;
    for (let i = 0; i < this.c4Charges.length; i++) this.pools.c4Charges.release(this.c4Charges[i]);
    this.c4Charges.length = 0;
    this.ballisticRounds.length = 0;
    this.bulletBatch.count = 0;
    for (let i = 0; i < this.orbitalStrikes.length; i++) {
      const st = this.orbitalStrikes[i];
      this.scene.remove(st.beaconMesh, st.beamMesh);
      st.beaconMat.dispose();
      st.beamMat.dispose();
    }
    this.orbitalStrikes.length = 0;
    this.setGrappleTether(false);
  }

  public update(
    dt: number,
    groundHeightAt: (x: number, z: number) => number,
    checkBoltHit: (
      pos: THREE.Vector3,
      vel: THREE.Vector3,
      impulse: number,
      splashRadius: number
    ) => boolean,
    onVortexPull: (pos: THREE.Vector3, radius: number, dt: number) => void,
    onVortexDetonate: (pos: THREE.Vector3, radius: number, impulse: number) => void,
    onMeteorImpact: (pos: THREE.Vector3, radius: number, impulse: number) => void,
    onAntiGravLift?: (pos: THREE.Vector3, radius: number, dt: number) => void,
    staticColliders: readonly SurfaceCylinderCollider[] = [],
    maxWorldRadius = 52,
    gravityAccel = 14.5,
    onDiscBounce?: () => void,
    onMiniNukeDetonate?: (pos: THREE.Vector3, radius: number, impulse: number) => void,
    checkDiscNpcHit?: (
      pos: THREE.Vector3,
      vel: THREE.Vector3,
      impulse: number,
      splashRadius: number
    ) => boolean,
    getNpcPos?: (npcIdx: number, out: THREE.Vector3) => boolean
  ): void {
    // 1. Advance pulse blaster bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += dt;
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);

      const gy = groundHeightAt(b.pos.x, b.pos.z);
      const hitNpcOrWall = checkBoltHit(b.pos, b.vel, b.impulse, b.splashRadius);
      const hitGround = b.pos.y <= gy + 0.1;

      if (hitNpcOrWall || hitGround || b.age >= b.maxAge) {
        if (hitNpcOrWall || hitGround) {
          this.spawnRing(
            b.pos.x,
            Math.max(gy + 0.08, b.pos.y),
            b.pos.z,
            b.mat.color.getHex(),
            0.35,
            b.splashRadius * 0.95,
            0.36,
            0.9
          );
        }
        this.pools.bolts.release(b);
        this.bolts.splice(i, 1);
      }
    }

    // 2. Fade cryo beam pulses
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const bm = this.beams[i];
      bm.age += dt;
      const fade = Math.max(0, 1 - bm.age / bm.duration);
      bm.coreMat.opacity = fade * 0.95;
      bm.sheathMat.opacity = fade * 0.55;
      if (bm.age >= bm.duration) {
        this.pools.beams.release(bm);
        this.beams.splice(i, 1);
      }
    }

    // 3. Advance hovering Vortex Orbs (pull NPCs into swirling zero-G orbit, then detonate!)
    for (let i = this.vortexOrbs.length - 1; i >= 0; i--) {
      const vo = this.vortexOrbs[i];
      vo.age += dt;
      vo.pos.addScaledVector(vo.vel, dt);
      vo.vel.multiplyScalar(Math.exp(-2.8 * dt));

      const gy = groundHeightAt(vo.pos.x, vo.pos.z);
      const hoverY = gy + 2.6;
      vo.pos.y += (hoverY - vo.pos.y) * Math.min(1, dt * 4.2);
      vo.mesh.position.copy(vo.pos);
      vo.ringMesh.rotation.z += dt * 9.5;
      vo.ringMesh.rotation.y += dt * 4.5;
      const pulse = 1 + Math.sin(vo.age * 12) * 0.12;
      vo.mesh.scale.setScalar(pulse);

      onVortexPull(vo.pos, vo.radius, dt);

      if (vo.age >= vo.duration) {
        this.spawnRing(vo.pos.x, gy + 0.25, vo.pos.z, 0xa855f7, 0.6, vo.radius * 0.85, 0.55, 0.95);
        this.spawnRing(vo.pos.x, vo.pos.y, vo.pos.z, 0xe9d5ff, 0.5, vo.radius * 0.65, 0.45, 0.85);
        onVortexDetonate(vo.pos, vo.radius, vo.impulse);
        this.pools.vortexOrbs.release(vo);
        this.vortexOrbs.splice(i, 1);
      }
    }

    // 3b. Advance Zero-G Anti-Gravity Bubbles
    for (let i = this.antiGravFields.length - 1; i >= 0; i--) {
      const f = this.antiGravFields[i];
      f.age += dt;
      f.mesh.rotation.y += dt * 1.1;
      const t = Math.min(1, f.age / f.duration);
      const env = t < 0.12 ? t / 0.12 : t > 0.85 ? Math.max(0.05, (1 - t) / 0.15) : 1;
      f.domeMat.opacity = 0.22 * env * (0.85 + Math.sin(f.age * 7) * 0.15);
      f.ringMesh.position.y = 0.2 + ((f.age * 1.8) % 3.4);
      onAntiGravLift?.(f.pos, f.radius, dt);

      if (f.age >= f.duration) {
        this.spawnRing(f.pos.x, f.pos.y + 0.3, f.pos.z, 0x34d399, 0.6, f.radius * 0.8, 0.45, 0.78);
        this.pools.antiGravFields.release(f);
        this.antiGravFields.splice(i, 1);
      }
    }

    // 4. Advance falling sky meteors
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.age += dt;
      m.pos.addScaledVector(m.vel, dt);
      m.mesh.position.copy(m.pos);
      m.mesh.rotation.x += dt * 7;
      m.mesh.rotation.y += dt * 5;

      const gy = groundHeightAt(m.pos.x, m.pos.z);
      if (m.pos.y <= gy + 0.35 || m.age >= m.maxAge) {
        m.pos.y = gy + 0.2;
        this.spawnRing(m.pos.x, gy + 0.16, m.pos.z, 0xf97316, 0.6, m.radius * 1.15, 0.62, 0.95);
        this.spawnRing(m.pos.x, gy + 0.72, m.pos.z, 0xfef08a, 0.4, m.radius * 0.85, 0.48, 0.85);
        onMeteorImpact(m.pos, m.radius, m.impulse);
        this.pools.meteors.release(m);
        this.meteors.splice(i, 1);
      }
    }

    for (let i = this.discs.length - 1; i >= 0; i--) {
      const d = this.discs[i];
      d.age += dt;
      if (d.hitCooldown > 0) d.hitCooldown -= dt;
      const step = stepRicochetDisc(d, dt, groundHeightAt, staticColliders, maxWorldRadius);
      d.mesh.position.set(d.x, d.y, d.z);
      d.ringMesh.rotation.y += dt * 16;

      if (step.bouncedGround || step.bouncedWall) {
        this.spawnRing(d.x, d.y + 0.08, d.z, 0xf59e0b, 0.22, 1.85, 0.28, 0.9);
        onDiscBounce?.();
      }

      if (d.hitCooldown <= 0 && checkDiscNpcHit) {
        _discPos.set(d.x, d.y, d.z);
        _discVel.set(d.vx, d.vy, d.vz);
        if (checkDiscNpcHit(_discPos, _discVel, d.impulse, d.splashRadius)) {
          d.hitCooldown = 0.14;
          this.spawnRing(d.x, d.y + 0.2, d.z, 0xfef08a, 0.28, 2.2, 0.28, 0.92);
        }
      }

      if (step.expired || d.age >= d.maxAge) {
        this.spawnRing(d.x, d.y + 0.1, d.z, 0xf59e0b, 0.3, 2.4, 0.32, 0.85);
        this.pools.ricochetDiscs.release(d);
        this.discs.splice(i, 1);
      }
    }

    for (let i = this.miniNukes.length - 1; i >= 0; i--) {
      const n = this.miniNukes[i];
      n.age += dt;
      const hitGround = stepBallisticProjectile(n, dt, gravityAccel, groundHeightAt);
      n.mesh.position.set(n.x, n.y, n.z);
      _discVel.set(n.vx, n.vy, n.vz);
      if (_discVel.lengthSq() > 0.01) {
        _discVel.normalize();
        n.mesh.quaternion.setFromUnitVectors(_up, _discVel);
      }
      let hitStructure = false;
      for (let c = 0; c < staticColliders.length; c++) {
        const col = staticColliders[c];
        if (n.y < col.baseY || n.y > col.topY) continue;
        const dx = n.x - col.x;
        const dz = n.z - col.z;
        if (dx * dx + dz * dz <= (col.radius + 0.35) * (col.radius + 0.35)) {
          hitStructure = true;
          break;
        }
      }
      if (hitGround || hitStructure || n.age >= n.maxAge) {
        _discPos.set(n.x, groundHeightAt(n.x, n.z), n.z);
        this.spawnSurfaceMushroom(_discPos, 5.6);
        this.spawnRing(n.x, _discPos.y + 0.22, n.z, 0xfef08a, 0.8, n.blastRadius * 1.18, 0.78, 0.96);
        this.spawnRing(n.x, _discPos.y + 1.1, n.z, 0xf97316, 0.6, n.blastRadius * 0.92, 0.68, 0.9);
        onMiniNukeDetonate?.(_discPos, n.blastRadius, n.impulse);
        this.pools.miniNukes.release(n);
        this.miniNukes.splice(i, 1);
      }
    }

    for (let i = this.mushrooms.length - 1; i >= 0; i--) {
      const m = this.mushrooms[i];
      m.age += dt;
      const t = Math.min(1, m.age / m.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      m.group.scale.setScalar(m.baseScale * (0.25 + ease * 1.15));
      m.capMesh.position.y = 0.75 + ease * 1.15;
      m.capMat.opacity = Math.max(0, (1 - t) * 0.92);
      m.stemMat.opacity = Math.max(0, (1 - t) * 0.78);
      if (t >= 1) {
        this.pools.surfaceMushrooms.release(m);
        this.mushrooms.splice(i, 1);
      }
    }

    for (let i = this.arcBolts.length - 1; i >= 0; i--) {
      const a = this.arcBolts[i];
      a.age += dt;
      const t = Math.min(1, a.age / a.duration);
      a.mat.opacity = Math.max(0, (1 - t) * 0.96);
      if (t >= 1) {
        this.pools.arcBolts.release(a);
        this.arcBolts.splice(i, 1);
      }
    }

    for (let i = this.bloodBursts.length - 1; i >= 0; i--) {
      const b = this.bloodBursts[i];
      b.age += dt;
      const t = Math.min(1, b.age / b.duration);
      for (let k = 0; k < b.count; k++) {
        const k3 = k * 3;
        b.vel[k3 + 1] -= gravityAccel * dt;
        b.pos[k3] += b.vel[k3] * dt;
        b.pos[k3 + 1] += b.vel[k3 + 1] * dt;
        b.pos[k3 + 2] += b.vel[k3 + 2] * dt;
        const gy = groundHeightAt(b.pos[k3], b.pos[k3 + 2]) + 0.05;
        if (b.pos[k3 + 1] < gy) {
          b.pos[k3 + 1] = gy;
          b.vel[k3] *= 0.4;
          b.vel[k3 + 1] = 0;
          b.vel[k3 + 2] *= 0.4;
        }
        _dummy.position.set(b.pos[k3], b.pos[k3 + 1], b.pos[k3 + 2]);
        _dummy.scale.setScalar(b.scales[k] * (1 - t * 0.55));
        _dummy.updateMatrix();
        b.instanced.setMatrixAt(k, _dummy.matrix);
      }
      b.instanced.instanceMatrix.needsUpdate = true;
      b.material.opacity = Math.max(0, (1 - t) * 0.96);
      if (t >= 1) {
        this.pools.bloodBursts.release(b);
        this.bloodBursts.splice(i, 1);
      }
    }

    const bpBatch = this.pools.bloodPoolBatch;
    for (let i = 0; i < this.bloodPools.length; i++) {
      const p = this.bloodPools[i];
      p.age += dt;
      const grow = Math.min(1, p.age / 0.45);
      const s = p.targetScale * (0.25 + 0.75 * (1 - Math.pow(1 - grow, 3)));
      p.y = groundHeightAt(p.x, p.z) + 0.04;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(0, p.rotY, 0);
      _dummy.scale.set(s, 1, s * 0.88);
      _dummy.updateMatrix();
      bpBatch.setMatrixAt(i, _dummy.matrix);
      _instColor.setHex(p.colorHex);
      bpBatch.setColorAt(i, _instColor);
    }
    bpBatch.count = this.bloodPools.length;
    if (this.bloodPools.length > 0) {
      bpBatch.instanceMatrix.needsUpdate = true;
      if (bpBatch.instanceColor) bpBatch.instanceColor.needsUpdate = true;
    }

    const dbBatch = this.pools.debrisBatch;
    for (let i = this.debrisChunks.length - 1; i >= 0; i--) {
      const d = this.debrisChunks[i];
      d.age += dt;
      if (!d.settled) {
        d.vy -= gravityAccel * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        const gy = groundHeightAt(d.x, d.z) + 0.14;
        if (d.y <= gy) {
          d.y = gy;
          if (Math.abs(d.vy) > 1.8) {
            d.vy = -d.vy * 0.36;
            d.vx *= 0.68;
            d.vz *= 0.68;
          } else {
            d.vy = 0;
            d.vx *= Math.exp(-9 * dt);
            d.vz *= Math.exp(-9 * dt);
            if (Math.hypot(d.vx, d.vz) < 0.12) {
              d.settled = true;
            }
          }
        }
        d.rotX += d.rx * dt;
        d.rotY += d.ry * dt;
        d.rotZ += d.rz * dt;
      } else {
        d.y = groundHeightAt(d.x, d.z) + 0.12;
      }
      if (d.age >= d.maxAge) {
        this.pools.debrisChunks.release(d);
        this.debrisChunks.splice(i, 1);
      }
    }
    for (let i = 0; i < this.debrisChunks.length; i++) {
      const d = this.debrisChunks[i];
      _dummy.position.set(d.x, d.y, d.z);
      _dummy.rotation.set(d.rotX, d.rotY, d.rotZ);
      _dummy.scale.set(d.sx, d.sy, d.sz);
      _dummy.updateMatrix();
      dbBatch.setMatrixAt(i, _dummy.matrix);
      _instColor.setHex(d.colorHex);
      dbBatch.setColorAt(i, _instColor);
    }
    dbBatch.count = this.debrisChunks.length;
    if (this.debrisChunks.length > 0) {
      dbBatch.instanceMatrix.needsUpdate = true;
      if (dbBatch.instanceColor) dbBatch.instanceColor.needsUpdate = true;
    }

    const fpBatch = this.pools.flamePuffBatch;
    for (let i = this.flamePuffs.length - 1; i >= 0; i--) {
      const f = this.flamePuffs[i];
      f.age += dt;
      const t = Math.min(1, f.age / f.duration);
      f.pos.addScaledVector(f.vel, dt);
      f.vel.multiplyScalar(Math.exp(-2.8 * dt));
      if (!f.jetTint) f.vel.y += 2.6 * dt;
      if (t >= 1) {
        this.pools.flamePuffs.release(f);
        this.flamePuffs.splice(i, 1);
      }
    }
    for (let i = 0; i < this.flamePuffs.length; i++) {
      const f = this.flamePuffs[i];
      const t = Math.min(1, f.age / f.duration);
      const s = f.startScale + (f.endScale - f.startScale) * t;
      _dummy.position.copy(f.pos);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      fpBatch.setMatrixAt(i, _dummy.matrix);
      const fade = Math.max(0, 1 - t);
      if (f.jetTint) {
        _instColor.setHex(t < 0.35 ? 0xe0f2fe : t < 0.72 ? 0x38bdf8 : 0xf97316);
      } else {
        _instColor.setHex(t < 0.3 ? 0xfef08a : t < 0.72 ? 0xf97316 : 0x7f1d1d);
      }
      _instColor.multiplyScalar(fade);
      fpBatch.setColorAt(i, _instColor);
    }
    fpBatch.count = this.flamePuffs.length;
    if (this.flamePuffs.length > 0) {
      fpBatch.instanceMatrix.needsUpdate = true;
      if (fpBatch.instanceColor) fpBatch.instanceColor.needsUpdate = true;
    }

    for (let i = 0; i < this.c4Charges.length; i++) {
      const c = this.c4Charges[i];
      c.age += dt;
      if (c.attachedNpcIdx >= 0 && getNpcPos) {
        if (getNpcPos(c.attachedNpcIdx, _discPos)) {
          c.x = _discPos.x;
          c.y = _discPos.y;
          c.z = _discPos.z;
          c.group.position.set(c.x, c.y, c.z);
        } else {
          c.attachedNpcIdx = -1;
          c.y = groundHeightAt(c.x, c.z) + 0.08;
          c.group.position.set(c.x, c.y, c.z);
        }
      }
      const blink = Math.sin(c.age * 16) > 0;
      c.ledMat.color.setHex(blink ? 0xef4444 : 0x450a0a);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      const t = Math.min(1, r.age / r.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(r.startScale + (r.endScale - r.startScale) * ease);
      r.mat.opacity = (1 - t) * r.maxOpacity;
      if (t >= 1) {
        this.pools.rings.release(r);
        this.rings.splice(i, 1);
      }
    }
  }

  public dispose(): void {
    this.clearAllDynamicFx();

    this.scene.remove(this.grappleLine, this.grappleAnchorMesh);
    this.grappleLine.geometry.dispose();
    this.grappleMat.dispose();
    this.grappleAnchorGeo.dispose();
    this.grappleAnchorMat.dispose();

    this.pools.dispose();

    this.scene.remove(this.bulletBatch);
    this.bulletBatch.dispose();
    this.bulletGeo.dispose();
    this.bulletMat.dispose();
    this.bulletTex.map.dispose();
    this.bulletTex.emissiveMap.dispose();
    this.strikeBeaconGeo.dispose();
    this.strikeBeamGeo.dispose();

    this.boltGeo.dispose();
    this.ringGeo.dispose();
    this.beamCoreGeo.dispose();
    this.beamSheathGeo.dispose();
    this.vortexCoreGeo.dispose();
    this.vortexRingGeo.dispose();
    this.antiGravDomeGeo.dispose();
    this.meteorRockGeo.dispose();
    this.meteorGlowGeo.dispose();
  }
}
