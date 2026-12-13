import { audioEngine } from './audioEngine';

export type WeaponSfxKind =
  | 'solar-lance'
  | 'plasma-gatling'
  | 'railgun'
  | 'meteor-barrage'
  | 'homing-swarm'
  | 'nova-bomb'
  | 'cryo-ray'
  | 'black-hole'
  | 'planet-hit'
  | 'planet-shatter'
  | 'planet-restore'
  | 'pulse-blaster'
  | 'scatter-shot'
  | 'gravity-wave'
  | 'force-shove'
  | 'vortex-gun'
  | 'vortex-detonate'
  | 'cryo-beam'
  | 'cryo-freeze'
  | 'anti-grav'
  | 'meteor-strike'
  | 'meteor-impact'
  | 'npc-bump'
  | 'npc-ragdoll'
  | 'footstep'
  | 'jump'
  | 'land-impact'
  | 'enter-atmosphere'
  | 'launch-orbit'
  | 'planet-focus'
  | 'colonist-greet'
  | 'ui-click'
  | 'ui-weapon-equip'
  | 'ui-weapon-holster';

let cachedNoiseBuf: AudioBuffer | null = null;
let cachedNoiseSampleRate = 0;

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuf && cachedNoiseSampleRate === ctx.sampleRate) {
    return cachedNoiseBuf;
  }
  const len = Math.floor(ctx.sampleRate * 1.1);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuf = buf;
  cachedNoiseSampleRate = ctx.sampleRate;
  return buf;
}

function playFilteredNoise(
  ctx: AudioContext,
  dest: AudioNode,
  now: number,
  duration: number,
  filterType: BiquadFilterType,
  startFreq: number,
  endFreq: number,
  peakGain: number,
  q = 1.0
): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.Q.setValueAtTime(q, now);
  filter.frequency.setValueAtTime(Math.max(30, startFreq), now);
  filter.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.015, duration * 0.15));
  g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter).connect(g).connect(dest);
  src.start(now, Math.random() * 0.2, duration + 0.02);
}

function playSubPunch(
  ctx: AudioContext,
  dest: AudioNode,
  now: number,
  startFreq: number,
  endFreq: number,
  duration: number,
  peakGain: number
): void {
  const sub = ctx.createOscillator();
  const g = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(startFreq, now);
  sub.frequency.exponentialRampToValueAtTime(Math.max(18, endFreq), now + duration);
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(peakGain, now + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0005, now + duration);
  sub.connect(g).connect(dest);
  sub.start(now);
  sub.stop(now + duration + 0.02);
}

function createStereoBranch(ctx: AudioContext, dest: AudioNode, pan: number): AudioNode {
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime);
    panner.connect(dest);
    return panner;
  }
  return dest;
}

