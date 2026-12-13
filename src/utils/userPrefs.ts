export const USER_PREFS_STORAGE_KEY = 'helio:user-prefs:v1';

export interface UserPrefs {
  showOrbits: boolean;
  showHabitableZone: boolean;
  showEclipticGrid: boolean;
  showLabels: boolean;
  isPlaying: boolean;
  timeScaleDaysPerSec: number;
  isAudioMuted: boolean;
  isHudCollapsed: boolean;
}

export function loadUserPrefs(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  defaults: UserPrefs
): UserPrefs {
  if (!storage) return { ...defaults };
  try {
    const raw = storage.getItem(USER_PREFS_STORAGE_KEY);
    if (!raw) return { ...defaults };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return { ...defaults };

    const boolOr = (key: keyof UserPrefs, fallback: boolean): boolean =>
      typeof parsed[key] === 'boolean' ? (parsed[key] as boolean) : fallback;

    const rawSpeed = parsed.timeScaleDaysPerSec;
    const speed =
      typeof rawSpeed === 'number' && Number.isFinite(rawSpeed)
        ? Math.max(-500, Math.min(500, rawSpeed))
        : defaults.timeScaleDaysPerSec;

    return {
      showOrbits: boolOr('showOrbits', defaults.showOrbits),
      showHabitableZone: boolOr('showHabitableZone', defaults.showHabitableZone),
      showEclipticGrid: boolOr('showEclipticGrid', defaults.showEclipticGrid),
      showLabels: boolOr('showLabels', defaults.showLabels),
      isPlaying: boolOr('isPlaying', defaults.isPlaying),
      timeScaleDaysPerSec: speed,
      isAudioMuted: boolOr('isAudioMuted', defaults.isAudioMuted),
      isHudCollapsed: boolOr('isHudCollapsed', defaults.isHudCollapsed),
    };
  } catch {
    return { ...defaults };
  }
}

export function saveUserPrefs(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  prefs: UserPrefs
): void {
  if (!storage) return;
  try {
    storage.setItem(USER_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    return;
  }
}
