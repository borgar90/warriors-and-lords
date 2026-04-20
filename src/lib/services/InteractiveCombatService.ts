/**
 * Interactive combat system — turn-by-turn PvE with terrain, action selection,
 * body-zone targeting, and stamina management.
 */

import type {
  ActiveCombat,
  ActiveCombatAlly,
  CombatAction,
  Faction,
  Player,
  RoundResult,
  Terrain,
  TargetZone,
} from "./types";
import { clamp, ensureTeamState, grantXp, logEvent, randomId, totalAttack, totalDefense } from "./helpers";
import { engineState } from "./engine";
import { ensureFree } from "./CrimeService";
import { trackDailyPve } from "./DailyObjectiveService";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STAMINA_BASE = 100;

const STAMINA_COST: Record<CombatAction, number> = {
  STRIKE: 15,
  POWER_STRIKE: 30,
  FEINT: 20,
  PARRY: 10,
  DODGE: 20,
};

/** Beats table: key action beats the values. Determines damage multiplier. */
const BEATS: Record<CombatAction, CombatAction[]> = {
  POWER_STRIKE: ["STRIKE", "FEINT"],
  FEINT: ["PARRY", "DODGE"],
  STRIKE: ["DODGE"],
  PARRY: ["STRIKE", "POWER_STRIKE"],
  DODGE: ["POWER_STRIKE", "FEINT"],
};

const TERRAIN_LABELS: Record<Terrain, string> = {
  HIGH_GROUND: "High Ground",
  FOREST: "Forest",
  OPEN_FIELD: "Open Field",
  RUINS: "Ruins",
  RIVER: "River Crossing",
};

export const TERRAIN_INFO: Record<
  Terrain,
  { label: string; description: string; playerBonus: string }
> = {
  HIGH_GROUND: {
    label: TERRAIN_LABELS.HIGH_GROUND,
    description: "You strike from above",
    playerBonus: "+20% damage dealt",
  },
  FOREST: {
    label: TERRAIN_LABELS.FOREST,
    description: "Dense cover disrupts attacks",
    playerBonus: "+25% dodge success rate",
  },
  OPEN_FIELD: {
    label: TERRAIN_LABELS.OPEN_FIELD,
    description: "No advantage for either side",
    playerBonus: "Neutral — pure skill decides",
  },
  RUINS: {
    label: TERRAIN_LABELS.RUINS,
    description: "Broken walls create chokepoints",
    playerBonus: "+15% parry effectiveness",
  },
  RIVER: {
    label: TERRAIN_LABELS.RIVER,
    description: "Slowed footing for both",
    playerBonus: "Stamina recovers +5/round",
  },
};

// ---------------------------------------------------------------------------
// Enemy roster per tier
// ---------------------------------------------------------------------------

interface EnemyTemplate {
  name: string;
  faction: Faction;
  levelOffset: number;
  statBase: number;
  combatSkill: number;
  hp: number;
  weaponId?: string;
  armorId?: string;
  xpReward: number;
  goldReward: number;
  woodReward: number;
}

