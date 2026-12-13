import type { SurfaceStyle } from '../data/systems';

export type AlienSpeciesId =
  | 'terran-bird'
  | 'martian-crawler'
  | 'venus-manta'
  | 'silicon-golem'
  | 'cryo-stalker'
  | 'reef-strider'
  | 'magma-drake'
  | 'sky-whale'
  | 'spore-hopper';

export type SettlementTheme =
  | 'earth-colony'
  | 'mars-frontier'
  | 'venus-acid-pods'
  | 'crystal-outpost'
  | 'cryo-rig'
  | 'ocean-pontoons'
  | 'lava-harvester'
  | 'cloud-aerostat'
  | 'organic-spire';

export interface BiomeEcosystemProfile {
  settlementTheme: SettlementTheme;
  speciesId: AlienSpeciesId;
  speciesName: string;
  ichorColorHex: number;
  bodyColorHex: number;
  accentColorHex: number;
  flying: boolean;
  hostile: boolean;
  creatureCount: number;
  maxHp: number;
  speed: number;
  scale: number;
  hasHumanColony: boolean;
  droneCount: number;
  roverCount: number;
}

export interface AlienCreatureState {
  id: number;
  speciesId: AlienSpeciesId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  flying: boolean;
  hostile: boolean;
  provoked: boolean;
  speed: number;
  hoverAlt: number;
  wanderTimer: number;
  targetX: number;
  targetZ: number;
  attackCooldown: number;
  animPhase: number;
  frozenTimer: number;
}

export interface SecurityDroneState {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  patrolAngle: number;
  patrolRadius: number;
  patrolHeight: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  crashing: boolean;
  exploded: boolean;
  fireCooldown: number;
  yaw: number;
}

export interface ColonyRoverState {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  orbitAngle: number;
  orbitRadius: number;
  speed: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  wheelSpin: number;
  flippedTimer: number;
}

