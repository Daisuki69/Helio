export type SurfaceStyle =
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'lava'
  | 'temperate'
  | 'ice'
  | 'rocky'
  | 'ocean'
  | 'subneptune';

export type HabitableStatus = 'Inner Hot' | 'Habitable Zone' | 'Outer Cold';

export interface MoonData {
  id: string;
  name: string;
  radiusVisual: number;
  orbitRadiusVisual: number;
  orbitalPeriodDays: number;
  inclinationDeg: number;
  color: string;
  secondaryColor: string;
  initialAngleRad: number;
  shapeVariant?: 'sphere' | 'vagina';
}

export interface RingConfig {
  innerFactor: number;
  outerFactor: number;
  primaryColor: string;
  secondaryColor: string;
  opacity: number;
  tiltDeg?: number;
}

export interface PlanetData {
  id: string;
  name: string;
  designation: string;
  classification: string;
  semiMajorAxisAU: number;
  eccentricity: number;
  inclinationDeg: number;
  longitudeAscendingNodeDeg: number;
  argPeriapsisDeg: number;
  orbitalPeriodDays: number;
  rotationPeriodHours: number; // negative = retrograde
  axialTiltDeg: number;
  meanVelocityKmS: number;
  radiusEarth: number;
  massEarth: number;
  surfaceGravityG: number;
  equilibriumTempK: number;
  habitableStatus: HabitableStatus;
  esi?: number;
  moonsCount: number;
  atmosphereSummary: string;
  notes: string;

  // Visual / Orrery layout parameters
  orbitRadiusVisual: number;
  radiusVisual: number;
  initialMeanAnomalyRad: number;
  surfaceStyle: SurfaceStyle;
  shapeVariant?: 'sphere' | 'phallic' | 'vagina';
  swatchColor: string;
  palette: [string, string, string];
  atmosphereColor?: string;
  atmosphereIntensity?: number;
  hasClouds?: boolean;
  cloudOpacity?: number;
  rings?: RingConfig;
  moons?: MoonData[];
}

export interface StarData {
  id: string;
  name: string;
  spectralType: string;
  constellation: string;
  distanceLy: number;
  massSolar: number;
  radiusSolar: number;
  luminositySolar: number;
  temperatureK: number;
  ageGyr: number;
  radiusVisual: number;
  coreColor: string;
  surfaceColor: string;
  coronaColor: string;
  lightColor: string;
  notes: string;
}

export interface BeltConfig {
  name: string;
  innerRadiusVisual: number;
  outerRadiusVisual: number;
  count: number;
  verticalSpread: number;
  colorA: string;
  colorB: string;
  angularSpeed: number;
}

export interface StarSystemData {
  id: string;
  name: string;
  shortName: string;
  subtitle: string;
  star: StarData;
  habitableZoneAU: [number, number];
  habitableZoneVisual: [number, number];
  defaultTimeScaleDaysPerSec: number;
  overviewCameraPos: [number, number, number];
  eclipticOuterRadius: number;
  auScaleMarkers: { au: number; radiusVisual: number }[];
  belt?: BeltConfig;
  planets: PlanetData[];
}

