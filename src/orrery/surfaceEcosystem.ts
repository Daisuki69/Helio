import type { SurfaceStyle } from '../data/systems';

export type AlienSpeciesId =
  | 'terran-bird'
  | 'terran-stag'
  | 'dune-sandworm'
  | 'martian-crawler'
  | 'venus-manta'
  | 'brood-crawler'
  | 'silicon-golem'
  | 'solar-wisp'
  | 'spore-hopper'
  | 'pandora-banshee'
  | 'sky-whale'
  | 'storm-glider'
  | 'ring-serpent'
  | 'ring-glider'
  | 'sky-jelly'
  | 'reef-strider'
  | 'cryo-stalker'
  | 'frost-wraith'
  | 'magma-drake'
  | 'ash-raven';

export type SettlementTheme =
  | 'earth-metropolis'
  | 'dune-sietch'
  | 'venus-acid-hive'
  | 'krypton-citadel'
  | 'pandora-sanctuary'
  | 'bespin-cloud-city'
  | 'forerunner-temple'
  | 'atlantis-coral'
  | 'frostpunk-cathedral'
  | 'mustafar-forge';

export type CivilizationKind =
  | 'human-earth-city'
  | 'dune-arrakis'
  | 'giger-hive'
  | 'krypton-solar'
  | 'pandora-grove'
  | 'bespin-skycity'
  | 'forerunner-ringworld'
  | 'atlantis-abyss'
  | 'frostpunk-citadel'
  | 'mustafar-citadel';

export type InhabitantKind =
  | 'human'
  | 'arrakian-nomad'
  | 'vesperian-chitin'
  | 'solari-crystal'
  | 'mycelian-forestkin'
  | 'aetheri-skykin'
  | 'kronos-warden'
  | 'nereid-abysskin'
  | 'cryo-kin'
  | 'pyro-obsidian';

export type FloraStyle =
  | 'terran-trees'
  | 'dune-mesas'
  | 'sulfur-fungi'
  | 'crystal-spires'
  | 'pandora-trees'
  | 'bespin-spires'
  | 'forerunner-pylons'
  | 'abyssal-coral'
  | 'glacial-spires'
  | 'magma-vents';

export type TerrainSculptStyle =
  | 'earth-metro'
  | 'dune-desert'
  | 'acid-caldera'
  | 'crater-canyons'
  | 'pandora-valleys'
  | 'cloud-citadel'
  | 'ring-terraces'
  | 'coral-archipelago'
  | 'glacial-peaks'
  | 'volcanic-ridges';

export interface WildlifeSpeciesSpec {
  speciesId: AlienSpeciesId;
  speciesName: string;
  ichorColorHex: number;
  bodyColorHex: number;
  accentColorHex: number;
  flying: boolean;
  hostile: boolean;
  creatureCount: number;
  maxHp: number;
  speed: number;
  scale: number;
}

export interface BiomeEcosystemProfile {
  settlementTheme: SettlementTheme;
  civilizationKind: CivilizationKind;
  terrainStyle: TerrainSculptStyle;
  inhabitantKind: InhabitantKind;
  inhabitantSpeciesName: string;
  inhabitantSkinHex: number;
  inhabitantGlowHex: number;
  inhabitantAccentHex: number;
  architectureName: string;
  floraStyle: FloraStyle;
  hasFloatingIslands: boolean;
  hasAurora: boolean;
  isSkyPlatformWorld: boolean;
  speciesId: AlienSpeciesId;
  speciesName: string;
  ichorColorHex: number;
  bodyColorHex: number;
  accentColorHex: number;
  flying: boolean;
  hostile: boolean;
  creatureCount: number;
  maxHp: number;
  speed: number;
  scale: number;
  secondarySpecies: WildlifeSpeciesSpec;
  hasHumanColony: boolean;
  hasHumanCity: boolean;
  droneCount: number;
  roverCount: number;
}

export interface AlienCreatureState {
  id: number;
  speciesId: AlienSpeciesId;
  ichorColorHex: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  flying: boolean;
  hostile: boolean;
  provoked: boolean;
  speed: number;
  hoverAlt: number;
  wanderTimer: number;
  targetX: number;
  targetZ: number;
  attackCooldown: number;
  animPhase: number;
  frozenTimer: number;
}

export interface ColonyRoverState {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  orbitAngle: number;
  orbitRadius: number;
  speed: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  wheelSpin: number;
  flippedTimer: number;
}

export const SNIPER_ZOOM_LEVELS = [2, 3, 4, 6, 8, 12, 16, 20, 24] as const;

export function stepSniperZoomLevel(currentZoom: number, deltaSteps: number): number {
  let closestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < SNIPER_ZOOM_LEVELS.length; i++) {
    const diff = Math.abs(SNIPER_ZOOM_LEVELS[i] - currentZoom);
    if (diff < bestDiff) {
      bestDiff = diff;
      closestIdx = i;
    }
  }
  const nextIdx = Math.max(
    0,
    Math.min(SNIPER_ZOOM_LEVELS.length - 1, closestIdx + Math.sign(deltaSteps))
  );
  return SNIPER_ZOOM_LEVELS[nextIdx];
}

export function computeSniperFovDeg(zoomLevel: number, baseFov = 60): number {
  const safeZoom = Math.max(2, Math.min(24, zoomLevel));
  return Math.max(2.5, Math.min(30, baseFov / safeZoom));
}

export function computeSniperSensitivityScale(currentFovDeg: number, baseFov = 60): number {
  return Math.max(0.035, Math.min(0.55, (currentFovDeg / Math.max(1, baseFov)) * 0.85));
}

