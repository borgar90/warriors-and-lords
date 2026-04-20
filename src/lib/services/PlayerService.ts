import { prisma } from "@/lib/db";
import type { Faction, Player, PlayerStats, PublicPlayerState } from "./types";
import { ITEM_CATALOG } from "./constants";
import {
  clamp,
  ensurePvpProfile,
  ensureTeamState,
  logEvent,
  randomId,
  recalcHealthCaps,
} from "./helpers";
import {
  engineState,
  ensureHydrated,
  getPlayerByOwner,
  loadPlayerIntoMemory,
  savePlayer,
} from "./engine";
import { applyPassiveTick } from "./EconomyService";
import { resolvePendingPvp } from "./CombatService";
import { applyDailyStreakLogin, ensureDailyObjectives } from "./DailyObjectiveService";

/**
 * Resolves the player owned by the given user, throwing if none exists.
 */
export async function assertPlayerForUser(ownerUserId: string): Promise<Player> {
  const player = await getPlayerByOwner(ownerUserId);
  if (!player) throw new Error("No character found for this account.");
  return player;
}

/**
 * Builds the full public state snapshot returned to the client.
 */
export async function buildPublicState(playerId: string): Promise<PublicPlayerState> {
  const now = Date.now();
  await resolvePendingPvp(now);

  const player = await loadPlayerIntoMemory(playerId);
  if (!player) throw new Error("Player not found.");

  ensurePvpProfile(player);
  ensureDailyObjectives(player, now);
  applyDailyStreakLogin(player, now);
  // Backfill profession mastery for legacy saves
  if (player.professionXp === undefined) player.professionXp = 0;
  if (player.professionMastery === undefined) player.professionMastery = 1;
  ensureTeamState(player, now);
  applyPassiveTick(player, now);
  await savePlayer(player);

  const availableShopItems = Object.values(ITEM_CATALOG)
    .filter((item) => item.requiredLevel <= player.level)
    .sort((a, b) => a.requiredLevel - b.requiredLevel || a.costGold - b.costGold);

  const pendingPvp = Object.values(engineState.pendingPvp).filter(
    (p) => p.playerId === player.id,
  );

  const activeCombat =
    Object.values(engineState.activeCombats).find((c) => c.playerId === player.id) ?? null;

  return {
    player,
    availableShopItems,
    pendingPvp,
    activeCombat,
    rivals: engineState.rivals,
    now,
  };
}

/**
 * Creates a new character for the authenticated user.
 * Enforces one character per account and validates starting stats.
 */
export async function createCharacter(input: {
  ownerUserId: string;
  name: string;
  faction: Faction;
  stats: PlayerStats;
}): Promise<PublicPlayerState> {
  await ensureHydrated();

  const existing = await prisma.playerState.findUnique({
    where: { ownerUserId: input.ownerUserId },
  });
  if (existing) throw new Error("You already have a character.");

  const totalStats =
    input.stats.strength + input.stats.agility + input.stats.endurance;
  if (totalStats > 24 || totalStats < 12) {
    throw new Error("Stat total must be between 12 and 24.");
  }

  const id = randomId("player");
  const now = Date.now();

  const player: Player = {
    id,
    ownerUserId: input.ownerUserId,
    name: input.name.trim().slice(0, 24),
    faction: input.faction,
    profession: "LABORER",
    professionXp: 0,
    professionMastery: 1,
    stats: {
      strength: clamp(input.stats.strength, 3, 12),
      agility: clamp(input.stats.agility, 3, 12),
      endurance: clamp(input.stats.endurance, 3, 12),
    },
    skills: { combat: 1, gathering: 1 },
    resources: { food: 25, wood: 20, gold: 30 },
    level: 1,
    xp: 0,
    xpToNext: 100,
    maxHealth: 1,
    health: 1,
    notoriety: 0,
    jailUntil: 0,
    workerEnabled: false,
    workerLastTick: now,
    inventory: ["training_sword", "leather_vest"],
    equipped: { weaponId: "training_sword", armorId: "leather_vest" },
    eventLog: [],
    pvp: {
      wins: 0,
      losses: 0,
      streak: 0,
      bestStreak: 0,
      recent: [],
    },
    dailyObjectives: {
      dayKey: new Date(now).toISOString().slice(0, 10),
      objectives: [],
    },
    dailyStreak: {
      current: 0,
      best: 0,
    },
    teamMembers: [],
    recruitProspects: [],
    teamLastTick: now,
    teamPayrollCarry: 0,
    teamTrainingProgress: 0,
  };

  recalcHealthCaps(player);
  ensureDailyObjectives(player, now);
  player.health = player.maxHealth;
  logEvent(player, `Welcome, ${player.name}. ${player.faction} bonuses are active.`);

  engineState.players[id] = player;
  await savePlayer(player);

  return buildPublicState(id);
}

/**
 * Returns the current public state for the authenticated user's character.
 */
export async function getPlayerState(ownerUserId: string): Promise<PublicPlayerState> {
  await ensureHydrated();
  const player = await assertPlayerForUser(ownerUserId);
  return buildPublicState(player.id);
}
