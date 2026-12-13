import * as THREE from 'three';
import type { RingConfig, SurfaceStyle } from '../data/systems';
import { hashString, hexToRgb, mixRgb, mulberry32 } from './shared';

// Tileable 2D periodic value noise for sculpted UV-mapped assemblies (Dick Planet / Vagina Moon)
function createPeriodicNoise(seed: number, gridW = 64, gridH = 32) {
  const rand = mulberry32(seed);
  const grid = new Float32Array(gridW * gridH);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rand();
  }

  const sample = (u: number, v: number, freqX: number, freqY: number): number => {
    const x = (((u * freqX) % freqX) + freqX) % freqX;
    const y = Math.max(0, Math.min(freqY - 0.0001, v * freqY));
    const ix0 = Math.floor(x) % gridW;
    const iy0 = Math.floor(y) % gridH;
    const ix1 = (ix0 + 1) % Math.min(freqX, gridW);
    const iy1 = Math.min(iy0 + 1, gridH - 1);

    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);

    const n00 = grid[iy0 * gridW + ix0];
    const n10 = grid[iy0 * gridW + ix1];
    const n01 = grid[iy1 * gridW + ix0];
    const n11 = grid[iy1 * gridW + ix1];

    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  };

  const fbm = (u: number, v: number, octaves = 4, baseFreqX = 8, baseFreqY = 4): number => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let fx = baseFreqX;
    let fy = baseFreqY;
    for (let o = 0; o < octaves; o++) {
      sum += sample(u, v, fx, fy) * amp;
      norm += amp;
      amp *= 0.5;
      fx = Math.min(gridW, fx * 2);
      fy = Math.min(gridH, fy * 2);
    }
    return sum / norm;
  };

  return { fbm, rand };
}

// Fast zero-allocation 3D spherical lattice value noise evaluated on unit sphere (nx, ny, nz)
// Eliminates equirectangular UV pole pinching and longitudinal seams on all planets/clouds.
function createSphericalNoise3D(seed: number) {
  const rand = mulberry32(seed);
  const N = 32;
  const MASK = N - 1;
  const grid = new Float32Array(N * N * N);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rand();
  }

  const sample3 = (x: number, y: number, z: number): number => {
    const sx = x + 137.13;
    const sy = y + 251.79;
    const sz = z + 419.37;
    const xi = Math.floor(sx);
    const yi = Math.floor(sy);
    const zi = Math.floor(sz);
    const fx = sx - xi;
    const fy = sy - yi;
    const fz = sz - zi;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const w = fz * fz * (3 - 2 * fz);

    const x0 = xi & MASK;
    const x1 = (x0 + 1) & MASK;
    const y0 = (yi & MASK) * N;
    const y1 = ((yi + 1) & MASK) * N;
    const z0 = (zi & MASK) * N * N;
    const z1 = ((zi + 1) & MASK) * N * N;

    const c000 = grid[z0 + y0 + x0];
    const c100 = grid[z0 + y0 + x1];
    const c010 = grid[z0 + y1 + x0];
    const c110 = grid[z0 + y1 + x1];
    const c001 = grid[z1 + y0 + x0];
    const c101 = grid[z1 + y0 + x1];
    const c011 = grid[z1 + y1 + x0];
    const c111 = grid[z1 + y1 + x1];

    const nx00 = c000 + (c100 - c000) * u;
    const nx10 = c010 + (c110 - c010) * u;
    const nx01 = c001 + (c101 - c001) * u;
    const nx11 = c011 + (c111 - c011) * u;
    const nxy0 = nx00 + (nx10 - nx00) * v;
    const nxy1 = nx01 + (nx11 - nx01) * v;
    return nxy0 + (nxy1 - nxy0) * w;
  };

  const fbm3 = (x: number, y: number, z: number, octaves = 5, baseFreq = 2.6): number => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let freq = baseFreq;
    for (let o = 0; o < octaves; o++) {
      sum += sample3(x * freq, y * freq, z * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.07;
    }
    return sum / norm;
  };

  const ridged3 = (x: number, y: number, z: number, octaves = 4, baseFreq = 3.2): number => {
    let sum = 0;
    let amp = 0.5;
    let weight = 1.0;
    let norm = 0;
    let freq = baseFreq;
    for (let o = 0; o < octaves; o++) {
      let signal = 1.0 - Math.abs(sample3(x * freq, y * freq, z * freq) * 2.0 - 1.0);
      signal = signal * signal * weight;
      weight = Math.max(0.15, Math.min(1.0, signal * 1.8));
      sum += signal * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.13;
    }
    return sum / norm;
  };

  return { fbm3, ridged3, rand };
}

export interface PlanetTextureBundle {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
  cityLightsMap?: THREE.CanvasTexture;
  cloudMap?: THREE.CanvasTexture;
  elevationData: Float32Array;
  elevationWidth: number;
  elevationHeight: number;
}

