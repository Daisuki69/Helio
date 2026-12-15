/**
 * First-Person 3D Weapon Viewmodel Rig (Dedicated Depth-Cleared Overlay Pass).
 *
 * Renders a sculpted first-person hand/forearm (Surface) or armored cockpit gimbal mount (Orbital)
 * holding 16 distinct composite multi-part 3D sci-fi weapons with PBR material contrast,
 * emissive energy cores, rotating barrels/containment rings, starburst muzzle flashes,
 * recoil kickback, walk bob, look sway, and exact screen-aligned muzzle world-origin projection.
 */

import * as THREE from 'three';
import assetManifest from '../data/assetManifest.json';
import { sharedGlbAssetManager } from './glbAssetManager';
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

function createBrushedAlloyTextures(): {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 128;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#606060';
  rCtx.fillRect(0, 0, size, size);

  let s = 314159;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let y = 0; y < size; y++) {
    const tone = 116 + Math.floor(rand() * 26);
    bCtx.fillStyle = `rgb(${tone},${tone},${tone})`;
    bCtx.fillRect(0, y, size, 1);

    const rTone = 78 + Math.floor(rand() * 34);
    rCtx.fillStyle = `rgb(${rTone},${rTone},${rTone})`;
    rCtx.fillRect(0, y, size, 1);
  }
  // Fine horizontal machining brush streaks + panel bevel seam
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 14 + rand() * 44;
    bCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.14)';
    bCtx.fillRect(x, y, len, 1);
  }
  bCtx.fillStyle = '#484848';
  bCtx.fillRect(0, 62, size, 2);
  rCtx.fillStyle = '#a8a8a8';
  rCtx.fillRect(0, 62, size, 2);

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);

  return { bumpMap, roughnessMap };
}

function createKnurledGripTexture(): THREE.CanvasTexture {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#525252';
  ctx.fillRect(0, 0, size, size);

  // Diamond knurling pattern
  ctx.strokeStyle = '#bcbcbc';
  ctx.lineWidth = 2;
  const step = 12;
  for (let i = -size; i < size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createEvaWeaveTexture(): THREE.CanvasTexture {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#7c7c7c';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 8) {
    for (let x = 0; x < size; x += 8) {
      const checker = ((x + y) / 8) % 2 === 0;
      ctx.fillStyle = checker ? '#929292' : '#686868';
      ctx.fillRect(x, y, 7, 7);
    }
  }
  // Quilted pressure rib line
  ctx.fillStyle = '#505050';
  ctx.fillRect(0, 46, size, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

/**
 * Rounded & chamfered beveled hull geometry replacing harsh sharp BoxGeometry bricks.
 */
function createBeveledBoxGeo(
  width: number,
  height: number,
  depth: number,
  bevel = 0.006,
  radiusRatio = 0.22
): THREE.BufferGeometry {
  const b = Math.min(bevel, width * 0.24, height * 0.24, depth * 0.24);
  const w = Math.max(0.002, width - b * 2);
  const h = Math.max(0.002, height - b * 2);
  const d = Math.max(0.002, depth - b * 2);
  const r = Math.min(w, h) * radiusRatio;
  const hw = w * 0.5;
  const hh = h * 0.5;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.center();
  return geo;
}

/**
 * Contoured angled ergonomic pistol grip with slight swell & trigger cutout bevel.
 */
function createErgonomicGripGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.026, 0.062);
  shape.lineTo(0.032, 0.062);
  shape.quadraticCurveTo(0.036, 0.015, 0.024, -0.058);
  shape.lineTo(-0.024, -0.062);
  shape.quadraticCurveTo(-0.032, -0.02, -0.022, 0.012);
  shape.quadraticCurveTo(-0.03, 0.035, -0.026, 0.062);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.034,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 5,
  });
  geo.center();
  geo.rotateY(Math.PI / 2);
  return geo;
}

/**
 * Turned lathe profile for machined muzzle brakes, flared emitters, and cuffed sleeves.
 */
