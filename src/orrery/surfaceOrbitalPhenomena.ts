import * as THREE from 'three';
import {
  createSharedOrbitalModelKit,
  createVolcanicAsteroidGeometry,
} from './orbitalWeaponModels';
import {
  createWormholePortalMaterial,
} from './shaders';
import {
  projectOrbitalToSurfaceSky,
  VAGINA_SKY_PLANET_SCALE,
  type SurfaceOrbitalLiveSnapshot,
} from './surfaceOrbitalSync';

export interface SurfacePhenomenaSyncResult {
  blackHolePull: number;
  blackHoleDirX: number;
  blackHoleDirY: number;
  blackHoleDirZ: number;
  leviathanTremor: number;
  leviathanBreaches: { x: number; z: number; entering: boolean }[];
  armadaActive: boolean;
  stormStriking: boolean;
  frostLevel: number;
  greyGooRatio: number;
  shieldRatio: number;
}

const _fwdZ = new THREE.Vector3(0, 0, 1);
const _tmpDir = new THREE.Vector3();
const _tmpNext = new THREE.Vector3();
const _quat = new THREE.Quaternion();

export class SurfaceOrbitalPhenomenaRenderer {
  private skyScene: THREE.Scene;
  private worldScene: THREE.Scene;
  private modelKit: ReturnType<typeof createSharedOrbitalModelKit>;
  private disposables: { dispose: () => void }[] = [];

  private blackHoles: { group: THREE.Group; innerDisk: THREE.Mesh; outerDisk: THREE.Mesh }[] = [];
  private leviathanRigs: THREE.Group[][] = [];
  private leviathanAnchorOffset = { x: 0, z: 0, active: false };
  private leviathanPrevAbove: boolean[] = [true, true];
  private leviathanAnchorCalibrated: boolean[] = [false, false];
  private leviathanRawOffset: { x: number; z: number }[] = [
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ];
  private dreadnoughts: THREE.Group[] = [];
  private saucers: THREE.Group[] = [];
  private portals: {
    group: THREE.Group;
    entryMat: THREE.ShaderMaterial;
    exitMat: THREE.ShaderMaterial;
    disc: THREE.Mesh;
    ring: THREE.Mesh;
  }[] = [];
  private storms: THREE.Group[] = [];
  private projectiles: { group: THREE.Group; rock: THREE.Mesh; glow: THREE.Mesh }[] = [];
  private greyGooDome: THREE.Mesh;
  private greyGooMat: THREE.MeshBasicMaterial;
  private elapsed = 0;

