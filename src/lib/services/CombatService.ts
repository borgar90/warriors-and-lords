import type { BattleResult, Faction, Player, PlayerStats } from "./types";
import {
  clamp,
  ensurePvpProfile,
  getItem,
  grantXp,
  logEvent,
  recordPvpResult,
  totalAttack,
  totalDefense,
} from "./helpers";
import { engineState, loadPlayerIntoMemory, savePlayer, savePendingPvp } from "./engine";
import { applyCrimeRisk, ensureFree } from "./CrimeService";
import { randomId } from "./helpers";
import { track } from "./TelemetryService";
import { trackDailyPve, trackDailyPvpResolved } from "./DailyObjectiveService";

/**
 * Simulates a round-based battle between two combatants. Pure function.
 */
export function simulateBattle(
  a: {
    faction: Faction;
    level: number;
    stats: PlayerStats;
    combatSkill: number;
    health: number;
    weaponId?: string;
    armorId?: string;
  },
  b: {
    faction: Faction;
    level: number;
    stats: PlayerStats;
    combatSkill: number;
    health: number;
    weaponId?: string;
    armorId?: string;
  },
): BattleResult {
  let playerHp = a.health;
  let enemyHp = b.health;

  const attackA = totalAttack(a.stats, a.combatSkill, a.level, a.faction, a.weaponId);
  const attackB = totalAttack(b.stats, b.combatSkill, b.level, b.faction, b.weaponId);
  const defenseA = totalDefense(a.stats, a.level, a.armorId);
  const defenseB = totalDefense(b.stats, b.level, b.armorId);

  let rounds = 0;
  while (playerHp > 0 && enemyHp > 0 && rounds < 12) {
    rounds += 1;
    const damageToEnemy = Math.max(
      2,
      Math.floor(attackA * (0.8 + Math.random() * 0.4) - defenseB * 0.45),
    );
    enemyHp -= damageToEnemy;
    if (enemyHp <= 0) break;

    const damageToPlayer = Math.max(
      2,
      Math.floor(attackB * (0.8 + Math.random() * 0.4) - defenseA * 0.45),
    );
    playerHp -= damageToPlayer;
  }

  return {
    winner: playerHp >= enemyHp ? "PLAYER" : "ENEMY",
    rounds,
    playerHpLeft: Math.max(1, playerHp),
    enemyHpLeft: Math.max(0, enemyHp),
  };
}

/**
 * Executes a PvE fight against a scaled enemy tier (1–3).
 */
export function applyPveFight(player: Player, enemyTier: number): void {
  ensureFree(player);
  const tier = clamp(Number.isFinite(enemyTier) ? enemyTier : 1, 1, 3);

  const enemy = {
    faction: "VIKINGS" as Faction,
    level: player.level + tier - 1,
    stats: {
      strength: 5 + tier * 2,
      agility: 4 + tier,
      endurance: 5 + tier * 2,
    },
    combatSkill: 2 + tier * 2,
    health: 55 + tier * 14,
    weaponId: tier > 1 ? "training_sword" : undefined,
    armorId: tier > 2 ? "leather_vest" : undefined,
  };

  const battle = simulateBattle(
    {
      faction: player.faction,
      level: player.level,
      stats: player.stats,
      combatSkill: player.skills.combat,
      health: player.health,
      weaponId: player.equipped.weaponId,
      armorId: player.equipped.armorId,
    },
    enemy,
  );

  player.health = clamp(battle.playerHpLeft, 1, player.maxHealth);

  if (battle.winner === "PLAYER") {
    const xpGain = 20 + tier * 12;
    const goldGain = 8 + tier * 7;
    const woodGain = 2 + tier * 2;

    player.resources.gold += goldGain;
    player.resources.wood += woodGain;
    grantXp(player, xpGain);
    logEvent(
      player,
      `PvE victory (tier ${tier}) in ${battle.rounds} rounds. +${xpGain} XP, +${goldGain} gold, +${woodGain} wood.`,
    );
  } else {
    const foodLoss = Math.min(player.resources.food, 2 + tier);
    player.resources.food -= foodLoss;
    logEvent(player, `PvE defeat (tier ${tier}). You lost ${foodLoss} food recovering.`);
  }

  trackDailyPve(player, battle.winner === "PLAYER");

  void track("pve_result", {
    userId: player.ownerUserId,
    playerId: player.id,
    properties: { tier, winner: battle.winner, rounds: battle.rounds },
    success: battle.winner === "PLAYER",
  });
}

