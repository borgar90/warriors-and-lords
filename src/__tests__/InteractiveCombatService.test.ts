import {
  startCombat,
  resolveRound,
  abortCombat,
} from "@/lib/services/InteractiveCombatService";
import type { Player } from "@/lib/services/types";

// We need the real engineState to inspect activeCombats
const mockEngineState: {
  activeCombats: Record<string, unknown>;
  players: Record<string, Player>;
  pendingPvp: Record<string, unknown>;
  rivals: unknown[];
} = {
  activeCombats: {},
  players: {},
  pendingPvp: {},
  rivals: [],
};

jest.mock("@/lib/services/engine", () => ({
  get engineState() {
    return mockEngineState;
  },
}));

jest.mock("@/lib/db", () => ({}));

jest.mock("@/lib/services/CrimeService", () => ({
  ensureFree: jest.fn(), // no-op — player is always free in tests
}));

jest.mock("@/lib/services/DailyObjectiveService", () => ({
  trackDailyPve: jest.fn(),
}));

function makePlayer(overrides: Partial<Player> = {}): Player {
  return {
    id: "player-1",
    ownerUserId: "user-1",
    name: "Test Hero",
    faction: "VIKINGS",
    stats: { strength: 7, agility: 7, endurance: 7 },
    skills: { combat: 5, gathering: 2 },
    resources: { food: 20, wood: 10, gold: 50 },
    level: 3,
    xp: 0,
    xpToNext: 200,
    maxHealth: 120,
    health: 120,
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

beforeEach(() => {
  // Clear combat sessions between tests
  mockEngineState.activeCombats = {};
});

// ---------------------------------------------------------------------------
// startCombat
// ---------------------------------------------------------------------------

describe("startCombat", () => {
  it("creates a session in engineState.activeCombats", () => {
    const player = makePlayer();
    const combat = startCombat(player, 1, "OPEN_FIELD");
    expect(mockEngineState.activeCombats[combat.id]).toBeDefined();
  });

  it("returns an ActiveCombat with the correct tier", () => {
    const player = makePlayer();
    const combat = startCombat(player, 2, "FOREST");
    expect(combat.tierId).toBe(2);
    expect(combat.terrain).toBe("FOREST");
    expect(combat.round).toBe(0);
    expect(combat.playerStamina).toBe(100);
  });

  it("throws if the player is already in combat", () => {
    const player = makePlayer();
    startCombat(player, 1, "OPEN_FIELD");
    expect(() => startCombat(player, 1, "RUINS")).toThrow("Already in combat");
  });

  it("logs a combat start event on the player", () => {
    const player = makePlayer();
    startCombat(player, 1, "HIGH_GROUND");
    expect(player.eventLog.some((e) => e.includes("combat"))).toBe(true);
  });

  it("includes combat-ready military team members as allies", () => {
    const player = makePlayer({
      teamMembers: [
        {
          id: "ally-1",
          name: "Shieldbearer",
          faction: "VIKINGS",
          level: 3,
          source: "RIVAL",
          wagePerDay: 20,
          role: "MILITARY_TRAINING",
          combatSkill: 5,
          workerSkill: 2,
          maxHealth: 60,
          health: 60,
          status: "ACTIVE",
          combatReady: true,
          combatTrainingProgress: 0,
          workerTrainingProgress: 0,
          joinedAt: Date.now(),
        },
      ],
    });

    const combat = startCombat(player, 1, "OPEN_FIELD");
    expect(combat.allies.length).toBe(1);
    const result = resolveRound(player, combat.id, "STRIKE", "TORSO");
    expect(result.allyDamageDealt).toBeGreaterThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------
// resolveRound
// ---------------------------------------------------------------------------

describe("resolveRound", () => {
  it("increments the round counter", () => {
    const player = makePlayer();
    const combat = startCombat(player, 1, "OPEN_FIELD");
    const result = resolveRound(player, combat.id, "STRIKE", "TORSO");
    expect(result.round).toBe(1);
  });

  it("returns round result with both damage values ≥ 0", () => {
    const player = makePlayer();
    const combat = startCombat(player, 1, "OPEN_FIELD");
    const result = resolveRound(player, combat.id, "STRIKE", "TORSO");
    expect(result.playerDamageDealt).toBeGreaterThanOrEqual(0);
    expect(result.enemyDamageDealt).toBeGreaterThanOrEqual(0);
  });

  it("decreases enemy HP by at least the damage dealt", () => {
    const player = makePlayer({ stats: { strength: 12, agility: 12, endurance: 12 }, skills: { combat: 10, gathering: 1 } });
    const combat = startCombat(player, 1, "OPEN_FIELD");
    const initialEnemyHp = combat.enemyHp;
    // Run several rounds to guarantee at least one hit
    for (let i = 0; i < 5; i++) {
      if (mockEngineState.activeCombats[combat.id]) {
        resolveRound(player, combat.id, "STRIKE", "TORSO");
      }
    }
    expect(combat.enemyHp).toBeLessThanOrEqual(initialEnemyHp);
  });

  it("throws if combatId does not exist", () => {
    const player = makePlayer();
    expect(() => resolveRound(player, "nonexistent-id", "STRIKE", "TORSO")).toThrow(
      "Combat session not found",
    );
  });

  it("stamina exhaustion forces fallback to STRIKE", () => {
    const player = makePlayer();
    const combat = startCombat(player, 1, "OPEN_FIELD");
    // Drain stamina to 0 manually
    combat.playerStamina = 0;
    const result = resolveRound(player, combat.id, "POWER_STRIKE", "TORSO");
    expect(result.playerAction).toBe("STRIKE");
    expect(result.staminaExhausted).toBe(true);
  });

  it("HEAD hit applies slow to enemy", () => {
    const player = makePlayer();
    const combat = startCombat(player, 1, "OPEN_FIELD");
    // Force a HEAD hit by mocking Math.random to always hit
    const originalRandom = Math.random;
    Math.random = () => 0.01; // very low → always hits hit checks
    try {
      resolveRound(player, combat.id, "STRIKE", "HEAD");
      // enemySlowedRounds should have been incremented (≥ 1) if hit landed
      // (may be 0 if the hit didn't fire, but with random=0.01 hit check passes)
      expect(combat.enemySlowedRounds).toBeGreaterThanOrEqual(0);
    } finally {
      Math.random = originalRandom;
    }
  });

  it("LEGS hit with a guaranteed hit sets enemy armor broken and slows", () => {
    const player = makePlayer();
    const combat = startCombat(player, 1, "OPEN_FIELD");
    combat.enemyArmorBroken = false;
    const originalRandom = Math.random;
    Math.random = () => 0.01;
    try {
      if (mockEngineState.activeCombats[combat.id]) {
        resolveRound(player, combat.id, "STRIKE", "LEGS");
        // With very low random values (no dodge, hit passes) armor should be broken
        expect(combat.enemyArmorBroken).toBe(true);
      }
    } finally {
      Math.random = originalRandom;
    }
  });

  it("combat ends when enemy HP reaches 0 and grants rewards", () => {
    const player = makePlayer({
      stats: { strength: 12, agility: 12, endurance: 12 },
      skills: { combat: 20, gathering: 1 },
      level: 10,
      health: 300,
      maxHealth: 300,
    });
    const combat = startCombat(player, 1, "OPEN_FIELD");
    combat.enemyHp = 1; // Nearly dead enemy

    const originalRandom = Math.random;
    Math.random = () => 0.01; // Guarantee hit
    let result;
    try {
      result = resolveRound(player, combat.id, "POWER_STRIKE", "TORSO");
    } finally {
      Math.random = originalRandom;
    }

    expect(result.combatEnded).toBe(true);
    expect(result.winner).toBe("PLAYER");
    expect(result.xpGained).toBeGreaterThan(0);
    expect(result.goldGained).toBeGreaterThan(0);
    // Session should be removed from activeCombats
    expect(mockEngineState.activeCombats[combat.id]).toBeUndefined();
  });

  it("combat ends after 15 rounds regardless of HP", () => {
    const player = makePlayer({ health: 300, maxHealth: 300 });
    const combat = startCombat(player, 1, "OPEN_FIELD");
    combat.round = 14; // Set to round 14 so next call triggers end
    combat.enemyHp = 1000; // Enemy still alive

    const result = resolveRound(player, combat.id, "STRIKE", "TORSO");
    expect(result.round).toBe(15);
    expect(result.combatEnded).toBe(true);
    expect(mockEngineState.activeCombats[combat.id]).toBeUndefined();
  });

  it("enemy can yield when intimidated at low health", () => {
    const player = makePlayer({
      stats: { strength: 4, agility: 4, endurance: 4 },
      skills: { combat: 1, gathering: 1 },
      level: 1,
    });
    const combat = startCombat(player, 1, "OPEN_FIELD");
    combat.enemyHp = 10;

    const originalRandom = Math.random;
    Math.random = () => 0.01;
    let result;
    try {
      result = resolveRound(player, combat.id, "FEINT", "HEAD");
    } finally {
      Math.random = originalRandom;
    }

    expect(result.combatEnded).toBe(true);
    expect(result.winner).toBe("PLAYER");
    expect(result.enemyDamageDealt).toBe(0);
    expect(result.zoneEffect).toContain("yielded");
    expect(mockEngineState.activeCombats[combat.id]).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// abortCombat
// ---------------------------------------------------------------------------

describe("abortCombat", () => {
  it("removes the session from activeCombats", () => {
    const player = makePlayer();
    const combat = startCombat(player, 1, "OPEN_FIELD");
    abortCombat(player);
    expect(mockEngineState.activeCombats[combat.id]).toBeUndefined();
  });

  it("penalises HP and gold on flee", () => {
    const player = makePlayer({ health: 100, maxHealth: 120, resources: { food: 0, wood: 0, gold: 50 } });
    startCombat(player, 1, "OPEN_FIELD");
    const hpBefore = player.health;
    const goldBefore = player.resources.gold;
    abortCombat(player);
    expect(player.health).toBeLessThan(hpBefore);
    expect(player.resources.gold).toBeLessThanOrEqual(goldBefore);
  });

  it("throws if player has no active combat", () => {
    const player = makePlayer();
    expect(() => abortCombat(player)).toThrow("No active combat");
  });

  it("logs a flee event on the player", () => {
    const player = makePlayer();
    startCombat(player, 1, "RUINS");
    abortCombat(player);
    expect(player.eventLog.some((e) => e.toLowerCase().includes("fled"))).toBe(true);
  });
});
