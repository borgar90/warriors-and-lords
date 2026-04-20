/**
 * Public API for the game engine.
 * This module is intentionally thin â€” it delegates all domain logic to
 * the service layer in src/lib/services/.
 */

export type { Faction, GameActionType, PlayerStats, PublicPlayerState } from "./services/types";
export { createCharacter, getPlayerState } from "./services/PlayerService";

import { ensureHydrated, savePlayer } from "./services/engine";
import { assertPlayerForUser, buildPublicState } from "./services/PlayerService";
import { applyPassiveTick } from "./services/EconomyService";
import {
  applyTrainCombat,
  applyTrainGathering,
  applyWorkShift,
  applyToggleWorker,
  applySetProfession,
  applyBuyItem,
  applyEquipItem,
  applyUnequipItem,
  applyRest,
  applyOfferEmployment,
  applyAssignTeamMember,
  applyToggleTeamCombatReady,
  applyReleaseTeamMember,
} from "./services/EconomyService";
import { applyPveFight, applyPvpChallenge, resolvePendingPvp } from "./services/CombatService";
import {
  startCombat,
  resolveRound,
  abortCombat,
} from "./services/InteractiveCombatService";
import type { CombatAction, GameActionType, TargetZone, Terrain, TeamRole } from "./services/types";
import {
  claimDailyObjective,
  ensureDailyObjectives,
  trackDailyAction,
} from "./services/DailyObjectiveService";

export async function handleAction(input: {
  ownerUserId: string;
  action: GameActionType;
  payload?: Record<string, unknown>;
}): Promise<Awaited<ReturnType<typeof buildPublicState>>> {
  await ensureHydrated();

  const player = await assertPlayerForUser(input.ownerUserId);
  const now = Date.now();
  await resolvePendingPvp(now);
  ensureDailyObjectives(player, now);
  applyPassiveTick(player, now);

  switch (input.action) {
    case "TRAIN_COMBAT":
      applyTrainCombat(player);
      trackDailyAction(player, "TRAIN_COMBAT");
      break;
    case "TRAIN_GATHERING":
      applyTrainGathering(player);
      trackDailyAction(player, "TRAIN_GATHERING");
      break;
    case "WORK_SHIFT":
      applyWorkShift(player);
      trackDailyAction(player, "WORK_SHIFT");
      break;
    case "TOGGLE_WORKER":
      applyToggleWorker(player, now);
      break;
    case "SET_PROFESSION": {
      const profession = String(input.payload?.profession ?? "");
      applySetProfession(player, profession);
      break;
    }
    case "PVE_FIGHT": {
      const tier = Number(input.payload?.enemyTier ?? 1);
      applyPveFight(player, tier);
      break;
    }
    case "PVE_START_COMBAT": {
      const tierId = Number(input.payload?.tierId ?? 1);
      const terrain = String(input.payload?.terrain ?? "OPEN_FIELD") as Terrain;
      startCombat(player, tierId, terrain);
      break;
    }
    case "PVE_COMBAT_ROUND": {
      const combatId = String(input.payload?.combatId ?? "");
      const playerAction = String(input.payload?.playerAction ?? "STRIKE") as CombatAction;
      const targetZone = String(input.payload?.targetZone ?? "TORSO") as TargetZone;
      resolveRound(player, combatId, playerAction, targetZone);
      break;
    }
    case "PVE_ABORT_COMBAT": {
      abortCombat(player);
      break;
    }
    case "OFFER_EMPLOYMENT": {
      const targetType = String(input.payload?.targetType ?? "RIVAL") as "RIVAL" | "PROSPECT";
      const targetId = String(input.payload?.targetId ?? "");
      const wagePerDay = Number(input.payload?.wagePerDay ?? 0);
      applyOfferEmployment(player, { targetType, targetId, wagePerDay });
      break;
    }
    case "ASSIGN_TEAM_MEMBER": {
      const memberId = String(input.payload?.memberId ?? "");
      const role = String(input.payload?.role ?? "PASSIVE_INCOME") as TeamRole;
      applyAssignTeamMember(player, memberId, role);
      break;
    }
    case "TOGGLE_TEAM_COMBAT_READY": {
      const memberId = String(input.payload?.memberId ?? "");
      applyToggleTeamCombatReady(player, memberId);
      break;
    }
    case "RELEASE_TEAM_MEMBER": {
      const memberId = String(input.payload?.memberId ?? "");
      applyReleaseTeamMember(player, memberId);
      break;
    }
    case "PVP_CHALLENGE": {
      const rivalId = String(input.payload?.rivalId ?? "");
      await applyPvpChallenge(player, rivalId);
      break;
    }
    case "BUY_ITEM": {
      const itemId = String(input.payload?.itemId ?? "");
      applyBuyItem(player, itemId);
      break;
    }
    case "EQUIP_ITEM": {
      const itemId = String(input.payload?.itemId ?? "");
      applyEquipItem(player, itemId);
      break;
    }
    case "UNEQUIP_ITEM": {
      const slot = String(input.payload?.slot ?? "");
      applyUnequipItem(player, slot);
      break;
    }
    case "REST":
      applyRest(player);
      break;
    case "CLAIM_DAILY_OBJECTIVE": {
      const objectiveId = String(input.payload?.objectiveId ?? "");
      claimDailyObjective(player, objectiveId);
      break;
    }
    default:
      throw new Error("Unsupported action.");
  }

  await savePlayer(player);
  return buildPublicState(player.id);
}


