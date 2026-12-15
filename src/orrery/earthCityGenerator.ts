import * as THREE from 'three';
import { mulberry32 } from './shared';
import type { NightGlowHandle } from './surfaceEcosystemMeshes';

export const EARTH_CITY_BLOCK_STRIDE = 44;
export const EARTH_CITY_ROAD_WIDTH = 12;
export const EARTH_CITY_BLOCK_SPAN = EARTH_CITY_BLOCK_STRIDE - EARTH_CITY_ROAD_WIDTH;
export const EARTH_CITY_LANE_OFFSET = 3.0;
export const EARTH_CITY_ROAD_CENTERS = [-110, -66, -22, 22, 66, 110] as const;

export type EarthBuildingTier = 'skyscraper' | 'commercial' | 'suburban';

export interface EarthCityBuildingPlan {
  id: string;
  tier: EarthBuildingTier;
  assetKey: string;
  x: number;
  z: number;
  rotY: number;
  halfW: number;
  halfD: number;
  height: number;
  hp: number;
  accentColorHex: number;
}

export interface EarthTrafficLoopSpec {
  id: number;
  assetKey: 'sedan' | 'sedan_sports' | 'truck' | 'ambulance';
  halfSpan: number;
  clockwise: boolean;
  progress: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  flippedTimer: number;
  wheelSpin: number;
}

const SKYSCRAPER_KEYS = [
  'skyscraper_a',
  'skyscraper_b',
  'skyscraper_c',
  'skyscraper_d',
  'skyscraper_e',
] as const;

const COMMERCIAL_KEYS = [
  'commercial_a',
  'commercial_b',
  'commercial_c',
  'commercial_d',
  'commercial_e',
] as const;

const SUBURBAN_KEYS = [
  'suburban_a',
  'suburban_b',
  'suburban_c',
  'suburban_d',
] as const;

const BUILDING_ACCENTS = [0x38bdf8, 0xf59e0b, 0x94a3b8, 0x60a5fa, 0xe2e8f0] as const;

export function generateEarthCityLayout(seed = 202607): EarthCityBuildingPlan[] {
  const rand = mulberry32(seed);
  const plans: EarthCityBuildingPlan[] = [];
  let seq = 0;

  for (let bz = -2; bz <= 2; bz++) {
    for (let bx = -2; bx <= 2; bx++) {
      if (bx === 0 && bz === 0) continue;

      const centerX = bx * EARTH_CITY_BLOCK_STRIDE;
      const centerZ = bz * EARTH_CITY_BLOCK_STRIDE;
      const ring = Math.max(Math.abs(bx), Math.abs(bz));
      const isCorner = Math.abs(bx) === 2 && Math.abs(bz) === 2;
      const splitHorizontal = ((bx + bz) & 1) === 0;

      for (let slot = 0; slot < 2; slot++) {
        const sign = slot === 0 ? -1 : 1;
        const offset = 7.4;
        const x = centerX + (splitHorizontal ? sign * offset : 0);
        const z = centerZ + (splitHorizontal ? 0 : sign * offset);

        let tier: EarthBuildingTier;
        if (ring === 1) {
          tier = slot === 0 || rand() < 0.72 ? 'skyscraper' : 'commercial';
        } else if (isCorner) {
          tier = 'suburban';
        } else {
          tier = rand() < 0.68 ? 'commercial' : 'suburban';
        }

        let assetKey: string;
        let halfW: number;
        let halfD: number;
        let height: number;
        let hp: number;

        if (tier === 'skyscraper') {
          assetKey = SKYSCRAPER_KEYS[seq % SKYSCRAPER_KEYS.length];
          halfW = 5.4 + rand() * 0.8;
          halfD = 5.4 + rand() * 0.8;
          height = 28 + rand() * 19;
          hp = 260;
        } else if (tier === 'commercial') {
          assetKey = COMMERCIAL_KEYS[seq % COMMERCIAL_KEYS.length];
          halfW = 5.0 + rand() * 0.85;
          halfD = 5.0 + rand() * 0.85;
          height = 14 + rand() * 8.5;
          hp = 190;
        } else {
          assetKey = SUBURBAN_KEYS[seq % SUBURBAN_KEYS.length];
          halfW = 4.6 + rand() * 0.7;
          halfD = 4.4 + rand() * 0.65;
          height = 7.8 + rand() * 3.4;
          hp = 135;
        }

        const rotStep = splitHorizontal
          ? sign < 0
            ? 3
            : 1
          : sign < 0
            ? 0
            : 2;
        const rotY = (rotStep * Math.PI) / 2;

        plans.push({
          id: `earth-bldg-${seq}`,
          tier,
          assetKey,
          x,
          z,
          rotY,
          halfW,
          halfD,
          height,
          hp,
          accentColorHex: BUILDING_ACCENTS[seq % BUILDING_ACCENTS.length],
        });
        seq++;
      }
    }
  }

  return plans;
}