function createTurnedNozzleGeo(
  rRear: number,
  rMid: number,
  rFront: number,
  length: number
): THREE.BufferGeometry {
  const hl = length * 0.5;
  const pts = [
    new THREE.Vector2(rRear * 0.55, -hl),
    new THREE.Vector2(rRear, -hl),
    new THREE.Vector2(rRear, -hl * 0.35),
    new THREE.Vector2(rMid, -hl * 0.1),
    new THREE.Vector2(rMid, hl * 0.45),
    new THREE.Vector2(rFront, hl * 0.72),
    new THREE.Vector2(rFront, hl),
    new THREE.Vector2(rFront * 0.62, hl),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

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
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
    keyLight.position.set(1.6, 2.2, 1.8);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.22);
    rimLight.position.set(-2.0, 0.9, -1.2);
    this.scene.add(rimLight);

    const hemi = new THREE.HemisphereLight(0xbfd7ff, 0x161b28, 0.72);
    this.scene.add(hemi);

    this.pivotGroup = new THREE.Group();
    this.pivotGroup.visible = false;
    this.scene.add(this.pivotGroup);

    const alloyTex = createBrushedAlloyTextures();
    this.track(alloyTex.bumpMap);
    this.track(alloyTex.roughnessMap);
    const knurlTex = this.track(createKnurledGripTexture());
    const weaveTex = this.track(createEvaWeaveTexture());

    // Shared PBR materials with micro-detail maps
    this.matDarkAlloy = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x1e2533,
        metalness: 0.78,
        roughness: 0.36,
        bumpMap: alloyTex.bumpMap,
        bumpScale: 0.0025,
        roughnessMap: alloyTex.roughnessMap,
      })
    );
    this.matTitanium = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x9aa6b8,
        metalness: 0.88,
        roughness: 0.28,
        bumpMap: alloyTex.bumpMap,
        bumpScale: 0.002,
        roughnessMap: alloyTex.roughnessMap,
      })
    );
    this.matMatteGrip = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x141821,
        metalness: 0.06,
        roughness: 0.88,
        bumpMap: knurlTex,
        bumpScale: 0.0045,
      })
    );
    this.matBrass = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xc89b4b,
        metalness: 0.85,
        roughness: 0.3,
        bumpMap: alloyTex.bumpMap,
        bumpScale: 0.0018,
      })
    );
    this.matGlove = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x262e3d,
        metalness: 0.14,
        roughness: 0.78,
        bumpMap: weaveTex,
        bumpScale: 0.0032,
      })
    );
    this.matSuitSleeve = this.track(
      new THREE.MeshStandardMaterial({
        color: mode === 'surface' ? 0xdbe2ec : 0x283244,
        metalness: mode === 'surface' ? 0.12 : 0.62,
        roughness: mode === 'surface' ? 0.68 : 0.36,
        bumpMap: weaveTex,
        bumpScale: 0.0035,
      })
    );
    this.matObsidian = this.track(
      new THREE.MeshStandardMaterial({ color: 0x0b0e16, metalness: 0.82, roughness: 0.22 })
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

  private adsHidden = false;

  public setAdsHidden(hidden: boolean): void {
    this.adsHidden = hidden;
  }

  public render(renderer: THREE.WebGLRenderer): void {
    if (this.adsHidden || !this.pivotGroup.visible || !this.activeRig) return;
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = prevAutoClear;
  }

  /**
   * Builds a sculpted first-person gloved hand & EVA forearm (or armored orbital wrist mount)
   * using contoured LatheGeometry sleeves, beveled ExtrudeGeometry plates, and rounded CapsuleGeometry fingers.
   */
  private buildHandRig(
    accentMat: THREE.MeshStandardMaterial,
    openPalm = false
  ): THREE.Group {
    const hand = new THREE.Group();

    // Contoured ribbed forearm sleeve using turned LatheGeometry
    const sleevePts = [
      new THREE.Vector2(0.039, -0.18),
      new THREE.Vector2(0.044, -0.11),
      new THREE.Vector2(0.047, -0.02),
      new THREE.Vector2(0.051, 0.08),
      new THREE.Vector2(0.055, 0.18),
    ];
    const sleeveGeo = this.track(new THREE.LatheGeometry(sleevePts, 16));
    sleeveGeo.rotateX(Math.PI / 2);
    const sleeve = new THREE.Mesh(sleeveGeo, this.matSuitSleeve);
    sleeve.position.set(0.055, -0.115, 0.21);
    sleeve.rotation.set(-0.2, -0.24, 0.12);
    hand.add(sleeve);

    // Metallic EVA wrist cuff ring + glowing status accent band
    const cuffGeo = this.track(createTurnedNozzleGeo(0.048, 0.052, 0.045, 0.042));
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
      // Open tactical repulsor gauntlet angled slightly inward with articulated CapsuleGeometry fingers
      const gauntletGroup = new THREE.Group();
      gauntletGroup.position.set(-0.015, -0.015, -0.02);
      gauntletGroup.rotation.set(-0.16, -0.32, 0.14);

      const palmGeo = this.track(createBeveledBoxGeo(0.095, 0.102, 0.036, 0.006));
      const palm = new THREE.Mesh(palmGeo, this.matGlove);
      gauntletGroup.add(palm);

      // Armored dorsal plate + glowing repulsor core on back of hand
      const backPlate = new THREE.Mesh(
        this.track(createBeveledBoxGeo(0.072, 0.066, 0.016, 0.004)),
        this.matDarkAlloy
      );
      backPlate.position.set(0, 0.002, 0.02);
      gauntletGroup.add(backPlate);

      const dorsalCore = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.022, 0.024, 0.012, 16)),
        accentMat
      );
      dorsalCore.rotation.x = Math.PI / 2;
      dorsalCore.position.set(0, 0.002, 0.028);
      gauntletGroup.add(dorsalCore);

      // Contoured titanium knuckle stabilizer bar
      const knuckleBar = new THREE.Mesh(
        this.track(createBeveledBoxGeo(0.098, 0.018, 0.026, 0.004)),
        this.matTitanium
      );
      knuckleBar.position.set(0, 0.048, 0.012);
      gauntletGroup.add(knuckleBar);

      // 4 articulated CapsuleGeometry fingers with proximal + distal phalanx curl & metallic knuckle caps
      const proxGeo = this.track(new THREE.CapsuleGeometry(0.0095, 0.026, 4, 8));
      const distGeo = this.track(new THREE.CapsuleGeometry(0.0082, 0.022, 4, 8));
      const capGeo = this.track(new THREE.SphereGeometry(0.0105, 8, 8));
      for (let i = 0; i < 4; i++) {
        const fingerGroup = new THREE.Group();
        const offset = (i - 1.5) * 0.0235;
        fingerGroup.position.set(offset, 0.056 - Math.abs(offset) * 0.22, -0.002);
        fingerGroup.rotation.set(-0.22, 0, -offset * 1.9);

        const cap = new THREE.Mesh(capGeo, this.matDarkAlloy);
        const prox = new THREE.Mesh(proxGeo, this.matGlove);
        prox.position.set(0, 0.018, -0.004);
        const dist = new THREE.Mesh(distGeo, this.matGlove);
        dist.position.set(0, 0.044, -0.012);
        dist.rotation.x = -0.32;

        fingerGroup.add(cap, prox, dist);
        gauntletGroup.add(fingerGroup);
      }

      // Rounded thumb on inner left edge
      const thumbGeo = this.track(new THREE.CapsuleGeometry(0.011, 0.04, 4, 8));
      const thumb = new THREE.Mesh(thumbGeo, this.matGlove);
      thumb.position.set(-0.062, -0.004, -0.006);
      thumb.rotation.set(-0.18, 0.15, 0.56);
      gauntletGroup.add(thumb);

      hand.add(gauntletGroup);
    } else {
      // Right gloved hand gripping handle & upper receiver with rounded capsules & beveled dorsal plate
      const palmGeo = this.track(createBeveledBoxGeo(0.072, 0.074, 0.082, 0.009));
      const palm = new THREE.Mesh(palmGeo, this.matGlove);
      palm.position.set(0.012, -0.062, 0.018);
      palm.rotation.set(0.16, -0.06, 0);
      hand.add(palm);

      // Beveled titanium knuckle armor ridge
      const knuckleGeo = this.track(createBeveledBoxGeo(0.078, 0.022, 0.038, 0.005));
      const knuckle = new THREE.Mesh(knuckleGeo, this.matTitanium);
      knuckle.position.set(0.012, -0.038, -0.014);
      hand.add(knuckle);

      // Articulated curled fingers wrapping the front of the grip
      const wrapFingerGeo = this.track(new THREE.CapsuleGeometry(0.009, 0.036, 4, 8));
      wrapFingerGeo.rotateZ(Math.PI / 2);
      for (let i = 0; i < 3; i++) {
        const wf = new THREE.Mesh(wrapFingerGeo, this.matGlove);
        wf.position.set(-0.006, -0.066 - i * 0.018, -0.014 + i * 0.005);
        hand.add(wf);
      }

      // Curled thumb visibly resting on the inner left side of receiver
      const thumbGeo = this.track(new THREE.CapsuleGeometry(0.013, 0.046, 4, 8));
      thumbGeo.rotateX(Math.PI / 2);
      const thumb = new THREE.Mesh(thumbGeo, this.matGlove);
      thumb.position.set(-0.044, -0.012, -0.01);
      thumb.rotation.set(0.18, 0.2, 0.14);
      hand.add(thumb);

      // Rounded left support hand cradling forward underside of heavy tools/guns
      const leftHand = new THREE.Mesh(
        this.track(createBeveledBoxGeo(0.068, 0.044, 0.082, 0.008)),
        this.matGlove
      );
      leftHand.position.set(-0.046, -0.052, -0.21);
      leftHand.rotation.set(0.12, 0.32, 0.28);
      hand.add(leftHand);

      const leftCuff = new THREE.Mesh(
        this.track(new THREE.LatheGeometry(sleevePts.map((p) => new THREE.Vector2(p.x * 0.8, p.y * 0.65)), 12)),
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
    const gripGeo = this.track(createErgonomicGripGeo());
    const grip = new THREE.Mesh(gripGeo, this.matMatteGrip);
    grip.position.set(0, -0.082, 0.024);
    grip.rotation.x = 0.22;
    root.add(grip);

    // Beveled trigger guard
    const guardGeo = this.track(createBeveledBoxGeo(0.022, 0.012, 0.075, 0.003));
    const guard = new THREE.Mesh(guardGeo, this.matDarkAlloy);
    guard.position.set(0, -0.052, -0.036);
    root.add(guard);

    // Rear FPS Tactical Sight Block + Glowing Charge Indicator Strip (faces the player cleanly!)
    const rearCap = new THREE.Mesh(
      this.track(createBeveledBoxGeo(0.062, 0.022, 0.04, 0.004)),
      this.matTitanium
    );
    rearCap.position.set(0, 0.048, 0.055);
    root.add(rearCap);

    const chargeStrip = new THREE.Mesh(
      this.track(createBeveledBoxGeo(0.046, 0.011, 0.008, 0.002)),
      accentMat
    );
    chargeStrip.position.set(0, 0.048, 0.077);
    root.add(chargeStrip);

    // Top Picatinny / cooling rib rail running along the receiver
    const rail = new THREE.Mesh(
      this.track(createBeveledBoxGeo(0.028, 0.012, 0.19, 0.003)),
      this.matTitanium
    );
    rail.position.set(0, 0.055, -0.065);
    root.add(rail);
  }

  private buildWeaponRig(id: AnyActiveWeaponId): BuiltWeaponRig {
    const profile = getViewmodelProfile(id);
    const wrapper = new THREE.Group();
    const root = new THREE.Group();
    wrapper.add(root);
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

    wrapper.add(this.buildHandRig(accentMat, id === 'force-shove'));

    if (id !== 'force-shove') {
      this.buildGripBase(root, accentMat);
    }

    const weaponGlbMap: Record<
      string,
      { url: string; length: number; yaw: number; offsetY: number; offsetZ: number; tint?: number }
    > = {};
    const byKey = new Map<string, { url: string; yawOffsetRad?: number }>();
    const manifestWeapons = assetManifest.categories?.weapons ?? [];
    for (let i = 0; i < manifestWeapons.length; i++) {
      const w = manifestWeapons[i];
      byKey.set(w.key, w);
    }
    const mapGlb = (
      weaponId: string,
      assetKey: string,
      length: number,
      yaw: number,
      offsetY: number,
      offsetZ: number,
      tint?: number
    ) => {
      const entry = byKey.get(assetKey);
      if (entry) {
        weaponGlbMap[weaponId] = { url: entry.url, length, yaw, offsetY, offsetZ, tint };
      }
    };

    mapGlb('sniper-rifle', 'weapon_sniper', 0.78, 0, -0.015, -0.22);
    mapGlb('pulse-blaster', 'weapon_rifle', 0.62, 0, -0.015, -0.18);
    mapGlb('scatter-shot', 'weapon_shotgun', 0.62, 0, -0.015, -0.18, 0x475569);
    mapGlb('hand-cannon', 'weapon_revolver', 0.46, 0, -0.01, -0.17, 0x64748b);
    mapGlb('lightning-rail', 'weapon_lightning', 0.62, 0, -0.01, -0.2, 0x38bdf8);
    mapGlb('photon-ray', 'weapon_raygun', 0.48, 0, -0.01, -0.17, 0x10b981);
    mapGlb('sawed-off', 'weapon_sawedoff', 0.54, Math.PI, -0.015, -0.18);
    mapGlb('flamethrower', 'weapon_blaster_d', 0.62, 0, -0.015, -0.2, 0xf97316);
    mapGlb('rotary-minigun', 'weapon_blaster_e', 0.76, 0, -0.025, -0.24, 0x38bdf8);
    mapGlb('mini-nuke', 'weapon_blaster_f', 0.74, 0, -0.02, -0.24, 0xfacc15);
    mapGlb('grenade-launcher', 'weapon_blaster_g', 0.58, 0, -0.015, -0.2, 0x22c55e);
    mapGlb('orbital-strike', 'weapon_longpistol', 0.52, 0, -0.01, -0.18, 0xec4899);
    mapGlb('vortex-gun', 'weapon_blaster_m', 0.56, 0, -0.01, -0.19, 0xa855f7);
    mapGlb('cryo-beam', 'weapon_blaster', 0.5, 0, -0.01, -0.17, 0x38bdf8);
    mapGlb('arc-taser', 'weapon_pistol', 0.44, 0, -0.01, -0.16, 0xfacc15);
    mapGlb('bounce-cannon', 'weapon_blaster', 0.52, 0, -0.01, -0.18, 0x22d3ee);
    mapGlb('grapple-hook', 'weapon_pistol', 0.44, 0, -0.01, -0.16, 0x2dd4bf);
    mapGlb('anti-grav', 'weapon_blaster_m', 0.52, 0, -0.01, -0.18, 0x34d399);
    mapGlb('sticky-c4', 'weapon_grenade', 0.22, 0, 0.01, -0.14, 0xef4444);

    mapGlb('solar-lance', 'weapon_blaster_p', 0.72, 0, -0.015, -0.23, 0xf59e0b);
    mapGlb('railgun', 'weapon_sniper', 0.82, 0, -0.015, -0.24, 0x38bdf8);
    mapGlb('death-beam', 'weapon_blaster_f', 0.78, 0, -0.02, -0.25, 0x84cc16);
    mapGlb('solar-flare', 'weapon_raygun', 0.54, 0, -0.01, -0.19, 0xf97316);
    mapGlb('meteor-barrage', 'weapon_blaster_g', 0.64, 0, -0.015, -0.22, 0xf97316);
    mapGlb('moon-throw', 'weapon_blaster_e', 0.74, 0, -0.02, -0.24, 0x94a3b8);
    mapGlb('black-hole', 'weapon_blaster_m', 0.62, 0, -0.01, -0.21, 0xa855f7);
    mapGlb('wormhole-rift', 'weapon_blaster_m', 0.6, 0, -0.01, -0.2, 0xc084fc);
    mapGlb('mirv-nukes', 'weapon_blaster_f', 0.74, 0, -0.02, -0.24, 0xfde047);
    mapGlb('invasion-fleet', 'weapon_longpistol', 0.56, 0, -0.01, -0.19, 0x60a5fa);
    mapGlb('nova-bomb', 'weapon_blaster_p', 0.74, 0, -0.02, -0.24, 0xfb7185);
    mapGlb('lightning-storm', 'weapon_lightning', 0.66, 0, -0.01, -0.21, 0x38bdf8);
    mapGlb('cryo-ray', 'weapon_blaster', 0.58, 0, -0.01, -0.19, 0x67e8f9);
    mapGlb('terra-shield', 'weapon_raygun', 0.52, 0, -0.01, -0.18, 0x14b8a6);
    mapGlb('space-worm', 'weapon_blaster_d', 0.66, 0, -0.015, -0.22, 0xa3e635);
    mapGlb('grey-goo', 'weapon_blaster_g', 0.6, 0, -0.015, -0.2, 0x94a3b8);

    const glbSpec = weaponGlbMap[id];
    if (glbSpec && this.mode === 'surface') {
      let rigDisposed = false;
      this.disposables.push({
        dispose: () => {
          rigDisposed = true;
        },
      });
      void sharedGlbAssetManager
        .cloneWeaponAligned(glbSpec.url, glbSpec.length, glbSpec.yaw)
        .then((glbGun) => {
          if (!glbGun || rigDisposed) return;
          glbGun.position.set(0, glbSpec.offsetY, glbSpec.offsetZ);
          if (glbSpec.tint !== undefined) {
            const tintCol = new THREE.Color(glbSpec.tint);
            glbGun.traverse((obj) => {
              const m = obj as THREE.Mesh;
              if (!m.isMesh || !m.material) return;
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              for (let k = 0; k < mats.length; k++) {
                const sm = mats[k] as THREE.MeshStandardMaterial;
                if (sm && sm.color) {
                  const clonedMat = sm.clone();
                  clonedMat.color.lerp(tintCol, 0.42);
                  if (!clonedMat.map && clonedMat.metalness < 0.35) {
                    clonedMat.metalness = 0.68;
                    clonedMat.roughness = 0.34;
                  }
                  clonedMat.emissive = tintCol.clone();
                  clonedMat.emissiveIntensity = 0.22;
                  if (Array.isArray(m.material)) m.material[k] = clonedMat;
                  else m.material = clonedMat;
                  this.disposables.push(clonedMat);
                }
              }
            });
          }
          root.visible = false;
          wrapper.add(glbGun);
        });
    }

    switch (id) {
      case 'pulse-blaster': {
        // Sleek chamfered pulse carbine with glowing cyan side plasma core & turned muzzle brake
        const body = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.068, 0.082, 0.34, 0.008)),
          this.matDarkAlloy
        );
        body.position.set(0, 0, -0.07);
        root.add(body);

        const shroud = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.074, 0.032, 0.28, 0.006)),
          this.matTitanium
        );
        shroud.position.set(0, 0.044, -0.08);
        root.add(shroud);

        const barrel = new THREE.Mesh(
          this.track(createTurnedNozzleGeo(0.022, 0.017, 0.021, 0.22)),
          this.matTitanium
        );
        barrel.position.set(0, 0.012, -0.32);
        root.add(barrel);

        const core = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.076, 0.02, 0.19, 0.004)),
          accentMat
        );
        core.position.set(0, 0.014, -0.1);
        root.add(core);

        const sight = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.032, 0.024, 0.048, 0.004)),
          this.matDarkAlloy
        );
        sight.position.set(0, 0.068, -0.02);
        root.add(sight);

        const holoDot = new THREE.Mesh(
          this.track(new THREE.SphereGeometry(0.006, 8, 8)),
          accentMat
        );
        holoDot.position.set(0, 0.07, -0.046);
        root.add(holoDot);

        muzzleAnchor.position.set(0, 0.012, -0.44);
        break;
      }

      case 'scatter-shot': {
        // Heavy twin-barrel plasma combat shotgun with beveled receiver & brass brake
        const receiver = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.098, 0.092, 0.32, 0.009)),
          this.matDarkAlloy
        );
        receiver.position.set(0, 0, -0.06);
        root.add(receiver);

        const pump = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.088, 0.045, 0.16, 0.007)),
          this.matMatteGrip
        );
        pump.position.set(0, -0.034, -0.26);
        root.add(pump);

        const bGeo = this.track(createTurnedNozzleGeo(0.024, 0.021, 0.023, 0.3));
        for (const side of [-0.025, 0.025]) {
          const b = new THREE.Mesh(bGeo, this.matTitanium);
          b.position.set(side, 0.018, -0.32);
          root.add(b);

          const cell = new THREE.Mesh(
            this.track(createBeveledBoxGeo(0.014, 0.024, 0.2, 0.003)),
            accentMat
          );
          cell.position.set(side * 2.1, 0.012, -0.1);
          root.add(cell);
        }

        const brake = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.092, 0.052, 0.045, 0.006)),
          this.matBrass
        );
        brake.position.set(0, 0.018, -0.45);
        root.add(brake);

        muzzleAnchor.position.set(0, 0.018, -0.49);
        break;
      }

      case 'flamethrower': {
        const chassis = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.105, 0.09, 0.34, 0.009)),
          this.matDarkAlloy
        );
        chassis.position.set(0, 0.005, -0.1);
        root.add(chassis);

        const tank = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.042, 0.042, 0.24, 14)),
          this.matBrass
        );
        tank.rotation.x = Math.PI * 0.5;
        tank.position.set(0.055, -0.035, -0.18);
        root.add(tank);

        const shroud = new THREE.Mesh(
          this.track(createTurnedNozzleGeo(0.038, 0.032, 0.046, 0.28)),
          this.matTitanium
        );
        shroud.position.set(0, 0.015, -0.36);
        root.add(shroud);

        const pilot = new THREE.Mesh(
          this.track(new THREE.ConeGeometry(0.016, 0.055, 8)),
          accentMat
        );
        pilot.position.set(0, -0.02, -0.49);
        root.add(pilot);

        muzzleAnchor.position.set(0, 0.015, -0.51);
        break;
      }

      case 'sticky-c4': {
        const brick = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.15, 0.072, 0.11, 0.008)),
          this.matObsidian
        );
        brick.position.set(0, 0.01, -0.22);
        brick.rotation.x = 0.22;
        root.add(brick);

        const strapGeo = this.track(createBeveledBoxGeo(0.022, 0.078, 0.116, 0.003));
        for (const side of [-0.045, 0.045]) {
          const strap = new THREE.Mesh(strapGeo, this.matTitanium);
          strap.position.set(side, 0.01, -0.22);
          strap.rotation.x = 0.22;
          root.add(strap);
        }

        const led = new THREE.Mesh(
          this.track(new THREE.SphereGeometry(0.018, 10, 8)),
          accentMat
        );
        led.position.set(0, 0.052, -0.21);
        root.add(led);

        const antenna = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.004, 0.005, 0.11, 6)),
          this.matBrass
        );
        antenna.position.set(0.052, 0.088, -0.24);
        root.add(antenna);

        muzzleAnchor.position.set(0, 0.02, -0.3);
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
          this.track(createBeveledBoxGeo(0.082, 0.086, 0.28, 0.008)),
          this.matObsidian
        );
        body.position.set(0, 0, -0.07);
        root.add(body);

        const clawGeo = this.track(createBeveledBoxGeo(0.018, 0.022, 0.22, 0.004));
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
          this.track(createBeveledBoxGeo(0.072, 0.076, 0.34, 0.008)),
          this.matTitanium
        );
        body.position.set(0, 0, -0.09);
        root.add(body);

        const tankGeo = this.track(new THREE.CapsuleGeometry(0.022, 0.16, 6, 12));
        tankGeo.rotateX(Math.PI / 2);
        for (const side of [-0.052, 0.052]) {
          const tank = new THREE.Mesh(tankGeo, accentMat);
          tank.position.set(side, 0.008, -0.1);
          root.add(tank);
        }

        const nozzle = new THREE.Mesh(
          this.track(createTurnedNozzleGeo(0.032, 0.022, 0.018, 0.22)),
          this.matDarkAlloy
        );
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
          this.track(createBeveledBoxGeo(0.064, 0.068, 0.26, 0.008)),
          this.matDarkAlloy
        );
        body.position.set(0, 0, -0.06);
        root.add(body);

        const prongGeo = this.track(createBeveledBoxGeo(0.016, 0.018, 0.24, 0.004));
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

      case 'solar-lance': {
        // Long gold-trimmed solar focus beam cannon with 3 crystal lenses
        const body = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.088, 0.094, 0.34, 0.009)),
          this.matDarkAlloy
        );
        body.position.set(0, 0, -0.08);
        root.add(body);

        const spine = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.032, 0.026, 0.44, 0.004)),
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

      case 'invasion-fleet': {
        // Heavy 6-barrel rotary sci-fi minigun with fast-spinning barrel cluster!
        const receiver = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.11, 0.11, 0.28, 0.01)),
          this.matDarkAlloy
        );
        receiver.position.set(0, 0, -0.05);
        root.add(receiver);

        const drum = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 14)),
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
          this.track(createBeveledBoxGeo(0.088, 0.095, 0.28, 0.009)),
          this.matDarkAlloy
        );
        breech.position.set(0, 0, -0.05);
        root.add(breech);

        const railGeo = this.track(createBeveledBoxGeo(0.022, 0.038, 0.44, 0.004));
        for (const side of [-0.034, 0.034]) {
          const rail = new THREE.Mesh(railGeo, this.matTitanium);
          rail.position.set(side, 0.016, -0.32);
          root.add(rail);
        }

        // Glowing magnetic accelerator coils bridging the rails
        const coilGeo = this.track(createBeveledBoxGeo(0.062, 0.014, 0.018, 0.003));
        for (let i = 0; i < 5; i++) {
          const coil = new THREE.Mesh(coilGeo, accentMat);
          coil.position.set(0, 0.016, -0.16 - i * 0.082);
          root.add(coil);
        }

        const scope = new THREE.Mesh(
          this.track(createTurnedNozzleGeo(0.018, 0.015, 0.02, 0.16)),
          this.matObsidian
        );
        scope.position.set(0, 0.072, -0.08);
        root.add(scope);

        muzzleAnchor.position.set(0, 0.016, -0.55);
        break;
      }

      case 'meteor-barrage': {
        // Heavy volcanic drum mortar with glowing magma vents
        const body = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.11, 0.1, 0.28, 0.01)),
          this.matDarkAlloy
        );
        body.position.set(0, 0, -0.07);
        root.add(body);

        const spin = new THREE.Group();
        spin.position.set(0, 0.012, -0.22);
        const drumGeo = this.track(new THREE.CylinderGeometry(0.064, 0.064, 0.14, 10));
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

        const barrel = new THREE.Mesh(
          this.track(createTurnedNozzleGeo(0.044, 0.048, 0.058, 0.2)),
          this.matTitanium
        );
        barrel.position.set(0, 0.012, -0.37);
        root.add(barrel);

        muzzleAnchor.position.set(0, 0.012, -0.49);
        break;
      }

      case 'mirv-nukes': {
        // Quad-tube 2x2 micro-missile pod with emerald nose cones & radar fin
        const pod = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.125, 0.125, 0.34, 0.011)),
          this.matDarkAlloy
        );
        pod.position.set(0, 0.012, -0.14);
        root.add(pod);

        const tubeGeo = this.track(createTurnedNozzleGeo(0.022, 0.022, 0.025, 0.14));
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
          this.track(createBeveledBoxGeo(0.08, 0.018, 0.055, 0.004)),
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
          this.track(createBeveledBoxGeo(0.11, 0.105, 0.32, 0.01)),
          this.matObsidian
        );
        chassis.position.set(0, 0, -0.09);
        root.add(chassis);

        const ribGeo = this.track(createBeveledBoxGeo(0.018, 0.024, 0.24, 0.004));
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
          this.track(createBeveledBoxGeo(0.094, 0.082, 0.28, 0.009)),
          this.matDarkAlloy
        );
        base.position.set(0, 0, -0.07);
        root.add(base);

        const forkGeo = this.track(createBeveledBoxGeo(0.022, 0.042, 0.34, 0.005));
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
          this.track(createBeveledBoxGeo(0.105, 0.095, 0.3, 0.009)),
          this.matObsidian
        );
        hull.position.set(0, 0, -0.08);
        root.add(hull);

        const prongGeo = this.track(createBeveledBoxGeo(0.018, 0.018, 0.24, 0.004));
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

      case 'bounce-cannon': {
        const frame = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.145, 0.058, 0.36, 0.008)),
          this.matDarkAlloy
        );
        frame.position.set(0, 0.006, -0.14);
        root.add(frame);

        const railGeo = this.track(createBeveledBoxGeo(0.022, 0.022, 0.34, 0.004));
        for (const side of [-0.068, 0.068]) {
          const rail = new THREE.Mesh(railGeo, this.matTitanium);
          rail.position.set(side, 0.012, -0.26);
          root.add(rail);
        }

        const spin = new THREE.Group();
        spin.position.set(0, 0.014, -0.34);
        const disc = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.052, 0.052, 0.012, 16)),
          accentMat
        );
        const rim = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.058, 0.007, 8, 22)),
          this.matBrass
        );
        rim.rotation.x = Math.PI * 0.5;
        spin.add(disc, rim);
        root.add(spin);
        spinGroup = spin;

        muzzleAnchor.position.set(0, 0.014, -0.44);
        break;
      }

      case 'grapple-hook': {
        const chassis = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.095, 0.088, 0.32, 0.009)),
          this.matDarkAlloy
        );
        chassis.position.set(0, 0, -0.1);
        root.add(chassis);

        const spin = new THREE.Group();
        spin.position.set(0, 0.028, -0.16);
        const drum = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.044, 0.044, 0.072, 14)),
          this.matBrass
        );
        drum.rotation.z = Math.PI * 0.5;
        const coil = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.046, 0.008, 8, 18)),
          accentMat
        );
        coil.rotation.y = Math.PI * 0.5;
        spin.add(drum, coil);
        root.add(spin);
        spinGroup = spin;

        const prongGeo = this.track(createBeveledBoxGeo(0.018, 0.02, 0.24, 0.004));
        for (const side of [-0.042, 0.042]) {
          const prong = new THREE.Mesh(prongGeo, this.matTitanium);
          prong.position.set(side, 0.012, -0.34);
          prong.rotation.y = side > 0 ? 0.14 : -0.14;
          root.add(prong);
        }
        const tip = new THREE.Mesh(
          this.track(new THREE.ConeGeometry(0.022, 0.08, 6)),
          accentMat
        );
        tip.rotation.x = -Math.PI * 0.5;
        tip.position.set(0, 0.012, -0.43);
        root.add(tip);

        muzzleAnchor.position.set(0, 0.012, -0.48);
        break;
      }

      case 'arc-taser': {
        const body = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.105, 0.084, 0.3, 0.009)),
          this.matObsidian
        );
        body.position.set(0, 0, -0.09);
        root.add(body);

        const rodGeo = this.track(new THREE.CylinderGeometry(0.012, 0.016, 0.3, 10));
        rodGeo.rotateX(-Math.PI * 0.5);
        const coilGeo = this.track(new THREE.TorusGeometry(0.024, 0.005, 7, 16));
        const orbGeo = this.track(new THREE.SphereGeometry(0.022, 12, 10));

        for (const side of [-0.044, 0.044]) {
          const rod = new THREE.Mesh(rodGeo, this.matBrass);
          rod.position.set(side, 0.018, -0.29);
          root.add(rod);
          for (let r = 0; r < 3; r++) {
            const c = new THREE.Mesh(coilGeo, this.matBrass);
            c.position.set(side, 0.018, -0.21 - r * 0.068);
            root.add(c);
          }
          const orb = new THREE.Mesh(orbGeo, accentMat);
          orb.position.set(side, 0.018, -0.45);
          root.add(orb);
        }

        const spin = new THREE.Group();
        spin.position.set(0, 0.018, -0.44);
        const arcRing = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.036, 0.005, 6, 16)),
          accentMat
        );
        spin.add(arcRing);
        root.add(spin);
        spinGroup = spin;

        muzzleAnchor.position.set(0, 0.018, -0.47);
        break;
      }

      case 'mini-nuke': {
        const tube = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.135, 0.11, 0.44, 0.012)),
          this.matDarkAlloy
        );
        tube.position.set(0, 0.012, -0.16);
        root.add(tube);

        const guardGeo = this.track(createBeveledBoxGeo(0.022, 0.095, 0.24, 0.005));
        for (const side of [-0.072, 0.072]) {
          const guard = new THREE.Mesh(guardGeo, this.matTitanium);
          guard.position.set(side, 0.02, -0.34);
          root.add(guard);
        }

        const nukeBody = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.042, 0.046, 0.16, 12)),
          this.matObsidian
        );
        nukeBody.rotation.x = Math.PI * 0.5;
        nukeBody.position.set(0, 0.022, -0.35);
        root.add(nukeBody);

        const collar = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.048, 0.048, 0.032, 12)),
          accentMat
        );
        collar.rotation.x = Math.PI * 0.5;
        collar.position.set(0, 0.022, -0.41);
        root.add(collar);

        const nose = new THREE.Mesh(
          this.track(new THREE.ConeGeometry(0.042, 0.095, 12)),
          this.track(
            new THREE.MeshStandardMaterial({
              color: 0xe11d48,
              emissive: 0xbe123c,
              emissiveIntensity: 0.75,
              roughness: 0.35,
            })
          )
        );
        nose.rotation.x = -Math.PI * 0.5;
        nose.position.set(0, 0.022, -0.47);
        root.add(nose);

        muzzleAnchor.position.set(0, 0.022, -0.53);
        break;
      }

      case 'sniper-rifle': {
        const chassis = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.062, 0.078, 0.42, 0.007)),
          this.matDarkAlloy
        );
        chassis.position.set(0, 0.004, -0.14);
        root.add(chassis);

        const barrel = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.015, 0.02, 0.56, 12)),
          this.matTitanium
        );
        barrel.rotation.x = Math.PI * 0.5;
        barrel.position.set(0, 0.02, -0.48);
        root.add(barrel);

        const brake = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.044, 0.036, 0.075, 0.005)),
          this.matObsidian
        );
        brake.position.set(0, 0.02, -0.77);
        root.add(brake);

        const scopeTube = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.022, 0.018, 0.24, 14)),
          this.matObsidian
        );
        scopeTube.rotation.x = Math.PI * 0.5;
        scopeTube.position.set(0, 0.076, -0.16);
        root.add(scopeTube);

        const scopeLens = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 14)),
          accentMat
        );
        scopeLens.rotation.x = Math.PI * 0.5;
        scopeLens.position.set(0, 0.076, -0.28);
        root.add(scopeLens);

        muzzleAnchor.position.set(0, 0.02, -0.81);
        break;
      }

      case 'rotary-minigun': {
        const receiver = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.115, 0.11, 0.28, 0.01)),
          this.matDarkAlloy
        );
        receiver.position.set(0, -0.01, -0.1);
        root.add(receiver);

        const drum = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.068, 0.068, 0.12, 16)),
          this.matObsidian
        );
        drum.position.set(0, -0.095, -0.12);
        root.add(drum);

        const spinCluster = new THREE.Group();
        spinCluster.position.set(0, 0.008, -0.44);
        const barrelGeo = this.track(new THREE.CylinderGeometry(0.011, 0.011, 0.44, 8));
        barrelGeo.rotateX(Math.PI * 0.5);
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const b = new THREE.Mesh(barrelGeo, this.matTitanium);
          b.position.set(Math.cos(ang) * 0.036, Math.sin(ang) * 0.036, 0);
          spinCluster.add(b);
        }
        const clampRing = new THREE.Mesh(
          this.track(new THREE.TorusGeometry(0.044, 0.009, 8, 18)),
          accentMat
        );
        clampRing.position.set(0, 0, -0.14);
        spinCluster.add(clampRing);
        root.add(spinCluster);
        spinGroup = spinCluster;

        muzzleAnchor.position.set(0, 0.008, -0.68);
        break;
      }

      case 'grenade-launcher': {
        const frame = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.088, 0.082, 0.34, 0.008)),
          this.matDarkAlloy
        );
        frame.position.set(0, 0.01, -0.14);
        root.add(frame);

        const cylinder = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.066, 0.066, 0.14, 12)),
          this.matObsidian
        );
        cylinder.rotation.x = Math.PI * 0.5;
        cylinder.position.set(0, -0.01, -0.2);
        root.add(cylinder);
        spinGroup = cylinder;

        const barrel = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.036, 0.038, 0.24, 14)),
          this.matTitanium
        );
        barrel.rotation.x = Math.PI * 0.5;
        barrel.position.set(0, 0.016, -0.39);
        root.add(barrel);

        const sight = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.04, 0.03, 0.015, 0.003)),
          accentMat
        );
        sight.position.set(0, 0.068, -0.3);
        root.add(sight);

        muzzleAnchor.position.set(0, 0.016, -0.52);
        break;
      }

      case 'orbital-strike': {
        const unit = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.095, 0.085, 0.24, 0.01)),
          this.matDarkAlloy
        );
        unit.position.set(0, 0.01, -0.12);
        root.add(unit);

        const dish = new THREE.Mesh(
          this.track(new THREE.ConeGeometry(0.062, 0.038, 16, 1, true)),
          this.matTitanium
        );
        dish.rotation.x = Math.PI * 0.5;
        dish.position.set(0, 0.02, -0.27);
        root.add(dish);

        const emitter = new THREE.Mesh(
          this.track(new THREE.OctahedronGeometry(0.022, 0)),
          accentMat
        );
        emitter.position.set(0, 0.02, -0.29);
        root.add(emitter);
        spinGroup = emitter;

        muzzleAnchor.position.set(0, 0.02, -0.34);
        break;
      }

      default: {
        const hull = new THREE.Mesh(
          this.track(createBeveledBoxGeo(0.1, 0.09, 0.32, 0.009)),
          this.matDarkAlloy
        );
        hull.position.set(0, 0, -0.09);
        root.add(hull);
        const core = new THREE.Mesh(
          this.track(new THREE.OctahedronGeometry(0.036, 1)),
          accentMat
        );
        core.position.set(0, 0.01, -0.34);
        root.add(core);
        muzzleAnchor.position.set(0, 0.01, -0.44);
        break;
      }
    }

    wrapper.add(muzzleAnchor);

    const flash = this.buildMuzzleFlash(profile.accentHex);
    muzzleAnchor.add(flash.group);
    muzzleAnchor.add(flash.light);

    return {
      root: wrapper,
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
