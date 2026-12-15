import * as THREE from 'three';
import type {
  BiomeEcosystemProfile,
  CivilizationKind,
  SettlementTheme,
  WildlifeSpeciesSpec,
} from './surfaceEcosystem';

export interface AlienMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLimbs: THREE.Object3D[];
  rightLimbs: THREE.Object3D[];
  tailSegments?: THREE.Object3D[];
  coreMat: THREE.MeshStandardMaterial;
}

export interface ColonyRoverMeshRig {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  bodyMat: THREE.MeshStandardMaterial;
}

export interface SettlementPalette {
  hullHex: number;
  trimHex: number;
  glassHex: number;
  accentHex: number;
}

export interface AlienSiteRig {
  group: THREE.Group;
  canopyMesh: THREE.Object3D | null;
  spinParts: THREE.Object3D[];
  colliderRadius: number;
  boxHalfW?: number;
  boxHalfD?: number;
  roofTopY?: number;
  topY: number;
  debrisColorHex: number;
  glowColorHex: number;
}

export interface AlienInhabitantRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  shadow: THREE.Mesh;
  iceBlock: THREE.Mesh;
  torsoMat: THREE.MeshStandardMaterial;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  headGroup: THREE.Group;
  proxy: THREE.Mesh;
}

export interface NightGlowHandle {
  material: THREE.MeshStandardMaterial;
  dayIntensity: number;
  nightIntensity: number;
}

export function getSettlementPalette(theme: SettlementTheme): SettlementPalette {
  if (theme === 'dune-sietch') {
    return { hullHex: 0xc28a52, trimHex: 0x451a03, glassHex: 0xfde68a, accentHex: 0xf59e0b };
  }
  if (theme === 'venus-acid-hive') {
    return { hullHex: 0x3f2314, trimHex: 0x1c1917, glassHex: 0xfef08a, accentHex: 0xeab308 };
  }
  if (theme === 'krypton-citadel') {
    return { hullHex: 0x312e81, trimHex: 0x1e1b4b, glassHex: 0xd8b4fe, accentHex: 0xfbbf24 };
  }
  if (theme === 'frostpunk-cathedral') {
    return { hullHex: 0xcffafe, trimHex: 0x1e3a5f, glassHex: 0x67e8f9, accentHex: 0xf97316 };
  }
  if (theme === 'atlantis-coral') {
    return { hullHex: 0xe0f2fe, trimHex: 0x0f766e, glassHex: 0x5eead4, accentHex: 0x22d3ee };
  }
  if (theme === 'mustafar-forge') {
    return { hullHex: 0x292524, trimHex: 0x1c1917, glassHex: 0xfdba74, accentHex: 0xff5a1f };
  }
  if (theme === 'bespin-cloud-city') {
    return { hullHex: 0xf8fafc, trimHex: 0xb45309, glassHex: 0x93c5fd, accentHex: 0xf59e0b };
  }
  if (theme === 'forerunner-temple') {
    return { hullHex: 0x334155, trimHex: 0x0f172a, glassHex: 0x6ee7b7, accentHex: 0xfbbf24 };
  }
  if (theme === 'pandora-sanctuary') {
    return { hullHex: 0xfce7f3, trimHex: 0x831843, glassHex: 0xf9a8d4, accentHex: 0xec4899 };
  }
  return { hullHex: 0xdce3ec, trimHex: 0x1e293b, glassHex: 0x7dd3fc, accentHex: 0x38bdf8 };
}

export function buildSpeechBubbleMaterials(
  lines: readonly string[],
  accentHex: number,
  disposables: { dispose: () => void }[]
): THREE.SpriteMaterial[] {
  const accentCss = '#' + new THREE.Color(accentHex).getHexString();
  return lines.map((text) => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 64);

    ctx.fillStyle = 'rgba(8, 12, 24, 0.88)';
    ctx.strokeStyle = accentCss;
    ctx.lineWidth = 3;
    const r = 16;
    ctx.beginPath();
    ctx.moveTo(10 + r, 8);
    ctx.lineTo(246 - r, 8);
    ctx.quadraticCurveTo(246, 8, 246, 8 + r);
    ctx.lineTo(246, 52 - r);
    ctx.quadraticCurveTo(246, 52, 246 - r, 52);
    ctx.lineTo(138, 52);
    ctx.lineTo(128, 62);
    ctx.lineTo(118, 52);
    ctx.lineTo(10 + r, 52);
    ctx.quadraticCurveTo(10, 52, 10, 52 - r);
    ctx.lineTo(10, 8 + r);
    ctx.quadraticCurveTo(10, 8, 10 + r, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 17px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 26), 128, 30);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0.96,
    });
    disposables.push(tex, mat);
    return mat;
  });
}

function createSkyscraperWindowMaterial(
  flavor: 0 | 1 | 2,
  disposables: { dispose: () => void }[],
  nightGlows: NightGlowHandle[]
): THREE.MeshStandardMaterial {
  const cMap = document.createElement('canvas');
  cMap.width = 256;
  cMap.height = 512;
  const ctx = cMap.getContext('2d')!;

  const cEm = document.createElement('canvas');
  cEm.width = 256;
  cEm.height = 512;
  const eCtx = cEm.getContext('2d')!;

  const facadeBg = flavor === 0 ? '#1b283b' : flavor === 1 ? '#292e3b' : '#162333';
  const mullion = flavor === 0 ? '#334155' : flavor === 1 ? '#475569' : '#0f172a';
  ctx.fillStyle = facadeBg;
  ctx.fillRect(0, 0, 256, 512);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 256, 512);

  const cols = 8;
  const rows = 20;
  const padX = 5;
  const padY = 6;
  const cellW = 256 / cols;
  const cellH = 512 / rows;

  let seed = (flavor + 1) * 9137;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let row = 0; row < rows; row++) {
    ctx.fillStyle = mullion;
    ctx.fillRect(0, row * cellH, 256, 3);
    for (let col = 0; col < cols; col++) {
      const wx = col * cellW + padX;
      const wy = row * cellH + padY;
      const ww = cellW - padX * 2;
      const wh = cellH - padY * 1.6;
      const litRoll = next();
      const isLit = litRoll > 0.36;
      if (isLit) {
        const warm = flavor === 1 ? litRoll > 0.45 : litRoll > 0.62;
        const winCol = warm ? '#fde68a' : flavor === 2 ? '#7dd3fc' : '#dbeafe';
        ctx.fillStyle = warm ? '#4b5563' : '#3b5270';
        ctx.fillRect(wx, wy, ww, wh);
        eCtx.fillStyle = winCol;
        eCtx.fillRect(wx, wy, ww, wh);
      } else {
        ctx.fillStyle = '#111a27';
        ctx.fillRect(wx, wy, ww, wh);
      }
    }
  }

  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;

  const mat = new THREE.MeshStandardMaterial({
    map,
    emissive: new THREE.Color(flavor === 1 ? 0xffd27a : flavor === 2 ? 0x93e5ff : 0xfff3d4),
    emissiveMap,
    emissiveIntensity: 0.22,
    roughness: 0.24,
    metalness: 0.58,
  });
  disposables.push(map, emissiveMap, mat);
  nightGlows.push({ material: mat, dayIntensity: 0.16, nightIntensity: 1.65 });
  return mat;
}

export interface EarthCitySharedAssets {
  windowMats: THREE.MeshStandardMaterial[];
  concreteMat: THREE.MeshStandardMaterial;
  steelMat: THREE.MeshStandardMaterial;
  neonCyanMat: THREE.MeshStandardMaterial;
  neonAmberMat: THREE.MeshStandardMaterial;
  beaconRedMat: THREE.MeshBasicMaterial;
}

export function createEarthCitySharedAssets(
  disposables: { dispose: () => void }[],
  nightGlows: NightGlowHandle[]
): EarthCitySharedAssets {
  const windowMats = [
    createSkyscraperWindowMaterial(0, disposables, nightGlows),
    createSkyscraperWindowMaterial(1, disposables, nightGlows),
    createSkyscraperWindowMaterial(2, disposables, nightGlows),
  ];
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.78,
    metalness: 0.14,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.34,
    metalness: 0.78,
  });
  const neonCyanMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });
  const neonAmberMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });
  const beaconRedMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });

  nightGlows.push(
    { material: neonCyanMat, dayIntensity: 0.45, nightIntensity: 2.1 },
    { material: neonAmberMat, dayIntensity: 0.45, nightIntensity: 2.2 }
  );
  disposables.push(concreteMat, steelMat, neonCyanMat, neonAmberMat, beaconRedMat);
  return { windowMats, concreteMat, steelMat, neonCyanMat, neonAmberMat, beaconRedMat };
}

