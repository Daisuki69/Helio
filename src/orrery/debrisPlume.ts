import * as THREE from 'three';

const _dummy = new THREE.Object3D();

/**
 * Zero-GC InstancedMesh splashing white debris plume & elastic throb/twitch controller
 * for the daily cryovolcanic eruption on Dick Planet.
 */
export class DebrisPlumeSystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly count: number;
  private readonly originY: number;
  private readonly scaleFactor: number;

  // Particle state typed arrays (zero per-frame allocations)
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly baseScale: Float32Array;
  private readonly rotX: Float32Array;
  private readonly rotY: Float32Array;
  private readonly spin: Float32Array;
  private readonly active: Uint8Array;

  private nextIdx = 0;
  private lastEruptionDay = 0;
  private cooldownSec = 0.25;
  private pulseClock = 99; // > 1.4 = idle
  private spurtStage = 3; // 0, 1, 2 = 3 rapid staggered spurts per daily eruption

  private seed = 48271;

  constructor(planetRadius: number, count = 190) {
    this.count = count;
    this.scaleFactor = planetRadius / 0.96;
    this.originY = planetRadius * 1.44;

    const geo = new THREE.IcosahedronGeometry(0.095 * this.scaleFactor, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe2ecff,
      emissiveIntensity: 0.42,
      roughness: 0.16,
      metalness: 0.06,
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.frustumCulled = false;

    this.px = new Float32Array(count);
    this.py = new Float32Array(count);
    this.pz = new Float32Array(count);
    this.vx = new Float32Array(count);
    this.vy = new Float32Array(count);
    this.vz = new Float32Array(count);
    this.age = new Float32Array(count);
    this.life = new Float32Array(count);
    this.baseScale = new Float32Array(count);
    this.rotX = new Float32Array(count);
    this.rotY = new Float32Array(count);
    this.spin = new Float32Array(count);
    this.active = new Uint8Array(count);

    // Hide all instances initially
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    for (let i = 0; i < count; i++) {
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private rand(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private emitSpurt(burstCount: number, jetPower: number): void {
    for (let k = 0; k < burstCount; k++) {
      const i = this.nextIdx;
      this.nextIdx = (this.nextIdx + 1) % this.count;

      const angle = this.rand() * Math.PI * 2;
      const isWideSplash = this.rand() < 0.38;
      const coneSpread = isWideSplash
        ? 0.45 + this.rand() * 0.95
        : 0.08 + this.rand() * 0.36;
      const speed =
        (isWideSplash ? 2.4 + this.rand() * 2.9 : 4.2 + this.rand() * 3.8) *
        jetPower *
        this.scaleFactor;

      this.px[i] = (this.rand() - 0.5) * 0.14 * this.scaleFactor;
      this.py[i] = this.originY + (this.rand() - 0.3) * 0.1 * this.scaleFactor;
      this.pz[i] = (this.rand() - 0.5) * 0.14 * this.scaleFactor;

      this.vx[i] = Math.cos(angle) * Math.sin(coneSpread) * speed;
      this.vy[i] = Math.cos(coneSpread) * speed;
      this.vz[i] = Math.sin(angle) * Math.sin(coneSpread) * speed;

      this.age[i] = 0;
      this.life[i] = 0.85 + this.rand() * 0.85;
      this.baseScale[i] = isWideSplash
        ? 0.55 + this.rand() * 0.95
        : 0.85 + this.rand() * 1.45;
      this.rotX[i] = this.rand() * Math.PI * 2;
      this.rotY[i] = this.rand() * Math.PI * 2;
      this.spin[i] = (this.rand() - 0.5) * 9.0;
      this.active[i] = 1;
    }
  }

  public reset(): void {
    this.lastEruptionDay = 0;
    this.cooldownSec = 0.15;
    this.pulseClock = 99;
    this.spurtStage = 3;
    this.active.fill(0);
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    for (let i = 0; i < this.count; i++) {
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private climaxFired = false;

  /**
   * Advances daily eruption trigger, ballistic white debris splash particles,
   * and elastic throb + twitch deformation on `targetBody`.
   */
  public update(
    deltaSec: number,
    simDays: number,
    isPlaying: boolean,
    targetBody: THREE.Object3D,
    dockingPulse = 0,
    isClimaxWindow = false
  ): void {
    const dt = Math.min(deltaSec, 0.05);

    if (this.cooldownSec > 0) {
      this.cooldownSec = Math.max(0, this.cooldownSec - dt);
    }

    if (!isClimaxWindow) {
      this.climaxFired = false;
    }

    // Trigger a dramatic daily eruption or synchronized 12-day climax splash
    const currentDay = Math.floor(simDays);
    const shouldClimax = isPlaying && isClimaxWindow && !this.climaxFired;
    if (shouldClimax || (isPlaying && currentDay !== this.lastEruptionDay && this.cooldownSec <= 0)) {
      this.lastEruptionDay = currentDay;
      this.pulseClock = 0;
      this.spurtStage = 0;
      this.cooldownSec = 0.95;
      if (shouldClimax) {
        this.climaxFired = true;
      }
    }

    // Fire 3 staggered rapid spurts during the eruption window
    if (this.pulseClock < 1.5) {
      this.pulseClock += dt;

      if (this.spurtStage === 0) {
        this.emitSpurt(62, 1.12);
        this.spurtStage = 1;
      } else if (this.spurtStage === 1 && this.pulseClock >= 0.18) {
        this.emitSpurt(54, 0.96);
        this.spurtStage = 2;
      } else if (this.spurtStage === 2 && this.pulseClock >= 0.36) {
        this.emitSpurt(46, 0.8);
        this.spurtStage = 3;
      }

      // Dramatic elastic throb (scale swell) & rapid twitch wobble synchronized with spurts
      const t = this.pulseClock;
      const env = Math.exp(-t * 2.8);
      const throbWave = Math.sin(t * Math.PI * 10.5);
      const swell = Math.max(0, throbWave) * 0.22 * env + dockingPulse * 0.06;
      const stretch = throbWave * 0.15 * env + dockingPulse * 0.05;

      targetBody.scale.set(
        1 + swell,
        1 + stretch * 0.85,
        1 + swell
      );

      // Sharp snappy twitch jolts along X and Z axes
      const twitchEnv = Math.exp(-t * 3.4);
      const twitchX =
        (Math.sin(t * 46.0) * 0.12 + Math.sin(t * 21.0) * 0.07) * twitchEnv;
      const twitchZ =
        (Math.cos(t * 53.0) * 0.11 + Math.sin(t * 27.0) * 0.06) * twitchEnv;
      targetBody.rotation.x = twitchX;
      targetBody.rotation.z = twitchZ;
    } else {
      // Smoothly settle scale and twitch back to neutral rest pose (or pulse gently during thrust strokes)
      const settle = 1 - Math.exp(-12 * dt);
      const targetXZ = 1 + dockingPulse * 0.075;
      const targetY = 1 + dockingPulse * 0.055;
      targetBody.scale.x += (targetXZ - targetBody.scale.x) * settle;
      targetBody.scale.y += (targetY - targetBody.scale.y) * settle;
      targetBody.scale.z += (targetXZ - targetBody.scale.z) * settle;
      targetBody.rotation.x += (0 - targetBody.rotation.x) * settle;
      targetBody.rotation.z += (0 - targetBody.rotation.z) * settle;
    }

    // Update active ballistic splashing white debris droplets
    let anyDirty = false;
    const gravity = 5.4 * this.scaleFactor;

    for (let i = 0; i < this.count; i++) {
      if (!this.active[i]) continue;
      anyDirty = true;

      this.age[i] += dt;
      const tNorm = this.age[i] / this.life[i];

      if (tNorm >= 1) {
        this.active[i] = 0;
        _dummy.position.set(0, this.originY, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      // Ballistic arc + radial splash spread + drag
      this.vy[i] -= gravity * dt;
      const drag = Math.exp(-0.55 * dt);
      this.vx[i] *= drag;
      this.vz[i] *= drag;

      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;

      this.rotX[i] += this.spin[i] * dt;
      this.rotY[i] += this.spin[i] * 0.7 * dt;

      // Pop in fast, stretch slightly along motion arc, then dissolve smoothly
      const popIn = Math.min(1, tNorm * 10);
      const fadeOut = 1 - tNorm * tNorm;
      const s = this.baseScale[i] * popIn * fadeOut;

      _dummy.position.set(this.px[i], this.py[i], this.pz[i]);
      _dummy.rotation.set(this.rotX[i], this.rotY[i], 0);
      _dummy.scale.set(s * 0.85, s * 1.25, s * 0.85);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }

    if (anyDirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
