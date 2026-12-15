import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const stlPath = process.argv[2] ?? 'F:\\Downloads\\Swabbable_Anatomical_Vagina_Vulva_High_Res.stl';
const housingPath = process.argv[3] ?? 'E:\\helio-deps\\models\\raw\\housing_B075HWX45W.glb';
const modelsRoot = 'E:\\helio-deps\\models';
const outGlbPath = path.join(modelsRoot, 'vagina_moon.glb');
const manifestPath = path.resolve(process.cwd(), 'src/data/assetManifest.json');

if (!fs.existsSync(stlPath)) {
  console.error(`Missing STL: ${stlPath}`);
  process.exit(1);
}
if (!fs.existsSync(housingPath)) {
  console.error(`Missing housing GLB: ${housingPath}`);
  process.exit(1);
}
fs.mkdirSync(modelsRoot, { recursive: true });

const mcpPkgDir = fs.realpathSync('E:/helio-deps/asset-proc-mcp/node_modules/3d-asset-processing-mcp');
const req = createRequire(path.join(mcpPkgDir, 'package.json'));
const { Document, NodeIO } = req('@gltf-transform/core');
const { ALL_EXTENSIONS, KHRDracoMeshCompression, KHRMaterialsClearcoat } = req('@gltf-transform/extensions');
const { MeshoptDecoder, MeshoptSimplifier } = req('meshoptimizer');
const draco3d = req('draco3dgltf');

await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
const dracoEncoder = await draco3d.createEncoderModule();
const dracoDecoder = await draco3d.createDecoderModule();

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'draco3d.encoder': dracoEncoder,
    'draco3d.decoder': dracoDecoder,
  });

function parseBinaryStl(filePath) {
  const buf = fs.readFileSync(filePath);
  const triCount = buf.readUInt32LE(80);
  const positions = new Float32Array(triCount * 9);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < triCount; i++) {
    const base = 84 + i * 50;
    for (let v = 0; v < 3; v++) {
      const vo = base + 12 + v * 12;
      const x = buf.readFloatLE(vo);
      const y = buf.readFloatLE(vo + 4);
      const z = buf.readFloatLE(vo + 8);
      const idx = (i * 3 + v) * 3;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  return { triCount, positions, minX, maxX, minY, maxY, minZ, maxZ };
}

function computeSmoothNormals(posArr, idxArr) {
  const normals = new Float32Array(posArr.length);
  const triCount = idxArr.length / 3;
  for (let t = 0; t < triCount; t++) {
    const i0 = idxArr[t * 3] * 3;
    const i1 = idxArr[t * 3 + 1] * 3;
    const i2 = idxArr[t * 3 + 2] * 3;
    const ax = posArr[i1] - posArr[i0];
    const ay = posArr[i1 + 1] - posArr[i0 + 1];
    const az = posArr[i1 + 2] - posArr[i0 + 2];
    const bx = posArr[i2] - posArr[i0];
    const by = posArr[i2 + 1] - posArr[i0 + 1];
    const bz = posArr[i2 + 2] - posArr[i0 + 2];
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    normals[i0] += nx;
    normals[i0 + 1] += ny;
    normals[i0 + 2] += nz;
    normals[i1] += nx;
    normals[i1 + 1] += ny;
    normals[i1 + 2] += nz;
    normals[i2] += nx;
    normals[i2 + 1] += ny;
    normals[i2 + 2] += nz;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (len > 1e-8) {
      normals[i] /= len;
      normals[i + 1] /= len;
      normals[i + 2] /= len;
    } else {
      normals[i] = 0;
      normals[i + 1] = 0;
      normals[i + 2] = 1;
    }
  }
  return normals;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const stl = parseBinaryStl(stlPath);
const cx = (stl.minX + stl.maxX) * 0.5;
const cz = (stl.minZ + stl.maxZ) * 0.5;
const halfW = Math.max(1e-4, (stl.maxX - stl.minX) * 0.5);
const halfH = Math.max(1e-4, (stl.maxZ - stl.minZ) * 0.5);
const depthY = Math.max(1e-4, stl.maxY - stl.minY);

const housingScaleXY = 1.24;
const innerLimitR = 0.485;
const scaleX = (innerLimitR * 1.18) / halfW;
const scaleY = (innerLimitR * 1.06) / halfH;
const scaleZ = 1.66 / depthY;
const frontZ = 0.96;

const orientedPos = new Float32Array(stl.positions.length);
for (let i = 0; i < stl.positions.length; i += 3) {
  let x = (stl.positions[i] - cx) * scaleX;
  let y = (stl.positions[i + 2] - cz) * scaleY;
  const z = frontZ - (stl.positions[i + 1] - stl.minY) * scaleZ;
  const r = Math.hypot(x, y);
  if (r > innerLimitR) {
    const k = innerLimitR / r;
    x *= k;
    y *= k;
  }
  orientedPos[i] = x;
  orientedPos[i + 1] = y;
  orientedPos[i + 2] = z;
}

function weldPositions(rawPos, tol = 0.0008) {
  const inv = 1 / tol;
  const vertCount = rawPos.length / 3;
  const map = new Map();
  const welded = [];
  const indices = new Uint32Array(vertCount);
  for (let i = 0; i < vertCount; i++) {
    const x = rawPos[i * 3];
    const y = rawPos[i * 3 + 1];
    const z = rawPos[i * 3 + 2];
    const key = `${Math.round(x * inv)}_${Math.round(y * inv)}_${Math.round(z * inv)}`;
    let idx = map.get(key);
    if (idx === undefined) {
      idx = welded.length / 3;
      map.set(key, idx);
      welded.push(x, y, z);
    }
    indices[i] = idx;
  }
  const cleanIdx = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    if (a !== b && b !== c && a !== c) {
      cleanIdx.push(a, b, c);
    }
  }
  return { positions: new Float32Array(welded), indices: new Uint32Array(cleanIdx) };
}

function compactMesh(positions, indices) {
  const remap = new Int32Array(positions.length / 3).fill(-1);
  const outPos = [];
  const outIdx = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) {
    const oldV = indices[i];
    let newV = remap[oldV];
    if (newV === -1) {
      newV = outPos.length / 3;
      remap[oldV] = newV;
      outPos.push(positions[oldV * 3], positions[oldV * 3 + 1], positions[oldV * 3 + 2]);
    }
    outIdx[i] = newV;
  }
  return { positions: new Float32Array(outPos), indices: outIdx };
}

