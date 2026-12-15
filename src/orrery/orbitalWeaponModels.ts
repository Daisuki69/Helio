import * as THREE from 'three';
import { sharedGlbAssetManager } from './glbAssetManager';

export function createCrateredMoonGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const v = new THREE.Vector3();

  const craters = [
    { x: 0.65, y: 0.42, z: 0.63, r: 0.44, d: 0.14 },
    { x: -0.72, y: 0.25, z: 0.65, r: 0.36, d: 0.12 },
    { x: 0.15, y: -0.82, z: 0.55, r: 0.48, d: 0.15 },
    { x: -0.35, y: -0.45, z: -0.82, r: 0.4, d: 0.13 },
    { x: 0.58, y: -0.32, z: -0.75, r: 0.32, d: 0.1 },
    { x: -0.42, y: 0.78, z: -0.46, r: 0.38, d: 0.11 },
    { x: 0.05, y: 0.94, z: 0.32, r: 0.28, d: 0.09 },
  ];

  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const rough =
      0.045 * Math.sin(v.x * 7.2 + v.y * 5.4) +
      0.03 * Math.cos(v.y * 9.8 - v.z * 8.1) +
      0.018 * Math.sin(v.z * 14.3 + v.x * 11.7);
    let disp = rough;
    let craterTint = 0;

    for (let c = 0; c < craters.length; c++) {
      const cr = craters[c];
      const dot = Math.max(-1, Math.min(1, v.x * cr.x + v.y * cr.y + v.z * cr.z));
      const ang = Math.acos(dot);
      if (ang < cr.r * 1.28) {
        const u = ang / cr.r;
        if (u < 1) {
          const bowl = 0.5 * (1 + Math.cos(u * Math.PI));
          disp -= cr.d * bowl;
          craterTint = Math.max(craterTint, bowl);
        } else {
          const rimU = (u - 1) / 0.28;
          disp += cr.d * 0.28 * Math.sin(rimU * Math.PI);
        }
      }
    }

    const r = 1 + disp;
    pos.setXYZ(i, v.x * r, v.y * r, v.z * r);

    const maria = Math.max(0, Math.min(1, 0.52 + rough * 6.5));
    const crack = Math.max(0, Math.sin(v.x * 18 + v.y * 13) * Math.cos(v.z * 16 - v.x * 12));
    const hot = crack > 0.86 ? (crack - 0.86) / 0.14 : 0;

    const baseR = 0.42 + maria * 0.24 - craterTint * 0.16;
    const baseG = 0.45 + maria * 0.24 - craterTint * 0.17;
    const baseB = 0.51 + maria * 0.22 - craterTint * 0.14;

    colors[i * 3] = Math.min(1, baseR + hot * 0.55);
    colors[i * 3 + 1] = Math.min(1, baseG + hot * 0.2);
    colors[i * 3 + 2] = Math.max(0, baseB - hot * 0.2);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createVolcanicAsteroidGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.15, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const v = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n1 = Math.sin(v.x * 4.3 + v.y * 5.7 + v.z * 3.1);
    const n2 = Math.cos(v.x * 8.9 - v.z * 7.2 + v.y * 4.6);
    const ridge = Math.abs(Math.sin(v.x * 6.5 - v.y * 5.2 + v.z * 6.1));
    const radial = 0.78 + n1 * 0.22 + n2 * 0.12 + ridge * 0.16;
    pos.setXYZ(i, v.x * radial * 1.12, v.y * radial * 0.92, v.z * radial * 1.04);

    const vein = ridge < 0.16 ? 1 - ridge / 0.16 : 0;
    colors[i * 3] = 0.26 + vein * 0.74;
    colors[i * 3 + 1] = 0.14 + vein * 0.46;
    colors[i * 3 + 2] = 0.1 + vein * 0.08;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function createTurnedUfoHullGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.01, -0.78),
    new THREE.Vector2(1.4, -0.74),
    new THREE.Vector2(2.65, -0.45),
    new THREE.Vector2(4.2, -0.1),
    new THREE.Vector2(4.45, 0.06),
    new THREE.Vector2(4.15, 0.24),
    new THREE.Vector2(2.45, 0.55),
    new THREE.Vector2(1.6, 0.62),
    new THREE.Vector2(0.01, 0.62),
  ];
  return new THREE.LatheGeometry(pts, 24);
}

function createWedgeHullGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 7.6);
  shape.lineTo(3.4, -4.6);
  shape.lineTo(2.1, -6.2);
  shape.lineTo(-2.1, -6.2);
  shape.lineTo(-3.4, -4.6);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.55,
    bevelEnabled: true,
    bevelThickness: 0.35,
    bevelSize: 0.28,
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateX(Math.PI * 0.5);
  return geo;
}

function createSweptFinGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.9);
  shape.lineTo(1.15, -0.85);
  shape.lineTo(1.15, -1.45);
  shape.lineTo(0, -1.05);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -0.07);
  return geo;
}

function createMandibleGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.45, 0.05, 0.72),
    new THREE.Vector3(0.32, 0.02, 1.48),
    new THREE.Vector3(-0.08, 0, 1.92),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 10, 0.16, 7, false);
}

export function createSharedOrbitalModelKit() {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const crateredMoonGeo = track(createCrateredMoonGeometry());
  const volcanicAsteroidGeo = track(createVolcanicAsteroidGeometry());
  const nukeFuselageGeo = track(new THREE.CylinderGeometry(1.12, 1.24, 5.2, 14));
  const nukeNoseGeo = track(new THREE.ConeGeometry(1.12, 2.8, 14));
  const nukeCollarGeo = track(new THREE.CylinderGeometry(1.22, 1.22, 0.72, 14));
  const nukeNozzleGeo = track(new THREE.CylinderGeometry(0.68, 1.1, 1.25, 12));
  const sweptFinGeo = track(createSweptFinGeometry());
  const exhaustPlumeGeo = track(new THREE.ConeGeometry(0.95, 5.4, 10, 1, true));
  exhaustPlumeGeo.rotateX(Math.PI);

  const mirvBusGeo = track(new THREE.CylinderGeometry(1.55, 1.85, 5.6, 6));
  const mirvMiniConeGeo = track(new THREE.ConeGeometry(0.48, 1.65, 8));
  const homingBodyGeo = track(new THREE.CylinderGeometry(0.36, 0.44, 3.1, 8));
  const homingNoseGeo = track(new THREE.ConeGeometry(0.36, 1.35, 8));

  const drillAugerGeo = track(new THREE.ConeGeometry(2.2, 5.2, 10));
  const drillHelixGeo = track(new THREE.TorusGeometry(1.45, 0.24, 7, 18));
  const drillBodyGeo = track(new THREE.CylinderGeometry(2.1, 1.75, 4.4, 10));
  const drillBeaconRingGeo = track(new THREE.TorusGeometry(3.8, 0.32, 8, 22));
  const anchorStrutGeo = track(new THREE.BoxGeometry(0.55, 3.2, 0.9));

  const sabotDartGeo = track(new THREE.CylinderGeometry(0.18, 0.56, 12.5, 8));
  const sabotRingGeo = track(new THREE.TorusGeometry(1.35, 0.14, 7, 18));
  sabotRingGeo.rotateX(Math.PI * 0.5);

  const dreadHullGeo = track(createWedgeHullGeometry());
  const dreadDeckGeo = track(new THREE.BoxGeometry(3.8, 1.25, 6.2));
  const dreadBridgeGeo = track(new THREE.BoxGeometry(2.5, 1.9, 2.0));
  const dreadViewportGeo = track(new THREE.BoxGeometry(2.6, 0.36, 0.45));
  const dreadTurretGeo = track(new THREE.BoxGeometry(0.8, 0.55, 1.45));
  const dreadBarrelGeo = track(new THREE.CylinderGeometry(0.14, 0.14, 2.2, 6));
  dreadBarrelGeo.rotateX(Math.PI * 0.5);
  const dreadWingGeo = track(new THREE.BoxGeometry(8.6, 0.42, 3.8));
  const dreadEngineGeo = track(new THREE.CylinderGeometry(0.68, 0.92, 2.1, 10));
  dreadEngineGeo.rotateX(Math.PI * 0.5);
  const dreadPlumeGeo = track(new THREE.ConeGeometry(0.62, 3.4, 8, 1, true));
  dreadPlumeGeo.rotateX(-Math.PI * 0.5);

  const ufoHullGeo = track(createTurnedUfoHullGeometry());
  const ufoDomeGeo = track(new THREE.SphereGeometry(1.72, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55));
  const ufoRimNodeGeo = track(new THREE.SphereGeometry(0.32, 8, 8));
  const ufoCoreRingGeo = track(new THREE.TorusGeometry(1.35, 0.18, 8, 20));
  ufoCoreRingGeo.rotateX(Math.PI * 0.5);

  const wormSkullGeo = track(new THREE.SphereGeometry(1, 16, 14));
  const wormArmorGeo = track(new THREE.TorusGeometry(0.92, 0.32, 10, 18));
  const wormSpineGeo = track(new THREE.ConeGeometry(0.34, 1.25, 5));
  const wormEyeGeo = track(new THREE.SphereGeometry(0.22, 8, 8));
  const wormMandibleGeo = track(createMandibleGeometry());
  const wormVentGeo = track(new THREE.BoxGeometry(0.22, 0.38, 0.72));
  const wormTailBladeGeo = track(new THREE.ConeGeometry(0.62, 2.6, 6));
  wormTailBladeGeo.rotateX(-Math.PI * 0.5);

  const matDarkSteel = track(
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.36 })
  );
  const matLightAlloy = track(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.84, roughness: 0.28 })
  );
  const matObsidian = track(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.45 })
  );
  const matBrass = track(
    new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.82, roughness: 0.32 })
  );
  const matHazardYellow = track(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.45,
      metalness: 0.25,
      roughness: 0.45,
    })
  );
  const matCrimsonWarhead = track(
    new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      emissive: 0xbe123c,
      emissiveIntensity: 0.55,
      metalness: 0.35,
      roughness: 0.38,
    })
  );
  const matEmeraldArmor = track(
    new THREE.MeshStandardMaterial({
      color: 0x059669,
      emissive: 0x10b981,
      emissiveIntensity: 0.45,
      metalness: 0.58,
      roughness: 0.36,
    })
  );
  const matPlumeOrange = track(
    new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const matPlumeGold = track(
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const matCyanGlow = track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const matEmeraldGlow = track(
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const matCrimsonGlow = track(
    new THREE.MeshBasicMaterial({
      color: 0xfb7185,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const matMoonVertex = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.08,
      emissive: 0x451a03,
      emissiveIntensity: 0.35,
    })
  );
  const matAsteroidVertex = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.14,
      emissive: 0xea580c,
      emissiveIntensity: 1.55,
    })
  );
  const matUfoSaucer = track(
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      metalness: 0.88,
      roughness: 0.22,
    })
  );
  const matUfoDome = track(
    new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 1.35,
      roughness: 0.18,
      metalness: 0.15,
      transparent: true,
      opacity: 0.86,
    })
  );
  const matWormCarapace = track(
    new THREE.MeshStandardMaterial({
      color: 0x500724,
      emissive: 0x9d174d,
      emissiveIntensity: 0.55,
      metalness: 0.45,
      roughness: 0.36,
    })
  );
  const matWormPlate = track(
    new THREE.MeshStandardMaterial({
      color: 0x831843,
      emissive: 0xdb2777,
      emissiveIntensity: 0.72,
      metalness: 0.55,
      roughness: 0.3,
    })
  );
  const matWormJaw = track(
    new THREE.MeshStandardMaterial({
      color: 0xfce7f3,
      emissive: 0xf472b6,
      emissiveIntensity: 0.5,
      metalness: 0.35,
      roughness: 0.28,
    })
  );
  const matWormMaw = track(
    new THREE.MeshBasicMaterial({
      color: 0xf472b6,
      blending: THREE.AdditiveBlending,
    })
  );
  const matWormEye = track(
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      blending: THREE.AdditiveBlending,
    })
  );

  return {
    crateredMoonGeo,
    volcanicAsteroidGeo,
    matMoonVertex,
    matAsteroidVertex,

    buildNukeWarhead: (): { mesh: THREE.Group; innerMesh: THREE.Mesh; trailMesh: THREE.Mesh } => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(nukeFuselageGeo, matDarkSteel);
      const collar = new THREE.Mesh(nukeCollarGeo, matHazardYellow);
      collar.position.y = 1.65;
      const nose = new THREE.Mesh(nukeNoseGeo, matCrimsonWarhead);
      nose.position.y = 4.0;
      const nozzle = new THREE.Mesh(nukeNozzleGeo, matLightAlloy);
      nozzle.position.y = -3.1;
      for (let i = 0; i < 4; i++) {
        const fin = new THREE.Mesh(sweptFinGeo, matLightAlloy);
        const ang = (i * Math.PI) / 2;
        fin.rotation.y = ang;
        fin.position.set(Math.cos(ang) * 1.1, -1.65, -Math.sin(ang) * 1.1);
        group.add(fin);
      }
      const plumeOuter = new THREE.Mesh(exhaustPlumeGeo, matPlumeOrange);
      plumeOuter.position.y = -6.2;
      const plumeInner = new THREE.Mesh(exhaustPlumeGeo, matPlumeGold);
      plumeInner.scale.set(0.55, 0.72, 0.55);
      plumeInner.position.y = -5.4;
      group.add(body, collar, nose, nozzle, plumeOuter, plumeInner);
      return { mesh: group, innerMesh: body, trailMesh: plumeOuter };
    },

    buildMirvCarrier: (): { mesh: THREE.Group; trailMesh: THREE.Mesh } => {
      const group = new THREE.Group();
      const bus = new THREE.Mesh(mirvBusGeo, matDarkSteel);
      const collar = new THREE.Mesh(nukeCollarGeo, matEmeraldArmor);
      collar.scale.set(1.42, 1.15, 1.42);
      collar.position.y = 2.55;
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const sub = new THREE.Mesh(mirvMiniConeGeo, matEmeraldGlow);
        sub.position.set(Math.cos(ang) * 0.88, 3.6, Math.sin(ang) * 0.88);
        group.add(sub);
      }
      for (let i = 0; i < 4; i++) {
        const fin = new THREE.Mesh(sweptFinGeo, matEmeraldArmor);
        const ang = (i * Math.PI) / 2;
        fin.scale.set(1.35, 1.2, 1.2);
        fin.rotation.y = ang;
        fin.position.set(Math.cos(ang) * 1.55, -1.75, -Math.sin(ang) * 1.55);
        group.add(fin);
      }
      const plume = new THREE.Mesh(exhaustPlumeGeo, matEmeraldGlow);
      plume.scale.set(1.3, 1.15, 1.3);
      plume.position.y = -5.8;
      group.add(bus, collar, plume);
      return { mesh: group, trailMesh: plume };
    },

    buildHomingMissile: (): { mesh: THREE.Group; trailMesh: THREE.Mesh } => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(homingBodyGeo, matLightAlloy);
      const nose = new THREE.Mesh(homingNoseGeo, matEmeraldGlow);
      nose.position.y = 2.2;
      for (let i = 0; i < 4; i++) {
        const fin = new THREE.Mesh(sweptFinGeo, matEmeraldArmor);
        const ang = (i * Math.PI) / 2;
        fin.scale.set(0.45, 0.55, 0.6);
        fin.rotation.y = ang;
        fin.position.set(Math.cos(ang) * 0.36, -0.95, -Math.sin(ang) * 0.36);
        group.add(fin);
      }
      const plume = new THREE.Mesh(exhaustPlumeGeo, matEmeraldGlow);
      plume.scale.set(0.42, 0.58, 0.42);
      plume.position.y = -3.1;
      group.add(body, nose, plume);
      return { mesh: group, trailMesh: plume };
    },

    buildCoreBurrower: (): { mesh: THREE.Group } => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(drillBodyGeo, matObsidian);
      const auger = new THREE.Mesh(drillAugerGeo, matBrass);
      auger.position.y = 4.6;
      const helix1 = new THREE.Mesh(drillHelixGeo, matLightAlloy);
      helix1.rotation.x = Math.PI * 0.5;
      helix1.position.y = 3.2;
      const helix2 = new THREE.Mesh(drillHelixGeo, matLightAlloy);
      helix2.scale.setScalar(0.65);
      helix2.rotation.x = Math.PI * 0.5;
      helix2.position.y = 4.9;
      const ring1 = new THREE.Mesh(drillBeaconRingGeo, matCrimsonGlow);
      ring1.scale.setScalar(0.95);
      const ring2 = new THREE.Mesh(drillBeaconRingGeo, matCrimsonGlow);
      ring2.scale.setScalar(0.95);
      ring2.rotation.x = Math.PI * 0.5;
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2;
        const fin = new THREE.Mesh(sweptFinGeo, matCrimsonWarhead);
        fin.scale.set(1.2, 1.35, 1.4);
        fin.rotation.y = ang;
        fin.position.set(Math.cos(ang) * 1.7, -1.2, -Math.sin(ang) * 1.7);
        group.add(fin);
      }
      group.add(body, auger, helix1, helix2, ring1, ring2);
      return { mesh: group };
    },

    buildBurrowBeaconRig: (
      coreMat: THREE.MeshBasicMaterial
    ): { mesh: THREE.Group; ringMesh: THREE.Mesh } => {
      const group = new THREE.Group();
      const drill = new THREE.Mesh(drillAugerGeo, matBrass);
      drill.rotation.x = Math.PI;
      drill.position.y = -1.6;
      const housing = new THREE.Mesh(drillBodyGeo, matObsidian);
      housing.position.y = 1.6;
      const core = new THREE.Mesh(wormSkullGeo, coreMat);
      core.scale.setScalar(1.95);
      core.position.y = 3.9;
      const ringMesh = new THREE.Mesh(drillBeaconRingGeo, coreMat);
      ringMesh.position.y = 2.8;
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2;
        const strut = new THREE.Mesh(anchorStrutGeo, matLightAlloy);
        strut.position.set(Math.cos(ang) * 2.4, 0.8, Math.sin(ang) * 2.4);
        strut.rotation.y = -ang;
        strut.rotation.z = 0.45;
        group.add(strut);
      }
      group.add(drill, housing, core, ringMesh);
      return { mesh: group, ringMesh };
    },

    buildRailgunSabot: (): { mesh: THREE.Group } => {
      const group = new THREE.Group();
      const dart = new THREE.Mesh(sabotDartGeo, matLightAlloy);
      const core = new THREE.Mesh(sabotDartGeo, matCyanGlow);
      core.scale.set(1.45, 0.96, 1.45);
      for (let i = 0; i < 3; i++) {
        const ring = new THREE.Mesh(sabotRingGeo, matCyanGlow);
        ring.position.y = -3.4 + i * 3.1;
        ring.scale.setScalar(1.15 - i * 0.24);
        group.add(ring);
      }
      for (let i = 0; i < 4; i++) {
        const fin = new THREE.Mesh(sweptFinGeo, matCyanGlow);
        const ang = (i * Math.PI) / 2;
        fin.scale.set(0.75, 1.05, 0.8);
        fin.rotation.y = ang;
        fin.position.set(Math.cos(ang) * 0.5, -4.6, -Math.sin(ang) * 0.5);
        group.add(fin);
      }
      group.add(dart, core);
      return { mesh: group };
    },

    buildDreadnoughtShip: (): THREE.Group => {
      const group = new THREE.Group();
      const hull = new THREE.Mesh(dreadHullGeo, matDarkSteel);
      const upperDeck = new THREE.Mesh(dreadDeckGeo, matLightAlloy);
      upperDeck.position.set(0, 1.15, -1.1);
      const bridge = new THREE.Mesh(dreadBridgeGeo, matDarkSteel);
      bridge.position.set(0, 2.55, -2.6);
      const viewport = new THREE.Mesh(dreadViewportGeo, matCyanGlow);
      viewport.position.set(0, 2.95, -1.55);
      const wings = new THREE.Mesh(dreadWingGeo, matObsidian);
      wings.position.set(0, -0.15, -2.4);

      for (const side of [-1.25, 1.25]) {
        const turret = new THREE.Mesh(dreadTurretGeo, matLightAlloy);
        turret.position.set(side, 1.95, 1.25);
        const barrel = new THREE.Mesh(dreadBarrelGeo, matCyanGlow);
        barrel.position.set(side, 1.95, 2.55);
        group.add(turret, barrel);
      }

      const engineOffsets: [number, number][] = [
        [-2.2, 0.35],
        [-0.85, -0.25],
        [0.85, -0.25],
        [2.2, 0.35],
      ];
      for (const [ex, ey] of engineOffsets) {
        const nacelle = new THREE.Mesh(dreadEngineGeo, matLightAlloy);
        nacelle.position.set(ex, ey, -6.4);
        const plume = new THREE.Mesh(dreadPlumeGeo, matCyanGlow);
        plume.position.set(ex, ey, -8.5);
        group.add(nacelle, plume);
      }

      const hangar = new THREE.Mesh(dreadViewportGeo, matCyanGlow);
      hangar.scale.set(0.85, 1.2, 3.2);
      hangar.position.set(0, -1.02, 0.8);
      group.add(hull, upperDeck, bridge, viewport, wings, hangar);
      if (typeof window !== 'undefined') {
        const fallbackParts = [hull, upperDeck, bridge, viewport, wings, hangar];
        void sharedGlbAssetManager
          .cloneCentered('/models/space/cruiser_ship.glb', 11.5)
          .then((glb) => {
            if (!glb) return;
            for (let i = 0; i < fallbackParts.length; i++) {
              fallbackParts[i].visible = false;
            }
            group.add(glb);
          });
      }
      return group;
    },

    buildUfoSaucer: (): THREE.Group => {
      const group = new THREE.Group();
      const hull = new THREE.Mesh(ufoHullGeo, matUfoSaucer);
      const dome = new THREE.Mesh(ufoDomeGeo, matUfoDome);
      dome.position.y = 0.48;
      const ventralRing = new THREE.Mesh(ufoCoreRingGeo, matEmeraldGlow);
      ventralRing.position.y = -0.68;
      const fallbackParts: THREE.Object3D[] = [hull, dome];
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const node = new THREE.Mesh(
          ufoRimNodeGeo,
          i % 2 === 0 ? matEmeraldGlow : matCyanGlow
        );
        node.position.set(Math.cos(ang) * 4.18, 0.08, Math.sin(ang) * 4.18);
        group.add(node);
        fallbackParts.push(node);
      }
      group.add(hull, dome, ventralRing);
      if (typeof window !== 'undefined') {
        void sharedGlbAssetManager
          .cloneCentered('/models/space/ufo_saucer.glb', 8.8)
          .then((glb) => {
            if (!glb) return;
            for (let i = 0; i < fallbackParts.length; i++) {
              fallbackParts[i].visible = false;
            }
            group.add(glb);
          });
      }
      return group;
    },

    buildLeviathanHead: (): THREE.Group => {
      const group = new THREE.Group();
      const skull = new THREE.Mesh(wormSkullGeo, matWormCarapace);
      skull.scale.set(1.18, 1.05, 1.48);
      const collar = new THREE.Mesh(wormArmorGeo, matWormPlate);
      collar.position.z = -0.42;
      collar.scale.set(1.12, 1.04, 1.15);
      const maw = new THREE.Mesh(wormSkullGeo, matWormMaw);
      maw.scale.set(0.62, 0.56, 0.5);
      maw.position.z = 1.18;

      const jawAngles = [0.45, Math.PI - 0.45, Math.PI + 0.45, -0.45];
      for (let i = 0; i < jawAngles.length; i++) {
        const jaw = new THREE.Mesh(wormMandibleGeo, matWormJaw);
        jaw.rotation.z = jawAngles[i];
        jaw.position.z = 0.45;
        group.add(jaw);
      }

      const eyeCoords: [number, number, number][] = [
        [-0.78, 0.42, 0.72],
        [0.78, 0.42, 0.72],
        [-0.92, 0.16, 0.42],
        [0.92, 0.16, 0.42],
        [-0.55, 0.62, 0.92],
        [0.55, 0.62, 0.92],
      ];
      for (const [ex, ey, ez] of eyeCoords) {
        const eye = new THREE.Mesh(wormEyeGeo, matWormEye);
        eye.position.set(ex, ey, ez);
        group.add(eye);
      }

      for (const side of [-0.52, 0.52]) {
        const crest = new THREE.Mesh(wormSpineGeo, matWormPlate);
        crest.scale.set(0.95, 1.45, 1.2);
        crest.position.set(side, 0.95, -0.35);
        crest.rotation.x = -0.65;
        crest.rotation.z = side > 0 ? -0.35 : 0.35;
        group.add(crest);
      }

      group.add(skull, collar, maw);
      return group;
    },

    buildLeviathanSegment: (isTail: boolean): THREE.Group => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(wormSkullGeo, matWormCarapace);
      body.scale.set(0.92, 0.88, 1.22);
      const plate = new THREE.Mesh(wormArmorGeo, matWormPlate);
      plate.scale.set(0.95, 0.92, 1.1);
      const spine = new THREE.Mesh(wormSpineGeo, matWormJaw);
      spine.position.set(0, 1.02, -0.1);
      spine.rotation.x = -0.45;
      const ventL = new THREE.Mesh(wormVentGeo, matWormMaw);
      ventL.position.set(-0.96, 0, 0);
      const ventR = new THREE.Mesh(wormVentGeo, matWormMaw);
      ventR.position.set(0.96, 0, 0);
      group.add(body, plate, spine, ventL, ventR);
      if (isTail) {
        const stinger = new THREE.Mesh(wormTailBladeGeo, matWormJaw);
        stinger.position.z = -1.65;
        group.add(stinger);
      }
      return group;
    },

    dispose: () => {
      for (let i = 0; i < disposables.length; i++) {
        disposables[i].dispose();
      }
      disposables.length = 0;
    },
  };
}