export function isPointOnEarthRoad(x: number, z: number, pad = 0): boolean {
  const halfRoad = EARTH_CITY_ROAD_WIDTH * 0.5 + pad;
  const maxSpan = EARTH_CITY_ROAD_CENTERS[EARTH_CITY_ROAD_CENTERS.length - 1] + halfRoad;
  if (Math.abs(x) > maxSpan || Math.abs(z) > maxSpan) return false;
  for (let i = 0; i < EARTH_CITY_ROAD_CENTERS.length; i++) {
    const c = EARTH_CITY_ROAD_CENTERS[i];
    if (Math.abs(x - c) <= halfRoad || Math.abs(z - c) <= halfRoad) {
      return true;
    }
  }
  return false;
}

export function createEarthTrafficFleet(): EarthTrafficLoopSpec[] {
  const carKeys: readonly EarthTrafficLoopSpec['assetKey'][] = [
    'sedan',
    'sedan_sports',
    'truck',
    'ambulance',
  ];
  const loops: { halfSpan: number; clockwise: boolean; count: number; speed: number }[] = [
    { halfSpan: 22, clockwise: true, count: 4, speed: 9.2 },
    { halfSpan: 66, clockwise: false, count: 4, speed: 11.4 },
    { halfSpan: 110, clockwise: true, count: 4, speed: 12.6 },
  ];

  const fleet: EarthTrafficLoopSpec[] = [];
  let id = 0;
  for (let l = 0; l < loops.length; l++) {
    const lp = loops[l];
    for (let k = 0; k < lp.count; k++) {
      const progress = (k / lp.count + l * 0.13) % 1;
      const spec: EarthTrafficLoopSpec = {
        id,
        assetKey: carKeys[id % carKeys.length],
        halfSpan: lp.halfSpan,
        clockwise: lp.clockwise,
        progress,
        speed: lp.speed + (id % 3) * 0.8,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        vx: 0,
        vz: 0,
        hp: 140,
        maxHp: 140,
        destroyed: false,
        flippedTimer: 0,
        wheelSpin: 0,
      };
      sampleTrafficLoopPose(spec);
      fleet.push(spec);
      id++;
    }
  }
  return fleet;
}

function sampleTrafficLoopPose(car: EarthTrafficLoopSpec): void {
  const r = car.clockwise
    ? car.halfSpan + EARTH_CITY_LANE_OFFSET
    : car.halfSpan - EARTH_CITY_LANE_OFFSET;
  const p = ((car.progress % 1) + 1) % 1;
  const seg = Math.floor(p * 4);
  const t = p * 4 - seg;
  const s = -r + t * 2 * r;

  if (car.clockwise) {
    if (seg === 0) {
      car.x = s;
      car.z = -r;
      car.yaw = Math.PI * 0.5;
    } else if (seg === 1) {
      car.x = r;
      car.z = s;
      car.yaw = 0;
    } else if (seg === 2) {
      car.x = -s;
      car.z = r;
      car.yaw = -Math.PI * 0.5;
    } else {
      car.x = -r;
      car.z = -s;
      car.yaw = Math.PI;
    }
  } else {
    if (seg === 0) {
      car.x = -s;
      car.z = -r;
      car.yaw = -Math.PI * 0.5;
    } else if (seg === 1) {
      car.x = -r;
      car.z = s;
      car.yaw = 0;
    } else if (seg === 2) {
      car.x = s;
      car.z = r;
      car.yaw = Math.PI * 0.5;
    } else {
      car.x = r;
      car.z = -s;
      car.yaw = Math.PI;
    }
  }
}