export const STAR_SYSTEMS: StarSystemData[] = [
  {
    id: 'solar-system',
    name: 'Solar System',
    shortName: 'Solar System',
    subtitle: 'Sol · G2V Main-Sequence Star · 10 Bodies',
    star: {
      id: 'sol',
      name: 'Sun (Sol)',
      spectralType: 'G2V',
      constellation: 'Local Interstellar Cloud',
      distanceLy: 0.0000158,
      massSolar: 1.0,
      radiusSolar: 1.0,
      luminositySolar: 1.0,
      temperatureK: 5778,
      ageGyr: 4.603,
      radiusVisual: 176.0,
      coreColor: '#fff9e6',
      surfaceColor: '#ffb32c',
      coronaColor: '#ff7b1a',
      lightColor: '#fff1d6',
      notes:
        'A G2V yellow dwarf comprising 99.86% of the Solar System mass, fusing 600 million tons of hydrogen per second in its core.',
    },
    habitableZoneAU: [0.95, 1.67],
    habitableZoneVisual: [728.0, 1072.0],
    defaultTimeScaleDaysPerSec: 12,
    overviewCameraPos: [0, 3360, 5440],
    eclipticOuterRadius: 3240,
    auScaleMarkers: [
      { au: 0.5, radiusVisual: 552 },
      { au: 1.0, radiusVisual: 810.0 },
      { au: 5.0, radiusVisual: 1640 },
      { au: 10.0, radiusVisual: 2160 },
      { au: 30.0, radiusVisual: 3000 },
    ],
    belt: {
      name: 'Main Asteroid Belt',
      innerRadiusVisual: 1216,
      outerRadiusVisual: 1436,
      count: 680,
      verticalSpread: 44.0,
      colorA: '#8b8378',
      colorB: '#5c554d',
      angularSpeed: 0.025,
    },
    planets: [
      {
        id: 'mercury',
        name: 'Mercury',
        designation: 'Sol I',
        classification: 'Terrestrial',
        semiMajorAxisAU: 0.387,
        eccentricity: 0.2056,
        inclinationDeg: 7.0,
        longitudeAscendingNodeDeg: 48.3,
        argPeriapsisDeg: 29.1,
        orbitalPeriodDays: 87.97,
        rotationPeriodHours: 1407.6,
        axialTiltDeg: 0.03,
        meanVelocityKmS: 47.36,
        radiusEarth: 0.383,
        massEarth: 0.055,
        surfaceGravityG: 0.38,
        equilibriumTempK: 440,
        habitableStatus: 'Inner Hot',
        esi: 0.6,
        moonsCount: 0,
        atmosphereSummary: 'Ultra-thin sodium & oxygen exosphere',
        notes:
          'Locked in a 3:2 spin-orbit resonance with the highest orbital eccentricity of the eight major planets.',
        orbitRadiusVisual: 430.0,
        radiusVisual: 29.0,
        initialMeanAnomalyRad: 0.9,
        surfaceStyle: 'mercury',
        swatchColor: '#b5aca0',
        palette: ['#9e958a', '#6d665e', '#c9c1b6'],
        hasClouds: true,
        cloudOpacity: 0.12,
      },
      {
        id: 'venus',
        name: 'Venus',
        designation: 'Sol II',
        classification: 'Terrestrial',
        semiMajorAxisAU: 0.723,
        eccentricity: 0.0068,
        inclinationDeg: 3.39,
        longitudeAscendingNodeDeg: 76.7,
        argPeriapsisDeg: 54.9,
        orbitalPeriodDays: 224.7,
        rotationPeriodHours: -5832.5,
        axialTiltDeg: 177.36,
        meanVelocityKmS: 35.02,
        radiusEarth: 0.949,
        massEarth: 0.815,
        surfaceGravityG: 0.9,
        equilibriumTempK: 737,
        habitableStatus: 'Inner Hot',
        esi: 0.44,
        moonsCount: 0,
        atmosphereSummary: '96.5% CO₂, sulfuric acid clouds (92 bar)',
        notes:
          'Rotates in retrograde with a runaway greenhouse atmosphere yielding surface temperatures hotter than Mercury.',
        orbitRadiusVisual: 616.0,
        radiusVisual: 46.0,
        initialMeanAnomalyRad: 2.4,
        surfaceStyle: 'venus',
        swatchColor: '#e2b97b',
        palette: ['#d8a962', '#a87236', '#f2d9a8'],
        atmosphereColor: '#f6c878',
        atmosphereIntensity: 0.78,
        hasClouds: true,
        cloudOpacity: 0.82,
      },
      {
        id: 'earth',
        name: 'Earth',
        designation: 'Sol III',
        classification: 'Terrestrial',
        semiMajorAxisAU: 1.0,
        eccentricity: 0.0167,
        inclinationDeg: 0.0,
        longitudeAscendingNodeDeg: 0.0,
        argPeriapsisDeg: 102.9,
        orbitalPeriodDays: 365.256,
        rotationPeriodHours: 23.93,
        axialTiltDeg: 23.44,
        meanVelocityKmS: 29.78,
        radiusEarth: 1.0,
        massEarth: 1.0,
        surfaceGravityG: 1.0,
        equilibriumTempK: 288,
        habitableStatus: 'Habitable Zone',
        esi: 1.0,
        moonsCount: 1,
        atmosphereSummary: '78% N₂, 21% O₂, 1% Ar (1.01 bar)',
        notes:
          'Active plate tectonics, global dipole magnetosphere, and stable liquid hydrosphere spanning 71% of the crust.',
        orbitRadiusVisual: 810.0,
        radiusVisual: 50.0,
        initialMeanAnomalyRad: 4.1,
        surfaceStyle: 'earth',
        swatchColor: '#4c94e8',
        palette: ['#1b4f9c', '#3c7a49', '#c2b280'],
        atmosphereColor: '#58a8ff',
        atmosphereIntensity: 0.88,
        hasClouds: true,
        cloudOpacity: 0.9,
        moons: [
          {
            id: 'luna',
            name: 'Moon',
            radiusVisual: 13.0,
            orbitRadiusVisual: 108.0,
            orbitalPeriodDays: 27.32,
            inclinationDeg: 5.14,
            color: '#c9c6bf',
            secondaryColor: '#7b7872',
            initialAngleRad: 6.08,
          },
        ],
      },
      {
        id: 'mars',
        name: 'Mars',
        designation: 'Sol IV',
        classification: 'Terrestrial',
        semiMajorAxisAU: 1.524,
        eccentricity: 0.0934,
        inclinationDeg: 1.85,
        longitudeAscendingNodeDeg: 49.6,
        argPeriapsisDeg: 286.5,
        orbitalPeriodDays: 686.98,
        rotationPeriodHours: 24.62,
        axialTiltDeg: 25.19,
        meanVelocityKmS: 24.07,
        radiusEarth: 0.532,
        massEarth: 0.107,
        surfaceGravityG: 0.38,
        equilibriumTempK: 210,
        habitableStatus: 'Habitable Zone',
        esi: 0.64,
        moonsCount: 2,
        atmosphereSummary: '95.3% CO₂, 2.6% N₂ (0.006 bar)',
        notes:
          'Iron-oxide regolith home to Olympus Mons and Valles Marineris, sitting near the outer margin of Sol’s habitable zone.',
        orbitRadiusVisual: 1040.0,
        radiusVisual: 37.6,
        initialMeanAnomalyRad: 5.4,
        surfaceStyle: 'mars',
        swatchColor: '#d46a42',
        palette: ['#b94e2a', '#7c2e19', '#e3966e'],
        atmosphereColor: '#e07a52',
        atmosphereIntensity: 0.48,
        hasClouds: true,
        cloudOpacity: 0.36,
        moons: [
          {
            id: 'phobos',
            name: 'Phobos',
            radiusVisual: 6.2,
            orbitRadiusVisual: 70.0,
            orbitalPeriodDays: 0.32,
            inclinationDeg: 1.09,
            color: '#9e8d80',
            secondaryColor: '#5c5047',
            initialAngleRad: 0.5,
          },
        ],
      },
      {
        id: 'dick-planet',
        name: 'Dick Planet',
        designation: 'Sol IV-B',
        classification: 'Rocky Planetoid',
        semiMajorAxisAU: 2.77,
        eccentricity: 0.078,
        inclinationDeg: 6.4,
        longitudeAscendingNodeDeg: 80.3,
        argPeriapsisDeg: 73.6,
        orbitalPeriodDays: 1682.0,
        rotationPeriodHours: 19.4,
        axialTiltDeg: 18.5,
        meanVelocityKmS: 17.9,
        radiusEarth: 0.48,
        massEarth: 0.082,
        surfaceGravityG: 0.36,
        equilibriumTempK: 172,
        habitableStatus: 'Outer Cold',
        moonsCount: 1,
        atmosphereSummary: 'Trace silicate dust exosphere (vacuum)',
        notes:
          'An elongated silicate-iron planetoid in the Main Asteroid Belt orbited every 12 days by its companion Vagina Moon on a docking polar trajectory, with daily cryovolcanic summit eruptions.',
        orbitRadiusVisual: 1330.0,
        radiusVisual: 50.0,
        initialMeanAnomalyRad: 2.95,
        surfaceStyle: 'rocky',
        shapeVariant: 'phallic',
        swatchColor: '#c29b82',
        palette: ['#a67f68', '#5e4538', '#d9bba5'],
        moons: [
          {
            id: 'vagina-moon',
            name: 'Vagina Moon',
            radiusVisual: 33.0,
            orbitRadiusVisual: 150.0,
            orbitalPeriodDays: 12.0,
            inclinationDeg: 0,
            color: '#d68992',
            secondaryColor: '#7a3543',
            initialAngleRad: 0,
            shapeVariant: 'vagina',
          },
        ],
      },
      {
        id: 'jupiter',
        name: 'Jupiter',
        designation: 'Sol V',
        classification: 'Gas Giant',
        semiMajorAxisAU: 5.204,
        eccentricity: 0.0489,
        inclinationDeg: 1.31,
        longitudeAscendingNodeDeg: 100.5,
        argPeriapsisDeg: 273.9,
        orbitalPeriodDays: 4332.59,
        rotationPeriodHours: 9.93,
        axialTiltDeg: 3.13,
        meanVelocityKmS: 13.07,
        radiusEarth: 10.97,
        massEarth: 317.8,
        surfaceGravityG: 2.53,
        equilibriumTempK: 165,
        habitableStatus: 'Outer Cold',
        moonsCount: 95,
        atmosphereSummary: '89% H₂, 10% He, ammonia & methane bands',
        notes:
          'Dominant gravitational anchor of the Solar System with supersonic zonal jets and the centuries-old Great Red Spot.',
        orbitRadiusVisual: 1640.0,
        radiusVisual: 112.0,
        initialMeanAnomalyRad: 1.7,
        surfaceStyle: 'jupiter',
        swatchColor: '#d9a473',
        palette: ['#d2a77c', '#9c5a34', '#ece0cf'],
        atmosphereColor: '#d8b08a',
        atmosphereIntensity: 0.36,
        hasClouds: true,
        cloudOpacity: 0.38,
        moons: [
          {
            id: 'io',
            name: 'Io',
            radiusVisual: 11.2,
            orbitRadiusVisual: 164.0,
            orbitalPeriodDays: 1.77,
            inclinationDeg: 0.05,
            color: '#e5c95c',
            secondaryColor: '#a86f23',
            initialAngleRad: 0.6,
          },
          {
            id: 'europa',
            name: 'Europa',
            radiusVisual: 10.4,
            orbitRadiusVisual: 212.0,
            orbitalPeriodDays: 3.55,
            inclinationDeg: 0.47,
            color: '#d9d4c7',
            secondaryColor: '#9c8369',
            initialAngleRad: 3.2,
          },
        ],
      },
      {
        id: 'saturn',
        name: 'Saturn',
        designation: 'Sol VI',
        classification: 'Gas Giant',
        semiMajorAxisAU: 9.583,
        eccentricity: 0.0565,
        inclinationDeg: 2.49,
        longitudeAscendingNodeDeg: 113.7,
        argPeriapsisDeg: 339.4,
        orbitalPeriodDays: 10759.22,
        rotationPeriodHours: 10.7,
        axialTiltDeg: 26.73,
        meanVelocityKmS: 9.68,
        radiusEarth: 9.14,
        massEarth: 95.16,
        surfaceGravityG: 1.07,
        equilibriumTempK: 134,
        habitableStatus: 'Outer Cold',
        moonsCount: 146,
        atmosphereSummary: '96% H₂, 3% He, trace ammonia hazes',
        notes:
          'Encircled by an expansive water-ice ring system spanning 282,000 km across yet averaging under 30 meters in thickness.',
        orbitRadiusVisual: 2160.0,
        radiusVisual: 95.0,
        initialMeanAnomalyRad: 3.6,
        surfaceStyle: 'saturn',
        swatchColor: '#e2cb92',
        palette: ['#dfc894', '#a88f59', '#f2e4bd'],
        atmosphereColor: '#e4cf9b',
        atmosphereIntensity: 0.32,
        hasClouds: true,
        cloudOpacity: 0.34,
        rings: {
          innerFactor: 1.32,
          outerFactor: 2.48,
          primaryColor: '#d9c59a',
          secondaryColor: '#8d7a58',
          opacity: 0.88,
        },
        moons: [
          {
            id: 'titan',
            name: 'Titan',
            radiusVisual: 14.0,
            orbitRadiusVisual: 270.0,
            orbitalPeriodDays: 15.95,
            inclinationDeg: 0.35,
            color: '#d9a44b',
            secondaryColor: '#9e6c24',
            initialAngleRad: 2.1,
          },
        ],
      },
      {
        id: 'uranus',
        name: 'Uranus',
        designation: 'Sol VII',
        classification: 'Ice Giant',
        semiMajorAxisAU: 19.19,
        eccentricity: 0.0472,
        inclinationDeg: 0.77,
        longitudeAscendingNodeDeg: 74.0,
        argPeriapsisDeg: 96.9,
        orbitalPeriodDays: 30688.5,
        rotationPeriodHours: -17.24,
        axialTiltDeg: 97.77,
        meanVelocityKmS: 6.8,
        radiusEarth: 3.98,
        massEarth: 14.54,
        surfaceGravityG: 0.89,
        equilibriumTempK: 76,
        habitableStatus: 'Outer Cold',
        moonsCount: 28,
        atmosphereSummary: '83% H₂, 15% He, 2.3% methane ice haze',
        notes:
          'Rolls nearly sideways along its orbit with a 97.8° axial obliquity and a delicate system of dark vertical rings.',
        orbitRadiusVisual: 2620.0,
        radiusVisual: 69.0,
        initialMeanAnomalyRad: 5.1,
        surfaceStyle: 'uranus',
        swatchColor: '#7fd4dc',
        palette: ['#80d6df', '#4fa0ad', '#b8edf2'],
        atmosphereColor: '#8ae4ee',
        atmosphereIntensity: 0.56,
        hasClouds: true,
        cloudOpacity: 0.3,
        rings: {
          innerFactor: 1.45,
          outerFactor: 1.92,
          primaryColor: '#9bc4cc',
          secondaryColor: '#4c656e',
          opacity: 0.42,
        },
      },
      {
        id: 'neptune',
        name: 'Neptune',
        designation: 'Sol VIII',
        classification: 'Ice Giant',
        semiMajorAxisAU: 30.07,
        eccentricity: 0.0086,
        inclinationDeg: 1.77,
        longitudeAscendingNodeDeg: 131.8,
        argPeriapsisDeg: 273.2,
        orbitalPeriodDays: 60195.0,
        rotationPeriodHours: 16.11,
        axialTiltDeg: 28.32,
        meanVelocityKmS: 5.43,
        radiusEarth: 3.86,
        massEarth: 17.15,
        surfaceGravityG: 1.14,
        equilibriumTempK: 72,
        habitableStatus: 'Outer Cold',
        moonsCount: 16,
        atmosphereSummary: '80% H₂, 19% He, supersonic methane winds',
        notes:
          'Driven by strong internal heat flux generating the fastest sustained atmospheric winds in the Solar System (2,100 km/h).',
        orbitRadiusVisual: 3000.0,
        radiusVisual: 67.0,
        initialMeanAnomalyRad: 0.35,
        surfaceStyle: 'neptune',
        swatchColor: '#3f6be0',
        palette: ['#2c55c9', '#162d7a', '#7aa4f7'],
        atmosphereColor: '#4c80ff',
        atmosphereIntensity: 0.62,
        hasClouds: true,
        cloudOpacity: 0.36,
      },
    ],
  },
];
