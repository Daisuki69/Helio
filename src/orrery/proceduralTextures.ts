import * as THREE from 'three';
import type { RingConfig, SurfaceStyle } from '../data/systems';
import { hashString, hexToRgb, mixRgb, mulberry32 } from './shared';

// Tileable 2D periodic value noise for seamless spherical mapping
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

export interface PlanetTextureBundle {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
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
  const { fbm, rand } = createPeriodicNoise(seed, 96, 48);

  const c0 = hexToRgb(palette[0]);
  const c1 = hexToRgb(palette[1]);
  const c2 = hexToRgb(palette[2]);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const albedoCtx = albedoCanvas.getContext('2d')!;
  const albedoImg = albedoCtx.createImageData(width, height);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bumpCtx = bumpCanvas.getContext('2d')!;
  const bumpImg = bumpCtx.createImageData(width, height);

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

  // Pre-generate craters with bright ejecta halos for rocky bodies
  const craters: { u: number; v: number; r: number; depth: number; raySeed: number }[] = [];
  if (style === 'mercury' || style === 'mars' || style === 'rocky') {
    const count = style === 'mercury' ? 48 : 28;
    for (let i = 0; i < count; i++) {
      craters.push({
        u: rand(),
        v: 0.08 + rand() * 0.84,
        r: 0.011 + rand() * 0.044,
        depth: 0.45 + rand() * 0.55,
        raySeed: rand() * Math.PI * 2,
      });
    }
  }

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const lat = (v - 0.5) * Math.PI;
    const absLat = Math.abs(lat) / (Math.PI * 0.5);

