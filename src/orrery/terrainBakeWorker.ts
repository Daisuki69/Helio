import { bakePlanetTerrainBuffers, type TerrainBakeRequest } from './terrainBakeCore';

self.onmessage = (event: MessageEvent<TerrainBakeRequest>) => {
  const result = bakePlanetTerrainBuffers(event.data);
  (self as unknown as Worker).postMessage(result, [
    result.albedo.buffer,
    result.normal.buffer,
    result.roughness.buffer,
  ]);
};
