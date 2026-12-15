import assetManifest from '../data/assetManifest.json';
import type { StarSystemData } from '../data/systems';
import { sharedGlbAssetManager } from './glbAssetManager';
import { getSharedMilkyWayTexture, getSharedNoiseLutTexture } from './noiseLut';
import { getOrBakeTerrainTextures, prewarmPlanetSurface } from './surfacePrewarm';

export interface PreloadProgress {
  loaded: number;
  total: number;
  ratio: number;
}

const PRELOAD_GLB_URLS: string[] = (() => {
  const urls = new Set<string>(['/models/vagina_moon.glb']);
  const cats = assetManifest.categories as Record<string, { url: string }[]>;
  for (const list of Object.values(cats)) {
    if (!Array.isArray(list)) continue;
    for (let i = 0; i < list.length; i++) {
      if (list[i]?.url) urls.add(list[i].url);
    }
  }
  return Array.from(urls);
})();

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

export async function preloadAllHelioAssets(
  system: StarSystemData,
  onProgress?: (p: PreloadProgress) => void
): Promise<void> {
  const planets = system.planets;
  const total = 2 + planets.length + PRELOAD_GLB_URLS.length;
  let loaded = 0;
  let aborted = false;

  const tick = () => {
    loaded = Math.min(total, loaded + 1);
    onProgress?.({ loaded, total, ratio: total > 0 ? loaded / total : 1 });
  };

  onProgress?.({ loaded: 0, total, ratio: 0 });

  const work = (async () => {
    getSharedNoiseLutTexture();
    tick();
    await yieldFrame();

    getSharedMilkyWayTexture();
    void import('../components/SurfaceWorldView');
    tick();
    await yieldFrame();

    for (let i = 0; i < planets.length; i++) {
      if (aborted) return;
      const pl = planets[i];
      prewarmPlanetSurface(pl);
      if (pl.surfaceStyle !== 'jupiter' && pl.surfaceStyle !== 'saturn') {
        getOrBakeTerrainTextures(pl, 4);
      }
      tick();
      await yieldFrame();
    }

    const batchSize = 6;
    for (let i = 0; i < PRELOAD_GLB_URLS.length; i += batchSize) {
      if (aborted) return;
      const slice = PRELOAD_GLB_URLS.slice(i, i + batchSize);
      await Promise.allSettled(
        slice.map((url) =>
          sharedGlbAssetManager.loadTemplate(url).finally(() => {
            if (!aborted) tick();
          })
        )
      );
    }
  })();

  const timeout = new Promise<void>((resolve) => {
    setTimeout(() => {
      aborted = true;
      resolve();
    }, 6500);
  });

  await Promise.race([work, timeout]);
  onProgress?.({ loaded: total, total, ratio: 1 });
}
