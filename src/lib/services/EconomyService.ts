import type { Player, Profession, TeamRole } from "./types";
import { clamp, grantXp, recalcHealthCaps, logEvent, getItem, computeMastery, masteryBonusMultiplier, ensureTeamState, randomId } from "./helpers";
import { tickWorker, tickHolyRegen, tickJailRelease, ensureFree } from "./CrimeService";
import { engineState } from "./engine";

const RECOVERY_TRIGGER = { food: 4, wood: 4, gold: 4 };
const RECOVERY_MINIMUM = { food: 10, wood: 8, gold: 10 };

function applyRecoveryFloor(player: Player): void {
  const starvingOut =
    player.resources.food < RECOVERY_TRIGGER.food &&
    player.resources.wood < RECOVERY_TRIGGER.wood &&
    player.resources.gold < RECOVERY_TRIGGER.gold;

  if (!starvingOut) return;

  player.resources.food = Math.max(player.resources.food, RECOVERY_MINIMUM.food);
  player.resources.wood = Math.max(player.resources.wood, RECOVERY_MINIMUM.wood);
  player.resources.gold = Math.max(player.resources.gold, RECOVERY_MINIMUM.gold);
  logEvent(player, "Relief convoy arrived: baseline supplies restored.");
}

function tickTeamMembers(player: Player, now: number): void {
  ensureTeamState(player, now);
  player.recruitProspects = player.recruitProspects!.filter((p) => p.availableUntil > now);

  for (const member of player.teamMembers!) {
    if (member.status === "WOUNDED" && member.woundedUntil && now >= member.woundedUntil) {
      member.status = "ACTIVE";
      member.woundedUntil = undefined;
      member.health = member.maxHealth;
      logEvent(player, `${member.name} recovered and is battle-ready again.`);
    }
  }

  const elapsedSeconds = Math.floor((now - (player.teamLastTick ?? now)) / 1000);
  const fullMinutes = Math.floor(elapsedSeconds / 60);
  if (fullMinutes <= 0 || player.teamMembers!.length === 0) return;

  const totalDailyWage = player.teamMembers!.reduce((sum, m) => sum + m.wagePerDay, 0);
  const grossPayroll = (totalDailyWage * fullMinutes) / 1440 + (player.teamPayrollCarry ?? 0);
  const payrollWhole = Math.floor(grossPayroll);
  player.teamPayrollCarry = grossPayroll - payrollWhole;

  const affordablePayroll = Math.min(player.resources.gold, payrollWhole);
  const paymentRatio = payrollWhole <= 0 ? 1 : affordablePayroll / payrollWhole;
  player.resources.gold -= affordablePayroll;

  let foodGain = 0;
  let woodGain = 0;
  let goldGain = 0;
  for (const member of player.teamMembers!) {
    if (member.status !== "ACTIVE") continue;

    if (member.role === "PASSIVE_INCOME") {
      const workerMult = 1 + member.workerSkill * 0.04;
      foodGain += Math.floor((0.7 + member.level * 0.08) * fullMinutes * paymentRatio * workerMult);
      woodGain += Math.floor((0.6 + member.level * 0.07) * fullMinutes * paymentRatio * workerMult);
      goldGain += Math.floor((0.35 + member.level * 0.04) * fullMinutes * paymentRatio * workerMult);

      member.workerTrainingProgress += (0.02 + member.level * 0.002) * fullMinutes * paymentRatio;
      while (member.workerTrainingProgress >= 1) {
        member.workerTrainingProgress -= 1;
        member.workerSkill += 1;
        logEvent(player, `${member.name} improved worker skill to ${member.workerSkill}.`);
      }
    } else {
      member.combatTrainingProgress += (0.03 + member.level * 0.003) * fullMinutes * paymentRatio;
      while (member.combatTrainingProgress >= 1) {
        member.combatTrainingProgress -= 1;
        member.combatSkill += 1;
        member.maxHealth += 2;
        member.health = Math.min(member.maxHealth, member.health + 2);
        logEvent(player, `${member.name} improved combat skill to ${member.combatSkill}.`);
      }
    }
  }

  player.resources.food += foodGain;
  player.resources.wood += woodGain;
  player.resources.gold += goldGain;

  player.teamLastTick = (player.teamLastTick ?? now) + fullMinutes * 60 * 1000;

  if (payrollWhole > 0) {
    logEvent(
      player,
      `Team operations: payroll ${affordablePayroll}/${payrollWhole} gold, output +${foodGain} food, +${woodGain} wood, +${goldGain} gold.`,
    );
  }
}

/**
 * Applies all passive ticks: worker income, holy regen, jail release.
 */
export function applyPassiveTick(player: Player, now: number): void {
  tickWorker(player, now);
  tickTeamMembers(player, now);
  tickHolyRegen(player);
  tickJailRelease(player, now);
  applyRecoveryFloor(player);
}

