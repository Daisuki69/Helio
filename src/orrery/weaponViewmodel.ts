/**
 * First-Person 3D Weapon Viewmodel Rig (Dedicated Depth-Cleared Overlay Pass).
 *
 * Renders a sculpted first-person hand/forearm (Surface) or armored cockpit gimbal mount (Orbital)
 * holding 16 distinct composite multi-part 3D sci-fi weapons with PBR material contrast,
 * emissive energy cores, rotating barrels/containment rings, starburst muzzle flashes,
 * recoil kickback, walk bob, look sway, and exact screen-aligned muzzle world-origin projection.
 */

import * as THREE from 'three';
import {
  createViewmodelKinematicsState,
  equipViewmodelWeapon,
  getViewmodelProfile,
  stepViewmodelKinematics,
  triggerViewmodelFire,
  type AnyActiveWeaponId,
  type ViewmodelKinematicsState,
} from './weaponViewmodelLogic';

interface BuiltWeaponRig {
  root: THREE.Group;
  muzzleAnchor: THREE.Object3D;
  spinGroup?: THREE.Object3D;
  counterSpinGroup?: THREE.Object3D;
  pulseMat?: THREE.MeshStandardMaterial;
  muzzleFlashGroup: THREE.Group;
  muzzleFlashMats: THREE.MeshBasicMaterial[];
  muzzleLight: THREE.PointLight;
}

const _ndcScratch = new THREE.Vector3();
const _worldPosScratch = new THREE.Vector3();
const _camDirScratch = new THREE.Vector3();

export class FirstPersonWeaponViewmodel {
  private mode: 'surface' | 'orbital';
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pivotGroup: THREE.Group;
  private rigs = new Map<AnyActiveWeaponId, BuiltWeaponRig>();
  private activeRig: BuiltWeaponRig | null = null;
  private kinematics: ViewmodelKinematicsState;
  private disposables: { dispose: () => void }[] = [];

  // Shared PBR material palette (varied roughness >= 0.25 across adjacent parts)
  private matDarkAlloy: THREE.MeshStandardMaterial;
  private matTitanium: THREE.MeshStandardMaterial;
  private matMatteGrip: THREE.MeshStandardMaterial;
  private matBrass: THREE.MeshStandardMaterial;
  private matGlove: THREE.MeshStandardMaterial;
  private matSuitSleeve: THREE.MeshStandardMaterial;
  private matObsidian: THREE.MeshStandardMaterial;

