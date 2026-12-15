import * as THREE from 'three';
import { sharedGlbAssetManager } from './glbAssetManager';
import { mulberry32 } from './shared';
import type { NightGlowHandle } from './surfaceEcosystemMeshes';

export interface EarthStreetPropRig {
  group: THREE.Group;
  x: number;
  z: number;
  baseY: number;
  fallen: boolean;
  fallProgress: number;
  fallDirX: number;
  fallDirZ: number;
}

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
): { group: THREE.Group; streetProps: EarthStreetPropRig[] } {
  const group = new THREE.Group();
  const streetProps: EarthStreetPropRig[] = [];
  const y0 = groundHeightAt(0, 0);

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.42,
    metalness: 0.74,
  });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  const benchWoodMat = new THREE.MeshStandardMaterial({
    color: 0x7c4a26,
    roughness: 0.82,
    metalness: 0.06,
  });
  nightGlows.push({ material: bulbMat, dayIntensity: 0.14, nightIntensity: 3.0 });

  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 6.2, 8);
  const lampGeo = new THREE.SphereGeometry(0.32, 8, 8);
  const benchSeatGeo = new THREE.BoxGeometry(2.2, 0.16, 0.7);
  const benchLegGeo = new THREE.BoxGeometry(0.14, 0.52, 0.62);

  for (let bz = -2; bz <= 2; bz++) {
    for (let bx = -2; bx <= 2; bx++) {
      const cx = bx * EARTH_CITY_BLOCK_STRIDE;
      const cz = bz * EARTH_CITY_BLOCK_STRIDE;
      const corners: [number, number, number][] = [
        [cx - 14.8, cz - 14.8, Math.PI * 0.25],
        [cx + 14.8, cz + 14.8, -Math.PI * 0.75],
      ];
      for (let c = 0; c < corners.length; c++) {
        const [lx, lz, rotY] = corners[c];
        const isIntersectionSignal =
          Math.abs(bx) <= 1 && Math.abs(bz) <= 1 && c === 0 && ((bx + bz) & 1) === 0;
        const propGroup = new THREE.Group();
        const py = groundHeightAt(lx, lz);
        propGroup.position.set(lx, py, lz);
        propGroup.rotation.y = rotY;

        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.y = 3.1;
        const bulb = new THREE.Mesh(lampGeo, bulbMat);
        bulb.position.y = 6.25;
        propGroup.add(pole, bulb);

        if (typeof window !== 'undefined') {
          const glbUrl = isIntersectionSignal
            ? '/models/earth/traffic_light.glb'
            : '/models/earth/street_lamp.glb';
          const targetH = isIntersectionSignal ? 6.2 : 6.4;
          void sharedGlbAssetManager.cloneStatic(glbUrl, targetH).then((glb) => {
            if (!glb) return;
            pole.visible = false;
            if (isIntersectionSignal) bulb.visible = false;
            propGroup.add(glb);
          });
        }

        group.add(propGroup);
        streetProps.push({
          group: propGroup,
          x: lx,
          z: lz,
          baseY: py,
          fallen: false,
          fallProgress: 0,
          fallDirX: 1,
          fallDirZ: 0,
        });
      }
    }
  }

  for (let b = 0; b < 8; b++) {
    const ang = (b / 8) * Math.PI * 2 + Math.PI / 8;
    const bx = Math.cos(ang) * 11.4;
    const bz = Math.sin(ang) * 11.4;
    const bench = new THREE.Group();
    bench.position.set(bx, y0, bz);
    bench.rotation.y = -ang + Math.PI * 0.5;
    const seat = new THREE.Mesh(benchSeatGeo, benchWoodMat);
    seat.position.y = 0.56;
    const back = new THREE.Mesh(benchSeatGeo, benchWoodMat);
    back.scale.set(1, 0.85, 0.25);
    back.position.set(0, 0.92, -0.32);
    back.rotation.x = -0.18;
    const legL = new THREE.Mesh(benchLegGeo, poleMat);
    legL.position.set(-0.85, 0.26, 0);
    const legR = new THREE.Mesh(benchLegGeo, poleMat);
    legR.position.set(0.85, 0.26, 0);
    bench.add(seat, back, legL, legR);
    group.add(bench);
    streetProps.push({
      group: bench,
      x: bx,
      z: bz,
      baseY: y0,
      fallen: false,
      fallProgress: 0,
      fallDirX: Math.cos(ang),
      fallDirZ: Math.sin(ang),
    });
  }

  disposables.push(poleMat, bulbMat, benchWoodMat, poleGeo, lampGeo, benchSeatGeo, benchLegGeo);
  return { group, streetProps };
}
