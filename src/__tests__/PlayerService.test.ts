import { buildPublicState } from "@/lib/services/PlayerService";
import type { Player } from "@/lib/services/types";

const loadPlayerIntoMemory = jest.fn();
const savePlayer = jest.fn();

jest.mock("@/lib/db", () => ({
  prisma: {
    playerState: {
      findUnique: jest.fn(),
    },
  },
}));

jest.mock("@/lib/services/engine", () => ({
  engineState: {
    players: {},
    pendingPvp: {},
    activeCombats: {},
    rivals: [],
  },
  ensureHydrated: jest.fn(),
  getPlayerByOwner: jest.fn(),
  loadPlayerIntoMemory: (...args: unknown[]) => loadPlayerIntoMemory(...args),
  savePlayer: (...args: unknown[]) => savePlayer(...args),
}));

jest.mock("@/lib/services/CombatService", () => ({
  resolvePendingPvp: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@/lib/services/EconomyService", () => ({
  applyPassiveTick: jest.fn(),
}));

function makeLegacyPlayer(overrides: Partial<Player> = {}): Player {
  return {
    id: "legacy-player",
    ownerUserId: "legacy-user",
    name: "Legacy",
    faction: "VIKINGS",
    stats: { strength: 5, agility: 5, endurance: 5 },
    skills: { combat: 1, gathering: 1 },
    resources: { food: 20, wood: 15, gold: 25 },
    level: 2,
    xp: 20,
    xpToNext: 100,
    maxHealth: 100,
    health: 90,
    notoriety: 0,
    jailUntil: 0,
    workerEnabled: false,
    workerLastTick: Date.now(),
    inventory: ["training_sword"],
    equipped: { weaponId: "training_sword" },
    eventLog: [],
    ...overrides,
  };
}

describe("PlayerService.buildPublicState", () => {
  beforeEach(() => {
    loadPlayerIntoMemory.mockReset();
    savePlayer.mockReset();
  });

  it("backfills retention fields for legacy saves", async () => {
    const legacyPlayer = makeLegacyPlayer({
      pvp: undefined,
      dailyObjectives: undefined,
      dailyStreak: undefined,
    });
    loadPlayerIntoMemory.mockResolvedValue(legacyPlayer);
    savePlayer.mockResolvedValue(undefined);

    const state = await buildPublicState(legacyPlayer.id);

    expect(state.player.pvp).toBeDefined();
    expect(state.player.pvp?.wins).toBe(0);
    expect(state.player.dailyObjectives).toBeDefined();
    expect(state.player.dailyObjectives?.objectives.length).toBeGreaterThan(0);
    expect(state.player.dailyStreak).toBeDefined();
    expect(state.player.dailyStreak?.current).toBeGreaterThanOrEqual(1);
    expect(savePlayer).toHaveBeenCalledWith(expect.objectContaining({ id: legacyPlayer.id }));
  });
});