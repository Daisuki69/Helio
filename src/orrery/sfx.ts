import { audioEngine } from './audioEngine';

export type WeaponSfxKind =
  | 'solar-lance'
  | 'armada-broadside'
  | 'armada-strafe'
  | 'railgun'
  | 'death-beam'
  | 'meteor-barrage'
  | 'moon-throw'
  | 'mirv-nukes'
  | 'invasion-fleet'
  | 'nova-bomb'
  | 'cryo-ray'
  | 'solar-flare'
  | 'terra-shield'
  | 'wormhole-rift'
  | 'black-hole'
  | 'space-worm'
  | 'grey-goo'
  | 'lightning-storm'
  | 'shield-block'
  | 'wormhole-warp'
  | 'lightning-strike'
  | 'railgun-charge'
  | 'cryo-shatter'
  | 'mirv-split'
  | 'nova-burrow-tick'
  | 'planet-hit'
  | 'planet-split'
  | 'planet-shatter'
  | 'moon-shatter'
  | 'ring-shatter'
  | 'star-flare'
  | 'star-supernova'
  | 'planet-restore'
  | 'pulse-blaster'
  | 'scatter-shot'
  | 'sniper-shot'
  | 'revolver-shot'
  | 'photon-ray'
  | 'minigun-shot'
  | 'grenade-launch'
  | 'orbital-designate'
  | 'orbital-impact'
  | 'drone-fire'
  | 'drone-crash'
  | 'player-hurt'
  | 'player-death'
  | 'alien-screech'
  | 'force-shove'
  | 'vortex-gun'
  | 'vortex-detonate'
  | 'cryo-beam'
  | 'cryo-freeze'
  | 'anti-grav'
  | 'meteor-impact'
  | 'bounce-cannon'
  | 'disc-ricochet'
  | 'grapple-hook'
  | 'grapple-reel'
  | 'arc-taser'
  | 'mini-nuke'
  | 'mini-nuke-detonate'
  | 'flamethrower'
  | 'c4-plant'
  | 'c4-detonate'
  | 'flesh-hit'
  | 'headshot-pop'
  | 'gib-splat'
  | 'glass-shatter'
  | 'structure-collapse'
  | 'seismic-slam'
  | 'npc-bump'
  | 'npc-ragdoll'
  | 'footstep'
  | 'jump'
  | 'jetpack-thrust'
  | 'land-impact'
  | 'enter-atmosphere'
  | 'reentry-whoosh'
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

function getCombatBoostForSfx(kind: WeaponSfxKind): number {
  switch (kind) {
    case 'star-supernova':
    case 'planet-shatter':
    case 'planet-split':
    case 'moon-shatter':
    case 'death-beam':
    case 'nova-bomb':
    case 'mini-nuke-detonate':
    case 'orbital-impact':
      return 0.42;
    case 'black-hole':
    case 'solar-flare':
    case 'mirv-nukes':
    case 'meteor-barrage':
    case 'moon-throw':
    case 'c4-detonate':
    case 'structure-collapse':
    case 'railgun':
    case 'lightning-storm':
    case 'seismic-slam':
      return 0.2;
    case 'pulse-blaster':
    case 'scatter-shot':
    case 'sniper-shot':
    case 'revolver-shot':
    case 'photon-ray':
    case 'minigun-shot':
    case 'grenade-launch':
    case 'flamethrower':
    case 'arc-taser':
    case 'solar-lance':
    case 'vortex-gun':
    case 'bounce-cannon':
    case 'armada-broadside':
      return 0.08;
    default:
      return 0;
  }
}

