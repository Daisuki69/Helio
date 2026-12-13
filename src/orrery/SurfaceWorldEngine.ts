import * as THREE from 'three';
import type { PlanetData, StarData } from '../data/systems';
import { buildVaginaMoonAssembly } from './builders';
import {
  isSurfacePointClear,
  resolveAgent2DCollisions,
  resolveSurfaceMovement,
  type SurfaceCollisionResult,
  type SurfaceCylinderCollider,
} from './collisions';
import { advanceFootstepCadence } from './audioTheory';
import { playWeaponSfx } from './sfx';
import {
  hashString,
  hexToRgb,
  mulberry32,
  scheduleAfterDraw,
  wrapAngleDelta,
} from './shared';
import {
  attachRenderer,
  beginRendererFrame,
  detachRenderer,
} from './sharedRenderer';
import { SurfaceWeaponFx } from './surfaceWeaponsFx';
import { FirstPersonWeaponViewmodel } from './weaponViewmodel';
import {
  applyAntiGravToNpc,
  applyNpcBump,
  applyNpcFreeze,
  applyRagdollDominoCollision,
  applyVortexPullToNpc,
  computeNpcBumpImpulse,
  createNpcPhysicsState,
  getSurfaceWeapon,
  stepNpcPhysics,
  SURFACE_WEAPONS,
  triggerNpcRagdoll,
  type NpcPhysicsState,
  type SurfaceWeaponId,
} from './weaponsAndRagdoll';

export interface SurfacePersonInfo {
  id: string;
  name: string;
  role: string;
  quote: string;
}

export interface SurfaceWorldCallbacks {
  onSelectPerson: (person: SurfacePersonInfo | null) => void;
  onWebGLStatusChange?: (status: 'ready' | 'lost' | 'unsupported') => void;
  onPointerLockChange?: (locked: boolean) => void;
  onWeaponSelect?: (weaponId: SurfaceWeaponId) => void;
}

interface AnimatedPerson {
  info: SurfacePersonInfo;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  shadow: THREE.Mesh;
  iceBlock: THREE.Mesh;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  headGroup: THREE.Group;
  pos: THREE.Vector2;
  target: THREE.Vector2;
  speed: number;
  pauseTimer: number;
  walkPhase: number;
  waveTimer: number;
  facingYaw: number;
  bumpCooldown: number;
  physics: NpcPhysicsState;
}

// Module-level scratch objects (zero GC in render loop)
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _moveDir = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _pointerNdc = new THREE.Vector2();
const _boltOrigin = new THREE.Vector3();
const _boltDir = new THREE.Vector3();

const MAX_PITCH = THREE.MathUtils.degToRad(78);
const EYE_HEIGHT = 1.72;
const PLAYER_RADIUS = 0.52;
const PLAYER_HEIGHT = 1.8;
const COLONIST_RADIUS = 0.42;

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
  grad.addColorStop(0, 'rgba(0,0,0,0.58)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

const terrainTextureCache = new Map<
  string,
  { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture }
>();
const plazaTextureCache = new Map<
  string,
  { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }
>();
const suitTextureCache = new Map<
  string,
  { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }
>();
const pantsTextureCache = new Map<string, THREE.CanvasTexture>();
const faceTextureCache = new Map<string, THREE.CanvasTexture>();
const visorTextureCache = new Map<number, THREE.CanvasTexture>();
const packTextureCache = new Map<number, THREE.CanvasTexture>();

function createTerrainTextures(
  planet: PlanetData,
  maxAnisotropy: number
): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const cacheKey = `${planet.id}:${maxAnisotropy}`;
  const cached = terrainTextureCache.get(cacheKey);
  if (cached) return cached;
  const size = 256;
  const seed = hashString(planet.id + ':ground-v2');
  const { fbm, sample, rand } = createTileableNoise(seed, 48);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const heightField = new Float32Array(size * size);

  const isLush = planet.surfaceStyle === 'earth' || planet.surfaceStyle === 'temperate';
  const isIce = planet.surfaceStyle === 'ice';
  const isLava = planet.surfaceStyle === 'lava';

  const cBase = hexToRgb(isLush ? '#3c673f' : planet.palette[0]);
  const cShadow = hexToRgb(isLush ? '#24452b' : planet.palette[1]);
  const cHigh = hexToRgb(isLush ? '#8f8c67' : planet.palette[2]);

  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const pIdx = py * size + px;
      const idx = pIdx * 4;

      // Domain-warped tileable FBM + ridged rock strata + high-freq mineral grain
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
        const mossT = THREE.MathUtils.clamp((macro - 0.32) * 1.9, 0, 1);
        const pathT = THREE.MathUtils.clamp((ridged - 0.52) * 2.1, 0, 1);
        r = cShadow[0] + (cBase[0] - cShadow[0]) * mossT;
        g = cShadow[1] + (cBase[1] - cShadow[1]) * mossT;
        b = cShadow[2] + (cBase[2] - cShadow[2]) * mossT;
        r += (cHigh[0] - r) * pathT * 0.62;
        g += (cHigh[1] - g) * pathT * 0.62;
        b += (cHigh[2] - b) * pathT * 0.62;
        rough = 212 - pathT * 24 + (pebble - 0.5) * 26;
      } else if (isIce) {
        const frostT = THREE.MathUtils.clamp(macro * 0.65 + ridged * 0.45, 0, 1);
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
        const basaltT = THREE.MathUtils.clamp(macro * 0.75 + ridged * 0.35, 0, 1);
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
        const t = THREE.MathUtils.clamp(macro * 0.72 + ridged * 0.35, 0, 1);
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
      img.data[idx] = THREE.MathUtils.clamp(r + grain, 0, 255);
      img.data[idx + 1] = THREE.MathUtils.clamp(g + grain, 0, 255);
      img.data[idx + 2] = THREE.MathUtils.clamp(b + grain, 0, 255);
      img.data[idx + 3] = 255;

      const rVal = THREE.MathUtils.clamp(rough, 40, 252);
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }

  // Sobel tangent-space normal map from tileable heightfield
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
      nImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(14, 14);
  map.anisotropy = maxAnisotropy;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(14, 14);
  normalMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(14, 14);
  roughnessMap.anisotropy = maxAnisotropy;

  const result = { map, normalMap, roughnessMap };
  terrainTextureCache.set(cacheKey, result);
  return result;
}

function createPlazaTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const cacheKey = `${maxAnisotropy}`;
  const cached = plazaTextureCache.get(cacheKey);
  if (cached) return cached;
  const size = 256;
  const rand = mulberry32(4207);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  ctx.fillStyle = '#2e3746';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#b4b4b4';
  bCtx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  // Concentric stone paving rings & radial joints
  const rings = 7;
  for (let rIdx = rings; rIdx >= 1; rIdx--) {
    const outerR = (rIdx / rings) * (size * 0.49);
    const innerR = ((rIdx - 1) / rings) * (size * 0.49);
    const segs = Math.max(8, rIdx * 6);
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      const shade = 44 + Math.floor(rand() * 14);
      ctx.fillStyle = `rgb(${shade},${shade + 9},${shade + 22})`;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, a0, a1);
      ctx.arc(cx, cy, innerR, a1, a0, true);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#1b222c';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const bShade = 165 + Math.floor(rand() * 35);
      bCtx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
      bCtx.fill();
      bCtx.strokeStyle = '#505050';
      bCtx.lineWidth = 1.5;
      bCtx.stroke();
    }
  }

  // Subtle brass inlay ring & compass lines
  ctx.strokeStyle = 'rgba(212, 160, 74, 0.55)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.14, 0, Math.PI * 2);
  ctx.stroke();

  // Weathering stone speckles
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(rand() * size, rand() * size, 1.2, 1.2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.anisotropy = maxAnisotropy;

  const result = { map, bumpMap };
  plazaTextureCache.set(cacheKey, result);
  return result;
}

function createSuitTextures(
  baseHex: string,
  isEva: boolean,
  maxAnisotropy: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const cacheKey = `${baseHex}:${isEva}:${maxAnisotropy}`;
  const cached = suitTextureCache.get(cacheKey);
  if (cached) return cached;
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(0.5, 0.5);

  const bCanvas = document.createElement('canvas');
  bCanvas.width = 128;
  bCanvas.height = 128;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.scale(0.5, 0.5);

  const [br, bg, bb] = hexToRgb(baseHex);
  const darkCol = `rgb(${Math.max(0, br - 36)},${Math.max(0, bg - 36)},${Math.max(0, bb - 36)})`;
  const lightCol = `rgb(${Math.min(255, br + 24)},${Math.min(255, bg + 24)},${Math.min(255, bb + 24)})`;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, lightCol);
  grad.addColorStop(0.45, baseHex);
  grad.addColorStop(1, darkCol);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Fine woven fabric / quilted EVA texture lines
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  bCtx.strokeStyle = '#9e9e9e';
  bCtx.lineWidth = 1;
  for (let y = 16; y < h; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(w, y);
    bCtx.stroke();
  }

  // Front center zipper / EVA seam line (u = 0.5 -> x = 128 on CylinderGeometry)
  ctx.strokeStyle = isEva ? '#94a3b8' : 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(128, 12);
  ctx.lineTo(128, 210);
  ctx.stroke();

  // Shoulder yoke & collar trim
  ctx.fillStyle = isEva ? '#334155' : darkCol;
  ctx.fillRect(0, 0, w, 34);
  ctx.fillStyle = isEva ? '#f59e0b' : '#e2e8f0';
  ctx.fillRect(0, 32, w, 5);

  // Chest life-support telemetry panel or colony jacket pocket (front left chest ~ x=148)
  if (isEva) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(102, 58, 52, 42);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.strokeRect(102, 58, 52, 42);
    // Telemetry indicators
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(110, 68, 18, 8);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(134, 68, 10, 8);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(110, 82, 34, 6);
    bCtx.fillStyle = '#c8c8c8';
    bCtx.fillRect(102, 58, 52, 42);
  } else {
    // Pocket flaps & mission patch
    ctx.fillStyle = darkCol;
    ctx.fillRect(82, 68, 32, 34);
    ctx.fillRect(142, 68, 32, 34);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(158, 52, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Waist belt & metallic clasp
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 200, w, 26);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(114, 203, 28, 20);
  bCtx.fillStyle = '#d4d4d4';
  bCtx.fillRect(0, 200, w, 26);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.anisotropy = maxAnisotropy;
  const result = { map, bumpMap };
  suitTextureCache.set(cacheKey, result);
  return result;
}

function createPantsTexture(
  baseHex: string,
  isEva: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const cacheKey = `${baseHex}:${isEva}:${maxAnisotropy}`;
  const cached = pantsTextureCache.get(cacheKey);
  if (cached) return cached;
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical weave
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  for (let x = 0; x < w; x += 8) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Knee-pad reinforcement & cargo pocket band
  ctx.fillStyle = isEva ? '#94a3b8' : '#0f172a';
  ctx.fillRect(0, 48, w, 24);
  ctx.fillStyle = isEva ? '#f59e0b' : '#475569';
  ctx.fillRect(0, 96, w, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  pantsTextureCache.set(cacheKey, tex);
  return tex;
}

function createFaceTexture(
  skinHex: string,
  seedIdx: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const cacheKey = `${skinHex}:${seedIdx}:${maxAnisotropy}`;
  const cached = faceTextureCache.get(cacheKey);
  if (cached) return cached;
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(0.5, 0.5);

  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, w, h);

  // Soft facial shading around center u = 0.5 (x = 128)
  const cx = 128;
  const cy = 66;
  const blush = ctx.createRadialGradient(cx - 18, cy + 8, 2, cx - 18, cy + 8, 16);
  blush.addColorStop(0, 'rgba(220, 100, 100, 0.22)');
  blush.addColorStop(1, 'rgba(220, 100, 100, 0)');
  ctx.fillStyle = blush;
  ctx.fillRect(90, 50, 40, 40);

  const blushR = ctx.createRadialGradient(cx + 18, cy + 8, 2, cx + 18, cy + 8, 16);
  blushR.addColorStop(0, 'rgba(220, 100, 100, 0.22)');
  blushR.addColorStop(1, 'rgba(220, 100, 100, 0)');
  ctx.fillStyle = blushR;
  ctx.fillRect(126, 50, 40, 40);

  // Eyes (left & right around cx)
  const irisColors = ['#3b5f8a', '#4a6e3e', '#593b25', '#2c4257'];
  const irisCol = irisColors[seedIdx % irisColors.length];
  for (const offset of [-13, 13]) {
    const ex = cx + offset;
    const ey = cy - 6;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 6, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = irisCol;
    ctx.beginPath();
    ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(ex, ey, 1.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex + 1.2, ey - 1.2, 0.9, 0, Math.PI * 2);
    ctx.fill();

    // Eyebrow
    ctx.strokeStyle = '#2b1e16';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ex - 6, ey - 8);
    ctx.quadraticCurveTo(ex, ey - 10, ex + 6, ey - 8);
    ctx.stroke();
  }

  // Subtle nose bridge shadow
  ctx.strokeStyle = 'rgba(90, 45, 30, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 3);
  ctx.lineTo(cx + 2, cy + 6);
  ctx.lineTo(cx - 2, cy + 7);
  ctx.stroke();

  // Warm smile
  ctx.strokeStyle = '#7c3f38';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy + 12, 9, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  faceTextureCache.set(cacheKey, tex);
  return tex;
}

function createVisorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const cached = visorTextureCache.get(maxAnisotropy);
  if (cached) return cached;
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#fcd34d');
  grad.addColorStop(0.4, '#f59e0b');
  grad.addColorStop(0.75, '#b45309');
  grad.addColorStop(1, '#78350f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Specular visor glint & subtle HUD horizon line
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath();
  ctx.ellipse(42, 34, 28, 10, -0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(16, 66);
  ctx.lineTo(112, 66);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  visorTextureCache.set(maxAnisotropy, tex);
  return tex;
}

function createPackTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const cached = packTextureCache.get(maxAnisotropy);
  if (cached) return cached;
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, w, h);

  // Oxygen tank seams & metallic vent louver
  ctx.fillStyle = '#334155';
  ctx.fillRect(14, 14, 42, 100);
  ctx.fillRect(72, 14, 42, 100);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 42, 100);
  ctx.strokeRect(72, 14, 42, 100);

  // Vent slats
  ctx.fillStyle = '#1e293b';
  for (let y = 32; y < 96; y += 12) {
    ctx.fillRect(22, y, 26, 4);
    ctx.fillRect(80, y, 26, 4);
  }
  // Status LEDs
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(58, 20, 12, 6);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(58, 32, 12, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  packTextureCache.set(maxAnisotropy, tex);
  return tex;
}