export function buildEarthCityBuilding(
  variantIdx: number,
  scale: number,
  assets: EarthCitySharedAssets,
  shadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean,
  disposables: { dispose: () => void }[]
): AlienSiteRig {
  const group = new THREE.Group();
  const spinParts: THREE.Object3D[] = [];
  const winMat = assets.windowMats[variantIdx % assets.windowMats.length];
  const neonMat = variantIdx % 2 === 0 ? assets.neonCyanMat : assets.neonAmberMat;

  const style = variantIdx % 4;
  const baseW = style === 2 ? 12.5 : style === 3 ? 10.2 : 9.4;
  const height =
    style === 0 ? 34 : style === 1 ? 24 : style === 2 ? 42 : 29;

  const shadowGeo = new THREE.PlaneGeometry(baseW * 1.9, baseW * 1.9);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.45,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.05;
  group.add(shadow);

  const podiumGeo = new THREE.BoxGeometry(baseW + 1.8, 3.6, baseW + 1.8);
  const podium = new THREE.Mesh(podiumGeo, assets.concreteMat);
  podium.position.y = 1.8;
  podium.castShadow = !isSoftwareGl;
  podium.receiveShadow = !isSoftwareGl;
  group.add(podium);

  const awningGeo = new THREE.BoxGeometry(baseW * 0.55, 0.35, 1.8);
  const awning = new THREE.Mesh(awningGeo, neonMat);
  awning.position.set(0, 3.1, (baseW + 1.8) * 0.5 + 0.5);
  group.add(awning);

  const roofGroup = new THREE.Group();
  const extraGeos: THREE.BufferGeometry[] = [shadowGeo, podiumGeo, awningGeo];

  if (style === 2) {
    const tGeo = new THREE.BoxGeometry(4.6, height, 6.4);
    const tL = new THREE.Mesh(tGeo, winMat);
    tL.position.set(-3.4, 3.6 + height * 0.5, 0);
    tL.castShadow = !isSoftwareGl;
    const tR = new THREE.Mesh(tGeo, winMat);
    tR.position.set(3.4, 3.6 + height * 0.5, 0);
    tR.castShadow = !isSoftwareGl;

    const bridgeGeo = new THREE.BoxGeometry(3.2, 2.4, 3.8);
    const bridge = new THREE.Mesh(bridgeGeo, neonMat);
    bridge.position.set(0, 3.6 + height * 0.62, 0);
    group.add(tL, tR, bridge);
    extraGeos.push(tGeo, bridgeGeo);
  } else if (style === 3) {
    const lowerGeo = new THREE.CylinderGeometry(baseW * 0.54, baseW * 0.62, height * 0.65, 8);
    const upperGeo = new THREE.CylinderGeometry(baseW * 0.34, baseW * 0.48, height * 0.38, 8);
    const ringGeo = new THREE.TorusGeometry(baseW * 0.52, 0.28, 8, 24);
    ringGeo.rotateX(Math.PI * 0.5);

    const low = new THREE.Mesh(lowerGeo, winMat);
    low.position.y = 3.6 + height * 0.325;
    low.castShadow = !isSoftwareGl;
    const up = new THREE.Mesh(upperGeo, winMat);
    up.position.y = 3.6 + height * 0.82;
    const ring = new THREE.Mesh(ringGeo, neonMat);
    ring.position.y = 3.6 + height * 0.64;
    group.add(low, up, ring);
    extraGeos.push(lowerGeo, upperGeo, ringGeo);
  } else {
    const mainGeo = new THREE.BoxGeometry(baseW, height * 0.72, baseW * 0.92);
    const crownGeo = new THREE.BoxGeometry(baseW * 0.72, height * 0.28, baseW * 0.68);
    const bandGeo = new THREE.BoxGeometry(baseW + 0.3, 0.55, baseW * 0.92 + 0.3);

    const main = new THREE.Mesh(mainGeo, winMat);
    main.position.y = 3.6 + height * 0.36;
    main.castShadow = !isSoftwareGl;
    const crown = new THREE.Mesh(crownGeo, winMat);
    crown.position.y = 3.6 + height * 0.86;
    const band = new THREE.Mesh(bandGeo, neonMat);
    band.position.y = 3.6 + height * 0.72;
    group.add(main, crown, band);
    extraGeos.push(mainGeo, crownGeo, bandGeo);
  }

  roofGroup.position.y = 3.6 + height;
  const hvacGeo = new THREE.BoxGeometry(3.2, 1.4, 2.8);
  const hvac = new THREE.Mesh(hvacGeo, assets.steelMat);
  hvac.position.set(1.2, 0.7, 0);
  const spireGeo = new THREE.CylinderGeometry(0.08, 0.32, 8.5, 8);
  const spire = new THREE.Mesh(spireGeo, assets.steelMat);
  spire.position.y = 4.25;
  const lightGeo = new THREE.SphereGeometry(0.32, 8, 6);
  const beacon = new THREE.Mesh(lightGeo, assets.beaconRedMat);
  beacon.position.y = 8.6;
  roofGroup.add(hvac, spire, beacon);
  group.add(roofGroup);
  extraGeos.push(hvacGeo, spireGeo, lightGeo);

  disposables.push(shadowMat, ...extraGeos);
  group.scale.setScalar(scale);

  return {
    group,
    canopyMesh: roofGroup,
    spinParts,
    colliderRadius: (baseW * 0.62 + 0.6) * scale,
    boxHalfW: (baseW + 1.8) * 0.5 * scale,
    boxHalfD: (baseW + 1.8) * 0.5 * scale,
    roofTopY: (3.6 + height) * scale,
    topY: (3.6 + height + 8.5) * scale,
    debrisColorHex: 0x64748b,
    glowColorHex: variantIdx % 2 === 0 ? 0x38bdf8 : 0xfbbf24,
  };
}

export function buildEarthCityCenterpiece(
  assets: EarthCitySharedAssets,
  isSoftwareGl: boolean,
  disposables: { dispose: () => void }[]
): { group: THREE.Group; spinParts: THREE.Object3D[]; colliderRadius: number; topY: number } {
  const group = new THREE.Group();
  const spinParts: THREE.Object3D[] = [];

  const plinthGeo = new THREE.CylinderGeometry(5.6, 6.8, 1.8, 16);
  const shaftGeo = new THREE.CylinderGeometry(2.6, 4.4, 42, 12);
  const deckGeo = new THREE.CylinderGeometry(6.4, 4.2, 3.4, 16);
  const haloGeo = new THREE.TorusGeometry(7.2, 0.26, 10, 36);
  haloGeo.rotateX(Math.PI * 0.5);
  const needleGeo = new THREE.ConeGeometry(0.55, 16, 8);
  const orbGeo = new THREE.SphereGeometry(0.7, 12, 10);

  const plinth = new THREE.Mesh(plinthGeo, assets.concreteMat);
  plinth.position.y = 0.9;
  const shaft = new THREE.Mesh(shaftGeo, assets.windowMats[0]);
  shaft.position.y = 22.8;
  shaft.castShadow = !isSoftwareGl;
  const deck = new THREE.Mesh(deckGeo, assets.steelMat);
  deck.position.y = 44.6;
  const halo = new THREE.Mesh(haloGeo, assets.neonCyanMat);
  halo.position.y = 45.2;
  spinParts.push(halo);
  const needle = new THREE.Mesh(needleGeo, assets.steelMat);
  needle.position.y = 54.0;
  const orb = new THREE.Mesh(orbGeo, assets.neonAmberMat);
  orb.position.y = 62.2;

  group.add(plinth, shaft, deck, halo, needle, orb);
  disposables.push(plinthGeo, shaftGeo, deckGeo, haloGeo, needleGeo, orbGeo);

  return { group, spinParts, colliderRadius: 6.2, topY: 62.5 };
}

export function buildEarthCityRoadsAndLights(
  groundHeightAt: (x: number, z: number) => number,
  disposables: { dispose: () => void }[],
  nightGlows: NightGlowHandle[]
): THREE.Group {
  const group = new THREE.Group();

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0x1e242e,
    roughness: 0.92,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const laneMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xfde68a,
    emissiveIntensity: 0.14,
    roughness: 0.75,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.75,
    roughness: 0.35,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff7d6,
    emissive: 0xffb347,
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });
  nightGlows.push(
    { material: lampMat, dayIntensity: 0.22, nightIntensity: 2.85 },
    { material: laneMat, dayIntensity: 0.08, nightIntensity: 0.55 }
  );

  const aveLen = 186;
  const aveW = 10.5;
  const nsGeo = new THREE.PlaneGeometry(aveW, aveLen);
  nsGeo.rotateX(-Math.PI / 2);
  const ewGeo = new THREE.PlaneGeometry(aveLen, aveW);
  ewGeo.rotateX(-Math.PI / 2);

  const baseY = groundHeightAt(0, 0) + 0.08;
  for (const offset of [-48, 0, 48]) {
    const ns = new THREE.Mesh(nsGeo, roadMat);
    ns.position.set(offset, baseY, 0);
    const ew = new THREE.Mesh(ewGeo, roadMat);
    ew.position.set(0, baseY + 0.006, offset);
    group.add(ns, ew);
  }

  const ringRoadGeo = new THREE.RingGeometry(82, 92, 64);
  ringRoadGeo.rotateX(-Math.PI / 2);
  const ringRoad = new THREE.Mesh(ringRoadGeo, roadMat);
  ringRoad.position.y = baseY + 0.012;
  group.add(ringRoad);

  const dashGeo = new THREE.PlaneGeometry(0.32, 4.2);
  dashGeo.rotateX(-Math.PI / 2);
  const dashes: THREE.Matrix4[] = [];
  const dObj = new THREE.Object3D();
  for (const offset of [-48, 0, 48]) {
    for (let z = -84; z <= 84; z += 12) {
      if (Math.abs(z) < 12 && offset === 0) continue;
      dObj.position.set(offset, baseY + 0.024, z);
      dObj.rotation.set(0, 0, 0);
      dObj.updateMatrix();
      dashes.push(dObj.matrix.clone());

      dObj.position.set(z, baseY + 0.026, offset);
      dObj.rotation.set(0, Math.PI * 0.5, 0);
      dObj.updateMatrix();
      dashes.push(dObj.matrix.clone());
    }
  }
  const dashInst = new THREE.InstancedMesh(dashGeo, laneMat, dashes.length);
  for (let i = 0; i < dashes.length; i++) dashInst.setMatrixAt(i, dashes[i]);
  dashInst.instanceMatrix.needsUpdate = true;
  group.add(dashInst);

  const poleGeo = new THREE.CylinderGeometry(0.1, 0.16, 6.2, 6);
  poleGeo.translate(0, 3.1, 0);
  const lampGeo = new THREE.SphereGeometry(0.38, 8, 6);
  lampGeo.translate(0, 6.35, 0);

  const lampCoords: [number, number][] = [];
  for (const offset of [-48, 0, 48]) {
    for (let p = -76; p <= 76; p += 19) {
      if (Math.abs(p) < 15 && offset === 0) continue;
      lampCoords.push([offset + 6.4, p]);
      lampCoords.push([p, offset + 6.4]);
    }
  }
  const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCoords.length);
  const lampsInst = new THREE.InstancedMesh(lampGeo, lampMat, lampCoords.length);
  for (let i = 0; i < lampCoords.length; i++) {
    const [lx, lz] = lampCoords[i];
    const ly = groundHeightAt(lx, lz);
    dObj.position.set(lx, ly, lz);
    dObj.rotation.set(0, 0, 0);
    dObj.updateMatrix();
    polesInst.setMatrixAt(i, dObj.matrix);
    lampsInst.setMatrixAt(i, dObj.matrix);
  }
  polesInst.instanceMatrix.needsUpdate = true;
  lampsInst.instanceMatrix.needsUpdate = true;
  group.add(polesInst, lampsInst);

  disposables.push(
    roadMat,
    laneMat,
    poleMat,
    lampMat,
    nsGeo,
    ewGeo,
    ringRoadGeo,
    dashGeo,
    poleGeo,
    lampGeo,
    dashInst,
    polesInst,
    lampsInst
  );
  return group;
}

