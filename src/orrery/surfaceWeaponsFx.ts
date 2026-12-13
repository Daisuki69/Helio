import * as THREE from 'three';

interface SurfaceBolt {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  impulse: number;
  splashRadius: number;
}

interface SurfaceRingFx {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
  maxOpacity: number;
}

interface SurfaceBeamFx {
  mesh: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  sheathMat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
}

interface SurfaceVortexOrb {
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  duration: number;
  radius: number;
  impulse: number;
}

interface SurfaceSkyMeteor {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  radius: number;
  impulse: number;
}

interface SurfaceAntiGravField {
  mesh: THREE.Group;
  domeMat: THREE.MeshBasicMaterial;
  ringMesh: THREE.Mesh;
  pos: THREE.Vector3;
  age: number;
  duration: number;
  radius: number;
}

const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();

export class SurfaceWeaponFx {
  private scene: THREE.Scene;
  private bolts: SurfaceBolt[] = [];
  private rings: SurfaceRingFx[] = [];
  private beams: SurfaceBeamFx[] = [];
  private vortexOrbs: SurfaceVortexOrb[] = [];
  private antiGravFields: SurfaceAntiGravField[] = [];
  private meteors: SurfaceSkyMeteor[] = [];

  private boltGeo = new THREE.CylinderGeometry(0.045, 0.09, 0.95, 8);
  private ringGeo = new THREE.RingGeometry(0.76, 1.0, 32);
  private beamCoreGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 12, 1, true);
  private beamSheathGeo = new THREE.CylinderGeometry(0.095, 0.095, 1, 14, 1, true);
  private vortexCoreGeo = new THREE.SphereGeometry(0.36, 24, 18);
  private vortexRingGeo = new THREE.TorusGeometry(0.86, 0.055, 12, 36);
  private antiGravDomeGeo = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
  private meteorRockGeo = new THREE.DodecahedronGeometry(0.68, 0);
  private meteorGlowGeo = new THREE.SphereGeometry(0.95, 12, 10);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.ringGeo.rotateX(-Math.PI / 2);
  }

  public spawnPulseBolt(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    impulse: number,
    splashRadius: number,
    colorHex = 0x38bdf8,
    speed = 48
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.boltGeo, mat);
    mesh.position.copy(origin);
    _dir.copy(direction).normalize();
    mesh.quaternion.setFromUnitVectors(_up, _dir);
    this.scene.add(mesh);

    this.bolts.push({
      mesh,
      mat,
      pos: origin.clone(),
      vel: _dir.clone().multiplyScalar(speed),
      age: 0,
      maxAge: 1.5,
      impulse,
      splashRadius,
    });
  }

  public spawnAntiGravField(center: THREE.Vector3, radius: number): void {
    if (this.antiGravFields.length >= 2) {
      const old = this.antiGravFields.shift()!;
      this.disposeGroup(old.mesh);
    }

    const group = new THREE.Group();
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.2,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(this.antiGravDomeGeo, domeMat);
    dome.scale.setScalar(radius * 0.62);

    const ringMesh = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0x6ee7b7,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ringMesh.scale.setScalar(radius * 0.62);
    ringMesh.position.y = 0.14;

    group.add(dome, ringMesh);
    group.position.copy(center);
    this.scene.add(group);

    this.antiGravFields.push({
      mesh: group,
      domeMat,
      ringMesh,
      pos: center.clone(),
      age: 0,
      duration: 3.6,
      radius,
    });
  }

  public spawnCryoBeam(origin: THREE.Vector3, endPoint: THREE.Vector3): void {
    const group = new THREE.Group();
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sheathMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    group.add(new THREE.Mesh(this.beamCoreGeo, coreMat), new THREE.Mesh(this.beamSheathGeo, sheathMat));

    _dir.subVectors(endPoint, origin);
    const len = Math.max(0.1, _dir.length());
    _mid.addVectors(origin, endPoint).multiplyScalar(0.5);
    group.position.copy(_mid);
    _dir.divideScalar(len);
    group.quaternion.setFromUnitVectors(_up, _dir);
    group.scale.set(1, len, 1);
    this.scene.add(group);

    this.beams.push({
      mesh: group,
      coreMat,
      sheathMat,
      age: 0,
      duration: 0.19,
    });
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
      this.disposeGroup(old.mesh);
    }

    const group = new THREE.Group();
    const core = new THREE.Mesh(
      this.vortexCoreGeo,
      new THREE.MeshBasicMaterial({ color: 0x1e063a })
    );
    const ring = new THREE.Mesh(
      this.vortexRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.rotation.x = Math.PI * 0.35;
    group.add(core, ring);
    group.position.copy(origin);
    this.scene.add(group);

    _dir.copy(direction).normalize();
    this.vortexOrbs.push({
      mesh: group,
      ringMesh: ring,
      pos: origin.clone(),
      vel: _dir.clone().multiplyScalar(24),
      age: 0,
      duration: 2.6,
      radius,
      impulse,
    });
  }

  public spawnSkyMeteor(targetPos: THREE.Vector3, radius: number, impulse: number): void {
    const startPos = new THREE.Vector3(
      targetPos.x + (Math.random() - 0.5) * 9,
      targetPos.y + 26,
      targetPos.z + (Math.random() - 0.5) * 9
    );

    const group = new THREE.Group();
    const rock = new THREE.Mesh(
      this.meteorRockGeo,
      new THREE.MeshStandardMaterial({
        color: 0x451a03,
        roughness: 0.85,
        emissive: 0xf97316,
        emissiveIntensity: 2.1,
      })
    );
    const glow = new THREE.Mesh(
      this.meteorGlowGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfb923c,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    group.add(rock, glow);
    group.position.copy(startPos);
    this.scene.add(group);

    const travelTime = 0.44;
    const vel = targetPos.clone().sub(startPos).divideScalar(travelTime);

    this.meteors.push({
      mesh: group,
      pos: startPos,
      vel,
      age: 0,
      maxAge: 1.2,
      radius,
      impulse,
    });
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
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: maxOpacity,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(tiltX, 0, tiltZ);
    mesh.scale.setScalar(startScale);
    this.scene.add(mesh);

    this.rings.push({
      mesh,
      mat,
      age: 0,
      duration,
      startScale,
      endScale,
      maxOpacity,
    });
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
        this.scene.remove(b.mesh);
        b.mat.dispose();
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
        this.disposeGroup(bm.mesh);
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
        this.disposeGroup(vo.mesh);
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
        this.disposeGroup(f.mesh);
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
        this.disposeGroup(m.mesh);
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
        this.scene.remove(r.mesh);
        r.mat.dispose();
        this.rings.splice(i, 1);
      }
    }
  }

  private disposeGroup(group: THREE.Group): void {
    this.scene.remove(group);
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    });
  }

  public dispose(): void {
    for (const b of this.bolts) {
      this.scene.remove(b.mesh);
      b.mat.dispose();
    }
    this.bolts.length = 0;
    for (const bm of this.beams) this.disposeGroup(bm.mesh);
    this.beams.length = 0;
    for (const vo of this.vortexOrbs) this.disposeGroup(vo.mesh);
    this.vortexOrbs.length = 0;
    for (const f of this.antiGravFields) this.disposeGroup(f.mesh);
    this.antiGravFields.length = 0;
    for (const m of this.meteors) this.disposeGroup(m.mesh);
    this.meteors.length = 0;
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mat.dispose();
    }
    this.rings.length = 0;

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
