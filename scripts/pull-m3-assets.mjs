import fs from 'node:fs';
import path from 'node:path';

const MODELS_ROOT = 'E:\\helio-deps\\models';
const MANIFEST_PATH = path.resolve(process.cwd(), 'src/data/assetManifest.json');

const ASSETS = [
  { key: 'skyscraper_a', category: 'earthCity', subdir: 'earth', role: 'skyscraper', source: 'kenney-glb', item: 'city-kit-commercial/building-skyscraper-a', license: 'CC0-1.0', targetHeight: 36, yawOffsetRad: 0 },
  { key: 'skyscraper_b', category: 'earthCity', subdir: 'earth', role: 'skyscraper', source: 'kenney-glb', item: 'city-kit-commercial/building-skyscraper-b', license: 'CC0-1.0', targetHeight: 44, yawOffsetRad: 0 },
  { key: 'skyscraper_c', category: 'earthCity', subdir: 'earth', role: 'skyscraper', source: 'kenney-glb', item: 'city-kit-commercial/building-skyscraper-c', license: 'CC0-1.0', targetHeight: 40, yawOffsetRad: 0 },
  { key: 'skyscraper_d', category: 'earthCity', subdir: 'earth', role: 'skyscraper', source: 'kenney-glb', item: 'city-kit-commercial/building-skyscraper-d', license: 'CC0-1.0', targetHeight: 48, yawOffsetRad: 0 },
  { key: 'skyscraper_e', category: 'earthCity', subdir: 'earth', role: 'skyscraper', source: 'kenney-glb', item: 'city-kit-commercial/building-skyscraper-e', license: 'CC0-1.0', targetHeight: 38, yawOffsetRad: 0 },
  { key: 'commercial_a', category: 'earthCity', subdir: 'earth', role: 'commercial', source: 'kenney-glb', item: 'city-kit-commercial/building-a', license: 'CC0-1.0', targetHeight: 19, yawOffsetRad: 0 },
  { key: 'commercial_b', category: 'earthCity', subdir: 'earth', role: 'commercial', source: 'kenney-glb', item: 'city-kit-commercial/building-b', license: 'CC0-1.0', targetHeight: 18, yawOffsetRad: 0 },
  { key: 'commercial_c', category: 'earthCity', subdir: 'earth', role: 'commercial', source: 'kenney-glb', item: 'city-kit-commercial/building-c', license: 'CC0-1.0', targetHeight: 15, yawOffsetRad: 0 },
  { key: 'commercial_d', category: 'earthCity', subdir: 'earth', role: 'commercial', source: 'kenney-glb', item: 'city-kit-commercial/building-d', license: 'CC0-1.0', targetHeight: 20, yawOffsetRad: 0 },
  { key: 'commercial_e', category: 'earthCity', subdir: 'earth', role: 'commercial', source: 'kenney-glb', item: 'city-kit-commercial/building-e', license: 'CC0-1.0', targetHeight: 16, yawOffsetRad: 0 },
  { key: 'suburban_a', category: 'earthCity', subdir: 'earth', role: 'suburban', source: 'kenney-glb', item: 'city-kit-suburban/building-type-a', license: 'CC0-1.0', targetHeight: 8.5, yawOffsetRad: 0 },
  { key: 'suburban_b', category: 'earthCity', subdir: 'earth', role: 'suburban', source: 'kenney-glb', item: 'city-kit-suburban/building-type-b', license: 'CC0-1.0', targetHeight: 10.5, yawOffsetRad: 0 },
  { key: 'suburban_c', category: 'earthCity', subdir: 'earth', role: 'suburban', source: 'kenney-glb', item: 'city-kit-suburban/building-type-c', license: 'CC0-1.0', targetHeight: 9.5, yawOffsetRad: 0 },
  { key: 'suburban_d', category: 'earthCity', subdir: 'earth', role: 'suburban', source: 'kenney-glb', item: 'city-kit-suburban/building-type-d', license: 'CC0-1.0', targetHeight: 11.0, yawOffsetRad: 0 },

  { key: 'sedan', category: 'vehicles', subdir: 'vehicles', role: 'earth-car', source: 'kenney-glb', item: 'car-kit/sedan', license: 'CC0-1.0', targetHeight: 1.65, yawOffsetRad: 0 },
  { key: 'sedan_sports', category: 'vehicles', subdir: 'vehicles', role: 'earth-car', source: 'kenney-glb', item: 'car-kit/sedan-sports', license: 'CC0-1.0', targetHeight: 1.45, yawOffsetRad: 0 },
  { key: 'truck', category: 'vehicles', subdir: 'vehicles', role: 'earth-car', source: 'kenney-glb', item: 'car-kit/truck', license: 'CC0-1.0', targetHeight: 2.05, yawOffsetRad: 0 },
  { key: 'ambulance', category: 'vehicles', subdir: 'vehicles', role: 'earth-car', source: 'kenney-glb', item: 'car-kit/ambulance', license: 'CC0-1.0', targetHeight: 2.25, yawOffsetRad: 0 },
  { key: 'nasa_rover', category: 'vehicles', subdir: 'vehicles', role: 'space-rover', source: 'nasa-3d-glb', item: 'mars-exploration-rover-opportunity-mer-b', license: 'Public Domain', targetHeight: 2.1, yawOffsetRad: 0 },

  { key: 'tree_oak', category: 'nature', subdir: 'nature', role: 'terran-tree', source: 'kenney-glb', item: 'nature-kit/tree_oak', license: 'CC0-1.0', targetHeight: 7.5, yawOffsetRad: 0 },
  { key: 'tree_pine', category: 'nature', subdir: 'nature', role: 'pine-tree', source: 'kenney-glb', item: 'platformer-kit/tree-pine', license: 'CC0-1.0', targetHeight: 9.0, yawOffsetRad: 0 },
  { key: 'tree_pine_snow', category: 'nature', subdir: 'nature', role: 'snow-tree', source: 'kenney-glb', item: 'platformer-kit/tree-pine-snow', license: 'CC0-1.0', targetHeight: 8.5, yawOffsetRad: 0 },
  { key: 'rock_crystals', category: 'nature', subdir: 'nature', role: 'crystal-rock', source: 'kenney-glb', item: 'space-kit/rock_crystalsLargeA', license: 'CC0-1.0', targetHeight: 5.5, yawOffsetRad: 0 },

  { key: 'hangar_dome', category: 'alienStructures', subdir: 'space', role: 'dome-base', source: 'kenney-glb', item: 'space-kit/hangar_roundGlass', license: 'CC0-1.0', targetHeight: 9.5, yawOffsetRad: 0 },
  { key: 'hangar_large', category: 'alienStructures', subdir: 'space', role: 'outpost-hall', source: 'kenney-glb', item: 'space-kit/hangar_largeA', license: 'CC0-1.0', targetHeight: 8.5, yawOffsetRad: 0 },
  { key: 'rocket_base', category: 'alienStructures', subdir: 'space', role: 'spire-base', source: 'kenney-glb', item: 'space-kit/rocket_baseA', license: 'CC0-1.0', targetHeight: 12.5, yawOffsetRad: 0 },

  { key: 'human_male_casual', category: 'characters', subdir: 'characters', role: 'human', source: 'quaternius-glb', item: 'animatedmen/Male_Casual', license: 'CC0-1.0', targetHeight: 1.78, yawOffsetRad: 0 },
  { key: 'human_male_suit', category: 'characters', subdir: 'characters', role: 'human', source: 'quaternius-glb', item: 'animatedmen/Male_Suit', license: 'CC0-1.0', targetHeight: 1.8, yawOffsetRad: 0 },
  { key: 'human_woman', category: 'characters', subdir: 'characters', role: 'human', source: 'quaternius-glb', item: 'animatedwoman/Animated Woman', license: 'CC0-1.0', targetHeight: 1.72, yawOffsetRad: 0 },
  { key: 'alien_tall', category: 'characters', subdir: 'characters', role: 'alien', source: 'quaternius-glb', item: 'animatedalien/Alien', license: 'CC0-1.0', targetHeight: 1.95, yawOffsetRad: 0 },
  { key: 'alien_helmet', category: 'characters', subdir: 'characters', role: 'alien-armored', source: 'quaternius-glb', item: 'animatedalien/Alien_Helmet', license: 'CC0-1.0', targetHeight: 1.92, yawOffsetRad: 0 },
  { key: 'alien_robot', category: 'characters', subdir: 'characters', role: 'synth', source: 'quaternius-glb', item: 'animatedrobot/Robot', license: 'CC0-1.0', targetHeight: 1.9, yawOffsetRad: 0 },

  { key: 'wildlife_deer', category: 'wildlife', subdir: 'wildlife', role: 'quadruped', source: 'quaternius-glb', item: 'cutemonsters/Deer', license: 'CC0-1.0', targetHeight: 1.85, yawOffsetRad: 0 },
  { key: 'wildlife_mushroom', category: 'wildlife', subdir: 'wildlife', role: 'hopper', source: 'quaternius-glb', item: 'cutemonsters/Mushroom', license: 'CC0-1.0', targetHeight: 1.55, yawOffsetRad: 0 },
  { key: 'wildlife_dragon', category: 'wildlife', subdir: 'wildlife', role: 'flyer-large', source: 'quaternius-glb', item: 'animatedmonster/Dragon', license: 'CC0-1.0', targetHeight: 2.9, yawOffsetRad: 0 },
  { key: 'wildlife_bat', category: 'wildlife', subdir: 'wildlife', role: 'flyer-small', source: 'quaternius-glb', item: 'animatedmonster/Bat', license: 'CC0-1.0', targetHeight: 1.6, yawOffsetRad: 0 },

  { key: 'weapon_sniper', category: 'weapons', subdir: 'weapons', role: 'sniper-rifle', source: 'quaternius-glb', item: 'scifigun/Sniper rifle', license: 'CC0-1.0', targetHeight: 0.92, yawOffsetRad: Math.PI },
  { key: 'weapon_rifle', category: 'weapons', subdir: 'weapons', role: 'plasma-rifle', source: 'quaternius-glb', item: 'scifigun/Rifle', license: 'CC0-1.0', targetHeight: 0.72, yawOffsetRad: Math.PI },
  { key: 'weapon_shotgun', category: 'weapons', subdir: 'weapons', role: 'breacher-shotgun', source: 'quaternius-glb', item: 'animatedguns/Shotgun', license: 'CC0-1.0', targetHeight: 0.68, yawOffsetRad: Math.PI },
  { key: 'weapon_blaster', category: 'weapons', subdir: 'weapons', role: 'cryo-ray', source: 'kenney-glb', item: 'blaster-kit/blaster-a', license: 'CC0-1.0', targetHeight: 0.56, yawOffsetRad: Math.PI },
];