export function playWeaponSfx(kind: WeaponSfxKind): void {
  const boost = getCombatBoostForSfx(kind);
  if (boost > 0) {
    audioEngine.notifyCombatIntensity(boost);
  }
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
  } else if (kind === 'armada-broadside') {
    const pitchJitter = 0.92 + Math.random() * 0.16;
    const osc = ctx.createOscillator();
    const arc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    arc.type = 'square';
    osc.frequency.setValueAtTime(1180 * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.085);
    arc.frequency.setValueAtTime(2480 * pitchJitter, now);
    arc.frequency.exponentialRampToValueAtTime(620, now + 0.06);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g);
    arc.connect(g);
    g.connect(master);
    osc.start(now);
    arc.start(now);
    osc.stop(now + 0.1);
    arc.stop(now + 0.07);
    playFilteredNoise(ctx, master, now, 0.065, 'highpass', 3400, 1400, 0.18);
  } else if (kind === 'pulse-blaster') {
    const pitchJitter = 0.94 + Math.random() * 0.12;
    const osc = ctx.createOscillator();
    const crack = ctx.createOscillator();
    const g = ctx.createGain();
    const cg = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(740 * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(125, now + 0.12);
    g.gain.setValueAtTime(0.46, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    crack.type = 'sawtooth';
    crack.frequency.setValueAtTime(2100 * pitchJitter, now);
    crack.frequency.exponentialRampToValueAtTime(420, now + 0.038);
    cg.gain.setValueAtTime(0.18, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
    osc.connect(g).connect(master);
    crack.connect(cg).connect(master);
    osc.start(now);
    crack.start(now);
    osc.stop(now + 0.14);
    crack.stop(now + 0.046);
    playSubPunch(ctx, master, now, 135, 42, 0.09, 0.36);
    playFilteredNoise(ctx, master, now, 0.065, 'highpass', 2800, 1100, 0.18);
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
  } else if (kind === 'meteor-barrage') {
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
  } else if (kind === 'black-hole') {
    const left = createStereoBranch(ctx, master, -0.42);
    const right = createStereoBranch(ctx, master, 0.42);
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    sub.type = 'sawtooth';
    osc.frequency.setValueAtTime(42, now);
    osc.frequency.exponentialRampToValueAtTime(168, now + 0.48);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.72);
    sub.frequency.setValueAtTime(84, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.7);
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.5, now + 0.36);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.74);
    osc.connect(g).connect(left);
    sub.connect(g).connect(right);
    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.76);
    sub.stop(now + 0.76);
    playFilteredNoise(ctx, master, now, 0.65, 'bandpass', 180, 960, 0.24, 2.4);
  } else if (kind === 'death-beam') {
    const left = createStereoBranch(ctx, master, -0.4);
    const right = createStereoBranch(ctx, master, 0.4);
    const charge = ctx.createOscillator();
    const beam = ctx.createOscillator();
    const g = ctx.createGain();
    charge.type = 'sawtooth';
    beam.type = 'square';
    charge.frequency.setValueAtTime(110, now);
    charge.frequency.exponentialRampToValueAtTime(440, now + 0.58);
    charge.frequency.exponentialRampToValueAtTime(64, now + 1.05);
    beam.frequency.setValueAtTime(220, now + 0.42);
    beam.frequency.exponentialRampToValueAtTime(92, now + 1.05);
    g.gain.setValueAtTime(0.02, now);
    g.gain.linearRampToValueAtTime(0.46, now + 0.52);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    charge.connect(g).connect(left);
    beam.connect(g).connect(right);
    charge.start(now);
    beam.start(now + 0.42);
    charge.stop(now + 1.12);
    beam.stop(now + 1.12);
    playSubPunch(ctx, master, now + 0.45, 130, 26, 0.62, 0.68);
    playFilteredNoise(ctx, master, now + 0.42, 0.64, 'bandpass', 1900, 320, 0.36, 1.8);
  } else if (kind === 'moon-throw') {
    playSubPunch(ctx, master, now, 96, 22, 0.72, 0.74);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.62);
    g.gain.setValueAtTime(0.48, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.66);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.68);
    playFilteredNoise(ctx, master, now, 0.55, 'lowpass', 620, 110, 0.4);
  } else if (kind === 'invasion-fleet') {
    const freqs = [130.81, 196.0, 261.63];
    freqs.forEach((f) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.85, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.24);
      g.gain.setValueAtTime(0.01, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
      osc.connect(g).connect(master);
      osc.start(now);
      osc.stop(now + 0.58);
    });
    playFilteredNoise(ctx, master, now, 0.4, 'bandpass', 420, 1280, 0.22, 1.5);
  } else if (kind === 'mirv-nukes') {
    for (let k = 0; k < 2; k++) {
      const t = now + k * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.24);
      g.gain.setValueAtTime(0.36, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.28);
    }
    playSubPunch(ctx, master, now, 150, 40, 0.34, 0.5);
    playFilteredNoise(ctx, master, now, 0.36, 'bandpass', 1800, 360, 0.3, 1.2);
  } else if (kind === 'solar-flare') {
    const left = createStereoBranch(ctx, master, -0.45);
    const right = createStereoBranch(ctx, master, 0.45);
    playFilteredNoise(ctx, left, now, 0.62, 'bandpass', 480, 2600, 0.42, 0.85);
    playFilteredNoise(ctx, right, now + 0.03, 0.58, 'lowpass', 2200, 280, 0.38);
    playSubPunch(ctx, master, now, 140, 44, 0.5, 0.48);
  } else if (kind === 'terra-shield') {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      const t = now + idx * 0.035;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  } else if (kind === 'shield-block') {
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    overtone.type = 'triangle';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(1480, now + 0.14);
    overtone.frequency.setValueAtTime(1840, now);
    overtone.frequency.exponentialRampToValueAtTime(1120, now + 0.14);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    overtone.connect(g);
    g.connect(master);
    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.19);
    overtone.stop(now + 0.19);
  } else if (kind === 'wormhole-rift' || kind === 'wormhole-warp') {
    const left = createStereoBranch(ctx, master, -0.5);
    const right = createStereoBranch(ctx, master, 0.5);
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const g = ctx.createGain();
    oscA.type = 'sine';
    oscB.type = 'triangle';
    const dur = kind === 'wormhole-rift' ? 0.42 : 0.22;
    oscA.frequency.setValueAtTime(240, now);
    oscA.frequency.exponentialRampToValueAtTime(1280, now + dur);
    oscB.frequency.setValueAtTime(960, now);
    oscB.frequency.exponentialRampToValueAtTime(190, now + dur);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.04);
    oscA.connect(g).connect(left);
    oscB.connect(g).connect(right);
    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + dur + 0.05);
    oscB.stop(now + dur + 0.05);
  } else if (kind === 'space-worm') {
    const osc = ctx.createOscillator();
    const growl = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    growl.type = 'square';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.46);
    growl.frequency.setValueAtTime(72, now);
    growl.frequency.exponentialRampToValueAtTime(34, now + 0.44);
    g.gain.setValueAtTime(0.44, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(g);
    growl.connect(g);
    g.connect(master);
    osc.start(now);
    growl.start(now);
    osc.stop(now + 0.5);
    growl.stop(now + 0.5);
    playFilteredNoise(ctx, master, now, 0.4, 'bandpass', 680, 190, 0.34, 2.5);
  } else if (kind === 'grey-goo') {
    for (let k = 0; k < 6; k++) {
      const t = now + k * 0.035;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      const base = 1320 + Math.random() * 980;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 0.55, t + 0.045);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.06);
    }
    playFilteredNoise(ctx, master, now, 0.28, 'highpass', 3200, 5400, 0.2);
  } else if (kind === 'armada-strafe') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.18);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.21);
  } else if (kind === 'lightning-storm' || kind === 'lightning-strike') {
    playFilteredNoise(ctx, master, now, 0.16, 'highpass', 2400, 680, 0.42);
    playSubPunch(ctx, master, now + 0.02, 118, 28, kind === 'lightning-storm' ? 0.5 : 0.28, 0.48);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(2200, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.08);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.1);
  } else if (kind === 'railgun-charge') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(1480, now + 0.6);
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.56);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.64);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.65);
  } else if (kind === 'cryo-shatter') {
    const freqs = [1760, 2349, 3136, 3951];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.018;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.26);
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.3);
    });
    playSubPunch(ctx, master, now, 160, 38, 0.32, 0.55);
    playFilteredNoise(ctx, master, now, 0.28, 'highpass', 3200, 1200, 0.42);
  } else if (kind === 'mirv-split') {
    for (let k = 0; k < 3; k++) {
      const t = now + k * 0.028;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(640 + k * 140, t);
      osc.frequency.exponentialRampToValueAtTime(1320 + k * 120, t + 0.075);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.09);
    }
  } else if (kind === 'nova-burrow-tick') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.14);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.17);
  } else if (kind === 'nova-bomb' || kind === 'vortex-gun') {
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
  } else if (kind === 'planet-split') {
    const left = createStereoBranch(ctx, master, -0.4);
    const right = createStereoBranch(ctx, master, 0.4);
    playSubPunch(ctx, master, now, 88, 24, 0.95, 0.72);
    playFilteredNoise(ctx, left, now, 0.72, 'bandpass', 620, 120, 0.54, 1.4);
    playFilteredNoise(ctx, right, now + 0.06, 0.65, 'highpass', 1800, 520, 0.34);
  } else if (kind === 'moon-shatter') {
    playSubPunch(ctx, master, now, 130, 34, 0.52, 0.58);
    playFilteredNoise(ctx, master, now, 0.42, 'bandpass', 1900, 280, 0.44, 1.1);
  } else if (kind === 'ring-shatter') {
    const freqs = [1480, 2120, 2960];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.015;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.14);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.18);
    });
    playFilteredNoise(ctx, master, now, 0.18, 'highpass', 3200, 1400, 0.28);
  } else if (kind === 'star-flare') {
    const left = createStereoBranch(ctx, master, -0.45);
    const right = createStereoBranch(ctx, master, 0.45);
    playSubPunch(ctx, master, now, 110, 32, 0.58, 0.56);
    playFilteredNoise(ctx, left, now, 0.52, 'bandpass', 520, 2200, 0.44, 0.9);
    playFilteredNoise(ctx, right, now + 0.03, 0.48, 'lowpass', 1600, 240, 0.36);
  } else if (kind === 'star-supernova') {
    const left = createStereoBranch(ctx, master, -0.5);
    const right = createStereoBranch(ctx, master, 0.5);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(18, now + 1.85);
    g.gain.setValueAtTime(0.72, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 1.95);
    playSubPunch(ctx, master, now, 64, 16, 1.8, 0.85);
    playFilteredNoise(ctx, left, now, 1.4, 'lowpass', 1400, 80, 0.65);
    playFilteredNoise(ctx, right, now + 0.05, 1.5, 'bandpass', 2400, 140, 0.52, 0.8);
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
  } else if (kind === 'force-shove') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.36);
    g.gain.setValueAtTime(0.55, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.4);
    playSubPunch(ctx, master, now, 115, 30, 0.35, 0.54);
    playFilteredNoise(ctx, master, now, 0.28, 'bandpass', 620, 180, 0.28, 1.3);
  } else if (kind === 'bounce-cannon') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.16);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.19);
    playFilteredNoise(ctx, master, now, 0.08, 'bandpass', 1800, 3200, 0.14, 2.0);
  } else if (kind === 'disc-ricochet') {
    const pitch = 0.9 + Math.random() * 0.25;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(1960 * pitch, now + 0.065);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.1);
  } else if (kind === 'grapple-hook') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.exponentialRampToValueAtTime(1420, now + 0.11);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.15);
    playFilteredNoise(ctx, master, now, 0.12, 'highpass', 2200, 4400, 0.2);
  } else if (kind === 'grapple-reel') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.28);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.34);
  } else if (kind === 'arc-taser') {
    for (let k = 0; k < 3; k++) {
      const t = now + k * 0.025;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1950 + k * 420, t);
      osc.frequency.exponentialRampToValueAtTime(240, t + 0.06);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.08);
    }
    playFilteredNoise(ctx, master, now, 0.14, 'highpass', 3000, 1200, 0.28);
  } else if (kind === 'mini-nuke') {
    playSubPunch(ctx, master, now, 145, 48, 0.28, 0.56);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.26);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.3);
    playFilteredNoise(ctx, master, now, 0.24, 'bandpass', 1400, 320, 0.28, 1.4);
  } else if (kind === 'mini-nuke-detonate') {
    const left = createStereoBranch(ctx, master, -0.45);
    const right = createStereoBranch(ctx, master, 0.45);
    playSubPunch(ctx, master, now, 95, 22, 0.95, 0.8);
    playFilteredNoise(ctx, left, now, 0.85, 'lowpass', 950, 95, 0.55);
    playFilteredNoise(ctx, right, now + 0.03, 0.8, 'bandpass', 1800, 180, 0.44, 0.9);
  } else if (kind === 'flamethrower') {
    playFilteredNoise(ctx, master, now, 0.14, 'bandpass', 620 + Math.random() * 240, 260, 0.28, 0.9);
  } else if (kind === 'c4-plant') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.setValueAtTime(1920, now + 0.045);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.11);
  } else if (kind === 'c4-detonate' || kind === 'structure-collapse') {
    playSubPunch(ctx, master, now, 110, 24, 0.68, 0.72);
    playFilteredNoise(ctx, master, now, 0.56, 'lowpass', 1200, 140, 0.48);
  } else if (kind === 'flesh-hit') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.06);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.075);
    playFilteredNoise(ctx, master, now, 0.05, 'bandpass', 1400, 480, 0.16, 1.5);
  } else if (kind === 'headshot-pop') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1680, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.1);
    playFilteredNoise(ctx, master, now, 0.075, 'highpass', 2400, 900, 0.28);
  } else if (kind === 'gib-splat') {
    playSubPunch(ctx, master, now, 150, 38, 0.18, 0.44);
    playFilteredNoise(ctx, master, now, 0.16, 'bandpass', 980, 260, 0.38, 1.2);
  } else if (kind === 'glass-shatter') {
    const freqs = [2480, 3120, 3890, 4420];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.015;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.18);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.21);
    });
    playFilteredNoise(ctx, master, now, 0.22, 'highpass', 3800, 1600, 0.34);
  } else if (kind === 'seismic-slam') {
    playSubPunch(ctx, master, now, 130, 26, 0.52, 0.72);
    playFilteredNoise(ctx, master, now, 0.42, 'lowpass', 780, 120, 0.36);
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
  } else if (kind === 'jetpack-thrust') {
    playFilteredNoise(ctx, master, now, 0.18, 'bandpass', 520, 960, 0.26, 1.4);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(162, now + 0.16);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.18);
  } else if (kind === 'reentry-whoosh') {
    playFilteredNoise(ctx, master, now, 0.92, 'bandpass', 1800, 320, 0.44, 0.9);
    playFilteredNoise(ctx, master, now + 0.08, 0.72, 'highpass', 2400, 1200, 0.16, 1.2);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.85);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.9);
  } else if (kind === 'sniper-shot') {
    playSubPunch(ctx, master, now, 175, 32, 0.32, 0.72);
    playFilteredNoise(ctx, master, now, 0.44, 'highpass', 2200, 280, 0.72, 1.1);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.36);
    g.gain.setValueAtTime(0.54, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.4);
  } else if (kind === 'revolver-shot') {
    playSubPunch(ctx, master, now, 195, 38, 0.24, 0.74);
    playFilteredNoise(ctx, master, now, 0.28, 'bandpass', 1900, 320, 0.68, 0.95);
    const snap = ctx.createOscillator();
    const sg = ctx.createGain();
    snap.type = 'sawtooth';
    snap.frequency.setValueAtTime(520, now);
    snap.frequency.exponentialRampToValueAtTime(64, now + 0.18);
    sg.gain.setValueAtTime(0.56, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    snap.connect(sg).connect(master);
    snap.start(now);
    snap.stop(now + 0.22);
  } else if (kind === 'photon-ray') {
    const osc = ctx.createOscillator();
    const harm = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    harm.type = 'triangle';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1420, now + 0.085);
    harm.frequency.setValueAtTime(1760, now);
    harm.frequency.exponentialRampToValueAtTime(2840, now + 0.085);
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    harm.connect(g);
    g.connect(master);
    osc.start(now);
    harm.start(now);
    osc.stop(now + 0.11);
    harm.stop(now + 0.11);
    playFilteredNoise(ctx, master, now, 0.08, 'highpass', 3400, 5200, 0.12);
  } else if (kind === 'minigun-shot') {
    playSubPunch(ctx, master, now, 150, 52, 0.06, 0.34);
    playFilteredNoise(ctx, master, now, 0.075, 'bandpass', 1650, 620, 0.4, 1.5);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.06);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.072);
  } else if (kind === 'grenade-launch') {
    playFilteredNoise(ctx, master, now, 0.16, 'lowpass', 620, 140, 0.38, 1.2);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.15);
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.18);
  } else if (kind === 'orbital-designate') {
    [740, 1110, 1480].forEach((f, idx) => {
      const t = now + idx * 0.12;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  } else if (kind === 'orbital-impact') {
    playFilteredNoise(ctx, master, now, 1.1, 'lowpass', 1400, 95, 0.72, 0.9);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.95);
    g.gain.setValueAtTime(0.55, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.98);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 1.0);
  } else if (kind === 'drone-fire') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.12);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.14);
  } else if (kind === 'drone-crash') {
    playFilteredNoise(ctx, master, now, 0.65, 'lowpass', 950, 110, 0.54, 1.1);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.52);
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.58);
  } else if (kind === 'player-hurt') {
    playFilteredNoise(ctx, master, now, 0.14, 'bandpass', 420, 160, 0.44, 1.2);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.17);
  } else if (kind === 'player-death') {
    playFilteredNoise(ctx, master, now, 0.6, 'lowpass', 520, 80, 0.48, 0.9);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.72);
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.78);
  } else if (kind === 'alien-screech') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(1240, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.28);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.32);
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