export function playWeaponSfx(kind: WeaponSfxKind): void {
  if (audioEngine.isMuted()) return;
  const out = audioEngine.getSfxOutput();
  if (!out) return;

  const { ctx, destination } = out;
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.24, now);
  master.connect(destination);

  if (kind === 'solar-lance') {
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    sub.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.14);
    sub.frequency.setValueAtTime(105, now);
    sub.frequency.exponentialRampToValueAtTime(230, now + 0.14);
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(g);
    sub.connect(g);
    g.connect(master);
    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.2);
    sub.stop(now + 0.2);
    playFilteredNoise(ctx, master, now, 0.16, 'bandpass', 1800, 900, 0.14, 2.2);
  } else if (kind === 'plasma-gatling' || kind === 'pulse-blaster') {
    const pitchJitter = 0.94 + Math.random() * 0.12;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime((kind === 'plasma-gatling' ? 840 : 690) * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.12);
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.14);
    playFilteredNoise(ctx, master, now, 0.06, 'highpass', 2600, 1100, 0.12);
  } else if (kind === 'scatter-shot') {
    const left = createStereoBranch(ctx, master, -0.28);
    const right = createStereoBranch(ctx, master, 0.28);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(54, now + 0.22);
    g.gain.setValueAtTime(0.62, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.25);
    playSubPunch(ctx, master, now, 130, 36, 0.22, 0.65);
    playFilteredNoise(ctx, left, now, 0.22, 'bandpass', 1650, 290, 0.48, 0.9);
    playFilteredNoise(ctx, right, now + 0.012, 0.2, 'bandpass', 2100, 360, 0.44, 1.1);
  } else if (kind === 'homing-swarm') {
    for (let k = 0; k < 4; k++) {
      const t = now + k * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(480 + k * 90, t);
      osc.frequency.exponentialRampToValueAtTime(980 + k * 110, t + 0.11);
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.14);
    }
    playFilteredNoise(ctx, master, now, 0.24, 'bandpass', 2400, 900, 0.2, 1.8);
  } else if (kind === 'cryo-ray') {
    const osc = ctx.createOscillator();
    const shimmer = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    shimmer.type = 'triangle';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(1760, now + 0.14);
    shimmer.frequency.setValueAtTime(2360, now);
    shimmer.frequency.exponentialRampToValueAtTime(3120, now + 0.14);
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    shimmer.connect(g);
    g.connect(master);
    osc.start(now);
    shimmer.start(now);
    osc.stop(now + 0.19);
    shimmer.stop(now + 0.19);
    playFilteredNoise(ctx, master, now, 0.14, 'highpass', 3800, 5600, 0.16);
  } else if (kind === 'anti-grav') {
    const notes = [392, 523.25, 659.25];
    notes.forEach((f, idx) => {
      const t = now + idx * 0.05;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.45, t + 0.34);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  } else if (kind === 'railgun') {
    const osc = ctx.createOscillator();
    const transient = ctx.createOscillator();
    const g = ctx.createGain();
    const tg = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1240, now);
    osc.frequency.exponentialRampToValueAtTime(82, now + 0.24);
    g.gain.setValueAtTime(0.5, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    transient.type = 'square';
    transient.frequency.setValueAtTime(2900, now);
    transient.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    tg.gain.setValueAtTime(0.28, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g).connect(master);
    transient.connect(tg).connect(master);
    osc.start(now);
    transient.start(now);
    osc.stop(now + 0.27);
    transient.stop(now + 0.06);
    playSubPunch(ctx, master, now, 165, 34, 0.28, 0.58);
    playFilteredNoise(ctx, master, now, 0.18, 'bandpass', 3200, 480, 0.34, 1.5);
  } else if (kind === 'meteor-barrage' || kind === 'meteor-strike') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.36);
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.39);
    playSubPunch(ctx, master, now, 140, 38, 0.32, 0.42);
    playFilteredNoise(ctx, master, now, 0.36, 'bandpass', 1400, 240, 0.32, 1.4);
  } else if (kind === 'nova-bomb' || kind === 'black-hole' || kind === 'vortex-gun') {
    const left = createStereoBranch(ctx, master, -0.35);
    const right = createStereoBranch(ctx, master, 0.35);
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    harmonic.type = 'triangle';
    osc.frequency.setValueAtTime(kind === 'nova-bomb' ? 250 : 155, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.56);
    harmonic.frequency.setValueAtTime(kind === 'nova-bomb' ? 500 : 310, now);
    harmonic.frequency.exponentialRampToValueAtTime(68, now + 0.52);
    g.gain.setValueAtTime(0.52, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    osc.connect(g).connect(left);
    harmonic.connect(g).connect(right);
    osc.start(now);
    harmonic.start(now);
    osc.stop(now + 0.6);
    harmonic.stop(now + 0.6);
    playSubPunch(ctx, master, now, 110, 26, 0.62, 0.6);
    playFilteredNoise(ctx, master, now, 0.48, 'lowpass', 920, 120, 0.25);
  } else if (kind === 'vortex-detonate' || kind === 'meteor-impact') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(kind === 'vortex-detonate' ? 180 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    g.gain.setValueAtTime(0.65, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.6);
    playFilteredNoise(ctx, master, now, 0.45, 'lowpass', 1100, 130, 0.48);
  } else if (kind === 'cryo-beam') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(1880, now + 0.14);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.17);
    playFilteredNoise(ctx, master, now, 0.14, 'highpass', 3600, 5200, 0.16);
  } else if (kind === 'cryo-freeze') {
    // Shimmering ice crystal chord
    const freqs = [1568, 2093, 2637];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.025);
      g.gain.setValueAtTime(0.2, now + idx * 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34 + idx * 0.03);
      osc.connect(g).connect(master);
      osc.start(now + idx * 0.025);
      osc.stop(now + 0.38 + idx * 0.03);
    });
  } else if (kind === 'planet-hit') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    g.gain.setValueAtTime(0.46, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.25);
    playFilteredNoise(ctx, master, now, 0.18, 'lowpass', 760, 140, 0.32);
  } else if (kind === 'planet-shatter') {
    const left = createStereoBranch(ctx, master, -0.45);
    const right = createStereoBranch(ctx, master, 0.45);
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.exponentialRampToValueAtTime(22, now + 1.05);
    og.gain.setValueAtTime(0.75, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    osc.connect(og).connect(master);
    osc.start(now);
    osc.stop(now + 1.12);
    playSubPunch(ctx, master, now, 72, 20, 1.15, 0.72);
    playFilteredNoise(ctx, left, now, 0.85, 'lowpass', 880, 95, 0.58);
    playFilteredNoise(ctx, right, now + 0.04, 0.92, 'bandpass', 1400, 160, 0.42, 0.9);
  } else if (kind === 'planet-restore') {
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((f, idx) => {
      const t = now + idx * 0.065;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  } else if (kind === 'gravity-wave' || kind === 'force-shove') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(kind === 'gravity-wave' ? 195 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.36);
    g.gain.setValueAtTime(0.55, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.4);
    playSubPunch(ctx, master, now, 115, 30, 0.35, 0.54);
    playFilteredNoise(ctx, master, now, 0.28, 'bandpass', 620, 180, 0.28, 1.3);
  } else if (kind === 'npc-bump' || kind === 'npc-ragdoll') {
    const pitch = 0.9 + Math.random() * 0.2;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime((kind === 'npc-ragdoll' ? 165 : 230) * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    g.gain.setValueAtTime(kind === 'npc-ragdoll' ? 0.48 : 0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.16);
    if (kind === 'npc-ragdoll') {
      playFilteredNoise(ctx, master, now, 0.11, 'bandpass', 850, 320, 0.2);
    }
  } else if (kind === 'footstep') {
    const pitch = 0.85 + Math.random() * 0.3;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.065);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.08);
    playFilteredNoise(ctx, master, now, 0.055, 'bandpass', 720 * pitch, 280, 0.12, 1.5);
  } else if (kind === 'jump') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(390, now + 0.16);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.19);
    playFilteredNoise(ctx, master, now, 0.14, 'bandpass', 600, 1800, 0.14, 1.8);
  } else if (kind === 'land-impact') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.13);
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.15);
    playFilteredNoise(ctx, master, now, 0.1, 'lowpass', 480, 140, 0.22);
  } else if (kind === 'enter-atmosphere') {
    const left = createStereoBranch(ctx, master, -0.35);
    const right = createStereoBranch(ctx, master, 0.35);
    playFilteredNoise(ctx, left, now, 0.85, 'bandpass', 1800, 240, 0.38, 1.6);
    playFilteredNoise(ctx, right, now + 0.03, 0.82, 'bandpass', 1500, 200, 0.34, 1.5);
    playSubPunch(ctx, master, now, 110, 32, 0.82, 0.42);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.72);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.78);
  } else if (kind === 'launch-orbit') {
    const left = createStereoBranch(ctx, master, -0.32);
    const right = createStereoBranch(ctx, master, 0.32);
    playFilteredNoise(ctx, left, now, 0.85, 'bandpass', 220, 2200, 0.38, 1.5);
    playFilteredNoise(ctx, right, now + 0.025, 0.82, 'bandpass', 260, 2450, 0.36, 1.4);
    playSubPunch(ctx, master, now, 54, 125, 0.65, 0.42);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(85, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.72);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.78);
  } else if (kind === 'planet-focus') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.3);
  } else if (kind === 'colonist-greet') {
    [587.33, 880].forEach((f, idx) => {
      const t = now + idx * 0.075;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  } else if (kind === 'ui-weapon-equip') {
    [330, 523.25].forEach((f, idx) => {
      const t = now + idx * 0.05;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  } else if (kind === 'ui-weapon-holster') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.09);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.11);
  } else if (kind === 'ui-click') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.045);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}
