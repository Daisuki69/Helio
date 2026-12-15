export type MusicMode = 'orbital' | 'surface';

export type SoundtrackPreset = 'auto' | 'cinematic' | 'tension' | 'chill';

export const SOUNDTRACK_PRESETS: readonly { id: SoundtrackPreset; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'tension', label: 'Tension' },
  { id: 'chill', label: 'Chill' },
] as const;

export interface DynamicLayerLevels {
  padGain: number;
  arpGain: number;
  drumGain: number;
  tensionBrassGain: number;
  filterCutoffHz: number;
}

export function computeDynamicLayerLevels(intensity: number): DynamicLayerLevels {
  const t = clamp01(intensity);
  return {
    padGain: 1 - t * 0.22,
    arpGain: 0.72 + t * 0.48,
    drumGain: 0.85 + t * 0.45,
    tensionBrassGain: t <= 0.18 ? 0 : clamp01((t - 0.18) / 0.82),
    filterCutoffHz: 2050 + t * 2400,
  };
}

export type SurfaceAudioMood =
  | 'temperate'
  | 'arid'
  | 'icy'
  | 'volcanic'
  | 'gas'
  | 'exotic';

export interface AudioMixState {
  muted: boolean;
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
}

export interface ChordBar {
  rootMidi: number;
  chordNotes: readonly number[];
  arpNotes: readonly number[];
}

export interface MelodyNoteEvent {
  /** 16th-note offset within the 16-step bar (0..15) */
  step: number;
  /** MIDI note number */
  midi: number;
  /** Duration in 16th-note steps */
  lenSteps: number;
  /** Velocity 0..1 */
  vel: number;
}

export interface SongTrack {
  id: string;
  name: string;
  bpm: number;
  /** 4-bar chord progression (repeated across Section A bars 0-3 and Section B bars 4-7) */
  chords: readonly [ChordBar, ChordBar, ChordBar, ChordBar];
  /** 16-step bass pattern per bar: 0 = rest, 1 = root, 2 = octave up, 3 = fifth */
  bassPattern: readonly number[];
  /** 16-step drum patterns: kick, snare, hat (0..1 velocity) */
  kickPattern: readonly number[];
  snarePattern: readonly number[];
  hatPattern: readonly number[];
  /** 8 bars of composed melodic phrases (bars 0-3 Section A, bars 4-7 Section B) */
  melodyBars: readonly (readonly MelodyNoteEvent[])[];
}