export function buildAlienSanctuarySite(
  kind: CivilizationKind,
  scale: number,
  shadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean,
  disposables: { dispose: () => void }[],
  nightGlows: NightGlowHandle[] = []
): AlienSiteRig {
  const group = new THREE.Group();
  const spinParts: THREE.Object3D[] = [];
  let canopyMesh: THREE.Object3D | null = null;
  let colliderRadius = 4.8 * scale;
  let topY = 10.5 * scale;
  let debrisColorHex = 0x38bdf8;
  let glowColorHex = 0x38bdf8;

  const shadowGeo = new THREE.PlaneGeometry(14.5, 14.5);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.44,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.05;
  group.add(shadow);
  disposables.push(shadowGeo, shadowMat);

  if (kind === 'dune-arrakis') {
    debrisColorHex = 0xc28a52;
    glowColorHex = 0xf59e0b;
    const sandStoneMat = new THREE.MeshStandardMaterial({
      color: 0xb97c46,
      roughness: 0.88,
      metalness: 0.06,
      flatShading: true,
    });
    const darkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x5c3419,
      roughness: 0.85,
      metalness: 0.14,
    });
    const brazierMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    nightGlows.push({ material: brazierMat, dayIntensity: 0.55, nightIntensity: 2.35 });

    const baseGeo = new THREE.CylinderGeometry(4.4, 6.2, 4.6, 4);
    baseGeo.rotateY(Math.PI * 0.25);
    const towerGeo = new THREE.CylinderGeometry(2.1, 3.6, 7.2, 4);
    towerGeo.rotateY(Math.PI * 0.25);
    const archGeo = new THREE.BoxGeometry(2.2, 2.8, 1.4);
    const vaneGeo = new THREE.BoxGeometry(4.8, 0.35, 0.85);
    const brazierGeo = new THREE.SphereGeometry(0.65, 10, 8);

    const b1 = new THREE.Mesh(baseGeo, sandStoneMat);
    b1.position.y = 2.3;
    b1.castShadow = !isSoftwareGl;
    const t1 = new THREE.Mesh(towerGeo, sandStoneMat);
    t1.position.y = 7.8;
    t1.castShadow = !isSoftwareGl;
    const gate = new THREE.Mesh(archGeo, darkStoneMat);
    gate.position.set(0, 1.4, 4.3);

    const windtrap = new THREE.Group();
    windtrap.position.y = 12.1;
    const v1 = new THREE.Mesh(vaneGeo, darkStoneMat);
    const v2 = new THREE.Mesh(vaneGeo, darkStoneMat);
    v2.rotation.y = Math.PI * 0.5;
    const fire = new THREE.Mesh(brazierGeo, brazierMat);
    fire.position.y = 0.7;
    windtrap.add(v1, v2, fire);
    spinParts.push(windtrap);

    for (const sx of [-2.6, 2.6]) {
      const br = new THREE.Mesh(brazierGeo, brazierMat);
      br.scale.setScalar(0.55);
      br.position.set(sx, 4.8, 3.4);
      group.add(br);
    }

    group.add(b1, t1, gate, windtrap);
    canopyMesh = windtrap;
    colliderRadius = 5.4 * scale;
    topY = 13.4 * scale;
    disposables.push(
      sandStoneMat,
      darkStoneMat,
      brazierMat,
      baseGeo,
      towerGeo,
      archGeo,
      vaneGeo,
      brazierGeo
    );
  } else if (kind === 'bespin-skycity') {
    debrisColorHex = 0xf1f5f9;
    glowColorHex = 0xf59e0b;
    const ivoryMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.32,
      metalness: 0.38,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.24,
      metalness: 0.82,
    });
    const deckGlowMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.65,
      roughness: 0.18,
    });
    nightGlows.push({ material: deckGlowMat, dayIntensity: 0.45, nightIntensity: 2.2 });

    const stemGeo = new THREE.CylinderGeometry(1.8, 3.4, 7.2, 16);
    const saucerGeo = new THREE.CylinderGeometry(6.2, 4.6, 2.2, 24);
    const domeGeo = new THREE.SphereGeometry(4.4, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const ringGeo = new THREE.TorusGeometry(6.25, 0.26, 8, 32);
    ringGeo.rotateX(Math.PI * 0.5);
    const spireGeo = new THREE.ConeGeometry(0.45, 7.5, 10);

    const stem = new THREE.Mesh(stemGeo, ivoryMat);
    stem.position.y = 3.6;
    stem.castShadow = !isSoftwareGl;
    const saucer = new THREE.Mesh(saucerGeo, ivoryMat);
    saucer.position.y = 8.2;
    const glowBand = new THREE.Mesh(ringGeo, deckGlowMat);
    glowBand.position.y = 8.3;
    const goldTrim = new THREE.Mesh(ringGeo, goldMat);
    goldTrim.position.y = 7.2;
    goldTrim.scale.setScalar(0.84);

    const crownGroup = new THREE.Group();
    crownGroup.position.y = 9.3;
    const dome = new THREE.Mesh(domeGeo, ivoryMat);
    const spire = new THREE.Mesh(spireGeo, goldMat);
    spire.position.y = 7.4;
    crownGroup.add(dome, spire);

    group.add(stem, saucer, glowBand, goldTrim, crownGroup);
    canopyMesh = crownGroup;
    colliderRadius = 5.6 * scale;
    topY = 17.5 * scale;
    disposables.push(
      ivoryMat,
      goldMat,
      deckGlowMat,
      stemGeo,
      saucerGeo,
      domeGeo,
      ringGeo,
      spireGeo
    );
  } else if (kind === 'forerunner-ringworld') {
    debrisColorHex = 0x475569;
    glowColorHex = 0x10b981;
    const alloyMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.28,
      metalness: 0.78,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.22,
      metalness: 0.88,
    });
    const hardLightMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.9,
      roughness: 0.16,
    });
    nightGlows.push({ material: hardLightMat, dayIntensity: 0.6, nightIntensity: 2.35 });

    const plinthGeo = new THREE.BoxGeometry(9.2, 1.4, 7.6);
    const wingGeo = new THREE.BoxGeometry(1.7, 13.5, 3.6);
    const ringGeo = new THREE.TorusGeometry(3.2, 0.26, 10, 32);
    const coreGeo = new THREE.OctahedronGeometry(1.05, 0);

    const plinth = new THREE.Mesh(plinthGeo, alloyMat);
    plinth.position.y = 0.7;
    const wL = new THREE.Mesh(wingGeo, alloyMat);
    wL.position.set(-3.4, 7.2, 0);
    wL.rotation.z = -0.18;
    wL.castShadow = !isSoftwareGl;
    const wR = new THREE.Mesh(wingGeo, alloyMat);
    wR.position.set(3.4, 7.2, 0);
    wR.rotation.z = 0.18;
    wR.castShadow = !isSoftwareGl;

    const trimL = new THREE.Mesh(wingGeo, goldMat);
    trimL.scale.set(0.25, 0.92, 1.06);
    trimL.position.set(-2.6, 7.2, 0);
    trimL.rotation.z = -0.18;
    const trimR = new THREE.Mesh(wingGeo, goldMat);
    trimR.scale.set(0.25, 0.92, 1.06);
    trimR.position.set(2.6, 7.2, 0);
    trimR.rotation.z = 0.18;

    const ringGroup = new THREE.Group();
    ringGroup.position.y = 9.4;
    const halo = new THREE.Mesh(ringGeo, hardLightMat);
    const core = new THREE.Mesh(coreGeo, goldMat);
    ringGroup.add(halo, core);
    spinParts.push(ringGroup);

    group.add(plinth, wL, wR, trimL, trimR, ringGroup);
    canopyMesh = ringGroup;
    colliderRadius = 5.1 * scale;
    topY = 14.5 * scale;
    disposables.push(alloyMat, goldMat, hardLightMat, plinthGeo, wingGeo, ringGeo, coreGeo);
  } else if (kind === 'atlantis-abyss') {
    debrisColorHex = 0x22d3ee;
    glowColorHex = 0x22d3ee;
    const pearlMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.22,
      metalness: 0.28,
      emissive: 0x0e7490,
      emissiveIntensity: 0.22,
    });
    const coralGlassMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.72,
      roughness: 0.16,
      metalness: 0.18,
      transparent: true,
      opacity: 0.86,
    });
    const violetOrbMat = new THREE.MeshStandardMaterial({
      color: 0xe879f9,
      emissive: 0xc084fc,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    });
    nightGlows.push(
      { material: coralGlassMat, dayIntensity: 0.55, nightIntensity: 2.15 },
      { material: violetOrbMat, dayIntensity: 0.65, nightIntensity: 2.4 }
    );

    const shellGeo = new THREE.SphereGeometry(4.8, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.58);
    shellGeo.scale(1, 1.35, 1);
    const finGeo = new THREE.ConeGeometry(1.1, 12.5, 6);
    const orbGeo = new THREE.SphereGeometry(1.35, 14, 12);

    const shell = new THREE.Mesh(shellGeo, coralGlassMat);
    shell.position.y = 0.2;
    group.add(shell);

    for (let f = 0; f < 5; f++) {
      const a = (f / 5) * Math.PI * 2;
      const fin = new THREE.Mesh(finGeo, pearlMat);
      fin.position.set(Math.cos(a) * 3.8, 5.4, Math.sin(a) * 3.8);
      fin.rotation.z = Math.cos(a) * 0.24;
      fin.rotation.x = -Math.sin(a) * 0.24;
      group.add(fin);
    }

    const crownGroup = new THREE.Group();
    crownGroup.position.y = 10.6;
    const pearl = new THREE.Mesh(orbGeo, violetOrbMat);
    crownGroup.add(pearl);
    spinParts.push(crownGroup);

    group.add(crownGroup);
    canopyMesh = crownGroup;
    colliderRadius = 4.9 * scale;
    topY = 12.6 * scale;
    disposables.push(pearlMat, coralGlassMat, violetOrbMat, shellGeo, finGeo, orbGeo);
  } else if (kind === 'frostpunk-citadel') {
    debrisColorHex = 0xbae6fd;
    glowColorHex = 0xf97316;
    const glacierMat = new THREE.MeshStandardMaterial({
      color: 0xbfe8ff,
      roughness: 0.24,
      metalness: 0.16,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.78,
    });
    const hearthMat = new THREE.MeshStandardMaterial({
      color: 0xfdba74,
      emissive: 0xff5a1f,
      emissiveIntensity: 1.1,
      roughness: 0.22,
    });
    nightGlows.push({ material: hearthMat, dayIntensity: 0.75, nightIntensity: 2.75 });

    const baseGeo = new THREE.CylinderGeometry(4.4, 5.6, 3.2, 8);
    const spireGeo = new THREE.ConeGeometry(1.15, 13.0, 5);
    const chimneyGeo = new THREE.CylinderGeometry(1.3, 2.0, 12.2, 10);
    const coreRingGeo = new THREE.TorusGeometry(2.4, 0.34, 8, 24);
    coreRingGeo.rotateX(Math.PI * 0.5);

    const base = new THREE.Mesh(baseGeo, ironMat);
    base.position.y = 1.6;
    const chimney = new THREE.Mesh(chimneyGeo, ironMat);
    chimney.position.y = 7.4;
    chimney.castShadow = !isSoftwareGl;
    const ring1 = new THREE.Mesh(coreRingGeo, hearthMat);
    ring1.position.y = 3.9;
    const ring2 = new THREE.Mesh(coreRingGeo, hearthMat);
    ring2.position.y = 7.8;
    ring2.scale.setScalar(0.8);

    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      const sp = new THREE.Mesh(spireGeo, glacierMat);
      sp.position.set(Math.cos(a) * 3.8, 6.4, Math.sin(a) * 3.8);
      sp.rotation.z = Math.cos(a) * 0.14;
      sp.rotation.x = -Math.sin(a) * 0.14;
      group.add(sp);
    }

    const crownGroup = new THREE.Group();
    crownGroup.position.y = 13.6;
    const beaconGeo = new THREE.OctahedronGeometry(1.15, 0);
    const beacon = new THREE.Mesh(beaconGeo, hearthMat);
    crownGroup.add(beacon);
    spinParts.push(crownGroup);

    group.add(base, chimney, ring1, ring2, crownGroup);
    canopyMesh = crownGroup;
    colliderRadius = 5.2 * scale;
    topY = 15.0 * scale;
    disposables.push(glacierMat, ironMat, hearthMat, baseGeo, spireGeo, chimneyGeo, coreRingGeo, beaconGeo);
  } else if (kind === 'pandora-grove') {
    const trunkHex = 0x3b1d5e;
    const capHex = 0xd946ef;
    glowColorHex = 0xf472b6;
    const accentHex = 0xfde047;
    debrisColorHex = capHex;

    const trunkMat = new THREE.MeshStandardMaterial({
      color: trunkHex,
      roughness: 0.72,
      metalness: 0.08,
      emissive: capHex,
      emissiveIntensity: 0.16,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: capHex,
      emissive: glowColorHex,
      emissiveIntensity: 0.65,
      roughness: 0.36,
      metalness: 0.1,
      transparent: true,
      opacity: 0.92,
    });
    nightGlows.push({ material: capMat, dayIntensity: 0.52, nightIntensity: 2.15 });
    const tendrilMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.82,
    });

    const trunkGeo = new THREE.CylinderGeometry(1.15, 2.35, 7.2, 10);
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 3.6;
    trunk.castShadow = !isSoftwareGl;
    group.add(trunk);

    const rootGeo = new THREE.CylinderGeometry(0.32, 0.72, 4.4, 7);
    for (let r = 0; r < 5; r++) {
      const ang = (r / 5) * Math.PI * 2;
      const rootMesh = new THREE.Mesh(rootGeo, trunkMat);
      rootMesh.position.set(Math.cos(ang) * 2.4, 1.3, Math.sin(ang) * 2.4);
      rootMesh.rotation.z = -Math.cos(ang) * 0.68;
      rootMesh.rotation.x = Math.sin(ang) * 0.68;
      group.add(rootMesh);
    }

    const canopyGroup = new THREE.Group();
    canopyGroup.position.y = 6.9;
    const capGeo = new THREE.SphereGeometry(5.8, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
    capGeo.scale(1.0, 0.64, 1.0);
    const cap = new THREE.Mesh(capGeo, capMat);
    canopyGroup.add(cap);

    const tendrilGeo = new THREE.CylinderGeometry(0.06, 0.03, 4.4, 5);
    const orbGeo = new THREE.SphereGeometry(0.24, 8, 6);
    for (let t = 0; t < 8; t++) {
      const ang = (t / 8) * Math.PI * 2;
      const rad = 3.7 + (t % 2) * 1.1;
      const strand = new THREE.Mesh(tendrilGeo, tendrilMat);
      strand.position.set(Math.cos(ang) * rad, -1.8, Math.sin(ang) * rad);
      canopyGroup.add(strand);
      const orb = new THREE.Mesh(orbGeo, tendrilMat);
      orb.position.set(Math.cos(ang) * rad, -4.0, Math.sin(ang) * rad);
      canopyGroup.add(orb);
    }

    const haloGeo = new THREE.TorusGeometry(2.7, 0.1, 8, 24);
    haloGeo.rotateX(Math.PI * 0.5);
    const halo = new THREE.Mesh(haloGeo, tendrilMat);
    halo.position.y = 4.8;
    canopyGroup.add(halo);
    spinParts.push(halo);

    group.add(canopyGroup);
    canopyMesh = canopyGroup;
    colliderRadius = 3.4 * scale;
    topY = 11.8 * scale;
    disposables.push(trunkMat, capMat, tendrilMat, trunkGeo, rootGeo, capGeo, tendrilGeo, orbGeo, haloGeo);
  } else if (kind === 'giger-hive') {
    debrisColorHex = 0x78350f;
    glowColorHex = 0xfacc15;
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0x3b1f14,
      roughness: 0.78,
      metalness: 0.22,
      emissive: 0x92400e,
      emissiveIntensity: 0.2,
    });
    const poreMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    });
    nightGlows.push({ material: poreMat, dayIntensity: 0.85, nightIntensity: 2.5 });

    const tier1Geo = new THREE.CylinderGeometry(3.4, 5.1, 3.4, 10);
    const tier2Geo = new THREE.CylinderGeometry(2.2, 3.6, 4.0, 10);
    const tier3Geo = new THREE.ConeGeometry(2.4, 5.0, 10);
    const ribGeo = new THREE.TorusGeometry(3.65, 0.34, 8, 16);
    ribGeo.rotateX(Math.PI * 0.5);
    const mawGeo = new THREE.SphereGeometry(1.5, 10, 8);

    const t1 = new THREE.Mesh(tier1Geo, shellMat);
    t1.position.y = 1.7;
    t1.castShadow = !isSoftwareGl;
    const t2 = new THREE.Mesh(tier2Geo, shellMat);
    t2.position.y = 5.2;
    const t3 = new THREE.Mesh(tier3Geo, shellMat);
    t3.position.y = 9.4;
    const r1 = new THREE.Mesh(ribGeo, poreMat);
    r1.position.y = 3.3;
    const r2 = new THREE.Mesh(ribGeo, poreMat);
    r2.position.y = 6.8;
    r2.scale.setScalar(0.68);
    const maw = new THREE.Mesh(mawGeo, poreMat);
    maw.position.set(0, 1.5, 4.2);
    maw.scale.set(0.9, 1.15, 0.45);

    const crownGroup = new THREE.Group();
    crownGroup.position.y = 11.8;
    const crownOrb = new THREE.Mesh(mawGeo, poreMat);
    crownOrb.scale.setScalar(0.55);
    crownGroup.add(crownOrb);
    spinParts.push(crownGroup);

    group.add(t1, t2, t3, r1, r2, maw, crownGroup);
    canopyMesh = crownGroup;
    colliderRadius = 4.9 * scale;
    topY = 12.6 * scale;
    disposables.push(shellMat, poreMat, tier1Geo, tier2Geo, tier3Geo, ribGeo, mawGeo);
  } else if (kind === 'krypton-solar') {
    debrisColorHex = 0x7c3aed;
    glowColorHex = 0xfbbf24;
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x1e1b4b,
      roughness: 0.42,
      metalness: 0.48,
    });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x9333ea,
      emissiveIntensity: 0.72,
      roughness: 0.16,
      metalness: 0.35,
      transparent: true,
      opacity: 0.88,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.2,
      roughness: 0.18,
    });
    nightGlows.push(
      { material: crystalMat, dayIntensity: 0.55, nightIntensity: 2.1 },
      { material: coreMat, dayIntensity: 0.85, nightIntensity: 2.6 }
    );

    const daisGeo = new THREE.CylinderGeometry(4.4, 5.2, 1.2, 6);
    const dais = new THREE.Mesh(daisGeo, stoneMat);
    dais.position.y = 0.6;
    group.add(dais);

    const shardGeo = new THREE.ConeGeometry(1.5, 11.2, 6);
    for (let s = 0; s < 4; s++) {
      const ang = (s / 4) * Math.PI * 2 + 0.35;
      const shard = new THREE.Mesh(shardGeo, crystalMat);
      shard.position.set(Math.cos(ang) * 2.4, 5.6, Math.sin(ang) * 2.4);
      shard.rotation.z = -Math.cos(ang) * 0.22;
      shard.rotation.x = Math.sin(ang) * 0.22;
      shard.scale.setScalar(s === 0 ? 1.18 : 0.86);
      group.add(shard);
    }

    const prismGroup = new THREE.Group();
    prismGroup.position.y = 11.4;
    const coreGeo = new THREE.OctahedronGeometry(1.25, 0);
    const ringGeo = new THREE.TorusGeometry(2.4, 0.14, 8, 24);
    const core = new THREE.Mesh(coreGeo, coreMat);
    const ring = new THREE.Mesh(ringGeo, crystalMat);
    ring.rotation.x = Math.PI * 0.32;
    prismGroup.add(core, ring);
    spinParts.push(prismGroup);

    group.add(prismGroup);
    canopyMesh = prismGroup;
    colliderRadius = 4.8 * scale;
    topY = 13.0 * scale;
    disposables.push(stoneMat, crystalMat, coreMat, daisGeo, shardGeo, coreGeo, ringGeo);
  } else {
    debrisColorHex = 0x292524;
    glowColorHex = 0xff5a1f;
    const basaltMat = new THREE.MeshStandardMaterial({
      color: 0x1c1917,
      roughness: 0.84,
      metalness: 0.2,
    });
    const magmaMat = new THREE.MeshStandardMaterial({
      color: 0xff6b2c,
      emissive: 0xff4500,
      emissiveIntensity: 1.45,
      roughness: 0.3,
    });
    nightGlows.push({ material: magmaMat, dayIntensity: 1.15, nightIntensity: 2.6 });

    const b1Geo = new THREE.BoxGeometry(8.8, 2.4, 8.8);
    const b2Geo = new THREE.BoxGeometry(6.4, 2.6, 6.4);
    const b3Geo = new THREE.BoxGeometry(4.0, 2.8, 4.0);
    const obGeo = new THREE.ConeGeometry(0.88, 5.8, 4);
    const orbGeo = new THREE.OctahedronGeometry(1.3, 0);

    const b1 = new THREE.Mesh(b1Geo, basaltMat);
    b1.position.y = 1.2;
    const b2 = new THREE.Mesh(b2Geo, basaltMat);
    b2.position.y = 3.7;
    const b3 = new THREE.Mesh(b3Geo, basaltMat);
    b3.position.y = 6.3;
    group.add(b1, b2, b3);

    for (let k = 0; k < 4; k++) {
      const sx = k < 2 ? -3.5 : 3.5;
      const sz = k % 2 === 0 ? -3.5 : 3.5;
      const ob = new THREE.Mesh(obGeo, basaltMat);
      ob.position.set(sx, 4.9, sz);
      group.add(ob);
    }

    const cauldron = new THREE.Mesh(orbGeo, magmaMat);
    cauldron.position.y = 9.2;
    spinParts.push(cauldron);
    group.add(cauldron);
    canopyMesh = cauldron;
    colliderRadius = 5.0 * scale;
    topY = 10.6 * scale;
    disposables.push(basaltMat, magmaMat, b1Geo, b2Geo, b3Geo, obGeo, orbGeo);
  }

  group.scale.setScalar(scale);
  return { group, canopyMesh, spinParts, colliderRadius, topY, debrisColorHex, glowColorHex };
}