const ENEMY_TIERS: Record<number, EnemyTemplate[]> = {
  1: [
    {
      name: "Rogue Scout",
      faction: "VIKINGS",
      levelOffset: 0,
      statBase: 5,
      combatSkill: 2,
      hp: 55,
      xpReward: 30,
      goldReward: 12,
      woodReward: 3,
    },
    {
      name: "Bandit",
      faction: "HOLYMEN",
      levelOffset: 0,
      statBase: 6,
      combatSkill: 3,
      hp: 60,
      xpReward: 32,
      goldReward: 14,
      woodReward: 4,
    },
  ],
  2: [
    {
      name: "Mercenary Blade",
      faction: "VIKINGS",
      levelOffset: 1,
      statBase: 8,
      combatSkill: 5,
      hp: 85,
      weaponId: "training_sword",
      xpReward: 50,
      goldReward: 22,
      woodReward: 6,
    },
    {
      name: "Dark Crusader",
      faction: "HOLYMEN",
      levelOffset: 1,
      statBase: 9,
      combatSkill: 6,
      hp: 90,
      weaponId: "training_sword",
      xpReward: 55,
      goldReward: 25,
      woodReward: 7,
    },
  ],
  3: [
    {
      name: "Warlord Champion",
      faction: "VIKINGS",
      levelOffset: 2,
      statBase: 12,
      combatSkill: 9,
      hp: 130,
      weaponId: "training_sword",
      armorId: "leather_vest",
      xpReward: 80,
      goldReward: 40,
      woodReward: 12,
    },
    {
      name: "Holy Inquisitor",
      faction: "HOLYMEN",
      levelOffset: 2,
      statBase: 13,
      combatSkill: 10,
      hp: 140,
      weaponId: "training_sword",
      armorId: "leather_vest",
      xpReward: 90,
      goldReward: 45,
      woodReward: 14,
    },
  ],
};

// ---------------------------------------------------------------------------
// Enemy AI action picker
// ---------------------------------------------------------------------------

const ENEMY_AI_WEIGHTS: { action: CombatAction; weight: number }[] = [
  { action: "STRIKE", weight: 35 },
  { action: "POWER_STRIKE", weight: 25 },
  { action: "FEINT", weight: 15 },
  { action: "PARRY", weight: 15 },
  { action: "DODGE", weight: 10 },
];

function pickEnemyAction(): CombatAction {
  const total = ENEMY_AI_WEIGHTS.reduce((s, w) => s + w.weight, 0);
  let roll = Math.floor(Math.random() * total);
  for (const { action, weight } of ENEMY_AI_WEIGHTS) {
    roll -= weight;
    if (roll < 0) return action;
  }
  return "STRIKE";
}

// ---------------------------------------------------------------------------
// Terrain modifiers
// ---------------------------------------------------------------------------

function terrainDamageMult(terrain: Terrain): number {
  return terrain === "HIGH_GROUND" ? 1.2 : 1;
}

function terrainDodgeBonus(terrain: Terrain): number {
  return terrain === "FOREST" ? 0.25 : 0;
}

function terrainParryBonus(terrain: Terrain): number {
  return terrain === "RUINS" ? 0.15 : 0;
}

function terrainStaminaRegen(terrain: Terrain): number {
  return terrain === "RIVER" ? 5 : 0;
}

function buildCombatAllies(player: Player): ActiveCombatAlly[] {
  ensureTeamState(player);
  return (player.teamMembers ?? [])
    .filter((m) => m.role === "MILITARY_TRAINING" && m.combatReady && m.status === "ACTIVE" && m.health > 0)
    .slice(0, 3)
    .map((m) => ({
      memberId: m.id,
      name: m.name,
      combatSkill: m.combatSkill,
      attack: 6 + m.level * 2 + m.combatSkill * 1.5,
      hp: m.health,
      maxHp: m.maxHealth,
      alive: true,
    }));
}

function syncCombatAlliesToTeam(player: Player, allies: ActiveCombatAlly[]): void {
  ensureTeamState(player);
  for (const ally of allies) {
    const member = player.teamMembers?.find((m) => m.id === ally.memberId);
    if (!member) continue;
    member.health = Math.max(1, Math.min(member.maxHealth, Math.floor(ally.hp)));
    if (!ally.alive && member.status === "ACTIVE") {
      member.combatReady = false;
    }
  }
}

// ---------------------------------------------------------------------------
// Zone effect resolver
// ---------------------------------------------------------------------------

interface ZoneEffect {
  label: string;
  damageMultiplier: number;
  disarmRounds: number;
  slowRounds: number;
  armorBreak: boolean;
}