export function canStartNpcChat(
  aAlive: boolean,
  aPanicking: boolean,
  aChatTimer: number,
  aChatCooldown: number,
  bAlive: boolean,
  bPanicking: boolean,
  bChatTimer: number,
  bChatCooldown: number
): boolean {
  if (!aAlive || !bAlive) return false;
  if (aPanicking || bPanicking) return false;
  if (aChatTimer > 0 || bChatTimer > 0) return false;
  if (aChatCooldown > 0 || bChatCooldown > 0) return false;
  return true;
}

const CHATTER_BY_KIND: Record<InhabitantKind, readonly string[]> = {
  human: [
    'Watch the sidewalk!',
    'Skyline looks crisp!',
    'Traffic on 5th Ave.',
    'Moonrise looks huge!',
    'Coffee at Central Plaza?',
    'Wait for the night lights.',
    'Did you hear that rumble?',
    'Tower 4 elevator is down.',
    'Nice evening breeze!',
    'Check the sky—eclipse?!',
    'Late for my shift!',
    'Parks are packed today.',
    'Clear stars tonight!',
    'Love this city view.',
  ],
  'arrakian-nomad': [
    'Walk without rhythm...',
    'Wormsign on the ridge!',
    'Spice wind rises east.',
    'Seal your stillsuit well.',
    'Bless the Maker’s path.',
    'Water is sacred here.',
    'Sietch windtraps hum.',
    'Phobos crosses fast!',
    'Dunes shift by twilight.',
    'Mind the red chasms.',
    'The desert tests all.',
    'Quiet—sand trembles!',
    'Spice dust glows amber.',
    'Shade awaits inside.',
  ],
  'vesperian-chitin': [
    '*chitter* Acid mist rises.',
    'Hive spires pulse warm.',
    'The Brood Queen listens.',
    'Sulfur clouds thicken!',
    '*click-hiss* Kin greets kin.',
    'Caldera vents sing loud.',
    'Mantas circle the ridge.',
    'Resin walls hold strong.',
    'Retrograde sun creeps slow.',
    'Amber light feeds the hive.',
    '*tkt-tkt* Watch the larvae.',
    'Golden haze at dusk.',
    'Carapace shines clean.',
    'Stay clear of acid pools.',
  ],
  'solari-crystal': [
    '*harmonic chime*',
    'Prisms align with Sol.',
    'Refraction peaks at noon.',
    'Sun-canyons sing bright!',
    'Lattice holds the heat.',
    'Obsidian shadows lengthen.',
    'Solar wisps gather high.',
    'Light bends around us.',
    '*crystalline pulse*',
    'Craters shimmer gold.',
    'Golems guard the rim.',
    'Our obelisks drink fire.',
    'Feel the coronal tide.',
    'Starlight cools the glass.',
  ],
  'mycelian-forestkin': [
    'Spores dance at dusk!',
    'The Home-Tree hears us.',
    'I see you, grove-kin.',
    'Vagina Moon looms close!',
    'Floating peaks drift slow.',
    'Glowing moss lights paths.',
    'Summit mist rises north!',
    'Roots weave every soul.',
    'Banshees ride the updraft.',
    'Night wakes the forest!',
    'Listen to the spore-song.',
    'Walk light on soft petals.',
    'The grove glows magenta.',
    'Starlight kisses the crown.',
  ],
  'aetheri-skykin': [
    'Upper cloud-deck steady.',
    'Sky-Whales sing below!',
    'Gold spires catch dawn.',
    'Io and Europa cross high.',
    'Storm-front clears south.',
    'Wind-turbines hum sweet.',
    'Mind the sky-bridge rail!',
    'Sunset turns clouds amber.',
    'Cloud City never sleeps.',
    'Repulsors at full lift.',
    'Breeze smells of ozone.',
    'Look down at the vortex!',
    'Lanterns glow at twilight.',
    'Fair winds, sky-noble.',
  ],
  'kronos-warden': [
    'The Great Rings endure.',
    'Arches hum in resonance.',
    'Titan climbs the horizon.',
    'Ancient geometry holds.',
    'Ring-shadow cools the deck.',
    'Golden serpents glide past.',
    'Time flows like orbit.',
    'Monoliths remember ages.',
    'Witness the ring-eclipse.',
    'Harmonic field balanced.',
    'Obsidian pillars shine.',
    'Walk the celestial terrace.',
    'Order outlasts storms.',
    'Light refracts through ice.',
  ],
  'nereid-abysskin': [
    'Coral spires glow bright!',
    'Sky-Jellies drift overhead.',
    'Tides rise with the tilt.',
    'Liquid diamond shimmers.',
    'Kelp-forest sings softly.',
    'Biolume blooms at dusk.',
    'Reef-Striders patrol east.',
    'Sideways sun arcs strange.',
    'Deep currents stay calm.',
    'Atlantis endures the cold.',
    'Hear the crystal chimes?',
    'Cyan mist hugs the bay.',
    'Peace to all tide-kin.',
    'Starlight mirrors on water.',
  ],
  'cryo-kin': [
    'Keep the hearth-core hot!',
    'Aurora dances overhead!',
    'Blizzard calms by dawn.',
    'Ice-cathedral spires gleam.',
    'Stalkers prowl the ridge.',
    'Steam vents warm the square.',
    'Frost-Wraiths circle high.',
    'Crevasse ice runs deep.',
    'Lanterns burn bright orange.',
    'Stand close to the furnace.',
    'Supersonic gusts up high!',
    'Blue glaciers sing sharp.',
    'Endure the long night.',
    'Warmth unites our clan.',
  ],
  'pyro-obsidian': [
    'Magma rivers surge fast.',
    'Forge-citadel burns bright.',
    'Ash-Ravens ride thermals.',
    'Basalt ridges hold firm.',
    'Ember-heart never cools.',
    'Drakes guard the caldera.',
    'Molten glow lights night.',
    'Obsidian gleams like glass.',
    'Sulfur sparks drift north.',
    'Hammer rings at dusk.',
    'Heat tempers our shells.',
    'Watch the fissure vents!',
    'Fire crowns the horizon.',
    'Strength through magma.',
  ],
};