    for (let x = 0; x < width; x++) {
      const u = x / width;
      const idx = (y * width + x) * 4;

      let rgb: [number, number, number] = c0;
      let bumpVal = 128;
      let roughVal = 200;
      let emR = 0;
      let emG = 0;
      let emB = 0;

      if (style === 'earth') {
        const warpU = (fbm(u + 0.13, v + 0.27, 3, 6, 3) - 0.5) * 0.09;
        const warpV = (fbm(u + 0.61, v + 0.41, 3, 6, 3) - 0.5) * 0.07;
        const continent = fbm(u + warpU, v + warpV, 5, 7, 4);
        const detail = fbm(u + 0.37, v + 0.11, 5, 22, 11);
        const ridge = Math.pow(1 - Math.abs(fbm(u + 0.71, v + 0.19, 4, 18, 9) - 0.5) * 2, 2.2);
        const elevation = continent * 0.72 + detail * 0.22 + ridge * 0.08;
        const iceMask = absLat + (detail - 0.5) * 0.16;

        if (iceMask > 0.85) {
          const glacialShade = 0.88 + detail * 0.12;
          rgb = [228 * glacialShade, 238 * glacialShade, 248 * glacialShade];
          bumpVal = Math.floor(150 + detail * 42);
          roughVal = 135;
        } else if (elevation > 0.525) {
          const landT = Math.min(1, (elevation - 0.525) / 0.32);
          const arid = Math.max(0, 1 - Math.abs(absLat - 0.27) * 3.2) * detail;
          let landColor = mixRgb(c1, [98, 134, 68], landT * 0.65);
          landColor = mixRgb(landColor, c2, Math.min(1, arid * 1.25));
          // Mountain ridge rock & alpine snow peaks
          if (elevation > 0.69) {
            const peakT = Math.min(1, (elevation - 0.69) / 0.14);
            landColor = mixRgb(landColor, [146, 138, 132], peakT * 0.85);
            if (elevation > 0.78) {
              landColor = mixRgb(landColor, [236, 240, 244], (elevation - 0.78) * 4.5);
            }
          }
          rgb = landColor;
          bumpVal = Math.min(255, Math.floor(136 + landT * 96 + ridge * 32));
          roughVal = Math.floor(215 + detail * 25);
        } else {
          // Ocean bathymetry + turquoise coastal continental shelf
          const depthT = Math.max(0, (0.525 - elevation) / 0.525);
          const shelf = Math.max(0, 1 - depthT * 7.2);
          let oceanCol = mixRgb([26, 98, 168], c0, Math.min(1, depthT * 1.55));
          oceanCol = mixRgb(oceanCol, [46, 158, 178], shelf * 0.78);
          rgb = oceanCol;
          bumpVal = 108;
          roughVal = Math.floor(68 + detail * 28);
        }
      } else if (style === 'ocean' || style === 'temperate') {
        const warp = (fbm(u + 0.17, v + 0.33, 3, 6, 3) - 0.5) * 0.08;
        const n1 = fbm(u + warp, v, 5, 7, 4);
        const n2 = fbm(u + 0.21, v + 0.43, 5, 20, 10);
        const ridge = Math.pow(1 - Math.abs(fbm(u + 0.6, v + 0.2, 4, 16, 8) - 0.5) * 2, 2.0);
        const h = n1 * 0.7 + n2 * 0.24 + ridge * 0.06;
        const iceCap = absLat + (n2 - 0.5) * 0.18;
        const landThresh = style === 'ocean' ? 0.59 : 0.48;
        if (iceCap > 0.79) {
          rgb = mixRgb(c2, [234, 244, 250], 0.78);
          bumpVal = Math.floor(148 + n2 * 38);
          roughVal = 130;
        } else if (h > landThresh) {
          const lt = Math.min(1, (h - landThresh) / 0.34);
          rgb = mixRgb(c1, c2, lt * 0.78);
          bumpVal = Math.min(255, Math.floor(138 + lt * 100 + ridge * 24));
          roughVal = 218;
        } else {
          const dt = Math.min(1, (landThresh - h) / landThresh);
          const shelf = Math.max(0, 1 - dt * 6.5);
          let col = mixRgb([44, 118, 148], c0, dt * 1.35);
          col = mixRgb(col, [78, 178, 192], shelf * 0.68);
          rgb = col;
          bumpVal = 110;
          roughVal = 76;
        }
      } else if (style === 'jupiter' || style === 'saturn' || style === 'subneptune') {
        const warp = (fbm(u, v, 4, 10, 5) - 0.5) * 0.095;
        const swirlShear = (fbm(u * 2.2 + warp, v * 3.0, 4, 16, 8) - 0.5) * 0.032;
        const bandFreq = style === 'jupiter' ? 15 : style === 'saturn' ? 12 : 9;
        const band =
          Math.sin((v + warp + swirlShear) * Math.PI * bandFreq) * 0.48 +
          Math.sin((v + warp * 1.5) * Math.PI * (bandFreq * 2.2)) * 0.24 +
          Math.cos((v + swirlShear * 2.0) * Math.PI * (bandFreq * 3.5)) * 0.08 +
          0.5;
        const eddy = fbm(u * 1.9 + warp * 3.5, v * 2.4, 5, 24, 12);
        let col = mixRgb(c0, c1, Math.max(0, Math.min(1, band)));
        col = mixRgb(col, c2, eddy * 0.58);

        if (style === 'jupiter') {
          const du = Math.min(Math.abs(u - 0.62), 1 - Math.abs(u - 0.62));
          const dv = v - 0.62;
          const spotDist = Math.sqrt((du / 0.065) ** 2 + (dv / 0.036) ** 2);
          if (spotDist < 1.0) {
            const ringSwirl = Math.sin(spotDist * 14.0 + eddy * 4.0) * 0.15;
            const swirl = Math.pow(1 - spotDist, 1.35) + ringSwirl * (1 - spotDist);
            col = mixRgb(col, [204, 78, 42], Math.max(0, Math.min(1, swirl * 0.9)));
          }
        }
        col = mixRgb(col, [42, 48, 64], Math.pow(absLat, 3.0) * 0.48);
        rgb = col;
        bumpVal = Math.floor(114 + band * 26 + eddy * 22);
        roughVal = 178;
      } else if (style === 'uranus' || style === 'neptune') {
        const warp = (fbm(u, v, 4, 8, 4) - 0.5) * 0.055;
        const band = Math.sin((v + warp) * Math.PI * 8) * 0.5 + 0.5;
        const cirrus = fbm(u * 2.4, v * 3.4, 5, 20, 10);
        let col = mixRgb(c0, c1, band * 0.68);
        if (cirrus > 0.64) {
          col = mixRgb(col, c2, Math.min(1, (cirrus - 0.64) * 2.4));
        }
        if (style === 'neptune') {
          const du = Math.min(Math.abs(u - 0.36), 1 - Math.abs(u - 0.36));
          const dv = v - 0.58;
          const dSpot = Math.sqrt((du / 0.055) ** 2 + (dv / 0.032) ** 2);
          if (dSpot < 1.0) {
            col = mixRgb(col, [16, 30, 96], (1 - dSpot) * 0.78);
          }
        }
        rgb = col;
        bumpVal = Math.floor(120 + cirrus * 18);
        roughVal = 160;
      } else if (style === 'venus') {
        const chevron = Math.abs(v - 0.5) * 0.6;
        const swirl = fbm(u + chevron, v, 5, 10, 5);
        const wisp = fbm(u * 2.2 - chevron, v * 1.5, 4, 20, 10);
        const streak = Math.sin((v + swirl * 0.2) * Math.PI * 11) * 0.5 + 0.5;
        rgb = mixRgb(c1, c0, swirl);
        rgb = mixRgb(rgb, c2, (streak * 0.65 + wisp * 0.35) * 0.52);
        bumpVal = Math.floor(118 + swirl * 26 + wisp * 12);
        roughVal = 172;
      } else if (style === 'lava') {
        const warp = (fbm(u, v, 3, 8, 4) - 0.5) * 0.06;
        const crust = fbm(u + warp, v, 5, 12, 6);
        const crackNoise = Math.abs(fbm(u + 0.19, v + 0.31, 5, 20, 10) - 0.5) * 2.0;
        const fissure = Math.max(0, 1 - crackNoise / 0.16);
        const magmaPool = crust < 0.34 ? (0.34 - crust) / 0.34 : 0;
        const heat = Math.min(1, fissure * 0.96 + magmaPool * 0.92);

        const darkBasalt = mixRgb(c0, [30, 20, 22], crust);
        const glowColor = mixRgb(c1, c2, Math.pow(heat, 1.45));
        rgb = mixRgb(darkBasalt, glowColor, heat);
        bumpVal = Math.floor(178 - heat * 98 + crust * 58);
        roughVal = Math.floor(238 - heat * 125);

        if (emissiveImg) {
          const eIntensity = Math.pow(heat, 1.32);
          emR = Math.min(255, Math.floor(glowColor[0] * eIntensity * 1.28));
          emG = Math.min(255, Math.floor(glowColor[1] * eIntensity * 1.18));
          emB = Math.min(255, Math.floor(glowColor[2] * eIntensity * 0.82));
        }
      } else if (style === 'ice') {
        const base = fbm(u, v, 5, 10, 5);
        const detail = fbm(u + 0.4, v + 0.2, 4, 24, 12);
        const lineae = Math.abs(fbm(u * 1.8 + 0.12, v * 1.8, 5, 20, 10) - 0.5) * 2.0;
        const fracture = Math.max(0, 1 - lineae / 0.13);
        let col = mixRgb(c1, c2, base * 0.72 + detail * 0.28);
        col = mixRgb(col, c0, fracture * 0.76);
        rgb = col;
        bumpVal = Math.floor(148 - fracture * 74 + detail * 42);
        roughVal = Math.floor(82 + fracture * 105);
      } else {
        // mercury, mars, rocky: domain-warped ridges, micro-regolith & crater ray ejecta
        const warp = (fbm(u + 0.09, v + 0.17, 3, 8, 4) - 0.5) * 0.05;
        const base = fbm(u + warp, v, 5, 12, 6);
        const fine = fbm(u + 0.51, v + 0.27, 5, 32, 16);
        const ridge = Math.pow(1 - Math.abs(fbm(u + 0.23, v + 0.61, 4, 18, 9) - 0.5) * 2, 2.3);
        let h = base * 0.58 + fine * 0.27 + ridge * 0.15;
        let ejectaHighlight = 0;

        for (let ci = 0; ci < craters.length; ci++) {
          const cr = craters[ci];
          let du = Math.abs(u - cr.u);
          if (du > 0.5) du = 1 - du;
          const dv = v - cr.v;
          const d = Math.sqrt(du * du + dv * dv * 0.55);
          if (d < cr.r * 1.85) {
            const norm = d / cr.r;
            if (norm < 0.78) {
              h -= (1 - (norm / 0.78) ** 2) * 0.26 * cr.depth;
            } else if (norm < 1.05) {
              const rim = 1 - Math.abs((norm - 0.89) / 0.16);
              h += Math.max(0, rim) * 0.14 * cr.depth;
              ejectaHighlight += Math.max(0, rim) * 0.22;
            } else {
              const ang = Math.atan2(dv, du) + cr.raySeed;
              const ray = Math.max(0, Math.sin(ang * 7.0) * 0.5 + 0.5);
              const fade = Math.max(0, 1 - (norm - 1.05) / 0.8);
              ejectaHighlight += ray * fade * 0.14 * cr.depth;
            }
          }
        }

        h = Math.max(0, Math.min(1, h));
        let col = mixRgb(c1, c0, h);
        col = mixRgb(col, c2, Math.min(1, Math.max(0, (h - 0.54) * 1.85) + ejectaHighlight));
        if (style === 'mars' && absLat > 0.85 + (fine - 0.5) * 0.09) {
          col = mixRgb(col, [240, 234, 226], 0.88);
        }
        rgb = col;
        bumpVal = Math.min(255, Math.floor(h * 240 + ridge * 24));
        roughVal = Math.floor(225 - ejectaHighlight * 45);
      }

      albedoImg.data[idx] = Math.round(rgb[0]);
      albedoImg.data[idx + 1] = Math.round(rgb[1]);
      albedoImg.data[idx + 2] = Math.round(rgb[2]);
      albedoImg.data[idx + 3] = 255;

      bumpImg.data[idx] = bumpVal;
      bumpImg.data[idx + 1] = bumpVal;
      bumpImg.data[idx + 2] = bumpVal;
      bumpImg.data[idx + 3] = 255;
      elevationData[y * width + x] = bumpVal / 255;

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
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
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

  let cloudMap: THREE.CanvasTexture | undefined;
  if (hasClouds) {
    cloudMap = generateCloudTexture(seed + 997, style === 'venus', maxAnisotropy);
  }

  return {
    albedoMap,
    bumpMap,
    roughnessMap,
    emissiveMap,
    cloudMap,
    elevationData,
    elevationWidth: width,
    elevationHeight: height,
  };
}

function generateCloudTexture(
  seed: number,
  denseSulfur: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const width = 768;
  const height = 384;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const { fbm } = createPeriodicNoise(seed, 96, 48);

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const latBand = 0.86 + 0.14 * Math.cos((v - 0.5) * Math.PI * 5);
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const idx = (y * width + x) * 4;
      const macro = fbm(u + Math.sin(v * Math.PI * 4) * 0.05, v, 5, 9, 4);
      const wispy = fbm(u * 2.2 + macro * 0.14, v * 1.5, 4, 22, 11);
      const puff = fbm(u * 3.8 - macro * 0.08, v * 2.6, 3, 38, 19);
      const swirl = macro * 0.54 + wispy * 0.3 + puff * 0.16;

      let density: number;
      if (denseSulfur) {
        const sT = Math.max(0, Math.min(1, (swirl - 0.34) / 0.24));
        density = 0.22 + sT * sT * (3 - 2 * sT) * 0.76;
      } else {
        const cT = Math.max(0, Math.min(1, (swirl * latBand - 0.452) / 0.138));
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
  maxAnisotropy: number
): THREE.CanvasTexture {
  const width = 256;
  const height = 8;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(hashString(seedKey + ':ring'));

  const cA = hexToRgb(config.primaryColor);
  const cB = hexToRgb(config.secondaryColor);

  for (let x = 0; x < width; x++) {
    const t = x / (width - 1); // 0 = inner edge, 1 = outer edge
    // Fine harmonic ringlets + Cassini/Encke gaps
    const wave =
      0.5 +
      0.26 * Math.sin(t * 78.0) +
      0.16 * Math.sin(t * 195.0 + 1.2) +
      0.08 * (rand() - 0.5);

    // Smooth edge fade
    const edgeFade = Math.min(1, t / 0.07) * Math.min(1, (1 - t) / 0.08);
    // Cassini Division gap around 0.62 - 0.69
    const cassiniGap = t > 0.61 && t < 0.685 ? 0.08 : 1.0;
    // Encke gap near 0.87
    const enckeGap = t > 0.86 && t < 0.878 ? 0.2 : 1.0;

    const alpha = Math.max(0, Math.min(1, wave * edgeFade * cassiniGap * enckeGap));
    const col = mixRgb(cB, cA, Math.max(0, Math.min(1, wave * 1.15)));

    ctx.fillStyle = `rgba(${Math.round(col[0])},${Math.round(col[1])},${Math.round(col[2])},${alpha.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, height);
  }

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