export function buildAlienCenterpiece(
  kind: CivilizationKind,
  isSoftwareGl: boolean,
  disposables: { dispose: () => void }[],
  nightGlows: NightGlowHandle[] = []
): { group: THREE.Group; spinParts: THREE.Object3D[]; colliderRadius: number; topY: number } {
  const site = buildAlienSanctuarySite(
    kind,
    1.62,
    createFallbackShadowTex(disposables),
    isSoftwareGl,
    disposables,
    nightGlows
  );
  return {
    group: site.group,
    spinParts: site.spinParts,
    colliderRadius: Math.max(3.8, site.colliderRadius * 0.72),
    topY: site.topY,
  };
}

function createFallbackShadowTex(disposables: { dispose: () => void }[]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(0,0,0,0.65)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  disposables.push(tex);
  return tex;
}

export function buildPandoraFloatingIslands(
  profile: BiomeEcosystemProfile,
  rand: () => number,
  maxRadius: number,
  disposables: { dispose: () => void }[]
): THREE.Group[] {
  const islands: THREE.Group[] = [];
  const kind = profile.civilizationKind;

  if (kind === 'bespin-skycity') {
    const hullGeo = new THREE.CylinderGeometry(1.15, 0.35, 2.2, 14);
    const discGeo = new THREE.CylinderGeometry(1.5, 1.25, 0.36, 18);
    const spireGeo = new THREE.ConeGeometry(0.32, 1.8, 10);
    const engineGeo = new THREE.SphereGeometry(0.38, 10, 8);

    const ivoryMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.3,
      metalness: 0.42,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.24,
      metalness: 0.82,
    });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    disposables.push(hullGeo, discGeo, spireGeo, engineGeo, ivoryMat, goldMat, glowMat);

    const count = 10;
    for (let i = 0; i < count; i++) {
      const grp = new THREE.Group();
      const s = 6.5 + rand() * 8.5;
      const ang = (i / count) * Math.PI * 2 + rand() * 0.4;
      const dist = 54 + rand() * Math.max(45, maxRadius * 0.72);
      const alt = 22 + rand() * 34;

      const hull = new THREE.Mesh(hullGeo, ivoryMat);
      hull.position.y = -0.8;
      const disc = new THREE.Mesh(discGeo, goldMat);
      disc.position.y = 0.25;
      const spire = new THREE.Mesh(spireGeo, ivoryMat);
      spire.position.y = 1.3;
      const eng = new THREE.Mesh(engineGeo, glowMat);
      eng.position.y = -2.0;
      grp.add(hull, disc, spire, eng);

      grp.position.set(Math.cos(ang) * dist, alt, Math.sin(ang) * dist);
      grp.scale.setScalar(s);
      islands.push(grp);
    }
    return islands;
  }

  if (kind === 'forerunner-ringworld') {
    const shardGeo = new THREE.OctahedronGeometry(1.15, 0);
    shardGeo.scale(0.65, 2.2, 0.52);
    const ringGeo = new THREE.TorusGeometry(1.25, 0.08, 6, 18);
    const alloyMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.28,
      metalness: 0.82,
    });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    disposables.push(shardGeo, ringGeo, alloyMat, glowMat);

    const count = 12;
    for (let i = 0; i < count; i++) {
      const grp = new THREE.Group();
      const s = 6.0 + rand() * 9.0;
      const ang = (i / count) * Math.PI * 2 + rand() * 0.35;
      const dist = 50 + rand() * Math.max(45, maxRadius * 0.78);
      const alt = 24 + rand() * 42;

      const shard = new THREE.Mesh(shardGeo, alloyMat);
      const halo = new THREE.Mesh(ringGeo, glowMat);
      halo.rotation.x = Math.PI * 0.45;
      grp.add(shard, halo);

      grp.position.set(Math.cos(ang) * dist, alt, Math.sin(ang) * dist);
      grp.scale.setScalar(s);
      grp.rotation.y = rand() * Math.PI * 2;
      islands.push(grp);
    }
    return islands;
  }

  const cragGeo = new THREE.IcosahedronGeometry(1.18, 2);
  const cPos = cragGeo.attributes.position as THREE.BufferAttribute;
  const cColors = new Float32Array(cPos.count * 3);
  const mossCol = new THREE.Color(profile.inhabitantGlowHex).lerp(new THREE.Color(0x1f3a2e), 0.58);
  const slateCol = new THREE.Color(0x1e293b);
  const veinCol = new THREE.Color(profile.inhabitantAccentHex);
  const cv = new THREE.Vector3();
  for (let i = 0; i < cPos.count; i++) {
    cv.fromBufferAttribute(cPos, i);
    const nx = cv.x;
    const ny = cv.y;
    const nz = cv.z;
    const n1 = Math.sin(nx * 4.7 + nz * 3.9 + ny * 2.5);
    const n2 = Math.cos(nx * 8.3 - nz * 7.1 + ny * 5.2);
    const strata = Math.sin(ny * 12.0 + n1 * 1.4) * 0.08;
    let rx = nx;
    let ry = ny;
    let rz = nz;
    if (ny > 0.12) {
      ry = 0.12 + (ny - 0.12) * 0.24 + n2 * 0.05;
      const rim = 1.06 + n1 * 0.14 + n2 * 0.06;
      rx *= rim;
      rz *= rim;
    } else {
      const taper = Math.max(0.14, 1.0 + ny * 0.62);
      const rough = 1.0 + n1 * 0.18 + n2 * 0.09 + strata;
      rx *= taper * rough;
      rz *= taper * rough;
      ry = ny * 1.85 - Math.abs(n1) * 0.18;
    }
    cPos.setXYZ(i, rx, ry, rz);
    const topBlend = Math.max(0, Math.min(1, (ny + 0.08) * 3.2));
    const crystalVein = Math.max(0, n2 - 0.72) * 3.2;
    cColors[i * 3] = slateCol.r * (1 - topBlend) + mossCol.r * topBlend + veinCol.r * crystalVein * 0.35;
    cColors[i * 3 + 1] = slateCol.g * (1 - topBlend) + mossCol.g * topBlend + veinCol.g * crystalVein * 0.35;
    cColors[i * 3 + 2] = slateCol.b * (1 - topBlend) + mossCol.b * topBlend + veinCol.b * crystalVein * 0.35;
  }
  cragGeo.setAttribute('color', new THREE.BufferAttribute(cColors, 3));
  cragGeo.computeVertexNormals();

  const cragMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.14,
    flatShading: true,
  });
  const trunkGeo = new THREE.CylinderGeometry(0.05, 0.11, 0.78, 6);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x3b2442,
    roughness: 0.88,
    metalness: 0.06,
  });
  const frondGeo = new THREE.IcosahedronGeometry(0.38, 1);
  frondGeo.scale(1.35, 0.42, 1.15);
  const frondMat = new THREE.MeshStandardMaterial({
    color: profile.inhabitantGlowHex,
    emissive: profile.inhabitantGlowHex,
    emissiveIntensity: 0.42,
    roughness: 0.56,
    flatShading: true,
  });
  const waterfallCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.15, 0),
    new THREE.Vector3(0.18, -0.45, 0.06),
    new THREE.Vector3(0.24, -1.35, -0.04),
    new THREE.Vector3(0.2, -2.55, 0.05),
  ]);
  const waterfallGeo = new THREE.TubeGeometry(waterfallCurve, 12, 0.045, 5, false);
  const waterfallMat = new THREE.MeshBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const crystalShardGeo = new THREE.OctahedronGeometry(0.22, 0);
  crystalShardGeo.scale(0.55, 1.9, 0.55);
  const crystalShardMat = new THREE.MeshStandardMaterial({
    color: profile.inhabitantAccentHex,
    emissive: profile.inhabitantAccentHex,
    emissiveIntensity: 0.9,
    roughness: 0.22,
    metalness: 0.45,
  });
  disposables.push(
    cragGeo,
    cragMat,
    trunkGeo,
    trunkMat,
    frondGeo,
    frondMat,
    waterfallGeo,
    waterfallMat,
    crystalShardGeo,
    crystalShardMat
  );

  const count = 12;
  for (let i = 0; i < count; i++) {
    const grp = new THREE.Group();
    const s = 7.2 + rand() * 11.5;
    const ang = (i / count) * Math.PI * 2 + rand() * 0.42;
    const dist = 42 + rand() * (maxRadius * 0.72);
    const alt = 30 + rand() * 38;

    const rock = new THREE.Mesh(cragGeo, cragMat);
    grp.add(rock);

    const spireCount = 2 + (i % 3);
    for (let t = 0; t < spireCount; t++) {
      const ta = (t / spireCount) * Math.PI * 2 + i * 1.1;
      const tr = 0.28 + rand() * 0.35;
      const tx = Math.cos(ta) * tr;
      const tz = Math.sin(ta) * tr;

      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.set(tx, 0.52, tz);
      trunk.rotation.z = (rand() - 0.5) * 0.28;
      trunk.rotation.x = (rand() - 0.5) * 0.28;
      grp.add(trunk);

      const canopyA = new THREE.Mesh(frondGeo, frondMat);
      canopyA.position.set(tx, 0.94, tz);
      canopyA.rotation.y = rand() * Math.PI;
      canopyA.scale.setScalar(0.85 + rand() * 0.45);
      grp.add(canopyA);

      const canopyB = new THREE.Mesh(frondGeo, frondMat);
      canopyB.position.set(tx + 0.14, 1.16, tz - 0.1);
      canopyB.scale.setScalar(0.62);
      grp.add(canopyB);
    }

    const wfCount = 2;
    for (let w = 0; w < wfCount; w++) {
      const wa = w * Math.PI + i * 0.7;
      const wf = new THREE.Mesh(waterfallGeo, waterfallMat);
      wf.position.set(Math.cos(wa) * 0.78, 0.05, Math.sin(wa) * 0.78);
      wf.rotation.y = -wa;
      grp.add(wf);
    }

    const shard = new THREE.Mesh(crystalShardGeo, crystalShardMat);
    shard.position.set(0, -1.65, 0);
    shard.rotation.z = 0.18;
    grp.add(shard);

    grp.position.set(Math.cos(ang) * dist, alt, Math.sin(ang) * dist);
    grp.scale.set(s * (0.9 + rand() * 0.25), s * (0.82 + rand() * 0.35), s * (0.9 + rand() * 0.25));
    grp.rotation.y = rand() * Math.PI * 2;
    islands.push(grp);
  }
  return islands;
}