export function getNpcChatterLines(kind: InhabitantKind): readonly string[] {
  return CHATTER_BY_KIND[kind];
}

const ALIEN_NAMES: Record<Exclude<InhabitantKind, 'human'>, readonly string[]> = {
  'arrakian-nomad': [
    'Stilgar-Vek',
    'Chani-Sol',
    'Kynes-Or',
    'Zahir-Dune',
    'Sihaya',
    'Thufir-Ra',
    'Feyd-Kar',
    'Farok-Lin',
  ],
  'vesperian-chitin': [
    'Krax-Vel',
    'Zirra',
    'Vex-Kith',
    'Sora-Thak',
    'Trik-Mol',
    'Nyx-Vor',
    'Xel-Chak',
    'Vra-Sith',
  ],
  'solari-crystal': [
    'Aureon',
    'Vael-7',
    'Lumina',
    'Krystos',
    'Helia-Ra',
    'Orix',
    'Kal-Elor',
    'Zor-Vex',
  ],
  'mycelian-forestkin': [
    'Spora-Li',
    'Myco-Ren',
    'Fae-Lum',
    'Bryl-O',
    'Vela-Mo',
    'Glim-Ta',
    'Ney-Tiri',
    'Tsu-Lan',
  ],
  'aetheri-skykin': [
    'Lando-Vei',
    'Cael-Aero',
    'Syl-Vei',
    'Oru-Na',
    'Zey-Ka',
    'Vesper-Lo',
    'Tey-Lan',
    'Seraph-9',
  ],
  'kronos-warden': [
    'Didact-Or',
    'Libran-7',
    'Kron-Vael',
    'Aethel-Ra',
    'Sovereign-3',
    'Tessera',
    'Onyx-Sol',
    'Vesper-Arch',
  ],
  'nereid-abysskin': [
    'Mirela',
    'Thal-Or',
    'Nai-Ven',
    'Caelia',
    'Vyr-Su',
    'Elowen',
    'Pelagia',
    'Koral-Is',
  ],
  'cryo-kin': [
    'Boreas-K',
    'Freya-Ice',
    'Valk-Hoth',
    'Glacius',
    'Soren-Rime',
    'Tundra-Vel',
    'Kael-Frost',
    'Nora-Hearth',
  ],
  'pyro-obsidian': [
    'Ignar',
    'Vul-Korr',
    'Pyra-Zel',
    'Cinder-Vo',
    'Krag-Mol',
    'Ash-Ryn',
    'Musta-Vex',
    'Slag-Tor',
  ],
};

const ALIEN_ROLES: Record<Exclude<InhabitantKind, 'human'>, readonly string[]> = {
  'arrakian-nomad': [
    'Sietch Naib',
    'Worm-Sign Watcher',
    'Windtrap Keeper',
    'Spice Navigator',
    'Dune Cartographer',
    'Stillsuit Artisan',
  ],
  'vesperian-chitin': [
    'Brood Weaver',
    'Acid Vent Scout',
    'Chitin Architect',
    'Resin Alchemist',
    'Caldera Sentinel',
    'Hive Resonator',
  ],
  'solari-crystal': [
    'Prism Keeper',
    'Solar Weaver',
    'Shard Archivist',
    'Lattice Warden',
    'Corona Listener',
    'Obelisk Tunist',
  ],
  'mycelian-forestkin': [
    'Home-Tree Elder',
    'Spore Tender',
    'Root Listener',
    'Lantern Keeper',
    'Banshee Rider',
    'Summit Watcher',
  ],
  'aetheri-skykin': [
    'Cloud-City Baron',
    'Repulsor Engineer',
    'Whale-Song Keeper',
    'Storm Navigator',
    'Spire Steward',
    'Wind-Turbine Chief',
  ],
  'kronos-warden': [
    'Ring Archivist',
    'Monolith Keeper',
    'Hard-Light Weaver',
    'Eclipse Seer',
    'Orbit Mathematician',
    'Terrace Guardian',
  ],
  'nereid-abysskin': [
    'Coral Shaper',
    'Tide Whisperer',
    'Jelly-Herd Guide',
    'Abyssal Mystic',
    'Hydro-Conduit Sage',
    'Reef Warden',
  ],
  'cryo-kin': [
    'Hearth-Core Chief',
    'Cathedral Carver',
    'Aurora Seer',
    'Crevasse Scout',
    'Steam-Tower Smith',
    'Glacier Tracker',
  ],
  'pyro-obsidian': [
    'Magma Shaper',
    'Forge Warden',
    'Ember Seer',
    'Basalt Smith',
    'Caldera Runner',
    'Ash-Wind Watcher',
  ],
};

