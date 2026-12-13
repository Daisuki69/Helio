import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  loadUserPrefs,
  saveUserPrefs,
  USER_PREFS_STORAGE_KEY,
  type UserPrefs,
} from './userPrefs';

const DEFAULTS: UserPrefs = {
  showOrbits: true,
  showHabitableZone: true,
  showEclipticGrid: true,
  showLabels: true,
  isPlaying: true,
  timeScaleDaysPerSec: 12,
  isAudioMuted: false,
  isHudCollapsed: false,
};

describe('userPrefs localStorage persistence', () => {
  it('saves and reloads user simulation and HUD toggles accurately', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    const custom: UserPrefs = {
      showOrbits: false,
      showHabitableZone: false,
      showEclipticGrid: false,
      showLabels: false,
      isPlaying: false,
      timeScaleDaysPerSec: -42.5,
      isAudioMuted: true,
      isHudCollapsed: true,
    };
    saveUserPrefs(storage, custom);
    assert.ok(store.has(USER_PREFS_STORAGE_KEY));
    assert.deepEqual(loadUserPrefs(storage, DEFAULTS), custom);
  });

  it('falls back safely on corrupted JSON, invalid types, out-of-range speeds, or throwing storage', () => {
    const badJsonStorage = {
      getItem: () => '{not-valid-json',
    };
    assert.deepEqual(loadUserPrefs(badJsonStorage, DEFAULTS), DEFAULTS);

    const weirdValuesStorage = {
      getItem: () =>
        JSON.stringify({
          showLabels: 'yes',
          showOrbits: false,
          timeScaleDaysPerSec: 999999,
          isAudioMuted: null,
        }),
    };
    const loaded = loadUserPrefs(weirdValuesStorage, DEFAULTS);
    assert.equal(loaded.showLabels, true);
    assert.equal(loaded.showOrbits, false);
    assert.equal(loaded.timeScaleDaysPerSec, 500);
    assert.equal(loaded.isAudioMuted, false);

    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    assert.deepEqual(loadUserPrefs(throwingStorage, DEFAULTS), DEFAULTS);
    assert.doesNotThrow(() => saveUserPrefs(throwingStorage, DEFAULTS));
  });
});
