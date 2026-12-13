import * as THREE from 'three';
import {
  createSurfaceFxPools,
  type PooledSurfaceAntiGravField,
  type PooledSurfaceBeam,
  type PooledSurfaceBolt,
  type PooledSurfaceRing,
  type PooledSurfaceSkyMeteor,
  type PooledSurfaceVortexOrb,
} from './fxPool';

const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _startPos = new THREE.Vector3();

export class SurfaceWeaponFx {
  private scene: THREE.Scene;
  private bolts: PooledSurfaceBolt[] = [];
  private rings: PooledSurfaceRing[] = [];
  private beams: PooledSurfaceBeam[] = [];
  private vortexOrbs: PooledSurfaceVortexOrb[] = [];
  private antiGravFields: PooledSurfaceAntiGravField[] = [];
  private meteors: PooledSurfaceSkyMeteor[] = [];

  private boltGeo = new THREE.CylinderGeometry(0.045, 0.09, 0.95, 8);
  private ringGeo = new THREE.RingGeometry(0.76, 1.0, 32);
  private beamCoreGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 12, 1, true);
  private beamSheathGeo = new THREE.CylinderGeometry(0.095, 0.095, 1, 14, 1, true);
  private vortexCoreGeo = new THREE.SphereGeometry(0.36, 24, 18);
  private vortexRingGeo = new THREE.TorusGeometry(0.86, 0.055, 12, 36);
  private antiGravDomeGeo = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
  private meteorRockGeo = new THREE.DodecahedronGeometry(0.68, 0);
  private meteorGlowGeo = new THREE.SphereGeometry(0.95, 12, 10);

  private pools: ReturnType<typeof createSurfaceFxPools>;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.ringGeo.rotateX(-Math.PI / 2);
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

  public spawnCryoBeam(origin: THREE.Vector3, endPoint: THREE.Vector3): void {
    const beam = this.pools.beams.acquire();
    _dir.subVectors(endPoint, origin);
    const len = Math.max(0.1, _dir.length());
    _mid.addVectors(origin, endPoint).multiplyScalar(0.5);
    beam.mesh.position.copy(_mid);
    _dir.divideScalar(len);
    beam.mesh.quaternion.setFromUnitVectors(_up, _dir);
    beam.mesh.scale.set(1, len, 1);
    beam.duration = 0.19;
    this.scene.add(beam.mesh);
    this.beams.push(beam);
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
    onAntiGravLift?: (pos: THREE.Vector3, radius: number, dt: number) => void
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
            0x38bdf8,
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

    // 5. Advance expanding shockwave & bump rings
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
    for (let i = 0; i < this.rings.length; i++) this.pools.rings.release(this.rings[i]);
    this.rings.length = 0;

    this.pools.dispose();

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