export function getBiomeEcosystemProfile(
  surfaceStyle: SurfaceStyle,
  shapeVariant?: 'sphere' | 'phallic' | 'vagina'
): BiomeEcosystemProfile {
  if (shapeVariant === 'phallic') {
    return {
      settlementTheme: 'organic-spire',
      speciesId: 'spore-hopper',
      speciesName: 'Bioluminescent Spore-Hopper',
      ichorColorHex: 0xec4899,
      bodyColorHex: 0xf472b6,
      accentColorHex: 0xfde047,
      flying: false,
      hostile: false,
      creatureCount: 14,
      maxHp: 65,
      speed: 5.4,
      scale: 1.0,
      hasHumanColony: true,
      droneCount: 2,
      roverCount: 2,
    };
  }
  if (surfaceStyle === 'earth' || surfaceStyle === 'temperate') {
    return {
      settlementTheme: 'earth-colony',
      speciesId: 'terran-bird',
      speciesName: 'Terran Sky-Falcon',
      ichorColorHex: 0x991b1b,
      bodyColorHex: 0xe2e8f0,
      accentColorHex: 0x38bdf8,
      flying: true,
      hostile: false,
      creatureCount: 14,
      maxHp: 40,
      speed: 11.5,
      scale: 0.9,
      hasHumanColony: true,
      droneCount: 3,
      roverCount: 2,
    };
  }
  if (surfaceStyle === 'mars') {
    return {
      settlementTheme: 'mars-frontier',
      speciesId: 'martian-crawler',
      speciesName: 'Martian Sand-Crawler',
      ichorColorHex: 0x84cc16,
      bodyColorHex: 0xb45309,
      accentColorHex: 0xfbbf24,
      flying: false,
      hostile: true,
      creatureCount: 14,
      maxHp: 95,
      speed: 6.4,
      scale: 1.15,
      hasHumanColony: true,
      droneCount: 2,
      roverCount: 2,
    };
  }
  if (surfaceStyle === 'venus') {
    return {
      settlementTheme: 'venus-acid-pods',
      speciesId: 'venus-manta',
      speciesName: 'Sulfur Sky-Manta',
      ichorColorHex: 0xeab308,
      bodyColorHex: 0xd97706,
      accentColorHex: 0xfef08a,
      flying: true,
      hostile: true,
      creatureCount: 12,
      maxHp: 85,
      speed: 9.2,
      scale: 1.35,
      hasHumanColony: true,
      droneCount: 2,
      roverCount: 1,
    };
  }
  if (surfaceStyle === 'ice') {
    return {
      settlementTheme: 'cryo-rig',
      speciesId: 'cryo-stalker',
      speciesName: 'Cryo-Stalker Hexapod',
      ichorColorHex: 0x22d3ee,
      bodyColorHex: 0xbae6fd,
      accentColorHex: 0x06b6d4,
      flying: false,
      hostile: true,
      creatureCount: 12,
      maxHp: 110,
      speed: 7.2,
      scale: 1.2,
      hasHumanColony: true,
      droneCount: 2,
      roverCount: 1,
    };
  }
  if (surfaceStyle === 'ocean') {
    return {
      settlementTheme: 'ocean-pontoons',
      speciesId: 'reef-strider',
      speciesName: 'Bioluminescent Reef-Strider',
      ichorColorHex: 0x2dd4bf,
      bodyColorHex: 0x0f766e,
      accentColorHex: 0x5eead4,
      flying: false,
      hostile: false,
      creatureCount: 14,
      maxHp: 80,
      speed: 5.8,
      scale: 1.25,
      hasHumanColony: true,
      droneCount: 2,
      roverCount: 1,
    };
  }
  if (surfaceStyle === 'lava') {
    return {
      settlementTheme: 'lava-harvester',
      speciesId: 'magma-drake',
      speciesName: 'Obsidian Pyro-Drake',
      ichorColorHex: 0xf97316,
      bodyColorHex: 0x292524,
      accentColorHex: 0xff5a1f,
      flying: false,
      hostile: true,
      creatureCount: 12,
      maxHp: 130,
      speed: 6.8,
      scale: 1.3,
      hasHumanColony: true,
      droneCount: 2,
      roverCount: 1,
    };
  }
  if (
    surfaceStyle === 'jupiter' ||
    surfaceStyle === 'saturn' ||
    surfaceStyle === 'uranus' ||
    surfaceStyle === 'neptune' ||
    surfaceStyle === 'subneptune'
  ) {
    return {
      settlementTheme: 'cloud-aerostat',
      speciesId: 'sky-whale',
      speciesName: 'Aerostat Cloud-Leviathan',
      ichorColorHex: 0xc084fc,
      bodyColorHex: 0x6366f1,
      accentColorHex: 0x38bdf8,
      flying: true,
      hostile: false,
      creatureCount: 10,
      maxHp: 180,
      speed: 8.5,
      scale: 2.2,
      hasHumanColony: true,
      droneCount: 3,
      roverCount: 0,
    };
  }
  return {
    settlementTheme: 'crystal-outpost',
    speciesId: 'silicon-golem',
    speciesName: 'Silicon Lithovore',
    ichorColorHex: 0xa855f7,
    bodyColorHex: 0x64748b,
    accentColorHex: 0xc084fc,
    flying: false,
    hostile: true,
    creatureCount: 12,
    maxHp: 140,
    speed: 4.8,
    scale: 1.35,
    hasHumanColony: true,
    droneCount: 2,
    roverCount: 1,
  };
}

export function createAlienCreatureState(
  id: number,
  x: number,
  z: number,
  speciesId: AlienSpeciesId,
  hostile: boolean,
  flying: boolean,
  maxHp: number,
  speed: number
): AlienCreatureState {
  const hoverAlt = flying ? 10 + (id % 5) * 3.5 : 0;
  return {
    id,
    speciesId,
    x,
    y: hoverAlt,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: (id * 1.37) % (Math.PI * 2),
    hp: maxHp,
    maxHp,
    alive: true,
    flying,
    hostile,
    provoked: false,
    speed,
    hoverAlt,
    wanderTimer: 1 + (id % 4),
    targetX: x,
    targetZ: z,
    attackCooldown: 0,
    animPhase: id * 0.85,
    frozenTimer: 0,
  };
}