export function buildAlienInhabitantRig(
  profile: BiomeEcosystemProfile,
  idx: number,
  shadowTex: THREE.CanvasTexture,
  iceBlockGeo: THREE.BufferGeometry,
  iceBlockMat: THREE.Material,
  proxyGeo: THREE.BufferGeometry,
  proxyMat: THREE.Material,
  isSoftwareGl: boolean,
  disposables: { dispose: () => void }[]
): AlienInhabitantRig {
  const kind = profile.inhabitantKind;
  const root = new THREE.Group();

  const shadowGeo = new THREE.PlaneGeometry(1.05, 1.05);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.48,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.03;
  root.add(shadow);

  const BODY_CENTER_Y = 0.85;
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = BODY_CENTER_Y;
  root.add(bodyPivot);

  const iceBlock = new THREE.Mesh(iceBlockGeo, iceBlockMat);
  iceBlock.position.y = 0.08;
  iceBlock.visible = false;
  bodyPivot.add(iceBlock);

  const skinColor = new THREE.Color(profile.inhabitantSkinHex).offsetHSL(
    ((idx % 5) - 2) * 0.02,
    0,
    ((idx % 3) - 1) * 0.04
  );
  const torsoMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: kind === 'solari-crystal' || kind === 'kronos-warden' ? 0.2 : 0.58,
    metalness:
      kind === 'solari-crystal' || kind === 'kronos-warden'
        ? 0.65
        : kind === 'vesperian-chitin' || kind === 'aetheri-skykin'
          ? 0.36
          : 0.14,
    emissive: profile.inhabitantGlowHex,
    emissiveIntensity: kind === 'pyro-obsidian' ? 0.42 : 0.16,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: profile.inhabitantGlowHex,
    emissive: profile.inhabitantGlowHex,
    emissiveIntensity: 1.35,
    roughness: 0.24,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: profile.inhabitantAccentHex,
    emissive: profile.inhabitantAccentHex,
    emissiveIntensity: 0.78,
    roughness: 0.32,
  });
  disposables.push(shadowGeo, shadowMat, torsoMat, glowMat, accentMat);

  const isTall =
    kind === 'kronos-warden' || kind === 'mycelian-forestkin' || kind === 'nereid-abysskin';
  const heightMult = isTall ? 1.15 : kind === 'cryo-kin' ? 1.08 : 1.04;

  const torsoGeo =
    kind === 'solari-crystal'
      ? new THREE.OctahedronGeometry(0.28, 0)
      : kind === 'arrakian-nomad' || kind === 'aetheri-skykin'
        ? new THREE.CylinderGeometry(0.18, 0.3, 0.74, 10)
        : kind === 'cryo-kin'
          ? new THREE.BoxGeometry(0.44, 0.68, 0.34)
          : new THREE.CylinderGeometry(0.2, 0.16, 0.66, 12);
  const torso = new THREE.Mesh(torsoGeo, torsoMat);
  torso.position.y = 0.14;
  torso.scale.set(1, isTall ? 1.15 : 1, 0.88);
  torso.castShadow = !isSoftwareGl;
  bodyPivot.add(torso);

  const chestStripeGeo = new THREE.TorusGeometry(0.16, 0.026, 6, 12);
  const chestStripe = new THREE.Mesh(chestStripeGeo, glowMat);
  chestStripe.position.set(0, 0.22, 0.08);
  bodyPivot.add(chestStripe);
  disposables.push(torsoGeo, chestStripeGeo);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.62, 0);
  const headGeo =
    kind === 'solari-crystal'
      ? new THREE.OctahedronGeometry(0.19, 0)
      : kind === 'kronos-warden'
        ? new THREE.CylinderGeometry(0.13, 0.16, 0.3, 6)
        : new THREE.SphereGeometry(0.16, 14, 12);
  const headMesh = new THREE.Mesh(headGeo, torsoMat);
  headMesh.scale.set(0.92, 1.15, 1.05);
  headGroup.add(headMesh);

  const eyeGeo = new THREE.SphereGeometry(0.036, 8, 6);
  const eyeL = new THREE.Mesh(eyeGeo, glowMat);
  eyeL.position.set(-0.065, 0.02, 0.145);
  const eyeR = new THREE.Mesh(eyeGeo, glowMat);
  eyeR.position.set(0.065, 0.02, 0.145);
  headGroup.add(eyeL, eyeR);
  disposables.push(headGeo, eyeGeo);

  if (kind === 'arrakian-nomad') {
    const hoodGeo = new THREE.ConeGeometry(0.25, 0.38, 8);
    const hood = new THREE.Mesh(hoodGeo, accentMat);
    hood.position.set(0, 0.14, -0.04);
    hood.rotation.x = -0.22;
    const capeGeo = new THREE.BoxGeometry(0.46, 0.72, 0.08);
    const cape = new THREE.Mesh(capeGeo, accentMat);
    cape.position.set(0, 0.08, -0.2);
    cape.rotation.x = 0.14;
    headGroup.add(hood);
    bodyPivot.add(cape);
    disposables.push(hoodGeo, capeGeo);
  } else if (kind === 'aetheri-skykin') {
    const wingGeo = new THREE.BoxGeometry(0.55, 0.14, 0.08);
    const wL = new THREE.Mesh(wingGeo, accentMat);
    wL.position.set(-0.34, 0.32, -0.18);
    wL.rotation.z = 0.35;
    const wR = new THREE.Mesh(wingGeo, accentMat);
    wR.position.set(0.34, 0.32, -0.18);
    wR.rotation.z = -0.35;
    const crestGeo = new THREE.TorusGeometry(0.18, 0.024, 6, 16, Math.PI);
    const crest = new THREE.Mesh(crestGeo, glowMat);
    crest.position.set(0, 0.14, 0);
    headGroup.add(crest);
    bodyPivot.add(wL, wR);
    disposables.push(wingGeo, crestGeo);
  } else if (kind === 'kronos-warden') {
    const crownGeo = new THREE.TorusGeometry(0.26, 0.028, 6, 18);
    crownGeo.rotateX(Math.PI * 0.42);
    const crown = new THREE.Mesh(crownGeo, glowMat);
    crown.position.y = 0.24;
    headGroup.add(crown);
    disposables.push(crownGeo);
  } else if (kind === 'nereid-abysskin') {
    const finGeo = new THREE.ConeGeometry(0.05, 0.32, 5);
    const lEar = new THREE.Mesh(finGeo, accentMat);
    lEar.position.set(-0.18, 0.06, -0.02);
    lEar.rotation.z = 1.15;
    const rEar = new THREE.Mesh(finGeo, accentMat);
    rEar.position.set(0.18, 0.06, -0.02);
    rEar.rotation.z = -1.15;
    const crest = new THREE.Mesh(finGeo, glowMat);
    crest.position.set(0, 0.18, -0.08);
    crest.rotation.x = -0.75;
    headGroup.add(lEar, rEar, crest);
    disposables.push(finGeo);
  } else if (kind === 'cryo-kin') {
    const antlerGeo = new THREE.ConeGeometry(0.04, 0.3, 5);
    const aL = new THREE.Mesh(antlerGeo, accentMat);
    aL.position.set(-0.14, 0.22, 0);
    aL.rotation.z = 0.48;
    const aR = new THREE.Mesh(antlerGeo, accentMat);
    aR.position.set(0.14, 0.22, 0);
    aR.rotation.z = -0.48;
    const packGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.42, 8);
    const pack = new THREE.Mesh(packGeo, glowMat);
    pack.position.set(0, 0.18, -0.22);
    headGroup.add(aL, aR);
    bodyPivot.add(pack);
    disposables.push(antlerGeo, packGeo);
  } else if (kind === 'mycelian-forestkin') {
    const capGeo = new THREE.SphereGeometry(0.32, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const cap = new THREE.Mesh(capGeo, glowMat);
    cap.position.y = 0.06;
    const tailGeo = new THREE.CylinderGeometry(0.03, 0.014, 0.85, 6);
    const tail = new THREE.Mesh(tailGeo, torsoMat);
    tail.position.set(0, -0.22, -0.34);
    tail.rotation.x = 0.82;
    headGroup.add(cap);
    bodyPivot.add(tail);
    disposables.push(capGeo, tailGeo);
  } else if (kind === 'vesperian-chitin') {
    const antGeo = new THREE.CylinderGeometry(0.012, 0.02, 0.34, 5);
    const aL = new THREE.Mesh(antGeo, accentMat);
    aL.position.set(-0.08, 0.22, 0.05);
    aL.rotation.set(0.4, 0, 0.35);
    const aR = new THREE.Mesh(antGeo, accentMat);
    aR.position.set(0.08, 0.22, 0.05);
    aR.rotation.set(0.4, 0, -0.35);
    const shellGeo = new THREE.SphereGeometry(0.24, 10, 8);
    shellGeo.scale(1.1, 1.35, 0.6);
    const shell = new THREE.Mesh(shellGeo, accentMat);
    shell.position.set(0, 0.18, -0.18);
    headGroup.add(aL, aR);
    bodyPivot.add(shell);
    disposables.push(antGeo, shellGeo);
  } else if (kind === 'solari-crystal') {
    const haloGeo = new THREE.TorusGeometry(0.24, 0.024, 6, 16);
    haloGeo.rotateX(Math.PI * 0.5);
    const halo = new THREE.Mesh(haloGeo, accentMat);
    halo.position.y = 0.22;
    headGroup.add(halo);
    disposables.push(haloGeo);
  } else if (kind === 'pyro-obsidian') {
    const hornGeo = new THREE.ConeGeometry(0.045, 0.24, 5);
    const hL = new THREE.Mesh(hornGeo, glowMat);
    hL.position.set(-0.12, 0.18, 0);
    hL.rotation.z = 0.45;
    const hR = new THREE.Mesh(hornGeo, glowMat);
    hR.position.set(0.12, 0.18, 0);
    hR.rotation.z = -0.45;
    headGroup.add(hL, hR);
    disposables.push(hornGeo);
  }

  bodyPivot.add(headGroup);

  const limbGeo = new THREE.CylinderGeometry(0.052, 0.036, 0.58, 8);
  const tipGeo = new THREE.ConeGeometry(0.048, 0.16, 6);
  disposables.push(limbGeo, tipGeo);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.24, 0.36, 0);
  const lArm = new THREE.Mesh(limbGeo, torsoMat);
  lArm.position.y = -0.26;
  const lClaw = new THREE.Mesh(tipGeo, accentMat);
  lClaw.position.y = -0.58;
  lClaw.rotation.x = Math.PI;
  leftArmPivot.add(lArm, lClaw);
  bodyPivot.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.24, 0.36, 0);
  const rArm = new THREE.Mesh(limbGeo, torsoMat);
  rArm.position.y = -0.26;
  const rClaw = new THREE.Mesh(tipGeo, accentMat);
  rClaw.position.y = -0.58;
  rClaw.rotation.x = Math.PI;
  rightArmPivot.add(rArm, rClaw);
  bodyPivot.add(rightArmPivot);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.1, -0.2, 0);
  const lLeg = new THREE.Mesh(limbGeo, torsoMat);
  lLeg.position.y = -0.3;
  leftLegPivot.add(lLeg);
  bodyPivot.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.1, -0.2, 0);
  const rLeg = new THREE.Mesh(limbGeo, torsoMat);
  rLeg.position.y = -0.3;
  rightLegPivot.add(rLeg);
  bodyPivot.add(rightLegPivot);

  const proxy = new THREE.Mesh(proxyGeo, proxyMat);
  proxy.position.y = 0.12;
  proxy.layers.set(1);
  proxy.userData = { personIndex: idx };
  bodyPivot.add(proxy);

  root.scale.set(1, heightMult, 1);

  return {
    root,
    bodyPivot,
    shadow,
    iceBlock,
    torsoMat,
    leftLegPivot,
    rightLegPivot,
    leftArmPivot,
    rightArmPivot,
    headGroup,
    proxy,
  };
}

