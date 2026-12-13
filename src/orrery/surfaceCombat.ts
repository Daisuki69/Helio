export interface ColonistCombatState {
  hp: number;
  maxHp: number;
  alive: boolean;
  gibbed: boolean;
  headLost: boolean;
  leftArmLost: boolean;
  rightArmLost: boolean;
  burnTimer: number;
  panicTimer: number;
  panicDirX: number;
  panicDirZ: number;
  bloodPoolSpawned: boolean;
}

export interface SurfaceHitOutcome {
  applied: boolean;
  isHeadshot: boolean;
  damage: number;
  killed: boolean;
  gibbed: boolean;
  dismemberedPart: 'none' | 'head' | 'leftArm' | 'rightArm';
  cryoShattered: boolean;
}

export function createColonistCombatState(maxHp = 100): ColonistCombatState {
  return {
    hp: maxHp,
    maxHp,
    alive: true,
    gibbed: false,
    headLost: false,
    leftArmLost: false,
    rightArmLost: false,
    burnTimer: 0,
    panicTimer: 0,
    panicDirX: 0,
    panicDirZ: 0,
    bloodPoolSpawned: false,
  };
}

export function evaluateSurfaceHit(
  state: ColonistCombatState,
  baseDamage: number,
  hitYOffset: number,
  isExplosive: boolean,
  isFrozen: boolean,
  allowDismember: boolean
): SurfaceHitOutcome {
  if (!state.alive || state.gibbed || baseDamage <= 0) {
    return {
      applied: false,
      isHeadshot: false,
      damage: 0,
      killed: false,
      gibbed: false,
      dismemberedPart: 'none',
      cryoShattered: false,
    };
  }

  const isHeadshot = !isExplosive && hitYOffset >= 1.32;
  const cryoShattered = isFrozen && baseDamage >= 18;
  const mult = cryoShattered ? 3.2 : isHeadshot ? 2.6 : 1.0;
  const damage = Math.round(baseDamage * mult);

  state.hp -= damage;
  const killed = state.hp <= 0;
  let gibbed = false;
  let dismemberedPart: 'none' | 'head' | 'leftArm' | 'rightArm' = 'none';

  if (killed) {
    state.alive = false;
    const overkill = -state.hp;
    state.hp = 0;
    if (
      cryoShattered ||
      (isExplosive && (damage >= 110 || overkill >= 35)) ||
      (allowDismember && damage >= 115)
    ) {
      state.gibbed = true;
      gibbed = true;
    } else if (allowDismember) {
      if (isHeadshot && !state.headLost) {
        state.headLost = true;
        dismemberedPart = 'head';
      } else if (!state.leftArmLost) {
        state.leftArmLost = true;
        dismemberedPart = 'leftArm';
      } else if (!state.rightArmLost) {
        state.rightArmLost = true;
        dismemberedPart = 'rightArm';
      }
    }
  } else if (allowDismember && damage >= 52) {
    if (!state.leftArmLost) {
      state.leftArmLost = true;
      dismemberedPart = 'leftArm';
    } else if (!state.rightArmLost) {
      state.rightArmLost = true;
      dismemberedPart = 'rightArm';
    }
  }

  return {
    applied: true,
    isHeadshot,
    damage,
    killed,
    gibbed,
    dismemberedPart,
    cryoShattered,
  };
}

export function triggerColonyPanic(
  states: readonly ColonistCombatState[],
  positions: readonly { x: number; z: number }[],
  threatX: number,
  threatZ: number,
  radius = 24,
  durationSec = 5.5
): number {
  const rSq = radius * radius;
  let count = 0;
  for (let i = 0; i < states.length; i++) {
    const st = states[i];
    if (!st.alive) continue;
    const p = positions[i];
    const dx = p.x - threatX;
    const dz = p.z - threatZ;
    const dSq = dx * dx + dz * dz;
    if (dSq > rSq) continue;
    const dist = Math.sqrt(dSq);
    if (dist > 0.05) {
      st.panicDirX = dx / dist;
      st.panicDirZ = dz / dist;
    } else {
      st.panicDirX = Math.cos(i * 1.7);
      st.panicDirZ = Math.sin(i * 1.7);
    }
    st.panicTimer = Math.max(st.panicTimer, durationSec);
    count++;
  }
  return count;
}

export function stepColonistAlertAndStatus(
  state: ColonistCombatState,
  dt: number
): { burnDamage: number; diedFromBurn: boolean } {
  if (dt <= 0) return { burnDamage: 0, diedFromBurn: false };
  if (state.panicTimer > 0) {
    state.panicTimer = Math.max(0, state.panicTimer - dt);
  }
  if (!state.alive) {
    state.burnTimer = Math.max(0, state.burnTimer - dt);
    return { burnDamage: 0, diedFromBurn: false };
  }
  if (state.burnTimer <= 0) {
    return { burnDamage: 0, diedFromBurn: false };
  }
  state.burnTimer = Math.max(0, state.burnTimer - dt);
  const burnDamage = 28 * dt;
  state.hp -= burnDamage;
  if (state.hp <= 0) {
    state.hp = 0;
    state.alive = false;
    return { burnDamage, diedFromBurn: true };
  }
  return { burnDamage, diedFromBurn: false };
}
