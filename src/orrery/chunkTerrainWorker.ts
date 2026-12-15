import { buildChunkMeshBuffers, type ChunkBuildRequest } from './infiniteWorldCore';

self.onmessage = (event: MessageEvent<ChunkBuildRequest>) => {
  const result = buildChunkMeshBuffers(event.data);
  (self as unknown as Worker).postMessage(result, [
    result.positions.buffer,
    result.normals.buffer,
    result.colors.buffer,
    result.uvs.buffer,
    result.cratersMask.buffer,
    result.indices.buffer,
  ]);
};
