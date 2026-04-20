import type { Player } from "./types";
import { clamp, logEvent, masteryBonusMultiplier } from "./helpers";
import { track } from "./TelemetryService";

/**
 * Throws if the player is currently jailed.
 */
export function ensureFree(player: Player): void {
  if (player.jailUntil > Date.now()) {
    const seconds = Math.ceil((player.jailUntil - Date.now()) / 1000);
    throw new Error(`You are jailed for ${seconds}s.`);
  }
}

/**
 * Applies a crime-risk roll. If caught, player is jailed and fined.
 * Notoriety increases with each catch.
 */
export function applyCrimeRisk(player: Player): void {
  const caughtChance = 0.35 + player.notoriety * 0.03;
  if (Math.random() <= caughtChance) {
    player.notoriety += 1;
    const jailSeconds = 30 + player.notoriety * 15;
    player.jailUntil = Date.now() + jailSeconds * 1000;
    const fine = Math.min(player.resources.gold, 8 + player.notoriety * 3);
    player.resources.gold -= fine;
    logEvent(player, `Crime detected: jailed ${jailSeconds}s and fined ${fine} gold.`);
    void track("jail_applied", {
      userId: player.ownerUserId,
      playerId: player.id,
      properties: { jailSeconds, fine, notoriety: player.notoriety },
    });
  }
}

/**
 * Handles jail release tick. Called as part of passive tick processing.
 */
export function tickJailRelease(player: Player, now: number): void {
  if (player.jailUntil > 0 && now >= player.jailUntil) {
    player.jailUntil = 0;
    logEvent(player, "You are free from jail.");
  }
}

/**
 * Applies passive resource gain from the worker automation tick.
 */
export function tickWorker(player: Player, now: number): void {
  if (player.workerEnabled && now > player.workerLastTick && now >= player.jailUntil) {
    const elapsedSeconds = Math.floor((now - player.workerLastTick) / 1000);
    const fullMinutes = Math.floor(elapsedSeconds / 60);

    if (fullMinutes > 0) {
      const gatherBonus = 1 + player.skills.gathering * 0.03;
      const mastery = player.professionMastery ?? 1;
      const masteryMult = masteryBonusMultiplier(mastery);
      let foodGain = Math.floor(fullMinutes * 2 * gatherBonus);
      let woodGain = Math.floor(fullMinutes * 2 * gatherBonus);
      let goldGain = Math.floor(fullMinutes * 1 * gatherBonus);

      switch (player.profession ?? "LABORER") {
        case "FARMER":
          foodGain += Math.max(fullMinutes, Math.floor(foodGain * 0.3 * masteryMult));
          break;
        case "WOODCUTTER":
          woodGain += Math.max(fullMinutes, Math.floor(woodGain * 0.3 * masteryMult));
          break;
        case "MERCENARY":
          goldGain += Math.max(fullMinutes, Math.floor(goldGain * 0.35 * masteryMult));
          break;
        default:
          break;
      }

      player.resources.food += foodGain;
      player.resources.wood += woodGain;
      player.resources.gold += goldGain;
      player.workerLastTick += fullMinutes * 60 * 1000;

      logEvent(
        player,
        `Worker shift delivered +${foodGain} food, +${woodGain} wood, +${goldGain} gold.`,
      );
    }
  }
}

/**
 * Applies passive health regeneration for HOLYMEN faction.
 */
export function tickHolyRegen(player: Player): void {
  const regenMinutes = Math.floor((Date.now() - player.workerLastTick) / 60000);
  if (regenMinutes > 0 && player.health < player.maxHealth) {
    const regen = regenMinutes * (player.faction === "HOLYMEN" ? 3 : 0);
    if (regen > 0) {
      player.health = clamp(player.health + regen, 1, player.maxHealth);
    }
  }
}
