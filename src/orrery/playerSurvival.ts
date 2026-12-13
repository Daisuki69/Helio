export interface PlayerSurvivalState {
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  spawnProtectionSec: number;
  hitFlash: number;
  deathCause: string;
}

export interface PlayerDamageResult {
  applied: boolean;
  diedNow: boolean;
}

const SELF_ORIGIN_SAFE_SOURCES = new Set<string>([
  'force-shove',
  'grapple-hook',
  'cryo-beam',
  'arc-taser',
  'flamethrower',
  'anti-grav',
]);

export function canWeaponDamageSelf(sourceId: string): boolean {
  return !SELF_ORIGIN_SAFE_SOURCES.has(sourceId);
}

export function createPlayerSurvivalState(maxHp = 100): PlayerSurvivalState {
  return {
    hp: maxHp,
    maxHp,
    alive: true,
    respawnTimer: 0,
    spawnProtectionSec: 1.5,
    hitFlash: 0,
    deathCause: '',
  };
}

export function applyPlayerDamage(
  state: PlayerSurvivalState,
  amount: number,
  sourceId: string,
  causeLabel: string
): PlayerDamageResult {
  if (!state.alive || amount <= 0 || state.spawnProtectionSec > 0) {
    return { applied: false, diedNow: false };
  }
  if (!canWeaponDamageSelf(sourceId)) {
    return { applied: false, diedNow: false };
  }

  state.hp = Math.max(0, Math.round(state.hp - amount));
  state.hitFlash = Math.min(1, state.hitFlash + Math.min(0.95, 0.35 + amount / 80));

  if (state.hp <= 0) {
    state.alive = false;
    state.hp = 0;
    state.respawnTimer = 2.8;
    state.deathCause = causeLabel;
    return { applied: true, diedNow: true };
  }

  return { applied: true, diedNow: false };
}

export function stepPlayerSurvival(
  state: PlayerSurvivalState,
  dt: number
): { justRespawned: boolean } {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  if (state.spawnProtectionSec > 0) {
    state.spawnProtectionSec = Math.max(0, state.spawnProtectionSec - safeDt);
  }
  if (state.hitFlash > 0) {
    state.hitFlash = Math.max(0, state.hitFlash - safeDt * 2.4);
  }
  if (!state.alive) {
    state.respawnTimer = Math.max(0, state.respawnTimer - safeDt);
    if (state.respawnTimer <= 0) {
      state.alive = true;
      state.hp = state.maxHp;
      state.spawnProtectionSec = 2.0;
      state.hitFlash = 0;
      state.deathCause = '';
      return { justRespawned: true };
    }
  }
  return { justRespawned: false };
}