const ALIEN_LORE_QUOTES: Record<Exclude<InhabitantKind, 'human'>, readonly string[]> = {
  'arrakian-nomad': [
    'Walk without rhythm across the dunes, stranger—the giant Sandworms feel every footstep from kilometers away.',
    'Our sandstone Sietch fortresses harvest every drop of dew from the red desert wind before twilight falls.',
    'Watch Phobos race across our crimson sky while the sun dips behind the canyon mesas.',
    'The spice-rich ridges shimmer orange at sunset. Only those who respect the desert survive out here.',
    'When night comes, our Sietch braziers guide nomads home across the shifting sand seas.',
    'Do not provoke the armored Dune Scarabs—they defend their burrows fiercely.',
  ],
  'vesperian-chitin': [
    'Our biomechanical hive cathedrals were grown from volcanic resin and obsidian chitin to defy the 92-bar pressure.',
    'Watch the sun creep backwards across our yellow sky—Venus turns opposite nearly every other world.',
    'Sulfur Sky-Mantas ride the corrosive thermals above our acid calderas. Keep your eyes upward.',
    'Every amber rib in our hive walls channels heat from the volcanic vents below into living bioluminescence.',
    'When the thick sulfuric clouds darken at night, the whole brood colony pulses like liquid gold.',
    'The acid crawlers below the ridge digest basalt rock—stay on the high terrace if you value your boots.',
  ],
  'solari-crystal': [
    'Our Kryptonian prism obelisks drink raw sunlight and sing in harmonic chords across the obsidian canyons.',
    'Up close, Sol fills half the horizon—our crystal shields bend the radiation into cool violet light.',
    'Silicon Crystal-Golems patrol the crater rims while Solar Light-Wisps dance through the magnetic arcs.',
    'Because our world spins slowly, each sunrise transforms the jagged craters into molten gold.',
    'Stand beneath the central prism when dusk settles—the refracted starlight is unlike anything in the system.',
    'Every faceted shard you see is an archive of five billion years of solar storms.',
  ],
  'mycelian-forestkin': [
    'Every glowing root beneath your feet connects our Home-Tree sanctuaries into one living planetary mind.',
    'Look north to the snow-capped cryovolcanic summit, then higher still—Vagina Moon is swinging back overhead!',
    'At night our entire valley awakens in electric magenta and cyan bioluminescence. Stay until sunset!',
    'The floating Hallelujah islands drift on natural magnetic currents above our mushroom forests.',
    'Spore-Hoppers leap through the valleys while Banshee flyers ride the mist around the floating cliffs.',
    'When Vagina Moon dives close in the sky, our tides surge and every spore lantern flares bright.',
  ],
  'aetheri-skykin': [
    'Welcome to the golden sky-decks of Cloud City, suspended kilometers above Jupiter’s supersonic storm bands.',
    'Look over the illuminated railings—colossal Cloud-Leviathan Whales breach through the amber clouds below!',
    'Jupiter rotates in under ten hours, so our sky shifts from fiery gold sunrise to starry twilight briskly.',
    'Both Io and Europa sweep visibly through our sky, casting brief shadows across the repulsor towers.',
    'Our wind-spires harvest megawatts from the jetstream to keep every bridge and floating dome aloft.',
    'At night, our ivory-and-gold aerostats shine like constellations floating above the endless cloud sea.',
  ],
  'kronos-warden': [
    'Behold Saturn’s ancient ice rings arching overhead—our golden Forerunner temples align with their harmonic nodes.',
    'Titan drifts serenely past the ring plane while our magnetic arches hum with hard-light energy.',
    'Golden Ring-Serpents weave gracefully between the floating monolith shards at twilight.',
    'Every stepped obsidian terrace is tuned to the gravitational song of Saturn’s 146 moons.',
    'Watch when the rings bisect the setting sun—the entire sanctuary glows liquid amber and emerald.',
    'We built these ring-monoliths eons ago to measure the turning of the outer system.',
  ],
  'nereid-abysskin': [
    'Welcome to our Atlantean crystal-coral archipelago rising above Uranus’s shimmering liquid-diamond sea.',
    'Giant bioluminescent Sky-Jellies drift through the cold methane mist—their bells pulse brightest after sunset.',
    'Because Uranus rolls sideways at ninety-eight degrees, the sun traces a surreal tilted arc over our spires.',
    'Reef-Striders wade along the glowing cyan coves where our pearlescent hydro-conduits meet the tide.',
    'Watch the faint vertical rings cut across our night sky while the coral towers illuminate the water.',
    'Every translucent dome is grown from living cryo-coral that hums when starlight hits it.',
  ],
  'cryo-kin': [
    'Stay close to our Gothic ice-cathedrals—their geothermal hearth furnaces keep the plaza warm against the gale.',
    'Look up at night! Shimmering emerald and violet Aurora Borealis ribbons sweep right above our glacial peaks.',
    'Cryo-Stalker hexapods hunt along the sapphire crevasses, and Frost-Wraiths glide silently through the snow.',
    'Neptune’s internal heat powers our steam fumaroles, carving jagged crystal spires into the mountain rim.',
    'Fast-forward to midnight if you want to see our orange hearth-towers blaze against the blue glaciers.',
    'Even thirty AU from Sol, life thrives fiercely wherever warmth meets ancient ice.',
  ],
  'pyro-obsidian': [
    'Our obsidian forge-ziggurats channel molten rivers into geothermal power across the basalt calderas.',
    'Ash-Ravens ride the rising heat columns while Obsidian Pyro-Drakes patrol the glowing lava shores.',
    'Even when the sun sets, the fissures below bathe our monolithic towers in eternal crimson fire.',
    'Watch your footing along the crater ridges—the volcanic crust shifts with every seismic pulse.',
    'Every spire is hammered from quenched obsidian glass that reflects the magma glow for kilometers.',
    'Travelers rarely brave the ember winds, yet our smiths call this furnace paradise.',
  ],
};

export function getAlienInhabitantMeta(
  kind: Exclude<InhabitantKind, 'human'>,
  index: number,
  planetName: string
): { name: string; role: string; quote: string } {
  const names = ALIEN_NAMES[kind];
  const roles = ALIEN_ROLES[kind];
  const quotes = ALIEN_LORE_QUOTES[kind];
  const name = names[index % names.length];
  const role = roles[index % roles.length];
  const baseQuote = quotes[index % quotes.length];
  const quote = baseQuote.includes(planetName) ? baseQuote : `${baseQuote} (${planetName})`;
  return { name, role, quote };
}

