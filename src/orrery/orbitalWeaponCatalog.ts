export type OrbitalWeaponCategoryId =
  | 'energy'
  | 'cosmic'
  | 'warfare'
  | 'exotic';

export interface OrbitalWeaponCategorySpec {
  id: OrbitalWeaponCategoryId;
  label: string;
  accentHex: string;
  description: string;
}

export type OrbitalWeaponId =
  | 'solar-lance'
  | 'railgun'
  | 'death-beam'
  | 'solar-flare'
  | 'meteor-barrage'
  | 'moon-throw'
  | 'black-hole'
  | 'wormhole-rift'
  | 'mirv-nukes'
  | 'invasion-fleet'
  | 'nova-bomb'
  | 'lightning-storm'
  | 'cryo-ray'
  | 'terra-shield'
  | 'space-worm'
  | 'grey-goo';

export interface OrbitalWeaponSpec {
  id: OrbitalWeaponId;
  category: OrbitalWeaponCategoryId;
  name: string;
  shortLabel: string;
  damage: number;
  cooldownSec: number;
  continuous: boolean;
  chargeable?: boolean;
  accentHex: string;
  description: string;
}

export const ORBITAL_WEAPON_CATEGORIES: readonly OrbitalWeaponCategorySpec[] = [
  {
    id: 'energy',
    label: 'Energy',
    accentHex: '#F59E0B',
    description: 'Cutters, railguns, superlasers & flares',
  },
  {
    id: 'cosmic',
    label: 'Cosmic',
    accentHex: '#A855F7',
    description: 'Meteors, rogue moons, singularities & portals',
  },
  {
    id: 'warfare',
    label: 'Warfare',
    accentHex: '#3B82F6',
    description: 'MIRV nukes, invasion armadas, burrowers & storms',
  },
  {
    id: 'exotic',
    label: 'Exotic',
    accentHex: '#14B8A6',
    description: 'Cryo shatter, shields, leviathans & nanobots',
  },
] as const;

export const ORBITAL_WEAPONS: readonly OrbitalWeaponSpec[] = [
  {
    id: 'solar-lance',
    category: 'energy',
    name: 'Solar Cutter',
    shortLabel: 'Cutter',
    damage: 6,
    cooldownSec: 0.065,
    continuous: true,
    accentHex: '#F59E0B',
    description: 'Slices continuous glowing molten canyons',
  },
  {
    id: 'railgun',
    category: 'energy',
    name: 'Core Railgun',
    shortLabel: 'Railgun',
    damage: 28,
    cooldownSec: 0.48,
    continuous: true,
    chargeable: true,
    accentHex: '#38BDF8',
    description: 'Hold to charge through-planet bore & wobble',
  },
  {
    id: 'death-beam',
    category: 'energy',
    name: 'Planet Superlaser',
    shortLabel: 'Superlaser',
    damage: 95,
    cooldownSec: 1.55,
    continuous: false,
    accentHex: '#84CC16',
    description: '5 converging beams drill to planetary core',
  },
  {
    id: 'solar-flare',
    category: 'energy',
    name: 'Solar Flare Wave',
    shortLabel: 'Heatwave',
    damage: 14,
    cooldownSec: 0.36,
    continuous: true,
    accentHex: '#F97316',
    description: 'Burns clouds & superheats hemisphere without craters',
  },
  {
    id: 'meteor-barrage',
    category: 'cosmic',
    name: 'Gravity Meteors',
    shortLabel: 'Meteors',
    damage: 11,
    cooldownSec: 0.44,
    continuous: true,
    accentHex: '#FB923C',
    description: 'Gravity-curved volcanic asteroid volley',
  },
  {
    id: 'moon-throw',
    category: 'cosmic',
    name: 'Rogue Moon',
    shortLabel: 'Moon',
    damage: 115,
    cooldownSec: 1.2,
    continuous: false,
    accentHex: '#CBD5E1',
    description: 'Slingshots a cratered moon into continental collision',
  },
  {
    id: 'black-hole',
    category: 'cosmic',
    name: 'Singularity',
    shortLabel: 'Black Hole',
    damage: 85,
    cooldownSec: 0.9,
    continuous: false,
    accentHex: '#A855F7',
    description: 'Lensing singularity strips tidal matter streams',
  },
  {
    id: 'wormhole-rift',
    category: 'cosmic',
    name: 'Quantum Portals',
    shortLabel: 'Portals',
    damage: 0,
    cooldownSec: 0.42,
    continuous: false,
    accentHex: '#818CF8',
    description: 'Links blue entry & orange exit warp portals',
  },
  {
    id: 'mirv-nukes',
    category: 'warfare',
    name: 'Thermonuclear MIRV',
    shortLabel: 'MIRV Nuke',
    damage: 22,
    cooldownSec: 0.72,
    continuous: true,
    accentHex: '#FDE047',
    description: 'Carrier splits into 5 homing mushroom warheads',
  },
  {
    id: 'invasion-fleet',
    category: 'warfare',
    name: 'Invasion Armada',
    shortLabel: 'Armada',
    damage: 10,
    cooldownSec: 1.45,
    continuous: false,
    accentHex: '#60A5FA',
    description: 'Capital Dreadnought flanked by 4 escort UFO saucers',
  },
  {
    id: 'nova-bomb',
    category: 'warfare',
    name: 'Core Burrower',
    shortLabel: 'Burrower',
    damage: 210,
    cooldownSec: 1.05,
    continuous: false,
    accentHex: '#F43F5E',
    description: 'Auger drills into crust then detonates inside out',
  },
  {
    id: 'lightning-storm',
    category: 'warfare',
    name: 'Ion Superstorm',
    shortLabel: 'Ion Storm',
    damage: 9,
    cooldownSec: 1.1,
    continuous: false,
    accentHex: '#38BDF8',
    description: 'Electrifies atmosphere & fires jagged 3D lightning',
  },
  {
    id: 'cryo-ray',
    category: 'exotic',
    name: 'Cryo Shatter',
    shortLabel: 'Cryo',
    damage: 0,
    cooldownSec: 0.075,
    continuous: true,
    accentHex: '#67E8F9',
    description: 'Freezes crust; kinetic hits shatter for 2.5x',
  },
  {
    id: 'terra-shield',
    category: 'exotic',
    name: 'Planetary Shield',
    shortLabel: 'Shield',
    damage: 0,
    cooldownSec: 0.16,
    continuous: true,
    accentHex: '#2DD4BF',
    description: 'Wraps planet in hex barrier & repairs scars',
  },
  {
    id: 'space-worm',
    category: 'exotic',
    name: 'World-Eater',
    shortLabel: 'Leviathan',
    damage: 22,
    cooldownSec: 1.5,
    continuous: false,
    accentHex: '#EC4899',
    description: 'Armored cosmic worm dives straight through planets',
  },
  {
    id: 'grey-goo',
    category: 'exotic',
    name: 'Nanobot Plague',
    shortLabel: 'Nanobots',
    damage: 12,
    cooldownSec: 1.0,
    continuous: false,
    accentHex: '#C084FC',
    description: 'Self-spreading swarm assimilates whole world',
  },
] as const;

export function getOrbitalWeapon(id: OrbitalWeaponId): OrbitalWeaponSpec {
  return ORBITAL_WEAPONS.find((w) => w.id === id) ?? ORBITAL_WEAPONS[0];
}

export function getOrbitalWeaponsByCategory(
  category: OrbitalWeaponCategoryId
): OrbitalWeaponSpec[] {
  return ORBITAL_WEAPONS.filter((w) => w.category === category);
}