async function downloadOne(spec) {
  const dir = path.join(MODELS_ROOT, spec.subdir);
  fs.mkdirSync(dir, { recursive: true });
  const fileName = `${spec.key}.glb`;
  const outPath = path.join(dir, fileName);
  const url = `https://assets.codepawl.com/f/${spec.source}/${encodeURIComponent(spec.item)}/web.glb`;

  if (fs.existsSync(outPath)) {
    const existing = fs.readFileSync(outPath);
    if (existing.length > 100 && existing.readUInt32LE(0) === 0x46546c67) {
      return { spec, bytes: existing.length, cached: true };
    }
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${spec.key} (${url})`);
  }
  const arrBuf = await res.arrayBuffer();
  const buf = Buffer.from(arrBuf);
  if (buf.length < 100 || buf.readUInt32LE(0) !== 0x46546c67) {
    throw new Error(`Invalid GLB header for ${spec.key} (${buf.length} bytes)`);
  }
  fs.writeFileSync(outPath, buf);
  return { spec, bytes: buf.length, cached: false };
}

const results = [];
const concurrency = 6;
let cursor = 0;

async function worker() {
  while (cursor < ASSETS.length) {
    const idx = cursor++;
    const r = await downloadOne(ASSETS[idx]);
    results[idx] = r;
    process.stdout.write(
      `${r.cached ? 'CACHED' : 'PULLED'} ${r.spec.subdir}/${r.spec.key}.glb (${(r.bytes / 1024).toFixed(1)} KB)\n`
    );
  }
}

await Promise.all(Array.from({ length: concurrency }, () => worker()));

const existingManifest = fs.existsSync(MANIFEST_PATH)
  ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  : { version: 1, storageRoot: MODELS_ROOT, publicPrefix: '/models', dracoPath: '/draco/' };

const categories = {
  earthCity: [],
  vehicles: [],
  nature: [],
  characters: [],
  wildlife: [],
  alienStructures: [],
  weapons: [],
};

let totalBytes = 0;
for (const r of results) {
  totalBytes += r.bytes;
  categories[r.spec.category].push({
    key: r.spec.key,
    role: r.spec.role,
    url: `/models/${r.spec.subdir}/${r.spec.key}.glb`,
    targetHeight: r.spec.targetHeight,
    yawOffsetRad: r.spec.yawOffsetRad,
    source: `${r.spec.source}:${r.spec.item}`,
    license: r.spec.license,
    bytes: r.bytes,
  });
}

const nextManifest = {
  ...existingManifest,
  version: 2,
  categories,
};
fs.writeFileSync(MANIFEST_PATH, JSON.stringify(nextManifest, null, 2) + '\n', 'utf8');
console.log(
  `DONE: ${results.length} GLBs verified in ${MODELS_ROOT} (${(totalBytes / (1024 * 1024)).toFixed(2)} MB total)`
);