export function getBiomeEcosystemProfile(
  surfaceStyle: SurfaceStyle,
  shapeVariant?: 'sphere' | 'phallic' | 'vagina'
): BiomeEcosystemProfile {
  if (shapeVariant === 'phallic') {
    return {
      settlementTheme: 'pandora-sanctuary',
      civilizationKind: 'pandora-grove',
      terrainStyle: 'pandora-valleys',
      inhabitantKind: 'mycelian-forestkin',
      inhabitantSpeciesName: 'Mycelian Forest-Kin',
      inhabitantSkinHex: 0x3b1d5e,
      inhabitantGlowHex: 0xf472b6,
      inhabitantAccentHex: 0x38bdf8,
      architectureName: 'Bioluminescent Home-Tree Grove',
      floraStyle: 'pandora-trees',
      hasFloatingIslands: true,
      hasAurora: false,
      isSkyPlatformWorld: false,
      speciesId: 'spore-hopper',
      speciesName: 'Bioluminescent Spore-Hopper',
      ichorColorHex: 0xec4899,
      bodyColorHex: 0xf472b6,
      accentColorHex: 0xfde047,
      flying: false,
      hostile: false,
      creatureCount: 18,
      maxHp: 65,
      speed: 5.6,
      scale: 1.05,
      secondarySpecies: {
        speciesId: 'pandora-banshee',
        speciesName: 'Biolume Sky-Banshee',
        ichorColorHex: 0x38bdf8,
        bodyColorHex: 0x7c3aed,
        accentColorHex: 0x22d3ee,
        flying: true,
        hostile: false,
        creatureCount: 14,
        maxHp: 90,
        speed: 12.5,
        scale: 1.45,
      },
      hasHumanColony: false,
      hasHumanCity: false,
      droneCount: 0,
      roverCount: 0,
    };
  }
  if (surfaceStyle === 'earth' || surfaceStyle === 'temperate') {
    return {
      settlementTheme: 'earth-metropolis',
      civilizationKind: 'human-earth-city',
      terrainStyle: 'earth-metro',
      inhabitantKind: 'human',
      inhabitantSpeciesName: 'Earth Citizens',
      inhabitantSkinHex: 0xe8b994,
      inhabitantGlowHex: 0x38bdf8,
      inhabitantAccentHex: 0x22c55e,
      architectureName: 'Terran Skyscraper Metropolis',
      floraStyle: 'terran-trees',
      hasFloatingIslands: false,
      hasAurora: false,
      isSkyPlatformWorld: false,
      speciesId: 'terran-bird',
      speciesName: 'Terran Sky-Falcon',
      ichorColorHex: 0x991b1b,
      bodyColorHex: 0xe2e8f0,
      accentColorHex: 0x38bdf8,
      flying: true,
      hostile: false,
      creatureCount: 16,
      maxHp: 40,
      speed: 12.0,
      scale: 0.92,
      secondarySpecies: {
        speciesId: 'terran-stag',
        speciesName: 'Foothill Strider Stag',
        ichorColorHex: 0x991b1b,
        bodyColorHex: 0x854d0e,
        accentColorHex: 0xfef3c7,
        flying: false,
        hostile: false,
        creatureCount: 12,
        maxHp: 75,
        speed: 6.2,
        scale: 1.15,
      },
      hasHumanColony: true,
      hasHumanCity: true,
      droneCount: 0,
      roverCount: 5,
    };
  }
  if (surfaceStyle === 'mars') {
    return {
      settlementTheme: 'dune-sietch',
      civilizationKind: 'dune-arrakis',
      terrainStyle: 'dune-desert',
      inhabitantKind: 'arrakian-nomad',
      inhabitantSpeciesName: 'Arrakian Sietch-Kin',
      inhabitantSkinHex: 0x7c5838,
      inhabitantGlowHex: 0x38bdf8,
      inhabitantAccentHex: 0xf59e0b,
      architectureName: 'Sandstone Sietch Fortresses & Windtraps',
      floraStyle: 'dune-mesas',
      hasFloatingIslands: false,
      hasAurora: false,
      isSkyPlatformWorld: false,
      speciesId: 'dune-sandworm',
      speciesName: 'Colossal Desert Sandworm',
      ichorColorHex: 0xd97706,
      bodyColorHex: 0x92400e,
      accentColorHex: 0xfbbf24,
      flying: false,
      hostile: true,
      creatureCount: 6,
      maxHp: 320,
      speed: 8.6,
      scale: 2.6,
      secondarySpecies: {
        speciesId: 'martian-crawler',
        speciesName: 'Armored Dune-Scarab',
        ichorColorHex: 0x84cc16,
        bodyColorHex: 0xb45309,
        accentColorHex: 0xfde047,
        flying: false,
        hostile: true,
        creatureCount: 16,
        maxHp: 95,
        speed: 6.8,
        scale: 1.15,
      },
      hasHumanColony: false,
      hasHumanCity: false,
      droneCount: 0,
      roverCount: 3,
    };
  }
  if (surfaceStyle === 'venus') {
    return {
      settlementTheme: 'venus-acid-hive',
      civilizationKind: 'giger-hive',
      terrainStyle: 'acid-caldera',
      inhabitantKind: 'vesperian-chitin',
      inhabitantSpeciesName: 'Vesperian Chitin-Kin',
      inhabitantSkinHex: 0x451a03,
      inhabitantGlowHex: 0xfacc15,
      inhabitantAccentHex: 0xf59e0b,
      architectureName: 'Biomechanical Acid Hive Cathedrals',
      floraStyle: 'sulfur-fungi',
      hasFloatingIslands: false,
      hasAurora: false,
      isSkyPlatformWorld: false,
      speciesId: 'venus-manta',
      speciesName: 'Sulfur Sky-Manta',
      ichorColorHex: 0xeab308,
      bodyColorHex: 0xd97706,
      accentColorHex: 0xfef08a,
      flying: true,
      hostile: true,
      creatureCount: 16,
      maxHp: 85,
      speed: 9.8,
      scale: 1.38,
      secondarySpecies: {
        speciesId: 'brood-crawler',
        speciesName: 'Acid Brood-Crawler',
        ichorColorHex: 0xa3e635,
        bodyColorHex: 0x3f2314,
        accentColorHex: 0xfacc15,
        flying: false,
        hostile: true,
        creatureCount: 16,
        maxHp: 80,
        speed: 6.5,
        scale: 1.1,
      },
      hasHumanColony: false,
      hasHumanCity: false,
      droneCount: 0,
      roverCount: 0,
    };
  }
  if (surfaceStyle === 'jupiter') {
    return {
      settlementTheme: 'bespin-cloud-city',
      civilizationKind: 'bespin-skycity',
      terrainStyle: 'cloud-citadel',
      inhabitantKind: 'aetheri-skykin',
      inhabitantSpeciesName: 'Aetheri Cloud-Nobles',
      inhabitantSkinHex: 0xf8fafc,
      inhabitantGlowHex: 0xf59e0b,
      inhabitantAccentHex: 0x38bdf8,
      architectureName: 'Floating Golden-Ivory Cloud City',
      floraStyle: 'bespin-spires',
      hasFloatingIslands: true,
      hasAurora: false,
      isSkyPlatformWorld: true,
      speciesId: 'sky-whale',
      speciesName: 'Colossal Cloud-Leviathan',
      ichorColorHex: 0x38bdf8,
      bodyColorHex: 0x1e3a8a,
      accentColorHex: 0xfbbf24,
      flying: true,
      hostile: false,
      creatureCount: 10,
      maxHp: 210,
      speed: 8.4,
      scale: 2.35,
      secondarySpecies: {
        speciesId: 'storm-glider',
        speciesName: 'Jovian Storm-Fin Glider',
        ichorColorHex: 0xf59e0b,
        bodyColorHex: 0xd97706,
        accentColorHex: 0xfef3c7,
        flying: true,
        hostile: false,
        creatureCount: 18,
        maxHp: 65,
        speed: 13.2,
        scale: 1.15,
      },
      hasHumanColony: false,
      hasHumanCity: false,
      droneCount: 0,
      roverCount: 0,
    };
  }
  if (surfaceStyle === 'saturn') {
    return {
      settlementTheme: 'forerunner-temple',
      civilizationKind: 'forerunner-ringworld',
      terrainStyle: 'ring-terraces',
      inhabitantKind: 'kronos-warden',
      inhabitantSpeciesName: 'Kronos Ring-Wardens',
      inhabitantSkinHex: 0x1e293b,
      inhabitantGlowHex: 0xfbbf24,
      inhabitantAccentHex: 0x10b981,
      architectureName: 'Ancient Forerunner Ring-Monoliths',
      floraStyle: 'forerunner-pylons',
      hasFloatingIslands: true,
      hasAurora: false,
      isSkyPlatformWorld: true,
      speciesId: 'ring-serpent',
      speciesName: 'Golden Ring-Serpent',
      ichorColorHex: 0xfbbf24,
      bodyColorHex: 0xb45309,
      accentColorHex: 0x34d399,
      flying: true,
      hostile: false,
      creatureCount: 12,
      maxHp: 145,
      speed: 10.6,
      scale: 1.65,
      secondarySpecies: {
        speciesId: 'ring-glider',
        speciesName: 'Radiant Ring-Hawk',
        ichorColorHex: 0x10b981,
        bodyColorHex: 0x334155,
        accentColorHex: 0xfde047,
        flying: true,
        hostile: false,
        creatureCount: 16,
        maxHp: 75,
        speed: 13.8,
        scale: 1.1,
      },
      hasHumanColony: false,
      hasHumanCity: false,
      droneCount: 0,
      roverCount: 0,
    };
  }
  if (surfaceStyle === 'uranus' || surfaceStyle === 'ocean' || surfaceStyle === 'subneptune') {
    return {
      settlementTheme: 'atlantis-coral',
      civilizationKind: 'atlantis-abyss',
      terrainStyle: 'coral-archipelago',
      inhabitantKind: 'nereid-abysskin',
      inhabitantSpeciesName: 'Nereid Abyssal-Kin',
      inhabitantSkinHex: 0x0e7490,
      inhabitantGlowHex: 0x22d3ee,
      inhabitantAccentHex: 0xc084fc,
      architectureName: 'Atlantean Coral-Glass Spires',
      floraStyle: 'abyssal-coral',
      hasFloatingIslands: false,
      hasAurora: true,
      isSkyPlatformWorld: false,
      speciesId: 'sky-jelly',
      speciesName: 'Giant Bioluminescent Sky-Jelly',
      ichorColorHex: 0x22d3ee,
      bodyColorHex: 0x0891b2,
      accentColorHex: 0xe879f9,
      flying: true,
      hostile: false,
      creatureCount: 16,
      maxHp: 110,
      speed: 5.8,
      scale: 1.6,
      secondarySpecies: {
        speciesId: 'reef-strider',
        speciesName: 'Abyssal Reef-Strider',
        ichorColorHex: 0x67e8f9,
        bodyColorHex: 0x155e75,
        accentColorHex: 0x5eead4,
        flying: false,
        hostile: false,
        creatureCount: 16,
        maxHp: 95,
        speed: 6.4,
        scale: 1.25,
      },
      hasHumanColony: false,
      hasHumanCity: false,
      droneCount: 0,
      roverCount: 0,
    };
  }
  if (surfaceStyle === 'neptune' || surfaceStyle === 'ice') {
    return {
      settlementTheme: 'frostpunk-cathedral',
      civilizationKind: 'frostpunk-citadel',
      terrainStyle: 'glacial-peaks',
      inhabitantKind: 'cryo-kin',
      inhabitantSpeciesName: 'Cryo-Kin Hearth-Keepers',
      inhabitantSkinHex: 0x1e3a5f,
      inhabitantGlowHex: 0xf97316,
      inhabitantAccentHex: 0x60a5fa,
      architectureName: 'Gothic Glacial Ice-Cathedrals',
      floraStyle: 'glacial-spires',
      hasFloatingIslands: false,
      hasAurora: true,
      isSkyPlatformWorld: false,
      speciesId: 'cryo-stalker',
      speciesName: 'Cryo-Stalker Hexapod',
      ichorColorHex: 0x38bdf8,
      bodyColorHex: 0x1d4ed8,
      accentColorHex: 0xbae6fd,
      flying: false,
      hostile: true,
      creatureCount: 16,
      maxHp: 115,
      speed: 7.0,
      scale: 1.25,
      secondarySpecies: {
        speciesId: 'frost-wraith',
        speciesName: 'Glacial Frost-Wraith',
        ichorColorHex: 0x93c5fd,
        bodyColorHex: 0xcffafe,
        accentColorHex: 0x3b82f6,
        flying: true,
        hostile: true,
        creatureCount: 14,
        maxHp: 85,
        speed: 11.4,
        scale: 1.28,
      },
      hasHumanColony: false,
      hasHumanCity: false,
      droneCount: 0,
      roverCount: 0,
    };
  }
  if (surfaceStyle === 'lava') {
    return {
      settlementTheme: 'mustafar-forge',
      civilizationKind: 'mustafar-citadel',
      terrainStyle: 'volcanic-ridges',
      inhabitantKind: 'pyro-obsidian',
      inhabitantSpeciesName: 'Pyro-Obsidian Smiths',
      inhabitantSkinHex: 0x292524,
      inhabitantGlowHex: 0xff5a1f,
      inhabitantAccentHex: 0xfbbf24,
      architectureName: 'Obsidian Magma Forge-Ziggurats',
      floraStyle: 'magma-vents',
      hasFloatingIslands: false,
      hasAurora: false,
      isSkyPlatformWorld: false,
      speciesId: 'magma-drake',
      speciesName: 'Obsidian Pyro-Drake',
      ichorColorHex: 0xf97316,
      bodyColorHex: 0x292524,
      accentColorHex: 0xff5a1f,
      flying: false,
      hostile: true,
      creatureCount: 16,
      maxHp: 135,
      speed: 6.8,
      scale: 1.32,
      secondarySpecies: {
        speciesId: 'ash-raven',
        speciesName: 'Ember Ash-Raven',
        ichorColorHex: 0xfb923c,
        bodyColorHex: 0x1c1917,
        accentColorHex: 0xfde047,
        flying: true,
        hostile: false,
        creatureCount: 14,
        maxHp: 60,
        speed: 12.2,
        scale: 1.05,
      },
      hasHumanColony: false,
      hasHumanCity: false,
      droneCount: 0,
      roverCount: 0,
    };
  }
  return {
    settlementTheme: 'krypton-citadel',
    civilizationKind: 'krypton-solar',
    terrainStyle: 'crater-canyons',
    inhabitantKind: 'solari-crystal',
    inhabitantSpeciesName: 'Solari Prism-Kin',
    inhabitantSkinHex: 0x312e81,
    inhabitantGlowHex: 0xfbbf24,
    inhabitantAccentHex: 0xc084fc,
    architectureName: 'Kryptonian Solar Prism Obelisks',
    floraStyle: 'crystal-spires',
    hasFloatingIslands: false,
    hasAurora: false,
    isSkyPlatformWorld: false,
    speciesId: 'silicon-golem',
    speciesName: 'Silicon Crystal-Golem',
    ichorColorHex: 0xa855f7,
    bodyColorHex: 0x475569,
    accentColorHex: 0xc084fc,
    flying: false,
    hostile: true,
    creatureCount: 14,
    maxHp: 145,
    speed: 4.9,
    scale: 1.38,
    secondarySpecies: {
      speciesId: 'solar-wisp',
      speciesName: 'Solar Plasma-Wisp',
      ichorColorHex: 0xfde047,
      bodyColorHex: 0xf59e0b,
      accentColorHex: 0xfef08a,
      flying: true,
      hostile: false,
      creatureCount: 18,
      maxHp: 55,
      speed: 14.0,
      scale: 0.95,
    },
    hasHumanColony: false,
    hasHumanCity: false,
    droneCount: 0,
    roverCount: 0,
  };
}

