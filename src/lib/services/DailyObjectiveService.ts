import { grantXp, logEvent } from "./helpers";
import type { DailyObjective, Player } from "./types";

type DailyAction = "WORK_SHIFT" | "TRAIN_COMBAT" | "TRAIN_GATHERING";

const OBJECTIVE_IDS = {
  WORK_SHIFTS: "daily_work_shifts",
  TRAINING: "daily_training",
  PVE_WINS: "daily_pve_wins",
  PVP_MATCHES: "daily_pvp_matches",
} as const;

function getUtcDayKey(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

function getPreviousUtcDayKey(dayKey: string): string {
  const date = new Date(`${dayKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function getDailyStreakReward(streak: number): { xp: number; gold: number; food: number } {
  const safeStreak = Math.max(1, Math.min(streak, 7));
  return {
    xp: 8 + safeStreak * 4,
    gold: 6 + safeStreak * 3,
    food: safeStreak >= 3 ? 2 + Math.floor(safeStreak / 3) : 0,
  };
}

export function ensureDailyStreak(player: Player): void {
  if (!player.dailyStreak) {
    player.dailyStreak = {
      current: 0,
      best: 0,
    };
    return;
  }

  player.dailyStreak.current = Number.isFinite(player.dailyStreak.current)
    ? Math.max(0, player.dailyStreak.current)
    : 0;
  player.dailyStreak.best = Number.isFinite(player.dailyStreak.best)
    ? Math.max(0, player.dailyStreak.best)
    : 0;
}

export function applyDailyStreakLogin(player: Player, now = Date.now()): void {
  ensureDailyStreak(player);

  const dayKey = getUtcDayKey(now);
  if (player.dailyStreak!.lastRewardDay === dayKey) {
    return;
  }

  if (!player.dailyStreak!.lastActiveDay) {
    player.dailyStreak!.current = 1;
  } else if (player.dailyStreak!.lastActiveDay === dayKey) {
    return;
  } else if (player.dailyStreak!.lastActiveDay === getPreviousUtcDayKey(dayKey)) {
    player.dailyStreak!.current += 1;
  } else {
    player.dailyStreak!.current = 1;
  }

  if (player.dailyStreak!.current > player.dailyStreak!.best) {
    player.dailyStreak!.best = player.dailyStreak!.current;
  }

  player.dailyStreak!.lastActiveDay = dayKey;
  player.dailyStreak!.lastRewardDay = dayKey;

  const reward = getDailyStreakReward(player.dailyStreak!.current);
  player.resources.gold += reward.gold;
  player.resources.food += reward.food;
  grantXp(player, reward.xp);

  logEvent(
    player,
    `Daily streak reward: day ${player.dailyStreak!.current} (+${reward.xp} XP, +${reward.gold} gold, +${reward.food} food).`,
  );
}

function buildObjectives(player: Player): DailyObjective[] {
  const level = Math.max(1, player.level);
  return [
    {
      id: OBJECTIVE_IDS.WORK_SHIFTS,
      title: "Labor Duty",
      description: "Complete 2 work shifts.",
      target: 2,
      progress: 0,
      claimed: false,
      reward: {
        xp: 12 + level * 2,
        gold: 10 + level * 2,
        food: 4,
        wood: 3,
      },
    },
    {
      id: OBJECTIVE_IDS.TRAINING,
      title: "Field Drills",
      description: "Complete 2 training actions.",
      target: 2,
      progress: 0,
      claimed: false,
      reward: {
        xp: 14 + level * 2,
        gold: 8 + level,
        food: 3,
        wood: 0,
      },
    },
    {
      id: OBJECTIVE_IDS.PVE_WINS,
      title: "Monster Hunt",
      description: "Win 1 PvE fight.",
      target: 1,
      progress: 0,
      claimed: false,
      reward: {
        xp: 18 + level * 3,
        gold: 12 + level * 2,
        food: 2,
        wood: 2,
      },
    },
    {
      id: OBJECTIVE_IDS.PVP_MATCHES,
      title: "Arena Presence",
      description: "Resolve 1 PvP match.",
      target: 1,
      progress: 0,
      claimed: false,
      reward: {
        xp: 16 + level * 3,
        gold: 14 + level * 2,
        food: 0,
        wood: 0,
      },
    },
  ];
}

export function ensureDailyObjectives(player: Player, now = Date.now()): void {
  ensureDailyStreak(player);
  const dayKey = getUtcDayKey(now);

  if (!player.dailyObjectives || player.dailyObjectives.dayKey !== dayKey) {
    player.dailyObjectives = {
      dayKey,
      objectives: buildObjectives(player),
    };
    logEvent(player, "New daily objectives are available.");
    return;
  }

  if (!Array.isArray(player.dailyObjectives.objectives)) {
    player.dailyObjectives.objectives = buildObjectives(player);
  }
}

function incrementObjectiveProgress(player: Player, objectiveId: string, amount = 1): void {
  ensureDailyObjectives(player);
  const objective = player.dailyObjectives!.objectives.find((o) => o.id === objectiveId);
  if (!objective || objective.claimed) return;
  objective.progress = Math.min(objective.target, objective.progress + amount);
}

export function trackDailyAction(player: Player, action: DailyAction): void {
  if (action === "WORK_SHIFT") {
    incrementObjectiveProgress(player, OBJECTIVE_IDS.WORK_SHIFTS);
    return;
  }

  if (action === "TRAIN_COMBAT" || action === "TRAIN_GATHERING") {
    incrementObjectiveProgress(player, OBJECTIVE_IDS.TRAINING);
  }
}

export function trackDailyPve(player: Player, won: boolean): void {
  if (!won) return;
  incrementObjectiveProgress(player, OBJECTIVE_IDS.PVE_WINS);
}

export function trackDailyPvpResolved(player: Player): void {
  incrementObjectiveProgress(player, OBJECTIVE_IDS.PVP_MATCHES);
}

export function claimDailyObjective(player: Player, objectiveId: string): void {
  ensureDailyObjectives(player);

  const objective = player.dailyObjectives!.objectives.find((o) => o.id === objectiveId);
  if (!objective) {
    throw new Error("Objective not found.");
  }

  if (objective.claimed) {
    throw new Error("Objective already claimed.");
  }

  if (objective.progress < objective.target) {
    throw new Error("Objective is not complete yet.");
  }

  objective.claimed = true;
  player.resources.gold += objective.reward.gold;
  player.resources.food += objective.reward.food;
  player.resources.wood += objective.reward.wood;
  grantXp(player, objective.reward.xp);

  logEvent(
    player,
    `Daily objective claimed: ${objective.title} (+${objective.reward.xp} XP, +${objective.reward.gold} gold, +${objective.reward.food} food, +${objective.reward.wood} wood).`,
  );
}
