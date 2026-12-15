import * as THREE from 'three';
import assetManifest from '../data/assetManifest.json';
import type { AlienSpeciesId, FloraStyle, InhabitantKind, SettlementTheme } from './surfaceEcosystem';

interface ManifestEntry {
  key: string;
  role: string;
  url: string;
  targetHeight: number;
  yawOffsetRad: number;
}

const byKey = new Map<string, ManifestEntry>();
const allCats = assetManifest.categories as Record<string, ManifestEntry[]>;
for (const list of Object.values(allCats)) {
  if (!Array.isArray(list)) continue;
  for (let i = 0; i < list.length; i++) {
    byKey.set(list[i].key, list[i]);
  }
}

export function getManifestAsset(key: string): ManifestEntry | null {
  return byKey.get(key) ?? null;
}

export function getEarthBuildingAsset(assetKey: string): ManifestEntry | null {
  return getManifestAsset(assetKey);
}

export function getVehicleAsset(key: string): ManifestEntry | null {
  return getManifestAsset(key);
}

export function getCharacterAssetForKind(kind: InhabitantKind, idx: number): ManifestEntry | null {
  if (kind === 'human') {
    const keys = ['human_male_casual', 'human_male_suit'];
    return getManifestAsset(keys[idx % keys.length]);
  }
  if (kind === 'solari-crystal' || kind === 'kronos-warden' || kind === 'pyro-obsidian') {
    return getManifestAsset('alien_robot');
  }
  if (kind === 'vesperian-chitin' || kind === 'arrakian-nomad' || kind === 'cryo-kin') {
    return getManifestAsset(idx % 3 === 0 ? 'alien_tall' : 'alien_helmet');
  }
  return getManifestAsset(idx % 3 === 0 ? 'alien_helmet' : 'alien_tall');
}

export function getWildlifeAssetForSpecies(speciesId: AlienSpeciesId): ManifestEntry | null {
  if (speciesId === 'terran-stag') return getManifestAsset('wildlife_deer');
  if (
    speciesId === 'spore-hopper' ||
    speciesId === 'martian-crawler' ||
    speciesId === 'brood-crawler' ||
    speciesId === 'reef-strider' ||
    speciesId === 'silicon-golem' ||
    speciesId === 'cryo-stalker'
  ) {
    return getManifestAsset('wildlife_mushroom');
  }
  if (
    speciesId === 'pandora-banshee' ||
    speciesId === 'magma-drake' ||
    speciesId === 'sky-whale' ||
    speciesId === 'ring-serpent'
  ) {
    return getManifestAsset('wildlife_dragon');
  }
  if (
    speciesId === 'terran-bird' ||
    speciesId === 'venus-manta' ||
    speciesId === 'storm-glider' ||
    speciesId === 'ring-glider' ||
    speciesId === 'ash-raven' ||
    speciesId === 'frost-wraith' ||
    speciesId === 'solar-wisp' ||
    speciesId === 'sky-jelly'
  ) {
    return getManifestAsset('wildlife_bat');
  }
  return null;
}

export function getAlienStructureAsset(theme: SettlementTheme, idx: number): ManifestEntry | null {
  if (theme === 'pandora-sanctuary' || theme === 'atlantis-coral') return null;
  const keys = ['hangar_dome', 'hangar_large', 'rocket_base'];
  return getManifestAsset(keys[idx % keys.length]);
}

export function getBiomeFloraAsset(flora: FloraStyle): { entry: ManifestEntry; tintHex?: number; targetHeight: number } | null {
  if (flora === 'terran-trees') {
    const entry = getManifestAsset('tree_oak');
    return entry ? { entry, targetHeight: 7.4 } : null;
  }
  if (flora === 'glacial-spires') {
    const entry = getManifestAsset('tree_pine_snow');
    return entry ? { entry, targetHeight: 8.2 } : null;
  }
  if (flora === 'crystal-spires') {
    const entry = getManifestAsset('rock_crystals');
    return entry ? { entry, tintHex: 0xa855f7, targetHeight: 6.2 } : null;
  }
  if (flora === 'dune-mesas' || flora === 'forerunner-pylons' || flora === 'magma-vents') {
    const entry = getManifestAsset('rock_crystals');
    const tintHex =
      flora === 'magma-vents' ? 0xea580c : flora === 'dune-mesas' ? 0xd97706 : 0x64748b;
    return entry ? { entry, tintHex, targetHeight: 5.4 } : null;
  }
  return null;
}

export function tintGlbObjectMaterials(
  root: THREE.Object3D,
  colorHex: number,
  emissiveHex: number,
  emissiveIntensity: number,
  blend: number,
  disposables: { dispose: () => void }[],
  castShadow: boolean
): void {
  const tintCol = new THREE.Color(colorHex);
  const emCol = new THREE.Color(emissiveHex);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
    if (!mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const replaced: THREE.Material[] = [];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i] as THREE.MeshStandardMaterial;
      if (m && typeof m.clone === 'function') {
        const cloned = m.clone();
        if (cloned.color && blend > 0) {
          cloned.color.lerp(tintCol, blend);
        }
        if (cloned.emissive && emissiveIntensity > 0) {
          cloned.emissive.copy(emCol);
          cloned.emissiveIntensity = emissiveIntensity;
        }
        disposables.push(cloned);
        replaced.push(cloned);
      } else {
        replaced.push(mats[i]);
      }
    }
    mesh.material = Array.isArray(mesh.material) ? replaced : replaced[0];
  });
}

export function restoreCharacterHeadBone(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const bone = obj as THREE.Bone;
    if (bone.isBone && bone.scale.x < 0.05) {
      bone.scale.setScalar(1);
      bone.updateMatrix();
    }
  });
}
