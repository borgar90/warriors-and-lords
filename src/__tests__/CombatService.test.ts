import { simulateBattle } from "@/lib/services/CombatService";
import type { Faction, PlayerStats } from "@/lib/services/types";

// Mock engine to avoid DB calls
jest.mock("@/lib/services/engine", () => ({
  engineState: { players: {}, pendingPvp: {}, rivals: [] },
  savePlayer: jest.fn(),
  savePendingPvp: jest.fn(),
  loadPlayerIntoMemory: jest.fn(),
}));

jest.mock("@/lib/db", () => ({}));

function makeCombatant(overrides: Partial<{
  faction: Faction;
  level: number;
  stats: PlayerStats;
  combatSkill: number;
  health: number;
  weaponId?: string;
  armorId?: string;
}> = {}) {
  return {
    faction: "VIKINGS" as Faction,
    level: 1,
    stats: { strength: 5, agility: 5, endurance: 5 },
    combatSkill: 5,
    health: 100,
    weaponId: undefined,
    armorId: undefined,
    ...overrides,
  };
}

describe("CombatService.simulateBattle", () => {
  it("returns PLAYER or ENEMY as winner", () => {
    const result = simulateBattle(makeCombatant(), makeCombatant());
    expect(["PLAYER", "ENEMY"]).toContain(result.winner);
  });

  it("runs at most 12 rounds", () => {
    const result = simulateBattle(makeCombatant(), makeCombatant());
    expect(result.rounds).toBeGreaterThanOrEqual(1);
    expect(result.rounds).toBeLessThanOrEqual(12);
  });

  it("player HP is at least 1 after battle", () => {
    const result = simulateBattle(makeCombatant(), makeCombatant());
    expect(result.playerHpLeft).toBeGreaterThanOrEqual(1);
  });

  it("enemy HP is non-negative after battle", () => {
    const result = simulateBattle(makeCombatant(), makeCombatant());
    expect(result.enemyHpLeft).toBeGreaterThanOrEqual(0);
  });

  it("overwhelmingly powerful attacker wins consistently", () => {
    const wins: number[] = [];
    for (let i = 0; i < 20; i++) {
      const result = simulateBattle(
        makeCombatant({ stats: { strength: 12, agility: 12, endurance: 12 }, combatSkill: 20, level: 10, health: 300 }),
        makeCombatant({ stats: { strength: 3, agility: 3, endurance: 3 }, combatSkill: 1, level: 1, health: 20 }),
      );
      wins.push(result.winner === "PLAYER" ? 1 : 0);
    }
    const winRate = wins.reduce((a, b) => a + b, 0) / wins.length;
    expect(winRate).toBeGreaterThanOrEqual(0.9);
  });

  it("VIKINGS faction multiplier applies", () => {
    // Run many simulations: VIKINGS with same base stats vs HOLYMEN
    // VIKINGS should win more often due to 1.1x attack multiplier
    let vikingWins = 0;
    for (let i = 0; i < 50; i++) {
      const result = simulateBattle(
        makeCombatant({ faction: "VIKINGS" }),
        makeCombatant({ faction: "HOLYMEN" }),
      );
      if (result.winner === "PLAYER") vikingWins += 1;
    }
    // Vikings should win more than 50% vs identical HOLYMEN stats
    expect(vikingWins).toBeGreaterThan(25);
  });

  it("equipped weapon increases attacker advantage", () => {
    let armedWins = 0;
    for (let i = 0; i < 50; i++) {
      const result = simulateBattle(
        makeCombatant({ weaponId: "war_hammer" }),
        makeCombatant(),
      );
      if (result.winner === "PLAYER") armedWins += 1;
    }
    expect(armedWins).toBeGreaterThan(25);
  });
});
