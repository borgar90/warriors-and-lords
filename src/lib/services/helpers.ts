import type { Faction, Item, Player, PlayerStats } from "./types";
import { ITEM_CATALOG } from "./constants";

type TrackFn = (event: string, payload: Record<string, unknown>) => Promise<void>;

let _track: TrackFn | undefined;
async function emitEvent(event: string, payload: Record<string, unknown>): Promise<void> {
  if (!_track) {
    const mod = await import("./TelemetryService");
    _track = mod.track as TrackFn;
  }
  await _track!(event, payload).catch(() => {/* telemetry must never throw */});
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

const MASTERY_THRESHOLDS = [0, 10, 25, 50, 100] as const;

export function computeMastery(xp: number): number {
  let level = 1;
  for (let i = 1; i < MASTERY_THRESHOLDS.length; i++) {
    if (xp >= MASTERY_THRESHOLDS[i]) level = i + 1;
  }
  return level;
}

export function masteryBonusMultiplier(mastery: number): number {
  return 1 + (mastery - 1) * 0.05;
}

export function randomId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getItem(itemId?: string): Item | undefined {
  if (!itemId) return undefined;
  return ITEM_CATALOG[itemId];
}

export function factionAttackMultiplier(faction: Faction): number {
  return faction === "VIKINGS" ? 1.1 : 1;
}

export function holyRegenPerMinute(faction: Faction): number {
  return faction === "HOLYMEN" ? 3 : 0;
}

export function logEvent(player: Player, message: string): void {
  const stamp = new Date().toLocaleTimeString();
  player.eventLog.unshift(`[${stamp}] ${message}`);
  if (player.eventLog.length > 15) {
    player.eventLog.length = 15;
  }
}

export function calculateMaxHealth(player: Player): number {
  const armor = getItem(player.equipped.armorId);
  return 50 + player.stats.endurance * 8 + player.level * 4 + (armor?.health ?? 0);
}

export function recalcHealthCaps(player: Player): void {
  player.maxHealth = calculateMaxHealth(player);
  player.health = clamp(player.health, 1, player.maxHealth);
}

export function ensurePvpProfile(player: Player): void {
  if (!player.pvp) {
    player.pvp = {
      wins: 0,
      losses: 0,
      streak: 0,
      bestStreak: 0,
      recent: [],
    };
    return;
  }

  player.pvp.wins = Number.isFinite(player.pvp.wins) ? Math.max(0, player.pvp.wins) : 0;
  player.pvp.losses = Number.isFinite(player.pvp.losses) ? Math.max(0, player.pvp.losses) : 0;
  player.pvp.streak = Number.isFinite(player.pvp.streak) ? Math.max(0, player.pvp.streak) : 0;
  player.pvp.bestStreak = Number.isFinite(player.pvp.bestStreak)
    ? Math.max(0, player.pvp.bestStreak)
    : 0;

  if (!Array.isArray(player.pvp.recent)) {
    player.pvp.recent = [];
  }
}

export function ensureTeamState(player: Player, now = Date.now()): void {
  if (!Array.isArray(player.teamMembers)) player.teamMembers = [];
  if (!Array.isArray(player.recruitProspects)) player.recruitProspects = [];

  player.teamMembers = player.teamMembers.map((member) => {
    const maxHealth = member.maxHealth ?? Math.max(40, 40 + member.level * 8);
    const health = Math.max(1, Math.min(maxHealth, member.health ?? maxHealth));
    return {
      ...member,
      role: member.role ?? "PASSIVE_INCOME",
      combatSkill: member.combatSkill ?? Math.max(1, Math.floor(member.level * 1.2)),
      workerSkill: member.workerSkill ?? Math.max(1, member.level),
      maxHealth,
      health,
      status: member.status ?? "ACTIVE",
      combatReady: member.combatReady ?? false,
      combatTrainingProgress: member.combatTrainingProgress ?? 0,
      workerTrainingProgress: member.workerTrainingProgress ?? 0,
    };
  });

  if (player.teamLastTick === undefined) player.teamLastTick = now;
  if (player.teamPayrollCarry === undefined) player.teamPayrollCarry = 0;
  if (player.teamTrainingProgress === undefined) player.teamTrainingProgress = 0;
}

export function recordPvpResult(
  player: Player,
  input: {
    opponentName: string;
    opponentFaction: Faction;
    opponentLevel: number;
    outcome: "WIN" | "LOSS";
    rounds: number;
    xpDelta: number;
    goldDelta: number;
  },
): void {
  ensurePvpProfile(player);

  if (input.outcome === "WIN") {
    player.pvp!.wins += 1;
    player.pvp!.streak += 1;
    if (player.pvp!.streak > player.pvp!.bestStreak) {
      player.pvp!.bestStreak = player.pvp!.streak;
    }
  } else {
    player.pvp!.losses += 1;
    player.pvp!.streak = 0;
  }

  player.pvp!.recent.unshift({
    id: randomId("pvp-history"),
    at: Date.now(),
    opponentName: input.opponentName,
    opponentFaction: input.opponentFaction,
    opponentLevel: input.opponentLevel,
    outcome: input.outcome,
    rounds: input.rounds,
    xpDelta: input.xpDelta,
    goldDelta: input.goldDelta,
  });

  if (player.pvp!.recent.length > 8) {
    player.pvp!.recent.length = 8;
  }
}

export function grantXp(player: Player, amount: number): void {
  player.xp += amount;
  while (player.xp >= player.xpToNext) {
    player.xp -= player.xpToNext;
    player.level += 1;
    player.xpToNext = Math.floor(player.xpToNext * 1.3);

    player.stats.strength += 1;
    player.stats.endurance += 1;
    player.skills.combat += 1;

    recalcHealthCaps(player);
    player.health = player.maxHealth;
    logEvent(player, `Level up! You are now level ${player.level}.`);
    // Fire-and-forget telemetry — does not block game logic
    void emitEvent("level_up", {
      userId: player.ownerUserId,
      playerId: player.id,
      properties: { newLevel: player.level },
    });
  }
}

export function totalAttack(
  stats: PlayerStats,
  combatSkill: number,
  level: number,
  faction: Faction,
  weaponId?: string,
): number {
  const weapon = getItem(weaponId);
  const base =
    stats.strength * 2 +
    stats.agility +
    combatSkill * 1.5 +
    level * 2 +
    (weapon?.attack ?? 0);
  return base * factionAttackMultiplier(faction);
}

export function totalDefense(stats: PlayerStats, level: number, armorId?: string): number {
  const armor = getItem(armorId);
  return stats.endurance * 2 + stats.agility + level * 1.5 + (armor?.defense ?? 0);
}