function resolveZoneEffect(
  zone: TargetZone,
  hitSuccess: boolean,
  armorBroken: boolean,
): ZoneEffect | null {
  if (!hitSuccess) return null;
  switch (zone) {
    case "HEAD":
      return {
        label: "Head hit — enemy stunned!",
        damageMultiplier: 0.7,
        disarmRounds: 0,
        slowRounds: 1,
        armorBreak: false,
      };
    case "TORSO":
      return {
        label: armorBroken ? "Torso strike — full force!" : "Torso hit — armor absorbs some!",
        damageMultiplier: armorBroken ? 1.3 : 1.0,
        disarmRounds: 0,
        slowRounds: 0,
        armorBreak: false,
      };
    case "ARMS":
      return {
        label: "Arm strike — weapon arm disrupted!",
        damageMultiplier: 0.6,
        disarmRounds: 1,
        slowRounds: 0,
        armorBreak: false,
      };
    case "LEGS":
      return {
        label: "Leg hit — armor cracked / enemy slowed!",
        damageMultiplier: 0.5,
        disarmRounds: 0,
        slowRounds: 2,
        armorBreak: true,
      };
  }
}

// ---------------------------------------------------------------------------
// Action clash resolver
// ---------------------------------------------------------------------------

function clashMultiplier(playerAction: CombatAction, enemyAction: CombatAction): number {
  if (BEATS[playerAction]?.includes(enemyAction)) return 1.4;
  if (BEATS[enemyAction]?.includes(playerAction)) return 0.5;
  return 1.0;
}

function isDefensiveAction(action: CombatAction): boolean {
  return action === "PARRY" || action === "DODGE";
}