export function applyOfferEmployment(player: Player, input: {
  targetType: "RIVAL" | "PROSPECT";
  targetId: string;
  wagePerDay: number;
}): void {
  ensureFree(player);
  ensureTeamState(player);

  const wagePerDay = Math.floor(input.wagePerDay);
  if (!Number.isFinite(wagePerDay) || wagePerDay < 1) {
    throw new Error("Daily wage must be at least 1 gold.");
  }
  if (wagePerDay > 9999) {
    throw new Error("Daily wage is too high.");
  }

  const existingByName = new Set(player.teamMembers!.map((m) => m.name));

  if (input.targetType === "RIVAL") {
    const rival = engineState.rivals.find((r) => r.id === input.targetId);
    if (!rival) throw new Error("Rival not found.");
    if (existingByName.has(rival.name)) throw new Error("This rival is already on your team.");

    const expectedWage = 8 + rival.level * 3;
    const ratio = wagePerDay / expectedWage;
    const acceptChance = clamp(0.2 + ratio * 0.55, 0.1, 0.95);
    if (Math.random() > acceptChance) {
      logEvent(player, `${rival.name} rejected your employment offer of ${wagePerDay}g/day.`);
      return;
    }

    player.teamMembers!.push({
      id: randomId("team"),
      name: rival.name,
      faction: rival.faction,
      level: rival.level,
      source: "RIVAL",
      wagePerDay,
      role: "PASSIVE_INCOME",
      combatSkill: Math.max(1, rival.combatSkill),
      workerSkill: Math.max(1, rival.level),
      maxHealth: 40 + rival.level * 8,
      health: 40 + rival.level * 8,
      status: "ACTIVE",
      combatReady: false,
      combatTrainingProgress: 0,
      workerTrainingProgress: 0,
      joinedAt: Date.now(),
    });
    logEvent(player, `${rival.name} joined your team for ${wagePerDay}g/day.`);
    return;
  }

  const prospectIndex = player.recruitProspects!.findIndex((p) => p.id === input.targetId);
  if (prospectIndex < 0) throw new Error("Recruit prospect not found.");
  const prospect = player.recruitProspects![prospectIndex];
  if (existingByName.has(prospect.name)) throw new Error("This recruit is already on your team.");

  const expectedWage = 6 + prospect.level * 2;
  const ratio = wagePerDay / expectedWage;
  const acceptChance = clamp(0.35 + ratio * 0.6, 0.15, 0.98);
  if (Math.random() > acceptChance) {
    logEvent(player, `${prospect.name} declined your offer of ${wagePerDay}g/day.`);
    return;
  }

  player.recruitProspects!.splice(prospectIndex, 1);
  player.teamMembers!.push({
    id: randomId("team"),
    name: prospect.name,
    faction: prospect.faction,
    level: prospect.level,
    source: prospect.source,
    wagePerDay,
    role: "PASSIVE_INCOME",
    combatSkill: Math.max(1, Math.floor(prospect.level * 1.1)),
    workerSkill: Math.max(1, prospect.level),
    maxHealth: 40 + prospect.level * 8,
    health: 40 + prospect.level * 8,
    status: "ACTIVE",
    combatReady: false,
    combatTrainingProgress: 0,
    workerTrainingProgress: 0,
    joinedAt: Date.now(),
  });
  logEvent(player, `${prospect.name} accepted your offer and joined for ${wagePerDay}g/day.`);
}

export function applyAssignTeamMember(player: Player, memberId: string, role: TeamRole): void {
  ensureFree(player);
  ensureTeamState(player);
  const member = player.teamMembers!.find((m) => m.id === memberId);
  if (!member) throw new Error("Team member not found.");
  member.role = role;
  logEvent(player, `${member.name} reassigned to ${role === "PASSIVE_INCOME" ? "passive income" : "military training"}.`);
}

export function applyToggleTeamCombatReady(player: Player, memberId: string): void {
  ensureFree(player);
  ensureTeamState(player);
  const member = player.teamMembers!.find((m) => m.id === memberId);
  if (!member) throw new Error("Team member not found.");
  if (member.status !== "ACTIVE") {
    throw new Error("This member is wounded and cannot join combat yet.");
  }
  member.combatReady = !member.combatReady;
  logEvent(player, `${member.name} marked ${member.combatReady ? "combat ready" : "reserve"}.`);
}

export function applyReleaseTeamMember(player: Player, memberId: string): void {
  ensureFree(player);
  ensureTeamState(player);
  const idx = player.teamMembers!.findIndex((m) => m.id === memberId);
  if (idx < 0) throw new Error("Team member not found.");
  const [removed] = player.teamMembers!.splice(idx, 1);
  logEvent(player, `${removed.name} was released from your team contract.`);
}

/**
 * Trains combat skill. Costs 2 food, grants XP.
 */
export function applyTrainCombat(player: Player): void {
  ensureFree(player);
  if (player.resources.food < 1) {
    throw new Error("Not enough food to train combat.");
  }
  player.resources.food -= 1;
  player.skills.combat += 1;
  grantXp(player, 14);
  logEvent(player, "Combat training complete (+1 combat skill). -1 food.");
}