export function stepAlienCreature(
  c: AlienCreatureState,
  dt: number,
  playerX: number,
  playerZ: number,
  playerAlive: boolean,
  threatX: number,
  threatZ: number,
  threatActive: boolean,
  maxRadius: number
): { attackedPlayer: boolean } {
  if (!c.alive || dt <= 0) return { attackedPlayer: false };
  const safeDt = Math.min(0.05, dt);

  if (c.frozenTimer > 0) {
    c.frozenTimer = Math.max(0, c.frozenTimer - safeDt);
    return { attackedPlayer: false };
  }

  c.animPhase += safeDt * (c.flying ? 4.8 : 7.2);
  if (c.attackCooldown > 0) {
    c.attackCooldown = Math.max(0, c.attackCooldown - safeDt);
  }

  const dxP = playerX - c.x;
  const dzP = playerZ - c.z;
  const distP = Math.hypot(dxP, dzP);
  let attackedPlayer = false;

  if (playerAlive && c.hostile && (c.provoked || distP < 26 || (threatActive && distP < 54))) {
    const chaseSpeed = c.speed * 1.32;
    if (distP > 1.8) {
      c.vx = (dxP / distP) * chaseSpeed;
      c.vz = (dzP / distP) * chaseSpeed;
      c.heading = Math.atan2(c.vx, c.vz);
    } else if (c.attackCooldown <= 0) {
      c.attackCooldown = 1.25;
      attackedPlayer = true;
    }
  } else if (threatActive && !c.hostile) {
    const dxT = c.x - threatX;
    const dzT = c.z - threatZ;
    const distT = Math.hypot(dxT, dzT);
    if (distT < 36 && distT > 0.1) {
      c.vx = (dxT / distT) * c.speed * 1.45;
      c.vz = (dzT / distT) * c.speed * 1.45;
      c.heading = Math.atan2(c.vx, c.vz);
    }
  } else {
    c.wanderTimer -= safeDt;
    if (c.wanderTimer <= 0 || Math.hypot(c.targetX - c.x, c.targetZ - c.z) < 3.5) {
      c.wanderTimer = 3.2 + ((c.id * 17 + Math.floor(c.animPhase * 10)) % 5);
      const ang = c.heading + Math.sin(c.animPhase * 0.7 + c.id) * 1.4;
      const dist = 14 + (c.id % 4) * 9;
      c.targetX = c.x + Math.sin(ang) * dist;
      c.targetZ = c.z + Math.cos(ang) * dist;
      const rT = Math.hypot(c.targetX, c.targetZ);
      if (rT > maxRadius * 0.88) {
        c.targetX *= (maxRadius * 0.72) / rT;
        c.targetZ *= (maxRadius * 0.72) / rT;
      }
    }
    const tx = c.targetX - c.x;
    const tz = c.targetZ - c.z;
    const tDist = Math.max(0.01, Math.hypot(tx, tz));
    c.vx += ((tx / tDist) * c.speed * 0.65 - c.vx) * Math.min(1, safeDt * 3.5);
    c.vz += ((tz / tDist) * c.speed * 0.65 - c.vz) * Math.min(1, safeDt * 3.5);
    if (Math.hypot(c.vx, c.vz) > 0.2) {
      c.heading = Math.atan2(c.vx, c.vz);
    }
  }

  c.x += c.vx * safeDt;
  c.z += c.vz * safeDt;

  const r = Math.hypot(c.x, c.z);
  if (r > maxRadius * 0.94) {
    const k = (maxRadius * 0.94) / r;
    c.x *= k;
    c.z *= k;
    c.heading += Math.PI * 0.85;
  }

  if (c.flying) {
    c.y = c.hoverAlt + Math.sin(c.animPhase * 0.45) * 2.2;
  }

  return { attackedPlayer };
}

export function createSecurityDroneState(
  id: number,
  patrolRadius: number,
  patrolHeight: number,
  startAngle: number,
  maxHp = 85
): SecurityDroneState {
  return {
    id,
    x: Math.cos(startAngle) * patrolRadius,
    y: patrolHeight,
    z: Math.sin(startAngle) * patrolRadius,
    vx: 0,
    vy: 0,
    vz: 0,
    patrolAngle: startAngle,
    patrolRadius,
    patrolHeight,
    hp: maxHp,
    maxHp,
    alive: true,
    crashing: false,
    exploded: false,
    fireCooldown: 0.9 + id * 0.35,
    yaw: 0,
  };
}

