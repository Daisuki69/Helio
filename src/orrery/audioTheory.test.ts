import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceFootstepCadence,
  CHILL_TRACK,
  computeDynamicLayerLevels,
  computeMasterGains,
  evaluateStepEvents,
  getActiveTrack,
  getSurfaceAudioMood,
  midiToFreq,
  ORBITAL_TRACK,
  SOUNDTRACK_PRESETS,
  TENSION_TRACK,
} from './audioTheory';

test('audioTheory music frequencies and multi-instrument track scheduling', () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-6, 'A4 should be 440 Hz');
  assert.ok(Math.abs(midiToFreq(57) - 220) < 1e-6, 'A3 should be 220 Hz');

  const step0 = evaluateStepEvents(ORBITAL_TRACK, 0);
  assert.equal(step0.barIndex, 0);
  assert.equal(step0.stepInBar, 0);
  assert.equal(step0.triggerChord, true, 'downbeat should trigger electric piano chord');
  assert.ok(step0.bassMidi !== null, 'downbeat should trigger synth bass');
  assert.ok(step0.melodyNote !== null, 'downbeat should trigger composed lead melody');
  assert.ok(step0.kickVel > 0.5, 'downbeat should trigger warm kick');

  const step4 = evaluateStepEvents(ORBITAL_TRACK, 4);
  assert.ok(step4.snareVel > 0.3, 'beat 2 should trigger crisp snare/rim');

  const sectionBStep = evaluateStepEvents(ORBITAL_TRACK, 64);
  assert.equal(sectionBStep.isSectionB, true, 'bar 4+ enters Section B chorus');
  assert.ok(sectionBStep.arpMidi !== null, 'Section B plays sparkling cosmic arpeggios');

  // Verify 128-step loop wraps cleanly
  assert.deepEqual(evaluateStepEvents(ORBITAL_TRACK, 0), evaluateStepEvents(ORBITAL_TRACK, 128));
});

test('audioTheory maps planet surface styles to distinct biome tracks', () => {
  assert.equal(getSurfaceAudioMood('earth'), 'temperate');
  assert.equal(getSurfaceAudioMood('mars'), 'arid');
  assert.equal(getSurfaceAudioMood('neptune'), 'icy');
  assert.equal(getSurfaceAudioMood('lava'), 'volcanic');
  assert.equal(getSurfaceAudioMood('jupiter'), 'gas');
  assert.equal(getSurfaceAudioMood('dick'), 'exotic');

  const orb = getActiveTrack('orbital', 'temperate');
  const earth = getActiveTrack('surface', 'temperate');
  const volcanic = getActiveTrack('surface', 'volcanic');
  assert.notEqual(orb.id, earth.id);
  assert.notEqual(earth.bpm, volcanic.bpm);
  assert.equal(earth.melodyBars.length, 8);
});

test('audioTheory enforces mute and clamps gains cleanly', () => {
  assert.deepEqual(computeMasterGains({ muted: true, musicVolume: 0.8, sfxVolume: 0.9 }), {
    musicGain: 0,
    sfxGain: 0,
  });
  assert.deepEqual(computeMasterGains({ muted: false, musicVolume: 1.4, sfxVolume: -0.2 }), {
    musicGain: 1,
    sfxGain: 0,
  });
});

test('audioTheory footstep cadence triggers at natural stride intervals when grounded', () => {
  const air = advanceFootstepCadence(1.5, 0.8, false, false);
  assert.equal(air.triggered, false, 'should not play footsteps mid-air');

  const step1 = advanceFootstepCadence(0, 1.0, true, false);
  assert.equal(step1.triggered, false);

  const step2 = advanceFootstepCadence(step1.nextDistance, 0.9, true, false);
  assert.equal(step2.triggered, true);
  assert.ok(step2.nextDistance < 0.5);
});

test('audioTheory soundtrack presets and dynamic combat intensity layers', () => {
  assert.equal(SOUNDTRACK_PRESETS.length, 4);
  assert.equal(getActiveTrack('surface', 'temperate', 'cinematic').id, ORBITAL_TRACK.id);
  assert.equal(getActiveTrack('orbital', 'temperate', 'tension').id, TENSION_TRACK.id);
  assert.equal(getActiveTrack('orbital', 'temperate', 'chill').id, CHILL_TRACK.id);
  assert.equal(getActiveTrack('surface', 'volcanic', 'auto').id, 'surface-volcanic');

  const calm = computeDynamicLayerLevels(0);
  const peak = computeDynamicLayerLevels(1);
  assert.equal(calm.tensionBrassGain, 0);
  assert.equal(peak.tensionBrassGain, 1);
  assert.ok(peak.filterCutoffHz > calm.filterCutoffHz + 1500);
  assert.ok(peak.drumGain > calm.drumGain);
});