/**
 * Trains gathering skill. Costs 1 food, grants XP.
 */
export function applyTrainGathering(player: Player): void {
  ensureFree(player);
  if (player.resources.food < 1) {
    throw new Error("Not enough food to train gathering.");
  }
  player.resources.food -= 1;
  player.skills.gathering += 1;
  grantXp(player, 12);
  logEvent(player, "Gathering training complete (+1 gathering skill). -1 food.");
}

/**
 * Performs a manual work shift for immediate resource gains.
 */
export function applyWorkShift(player: Player): void {
  ensureFree(player);
  const gatherFactor = 1 + player.skills.gathering * 0.08;
  let foodGain = Math.floor((5 + player.level * 1.2) * gatherFactor);
  let woodGain = Math.floor((4 + player.level) * gatherFactor);
  let goldGain = Math.floor((2 + player.level * 0.7) * gatherFactor);
  let xpGain = 18;

  const mastery = player.professionMastery ?? 1;
  const masteryMult = masteryBonusMultiplier(mastery);

  switch (player.profession ?? "LABORER") {
    case "FARMER":
      foodGain += Math.max(2, Math.floor(foodGain * 0.3 * masteryMult));
      xpGain += 2;
      break;
    case "WOODCUTTER":
      woodGain += Math.max(2, Math.floor(woodGain * 0.3 * masteryMult));
      xpGain += 2;
      break;
    case "MERCENARY":
      goldGain += Math.max(1, Math.floor(goldGain * 0.35 * masteryMult));
      xpGain += 4;
      break;
    default:
      break;
  }

  player.resources.food += foodGain;
  player.resources.wood += woodGain;
  player.resources.gold += goldGain;
  grantXp(player, xpGain);

  // Track profession mastery progression
  player.professionXp = (player.professionXp ?? 0) + 1;
  player.professionMastery = computeMastery(player.professionXp);

  logEvent(
    player,
    `Worked a shift as a ${(player.profession ?? "LABORER").toLowerCase()} (mastery ${player.professionMastery}) for +${foodGain} food, +${woodGain} wood, +${goldGain} gold.`,
  );
}

export function applySetProfession(player: Player, profession: string): void {
  ensureFree(player);
  if (!["LABORER", "FARMER", "WOODCUTTER", "MERCENARY"].includes(profession)) {
    throw new Error("Invalid profession.");
  }
  if (player.profession === (profession as Profession)) {
    throw new Error("Already in this profession.");
  }

  player.profession = profession as Profession;
  player.professionXp = 0;
  player.professionMastery = 1;
  logEvent(player, `Profession changed to ${profession.toLowerCase()}. Mastery reset.`);
}

/**
 * Toggles worker automation on or off.
 */
export function applyToggleWorker(player: Player, now: number): void {
  ensureFree(player);
  player.workerEnabled = !player.workerEnabled;
  player.workerLastTick = now;
  logEvent(player, `Worker automation ${player.workerEnabled ? "enabled" : "disabled"}.`);
}

/**
 * Buys an item from the shop and adds it to the player's inventory.
 */
export function applyBuyItem(player: Player, itemId: string): void {
  ensureFree(player);
  const item = getItem(itemId);
  if (!item) throw new Error("Item not found.");
  if (player.level < item.requiredLevel) throw new Error("Item is locked until a higher level.");
  if (player.resources.gold < item.costGold) throw new Error("Not enough gold.");
  if (player.inventory.includes(item.id)) throw new Error("You already own this item.");

  player.resources.gold -= item.costGold;
  player.inventory.push(item.id);
  logEvent(player, `Purchased ${item.name} for ${item.costGold} gold.`);
}

/**
 * Equips an owned item.
 */
export function applyEquipItem(player: Player, itemId: string): void {
  ensureFree(player);
  if (!player.inventory.includes(itemId)) throw new Error("You do not own this item.");
  const item = getItem(itemId);
  if (!item) throw new Error("Invalid item.");

  if (item.slot === "weapon") {
    player.equipped.weaponId = item.id;
  } else {
    player.equipped.armorId = item.id;
  }

  recalcHealthCaps(player);
  logEvent(player, `Equipped ${item.name}.`);
}

/**
 * Unequips the weapon or armor slot.
 */
export function applyUnequipItem(player: Player, slot: string): void {
  ensureFree(player);
  if (slot === "weapon") {
    player.equipped.weaponId = undefined;
  } else if (slot === "armor") {
    player.equipped.armorId = undefined;
  } else {
    throw new Error("Invalid equipment slot.");
  }
  recalcHealthCaps(player);
  logEvent(player, `Unequipped ${slot}.`);
}

/**
 * Rests to restore health. HOLYMEN receive a bonus.
 */
export function applyRest(player: Player): void {
  const heal = 10 + player.level * 2 + (player.faction === "HOLYMEN" ? 6 : 0);
  player.health = clamp(player.health + heal, 1, player.maxHealth);
  logEvent(player, `Rested and restored ${heal} health.`);
}
