import * as THREE from 'three';

let sharedNoiseLut: THREE.DataTexture | null = null;
let sharedMilkyWayTex: THREE.DataTexture | null = null;

function hash2Periodic(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2Periodic(
  u: number,
  v: number,
  period: number,
  seed: number
): number {
  const gx = u * period;
  const gy = v * period;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const n00 = hash2Periodic(x0, y0, period, seed);
  const n10 = hash2Periodic(x0 + 1, y0, period, seed);
  const n01 = hash2Periodic(x0, y0 + 1, period, seed);
  const n11 = hash2Periodic(x0 + 1, y0 + 1, period, seed);

  const top = n00 + (n10 - n00) * sx;
  const bot = n01 + (n11 - n01) * sx;
  return top + (bot - top) * sy;
}

function fbm2Periodic(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2Periodic(u, v, p, seed + i * 31);
    norm += amp;
    p *= 2;
    amp *= 0.5;
  }
  return sum / Math.max(1e-5, norm);
}

function voronoiEdge2Periodic(
  u: number,
  v: number,
  cells: number,
  seed: number
): number {
  const gx = u * cells;
  const gy = v * cells;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  const fx = gx - cx;
  const fy = gy - cy;

  let d1 = 8;
  let d2 = 8;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ox = hash2Periodic(cx + dx, cy + dy, cells, seed);
      const oy = hash2Periodic(cx + dx, cy + dy, cells, seed + 97);
      const rx = dx + ox - fx;
      const ry = dy + oy - fy;
      const d = rx * rx + ry * ry;
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }

  return Math.min(1, Math.max(0, Math.sqrt(d2) - Math.sqrt(d1)));
}

export function bakeNoiseLutData(size = 256): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const inv = 1 / size;

  for (let y = 0; y < size; y++) {
    const v = y * inv;
    for (let x = 0; x < size; x++) {
      const u = x * inv;
      const idx = (y * size + x) * 4;

      const vEdge = voronoiEdge2Periodic(u, v, 8, 17);
      const fbmSmooth = fbm2Periodic(u, v, 4, 4, 53);
      const grit = fbm2Periodic(u, v, 16, 3, 131);
      const waveA = fbm2Periodic(u, v, 6, 3, 211);
      const waveB = 1 - Math.abs(waveA * 2 - 1);

      data[idx] = Math.round(Math.min(1, Math.max(0, vEdge)) * 255);
      data[idx + 1] = Math.round(Math.min(1, Math.max(0, fbmSmooth)) * 255);
      data[idx + 2] = Math.round(Math.min(1, Math.max(0, grit)) * 255);
      data[idx + 3] = Math.round(Math.min(1, Math.max(0, waveB)) * 255);
    }
  }

  return data;
}

export function getSharedNoiseLutTexture(): THREE.DataTexture {
  if (sharedNoiseLut) return sharedNoiseLut;
  const size = 256;
  const data = bakeNoiseLutData(size);
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  sharedNoiseLut = tex;
  return tex;
}

function hash3Cpu(x: number, y: number, z: number): number {
  let px = (x * 0.3183099 + 0.11) % 1;
  let py = (y * 0.3183099 + 0.17) % 1;
  let pz = (z * 0.3183099 + 0.23) % 1;
  if (px < 0) px += 1;
  if (py < 0) py += 1;
  if (pz < 0) pz += 1;
  px *= 17;
  py *= 17;
  pz *= 17;
  const prod = px * py * pz * (px + py + pz);
  return prod - Math.floor(prod);
}

function noise3Cpu(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  let fx = x - ix;
  let fy = y - iy;
  let fz = z - iz;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);

  const c000 = hash3Cpu(ix, iy, iz);
  const c100 = hash3Cpu(ix + 1, iy, iz);
  const c010 = hash3Cpu(ix, iy + 1, iz);
  const c110 = hash3Cpu(ix + 1, iy + 1, iz);
  const c001 = hash3Cpu(ix, iy, iz + 1);
  const c101 = hash3Cpu(ix + 1, iy, iz + 1);
  const c011 = hash3Cpu(ix, iy + 1, iz + 1);
  const c111 = hash3Cpu(ix + 1, iy + 1, iz + 1);

  const x00 = c000 + (c100 - c000) * fx;
  const x10 = c010 + (c110 - c010) * fx;
  const x01 = c001 + (c101 - c001) * fx;
  const x11 = c011 + (c111 - c011) * fx;
  const y0 = x00 + (x10 - x00) * fy;
  const y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}

function fbm3Cpu(x: number, y: number, z: number, octaves: number): number {
  let v = 0;
  let a = 0.5;
  let px = x;
  let py = y;
  let pz = z;
  for (let i = 0; i < octaves; i++) {
    v += a * noise3Cpu(px, py, pz);
    px = px * 2.13 + 0.19;
    py = py * 2.13 - 0.14;
    pz = pz * 2.13 + 0.11;
    a *= 0.5;
  }
  return v;
}

function smoothstepCpu(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function getSharedMilkyWayTexture(): THREE.DataTexture {
  if (sharedMilkyWayTex) return sharedMilkyWayTex;

  const width = 512;
  const height = 256;
  const data = new Uint8Array(width * height * 4);

  const gLen = Math.hypot(0.42, 0.56, -0.71);
  const gnx = 0.42 / gLen;
  const gny = 0.56 / gLen;
  const gnz = -0.71 / gLen;

  const cx0 = -gnz;
  const cy0 = 0;
  const cz0 = gnx;
  const cLen = Math.hypot(cx0, cy0, cz0);
  const gcx = cx0 / cLen;
  const gcy = cy0 / cLen;
  const gcz = cz0 / cLen;

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const phi = (v - 0.5) * Math.PI;
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const theta = (u - 0.5) * Math.PI * 2;
      const dx = cosPhi * Math.cos(theta);
      const dy = sinPhi;
      const dz = cosPhi * Math.sin(theta);

      const galLat = dx * gnx + dy * gny + dz * gnz;
      const band = Math.exp(-Math.pow(galLat * 4.6, 2));

      const n1 = fbm3Cpu(dx * 3.8, dy * 3.8, dz * 3.8, 3);
      const n2 = fbm3Cpu(
        dx * 9.5 + n1 * 0.7,
        dy * 9.5 + n1 * 0.7,
        dz * 9.5 + n1 * 0.7,
        2
      );
      const dustRift =
        Math.exp(-Math.pow(galLat * 14.0 + (n1 - 0.5) * 0.8, 2)) *
        smoothstepCpu(0.32, 0.68, n2);
      const bulgeDot = Math.max(0, dx * gcx + dy * gcy + dz * gcz);
      const bulge = Math.pow(bulgeDot, 3) * 0.65;

      const tCol = Math.min(1, Math.max(0, bulge + n2 * 0.35));
      const r = 0.08 + (0.24 - 0.08) * tCol;
      const g = 0.11 + (0.19 - 0.11) * tCol;
      const b = 0.19 + (0.16 - 0.19) * tCol;

      const intensity = band * (0.42 + 0.58 * n1 + bulge) * (1 - dustRift * 0.78) * 0.62;
      const idx = (y * width + x) * 4;
      data[idx] = Math.round(Math.min(1, r * intensity) * 255);
      data[idx + 1] = Math.round(Math.min(1, g * intensity) * 255);
      data[idx + 2] = Math.round(Math.min(1, b * intensity) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  sharedMilkyWayTex = tex;
  return tex;
}
