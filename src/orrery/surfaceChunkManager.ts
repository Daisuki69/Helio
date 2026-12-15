import * as THREE from 'three';
import type { SurfaceCylinderCollider } from './collisions';
import {
  ACTIVE_CHUNK_RADIUS,
  buildChunkMeshBuffers,
  CHUNK_SIZE,
  chunkKey,
  clearChunkDamageRegistry,
  createChunkDamageRegistry,
  generateDeterministicChunkProps,
  INNER_LOD_SEGMENTS,
  markStreamedPropDestroyed,
  OUTER_LOD_SEGMENTS,
  recordCraterInRegistry,
  sampleCraterOffsetFromRegistry,
  sampleInfiniteTerrainHeight,
  worldToChunkCoord,
  type ChunkBuildRequest,
  type ChunkBuildResult,
  type ChunkDamageRegistry,
  type StreamedChunkPropSpec,
} from './infiniteWorldCore';
import type { BiomeEcosystemProfile } from './surfaceEcosystem';

export interface StreamedPropTemplate {
  primaryGeos: THREE.BufferGeometry[];
  primaryMats: THREE.Material[];
  rockGeo: THREE.BufferGeometry;
  rockMat: THREE.Material;
  colliderRadiusPrimary: number;
  colliderRadiusRock: number;
  waterCutoffY: number;
}

export interface SurfaceChunkManagerOptions {
  planetId: string;
  terrainStyle: BiomeEcosystemProfile['terrainStyle'];
  seedOffset: number;
  palette: [string, string, string];
  hasHumanColony: boolean;
  inhabitantGlowHex: number;
  frostBlend: number;
  maxDepth: number;
  terrainMaterial: THREE.Material;
  receiveShadow: boolean;
  propTemplate?: StreamedPropTemplate | null;
  enableWorkers?: boolean;
}

interface LoadedChunkEntry {
  key: string;
  cx: number;
  cz: number;
  segments: number;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  propMeshes: THREE.InstancedMesh[];
  props: StreamedChunkPropSpec[];
  colliders: SurfaceCylinderCollider[];
}

const _dummy = new THREE.Object3D();
const _zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

export class SurfaceChunkManager {
  public readonly group = new THREE.Group();
  public readonly damageRegistry: ChunkDamageRegistry;
  private readonly opts: SurfaceChunkManagerOptions;
  private readonly loaded = new Map<string, LoadedChunkEntry>();
  private readonly inflight = new Map<string, number>();
  private readonly syncQueue: { key: string; cx: number; cz: number; seg: number }[] = [];
  private readonly completedQueue: ChunkBuildResult[] = [];
  private readonly workers: Worker[] = [];
  private workerCursor = 0;
  private requestSeq = 1;
  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;
  private horizonMesh: THREE.Mesh | null = null;
  private horizonGeo: THREE.BufferGeometry | null = null;
  private disposed = false;

  constructor(opts: SurfaceChunkManagerOptions) {
    this.opts = opts;
    this.damageRegistry = createChunkDamageRegistry(opts.maxDepth);

    const useWorkers = opts.enableWorkers !== false && typeof Worker !== 'undefined';
    if (useWorkers) {
      for (let i = 0; i < 2; i++) {
        try {
          const w = new Worker(new URL('./chunkTerrainWorker.ts', import.meta.url), {
            type: 'module',
          });
          w.onmessage = (ev: MessageEvent<ChunkBuildResult>) => {
            if (this.disposed) return;
            this.completedQueue.push(ev.data);
          };
          w.onerror = () => {
            this.inflight.clear();
          };
          this.workers.push(w);
        } catch {
          break;
        }
      }
    }

    this.buildHorizonRing(0, 0);
  }

  public getLoadedChunkCount(): number {
    return this.loaded.size;
  }

  public getLoadedChunkKeys(): string[] {
    return Array.from(this.loaded.keys());
  }

  public setPropTemplate(tpl: StreamedPropTemplate): void {
    this.opts.propTemplate = tpl;
    for (const entry of this.loaded.values()) {
      for (let i = 0; i < entry.propMeshes.length; i++) {
        this.group.remove(entry.propMeshes[i]);
        entry.propMeshes[i].dispose();
      }
      entry.propMeshes.length = 0;
      entry.props.length = 0;
      entry.colliders.length = 0;
      this.populateChunkProps(entry);
    }
  }

  public getActiveChunkColliders(): SurfaceCylinderCollider[] {
    const out: SurfaceCylinderCollider[] = [];
    for (const entry of this.loaded.values()) {
      for (let i = 0; i < entry.colliders.length; i++) {
        if (entry.colliders[i].radius > 0) {
          out.push(entry.colliders[i]);
        }
      }
    }
    return out;
  }