function intimidationYieldChance(input: {
  combat: ActiveCombat;
  action: CombatAction;
  targetZone: TargetZone;
  hitSuccess: boolean;
  damageDealt: number;
}): number {
  if (!input.hitSuccess) return 0;

  let chance = 0;
  const hpRatio = input.combat.enemyHp / Math.max(1, input.combat.enemyMaxHp);

  if (input.action === "FEINT") chance += 0.15;
  if (input.targetZone === "HEAD") chance += 0.1;
  if (input.targetZone === "ARMS") chance += 0.06;
  if (hpRatio <= 0.35) chance += (0.35 - hpRatio) * 1.1;
  if (input.action === "FEINT" && hpRatio <= 0.2) chance = Math.max(chance, 0.9);
  if (input.combat.enemyArmorBroken) chance += 0.08;
  if (input.combat.enemySlowedRounds > 0) chance += 0.05;
  if (input.damageDealt >= Math.max(10, input.combat.enemyMaxHp * 0.2)) chance += 0.12;

  return clamp(chance, 0, 0.85);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function startCombat(
  player: Player,
  tierId: number,
  terrain: Terrain,
): ActiveCombat {
  ensureFree(player);
  if (Object.values(engineState.activeCombats).some((c) => c.playerId === player.id)) {
    throw new Error("Already in combat. Finish or flee the current fight first.");
  }

  const tier = clamp(tierId, 1, 3);
  const templates = ENEMY_TIERS[tier];
  const template = templates[Math.floor(Math.random() * templates.length)];

  const enemyLevel = player.level + template.levelOffset;
  const stats = {
    strength: template.statBase,
    agility: template.statBase - 1,
    endurance: template.statBase,
  };
  const enemyAttack = totalAttack(
    stats,
    template.combatSkill,
    enemyLevel,
    template.faction,
    template.weaponId,
  );
  const enemyDefense = totalDefense(stats, enemyLevel, template.armorId);

  const combat: ActiveCombat = {
    id: randomId("combat"),
    playerId: player.id,
    tierId: tier,
    terrain,
    round: 0,
    enemyName: template.name,
    enemyLevel,
    enemyHp: template.hp,
    enemyMaxHp: template.hp,
    enemyAttack,
    enemyDefense,
    enemyArmorBroken: false,
    enemySlowedRounds: 0,
    playerHpSnapshot: player.health,
    playerStamina: STAMINA_BASE,
    playerMaxStamina: STAMINA_BASE,
    playerDisarmedRounds: 0,
    playerSlowedRounds: 0,
    allies: buildCombatAllies(player),
    roundLog: [],
  };

  engineState.activeCombats[combat.id] = combat;
  logEvent(player, `Entering combat with ${template.name} on ${TERRAIN_INFO[terrain].label}.`);
  if (combat.allies.length > 0) {
    logEvent(player, `${combat.allies.length} team member(s) joined your command.`);
  }
  return combat;
}

export function resolveRound(
  player: Player,
  combatId: string,
  playerAction: CombatAction,
  targetZone: TargetZone,
): RoundResult {
  const combat = engineState.activeCombats[combatId];
  if (!combat) throw new Error("Combat session not found.");
  if (combat.playerId !== player.id) throw new Error("Not your combat session.");

  const round = combat.round + 1;
  combat.round = round;

  // Stamina
  const staminaCost = STAMINA_COST[playerAction];
  const staminaRegen = 8 + terrainStaminaRegen(combat.terrain);
  const effectiveAction: CombatAction =
    combat.playerStamina < staminaCost ? "STRIKE" : playerAction;
  const staminaExhausted = combat.playerStamina < staminaCost && playerAction !== "STRIKE";

  combat.playerStamina = clamp(
    combat.playerStamina - STAMINA_COST[effectiveAction] + staminaRegen,
    0,
    combat.playerMaxStamina,
  );

  // Disarm / slow effects
  const playerDisarmed = combat.playerDisarmedRounds > 0;
  const enemySlowed = combat.enemySlowedRounds > 0;
  if (combat.playerDisarmedRounds > 0) combat.playerDisarmedRounds--;
  if (combat.playerSlowedRounds > 0) combat.playerSlowedRounds--;
  if (combat.enemySlowedRounds > 0) combat.enemySlowedRounds--;

  // Enemy AI
  const rawEnemyAction = pickEnemyAction();
  const enemyAction: CombatAction = enemySlowed ? "STRIKE" : rawEnemyAction;

  // --- Player attacks enemy ---
  const playerAtk = playerDisarmed
    ? 0
    : totalAttack(
        player.stats,
        player.skills.combat,
        player.level,
        player.faction,
        player.equipped.weaponId,
      );
  const enemyDef = combat.enemyDefense;

  const playerMult =
    clashMultiplier(effectiveAction, enemyAction) *
    terrainDamageMult(combat.terrain) *
    (1 + player.skills.combat * 0.02);

  const rawPlayerDmg = Math.max(
    1,
    Math.floor((playerAtk * (0.8 + Math.random() * 0.2) - enemyDef * 0.55) * playerMult),
  );

  const cappedPlayerDmg = Math.min(rawPlayerDmg, Math.ceil(combat.enemyMaxHp * 0.38));

  // Zone targeting — hit chance based on zone difficulty
  const hitRolls: Record<TargetZone, number> = {
    TORSO: 0.9,
    ARMS: 0.7,
    LEGS: 0.7,
    HEAD: 0.5,
  };
  const dodgeSuccess =
    isDefensiveAction(effectiveAction) &&
    Math.random() < 0.5 + terrainDodgeBonus(combat.terrain) + terrainParryBonus(combat.terrain);
  const hitSuccess = !dodgeSuccess && Math.random() < hitRolls[targetZone];

  const zoneEff = resolveZoneEffect(targetZone, hitSuccess, combat.enemyArmorBroken);
  const playerDamageDealt = hitSuccess && zoneEff
    ? Math.floor(cappedPlayerDmg * zoneEff.damageMultiplier)
    : hitSuccess
    ? cappedPlayerDmg
    : 0;

  combat.enemyHp = Math.max(0, combat.enemyHp - playerDamageDealt);

  // Apply zone status effects
  if (zoneEff && hitSuccess) {
    if (zoneEff.armorBreak) combat.enemyArmorBroken = true;
    if (zoneEff.slowRounds > 0) combat.enemySlowedRounds += zoneEff.slowRounds;
    if (zoneEff.disarmRounds > 0) combat.playerDisarmedRounds = 0; // disarm is enemy, stored on enemy side via slow
  }

  const yieldChance = intimidationYieldChance({
    combat,
    action: effectiveAction,
    targetZone,
    hitSuccess,
    damageDealt: playerDamageDealt,
  });
  const enemyYielded = combat.enemyHp > 0 && Math.random() < yieldChance;

  // --- Allies attack enemy ---
  let allyDamageDealt = 0;
  for (const ally of combat.allies) {
    if (!ally.alive || combat.enemyHp <= 0) continue;
    const allyMult = 0.75 + ally.combatSkill * 0.03;
    const rawAllyDmg = Math.max(
      1,
      Math.floor((ally.attack * (0.8 + Math.random() * 0.3) - enemyDef * 0.35) * allyMult),
    );
    const cappedAllyDmg = Math.min(rawAllyDmg, Math.ceil(combat.enemyMaxHp * 0.18));
    allyDamageDealt += cappedAllyDmg;
    combat.enemyHp = Math.max(0, combat.enemyHp - cappedAllyDmg);
  }

  // --- Enemy attacks player or ally ---
  const enemyMult =
    clashMultiplier(enemyAction, effectiveAction) * (enemySlowed ? 0.6 : 1.0);
  const playerDef = totalDefense(player.stats, player.level, player.equipped.armorId);

  const livingAllies = combat.allies.filter((a) => a.alive);
  const targetAlly =
    !enemyYielded && livingAllies.length > 0 && Math.random() < 0.45
      ? livingAllies[Math.floor(Math.random() * livingAllies.length)]
      : null;

  let allyDamageTaken = 0;
  const allyCasualties: string[] = [];
  const allyWounded: string[] = [];

  const enemyDamageDealt =
    enemyYielded
      ? 0
      : isDefensiveAction(effectiveAction) && Math.random() < 0.4 + terrainParryBonus(combat.terrain)
      ? 0
      : Math.max(
          1,
          Math.floor((combat.enemyAttack * (0.8 + Math.random() * 0.4) - playerDef * 0.45) * enemyMult),
        );

  if (targetAlly) {
    const allyHit = Math.min(enemyDamageDealt, Math.ceil(targetAlly.maxHp * 0.42));
    allyDamageTaken = allyHit;
    targetAlly.hp = Math.max(0, targetAlly.hp - allyHit);

    if (targetAlly.hp <= 0) {
      ensureTeamState(player);
      const member = player.teamMembers?.find((m) => m.id === targetAlly.memberId);
      if (member) {
        const deathChance = clamp(0.22 + round * 0.01, 0.22, 0.45);
        if (Math.random() < deathChance) {
          player.teamMembers = (player.teamMembers ?? []).filter((m) => m.id !== targetAlly.memberId);
          allyCasualties.push(targetAlly.name);
          logEvent(player, `${targetAlly.name} was killed in combat.`);
        } else {
          member.status = "WOUNDED";
          member.woundedUntil = Date.now() + (25 + member.level) * 60 * 1000;
          member.health = 1;
          member.combatReady = false;
          allyWounded.push(targetAlly.name);
          logEvent(player, `${targetAlly.name} was wounded and needs recovery time.`);
        }
      }
      targetAlly.alive = false;
      targetAlly.hp = 0;
    }
  }

  const enemyDamageFinal = targetAlly ? 0 : Math.min(enemyDamageDealt, Math.ceil(player.maxHealth * 0.32));
  if (!targetAlly) {
    player.health = Math.max(1, player.health - enemyDamageFinal);
  }

  syncCombatAlliesToTeam(player, combat.allies);

  // --- Combat end check ---
  const playerDead = player.health <= 1;
  const enemyDead = combat.enemyHp <= 0;
  const combatEnded = playerDead || enemyDead || enemyYielded || round >= 15;
  const winner: RoundResult["winner"] =
    enemyDead || enemyYielded ? "PLAYER" : playerDead ? "ENEMY" : null;

  let xpGained = 0;
  let goldGained = 0;
  let woodGained = 0;

  if (combatEnded) {
    const template = ENEMY_TIERS[combat.tierId]?.find(
      (t) => t.name === combat.enemyName,
    ) ?? ENEMY_TIERS[combat.tierId][0];

    if (winner === "PLAYER") {
      xpGained = template.xpReward;
      goldGained = template.goldReward;
      woodGained = template.woodReward;
      player.resources.gold += goldGained;
      player.resources.wood += woodGained;
      grantXp(player, xpGained);
      if (enemyYielded) {
        ensureTeamState(player);
        const alreadyKnown = player.recruitProspects!.some((p) => p.name === combat.enemyName);
        if (!alreadyKnown) {
          player.recruitProspects!.unshift({
            id: randomId("prospect"),
            name: combat.enemyName,
            faction: template.faction,
            level: combat.enemyLevel,
            source: "PVE_YIELD",
            availableUntil: Date.now() + 24 * 60 * 60 * 1000,
          });
          if (player.recruitProspects!.length > 8) player.recruitProspects!.length = 8;
        }
        logEvent(
          player,
          `${combat.enemyName} yielded after intimidation in ${round} rounds. +${xpGained} XP, +${goldGained} gold, +${woodGained} wood.`,
        );
      } else {
        logEvent(
          player,
          `Defeated ${combat.enemyName} in ${round} rounds. +${xpGained} XP, +${goldGained} gold, +${woodGained} wood.`,
        );
      }
    } else {
      logEvent(player, `Defeated by ${combat.enemyName} after ${round} rounds.`);
    }

    trackDailyPve(player, winner === "PLAYER");
    delete engineState.activeCombats[combatId];
  }

  const allyEventMessage =
    allyCasualties.length > 0
      ? `${allyCasualties.join(", ")} fell in battle.`
      : allyWounded.length > 0
      ? `${allyWounded.join(", ")} wounded and retreating.`
      : null;

  const result: RoundResult = {
    round,
    playerAction: effectiveAction,
    targetZone,
    enemyAction,
    playerDamageDealt,
    enemyDamageDealt: enemyDamageFinal,
    playerHpAfter: player.health,
    enemyHpAfter: combat.enemyHp,
    playerStaminaAfter: combat.playerStamina,
    zoneEffect:
      enemyYielded
        ? "Enemy spirit broken — they yielded!"
        : allyEventMessage ?? zoneEff?.label ?? (staminaExhausted ? "Exhausted — forced STRIKE!" : null),
    staminaExhausted,
    combatEnded,
    winner,
    xpGained,
    goldGained,
    woodGained,
    allyDamageDealt,
    allyDamageTaken,
    allyCasualties,
    allyWounded,
  };

  if (!combatEnded) {
    combat.roundLog.push(result);
  }

  return result;
}

export function abortCombat(player: Player): void {
  const session = Object.values(engineState.activeCombats).find(
    (c) => c.playerId === player.id,
  );
  if (!session) throw new Error("No active combat to flee.");

  // Penalise fleeing: lose some HP and gold
  const fleePenaltyHp = Math.floor(player.maxHealth * 0.1);
  const fleePenaltyGold = Math.min(player.resources.gold, 5 + session.round * 2);
  player.health = Math.max(1, player.health - fleePenaltyHp);
  player.resources.gold = Math.max(0, player.resources.gold - fleePenaltyGold);

  delete engineState.activeCombats[session.id];
  logEvent(
    player,
    `Fled from ${session.enemyName} after ${session.round} rounds. -${fleePenaltyHp} HP, -${fleePenaltyGold} gold.`,
  );
}