const welded = weldPositions(orientedPos, 0.0009);
const targetIndexCount = Math.max(9000, Math.floor(32000 * 3));
const [simplifiedIdx] = MeshoptSimplifier.simplify(
  welded.indices,
  welded.positions,
  3,
  targetIndexCount,
  0.02
);
const compacted = compactMesh(welded.positions, simplifiedIdx);
const simpPos = compacted.positions;
const simpIdx = compacted.indices;
const simpNorm = computeSmoothNormals(simpPos, simpIdx);

const vertCount = simpPos.length / 3;
const simpColors = new Float32Array(vertCount * 3);
for (let i = 0; i < vertCount; i++) {
  const x = simpPos[i * 3];
  const y = simpPos[i * 3 + 1];
  const z = simpPos[i * 3 + 2];
  const depthFactor = smoothstep(0.92, 0.42, z);
  const cleftMask = (1 - smoothstep(0.05, 0.24, Math.abs(x))) * (1 - smoothstep(0.18, 0.36, Math.abs(y)));
  const innerBlend = clamp01(cleftMask * 0.72 + depthFactor * 0.85);
  let rCol = lerp(0.92, 0.76, innerBlend);
  let gCol = lerp(0.67, 0.34, innerBlend);
  let bCol = lerp(0.68, 0.42, innerBlend);
  const deepShade = smoothstep(0.68, -0.35, z);
  rCol = lerp(rCol, 0.38, deepShade);
  gCol = lerp(gCol, 0.09, deepShade);
  bCol = lerp(bCol, 0.17, deepShade);
  simpColors[i * 3] = rCol;
  simpColors[i * 3 + 1] = gCol;
  simpColors[i * 3 + 2] = bCol;
}

const housingDoc = await io.read(housingPath);
const hPrim = housingDoc.getRoot().listMeshes()[0].listPrimitives()[0];
const hPosAttr = hPrim.getAttribute('POSITION');
const hIdxAttr = hPrim.getIndices();
const hRawIdx = hIdxAttr.getArray();
const hTriPos = new Float32Array(hRawIdx.length * 3);
for (let i = 0; i < hRawIdx.length; i++) {
  const [hx, hy, hz] = hPosAttr.getElement(hRawIdx[i], []);
  hTriPos[i * 3] = hx * housingScaleXY;
  hTriPos[i * 3 + 1] = -hz * housingScaleXY;
  hTriPos[i * 3 + 2] = hy;
}
const hWelded = weldPositions(hTriPos, 0.0004);
const hPos = hWelded.positions;
const hIdx = hWelded.indices;
const hNorm = computeSmoothNormals(hPos, hIdx);