export function buildAlienCreatureMesh(
  spec: WildlifeSpeciesSpec,
  disposables: { dispose: () => void }[]
): AlienMeshRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const leftLimbs: THREE.Object3D[] = [];
  const rightLimbs: THREE.Object3D[] = [];
  const tailSegments: THREE.Object3D[] = [];

  const coreMat = new THREE.MeshStandardMaterial({
    color: spec.bodyColorHex,
    roughness: spec.speciesId === 'silicon-golem' ? 0.18 : 0.54,
    metalness: spec.speciesId === 'silicon-golem' || spec.speciesId === 'ring-serpent' ? 0.58 : 0.12,
    emissive: spec.accentColorHex,
    emissiveIntensity:
      spec.speciesId === 'magma-drake' || spec.speciesId === 'solar-wisp'
        ? 0.72
        : spec.speciesId === 'sky-jelly'
          ? 0.52
          : 0.24,
    transparent: spec.speciesId === 'sky-jelly' || spec.speciesId === 'frost-wraith',
    opacity: spec.speciesId === 'sky-jelly' ? 0.78 : spec.speciesId === 'frost-wraith' ? 0.84 : 1.0,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentColorHex,
    emissive: spec.accentColorHex,
    emissiveIntensity: 0.92,
    roughness: 0.26,
  });
  disposables.push(coreMat, accentMat);

  if (spec.speciesId === 'dune-sandworm') {
    const segGeo = new THREE.CylinderGeometry(0.85, 0.92, 1.35, 12);
    segGeo.rotateX(Math.PI * 0.5);
    const mawGeo = new THREE.TorusGeometry(0.92, 0.26, 8, 16);
    const gulletGeo = new THREE.SphereGeometry(0.74, 10, 8);
    const maw = new THREE.Mesh(mawGeo, accentMat);
    maw.position.set(0, 1.05, 0.75);
    const gullet = new THREE.Mesh(gulletGeo, coreMat);
    gullet.position.set(0, 1.05, 0.45);
    bodyGroup.add(maw, gullet);

    for (let s = 0; s < 7; s++) {
      const seg = new THREE.Mesh(segGeo, s % 2 === 0 ? coreMat : accentMat);
      const shrink = 1 - s * 0.085;
      seg.scale.set(shrink, shrink, 1);
      seg.position.set(0, 0.92 * shrink, -s * 1.12);
      bodyGroup.add(seg);
      tailSegments.push(seg);
    }
    disposables.push(segGeo, mawGeo, gulletGeo);
  } else if (spec.speciesId === 'ring-serpent') {
    const segGeo = new THREE.OctahedronGeometry(0.55, 0);
    const finGeo = new THREE.BoxGeometry(1.6, 0.06, 0.48);
    for (let s = 0; s < 6; s++) {
      const seg = new THREE.Mesh(segGeo, s % 2 === 0 ? coreMat : accentMat);
      const k = 1 - s * 0.11;
      seg.scale.set(k, k * 0.7, k * 1.5);
      seg.position.set(0, 0, -s * 0.95);
      bodyGroup.add(seg);
      tailSegments.push(seg);
    }
    const lFin = new THREE.Mesh(finGeo, accentMat);
    lFin.position.set(-0.9, 0, 0);
    const rFin = new THREE.Mesh(finGeo, accentMat);
    rFin.position.set(0.9, 0, 0);
    bodyGroup.add(lFin, rFin);
    leftLimbs.push(lFin);
    rightLimbs.push(rFin);
    disposables.push(segGeo, finGeo);
  } else if (spec.speciesId === 'sky-jelly') {
    const bellGeo = new THREE.SphereGeometry(1.15, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
    bellGeo.scale(1.15, 0.78, 1.15);
    const bell = new THREE.Mesh(bellGeo, coreMat);
    bell.position.y = 0.4;
    const coreGeo = new THREE.SphereGeometry(0.5, 10, 8);
    const core = new THREE.Mesh(coreGeo, accentMat);
    core.position.y = 0.25;
    bodyGroup.add(bell, core);

    const tentGeo = new THREE.CylinderGeometry(0.06, 0.02, 2.2, 5);
    for (let t = 0; t < 6; t++) {
      const a = (t / 6) * Math.PI * 2;
      const tent = new THREE.Mesh(tentGeo, accentMat);
      tent.position.set(Math.cos(a) * 0.62, -0.95, Math.sin(a) * 0.62);
      bodyGroup.add(tent);
      if (t % 2 === 0) leftLimbs.push(tent);
      else rightLimbs.push(tent);
    }
    disposables.push(bellGeo, coreGeo, tentGeo);
  } else if (spec.speciesId === 'solar-wisp') {
    const coreGeo = new THREE.OctahedronGeometry(0.45, 0);
    const ringGeo = new THREE.TorusGeometry(0.85, 0.06, 6, 18);
    const core = new THREE.Mesh(coreGeo, accentMat);
    const r1 = new THREE.Mesh(ringGeo, coreMat);
    const r2 = new THREE.Mesh(ringGeo, accentMat);
    r2.rotation.x = Math.PI * 0.5;
    bodyGroup.add(core, r1, r2);
    leftLimbs.push(r1);
    rightLimbs.push(r2);
    disposables.push(coreGeo, ringGeo);
  } else if (spec.speciesId === 'terran-stag') {
    const bodyGeo = new THREE.BoxGeometry(0.52, 0.56, 1.38);
    const neckGeo = new THREE.CylinderGeometry(0.14, 0.2, 0.72, 8);
    const headGeo = new THREE.SphereGeometry(0.22, 10, 8);
    const antlerGeo = new THREE.ConeGeometry(0.05, 0.52, 5);
    const legGeo = new THREE.CylinderGeometry(0.07, 0.05, 0.92, 6);

    const body = new THREE.Mesh(bodyGeo, coreMat);
    body.position.y = 1.05;
    const neck = new THREE.Mesh(neckGeo, coreMat);
    neck.position.set(0, 1.48, 0.58);
    neck.rotation.x = 0.35;
    const head = new THREE.Mesh(headGeo, coreMat);
    head.position.set(0, 1.82, 0.78);
    const aL = new THREE.Mesh(antlerGeo, accentMat);
    aL.position.set(-0.18, 2.15, 0.72);
    aL.rotation.z = 0.45;
    const aR = new THREE.Mesh(antlerGeo, accentMat);
    aR.position.set(0.18, 2.15, 0.72);
    aR.rotation.z = -0.45;
    bodyGroup.add(body, neck, head, aL, aR);

    for (const sz of [-0.48, 0.48]) {
      const lLeg = new THREE.Mesh(legGeo, coreMat);
      lLeg.position.set(-0.22, 0.46, sz);
      const rLeg = new THREE.Mesh(legGeo, coreMat);
      rLeg.position.set(0.22, 0.46, sz);
      bodyGroup.add(lLeg, rLeg);
      leftLimbs.push(lLeg);
      rightLimbs.push(rLeg);
    }
    disposables.push(bodyGeo, neckGeo, headGeo, antlerGeo, legGeo);
  } else if (spec.speciesId === 'sky-whale') {
    const hullGeo = new THREE.SphereGeometry(1.1, 14, 10);
    hullGeo.scale(0.82, 0.58, 2.25);
    const hull = new THREE.Mesh(hullGeo, coreMat);
    bodyGroup.add(hull);

    const finGeo = new THREE.BoxGeometry(2.05, 0.08, 0.95);
    const lFin = new THREE.Mesh(finGeo, accentMat);
    lFin.position.set(-1.15, -0.05, 0.1);
    const rFin = new THREE.Mesh(finGeo, accentMat);
    rFin.position.set(1.15, -0.05, 0.1);
    bodyGroup.add(lFin, rFin);
    leftLimbs.push(lFin);
    rightLimbs.push(rFin);

    const tailGeo = new THREE.ConeGeometry(0.68, 1.4, 6);
    tailGeo.rotateX(Math.PI * 0.5);
    const tail = new THREE.Mesh(tailGeo, coreMat);
    tail.position.set(0, 0, -2.25);
    bodyGroup.add(tail);
    disposables.push(hullGeo, finGeo, tailGeo);
  } else if (spec.flying) {
    const bodyGeo = new THREE.ConeGeometry(0.3, 1.25, 8);
    bodyGeo.rotateX(Math.PI * 0.5);
    const body = new THREE.Mesh(bodyGeo, coreMat);
    bodyGroup.add(body);

    const span = spec.speciesId === 'pandora-banshee' || spec.speciesId === 'venus-manta' ? 1.55 : 1.18;
    const wingGeo = new THREE.BoxGeometry(span, 0.06, 0.58);
    wingGeo.translate(-span * 0.5, 0, 0);
    const lWing = new THREE.Mesh(wingGeo, accentMat);
    lWing.position.set(-0.14, 0.04, 0.05);
    const rWingGeo = new THREE.BoxGeometry(span, 0.06, 0.58);
    rWingGeo.translate(span * 0.5, 0, 0);
    const rWing = new THREE.Mesh(rWingGeo, accentMat);
    rWing.position.set(0.14, 0.04, 0.05);
    bodyGroup.add(lWing, rWing);
    leftLimbs.push(lWing);
    rightLimbs.push(rWing);
    disposables.push(bodyGeo, wingGeo, rWingGeo);
  } else if (spec.speciesId === 'silicon-golem') {
    const torsoGeo = new THREE.OctahedronGeometry(0.75, 0);
    const torso = new THREE.Mesh(torsoGeo, coreMat);
    torso.position.y = 1.25;
    bodyGroup.add(torso);

    const shardGeo = new THREE.ConeGeometry(0.22, 0.95, 5);
    const lArm = new THREE.Mesh(shardGeo, accentMat);
    lArm.position.set(-0.92, 1.15, 0);
    const rArm = new THREE.Mesh(shardGeo, accentMat);
    rArm.position.set(0.92, 1.15, 0);
    bodyGroup.add(lArm, rArm);
    leftLimbs.push(lArm);
    rightLimbs.push(rArm);
    disposables.push(torsoGeo, shardGeo);
  } else if (spec.speciesId === 'spore-hopper') {
    const capGeo = new THREE.SphereGeometry(0.62, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.65);
    const cap = new THREE.Mesh(capGeo, accentMat);
    cap.position.y = 0.85;
    const stalkGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.85, 10);
    const stalk = new THREE.Mesh(stalkGeo, coreMat);
    stalk.position.y = 0.45;
    bodyGroup.add(cap, stalk);

    const legGeo = new THREE.CapsuleGeometry(0.1, 0.42, 4, 6);
    const lLeg = new THREE.Mesh(legGeo, coreMat);
    lLeg.position.set(-0.28, 0.25, 0);
    const rLeg = new THREE.Mesh(legGeo, coreMat);
    rLeg.position.set(0.28, 0.25, 0);
    bodyGroup.add(lLeg, rLeg);
    leftLimbs.push(lLeg);
    rightLimbs.push(rLeg);
    disposables.push(capGeo, stalkGeo, legGeo);
  } else {
    const thoraxGeo = new THREE.SphereGeometry(0.55, 10, 8);
    thoraxGeo.scale(0.85, 0.56, 1.45);
    const thorax = new THREE.Mesh(thoraxGeo, coreMat);
    thorax.position.y = 0.72;
    bodyGroup.add(thorax);

    const eyeGeo = new THREE.SphereGeometry(0.11, 8, 6);
    const eyeL = new THREE.Mesh(eyeGeo, accentMat);
    eyeL.position.set(-0.2, 0.86, 0.68);
    const eyeR = new THREE.Mesh(eyeGeo, accentMat);
    eyeR.position.set(0.2, 0.86, 0.68);
    bodyGroup.add(eyeL, eyeR);

    const legGeo = new THREE.CylinderGeometry(0.06, 0.035, 0.85, 6);
    for (let k = -1; k <= 1; k++) {
      const lLeg = new THREE.Mesh(legGeo, coreMat);
      lLeg.position.set(-0.56, 0.44, k * 0.42);
      lLeg.rotation.z = 0.42;
      const rLeg = new THREE.Mesh(legGeo, coreMat);
      rLeg.position.set(0.56, 0.44, k * 0.42);
      rLeg.rotation.z = -0.42;
      bodyGroup.add(lLeg, rLeg);
      leftLimbs.push(lLeg);
      rightLimbs.push(rLeg);
    }
    disposables.push(thoraxGeo, eyeGeo, legGeo);
  }

  root.scale.setScalar(spec.scale);
  return { root, bodyGroup, leftLimbs, rightLimbs, tailSegments, coreMat };
}

