import {
  clamp01,
  computeDynamicLayerLevels,
  computeMasterGains,
  evaluateStepEvents,
  getActiveTrack,
  getSurfaceAudioMood,
  midiToFreq,
  SOUNDTRACK_PRESETS,
  type AudioMixState,
  type MusicMode,
  type SongTrack,
  type SoundtrackPreset,
  type SurfaceAudioMood,
} from './audioTheory';

const STORAGE_KEY = 'heliosphere.audio.v1';
const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.12;

export interface AudioStatusSnapshot extends AudioMixState {
  unlocked: boolean;
  mode: MusicMode;
  mood: SurfaceAudioMood;
  soundtrackPreset: SoundtrackPreset;
  combatIntensity: number;
  trackName: string;
  bpm: number;
}

type AudioListener = (snapshot: AudioStatusSnapshot) => void;

class HeliosphereAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;

  // Lush spatial effects buses (zero harsh static!)
  private reverbSend: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delaySend: GainNode | null = null;
  private drumNoiseBuf: AudioBuffer | null = null;

  // Biome-reactive environmental ambience bed
  private ambienceBus: GainNode | null = null;
  private ambienceFilter: BiquadFilterNode | null = null;
  private ambienceNoiseGain: GainNode | null = null;
  private ambienceSubOsc: OscillatorNode | null = null;
  private ambienceSubGain: GainNode | null = null;
  private ambienceLfo: OscillatorNode | null = null;
  private ambienceLfoGain: GainNode | null = null;
  private surfaceStyle: string | null = null;
  private ambienceProfile = 'deep-space';

  // Precision lookahead sequencer ("A Tale of Two Clocks")
  private schedulerTimer: number | null = null;
  private nextNoteTime = 0;
  private currentStep = 0;

  private state: AudioMixState = {
    muted: false,
    musicVolume: 0.56,
    sfxVolume: 0.72,
  };

  private mode: MusicMode = 'orbital';
  private mood: SurfaceAudioMood = 'temperate';
  private soundtrackPreset: SoundtrackPreset = 'auto';
  private combatIntensity = 0;
  private lastIntensityTickMs = 0;
  private unlocked = false;
  private gestureBound = false;
  private listeners = new Set<AudioListener>();

  constructor() {
    this.loadPersistedState();
  }

  private loadPersistedState(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<
        AudioMixState & { soundtrackPreset?: SoundtrackPreset }
      >;
      if (typeof parsed.muted === 'boolean') this.state.muted = parsed.muted;
      if (typeof parsed.musicVolume === 'number') {
        this.state.musicVolume = clamp01(parsed.musicVolume);
      }
      if (typeof parsed.sfxVolume === 'number') {
        this.state.sfxVolume = clamp01(parsed.sfxVolume);
      }
      if (
        parsed.soundtrackPreset &&
        SOUNDTRACK_PRESETS.some((p) => p.id === parsed.soundtrackPreset)
      ) {
        this.soundtrackPreset = parsed.soundtrackPreset;
      }
    } catch {
      void 0;
    }
  }

  private persistState(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...this.state, soundtrackPreset: this.soundtrackPreset })
      );
    } catch {
      void 0;
    }
  }

  private getCurrentTrack(): SongTrack {
    return getActiveTrack(this.mode, this.mood, this.soundtrackPreset);
  }

  private syncDomAndNotify(): void {
    const track = this.getCurrentTrack();
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.audioUnlocked = String(this.unlocked);
      document.body.dataset.audioMuted = String(this.state.muted);
      document.body.dataset.musicMode = this.mode;
      document.body.dataset.musicPreset = this.soundtrackPreset;
      document.body.dataset.musicTrack = track.id;
      document.body.dataset.musicBpm = String(track.bpm);
      document.body.dataset.musicStep = String(this.currentStep);
      document.body.dataset.ambienceProfile = this.ambienceProfile;
    }
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  public getSnapshot(): AudioStatusSnapshot {
    const track = this.getCurrentTrack();
    return {
      ...this.state,
      unlocked: this.unlocked,
      mode: this.mode,
      mood: this.mood,
      soundtrackPreset: this.soundtrackPreset,
      combatIntensity: this.combatIntensity,
      trackName: track.name,
      bpm: track.bpm,
    };
  }

  public setSoundtrackPreset(preset: SoundtrackPreset): void {
    if (this.soundtrackPreset === preset) return;
    this.soundtrackPreset = preset;
    this.persistState();
    this.currentStep = 0;
    if (this.ctx) {
      this.nextNoteTime = Math.max(this.nextNoteTime, this.ctx.currentTime + 0.05);
      this.syncTempoDelay();
    }
    this.syncDomAndNotify();
  }

  public cycleSoundtrackPreset(): SoundtrackPreset {
    const curIdx = SOUNDTRACK_PRESETS.findIndex((p) => p.id === this.soundtrackPreset);
    const next = SOUNDTRACK_PRESETS[(curIdx + 1) % SOUNDTRACK_PRESETS.length].id;
    this.setSoundtrackPreset(next);
    return next;
  }

  public notifyCombatIntensity(boost: number): void {
    if (!Number.isFinite(boost) || boost <= 0) return;
    this.combatIntensity = clamp01(this.combatIntensity + boost);
    this.lastIntensityTickMs = performance.now();
  }

  public subscribe(listener: AudioListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public bindAutoUnlock(): void {
    if (typeof window === 'undefined' || this.gestureBound) return;
    this.gestureBound = true;
    const onFirstGesture = () => {
      this.unlockAudio();
      if (this.unlocked) {
        window.removeEventListener('pointerdown', onFirstGesture, true);
        window.removeEventListener('keydown', onFirstGesture, true);
        window.removeEventListener('touchstart', onFirstGesture, true);
      }
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
    this.syncDomAndNotify();
  }

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
        this.buildAudioGraph(this.ctx);
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  public unlockAudio(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const finishUnlock = () => {
      this.unlocked = true;
      this.applyMixGains(0.25);
      this.syncTempoDelay();
      this.startSequencer();
      this.syncDomAndNotify();
    };

    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          finishUnlock();
        })
        .catch(() => {
          // Will retry on next gesture
        });
    } else {
      finishUnlock();
    }
  }

  public getSfxOutput(): { ctx: AudioContext; destination: AudioNode } | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return null;
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          if (!this.unlocked) {
            this.unlocked = true;
            this.applyMixGains(0.25);
            this.syncTempoDelay();
            this.startSequencer();
            this.syncDomAndNotify();
          }
        })
        .catch(() => {});
    } else if (!this.unlocked) {
      this.unlocked = true;
      this.applyMixGains(0.25);
      this.syncTempoDelay();
      this.startSequencer();
      this.syncDomAndNotify();
    }
    return { ctx, destination: this.sfxBus };
  }

  public isMuted(): boolean {
    return this.state.muted;
  }

  public toggleMute(): boolean {
    this.state.muted = !this.state.muted;
    this.persistState();
    if (!this.state.muted) {
      this.unlockAudio();
    }
    this.applyMixGains(0.08);
    this.syncDomAndNotify();
    return this.state.muted;
  }

  public setMuted(muted: boolean): void {
    if (this.state.muted === muted) return;
    this.state.muted = muted;
    this.persistState();
    if (!muted) {
      this.unlockAudio();
    }
    this.applyMixGains(0.08);
    this.syncDomAndNotify();
  }

  public setMusicVolume(volume: number): void {
    this.state.musicVolume = clamp01(volume);
    this.persistState();
    this.applyMixGains(0.08);
    this.syncDomAndNotify();
  }

  public setSfxVolume(volume: number): void {
    this.state.sfxVolume = clamp01(volume);
    this.persistState();
    this.applyMixGains(0.06);
    this.syncDomAndNotify();
  }

  public setMusicScene(mode: MusicMode, surfaceStyle?: string | null): void {
    const nextMood = getSurfaceAudioMood(surfaceStyle);
    const nextStyle = surfaceStyle ?? null;
    const changed = this.mode !== mode || this.mood !== nextMood || this.surfaceStyle !== nextStyle;
    this.mode = mode;
    this.mood = nextMood;
    this.surfaceStyle = nextStyle;
    if (changed) {
      // Restart cleanly at bar 0 on scene change so the new theme opens on beat 1!
      this.currentStep = 0;
      if (this.ctx) {
        this.nextNoteTime = Math.max(this.nextNoteTime, this.ctx.currentTime + 0.06);
        this.syncTempoDelay();
        this.syncAmbienceProfile();
      }
    }
    this.syncDomAndNotify();
  }

  private buildAudioGraph(ctx: AudioContext): void {
    const now = ctx.currentTime;

    // Gentle warm master EQ + transparent safety limiter (zero clipping/static)
    const highShelf = ctx.createBiquadFilter();
    highShelf.type = 'highshelf';
    highShelf.frequency.setValueAtTime(6800, now);
    highShelf.gain.setValueAtTime(-2.5, now);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-9, now);
    comp.knee.setValueAtTime(16, now);
    comp.ratio.setValueAtTime(3.2, now);
    comp.attack.setValueAtTime(0.01, now);
    comp.release.setValueAtTime(0.2, now);

    highShelf.connect(comp);
    comp.connect(ctx.destination);
    this.compressor = comp;

    const musicBus = ctx.createGain();
    musicBus.gain.setValueAtTime(0.0001, now);
    musicBus.connect(highShelf);
    this.musicBus = musicBus;

    const sfxBus = ctx.createGain();
    const initialGains = computeMasterGains(this.state);
    sfxBus.gain.setValueAtTime(initialGains.sfxGain, now);
    if (typeof ctx.createWaveShaper === 'function') {
      const shaper = ctx.createWaveShaper();
      const samples = 512;
      const curve = new Float32Array(samples);
      for (let i = 0; i < samples; i++) {
        const x = (i * 2) / (samples - 1) - 1;
        curve[i] = Math.tanh(x * 1.45) / Math.tanh(1.45);
      }
      shaper.curve = curve;
      shaper.oversample = '2x';
      sfxBus.connect(shaper).connect(comp);
    } else {
      sfxBus.connect(comp);
    }
    this.sfxBus = sfxBus;

    // --- 1. Warm Band-Limited Stereo Convolution Reverb ---
    const convolver = ctx.createConvolver();
    convolver.buffer = this.createWarmReverbImpulse(ctx, 2.2);

    const reverbHighpass = ctx.createBiquadFilter();
    reverbHighpass.type = 'highpass';
    reverbHighpass.frequency.setValueAtTime(180, now);

    const reverbLowpass = ctx.createBiquadFilter();
    reverbLowpass.type = 'lowpass';
    reverbLowpass.frequency.setValueAtTime(2600, now);

    const reverbSend = ctx.createGain();
    reverbSend.gain.setValueAtTime(0.36, now);

    reverbSend
      .connect(convolver)
      .connect(reverbHighpass)
      .connect(reverbLowpass)
      .connect(musicBus);
    this.reverbSend = reverbSend;

    // --- 2. Tempo-Synced Dotted-Eighth Warm Echo Bus ---
    const delaySend = ctx.createGain();
    delaySend.gain.setValueAtTime(0.26, now);

    const delayNode = ctx.createDelay(1.5);
    const track = this.getCurrentTrack();
    delayNode.delayTime.setValueAtTime((60 / track.bpm) * 0.75, now);

    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.setValueAtTime(2100, now);

    const delayFeedback = ctx.createGain();
    delayFeedback.gain.setValueAtTime(0.28, now);

    delaySend.connect(delayNode);
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(musicBus);

    this.delayNode = delayNode;
    this.delaySend = delaySend;

    // --- 3. Short crisp noise buffer strictly for transient drum hits (never looped!) ---
    const drumLen = Math.floor(ctx.sampleRate * 0.25);
    const drumBuf = ctx.createBuffer(1, drumLen, ctx.sampleRate);
    const drumData = drumBuf.getChannelData(0);
    for (let i = 0; i < drumLen; i++) {
      drumData[i] = Math.random() * 2 - 1;
    }
    this.drumNoiseBuf = drumBuf;

    // --- 4. Biome-Reactive Smooth Atmospheric Wind & Space Resonance Bed ---
    const ambienceBus = ctx.createGain();
    ambienceBus.gain.setValueAtTime(0.0001, now);
    ambienceBus.connect(highShelf);
    this.ambienceBus = ambienceBus;

    const ambSrc = ctx.createBufferSource();
    ambSrc.buffer = this.createSeamlessAmbienceBuffer(ctx, 2.8);
    ambSrc.loop = true;

    const ambFilter = ctx.createBiquadFilter();
    ambFilter.type = 'lowpass';
    ambFilter.frequency.setValueAtTime(160, now);
    ambFilter.Q.setValueAtTime(0.8, now);

    const ambNoiseGain = ctx.createGain();
    ambNoiseGain.gain.setValueAtTime(0.04, now);

    const ambLfo = ctx.createOscillator();
    ambLfo.type = 'sine';
    ambLfo.frequency.setValueAtTime(0.14, now);
    const ambLfoGain = ctx.createGain();
    ambLfoGain.gain.setValueAtTime(35, now);
    ambLfo.connect(ambLfoGain).connect(ambFilter.frequency);

    const ambSubOsc = ctx.createOscillator();
    ambSubOsc.type = 'sine';
    ambSubOsc.frequency.setValueAtTime(55, now);
    const ambSubGain = ctx.createGain();
    ambSubGain.gain.setValueAtTime(0.022, now);

    ambSrc.connect(ambFilter).connect(ambNoiseGain).connect(ambienceBus);
    ambSubOsc.connect(ambSubGain).connect(ambienceBus);

    ambSrc.start(now);
    ambLfo.start(now);
    ambSubOsc.start(now);

    this.ambienceFilter = ambFilter;
    this.ambienceNoiseGain = ambNoiseGain;
    this.ambienceSubOsc = ambSubOsc;
    this.ambienceSubGain = ambSubGain;
    this.ambienceLfo = ambLfo;
    this.ambienceLfoGain = ambLfoGain;
    this.syncAmbienceProfile();
  }

  /**
   * Builds a smooth brown-smoothed atmospheric buffer with seamless boundary crossfade
   * so environmental wind & pressure ambience loops cleanly with zero clicks or harsh hiss.
   */
  private createSeamlessAmbienceBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * durationSec);
    const buf = ctx.createBuffer(1, length, rate);
    const data = buf.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      brown = brown * 0.96 + white * 0.08;
      data[i] = Math.max(-0.9, Math.min(0.9, brown * 1.35));
    }
    const fadeLen = Math.min(Math.floor(rate * 0.12), Math.floor(length * 0.1));
    for (let i = 0; i < fadeLen; i++) {
      const t = i / fadeLen;
      const tailIdx = length - fadeLen + i;
      const blended = data[i] * t + data[tailIdx] * (1 - t);
      data[i] = blended;
      data[tailIdx] = blended;
    }
    return buf;
  }

  private syncAmbienceProfile(): void {
    let profile = 'deep-space';
    let filterType: BiquadFilterType = 'lowpass';
    let filterFreq = 150;
    let filterQ = 0.85;
    let noiseGain = 0.045;
    let subFreq = 55;
    let subGain = 0.024;
    let lfoFreq = 0.12;
    let lfoDepth = 32;

    if (this.mode === 'surface') {
      const isAirless =
        this.surfaceStyle === 'mercury' ||
        this.surfaceStyle === 'rocky' ||
        this.surfaceStyle === 'dick';
      if (isAirless) {
        profile = 'eva-airless';
        filterType = 'lowpass';
        filterFreq = 135;
        filterQ = 0.9;
        noiseGain = 0.028;
        subFreq = 62;
        subGain = 0.014;
        lfoFreq = 0.15;
        lfoDepth = 18;
      } else if (this.mood === 'temperate') {
        profile = 'earth-wind';
        filterType = 'bandpass';
        filterFreq = 420;
        filterQ = 0.72;
        noiseGain = 0.085;
        subFreq = 58;
        subGain = 0.004;
        lfoFreq = 0.18;
        lfoDepth = 145;
      } else if (this.mood === 'arid') {
        profile = 'arid-gusts';
        filterType = 'bandpass';
        filterFreq = 670;
        filterQ = 1.3;
        noiseGain = 0.095;
        subFreq = 64;
        subGain = 0.006;
        lfoFreq = 0.28;
        lfoDepth = 230;
      } else if (this.mood === 'volcanic') {
        profile = 'volcanic-rumble';
        filterType = 'lowpass';
        filterFreq = 210;
        filterQ = 1.15;
        noiseGain = 0.095;
        subFreq = 44;
        subGain = 0.036;
        lfoFreq = 0.22;
        lfoDepth = 55;
      } else if (this.mood === 'icy') {
        profile = 'icy-wind';
        filterType = 'bandpass';
        filterFreq = 950;
        filterQ = 1.85;
        noiseGain = 0.072;
        subFreq = 68;
        subGain = 0.004;
        lfoFreq = 0.24;
        lfoDepth = 200;
      } else if (this.mood === 'gas') {
        profile = 'gas-storm';
        filterType = 'bandpass';
        filterFreq = 300;
        filterQ = 0.95;
        noiseGain = 0.095;
        subFreq = 58;
        subGain = 0.022;
        lfoFreq = 0.26;
        lfoDepth = 95;
      }
    }

    this.ambienceProfile = profile;
    if (!this.ctx || !this.ambienceFilter || !this.ambienceNoiseGain || !this.ambienceSubOsc || !this.ambienceSubGain || !this.ambienceLfo || !this.ambienceLfoGain) {
      return;
    }
    const now = this.ctx.currentTime;
    this.ambienceFilter.type = filterType;
    this.ambienceFilter.frequency.setTargetAtTime(filterFreq, now, 0.25);
    this.ambienceFilter.Q.setTargetAtTime(filterQ, now, 0.25);
    this.ambienceNoiseGain.gain.setTargetAtTime(noiseGain, now, 0.25);
    this.ambienceSubOsc.frequency.setTargetAtTime(subFreq, now, 0.25);
    this.ambienceSubGain.gain.setTargetAtTime(subGain, now, 0.25);
    this.ambienceLfo.frequency.setTargetAtTime(lfoFreq, now, 0.25);
    this.ambienceLfoGain.gain.setTargetAtTime(lfoDepth, now, 0.25);
  }

  /**
   * Builds a smooth, warm stereo concert-hall impulse response with low-pass damping
   * so reverb tails sound velvety and musical instead of hissy.
   */
  private createWarmReverbImpulse(ctx: AudioContext, durationSec: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * durationSec);
    const buf = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, 2.8);
        const white = Math.random() * 2 - 1;
        // One-pole low-pass smoothing removes harsh high-frequency static from the IR
        lp = lp * 0.72 + white * 0.28;
        data[i] = lp * env * 0.65;
      }
    }
    return buf;
  }

  private syncTempoDelay(): void {
    if (!this.ctx || !this.delayNode) return;
    const track = this.getCurrentTrack();
    const dottedEighth = (60 / track.bpm) * 0.75;
    this.delayNode.delayTime.setTargetAtTime(dottedEighth, this.ctx.currentTime, 0.15);
  }

  private applyMixGains(timeConstantSec: number): void {
    if (!this.ctx || !this.musicBus || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const { musicGain, sfxGain } = computeMasterGains(this.state);
    this.musicBus.gain.setTargetAtTime(
      this.unlocked ? musicGain : 0,
      now,
      Math.max(0.02, timeConstantSec)
    );
    if (this.ambienceBus) {
      const ambLevel = this.unlocked && !this.state.muted ? 0.38 + musicGain * 0.62 : 0;
      this.ambienceBus.gain.setTargetAtTime(
        ambLevel,
        now,
        Math.max(0.03, timeConstantSec)
      );
    }
    this.sfxBus.gain.setTargetAtTime(sfxGain, now, 0.03);
  }

  private startSequencer(): void {
    if (typeof window === 'undefined' || !this.ctx) return;
    if (this.schedulerTimer !== null) return;

    this.nextNoteTime = this.ctx.currentTime + 0.05;
    this.schedulerTimer = window.setInterval(() => {
      this.runScheduler();
    }, LOOKAHEAD_MS);
  }

  private runScheduler(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;

    const nowMs = performance.now();
    if (this.combatIntensity > 0.001) {
      const dtSec = this.lastIntensityTickMs > 0 ? Math.min(0.25, (nowMs - this.lastIntensityTickMs) / 1000) : 0.025;
      this.combatIntensity = Math.max(0, this.combatIntensity - dtSec * 0.125);
    }
    this.lastIntensityTickMs = nowMs;

    if (this.nextNoteTime < this.ctx.currentTime - 0.25) {
      this.nextNoteTime = this.ctx.currentTime + 0.04;
    }

    const track = this.getCurrentTrack();
    const sixteenthSec = 60 / track.bpm / 4;

    while (this.nextNoteTime < this.ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      if (!this.state.muted) {
        this.scheduleStep(track, this.currentStep, this.nextNoteTime, sixteenthSec);
      }
      this.nextNoteTime += sixteenthSec;
      this.currentStep = (this.currentStep + 1) % 128;

      if (typeof document !== 'undefined' && document.body && this.currentStep % 4 === 0) {
        document.body.dataset.musicStep = String(this.currentStep);
      }
    }
  }

  private scheduleStep(
    track: SongTrack,
    stepIndex: number,
    time: number,
    sixteenthSec: number
  ): void {
    const ev = evaluateStepEvents(track, stepIndex);
    const effectiveIntensity =
      this.soundtrackPreset === 'tension'
        ? Math.max(0.65, this.combatIntensity)
        : this.soundtrackPreset === 'chill'
          ? this.combatIntensity * 0.25
          : this.combatIntensity;
    const layers = computeDynamicLayerLevels(effectiveIntensity);

    if (ev.triggerChord) {
      const chordDur = ev.stepInBar === 0 ? sixteenthSec * 14.5 : sixteenthSec * 6.0;
      this.playElectricPianoChord(
        ev.chord.chordNotes,
        time,
        chordDur,
        ev.chordVel * layers.padGain,
        layers.filterCutoffHz
      );
    }

    if (ev.bassMidi !== null) {
      this.playSynthBass(
        midiToFreq(ev.bassMidi),
        time,
        sixteenthSec * 1.9,
        (ev.bassAccent ? 0.92 : 0.72) * (0.9 + effectiveIntensity * 0.22)
      );
    }

    if (ev.arpMidi !== null) {
      const pan = Math.sin(stepIndex * 0.85) * 0.52;
      this.playArpPluck(
        midiToFreq(ev.arpMidi),
        time,
        sixteenthSec * 2.2,
        0.55 * layers.arpGain,
        pan
      );
    }

    if (ev.melodyNote) {
      this.playLeadMelody(
        midiToFreq(ev.melodyNote.midi),
        time,
        sixteenthSec * ev.melodyNote.lenSteps * 0.94,
        ev.melodyNote.vel,
        layers.filterCutoffHz
      );
    }

    if (layers.tensionBrassGain > 0.04 && (ev.stepInBar === 0 || ev.stepInBar === 6 || ev.stepInBar === 12)) {
      this.playTensionPulse(
        midiToFreq(ev.chord.rootMidi + 12),
        time,
        sixteenthSec * 2.4,
        layers.tensionBrassGain * (ev.stepInBar === 0 ? 0.85 : 0.55)
      );
    }

    if (ev.kickVel > 0) {
      this.playKick(time, ev.kickVel * layers.drumGain);
    }
    if (ev.snareVel > 0) {
      this.playSoftSnare(time, ev.snareVel * layers.drumGain);
    }
    if (ev.hatVel > 0) {
      this.playSoftHiHat(time, ev.hatVel * layers.drumGain);
    }
  }

  private playElectricPianoChord(
    midiNotes: readonly number[],
    time: number,
    duration: number,
    velocity: number,
    cutoffHz = 2200
  ): void {
    if (!this.ctx || !this.musicBus || !this.reverbSend) return;
    const ctx = this.ctx;

    const chordFilter = ctx.createBiquadFilter();
    chordFilter.type = 'lowpass';
    chordFilter.frequency.setValueAtTime(cutoffHz, time);
    chordFilter.frequency.exponentialRampToValueAtTime(Math.max(620, cutoffHz * 0.34), time + duration);

    const chordGain = ctx.createGain();
    const peak = 0.088 * velocity;
    chordGain.gain.setValueAtTime(0.0001, time);
    chordGain.gain.linearRampToValueAtTime(peak, time + 0.025);
    chordGain.gain.exponentialRampToValueAtTime(peak * 0.58, time + 0.25);
    chordGain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    chordFilter.connect(chordGain);
    chordGain.connect(this.musicBus);
    chordGain.connect(this.reverbSend);

    for (let i = 0; i < midiNotes.length; i++) {
      const freq = midiToFreq(midiNotes[i]);
      const noteTime = time + i * 0.012;

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, noteTime);
      osc.detune.setValueAtTime((i - 1.5) * 3.5, noteTime);

      const sawPad = ctx.createOscillator();
      sawPad.type = 'sawtooth';
      sawPad.frequency.setValueAtTime(freq, noteTime);
      sawPad.detune.setValueAtTime((i % 2 === 0 ? -7 : 7), noteTime);
      const sawGain = ctx.createGain();
      sawGain.gain.setValueAtTime(0.14, noteTime);

      const tine = ctx.createOscillator();
      tine.type = 'sine';
      tine.frequency.setValueAtTime(freq * 2, noteTime);
      const tineGain = ctx.createGain();
      tineGain.gain.setValueAtTime(0.24, noteTime);
      tineGain.gain.exponentialRampToValueAtTime(0.001, noteTime + 0.32);

      const noteDest =
        typeof ctx.createStereoPanner === 'function'
          ? (() => {
              const p = ctx.createStereoPanner();
              p.pan.setValueAtTime((i - 1.5) * 0.28, noteTime);
              p.connect(chordFilter);
              return p;
            })()
          : chordFilter;

      osc.connect(noteDest);
      sawPad.connect(sawGain).connect(noteDest);
      tine.connect(tineGain).connect(noteDest);

      osc.start(noteTime);
      sawPad.start(noteTime);
      tine.start(noteTime);
      osc.stop(time + duration + 0.05);
      sawPad.stop(time + duration + 0.05);
      tine.stop(time + Math.min(duration, 0.36) + 0.05);
    }
  }

  private playSynthBass(freq: number, time: number, duration: number, velocity: number): void {
    if (!this.ctx || !this.musicBus) return;
    const ctx = this.ctx;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    subOsc.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    subOsc.frequency.setValueAtTime(freq * 0.5, time);
    osc1.detune.setValueAtTime(-5, time);
    osc2.detune.setValueAtTime(5, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(2.6, time);
    filter.frequency.setValueAtTime(115, time);
    filter.frequency.exponentialRampToValueAtTime(720, time + 0.026);
    filter.frequency.exponentialRampToValueAtTime(135, time + duration);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.42, time);

    const gain = ctx.createGain();
    const peak = 0.22 * velocity;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    subOsc.connect(subGain).connect(gain);
    gain.connect(this.musicBus);

    osc1.start(time);
    osc2.start(time);
    subOsc.start(time);
    osc1.stop(time + duration + 0.03);
    osc2.stop(time + duration + 0.03);
    subOsc.stop(time + duration + 0.03);
  }

  private playLeadMelody(
    freq: number,
    time: number,
    duration: number,
    velocity: number,
    cutoffHz = 2450
  ): void {
    if (!this.ctx || !this.musicBus || !this.reverbSend || !this.delaySend) return;
    const ctx = this.ctx;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const bell = ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    bell.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    bell.frequency.setValueAtTime(freq * 3, time);
    osc2.detune.setValueAtTime(7, time);

    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    vib.type = 'sine';
    vib.frequency.setValueAtTime(5.2, time);
    vibGain.gain.setValueAtTime(0.001, time);
    vibGain.gain.linearRampToValueAtTime(freq * 0.0045, time + Math.min(0.28, duration * 0.6));
    vib.connect(vibGain);
    vibGain.connect(osc1.frequency);
    vibGain.connect(osc2.frequency);

    const osc2Mix = ctx.createGain();
    osc2Mix.gain.setValueAtTime(0.36, time);

    const bellGain = ctx.createGain();
    bellGain.gain.setValueAtTime(0.16, time);
    bellGain.gain.exponentialRampToValueAtTime(0.0005, time + Math.min(0.18, duration * 0.6));

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.5, time);
    filter.frequency.setValueAtTime(850, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(1800, cutoffHz), time + 0.055);
    filter.frequency.exponentialRampToValueAtTime(1050, time + duration);

    const env = ctx.createGain();
    const peak = 0.148 * velocity;
    const releaseStart = Math.max(time + 0.04, time + duration - 0.08);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.025);
    env.gain.setValueAtTime(peak * 0.82, releaseStart);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.14);

    osc1.connect(filter);
    osc2.connect(osc2Mix).connect(filter);
    bell.connect(bellGain).connect(filter);
    filter.connect(env);

    env.connect(this.musicBus);
    env.connect(this.delaySend);
    env.connect(this.reverbSend);

    osc1.start(time);
    osc2.start(time);
    bell.start(time);
    vib.start(time);
    osc1.stop(time + duration + 0.18);
    osc2.stop(time + duration + 0.18);
    bell.stop(time + Math.min(duration, 0.2) + 0.04);
    vib.stop(time + duration + 0.18);
  }

  private playTensionPulse(freq: number, time: number, duration: number, velocity: number): void {
    if (!this.ctx || !this.musicBus || !this.reverbSend) return;
    const ctx = this.ctx;

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    oscA.frequency.setValueAtTime(freq, time);
    oscB.frequency.setValueAtTime(freq * 1.498, time);
    oscA.detune.setValueAtTime(-9, time);
    oscB.detune.setValueAtTime(9, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(2.2, time);
    filter.frequency.setValueAtTime(420, time);
    filter.frequency.exponentialRampToValueAtTime(1900, time + 0.045);
    filter.frequency.exponentialRampToValueAtTime(520, time + duration);

    const gain = ctx.createGain();
    const peak = 0.095 * velocity;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    gain.connect(this.reverbSend);

    oscA.start(time);
    oscB.start(time);
    oscA.stop(time + duration + 0.04);
    oscB.stop(time + duration + 0.04);
  }

  /**
   * Delicate sparkling cosmic arpeggio pluck routed through stereo pan + dotted-eighth echo.
   */
  private playArpPluck(
    freq: number,
    time: number,
    duration: number,
    velocity: number,
    pan: number
  ): void {
    if (!this.ctx || !this.musicBus || !this.delaySend || !this.reverbSend) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, time);
    filter.frequency.exponentialRampToValueAtTime(600, time + duration);

    const env = ctx.createGain();
    const peak = 0.062 * velocity;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(filter).connect(env);

    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(pan, time);
      env.connect(p);
      p.connect(this.musicBus);
      p.connect(this.delaySend);
      p.connect(this.reverbSend);
    } else {
      env.connect(this.musicBus);
      env.connect(this.delaySend);
      env.connect(this.reverbSend);
    }

    osc.start(time);
    osc.stop(time + duration + 0.03);
  }

  /**
   * Warm round sub-kick drum.
   */
  private playKick(time: number, velocity: number): void {
    if (!this.ctx || !this.musicBus) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(132, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

    const env = ctx.createGain();
    const peak = 0.34 * velocity;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);

    osc.connect(env).connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.26);
  }

  /**
   * Soft retro synthwave snare / rimshot with tonal body + crisp damped brush into reverb.
   */
  private playSoftSnare(time: number, velocity: number): void {
    if (!this.ctx || !this.musicBus || !this.reverbSend || !this.drumNoiseBuf) return;
    const ctx = this.ctx;

    // Warm woody/electronic drum tone body
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(215, time);
    body.frequency.exponentialRampToValueAtTime(115, time + 0.07);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.14 * velocity, time);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
    body.connect(bodyGain).connect(this.musicBus);
    body.start(time);
    body.stop(time + 0.13);

    // Tight band-passed snap (0.09s) into smooth reverb
    const noise = ctx.createBufferSource();
    noise.buffer = this.drumNoiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1850, time);
    bp.Q.setValueAtTime(1.2, time);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.095 * velocity, time);
    nGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.1);

    noise.connect(bp).connect(nGain);
    nGain.connect(this.musicBus);
    nGain.connect(this.reverbSend);
    noise.start(time, 0, 0.11);
  }

  /**
   * Delicate crisp closed hi-hat tick (28ms — rhythmic sparkle, zero static hiss).
   */
  private playSoftHiHat(time: number, velocity: number): void {
    if (!this.ctx || !this.musicBus || !this.drumNoiseBuf) return;
    const ctx = this.ctx;

    const noise = ctx.createBufferSource();
    noise.buffer = this.drumNoiseBuf;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7600, time);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.042 * velocity, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.028);

    noise.connect(hp).connect(env).connect(this.musicBus);
    noise.start(time, 0, 0.035);
  }
}

export const audioEngine = new HeliosphereAudioEngine();