export interface ScheduledStepEvents {
  barIndex: number; // 0..7
  stepInBar: number; // 0..15
  isSectionB: boolean;
  chord: ChordBar;
  triggerChord: boolean;
  chordVel: number;
  bassMidi: number | null;
  bassAccent: boolean;
  arpMidi: number | null;
  melodyNote: MelodyNoteEvent | null;
  kickVel: number;
  snareVel: number;
  hatVel: number;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function computeMasterGains(state: AudioMixState): {
  musicGain: number;
  sfxGain: number;
} {
  if (state.muted) {
    return { musicGain: 0, sfxGain: 0 };
  }
  return {
    musicGain: clamp01(state.musicVolume),
    sfxGain: clamp01(state.sfxVolume),
  };
}

export function getSurfaceAudioMood(surfaceStyle?: string | null): SurfaceAudioMood {
  switch (surfaceStyle) {
    case 'earth':
      return 'temperate';
    case 'mars':
    case 'mercury':
    case 'venus':
      return 'arid';
    case 'uranus':
    case 'neptune':
    case 'subneptune':
    case 'icy':
      return 'icy';
    case 'lava':
      return 'volcanic';
    case 'jupiter':
    case 'saturn':
      return 'gas';
    case 'dick':
      return 'exotic';
    default:
      return 'temperate';
  }
}

/**
 * Orbital Theme: "Heliosphere Odyssey" (96 BPM — lush cinematic synthwave in D minor / F major)
 * Progression: Dm9 -> Bbmaj7 -> Fmaj7 -> Csus2
 */
export const ORBITAL_TRACK: SongTrack = {
  id: 'orbital-odyssey',
  name: 'Heliosphere Odyssey',
  bpm: 96,
  chords: [
    { rootMidi: 38, chordNotes: [50, 57, 60, 64], arpNotes: [62, 65, 69, 72, 74, 76] }, // Dm9
    { rootMidi: 34, chordNotes: [46, 53, 57, 62], arpNotes: [58, 62, 65, 69, 70, 74] }, // Bbmaj7
    { rootMidi: 41, chordNotes: [53, 57, 60, 64], arpNotes: [60, 65, 69, 72, 76, 77] }, // Fmaj7
    { rootMidi: 36, chordNotes: [48, 55, 60, 62], arpNotes: [60, 62, 67, 72, 74, 79] }, // Csus2
  ],
  // Syncopated warm synthwave bassline (1=root, 2=octave, 3=fifth)
  bassPattern: [1, 0, 1, 0, 0, 2, 1, 0, 1, 0, 3, 0, 1, 0, 2, 0],
  // Warm steady cosmic groove
  kickPattern: [0.85, 0, 0, 0, 0, 0, 0.35, 0, 0.78, 0, 0, 0, 0, 0, 0.3, 0],
  snarePattern: [0, 0, 0, 0, 0.55, 0, 0, 0, 0, 0, 0, 0, 0.6, 0, 0, 0.18],
  hatPattern: [0.22, 0, 0.32, 0, 0.25, 0, 0.38, 0.16, 0.22, 0, 0.32, 0, 0.25, 0, 0.4, 0.18],
  melodyBars: [
    // Section A (bars 0-3): Lyrical soaring space motif
    [
      { step: 0, midi: 69, lenSteps: 4, vel: 0.75 }, // A4
      { step: 4, midi: 72, lenSteps: 2, vel: 0.72 }, // C5
      { step: 6, midi: 74, lenSteps: 4, vel: 0.85 }, // D5
      { step: 12, midi: 72, lenSteps: 2, vel: 0.68 }, // C5
      { step: 14, midi: 69, lenSteps: 2, vel: 0.65 }, // A4
    ],
    [
      { step: 0, midi: 65, lenSteps: 6, vel: 0.78 }, // F4
      { step: 6, midi: 69, lenSteps: 2, vel: 0.72 }, // A4
      { step: 8, midi: 70, lenSteps: 4, vel: 0.8 }, // Bb4
      { step: 12, midi: 69, lenSteps: 4, vel: 0.7 }, // A4
    ],
    [
      { step: 0, midi: 72, lenSteps: 4, vel: 0.8 }, // C5
      { step: 4, midi: 76, lenSteps: 2, vel: 0.84 }, // E5
      { step: 6, midi: 77, lenSteps: 4, vel: 0.88 }, // F5
      { step: 10, midi: 76, lenSteps: 2, vel: 0.74 }, // E5
      { step: 12, midi: 72, lenSteps: 4, vel: 0.72 }, // C5
    ],
    [
      { step: 0, midi: 74, lenSteps: 6, vel: 0.82 }, // D5
      { step: 6, midi: 72, lenSteps: 2, vel: 0.74 }, // C5
      { step: 8, midi: 67, lenSteps: 6, vel: 0.76 }, // G4
      { step: 14, midi: 69, lenSteps: 2, vel: 0.66 }, // A4
    ],
    // Section B (bars 4-7): Higher chorus lift & memorable resolution
    [
      { step: 0, midi: 74, lenSteps: 3, vel: 0.86 }, // D5
      { step: 3, midi: 76, lenSteps: 3, vel: 0.84 }, // E5
      { step: 6, midi: 77, lenSteps: 4, vel: 0.92 }, // F5
      { step: 10, midi: 76, lenSteps: 2, vel: 0.8 }, // E5
      { step: 12, midi: 74, lenSteps: 4, vel: 0.82 }, // D5
    ],
    [
      { step: 0, midi: 77, lenSteps: 4, vel: 0.88 }, // F5
      { step: 4, midi: 74, lenSteps: 2, vel: 0.78 }, // D5
      { step: 6, midi: 70, lenSteps: 4, vel: 0.82 }, // Bb4
      { step: 10, midi: 72, lenSteps: 2, vel: 0.75 }, // C5
      { step: 12, midi: 74, lenSteps: 4, vel: 0.8 }, // D5
    ],
    [
      { step: 0, midi: 81, lenSteps: 4, vel: 0.9 }, // A5
      { step: 4, midi: 79, lenSteps: 2, vel: 0.82 }, // G5
      { step: 6, midi: 77, lenSteps: 4, vel: 0.86 }, // F5
      { step: 10, midi: 76, lenSteps: 2, vel: 0.78 }, // E5
      { step: 12, midi: 72, lenSteps: 4, vel: 0.76 }, // C5
    ],
    [
      { step: 0, midi: 74, lenSteps: 4, vel: 0.84 }, // D5
      { step: 4, midi: 72, lenSteps: 4, vel: 0.78 }, // C5
      { step: 8, midi: 67, lenSteps: 4, vel: 0.74 }, // G4
      { step: 12, midi: 69, lenSteps: 4, vel: 0.72 }, // A4
    ],
  ],
};

function transposeTrack(
  base: SongTrack,
  id: string,
  name: string,
  bpm: number,
  semitones: number
): SongTrack {
  const shift = (n: number) => n + semitones;
  return {
    ...base,
    id,
    name,
    bpm,
    chords: [
      {
        rootMidi: shift(base.chords[0].rootMidi),
        chordNotes: base.chords[0].chordNotes.map(shift),
        arpNotes: base.chords[0].arpNotes.map(shift),
      },
      {
        rootMidi: shift(base.chords[1].rootMidi),
        chordNotes: base.chords[1].chordNotes.map(shift),
        arpNotes: base.chords[1].arpNotes.map(shift),
      },
      {
        rootMidi: shift(base.chords[2].rootMidi),
        chordNotes: base.chords[2].chordNotes.map(shift),
        arpNotes: base.chords[2].arpNotes.map(shift),
      },
      {
        rootMidi: shift(base.chords[3].rootMidi),
        chordNotes: base.chords[3].chordNotes.map(shift),
        arpNotes: base.chords[3].arpNotes.map(shift),
      },
    ],
    melodyBars: base.melodyBars.map((bar) =>
      bar.map((ev) => ({ ...ev, midi: shift(ev.midi) }))
    ),
  };
}

/**
 * Surface Theme: "Planetary Horizon" (104 BPM — upbeat bright exploration groove in C major / A minor)
 * Progression: Cmaj7 -> Am9 -> Fmaj7 -> G6
 */
const TEMPERATE_SURFACE_TRACK: SongTrack = {
  id: 'surface-temperate',
  name: 'Planetary Horizon',
  bpm: 104,
  chords: [
    { rootMidi: 36, chordNotes: [48, 55, 59, 64], arpNotes: [60, 64, 67, 71, 72, 76] }, // Cmaj7
    { rootMidi: 33, chordNotes: [45, 52, 55, 59], arpNotes: [60, 64, 67, 69, 71, 76] }, // Am9
    { rootMidi: 41, chordNotes: [53, 57, 60, 64], arpNotes: [60, 65, 69, 72, 74, 76] }, // Fmaj7
    { rootMidi: 43, chordNotes: [55, 59, 62, 64], arpNotes: [62, 67, 71, 74, 76, 79] }, // G6
  ],
  bassPattern: [1, 0, 0, 1, 0, 0, 3, 0, 1, 0, 2, 0, 0, 1, 3, 0],
  kickPattern: [0.85, 0, 0, 0, 0, 0, 0.45, 0, 0.8, 0, 0.35, 0, 0, 0, 0, 0],
  snarePattern: [0, 0, 0, 0, 0.62, 0, 0, 0, 0, 0, 0, 0, 0.65, 0, 0, 0.24],
  hatPattern: [0.24, 0.12, 0.34, 0.12, 0.26, 0.12, 0.38, 0.16, 0.24, 0.12, 0.34, 0.12, 0.26, 0.14, 0.4, 0.18],
  melodyBars: [
    [
      { step: 0, midi: 76, lenSteps: 3, vel: 0.78 }, // E5
      { step: 3, midi: 74, lenSteps: 3, vel: 0.72 }, // D5
      { step: 6, midi: 72, lenSteps: 4, vel: 0.82 }, // C5
      { step: 10, midi: 74, lenSteps: 2, vel: 0.7 }, // D5
      { step: 12, midi: 76, lenSteps: 4, vel: 0.78 }, // E5
    ],
    [
      { step: 0, midi: 72, lenSteps: 4, vel: 0.76 }, // C5
      { step: 4, midi: 71, lenSteps: 2, vel: 0.7 }, // B4
      { step: 6, midi: 69, lenSteps: 6, vel: 0.8 }, // A4
      { step: 12, midi: 72, lenSteps: 4, vel: 0.74 }, // C5
    ],
    [
      { step: 0, midi: 74, lenSteps: 3, vel: 0.8 }, // D5
      { step: 3, midi: 76, lenSteps: 3, vel: 0.82 }, // E5
      { step: 6, midi: 79, lenSteps: 4, vel: 0.88 }, // G5
      { step: 10, midi: 76, lenSteps: 2, vel: 0.76 }, // E5
      { step: 12, midi: 74, lenSteps: 4, vel: 0.78 }, // D5
    ],
    [
      { step: 0, midi: 76, lenSteps: 6, vel: 0.82 }, // E5
      { step: 6, midi: 74, lenSteps: 2, vel: 0.74 }, // D5
      { step: 8, midi: 71, lenSteps: 4, vel: 0.76 }, // B4
      { step: 12, midi: 74, lenSteps: 4, vel: 0.72 }, // D5
    ],
    // Section B: Uplifting adventurous chorus
    [
      { step: 0, midi: 79, lenSteps: 3, vel: 0.86 }, // G5
      { step: 3, midi: 76, lenSteps: 3, vel: 0.8 }, // E5
      { step: 6, midi: 79, lenSteps: 2, vel: 0.84 }, // G5
      { step: 8, midi: 84, lenSteps: 4, vel: 0.92 }, // C6
      { step: 12, midi: 83, lenSteps: 4, vel: 0.84 }, // B5
    ],
    [
      { step: 0, midi: 81, lenSteps: 4, vel: 0.86 }, // A5
      { step: 4, midi: 79, lenSteps: 2, vel: 0.8 }, // G5
      { step: 6, midi: 76, lenSteps: 4, vel: 0.82 }, // E5
      { step: 10, midi: 79, lenSteps: 2, vel: 0.78 }, // G5
      { step: 12, midi: 76, lenSteps: 4, vel: 0.76 }, // E5
    ],
    [
      { step: 0, midi: 77, lenSteps: 3, vel: 0.86 }, // F5
      { step: 3, midi: 76, lenSteps: 3, vel: 0.82 }, // E5
      { step: 6, midi: 74, lenSteps: 4, vel: 0.84 }, // D5
      { step: 10, midi: 72, lenSteps: 2, vel: 0.76 }, // C5
      { step: 12, midi: 74, lenSteps: 4, vel: 0.8 }, // D5
    ],
    [
      { step: 0, midi: 79, lenSteps: 4, vel: 0.86 }, // G5
      { step: 4, midi: 76, lenSteps: 4, vel: 0.8 }, // E5
      { step: 8, midi: 74, lenSteps: 4, vel: 0.78 }, // D5
      { step: 12, midi: 72, lenSteps: 4, vel: 0.76 }, // C5
    ],
  ],
};

export const SURFACE_TRACKS: Record<SurfaceAudioMood, SongTrack> = {
  temperate: TEMPERATE_SURFACE_TRACK,
  arid: transposeTrack(ORBITAL_TRACK, 'surface-arid', 'Red Dune Drift', 100, 0),
  icy: transposeTrack(TEMPERATE_SURFACE_TRACK, 'surface-icy', 'Cryo Aurora', 98, 4),
  volcanic: transposeTrack(ORBITAL_TRACK, 'surface-volcanic', 'Magma Pulse', 110, -2),
  gas: transposeTrack(ORBITAL_TRACK, 'surface-gas', 'Cloud Deck Groove', 102, 3),
  exotic: transposeTrack(TEMPERATE_SURFACE_TRACK, 'surface-exotic', 'Cosmic Promenade', 108, 2),
};

export const TENSION_TRACK: SongTrack = {
  id: 'cosmic-tension',
  name: 'Event Horizon Siege',
  bpm: 118,
  chords: [
    { rootMidi: 36, chordNotes: [48, 51, 55, 62], arpNotes: [60, 63, 67, 70, 72, 74] },
    { rootMidi: 32, chordNotes: [44, 51, 55, 60], arpNotes: [56, 60, 63, 67, 68, 72] },
    { rootMidi: 29, chordNotes: [41, 48, 51, 55], arpNotes: [53, 56, 60, 63, 65, 67] },
    { rootMidi: 31, chordNotes: [43, 50, 53, 59], arpNotes: [55, 59, 62, 65, 67, 71] },
  ],
  bassPattern: [1, 1, 0, 1, 2, 0, 1, 1, 1, 0, 3, 1, 1, 0, 2, 1],
  kickPattern: [0.95, 0, 0, 0.35, 0, 0, 0.55, 0, 0.92, 0, 0.42, 0, 0, 0, 0.48, 0],
  snarePattern: [0, 0, 0, 0, 0.78, 0, 0, 0.22, 0, 0, 0, 0, 0.82, 0, 0.24, 0.32],
  hatPattern: [0.28, 0.18, 0.42, 0.2, 0.3, 0.18, 0.46, 0.22, 0.28, 0.18, 0.42, 0.2, 0.3, 0.22, 0.48, 0.26],
  melodyBars: [
    [
      { step: 0, midi: 72, lenSteps: 3, vel: 0.88 },
      { step: 3, midi: 74, lenSteps: 3, vel: 0.84 },
      { step: 6, midi: 75, lenSteps: 4, vel: 0.92 },
      { step: 10, midi: 74, lenSteps: 2, vel: 0.82 },
      { step: 12, midi: 72, lenSteps: 4, vel: 0.86 },
    ],
    [
      { step: 0, midi: 68, lenSteps: 4, vel: 0.86 },
      { step: 4, midi: 72, lenSteps: 2, vel: 0.84 },
      { step: 6, midi: 75, lenSteps: 4, vel: 0.9 },
      { step: 12, midi: 74, lenSteps: 4, vel: 0.82 },
    ],
    [
      { step: 0, midi: 77, lenSteps: 3, vel: 0.92 },
      { step: 3, midi: 75, lenSteps: 3, vel: 0.86 },
      { step: 6, midi: 72, lenSteps: 4, vel: 0.88 },
      { step: 10, midi: 75, lenSteps: 2, vel: 0.82 },
      { step: 12, midi: 77, lenSteps: 4, vel: 0.9 },
    ],
    [
      { step: 0, midi: 79, lenSteps: 4, vel: 0.94 },
      { step: 4, midi: 77, lenSteps: 2, vel: 0.86 },
      { step: 6, midi: 74, lenSteps: 6, vel: 0.9 },
      { step: 12, midi: 71, lenSteps: 4, vel: 0.84 },
    ],
    [
      { step: 0, midi: 84, lenSteps: 3, vel: 0.94 },
      { step: 3, midi: 82, lenSteps: 3, vel: 0.88 },
      { step: 6, midi: 79, lenSteps: 4, vel: 0.92 },
      { step: 10, midi: 75, lenSteps: 2, vel: 0.84 },
      { step: 12, midi: 79, lenSteps: 4, vel: 0.9 },
    ],
    [
      { step: 0, midi: 80, lenSteps: 4, vel: 0.92 },
      { step: 4, midi: 79, lenSteps: 2, vel: 0.86 },
      { step: 6, midi: 75, lenSteps: 4, vel: 0.88 },
      { step: 10, midi: 74, lenSteps: 2, vel: 0.82 },
      { step: 12, midi: 75, lenSteps: 4, vel: 0.86 },
    ],
    [
      { step: 0, midi: 77, lenSteps: 3, vel: 0.92 },
      { step: 3, midi: 79, lenSteps: 3, vel: 0.9 },
      { step: 6, midi: 80, lenSteps: 4, vel: 0.95 },
      { step: 10, midi: 79, lenSteps: 2, vel: 0.86 },
      { step: 12, midi: 77, lenSteps: 4, vel: 0.88 },
    ],
    [
      { step: 0, midi: 79, lenSteps: 4, vel: 0.94 },
      { step: 4, midi: 74, lenSteps: 4, vel: 0.88 },
      { step: 8, midi: 71, lenSteps: 4, vel: 0.84 },
      { step: 12, midi: 74, lenSteps: 4, vel: 0.86 },
    ],
  ],
};

export const CHILL_TRACK: SongTrack = {
  id: 'nebula-chill',
  name: 'Nebula Drift',
  bpm: 82,
  chords: [
    { rootMidi: 41, chordNotes: [53, 57, 60, 64, 67], arpNotes: [65, 69, 72, 76, 79, 81] },
    { rootMidi: 38, chordNotes: [50, 57, 60, 64], arpNotes: [62, 65, 69, 72, 76, 77] },
    { rootMidi: 34, chordNotes: [46, 53, 57, 60], arpNotes: [58, 62, 65, 69, 72, 74] },
    { rootMidi: 36, chordNotes: [48, 55, 58, 62], arpNotes: [60, 64, 67, 70, 74, 76] },
  ],
  bassPattern: [1, 0, 0, 0, 0, 0, 3, 0, 1, 0, 0, 0, 0, 0, 2, 0],
  kickPattern: [0.58, 0, 0, 0, 0, 0, 0, 0, 0.48, 0, 0, 0, 0, 0, 0.22, 0],
  snarePattern: [0, 0, 0, 0, 0.34, 0, 0, 0, 0, 0, 0, 0, 0.36, 0, 0, 0],
  hatPattern: [0.14, 0, 0.2, 0, 0.16, 0, 0.22, 0, 0.14, 0, 0.2, 0, 0.16, 0, 0.24, 0.1],
  melodyBars: [
    [
      { step: 0, midi: 76, lenSteps: 6, vel: 0.68 },
      { step: 6, midi: 72, lenSteps: 4, vel: 0.64 },
      { step: 12, midi: 69, lenSteps: 4, vel: 0.62 },
    ],
    [
      { step: 0, midi: 74, lenSteps: 6, vel: 0.68 },
      { step: 8, midi: 72, lenSteps: 4, vel: 0.62 },
      { step: 12, midi: 69, lenSteps: 4, vel: 0.6 },
    ],
    [
      { step: 0, midi: 70, lenSteps: 6, vel: 0.66 },
      { step: 6, midi: 72, lenSteps: 4, vel: 0.68 },
      { step: 10, midi: 74, lenSteps: 6, vel: 0.7 },
    ],
    [
      { step: 0, midi: 72, lenSteps: 8, vel: 0.66 },
      { step: 8, midi: 67, lenSteps: 8, vel: 0.62 },
    ],
    [
      { step: 0, midi: 81, lenSteps: 6, vel: 0.72 },
      { step: 6, midi: 79, lenSteps: 4, vel: 0.68 },
      { step: 10, midi: 76, lenSteps: 6, vel: 0.68 },
    ],
    [
      { step: 0, midi: 77, lenSteps: 6, vel: 0.7 },
      { step: 6, midi: 76, lenSteps: 4, vel: 0.66 },
      { step: 10, midi: 72, lenSteps: 6, vel: 0.64 },
    ],
    [
      { step: 0, midi: 74, lenSteps: 6, vel: 0.7 },
      { step: 6, midi: 76, lenSteps: 4, vel: 0.68 },
      { step: 10, midi: 77, lenSteps: 6, vel: 0.72 },
    ],
    [
      { step: 0, midi: 76, lenSteps: 6, vel: 0.68 },
      { step: 6, midi: 72, lenSteps: 6, vel: 0.64 },
      { step: 12, midi: 69, lenSteps: 4, vel: 0.6 },
    ],
  ],
};

export function getActiveTrack(
  mode: MusicMode,
  mood: SurfaceAudioMood,
  preset: SoundtrackPreset = 'auto'
): SongTrack {
  if (preset === 'cinematic') return ORBITAL_TRACK;
  if (preset === 'tension') return TENSION_TRACK;
  if (preset === 'chill') return CHILL_TRACK;
  return mode === 'orbital' ? ORBITAL_TRACK : SURFACE_TRACKS[mood];
}

/**
 * Pure musical step evaluator: given a 16th-note step index (0..127), returns every
 * instrument event scheduled on that exact rhythmic beat.
 */
export function evaluateStepEvents(track: SongTrack, absoluteStep: number): ScheduledStepEvents {
  const totalSteps = 128; // 8 bars * 16 sixteenth notes
  const s = ((absoluteStep % totalSteps) + totalSteps) % totalSteps;
  const barIndex = Math.floor(s / 16);
  const stepInBar = s % 16;
  const isSectionB = barIndex >= 4;
  const chord = track.chords[barIndex % 4];

  // Electric piano plays lush chord hits on beat 1 and gentle syncopated push on beat 3.5 (step 10)
  const triggerChord = stepInBar === 0 || (isSectionB && stepInBar === 10);
  const chordVel = stepInBar === 0 ? 0.85 : 0.48;

  // Bassline lookup
  const bassCode = track.bassPattern[stepInBar] ?? 0;
  let bassMidi: number | null = null;
  if (bassCode === 1) bassMidi = chord.rootMidi;
  else if (bassCode === 2) bassMidi = chord.rootMidi + 12;
  else if (bassCode === 3) bassMidi = chord.rootMidi + 7;
  const bassAccent = stepInBar === 0 || stepInBar === 8;

  // Sparkling cosmic arpeggio on eighth notes (richer in Section B, gentle in Section A)
  let arpMidi: number | null = null;
  if (stepInBar % 2 === 0 && (isSectionB || stepInBar % 4 === 2)) {
    const arpIdx = (Math.floor(stepInBar / 2) + barIndex) % chord.arpNotes.length;
    arpMidi = chord.arpNotes[arpIdx];
  }

  // Composed melody lookup for this bar
  const barMelody = track.melodyBars[barIndex] ?? [];
  const melodyNote = barMelody.find((m) => m.step === stepInBar) ?? null;

  const kickVel = track.kickPattern[stepInBar] ?? 0;
  const snareVel = track.snarePattern[stepInBar] ?? 0;
  const hatVel = (track.hatPattern[stepInBar] ?? 0) * (isSectionB ? 1.0 : 0.72);

  return {
    barIndex,
    stepInBar,
    isSectionB,
    chord,
    triggerChord,
    chordVel,
    bassMidi,
    bassAccent,
    arpMidi,
    melodyNote,
    kickVel,
    snareVel,
    hatVel,
  };
}

/**
 * Pure footstep cadence tracker: emits a footstep once the player covers stride distance.
 */
export function advanceFootstepCadence(
  accumulatedDistance: number,
  frameDistance: number,
  isGrounded: boolean,
  isSprinting: boolean
): { triggered: boolean; nextDistance: number } {
  if (!isGrounded || frameDistance <= 0.0005) {
    return { triggered: false, nextDistance: Math.min(accumulatedDistance, 0.5) };
  }
  const strideLength = isSprinting ? 2.15 : 1.75;
  const total = accumulatedDistance + frameDistance;
  if (total >= strideLength) {
    return { triggered: true, nextDistance: total % strideLength };
  }
  return { triggered: false, nextDistance: total };
}
