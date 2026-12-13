import { hashString, hexToRgb, mulberry32 } from './shared';
import type { SurfaceStyle } from '../data/systems';

export interface TerrainBakeRequest {
  planetId: string;
  surfaceStyle: SurfaceStyle;
  palette: [string, string, string];
  size?: number;
}

export interface TerrainBakeBuffers {
  planetId: string;
  size: number;
  albedo: Uint8Array;
  normal: Uint8Array;
  roughness: Uint8Array;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function createTileableNoise(seed: number, gridSize = 48) {
  const rand = mulberry32(seed);
  const grid = new Float32Array(gridSize * gridSize);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();

  const sample = (u: number, v: number, freq: number): number => {
    const x = (((u * freq) % freq) + freq) % freq;
    const y = (((v * freq) % freq) + freq) % freq;
    const ix0 = Math.floor(x) % gridSize;
    const iy0 = Math.floor(y) % gridSize;
    const ix1 = (ix0 + 1) % Math.min(freq, gridSize);
    const iy1 = (iy0 + 1) % Math.min(freq, gridSize);
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = grid[iy0 * gridSize + ix0];
    const n10 = grid[iy0 * gridSize + ix1];
    const n01 = grid[iy1 * gridSize + ix0];
    const n11 = grid[iy1 * gridSize + ix1];
    return (n00 + (n10 - n00) * sx) * (1 - sy) + (n01 + (n11 - n01) * sx) * sy;
  };

  const fbm = (u: number, v: number, octaves = 5, baseFreq = 4): number => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let f = baseFreq;
    for (let o = 0; o < octaves; o++) {
      sum += sample(u, v, f) * amp;
      norm += amp;
      amp *= 0.5;
      f = Math.min(gridSize, f * 2);
    }
    return sum / norm;
  };

  return { fbm, sample, rand };
}

export function bakePlanetTerrainBuffers(
  req: TerrainBakeRequest
): TerrainBakeBuffers {
  const size = req.size ?? 256;
  const seed = hashString(req.planetId + ':ground-v2');
  const { fbm, sample, rand } = createTileableNoise(seed, 48);

  const albedo = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);
  const heightField = new Float32Array(size * size);

  const isLush = req.surfaceStyle === 'earth' || req.surfaceStyle === 'temperate';
  const isIce = req.surfaceStyle === 'ice';
  const isLava = req.surfaceStyle === 'lava';

  const cBase = hexToRgb(isLush ? '#3c673f' : req.palette[0]);
  const cShadow = hexToRgb(isLush ? '#24452b' : req.palette[1]);
  const cHigh = hexToRgb(isLush ? '#8f8c67' : req.palette[2]);

  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const pIdx = py * size + px;
      const idx = pIdx * 4;

      const wx = fbm(u + 0.13, v + 0.29, 3, 4) * 0.14;
      const wy = fbm(u + 0.61, v + 0.07, 3, 4) * 0.14;
      const macro = fbm(u + wx, v + wy, 5, 4);
      const ridgeRaw = fbm(u * 2 + wy * 0.6, v * 2 - wx * 0.6, 4, 8);
      const ridged = Math.pow(1.0 - Math.abs(ridgeRaw * 2.0 - 1.0), 1.8);
      const crack = Math.abs(fbm(u + 0.37, v + 0.81, 3, 12) - 0.5) * 2.0;
      const pebble = sample(u, v, 48);

      let height = macro * 0.55 + ridged * 0.32 + pebble * 0.13;
      if (crack < 0.09) {
        height -= (0.09 - crack) * 2.2;
      }
      heightField[pIdx] = height;

      let r: number;
      let g: number;
      let b: number;
      let rough = 225;

      if (isLush) {
        const mossT = clamp((macro - 0.32) * 1.9, 0, 1);
        const pathT = clamp((ridged - 0.52) * 2.1, 0, 1);
        r = cShadow[0] + (cBase[0] - cShadow[0]) * mossT;
        g = cShadow[1] + (cBase[1] - cShadow[1]) * mossT;
        b = cShadow[2] + (cBase[2] - cShadow[2]) * mossT;
        r += (cHigh[0] - r) * pathT * 0.62;
        g += (cHigh[1] - g) * pathT * 0.62;
        b += (cHigh[2] - b) * pathT * 0.62;
        rough = 212 - pathT * 24 + (pebble - 0.5) * 26;
      } else if (isIce) {
        const frostT = clamp(macro * 0.65 + ridged * 0.45, 0, 1);
        r = cShadow[0] + (cHigh[0] - cShadow[0]) * frostT;
        g = cShadow[1] + (cHigh[1] - cShadow[1]) * frostT;
        b = cShadow[2] + (cHigh[2] - cShadow[2]) * frostT;
        if (crack < 0.08) {
          r *= 0.72;
          g *= 0.84;
          b = Math.min(255, b * 1.06);
        }
        rough = 70 + (1 - ridged) * 95;
      } else if (isLava) {
        const basaltT = clamp(macro * 0.75 + ridged * 0.35, 0, 1);
        r = cShadow[0] + (cBase[0] - cShadow[0]) * basaltT;
        g = cShadow[1] + (cBase[1] - cShadow[1]) * basaltT;
        b = cShadow[2] + (cBase[2] - cShadow[2]) * basaltT;
        if (crack < 0.075) {
          const ember = (0.075 - crack) / 0.075;
          r = Math.min(255, r + ember * 200);
          g = Math.min(255, g + ember * 75);
          b = Math.max(0, b - ember * 10);
        }
        rough = 225 - ridged * 35;
      } else {
        const t = clamp(macro * 0.72 + ridged * 0.35, 0, 1);
        r = cShadow[0] + (cBase[0] - cShadow[0]) * t;
        g = cShadow[1] + (cBase[1] - cShadow[1]) * t;
        b = cShadow[2] + (cBase[2] - cShadow[2]) * t;
        const hi = Math.max(0, ridged - 0.58) * 1.85;
        r += (cHigh[0] - r) * hi;
        g += (cHigh[1] - g) * hi;
        b += (cHigh[2] - b) * hi;
        if (crack < 0.08) {
          const shade = 0.72 + (crack / 0.08) * 0.28;
          r *= shade;
          g *= shade;
          b *= shade;
        }
        rough = 226 - ridged * 28 + (pebble - 0.5) * 24;
      }

      const grain = (rand() - 0.5) * 12 + (pebble - 0.5) * 16;
      albedo[idx] = Math.round(clamp(r + grain, 0, 255));
      albedo[idx + 1] = Math.round(clamp(g + grain, 0, 255));
      albedo[idx + 2] = Math.round(clamp(b + grain, 0, 255));
      albedo[idx + 3] = 255;

      const rVal = Math.round(clamp(rough, 40, 252));
      roughness[idx] = rVal;
      roughness[idx + 1] = rVal;
      roughness[idx + 2] = rVal;
      roughness[idx + 3] = 255;
    }
  }

  const strength = 3.6;
  const hAt = (x: number, y: number) =>
    heightField[((y + size) % size) * size + ((x + size) % size)];
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const tl = hAt(px - 1, py - 1);
      const t = hAt(px, py - 1);
      const tr = hAt(px + 1, py - 1);
      const l = hAt(px - 1, py);
      const r = hAt(px + 1, py);
      const bl = hAt(px - 1, py + 1);
      const b = hAt(px, py + 1);
      const br = hAt(px + 1, py + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);
      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (py * size + px) * 4;
      normal[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normal[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normal[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normal[idx + 3] = 255;
    }
  }

  return { planetId: req.planetId, size, albedo, normal, roughness };
}