  constructor(skyScene: THREE.Scene, worldScene?: THREE.Scene) {
    this.skyScene = skyScene;
    this.worldScene = worldScene ?? skyScene;
    this.modelKit = createSharedOrbitalModelKit();

    const bhCoreGeo = new THREE.SphereGeometry(1, 24, 18);
    const bhCoreMat = new THREE.MeshBasicMaterial({ color: 0x020107 });
    const bhInnerGeo = new THREE.RingGeometry(1.18, 2.65, 48);
    const bhInnerMat = new THREE.MeshBasicMaterial({
      color: 0xe879f9,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const bhOuterGeo = new THREE.RingGeometry(2.15, 3.85, 48);
    const bhOuterMat = new THREE.MeshBasicMaterial({
      color: 0x7c3aed,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const bhHaloGeo = new THREE.RingGeometry(1.02, 1.38, 48);
    const bhHaloMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.disposables.push(
      bhCoreGeo,
      bhCoreMat,
      bhInnerGeo,
      bhInnerMat,
      bhOuterGeo,
      bhOuterMat,
      bhHaloGeo,
      bhHaloMat
    );

    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const core = new THREE.Mesh(bhCoreGeo, bhCoreMat);
      const halo = new THREE.Mesh(bhHaloGeo, bhHaloMat);
      const innerDisk = new THREE.Mesh(bhInnerGeo, bhInnerMat);
      innerDisk.rotation.x = Math.PI * 0.36;
      const outerDisk = new THREE.Mesh(bhOuterGeo, bhOuterMat);
      outerDisk.rotation.x = Math.PI * 0.44;
      g.add(core, halo, innerDisk, outerDisk);
      this.skyScene.add(g);
      this.blackHoles.push({ group: g, innerDisk, outerDisk });
    }

    for (let w = 0; w < 2; w++) {
      const segs: THREE.Group[] = [];
      for (let s = 0; s < 14; s++) {
        const seg =
          s === 0
            ? this.modelKit.buildLeviathanHead()
            : this.modelKit.buildLeviathanSegment(s === 13);
        seg.visible = false;
        this.worldScene.add(seg);
        segs.push(seg);
      }
      this.leviathanRigs.push(segs);
    }

    for (let d = 0; d < 2; d++) {
      const ship = this.modelKit.buildDreadnoughtShip();
      ship.visible = false;
      this.skyScene.add(ship);
      this.dreadnoughts.push(ship);
    }

    for (let s = 0; s < 8; s++) {
      const sc = this.modelKit.buildUfoSaucer();
      sc.visible = false;
      this.skyScene.add(sc);
      this.saucers.push(sc);
    }

    const portalDiscGeo = new THREE.CircleGeometry(1, 36);
    const portalRingGeo = new THREE.TorusGeometry(1.03, 0.08, 10, 36);
    const portalRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(portalDiscGeo, portalRingGeo, portalRingMat);

    for (let p = 0; p < 2; p++) {
      const group = new THREE.Group();
      group.visible = false;
      const entryMat = createWormholePortalMaterial('#38bdf8', '#818cf8');
      const exitMat = createWormholePortalMaterial('#fb923c', '#fde047');
      this.disposables.push(entryMat, exitMat);
      const disc = new THREE.Mesh(portalDiscGeo, p === 0 ? entryMat : exitMat);
      const ring = new THREE.Mesh(portalRingGeo, portalRingMat);
      group.add(disc, ring);
      this.skyScene.add(group);
      this.portals.push({ group, entryMat, exitMat, disc, ring });
    }

    const stormGeo = new THREE.IcosahedronGeometry(1, 1);
    const stormMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x0284c7,
      emissiveIntensity: 0.72,
      roughness: 0.92,
      transparent: true,
      opacity: 0.86,
    });
    this.disposables.push(stormGeo, stormMat);
    for (let i = 0; i < 3; i++) {
      const sg = new THREE.Group();
      sg.visible = false;
      for (let k = 0; k < 5; k++) {
        const puff = new THREE.Mesh(stormGeo, stormMat);
        const ang = (k / 5) * Math.PI * 2;
        const r = k === 0 ? 1.45 : 1.05;
        puff.scale.set(r * 1.45, r * 0.55, r * 1.45);
        if (k > 0) puff.position.set(Math.cos(ang) * 1.25, 0, Math.sin(ang) * 1.25);
        sg.add(puff);
      }
      this.skyScene.add(sg);
      this.storms.push(sg);
    }

    const rockGeo = createVolcanicAsteroidGeometry();
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      emissive: 0xf97316,
      emissiveIntensity: 0.65,
      roughness: 0.82,
    });
    const glowGeo = new THREE.SphereGeometry(1.22, 16, 12);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(rockGeo, rockMat, glowGeo, glowMat);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const rock = new THREE.Mesh(rockGeo, rockMat);
      const glow = new THREE.Mesh(glowGeo, glowMat);
      g.add(rock, glow);
      this.skyScene.add(g);
      this.projectiles.push({ group: g, rock, glow });
    }

    const gooGeo = new THREE.SphereGeometry(1480, 24, 16);
    this.greyGooMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.greyGooDome = new THREE.Mesh(gooGeo, this.greyGooMat);
    this.greyGooDome.visible = false;
    this.skyScene.add(this.greyGooDome);
    this.disposables.push(gooGeo, this.greyGooMat);
  }

  public setLeviathanGroundAnchor(x: number, z: number): void {
    this.leviathanAnchorOffset.x = x;
    this.leviathanAnchorOffset.z = z;
    this.leviathanAnchorOffset.active = true;
    this.leviathanAnchorCalibrated[0] = false;
    this.leviathanAnchorCalibrated[1] = false;
  }

  public sync(snap: SurfaceOrbitalLiveSnapshot | null, dt: number): SurfacePhenomenaSyncResult {
    this.elapsed += dt;
    const out: SurfacePhenomenaSyncResult = {
      blackHolePull: 0,
      blackHoleDirX: 0,
      blackHoleDirY: 1,
      blackHoleDirZ: 0,
      leviathanTremor: 0,
      leviathanBreaches: [],
      armadaActive: false,
      stormStriking: false,
      frostLevel: snap?.frostLevel ?? 0,
      greyGooRatio: snap?.greyGooRatio ?? 0,
      shieldRatio: snap?.shieldRatio ?? 0,
    };

    if (!snap) {
      this.hideAll();
      return out;
    }

    const pR = Math.max(1, snap.planetRadiusVisual || 26);

    for (let i = 0; i < this.blackHoles.length; i++) {
      const slot = this.blackHoles[i];
      const bh = snap.blackHoles[i];
      if (!bh) {
        slot.group.visible = false;
        continue;
      }
      const proj = projectOrbitalToSurfaceSky(
        bh.relX,
        bh.relY,
        bh.relZ,
        bh.worldRadius * 1.15,
        pR,
        VAGINA_SKY_PLANET_SCALE
      );
      slot.group.visible = proj.visible;
      if (proj.visible) {
        const dist = Math.hypot(proj.x, proj.y, proj.z);
        const clampedDist = Math.max(85, Math.min(1420, dist));
        const ratio = dist > 1 ? clampedDist / dist : 1;
        slot.group.position.set(proj.x * ratio, proj.y * ratio, proj.z * ratio);
        const effScale = Math.max(14, Math.min(185, proj.scale * ratio * (0.85 + bh.intensity * 0.35)));
        slot.group.scale.setScalar(effScale);
        slot.group.lookAt(0, 0, 0);
        slot.innerDisk.rotation.z += dt * 4.6;
        slot.outerDisk.rotation.z -= dt * 2.9;

        const pull = Math.max(0, Math.min(1, (1 - clampedDist / 1200) * bh.intensity * 1.25));
        if (pull > out.blackHolePull) {
          out.blackHolePull = pull;
          if (dist > 1) {
            out.blackHoleDirX = proj.x / dist;
            out.blackHoleDirY = proj.y / dist;
            out.blackHoleDirZ = proj.z / dist;
          }
        }
      }
    }

    for (let w = 0; w < this.leviathanRigs.length; w++) {
      const rig = this.leviathanRigs[w];
      const liveW = snap.leviathans[w];
      if (!liveW) {
        for (let s = 0; s < rig.length; s++) rig[s].visible = false;
        this.leviathanAnchorCalibrated[w] = false;
        this.leviathanPrevAbove[w] = true;
        continue;
      }
      const headData = liveW.segments[0];
      if (headData) {
        const rawHead = projectOrbitalToSurfaceSky(
          headData.relX,
          headData.relY,
          headData.relZ,
          headData.radius,
          pR,
          VAGINA_SKY_PLANET_SCALE
        );
        if (this.leviathanAnchorOffset.active && !this.leviathanAnchorCalibrated[w]) {
          this.leviathanRawOffset[w].x = this.leviathanAnchorOffset.x - rawHead.x;
          this.leviathanRawOffset[w].z = this.leviathanAnchorOffset.z - rawHead.z;
          this.leviathanAnchorCalibrated[w] = true;
        }
        const offX = this.leviathanAnchorCalibrated[w] ? this.leviathanRawOffset[w].x : 0;
        const offZ = this.leviathanAnchorCalibrated[w] ? this.leviathanRawOffset[w].z : 0;
        const headX = rawHead.x + offX;
        const headY = rawHead.y;
        const headZ = rawHead.z + offZ;
        const nowAbove = headY >= 0;
        if (nowAbove !== this.leviathanPrevAbove[w]) {
          out.leviathanBreaches.push({ x: headX, z: headZ, entering: !nowAbove });
          this.leviathanPrevAbove[w] = nowAbove;
        }
      }
      const offX = this.leviathanAnchorCalibrated[w] ? this.leviathanRawOffset[w].x : 0;
      const offZ = this.leviathanAnchorCalibrated[w] ? this.leviathanRawOffset[w].z : 0;
      for (let s = 0; s < rig.length; s++) {
        const segObj = rig[s];
        const segData = liveW.segments[s];
        if (!segData) {
          segObj.visible = false;
          continue;
        }
        const proj = projectOrbitalToSurfaceSky(
          segData.relX,
          segData.relY,
          segData.relZ,
          segData.radius,
          pR,
          VAGINA_SKY_PLANET_SCALE
        );
        const segX = proj.x + offX;
        const segY = proj.y;
        const segZ = proj.z + offZ;
        const vis = segY > -140;
        segObj.visible = vis;
        if (vis) {
          segObj.position.set(segX, segY, segZ);
          segObj.scale.setScalar(Math.max(10, proj.scale * 0.65));
          const ahead = liveW.segments[Math.max(0, s - 1)];
          const behind = liveW.segments[Math.min(liveW.segments.length - 1, s + 1)];
          if (ahead && behind && ahead !== behind) {
            const pA = projectOrbitalToSurfaceSky(
              ahead.relX,
              ahead.relY,
              ahead.relZ,
              ahead.radius,
              pR,
              VAGINA_SKY_PLANET_SCALE
            );
            _tmpNext.set(pA.x + offX, pA.y, pA.z + offZ);
            segObj.lookAt(_tmpNext);
          }
          if (Math.abs(segY) < 160) {
            out.leviathanTremor = Math.max(out.leviathanTremor, 0.58);
          }
        }
      }
    }

    let dIdx = 0;
    let sIdx = 0;
    for (let i = 0; i < snap.ships.length; i++) {
      const sh = snap.ships[i];
      out.armadaActive = true;
      const proj = projectOrbitalToSurfaceSky(
        sh.relX,
        sh.relY,
        sh.relZ,
        sh.radius,
        pR,
        VAGINA_SKY_PLANET_SCALE
      );
      if (sh.kind === 'dreadnought' && dIdx < this.dreadnoughts.length) {
        const obj = this.dreadnoughts[dIdx++];
        obj.visible = proj.visible;
        if (proj.visible) {
          obj.position.set(proj.x, proj.y, proj.z);
          obj.scale.setScalar(Math.max(2.2, proj.scale * 0.22));
          obj.rotation.set(0, sh.yaw, 0);
        }
      } else if (sh.kind === 'saucer' && sIdx < this.saucers.length) {
        const obj = this.saucers[sIdx++];
        obj.visible = proj.visible;
        if (proj.visible) {
          obj.position.set(proj.x, proj.y, proj.z);
          obj.scale.setScalar(Math.max(1.8, proj.scale * 0.28));
          obj.rotation.y += dt * 4.2;
        }
      }
    }
    for (; dIdx < this.dreadnoughts.length; dIdx++) this.dreadnoughts[dIdx].visible = false;
    for (; sIdx < this.saucers.length; sIdx++) this.saucers[sIdx].visible = false;

    for (let i = 0; i < this.portals.length; i++) {
      const slot = this.portals[i];
      const pData = snap.portals[i];
      if (!pData) {
        slot.group.visible = false;
        continue;
      }
      const proj = projectOrbitalToSurfaceSky(
        pData.relX,
        pData.relY,
        pData.relZ,
        pData.radius * 0.85,
        pR,
        VAGINA_SKY_PLANET_SCALE
      );
      slot.group.visible = proj.visible;
      if (proj.visible) {
        const dist = Math.hypot(proj.x, proj.y, proj.z);
        const clamped = Math.max(110, Math.min(1350, dist));
        const r = dist > 1 ? clamped / dist : 1;
        slot.group.position.set(proj.x * r, proj.y * r, proj.z * r);
        slot.group.scale.setScalar(Math.max(22, Math.min(165, proj.scale * r)));
        _tmpDir.set(pData.nx, pData.ny, pData.nz).normalize();
        _quat.setFromUnitVectors(_fwdZ, _tmpDir);
        slot.group.quaternion.copy(_quat);
        const mat = pData.isEntry ? slot.entryMat : slot.exitMat;
        slot.disc.material = mat;
        mat.uniforms.uTime.value = this.elapsed;
        slot.ring.rotation.z += dt * 2.1;
      }
    }

    for (let i = 0; i < this.storms.length; i++) {
      const sg = this.storms[i];
      const st = snap.storms[i];
      if (!st) {
        sg.visible = false;
        continue;
      }
      const proj = projectOrbitalToSurfaceSky(
        st.relX,
        st.relY,
        st.relZ,
        st.radius,
        pR,
        VAGINA_SKY_PLANET_SCALE
      );
      sg.visible = proj.visible;
      if (proj.visible) {
        sg.position.set(proj.x, Math.max(95, proj.y), proj.z);
        sg.scale.setScalar(Math.max(16, proj.scale * 0.65));
        sg.rotation.y += dt * 0.35;
        if (st.striking) out.stormStriking = true;
      }
    }

    for (let i = 0; i < this.projectiles.length; i++) {
      const slot = this.projectiles[i];
      const pr = snap.projectiles[i];
      if (!pr) {
        slot.group.visible = false;
        continue;
      }
      const proj = projectOrbitalToSurfaceSky(
        pr.relX,
        pr.relY,
        pr.relZ,
        pr.radius,
        pR,
        VAGINA_SKY_PLANET_SCALE
      );
      slot.group.visible = proj.visible;
      if (proj.visible) {
        slot.group.position.set(proj.x, proj.y, proj.z);
        slot.group.scale.setScalar(Math.max(6, proj.scale));
        slot.rock.rotation.x += dt * 1.4;
        slot.rock.rotation.y += dt * 1.9;
      }
    }

    this.greyGooDome.visible = snap.greyGooRatio > 0.02;
    if (this.greyGooDome.visible) {
      this.greyGooMat.opacity = Math.min(0.42, snap.greyGooRatio * 0.44);
    }

    return out;
  }

  private hideAll(): void {
    for (const b of this.blackHoles) b.group.visible = false;
    for (const r of this.leviathanRigs) {
      for (const s of r) s.visible = false;
    }
    for (const d of this.dreadnoughts) d.visible = false;
    for (const s of this.saucers) s.visible = false;
    for (const p of this.portals) p.group.visible = false;
    for (const st of this.storms) st.visible = false;
    for (const pr of this.projectiles) pr.group.visible = false;
    this.greyGooDome.visible = false;
  }

  public dispose(): void {
    this.hideAll();
    for (const b of this.blackHoles) this.skyScene.remove(b.group);
    for (const r of this.leviathanRigs) {
      for (const s of r) this.worldScene.remove(s);
    }
    for (const d of this.dreadnoughts) this.skyScene.remove(d);
    for (const s of this.saucers) this.skyScene.remove(s);
    for (const p of this.portals) this.skyScene.remove(p.group);
    for (const st of this.storms) this.skyScene.remove(st);
    for (const pr of this.projectiles) this.skyScene.remove(pr.group);
    this.skyScene.remove(this.greyGooDome);
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.modelKit.dispose();
  }
}