function createSkyPalette(planet: PlanetData, star: StarData): {
  zenith: THREE.Color;
  horizon: THREE.Color;
  fog: THREE.Color;
  scatterTint: THREE.Color;
  atmosphereDensity: number;
  sunIntensity: number;
  needsEvaSuit: boolean;
} {
  const s = planet.surfaceStyle;
  if (s === 'earth') {
    return {
      zenith: new THREE.Color('#0c2b5c'),
      horizon: new THREE.Color('#95c8ee'),
      fog: new THREE.Color('#95c8ee'),
      scatterTint: new THREE.Color('#ffdcb0'),
      atmosphereDensity: 1.0,
      sunIntensity: 2.45,
      needsEvaSuit: false,
    };
  }
  if (s === 'temperate' || s === 'ocean') {
    const tint = new THREE.Color(planet.atmosphereColor ?? '#6ac0cf');
    const horizon = tint.clone().lerp(new THREE.Color(star.surfaceColor), 0.22);
    return {
      zenith: tint.clone().multiplyScalar(0.2),
      horizon,
      fog: horizon.clone(),
      scatterTint: new THREE.Color('#ffe2be'),
      atmosphereDensity: 0.92,
      sunIntensity: 2.15,
      needsEvaSuit: false,
    };
  }
  if (s === 'mars') {
    return {
      zenith: new THREE.Color('#3b1b13'),
      horizon: new THREE.Color('#cf7b50'),
      fog: new THREE.Color('#cf7b50'),
      scatterTint: new THREE.Color('#9cc4df'), // Cool blue Martian sunset aureole in dusty butterscotch sky
      atmosphereDensity: 0.52,
      sunIntensity: 2.05,
      needsEvaSuit: true,
    };
  }
  if (s === 'venus') {
    return {
      zenith: new THREE.Color('#5c3c14'),
      horizon: new THREE.Color('#dfaa52'),
      fog: new THREE.Color('#dfaa52'),
      scatterTint: new THREE.Color('#ffdf9e'),
      atmosphereDensity: 1.0,
      sunIntensity: 1.9,
      needsEvaSuit: true,
    };
  }
  if (s === 'lava') {
    return {
      zenith: new THREE.Color('#140708'),
      horizon: new THREE.Color('#7a2614'),
      fog: new THREE.Color('#7a2614'),
      scatterTint: new THREE.Color('#ff7b3b'),
      atmosphereDensity: 0.45,
      sunIntensity: 2.0,
      needsEvaSuit: true,
    };
  }
  if (s === 'ice') {
    return {
      zenith: new THREE.Color('#091528'),
      horizon: new THREE.Color('#6490b8'),
      fog: new THREE.Color('#6490b8'),
      scatterTint: new THREE.Color('#c8ecff'),
      atmosphereDensity: 0.65,
      sunIntensity: 1.9,
      needsEvaSuit: true,
    };
  }
  if (s === 'jupiter' || s === 'saturn' || s === 'uranus' || s === 'neptune' || s === 'subneptune') {
    const base = new THREE.Color(planet.swatchColor);
    const horizon = base.clone().multiplyScalar(0.84);
    return {
      zenith: base.clone().multiplyScalar(0.18),
      horizon,
      fog: horizon.clone(),
      scatterTint: new THREE.Color(star.lightColor).lerp(horizon, 0.35),
      atmosphereDensity: 0.95,
      sunIntensity: 1.95,
      needsEvaSuit: true,
    };
  }
  // Airless rocky bodies (Mercury, Dick Planet, rocky exoplanets)
  return {
    zenith: new THREE.Color('#020408'),
    horizon: new THREE.Color('#0c101b'),
    fog: new THREE.Color('#0c101b'),
    scatterTint: new THREE.Color('#ffd8aa'),
    atmosphereDensity: 0.0,
    sunIntensity: 2.35,
    needsEvaSuit: true,
  };
}

const NAMES = [
  'Dr. Elena Vance',
  'Marcus Chen',
  'Amina Al-Mansoor',
  'Soren Lindqvist',
  'Priya Nair',
  'Mateo Alvarez',
  'Kira Takahashi',
  'Julian Brooks',
  'Nadia Okafor',
  'Liam Gallagher',
  'Hana Novak',
  'Tariq Haddad',
  'Clara Moreau',
  'Devon Park',
  'Zoe Papadopoulos',
  'Owen Sterling',
  'Yuki Sato',
  'Freya Holm',
];

const ROLES = [
  'Exo-Geologist',
  'Colony Architect',
  'Orbital Cartographer',
  'Hydroponics Lead',
  'Atmospheric Physicist',
  'Field Surveyor',
  'Telemetry Engineer',
  'Astrobiologist',
  'Habitat Specialist',
  'Solar Array Tech',
];

function buildColonistQuote(planet: PlanetData, star: StarData, idx: number): string {
  const tempC = Math.round(planet.equilibriumTempK - 273.15);
  const g = planet.surfaceGravityG.toFixed(2);
  if (planet.shapeVariant === 'phallic') {
    const jokes = [
      `Gravity is ${g}g here—the fresh snowcap on the northern summit monument really completes the skyline.`,
      `Welcome to ${planet.name}! Our geologists are still studying the frosty ridge snowdrifts and twin basal domes.`,
      `Look up! Our companion Vagina Moon orbits cleanly overhead, making astronomical charts unforgettable.`,
      `Careful jumping in ${g}g—every step launches you halfway across the snowy plaza!`,
    ];
    return jokes[idx % jokes.length];
  }
  const templates = [
    `Welcome to ${planet.name}! Surface gravity reads ${g}g under ${star.name.split(' (')[0]}'s light.`,
    `Ambient sensors read ${tempC}°C outside the domes—our thermal regulators are holding steady.`,
    `We're mapping the local ridge strata. Each orbit takes ${planet.orbitalPeriodDays.toFixed(1)} Earth days here.`,
    `Look up—the sky horizon over ${planet.name} never gets old after a shift in the habitat dome.`,
    `Our outpost monitors ${planet.atmosphereSummary.toLowerCase()} around the clock.`,
  ];
  return templates[idx % templates.length];
}

export class SurfaceWorldEngine {
  private container: HTMLElement;
  private planet: PlanetData;
  private star: StarData;
  private callbacks: SurfaceWorldCallbacks;
  private isSoftwareGl: boolean;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private envTexture: THREE.Texture | null = null;
  private disposables: { dispose: () => void }[] = [];

  private people: AnimatedPerson[] = [];
  private personProxies: THREE.Object3D[] = [];
  private radarMeshes: THREE.Object3D[] = [];
  private staticColliders: SurfaceCylinderCollider[] = [];
  private personColliders: SurfaceCylinderCollider[] = [];
  private collisionResult: SurfaceCollisionResult = { collided: false, supportY: -Infinity };
  private currentSupportY = -Infinity;
  private lastDatasetPushMs = 0;
  private seedOffset = 0;
  private isGasGiant = false;

  // Surface weapons, first-person 3D weapon viewmodel, continuous hold-to-fire & camera trauma
  private weaponFx!: SurfaceWeaponFx;
  private weaponViewmodel!: FirstPersonWeaponViewmodel;
  private prevVmYaw = 0;
  private prevVmPitch = -0.04;
  private activeWeapon: SurfaceWeaponId = 'none';
  private isMouseFiring = false;
  private isButtonFiring = false;
  private isKeyFiring = false;
  private aimPointerNdc = new THREE.Vector2(0, 0);
  private lastFireMs = 0;
  private shotsFiredTotal = 0;
  private cameraTrauma = 0;
  private elapsedTime = 0;
  private bumpsTotal = 0;
  private ragdollsTotal = 0;
  private playerSpeedVx = 0;
  private playerSpeedVz = 0;

  // Player first-person exploration state (1-finger look, 2-finger drag move!)
  private playerPos = new THREE.Vector3(0, EYE_HEIGHT, 16);
  private playerVel = new THREE.Vector3();
  private verticalVel = 0;
  private isGrounded = true;
  private yaw = 0;
  private pitch = -0.04;
  private targetYaw = 0;
  private targetPitch = -0.04;
  private walkBobPhase = 0;
  private footstepDist = 0;

  // GUI Thumb D-Pad continuous movement input (-1..1)
  private padForward = 0;
  private padRight = 0;

  // Optional Dick Planet monument summit plume
  private summitPlume: {
    mesh: THREE.InstancedMesh;
    origin: THREE.Vector3;
    velocities: Float32Array;
    positions: Float32Array;
    ages: Float32Array;
    lifetimes: Float32Array;
    count: number;
    dummy: THREE.Object3D;
  } | null = null;

  // Physically based sky dome shader uniforms & drifting biome atmosphere particles
  private skyUniforms: { uTime: { value: number } } | null = null;
  private atmoParticles: THREE.Points | null = null;
  private atmoPositions: Float32Array | null = null;
  private atmoVelocities: Float32Array | null = null;
  private atmoCount = 0;

  // Input state
  private pressedKeys = new Set<string>();
  private activePointers = new Map<number, { x: number; y: number }>();
  private dragMode: 'none' | 'look' | 'move' = 'none';
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastTouchMidX = 0;
  private lastTouchMidY = 0;
  private lastPinchDist = 0;
  private touchHadMulti = false;

