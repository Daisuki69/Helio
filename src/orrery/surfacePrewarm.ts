import * as THREE from 'three';
import type { PlanetData } from '../data/systems';
import {
  bakePlanetTerrainBuffers,
  type TerrainBakeBuffers,
} from './terrainBakeCore';

export interface PrewarmedTerrainTextures {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

const bakedBuffersCache = new Map<string, TerrainBakeBuffers>();
const pendingBakeIds = new Set<string>();
const terrainTextureCache = new Map<string, PrewarmedTerrainTextures>();

let bakeWorker: Worker | null = null;
let workerFailed = false;
let surfaceChunkPrefetched = false;

function ensureBakeWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (bakeWorker) return bakeWorker;
  try {
    bakeWorker = new Worker(
      new URL('./terrainBakeWorker.ts', import.meta.url),
      { type: 'module' }
    );
    bakeWorker.onmessage = (event: MessageEvent<TerrainBakeBuffers>) => {
      const payload = event.data;
      if (!payload || !payload.planetId) return;
      pendingBakeIds.delete(payload.planetId);
      bakedBuffersCache.set(payload.planetId, payload);
    };
    bakeWorker.onerror = () => {
      workerFailed = true;
      bakeWorker?.terminate();
      bakeWorker = null;
      pendingBakeIds.clear();
    };
    return bakeWorker;
  } catch {
    workerFailed = true;
    return null;
  }
}

export function prewarmPlanetSurface(planet: PlanetData): void {
  if (!surfaceChunkPrefetched) {
    surfaceChunkPrefetched = true;
    void import('../components/SurfaceWorldView');
  }

  const isGasGiant =
    planet.surfaceStyle === 'jupiter' ||
    planet.surfaceStyle === 'saturn' ||
    planet.surfaceStyle === 'uranus' ||
    planet.surfaceStyle === 'neptune' ||
    planet.surfaceStyle === 'subneptune';
  if (isGasGiant) return;

  if (bakedBuffersCache.has(planet.id) || pendingBakeIds.has(planet.id)) return;
  for (const key of terrainTextureCache.keys()) {
    if (key.startsWith(planet.id + ':')) return;
  }

  const worker = ensureBakeWorker();
  if (!worker) return;
  pendingBakeIds.add(planet.id);
  worker.postMessage({
    planetId: planet.id,
    surfaceStyle: planet.surfaceStyle,
    palette: planet.palette,
    size: 256,
  });
}

function buildDataTexture(
  data: Uint8Array,
  size: number,
  colorSpace: THREE.ColorSpace,
  maxAnisotropy: number
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.flipY = true;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function getOrBakeTerrainTextures(
  planet: PlanetData,
  maxAnisotropy: number
): PrewarmedTerrainTextures {
  const cacheKey = `${planet.id}:${maxAnisotropy}`;
  const cached = terrainTextureCache.get(cacheKey);
  if (cached) return cached;

  let buffers = bakedBuffersCache.get(planet.id);
  if (!buffers) {
    buffers = bakePlanetTerrainBuffers({
      planetId: planet.id,
      surfaceStyle: planet.surfaceStyle,
      palette: planet.palette,
      size: 256,
    });
  } else {
    bakedBuffersCache.delete(planet.id);
  }

  const result: PrewarmedTerrainTextures = {
    map: buildDataTexture(buffers.albedo, buffers.size, THREE.SRGBColorSpace, maxAnisotropy),
    normalMap: buildDataTexture(buffers.normal, buffers.size, THREE.NoColorSpace, maxAnisotropy),
    roughnessMap: buildDataTexture(
      buffers.roughness,
      buffers.size,
      THREE.NoColorSpace,
      maxAnisotropy
    ),
  };

  terrainTextureCache.set(cacheKey, result);
  return result;
}