/**
 * Queues an async PvP challenge against a rival. Applies crime risk.
 */
export async function applyPvpChallenge(player: Player, rivalId: string): Promise<void> {
  ensureFree(player);
  const rival = engineState.rivals.find((r) => r.id === rivalId);
  if (!rival) throw new Error("Rival not found.");

  const alreadyPending = Object.values(engineState.pendingPvp).some(
    (p) => p.playerId === player.id,
  );
  if (alreadyPending) throw new Error("You already have a pending PvP challenge.");

  applyCrimeRisk(player);

  const pending = {
    id: randomId("pvp"),
    playerId: player.id,
    rivalId,
    resolveAt: Date.now() + 15_000,
  };

  engineState.pendingPvp[pending.id] = pending;
  await savePendingPvp();
  logEvent(player, `PvP challenge sent to ${rival.name}. Resolution in ~15s.`);
}

/**
 * Resolves all PvP challenges whose timer has expired.
 */
export async function resolvePendingPvp(now: number): Promise<void> {
  let pendingChanged = false;

  for (const pending of Object.values(engineState.pendingPvp)) {
    if (pending.resolveAt > now) continue;

    const player = await loadPlayerIntoMemory(pending.playerId);
    const rival = engineState.rivals.find((r) => r.id === pending.rivalId);

    if (player && rival) {
      ensurePvpProfile(player);
      const result = simulateBattle(
        {
          faction: player.faction,
          level: player.level,
          stats: player.stats,
          combatSkill: player.skills.combat,
          health: player.health,
          weaponId: player.equipped.weaponId,
          armorId: player.equipped.armorId,
        },
        {
          faction: rival.faction,
          level: rival.level,
          stats: rival.stats,
          combatSkill: rival.combatSkill,
          health:
            50 +
            rival.stats.endurance * 8 +
            rival.level * 4 +
            (getItem(rival.armorId)?.health ?? 0),
          weaponId: rival.weaponId,
          armorId: rival.armorId,
        },
      );

      player.health = clamp(result.playerHpLeft, 1, player.maxHealth);
      const won = result.winner === "PLAYER";
      let xpDelta = 0;
      let goldDelta = 0;

      if (won) {
        const rewardGold = 22 + rival.level * 5;
        const rewardXp = 34 + rival.level * 10;
        xpDelta = rewardXp;
        goldDelta = rewardGold;
        player.resources.gold += rewardGold;
        grantXp(player, rewardXp);
        logEvent(
          player,
          `PvP resolved: defeated ${rival.name}, gained ${rewardXp} XP and ${rewardGold} gold.`,
        );
      } else {
        const penaltyGold = Math.min(player.resources.gold, 8 + rival.level * 2);
        goldDelta = -penaltyGold;
        player.resources.gold -= penaltyGold;
        logEvent(
          player,
          `PvP resolved: lost to ${rival.name}, paid ${penaltyGold} gold in losses.`,
        );
      }

      recordPvpResult(player, {
        opponentName: rival.name,
        opponentFaction: rival.faction,
        opponentLevel: rival.level,
        outcome: won ? "WIN" : "LOSS",
        rounds: result.rounds,
        xpDelta,
        goldDelta,
      });

      trackDailyPvpResolved(player);

      void track("pvp_result", {
        userId: player.ownerUserId,
        playerId: player.id,
        properties: { rivalId: rival.id, rivalName: rival.name, winner: result.winner, rounds: result.rounds },
        success: won,
      });

      await savePlayer(player);
    }

    delete engineState.pendingPvp[pending.id];
    pendingChanged = true;
  }

  if (pendingChanged) {
    await savePendingPvp();
  }
}