export function stepSecurityDrone(
  d: SecurityDroneState,
  dt: number,
  playerX: number,
  playerY: number,
  playerZ: number,
  playerAlive: boolean,
  colonyAlertSec: number,
  groundY = 0
): { firedBolt: boolean; crashedNow: boolean } {
  const safeDt = Math.min(0.05, dt);
  if (d.exploded) return { firedBolt: false, crashedNow: false };

  if (d.crashing) {
    d.vy -= 18 * safeDt;
    d.x += d.vx * safeDt;
    d.y += d.vy * safeDt;
    d.z += d.vz * safeDt;
    d.yaw += 11 * safeDt;
    if (d.y <= groundY + 0.4) {
      d.y = groundY + 0.4;
      d.exploded = true;
      d.alive = false;
      return { firedBolt: false, crashedNow: true };
    }
    return { firedBolt: false, crashedNow: false };
  }

  if (!d.alive) return { firedBolt: false, crashedNow: false };

  let firedBolt = false;
  if (colonyAlertSec > 0 && playerAlive) {
    d.patrolAngle += safeDt * 0.9;
    const orbitDist = 14 + (d.id % 3) * 4;
    const desiredX = playerX + Math.cos(d.patrolAngle + d.id * 2.1) * orbitDist;
    const desiredZ = playerZ + Math.sin(d.patrolAngle + d.id * 2.1) * orbitDist;
    const desiredY = Math.max(groundY + 4.5, playerY + 3.2 + Math.sin(d.patrolAngle * 2) * 1.1);
    d.x += (desiredX - d.x) * Math.min(1, safeDt * 2.4);
    d.y += (desiredY - d.y) * Math.min(1, safeDt * 2.6);
    d.z += (desiredZ - d.z) * Math.min(1, safeDt * 2.4);
    d.yaw = Math.atan2(playerX - d.x, playerZ - d.z);

    d.fireCooldown -= safeDt;
    const dist = Math.hypot(playerX - d.x, playerY - d.y, playerZ - d.z);
    if (d.fireCooldown <= 0 && dist < 52) {
      d.fireCooldown = 1.35 + (d.id % 2) * 0.25;
      firedBolt = true;
    }
  } else {
    d.patrolAngle += safeDt * 0.36;
    const desiredX = Math.cos(d.patrolAngle) * d.patrolRadius;
    const desiredZ = Math.sin(d.patrolAngle) * d.patrolRadius;
    const desiredY = groundY + d.patrolHeight + Math.sin(d.patrolAngle * 3) * 0.65;
    d.x += (desiredX - d.x) * Math.min(1, safeDt * 2.2);
    d.y += (desiredY - d.y) * Math.min(1, safeDt * 2.2);
    d.z += (desiredZ - d.z) * Math.min(1, safeDt * 2.2);
    d.yaw = -d.patrolAngle;
  }

  return { firedBolt, crashedNow: false };
}

export function createColonyRoverState(
  id: number,
  orbitRadius: number,
  startAngle: number,
  maxHp = 180
): ColonyRoverState {
  return {
    id,
    x: Math.cos(startAngle) * orbitRadius,
    y: 0,
    z: Math.sin(startAngle) * orbitRadius,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: -startAngle,
    orbitAngle: startAngle,
    orbitRadius,
    speed: 6.2 + id * 1.1,
    hp: maxHp,
    maxHp,
    destroyed: false,
    wheelSpin: 0,
    flippedTimer: 0,
  };
}

export function stepColonyRover(
  r: ColonyRoverState,
  dt: number,
  maxRadius: number
): void {
  if (r.destroyed || dt <= 0) return;
  const safeDt = Math.min(0.05, dt);

  if (r.flippedTimer > 0) {
    r.flippedTimer = Math.max(0, r.flippedTimer - safeDt);
    r.x += r.vx * safeDt;
    r.z += r.vz * safeDt;
    r.vx *= Math.exp(-2.8 * safeDt);
    r.vz *= Math.exp(-2.8 * safeDt);
  } else {
    const angularSpeed = r.speed / Math.max(12, r.orbitRadius);
    r.orbitAngle += angularSpeed * safeDt;
    const targetX = Math.cos(r.orbitAngle) * r.orbitRadius;
    const targetZ = Math.sin(r.orbitAngle) * r.orbitRadius;
    const dx = targetX - r.x;
    const dz = targetZ - r.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.05) {
      const moveSpeed = Math.min(r.speed, d / Math.max(0.01, safeDt));
      r.vx = (dx / d) * moveSpeed;
      r.vz = (dz / d) * moveSpeed;
      r.x += r.vx * safeDt;
      r.z += r.vz * safeDt;
      r.yaw = Math.atan2(r.vx, r.vz);
      r.wheelSpin += moveSpeed * safeDt * 2.2;
    }
  }

  const distOrigin = Math.hypot(r.x, r.z);
  if (distOrigin > maxRadius * 0.92) {
    const k = (maxRadius * 0.92) / distOrigin;
    r.x *= k;
    r.z *= k;
  }
}

export function pickColonistShelterTarget(
  colonistX: number,
  colonistZ: number,
  domes: readonly { x: number; z: number; destroyed: boolean }[]
): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestDistSq = Infinity;
  for (let i = 0; i < domes.length; i++) {
    const d = domes[i];
    if (d.destroyed) continue;
    const dx = d.x - colonistX;
    const dz = d.z - colonistZ;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = { x: d.x, z: d.z };
    }
  }
  return best;
}
