import {
  applyDailyStreakLogin,
  claimDailyObjective,
  ensureDailyObjectives,
  trackDailyAction,
  trackDailyPve,
  trackDailyPvpResolved,
} from "@/lib/services/DailyObjectiveService";
import type { Player } from "@/lib/services/types";

jest.mock("@/lib/db", () => ({}));

function makePlayer(overrides: Partial<Player> = {}): Player {
  return {
    id: "player-daily",
    ownerUserId: "user-daily",
    name: "Daily Tester",
    faction: "VIKINGS",
    stats: { strength: 5, agility: 5, endurance: 5 },
    skills: { combat: 1, gathering: 1 },
    resources: { food: 10, wood: 10, gold: 10 },
    level: 1,
    xp: 0,
    xpToNext: 100,
    maxHealth: 100,
    health: 100,
    notoriety: 0,
    jailUntil: 0,
    workerEnabled: false,
    workerLastTick: Date.now(),
    inventory: [],
    equipped: {},
    eventLog: [],
    ...overrides,
  };
}

describe("DailyObjectiveService", () => {
  it("initializes a daily objective set", () => {
    const player = makePlayer({ dailyObjectives: undefined });
    ensureDailyObjectives(player, Date.now());
    expect(player.dailyObjectives).toBeDefined();
    expect(player.dailyObjectives?.objectives.length).toBeGreaterThan(0);
  });

  it("tracks work and training progress", () => {
    const player = makePlayer();
    ensureDailyObjectives(player, Date.now());

    trackDailyAction(player, "WORK_SHIFT");
    trackDailyAction(player, "TRAIN_COMBAT");
    trackDailyAction(player, "TRAIN_GATHERING");

    const work = player.dailyObjectives?.objectives.find((o) => o.id === "daily_work_shifts");
    const training = player.dailyObjectives?.objectives.find((o) => o.id === "daily_training");

    expect(work?.progress).toBe(1);
    expect(training?.progress).toBe(2);
  });

  it("tracks pve wins and pvp resolutions", () => {
    const player = makePlayer();
    ensureDailyObjectives(player, Date.now());

    trackDailyPve(player, false);
    trackDailyPve(player, true);
    trackDailyPvpResolved(player);

    const pve = player.dailyObjectives?.objectives.find((o) => o.id === "daily_pve_wins");
    const pvp = player.dailyObjectives?.objectives.find((o) => o.id === "daily_pvp_matches");

    expect(pve?.progress).toBe(1);
    expect(pvp?.progress).toBe(1);
  });

  it("claims completed objective and gives rewards", () => {
    const player = makePlayer();
    ensureDailyObjectives(player, Date.now());

    trackDailyAction(player, "WORK_SHIFT");
    trackDailyAction(player, "WORK_SHIFT");

    const beforeGold = player.resources.gold;
    claimDailyObjective(player, "daily_work_shifts");

    const claimed = player.dailyObjectives?.objectives.find((o) => o.id === "daily_work_shifts");
    expect(claimed?.claimed).toBe(true);
    expect(player.resources.gold).toBeGreaterThan(beforeGold);
  });

  it("throws when claiming incomplete objective", () => {
    const player = makePlayer();
    ensureDailyObjectives(player, Date.now());
    expect(() => claimDailyObjective(player, "daily_work_shifts")).toThrow(/not complete/i);
  });

  it("grants a streak reward only once per day", () => {
    const now = Date.UTC(2026, 3, 20, 12, 0, 0);
    const player = makePlayer({ dailyStreak: undefined });

    applyDailyStreakLogin(player, now);
    const afterFirst = { ...player.resources, xp: player.xp };
    applyDailyStreakLogin(player, now);

    expect(player.dailyStreak?.current).toBe(1);
    expect(player.resources.gold).toBe(afterFirst.gold);
    expect(player.resources.food).toBe(afterFirst.food);
    expect(player.xp).toBe(afterFirst.xp);
  });

  it("increments streak on consecutive days and resets after a gap", () => {
    const dayOne = Date.UTC(2026, 3, 20, 12, 0, 0);
    const dayTwo = Date.UTC(2026, 3, 21, 12, 0, 0);
    const dayFour = Date.UTC(2026, 3, 23, 12, 0, 0);
    const player = makePlayer({ dailyStreak: undefined });

    applyDailyStreakLogin(player, dayOne);
    applyDailyStreakLogin(player, dayTwo);
    expect(player.dailyStreak?.current).toBe(2);
    expect(player.dailyStreak?.best).toBe(2);

    applyDailyStreakLogin(player, dayFour);
    expect(player.dailyStreak?.current).toBe(1);
    expect(player.dailyStreak?.best).toBe(2);
  });
});