const hVertCount = hPos.length / 3;
const hColors = new Float32Array(hVertCount * 3);
for (let i = 0; i < hVertCount; i++) {
  const x = hPos[i * 3];
  const y = hPos[i * 3 + 1];
  const z = hPos[i * 3 + 2];
  const r = Math.hypot(x, y);
  const insideWall =
    (1 - smoothstep(0.455, 0.505, r)) *
    smoothstep(0.96, 0.72, z) *
    smoothstep(-0.985, -0.92, z);
  const darkBack = insideWall * smoothstep(0.92, 0.35, z);
  const shade = clamp01(insideWall * 0.78 + darkBack * 0.22);
  hColors[i * 3] = lerp(0.96, 0.14, shade);
  hColors[i * 3 + 1] = lerp(0.79, 0.03, shade);
  hColors[i * 3 + 2] = lerp(0.85, 0.06, shade);
}

const outDoc = new Document();
const outBuf = outDoc.createBuffer();
const clearcoatExt = outDoc.createExtension(KHRMaterialsClearcoat);

const housingMat = outDoc
  .createMaterial('PearlPinkHousing')
  .setBaseColorFactor([1.0, 1.0, 1.0, 1.0])
  .setMetallicFactor(0.14)
  .setRoughnessFactor(0.26)
  .setDoubleSided(true);
housingMat.setExtension(
  'KHR_materials_clearcoat',
  clearcoatExt.createClearcoat().setClearcoatFactor(0.72).setClearcoatRoughnessFactor(0.16)
);

const insertMat = outDoc
  .createMaterial('AnatomicalSiliconeInsert')
  .setBaseColorFactor([1.0, 1.0, 1.0, 1.0])
  .setMetallicFactor(0.02)
  .setRoughnessFactor(0.36)
  .setDoubleSided(true);
insertMat.setExtension(
  'KHR_materials_clearcoat',
  clearcoatExt.createClearcoat().setClearcoatFactor(0.38).setClearcoatRoughnessFactor(0.24)
);

const outHousingPrim = outDoc
  .createPrimitive()
  .setMaterial(housingMat)
  .setAttribute('POSITION', outDoc.createAccessor().setType('VEC3').setArray(hPos).setBuffer(outBuf))
  .setAttribute('NORMAL', outDoc.createAccessor().setType('VEC3').setArray(hNorm).setBuffer(outBuf))
  .setAttribute('COLOR_0', outDoc.createAccessor().setType('VEC3').setArray(hColors).setBuffer(outBuf))
  .setIndices(outDoc.createAccessor().setType('SCALAR').setArray(hIdx).setBuffer(outBuf));

const outInsertPrim = outDoc
  .createPrimitive()
  .setMaterial(insertMat)
  .setAttribute('POSITION', outDoc.createAccessor().setType('VEC3').setArray(simpPos).setBuffer(outBuf))
  .setAttribute('NORMAL', outDoc.createAccessor().setType('VEC3').setArray(simpNorm).setBuffer(outBuf))
  .setAttribute('COLOR_0', outDoc.createAccessor().setType('VEC3').setArray(simpColors).setBuffer(outBuf))
  .setIndices(outDoc.createAccessor().setType('SCALAR').setArray(simpIdx).setBuffer(outBuf));

const rootScene = outDoc.createScene('VaginaMoon');
const rootNode = outDoc.createNode('VaginaMoonRoot');
rootNode.addChild(outDoc.createNode('PearlPinkEnclosure').setMesh(outDoc.createMesh('Enclosure').addPrimitive(outHousingPrim)));
rootNode.addChild(outDoc.createNode('AnatomicalInsert').setMesh(outDoc.createMesh('Insert').addPrimitive(outInsertPrim)));
rootScene.addChild(rootNode);

outDoc.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({
  method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER,
  encodeSpeed: 5,
  decodeSpeed: 5,
});

await io.write(outGlbPath, outDoc);

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
manifest.vaginaMoon = {
  url: '/models/vagina_moon.glb',
  ready: true,
  rotDeg: [0, 0, 0],
  scaleMul: 3.95,
  zOffsetRatio: -0.35,
  source: 'Thingiverse #5389526 (chrissyhroberts / LSHTM) + asset-gate abo-glb:B075HWX45W',
  license: 'CC-BY-4.0',
};
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

const sizeKb = (fs.statSync(outGlbPath).size / 1024).toFixed(1);
console.log(
  `COMPOSITE_OK ${outGlbPath} (${sizeKb} KB) | insertTris=${simpIdx.length / 3} housingTris=${hIdx.length / 3}`
);