  private lastFrameMs = 0;
  private frameId = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    planet: PlanetData,
    star: StarData,
    callbacks: SurfaceWorldCallbacks
  ) {
    this.container = container;
    this.planet = planet;
    this.star = star;
    this.callbacks = callbacks;
    this.isSoftwareGl = false;
    this.seedOffset = (hashString(planet.id) % 1000) * 0.13;
    this.isGasGiant =
      planet.surfaceStyle === 'jupiter' ||
      planet.surfaceStyle === 'saturn' ||
      planet.surfaceStyle === 'uranus' ||
      planet.surfaceStyle === 'neptune' ||
      planet.surfaceStyle === 'subneptune';

    this.initScene();
    this.buildWorld();
    this.bindEvents();

    this.lastFrameMs = performance.now();
    this.tick();
  }

  /**
   * Deterministic ground height function ensuring every structure and person sits flush on the ground.
   */
  private groundHeightAt(x: number, z: number): number {
    if (this.isGasGiant) {
      // Floating aerostat deck is flat within radius 32, gently undulating cloud deck outside
      return 0;
    }
    const r = Math.hypot(x, z);
    // Keep central settlement plaza gently level (radius < 15)
    const plazaBlend = THREE.MathUtils.smoothstep(r, 11, 28);
    const s = this.seedOffset;

    const rolling =
      Math.sin(x * 0.055 + s) * Math.cos(z * 0.055 - s) * 3.8 +
      Math.sin(x * 0.12 - z * 0.09 + s * 1.7) * 1.65 +
      Math.cos(x * 0.24 + z * 0.21) * 0.45;

    // Distant perimeter ridge ring so terrain has natural mountain horizon
    const rimRise = Math.max(0, (r - 52) * 0.28);
    return (rolling + rimRise) * plazaBlend;
  }

  private initScene(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    const attached = attachRenderer(this.container, {
      mode: 'Surface',
      shadows: true,
      exposure: 1.08,
      onContextLost: this.handleContextLost,
      onContextRestored: this.handleContextRestored,
    });
    if (!attached) {
      this.callbacks.onWebGLStatusChange?.('unsupported');
      return;
    }
    this.renderer = attached.renderer;
    this.envTexture = attached.envTexture;
    this.isSoftwareGl = attached.isSoftwareGl;
    this.renderer.domElement.style.cursor = 'grab';

    const sky = createSkyPalette(this.planet, this.star);

    this.scene = new THREE.Scene();
    this.scene.background = sky.fog.clone();
    this.scene.fog = new THREE.FogExp2(sky.fog.getHex(), 0.0115);

    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.52;

    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 450);
    const startY = this.groundHeightAt(0, 18) + EYE_HEIGHT;
    this.playerPos.set(0, startY, 18);
    this.camera.position.copy(this.playerPos);
    this.yaw = 0;
    this.targetYaw = 0;
    this.pitch = -0.04;
    this.targetPitch = -0.04;

    // Warm stellar directional key light aligned with sky Sun azimuth + tight shadow frustum
    const keyLight = new THREE.DirectionalLight(
      new THREE.Color(this.star.lightColor),
      sky.sunIntensity
    );
    keyLight.position.set(110, 96, -125).normalize().multiplyScalar(68);
    keyLight.castShadow = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      const d = 44;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 140;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(
      sky.horizon.getHex(),
      new THREE.Color(this.planet.palette[1]).getHex(),
      0.72
    );
    this.scene.add(hemiLight);

    this.raycaster.layers.set(1);
    this.weaponFx = new SurfaceWeaponFx(this.scene);
    this.weaponViewmodel = new FirstPersonWeaponViewmodel('surface', width / height, this.envTexture);
    this.container.dataset.weaponViewmodel = 'none';
    this.callbacks.onWebGLStatusChange?.('ready');
  }

  private buildWorld(): void {
    const rand = mulberry32(hashString(this.planet.id + ':world'));
    const sky = createSkyPalette(this.planet, this.star);
    const maxAnisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    const shadowTex = createContactShadowTexture();
    this.disposables.push(shadowTex);

    // 1. Sky Dome + Host Star + Optional Rings & Moons in the sky
    this.buildSkyAndCelestials(sky);

    // 2. Planetary Terrain or Floating Aerostat Colony Platform (for Gas Giants)
    this.buildTerrainAndPlaza(maxAnisotropy);

    // 3. Composite 3-12 Part Habitat Biodomes, Landing Beacon & Outpost Structures
    this.buildSettlementStructures(shadowTex);

    // 4. Instanced Planetary Flora / Geological Monoliths / Crystalline Spires
    this.buildEnvironmentProps(rand);

    // 5. Composite 3-12 Part Animated People strolling around the settlement!
    this.buildPeople(rand, sky.needsEvaSuit, shadowTex, maxAnisotropy);

    // 6. Drifting Biome Atmosphere Particles (dust motes, pollen, snow, or volcanic embers)
    this.buildAtmosphereParticles(rand, sky);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private buildSkyAndCelestials(sky: ReturnType<typeof createSkyPalette>): void {
    const sunPos = new THREE.Vector3(110, 96, -125);
    const sunDir = sunPos.clone().normalize();

    // Physically inspired Rayleigh + Mie biome sky dome
    const skyGeo = new THREE.SphereGeometry(260, 32, 24);
    const skyUniforms = {
      uZenith: { value: sky.zenith },
      uHorizon: { value: sky.horizon },
      uScatterTint: { value: sky.scatterTint },
      uSunDir: { value: sunDir },
      uAtmosphereDensity: { value: sky.atmosphereDensity },
      uTime: { value: 0 },
    };
    this.skyUniforms = skyUniforms;

    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uScatterTint;
        uniform vec3 uSunDir;
        uniform float uAtmosphereDensity;
        uniform float uTime;
        varying vec3 vDir;

        float skyHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float skyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
            mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y, 0.0, 1.0);
          float mu = max(dot(dir, normalize(uSunDir)), 0.0);

          // Rayleigh vertical falloff + horizon atmospheric limb glow
          vec3 col = mix(uHorizon, uZenith, pow(h, 0.48));
          float horizonBand = exp(-h * 7.5) * uAtmosphereDensity;
          col += uScatterTint * horizonBand * 0.14;

          // Mie forward scattering solar aureole (tight glare + wide atmospheric haze)
          float mieWide = pow(mu, 10.0) * (0.14 + 0.24 * uAtmosphereDensity);
          float mieTight = pow(mu, 96.0) * (0.28 + 0.42 * uAtmosphereDensity);
          col += uScatterTint * (mieWide + mieTight);

          // Subtle high-altitude wispy cirrus streaks on atmospheric worlds
          if (uAtmosphereDensity > 0.35 && dir.y > 0.04) {
            vec2 uv = dir.xz / (dir.y + 0.26);
            uv += vec2(uTime * 0.0045, uTime * 0.002);
            float n1 = skyNoise(uv * 1.8);
            float n2 = skyNoise(uv * 3.9 + vec2(n1 * 0.65, -uTime * 0.0025));
            float cirrus = smoothstep(0.56, 0.86, n1 * 0.6 + n2 * 0.4);
            float altFade = smoothstep(0.04, 0.22, dir.y) * smoothstep(0.92, 0.35, dir.y);
            vec3 cloudTint = mix(uHorizon * 1.12, uScatterTint * 1.25, pow(mu, 4.0) * 0.65);
            col = mix(col, cloudTint, cirrus * altFade * 0.28 * uAtmosphereDensity);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(skyMesh);
    this.disposables.push(skyGeo, skyMat);

    // Circular soft-disc stars visible in thin/airless or twilight skies
    if (sky.needsEvaSuit || this.planet.surfaceStyle === 'temperate') {
      const starCount = 460;
      const pos = new Float32Array(starCount * 3);
      const sizes = new Float32Array(starCount);
      const tints = new Float32Array(starCount * 3);
      const r = mulberry32(hashString(this.planet.id + ':skystars'));
      const palette = [
        new THREE.Color('#dbeafe'),
        new THREE.Color('#f8fafc'),
        new THREE.Color('#fef3c7'),
        new THREE.Color('#fed7aa'),
      ];
      for (let i = 0; i < starCount; i++) {
        const theta = r() * Math.PI * 2;
        const phi = Math.acos(0.06 + r() * 0.94);
        const rad = 225;
        pos[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
        pos[i * 3 + 1] = rad * Math.cos(phi);
        pos[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
        sizes[i] = 1.6 + Math.pow(r(), 2.4) * 3.8;
        const c = palette[Math.floor(r() * palette.length)];
        tints[i * 3] = c.r;
        tints[i * 3 + 1] = c.g;
        tints[i * 3 + 2] = c.b;
      }
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      sGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      sGeo.setAttribute('aColor', new THREE.BufferAttribute(tints, 3));
      const baseOpacity =
        this.planet.surfaceStyle === 'rocky' ||
        this.planet.surfaceStyle === 'mercury' ||
        this.planet.shapeVariant === 'phallic'
          ? 0.94
          : 0.42;
      const sMat = new THREE.ShaderMaterial({
        uniforms: {
          uOpacity: { value: baseOpacity },
          uPixelRatio: { value: this.renderer.getPixelRatio() },
        },
        vertexShader: `
          attribute float aSize;
          attribute vec3 aColor;
          uniform float uPixelRatio;
          varying vec3 vColor;
          void main() {
            vColor = aColor;
            gl_PointSize = clamp(aSize * uPixelRatio, 1.5, 8.0);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uOpacity;
          varying vec3 vColor;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
            if (d > 1.0) discard;
            float a = exp(-d * d * 4.5) * uOpacity;
            gl_FragColor = vec4(vColor, a);
          }
        `,
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
      });
      this.scene.add(new THREE.Points(sGeo, sMat));
      this.disposables.push(sGeo, sMat);
    }

    // Host Star shining in the planetary sky + radiant additive corona halo
    const sunRadius = THREE.MathUtils.clamp(
      (10.5 * this.star.radiusSolar) / Math.max(0.2, Math.sqrt(this.planet.semiMajorAxisAU)),
      4.5,
      24
    );
    const sunGeo = new THREE.SphereGeometry(sunRadius, 24, 24);
    const sunMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.star.coreColor),
      fog: false,
    });
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    sunMesh.position.copy(sunPos);
    this.scene.add(sunMesh);
    this.disposables.push(sunGeo, sunMat);

    const coronaTex = this.createRadialGlowTexture(this.star.surfaceColor);
    const coronaMat = new THREE.SpriteMaterial({
      map: coronaTex,
      color: new THREE.Color(this.star.surfaceColor),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const coronaSprite = new THREE.Sprite(coronaMat);
    coronaSprite.position.copy(sunPos);
    coronaSprite.scale.setScalar(sunRadius * 4.4);
    this.scene.add(coronaSprite);
    this.disposables.push(coronaTex, coronaMat);

    // Giant planetary ring arch across the sky if planet has rings!
    if (this.planet.rings) {
      const ringGeo = new THREE.RingGeometry(135, 195, 96);
      const ringMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(this.planet.rings.primaryColor),
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
      });
      const ringArch = new THREE.Mesh(ringGeo, ringMat);
      ringArch.position.set(0, -18, -35);
      ringArch.rotation.set(Math.PI * 0.36, 0.22, -0.18);
      this.scene.add(ringArch);
      this.disposables.push(ringGeo, ringMat);
    }

    // Visible Moon(s) hanging in the sky
    if (this.planet.moons && this.planet.moons.length > 0) {
      const m = this.planet.moons[0];
      if (m.shapeVariant === 'vagina') {
        const { group: skyMoonGroup } = buildVaginaMoonAssembly(
          6.8,
          4,
          this.isSoftwareGl,
          false,
          this.disposables,
          256
        );
        skyMoonGroup.position.set(-78, 82, -104);
        skyMoonGroup.lookAt(0, 2, 0);
        skyMoonGroup.rotateY(0.42);
        skyMoonGroup.rotateX(0.18);
        this.scene.add(skyMoonGroup);
      } else {
        const mGeo = new THREE.SphereGeometry(8.5, 24, 24);
        const mMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(m.color),
          roughness: 0.9,
          metalness: 0.05,
          fog: false,
        });
        const moonMesh = new THREE.Mesh(mGeo, mMat);
        moonMesh.position.set(-88, 86, -110);
        this.scene.add(moonMesh);
        this.disposables.push(mGeo, mMat);
      }
    }
  }

  private buildTerrainAndPlaza(maxAnisotropy: number): void {
    if (this.isGasGiant) {
      // Cloud sea below
      const cloudSeaGeo = new THREE.PlaneGeometry(360, 360);
      cloudSeaGeo.rotateX(-Math.PI / 2);
      const cloudSeaMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(this.planet.palette[0]),
        roughness: 0.95,
        metalness: 0.0,
      });
      const cloudSea = new THREE.Mesh(cloudSeaGeo, cloudSeaMat);
      cloudSea.position.y = -6.5;
      this.scene.add(cloudSea);
      this.disposables.push(cloudSeaGeo, cloudSeaMat);

      // Multi-part floating Aerostat Sky-Deck Colony Platform
      const deckMat = new THREE.MeshStandardMaterial({
        color: 0x2a3444,
        roughness: 0.55,
        metalness: 0.5,
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: 0xc89a4d,
        roughness: 0.26,
        metalness: 0.85,
      });
      const deckGeo = new THREE.CylinderGeometry(34, 31, 1.4, 48);
      const deckMesh = new THREE.Mesh(deckGeo, deckMat);
      deckMesh.position.y = -0.7;
      deckMesh.receiveShadow = !this.isSoftwareGl;
      this.scene.add(deckMesh);

      const rimGeo = new THREE.TorusGeometry(34.1, 0.35, 14, 72);
      rimGeo.rotateX(Math.PI / 2);
      const rimMesh = new THREE.Mesh(rimGeo, trimMat);
      rimMesh.position.y = 0.05;
      this.scene.add(rimMesh);

      this.disposables.push(deckMat, trimMat, deckGeo, rimGeo);
    } else {
      const terrainGeo = new THREE.PlaneGeometry(240, 240, 72, 72);
      terrainGeo.rotateX(-Math.PI / 2);
      const pos = terrainGeo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const cValley = new THREE.Color(this.planet.palette[1]);
      const cMid = new THREE.Color('#ffffff');
      const cRidge = new THREE.Color(this.planet.palette[2]).lerp(new THREE.Color('#ffffff'), 0.45);
      const tmpC = new THREE.Color();

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const y = this.groundHeightAt(x, z);
        pos.setY(i, y);

        if (y < 0) {
          const t = THREE.MathUtils.clamp(-y / 4.2, 0, 1);
          tmpC.copy(cMid).lerp(cValley, t * 0.55);
        } else {
          const t = THREE.MathUtils.clamp(y / 14.0, 0, 1);
          tmpC.copy(cMid).lerp(cRidge, t * 0.52);
        }
        colors[i * 3] = tmpC.r;
        colors[i * 3 + 1] = tmpC.g;
        colors[i * 3 + 2] = tmpC.b;
      }
      terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      terrainGeo.computeVertexNormals();

      const { map, normalMap, roughnessMap } = createTerrainTextures(this.planet, maxAnisotropy);
      const cliffColor = new THREE.Color(this.planet.palette[2]).lerp(
        new THREE.Color(this.planet.surfaceStyle === 'ice' ? '#7ea3c4' : '#5e5b56'),
        this.planet.surfaceStyle === 'earth' || this.planet.surfaceStyle === 'temperate' ? 0.58 : 0.35
      );
      const terrainMat = new THREE.MeshStandardMaterial({
        map,
        normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap,
        roughness: 0.94,
        metalness: 0.05,
        vertexColors: true,
      });
      terrainMat.onBeforeCompile = (shader) => {
        shader.uniforms.uCliffColor = { value: cliffColor };
        shader.uniforms.uStrataScale = { value: this.planet.surfaceStyle === 'mars' ? 4.4 : 3.2 };
        shader.vertexShader =
          'varying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNormal;\n' +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            `#include <project_vertex>
            vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
            vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
          );
        shader.fragmentShader =
          'uniform vec3 uCliffColor;\nuniform float uStrataScale;\nvarying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNormal;\n' +
          shader.fragmentShader
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
              float tSlope = clamp(1.0 - abs(normalize(vTerrainWorldNormal).y), 0.0, 1.0);
              float tHeight = smoothstep(3.0, 11.5, vTerrainWorldPos.y);
              float tStrataWave = sin(vTerrainWorldPos.y * uStrataScale + sin(vTerrainWorldPos.x * 0.24 + vTerrainWorldPos.z * 0.19) * 2.1) * 0.5 + 0.5;
              float tCliffMix = clamp(smoothstep(0.08, 0.34, tSlope) * 0.85 + tHeight * 0.52, 0.0, 1.0);
              vec3 tRockCol = mix(uCliffColor * 0.72, uCliffColor * 1.18, tStrataWave);
              diffuseColor.rgb = mix(diffuseColor.rgb, tRockCol, tCliffMix * 0.68);`
            )
            .replace(
              '#include <roughnessmap_fragment>',
              `#include <roughnessmap_fragment>
              float tSlopeRough = smoothstep(0.10, 0.36, clamp(1.0 - abs(normalize(vTerrainWorldNormal).y), 0.0, 1.0));
              roughnessFactor = mix(roughnessFactor, 0.96, tSlopeRough * 0.55);`
            );
      };
      terrainMat.customProgramCacheKey = () => `surface-terrain-strata-${this.planet.id}`;
      const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
      terrainMesh.receiveShadow = !this.isSoftwareGl;
      this.scene.add(terrainMesh);
      this.disposables.push(terrainGeo, terrainMat);

      // Optional shimmering ocean / lava plane in low basins
      if (this.planet.surfaceStyle === 'earth' || this.planet.surfaceStyle === 'ocean') {
        const waterGeo = new THREE.PlaneGeometry(240, 240);
        waterGeo.rotateX(-Math.PI / 2);
        const waterMat = new THREE.MeshStandardMaterial({
          color: 0x1a5f8c,
          roughness: 0.18,
          metalness: 0.2,
          transparent: true,
          opacity: 0.86,
        });
        const water = new THREE.Mesh(waterGeo, waterMat);
        water.position.y = -1.65;
        this.scene.add(water);
        this.disposables.push(waterGeo, waterMat);
      } else if (this.planet.surfaceStyle === 'lava') {
        const lavaGeo = new THREE.PlaneGeometry(240, 240);
        lavaGeo.rotateX(-Math.PI / 2);
        const lavaMat = new THREE.MeshStandardMaterial({
          color: 0xff4512,
          emissive: 0xff5a1f,
          emissiveIntensity: 1.6,
          roughness: 0.35,
        });
        const lava = new THREE.Mesh(lavaGeo, lavaMat);
        lava.position.y = -1.35;
        this.scene.add(lava);
        this.disposables.push(lavaGeo, lavaMat);
      }
    }

    // Central paved observatory courtyard plaza (offset +0.03 on Y to avoid Z-fighting)
    const plazaGeo = new THREE.CircleGeometry(12.5, 48);
    plazaGeo.rotateX(-Math.PI / 2);
    const plazaTex = createPlazaTextures(maxAnisotropy);
    const plazaMat = new THREE.MeshStandardMaterial({
      map: plazaTex.map,
      bumpMap: plazaTex.bumpMap,
      bumpScale: 0.16,
      roughness: 0.72,
      metalness: 0.18,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plaza = new THREE.Mesh(plazaGeo, plazaMat);
    plaza.position.y = this.groundHeightAt(0, 0) + 0.03;
    plaza.receiveShadow = !this.isSoftwareGl;
    this.scene.add(plaza);

    const plazaRingGeo = new THREE.RingGeometry(12.1, 12.6, 48);
    plazaRingGeo.rotateX(-Math.PI / 2);
    const plazaRingMat = new THREE.MeshStandardMaterial({
      color: 0xd4a04a,
      roughness: 0.28,
      metalness: 0.85,
    });
    const plazaRing = new THREE.Mesh(plazaRingGeo, plazaRingMat);
    plazaRing.position.y = plaza.position.y + 0.02;
    this.scene.add(plazaRing);
    this.disposables.push(
      plazaGeo,
      plazaMat,
      plazaRingGeo,
      plazaRingMat
    );
  }

  /**
   * Builds composite 6-part habitat domes, central landing beacon spire, and solar arrays.
   */
  private buildSettlementStructures(shadowTex: THREE.CanvasTexture): void {
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0xdce3ec,
      roughness: 0.58,
      metalness: 0.18,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x263040,
      roughness: 0.38,
      metalness: 0.82,
    });
    const brassAccentMat = this.isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0xd69e46,
          roughness: 0.24,
          metalness: 0.88,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xd69e46,
          roughness: 0.22,
          metalness: 0.9,
          clearcoat: 0.35,
        });
    const glassMat = this.isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0x9ad8f5,
          roughness: 0.16,
          metalness: 0.1,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0x9ad8f5,
          roughness: 0.12,
          metalness: 0.08,
          transparent: true,
          opacity: 0.42,
          clearcoat: 1.0,
          depthWrite: false,
        });
    const warmGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd58a,
      emissive: 0xffa838,
      emissiveIntensity: 1.3,
      roughness: 0.4,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.46,
    });
    this.disposables.push(hullMat, darkMetalMat, brassAccentMat, glassMat, warmGlowMat, shadowMat);

    // Build 4 Composite Habitat Domes around the courtyard
    const domeSpecs = [
      { x: -15, z: -10, scale: 1.15, rotY: 0.65 },
      { x: 16, z: -9, scale: 1.0, rotY: -0.75 },
      { x: -16, z: 11, scale: 0.88, rotY: 2.1 },
      { x: 15, z: 12, scale: 0.92, rotY: -2.2 },
    ];

    const plinthGeo = new THREE.CylinderGeometry(4.4, 4.8, 0.9, 24);
    const coreGeo = new THREE.CylinderGeometry(3.4, 3.4, 0.35, 20);
    const domeShellGeo = new THREE.SphereGeometry(4.0, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const ribGeo = new THREE.TorusGeometry(4.02, 0.1, 8, 28, Math.PI);
    const airlockGeo = new THREE.BoxGeometry(2.0, 2.2, 2.6);
    const doorGlowGeo = new THREE.PlaneGeometry(1.1, 1.5);
    const mastGeo = new THREE.CylinderGeometry(0.06, 0.1, 2.2, 8);
    const dishGeo = new THREE.ConeGeometry(0.65, 0.32, 14, 1, true);
    const shadowPlaneGeo = new THREE.PlaneGeometry(11.5, 11.5);
    shadowPlaneGeo.rotateX(-Math.PI / 2);
    this.disposables.push(
      plinthGeo,
      coreGeo,
      domeShellGeo,
      ribGeo,
      airlockGeo,
      doorGlowGeo,
      mastGeo,
      dishGeo,
      shadowPlaneGeo
    );

    const domeCount = domeSpecs.length;
    const shadowsInst = new THREE.InstancedMesh(shadowPlaneGeo, shadowMat, domeCount);
    const plinthsInst = new THREE.InstancedMesh(plinthGeo, darkMetalMat, domeCount);
    plinthsInst.castShadow = !this.isSoftwareGl;
    plinthsInst.receiveShadow = !this.isSoftwareGl;
    const coresInst = new THREE.InstancedMesh(coreGeo, warmGlowMat, domeCount);
    const domesInst = new THREE.InstancedMesh(domeShellGeo, glassMat, domeCount);
    domesInst.renderOrder = 3;
    const ribsInst = new THREE.InstancedMesh(ribGeo, hullMat, domeCount * 3);
    ribsInst.castShadow = !this.isSoftwareGl;
    const airlocksInst = new THREE.InstancedMesh(airlockGeo, hullMat, domeCount);
    airlocksInst.castShadow = !this.isSoftwareGl;
    const doorsInst = new THREE.InstancedMesh(doorGlowGeo, warmGlowMat, domeCount);
    const mastsInst = new THREE.InstancedMesh(mastGeo, brassAccentMat, domeCount);

    const parentHelper = new THREE.Object3D();
    const childHelper = new THREE.Object3D();
    const worldMat = new THREE.Matrix4();

    const setPartMatrix = (
      inst: THREE.InstancedMesh,
      index: number,
      px: number,
      py: number,
      pz: number,
      ry = 0
    ) => {
      childHelper.position.set(px, py, pz);
      childHelper.rotation.set(0, ry, 0);
      childHelper.scale.setScalar(1);
      childHelper.updateMatrix();
      worldMat.multiplyMatrices(parentHelper.matrix, childHelper.matrix);
      inst.setMatrixAt(index, worldMat);
    };

    for (let dIdx = 0; dIdx < domeCount; dIdx++) {
      const spec = domeSpecs[dIdx];
      const gy = this.groundHeightAt(spec.x, spec.z);
      parentHelper.position.set(spec.x, gy, spec.z);
      parentHelper.rotation.set(0, spec.rotY, 0);
      parentHelper.scale.setScalar(spec.scale);
      parentHelper.updateMatrix();

      // Contact shadow, foundation plinth, core floor, glass dome canopy, airlock, doorway, mast
      setPartMatrix(shadowsInst, dIdx, 0, 0.04, 0);
      setPartMatrix(plinthsInst, dIdx, 0, 0.45, 0);
      setPartMatrix(coresInst, dIdx, 0, 0.95, 0);
      setPartMatrix(domesInst, dIdx, 0, 0.9, 0);
      for (let rIdx = 0; rIdx < 3; rIdx++) {
        setPartMatrix(ribsInst, dIdx * 3 + rIdx, 0, 0.9, 0, (rIdx * Math.PI) / 3);
      }
      setPartMatrix(airlocksInst, dIdx, 0, 1.1, 4.1);
      setPartMatrix(doorsInst, dIdx, 0, 1.05, 5.42);
      setPartMatrix(mastsInst, dIdx, 0, 5.6, 0);

      // Rotating telemetry dish stays as an individual animated pivot
      const dishMount = new THREE.Group();
      dishMount.position.set(spec.x, gy, spec.z);
      dishMount.rotation.y = spec.rotY;
      dishMount.scale.setScalar(spec.scale);
      const dishPivot = new THREE.Group();
      dishPivot.position.set(0, 6.65, 0);
      const dish = new THREE.Mesh(dishGeo, hullMat);
      dish.rotation.x = Math.PI * 0.35;
      dishPivot.add(dish);
      dishMount.add(dishPivot);
      this.radarMeshes.push(dishPivot);
      this.scene.add(dishMount);

      // Register solid colliders for habitat dome plinth/shell and protruding airlock tunnel
      this.staticColliders.push({
        x: spec.x,
        z: spec.z,
        radius: 4.65 * spec.scale,
        baseY: gy,
        topY: gy + 5.0 * spec.scale,
        standable: false,
      });
      const airlockDist = 4.1 * spec.scale;
      this.staticColliders.push({
        x: spec.x + Math.sin(spec.rotY) * airlockDist,
        z: spec.z + Math.cos(spec.rotY) * airlockDist,
        radius: 1.45 * spec.scale,
        baseY: gy,
        topY: gy + 2.35 * spec.scale,
        standable: false,
      });
    }

    const domeInstancedMeshes = [
      shadowsInst,
      plinthsInst,
      coresInst,
      domesInst,
      ribsInst,
      airlocksInst,
      doorsInst,
      mastsInst,
    ];
    for (const inst of domeInstancedMeshes) {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.scene.add(inst);
      this.disposables.push(inst);
    }

    // Central Observatory Beacon Monument (composite 5-part spire at center of plaza)
    const beaconGroup = new THREE.Group();
    const beaconGroundY = this.groundHeightAt(0, 0);
    beaconGroup.position.set(0, beaconGroundY, 0);

    const baseGeo = new THREE.CylinderGeometry(1.7, 2.2, 0.7, 16);
    const colGeo = new THREE.CylinderGeometry(0.32, 0.52, 5.8, 12);
    const ringGeo = new THREE.TorusGeometry(1.25, 0.08, 12, 32);
    const orbGeo = new THREE.OctahedronGeometry(0.58, 1);
    this.disposables.push(baseGeo, colGeo, ringGeo, orbGeo);

    const bBase = new THREE.Mesh(baseGeo, darkMetalMat);
    bBase.position.y = 0.35;
    bBase.castShadow = !this.isSoftwareGl;
    const bCol = new THREE.Mesh(colGeo, hullMat);
    bCol.position.y = 3.2;
    bCol.castShadow = !this.isSoftwareGl;
    const bRing = new THREE.Mesh(ringGeo, brassAccentMat);
    bRing.position.y = 6.35;
    bRing.rotation.x = Math.PI * 0.25;
    const bOrb = new THREE.Mesh(orbGeo, warmGlowMat);
    bOrb.position.y = 6.35;

    beaconGroup.add(bBase, bCol, bRing, bOrb);
    this.radarMeshes.push(bRing);
    this.scene.add(beaconGroup);

    // Solid beacon plinth (standable when jumping onto it) + central spire column
    this.staticColliders.push(
      {
        x: 0,
        z: 0,
        radius: 2.15,
        baseY: beaconGroundY,
        topY: beaconGroundY + 0.7,
        standable: true,
      },
      {
        x: 0,
        z: 0,
        radius: 0.56,
        baseY: beaconGroundY,
        topY: beaconGroundY + 7.2,
        standable: false,
      }
    );
  }

  private buildEnvironmentProps(rand: () => number): void {
    const isLush =
      this.planet.surfaceStyle === 'earth' || this.planet.surfaceStyle === 'temperate';
    const isIce = this.planet.surfaceStyle === 'ice';

    // Special iconic landmark on Dick Planet's northern horizon!
    if (this.planet.shapeVariant === 'phallic') {
      const rockMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(this.planet.palette[0]),
        roughness: 0.9,
        metalness: 0.06,
      });
      const capMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(this.planet.palette[2]),
        roughness: 0.68,
        metalness: 0.14,
      });
      const monument = new THREE.Group();
      const mx = 0;
      const mz = -44;
      monument.position.set(mx, this.groundHeightAt(mx, mz), mz);

      const lobeGeo = new THREE.SphereGeometry(6.2, 24, 24);
      const shaftGeo = new THREE.CylinderGeometry(4.4, 5.2, 18, 24);
      const domeGeo = new THREE.SphereGeometry(5.1, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.55);

      const l1 = new THREE.Mesh(lobeGeo, rockMat);
      l1.position.set(-5.2, 4.6, 0);
      const l2 = new THREE.Mesh(lobeGeo, rockMat);
      l2.position.set(5.2, 4.6, 0);
      const sh = new THREE.Mesh(shaftGeo, rockMat);
      sh.position.set(0, 12.0, 0);
      const dm = new THREE.Mesh(domeGeo, capMat);
      dm.position.set(0, 20.4, 0);

      // Snowcap perched on top of the northern horizon monument
      const snowMat = new THREE.MeshStandardMaterial({
        color: 0xf1f7fd,
        roughness: 0.42,
        metalness: 0.04,
      });
      const snowGeo = new THREE.SphereGeometry(5.25, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.38);
      const snowCrown = new THREE.Mesh(snowGeo, snowMat);
      snowCrown.position.set(0, 20.6, 0);

      monument.add(l1, l2, sh, dm, snowCrown);
      this.scene.add(monument);
      this.disposables.push(rockMat, capMat, snowMat, lobeGeo, shaftGeo, domeGeo, snowGeo);

      const mBaseY = monument.position.y;
      this.staticColliders.push(
        { x: mx - 5.2, z: mz, radius: 6.1, baseY: mBaseY, topY: mBaseY + 11.2, standable: false },
        { x: mx + 5.2, z: mz, radius: 6.1, baseY: mBaseY, topY: mBaseY + 11.2, standable: false },
        { x: mx, z: mz, radius: 5.25, baseY: mBaseY, topY: mBaseY + 26.0, standable: false }
      );

      // Periodic cryovolcanic snow-mist fountain from the northern summit
      const plumeCount = 40;
      const plumeGeo = new THREE.IcosahedronGeometry(0.42, 0);
      const plumeMat = new THREE.MeshStandardMaterial({
        color: 0xf4f9ff,
        roughness: 0.35,
        metalness: 0.04,
        transparent: true,
        opacity: 0.88,
      });
      const plumeMesh = new THREE.InstancedMesh(plumeGeo, plumeMat, plumeCount);
      plumeMesh.frustumCulled = false;
      const origin = new THREE.Vector3(mx, monument.position.y + 25.4, mz);
      const velocities = new Float32Array(plumeCount * 3);
      const positions = new Float32Array(plumeCount * 3);
      const ages = new Float32Array(plumeCount);
      const lifetimes = new Float32Array(plumeCount);
      const d = new THREE.Object3D();
      for (let i = 0; i < plumeCount; i++) {
        const ang = rand() * Math.PI * 2;
        const spread = 1.4 + rand() * 3.8;
        velocities[i * 3] = Math.cos(ang) * spread;
        velocities[i * 3 + 1] = 8.5 + rand() * 7.5;
        velocities[i * 3 + 2] = Math.sin(ang) * spread;
        lifetimes[i] = 1.8 + rand() * 1.4;
        ages[i] = rand() * lifetimes[i];
        positions[i * 3] = origin.x;
        positions[i * 3 + 1] = origin.y;
        positions[i * 3 + 2] = origin.z;
        d.position.copy(origin);
        d.scale.setScalar(0.01);
        d.updateMatrix();
        plumeMesh.setMatrixAt(i, d.matrix);
      }
      plumeMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(plumeMesh);
      this.disposables.push(plumeGeo, plumeMat);
      this.summitPlume = {
        mesh: plumeMesh,
        origin,
        velocities,
        positions,
        ages,
        lifetimes,
        count: plumeCount,
        dummy: d,
      };
    }

    if (this.isGasGiant) return;

    // Instanced rocks / trees / ice crystals around the settlement perimeter
    const count = 64;
    const dummy = new THREE.Object3D();
    const cA = new THREE.Color(isLush ? '#2f6e3e' : isIce ? '#9ad0f5' : this.planet.palette[0]);
    const cB = new THREE.Color(isLush ? '#588c46' : isIce ? '#d9f0ff' : this.planet.palette[1]);
    const tmpCol = new THREE.Color();

    if (isLush) {
      // Composite instanced trees (trunks + layered canopies)
      const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 2.2, 8);
      trunkGeo.translate(0, 1.1, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.92 });
      const canopyGeo = new THREE.ConeGeometry(1.45, 3.2, 9);
      canopyGeo.translate(0, 3.2, 0);
      const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
      const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, count);

      for (let i = 0; i < count; i++) {
        const angle = rand() * Math.PI * 2;
        const dist = 21 + rand() * 58;
        const x = Math.cos(angle) * dist;
        const z = Math.sin(angle) * dist;
        const y = this.groundHeightAt(x, z);
        const s = 0.82 + rand() * 0.55;

        dummy.position.set(x, y, z);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        const sy = s * (0.9 + rand() * 0.25);
        dummy.scale.set(s, sy, s);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        canopies.setMatrixAt(i, dummy.matrix);
        tmpCol.copy(cA).lerp(cB, rand());
        canopies.setColorAt(i, tmpCol);

        this.staticColliders.push({
          x,
          z,
          radius: 0.34 * s,
          baseY: y,
          topY: y + 4.8 * sy,
          standable: false,
        });
      }

      trunks.instanceMatrix.needsUpdate = true;
      canopies.instanceMatrix.needsUpdate = true;
      if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      canopies.computeBoundingSphere();
      this.scene.add(trunks, canopies);
      this.disposables.push(trunkGeo, trunkMat, canopyGeo, canopyMat);
    } else {
      // Geological boulders or crystal spires
      const propGeo = isIce
        ? new THREE.ConeGeometry(0.75, 3.4, 6)
        : new THREE.DodecahedronGeometry(1.0, 0);
      if (isIce) propGeo.translate(0, 1.7, 0);
      else propGeo.translate(0, 0.45, 0);

      const propMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: isIce ? 0.28 : 0.9,
        metalness: isIce ? 0.15 : 0.08,
        flatShading: true,
      });
      const mesh = new THREE.InstancedMesh(propGeo, propMat, count);

      for (let i = 0; i < count; i++) {
        const angle = rand() * Math.PI * 2;
        const dist = 20 + rand() * 62;
        const x = Math.cos(angle) * dist;
        const z = Math.sin(angle) * dist;
        const y = this.groundHeightAt(x, z);
        const s = 0.65 + rand() * 1.45;
        const sy = s * (0.7 + rand() * 0.8);

        dummy.position.set(x, y, z);
        dummy.rotation.set((rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.3);
        dummy.scale.set(s, sy, s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        tmpCol.copy(cA).lerp(cB, rand());
        mesh.setColorAt(i, tmpCol);

        this.staticColliders.push({
          x,
          z,
          radius: (isIce ? 0.72 : 0.85) * s,
          baseY: y,
          topY: y + (isIce ? 3.2 : 1.15) * sy,
          standable: !isIce,
        });
      }

      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.scene.add(mesh);
      this.disposables.push(propGeo, propMat);
    }
  }

  /**
   * Builds 18 composite animated people with procedural fabric/EVA suit, face, visor, and pack textures.
   */
  private buildPeople(
    rand: () => number,
    needsEvaSuit: boolean,
    shadowTex: THREE.CanvasTexture,
    maxAnisotropy: number
  ): void {
    const suitColors = needsEvaSuit
      ? ['#eef2f7', '#e8edf5', '#f59e0b', '#38bdf8', '#d97706']
      : ['#2563eb', '#0d9488', '#d97706', '#e11d48', '#4f46e5', '#15803d', '#b45309'];
    const skinTones = ['#f2c9a8', '#d9a47e', '#b57b52', '#7a4b31', '#e8b994'];
    const pantsColor = needsEvaSuit ? '#cbd5e1' : '#1e293b';

    // Shared geometries across all colonists (thetaStart = PI and phiStart = -PI/2 align UV u=0.5 on +Z front)
    const torsoGeo = new THREE.CylinderGeometry(0.21, 0.18, 0.58, 16, 1, false, Math.PI, Math.PI * 2);
    const packGeo = new THREE.BoxGeometry(0.28, 0.38, 0.16);
    const headGeo = new THREE.SphereGeometry(0.16, 20, 16, -Math.PI * 0.5, Math.PI * 2);
    const helmetGeo = new THREE.SphereGeometry(0.21, 18, 14);
    const visorGeo = new THREE.SphereGeometry(
      0.195,
      16,
      14,
      -Math.PI * 0.35,
      Math.PI * 0.7,
      Math.PI * 0.28,
      Math.PI * 0.38
    );
    const limbGeo = new THREE.CylinderGeometry(0.062, 0.055, 0.52, 10);
    const gloveGeo = new THREE.SphereGeometry(0.058, 10, 8);
    const bootGeo = new THREE.BoxGeometry(0.12, 0.1, 0.22);
    const shadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
    shadowGeo.rotateX(-Math.PI / 2);
    const proxyGeo = new THREE.CylinderGeometry(0.45, 0.45, 1.9, 8);
    this.disposables.push(
      torsoGeo,
      packGeo,
      headGeo,
      helmetGeo,
      visorGeo,
      limbGeo,
      gloveGeo,
      bootGeo,
      shadowGeo,
      proxyGeo
    );

    const pantsTex = createPantsTexture(pantsColor, needsEvaSuit, maxAnisotropy);
    const visorTex = createVisorTexture(maxAnisotropy);
    const packTex = createPackTexture(maxAnisotropy);

    const pantsMat = new THREE.MeshStandardMaterial({
      map: pantsTex,
      roughness: 0.78,
      metalness: needsEvaSuit ? 0.08 : 0.02,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: 0x1e2430,
      roughness: 0.58,
      metalness: 0.24,
    });
    const visorMat = this.isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          map: visorTex,
          metalness: 0.85,
          roughness: 0.16,
        })
      : new THREE.MeshPhysicalMaterial({
          map: visorTex,
          metalness: 0.88,
          roughness: 0.12,
          clearcoat: 0.85,
        });
    const packMat = new THREE.MeshStandardMaterial({
      map: packTex,
      roughness: 0.48,
      metalness: 0.42,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    });
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(pantsMat, bootMat, visorMat, packMat, shadowMat, proxyMat);

    // Pre-generate textured suit & face material sets (5 suits + 5 faces)
    const suitMaterials = suitColors.map((hex) => {
      const { map, bumpMap } = createSuitTextures(hex, needsEvaSuit, maxAnisotropy);
      const sleeveMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex),
        roughness: needsEvaSuit ? 0.56 : 0.76,
        metalness: needsEvaSuit ? 0.12 : 0.03,
      });
      const torsoMat = new THREE.MeshStandardMaterial({
        map,
        bumpMap,
        bumpScale: 0.03,
        roughness: needsEvaSuit ? 0.54 : 0.76,
        metalness: needsEvaSuit ? 0.14 : 0.04,
      });
      this.disposables.push(sleeveMat, torsoMat);
      return { torsoMat, sleeveMat };
    });

    const skinMaterials = skinTones.map((hex, idx) => {
      const faceTex = createFaceTexture(hex, idx, maxAnisotropy);
      const faceMat = new THREE.MeshStandardMaterial({
        map: faceTex,
        roughness: 0.68,
        metalness: 0.02,
      });
      const handMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(needsEvaSuit ? '#475569' : hex),
        roughness: 0.66,
      });
      this.disposables.push(faceMat, handMat);
      return { faceMat, handMat };
    });

    const hairGeo = new THREE.SphereGeometry(0.168, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54);
    const hairMaterials = [0x2b1f18, 0x593a24, 0x1a1c24].map(
      (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 })
    );
    const iceBlockGeo = new THREE.BoxGeometry(0.76, 1.82, 0.68);
    const iceBlockMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.45,
      roughness: 0.14,
      metalness: 0.1,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.disposables.push(hairGeo, ...hairMaterials, iceBlockGeo, iceBlockMat);

    const count = 12;
    for (let i = 0; i < count; i++) {
      const root = new THREE.Group();
      const suitSet = suitMaterials[i % suitMaterials.length];
      const skinSet = skinMaterials[i % skinMaterials.length];

      // Contact shadow stays flat on ground beneath standing or airborne ragdoll
      const shadow = new THREE.Mesh(shadowGeo, shadowMat.clone());
      shadow.position.y = 0.03;
      this.disposables.push(shadow.material as THREE.Material);
      root.add(shadow);

      // Center-of-mass body pivot (y = 0.85) so bump leans & ragdoll tumbles rotate cleanly around hips
      const BODY_CENTER_Y = 0.85;
      const bodyPivot = new THREE.Group();
      bodyPivot.position.y = BODY_CENTER_Y;
      root.add(bodyPivot);

      // Translucent Cryo ice casing (visible when frozen by Cryo Ray)
      const iceBlock = new THREE.Mesh(iceBlockGeo, iceBlockMat);
      iceBlock.position.y = 0.08;
      iceBlock.visible = false;
      bodyPivot.add(iceBlock);

      // Torso (world y = 0.96 -> local +0.11)
      const torso = new THREE.Mesh(torsoGeo, suitSet.torsoMat);
      torso.position.y = 0.96 - BODY_CENTER_Y;
      torso.castShadow = !this.isSoftwareGl;
      bodyPivot.add(torso);

      // Life-support pack / field pack
      const pack = new THREE.Mesh(packGeo, packMat);
      pack.position.set(0, 0.98 - BODY_CENTER_Y, -0.19);
      bodyPivot.add(pack);

      // Head + Helmet/Visor or Hair cap
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 1.44 - BODY_CENTER_Y, 0);
      if (needsEvaSuit) {
        const helmet = new THREE.Mesh(helmetGeo, suitSet.sleeveMat);
        helmet.castShadow = !this.isSoftwareGl;
        const visor = new THREE.Mesh(visorGeo, visorMat);
        visor.rotation.y = Math.PI * 0.5;
        visor.position.z = 0.03;
        headGroup.add(helmet, visor);
      } else {
        const head = new THREE.Mesh(headGeo, skinSet.faceMat);
        head.castShadow = !this.isSoftwareGl;
        const hair = new THREE.Mesh(hairGeo, hairMaterials[i % hairMaterials.length]);
        hair.position.y = 0.025;
        headGroup.add(head, hair);
      }
      bodyPivot.add(headGroup);

      // Left & Right Arms + Gloves/Hands pivoted at shoulders
      const leftArmPivot = new THREE.Group();
      leftArmPivot.position.set(-0.27, 1.18 - BODY_CENTER_Y, 0);
      const lArm = new THREE.Mesh(limbGeo, suitSet.sleeveMat);
      lArm.position.y = -0.24;
      const lHand = new THREE.Mesh(gloveGeo, skinSet.handMat);
      lHand.position.y = -0.52;
      leftArmPivot.add(lArm, lHand);
      bodyPivot.add(leftArmPivot);

      const rightArmPivot = new THREE.Group();
      rightArmPivot.position.set(0.27, 1.18 - BODY_CENTER_Y, 0);
      const rArm = new THREE.Mesh(limbGeo, suitSet.sleeveMat);
      rArm.position.y = -0.24;
      const rHand = new THREE.Mesh(gloveGeo, skinSet.handMat);
      rHand.position.y = -0.52;
      rightArmPivot.add(rArm, rHand);
      bodyPivot.add(rightArmPivot);

      // Left & Right Legs + Boots pivoted at hips
      const leftLegPivot = new THREE.Group();
      leftLegPivot.position.set(-0.1, 0.64 - BODY_CENTER_Y, 0);
      const lLeg = new THREE.Mesh(limbGeo, pantsMat);
      lLeg.position.y = -0.28;
      const lBoot = new THREE.Mesh(bootGeo, bootMat);
      lBoot.position.set(0, -0.58, 0.04);
      leftLegPivot.add(lLeg, lBoot);
      bodyPivot.add(leftLegPivot);

      const rightLegPivot = new THREE.Group();
      rightLegPivot.position.set(0.1, 0.64 - BODY_CENTER_Y, 0);
      const rLeg = new THREE.Mesh(limbGeo, pantsMat);
      rLeg.position.y = -0.28;
      const rBoot = new THREE.Mesh(bootGeo, bootMat);
      rBoot.position.set(0, -0.58, 0.04);
      rightLegPivot.add(rLeg, rBoot);
      bodyPivot.add(rightLegPivot);

      // Place person inside settlement zone, guaranteed clear of structures
      let px = 0;
      let pz = 6;
      for (let attempt = 0; attempt < 16; attempt++) {
        const angle = (i / count) * Math.PI * 2 + rand() * 0.7;
        const radius = 3.8 + rand() * 13.5;
        const cx = Math.cos(angle) * radius;
        const cz = Math.sin(angle) * radius;
        if (isSurfacePointClear(cx, cz, COLONIST_RADIUS + 0.25, this.staticColliders)) {
          px = cx;
          pz = cz;
          break;
        }
      }
      const spawnPos = new THREE.Vector2(px, pz);
      resolveAgent2DCollisions(spawnPos, COLONIST_RADIUS, this.staticColliders);
      px = spawnPos.x;
      pz = spawnPos.y;
      const py = this.groundHeightAt(px, pz);
      root.position.set(px, py, pz);

      const info: SurfacePersonInfo = {
        id: `person-${i}`,
        name: NAMES[i % NAMES.length],
        role: ROLES[i % ROLES.length],
        quote: buildColonistQuote(this.planet, this.star, i),
      };

      // Tap proxy on Layer 1
      const proxy = new THREE.Mesh(proxyGeo, proxyMat);
      proxy.position.y = 0.95 - BODY_CENTER_Y;
      proxy.layers.set(1);
      proxy.userData = { personIndex: i };
      bodyPivot.add(proxy);
      this.personProxies.push(proxy);

      this.scene.add(root);

      const initYaw = rand() * Math.PI * 2;
      const target = this.pickClearStrollTarget(rand);
      this.people.push({
        info,
        root,
        bodyPivot,
        shadow,
        iceBlock,
        leftLegPivot,
        rightLegPivot,
        leftArmPivot,
        rightArmPivot,
        headGroup,
        pos: spawnPos,
        target,
        speed: 1.15 + rand() * 0.65,
        pauseTimer: rand() * 3.0,
        walkPhase: rand() * Math.PI * 2,
        waveTimer: 0,
        facingYaw: initYaw,
        bumpCooldown: 0,
        physics: createNpcPhysicsState(px, py, pz, initYaw),
      });

      this.personColliders.push({
        x: px,
        z: pz,
        radius: COLONIST_RADIUS,
        baseY: py,
        topY: py + 1.75,
        standable: false,
      });
    }
  }

  private pickClearStrollTarget(rng: () => number = Math.random): THREE.Vector2 {
    for (let attempt = 0; attempt < 12; attempt++) {
      const a = rng() * Math.PI * 2;
      const r = 3.4 + rng() * 16.5;
      const tx = Math.cos(a) * r;
      const tz = Math.sin(a) * r;
      if (isSurfacePointClear(tx, tz, COLONIST_RADIUS + 0.35, this.staticColliders)) {
        return new THREE.Vector2(tx, tz);
      }
    }
    return new THREE.Vector2(0, 8.5);
  }

  private updatePeople(deltaSec: number): void {
    const dt = Math.min(deltaSec, 0.06);
    const gFactor = THREE.MathUtils.clamp(this.planet.surfaceGravityG, 0.32, 2.2);
    const gravity = 15.5 * (0.45 + gFactor * 0.55);
    const maxR = this.isGasGiant ? 31.0 : 52.0;

    for (const dish of this.radarMeshes) {
      dish.rotation.y += dt * 0.45;
    }

    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      const ph = p.physics;
      p.iceBlock.visible = ph.frozenTimer > 0;
      if (p.bumpCooldown > 0) p.bumpCooldown = Math.max(0, p.bumpCooldown - dt);

      // 1. Check physical player bump / sprint-tackle against standing or stumbling colonists
      if (ph.mode !== 'ragdoll') {
        const pxDx = p.pos.x - this.playerPos.x;
        const pxDz = p.pos.y - this.playerPos.z;
        const bumpReach = COLONIST_RADIUS + PLAYER_RADIUS + 0.24;
        const pDistSq = pxDx * pxDx + pxDz * pxDz;
        if (pDistSq < bumpReach * bumpReach && p.bumpCooldown <= 0) {
          const bump = computeNpcBumpImpulse(
            p.pos.x,
            p.pos.y,
            this.playerPos.x,
            this.playerPos.z,
            this.playerSpeedVx,
            this.playerSpeedVz
          );
          if (bump.triggered) {
            p.waveTimer = 0;
            p.pauseTimer = 0.5;
            p.bumpCooldown = 0.38;
            ph.x = p.pos.x;
            ph.z = p.pos.y;
            ph.y = this.groundHeightAt(p.pos.x, p.pos.y);
            ph.bodyYaw = p.facingYaw;

            if (bump.escalatedToRagdoll) {
              triggerNpcRagdoll(
                ph,
                bump.pushVx * 1.15,
                4.8 + bump.intensity * 3.4,
                bump.pushVz * 1.15,
                (i * 0.37) % 1
              );
              this.ragdollsTotal++;
              this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.28);
              this.weaponFx.spawnRing(ph.x, ph.y + 0.85, ph.z, 0xfbbf24, 0.25, 1.85, 0.32, 0.85);
              playWeaponSfx('npc-ragdoll');
              this.syncDataset();
            } else {
              applyNpcBump(ph, bump.pushVx, bump.pushVz, bump.intensity);
              this.bumpsTotal++;
              this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.08 * bump.intensity);
              this.weaponFx.spawnRing(ph.x, ph.y + 0.85, ph.z, 0xe2e8f0, 0.2, 1.25, 0.26, 0.65);
              playWeaponSfx('npc-bump');
              this.syncDataset();
            }
          }
        }
      }

      // 2. Active physics states: Bumped stumble, full 3D Ragdoll flight/sprawl, or Stand-up recovery
      if (ph.mode !== 'walk') {
        const { bouncedGround, bouncedWall } = stepNpcPhysics(
          ph,
          dt,
          gravity,
          (x, z) => this.groundHeightAt(x, z),
          this.staticColliders,
          COLONIST_RADIUS,
          maxR
        );

        if (bouncedGround) {
          const gy = this.groundHeightAt(ph.x, ph.z);
          this.weaponFx.spawnRing(ph.x, gy + 0.05, ph.z, 0xd4d4d8, 0.22, 1.45, 0.28, 0.52);
          playWeaponSfx('npc-bump');
        }
        if (bouncedWall) {
          this.weaponFx.spawnRing(ph.x, ph.y + 0.7, ph.z, 0xf59e0b, 0.2, 1.3, 0.24, 0.65);
          playWeaponSfx('npc-bump');
        }

        // Flying ragdoll can bowl over other standing colonists!
        if (ph.mode === 'ragdoll') {
          const flySpeed = Math.hypot(ph.vx, ph.vz);
          if (flySpeed > 3.6) {
            for (let j = 0; j < this.people.length; j++) {
              if (j === i) continue;
              const other = this.people[j];
              if (other.physics.mode === 'ragdoll' || other.bumpCooldown > 0) continue;
              const ox = other.pos.x - ph.x;
              const oz = other.pos.y - ph.z;
              const dSq = ox * ox + oz * oz;
              if (dSq < 0.92 * 0.92 && Math.abs(ph.y - other.root.position.y) < 1.55) {
                other.bumpCooldown = 0.45;
                other.physics.x = other.pos.x;
                other.physics.z = other.pos.y;
                other.physics.y = this.groundHeightAt(other.pos.x, other.pos.y);
                other.physics.bodyYaw = other.facingYaw;
                if (flySpeed > 7.5) {
                  triggerNpcRagdoll(other.physics, ph.vx * 0.72, 3.6, ph.vz * 0.72, (j * 0.29) % 1);
                  this.ragdollsTotal++;
                  playWeaponSfx('npc-ragdoll');
                } else {
                  applyNpcBump(other.physics, ph.vx * 0.78, ph.vz * 0.78, 0.8);
                  this.bumpsTotal++;
                  playWeaponSfx('npc-bump');
                }
                this.weaponFx.spawnRing(
                  other.physics.x,
                  other.physics.y + 0.8,
                  other.physics.z,
                  0xfbbf24,
                  0.2,
                  1.4,
                  0.26,
                  0.7
                );
              }
            }
          }
        }

        // Sync Three.js transforms & articulated limb joints
        p.pos.set(ph.x, ph.z);
        const gy = this.groundHeightAt(ph.x, ph.z);
        p.root.position.set(ph.x, ph.y, ph.z);
        p.root.rotation.y = ph.bodyYaw;
        p.facingYaw = ph.bodyYaw;

        // When sprawled flat on the floor, lower bodyPivot center closer to ground so torso lies on terrain
        const supineBlend =
          ph.mode === 'ragdoll'
            ? Math.min(1, Math.abs(Math.sin(ph.bodyPitch)) + Math.abs(Math.sin(ph.bodyRoll)) * 0.7)
            : ph.mode === 'recovering'
              ? 1 - ph.recoverProgress
              : 0;
        p.bodyPivot.position.y = THREE.MathUtils.lerp(0.85, 0.26, supineBlend);
        p.bodyPivot.rotation.set(ph.bodyPitch, 0, ph.bodyRoll, 'YXZ');

        p.leftArmPivot.rotation.set(ph.leftArm.pitch, 0, ph.leftArm.roll);
        p.rightArmPivot.rotation.set(ph.rightArm.pitch, 0, ph.rightArm.roll);
        p.leftLegPivot.rotation.set(ph.leftLeg.pitch, 0, ph.leftLeg.roll);
        p.rightLegPivot.rotation.set(ph.rightLeg.pitch, 0, ph.rightLeg.roll);
        p.headGroup.rotation.set(ph.head.pitch, 0, ph.head.roll);

        // Keep contact shadow pinned flat on terrain below flying ragdoll
        const altitude = Math.max(0, ph.y - gy);
        p.shadow.position.y = gy - ph.y + 0.03;
        const shadowScale = Math.max(0.45, 1 - altitude * 0.1);
        p.shadow.scale.setScalar(shadowScale);
        (p.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0.12,
          0.48 - altitude * 0.06
        );

        const pc = this.personColliders[i];
        if (pc) {
          pc.x = ph.x;
          pc.z = ph.z;
          pc.baseY = gy;
          pc.topY = ph.mode === 'ragdoll' ? gy + 0.45 : gy + 1.75;
        }

        if ((ph.mode as string) === 'walk') {
          p.bodyPivot.position.y = 0.85;
          p.bodyPivot.rotation.set(0, 0, 0);
          p.target.copy(this.pickClearStrollTarget());
          p.pauseTimer = 0.4;
        }
        continue;
      }

      // 3. Normal walking & waving state
      p.bodyPivot.position.y = 0.85;
      p.bodyPivot.rotation.set(0, 0, 0);
      p.shadow.position.y = 0.03;
      p.shadow.scale.setScalar(1);
      (p.shadow.material as THREE.MeshBasicMaterial).opacity = 0.48;
      p.leftArmPivot.rotation.z *= 0.85;
      p.leftLegPivot.rotation.z *= 0.85;
      p.rightLegPivot.rotation.z *= 0.85;
      p.headGroup.rotation.x *= 0.85;
      p.headGroup.rotation.z *= 0.85;

      if (p.waveTimer > 0) {
        p.waveTimer = Math.max(0, p.waveTimer - dt);
        const toPlayerYaw = Math.atan2(
          this.playerPos.x - p.pos.x,
          this.playerPos.z - p.pos.y
        );
        p.facingYaw += wrapAngleDelta(toPlayerYaw - p.facingYaw) * Math.min(1, dt * 8);
        p.root.rotation.y = p.facingYaw;

        p.leftLegPivot.rotation.x *= 0.85;
        p.rightLegPivot.rotation.x *= 0.85;
        p.leftArmPivot.rotation.x *= 0.85;
        p.rightArmPivot.rotation.x = -2.35;
        p.rightArmPivot.rotation.z = -0.35 + Math.sin(p.waveTimer * 12) * 0.35;
        continue;
      }

      p.rightArmPivot.rotation.z *= 0.85;

      if (p.pauseTimer > 0) {
        p.pauseTimer -= dt;
        p.leftLegPivot.rotation.x *= 0.88;
        p.rightLegPivot.rotation.x *= 0.88;
        p.leftArmPivot.rotation.x *= 0.88;
        p.rightArmPivot.rotation.x *= 0.88;
        p.headGroup.rotation.y = Math.sin(p.pauseTimer * 1.1) * 0.25;
        continue;
      }

      const dx = p.target.x - p.pos.x;
      const dz = p.target.y - p.pos.y;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.7) {
        p.pauseTimer = 1.6 + Math.random() * 3.2;
        const next = this.pickClearStrollTarget();
        p.target.copy(next);
        continue;
      }

      const step = Math.min(dist, p.speed * dt);
      p.pos.x += (dx / dist) * step;
      p.pos.y += (dz / dist) * step;

      // Prevent colonists from clipping into structures, other colonists, or the player
      const hitStatic = resolveAgent2DCollisions(p.pos, COLONIST_RADIUS, this.staticColliders);
      if (hitStatic) {
        const next = this.pickClearStrollTarget();
        p.target.copy(next);
      }

      // Soft separation from the player
      const pxDx = p.pos.x - this.playerPos.x;
      const pxDz = p.pos.y - this.playerPos.z;
      const minPlayerSep = COLONIST_RADIUS + PLAYER_RADIUS;
      const pDistSq = pxDx * pxDx + pxDz * pxDz;
      if (pDistSq > 1e-6 && pDistSq < minPlayerSep * minPlayerSep) {
        const pDist = Math.sqrt(pDistSq);
        const push = minPlayerSep - pDist;
        p.pos.x += (pxDx / pDist) * push;
        p.pos.y += (pxDz / pDist) * push;
        resolveAgent2DCollisions(p.pos, COLONIST_RADIUS, this.staticColliders);
      }

      // NPC-to-NPC physical bump & separation
      for (let j = 0; j < i; j++) {
        const other = this.people[j];
        if (other.physics.mode === 'ragdoll') continue;
        const ox = p.pos.x - other.pos.x;
        const oz = p.pos.y - other.pos.y;
        const minPair = COLONIST_RADIUS * 2.12;
        const oDistSq = ox * ox + oz * oz;
        if (oDistSq > 1e-6 && oDistSq < minPair * minPair) {
          const oDist = Math.sqrt(oDistSq);
          const halfPush = (minPair - oDist) * 0.5;
          const nx = ox / oDist;
          const nz = oz / oDist;
          p.pos.x += nx * halfPush;
          p.pos.y += nz * halfPush;
          other.pos.x -= nx * halfPush;
          other.pos.y -= nz * halfPush;

          // Subtle physical shoulder bump between strolling NPCs
          if (p.bumpCooldown <= 0 && other.bumpCooldown <= 0) {
            p.bumpCooldown = 1.4;
            other.bumpCooldown = 1.4;
            p.physics.x = p.pos.x;
            p.physics.z = p.pos.y;
            p.physics.y = this.groundHeightAt(p.pos.x, p.pos.y);
            p.physics.bodyYaw = p.facingYaw;
            applyNpcBump(p.physics, nx * 2.1, nz * 2.1, 0.25);

            other.physics.x = other.pos.x;
            other.physics.z = other.pos.y;
            other.physics.y = this.groundHeightAt(other.pos.x, other.pos.y);
            other.physics.bodyYaw = other.facingYaw;
            applyNpcBump(other.physics, -nx * 2.1, -nz * 2.1, 0.25);
            this.bumpsTotal++;
            this.weaponFx.spawnRing(
              (p.pos.x + other.pos.x) * 0.5,
              p.physics.y + 0.9,
              (p.pos.y + other.pos.y) * 0.5,
              0xe2e8f0,
              0.15,
              0.85,
              0.22,
              0.42
            );
          }
        }
      }

      const gy = this.groundHeightAt(p.pos.x, p.pos.y);
      p.root.position.set(p.pos.x, gy, p.pos.y);
      ph.x = p.pos.x;
      ph.y = gy;
      ph.z = p.pos.y;
      ph.bodyYaw = p.facingYaw;

      const pc = this.personColliders[i];
      if (pc) {
        pc.x = p.pos.x;
        pc.z = p.pos.y;
        pc.baseY = gy;
        pc.topY = gy + 1.75;
      }

      const moveYaw = Math.atan2(dx, dz);
      p.facingYaw += wrapAngleDelta(moveYaw - p.facingYaw) * Math.min(1, dt * 6);
      p.root.rotation.y = p.facingYaw;

      p.walkPhase += dt * p.speed * 4.4;
      const swing = Math.sin(p.walkPhase) * 0.55;
      p.leftLegPivot.rotation.x = swing;
      p.rightLegPivot.rotation.x = -swing;
      p.leftArmPivot.rotation.x = -swing * 0.75;
      p.rightArmPivot.rotation.x = swing * 0.75;
      p.headGroup.rotation.y *= 0.9;
    }

    // Domino bowling: fast-flying ragdolls or sliding frozen NPCs knock over bystanders!
    for (let i = 0; i < this.people.length; i++) {
      const striker = this.people[i];
      const sm = striker.physics.mode;
      if (sm !== 'ragdoll' && !(sm === 'bumped' && striker.physics.frozenTimer > 0)) continue;
      for (let j = 0; j < this.people.length; j++) {
        if (i === j) continue;
        const victim = this.people[j];
        if (victim.physics.mode === 'ragdoll') continue;
        victim.physics.x = victim.pos.x;
        victim.physics.z = victim.pos.y;
        victim.physics.y = Math.max(victim.root.position.y, this.groundHeightAt(victim.pos.x, victim.pos.y));
        if (applyRagdollDominoCollision(striker.physics, victim.physics)) {
          this.ragdollsTotal++;
          playWeaponSfx('npc-ragdoll');
        }
      }
    }
  }

  public setSurfaceWeapon(weaponId: SurfaceWeaponId): void {
    this.activeWeapon = weaponId;
    this.weaponViewmodel?.setWeapon(weaponId === 'none' ? null : weaponId);
    this.container.dataset.weaponViewmodel = weaponId;
    this.container.dataset.viewmodelReady = 'false';
    if (weaponId === 'none') {
      this.isMouseFiring = false;
      this.isButtonFiring = false;
      this.isKeyFiring = false;
    }
    if (this.renderer?.domElement) {
      this.renderer.domElement.style.cursor = weaponId === 'none' ? 'grab' : 'crosshair';
    }
  }

  public setFireHeld(held: boolean): void {
    this.isButtonFiring = held;
    if (held && this.activeWeapon !== 'none') {
      this.fireActiveWeapon(false);
    }
  }

  public resetColonists(): void {
    for (const p of this.people) {
      p.physics.frozenTimer = 0;
      p.iceBlock.visible = false;
      if (p.physics.mode === 'ragdoll' || p.physics.mode === 'bumped') {
        p.physics.mode = 'recovering';
        p.physics.recoverProgress = 0;
        p.physics.vx = 0;
        p.physics.vy = 0;
        p.physics.vz = 0;
      }
    }
    this.syncDataset();
  }

  public fireActiveWeapon(useCursorNdc = false): boolean {
    if (this.activeWeapon === 'none') return false;
    const spec = getSurfaceWeapon(this.activeWeapon);
    if (!spec) return false;

    const now = performance.now();
    if (now - this.lastFireMs < spec.cooldownSec * 1000) return false;
    this.lastFireMs = now;

    // Aim ray: live mouse cursor NDC on PC, center crosshair (0,0) on Mobile or F key
    if (useCursorNdc) {
      this.raycaster.setFromCamera(this.aimPointerNdc, this.camera);
    } else {
      _pointerNdc.set(0, 0);
      this.raycaster.setFromCamera(_pointerNdc, this.camera);
    }
    _boltDir.copy(this.raycaster.ray.direction).normalize();
    _camRight.crossVectors(_boltDir, _worldUp);
    if (_camRight.lengthSq() < 0.0001) _camRight.set(1, 0, 0);
    _camRight.normalize();

    this.shotsFiredTotal++;
    this.weaponViewmodel?.triggerFire();

    if (this.activeWeapon === 'pulse-blaster') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.05, _boltOrigin);
      this.weaponFx.spawnPulseBolt(_boltOrigin, _boltDir, spec.impulse, spec.radius, 0x38bdf8, 52);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.14);
      playWeaponSfx('pulse-blaster');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'scatter-shot') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.05, _boltOrigin);
      const orthoUp = new THREE.Vector3().crossVectors(_camRight, _boltDir).normalize();
      for (let k = 0; k < 7; k++) {
        const angle = (k / 7) * Math.PI * 2 + Math.random() * 0.35;
        const spread = k === 0 ? 0.015 : 0.07 + Math.random() * 0.065;
        const pelletDir = _boltDir
          .clone()
          .addScaledVector(_camRight, Math.cos(angle) * spread)
          .addScaledVector(orthoUp, Math.sin(angle) * spread * 0.75)
          .normalize();
        this.weaponFx.spawnPulseBolt(
          _boltOrigin,
          pelletDir,
          spec.impulse,
          spec.radius,
          0xfbbf24,
          56 + Math.random() * 10
        );
      }
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.34);
      playWeaponSfx('scatter-shot');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'anti-grav') {
      const planeY = this.groundHeightAt(this.playerPos.x, this.playerPos.z);
      let targetX = this.playerPos.x + _boltDir.x * 11;
      let targetZ = this.playerPos.z + _boltDir.z * 11;
      if (_boltDir.y < -0.05) {
        const tGround = THREE.MathUtils.clamp(
          (planeY - this.camera.position.y) / _boltDir.y,
          3.5,
          24
        );
        targetX = this.camera.position.x + _boltDir.x * tGround;
        targetZ = this.camera.position.z + _boltDir.z * tGround;
      }
      const targetY = this.groundHeightAt(targetX, targetZ);
      this.weaponFx.spawnAntiGravField(new THREE.Vector3(targetX, targetY, targetZ), spec.radius);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.18);
      playWeaponSfx('anti-grav');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'gravity-wave') {
      const feetY = this.playerPos.y - EYE_HEIGHT + 0.14;
      this.weaponFx.spawnRing(
        this.playerPos.x,
        feetY,
        this.playerPos.z,
        0xf59e0b,
        0.65,
        spec.radius,
        0.78,
        0.95
      );
      this.weaponFx.spawnRing(
        this.playerPos.x,
        feetY + 0.72,
        this.playerPos.z,
        0xfde68a,
        0.55,
        spec.radius * 0.88,
        0.66,
        0.82
      );
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.42);
      playWeaponSfx('gravity-wave');

      for (let i = 0; i < this.people.length; i++) {
        const p = this.people[i];
        const dx = p.pos.x - this.playerPos.x;
        const dz = p.pos.y - this.playerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= spec.radius) {
          const nx = dist > 0.01 ? dx / dist : Math.cos(i);
          const nz = dist > 0.01 ? dz / dist : Math.sin(i);
          const falloff = 1 - (dist / spec.radius) * 0.42;
          const speed = spec.impulse * falloff;
          p.physics.x = p.pos.x;
          p.physics.z = p.pos.y;
          p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
          p.physics.bodyYaw = p.facingYaw;
          triggerNpcRagdoll(
            p.physics,
            nx * speed,
            6.2 + falloff * 4.4,
            nz * speed,
            (i * 0.43) % 1
          );
          this.ragdollsTotal++;
        }
      }
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'vortex-gun') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 2.4, _boltOrigin);
      this.weaponFx.spawnVortexOrb(_boltOrigin, _boltDir, spec.radius, spec.impulse);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.24);
      playWeaponSfx('vortex-gun');
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'cryo-beam') {
      this.weaponViewmodel.getMuzzleWorldOrigin(this.camera, 1.15, _boltOrigin);

      let bestDist = spec.radius;
      let hitTarget: AnimatedPerson | null = null;
      for (let i = 0; i < this.people.length; i++) {
        const p = this.people[i];
        const px = p.pos.x - _boltOrigin.x;
        const py = p.root.position.y + 0.95 - _boltOrigin.y;
        const pz = p.pos.y - _boltOrigin.z;
        const proj = px * _boltDir.x + py * _boltDir.y + pz * _boltDir.z;
        if (proj < 0.5 || proj > bestDist) continue;
        const perpSq = px * px + py * py + pz * pz - proj * proj;
        if (perpSq < 1.75 * 1.75) {
          bestDist = proj;
          hitTarget = p;
        }
      }

      const endPoint = _boltOrigin.clone().addScaledVector(_boltDir, bestDist);
      this.weaponFx.spawnCryoBeam(_boltOrigin, endPoint);
      playWeaponSfx('cryo-beam');

      if (hitTarget) {
        hitTarget.physics.x = hitTarget.pos.x;
        hitTarget.physics.z = hitTarget.pos.y;
        hitTarget.physics.y = Math.max(
          hitTarget.root.position.y,
          this.groundHeightAt(hitTarget.pos.x, hitTarget.pos.y)
        );
        hitTarget.physics.bodyYaw = hitTarget.facingYaw;
        applyNpcFreeze(
          hitTarget.physics,
          _boltDir.x * spec.impulse,
          _boltDir.z * spec.impulse,
          4.5
        );
        hitTarget.iceBlock.visible = true;
        this.bumpsTotal++;
        playWeaponSfx('cryo-freeze');
        this.weaponFx.spawnRing(
          hitTarget.physics.x,
          hitTarget.physics.y + 0.85,
          hitTarget.physics.z,
          0x67e8f9,
          0.25,
          1.7,
          0.26,
          0.8
        );
      }
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.06);
      this.syncDataset();
      return true;
    }

    if (this.activeWeapon === 'meteor-strike') {
      // Intersect aim ray with approximate plaza height plane (or 16m ahead if looking up)
      const planeY = this.groundHeightAt(this.playerPos.x, this.playerPos.z);
      let targetX = this.playerPos.x + _boltDir.x * 14;
      let targetZ = this.playerPos.z + _boltDir.z * 14;
      if (_boltDir.y < -0.05) {
        const tGround = THREE.MathUtils.clamp(
          (planeY - this.camera.position.y) / _boltDir.y,
          3.5,
          32
        );
        targetX = this.camera.position.x + _boltDir.x * tGround;
        targetZ = this.camera.position.z + _boltDir.z * tGround;
      }
      const targetY = this.groundHeightAt(targetX, targetZ);
      this.weaponFx.spawnSkyMeteor(
        new THREE.Vector3(targetX, targetY, targetZ),
        spec.radius,
        spec.impulse
      );
      this.weaponFx.spawnRing(targetX, targetY + 0.08, targetZ, 0xfb923c, 0.4, spec.radius * 0.55, 0.44, 0.72);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.16);
      playWeaponSfx('meteor-strike');
      this.syncDataset();
      return true;
    }

    // Force Shove (Repulsor): sweeping directional blast straight ahead along aim
    _camForward.copy(_boltDir);
    _camForward.y = 0;
    if (_camForward.lengthSq() < 0.0001) _camForward.set(0, 0, -1);
    _camForward.normalize();

    const waveX = this.playerPos.x + _camForward.x * 3.0;
    const waveZ = this.playerPos.z + _camForward.z * 3.0;
    this.weaponFx.spawnRing(
      waveX,
      this.playerPos.y - 0.55,
      waveZ,
      0xf43f5e,
      0.5,
      spec.radius * 0.72,
      0.52,
      0.92
    );
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.34);
    playWeaponSfx('force-shove');

    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      const dx = p.pos.x - this.playerPos.x;
      const dz = p.pos.y - this.playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= spec.radius && dist > 0.01) {
        const dot = (dx / dist) * _camForward.x + (dz / dist) * _camForward.z;
        if (dot > 0.2 || dist < 2.6) {
          const falloff = 1 - (dist / spec.radius) * 0.35;
          p.physics.x = p.pos.x;
          p.physics.z = p.pos.y;
          p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
          p.physics.bodyYaw = p.facingYaw;
          triggerNpcRagdoll(
            p.physics,
            _camForward.x * spec.impulse * falloff + (dx / dist) * 2.5,
            5.4 + falloff * 3.6,
            _camForward.z * spec.impulse * falloff + (dz / dist) * 2.5,
            (i * 0.61) % 1
          );
          this.ragdollsTotal++;
        }
      }
    }
    this.syncDataset();
    return true;
  }

  private handleVortexPull = (orbPos: THREE.Vector3, radius: number, dt: number): void => {
    let anyNewlyPulled = false;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      const wasWalking = p.physics.mode === 'walk' || p.physics.mode === 'bumped';
      if (wasWalking) {
        p.physics.x = p.pos.x;
        p.physics.z = p.pos.y;
        p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
        p.physics.bodyYaw = p.facingYaw;
      }
      const pulled = applyVortexPullToNpc(
        p.physics,
        orbPos.x,
        orbPos.y,
        orbPos.z,
        radius,
        29,
        dt
      );
      if (pulled && wasWalking) {
        this.ragdollsTotal++;
        anyNewlyPulled = true;
      }
    }
    if (anyNewlyPulled) {
      playWeaponSfx('npc-ragdoll');
      this.syncDataset();
    }
  };

  private handleRadialExplosion = (
    center: THREE.Vector3,
    radius: number,
    impulse: number
  ): void => {
    let launchedAny = false;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      const dx = p.pos.x - center.x;
      const dz = p.pos.y - center.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= radius) {
        const falloff = 1 - (dist / radius) * 0.4;
        const nx = dist > 0.05 ? dx / dist : Math.cos(i);
        const nz = dist > 0.05 ? dz / dist : Math.sin(i);
        p.physics.x = p.pos.x;
        p.physics.z = p.pos.y;
        p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
        p.physics.bodyYaw = p.facingYaw;
        triggerNpcRagdoll(
          p.physics,
          nx * impulse * falloff,
          7.2 + falloff * 5.2,
          nz * impulse * falloff,
          (i * 0.47) % 1
        );
        this.ragdollsTotal++;
        launchedAny = true;
      }
    }
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.55);
    playWeaponSfx('meteor-impact');
    if (launchedAny) {
      this.syncDataset();
    }
  };

  private handleAntiGravLift = (center: THREE.Vector3, radius: number, dt: number): void => {
    const gFactor = THREE.MathUtils.clamp(this.planet.surfaceGravityG, 0.32, 2.2);
    const gravityAccel = 15.5 * (0.45 + gFactor * 0.55);
    let liftedNew = false;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      const wasRagdoll = p.physics.mode === 'ragdoll';
      if (!wasRagdoll) {
        p.physics.x = p.pos.x;
        p.physics.z = p.pos.y;
        p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
        p.physics.bodyYaw = p.facingYaw;
      }
      const lifted = applyAntiGravToNpc(
        p.physics,
        center.x,
        center.y,
        center.z,
        radius,
        gravityAccel,
        dt
      );
      if (lifted && !wasRagdoll) {
        this.ragdollsTotal++;
        liftedNew = true;
      }
    }
    if (liftedNew) {
      this.syncDataset();
    }
  };

  private checkSurfaceBoltHit = (
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    impulse: number,
    splashRadius: number
  ): boolean => {
    // Check direct hit on any colonist
    let directHit = false;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      const dx = pos.x - p.pos.x;
      const dz = pos.z - p.pos.y;
      const py = p.root.position.y;
      if (dx * dx + dz * dz < 0.78 * 0.78 && pos.y >= py - 0.1 && pos.y <= py + 1.9) {
        directHit = true;
        break;
      }
    }

    // Check hit against static structures (biodomes, beacon, boulders, monument)
    let hitWall = false;
    if (!directHit) {
      for (let i = 0; i < this.staticColliders.length; i++) {
        const c = this.staticColliders[i];
        if (pos.y < c.baseY || pos.y > c.topY) continue;
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        if (dx * dx + dz * dz <= c.radius * c.radius) {
          hitWall = true;
          break;
        }
      }
    }

    if (!directHit && !hitWall) return false;

    // Apply radial kinetic blast to every colonist within splashRadius!
    const vLen = Math.max(0.01, Math.hypot(vel.x, vel.z));
    const vxDir = vel.x / vLen;
    const vzDir = vel.z / vLen;
    let launchedAny = false;

    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      const dx = p.pos.x - pos.x;
      const dz = p.pos.y - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= splashRadius) {
        const falloff = 1 - (dist / splashRadius) * 0.45;
        const nx = dist > 0.05 ? dx / dist : vxDir;
        const nz = dist > 0.05 ? dz / dist : vzDir;
        p.physics.x = p.pos.x;
        p.physics.z = p.pos.y;
        p.physics.y = Math.max(p.root.position.y, this.groundHeightAt(p.pos.x, p.pos.y));
        p.physics.bodyYaw = p.facingYaw;
        triggerNpcRagdoll(
          p.physics,
          (nx * 0.6 + vxDir * 0.55) * impulse * falloff,
          5.6 + falloff * 3.8,
          (nz * 0.6 + vzDir * 0.55) * impulse * falloff,
          (i * 0.53) % 1
        );
        this.ragdollsTotal++;
        launchedAny = true;
      }
    }
    if (launchedAny) {
      playWeaponSfx('npc-ragdoll');
      this.syncDataset();
    }
    return true;
  };

  public setMovePadInput(forward: number, right: number): void {
    this.padForward = THREE.MathUtils.clamp(forward, -1, 1);
    this.padRight = THREE.MathUtils.clamp(right, -1, 1);
  }

  public triggerJump(): void {
    if (!this.isGrounded) return;
    const gFactor = THREE.MathUtils.clamp(this.planet.surfaceGravityG, 0.32, 2.2);
    // Low-gravity worlds feel playfully floatier
    this.verticalVel = 6.8 + (1.0 - Math.min(1.0, gFactor)) * 2.4;
    this.isGrounded = false;
    playWeaponSfx('jump');
  }

  private updatePlayer(deltaSec: number): void {
    const dt = Math.min(deltaSec, 0.05);
    this.elapsedTime += dt;
    const lookAlpha = this.isSoftwareGl ? 1 : 1 - Math.exp(-16 * dt);

    // Optional Q/E keyboard view yaw rotation for desktop convenience
    const keyTurn =
      (this.pressedKeys.has('KeyQ') ? 1 : 0) - (this.pressedKeys.has('KeyE') ? 1 : 0);
    if (keyTurn !== 0) {
      this.targetYaw += keyTurn * 2.1 * dt;
    }

    this.yaw += wrapAngleDelta(this.targetYaw - this.yaw) * lookAlpha;
    this.pitch += (this.targetPitch - this.pitch) * lookAlpha;
    let shakeYaw = 0;
    let shakePitch = 0;
    let shakeRoll = 0;
    if (this.cameraTrauma > 0.001) {
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.9);
      const shake = this.cameraTrauma * this.cameraTrauma * 0.035;
      const t = this.elapsedTime * 54;
      shakeYaw = Math.sin(t * 1.4) * shake;
      shakePitch = Math.cos(t * 1.8) * shake;
      shakeRoll = Math.sin(t * 2.2) * shake * 1.25;
    }
    _euler.set(this.pitch + shakePitch, this.yaw + shakeYaw, shakeRoll, 'YXZ');
    this.camera.quaternion.setFromEuler(_euler);

    // Combine keyboard (WASD / Arrows) and GUI Thumb D-Pad inputs
    const keyForward =
      (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp') ? 1 : 0) -
      (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown') ? 1 : 0);
    const keyRight =
      (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight') ? 1 : 0) -
      (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft') ? 1 : 0);

    const forward = THREE.MathUtils.clamp(keyForward + this.padForward, -1, 1);
    const right = THREE.MathUtils.clamp(keyRight + this.padRight, -1, 1);

    if (Math.abs(forward) > 0.02 || Math.abs(right) > 0.02) {
      this.camera.getWorldDirection(_camForward);
      _camForward.y = 0;
      if (_camForward.lengthSq() < 0.0001) _camForward.set(0, 0, -1);
      _camForward.normalize();
      _camRight.crossVectors(_camForward, _worldUp).normalize();

      _moveDir
        .set(0, 0, 0)
        .addScaledVector(_camForward, forward)
        .addScaledVector(_camRight, right);
      if (_moveDir.lengthSq() > 1) _moveDir.normalize();

      const sprint =
        this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight') ? 2.0 : 1.0;
      const walkSpeed = 7.4 * sprint;
      this.playerVel.lerp(_moveDir.multiplyScalar(walkSpeed), 1 - Math.exp(-10 * dt));
    } else {
      this.playerVel.multiplyScalar(Math.exp(-9 * dt));
      if (this.playerVel.lengthSq() < 0.001) this.playerVel.set(0, 0, 0);
    }

    const prevX = this.playerPos.x;
    const prevZ = this.playerPos.z;
    // Capture approach velocity BEFORE solid-collider clamping so head-on bumps & sprint tackles register cleanly
    this.playerSpeedVx = this.playerVel.x;
    this.playerSpeedVz = this.playerVel.z;
    this.movePlayerHorizontal(this.playerVel.x * dt, this.playerVel.z * dt);

    const movedDist = Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ);
    const isSprinting =
      this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight');
    if (this.isGrounded && movedDist > 0.001) {
      this.walkBobPhase += Math.min(0.6, movedDist * 1.45);
    }
    const step = advanceFootstepCadence(
      this.footstepDist,
      movedDist,
      this.isGrounded,
      isSprinting
    );
    this.footstepDist = step.nextDistance;
    if (step.triggered) {
      playWeaponSfx('footstep');
    }

    const groundY = Math.max(
      this.groundHeightAt(this.playerPos.x, this.playerPos.z),
      this.currentSupportY
    );
    const bob = this.isGrounded
      ? Math.sin(this.walkBobPhase) * 0.045 * Math.min(1, this.playerVel.length() / 4)
      : 0;
    const floorEyeY = groundY + EYE_HEIGHT + bob;

    // If the player walks off a raised plinth/boulder, transition into gravity fall
    if (this.isGrounded && this.playerPos.y - floorEyeY > 0.35) {
      this.isGrounded = false;
    }

    if (!this.isGrounded) {
      const gFactor = THREE.MathUtils.clamp(this.planet.surfaceGravityG, 0.32, 2.2);
      const gravity = 15.5 * (0.45 + gFactor * 0.55);
      this.verticalVel -= gravity * dt;
      this.playerPos.y += this.verticalVel * dt;
      if (this.playerPos.y <= floorEyeY) {
        if (this.verticalVel < -2.2) {
          playWeaponSfx('land-impact');
        }
        this.playerPos.y = floorEyeY;
        this.verticalVel = 0;
        this.isGrounded = true;
      }
    } else {
      this.playerPos.y += (floorEyeY - this.playerPos.y) * Math.min(1, dt * 14);
    }

    this.camera.position.copy(this.playerPos);

    const nowMs = performance.now();
    if (nowMs - this.lastDatasetPushMs >= 150) {
      this.lastDatasetPushMs = nowMs;
      this.syncDataset();
    }
  }

  private syncDataset(): void {
    let activeRagdolls = 0;
    let activeBumps = 0;
    for (let i = 0; i < this.people.length; i++) {
      const m = this.people[i].physics.mode;
      if (m === 'ragdoll') activeRagdolls++;
      else if (m === 'bumped') activeBumps++;
    }
    this.container.dataset.playerPos = `${this.playerPos.x.toFixed(2)},${this.playerPos.y.toFixed(2)},${this.playerPos.z.toFixed(2)}`;
    this.container.dataset.ragdollCount = String(activeRagdolls);
    this.container.dataset.bumpCount = String(activeBumps);
    this.container.dataset.ragdollsTotal = String(this.ragdollsTotal);
    this.container.dataset.bumpsTotal = String(this.bumpsTotal);
    this.container.dataset.shotsFired = String(this.shotsFiredTotal);
  }

  private movePlayerHorizontal(dx: number, dz: number): void {
    const feetY = this.playerPos.y - EYE_HEIGHT;
    resolveSurfaceMovement(
      this.playerPos,
      this.playerVel,
      dx,
      dz,
      feetY,
      PLAYER_RADIUS,
      PLAYER_HEIGHT,
      this.staticColliders,
      this.collisionResult,
      this.personColliders
    );
    this.currentSupportY = this.collisionResult.supportY;
    this.clampPlayerBounds();
  }

  private updateSummitPlume(deltaSec: number): void {
    const sp = this.summitPlume;
    if (!sp) return;
    const dt = Math.min(deltaSec, 0.05);
    for (let i = 0; i < sp.count; i++) {
      sp.ages[i] += dt;
      if (sp.ages[i] >= sp.lifetimes[i]) {
        sp.ages[i] = 0;
        sp.positions[i * 3] = sp.origin.x;
        sp.positions[i * 3 + 1] = sp.origin.y;
        sp.positions[i * 3 + 2] = sp.origin.z;
      }
      const t = sp.ages[i];
      const life = sp.lifetimes[i];
      const frac = t / life;
      const vx = sp.velocities[i * 3];
      const vy = sp.velocities[i * 3 + 1];
      const vz = sp.velocities[i * 3 + 2];

      const px = sp.origin.x + vx * t;
      const py = sp.origin.y + vy * t - 4.2 * t * t;
      const pz = sp.origin.z + vz * t;

      const scale = Math.sin(Math.min(1, frac) * Math.PI) * 1.15;
      sp.dummy.position.set(px, py, pz);
      sp.dummy.scale.setScalar(Math.max(0.01, scale));
      sp.dummy.rotation.set(t * 1.8, t * 2.2, 0);
      sp.dummy.updateMatrix();
      sp.mesh.setMatrixAt(i, sp.dummy.matrix);
    }
    sp.mesh.instanceMatrix.needsUpdate = true;
  }

  private clampPlayerBounds(): void {
    const maxR = this.isGasGiant ? 31.5 : 54;
    const dist = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (dist > maxR) {
      const k = maxR / dist;
      this.playerPos.x *= k;
      this.playerPos.z *= k;
    }
  }

  private createRadialGlowTexture(colorHex: string): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const [r, g, b] = hexToRgb(colorHex);
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.24, `rgba(${r},${g},${b},0.65)`);
    grad.addColorStop(0.58, `rgba(${r},${g},${b},0.16)`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildAtmosphereParticles(
    rand: () => number,
    sky: ReturnType<typeof createSkyPalette>
  ): void {
    const s = this.planet.surfaceStyle;
    const count = this.isSoftwareGl ? 85 : 210;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);

    const isLava = s === 'lava';
    const isIce = s === 'ice' || s === 'uranus' || s === 'neptune' || s === 'subneptune';
    const isArid = s === 'mars' || s === 'venus';
    const isAirless = sky.atmosphereDensity < 0.1;

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rand() - 0.5) * 34;
      positions[i * 3 + 1] = rand() * 11;
      positions[i * 3 + 2] = (rand() - 0.5) * 34;
      if (isLava) {
        velocities[i * 3] = (rand() - 0.5) * 0.6;
        velocities[i * 3 + 1] = 0.75 + rand() * 1.1;
        velocities[i * 3 + 2] = (rand() - 0.5) * 0.6;
      } else if (isIce) {
        velocities[i * 3] = 0.5 + rand() * 0.7;
        velocities[i * 3 + 1] = -(0.45 + rand() * 0.65);
        velocities[i * 3 + 2] = (rand() - 0.5) * 0.4;
      } else if (isArid) {
        velocities[i * 3] = 1.6 + rand() * 1.8;
        velocities[i * 3 + 1] = (rand() - 0.48) * 0.25;
        velocities[i * 3 + 2] = (rand() - 0.5) * 0.8;
      } else {
        velocities[i * 3] = 0.35 + rand() * 0.45;
        velocities[i * 3 + 1] = (rand() - 0.45) * 0.22;
        velocities[i * 3 + 2] = (rand() - 0.5) * 0.35;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const particleHex = isLava
      ? '#ff8438'
      : isIce
        ? '#e0f4ff'
        : isArid
          ? '#eab07c'
          : isAirless
            ? '#cbd5e1'
            : '#fff5dc';
    const spriteTex = this.createRadialGlowTexture(particleHex);
    const mat = new THREE.PointsMaterial({
      map: spriteTex,
      color: new THREE.Color(particleHex),
      size: isLava ? 0.26 : isIce ? 0.24 : 0.22,
      transparent: true,
      opacity: isAirless ? 0.2 : isLava ? 0.82 : 0.52,
      depthWrite: false,
      blending: isLava ? THREE.AdditiveBlending : THREE.NormalBlending,
      sizeAttenuation: true,
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.disposables.push(geo, spriteTex, mat);
    this.atmoParticles = pts;
    this.atmoPositions = positions;
    this.atmoVelocities = velocities;
    this.atmoCount = count;
  }

  private updateAtmosphereParticles(dt: number): void {
    if (!this.atmoParticles || !this.atmoPositions || !this.atmoVelocities) return;
    const pos = this.atmoPositions;
    const vel = this.atmoVelocities;
    const cx = this.playerPos.x;
    const cy = this.playerPos.y - EYE_HEIGHT;
    const cz = this.playerPos.z;
    const halfSpan = 17;
    const span = halfSpan * 2;
    const t = this.elapsedTime;

    for (let i = 0; i < this.atmoCount; i++) {
      const idx = i * 3;
      const sway = Math.sin(t * 1.4 + i * 0.7) * 0.16;
      let px = pos[idx] + (vel[idx] + sway) * dt;
      let py = pos[idx + 1] + vel[idx + 1] * dt;
      let pz = pos[idx + 2] + (vel[idx + 2] + sway * 0.5) * dt;

      if (px - cx > halfSpan) px -= span;
      else if (px - cx < -halfSpan) px += span;
      if (pz - cz > halfSpan) pz -= span;
      else if (pz - cz < -halfSpan) pz += span;
      if (py - cy > 11) py -= 11;
      else if (py - cy < -0.5) py += 11;

      pos[idx] = px;
      pos[idx + 1] = py;
      pos[idx + 2] = pz;
    }
    const attr = this.atmoParticles.geometry.attributes.position as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  private tick = (): void => {
    if (this.disposed || !this.renderer) return;
    const now = performance.now();
    const deltaSec = Math.min(0.1, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;

    this.updatePlayer(deltaSec);
    if (this.skyUniforms) {
      this.skyUniforms.uTime.value = this.elapsedTime;
    }
    this.updateAtmosphereParticles(Math.min(deltaSec, 0.05));
    if (this.activeWeapon !== 'none') {
      const pointerLocked =
        typeof document !== 'undefined' &&
        document.pointerLockElement === this.renderer?.domElement;
      if (this.isMouseFiring) {
        this.fireActiveWeapon(!pointerLocked);
      } else if (this.isButtonFiring || this.isKeyFiring) {
        this.fireActiveWeapon(false);
      }
    }
    this.updatePeople(deltaSec);
    this.weaponFx.update(
      Math.min(deltaSec, 0.05),
      (x, z) => this.groundHeightAt(x, z),
      this.checkSurfaceBoltHit,
      this.handleVortexPull,
      this.handleRadialExplosion,
      this.handleRadialExplosion,
      this.handleAntiGravLift
    );
    this.updateSummitPlume(deltaSec);
    const vmYawDelta = wrapAngleDelta(this.yaw - this.prevVmYaw);
    const vmPitchDelta = this.pitch - this.prevVmPitch;
    this.prevVmYaw = this.yaw;
    this.prevVmPitch = this.pitch;
    this.weaponViewmodel.update(
      deltaSec,
      Math.hypot(this.playerSpeedVx, this.playerSpeedVz),
      this.isGrounded,
      vmYawDelta,
      vmPitchDelta,
      this.aimPointerNdc.x,
      this.aimPointerNdc.y
    );

    beginRendererFrame();
    this.renderer.render(this.scene, this.camera);
    this.weaponViewmodel.render(this.renderer);
    if (this.activeWeapon !== 'none') {
      this.container.dataset.viewmodelReady = 'true';
    }

    if (this.isSoftwareGl) {
      scheduleAfterDraw(
        this.renderer.getContext() as WebGL2RenderingContext,
        () => this.disposed,
        (id) => {
          this.frameId = id;
        },
        this.tick,
        120
      );
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public togglePointerLock(): void {
    if (!this.renderer) return;
    const dom = this.renderer.domElement;
    if (document.pointerLockElement === dom) {
      document.exitPointerLock?.();
    } else {
      try {
        const res = dom.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore if pointer lock unavailable in current browser context
      }
    }
  }

  private bindEvents(): void {
    if (!this.renderer) return;
    const dom = this.renderer.domElement;

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);

    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointercancel', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    dom.addEventListener('contextmenu', this.handleContextMenu);
  }

  private handlePointerLockChange = (): void => {
    const locked =
      typeof document !== 'undefined' &&
      document.pointerLockElement === this.renderer?.domElement;
    if (locked) {
      this.aimPointerNdc.set(0, 0);
    }
    this.callbacks.onPointerLockChange?.(locked);
  };

  private handleResize = (): void => {
    if (!this.renderer || !this.camera) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.weaponViewmodel?.setAspect(w / h);
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.code === 'Space') {
      e.preventDefault();
      this.triggerJump();
    } else if (e.code === 'Tab') {
      e.preventDefault();
      this.togglePointerLock();
      return;
    } else if (e.key === 'r' || e.key === 'R') {
      playWeaponSfx('planet-restore');
      this.resetColonists();
      return;
    } else if (e.key >= '1' && e.key <= '8') {
      const idx = Number(e.key) - 1;
      const w = SURFACE_WEAPONS[idx];
      if (w) {
        this.callbacks.onWeaponSelect?.(w.id);
      }
      return;
    } else if (e.key === '0' || e.key === '`') {
      this.callbacks.onWeaponSelect?.('none');
      return;
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      this.isKeyFiring = true;
      this.fireActiveWeapon(false);
    }
    this.pressedKeys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'KeyF') {
      this.isKeyFiring = false;
    }
    this.pressedKeys.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.pressedKeys.clear();
    this.padForward = 0;
    this.padRight = 0;
    this.isMouseFiring = false;
    this.isButtonFiring = false;
    this.isKeyFiring = false;
    this.activePointers.clear();
    this.dragMode = 'none';
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const dir = -Math.sign(e.deltaY);
    this.camera.getWorldDirection(_camForward);
    _camForward.y = 0;
    if (_camForward.lengthSq() < 0.0001) _camForward.set(0, 0, -1);
    _camForward.normalize();
    this.playerVel.addScaledVector(_camForward, dir * 4.5);
  };

  private updateAimNdc(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.aimPointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.aimPointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    const isPointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (isPointerLocked) {
      if (e.button === 0 && this.activeWeapon !== 'none') {
        this.aimPointerNdc.set(0, 0);
        this.isMouseFiring = true;
        this.fireActiveWeapon(false);
      } else if (e.button === 2) {
        document.exitPointerLock?.();
      }
      return;
    }

    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 1) {
      this.touchHadMulti = false;
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      // PC armed weapon: Left-click immediately shoots & holds continuous fire along cursor ray!
      if (this.activeWeapon !== 'none' && e.pointerType === 'mouse' && e.button === 0) {
        this.updateAimNdc(e);
        this.isMouseFiring = true;
        this.dragMode = 'none';
        this.fireActiveWeapon(true);
        return;
      }

      // When armed on PC, Right-click looks freely; Middle-click or Shift moves.
      // When unarmed or on touch, 1-finger drag / Left-click looks freely.
      if (this.activeWeapon !== 'none' && e.pointerType === 'mouse') {
        this.dragMode = e.button === 1 || e.shiftKey ? 'move' : 'look';
      } else {
        this.dragMode = e.button === 2 || e.button === 1 || e.shiftKey ? 'move' : 'look';
      }
    } else if (this.activePointers.size === 2) {
      this.isMouseFiring = false;
      this.touchHadMulti = true;
      this.dragMode = 'move';
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.lastTouchMidX = (pts[0].x + pts[1].x) * 0.5;
      this.lastTouchMidY = (pts[0].y + pts[1].y) * 0.5;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const isPointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (isPointerLocked) {
      const sens = 0.0024;
      this.aimPointerNdc.set(0, 0);
      this.targetYaw -= e.movementX * sens;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - e.movementY * sens,
        -MAX_PITCH,
        MAX_PITCH
      );
      return;
    }

    if (this.activeWeapon !== 'none' && e.pointerType === 'mouse') {
      this.updateAimNdc(e);
    }
    if (this.isMouseFiring && e.pointerType === 'mouse') {
      return;
    }

    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // MOBILE-FIRST 2-FINGER DRAG MOVEMENT ON PLANET SURFACE!
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;

      const pinchDelta = dist - this.lastPinchDist;
      const dragDx = midX - this.lastTouchMidX;
      const dragDy = midY - this.lastTouchMidY;

      this.lastPinchDist = dist;
      this.lastTouchMidX = midX;
      this.lastTouchMidY = midY;

      this.camera.getWorldDirection(_camForward);
      _camForward.y = 0;
      if (_camForward.lengthSq() < 0.0001) _camForward.set(0, 0, -1);
      _camForward.normalize();
      _camRight.crossVectors(_camForward, _worldUp).normalize();

      // Drag 2 fingers UP to walk forward, DOWN to walk back, LEFT/RIGHT to strafe
      const forwardMove = -dragDy * 0.058 + pinchDelta * 0.04;
      const strafeMove = dragDx * 0.052;
      const moveX = _camForward.x * forwardMove + _camRight.x * strafeMove;
      const moveZ = _camForward.z * forwardMove + _camRight.z * strafeMove;
      const prevX = this.playerPos.x;
      const prevZ = this.playerPos.z;
      this.movePlayerHorizontal(moveX, moveZ);
      this.walkBobPhase += Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ) * 1.4;
      return;
    }

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.dragMode === 'look') {
      // Standard non-inverted PC FPS mouse look: move right -> look right, move up -> look up
      const sens = e.pointerType === 'touch' ? 0.0052 : 0.0038;
      this.targetYaw -= dx * sens;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - dy * sens,
        -MAX_PITCH,
        MAX_PITCH
      );
    } else if (this.dragMode === 'move') {
      this.camera.getWorldDirection(_camForward);
      _camForward.y = 0;
      if (_camForward.lengthSq() < 0.0001) _camForward.set(0, 0, -1);
      _camForward.normalize();
      _camRight.crossVectors(_camForward, _worldUp).normalize();

      const moveX = _camForward.x * (-dy * 0.045) + _camRight.x * (-dx * 0.045);
      const moveZ = _camForward.z * (-dy * 0.045) + _camRight.z * (-dx * 0.045);
      this.movePlayerHorizontal(moveX, moveZ);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const wasMouseFiring = this.isMouseFiring && e.pointerType === 'mouse';
    if (wasMouseFiring) {
      this.isMouseFiring = false;
    }

    if (document.pointerLockElement === this.renderer.domElement) {
      return;
    }

    const wasSingle = this.activePointers.size === 1 && !this.touchHadMulti;
    this.activePointers.delete(e.pointerId);
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (this.activePointers.size === 1) {
      const rem = Array.from(this.activePointers.values())[0];
      this.lastPointerX = rem.x;
      this.lastPointerY = rem.y;
      this.dragMode = 'look';
    } else if (this.activePointers.size === 0) {
      const wasTap =
        !wasMouseFiring &&
        this.activeWeapon === 'none' &&
        (e.pointerType === 'touch' || e.button === 0) &&
        this.dragMode === 'look';
      this.dragMode = 'none';

      if (wasSingle && wasTap) {
        const dx = e.clientX - this.pointerDownX;
        const dy = e.clientY - this.pointerDownY;
        if (dx * dx + dy * dy < 120) {
          this.tryTapPerson(e);
        }
      }
    }
  };

  private tryTapPerson(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(_pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.personProxies, false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData?.personIndex as number | undefined;
      if (idx !== undefined && this.people[idx]) {
        const person = this.people[idx];
        person.waveTimer = 4.5;
        playWeaponSfx('colonist-greet');
        this.callbacks.onSelectPerson(person.info);
        return;
      }
    }
    this.callbacks.onSelectPerson(null);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.callbacks.onWebGLStatusChange?.('lost');
  };

  private handleContextRestored = (): void => {
    this.callbacks.onWebGLStatusChange?.('ready');
    this.lastFrameMs = performance.now();
    this.tick();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    if (
      typeof document !== 'undefined' &&
      document.pointerLockElement === this.renderer?.domElement
    ) {
      document.exitPointerLock?.();
    }

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);

    if (this.renderer) {
      const dom = this.renderer.domElement;
      dom.removeEventListener('pointerdown', this.handlePointerDown);
      dom.removeEventListener('pointermove', this.handlePointerMove);
      dom.removeEventListener('pointerup', this.handlePointerUp);
      dom.removeEventListener('pointercancel', this.handlePointerUp);
      dom.removeEventListener('wheel', this.handleWheel);
      dom.removeEventListener('contextmenu', this.handleContextMenu);
    }

    this.weaponFx?.dispose();
    this.weaponViewmodel?.dispose();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
    detachRenderer(this.container);
  }
}