  public collectChunkCollidersNear(
    x: number,
    z: number,
    radius: number,
    out: SurfaceCylinderCollider[]
  ): SurfaceCylinderCollider[] {
    const minCx = worldToChunkCoord(x - radius);
    const maxCx = worldToChunkCoord(x + radius);
    const minCz = worldToChunkCoord(z - radius);
    const maxCz = worldToChunkCoord(z + radius);
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const entry = this.loaded.get(chunkKey(cx, cz));
        if (!entry) continue;
        for (let i = 0; i < entry.colliders.length; i++) {
          if (entry.colliders[i].radius > 0) {
            out.push(entry.colliders[i]);
          }
        }
      }
    }
    return out;
  }

  public sampleGroundHeightAt(x: number, z: number): number {
    const base = sampleInfiniteTerrainHeight(
      x,
      z,
      this.opts.terrainStyle,
      this.opts.seedOffset
    );
    return base + sampleCraterOffsetFromRegistry(this.damageRegistry, x, z);
  }

  public prewarmAround(x: number, z: number, syncRadius = 1): void {
    const centerCx = worldToChunkCoord(x);
    const centerCz = worldToChunkCoord(z);
    this.lastCenterCx = centerCx;
    this.lastCenterCz = centerCz;
    this.updateHorizonRing(centerCx * CHUNK_SIZE, centerCz * CHUNK_SIZE);

    for (let dz = -syncRadius; dz <= syncRadius; dz++) {
      for (let dx = -syncRadius; dx <= syncRadius; dx++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const seg = this.targetSegments(dx, dz);
        const res = buildChunkMeshBuffers(this.createBuildRequest(cx, cz, seg));
        this.applyChunkResult(res);
      }
    }
    this.scheduleMissingChunks(centerCx, centerCz);
  }

  public updateAround(x: number, z: number, maxUploadsPerFrame = 3): void {
    if (this.disposed) return;

    let applied = 0;
    while (this.completedQueue.length > 0 && applied < maxUploadsPerFrame) {
      const res = this.completedQueue.shift()!;
      const key = chunkKey(res.cx, res.cz);
      const expectedSeq = this.inflight.get(key);
      if (expectedSeq !== undefined && expectedSeq !== res.requestId) {
        continue;
      }
      this.inflight.delete(key);
      if (
        Number.isFinite(this.lastCenterCx) &&
        (Math.abs(res.cx - this.lastCenterCx) > ACTIVE_CHUNK_RADIUS + 1 ||
          Math.abs(res.cz - this.lastCenterCz) > ACTIVE_CHUNK_RADIUS + 1)
      ) {
        continue;
      }
      this.applyChunkResult(res);
      applied++;
    }

    while (this.syncQueue.length > 0 && applied < maxUploadsPerFrame) {
      const next = this.syncQueue.shift()!;
      this.inflight.delete(next.key);
      if (
        Number.isFinite(this.lastCenterCx) &&
        (Math.abs(next.cx - this.lastCenterCx) > ACTIVE_CHUNK_RADIUS ||
          Math.abs(next.cz - this.lastCenterCz) > ACTIVE_CHUNK_RADIUS)
      ) {
        continue;
      }
      const existing = this.loaded.get(next.key);
      if (existing && existing.segments === next.seg) continue;
      const res = buildChunkMeshBuffers(this.createBuildRequest(next.cx, next.cz, next.seg));
      this.applyChunkResult(res);
      applied++;
    }

    const centerCx = worldToChunkCoord(x);
    const centerCz = worldToChunkCoord(z);
    if (centerCx !== this.lastCenterCx || centerCz !== this.lastCenterCz) {
      this.lastCenterCx = centerCx;
      this.lastCenterCz = centerCz;
      this.evictFarChunks(centerCx, centerCz);
      this.scheduleMissingChunks(centerCx, centerCz);
      this.updateHorizonRing(centerCx * CHUNK_SIZE, centerCz * CHUNK_SIZE);
    }
  }

  public carveCrater(
    x: number,
    z: number,
    radius: number,
    depth: number,
    scorch: number
  ): string[] {
    const affected = recordCraterInRegistry(this.damageRegistry, x, z, radius, depth, scorch);
    for (let i = 0; i < affected.length; i++) {
      const key = affected[i];
      const existing = this.loaded.get(key);
      if (!existing) continue;
      const res = buildChunkMeshBuffers(
        this.createBuildRequest(existing.cx, existing.cz, existing.segments)
      );
      this.applyChunkResult(res);
    }
    return affected;
  }

  public damageStreamedPropsAt(cx: number, cz: number, radius: number): number {
    const rSq = radius * radius;
    let destroyed = 0;
    for (const entry of this.loaded.values()) {
      let dirty = false;
      for (let i = 0; i < entry.props.length; i++) {
        const p = entry.props[i];
        const col = entry.colliders[i];
        if (!col || col.radius <= 0) continue;
        const dx = p.x - cx;
        const dz = p.z - cz;
        if (dx * dx + dz * dz <= rSq) {
          col.radius = 0;
          col.topY = -999;
          markStreamedPropDestroyed(this.damageRegistry, entry.key, p.id);
          destroyed++;
          dirty = true;
        }
      }
      if (dirty) {
        this.syncChunkPropMatrices(entry);
      }
    }
    return destroyed;
  }

  public resetDamage(): void {
    clearChunkDamageRegistry(this.damageRegistry);
    const entries = Array.from(this.loaded.values());
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const res = buildChunkMeshBuffers(
        this.createBuildRequest(entry.cx, entry.cz, entry.segments)
      );
      this.applyChunkResult(res);
    }
  }

  private targetSegments(dx: number, dz: number): number {
    return Math.max(Math.abs(dx), Math.abs(dz)) <= 1 ? INNER_LOD_SEGMENTS : OUTER_LOD_SEGMENTS;
  }

  private createBuildRequest(cx: number, cz: number, segments: number): ChunkBuildRequest {
    const key = chunkKey(cx, cz);
    const rec = this.damageRegistry.chunks.get(key);
    return {
      requestId: this.requestSeq++,
      cx,
      cz,
      segments,
      terrainStyle: this.opts.terrainStyle,
      seedOffset: this.opts.seedOffset,
      palette: this.opts.palette,
      hasHumanColony: this.opts.hasHumanColony,
      inhabitantGlowHex: this.opts.inhabitantGlowHex,
      frostBlend: this.opts.frostBlend,
      maxDepth: this.opts.maxDepth,
      craters: rec ? rec.craters.slice() : [],
    };
  }

  private scheduleMissingChunks(centerCx: number, centerCz: number): void {
    const pending: { cx: number; cz: number; seg: number; distSq: number }[] = [];
    for (let dz = -ACTIVE_CHUNK_RADIUS; dz <= ACTIVE_CHUNK_RADIUS; dz++) {
      for (let dx = -ACTIVE_CHUNK_RADIUS; dx <= ACTIVE_CHUNK_RADIUS; dx++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const key = chunkKey(cx, cz);
        const seg = this.targetSegments(dx, dz);
        const existing = this.loaded.get(key);
        if (existing && existing.segments === seg) continue;
        if (this.inflight.has(key)) continue;
        pending.push({ cx, cz, seg, distSq: dx * dx + dz * dz });
      }
    }
    pending.sort((a, b) => a.distSq - b.distSq);

    for (let i = 0; i < pending.length; i++) {
      const item = pending[i];
      const key = chunkKey(item.cx, item.cz);
      if (this.workers.length > 0) {
        const req = this.createBuildRequest(item.cx, item.cz, item.seg);
        this.inflight.set(key, req.requestId);
        const w = this.workers[this.workerCursor % this.workers.length];
        this.workerCursor++;
        w.postMessage(req);
      } else {
        this.inflight.set(key, this.requestSeq++);
        this.syncQueue.push({ key, cx: item.cx, cz: item.cz, seg: item.seg });
      }
    }
  }

  private evictFarChunks(centerCx: number, centerCz: number): void {
    const evictLimit = ACTIVE_CHUNK_RADIUS + 1;
    for (const [key, entry] of this.loaded.entries()) {
      if (
        Math.abs(entry.cx - centerCx) > evictLimit ||
        Math.abs(entry.cz - centerCz) > evictLimit
      ) {
        this.disposeChunkEntry(entry);
        this.loaded.delete(key);
        this.inflight.delete(key);
      }
    }
    for (let i = this.syncQueue.length - 1; i >= 0; i--) {
      const item = this.syncQueue[i];
      if (
        Math.abs(item.cx - centerCx) > ACTIVE_CHUNK_RADIUS ||
        Math.abs(item.cz - centerCz) > ACTIVE_CHUNK_RADIUS
      ) {
        this.inflight.delete(item.key);
        this.syncQueue.splice(i, 1);
      }
    }
  }

  private applyChunkResult(res: ChunkBuildResult): void {
    const key = chunkKey(res.cx, res.cz);
    const old = this.loaded.get(key);
    if (old) {
      this.disposeChunkEntry(old);
      this.loaded.delete(key);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(res.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(res.normals, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(res.colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(res.uvs, 2));
    geo.setAttribute('aCrater', new THREE.BufferAttribute(res.cratersMask, 1));
    geo.setIndex(new THREE.BufferAttribute(res.indices, 1));
    geo.computeBoundingSphere();

    const mesh = new THREE.Mesh(geo, this.opts.terrainMaterial);
    mesh.receiveShadow = this.opts.receiveShadow;
    this.group.add(mesh);

    const entry: LoadedChunkEntry = {
      key,
      cx: res.cx,
      cz: res.cz,
      segments: res.segments,
      mesh,
      geometry: geo,
      propMeshes: [],
      props: [],
      colliders: [],
    };
    this.populateChunkProps(entry);
    this.loaded.set(key, entry);
  }

  private populateChunkProps(entry: LoadedChunkEntry): void {
    const tpl = this.opts.propTemplate;
    if (!tpl) return;

    const specs = generateDeterministicChunkProps(
      entry.cx,
      entry.cz,
      this.opts.planetId,
      this.opts.terrainStyle,
      this.opts.seedOffset,
      this.damageRegistry,
      tpl.waterCutoffY
    );
    if (specs.length === 0) return;

    entry.props = specs;
    const primaryIndices: number[] = [];
    const rockIndices: number[] = [];
    for (let i = 0; i < specs.length; i++) {
      const p = specs[i];
      if (p.kind === 'primary') {
        primaryIndices.push(i);
        entry.colliders.push({
          x: p.x,
          z: p.z,
          radius: tpl.colliderRadiusPrimary * p.scale,
          baseY: p.y,
          topY: p.y + 4.8 * p.scale,
          standable: false,
        });
      } else {
        rockIndices.push(i);
        entry.colliders.push({
          x: p.x,
          z: p.z,
          radius: tpl.colliderRadiusRock * p.scale,
          baseY: p.y,
          topY: p.y + 2.2 * p.scale,
          standable: true,
        });
      }
    }

    if (primaryIndices.length > 0) {
      for (let m = 0; m < tpl.primaryGeos.length; m++) {
        const inst = new THREE.InstancedMesh(
          tpl.primaryGeos[m],
          tpl.primaryMats[m],
          primaryIndices.length
        );
        inst.userData.propKind = 'primary';
        inst.userData.propSlots = primaryIndices;
        this.group.add(inst);
        entry.propMeshes.push(inst);
      }
    }
    if (rockIndices.length > 0) {
      const inst = new THREE.InstancedMesh(tpl.rockGeo, tpl.rockMat, rockIndices.length);
      inst.userData.propKind = 'rock';
      inst.userData.propSlots = rockIndices;
      this.group.add(inst);
      entry.propMeshes.push(inst);
    }

    this.syncChunkPropMatrices(entry);
  }

  private syncChunkPropMatrices(entry: LoadedChunkEntry): void {
    for (let m = 0; m < entry.propMeshes.length; m++) {
      const inst = entry.propMeshes[m];
      const slots = inst.userData.propSlots as number[];
      for (let k = 0; k < slots.length; k++) {
        const idx = slots[k];
        const col = entry.colliders[idx];
        const p = entry.props[idx];
        if (!col || col.radius <= 0) {
          inst.setMatrixAt(k, _zeroMat);
        } else {
          _dummy.position.set(p.x, p.y, p.z);
          _dummy.rotation.set(0, p.rotY, 0);
          _dummy.scale.setScalar(p.scale);
          _dummy.updateMatrix();
          inst.setMatrixAt(k, _dummy.matrix);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
    }
  }

  private buildHorizonRing(centerX: number, centerZ: number): void {
    const radialSteps = 16;
    const angularSteps = 72;
    const vertCount = (radialSteps + 1) * (angularSteps + 1);
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = new Uint32Array(radialSteps * angularSteps * 6);

    let p = 0;
    for (let r = 0; r < radialSteps; r++) {
      for (let a = 0; a < angularSteps; a++) {
        const i0 = r * (angularSteps + 1) + a;
        const i1 = i0 + 1;
        const i2 = (r + 1) * (angularSteps + 1) + a;
        const i3 = i2 + 1;
        indices[p++] = i0;
        indices[p++] = i2;
        indices[p++] = i1;
        indices[p++] = i1;
        indices[p++] = i2;
        indices[p++] = i3;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));

    const mesh = new THREE.Mesh(geo, this.opts.terrainMaterial);
    mesh.frustumCulled = false;
    this.horizonGeo = geo;
    this.horizonMesh = mesh;
    this.group.add(mesh);
    this.updateHorizonRing(centerX, centerZ);
  }

  private updateHorizonRing(centerX: number, centerZ: number): void {
    if (!this.horizonGeo) return;
    const radialSteps = 16;
    const angularSteps = 72;
    const innerR = 250;
    const outerR = 2850;
    const pos = this.horizonGeo.attributes.position.array as Float32Array;
    const norm = this.horizonGeo.attributes.normal.array as Float32Array;
    const col = this.horizonGeo.attributes.color.array as Float32Array;
    const uv = this.horizonGeo.attributes.uv.array as Float32Array;

    const cVal = new THREE.Color(this.opts.palette[1]);
    const cRid = new THREE.Color(this.opts.palette[2]).lerp(new THREE.Color('#ffffff'), 0.48);
    const tmpC = new THREE.Color();

    for (let r = 0; r <= radialSteps; r++) {
      const frac = r / radialSteps;
      const dist = innerR + Math.pow(frac, 1.75) * (outerR - innerR);
      const curveDrop = Math.pow(Math.max(0, dist - innerR), 2) * 0.000018;
      const seamDrop = r === 0 ? 4.5 : 0;
      for (let a = 0; a <= angularSteps; a++) {
        const ang = (a / angularSteps) * Math.PI * 2;
        const wx = centerX + Math.cos(ang) * dist;
        const wz = centerZ + Math.sin(ang) * dist;
        const idx = r * (angularSteps + 1) + a;
        const h =
          sampleInfiniteTerrainHeight(
            wx,
            wz,
            this.opts.terrainStyle,
            this.opts.seedOffset
          ) -
          curveDrop -
          seamDrop;

        pos[idx * 3] = wx;
        pos[idx * 3 + 1] = h;
        pos[idx * 3 + 2] = wz;

        const eps = 12;
        const hL = sampleInfiniteTerrainHeight(wx - eps, wz, this.opts.terrainStyle, this.opts.seedOffset);
        const hR = sampleInfiniteTerrainHeight(wx + eps, wz, this.opts.terrainStyle, this.opts.seedOffset);
        const hD = sampleInfiniteTerrainHeight(wx, wz - eps, this.opts.terrainStyle, this.opts.seedOffset);
        const hU = sampleInfiniteTerrainHeight(wx, wz + eps, this.opts.terrainStyle, this.opts.seedOffset);
        const nx = hL - hR;
        const ny = 2 * eps;
        const nz = hD - hU;
        const inv = 1 / Math.max(1e-6, Math.hypot(nx, ny, nz));
        norm[idx * 3] = nx * inv;
        norm[idx * 3 + 1] = ny * inv;
        norm[idx * 3 + 2] = nz * inv;

        uv[idx * 2] = wx / 18;
        uv[idx * 2 + 1] = wz / 18;

        tmpC.setRGB(1, 1, 1);
        if (h < 0) {
          tmpC.lerp(cVal, Math.min(1, -h / 5.5) * 0.58);
        } else {
          tmpC.lerp(cRid, Math.min(1, h / 26.0) * 0.62);
        }
        col[idx * 3] = tmpC.r;
        col[idx * 3 + 1] = tmpC.g;
        col[idx * 3 + 2] = tmpC.b;
      }
    }
    this.horizonGeo.attributes.position.needsUpdate = true;
    this.horizonGeo.attributes.normal.needsUpdate = true;
    this.horizonGeo.attributes.color.needsUpdate = true;
    this.horizonGeo.attributes.uv.needsUpdate = true;
  }

  private disposeChunkEntry(entry: LoadedChunkEntry): void {
    this.group.remove(entry.mesh);
    entry.geometry.dispose();
    for (let i = 0; i < entry.propMeshes.length; i++) {
      this.group.remove(entry.propMeshes[i]);
      entry.propMeshes[i].dispose();
    }
    entry.propMeshes.length = 0;
  }

  public dispose(): void {
    this.disposed = true;
    for (let i = 0; i < this.workers.length; i++) {
      this.workers[i].terminate();
    }
    this.workers.length = 0;
    for (const entry of this.loaded.values()) {
      this.disposeChunkEntry(entry);
    }
    this.loaded.clear();
    this.inflight.clear();
    this.syncQueue.length = 0;
    this.completedQueue.length = 0;
    if (this.horizonMesh) {
      this.group.remove(this.horizonMesh);
      this.horizonMesh = null;
    }
    if (this.horizonGeo) {
      this.horizonGeo.dispose();
      this.horizonGeo = null;
    }
  }
}