export function buildColonyRoverMesh(
  accentHex: number,
  disposables: { dispose: () => void }[]
): ColonyRoverMeshRig {
  const root = new THREE.Group();

  const bodyGeo = new THREE.BoxGeometry(2.1, 0.86, 3.8);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.46,
    roughness: 0.42,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.94;
  root.add(body);

  const cabGeo = new THREE.BoxGeometry(1.75, 0.62, 1.65);
  const cabMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.82,
    roughness: 0.16,
  });
  const cab = new THREE.Mesh(cabGeo, cabMat);
  cab.position.set(0, 1.56, 0.35);
  root.add(cab);

  const stripeGeo = new THREE.BoxGeometry(2.16, 0.18, 3.0);
  const stripeMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });
  const stripe = new THREE.Mesh(stripeGeo, stripeMat);
  stripe.position.set(0, 1.0, -0.05);
  root.add(stripe);

  const lightGeo = new THREE.SphereGeometry(0.15, 8, 6);
  const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  for (const sx of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(lightGeo, headLightMat);
    hl.position.set(sx, 0.94, 1.92);
    const tl = new THREE.Mesh(lightGeo, tailLightMat);
    tl.position.set(sx, 0.94, -1.92);
    root.add(hl, tl);
  }

  const wheelGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.34, 12);
  wheelGeo.rotateZ(Math.PI * 0.5);
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.18,
  });
  const wheels: THREE.Object3D[] = [];
  for (const sx of [-1.14, 1.14]) {
    for (const sz of [-1.25, 1.25]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(sx, 0.44, sz);
      root.add(w);
      wheels.push(w);
    }
  }

  disposables.push(
    bodyGeo,
    bodyMat,
    cabGeo,
    cabMat,
    stripeGeo,
    stripeMat,
    lightGeo,
    headLightMat,
    tailLightMat,
    wheelGeo,
    wheelMat
  );
  return { root, wheels, bodyMat };
}
