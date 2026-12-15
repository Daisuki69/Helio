import fs from 'node:fs';
import path from 'node:path';

const MODELS_ROOT = 'E:\\helio-deps\\models';
const MANIFEST_PATH = path.resolve(process.cwd(), 'src/data/assetManifest.json');

const NEW_WEAPONS = [
  { key: 'weapon_revolver', role: 'hand-cannon', source: 'quaternius-glb', item: 'animatedguns/Revolver', license: 'CC0-1.0', targetHeight: 0.44, yawOffsetRad: 0 },
  { key: 'weapon_lightning', role: 'lightning-arc', source: 'quaternius-glb', item: 'scifigun/LightningGun', license: 'CC0-1.0', targetHeight: 0.62, yawOffsetRad: 0 },
  { key: 'weapon_raygun', role: 'photon-ray', source: 'quaternius-glb', item: 'scifigun/Ray Gun', license: 'CC0-1.0', targetHeight: 0.48, yawOffsetRad: 0 },
  { key: 'weapon_sawedoff', role: 'sawed-off', source: 'quaternius-glb', item: 'survival/Shotgun_SawedOff', license: 'CC0-1.0', targetHeight: 0.54, yawOffsetRad: Math.PI * 0.5 },
  { key: 'weapon_pistol', role: 'sidearm', source: 'quaternius-glb', item: 'scifigun/Pistol', license: 'CC0-1.0', targetHeight: 0.4, yawOffsetRad: 0 },
  { key: 'weapon_longpistol', role: 'orbital-designator', source: 'quaternius-glb', item: 'scifigun/LongPistol', license: 'CC0-1.0', targetHeight: 0.56, yawOffsetRad: 0 },
  { key: 'weapon_blaster_d', role: 'flamethrower', source: 'kenney-glb', item: 'blaster-kit/blaster-d', license: 'CC0-1.0', targetHeight: 0.62, yawOffsetRad: Math.PI },
  { key: 'weapon_blaster_e', role: 'rotary-minigun', source: 'kenney-glb', item: 'blaster-kit/blaster-e', license: 'CC0-1.0', targetHeight: 0.78, yawOffsetRad: Math.PI },
  { key: 'weapon_blaster_f', role: 'mini-nuke', source: 'kenney-glb', item: 'blaster-kit/blaster-f', license: 'CC0-1.0', targetHeight: 0.76, yawOffsetRad: Math.PI },
  { key: 'weapon_blaster_g', role: 'grenade-launcher', source: 'kenney-glb', item: 'blaster-kit/blaster-g', license: 'CC0-1.0', targetHeight: 0.6, yawOffsetRad: Math.PI },
  { key: 'weapon_blaster_m', role: 'vortex-gun', source: 'kenney-glb', item: 'blaster-kit/blaster-m', license: 'CC0-1.0', targetHeight: 0.56, yawOffsetRad: Math.PI },
  { key: 'weapon_blaster_p', role: 'cosmic-cannon', source: 'kenney-glb', item: 'blaster-kit/blaster-p', license: 'CC0-1.0', targetHeight: 0.72, yawOffsetRad: Math.PI },
  { key: 'weapon_grenade', role: 'sticky-c4', source: 'kenney-glb', item: 'blaster-kit/grenade-a', license: 'CC0-1.0', targetHeight: 0.24, yawOffsetRad: 0 },
];

const dir = path.join(MODELS_ROOT, 'weapons');
fs.mkdirSync(dir, { recursive: true });

async function pullOne(spec) {
  const outPath = path.join(dir, `${spec.key}.glb`);
  const url = `https://assets.codepawl.com/f/${spec.source}/${encodeURIComponent(spec.item)}/web.glb`;
  if (fs.existsSync(outPath)) {
    const existing = fs.readFileSync(outPath);
    if (existing.length > 100 && existing.readUInt32LE(0) === 0x46546c67) {
      return { spec, bytes: existing.length, cached: true };
    }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${spec.key} (${url})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 100 || buf.readUInt32LE(0) !== 0x46546c67) {
    throw new Error(`Invalid GLB header for ${spec.key}`);
  }
  fs.writeFileSync(outPath, buf);
  return { spec, bytes: buf.length, cached: false };
}

const results = await Promise.all(NEW_WEAPONS.map(pullOne));
let addedBytes = 0;
for (const r of results) {
  addedBytes += r.bytes;
  console.log(`${r.cached ? 'CACHED' : 'PULLED'} weapons/${r.spec.key}.glb (${(r.bytes / 1024).toFixed(1)} KB)`);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
const existingList = Array.isArray(manifest.categories?.weapons) ? manifest.categories.weapons : [];
const byKey = new Map(existingList.map((e) => [e.key, e]));
for (const r of results) {
  byKey.set(r.spec.key, {
    key: r.spec.key,
    role: r.spec.role,
    url: `/models/weapons/${r.spec.key}.glb`,
    targetHeight: r.spec.targetHeight,
    yawOffsetRad: r.spec.yawOffsetRad,
    source: `${r.spec.source}:${r.spec.item}`,
    license: r.spec.license,
    bytes: r.bytes,
  });
}
manifest.categories.weapons = Array.from(byKey.values());
manifest.version = 3;
fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(`DONE: ${results.length} weapons verified (${(addedBytes / 1024).toFixed(1)} KB), total weapons in manifest: ${manifest.categories.weapons.length}`);