export function stepEarthTrafficCar(car: EarthTrafficLoopSpec, dt: number): void {
  if (car.destroyed || dt <= 0) return;
  const safeDt = Math.min(0.05, dt);

  if (car.flippedTimer > 0) {
    car.flippedTimer = Math.max(0, car.flippedTimer - safeDt);
    car.x += car.vx * safeDt;
    car.z += car.vz * safeDt;
    car.vx *= Math.exp(-3.0 * safeDt);
    car.vz *= Math.exp(-3.0 * safeDt);
    return;
  }

  const r = car.clockwise
    ? car.halfSpan + EARTH_CITY_LANE_OFFSET
    : car.halfSpan - EARTH_CITY_LANE_OFFSET;
  const perimeter = Math.max(40, r * 8);
  const prevX = car.x;
  const prevZ = car.z;
  car.progress = (car.progress + (car.speed * safeDt) / perimeter) % 1;
  sampleTrafficLoopPose(car);
  car.vx = (car.x - prevX) / safeDt;
  car.vz = (car.z - prevZ) / safeDt;
  car.wheelSpin += car.speed * safeDt * 2.4;
}

export function buildEarthMetropolisStreetscape(
  groundHeightAt: (x: number, z: number) => number,
  disposables: { dispose: () => void }[],
  nightGlows: NightGlowHandle[]
): THREE.Group {
  const group = new THREE.Group();
  const y0 = groundHeightAt(0, 0);

  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0x1e242d,
    roughness: 0.92,
    metalness: 0.04,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0x8b95a3,
    roughness: 0.84,
    metalness: 0.05,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.55,
  });
  const crosswalkMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.6,
  });
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.72,
  });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  const lawnMat = new THREE.MeshStandardMaterial({
    color: 0x35693c,
    roughness: 0.9,
  });
  nightGlows.push({ material: bulbMat, dayIntensity: 0.14, nightIntensity: 3.0 });

  const roadLen = 232;
  const roadGeoNS = new THREE.PlaneGeometry(EARTH_CITY_ROAD_WIDTH, roadLen);
  roadGeoNS.rotateX(-Math.PI / 2);
  const roadGeoEW = new THREE.PlaneGeometry(roadLen, EARTH_CITY_ROAD_WIDTH);
  roadGeoEW.rotateX(-Math.PI / 2);

  const roadInstNS = new THREE.InstancedMesh(roadGeoNS, asphaltMat, EARTH_CITY_ROAD_CENTERS.length);
  const roadInstEW = new THREE.InstancedMesh(roadGeoEW, asphaltMat, EARTH_CITY_ROAD_CENTERS.length);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < EARTH_CITY_ROAD_CENTERS.length; i++) {
    const c = EARTH_CITY_ROAD_CENTERS[i];
    dummy.position.set(c, y0 + 0.03, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    roadInstNS.setMatrixAt(i, dummy.matrix);

    dummy.position.set(0, y0 + 0.035, c);
    dummy.updateMatrix();
    roadInstEW.setMatrixAt(i, dummy.matrix);
  }
  roadInstNS.instanceMatrix.needsUpdate = true;
  roadInstEW.instanceMatrix.needsUpdate = true;
  group.add(roadInstNS, roadInstEW);

  const padGeo = new THREE.BoxGeometry(EARTH_CITY_BLOCK_SPAN, 0.07, EARTH_CITY_BLOCK_SPAN);
  const padInst = new THREE.InstancedMesh(padGeo, sidewalkMat, 25);
  let padIdx = 0;
  for (let bz = -2; bz <= 2; bz++) {
    for (let bx = -2; bx <= 2; bx++) {
      dummy.position.set(bx * EARTH_CITY_BLOCK_STRIDE, y0 + 0.035, bz * EARTH_CITY_BLOCK_STRIDE);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      padInst.setMatrixAt(padIdx++, dummy.matrix);
    }
  }
  padInst.instanceMatrix.needsUpdate = true;
  group.add(padInst);

  const parkLawnGeo = new THREE.PlaneGeometry(28.5, 28.5);
  parkLawnGeo.rotateX(-Math.PI / 2);
  const parkLawn = new THREE.Mesh(parkLawnGeo, lawnMat);
  parkLawn.position.set(0, y0 + 0.075, 0);
  group.add(parkLawn);

  const dashGeo = new THREE.PlaneGeometry(0.28, 3.4);
  dashGeo.rotateX(-Math.PI / 2);
  const dashPositions: { x: number; z: number; rotY: number }[] = [];
  for (let i = 0; i < EARTH_CITY_ROAD_CENTERS.length; i++) {
    const c = EARTH_CITY_ROAD_CENTERS[i];
    for (let t = -102; t <= 102; t += 10) {
      let nearJunction = false;
      for (let j = 0; j < EARTH_CITY_ROAD_CENTERS.length; j++) {
        if (Math.abs(t - EARTH_CITY_ROAD_CENTERS[j]) < 8.5) {
          nearJunction = true;
          break;
        }
      }
      if (nearJunction) continue;
      dashPositions.push({ x: c, z: t, rotY: 0 });
      dashPositions.push({ x: t, z: c, rotY: Math.PI * 0.5 });
    }
  }
  const dashInst = new THREE.InstancedMesh(dashGeo, stripeMat, dashPositions.length);
  for (let i = 0; i < dashPositions.length; i++) {
    const dp = dashPositions[i];
    dummy.position.set(dp.x, y0 + 0.055, dp.z);
    dummy.rotation.set(0, dp.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(i, dummy.matrix);
  }
  dashInst.instanceMatrix.needsUpdate = true;
  group.add(dashInst);

  const xwalkGeo = new THREE.PlaneGeometry(8.2, 1.4);
  xwalkGeo.rotateX(-Math.PI / 2);
  const xwalkInst = new THREE.InstancedMesh(xwalkGeo, crosswalkMat, 64);
  let xwIdx = 0;
  for (let i = 1; i < EARTH_CITY_ROAD_CENTERS.length - 1; i++) {
    for (let j = 1; j < EARTH_CITY_ROAD_CENTERS.length - 1; j++) {
      const jx = EARTH_CITY_ROAD_CENTERS[i];
      const jz = EARTH_CITY_ROAD_CENTERS[j];
      for (const dir of [-7.2, 7.2]) {
        dummy.position.set(jx, y0 + 0.056, jz + dir);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        xwalkInst.setMatrixAt(xwIdx++, dummy.matrix);

        dummy.position.set(jx + dir, y0 + 0.056, jz);
        dummy.rotation.set(0, Math.PI * 0.5, 0);
        dummy.updateMatrix();
        xwalkInst.setMatrixAt(xwIdx++, dummy.matrix);
      }
    }
  }
  xwalkInst.instanceMatrix.needsUpdate = true;
  group.add(xwalkInst);

  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 6.2, 8);
  const lampGeo = new THREE.SphereGeometry(0.32, 8, 8);
  const lampCoords: { x: number; z: number }[] = [];
  for (let bz = -2; bz <= 2; bz++) {
    for (let bx = -2; bx <= 2; bx++) {
      const cx = bx * EARTH_CITY_BLOCK_STRIDE;
      const cz = bz * EARTH_CITY_BLOCK_STRIDE;
      lampCoords.push({ x: cx - 14.8, z: cz - 14.8 });
      lampCoords.push({ x: cx + 14.8, z: cz + 14.8 });
    }
  }
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCoords.length);
  const bulbInst = new THREE.InstancedMesh(lampGeo, bulbMat, lampCoords.length);
  for (let i = 0; i < lampCoords.length; i++) {
    const lc = lampCoords[i];
    dummy.position.set(lc.x, y0 + 3.3, lc.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lc.x, y0 + 6.45, lc.z);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
  }
  poleInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  group.add(poleInst, bulbInst);

  disposables.push(
    asphaltMat,
    sidewalkMat,
    stripeMat,
    crosswalkMat,
    poleMat,
    bulbMat,
    lawnMat,
    roadGeoNS,
    roadGeoEW,
    padGeo,
    parkLawnGeo,
    dashGeo,
    xwalkGeo,
    poleGeo,
    lampGeo,
    roadInstNS,
    roadInstEW,
    padInst,
    dashInst,
    xwalkInst,
    poleInst,
    bulbInst
  );
  return group;
}