export function createAlienCreatureState(
  id: number,
  x: number,
  z: number,
  speciesId: AlienSpeciesId,
  hostile: boolean,
  flying: boolean,
  maxHp: number,
  speed: number,
  ichorColorHex = 0x38bdf8
): AlienCreatureState {
  const hoverAlt = flying ? 14 + (id % 6) * 4.5 : 0;
  return {
    id,
    speciesId,
    ichorColorHex,
    x,
    y: hoverAlt,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: (id * 1.37) % (Math.PI * 2),
    hp: maxHp,
    maxHp,
    alive: true,
    flying,
    hostile,
    provoked: false,
    speed,
    hoverAlt,
    wanderTimer: 1 + (id % 4),
    targetX: x,
    targetZ: z,
    attackCooldown: 0,
    animPhase: id * 0.85,
    frozenTimer: 0,
  };
}

export function stepAlienCreature(
  c: AlienCreatureState,
  dt: number,
  playerX: number,
  playerZ: number,
  playerAlive: boolean,
  threatX: number,
  threatZ: number,
  threatActive: boolean,
  maxRadius: number
): { attackedPlayer: boolean } {
  if (!c.alive || dt <= 0) return { attackedPlayer: false };
  const safeDt = Math.min(0.05, dt);

  if (c.frozenTimer > 0) {
    c.frozenTimer = Math.max(0, c.frozenTimer - safeDt);
    return { attackedPlayer: false };
  }

  c.animPhase += safeDt * (c.flying ? 4.8 : c.speciesId === 'dune-sandworm' ? 4.2 : 7.2);
  if (c.attackCooldown > 0) {
    c.attackCooldown = Math.max(0, c.attackCooldown - safeDt);
  }

  const dxP = playerX - c.x;
  const dzP = playerZ - c.z;
  const distP = Math.hypot(dxP, dzP);
  let attackedPlayer = false;

  if (playerAlive && c.hostile && (c.provoked || distP < 28 || (threatActive && distP < 56))) {
    const chaseSpeed = c.speed * 1.3;
    const hitReach = c.speciesId === 'dune-sandworm' ? 4.2 : 1.9;
    if (distP > hitReach) {
      c.vx = (dxP / distP) * chaseSpeed;
      c.vz = (dzP / distP) * chaseSpeed;
      c.heading = Math.atan2(c.vx, c.vz);
    } else if (c.attackCooldown <= 0) {
      c.attackCooldown = 1.25;
      attackedPlayer = true;
    }
  } else if (threatActive && !c.hostile) {
    const dxT = c.x - threatX;
    const dzT = c.z - threatZ;
    const distT = Math.hypot(dxT, dzT);
    if (distT < 36 && distT > 0.1) {
      c.vx = (dxT / distT) * c.speed * 1.45;
      c.vz = (dzT / distT) * c.speed * 1.45;
      c.heading = Math.atan2(c.vx, c.vz);
    }
  } else {
    c.wanderTimer -= safeDt;
    if (c.wanderTimer <= 0 || Math.hypot(c.targetX - c.x, c.targetZ - c.z) < 4.5) {
      c.wanderTimer = 3.2 + ((c.id * 17 + Math.floor(c.animPhase * 10)) % 5);
      const ang = c.heading + Math.sin(c.animPhase * 0.7 + c.id) * 1.35;
      const dist = (c.speciesId === 'dune-sandworm' ? 44 : 20) + (c.id % 5) * 14;
      c.targetX = c.x + Math.sin(ang) * dist;
      c.targetZ = c.z + Math.cos(ang) * dist;
      const rT = Math.hypot(c.targetX, c.targetZ);
      if (rT > maxRadius * 0.88) {
        c.targetX *= (maxRadius * 0.72) / rT;
        c.targetZ *= (maxRadius * 0.72) / rT;
      }
    }
    const tx = c.targetX - c.x;
    const tz = c.targetZ - c.z;
    const tDist = Math.max(0.01, Math.hypot(tx, tz));
    c.vx += ((tx / tDist) * c.speed * 0.68 - c.vx) * Math.min(1, safeDt * 3.2);
    c.vz += ((tz / tDist) * c.speed * 0.68 - c.vz) * Math.min(1, safeDt * 3.2);
    if (Math.hypot(c.vx, c.vz) > 0.2) {
      c.heading = Math.atan2(c.vx, c.vz);
    }
  }

  c.x += c.vx * safeDt;
  c.z += c.vz * safeDt;

  const r = Math.hypot(c.x, c.z);
  if (r > maxRadius * 0.94) {
    const k = (maxRadius * 0.94) / r;
    c.x *= k;
    c.z *= k;
    c.heading += Math.PI * 0.85;
  }

  if (c.flying) {
    c.y = c.hoverAlt + Math.sin(c.animPhase * 0.45) * 2.8;
  }

  return { attackedPlayer };
}