  constructor(
    mode: 'surface' | 'orbital',
    aspect: number,
    envTexture: THREE.Texture | null
  ) {
    this.mode = mode;
    this.kinematics = createViewmodelKinematicsState();

    this.scene = new THREE.Scene();
    if (envTexture) {
      this.scene.environment = envTexture;
      this.scene.environmentIntensity = 0.65;
    }

    // Dedicated FPS viewmodel camera with tight near plane (never clips walls or near plane)
    this.camera = new THREE.PerspectiveCamera(54, Math.max(0.2, aspect), 0.02, 12);
    this.camera.position.set(0, 0, 0);

    // Balanced warm key + cool rim lighting for crisp metallic bevels & matte grips
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.3);
    keyLight.position.set(1.6, 2.2, 1.8);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.15);
    rimLight.position.set(-2.0, 0.9, -1.2);
    this.scene.add(rimLight);

    const hemi = new THREE.HemisphereLight(0xbfd7ff, 0x161b28, 0.72);
    this.scene.add(hemi);

    this.pivotGroup = new THREE.Group();
    this.pivotGroup.visible = false;
    this.scene.add(this.pivotGroup);

    // Shared PBR materials
    this.matDarkAlloy = this.track(
      new THREE.MeshStandardMaterial({ color: 0x1e2533, metalness: 0.78, roughness: 0.34 })
    );
    this.matTitanium = this.track(
      new THREE.MeshStandardMaterial({ color: 0x9aa6b8, metalness: 0.88, roughness: 0.24 })
    );
    this.matMatteGrip = this.track(
      new THREE.MeshStandardMaterial({ color: 0x141821, metalness: 0.08, roughness: 0.86 })
    );
    this.matBrass = this.track(
      new THREE.MeshStandardMaterial({ color: 0xc89b4b, metalness: 0.85, roughness: 0.28 })
    );
    this.matGlove = this.track(
      new THREE.MeshStandardMaterial({ color: 0x262e3d, metalness: 0.14, roughness: 0.78 })
    );
    this.matSuitSleeve = this.track(
      new THREE.MeshStandardMaterial({
        color: mode === 'surface' ? 0xdbe2ec : 0x283244,
        metalness: mode === 'surface' ? 0.12 : 0.62,
        roughness: mode === 'surface' ? 0.68 : 0.36,
      })
    );
    this.matObsidian = this.track(
      new THREE.MeshStandardMaterial({ color: 0x0b0e16, metalness: 0.82, roughness: 0.18 })
    );
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = Math.max(0.2, aspect);
    this.camera.updateProjectionMatrix();
  }

  public setWeapon(id: AnyActiveWeaponId | null): void {
    if (this.kinematics.equippedId === id) return;
    equipViewmodelWeapon(this.kinematics, id);

    if (this.activeRig) {
      this.activeRig.root.visible = false;
      this.activeRig = null;
    }

    if (!id) {
      this.pivotGroup.visible = false;
      return;
    }

    let rig = this.rigs.get(id);
    if (!rig) {
      rig = this.buildWeaponRig(id);
      this.rigs.set(id, rig);
      this.pivotGroup.add(rig.root);
    }

    rig.root.visible = true;
    this.activeRig = rig;
    this.pivotGroup.visible = true;
  }

  public triggerFire(): void {
    triggerViewmodelFire(this.kinematics);
  }

  public update(
    dt: number,
    moveSpeed: number,
    isGrounded: boolean,
    yawDelta: number,
    pitchDelta: number,
    cursorNdcX = 0,
    cursorNdcY = 0
  ): void {
    const pose = stepViewmodelKinematics(this.kinematics, {
      dt,
      moveSpeed,
      isGrounded,
      yawDelta,
      pitchDelta,
      cursorNdcX,
      cursorNdcY,
    });

    this.pivotGroup.visible = pose.visible && this.activeRig !== null;
    if (!this.pivotGroup.visible || !this.activeRig) return;

    this.pivotGroup.position.set(pose.posX, pose.posY, pose.posZ);
    this.pivotGroup.rotation.set(pose.rotX, pose.rotY, pose.rotZ);

    const rig = this.activeRig;
    if (rig.spinGroup) {
      rig.spinGroup.rotation.z = pose.spinAngle;
    }
    if (rig.counterSpinGroup) {
      rig.counterSpinGroup.rotation.y = -pose.spinAngle * 0.85;
      rig.counterSpinGroup.rotation.x = pose.spinAngle * 0.45;
    }
    if (rig.pulseMat) {
      rig.pulseMat.emissiveIntensity =
        1.55 + Math.sin(this.kinematics.elapsed * 5.2) * 0.35 + pose.muzzleFlashScale * 1.4;
    }

    const flashActive = pose.muzzleFlashScale > 0.02;
    rig.muzzleFlashGroup.visible = flashActive;
    if (flashActive) {
      const s = 0.55 + pose.muzzleFlashScale * 1.15;
      rig.muzzleFlashGroup.scale.set(s, s, s * 1.25);
      rig.muzzleFlashGroup.rotation.z = this.kinematics.elapsed * 41;
      for (const m of rig.muzzleFlashMats) {
        m.opacity = Math.min(0.95, pose.muzzleFlashScale * 1.15);
      }
      rig.muzzleLight.intensity = pose.muzzleFlashScale * 4.5;
    } else {
      rig.muzzleLight.intensity = 0;
    }
  }

  /**
   * Computes the exact 3D world-space position in the main scene that aligns pixel-for-pixel
   * with the visible 3D barrel muzzle tip on screen!
   */
  public getMuzzleWorldOrigin(
    mainCamera: THREE.PerspectiveCamera,
    worldDepth: number,
    out: THREE.Vector3
  ): THREE.Vector3 {
    if (!this.activeRig || !this.pivotGroup.visible) {
      mainCamera.getWorldDirection(_camDirScratch).normalize();
      return out.copy(mainCamera.position).addScaledVector(_camDirScratch, worldDepth);
    }

    this.pivotGroup.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    this.activeRig.muzzleAnchor.getWorldPosition(_worldPosScratch);
    _ndcScratch.copy(_worldPosScratch).project(this.camera);

    // Unproject the exact screen-space muzzle NDC into the main camera at worldDepth
    _ndcScratch.z = 0.5;
    _ndcScratch.unproject(mainCamera);
    _camDirScratch.subVectors(_ndcScratch, mainCamera.position).normalize();
    return out.copy(mainCamera.position).addScaledVector(_camDirScratch, worldDepth);
  }

  public render(renderer: THREE.WebGLRenderer): void {
    if (!this.pivotGroup.visible || !this.activeRig) return;
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = prevAutoClear;
  }

  /**
   * Builds a sculpted first-person gloved hand & EVA forearm (or armored orbital wrist mount).
   */
  private buildHandRig(
    accentMat: THREE.MeshStandardMaterial,
    openPalm = false
  ): THREE.Group {
    const hand = new THREE.Group();

    // Forearm sleeve angled cleanly into the bottom-right corner
    const sleeveGeo = this.track(new THREE.CylinderGeometry(0.042, 0.052, 0.36, 12));
    sleeveGeo.rotateX(Math.PI / 2);
    const sleeve = new THREE.Mesh(sleeveGeo, this.matSuitSleeve);
    sleeve.position.set(0.055, -0.115, 0.21);
    sleeve.rotation.set(-0.2, -0.24, 0.12);
    hand.add(sleeve);

    // Metallic EVA wrist cuff ring + glowing status accent band (clearly visible in FPS view)
    const cuffGeo = this.track(new THREE.CylinderGeometry(0.046, 0.048, 0.036, 14));
    cuffGeo.rotateX(Math.PI / 2);
    const cuff = new THREE.Mesh(cuffGeo, this.matDarkAlloy);
    cuff.position.set(0.026, -0.078, 0.075);
    cuff.rotation.set(-0.16, -0.18, 0.1);
    hand.add(cuff);

    const bandGeo = this.track(new THREE.TorusGeometry(0.047, 0.005, 8, 18));
    const band = new THREE.Mesh(bandGeo, accentMat);
    band.position.set(0.021, -0.074, 0.062);
    band.rotation.set(-0.16, -0.18, 0.1);
    hand.add(band);

    if (openPalm) {
      // Open tactical repulsor gauntlet angled slightly inward so both dorsal core & glowing palm halo read crisply
      const gauntletGroup = new THREE.Group();
      gauntletGroup.position.set(-0.015, -0.015, -0.02);
      gauntletGroup.rotation.set(-0.16, -0.32, 0.14);

      const palmGeo = this.track(new THREE.BoxGeometry(0.095, 0.102, 0.034));
      const palm = new THREE.Mesh(palmGeo, this.matGlove);
      gauntletGroup.add(palm);

      // Armored dorsal plate + glowing repulsor core on back of hand
      const backPlate = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(0.072, 0.066, 0.014)),
        this.matDarkAlloy
      );
      backPlate.position.set(0, 0.002, 0.02);
      gauntletGroup.add(backPlate);

      const dorsalCore = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.022, 0.024, 0.012, 14)),
        accentMat
      );
      dorsalCore.rotation.x = Math.PI / 2;
      dorsalCore.position.set(0, 0.002, 0.028);
      gauntletGroup.add(dorsalCore);

      // Knuckle stabilizer bar
      const knuckleBar = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(0.098, 0.016, 0.024)),
        this.matTitanium
      );
      knuckleBar.position.set(0, 0.048, 0.012);
      gauntletGroup.add(knuckleBar);

      // 4 armored articulated fingers with metallic knuckle caps
      const fingerGeo = this.track(new THREE.BoxGeometry(0.017, 0.066, 0.02));
      for (let i = 0; i < 4; i++) {
        const finger = new THREE.Mesh(fingerGeo, this.matGlove);
        const offset = (i - 1.5) * 0.024;
        finger.position.set(offset, 0.082 - Math.abs(offset) * 0.22, -0.008);
        finger.rotation.set(-0.26, 0, -offset * 2.0);
        gauntletGroup.add(finger);
      }

      // Thumb on inner left edge
      const thumbGeo = this.track(new THREE.BoxGeometry(0.019, 0.056, 0.022));
      const thumb = new THREE.Mesh(thumbGeo, this.matGlove);
      thumb.position.set(-0.064, -0.005, -0.006);
      thumb.rotation.set(-0.18, 0.15, 0.56);
      gauntletGroup.add(thumb);

      hand.add(gauntletGroup);
    } else {
      // Right gloved hand gripping handle & upper receiver
      const palmGeo = this.track(new THREE.BoxGeometry(0.072, 0.074, 0.082));
      const palm = new THREE.Mesh(palmGeo, this.matGlove);
      palm.position.set(0.012, -0.062, 0.018);
      palm.rotation.set(0.16, -0.06, 0);
      hand.add(palm);

      // Knuckle armor ridge
      const knuckleGeo = this.track(new THREE.BoxGeometry(0.078, 0.022, 0.036));
      const knuckle = new THREE.Mesh(knuckleGeo, this.matTitanium);
      knuckle.position.set(0.012, -0.038, -0.014);
      hand.add(knuckle);

      // Curled thumb visibly resting on the inner left side of receiver
      const thumbGeo = this.track(new THREE.CapsuleGeometry(0.014, 0.048, 4, 8));
      thumbGeo.rotateX(Math.PI / 2);
      const thumb = new THREE.Mesh(thumbGeo, this.matGlove);
      thumb.position.set(-0.044, -0.012, -0.01);
      thumb.rotation.set(0.18, 0.2, 0.14);
      hand.add(thumb);

      // Subtle left support hand cradling forward underside of heavy tools/guns
      const leftHand = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(0.068, 0.044, 0.082)),
        this.matGlove
      );
      leftHand.position.set(-0.046, -0.052, -0.21);
      leftHand.rotation.set(0.12, 0.32, 0.28);
      hand.add(leftHand);

      const leftCuff = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.034, 0.042, 0.22, 10)),
        this.matSuitSleeve
      );
      leftCuff.rotation.set(Math.PI / 2 - 0.18, 0, -0.52);
      leftCuff.position.set(-0.145, -0.125, -0.15);
      hand.add(leftCuff);
    }

    return hand;
  }

  private buildMuzzleFlash(accentHex: string): {
    group: THREE.Group;
    mats: THREE.MeshBasicMaterial[];
    light: THREE.PointLight;
  } {
    const group = new THREE.Group();
    group.visible = false;

    const coreMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const flareMat = this.track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(accentHex),
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );

    const coreGeo = this.track(new THREE.SphereGeometry(0.028, 10, 10));
    const core = new THREE.Mesh(coreGeo, coreMat);
    group.add(core);

    // 4 tapered spike cones radiating outward for a sharp, organic starburst flash
    const spikeGeo = this.track(new THREE.ConeGeometry(0.018, 0.11, 5));
    for (let i = 0; i < 6; i++) {
      const spike = new THREE.Mesh(spikeGeo, flareMat);
      const ang = (i * Math.PI * 2) / 6;
      spike.position.set(Math.cos(ang) * 0.048, Math.sin(ang) * 0.048, 0);
      spike.rotation.z = ang - Math.PI / 2;
      group.add(spike);
    }

    const coneGeo = this.track(new THREE.ConeGeometry(0.032, 0.17, 8, 1, true));
    coneGeo.rotateX(-Math.PI / 2);
    const cone = new THREE.Mesh(coneGeo, flareMat);
    cone.position.z = -0.085;
    group.add(cone);

    const light = new THREE.PointLight(new THREE.Color(accentHex), 0, 2.2, 1.5);
    light.position.set(0, 0.02, -0.06);

    return { group, mats: [coreMat, flareMat], light };
  }

  private buildGripBase(root: THREE.Group, accentMat: THREE.MeshStandardMaterial): void {
    const gripGeo = this.track(new THREE.BoxGeometry(0.046, 0.125, 0.068));
    const grip = new THREE.Mesh(gripGeo, this.matMatteGrip);
    grip.position.set(0, -0.082, 0.024);
    grip.rotation.x = 0.24;
    root.add(grip);

    // Trigger guard
    const guardGeo = this.track(new THREE.BoxGeometry(0.022, 0.012, 0.075));
    const guard = new THREE.Mesh(guardGeo, this.matDarkAlloy);
    guard.position.set(0, -0.052, -0.036);
    root.add(guard);

    // Rear FPS Tactical Sight Block + Glowing Charge Indicator Strip (faces the player cleanly!)
    const rearCap = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.062, 0.022, 0.04)),
      this.matTitanium
    );
    rearCap.position.set(0, 0.048, 0.055);
    root.add(rearCap);

    const chargeStrip = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.046, 0.011, 0.008)),
      accentMat
    );
    chargeStrip.position.set(0, 0.048, 0.077);
    root.add(chargeStrip);

    // Top Picatinny / cooling rib rail running along the receiver
    const rail = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.028, 0.012, 0.19)),
      this.matTitanium
    );
    rail.position.set(0, 0.055, -0.065);
    root.add(rail);
  }

  private buildWeaponRig(id: AnyActiveWeaponId): BuiltWeaponRig {
    const profile = getViewmodelProfile(id);
    const root = new THREE.Group();
    const accentColor = new THREE.Color(profile.accentHex);

    const accentMat = this.track(
      new THREE.MeshStandardMaterial({
        color: accentColor,
        emissive: accentColor,
        emissiveIntensity: 1.65,
        roughness: 0.2,
        metalness: 0.2,
      })
    );

    const muzzleAnchor = new THREE.Object3D();
    let spinGroup: THREE.Object3D | undefined;
    let counterSpinGroup: THREE.Object3D | undefined;

    // Attach hand/forearm (open palm for Repulsor gauntlet, standard grip for all guns/tools)
    root.add(this.buildHandRig(accentMat, id === 'force-shove'));

    if (id !== 'force-shove') {
      this.buildGripBase(root, accentMat);
    }

    switch (id) {
      case 'pulse-blaster': {
        // Sleek tactical pulse carbine with glowing cyan side plasma core
        const body = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.068, 0.082, 0.34)),
          this.matDarkAlloy
        );
        body.position.set(0, 0, -0.07);
        root.add(body);

        const shroud = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.074, 0.032, 0.28)),
          this.matTitanium
        );
        shroud.position.set(0, 0.044, -0.08);
        root.add(shroud);

        const barrelGeo = this.track(new THREE.CylinderGeometry(0.017, 0.022, 0.22, 12));
        barrelGeo.rotateX(Math.PI / 2);
        const barrel = new THREE.Mesh(barrelGeo, this.matTitanium);
        barrel.position.set(0, 0.012, -0.32);
        root.add(barrel);

        const core = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.076, 0.02, 0.19)),
          accentMat
        );
        core.position.set(0, 0.014, -0.1);
        root.add(core);

        const sight = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.032, 0.024, 0.048)),
          this.matDarkAlloy
        );
        sight.position.set(0, 0.068, -0.02);
        root.add(sight);

        const holoDot = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.012, 0.008, 0.008)),
          accentMat
        );
        holoDot.position.set(0, 0.07, -0.046);
        root.add(holoDot);

        muzzleAnchor.position.set(0, 0.012, -0.44);
        break;
      }

      case 'scatter-shot': {
        // Heavy twin-barrel plasma combat shotgun with amber capacitor rails
        const receiver = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.098, 0.092, 0.32)),
          this.matDarkAlloy
        );
        receiver.position.set(0, 0, -0.06);
        root.add(receiver);

        const pump = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.088, 0.045, 0.16)),
          this.matMatteGrip
        );
        pump.position.set(0, -0.034, -0.26);
        root.add(pump);

        const bGeo = this.track(new THREE.CylinderGeometry(0.022, 0.024, 0.3, 12));
        bGeo.rotateX(Math.PI / 2);
        for (const side of [-0.025, 0.025]) {
          const b = new THREE.Mesh(bGeo, this.matTitanium);
          b.position.set(side, 0.018, -0.32);
          root.add(b);

          const cell = new THREE.Mesh(
            this.track(new THREE.BoxGeometry(0.014, 0.024, 0.2)),
            accentMat
          );
          cell.position.set(side * 2.1, 0.012, -0.1);
          root.add(cell);
        }

        const brake = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.092, 0.052, 0.045)),
          this.matBrass
        );
        brake.position.set(0, 0.018, -0.45);
        root.add(brake);

        muzzleAnchor.position.set(0, 0.018, -0.49);
        break;
      }

      case 'gravity-wave': {
        // Golden seismic shockwave emitter with 3 concentric spinning resonance rings
        const housing = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.048, 0.055, 0.28, 12)),
          this.matDarkAlloy
        );
        housing.rotation.x = Math.PI / 2;
        housing.position.set(0, 0.005, -0.09);
        root.add(housing);

        const collar = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.068, 0.052, 0.06, 12)),
          this.matBrass
        );
        collar.rotation.x = Math.PI / 2;
        collar.position.set(0, 0.005, -0.25);
        root.add(collar);

        const spin = new THREE.Group();
        spin.position.set(0, 0.005, -0.34);
        for (let i = 0; i < 3; i++) {
          const ring = new THREE.Mesh(
            this.track(new THREE.TorusGeometry(0.052 + i * 0.014, 0.006, 8, 20)),
            i === 1 ? accentMat : this.matBrass
          );
          ring.position.z = -i * 0.032;
          spin.add(ring);
        }
        const core = new THREE.Mesh(
          this.track(new THREE.IcosahedronGeometry(0.032, 1)),
          accentMat
        );
        spin.add(core);
        root.add(spin);
        spinGroup = spin;

        muzzleAnchor.position.set(0, 0.005, -0.44);
        break;
      }

      case 'force-shove': {
        // Open-palm kinetic repulsor gauntlet with glowing emitter disc & wrist coils
        const plate = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.036, 0.04, 0.018, 16)),
          this.matTitanium
        );
        plate.rotation.x = Math.PI / 2;
        plate.position.set(-0.012, -0.025, -0.044);
        root.add(plate);

        const emitter = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.026, 0.026, 0.014, 16)),
          accentMat
        );
        emitter.rotation.x = Math.PI / 2;
        emitter.position.set(-0.012, -0.025, -0.052);
        root.add(emitter);

        const spin = new THREE.Group();
        spin.position.set(-0.012, -0.025, -0.068);
        const halo = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.042, 0.0045, 8, 20)),
          accentMat
        );
        spin.add(halo);
        root.add(spin);
        spinGroup = spin;

        muzzleAnchor.position.set(-0.012, -0.025, -0.1);
        break;
      }

      case 'vortex-gun': {
        // 3-claw singularity emitter cradling a spinning violet vortex core
        const body = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.082, 0.086, 0.28)),
          this.matObsidian
        );
        body.position.set(0, 0, -0.07);
        root.add(body);

        const clawGeo = this.track(new THREE.BoxGeometry(0.018, 0.022, 0.22));
        for (let i = 0; i < 3; i++) {
          const ang = (i * Math.PI * 2) / 3 + Math.PI / 6;
          const claw = new THREE.Mesh(clawGeo, this.matTitanium);
          claw.position.set(Math.cos(ang) * 0.056, Math.sin(ang) * 0.056 + 0.01, -0.29);
          claw.rotation.z = ang;
          root.add(claw);
        }

        const spin = new THREE.Group();
        spin.position.set(0, 0.01, -0.34);
        const orb = new THREE.Mesh(
          this.track(new THREE.SphereGeometry(0.028, 12, 12)),
          this.matObsidian
        );
        spin.add(orb);
        const ring1 = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.046, 0.006, 8, 22)),
          accentMat
        );
        spin.add(ring1);
        root.add(spin);
        spinGroup = spin;

        const cSpin = new THREE.Group();
        cSpin.position.set(0, 0.01, -0.34);
        const ring2 = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.058, 0.0045, 8, 22)),
          accentMat
        );
        ring2.rotation.x = Math.PI / 3;
        cSpin.add(ring2);
        root.add(cSpin);
        counterSpinGroup = cSpin;

        muzzleAnchor.position.set(0, 0.01, -0.43);
        break;
      }

      case 'cryo-beam': {
        // Liquid-nitrogen cryo lance with dual pressurized cyan tanks & frost fins
        const body = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.072, 0.076, 0.34)),
          this.matTitanium
        );
        body.position.set(0, 0, -0.09);
        root.add(body);

        const tankGeo = this.track(new THREE.CylinderGeometry(0.024, 0.024, 0.2, 12));
        tankGeo.rotateX(Math.PI / 2);
        for (const side of [-0.052, 0.052]) {
          const tank = new THREE.Mesh(tankGeo, accentMat);
          tank.position.set(side, 0.008, -0.1);
          root.add(tank);
        }

        const nozzleGeo = this.track(new THREE.CylinderGeometry(0.016, 0.032, 0.22, 10));
        nozzleGeo.rotateX(Math.PI / 2);
        const nozzle = new THREE.Mesh(nozzleGeo, this.matDarkAlloy);
        nozzle.position.set(0, 0.008, -0.35);
        root.add(nozzle);

        // Cooling radiator fins
        const finGeo = this.track(new THREE.CylinderGeometry(0.044, 0.044, 0.008, 12));
        finGeo.rotateX(Math.PI / 2);
        for (let i = 0; i < 4; i++) {
          const fin = new THREE.Mesh(finGeo, this.matTitanium);
          fin.position.set(0, 0.008, -0.26 - i * 0.036);
          root.add(fin);
        }

        muzzleAnchor.position.set(0, 0.008, -0.47);
        break;
      }

      case 'anti-grav': {
        // Forked emerald Zero-G field wand cradling a floating spinning octahedron
        const body = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.064, 0.068, 0.26)),
          this.matDarkAlloy
        );
        body.position.set(0, 0, -0.06);
        root.add(body);

        const prongGeo = this.track(new THREE.BoxGeometry(0.016, 0.018, 0.24));
        for (const side of [-0.042, 0.042]) {
          const prong = new THREE.Mesh(prongGeo, this.matTitanium);
          prong.position.set(side, 0.012, -0.28);
          root.add(prong);
        }

        const cSpin = new THREE.Group();
        cSpin.position.set(0, 0.016, -0.32);
        const crystal = new THREE.Mesh(
          this.track(new THREE.OctahedronGeometry(0.034, 0)),
          accentMat
        );
        cSpin.add(crystal);
        root.add(cSpin);
        counterSpinGroup = cSpin;

        const spin = new THREE.Group();
        spin.position.set(0, 0.016, -0.32);
        const halo = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.052, 0.005, 8, 20)),
          accentMat
        );
        halo.rotation.x = Math.PI / 2;
        spin.add(halo);
        root.add(spin);
        spinGroup = spin;

        muzzleAnchor.position.set(0, 0.016, -0.42);
        break;
      }

      case 'meteor-strike': {
        // Orbital strike laser designator with rangefinder lens & target dish
        const body = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.096, 0.082, 0.24)),
          this.matDarkAlloy
        );
        body.position.set(0, 0.006, -0.06);
        root.add(body);

        const lensGeo = this.track(new THREE.CylinderGeometry(0.024, 0.026, 0.09, 14));
        lensGeo.rotateX(Math.PI / 2);
        const lens = new THREE.Mesh(lensGeo, this.matTitanium);
        lens.position.set(-0.02, 0.016, -0.2);
        root.add(lens);

        const optic = new THREE.Mesh(
          this.track(new THREE.SphereGeometry(0.018, 10, 10)),
          accentMat
        );
        optic.position.set(-0.02, 0.016, -0.245);
        root.add(optic);

        const dish = new THREE.Mesh(
          this.track(new THREE.ConeGeometry(0.044, 0.03, 14, 1, true)),
          this.matBrass
        );
        dish.rotation.x = -Math.PI / 2;
        dish.position.set(0.038, 0.056, -0.14);
        root.add(dish);

        const screen = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.064, 0.036, 0.008)),
          accentMat
        );
        screen.position.set(0, 0.022, 0.062);
        root.add(screen);

        muzzleAnchor.position.set(-0.02, 0.016, -0.28);
        break;
      }

      // ======================== ORBITAL WEAPONS (8) ========================
      case 'solar-lance': {
        // Long gold-trimmed solar focus beam cannon with 3 crystal lenses
        const body = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.088, 0.094, 0.34)),
          this.matDarkAlloy
        );
        body.position.set(0, 0, -0.08);
        root.add(body);

        const spine = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.032, 0.026, 0.44)),
          accentMat
        );
        spine.position.set(0, 0.042, -0.2);
        root.add(spine);

        const spin = new THREE.Group();
        spin.position.set(0, 0.012, -0.34);
        for (let i = 0; i < 3; i++) {
          const ring = new THREE.Mesh(
            this.track(new THREE.TorusGeometry(0.046 - i * 0.007, 0.007, 8, 18)),
            i === 1 ? accentMat : this.matBrass
          );
          ring.position.z = -i * 0.058;
          spin.add(ring);
        }
        root.add(spin);
        spinGroup = spin;

        muzzleAnchor.position.set(0, 0.012, -0.5);
        break;
      }

      case 'plasma-gatling': {
        // Heavy 6-barrel rotary sci-fi minigun with fast-spinning barrel cluster!
        const receiver = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.11, 0.11, 0.28)),
          this.matDarkAlloy
        );
        receiver.position.set(0, 0, -0.05);
        root.add(receiver);

        const drum = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 12)),
          this.matMatteGrip
        );
        drum.rotation.z = Math.PI / 2;
        drum.position.set(0.058, -0.042, -0.08);
        root.add(drum);

        const spin = new THREE.Group();
        spin.position.set(0, 0.014, -0.34);
        const barrelGeo = this.track(new THREE.CylinderGeometry(0.01, 0.01, 0.36, 8));
        barrelGeo.rotateX(Math.PI / 2);
        for (let i = 0; i < 6; i++) {
          const ang = (i * Math.PI * 2) / 6;
          const b = new THREE.Mesh(barrelGeo, this.matTitanium);
          b.position.set(Math.cos(ang) * 0.032, Math.sin(ang) * 0.032, 0);
          spin.add(b);
        }
        const clampGeo = this.track(new THREE.CylinderGeometry(0.048, 0.048, 0.022, 14));
        clampGeo.rotateX(Math.PI / 2);
        const clamp1 = new THREE.Mesh(clampGeo, this.matDarkAlloy);
        clamp1.position.z = -0.05;
        spin.add(clamp1);
        const clamp2 = new THREE.Mesh(clampGeo, accentMat);
        clamp2.position.z = -0.14;
        spin.add(clamp2);
        root.add(spin);
        spinGroup = spin;

        muzzleAnchor.position.set(0, 0.014, -0.53);
        break;
      }

      case 'railgun': {
        // Ultra-long twin-rail electromagnetic accelerator with cobalt plasma channel
        const breech = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.088, 0.095, 0.28)),
          this.matDarkAlloy
        );
        breech.position.set(0, 0, -0.05);
        root.add(breech);

        const railGeo = this.track(new THREE.BoxGeometry(0.022, 0.038, 0.44));
        for (const side of [-0.034, 0.034]) {
          const rail = new THREE.Mesh(railGeo, this.matTitanium);
          rail.position.set(side, 0.016, -0.32);
          root.add(rail);
        }

        // Glowing magnetic accelerator coils bridging the rails
        const coilGeo = this.track(new THREE.BoxGeometry(0.062, 0.014, 0.018));
        for (let i = 0; i < 5; i++) {
          const coil = new THREE.Mesh(coilGeo, accentMat);
          coil.position.set(0, 0.016, -0.16 - i * 0.082);
          root.add(coil);
        }

        const scope = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.016, 0.018, 0.16, 10)),
          this.matObsidian
        );
        scope.rotation.x = Math.PI / 2;
        scope.position.set(0, 0.072, -0.08);
        root.add(scope);

        muzzleAnchor.position.set(0, 0.016, -0.55);
        break;
      }

      case 'meteor-barrage': {
        // Heavy volcanic drum mortar with glowing magma vents
        const body = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.11, 0.1, 0.28)),
          this.matDarkAlloy
        );
        body.position.set(0, 0, -0.07);
        root.add(body);

        const spin = new THREE.Group();
        spin.position.set(0, 0.012, -0.22);
        const drumGeo = this.track(new THREE.CylinderGeometry(0.064, 0.064, 0.14, 8));
        drumGeo.rotateX(Math.PI / 2);
        const drum = new THREE.Mesh(drumGeo, this.matObsidian);
        spin.add(drum);
        const band = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.065, 0.008, 8, 16)),
          accentMat
        );
        spin.add(band);
        root.add(spin);
        spinGroup = spin;

        const barrelGeo = this.track(new THREE.CylinderGeometry(0.056, 0.044, 0.2, 12));
        barrelGeo.rotateX(Math.PI / 2);
        const barrel = new THREE.Mesh(barrelGeo, this.matTitanium);
        barrel.position.set(0, 0.012, -0.37);
        root.add(barrel);

        muzzleAnchor.position.set(0, 0.012, -0.49);
        break;
      }

      case 'homing-swarm': {
        // Quad-tube 2x2 micro-missile pod with emerald nose cones & radar fin
        const pod = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.125, 0.125, 0.34)),
          this.matDarkAlloy
        );
        pod.position.set(0, 0.012, -0.14);
        root.add(pod);

        const tubeGeo = this.track(new THREE.CylinderGeometry(0.022, 0.022, 0.14, 10));
        tubeGeo.rotateX(Math.PI / 2);
        const tipGeo = this.track(new THREE.ConeGeometry(0.018, 0.042, 10));
        tipGeo.rotateX(-Math.PI / 2);

        for (const sx of [-0.03, 0.03]) {
          for (const sy of [-0.03, 0.03]) {
            const tube = new THREE.Mesh(tubeGeo, this.matTitanium);
            tube.position.set(sx, sy + 0.012, -0.34);
            root.add(tube);
            const tip = new THREE.Mesh(tipGeo, accentMat);
            tip.position.set(sx, sy + 0.012, -0.4);
            root.add(tip);
          }
        }

        const radar = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.08, 0.018, 0.055)),
          this.matTitanium
        );
        radar.position.set(0, 0.088, -0.16);
        root.add(radar);

        muzzleAnchor.position.set(0, 0.012, -0.44);
        break;
      }

      case 'nova-bomb': {
        // Heavy crimson fusion mortar cradling an exposed pulsing nova sphere
        const chassis = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.11, 0.105, 0.32)),
          this.matObsidian
        );
        chassis.position.set(0, 0, -0.09);
        root.add(chassis);

        const ribGeo = this.track(new THREE.BoxGeometry(0.018, 0.024, 0.24));
        for (let i = 0; i < 4; i++) {
          const ang = (i * Math.PI) / 2 + Math.PI / 4;
          const rib = new THREE.Mesh(ribGeo, this.matBrass);
          rib.position.set(Math.cos(ang) * 0.058, Math.sin(ang) * 0.058 + 0.01, -0.32);
          root.add(rib);
        }

        const cSpin = new THREE.Group();
        cSpin.position.set(0, 0.01, -0.35);
        const core = new THREE.Mesh(
          this.track(new THREE.IcosahedronGeometry(0.042, 1)),
          accentMat
        );
        cSpin.add(core);
        root.add(cSpin);
        counterSpinGroup = cSpin;

        muzzleAnchor.position.set(0, 0.01, -0.45);
        break;
      }

      case 'cryo-ray': {
        // Golden gravity tuning-fork resonator with dual curved prongs & harmonic rings
        const base = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.094, 0.082, 0.28)),
          this.matDarkAlloy
        );
        base.position.set(0, 0, -0.07);
        root.add(base);

        const forkGeo = this.track(new THREE.BoxGeometry(0.022, 0.042, 0.34));
        for (const side of [-0.058, 0.058]) {
          const fork = new THREE.Mesh(forkGeo, this.matBrass);
          fork.position.set(side, 0.012, -0.31);
          root.add(fork);
        }

        const spin = new THREE.Group();
        spin.position.set(0, 0.012, -0.36);
        const ring1 = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.048, 0.008, 8, 22)),
          accentMat
        );
        spin.add(ring1);
        const ring2 = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.032, 0.006, 8, 18)),
          accentMat
        );
        ring2.position.z = -0.055;
        spin.add(ring2);
        root.add(spin);
        spinGroup = spin;

        muzzleAnchor.position.set(0, 0.012, -0.48);
        break;
      }

      case 'black-hole': {
        // Armored obsidian dark-matter projector framing a miniature event horizon + accretion ring
        const hull = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.105, 0.095, 0.3)),
          this.matObsidian
        );
        hull.position.set(0, 0, -0.08);
        root.add(hull);

        const prongGeo = this.track(new THREE.BoxGeometry(0.018, 0.018, 0.24));
        for (let i = 0; i < 4; i++) {
          const ang = (i * Math.PI) / 2;
          const p = new THREE.Mesh(prongGeo, this.matDarkAlloy);
          p.position.set(Math.cos(ang) * 0.062, Math.sin(ang) * 0.062 + 0.01, -0.31);
          root.add(p);
        }

        const horizon = new THREE.Mesh(
          this.track(new THREE.SphereGeometry(0.032, 14, 14)),
          this.track(new THREE.MeshBasicMaterial({ color: 0x020105 }))
        );
        horizon.position.set(0, 0.01, -0.35);
        root.add(horizon);

        const spin = new THREE.Group();
        spin.position.set(0, 0.01, -0.35);
        const accretion = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.054, 0.007, 8, 24)),
          accentMat
        );
        accretion.rotation.x = 1.15;
        spin.add(accretion);
        root.add(spin);
        spinGroup = spin;

        muzzleAnchor.position.set(0, 0.01, -0.45);
        break;
      }
    }

    root.add(muzzleAnchor);

    const flash = this.buildMuzzleFlash(profile.accentHex);
    muzzleAnchor.add(flash.group);
    muzzleAnchor.add(flash.light);

    return {
      root,
      muzzleAnchor,
      spinGroup,
      counterSpinGroup,
      pulseMat: accentMat,
      muzzleFlashGroup: flash.group,
      muzzleFlashMats: flash.mats,
      muzzleLight: flash.light,
    };
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
    this.rigs.clear();
  }
}
