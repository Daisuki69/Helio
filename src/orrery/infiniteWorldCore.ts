import { hashString, hexToRgb, mulberry32 } from './shared';
import type { BiomeEcosystemProfile } from './surfaceEcosystem';

export const CHUNK_SIZE = 96;
export const ACTIVE_CHUNK_RADIUS = 3;
export const INNER_LOD_SEGMENTS = 36;
export const OUTER_LOD_SEGMENTS = 14;
export const SKIRT_DEPTH = 7.0;
export const MACRO_CITY_SPACING = 1400;

export interface PersistedCrater {
  x: number;
  z: number;
  radius: number;
  depth: number;
  scorch: number;
}

export interface ChunkDamageRecord {
  craters: PersistedCrater[];
  destroyedPropIds: Set<string>;
}

export interface ChunkDamageRegistry {
  chunks: Map<string, ChunkDamageRecord>;
  maxDepth: number;
}

export interface ChunkBuildRequest {
  requestId: number;
  cx: number;
  cz: number;
  segments: number;
  terrainStyle: BiomeEcosystemProfile['terrainStyle'];
  seedOffset: number;
  palette: [string, string, string];
  hasHumanColony: boolean;
  inhabitantGlowHex: number;
  frostBlend: number;
  maxDepth: number;
  craters: PersistedCrater[];
}

export interface ChunkBuildResult {
  requestId: number;
  cx: number;
  cz: number;
  segments: number;
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  uvs: Float32Array;
  cratersMask: Float32Array;
  indices: Uint32Array;
}