export function createColonyRoverState(
  id: number,
  orbitRadius: number,
  startAngle: number,
  maxHp = 180
): ColonyRoverState {
  return {
    id,
    x: Math.cos(startAngle) * orbitRadius,
    y: 0,
    z: Math.sin(startAngle) * orbitRadius,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: -startAngle,
    orbitAngle: startAngle,
    orbitRadius,
    speed: 6.5 + (id % 3) * 1.4,
    hp: maxHp,
    maxHp,
    destroyed: false,
    wheelSpin: 0,
    flippedTimer: 0,
  };
}

export function stepColonyRover(
  r: ColonyRoverState,
  dt: number,
  maxRadius: number
): void {
  if (r.destroyed || dt <= 0) return;
  const safeDt = Math.min(0.05, dt);

  if (r.flippedTimer > 0) {
    r.flippedTimer = Math.max(0, r.flippedTimer - safeDt);
    r.x += r.vx * safeDt;
    r.z += r.vz * safeDt;
    r.vx *= Math.exp(-2.8 * safeDt);
    r.vz *= Math.exp(-2.8 * safeDt);
  } else {
    const angularSpeed = r.speed / Math.max(12, r.orbitRadius);
    r.orbitAngle += angularSpeed * safeDt;
    const targetX = Math.cos(r.orbitAngle) * r.orbitRadius;
    const targetZ = Math.sin(r.orbitAngle) * r.orbitRadius;
    const dx = targetX - r.x;
    const dz = targetZ - r.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.05) {
      const moveSpeed = Math.min(r.speed, d / Math.max(0.01, safeDt));
      r.vx = (dx / d) * moveSpeed;
      r.vz = (dz / d) * moveSpeed;
      r.x += r.vx * safeDt;
      r.z += r.vz * safeDt;
      r.yaw = Math.atan2(r.vx, r.vz);
      r.wheelSpin += moveSpeed * safeDt * 2.2;
    }
  }

  const distOrigin = Math.hypot(r.x, r.z);
  if (distOrigin > maxRadius * 0.92) {
    const k = (maxRadius * 0.92) / distOrigin;
    r.x *= k;
    r.z *= k;
  }
}

export function pickColonistShelterTarget(
  colonistX: number,
  colonistZ: number,
  domes: readonly { x: number; z: number; destroyed: boolean }[]
): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestDistSq = Infinity;
  for (let i = 0; i < domes.length; i++) {
    const d = domes[i];
    if (d.destroyed) continue;
    const dx = d.x - colonistX;
    const dz = d.z - colonistZ;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = { x: d.x, z: d.z };
    }
  }
  return best;
}
