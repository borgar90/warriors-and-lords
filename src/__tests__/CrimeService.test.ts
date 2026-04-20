import { ensureFree, applyCrimeRisk } from "@/lib/services/CrimeService";
import type { Player } from "@/lib/services/types";

jest.mock("@/lib/db", () => ({}));

function makePlayer(overrides: Partial<Player> = {}): Player {
  return {
    id: "player-test",
    ownerUserId: "user-test",
    name: "Test",
    faction: "VIKINGS",
    stats: { strength: 5, agility: 5, endurance: 5 },
    skills: { combat: 1, gathering: 1 },
    resources: { food: 50, wood: 50, gold: 200 },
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

describe("CrimeService.ensureFree", () => {
  it("does not throw when player is free", () => {
    const player = makePlayer({ jailUntil: 0 });
    expect(() => ensureFree(player)).not.toThrow();
  });

  it("does not throw when jail time has elapsed", () => {
    const player = makePlayer({ jailUntil: Date.now() - 1000 });
    expect(() => ensureFree(player)).not.toThrow();
  });

  it("throws with remaining time when jailed", () => {
    const player = makePlayer({ jailUntil: Date.now() + 60_000 });
    expect(() => ensureFree(player)).toThrow(/jailed/i);
  });

  it("error message includes remaining seconds", () => {
    const player = makePlayer({ jailUntil: Date.now() + 30_000 });
    try {
      ensureFree(player);
    } catch (e) {
      expect((e as Error).message).toMatch(/\d+s/);
    }
  });
});

describe("CrimeService.applyCrimeRisk", () => {
  it("may or may not catch the player (randomized)", () => {
    // Run 100 times — at least some should be caught at 35% base rate
    let caught = 0;
    const player = makePlayer({ notoriety: 0, resources: { food: 50, wood: 50, gold: 200 } });
    for (let i = 0; i < 100; i++) {
      const clone: Player = {
        ...player,
        resources: { ...player.resources },
        eventLog: [],
      };
      const jailBefore = clone.jailUntil;
      applyCrimeRisk(clone);
      if (clone.jailUntil > jailBefore) caught += 1;
    }
    expect(caught).toBeGreaterThan(0); // at least some catches expected
    expect(caught).toBeLessThan(100); // not all should be caught
  });

  it("when caught, notoriety increases", () => {
    // Force all catches by mocking Math.random
    jest.spyOn(Math, "random").mockReturnValue(0); // 0 <= caughtChance always
    const player = makePlayer({ notoriety: 0, resources: { food: 50, wood: 50, gold: 200 } });
    applyCrimeRisk(player);
    expect(player.notoriety).toBe(1);
    jest.spyOn(Math, "random").mockRestore();
  });

  it("when caught, player is jailed in the future", () => {
    jest.spyOn(Math, "random").mockReturnValue(0);
    const player = makePlayer({ notoriety: 0 });
    applyCrimeRisk(player);
    expect(player.jailUntil).toBeGreaterThan(Date.now());
    jest.spyOn(Math, "random").mockRestore();
  });

  it("when caught, fine does not exceed gold on hand", () => {
    jest.spyOn(Math, "random").mockReturnValue(0);
    const player = makePlayer({ notoriety: 0, resources: { food: 50, wood: 50, gold: 5 } });
    applyCrimeRisk(player);
    expect(player.resources.gold).toBeGreaterThanOrEqual(0);
    jest.spyOn(Math, "random").mockRestore();
  });

  it("higher notoriety means longer jail sentences", () => {
    jest.spyOn(Math, "random").mockReturnValue(0);

    const lowNot = makePlayer({ notoriety: 0 });
    applyCrimeRisk(lowNot);
    const lowJailDuration = lowNot.jailUntil - Date.now();

    const highNot = makePlayer({ notoriety: 10 });
    applyCrimeRisk(highNot);
    const highJailDuration = highNot.jailUntil - Date.now();

    expect(highJailDuration).toBeGreaterThan(lowJailDuration);
    jest.spyOn(Math, "random").mockRestore();
  });

  it("when not caught, player state is unchanged", () => {
    jest.spyOn(Math, "random").mockReturnValue(1); // 1 > caughtChance always
    const player = makePlayer({ notoriety: 0, jailUntil: 0, resources: { food: 50, wood: 50, gold: 200 } });
    applyCrimeRisk(player);
    expect(player.notoriety).toBe(0);
    expect(player.jailUntil).toBe(0);
    expect(player.resources.gold).toBe(200);
    jest.spyOn(Math, "random").mockRestore();
  });
});