export interface StreamedChunkPropSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  kind: 'primary' | 'rock';
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function worldToChunkCoord(v: number): number {
  return Math.floor(v / CHUNK_SIZE);
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx}:${cz}`;
}

export function createChunkDamageRegistry(maxDepth = 4.2): ChunkDamageRegistry {
  return {
    chunks: new Map(),
    maxDepth: Math.max(0.4, maxDepth),
  };
}

export function clearChunkDamageRegistry(registry: ChunkDamageRegistry): void {
  registry.chunks.clear();
}

export function recordCraterInRegistry(
  registry: ChunkDamageRegistry,
  x: number,
  z: number,
  radius: number,
  depth: number,
  scorch: number
): string[] {
  const outerR = radius * 1.45;
  const minCx = worldToChunkCoord(x - outerR);
  const maxCx = worldToChunkCoord(x + outerR);
  const minCz = worldToChunkCoord(z - outerR);
  const maxCz = worldToChunkCoord(z + outerR);
  const crater: PersistedCrater = { x, z, radius, depth, scorch };
  const affected: string[] = [];

  for (let cz = minCz; cz <= maxCz; cz++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      const key = chunkKey(cx, cz);
      let rec = registry.chunks.get(key);
      if (!rec) {
        rec = { craters: [], destroyedPropIds: new Set() };
        registry.chunks.set(key, rec);
      }
      rec.craters.push(crater);
      affected.push(key);
    }
  }
  return affected;
}

export function markStreamedPropDestroyed(
  registry: ChunkDamageRegistry,
  key: string,
  propId: string
): void {
  let rec = registry.chunks.get(key);
  if (!rec) {
    rec = { craters: [], destroyedPropIds: new Set() };
    registry.chunks.set(key, rec);
  }
  rec.destroyedPropIds.add(propId);
}

export function isStreamedPropDestroyed(
  registry: ChunkDamageRegistry,
  key: string,
  propId: string
): boolean {
  return registry.chunks.get(key)?.destroyedPropIds.has(propId) ?? false;
}

export function evaluateCratersAtPoint(
  craters: readonly PersistedCrater[],
  x: number,
  z: number,
  maxDepth: number
): { offset: number; scorch: number } {
  let offset = 0;
  let scorch = 0;
  for (let i = 0; i < craters.length; i++) {
    const c = craters[i];
    const outerR = c.radius * 1.42;
    const dx = x - c.x;
    const dz = z - c.z;
    const distSq = dx * dx + dz * dz;
    if (distSq > outerR * outerR) continue;
    const dist = Math.sqrt(distSq);
    const u = dist / Math.max(0.5, c.radius);
    if (u < 1.0) {
      const bowl = 0.5 * (1 + Math.cos(u * Math.PI));
      offset = clamp(offset - c.depth * bowl, -maxDepth, 0.95);
      const sAdd = (0.45 + bowl * 0.65) * c.scorch;
      if (sAdd > scorch) scorch = clamp(sAdd, 0, 1);
    } else {
      const rimT = clamp((u - 1.0) / 0.42, 0, 1);
      const rimWave = Math.sin(rimT * Math.PI);
      offset = clamp(offset + rimWave * c.depth * 0.24, -maxDepth, 0.95);
      const sAdd = rimWave * c.scorch * 0.52;
      if (sAdd > scorch) scorch = clamp(sAdd, 0, 1);
    }
  }
  return { offset, scorch };
}

export function sampleCraterOffsetFromRegistry(
  registry: ChunkDamageRegistry,
  x: number,
  z: number
): number {
  const rec = registry.chunks.get(chunkKey(worldToChunkCoord(x), worldToChunkCoord(z)));
  if (!rec || rec.craters.length === 0) return 0;
  return evaluateCratersAtPoint(rec.craters, x, z, registry.maxDepth).offset;
}

export function sampleInfiniteTerrainHeight(
  x: number,
  z: number,
  terrainStyle: BiomeEcosystemProfile['terrainStyle'],
  seedOffset: number
): number {
  const r = Math.hypot(x, z);
  const s = seedOffset;

  if (terrainStyle === 'earth-metro') {
    const hubX = Math.round(x / MACRO_CITY_SPACING) * MACRO_CITY_SPACING;
    const hubZ = Math.round(z / MACRO_CITY_SPACING) * MACRO_CITY_SPACING;
    const hubDist = Math.hypot(x - hubX, z - hubZ);
    const isOrigin = hubX === 0 && hubZ === 0;
    const flatInner = isOrigin ? 115 : 88;
    const flatOuter = isOrigin ? 175 : 155;
    const cityBlend = smoothstep(flatInner, flatOuter, hubDist);

    const macroRange = Math.max(
      0,
      Math.sin(x * 0.0022 + s * 0.7) * Math.cos(z * 0.0021 - s * 0.5)
    );
    const alpineBlend = clamp(smoothstep(160, 320, hubDist) * (0.45 + macroRange * 0.95), 0, 1.35);

    const hills =
      Math.sin(x * 0.022 + s) * Math.cos(z * 0.021 - s) * 8.6 +
      Math.sin(x * 0.056 - z * 0.052) * 3.1;
    const ridgeA = 1 - Math.abs(Math.sin(x * 0.011 + z * 0.009 + s));
    const ridgeB = 1 - Math.abs(Math.cos(x * 0.014 - z * 0.012 - s));
    const alpine = Math.pow(ridgeA * ridgeB, 1.55) * 54.0 * alpineBlend;
    const riverWave = Math.sin(x * 0.009 + Math.sin(z * 0.006 + s) * 1.8);
    const bayCut = riverWave > 0.78 && hubDist > 135 ? -4.8 * smoothstep(0.78, 0.94, riverWave) : 0;
    const h = (hills + alpine + bayCut) * cityBlend;
    return Math.abs(h) < 1e-7 ? 0 : h;
  }

  const plazaBlend = smoothstep(14, 38, r);
  const macroMountain = smoothstep(32, 165, r) * (0.65 + 0.55 * Math.sin(x * 0.0028 - z * 0.0024 + s));

  if (terrainStyle === 'dune-desert') {
    const duneA = 1 - Math.abs(Math.sin(x * 0.038 + z * 0.016 + s));
    const duneB = 1 - Math.abs(Math.sin(x * 0.019 - z * 0.031 + s * 1.6));
    const dunes = Math.pow(duneA, 1.55) * 10.5 + Math.pow(duneB, 1.8) * 7.2 - 4.4;
    const mesaRaw = Math.sin(x * 0.012 + s) * Math.cos(z * 0.013 - s);
    const mesa = smoothstep(0.32, 0.68, mesaRaw) * 36.0 * macroMountain;
    return (dunes + mesa) * plazaBlend;
  }

  if (terrainStyle === 'glacial-peaks') {
    const ridgeA = 1 - Math.abs(Math.sin(x * 0.017 + z * 0.014 + s * 2.1));
    const ridgeB = 1 - Math.abs(Math.cos(x * 0.022 - z * 0.019 - s));
    const peaks = Math.pow(ridgeA * ridgeB, 1.4) * 56.0 * macroMountain;
    const crevasse = Math.abs(Math.sin(x * 0.032 - z * 0.025 + s)) < 0.085 ? -5.8 : 0;
    const drifts = Math.sin(x * 0.052 + s) * Math.cos(z * 0.048) * 4.2;
    return (peaks + crevasse + drifts) * plazaBlend;
  }

  if (terrainStyle === 'coral-archipelago') {
    const islands =
      Math.sin(x * 0.024 + s) * Math.cos(z * 0.025 - s) * 9.8 +
      Math.cos(x * 0.062 + z * 0.058) * 3.6 -
      1.6;
    const ridge = Math.pow(1 - Math.abs(Math.sin(x * 0.015 - z * 0.017 + s)), 2.0) * 34.0 * macroMountain;
    return (islands + ridge) * plazaBlend;
  }

  if (terrainStyle === 'crater-canyons' || terrainStyle === 'acid-caldera') {
    const cellX = Math.sin(x * 0.016 + s) * Math.cos(z * 0.016 - s);
    const craterWave = Math.cos(Math.hypot(x * 0.035 + Math.sin(z * 0.02), z * 0.035 + Math.cos(x * 0.02)));
    const terrace = Math.round((craterWave + cellX) * 2.6) * 2.8;
    const ridgeA = 1 - Math.abs(Math.sin(x * 0.016 + z * 0.014 + s));
    const peaks = Math.pow(ridgeA, 1.85) * 44.0 * macroMountain;
    return (terrace + peaks) * plazaBlend;
  }

  const rolling =
    Math.sin(x * 0.03 + s) * Math.cos(z * 0.029 - s) * 7.2 +
    Math.sin(x * 0.072 - z * 0.064 + s * 1.7) * 3.3 +
    Math.cos(x * 0.16 + z * 0.15) * 0.85;
  const ridgeA = 1 - Math.abs(Math.sin(x * 0.013 + z * 0.011 + s * 2.1));
  const ridgeB = 1 - Math.abs(Math.cos(x * 0.018 - z * 0.015 - s * 1.4));
  const peaks = Math.pow(ridgeA * ridgeB, 1.65) * 46.0 * macroMountain;
  return (rolling + peaks) * plazaBlend;
}

function rgbFromHexInt(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

function rgbFromHexStr(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex);
  return [r / 255, g / 255, b / 255];
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function buildChunkMeshBuffers(req: ChunkBuildRequest): ChunkBuildResult {
  const seg = Math.max(4, req.segments);
  const side = seg + 1;
  const gridVerts = side * side;
  const skirtVerts = side * 4;
  const totalVerts = gridVerts + skirtVerts;
  const gridTris = seg * seg * 2;
  const skirtTris = seg * 4 * 2;
  const totalIndices = (gridTris + skirtTris) * 3;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const cratersMask = new Float32Array(totalVerts);
  const indices = new Uint32Array(totalIndices);

  const originX = req.cx * CHUNK_SIZE;
  const originZ = req.cz * CHUNK_SIZE;
  const step = CHUNK_SIZE / seg;

  const valleyRgb = rgbFromHexStr(req.palette[1]);
  const ridgeRaw = rgbFromHexStr(req.palette[2]);
  const ridgeRgb: [number, number, number] = [
    lerpNum(ridgeRaw[0], 1, 0.48),
    lerpNum(ridgeRaw[1], 1, 0.48),
    lerpNum(ridgeRaw[2], 1, 0.48),
  ];
  const plazaRgb: [number, number, number] = req.hasHumanColony
    ? [149 / 255, 163 / 255, 184 / 255]
    : rgbFromHexInt(req.inhabitantGlowHex);
  const frostRgb: [number, number, number] = [207 / 255, 239 / 255, 1.0];

  const padSide = side + 2;
  const padHeights = new Float32Array(padSide * padSide);
  const padScorch = new Float32Array(padSide * padSide);
  const padCrater = new Float32Array(padSide * padSide);
  const inv2Step = 1 / (2 * step);

  for (let pr = 0; pr < padSide; pr++) {
    const wz = originZ + (pr - 1) * step;
    for (let pc = 0; pc < padSide; pc++) {
      const wx = originX + (pc - 1) * step;
      const baseY = sampleInfiniteTerrainHeight(wx, wz, req.terrainStyle, req.seedOffset);
      const pidx = pr * padSide + pc;
      if (req.craters.length === 0) {
        padHeights[pidx] = baseY;
        padScorch[pidx] = 0;
        padCrater[pidx] = 0;
      } else {
        const c = evaluateCratersAtPoint(req.craters, wx, wz, req.maxDepth);
        padHeights[pidx] = baseY + c.offset;
        padScorch[pidx] = c.scorch;
        padCrater[pidx] = clamp(Math.max(c.scorch, -c.offset * 0.85), 0, 1);
      }
    }
  }

  for (let row = 0; row < side; row++) {
    const wz = originZ + row * step;
    const pr = row + 1;
    for (let col = 0; col < side; col++) {
      const wx = originX + col * step;
      const pc = col + 1;
      const idx = row * side + col;
      const pidx = pr * padSide + pc;
      const y = padHeights[pidx];
      const scorch = padScorch[pidx];

      positions[idx * 3] = wx;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = wz;

      const hL = padHeights[pidx - 1];
      const hR = padHeights[pidx + 1];
      const hD = padHeights[pidx - padSide];
      const hU = padHeights[pidx + padSide];
      const nx = (hL - hR) * inv2Step;
      const ny = 1;
      const nz = (hD - hU) * inv2Step;
      const invLen = 1 / Math.max(1e-6, Math.hypot(nx, ny, nz));
      normals[idx * 3] = nx * invLen;
      normals[idx * 3 + 1] = ny * invLen;
      normals[idx * 3 + 2] = nz * invLen;

      uvs[idx * 2] = wx / 18;
      uvs[idx * 2 + 1] = wz / 18;

      let cr = 1;
      let cg = 1;
      let cb = 1;
      if (y < 0) {
        const t = clamp(-y / 4.8, 0, 1) * 0.58;
        cr = lerpNum(1, valleyRgb[0], t);
        cg = lerpNum(1, valleyRgb[1], t);
        cb = lerpNum(1, valleyRgb[2], t);
      } else {
        const t = clamp(y / 24.0, 0, 1) * 0.62;
        cr = lerpNum(1, ridgeRgb[0], t);
        cg = lerpNum(1, ridgeRgb[1], t);
        cb = lerpNum(1, ridgeRgb[2], t);
      }

      const distFromCenter = Math.hypot(wx, wz);
      if (distFromCenter < 13.5) {
        const pBlend = (1 - smoothstep(11.4, 13.4, distFromCenter)) * (req.hasHumanColony ? 0.68 : 0.42);
        cr = lerpNum(cr, plazaRgb[0], pBlend);
        cg = lerpNum(cg, plazaRgb[1], pBlend);
        cb = lerpNum(cb, plazaRgb[2], pBlend);
      }

      if (req.frostBlend > 0.02) {
        cr = lerpNum(cr, frostRgb[0], req.frostBlend);
        cg = lerpNum(cg, frostRgb[1], req.frostBlend);
        cb = lerpNum(cb, frostRgb[2], req.frostBlend);
      }

      if (scorch > 0.01) {
        const sc = scorch;
        const ember = Math.max(0, (sc - 0.72) / 0.28);
        cr = clamp(lerpNum(cr, 0.09, sc * 0.88) + ember * 0.55, 0, 1);
        cg = clamp(lerpNum(cg, 0.07, sc * 0.88) + ember * 0.16, 0, 1);
        cb = clamp(lerpNum(cb, 0.06, sc * 0.88) + ember * 0.04, 0, 1);
      }

      colors[idx * 3] = cr;
      colors[idx * 3 + 1] = cg;
      colors[idx * 3 + 2] = cb;
      cratersMask[idx] = padCrater[pidx];
    }
  }

  let ptr = 0;
  for (let row = 0; row < seg; row++) {
    for (let col = 0; col < seg; col++) {
      const a = row * side + col;
      const b = a + 1;
      const c = (row + 1) * side + col;
      const d = c + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  const edges: { indices: number[]; flip: boolean }[] = [
    { indices: Array.from({ length: side }, (_, i) => i), flip: false },
    { indices: Array.from({ length: side }, (_, i) => seg * side + i), flip: true },
    { indices: Array.from({ length: side }, (_, i) => i * side), flip: true },
    { indices: Array.from({ length: side }, (_, i) => i * side + seg), flip: false },
  ];

  let svCursor = gridVerts;
  for (let e = 0; e < edges.length; e++) {
    const edge = edges[e];
    const skirtStart = svCursor;
    for (let k = 0; k < side; k++) {
      const src = edge.indices[k];
      const dst = svCursor++;
      positions[dst * 3] = positions[src * 3];
      positions[dst * 3 + 1] = positions[src * 3 + 1] - SKIRT_DEPTH;
      positions[dst * 3 + 2] = positions[src * 3 + 2];
      normals[dst * 3] = normals[src * 3];
      normals[dst * 3 + 1] = normals[src * 3 + 1];
      normals[dst * 3 + 2] = normals[src * 3 + 2];
      colors[dst * 3] = colors[src * 3];
      colors[dst * 3 + 1] = colors[src * 3 + 1];
      colors[dst * 3 + 2] = colors[src * 3 + 2];
      uvs[dst * 2] = uvs[src * 2];
      uvs[dst * 2 + 1] = uvs[src * 2 + 1];
      cratersMask[dst] = cratersMask[src];
    }
    for (let k = 0; k < seg; k++) {
      const topA = edge.indices[k];
      const topB = edge.indices[k + 1];
      const botA = skirtStart + k;
      const botB = skirtStart + k + 1;
      if (edge.flip) {
        indices[ptr++] = topA;
        indices[ptr++] = botA;
        indices[ptr++] = topB;
        indices[ptr++] = topB;
        indices[ptr++] = botA;
        indices[ptr++] = botB;
      } else {
        indices[ptr++] = topA;
        indices[ptr++] = topB;
        indices[ptr++] = botA;
        indices[ptr++] = topB;
        indices[ptr++] = botB;
        indices[ptr++] = botA;
      }
    }
  }

  return {
    requestId: req.requestId,
    cx: req.cx,
    cz: req.cz,
    segments: seg,
    positions,
    normals,
    colors,
    uvs,
    cratersMask,
    indices,
  };
}

export function isInsideEarthCityExclusion(x: number, z: number): boolean {
  return Math.abs(x) <= 124 && Math.abs(z) <= 124;
}

export function generateDeterministicChunkProps(
  cx: number,
  cz: number,
  planetId: string,
  terrainStyle: BiomeEcosystemProfile['terrainStyle'],
  seedOffset: number,
  registry: ChunkDamageRegistry,
  waterCutoffY = -999
): StreamedChunkPropSpec[] {
  if (Math.abs(cx) <= 1 && Math.abs(cz) <= 1) {
    return [];
  }
  const key = chunkKey(cx, cz);
  const rand = mulberry32(hashString(`${planetId}:chunkprops:${key}`));
  const originX = cx * CHUNK_SIZE;
  const originZ = cz * CHUNK_SIZE;
  const count = terrainStyle === 'dune-desert' ? 9 : 14;
  const out: StreamedChunkPropSpec[] = [];

  for (let i = 0; i < count; i++) {
    const id = `${key}:p${i}`;
    if (isStreamedPropDestroyed(registry, key, id)) continue;
    const x = originX + 6 + rand() * (CHUNK_SIZE - 12);
    const z = originZ + 6 + rand() * (CHUNK_SIZE - 12);
    if (terrainStyle === 'earth-metro' && isInsideEarthCityExclusion(x, z)) continue;
    const baseY = sampleInfiniteTerrainHeight(x, z, terrainStyle, seedOffset);
    const y = baseY + sampleCraterOffsetFromRegistry(registry, x, z);
    if (y < waterCutoffY) continue;
    const kind: 'primary' | 'rock' = rand() < 0.64 ? 'primary' : 'rock';
    out.push({
      id,
      x,
      y,
      z,
      scale: 0.72 + rand() * 0.95,
      rotY: rand() * Math.PI * 2,
      kind,
    });
  }
  return out;
}