export function generatePlanetTextures(
  id: string,
  style: SurfaceStyle,
  palette: [string, string, string],
  hasClouds: boolean,
  maxAnisotropy: number,
  resolutionScale = 1
): PlanetTextureBundle {
  const width = Math.max(128, Math.round(768 * resolutionScale));
  const height = Math.max(64, Math.round(384 * resolutionScale));
  const seed = hashString(id + ':' + style);
  const { fbm3, ridged3, rand } = createSphericalNoise3D(seed);

  const c0 = hexToRgb(palette[0]);
  const c1 = hexToRgb(palette[1]);
  const c2 = hexToRgb(palette[2]);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const albedoCtx = albedoCanvas.getContext('2d')!;
  const albedoImg = albedoCtx.createImageData(width, height);

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = width;
  normalCanvas.height = height;
  const normalCtx = normalCanvas.getContext('2d')!;
  const normalImg = normalCtx.createImageData(width, height);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(width, height);
  const elevationData = new Float32Array(width * height);

  let emissiveCanvas: HTMLCanvasElement | undefined;
  let emissiveCtx: CanvasRenderingContext2D | undefined;
  let emissiveImg: ImageData | undefined;
  if (style === 'lava') {
    emissiveCanvas = document.createElement('canvas');
    emissiveCanvas.width = width;
    emissiveCanvas.height = height;
    emissiveCtx = emissiveCanvas.getContext('2d')!;
    emissiveImg = emissiveCtx.createImageData(width, height);
  }

  let cityCanvas: HTMLCanvasElement | undefined;
  let cityCtx: CanvasRenderingContext2D | undefined;
  let cityImg: ImageData | undefined;
  if (style === 'earth') {
    cityCanvas = document.createElement('canvas');
    cityCanvas.width = width;
    cityCanvas.height = height;
    cityCtx = cityCanvas.getContext('2d')!;
    cityImg = cityCtx.createImageData(width, height);
  }

  // Pre-generate 3D unit-sphere craters with bright ejecta halos for rocky bodies (zero pole distortion)
  const craters: {
    cx: number;
    cy: number;
    cz: number;
    tx: number;
    ty: number;
    tz: number;
    bx: number;
    by: number;
    bz: number;
    angR: number;
    depth: number;
    raySeed: number;
  }[] = [];
  if (style === 'mercury' || style === 'mars' || style === 'rocky') {
    const count = style === 'mercury' ? 54 : 32;
    for (let i = 0; i < count; i++) {
      const cu = rand();
      const cv = 0.08 + rand() * 0.84;
      const latC = (cv - 0.5) * Math.PI;
      const lonC = cu * Math.PI * 2;
      const cosLC = Math.cos(latC);
      const cx = cosLC * Math.cos(lonC);
      const cy = Math.sin(latC);
      const cz = cosLC * Math.sin(lonC);
      // Tangent frame around crater center for polar ejecta rays
      const refX = Math.abs(cy) < 0.9 ? 0 : 1;
      const refY = Math.abs(cy) < 0.9 ? 1 : 0;
      let tx = refY * cz - 0 * cy;
      let ty = 0 * cx - refX * cz;
      let tz = refX * cy - refY * cx;
      const tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen;
      ty /= tLen;
      tz /= tLen;
      const bx = cy * tz - cz * ty;
      const by = cz * tx - cx * tz;
      const bz = cx * ty - cy * tx;

      craters.push({
        cx,
        cy,
        cz,
        tx,
        ty,
        tz,
        bx,
        by,
        bz,
        angR: 0.035 + Math.pow(rand(), 1.6) * 0.14,
        depth: 0.45 + rand() * 0.55,
        raySeed: rand() * Math.PI * 2,
      });
    }
  }

  const isGasGiant =
    style === 'jupiter' ||
    style === 'saturn' ||
    style === 'uranus' ||
    style === 'neptune' ||
    style === 'subneptune';

  // Precompute lat/cosLat per row
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const lat = (0.5 - v) * Math.PI; // v=0 top is North Pole (+PI/2), v=1 bottom is South Pole (-PI/2)
    const sinLat = Math.sin(lat);
    const cosLat = Math.cos(lat);
    const absLat = Math.abs(lat) / (Math.PI * 0.5);

    for (let x = 0; x < width; x++) {
      const u = x / width;
      const lon = u * Math.PI * 2;
      const nx = cosLat * Math.cos(lon);
      const ny = sinLat;
      const nz = cosLat * Math.sin(lon);
      const idx = (y * width + x) * 4;

      let rgb: [number, number, number] = c0;
      let elev = 0.5;
      let roughVal = 200;
      let emR = 0;
      let emG = 0;
      let emB = 0;
      let cityR = 0;
      let cityG = 0;
      let cityB = 0;

      if (style === 'earth') {
        const wx = (fbm3(nx + 1.3, ny + 2.7, nz + 0.9, 3, 2.2) - 0.5) * 0.34;
        const wy = (fbm3(nx + 4.1, ny + 0.7, nz + 3.2, 3, 2.2) - 0.5) * 0.34;
        const wz = (fbm3(nx + 2.5, ny + 3.8, nz + 1.4, 3, 2.2) - 0.5) * 0.34;
        const continent = fbm3(nx + wx, ny + wy, nz + wz, 5, 2.5);
        const detail = fbm3(nx + 3.7, ny + 1.1, nz + 5.2, 5, 8.5);
        const ridge = ridged3(nx + wx * 0.5 + 7.1, ny + wy * 0.5 + 1.9, nz + wz * 0.5 + 2.4, 4, 5.2);
        const elevation = continent * 0.68 + detail * 0.21 + ridge * 0.13;
        const iceMask = absLat + (detail - 0.5) * 0.16;

        if (iceMask > 0.855) {
          const glacialShade = 0.88 + detail * 0.12;
          rgb = [228 * glacialShade, 238 * glacialShade, 248 * glacialShade];
          elev = 0.58 + detail * 0.18;
          roughVal = 132;
        } else if (elevation > 0.525) {
          const landT = Math.min(1, (elevation - 0.525) / 0.34);
          const arid = Math.max(0, 1 - Math.abs(absLat - 0.27) * 3.1) * detail;
          let landColor = mixRgb(c1, [94, 132, 66], landT * 0.66);
          landColor = mixRgb(landColor, c2, Math.min(1, arid * 1.28));
          if (elevation > 0.68) {
            const peakT = Math.min(1, (elevation - 0.68) / 0.15);
            landColor = mixRgb(landColor, [144, 136, 130], peakT * 0.86);
            if (elevation > 0.775) {
              landColor = mixRgb(landColor, [238, 242, 246], Math.min(1, (elevation - 0.775) * 4.8));
            }
          }
          rgb = landColor;
          elev = Math.min(1, 0.52 + landT * 0.36 + ridge * 0.16);
          roughVal = Math.floor(214 + detail * 28);

          if (cityImg) {
            // Coastal & temperate river-basin population density clusters
            const coast = Math.max(0, 1 - (elevation - 0.525) / 0.088);
            const latBand = Math.exp(-Math.pow((absLat - 0.34) / 0.26, 2));
            const macroUrban = fbm3(nx + 11.4, ny + 4.9, nz + 8.3, 4, 6.5);
            const microGrid = fbm3(nx + 2.2, ny + 9.6, nz + 5.1, 3, 28.0);
            const highway = Math.pow(
              Math.max(0, 1 - Math.abs(fbm3(nx + 1.8, ny + 3.3, nz + 6.4, 3, 14.0) - 0.5) * 9.5),
              1.6
            );
            const clusterRaw = macroUrban * 0.62 + coast * 0.48 - 0.48;
            if (clusterRaw > 0) {
              const cityVal = Math.min(
                1,
                Math.pow(clusterRaw * 2.2, 1.55) *
                  latBand *
                  (Math.pow(microGrid, 1.55) * 1.45 + highway * 0.42)
              );
              cityR = Math.min(255, Math.round(cityVal * 255));
              cityG = Math.min(255, Math.round(cityVal * 198));
              cityB = Math.min(255, Math.round(cityVal * 108));
            }
          }
        } else {
          const depthT = Math.max(0, (0.525 - elevation) / 0.525);
          const shelf = Math.max(0, 1 - depthT * 7.2);
          let oceanCol = mixRgb([24, 96, 166], c0, Math.min(1, depthT * 1.55));
          oceanCol = mixRgb(oceanCol, [44, 156, 176], shelf * 0.78);
          rgb = oceanCol;
          elev = 0.42;
          roughVal = Math.floor(62 + detail * 26);
        }
      } else if (style === 'ocean' || style === 'temperate') {
        const wx = (fbm3(nx + 1.7, ny + 3.3, nz + 2.1, 3, 2.3) - 0.5) * 0.3;
        const wy = (fbm3(nx + 4.3, ny + 1.5, nz + 0.9, 3, 2.3) - 0.5) * 0.3;
        const wz = (fbm3(nx + 0.8, ny + 2.9, nz + 4.7, 3, 2.3) - 0.5) * 0.3;
        const n1 = fbm3(nx + wx, ny + wy, nz + wz, 5, 2.6);
        const n2 = fbm3(nx + 2.1, ny + 4.3, nz + 1.7, 5, 8.2);
        const ridge = ridged3(nx + 6.0, ny + 2.0, nz + 3.5, 4, 5.0);
        const h = n1 * 0.68 + n2 * 0.22 + ridge * 0.1;
        const iceCap = absLat + (n2 - 0.5) * 0.18;
        const landThresh = style === 'ocean' ? 0.59 : 0.485;
        if (iceCap > 0.795) {
          rgb = mixRgb(c2, [234, 244, 250], 0.78);
          elev = 0.58 + n2 * 0.15;
          roughVal = 128;
        } else if (h > landThresh) {
          const lt = Math.min(1, (h - landThresh) / 0.34);
          rgb = mixRgb(c1, c2, lt * 0.78);
          elev = Math.min(1, 0.52 + lt * 0.36 + ridge * 0.14);
          roughVal = 216;
        } else {
          const dt = Math.min(1, (landThresh - h) / landThresh);
          const shelf = Math.max(0, 1 - dt * 6.5);
          let col = mixRgb([44, 118, 148], c0, dt * 1.35);
          col = mixRgb(col, [78, 178, 192], shelf * 0.68);
          rgb = col;
          elev = 0.42;
          roughVal = 72;
        }
      } else if (style === 'jupiter' || style === 'saturn' || style === 'subneptune') {
        // Multi-step domain-warped turbulent zonal jets, festoons & polar vortex
        const warpA = fbm3(nx + 1.1, ny + 2.3, nz + 0.7, 4, 3.4) - 0.5;
        const warpB = fbm3(nx * 1.9 + warpA * 0.8, ny * 4.8 + warpA * 0.5, nz * 1.9 - warpA * 0.6, 4, 4.2) - 0.5;
        const jetFreq = style === 'jupiter' ? 11.5 : style === 'saturn' ? 9.5 : 7.2;
        const warpedLat = ny + warpA * 0.11 + warpB * 0.048;
        const bandPrimary = Math.sin(warpedLat * Math.PI * jetFreq) * 0.46;
        const bandHarm = Math.sin((warpedLat * 2.15 + warpB * 0.15) * Math.PI * jetFreq) * 0.24;
        const fineRinglets = Math.cos((warpedLat * 4.1 + warpA * 0.25) * Math.PI * jetFreq) * 0.1;
        const band = Math.max(0, Math.min(1, 0.52 + bandPrimary + bandHarm + fineRinglets));

        // Stretched zonal shear eddies & festoons along jet interfaces
        const eddy = fbm3(nx * 2.2 + warpB * 1.4, ny * 6.8 + warpA * 0.9, nz * 2.2 - warpB * 1.1, 5, 4.4);
        const festoon = ridged3(nx * 2.8 + warpA, ny * 8.2, nz * 2.8, 3, 5.5);

        let col = mixRgb(c0, c1, band);
        col = mixRgb(col, c2, eddy * 0.54 + festoon * 0.18);

        if (style === 'jupiter') {
          // Great Red Spot at southern tropical latitude (~22 deg S) evaluated cleanly in 3D tangent offset
          const gLat = -0.37;
          const gLon = 3.85;
          const dLon = Math.atan2(Math.sin(lon - gLon), Math.cos(lon - gLon));
          const dLat = lat - gLat;
          const spotDist = Math.sqrt((dLon / 0.21) ** 2 + (dLat / 0.115) ** 2);
          if (spotDist < 1.0) {
            const ang = Math.atan2(dLat, dLon);
            const spiral = Math.sin(spotDist * 13.0 + ang * 2.0 + eddy * 4.5) * 0.18;
            const rim = Math.max(0, 1 - spotDist);
            const spotStrength = Math.min(1, Math.pow(rim, 1.15) + spiral * rim);
            col = mixRgb(col, [202, 74, 38], spotStrength * 0.92);
          }
          // Subtle pale anticyclonic ovals along southern temperate zone
          const ovalDist = Math.abs(ny + 0.52) * 14.0 + Math.abs(Math.sin(lon * 4.0 + warpA * 3.0)) * 0.8;
          if (ovalDist < 1.1) {
            col = mixRgb(col, [242, 232, 214], (1 - ovalDist / 1.1) * 0.42);
          }
        }

        // Polar darkening & subtle hexagonal/cyclonic polar vortex
        const polarT = Math.pow(absLat, 2.75);
        const polarHex =
          style === 'saturn'
            ? 0.5 + 0.5 * Math.cos(lon * 6.0 + Math.sin(absLat * 14.0) * 0.4)
            : 0.5;
        const polarShade = mixRgb(
          style === 'saturn' ? [56, 68, 84] : [38, 44, 62],
          [82, 92, 108],
          polarHex * 0.25
        );
        col = mixRgb(col, polarShade, polarT * 0.56);

        rgb = col;
        elev = 0.44 + band * 0.1 + eddy * 0.08;
        roughVal = 174;
      } else if (style === 'uranus' || style === 'neptune') {
        const warp = (fbm3(nx + 0.8, ny + 1.9, nz + 3.1, 4, 2.8) - 0.5) * 0.11;
        const band = Math.sin((ny + warp) * Math.PI * 5.2) * 0.5 + 0.5;
        const cirrus = fbm3(nx * 2.2 + warp, ny * 6.4, nz * 2.2, 5, 4.6);
        let col = mixRgb(c0, c1, band * 0.68);
        if (cirrus > 0.62) {
          col = mixRgb(col, c2, Math.min(1, (cirrus - 0.62) * 2.4));
        }
        if (style === 'neptune') {
          const dLon = Math.atan2(Math.sin(lon - 2.26), Math.cos(lon - 2.26));
          const dLat = lat + 0.34;
          const dSpot = Math.sqrt((dLon / 0.18) ** 2 + (dLat / 0.095) ** 2);
          if (dSpot < 1.0) {
            col = mixRgb(col, [16, 32, 102], (1 - dSpot) * 0.82);
          }
        }
        rgb = col;
        elev = 0.46 + cirrus * 0.08;
        roughVal = 158;
      } else if (style === 'venus') {
        const chevron = absLat * 0.55;
        const swirl = fbm3(nx + chevron * 0.35, ny * 2.4, nz - chevron * 0.25, 5, 3.2);
        const wisp = fbm3(nx * 2.0 - swirl * 0.6, ny * 3.8, nz * 2.0 + swirl * 0.5, 4, 6.0);
        const streak = Math.sin((ny + swirl * 0.22) * Math.PI * 8.5) * 0.5 + 0.5;
        rgb = mixRgb(c1, c0, swirl);
        rgb = mixRgb(rgb, c2, (streak * 0.62 + wisp * 0.38) * 0.54);
        elev = 0.44 + swirl * 0.1 + wisp * 0.06;
        roughVal = 170;
      } else if (style === 'lava') {
        const warp = (fbm3(nx + 0.5, ny + 1.2, nz + 2.4, 3, 2.8) - 0.5) * 0.22;
        const crust = fbm3(nx + warp, ny + warp, nz - warp, 5, 3.8);
        const crackNoise = ridged3(nx + 1.9, ny + 3.1, nz + 0.7, 4, 5.4);
        const fissure = Math.max(0, (crackNoise - 0.74) / 0.26);
        const magmaPool = crust < 0.34 ? (0.34 - crust) / 0.34 : 0;
        const heat = Math.min(1, fissure * 0.96 + magmaPool * 0.92);

        const darkBasalt = mixRgb(c0, [28, 18, 20], crust);
        const glowColor = mixRgb(c1, c2, Math.pow(heat, 1.45));
        rgb = mixRgb(darkBasalt, glowColor, heat);
        elev = Math.max(0.05, Math.min(1, 0.72 - heat * 0.42 + crust * 0.24));
        roughVal = Math.floor(236 - heat * 124);

        if (emissiveImg) {
          const eIntensity = Math.pow(heat, 1.28);
          emR = Math.min(255, Math.floor(glowColor[0] * eIntensity * 1.32));
          emG = Math.min(255, Math.floor(glowColor[1] * eIntensity * 1.2));
          emB = Math.min(255, Math.floor(glowColor[2] * eIntensity * 0.84));
        }
      } else if (style === 'ice') {
        const base = fbm3(nx, ny, nz, 5, 3.4);
        const detail = fbm3(nx + 4.1, ny + 2.2, nz + 1.3, 4, 8.8);
        const lineae = ridged3(nx * 1.6 + 1.2, ny * 1.6, nz * 1.6 + 0.8, 4, 5.2);
        const fracture = Math.max(0, (lineae - 0.76) / 0.24);
        let col = mixRgb(c1, c2, base * 0.7 + detail * 0.3);
        col = mixRgb(col, c0, fracture * 0.78);
        rgb = col;
        elev = Math.max(0.1, Math.min(1, 0.56 - fracture * 0.32 + detail * 0.18));
        roughVal = Math.floor(78 + fracture * 108);
      } else {
        // mercury, mars, rocky: 3D spherical ridged multifractals, domain-warped basins & 3D spherical craters
        const wx = (fbm3(nx + 0.9, ny + 1.7, nz + 2.3, 3, 2.9) - 0.5) * 0.18;
        const wy = (fbm3(nx + 2.4, ny + 0.5, nz + 1.8, 3, 2.9) - 0.5) * 0.18;
        const wz = (fbm3(nx + 1.2, ny + 3.1, nz + 0.6, 3, 2.9) - 0.5) * 0.18;
        const base = fbm3(nx + wx, ny + wy, nz + wz, 5, 3.8);
        const fine = fbm3(nx + 5.1, ny + 2.7, nz + 3.9, 5, 11.5);
        const ridge = ridged3(nx + 2.3, ny + 6.1, nz + 1.4, 4, 5.8);
        let h = base * 0.54 + fine * 0.25 + ridge * 0.21;
        let ejectaHighlight = 0;

        for (let ci = 0; ci < craters.length; ci++) {
          const cr = craters[ci];
          const dotP = Math.max(-1, Math.min(1, nx * cr.cx + ny * cr.cy + nz * cr.cz));
          const maxAng = cr.angR * 1.85;
          // Fast chord bound before acos
          if (dotP > 1 - 0.5 * maxAng * maxAng) {
            const angDist = Math.acos(dotP);
            const norm = angDist / cr.angR;
            if (norm < 0.78) {
              h -= (1 - (norm / 0.78) ** 2) * 0.27 * cr.depth;
            } else if (norm < 1.06) {
              const rim = 1 - Math.abs((norm - 0.9) / 0.16);
              h += Math.max(0, rim) * 0.15 * cr.depth;
              ejectaHighlight += Math.max(0, rim) * 0.24;
            } else if (norm < 1.85) {
              const dx = nx - cr.cx;
              const dy = ny - cr.cy;
              const dz = nz - cr.cz;
              const uProj = dx * cr.tx + dy * cr.ty + dz * cr.tz;
              const vProj = dx * cr.bx + dy * cr.by + dz * cr.bz;
              const ang = Math.atan2(vProj, uProj) + cr.raySeed;
              const ray = Math.max(0, Math.sin(ang * 7.0) * 0.5 + 0.5);
              const fade = Math.max(0, 1 - (norm - 1.06) / 0.79);
              ejectaHighlight += ray * fade * 0.15 * cr.depth;
            }
          }
        }

        h = Math.max(0, Math.min(1, h));
        let col = mixRgb(c1, c0, h);
        col = mixRgb(col, c2, Math.min(1, Math.max(0, (h - 0.52) * 1.9) + ejectaHighlight));
        if (style === 'mars' && absLat > 0.855 + (fine - 0.5) * 0.09) {
          col = mixRgb(col, [242, 236, 228], 0.88);
        }
        rgb = col;
        elev = h;
        roughVal = Math.floor(226 - ejectaHighlight * 48);
      }

      albedoImg.data[idx] = Math.round(rgb[0]);
      albedoImg.data[idx + 1] = Math.round(rgb[1]);
      albedoImg.data[idx + 2] = Math.round(rgb[2]);
      albedoImg.data[idx + 3] = 255;

      elevationData[y * width + x] = Math.max(0, Math.min(1, elev));

      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;

      if (emissiveImg) {
        emissiveImg.data[idx] = emR;
        emissiveImg.data[idx + 1] = emG;
        emissiveImg.data[idx + 2] = emB;
        emissiveImg.data[idx + 3] = 255;
      }

      if (cityImg) {
        cityImg.data[idx] = cityR;
        cityImg.data[idx + 1] = cityG;
        cityImg.data[idx + 2] = cityB;
        cityImg.data[idx + 3] = 255;
      }
    }
  }

  // Compute tangent-space Sobel normal map directly from spherical elevation heightfield
  const normalStrength = isGasGiant ? 2.4 : 8.5;
  for (let y = 0; y < height; y++) {
    const yUp = Math.max(0, y - 1);
    const yDn = Math.min(height - 1, y + 1);
    const lat = (0.5 - y / (height - 1)) * Math.PI;
    const invCosLat = 1.0 / Math.max(0.28, Math.cos(lat));

    for (let x = 0; x < width; x++) {
      const xL = (x - 1 + width) % width;
      const xR = (x + 1) % width;

      const tl = elevationData[yUp * width + xL];
      const tc = elevationData[yUp * width + x];
      const tr = elevationData[yUp * width + xR];
      const ml = elevationData[y * width + xL];
      const mr = elevationData[y * width + xR];
      const bl = elevationData[yDn * width + xL];
      const bc = elevationData[yDn * width + x];
      const br = elevationData[yDn * width + xR];

      // Horizontal gradient (+x = +U east), scaled smoothly for equirectangular latitude compression
      const gx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * 0.25 * invCosLat;
      // Vertical gradient (+y in canvas = -V south; therefore dH/dV = top - bottom)
      const gyV = (tl + 2 * tc + tr - (bl + 2 * bc + br)) * 0.25;

      let nx = -gx * normalStrength;
      let ny = -gyV * normalStrength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * width + x) * 4;
      normalImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normalImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normalImg.data[idx + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  normalCtx.putImageData(normalImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.anisotropy = maxAnisotropy;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  normalMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  let emissiveMap: THREE.CanvasTexture | undefined;
  if (emissiveCanvas && emissiveCtx && emissiveImg) {
    emissiveCtx.putImageData(emissiveImg, 0, 0);
    emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.wrapS = THREE.RepeatWrapping;
    emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
    emissiveMap.anisotropy = maxAnisotropy;
  }

  let cityLightsMap: THREE.CanvasTexture | undefined;
  if (cityCanvas && cityCtx && cityImg) {
    cityCtx.putImageData(cityImg, 0, 0);
    cityLightsMap = new THREE.CanvasTexture(cityCanvas);
    cityLightsMap.colorSpace = THREE.SRGBColorSpace;
    cityLightsMap.wrapS = THREE.RepeatWrapping;
    cityLightsMap.wrapT = THREE.ClampToEdgeWrapping;
    cityLightsMap.anisotropy = maxAnisotropy;
  }

  let cloudMap: THREE.CanvasTexture | undefined;
  if (hasClouds) {
    cloudMap = generateCloudTexture(seed + 997, style === 'venus', maxAnisotropy, resolutionScale);
  }

  return {
    albedoMap,
    normalMap,
    roughnessMap,
    emissiveMap,
    cityLightsMap,
    cloudMap,
    elevationData,
    elevationWidth: width,
    elevationHeight: height,
  };
}

function generateCloudTexture(
  seed: number,
  denseSulfur: boolean,
  maxAnisotropy: number,
  resolutionScale = 1
): THREE.CanvasTexture {
  const width = Math.max(192, Math.round(768 * resolutionScale));
  const height = Math.max(96, Math.round(384 * resolutionScale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const { fbm3 } = createSphericalNoise3D(seed);

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const lat = (0.5 - v) * Math.PI;
    const sinLat = Math.sin(lat);
    const cosLat = Math.cos(lat);
    const latBand = 0.86 + 0.14 * Math.cos(lat * 4.5);

    for (let x = 0; x < width; x++) {
      const lon = (x / width) * Math.PI * 2;
      const nx = cosLat * Math.cos(lon);
      const ny = sinLat;
      const nz = cosLat * Math.sin(lon);
      const idx = (y * width + x) * 4;

      // Coriolis zonal shear twist on sphere
      const shearLon = lon + Math.sin(lat * 3.0) * 0.35;
      const sx = cosLat * Math.cos(shearLon);
      const sz = cosLat * Math.sin(shearLon);

      const macro = fbm3(sx, ny, sz, 5, 3.0);
      const wispy = fbm3(nx + macro * 0.45, ny * 1.4 - macro * 0.2, nz - macro * 0.4, 4, 7.6);
      const puff = fbm3(nx * 1.3 - macro * 0.25, ny * 1.3, nz * 1.3 + macro * 0.25, 3, 14.2);
      const swirl = macro * 0.52 + wispy * 0.31 + puff * 0.17;

      let density: number;
      if (denseSulfur) {
        const sT = Math.max(0, Math.min(1, (swirl - 0.33) / 0.25));
        density = 0.24 + sT * sT * (3 - 2 * sT) * 0.74;
      } else {
        const cT = Math.max(0, Math.min(1, (swirl * latBand - 0.45) / 0.14));
        density = Math.pow(cT * cT * (3 - 2 * cT), 0.92) * 0.98;
      }

      img.data[idx] = denseSulfur ? 248 : 255;
      img.data[idx + 1] = denseSulfur ? 228 : 255;
      img.data[idx + 2] = denseSulfur ? 186 : 255;
      img.data[idx + 3] = Math.round(density * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function generateRingTexture(
  config: RingConfig,
  seedKey: string,
  maxAnisotropy: number,
  resolution = 1024
): THREE.CanvasTexture {
  const width = Math.max(256, resolution);
  const height = 8;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const rand = mulberry32(hashString(seedKey + ':ring'));

  const cA = hexToRgb(config.primaryColor);
  const cB = hexToRgb(config.secondaryColor);

  const smoothstep = (e0: number, e1: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-5, e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  for (let x = 0; x < width; x++) {
    const t = x / (width - 1); // 0 = inner edge, 1 = outer edge

    // Multi-frequency fine ringlets & orbital resonance density waves
    const fineRinglets =
      0.52 +
      0.22 * Math.sin(t * 92.0) +
      0.14 * Math.sin(t * 240.0 + 1.1) +
      0.08 * Math.cos(t * 530.0 + 2.4) +
      0.05 * (rand() - 0.5);

    // Physical optical depth regions (C ring -> B ring -> Cassini Division -> A ring -> Encke/Keeler -> F ring)
    let opticalDepth: number;
    if (t < 0.145) {
      // Translucent dusty C ring
      const cFade = smoothstep(0.0, 0.05, t);
      opticalDepth = (0.14 + 0.12 * Math.sin(t * 140.0)) * cFade;
    } else if (t < 0.59) {
      // Dense icy B ring (brightest, thickest optical depth)
      const bIn = smoothstep(0.14, 0.175, t);
      const bOut = 1 - smoothstep(0.575, 0.595, t);
      const bProfile = 0.68 + 0.24 * Math.sin((t - 0.15) * 18.0) + 0.12 * fineRinglets;
      opticalDepth = bProfile * (0.32 + 0.68 * bIn * bOut);
    } else if (t < 0.66) {
      // Sharp Cassini Division (nearly empty gap with faint Huygens ringlet at 0.618)
      const huygens = Math.exp(-Math.pow((t - 0.618) / 0.004, 2)) * 0.22;
      opticalDepth = 0.025 + huygens;
    } else if (t < 0.962) {
      // Outer A ring with crisp Encke gap (0.858) & Keeler gap (0.946)
      const aIn = smoothstep(0.652, 0.672, t);
      const aOut = 1 - smoothstep(0.948, 0.962, t);
      const enckeGap = 1 - 0.92 * Math.exp(-Math.pow((t - 0.858) / 0.0065, 2));
      const keelerGap = 1 - 0.85 * Math.exp(-Math.pow((t - 0.946) / 0.003, 2));
      opticalDepth = (0.46 + 0.24 * fineRinglets) * aIn * aOut * enckeGap * keelerGap;
    } else {
      // Narrow exterior F ring strand near 0.982
      opticalDepth = Math.exp(-Math.pow((t - 0.982) / 0.0055, 2)) * 0.45;
    }

    const alpha = Math.max(0, Math.min(1, opticalDepth));
    const colMix = Math.max(0, Math.min(1, fineRinglets * 0.72 + (t < 0.59 && t > 0.14 ? 0.28 : 0.05)));
    const col = mixRgb(cB, cA, colMix);
    const r = Math.round(col[0]);
    const g = Math.round(col[1]);
    const b = Math.round(col[2]);
    const a = Math.round(alpha * 255);

    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;
      img.data[idx] = r;
      img.data[idx + 1] = g;
      img.data[idx + 2] = b;
      img.data[idx + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function generateEclipticDialTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = size * 0.485;

  ctx.clearRect(0, 0, size, size);

  // Subtle concentric astronomical calibration circles
  const ringFractions = [0.22, 0.4, 0.58, 0.76, 0.92, 1.0];
  ringFractions.forEach((f, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * f, 0, Math.PI * 2);
    ctx.strokeStyle =
      idx === ringFractions.length - 1
        ? 'rgba(148, 163, 184, 0.34)'
        : 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = idx === ringFractions.length - 1 ? 2 : 1;
    ctx.stroke();
  });

  // Radial azimuth degree ticks (every 5 deg, major every 30 deg)
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const isMajor = deg % 30 === 0;
    const isCardinal = deg % 90 === 0;
    const rOuter = maxR;
    const rInner = isCardinal ? maxR * 0.18 : isMajor ? maxR * 0.915 : maxR * 0.965;

    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * rInner, cy + Math.sin(rad) * rInner);
    ctx.lineTo(cx + Math.cos(rad) * rOuter, cy + Math.sin(rad) * rOuter);
    ctx.strokeStyle = isCardinal
      ? 'rgba(245, 158, 11, 0.18)'
      : isMajor
        ? 'rgba(148, 163, 184, 0.28)'
        : 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = isMajor ? 1.5 : 1;
    ctx.stroke();

    if (isMajor) {
      ctx.save();
      const labelR = maxR * 0.875;
      ctx.translate(cx + Math.cos(rad) * labelR, cy + Math.sin(rad) * labelR);
      ctx.rotate(rad + Math.PI / 2);
      ctx.fillStyle = isCardinal
        ? 'rgba(245, 158, 11, 0.55)'
        : 'rgba(148, 163, 184, 0.42)';
      ctx.font = '500 10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${String(deg).padStart(3, '0')}°`, 0, 0);
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function generateRadialGlowTexture(innerHex: string, outerHex: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const cIn = hexToRgb(innerHex);
  const cOut = hexToRgb(outerHex);

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgba(${cIn[0]},${cIn[1]},${cIn[2]},0.95)`);
  grad.addColorStop(0.24, `rgba(${cIn[0]},${cIn[1]},${cIn[2]},0.55)`);
  grad.addColorStop(0.55, `rgba(${cOut[0]},${cOut[1]},${cOut[2]},0.18)`);
  grad.addColorStop(1, `rgba(${cOut[0]},${cOut[1]},${cOut[2]},0.0)`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface DickPlanetTextureBundle {
  shaftAlbedo: THREE.CanvasTexture;
  shaftBump: THREE.CanvasTexture;
  shaftRoughness: THREE.CanvasTexture;
  crownAlbedo: THREE.CanvasTexture;
  crownBump: THREE.CanvasTexture;
  crownRoughness: THREE.CanvasTexture;
}

export interface VaginaMoonTextureBundle {
  outerAlbedo: THREE.CanvasTexture;
  outerBump: THREE.CanvasTexture;
  outerRoughness: THREE.CanvasTexture;
  foldAlbedo: THREE.CanvasTexture;
  foldBump: THREE.CanvasTexture;
  tunnelAlbedo: THREE.CanvasTexture;
  tunnelBump: THREE.CanvasTexture;
  tunnelRoughness: THREE.CanvasTexture;
}

function finalizeCanvasTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  wrapS: THREE.Wrapping = THREE.RepeatWrapping,
  wrapT: THREE.Wrapping = THREE.ClampToEdgeWrapping
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeCanvas(size: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  img: ImageData;
} {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  return { canvas, ctx, img };
}

/**
 * Generates high-detail 1024x1024 UV-tailored PBR textures for Dick Planet:
 * - Shaft/Lobes: warm mineral-flesh/terracotta gradients, micro-pores, longitudinal striations,
 *   and meandering raised subsurface veins in albedo, bump, and roughness.
 * - Crown/Collar: flushed rose-sandstone gradient with fine satin pore relief.
 */
export function generateDickPlanetTextures(maxAnisotropy: number): DickPlanetTextureBundle {
  const size = 512;
  const { fbm, rand } = createPeriodicNoise(hashString('dick-planet-pbr-v2'), 96, 96);

  // Precompute deterministic meandering subsurface veins wrapping seamlessly around u in [0, 1)
  const veins: {
    uBase: number;
    vStart: number;
    vEnd: number;
    freq: number;
    amp: number;
    phase: number;
    width: number;
    branchSign: number;
  }[] = [];
  for (let i = 0; i < 9; i++) {
    veins.push({
      uBase: i / 9 + (rand() - 0.5) * 0.06,
      vStart: 0.08 + rand() * 0.16,
      vEnd: 0.78 + rand() * 0.18,
      freq: 2.0 + rand() * 3.0,
      amp: 0.024 + rand() * 0.025,
      phase: rand() * Math.PI * 2,
      width: 0.0085 + rand() * 0.006,
      branchSign: i % 2 === 0 ? 1 : -1,
    });
  }

  const shaftA = makeCanvas(size);
  const shaftB = makeCanvas(size);
  const shaftR = makeCanvas(size);
  const crownA = makeCanvas(size);
  const crownB = makeCanvas(size);
  const crownR = makeCanvas(size);

  const sAd = shaftA.img.data;
  const sBd = shaftB.img.data;
  const sRd = shaftR.img.data;
  const cAd = crownA.img.data;
  const cBd = crownB.img.data;
  const cRd = crownR.img.data;

  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    // Smooth shaft vertical warmth gradient
    const baseShade = Math.max(0, 1 - v / 0.22);
    const upperWarmth = Math.max(0, (v - 0.68) / 0.32);

    // Crown gradient: deep flushed corona ridge at bottom v, smooth warm blush toward apex
    const coronaEdge = Math.max(0, 1 - Math.abs(v - 0.14) / 0.16);
    const apexHighlight = Math.max(0, (v - 0.65) / 0.35);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      // 1. Shaft & Lobes (periodic in u)
      const macro = fbm(u, v, 4, 8, 6);
      const micro = fbm(u + 0.31, v + 0.17, 3, 48, 36);
      const striation = Math.sin(u * Math.PI * 44 + macro * 3.2) * 0.5 + 0.5;
      const pore = Math.pow(micro, 2.2);

      // Meandering raised vein relief
      let veinRidge = 0;
      for (let k = 0; k < veins.length; k++) {
        const vn = veins[k];
        if (v < vn.vStart || v > vn.vEnd) continue;
        const vNorm = (v - vn.vStart) / (vn.vEnd - vn.vStart);
        const envelope = Math.sin(vNorm * Math.PI);
        const uCenter =
          vn.uBase +
          Math.sin(v * Math.PI * vn.freq + vn.phase) * vn.amp +
          Math.cos(v * Math.PI * vn.freq * 2.1 + vn.phase * 0.7) * (vn.amp * 0.38);
        let du = Math.abs(u - uCenter);
        du = Math.min(du, 1 - du);
        const dMain = Math.max(0, 1 - du / vn.width);
        let intensity = dMain * dMain * envelope;

        // Subtle secondary fork on upper half
        if (vNorm > 0.42) {
          const forkOff = (vNorm - 0.42) * 0.065 * vn.branchSign;
          let duFork = Math.abs(u - (uCenter + forkOff));
          duFork = Math.min(duFork, 1 - duFork);
          const dFork = Math.max(0, 1 - duFork / (vn.width * 0.72));
          intensity = Math.max(intensity, dFork * dFork * envelope * 0.78);
        }
        if (intensity > veinRidge) veinRidge = intensity;
      }

      // Warm terracotta/mineral-flesh palette blend
      let r = 186 + (macro - 0.5) * 26 + striation * 8 - baseShade * 24 + upperWarmth * 16;
      let g = 132 + (macro - 0.5) * 20 + striation * 5 - baseShade * 22 + upperWarmth * 6;
      let b = 114 + (macro - 0.5) * 16 - baseShade * 18 + upperWarmth * 8;

      // Subtle darker plum-rose vein coloration + micro-pore freckling
      r = r * (1 - veinRidge * 0.24) + 128 * (veinRidge * 0.24) - pore * 14;
      g = g * (1 - veinRidge * 0.34) + 74 * (veinRidge * 0.34) - pore * 12;
      b = b * (1 - veinRidge * 0.22) + 86 * (veinRidge * 0.22) - pore * 10;

      sAd[idx] = Math.max(0, Math.min(255, r));
      sAd[idx + 1] = Math.max(0, Math.min(255, g));
      sAd[idx + 2] = Math.max(0, Math.min(255, b));
      sAd[idx + 3] = 255;

      const sBump = Math.max(
        0,
        Math.min(255, 118 + macro * 26 + striation * 12 - pore * 24 + veinRidge * 52)
      );
      sBd[idx] = sBump;
      sBd[idx + 1] = sBump;
      sBd[idx + 2] = sBump;
      sBd[idx + 3] = 255;

      const sRough = Math.max(
        60,
        Math.min(245, 178 + (0.5 - macro) * 32 + pore * 28 - veinRidge * 44 - upperWarmth * 24)
      );
      sRd[idx] = sRough;
      sRd[idx + 1] = sRough;
      sRd[idx + 2] = sRough;
      sRd[idx + 3] = 255;

      // 2. Crown / Collar Satin Textures
      const cMacro = fbm(u + 0.55, v + 0.42, 4, 10, 8);
      const cFine = fbm(u + 0.14, v + 0.78, 3, 56, 48);
      const cSwirl = Math.sin(u * Math.PI * 24 + cMacro * 2.4) * 0.5 + 0.5;

      const cr = 198 + (cMacro - 0.5) * 20 - coronaEdge * 22 + apexHighlight * 18;
      const cg = 118 + (cMacro - 0.5) * 16 - coronaEdge * 26 + apexHighlight * 18;
      const cb = 116 + (cMacro - 0.5) * 14 - coronaEdge * 14 + apexHighlight * 14;

      cAd[idx] = Math.max(0, Math.min(255, cr + (cFine - 0.5) * 10));
      cAd[idx + 1] = Math.max(0, Math.min(255, cg + (cFine - 0.5) * 8));
      cAd[idx + 2] = Math.max(0, Math.min(255, cb + (cFine - 0.5) * 8));
      cAd[idx + 3] = 255;

      const cBump = Math.max(0, Math.min(255, 126 + (cMacro - 0.5) * 22 + (cFine - 0.5) * 16 + cSwirl * 8));
      cBd[idx] = cBump;
      cBd[idx + 1] = cBump;
      cBd[idx + 2] = cBump;
      cBd[idx + 3] = 255;

      const cRough = Math.max(55, Math.min(185, 114 + (cFine - 0.5) * 28 - apexHighlight * 22 + coronaEdge * 16));
      cRd[idx] = cRough;
      cRd[idx + 1] = cRough;
      cRd[idx + 2] = cRough;
      cRd[idx + 3] = 255;
    }
  }

  shaftA.ctx.putImageData(shaftA.img, 0, 0);
  shaftB.ctx.putImageData(shaftB.img, 0, 0);
  shaftR.ctx.putImageData(shaftR.img, 0, 0);
  crownA.ctx.putImageData(crownA.img, 0, 0);
  crownB.ctx.putImageData(crownB.img, 0, 0);
  crownR.ctx.putImageData(crownR.img, 0, 0);

  return {
    shaftAlbedo: finalizeCanvasTexture(shaftA.canvas, true, maxAnisotropy),
    shaftBump: finalizeCanvasTexture(shaftB.canvas, false, maxAnisotropy),
    shaftRoughness: finalizeCanvasTexture(shaftR.canvas, false, maxAnisotropy),
    crownAlbedo: finalizeCanvasTexture(crownA.canvas, true, maxAnisotropy),
    crownBump: finalizeCanvasTexture(crownB.canvas, false, maxAnisotropy),
    crownRoughness: finalizeCanvasTexture(crownR.canvas, false, maxAnisotropy),
  };
}

/**
 * Generates high-detail 1024x1024 UV-tailored PBR textures for Vagina Moon:
 * - Outer Canister/Shell: soft-touch rose-quartz/alabaster matte stipple with warm collar blush.
 * - Fold Arches/Hood/Pearl: layered warm coral-rose gradients with fine natural crease relief.
 * - Inner Hollow Tunnel: tactile concentric + spiral ribbing rings in albedo, bump, and wet-satin roughness.
 */
export function generateVaginaMoonTextures(
  maxAnisotropy: number,
  size = 512
): VaginaMoonTextureBundle {
  const { fbm } = createPeriodicNoise(hashString('vagina-moon-pbr-v2'), 96, 96);

  const outerA = makeCanvas(size);
  const outerB = makeCanvas(size);
  const outerR = makeCanvas(size);
  const foldA = makeCanvas(size);
  const foldB = makeCanvas(size);
  const tunnelA = makeCanvas(size);
  const tunnelB = makeCanvas(size);
  const tunnelR = makeCanvas(size);

  const oAd = outerA.img.data;
  const oBd = outerB.img.data;
  const oRd = outerR.img.data;
  const fAd = foldA.img.data;
  const fBd = foldB.img.data;
  const tAd = tunnelA.img.data;
  const tBd = tunnelB.img.data;
  const tRd = tunnelR.img.data;

  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    const collarWarmth = Math.max(0, (v - 0.62) / 0.38);
    const baseCool = Math.max(0, 1 - v / 0.3);

    // Depth gradient inside tunnel (v=0 is entrance collar, v=1 is deep apex)
    const tunnelDepth = Math.min(1, v * 1.15);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      const macro = fbm(u, v, 4, 8, 8);
      const fine = fbm(u + 0.43, v + 0.29, 3, 56, 56);

      // 1. Outer Soft-Touch Shell
      const seamGroove =
        Math.exp(-Math.pow((v - 0.34) / 0.015, 2)) +
        Math.exp(-Math.pow((v - 0.58) / 0.015, 2)) +
        Math.exp(-Math.pow((v - 0.78) / 0.015, 2));

      const oR = 212 + (macro - 0.5) * 14 + collarWarmth * 18 - baseCool * 14 - seamGroove * 14;
      const oG = 166 + (macro - 0.5) * 12 + collarWarmth * 4 - baseCool * 12 - seamGroove * 16;
      const oB = 176 + (macro - 0.5) * 12 + collarWarmth * 2 - baseCool * 8 - seamGroove * 14;

      oAd[idx] = Math.max(0, Math.min(255, oR + (fine - 0.5) * 8));
      oAd[idx + 1] = Math.max(0, Math.min(255, oG + (fine - 0.5) * 7));
      oAd[idx + 2] = Math.max(0, Math.min(255, oB + (fine - 0.5) * 7));
      oAd[idx + 3] = 255;

      const oBump = Math.max(0, Math.min(255, 130 + (fine - 0.5) * 26 - seamGroove * 34));
      oBd[idx] = oBump;
      oBd[idx + 1] = oBump;
      oBd[idx + 2] = oBump;
      oBd[idx + 3] = 255;

      const oRough = Math.max(95, Math.min(235, 186 + (fine - 0.5) * 22 - collarWarmth * 28 + seamGroove * 18));
      oRd[idx] = oRough;
      oRd[idx + 1] = oRough;
      oRd[idx + 2] = oRough;
      oRd[idx + 3] = 255;

      // 2. Sculpted Fold Arches / Hood / Pearl
      const foldCrease = Math.sin(u * Math.PI * 18 + macro * 2.2) * 0.5 + 0.5;
      const foldRipple = Math.sin(v * Math.PI * 26 + fine * 1.8) * 0.5 + 0.5;
      const fR = 208 + (macro - 0.5) * 24 + (foldCrease - 0.5) * 16;
      const fG = 102 + (macro - 0.5) * 18 + (foldCrease - 0.5) * 14;
      const fB = 122 + (macro - 0.5) * 16 + (foldCrease - 0.5) * 12;

      fAd[idx] = Math.max(0, Math.min(255, fR));
      fAd[idx + 1] = Math.max(0, Math.min(255, fG));
      fAd[idx + 2] = Math.max(0, Math.min(255, fB));
      fAd[idx + 3] = 255;

      const fBump = Math.max(0, Math.min(255, 122 + foldCrease * 24 + foldRipple * 18 + (fine - 0.5) * 14));
      fBd[idx] = fBump;
      fBd[idx + 1] = fBump;
      fBd[idx + 2] = fBump;
      fBd[idx + 3] = 255;

      // 3. Inner Tactile Ribbed Cavity Tunnel
      const spiralPhase = Math.sin(u * Math.PI * 6) * 1.2 + Math.cos(u * Math.PI * 14) * 0.45;
      const ringWave = Math.pow(0.5 + 0.5 * Math.sin(v * 58 + spiralPhase), 1.65);
      const beadWave = 0.5 + 0.5 * Math.sin(u * Math.PI * 28 + v * 12);
      const ribRelief = ringWave * 0.78 + beadWave * ringWave * 0.22;

      const tR = 148 - tunnelDepth * 76 + ribRelief * 44;
      const tG = 48 - tunnelDepth * 30 + ribRelief * 20;
      const tB = 68 - tunnelDepth * 36 + ribRelief * 22;

      tAd[idx] = Math.max(0, Math.min(255, tR + (fine - 0.5) * 8));
      tAd[idx + 1] = Math.max(0, Math.min(255, tG + (fine - 0.5) * 6));
      tAd[idx + 2] = Math.max(0, Math.min(255, tB + (fine - 0.5) * 6));
      tAd[idx + 3] = 255;

      const tBump = Math.max(0, Math.min(255, 84 + ribRelief * 150));
      tBd[idx] = tBump;
      tBd[idx + 1] = tBump;
      tBd[idx + 2] = tBump;
      tBd[idx + 3] = 255;

      const tRough = Math.max(42, Math.min(130, 88 - ribRelief * 34 + tunnelDepth * 14));
      tRd[idx] = tRough;
      tRd[idx + 1] = tRough;
      tRd[idx + 2] = tRough;
      tRd[idx + 3] = 255;
    }
  }

  outerA.ctx.putImageData(outerA.img, 0, 0);
  outerB.ctx.putImageData(outerB.img, 0, 0);
  outerR.ctx.putImageData(outerR.img, 0, 0);
  foldA.ctx.putImageData(foldA.img, 0, 0);
  foldB.ctx.putImageData(foldB.img, 0, 0);
  tunnelA.ctx.putImageData(tunnelA.img, 0, 0);
  tunnelB.ctx.putImageData(tunnelB.img, 0, 0);
  tunnelR.ctx.putImageData(tunnelR.img, 0, 0);

  return {
    outerAlbedo: finalizeCanvasTexture(outerA.canvas, true, maxAnisotropy),
    outerBump: finalizeCanvasTexture(outerB.canvas, false, maxAnisotropy),
    outerRoughness: finalizeCanvasTexture(outerR.canvas, false, maxAnisotropy),
    foldAlbedo: finalizeCanvasTexture(foldA.canvas, true, maxAnisotropy),
    foldBump: finalizeCanvasTexture(foldB.canvas, false, maxAnisotropy),
    tunnelAlbedo: finalizeCanvasTexture(tunnelA.canvas, true, maxAnisotropy),
    tunnelBump: finalizeCanvasTexture(tunnelB.canvas, false, maxAnisotropy),
    tunnelRoughness: finalizeCanvasTexture(tunnelR.canvas, false, maxAnisotropy),
  };
}

